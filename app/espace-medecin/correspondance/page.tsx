"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { lisible } from "@/components/assistant/communs";
import MedecinShell from "@/components/medecin/MedecinShell";
import { usePagination } from "@/components/site/Pagination";
import { Attente, Bouton, Carte, EnTetePage, EtatErreur, EtatVide, PiedPagination, Statut } from "@/components/vitalis/base";
import { Onglets } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Ban, CircleCheck, ExternalLink, FileText, Mail, Send, TriangleAlert } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import {
  jourDe, libelleType, titreDocument, urlSignee, useDocumentsPartagesAvecMoi, type DocumentPartage,
} from "@/lib/documents";
import { ouvrirDocument } from "@/lib/ouvrir-pdf";
import { marquerTransmissionLue, revoquerTransmission, useTransmissions, type Transmission } from "@/lib/transmissions";

/*
 * Correspondance du médecin : dossiers reçus de confrères, dossiers adressés
 * (accusé de lecture, retrait de l'accès), documents partagés par les patients.
 *
 * La vue se lit dans l'URL (`?vue=`) : un lien ou une notification ouvrent le
 * bon onglet.
 */

type Vue = "recues" | "envoyees" | "partages";
const estVue = (v: string | null): v is Vue => v === "recues" || v === "envoyees" || v === "partages";

export default function Correspondance() {
  return (
    <MedecinShell reserveAuMedecin refondu>
      <EnTetePage
        titre="Correspondance" description="Dossiers reçus et adressés entre confrères, et documents partagés par vos patients"
      />
      {/* `useSearchParams` exige une frontière Suspense. */}
      <Suspense fallback={<LignesAttente />}><Courriers /></Suspense>
    </MedecinShell>
  );
}

const LignesAttente = () => [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={76} /></div>);

async function ouvrir(chemin: string) {
  const { erreur } = await ouvrirDocument(() => urlSignee(chemin), "Le fichier est introuvable.");
  if (erreur) notifier(lisible(erreur), "erreur");
}

function Courriers() {
  const router = useRouter();
  const demandee = useSearchParams().get("vue");
  const vue: Vue = estVue(demandee) ? demandee : "recues";
  const recues = useTransmissions("recues");
  const envoyees = useTransmissions("envoyees");
  const partages = useDocumentsPartagesAvecMoi();
  // Une pagination par onglet : chacun garde sa page.
  const pages = {
    recues: usePagination(recues.transmissions, 10),
    envoyees: usePagination(envoyees.transmissions, 10),
    partages: usePagination(partages.documents, 10),
  };
  const lectures = { recues, envoyees, partages };
  const { chargement, erreur, recharger } = lectures[vue];
  const { page, pages: nbPages, total, premier, dernier, setPage } = pages[vue];
  const nombre = (v: Vue) => (lectures[v].chargement || lectures[v].erreur ? undefined : pages[v].total);

  return (
    <Carte corps={false}>
      <Onglets
        libelle="Correspondance" idPanneau="panneau-correspondance" valeur={vue}
        onChange={(v) => router.replace(`/espace-medecin/correspondance?vue=${v}`, { scroll: false })}
        onglets={[
          { cle: "recues", libelle: "Reçues", nombre: nombre("recues") },
          { cle: "envoyees", libelle: "Envoyées", nombre: nombre("envoyees") },
          { cle: "partages", libelle: "Partagés par les patients", nombre: nombre("partages") },
        ]}
      />
      <div id="panneau-correspondance" role="tabpanel" aria-label="Correspondance">
        {chargement ? <LignesAttente />
          : erreur ? <EtatErreur titre="Cette liste n’a pas pu être lue" reessayer={recharger} />
          : total === 0 ? <Vide vue={vue} />
          : (
            <>
              <ul className="vt-pieces">
                {vue === "partages"
                  ? pages.partages.tranche.map((d) => <Partage key={d.documentId} d={d} />)
                  : pages[vue].tranche.map((t) => <Courrier key={t.id} t={t} apres={recharger} />)}
              </ul>
              <PiedPagination
                page={page} pages={nbPages} total={total} premier={premier} dernier={dernier} onPage={setPage}
                libelle={vue === "partages" ? "documents" : "transmissions"}
              />
            </>
          )}
      </div>
    </Carte>
  );
}

function Vide({ vue }: { vue: Vue }) {
  if (vue === "recues") {
    return (
      <EtatVide icone={Mail} titre="Aucun dossier reçu pour l’instant">
        Une transmission apparaît ici dès qu’un confrère vous adresse un patient.
      </EtatVide>
    );
  }
  if (vue === "envoyees") {
    return (
      <EtatVide icone={Send} titre="Vous n’avez encore adressé aucun dossier">
        Depuis la fiche d’un patient, utilisez « Adresser à un confrère ».
      </EtatVide>
    );
  }
  return <EtatVide icone={FileText} titre="Aucun document partagé par un patient pour l’instant" />;
}

