"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import PieceMessage from "@/components/chatbot/PieceMessage";
import TexteRiche from "@/components/chatbot/TexteRiche";
import Icone from "@/components/site/Icone";
import { EtatErreur, Squelette } from "@/components/ui/Squelette";
import type { PieceJointe } from "@/lib/chatbot/pieces";
import { formatDateIntl } from "@/lib/dates";
import { appeler, Bouton, CHAMP, Erreur } from "./communs";

/*
 * La file et le fil ouvert, tenus à jour par relève (le projet n'emploie pas
 * Supabase Realtime, et ces tables n'ont volontairement aucune policy).
 */
const RELEVE_MS = 5000;

interface Fil {
  id: string;
  statut: "ia" | "attente_humain" | "humain" | "resolue";
  motif: string | null;
  urgence: boolean;
  visiteur: string;
  role: string | null;
  agent: string | null;
  page: string | null;
  nonLus: number;
  creeLe: string;
  dernierLe: string;
  apercu: string;
  apercuDe: string | null;
}
interface Message {
  rang: number;
  role: "visiteur" | "ia" | "humain" | "systeme";
  type: string;
  contenu: string;
  outils: string[];
  piece: PieceJointe | null;
  cree_le: string;
}
interface File {
  conversations: Fil[];
  total: number;
  parPage: number;
  attente: number;
}

const FILTRES = [
  { cle: "attente", libelle: "Attente humain" },
  { cle: "ia", libelle: "IA" },
  { cle: "resolues", libelle: "Résolues" },
  { cle: "toutes", libelle: "Toutes" },
];
const STATUTS = {
  ia: { texte: "IA", style: "bg-teal-soft text-blue" },
  attente_humain: { texte: "En attente", style: "bg-amber-soft text-amber" },
  humain: { texte: "Prise en charge", style: "bg-green-soft text-green" },
  resolue: { texte: "Résolue", style: "bg-bg text-muted" },
};
const AUTEURS = { visiteur: "Visiteur", ia: "Assistant IA", humain: "Conseiller", systeme: "Message automatique" };
export const NOMS_OUTILS: Record<string, string> = {
  rechercher_professionnel: "Recherche d’un professionnel",
  voir_disponibilites: "Disponibilités",
  infos_cabinet: "Informations du cabinet",
  lien_prise_rdv: "Lien de réservation",
  demander_un_humain: "Passage à l’équipe",
};

