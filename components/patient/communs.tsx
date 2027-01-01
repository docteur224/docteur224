"use client";

import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import carteStyles from "./CarteRdv.module.css";
import CompteARebours, { motsJours } from "@/components/patient/CompteARebours";
import { useJoursAvant } from "@/components/mobile/NextVisitRing";
import { Statut, type Ton } from "@/components/vitalis/base";
import { Confirmation } from "@/components/vitalis/fenetres";
import {
  Ban, CalendarCheck, CalendarX, Check, ChevronRight, CircleHelp, CircleUser, Clock, House, LogOut, MapPin, Megaphone, Stethoscope, UserCheck, UserX,
  type Icone,
} from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { capitaliser, depuisISO, formatDateLongue, formatDateRelative, maintenantConakry, MOIS_COURTS } from "@/lib/dates";
import { annulerRendezVous, type RendezVousPatient } from "@/lib/patient";
import { libelleStatutPatient, statutAffiche, type StatutAffiche } from "@/lib/statuts-rdv";

/* Ce que partagent les écrans de l'espace patient. */

/** Messages bruts du navigateur ou de la base, traduits. */
export function lisible(erreur: string): string {
  if (/fetch|network|load failed/i.test(erreur)) return "La connexion a échoué. Vérifiez votre réseau, puis réessayez.";
  if (/row-level security|JWT/i.test(erreur)) return "Action refusée. Reconnectez-vous, puis réessayez.";
  return erreur;
}

/** « Moi-même, avec un proche » : pour choisir de qui l'on parle. */
export function OptionsProches({ proches }: { proches: { id: string; prenom: string; nom: string; lien: string }[] }) {
  return (
    <>
      <option value="">Moi-même</option>
      {proches.map((p) => <option key={p.id} value={p.id}>{p.prenom} {p.nom} ({p.lien.toLowerCase()})</option>)}
    </>
  );
}

/**
 * Ouvre un fichier privé, dont l'adresse n'existe qu'une fois demandée.
 * L'onglet s'ouvre dans le geste du clic, sinon le navigateur le bloque (iPhone
 * surtout) ; `opener` est coupé à la main, « noopener » priverait de l'onglet.
 */
export async function ouvrirFichier(demander: () => Promise<{ url?: string; erreur?: string }>) {
  const onglet = window.open("", "_blank");
  if (onglet) onglet.opener = null;
  const { url } = await demander().catch((): { url?: string } => ({}));
  if (!url) {
    onglet?.close();
    return notifier("Le fichier n’a pas pu être ouvert. Vérifiez votre connexion, puis réessayez.", "erreur");
  }
  if (onglet) onglet.location.href = url;
  else window.open(url, "_blank", "noopener");
}

/* ---- Rendez-vous ------------------------------------------------------------- */

const STATUTS: Record<StatutAffiche, [ton: Ton, icone: Icone]> = {
  en_attente: ["attente", Clock],
  confirme: ["succes", Check],
  present: ["info", UserCheck],
  honore: ["succes", CalendarCheck],
  absent: ["danger", UserX],
  annule: ["neutre", Ban],
  // Dit « Passé » au patient : la qualification est l'affaire du cabinet.
  a_qualifier: ["neutre", Clock],
  expiree: ["neutre", CalendarX],
  appele: ["info", Megaphone],
  en_consultation: ["info", Stethoscope],
  parti: ["neutre", LogOut],
};

export function StatutRdv({ rdv }: { rdv: RendezVousPatient }) {
  const maintenant = maintenantConakry();
  const [ton, icone] = STATUTS[statutAffiche(rdv, maintenant)] ?? ["neutre", CircleHelp];
  return <Statut ton={ton} icone={icone}>{libelleStatutPatient(rdv, maintenant)}</Statut>;
}

/** « Demain à 10:00 », ou « Mardi 5 janvier 2027 à 10:00 ». */
export function quandRdv({ date, heure }: { date: string; heure: string }): string {
  const proche = formatDateRelative(date, maintenantConakry());
  return `${/^(Auj|Dem)/.test(proche) ? proche : capitaliser(formatDateLongue(date))} à ${heure}`;
}

