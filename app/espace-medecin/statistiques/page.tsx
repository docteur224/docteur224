"use client";

import MedecinShell from "@/components/medecin/MedecinShell";
import { formatPourcent } from "@/components/assistant/FenetresSuivi";
import { Etoiles } from "@/components/patient/Avis";
import {
  Attente, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Indicateur, Indicateurs,
} from "@/components/vitalis/base";
import { GrapheBarres } from "@/components/vitalis/graphes";
import {
  Calendar, CalendarCheck, CalendarX, Lock, MessageSquare, ScrollText, Star, TrendingUp, UserX,
} from "@/components/vitalis/icones";
import { useAvisRecus } from "@/lib/avis";
import { capitaliser, formatDateCourte, formatDateIntl } from "@/lib/dates";
import { formatNote } from "@/lib/format";
import { useContextePro } from "@/lib/pro";
import { tauxNoShowMois } from "@/lib/suivi-absence";
import { moisAbrege, useRdvMensuels } from "@/lib/suivi-absence-donnees";

/*
 * Chiffres du mois et tendance, sur la même série que le tableau de bord et le
 * suivi d'absence (`rdv_mensuel_medecin`). Un taux sans rendez-vous à mesurer
 * est absent, pas nul ; « RDV ce mois » compte les rendez-vous non annulés ;
 * la présence se calcule sur les rendez-vous terminés.
 */
export default function StatistiquesMedecin() {
  const { medecin, medecinId, role, chargement: contexte } = useContextePro();
  const serie = useRdvMensuels(medecinId ?? undefined, 6);
  const recus = useAvisRecus();
  const { mois } = serie;
  const chargement = serie.chargement || (contexte && !medecinId);
  const panne = serie.erreur || (!contexte && !medecinId);

  const courant = mois.at(-1);
  const precedent = mois.at(-2);
  const absence = tauxNoShowMois(courant);
  const tenus = (m?: (typeof mois)[number]) => (m ? m.total - m.annules : 0);
  const evolution = tenus(precedent) > 0 ? Math.round(((tenus(courant) - tenus(precedent)) / tenus(precedent)) * 100) : null;
  // Le mois en cours, incomplet, tirerait la moyenne vers le bas.
  const revolus = mois.slice(0, -1);
  const moyenne = revolus.length ? Math.round(revolus.reduce((s, m) => s + tenus(m), 0) / revolus.length) : null;

  /** `sinon` dit pourquoi un chiffre manque quand la lecture a réussi. */
  const chiffre = (valeur: number | string | null, precision?: string, sinon?: string) => ({
    valeur: panne ? null : valeur, chargement,
    precision: chargement ? undefined : panne ? "Lecture impossible" : valeur === null ? sinon : precision,
  });
  const nomLong = (iso: string) => capitaliser(formatDateIntl(`${iso}T12:00:00`, { month: "long", year: "numeric" }));
  // La base ne rend les avis qu'au titulaire : pour l'assistant(e), zéro serait faux.
  const ferme = role === "assistant";
  const commentes = recus.avis.filter((a) => a.commentaire.trim()).slice(0, 3);

  return (
    <MedecinShell refondu>
      <EnTetePage titre="Statistiques" description="Vos chiffres du mois et leur tendance">
        <BoutonLien icone={UserX} href="/espace-medecin/suivi-absence">Suivi d’absence</BoutonLien>
      </EnTetePage>

      <Indicateurs quatre>
        <Indicateur libelle="RDV ce mois" icone={Calendar} {...chiffre(tenus(courant), "Hors annulés")} />
        <Indicateur
          libelle="Taux de présence" icone={CalendarCheck}
          {...chiffre(absence === null ? null : formatPourcent(1 - absence), "Rendez-vous terminés du mois", "Aucun rendez-vous terminé ce mois")}
        />
        <Indicateur
          libelle="Taux d’annulation" icone={CalendarX}
          {...chiffre(courant?.total ? formatPourcent(courant.annules / courant.total) : null, "Ce mois", "Aucun rendez-vous ce mois")}
        />
        <Indicateur
          libelle="Note moyenne" icone={Star} chargement={!medecin && contexte} valeur={medecin?.note ? formatNote(medecin.note) : null}
          precision={!medecin ? undefined : medecin.note ? "Sur 5, avis publiés" : "Aucun avis publié"}
        />
        <Indicateur
          libelle="Évolution" icone={TrendingUp}
          {...chiffre(
            evolution === null ? null : `${evolution > 0 ? "+" : evolution < 0 ? "−" : ""}${Math.abs(evolution)}\u00a0%`,
            "RDV par rapport au mois dernier", "Aucun rendez-vous le mois dernier"
          )}
        />
        <Indicateur libelle="Moyenne mensuelle" icone={ScrollText} {...chiffre(moyenne, "RDV par mois, hors mois en cours")} />
        <Indicateur libelle="Non honorés ce mois" icone={UserX} {...chiffre(courant?.absents ?? 0)} />
        <Indicateur
          libelle="Avis reçus" icone={MessageSquare} chargement={role === null || (!ferme && recus.chargement)}
          valeur={ferme || recus.erreur ? null : recus.avis.length}
          precision={ferme ? "Réservé au médecin" : recus.erreur ? "Lecture impossible" : undefined}
        />
      </Indicateurs>

      <Carte titre="Rendez-vous par mois" description="Six derniers mois, annulés compris" corps={!panne}>
        {chargement ? <Attente hauteur={220} /> : panne ? (
          <EtatErreur titre="Les statistiques n’ont pas pu être chargées" reessayer={serie.recharger} />
        ) : mois.every((m) => m.total === 0) ? (
          <EtatVide icone={Calendar} titre="Aucun rendez-vous sur les six derniers mois" />
        ) : (
          <GrapheBarres
            titre="Rendez-vous par mois" unite="rendez-vous" pluriel="rendez-vous" colonne="Mois"
            points={mois.map((m) => ({
              court: moisAbrege(m.mois), libelle: nomLong(m.mois), valeur: m.total,
              detail: [{ titre: "Honorés", valeur: m.honores }, { titre: "Non honorés", valeur: m.absents }, { titre: "Annulés", valeur: m.annules }],
            }))}
          />
        )}
      </Carte>

      <Carte
        titre="Derniers avis patients" corps={false}
        action={!ferme && commentes.length > 0 && <BoutonLien href="/espace-medecin/avis">Voir les avis</BoutonLien>}
      >
        {role === null || (!ferme && recus.chargement) ? (
          <div className="vt-ligne"><Attente hauteur={120} /></div>
        ) : ferme ? (
          <EtatVide icone={Lock} titre="Réservé au médecin">Les avis des patients ne sont accessibles qu’au médecin titulaire du compte.</EtatVide>
        ) : recus.erreur ? (
          <EtatErreur titre="Les avis n’ont pas pu être chargés" reessayer={recus.recharger} />
        ) : commentes.length === 0 ? (
          <EtatVide icone={Star} titre="Aucun avis commenté pour le moment" />
        ) : (
          <ul className="vt-pieces">
            {commentes.map((a) => (
              <li key={a.id}>
                <div className="vt-piece-texte">
                  <Etoiles note={a.note} />
                  <p className="vt-meta">{a.auteur} · {formatDateCourte(a.creeLe.slice(0, 10))}</p>
                  <p className="vt-texte-libre">{a.commentaire}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Carte>
    </MedecinShell>
  );
}
