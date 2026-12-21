"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import {
  calculerAge,
  capitaliser,
  depuisISO,
  formatDateCourte,
  JOURS_LONGS,
  MOIS_LONGS,
  versISO,
} from "@/lib/dates";
import type { RdvAgenda } from "@/lib/pro";
import type { ConversationMedecin } from "@/lib/conversations";
import type { Transmission } from "@/lib/transmissions";
import { Squelette } from "@/components/ui/Squelette";
import { statutAffiche } from "@/lib/statuts-rdv";

/*
 * Deux cartes d'activité du tableau de bord PRO (web), reprises de la maquette
 * cible : « Prochains rendez-vous » et « À traiter ». Reproduisent la mise en
 * page du concurrent, mais avec les DONNÉES RÉELLES de Docteur224 — pas de
 * statut « reconfirmé » ni de « téléexpertise » qui n'existent pas ici.
 *
 * Présentation pure : chaque page (médecin, assistant) lui passe les données
 * qu'elle a le droit de lire. L'assistant n'a pas de correspondance : sa carte
 * « À traiter » ne reçoit donc que des messages.
 */

/* ===== Initiales d'un nom (« Dr Lise MARCHAND » → « LM »), titres ignorés ===== */
const TITRES = new Set(["dr", "dre", "pr", "m", "mme", "mlle"]);
function initiales(nom: string): string {
  const mots = nom
    .split(/\s+/)
    .filter((m) => m && !TITRES.has(m.toLowerCase().replace(/\.$/, "")));
  const lettres = mots
    .slice(0, 2)
    .map((m) => m[0]?.toUpperCase() ?? "")
    .join("");
  return lettres || nom.slice(0, 2).toUpperCase();
}

/* ===== « Mardi 22 septembre » (sans l'année, comme la maquette) ===== */
function libelleJour(iso: string): string {
  const d = depuisISO(iso);
  return `${capitaliser(JOURS_LONGS[d.getDay()])} ${d.getDate()} ${MOIS_LONGS[d.getMonth()]}`;
}

/* ===== « 8 h 47 » si aujourd'hui, sinon « 22/09/2026 » ===== */
function quandCourt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (versISO(d) === versISO(new Date())) {
    return `${String(d.getHours()).padStart(2, "0")} h ${String(d.getMinutes()).padStart(2, "0")}`;
  }
  return formatDateCourte(versISO(d));
}

/* ===================================================================== */
/*  CARTE « Prochains rendez-vous »                                       */
/* ===================================================================== */

/* Libellé + teinte du badge de statut, côté praticien. Exporté : la source
   unique des badges de statut pour les tableaux de bord médecin/assistant. */
export const STATUT_RDV: Record<string, { t: string; c: string }> = {
  confirme: { t: "Confirmé", c: "bg-green-soft text-green" },
  en_attente: { t: "À confirmer", c: "bg-amber-soft text-amber" },
  present: { t: "Présent", c: "bg-teal-soft text-teal" },
  honore: { t: "Honoré", c: "bg-green-soft text-green" },
  absent: { t: "Non honoré", c: "bg-red-soft text-red" },
  // Demande non traitée dans les 72 h, clôturée (0101) — gris neutre.
  expiree: { t: "Expirée", c: "bg-bg text-muted" },
  // État DÉDUIT : un rendez-vous passé que personne n'a tranché n'est plus
  // « à confirmer » (c'est du futur), il attend d'être qualifié (voir
  // statutAffiche, lib/statuts-rdv) — orange, comme la source unique.
  a_qualifier: { t: "À qualifier", c: "bg-orange-soft text-orange" },
};

