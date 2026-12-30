"use client";

import { useMemo, useState } from "react";
import { lisible } from "@/components/assistant/communs";
import { Attente, Bouton, Carte, EtatErreur, EtatVide, Message } from "@/components/vitalis/base";
import { Champ, Liste, Segments } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { HeartPulse, Plus } from "@/components/vitalis/icones";
import { useVerrou } from "@/components/vitalis/verrou";
import { invaliderConstante, type Constante } from "@/lib/dossier-clinique";
import {
  dansPeriode, evaluerGlycemie, evaluerTension, LIBELLES_CONTEXTE, nombreFr, PERIODES, variationPoids, type Periode,
} from "@/lib/normes-constantes";
import { useSaisieEnCours } from "../contexte";
import { dateHeure, StatutValeur } from "./commun";
import CourbeConstante, { type SerieCourbe } from "./CourbeConstante";

/*
 * Constantes : dernière valeur de chaque mesure, courbe d'évolution, et
 * historique complet.
 *
 * Une mesure marquée erronée reste dans l'historique, barrée avec son motif,
 * mais sort des chiffres et des courbes : c'est la valeur fausse qu'on retire
 * du raisonnement, pas la trace de sa saisie.
 */

type Mesure = "poids" | "tension" | "glycemie";

const MESURES: { cle: Mesure; libelle: string }[] = [
  { cle: "poids", libelle: "Poids" },
  { cle: "tension", libelle: "Tension" },
  { cle: "glycemie", libelle: "Glycémie" },
];
const OPTIONS_PERIODE = PERIODES.map((p) => ({ cle: p.valeur, libelle: p.libelle }));

// L'ambre et le rouge restent réservés aux valeurs anormales.
const SERIE_1 = "var(--chart-1)";
const SERIE_2 = "var(--serie-2)";

const PAR_PAGE = 8;

const pourcent = (v: number) => `${v > 0 ? "+" : ""}${nombreFr(v)} %`;

