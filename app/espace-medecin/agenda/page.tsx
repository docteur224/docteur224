"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AgendaRestreint, StatutRdv, bornesSemaine, useAgendaAssistant } from "@/components/assistant/communs";
import DetailRdv, { heureDeFin } from "@/components/medecin/DetailRdv";
import ExporterAgenda from "@/components/medecin/ExporterAgenda";
import MedecinShell from "@/components/medecin/MedecinShell";
import {
  Attente, Bouton, BoutonIcone, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Indicateur, Indicateurs,
} from "@/components/vitalis/base";
import { Segments, Valeur } from "@/components/vitalis/champs";
import {
  Calendar, ChevronLeft, ChevronRight, CircleCheck, Clock, Download, House, Plus,
} from "@/components/vitalis/icones";
import {
  JOURS_COURTS, MOIS_COURTS, MOIS_LONGS, capitaliser, depuisISO, formatDateLongue, versISO,
} from "@/lib/dates";
import { HEURES_JOURNEE } from "@/lib/donnees";
import { useContextePro, type CreneauAgenda, type RdvAgenda } from "@/lib/pro";
import { formatTelephone } from "@/lib/rdv-utils";
import { libelleStatut, statutAffiche } from "@/lib/statuts-rdv";

/*
 * Mon agenda : ouvrir un rendez-vous, se situer dans la semaine, poser un
 * rendez-vous sur un créneau libre, exporter.
 *
 * À partir de 768 px, la semaine en grille ou la journée en liste. Sur
 * téléphone, sept colonnes seraient illisibles : toujours la journée.
 */

/** Hauteur de n créneaux de 30 minutes : 36 px chacun, 44 au doigt (vitalis.css). */
const rangees = (n: number, retrait = 0) => `calc(var(--rangee) * ${n} - ${retrait}px)`;
/** Lecture par blocs de 45 jours : passer au lendemain ne relance rien. */
const bloc = (jours: number) => Math.ceil(jours / 45) * 45;

/** Couleur d'un rendez-vous (--serie-N) : en attente, à domicile, les autres. */
const SERIE = { attente: 3, domicile: 4, autre: 1 };
const serieDe = (r: RdvAgenda) =>
  r.statut === "en_attente" ? SERIE.attente : r.lieu === "domicile" ? SERIE.domicile : SERIE.autre;

const minutesDe = (heure: string) => {
  const [h, m] = heure.slice(0, 5).split(":").map(Number);
  return h * 60 + m;
};
function decalerISO(iso: string, jours: number): string {
  const d = depuisISO(iso);
  d.setDate(d.getDate() + jours);
  return versISO(d);
}
/** « 9 – 15 novembre 2026 », ou « 30 nov. – 6 déc. 2026 » à cheval sur deux mois. */
function plageSemaine(debutISO: string, finISO: string): string {
  const [debut, fin] = [depuisISO(debutISO), depuisISO(finISO)];
  if (debut.getMonth() === fin.getMonth()) {
    return `${debut.getDate()} – ${fin.getDate()} ${MOIS_LONGS[fin.getMonth()]} ${fin.getFullYear()}`;
  }
  return `${debut.getDate()} ${MOIS_COURTS[debut.getMonth()]}. – ${fin.getDate()} ${MOIS_COURTS[fin.getMonth()]}. ${fin.getFullYear()}`;
}
const lienCreneau = (iso: string, heure: string) => `/espace-medecin/nouveau-rdv?date=${iso}&heure=${heure}`;

type Vue = "semaine" | "tout" | "rdv";