function LigneRdv({ rdv, passe, href }: { rdv: RdvAgenda; passe?: boolean; href?: string }) {
  // Statut DÉDUIT, pas le brut : un rendez-vous passé resté « en attente » ou
  // « confirmé » s'affiche « À qualifier », non « À confirmer » / « Confirmé »
  // (règle 0101). statutAffiche laisse intacts les faits acquis (honoré,
  // absent, annulé, présent, expiré).
  const st = STATUT_RDV[statutAffiche(rdv)] ?? { t: rdv.statut, c: "bg-bg text-muted" };
  const age = rdv.dateNaissance ? `${calculerAge(rdv.dateNaissance)} ans` : null;
  const detail = [rdv.motif || "Consultation", age].filter(Boolean).join(" · ");
  const classe = `grid grid-cols-[62px_1fr_auto] items-center gap-4 border-b border-line px-5 py-[13px] last:border-b-0 ${
    passe ? "opacity-60" : ""
  }${href ? " cursor-pointer hover:bg-bg" : ""}`;
  const contenu = (
    <>
      <div className="text-sm font-extrabold text-blue">{rdv.heure}</div>
      <div className="min-w-0">
        <b className="block truncate text-[13.5px] font-extrabold">{rdv.beneficiaire}</b>
        <small className="flex items-center gap-[6px] text-xs text-muted">
          {rdv.lieu === "domicile" && <span aria-hidden>🏠</span>}
          <span className="truncate">{detail}</span>
        </small>
      </div>
      <span
        className={`rounded-lg px-[10px] py-[5px] text-[10.5px] font-extrabold uppercase tracking-[.03em] ${st.c}`}
      >
        {st.t}
      </span>
    </>
  );
  // Cliquable seulement si la page a fourni un lien de fiche : le médecin
  // ouvre le dossier, l'assistant (sans lien) garde des lignes inertes.
  return href ? (
    <Link href={href} className={classe} aria-label={`Ouvrir la fiche de ${rdv.beneficiaire}`}>
      {contenu}
    </Link>
  ) : (
    <div className={classe}>{contenu}</div>
  );
}