function Courrier({ t, apres }: { t: Transmission; apres: () => void }) {
  const verrou = useVerrou();
  const [enCours, setEnCours] = useState(false);
  const [aRetirer, setARetirer] = useState(false);
  const recue = t.sens === "recue";
  const revoquee = t.statut === "revoquee";

  const accuser = () => verrou(async () => {
    setEnCours(true);
    const res = await marquerTransmissionLue(t.id).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return notifier(lisible(res.erreur), "erreur");
    notifier("Réception confirmée à votre confrère.");
    apres();
  });

  return (
    <li>
      <div className="vt-piece-texte">
        <p className="vt-fort">{t.motif}</p>
        <p className="vt-meta">
          {recue ? "De" : "À"} {t.confrere} · Patient : {t.patientNom}{t.pourQui && t.pourQui !== "Lui-même" && ` (pour ${t.pourQui})`} ·{" "}
          {jourDe(t.creeLe)}
        </p>
        <div className="vt-rangee">
          {revoquee ? <Statut ton="neutre" icone={Ban}>Accès retiré{t.revoqueeLe && ` le ${jourDe(t.revoqueeLe)}`}</Statut>
            : t.lueLe ? <Statut ton="succes">{recue ? "Réception confirmée" : "Lue"} le {jourDe(t.lueLe)}</Statut>
            : <Statut ton="info">{recue ? "À confirmer" : "En attente de lecture"}</Statut>}
          {t.urgence === "prioritaire" && !revoquee && <Statut ton="attente" icone={TriangleAlert}>Prioritaire</Statut>}
        </div>
        {t.note && (
          <details className="vt-details">
            <summary>Lire le courrier</summary>
            <p className="vt-texte-libre">{t.note}</p>
          </details>
        )}
        {t.documents.length > 0 && (
          <>
            <p className="vt-meta vt-fort">{t.documents.length} pièce{t.documents.length > 1 ? "s jointes" : " jointe"}</p>
            <ul className="vt-relecture">
              {t.documents.map((p) => {
                const { fichierPath } = p;
                return (
                  <li key={p.id}>
                    <span>
                      <span className="vt-bloc vt-fort">{titreDocument(p)}</span>
                      <span className="vt-bloc vt-meta">
                        {[libelleType(p.type), jourDe(p.creeLe), p.redigePar].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {fichierPath && !revoquee && (
                      <Bouton petit icone={ExternalLink} aria-label={`Ouvrir ${titreDocument(p)}`} onClick={() => ouvrir(fichierPath)}>Ouvrir</Bouton>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      {recue && t.statut === "envoyee" && (
        <div><Bouton niveau="principal" icone={CircleCheck} enCours={enCours} onClick={accuser}>Accuser réception</Bouton></div>
      )}
      {!recue && !revoquee && (
        <div>
          <Bouton icone={Ban} className="vt-texte-danger" aria-label={`Retirer l’accès de ${t.confrere}`} onClick={() => setARetirer(true)}>
            Retirer l’accès
          </Bouton>
        </div>
      )}
      {aRetirer && (
        <Confirmation
          destructif titre={`Retirer l’accès de ${t.confrere} ?`} action="Retirer l’accès" onFermer={() => setARetirer(false)}
          onConfirmer={async () => {
            const res = await revoquerTransmission(t.id);
            if (res.erreur) return lisible(res.erreur);
            notifier("Accès retiré. Le confrère en est informé.");
            apres();
          }}
        >
          {t.confrere} ne pourra plus ouvrir les pièces de ce dossier et en sera informé.
        </Confirmation>
      )}
    </li>
  );
}

function Partage({ d }: { d: DocumentPartage }) {
  const { fichierPath } = d;
  return (
    <li>
      <div className="vt-piece-texte">
        <p className="vt-fort">{titreDocument(d)}</p>
        <p className="vt-meta">
          {[libelleType(d.type), jourDe(d.creeLe), `partagé le ${jourDe(d.partageLe)}`, d.redigePar && `rédigé par ${d.redigePar}`]
            .filter(Boolean).join(" · ")}
        </p>
        <p>Patient : {d.patientNom}{d.pourQui && d.pourQui !== "Lui-même" && ` (pour ${d.pourQui})`}</p>
        {d.contenu && (
          <details className="vt-details">
            <summary>Lire le contenu</summary>
            <p className="vt-texte-libre">{d.contenu}</p>
          </details>
        )}
      </div>
      {fichierPath && (
        <div><Bouton icone={ExternalLink} aria-label={`Ouvrir ${titreDocument(d)}`} onClick={() => ouvrir(fichierPath)}>Ouvrir</Bouton></div>
      )}
    </li>
  );
}