const heure = (iso: string) => formatDateIntl(iso, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const Statut = ({ c }: { c: Fil }) => (
  <span className={`whitespace-nowrap rounded-lg px-2 py-0.5 text-[11px] font-bold ${STATUTS[c.statut].style}`}>
    {STATUTS[c.statut].texte}
  </span>
);

export default function Conversations({
  choisie,
  onChoisir,
  onAttente,
}: {
  choisie: string | null;
  onChoisir: (id: string | null) => void;
  onAttente: (n: number) => void;
}) {
  const [filtre, setFiltre] = useState("attente");
  const [page, setPage] = useState(0);
  const [file, setFile] = useState<{ cle: string; donnees: File } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const cle = `conversations?filtre=${filtre}&page=${page}`;

  const relever = useCallback(async () => {
    const r = await appeler<File>(cle);
    setErreur(r.erreur ?? null);
    if (r.donnees) {
      setFile({ cle, donnees: r.donnees });
      onAttente(r.donnees.attente);
    }
  }, [cle, onAttente]);

  useEffect(() => {
    void (async () => {
      await relever();
    })();
    const minuteur = setInterval(() => {
      if (!document.hidden) void relever();
    }, RELEVE_MS);
    return () => clearInterval(minuteur);
  }, [relever]);

  const donnees = file?.cle === cle ? file.donnees : null;
  const pages = donnees ? Math.max(1, Math.ceil(donnees.total / donnees.parPage)) : 1;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(300px,380px)_1fr]">
      <div className={choisie ? "hidden lg:block" : ""}>
        <div role="group" aria-label="Filtrer les conversations" className="mb-3 flex flex-wrap gap-2">
          {FILTRES.map((f) => (
            <button
              key={f.cle}
              type="button"
              aria-pressed={filtre === f.cle}
              onClick={() => {
                setFiltre(f.cle);
                setPage(0);
              }}
              className={`min-h-[36px] rounded-full border-[1.5px] px-[13px] text-[12.5px] font-bold transition-colors ${
                filtre === f.cle ? "border-teal bg-teal-soft text-blue" : "border-line bg-white text-muted hover:bg-bg"
              }`}
            >
              {f.libelle}
            </button>
          ))}
        </div>
        {!donnees ? (
          erreur ? (
            <EtatErreur message={erreur} onReessayer={() => void relever()} />
          ) : (
            <div className="space-y-2">
              <Squelette className="h-[84px] rounded-2xl" />
              <Squelette className="h-[84px] rounded-2xl" />
              <Squelette className="h-[84px] rounded-2xl" />
            </div>
          )
        ) : donnees.conversations.length === 0 ? (
          <p className="rounded-2xl border border-line bg-white px-5 py-10 text-center text-[13px] text-muted">
            {filtre === "attente" ? "Personne n’attend de réponse." : "Aucune conversation ici."}
          </p>
        ) : (
          <ul className="overflow-hidden rounded-2xl border border-line bg-white">
            {donnees.conversations.map((c) => (
              <li key={c.id} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  aria-current={c.id === choisie ? "true" : undefined}
                  onClick={() => onChoisir(c.id)}
                  className={`block w-full px-4 py-3 text-left transition-colors ${c.id === choisie ? "bg-teal-soft" : "hover:bg-bg"}`}
                >
                  <span className="flex items-center gap-2">
                    <b className="min-w-0 flex-1 truncate text-[13.5px]">
                      {c.urgence && c.statut !== "resolue" && (
                        <Icone nom="alerte" taille={15} className="mr-1 inline text-red" />
                      )}
                      {c.visiteur}
                    </b>
                    {c.nonLus > 0 && c.statut !== "ia" && (
                      <span className="rounded-full bg-red px-1.5 text-[11px] font-extrabold text-white" title="Non lus">
                        {c.nonLus}
                      </span>
                    )}
                    <Statut c={c} />
                  </span>
                  <span className="mt-1 block truncate text-[12.5px] text-muted">
                    {c.apercuDe && c.apercuDe !== "visiteur" ? `${AUTEURS[c.apercuDe as keyof typeof AUTEURS]} : ` : ""}
                    {c.apercu}
                  </span>
                  <span className="mt-1 flex justify-between gap-2 text-[11.5px] text-muted">
                    <span className="truncate">{c.motif ?? ""}</span>
                    <span className="whitespace-nowrap">{heure(c.dernierLe)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {pages > 1 && (
          <div className="mt-3 flex items-center justify-between text-[12.5px] text-muted">
            <Bouton disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              Plus récentes
            </Bouton>
            {page + 1} / {pages}
            <Bouton disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
              Plus anciennes
            </Bouton>
          </div>
        )}
      </div>

      {choisie ? (
        <FilOuvert key={choisie} id={choisie} onFermer={() => onChoisir(null)} onChange={relever} />
      ) : (
        <div className="hidden place-items-center rounded-2xl border border-dashed border-line px-6 py-16 text-center text-[13px] text-muted lg:grid">
          Choisissez une conversation pour la lire et y répondre.
        </div>
      )}
    </div>
  );
}

function FilOuvert({ id, onFermer, onChange }: { id: string; onFermer: () => void; onChange: () => Promise<void> }) {
  const [fil, setFil] = useState<Fil | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [saisie, setSaisie] = useState("");
  const [occupe, setOccupe] = useState(false);
  const zone = useRef<HTMLDivElement>(null);
  const dernier = useRef(0);

  const relever = useCallback(async () => {
    const r = await appeler<{ conversation: Fil; messages: Message[] }>(`conversations?id=${id}&apres=${dernier.current}`);
    if (r.erreur) setErreur(r.erreur);
    if (!r.donnees) return;
    const { conversation, messages: recus } = r.donnees;
    // Affichés, donc lus : le visiteur n'attend plus qu'on ouvre son fil.
    if (conversation.nonLus > 0) {
      void appeler("conversations", "POST", { id, action: "lire" });
    }
    setFil(conversation);
    // Deux relèves peuvent se croiser : le rang écarte les doublons.
    setMessages((m) => {
      const max = m.length ? m[m.length - 1].rang : 0;
      const nouveaux = recus.filter((x) => x.rang > max);
      return nouveaux.length ? [...m, ...nouveaux] : m;
    });
    if (recus.length) dernier.current = Math.max(dernier.current, recus[recus.length - 1].rang);
  }, [id]);

  useEffect(() => {
    void (async () => {
      await relever();
    })();
    const minuteur = setInterval(() => {
      if (!document.hidden) void relever();
    }, RELEVE_MS);
    return () => clearInterval(minuteur);
  }, [relever]);

  useEffect(() => {
    if (zone.current) zone.current.scrollTop = zone.current.scrollHeight;
  }, [messages]);

  const agir = async (action: string, message?: string) => {
    setOccupe(true);
    setErreur(null);
    const r = await appeler("conversations", "POST", { id, action, message });
    setOccupe(false);
    if (r.erreur) return setErreur(r.erreur);
    if (message) setSaisie("");
    await Promise.all([relever(), onChange()]);
  };

  if (!fil) {
    return erreur ? <EtatErreur message={erreur} onReessayer={onFermer} /> : <Squelette className="h-[420px] rounded-2xl" />;
  }
  const aMoi = fil.statut === "humain" && fil.agent === "vous";
  return (
    <section
      aria-label={`Conversation avec ${fil.visiteur}`}
      className="flex h-[calc(74dvh/var(--zoom-page,1))] min-h-[420px] flex-col rounded-2xl border border-line bg-white"
    >
      <header className="border-b border-line p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onFermer}
            aria-label="Retour à la liste"
            className="grid h-10 w-10 place-items-center rounded-lg text-[18px] text-muted hover:bg-bg lg:hidden"
          >
            ←
          </button>
          <b className="min-w-0 flex-1 truncate text-[15px] font-extrabold">{fil.visiteur}</b>
          <Statut c={fil} />
        </div>
        <p className="mt-1 text-[12px] text-muted">
          Ouverte le {heure(fil.creeLe)}
          {fil.page && (
            <>
              {" "}depuis{" "}
              <Link href={fil.page} target="_blank" className="font-semibold text-teal hover:underline">
                {fil.page}
              </Link>
            </>
          )}
          {fil.motif && ` · Motif : ${fil.motif}`}
          {fil.agent && ` · Suivie par ${fil.agent}`}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {!aMoi && (
            <Bouton style="principal" disabled={occupe} onClick={() => void agir("prendre")}>
              Prendre la main
            </Bouton>
          )}
          {(fil.statut === "humain" || fil.statut === "attente_humain") && (
            <Bouton disabled={occupe} onClick={() => void agir("rendre_ia")}>
              Rendre à l’IA
            </Bouton>
          )}
          {fil.statut !== "resolue" && (
            <Bouton disabled={occupe} onClick={() => void agir("resoudre")}>
              Marquer résolue
            </Bouton>
          )}
        </div>
      </header>

      <div ref={zone} role="log" aria-label="Messages" tabIndex={0} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {messages.map((m) => {
          const equipe = m.role !== "visiteur";
          return (
            <div key={m.rang} className={`flex ${equipe ? "justify-end" : ""}`}>
              <div
                className={`chat-riche max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed text-ink [overflow-wrap:anywhere] ${
                  m.role === "humain" ? "bg-teal-soft" : m.role === "visiteur" ? "bg-bg" : "border border-line"
                }`}
              >
                <small className="mb-0.5 block text-[11px] font-bold text-muted">
                  {AUTEURS[m.role]} · {heure(m.cree_le)}
                </small>
                {m.piece && <PieceMessage piece={m.piece} url={`/api/admin/chatbot/fichier?rang=${m.rang}`} />}
                {equipe ? <TexteRiche texte={m.contenu} onLien={() => {}} /> : m.contenu && <p className="whitespace-pre-wrap">{m.contenu}</p>}
                {m.outils.length > 0 && (
                  <small className="mt-1.5 block text-[11px] text-muted">
                    🔎 {m.outils.map((o) => NOMS_OUTILS[o] ?? o).join(", ")}
                  </small>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <form
        className="space-y-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (saisie.trim() && !occupe) void agir("repondre", saisie.trim());
        }}
      >
        <Erreur texte={erreur} />
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={saisie}
            maxLength={2000}
            onChange={(e) => setSaisie(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            aria-label="Votre réponse"
            placeholder={aMoi ? "Votre réponse…" : "Répondre prend la main : l’IA se tait."}
            className={`${CHAMP} resize-none`}
          />
          <Bouton type="submit" style="principal" className="flex-none" disabled={occupe || !saisie.trim()}>
            Envoyer
          </Bouton>
        </div>
      </form>
    </section>
  );
}