export default function AgendaMedecin() {
  const { medecin } = useContextePro();
  const aujourdhui = versISO(new Date());
  const [dateISO, setDateISO] = useState(aujourdhui);
  const [vue, setVue] = useState<Vue>("semaine");
  const [masquerWeekend, setMasquerWeekend] = useState(false);
  const [ouvert, setOuvert] = useState<RdvAgenda | null>(null);
  const [exporter, setExporter] = useState(false);
  // Pour la ligne « maintenant ».
  const [maintenant, setMaintenant] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setMaintenant(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  const [avance, recul] = bornesSemaine(dateISO);
  const { creneauxJour, rdvs, chargement, erreur, recharger } = useAgendaAssistant(
    bloc(Math.max(45, avance + 7)), bloc(Math.max(90, recul + 7))
  );
  const inconnu = chargement || erreur;

  const lundi = decalerISO(dateISO, -((depuisISO(dateISO).getDay() + 6) % 7));
  const semaine = Array.from({ length: 7 }, (_, i) => decalerISO(lundi, i));
  const nbRdv = (iso: string) => rdvs.filter((r) => r.date === iso && r.statut !== "annule").length;
  const totalSemaine = semaine.reduce((n, iso) => n + nbRdv(iso), 0);

  const ouverts = creneauxJour(dateISO).filter((c) => c.statut !== "ferme");
  const reserves = ouverts.filter((c) => c.statut === "reserve");
  const chiffre = { chargement, precision: erreur ? "Lecture impossible" : undefined };

  // Le week-end ne se masque que s'il est fermé, et jamais un jour qui porte un rendez-vous.
  const weekendFerme = !!medecin && medecin.joursFermes.includes(0) && medecin.joursFermes.includes(6);
  const jours = masquerWeekend && weekendFerme
    ? semaine.filter((iso) => ![0, 6].includes(depuisISO(iso).getDay()) || nbRdv(iso) > 0)
    : semaine;

  /* Heures affichées : celles du médecin, élargies pour couvrir un rendez-vous
     hors plage, dans les limites de la grille connue (08:00 à 20:30). */
  const plages = medecin?.plages ?? [];
  const deLaSemaine = rdvs.filter((r) => r.statut !== "annule" && semaine.includes(r.date)).map((r) => minutesDe(r.heure));
  let debutMin = Math.min(...(plages.length ? plages.map((p) => minutesDe(p.heure_debut)) : [8 * 60]), ...deLaSemaine);
  let finMin = Math.max(...(plages.length ? plages.map((p) => minutesDe(p.heure_fin)) : [20 * 60]), ...deLaSemaine.map((m) => m + 30));
  debutMin = Math.min(Math.max(Math.floor(debutMin / 60) * 60, 8 * 60), 19 * 60);
  finMin = Math.min(Math.max(finMin, debutMin + 30), 20 * 60 + 30);
  const heures = HEURES_JOURNEE.filter((h) => minutesDe(h) >= debutMin && minutesDe(h) < finMin);

  const nowMin = maintenant.getHours() * 60 + maintenant.getMinutes();
  /** En créneaux depuis le haut de la grille. */
  const rangNow = nowMin >= debutMin && nowMin <= finMin ? (nowMin - debutMin) / 30 : null;

  // À l'ouverture et à chaque semaine qui contient aujourd'hui, la grille se
  // place sur l'heure courante ; elle ne bouge plus ensuite.
  const grille = useRef<HTMLDivElement>(null);
  const grilleVisible = vue === "semaine" && !inconnu;
  useEffect(() => {
    const trait = grille.current?.querySelector<HTMLElement>(".vt-agenda-maintenant");
    if (grilleVisible && grille.current && trait) grille.current.scrollTop = Math.max(0, trait.offsetTop - 92);
  }, [grilleVisible, lundi]);

  const caseGrille = (iso: string, creneau: CreneauAgenda | undefined, heure: string, rang: number) => {
    const place = { top: rangees(rang, -1), height: rangees(1, 2) };
    if (creneau?.rdv) {
      const r = creneau.rdv;
      const mot = libelleStatut(statutAffiche(r));
      const plage = `${r.heure} – ${heureDeFin(r.heure)}`;
      const lieu = r.lieu === "domicile" ? " · À domicile" : "";
      return (
        <button
          key={heure} type="button" className="vt-agenda-rdv" data-serie={serieDe(r)} style={place} onClick={() => setOuvert(r)}
          aria-label={`${r.beneficiaire}, ${plage}, ${creneau.motif}, ${mot}${lieu}`}
          data-infobulle={`${r.beneficiaire} · ${plage} · ${creneau.motif} · ${mot}${lieu}`}
        >
          <span>{r.lieu === "domicile" && <House taille={12} trait={2} />}<b>{r.beneficiaire}</b></span>
          <span>{r.heure} · {mot}</span>
        </button>
      );
    }
    if (!creneau || creneau.statut === "ferme") {
      return <div key={heure} className="vt-agenda-ferme" style={{ top: rangees(rang), height: rangees(1) }} />;
    }
    return (
      <Link
        key={heure} href={lienCreneau(iso, heure)} prefetch={false} className="vt-agenda-libre" style={place}
        aria-label={`Poser un rendez-vous, ${formatDateLongue(iso)} à ${heure}`}
      >
        <Plus taille={16} trait={2} />
      </Link>
    );
  };

  const grilleSemaine = (
    <div ref={grille} className="vt-agenda vt-agenda-seul" tabIndex={0} role="region" aria-label="Grille de la semaine">
      <div className="vt-agenda-heures" aria-hidden="true">
        <div className="vt-agenda-tete" />
        {heures.map((h) => <div key={h} style={{ height: rangees(1) }}>{h.endsWith(":00") && h}</div>)}
      </div>
      {jours.map((iso) => {
        const parHeure = new Map(creneauxJour(iso).map((c) => [c.heure, c]));
        const jour = depuisISO(iso);
        return (
          <section key={iso} className="vt-agenda-jour" data-choisi={iso === dateISO || undefined} aria-label={capitaliser(formatDateLongue(iso))}>
            <button
              type="button" className="vt-agenda-tete" aria-pressed={iso === dateISO} aria-current={iso === aujourdhui ? "date" : undefined}
              onClick={() => setDateISO(iso)}
            >
              <span>{JOURS_COURTS[jour.getDay()]}{iso === aujourdhui && " · auj."}</span>
              <b>{jour.getDate()}</b>
            </button>
            <div className="vt-agenda-piste" style={{ height: rangees(heures.length) }}>
              {heures.map((h, i) => caseGrille(iso, parHeure.get(h), h, i))}
              {iso === aujourdhui && rangNow !== null && <i className="vt-agenda-maintenant" style={{ top: rangees(rangNow) }} aria-hidden="true" />}
            </div>
          </section>
        );
      })}
    </div>
  );

  const listeJour = (seulement: boolean) => {
    const lignes = seulement ? reserves : ouverts;
    if (lignes.length === 0) {
      return <EtatVide icone={Calendar} titre={seulement ? "Aucun rendez-vous ce jour" : "Aucun créneau ouvert ce jour (journée fermée)"} />;
    }
    return (
      <ul className="vt-agenda-liste">
        {lignes.map((c) => (
          <li key={c.heure}>
            {c.rdv ? (
              <button type="button" data-serie={serieDe(c.rdv)} onClick={() => setOuvert(c.rdv!)}>
                <b className="vt-num">{c.heure}</b>
                <span className="vt-ligne-texte">
                  <span className="vt-fort vt-bloc">{c.patient}</span>
                  <span className="vt-meta vt-bloc">{c.motif}</span>
                  <span className="vt-meta vt-bloc vt-num">{c.rdv.telephone ? formatTelephone(c.rdv.telephone) : "Aucun numéro"}</span>
                  {c.lieu === "domicile" && (
                    <span className="vt-meta vt-avec-icone"><House taille={14} />À domicile : {c.rdv.adresseDomicile || "adresse non précisée"}</span>
                  )}
                </span>
                <StatutRdv rdv={c.rdv} />
              </button>
            ) : (
              <Link href={lienCreneau(dateISO, c.heure)} prefetch={false}>
                <b className="vt-num">{c.heure}</b>
                <span className="vt-ligne-texte">Disponible</span>
                <Plus taille={16} trait={2} />
                <span className="vt-cache">Poser un rendez-vous</span>
              </Link>
            )}
          </li>
        ))}
      </ul>
    );
  };

  return (
    <MedecinShell refondu>
      <EnTetePage
        titre="Mon agenda"
        description={
          <>
            <span className={vue === "semaine" ? "vt-pas-md" : undefined}>
              {capitaliser(formatDateLongue(dateISO))}{dateISO === aujourdhui && " · aujourd’hui"}
            </span>
            {vue === "semaine" && (
              <span className="vt-md">{plageSemaine(semaine[0], semaine[6])}{!inconnu && ` · ${totalSemaine} RDV cette semaine`}</span>
            )}
          </>
        }
      >
        <Bouton icone={Download} onClick={() => setExporter(true)}>Exporter</Bouton>
        <BoutonLien niveau="principal" icone={Plus} href="/espace-medecin/nouveau-rdv">Nouveau RDV</BoutonLien>
      </EnTetePage>

      <AgendaRestreint />

      <Indicateurs serres>
        <Indicateur libelle="Rendez-vous du jour" icone={Calendar} valeur={erreur ? null : reserves.length} {...chiffre} />
        <Indicateur libelle="En attente" icone={Clock} valeur={erreur ? null : reserves.filter((c) => c.statutRdv === "en_attente").length} {...chiffre} />
        <Indicateur libelle="À domicile" icone={House} valeur={erreur ? null : reserves.filter((c) => c.lieu === "domicile").length} {...chiffre} />
        <Indicateur libelle="Créneaux libres" icone={CircleCheck} valeur={erreur ? null : ouverts.length - reserves.length} {...chiffre} />
      </Indicateurs>

      <Carte>
        <div className="vt-pile">
          <div className="vt-agenda-nav">
            <BoutonIcone libelle="Semaine précédente" icone={ChevronLeft} onClick={() => setDateISO(decalerISO(dateISO, -7))} />
            <p className="vt-pas-md vt-fort">{plageSemaine(semaine[0], semaine[6])}</p>
            <div className="vt-agenda-bande" role="group" aria-label="Jour affiché">
              {semaine.map((iso) => {
                const jour = depuisISO(iso);
                const nombre = nbRdv(iso);
                return (
                  <Valeur
                    key={iso} actif={iso === dateISO} aria-current={iso === aujourdhui ? "date" : undefined} onClick={() => setDateISO(iso)}
                    aria-label={`${capitaliser(formatDateLongue(iso))}${inconnu ? "" : `, ${nombre} rendez-vous`}`}
                  >
                    <small>{JOURS_COURTS[jour.getDay()]}</small>
                    <b>{jour.getDate()}</b>
                    <small className="vt-num">{inconnu || nombre === 0 ? "—" : <>{nombre}<span className="vt-md"> RDV</span></>}</small>
                  </Valeur>
                );
              })}
            </div>
            <BoutonIcone libelle="Semaine suivante" icone={ChevronRight} onClick={() => setDateISO(decalerISO(dateISO, 7))} />
          </div>

          <div className="vt-rangee vt-entre">
            <div className="vt-rangee">
              <Bouton onClick={() => setDateISO(decalerISO(dateISO, -1))}>Hier</Bouton>
              <Bouton aria-current={dateISO === aujourdhui ? "date" : undefined} onClick={() => setDateISO(aujourdhui)}>Aujourd’hui</Bouton>
              <Bouton onClick={() => setDateISO(decalerISO(dateISO, 1))}>Demain</Bouton>
            </div>
            <label className="vt-agenda-aller">
              Aller au
              <input type="date" className="vt-saisie" value={dateISO} onChange={(e) => e.target.value && setDateISO(e.target.value)} />
            </label>
          </div>

          <div className="vt-md">
            <div className="vt-rangee vt-entre">
              <div className="vt-rangee">
                <Segments
                  libelle="Affichage" valeur={vue} onChange={setVue}
                  options={[
                    { cle: "semaine", libelle: "Vue semaine" },
                    { cle: "tout", libelle: "Toute la journée" },
                    { cle: "rdv", libelle: "Rendez-vous seulement" },
                  ]}
                />
                {vue === "semaine" && weekendFerme && (
                  <Bouton niveau="tertiaire" onClick={() => setMasquerWeekend((v) => !v)}>
                    {masquerWeekend ? "Afficher le week-end" : "Masquer le week-end"}
                  </Bouton>
                )}
              </div>
              {vue === "semaine" && (
                <div className="vt-rangee">
                  <span className="vt-agenda-cle" data-serie={SERIE.autre}>Confirmé</span>
                  <span className="vt-agenda-cle" data-serie={SERIE.attente}>En attente</span>
                  <span className="vt-agenda-cle" data-serie={SERIE.domicile}>À domicile<House taille={12} trait={2} /></span>
                </div>
              )}
            </div>
          </div>
          <div className="vt-pas-md">
            <Segments
              libelle="Affichage" valeur={vue === "rdv" ? "rdv" : "tout"}
              onChange={(cle) => setVue(cle === "rdv" ? "rdv" : "semaine")}
              options={[{ cle: "tout", libelle: "Toute la journée" }, { cle: "rdv", libelle: "RDV seulement" }]}
            />
          </div>

          {chargement ? (
            <Attente hauteur={320} />
          ) : erreur ? (
            <EtatErreur titre="L’agenda n’a pas pu être chargé" reessayer={recharger} />
          ) : vue === "semaine" ? (
            <>
              <div className="vt-md">{grilleSemaine}</div>
              <div className="vt-pas-md">{listeJour(false)}</div>
            </>
          ) : (
            listeJour(vue === "rdv")
          )}
        </div>
      </Carte>

      {ouvert && <DetailRdv rdv={ouvert} onFermer={() => setOuvert(null)} apres={recharger} />}
      {exporter && <ExporterAgenda dateISO={dateISO} onFermer={() => setExporter(false)} />}
    </MedecinShell>
  );
}