export function PastilleDate({ date }: { date: string }) {
  const d = depuisISO(date);
  return (
    <span className="vt-date" aria-hidden="true">
      <b>{d.getDate()}</b>
      <small>{MOIS_COURTS[d.getMonth()]}.</small>
    </span>
  );
}

/** À placer dans `<div className="vt-rdvs"><ul>…</ul></div>`. Le haut de la carte ouvre le détail. */
export function CarteRdv({
  rdv,
  actions,
  sortante = false,
  onFin,
  compteARebours = false,
}: {
  rdv: RendezVousPatient;
  actions?: ReactNode;
  /** La carte quitte la liste (annulation confirmée) : fondu-glissé. */
  sortante?: boolean;
  /** Appelé une fois le fondu terminé, pour recharger la liste. */
  onFin?: () => void;
  /** RDV à venir : anneau de compte à rebours à la place de la pastille date. */
  compteARebours?: boolean;
}) {
  const lieu = [rdv.etablissementNom, rdv.ville].filter(Boolean).join(" · ");
  // Jours avant le RDV (heure de Guinée), calculés au navigateur. Utilisés
  // seulement en mode compte à rebours ; le hook reste appelé à chaque rendu.
  const joursAvant = useJoursAvant(rdv.date);
  const rebours = compteARebours && joursAvant !== null && joursAvant >= 0;
  /* Fin du fondu pilotée par minuteur (déterministe) plutôt que par
   * transitionend, qui peut manquer quand le style change en un seul rendu.
   * La transition est toujours présente pour que le fondu s'anime. */
  useEffect(() => {
    if (!sortante) return;
    const t = setTimeout(() => onFin?.(), 300);
    return () => clearTimeout(t);
  }, [sortante, onFin]);
  return (
    <li className={sortante ? `vt-rdv ${carteStyles.sortante}` : "vt-rdv"}>
      <Link href={`/mes-rendez-vous/${rdv.id}`} className="vt-rdv-lien">
        {rebours ? <CompteARebours jours={joursAvant} /> : <PastilleDate date={rdv.date} />}
        <span className="vt-rdv-texte">
          <span className="vt-fort">{rdv.medecinNom}</span>
          <span className="vt-meta">{rdv.specialite}</span>
          <span className="vt-rdv-quand">
            {rebours && <span className="vt-fort">{motsJours(joursAvant)} · </span>}
            {quandRdv(rdv)}
          </span>
          <span className="vt-meta vt-avec-icone">
            {rdv.lieu === "domicile" ? <><House taille={16} />À domicile</> : <><MapPin taille={16} />{lieu}</>}
          </span>
          {rdv.procheId && <span className="vt-meta vt-avec-icone"><CircleUser taille={16} />Pour : {rdv.pourQui}</span>}
        </span>
        <StatutRdv rdv={rdv} />
        <ChevronRight taille={20} />
      </Link>
      {actions && (
        <div className="vt-rdv-actions" role="group" aria-label={`Actions, rendez-vous avec ${rdv.medecinNom}`}>{actions}</div>
      )}
    </li>
  );
}

export function AnnulerRdv({ rdv, onFermer, apres }: { rdv: RendezVousPatient; onFermer: () => void; apres: () => void }) {
  return (
    <Confirmation
      destructif titre={`Annuler le rendez-vous avec ${rdv.medecinNom} ?`}
      action="Annuler le rendez-vous" annuler="Garder le rendez-vous" onFermer={onFermer}
      onConfirmer={async () => {
        const { erreur } = await annulerRendezVous(rdv.id);
        if (erreur) return `Le rendez-vous n’est pas annulé. ${lisible(erreur)}`;
        notifier("Rendez-vous annulé.");
        apres();
      }}
    >
      {quandRdv(rdv)}{rdv.procheId && `, pour ${rdv.pourQui}`}. Le cabinet sera prévenu. Un rendez-vous annulé ne se
      rétablit pas : il faudra en prendre un nouveau.
    </Confirmation>
  );
}
