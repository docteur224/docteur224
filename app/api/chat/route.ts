import Anthropic from "@anthropic-ai/sdk";
import { after, NextResponse } from "next/server";
import { adresseIp } from "@/lib/auth-telephone-serveur";
import { formatDateLongue, versISO } from "@/lib/dates";
import { clientServiceRole } from "@/lib/gardes-serveur";
import type { ArticleTrouve } from "@/lib/chatbot/consignes";
import { detecterEscalade, equipeOuverte, type RegleEscalade } from "@/lib/chatbot/escalade";
import { MAX_HISTORIQUE, repondre, type MessageHistorique } from "@/lib/chatbot/moteur";
import { notifierEscalade } from "@/lib/chatbot/notifier";
import {
  compter,
  empreinteIp,
  identifierVisiteur,
  lireConversation,
  lireReglages,
  type Conversation,
} from "@/lib/chatbot/serveur";
import { sourceReelle } from "@/lib/chatbot/source-donnees";

/*
 * POST /api/chat — un message du visiteur, la réponse en SSE.
 *
 * Route publique et facturée. L'ordre des contrôles compte : interrupteur,
 * validation, frein, puis seulement l'écriture et l'IA. L'historique est relu
 * EN BASE : celui qu'enverrait le navigateur permettrait de faire dire à
 * l'assistant ce qu'il n'a pas dit.
 *
 * Évènements : conversation {id} · texte {delta} · outil {nom} ·
 * message {role, type, contenu} · attente {} · erreur {message} · fin {}.
 */

export const maxDuration = 60;

const MAX_CARACTERES = 2000;
const DELAI_IA_MS = 50_000;

const REFUS: Record<string, string> = {
  visiteur: "Vous avez envoyé beaucoup de messages. Réessayez dans quelques minutes.",
  ip: "Trop de messages depuis cette connexion. Réessayez un peu plus tard.",
  jour: "L’assistant a atteint sa limite pour aujourd’hui. Il reviendra demain.",
};
const INDISPONIBLE = "L’assistant est momentanément indisponible. Réessayez dans un instant.";

const refuser = (erreur: string, status: number) => NextResponse.json({ erreur }, { status });

/** Un autre site ne doit pas faire parler l'assistant, donc nous facturer. */
function memeOrigine(requete: Request): boolean {
  const origine = requete.headers.get("origin");
  if (!origine) return true;
  try {
    return new URL(origine).host === requete.headers.get("host");
  } catch {
    return false;
  }
}

