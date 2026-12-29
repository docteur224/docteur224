"use client";

import { FicheAbsente } from "@/components/etablissement/communs";
import EtablissementShell from "@/components/etablissement/EtablissementShell";
import {
  Attente, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Indicateur, Indicateurs,
} from "@/components/vitalis/base";
import { GrapheBarres } from "@/components/vitalis/graphes";
import { Calendar, CalendarCheck, CalendarX, Stethoscope } from "@/components/vitalis/icones";
import { formatDateIntl } from "@/lib/dates";
import {
  formatTaux, libelleMois, useEtablissementConnecte, useMedecinsRattaches, useStatistiquesEtablissement,
} from "@/lib/etablissement";

/*
 * Statistiques consolidées. Tous les chiffres viennent de
 * `statistiques_etablissement` (migration 0054), qui ne rend que des agrégats.
 * Pas de taux d'occupation : il faudrait régénérer les créneaux théoriques de
 * chaque médecin.
 */
export default function StatistiquesEtablissement() {
  const { etablissement, chargement, erreur, recharger } = useEtablissementConnecte();
  const medecins = useMedecinsRattaches(etablissement?.id);
  const { stats, ...lecture } = useStatistiquesEtablissement(etablissement?.id);

  if (!chargement && !etablissement) return <FicheAbsente erreur={erreur} recharger={recharger} />;

  const rdvDe = (id: string) => stats?.parMedecin[id] ?? 0;
  const classement = [...medecins.rattaches].sort((a, b) => rdvDe(b.id) - rdvDe(a.id));
  const maxRdv = Math.max(1, ...classement.map((m) => rdvDe(m.id)));

  const panne = lecture.erreur ? "Lecture impossible" : undefined;
  /** Un taux sans rendez-vous à mesurer est absent, pas nul. */
  const taux = (valeur: number | null | undefined, precision: string) => ({
    valeur: valeur == null ? null : formatTaux(valeur),
    precision: panne ?? (valeur === null ? "Aucun rendez-vous à mesurer" : precision),
    chargement: lecture.chargement,
  });

  return (
    <EtablissementShell>
      <EnTetePage titre="Statistiques" description="Activité consolidée de tous les médecins rattachés" />

      <Indicateurs>
        <Indicateur libelle="RDV ce mois" icone={Calendar} valeur={stats?.rdvMois ?? null} precision={panne} chargement={lecture.chargement} />
        <Indicateur
          libelle="Médecins rattachés" icone={Stethoscope} chargement={medecins.chargement}
          valeur={medecins.erreur ? null : medecins.rattaches.length} precision={medecins.erreur ? "Lecture impossible" : undefined}
        />
        <Indicateur libelle="Taux d’honorés" icone={CalendarCheck} {...taux(stats?.tauxHonores, "Rendez-vous passés")} />
        <Indicateur libelle="Taux d’annulation" icone={CalendarX} {...taux(stats?.tauxAnnulation, "Depuis l’ouverture")} />
      </Indicateurs>

      <Carte titre="Rendez-vous par mois" description="Six derniers mois, tous médecins confondus" corps={!lecture.erreur}>
        {lecture.chargement ? <Attente hauteur={220} /> : !stats ? (
          <EtatErreur titre="Les statistiques n’ont pas pu être chargées" reessayer={lecture.recharger} />
        ) : (
          <GrapheBarres
            titre="Rendez-vous par mois" unite="rendez-vous" pluriel="rendez-vous" colonne="Mois"
            points={stats.parMois.map((m) => ({
              court: libelleMois(m.mois),
              libelle: formatDateIntl(`${m.mois}-01T12:00:00`, { month: "long", year: "numeric" }),
              valeur: m.total,
            }))}
          />
        )}
      </Carte>

      <Carte titre="Activité par médecin" description="Rendez-vous de cette semaine" corps={classement.length > 0 && !!stats}>
        {lecture.chargement || medecins.chargement ? (
          [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={36} /></div>)
        ) : medecins.erreur || !stats ? (
          <EtatErreur
            titre="L’activité des médecins n’a pas pu être chargée"
            reessayer={() => {
              medecins.recharger();
              lecture.recharger();
            }}
          />
        ) : classement.length === 0 ? (
          <EtatVide
            icone={Stethoscope} titre="Aucun médecin rattaché"
            action={<BoutonLien href="/espace-etablissement/medecins">Inviter un médecin</BoutonLien>}
          >
            Son activité apparaîtra ici dès qu’il aura accepté.
          </EtatVide>
        ) : (
          <ul className="vt-classement">
            {classement.map((m) => (
              <li key={m.id}>
                <span><span className="vt-fort">{m.nom}</span>{m.specialite && <span className="vt-meta vt-ligne-seconde">{m.specialite}</span>}</span>
                <b className="vt-num">{rdvDe(m.id)} RDV</b>
                <span className="vt-progression" aria-hidden="true"><span style={{ width: `${(rdvDe(m.id) / maxRdv) * 100}%` }} /></span>
              </li>
            ))}
          </ul>
        )}
      </Carte>
    </EtablissementShell>
  );
}
