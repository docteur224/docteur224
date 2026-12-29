"use client";

import { useRef, useState } from "react";
import AssistantShell from "@/components/assistant/AssistantShell";
import Conges from "@/components/assistant/Conges";
import { lisible, useCreneauxDuJour } from "@/components/assistant/communs";
import { Attente, Bouton, BoutonIcone, Carte, EnTetePage, EtatErreur, Message } from "@/components/vitalis/base";
import { Valeur } from "@/components/vitalis/champs";
import { ChevronLeft, ChevronRight } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  JOURS_COURTS, capitaliser, creneauPasse, depuisISO, formatDateLongue, jourPasse, versISO,
} from "@/lib/dates";
import type { EtatCreneau } from "@/lib/donnees";
import { basculerCreneau, useContextePro } from "@/lib/pro";

/*
 * Créneaux et congés du médecin. La permission « Ouvrir / fermer des créneaux »
 * vaut pour les deux : poser un congé et fermer une journée à la main sont le
 * même geste. La base refuse l'écriture si elle n'est pas accordée.
 */
const MOTS = { ouvert: "Ouvert", ferme: "Fermé", reserve: "Réservé", passe: "Passé" };

export default function CreneauxAssistant() {
  const { medecinId, medecin, permissions, role } = useContextePro();
  const [dateISO, setDateISO] = useState(() => versISO(new Date()));
  const { creneaux, chargement, erreur, recharger } = useCreneauxDuJour(dateISO);
  /** Ce qui vient d'être enregistré, par « jour heure », en attendant la relecture. */
  const [poses, setPoses] = useState<Record<string, EtatCreneau>>({});
  /** Plusieurs créneaux peuvent partir de suite ; le même, une fois à la fois. */
  const [envois, setEnvois] = useState<string[]>([]);
  const partis = useRef(new Set<string>());
  const [annonce, setAnnonce] = useState("");

  const peutModifier = permissions.gererCreneaux;
  const allerAu = (iso: string) => {
    setDateISO(iso);
    setPoses({});
    setAnnonce("");
  };
  const lundi = depuisISO(dateISO);
  lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7));
  const semaine = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(lundi);
    d.setDate(lundi.getDate() + i);
    return d;
  });
  const changerSemaine = (sens: number) => {
    const d = depuisISO(dateISO);
    d.setDate(d.getDate() + sens * 7);
    allerAu(versISO(d));
  };

  async function basculer(heure: string, statut: EtatCreneau) {
    const cle = `${dateISO} ${heure}`;
    if (!medecinId || partis.current.has(cle)) return;
    partis.current.add(cle);
    setEnvois((l) => [...l, cle]);
    const res = await basculerCreneau(medecinId, dateISO, heure, statut).catch((e: Error) => ({ erreur: e.message }));
    partis.current.delete(cle);
    setEnvois((l) => l.filter((c) => c !== cle));
    if (res.erreur) return notifier(lisible(res.erreur), "erreur");
    const nouveau = statut === "ouvert" ? "ferme" : "ouvert";
    setPoses((p) => ({ ...p, [cle]: nouveau }));
    setAnnonce(`${heure} ${MOTS[nouveau].toLowerCase()}, enregistré.`);
    recharger();
  }

  return (
    <AssistantShell>
      <EnTetePage titre="Créneaux & disponibilités" description="Ouvrez ou fermez les créneaux du médecin, et notez ses absences" />
      {role !== null && (peutModifier ? (
        <Message>
          {medecin ? `${medecin.civilite} ${medecin.prenom.charAt(0)}. ${medecin.nom}` : "Le médecin"} vous a accordé la permission de
          gérer les créneaux. Vos modifications s’enregistrent aussitôt et sont visibles par le médecin.
        </Message>
      ) : (
        <Message ton="attente" titre="Lecture seule">
          La permission « Ouvrir / fermer des créneaux » ne vous a pas été accordée par le médecin : vous consultez les créneaux
          et les absences sans pouvoir les modifier.
        </Message>
      ))}

      <Carte
        titre={capitaliser(formatDateLongue(dateISO))}
        description={
          jourPasse(dateISO) ? "Journée écoulée : consultation seule."
            : peutModifier ? "Touchez un créneau de 30 minutes pour le fermer ou le rouvrir. Un créneau réservé ne se ferme pas."
            : "Créneaux de 30 minutes."
        }
        action={
          <div className="vt-rangee">
            <BoutonIcone libelle="Semaine précédente" icone={ChevronLeft} onClick={() => changerSemaine(-1)} />
            <Bouton onClick={() => allerAu(versISO(new Date()))}>Aujourd’hui</Bouton>
            <BoutonIcone libelle="Semaine suivante" icone={ChevronRight} onClick={() => changerSemaine(1)} />
            <label className="vt-agenda-aller">
              Aller au
              <input type="date" className="vt-saisie" value={dateISO} onChange={(e) => e.target.value && allerAu(e.target.value)} />
            </label>
          </div>
        }
      >
        <div className="vt-pile">
          <div className="vt-agenda-bande" role="group" aria-label="Jour de la semaine">
            {semaine.map((d) => {
              const iso = versISO(d);
              return (
                <Valeur key={iso} actif={iso === dateISO} aria-label={formatDateLongue(iso)} onClick={() => allerAu(iso)}>
                  <small>{JOURS_COURTS[d.getDay()]}</small>
                  <b>{d.getDate()}</b>
                </Valeur>
              );
            })}
          </div>
          {chargement ? (
            <Attente hauteur={220} />
          ) : erreur ? (
            <EtatErreur titre="Les créneaux n’ont pas pu être chargés" reessayer={recharger} />
          ) : (
            <div className="vt-creneaux" role="group" aria-label="Créneaux de la journée">
              {creneaux.map((c) => {
                const statut = c.statut === "reserve" ? "reserve" : (poses[`${dateISO} ${c.heure}`] ?? c.statut);
                const etat = statut !== "reserve" && creneauPasse(dateISO, c.heure) ? "passe" : statut;
                const agissable = etat === "ouvert" || etat === "ferme";
                return (
                  <button
                    key={c.heure} type="button" className="vt-valeur" data-etat={etat} disabled={!agissable || !peutModifier}
                    aria-busy={envois.includes(`${dateISO} ${c.heure}`) || undefined}
                    aria-label={`${c.heure}, ${MOTS[etat].toLowerCase()}${agissable && peutModifier ? `. ${etat === "ouvert" ? "Fermer" : "Rouvrir"} ce créneau` : ""}`}
                    title={etat === "reserve" ? "Annulez d’abord le rendez-vous pour fermer ce créneau." : undefined}
                    onClick={() => basculer(c.heure, statut)}
                  >
                    {c.heure}
                    <small>{MOTS[etat]}</small>
                  </button>
                );
              })}
            </div>
          )}
          <p className="vt-meta" aria-live="polite">{annonce}</p>
        </div>
      </Carte>

      {/* Un congé change l'état des créneaux : la grille se relit après lui. */}
      <Conges medecinId={medecinId} peutModifier={peutModifier} apres={recharger} />
    </AssistantShell>
  );
}