export async function POST(requete: Request) {
  if (!memeOrigine(requete)) return refuser("Origine refusée.", 403);

  const corps = (await requete.json().catch(() => null)) as Record<string, unknown> | null;
  const message = typeof corps?.message === "string" ? corps.message.trim() : "";
  if (!message) return refuser("Écrivez un message.", 400);
  if (message.length > MAX_CARACTERES) {
    return refuser(`Message trop long (${MAX_CARACTERES} caractères au plus).`, 400);
  }

  const admin = clientServiceRole();
  const reglages = await lireReglages(admin);
  if (!reglages?.actif || !process.env.ANTHROPIC_API_KEY) return refuser(INDISPONIBLE, 503);

  const visiteur = await identifierVisiteur(true);
  const { data: verdict, error: erreurFrein } = await admin.rpc("chatbot_reserver_message", {
    p_visiteur_hash: visiteur.hash,
    p_ip_hash: empreinteIp(adresseIp(requete)),
  });
  // Frein en panne = porte fermée : cette route coûte de l'argent.
  if (erreurFrein) return refuser(INDISPONIBLE, 503);
  if (verdict !== "ok") return refuser(REFUS[verdict as string] ?? INDISPONIBLE, 429);

  // --- Le fil ---
  let fil: Conversation | null = null;
  let nouveau = false;
  if (typeof corps?.conversationId === "string") {
    fil = await lireConversation(admin, corps.conversationId, visiteur);
    if (!fil) return refuser("Conversation introuvable.", 404);
    const maj: Record<string, unknown> = {};
    if (!fil.utilisateur_id && visiteur.utilisateurId) maj.utilisateur_id = visiteur.utilisateurId;
    // Écrire dans un fil résolu le rouvre, avec l'IA en première ligne.
    if (fil.statut === "resolue") {
      Object.assign(maj, { statut: "ia", motif_escalade: null, resolue_le: null, pris_par: null });
    }
    if (Object.keys(maj).length) {
      await admin.from("chatbot_conversations").update(maj).eq("id", fil.id);
      fil = { ...fil, ...maj } as Conversation;
    }
  } else {
    const page = typeof corps?.page === "string" && corps.page.startsWith("/") ? corps.page : null;
    const { data } = await admin
      .from("chatbot_conversations")
      .insert({
        visiteur_hash: visiteur.hash,
        utilisateur_id: visiteur.utilisateurId,
        // Le chemin seul : une recherche peut porter des termes de santé.
        page_origine: page?.split(/[?#]/)[0].slice(0, 200) ?? null,
      })
      .select("id, visiteur_hash, utilisateur_id, statut, motif_escalade")
      .single();
    fil = data as Conversation | null;
    nouveau = true;
  }
  if (!fil) return refuser(INDISPONIBLE, 503);
  const conversation = fil;

  // L'historique est lu AVANT d'écrire le message, qui est transmis à part.
  const [{ data: anciens }, { data: regles }] = await Promise.all([
    admin
      .from("chatbot_messages")
      .select("role, contenu")
      .eq("conversation_id", conversation.id)
      .order("rang", { ascending: false })
      .limit(MAX_HISTORIQUE),
    admin.from("chatbot_regles_escalade").select("cle, type, mots_cles, actif, position"),
  ]);
  const { data: ecrit, error: erreurEcriture } = await admin
    .from("chatbot_messages")
    .insert({ conversation_id: conversation.id, role: "visiteur", contenu: message })
    .select("id")
    .single();
  if (erreurEcriture) return refuser(INDISPONIBLE, 503);
  if (nouveau) await compter(admin, [{ type: "conversation" }]);

  const encodeur = new TextEncoder();
  let sortie: ReadableStreamDefaultController<Uint8Array> | null = null;
  const flux = new ReadableStream<Uint8Array>({
    start(c) {
      sortie = c;
    },
    cancel() {
      sortie = null; // visiteur parti : on finit d'écrire en base, sans lui
    },
  });
  const emettre = (type: string, donnees: object = {}) => {
    sortie?.enqueue(encodeur.encode(`event: ${type}\ndata: ${JSON.stringify(donnees)}\n\n`));
  };

  /** Enregistre un message de la plateforme et l'affiche. */
  const dire = async (type: "urgence" | "escalade" | "erreur", contenu: string) => {
    await admin
      .from("chatbot_messages")
      .insert({ conversation_id: conversation.id, role: "systeme", type, contenu });
    emettre("message", { role: "systeme", type, contenu });
  };

  /**
   * Passe la main. L'équipe est alertée à l'ENTRÉE en attente, et de nouveau
   * si une urgence survient dans un fil qui attendait pour autre chose — une
   * seule fois : le motif est alors retenu.
   */
  const escalader = async (motif: string) => {
    const deja = conversation.statut === "attente_humain" || conversation.statut === "humain";
    const actuel = conversation.motif_escalade;
    const urgenceNouvelle = motif === "urgence" && actuel !== "urgence";
    if (!deja || urgenceNouvelle || (actuel === "urgence" && motif !== "urgence")) {
      await admin
        .from("chatbot_conversations")
        .update({
          ...(deja ? {} : { statut: "attente_humain", escaladee_le: new Date().toISOString() }),
          motif_escalade: motif,
        })
        .eq("id", conversation.id)
        // Un conseiller a pu prendre la main pendant la réponse de l'IA.
        .eq("statut", conversation.statut);
    }
    if (motif === "urgence") await dire("urgence", reglages.message_urgence);
    else {
      const ouvert = equipeOuverte(reglages.horaires);
      await dire("escalade", ouvert ? reglages.message_escalade : reglages.message_hors_ligne);
    }
    await compter(admin, [{ type: motif === "urgence" ? "urgence" : "escalade", detail: motif }]);
    if (!deja || urgenceNouvelle) await notifierEscalade(admin, conversation.id, motif, reglages.email_escalade);
  };

  const travail = async () => {
    try {
      emettre("conversation", { id: conversation.id });

      const regle = detecterEscalade(message, (regles ?? []) as RegleEscalade[]);
      // L'urgence s'affiche toujours, même si un humain a déjà la main.
      if (regle?.type === "urgence") return await escalader("urgence");

      /*
       * Un humain a (ou va prendre) la main : l'IA se tait. Exception, après
       * un message d'urgence : le repérage se fait sur des mots, et « je
       * cherche un neurologue après un AVC » ne doit pas laisser la personne
       * sans réponse pour la suite.
       */
      const { statut, motif_escalade } = conversation;
      if (statut === "humain" || (statut === "attente_humain" && motif_escalade !== "urgence")) {
        return emettre("attente");
      }
      if (regle) return await escalader(regle.cle);

      const { data: articles } = await admin.rpc("chatbot_rechercher_articles", {
        p_question: message,
        p_limite: 4,
      });

      for await (const ev of repondre({
        client: new Anthropic(),
        reglages,
        historique: ((anciens ?? []) as MessageHistorique[]).reverse(),
        message,
        articles: (articles ?? []) as ArticleTrouve[],
        dateLongue: formatDateLongue(versISO(new Date())),
        source: sourceReelle,
        signal: AbortSignal.timeout(DELAI_IA_MS),
      })) {
        if (ev.type === "texte") emettre("texte", { delta: ev.delta });
        else if (ev.type === "outil") emettre("outil", { nom: ev.nom });
        else {
          const r = ev.resultat;
          if (r.texte.trim()) {
            await admin.from("chatbot_messages").insert({
              conversation_id: conversation.id,
              role: "ia",
              contenu: r.texte.trim(),
              outils: r.outils.length ? r.outils : null,
            });
          }
          await compter(admin, [
            { type: "reponse_ia", detail: reglages.modele, jetons_entree: r.jetonsEntree, jetons_sortie: r.jetonsSortie },
            ...r.outils.map((o) => ({ type: "outil", detail: o.nom })),
            ...(r.escalade === "sans_reponse" ? [{ type: "sans_reponse" }] : []),
          ]);
          if (r.escalade === "sans_reponse") {
            // Marque la QUESTION, pour l'écran « questions sans réponse ».
            await admin.from("chatbot_messages").update({ sans_reponse: true }).eq("id", ecrit.id);
          }
          if (r.escalade) await escalader(r.escalade);
        }
      }
    } catch (e) {
      // Classe et statut seulement : le détail pourrait citer la conversation.
      console.error(
        "[chatbot] réponse interrompue :",
        e instanceof Anthropic.APIError ? `${e.name} ${e.status ?? ""}` : e instanceof Error ? e.name : "inconnue"
      );
      emettre("erreur", { message: INDISPONIBLE });
      await compter(admin, [{ type: "erreur" }]);
    } finally {
      emettre("fin");
      sortie?.close();
      sortie = null;
    }
  };

  // `after` garde la fonction en vie si le visiteur ferme l'onglet : la
  // réponse et l'alerte sont enregistrées quand même.
  const tache = travail();
  after(() => tache);

  return new Response(flux, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