export default function SectionConstantes({ mesures, chargement, erreur, recharger, onSaisir, onChange }: {
  mesures: Constante[];
  chargement: boolean;
  erreur: boolean;
  recharger: () => void;
  onSaisir: () => void;
  onChange: (message: string) => void;
}) {
  const [mesure, setMesure] = useState<Mesure>("tension");
  const [periode, setPeriode] = useState<Periode>("6m");
  const [toutVoir, setToutVoir] = useState(false);
  const [aInvalider, setAInvalider] = useState<Constante | null>(null);
  // Lu une fois : la période se compte depuis l'ouverture de l'onglet.
  const [maintenant] = useState(() => new Date());

  const valides = useMemo(() => mesures.filter((m) => !m.erronee), [mesures]);
  const pesees = valides.filter((m) => m.poidsKg !== null);
  const derniereTension = valides.find((m) => m.sys !== null);
  const derniereGlycemie = valides.find((m) => m.glycemie !== null);

  const series: SerieCourbe[] = useMemo(() => {
    const dans = (liste: Constante[]) => dansPeriode(liste, periode, maintenant);
    if (mesure === "poids") {
      return [{
        id: "poids", nom: "Poids", couleur: SERIE_1,
        points: dans(valides.filter((m) => m.poidsKg !== null)).map((m) => ({ le: m.le, v: m.poidsKg! })),
      }];
    }
    if (mesure === "glycemie") {
      return [{
        id: "glycemie", nom: "Glycémie", couleur: SERIE_1,
        points: dans(valides.filter((m) => m.glycemie !== null)).map((m) => {
          const e = evaluerGlycemie(m.glycemie!, m.contexte!);
          return { le: m.le, v: m.glycemie!, niveau: e.niveau, note: `${e.libelle} · ${LIBELLES_CONTEXTE[m.contexte!]}` };
        }),
      }];
    }
    const t = dans(valides.filter((m) => m.sys !== null));
    const point = (m: Constante, v: number) => {
      const e = evaluerTension(m.sys!, m.dia!);
      return { le: m.le, v, niveau: e.niveau, note: e.libelle };
    };
    return [
      { id: "sys", nom: "Systolique", couleur: SERIE_1, points: t.map((m) => point(m, m.sys!)) },
      { id: "dia", nom: "Diastolique", couleur: SERIE_2, points: t.map((m) => point(m, m.dia!)) },
    ];
  }, [mesure, periode, valides, maintenant]);

  const nom = MESURES.find((o) => o.cle === mesure)!.libelle;
  const nbPoints = series[0].points.length;
  const visibles = toutVoir ? mesures : mesures.slice(0, PAR_PAGE);

  const variation = pesees.length > 1
    ? variationPoids({ kg: pesees[1].poidsKg!, le: pesees[1].le }, { kg: pesees[0].poidsKg!, le: pesees[0].le })
    : null;

  const chiffres = [
    {
      titre: "Poids",
      valeur: pesees[0] ? `${nombreFr(pesees[0].poidsKg!)} kg` : "—",
      le: pesees[0]?.le,
      etat: variation?.signalee ? { niveau: "attention" as const, libelle: `${pourcent(variation.pourcentage)} en peu de temps` } : null,
      complement: variation && !variation.signalee ? `${pourcent(variation.pourcentage)} depuis la pesée précédente` : null,
    },
    {
      titre: "Tension",
      valeur: derniereTension ? `${derniereTension.sys}/${derniereTension.dia} mmHg` : "—",
      le: derniereTension?.le,
      etat: derniereTension ? evaluerTension(derniereTension.sys!, derniereTension.dia!) : null,
      complement: null,
    },
    {
      titre: "Glycémie",
      valeur: derniereGlycemie ? `${nombreFr(derniereGlycemie.glycemie!, 2)} g/L` : "—",
      le: derniereGlycemie?.le,
      etat: derniereGlycemie ? evaluerGlycemie(derniereGlycemie.glycemie!, derniereGlycemie.contexte!) : null,
      complement: derniereGlycemie ? LIBELLES_CONTEXTE[derniereGlycemie.contexte!] : null,
    },
  ];

  return (
    <Carte
      titre={chargement || erreur ? "Constantes" : `Constantes (${valides.length})`}
      action={<Bouton niveau="principal" icone={Plus} onClick={onSaisir}>Saisir des constantes</Bouton>}
    >
      {aInvalider && (
        <InvaliderMesure
          mesure={aInvalider} onFermer={() => setAInvalider(null)}
          onFait={() => {
            setAInvalider(null);
            onChange("Mesure marquée comme erronée. Elle reste dans l’historique, hors des courbes.");
          }}
        />
      )}
      {chargement ? (
        <div className="vt-pile"><Attente hauteur={88} /><Attente hauteur={220} /></div>
      ) : erreur ? (
        <EtatErreur titre="Les constantes n’ont pas pu être lues" reessayer={recharger} />
      ) : mesures.length === 0 ? (
        <EtatVide icone={HeartPulse} titre="Aucune constante pour l’instant">
          Poids, tension et glycémie saisis ici forment les courbes d’évolution du patient.
        </EtatVide>
      ) : (
        <div className="vt-pile">
          <dl className="vt-mesures">
            {chiffres.map((c) => (
              <div key={c.titre}>
                <dt>{c.titre}</dt>
                <dd className="vt-mesure-valeur vt-num">{c.valeur}</dd>
                {(c.etat || c.complement) && (
                  <dd className="vt-rangee">
                    {c.etat && <StatutValeur {...c.etat} />}
                    {c.complement && <span className="vt-meta">{c.complement}</span>}
                  </dd>
                )}
                {c.le && <dd className="vt-meta vt-num">{dateHeure(c.le)}</dd>}
              </div>
            ))}
          </dl>

          <div className="vt-encadre">
            <div className="vt-rangee vt-entre">
              <Segments libelle="Constante affichée" options={MESURES} valeur={mesure} onChange={setMesure} />
              <Segments libelle="Période" options={OPTIONS_PERIODE} valeur={periode} onChange={setPeriode} />
            </div>
            {nbPoints === 0 ? (
              <p className="vt-vide vt-meta">Aucune mesure de {nom.toLowerCase()} sur cette période.</p>
            ) : (
              <CourbeConstante
                titre={`Évolution — ${nom}`} series={series} unite={mesure === "poids" ? "kg" : mesure === "tension" ? "mmHg" : "g/L"}
                decimales={mesure === "glycemie" ? 2 : 1}
              />
            )}
            {nbPoints === 1 && <p className="vt-meta">Une seule mesure sur la période : la courbe se tracera dès la deuxième.</p>}
            <p className="vt-meta">
              Points en ambre ou en rouge : valeur hors des repères adultes usuels — une aide à la lecture, pas un diagnostic.
            </p>
          </div>

          <div className="vt-pile-serree">
            <h3 className="vt-fort">Historique des mesures</h3>
            <ul className="vt-lignes vt-releves">
              {visibles.map((m) => {
                const t = m.sys !== null ? evaluerTension(m.sys, m.dia!) : null;
                const g = m.glycemie !== null ? evaluerGlycemie(m.glycemie, m.contexte!) : null;
                return (
                  <li key={m.id} data-erronee={m.erronee || undefined}>
                    <b className="vt-fort vt-num">{dateHeure(m.le)}</b>
                    <div className="vt-rangee vt-num">
                      {m.poidsKg !== null && <span>{nombreFr(m.poidsKg)} kg</span>}
                      {t && <span className="vt-rangee"><span>{m.sys}/{m.dia} mmHg</span>{!m.erronee && <StatutValeur {...t} />}</span>}
                      {g && (
                        <span className="vt-rangee">
                          <span>{nombreFr(m.glycemie!, 2)} g/L <span className="vt-attenue">{LIBELLES_CONTEXTE[m.contexte!]}</span></span>
                          {!m.erronee && <StatutValeur {...g} />}
                        </span>
                      )}
                    </div>
                    {m.erronee
                      ? <span className="vt-meta">Erronée · {m.motifInvalidation}</span>
                      : <Bouton niveau="tertiaire" petit onClick={() => setAInvalider(m)}>Signaler une erreur</Bouton>}
                  </li>
                );
              })}
            </ul>
            {mesures.length > PAR_PAGE && (
              <div>
                <Bouton aria-expanded={toutVoir} onClick={() => setToutVoir((v) => !v)}>
                  {toutVoir ? "Réduire" : `Tout afficher (${mesures.length})`}
                </Bouton>
              </div>
            )}
          </div>
        </div>
      )}
    </Carte>
  );
}