export function CarteProchainsRdv({
  rdvs,
  demandesEnAttente,
  lienAgenda,
  chargement,
  lienFiche,
}: {
  rdvs: RdvAgenda[];
  demandesEnAttente: number;
  lienAgenda: string;
  chargement: boolean;
  /** Construit l'URL de la fiche d'un patient à partir de son rendez-vous
   *  (clé de dossier + id du RDV cliqué). Fourni par le médecin seulement :
   *  sans lui, les lignes ne sont pas cliquables (l'assistant n'a pas accès
   *  aux dossiers). */
  lienFiche?: (rdv: RdvAgenda) => string;
}) {
  const today = versISO(new Date());
  const maintenant = new Date();
  const now = `${String(maintenant.getHours()).padStart(2, "0")}:${String(
    maintenant.getMinutes()
  ).padStart(2, "0")}`;

  const actifs = rdvs.filter((r) => r.statut !== "annule");
  // Onglets : aujourd'hui, puis le prochain jour qui porte un rendez-vous.
  const prochainAutreJour = actifs
    .filter((r) => r.date > today)
    .sort((a, b) => `${a.date}${a.heure}`.localeCompare(`${b.date}${b.heure}`))[0]?.date;
  const jours = [today, ...(prochainAutreJour ? [prochainAutreJour] : [])];

  const [jourChoisi, setJourChoisi] = useState(today);
  const jour = jourChoisi;
  const [voirPasses, setVoirPasses] = useState(false);
  // Sélecteur de date libre : on ne propose que la fenêtre réellement chargée
  // par useAgenda (aujourd'hui → +30 j), sinon on afficherait « aucun RDV »
  // pour une date dont les rendez-vous ne sont tout simplement pas chargés.
  const refDate = useRef<HTMLInputElement>(null);
  const maxISO = versISO(new Date(maintenant.getTime() + 30 * 86400000));
  const estPreset = jours.includes(jour);

  const duJour = actifs
    .filter((r) => r.date === jour)
    .sort((a, b) => a.heure.localeCompare(b.heure));
  const passes = jour === today ? duJour.filter((r) => r.heure < now) : [];
  const aVenir = jour === today ? duJour.filter((r) => r.heure >= now) : duJour;
  const annules = rdvs.filter((r) => r.date === jour && r.statut === "annule").length;

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white">
      <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <div className="text-sm font-extrabold">Prochains rendez-vous</div>
          <small className="text-xs text-muted">
            {chargement
              ? "…"
              : `${libelleJour(jour)} · ${duJour.length} rendez-vous${
                  annules ? `, ${annules} annulé${annules > 1 ? "s" : ""}` : ""
                }`}
          </small>
        </div>
        <div className="flex flex-none items-center gap-1 rounded-[11px] bg-bg p-1">
          {jours.map((j) => (
            <button
              key={j}
              type="button"
              onClick={() => {
                setJourChoisi(j);
                setVoirPasses(false);
              }}
              className={`rounded-[8px] px-[11px] py-[6px] text-[11.5px] font-bold transition-colors ${
                j === jour ? "bg-white text-blue shadow-sm" : "text-muted hover:text-blue"
              }`}
            >
              {j === today ? "Aujourd'hui" : libelleJour(j)}
            </button>
          ))}
          {/* Choisir une autre date : les RDV de ce jour s'affichent alors. */}
          <div className="relative">
            <button
              type="button"
              aria-label="Choisir une date"
              title="Choisir une date"
              onClick={() => {
                const input = refDate.current;
                if (!input) return;
                try {
                  input.showPicker();
                } catch {
                  input.focus();
                  input.click();
                }
              }}
              className={`grid h-[27px] w-[30px] place-items-center rounded-[8px] text-[14px] transition-colors ${
                estPreset ? "text-muted hover:text-blue" : "bg-white text-blue shadow-sm"
              }`}
            >
              📅
            </button>
            <input
              ref={refDate}
              type="date"
              value={jour}
              min={today}
              max={maxISO}
              onChange={(e) => {
                if (e.target.value) {
                  setJourChoisi(e.target.value);
                  setVoirPasses(false);
                }
              }}
              aria-hidden
              tabIndex={-1}
              className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
            />
          </div>
        </div>
      </div>

      {chargement ? (
        <div className="space-y-2 px-5 py-[14px]">
          <Squelette className="h-10 rounded-lg" />
          <Squelette className="h-10 rounded-lg" />
        </div>
      ) : (
        <>
          {passes.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setVoirPasses((v) => !v)}
                className="flex w-full items-center justify-between gap-3 border-b border-line bg-bg px-5 py-[11px] text-left"
              >
                <span className="min-w-0 truncate text-[12.5px] text-muted">
                  <b className="font-extrabold text-ink">{passes.length} rendez-vous passé{passes.length > 1 ? "s" : ""}</b>
                  {"  "}
                  {passes.map((r) => r.beneficiaire).join(", ")}
                </span>
                <span className="flex-none text-[12px] font-extrabold text-teal">
                  {voirPasses ? "Masquer" : "Afficher"}
                </span>
              </button>
              {voirPasses &&
                passes.map((r) => (
                  <LigneRdv key={r.id} rdv={r} passe href={lienFiche?.(r)} />
                ))}
            </>
          )}

          {aVenir.map((r) => (
            <LigneRdv key={r.id} rdv={r} href={lienFiche?.(r)} />
          ))}
          {aVenir.length === 0 && passes.length === 0 && (
            <p className="px-5 py-[14px] text-[13px] text-muted">
              Aucun rendez-vous {jour === today ? "à venir aujourd’hui" : "ce jour-là"}.
            </p>
          )}
        </>
      )}

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-line px-5 py-[13px]">
        <span className="text-[12.5px] text-muted">
          {chargement
            ? "…"
            : `${demandesEnAttente} patient${demandesEnAttente > 1 ? "s" : ""} en attente de rendez-vous`}
        </span>
        <Link href={lienAgenda} className="flex-none text-[12.5px] font-extrabold text-teal">
          Voir l’agenda →
        </Link>
      </div>
    </div>
  );
}

/* ===================================================================== */
/*  CARTE « À traiter »                                                   */
/* ===================================================================== */

export interface ItemATraiter {
  id: string;
  categorie: string;
  titre: string;
  sousTitre: string;
  urgent: boolean;
  quand: string;
  compteur: number;
  href: string;
}

/** Messages non lus → éléments à traiter. */
export function messagesATraiter(
  conversations: ConversationMedecin[],
  lienMessagerie: string
): ItemATraiter[] {
  return conversations
    .filter((c) => c.nonLus > 0)
    .map((c) => ({
      id: `msg-${c.patientId}`,
      categorie: "Message",
      titre: c.patient,
      sousTitre: c.objet || c.dernierMessage,
      urgent: false,
      quand: c.dernierLe,
      compteur: c.nonLus,
      href: lienMessagerie,
    }));
}

