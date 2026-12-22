import type Anthropic from "@anthropic-ai/sdk";
import { construireQuestion, construireSysteme, type ArticleTrouve } from "./consignes.ts";
import { modeleConnu } from "./modeles.ts";
import { OUTILS, executerOutil, type SourceDonnees } from "./outils.ts";

/*
 * Le tour de parole de l'IA : appel en streaming, boucle d'outils, fin.
 *
 * Ne connaît ni HTTP ni base : il produit des évènements, la route en fait du
 * SSE et les enregistre. C'est ce qui permet de le tester sans clé.
 */

export type EvenementMoteur =
  | { type: "texte"; delta: string }
  | { type: "outil"; nom: string }
  | { type: "fin"; resultat: ResultatMoteur };

export interface ResultatMoteur {
  texte: string;
  outils: { nom: string; nb_resultats: number; erreur: boolean }[];
  /** Motif, si l'IA passe la main. */
  escalade: string | null;
  jetonsEntree: number;
  jetonsSortie: number;
}

export interface MessageHistorique {
  role: "visiteur" | "ia" | "humain" | "systeme";
  contenu: string;
}

/** Au-delà, un modèle qui tourne en rond coûterait sans répondre. */
const MAX_TOURS = 6;
/** La réflexion compte dans ce plafond : trop bas, elle mangerait la réponse. */
const MAX_JETONS = 8000;
export const MAX_HISTORIQUE = 20;

const PREFIXES: Record<"ia" | "humain" | "systeme", string> = {
  ia: "",
  humain: "(Réponse d'un conseiller) ",
  systeme: "(Message automatique de la plateforme, demande déjà prise en compte) ",
};

/**
 * Fil → messages Claude. Seul le texte est rejoué : ni réflexion ni appels
 * d'outils des tours précédents, donc des disponibilités toujours relues.
 *
 * Les messages automatiques (urgence, relais) en font partie : sans eux,
 * l'IA croit la demande précédente restée sans suite, et retransmet à
 * l'équipe une question à laquelle elle savait répondre.
 */
export function versMessages(historique: MessageHistorique[]): Anthropic.Beta.BetaMessageParam[] {
  const messages: Anthropic.Beta.BetaMessageParam[] = historique
    .filter((m) => m.contenu.trim() !== "")
    .slice(-MAX_HISTORIQUE)
    .map((m) =>
      m.role === "visiteur"
        ? { role: "user", content: m.contenu }
        : {
            role: "assistant",
            content: PREFIXES[m.role] + m.contenu,
          }
    );
  // L'API exige que la conversation commence par le visiteur.
  while (messages.length && messages[0].role === "assistant") messages.shift();
  return messages;
}

export async function* repondre(p: {
  client: Pick<Anthropic, "beta">;
  reglages: { modele: string; effort: "low" | "medium" | "high"; consignes: string; langues: string[] };
  historique: MessageHistorique[];
  message: string;
  articles: ArticleTrouve[];
  dateLongue: string;
  source: SourceDonnees;
  signal?: AbortSignal;
}): AsyncGenerator<EvenementMoteur> {
  const modele = modeleConnu(p.reglages.modele);
  const messages = [
    ...versMessages(p.historique),
    { role: "user" as const, content: construireQuestion(p.message, p.articles, p.dateLongue) },
  ];
  const resultat: ResultatMoteur = {
    texte: "",
    outils: [],
    escalade: null,
    jetonsEntree: 0,
    jetonsSortie: 0,
  };

  for (let tour = 1; tour <= MAX_TOURS; tour++) {
    const flux = p.client.beta.messages.stream(
      {
        model: modele,
        max_tokens: MAX_JETONS,
        thinking: { type: "adaptive" },
        output_config: { effort: p.reglages.effort },
        // Le repère de cache couvre les outils ET les consignes, stables.
        system: [
          { type: "text", text: construireSysteme(p.reglages), cache_control: { type: "ephemeral" } },
        ],
        tools: OUTILS,
        // Dernier tour : plus d'outils, il faut conclure avec ce qu'on a.
        tool_choice: { type: tour === MAX_TOURS ? "none" : "auto" },
        messages,
        // Repli côté serveur en cas de refus des filtres. Haiku n'en a pas.
        ...(!modele.startsWith("claude-haiku")
          ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
          : {}),
      },
      { signal: p.signal }
    );

    let debutTour = true;
    for await (const ev of flux) {
      if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
        // Deux tours successifs ne doivent pas se coller (« …cherche.Voici »).
        const delta = debutTour && resultat.texte ? `\n\n${ev.delta.text}` : ev.delta.text;
        debutTour = false;
        resultat.texte += delta;
        yield { type: "texte", delta };
      }
    }

    const reponse = await flux.finalMessage();
    const u = reponse.usage;
    resultat.jetonsEntree +=
      u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    resultat.jetonsSortie += u.output_tokens;

    if (reponse.stop_reason === "refusal") {
      resultat.escalade = "sans_reponse";
      break;
    }
    if (reponse.stop_reason !== "tool_use") break;

    messages.push({ role: "assistant", content: reponse.content });
    const appels = reponse.content.filter((b) => b.type === "tool_use");
    for (const a of appels) yield { type: "outil", nom: a.name };
    const rendus = await Promise.all(appels.map((a) => executerOutil(a.name, a.input, p.source)));
    rendus.forEach((r, i) => {
      resultat.outils.push({ nom: appels[i].name, nb_resultats: r.nbResultats, erreur: r.erreur });
      if (r.escalade) resultat.escalade ??= r.escalade;
    });
    // La main est passée : inutile de payer un tour pour l'annoncer, la
    // plateforme affiche son propre message.
    if (resultat.escalade) break;

    messages.push({
      role: "user",
      content: rendus.map((r, i) => ({
        type: "tool_result" as const,
        tool_use_id: appels[i].id,
        content: JSON.stringify(r.donnees),
        is_error: r.erreur,
      })),
    });
  }

  // Ni texte ni relais : le visiteur ne doit jamais rester devant du vide.
  if (!resultat.texte.trim() && !resultat.escalade) resultat.escalade = "sans_reponse";
  yield { type: "fin", resultat };
}