const MOTIFS = ["Faute de frappe", "Appareil mal calibré", "Mauvais patient", "Autre"];

/** Une mesure erronée ne s'efface pas : elle se barre, avec son motif. */
function InvaliderMesure({ mesure, onFermer, onFait }: { mesure: Constante; onFermer: () => void; onFait: () => void }) {
  const [motif, setMotif] = useState(MOTIFS[0]);
  const [precision, setPrecision] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const verrou = useVerrou();
  const propre = precision.trim();
  const texte = motif === "Autre" ? propre : propre ? `${motif} — ${propre}` : motif;
  useSaisieEnCours(!!propre);

  async function valider() {
    if (!texte) return;
    setEnCours(true);
    setErreur(null);
    const res = await invaliderConstante(mesure.id, texte).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) setErreur(lisible(res.erreur));
    else onFait();
  }

  const valeurs = [
    mesure.poidsKg !== null && `${nombreFr(mesure.poidsKg)} kg`,
    mesure.sys !== null && `${mesure.sys}/${mesure.dia} mmHg`,
    mesure.glycemie !== null && `${nombreFr(mesure.glycemie, 2)} g/L`,
  ].filter(Boolean).join(" · ");

  return (
    <Fenetre
      titre="Signaler une mesure erronée" sousTitre={`Mesure du ${dateHeure(mesure.le)} : ${valeurs}`}
      modifiee={!!propre} bloquee={enCours} onFermer={onFermer} onEnvoyer={() => verrou(valider)}
      pied={
        <>
          <BoutonFermer disabled={enCours}>Annuler</BoutonFermer>
          <Bouton type="submit" niveau="destructif" enCours={enCours} disabled={!texte}>Marquer comme erronée</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <p>La mesure reste dans l’historique, barrée avec ce motif, et sort des courbes. Elle ne s’efface pas.</p>
        <Liste libelle="Motif" value={motif} onChange={(e) => setMotif(e.target.value)}>
          {MOTIFS.map((m) => <option key={m}>{m}</option>)}
        </Liste>
        <Champ
          libelle={`Précision ${motif === "Autre" ? "(obligatoire)" : "(facultative)"}`} value={precision} maxLength={250}
          onChange={(e) => setPrecision(e.target.value)}
        />
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