/** Correspondance reçue non lue → éléments à traiter (adressage de dossiers). */
export function correspondanceATraiter(
  transmissions: Transmission[],
  lienCorrespondance: string
): ItemATraiter[] {
  return transmissions
    .filter((t) => t.statut === "envoyee")
    .map((t) => ({
      id: `cor-${t.id}`,
      categorie: "Adressage",
      titre: t.patientNom || t.pourQui || "Dossier adressé",
      sousTitre: `Adressé par ${t.confrere}${t.motif ? ` · ${t.motif}` : ""}`,
      urgent: t.urgence === "prioritaire",
      quand: t.creeLe,
      compteur: Math.max(1, t.documents.length),
      href: lienCorrespondance,
    }));
}

/** Tri commun : l'urgent d'abord, puis le plus récent. */
export function trierATraiter(items: ItemATraiter[]): ItemATraiter[] {
  return [...items].sort((a, b) => {
    if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
    return b.quand.localeCompare(a.quand);
  });
}

export function CarteATraiter({
  items,
  lienMessagerie,
  chargement,
  max = 4,
}: {
  items: ItemATraiter[];
  lienMessagerie: string;
  chargement: boolean;
  max?: number;
}) {
  const total = items.length;
  const urgents = items.filter((i) => i.urgent).length;
  const visibles = items.slice(0, max);
  const reste = total - visibles.length;

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white">
      <div className="border-b border-line px-5 py-4">
        <div className="flex items-center gap-2 text-sm font-extrabold">
          À traiter
          <span className="rounded-[20px] bg-amber-soft px-[9px] py-[2px] text-[11px] font-bold text-amber">
            {chargement ? "…" : total}
          </span>
        </div>
        <small className="text-xs text-muted">
          {chargement
            ? "…"
            : total === 0
              ? "Rien à traiter pour le moment. 👍"
              : `${total} élément${total > 1 ? "s" : ""} à traiter${
                  urgents ? `, dont ${urgents} urgent${urgents > 1 ? "s" : ""}. L’urgent d’abord.` : "."
                }`}
        </small>
      </div>

      {chargement ? (
        <div className="space-y-2 px-5 py-[14px]">
          <Squelette className="h-[52px] rounded-lg" />
          <Squelette className="h-[52px] rounded-lg" />
        </div>
      ) : (
        visibles.map((it) => (
          <Link
            key={it.id}
            href={it.href}
            className="flex items-center gap-3 border-b border-line px-5 py-[13px] last:border-b-0 hover:bg-bg"
          >
            <span
              className={`grid h-10 w-10 flex-none place-items-center rounded-[11px] border-l-[3px] text-[12.5px] font-extrabold ${
                it.urgent
                  ? "border-red bg-red-soft text-red"
                  : "border-teal bg-teal-soft text-blue"
              }`}
              aria-hidden
            >
              {initiales(it.titre)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <b className="truncate text-[13.5px] font-extrabold">{it.titre}</b>
                <span className="ml-auto flex-none text-[11px] font-semibold text-muted">
                  {quandCourt(it.quand)}
                </span>
              </div>
              <small className="block truncate text-xs text-muted">{it.sousTitre}</small>
              <div className="mt-[3px] flex items-center gap-2">
                <span className="rounded-[6px] bg-bg px-[7px] py-[1px] text-[10.5px] font-bold text-muted">
                  {it.categorie}
                </span>
                {it.urgent && (
                  <span className="rounded-[6px] bg-red-soft px-[7px] py-[1px] text-[10.5px] font-extrabold uppercase text-red">
                    Urgent
                  </span>
                )}
              </div>
            </div>
            <span className="grid h-6 min-w-6 flex-none place-items-center rounded-full bg-teal px-[6px] text-[11px] font-extrabold text-white">
              {it.compteur}
            </span>
          </Link>
        ))
      )}

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-line px-5 py-[13px]">
        <span className="text-[12.5px] text-muted">
          {chargement ? "…" : reste > 0 ? `${reste} autre${reste > 1 ? "s" : ""} élément${reste > 1 ? "s" : ""}` : ""}
        </span>
        <Link href={lienMessagerie} className="flex-none text-[12.5px] font-extrabold text-teal">
          Ouvrir la messagerie →
        </Link>
      </div>
    </div>
  );
}
