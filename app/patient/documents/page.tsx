"use client";

import { useState } from "react";
import { lisible, ouvrirFichier } from "@/components/patient/communs";
import EnvoyerDocument from "@/components/patient/EnvoyerDocument";
import PartagerDocument from "@/components/patient/PartagerDocument";
import PatientShell from "@/components/patient/PatientShell";
import TransmissionsEntreMedecins from "@/components/patient/TransmissionsEntreMedecins";
import { usePagination } from "@/components/site/Pagination";
import {
  Attente, Bouton, Carte, EnTetePage, EtatErreur, EtatVide, Message, PiedPagination, Statut,
} from "@/components/vitalis/base";
import { Liste, Onglets } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { ExternalLink, FileText, Send, Trash2, Users } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  jourDe, libelleType, supprimerDocument, titreDocument, urlSignee, useMesDocuments, useMesMedecins, type DocumentPatient,
} from "@/lib/documents";

/*
 * Mes documents : ce que les médecins ont remis, ce que le patient a envoyé, et
 * qui y a accès. Le patient partage ce qu'il veut, mais ne modifie ni ne
 * supprime ce qu'un médecin a rédigé : seul le déposant retire une pièce.
 */

type Onglet = "tous" | "recus" | "envoyes" | "entre-medecins";
const ORIGINE: Partial<Record<Onglet, DocumentPatient["origine"]>> = { recus: "medecin", envoyes: "patient" };

export default function MesDocuments() {
  const { documents, chargement, erreur, recharger } = useMesDocuments();
  const medecins = useMesMedecins();
  const [onglet, setOnglet] = useState<Onglet>("tous");
  const [type, setType] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [aPartager, setAPartager] = useState<DocumentPatient | null>(null);
  const [aRetirer, setARetirer] = useState<DocumentPatient | null>(null);

  const parOnglet = (o: Onglet) => documents.filter((d) => !ORIGINE[o] || d.origine === ORIGINE[o]);
  const types = [...new Set(parOnglet(onglet).map((d) => d.type))];
  const p = usePagination(parOnglet(onglet).filter((d) => !type || d.type === type), 10);
  const nombre = (o: Onglet) => (chargement || erreur ? undefined : parOnglet(o).length);

  return (
    <PatientShell>
      <EnTetePage titre="Mes documents" description="Ordonnances reçues, documents envoyés à vos médecins, et qui y a accès">
        <Bouton niveau="principal" icone={Send} onClick={() => setEnvoi(true)}>Envoyer un document</Bouton>
      </EnTetePage>

      <Carte corps={false}>
        <Onglets
          libelle="Documents" idPanneau="panneau-documents" valeur={onglet}
          onChange={(cle) => {
            setOnglet(cle);
            setType("");
            p.setPage(0);
          }}
          onglets={[
            { cle: "tous", libelle: "Tous", nombre: nombre("tous") },
            { cle: "recus", libelle: "Reçus", nombre: nombre("recus") },
            { cle: "envoyes", libelle: "Envoyés", nombre: nombre("envoyes") },
            { cle: "entre-medecins", libelle: "Entre médecins" },
          ]}
        />
        <div id="panneau-documents" role="tabpanel" aria-label="Documents">
          {onglet === "entre-medecins" ? <TransmissionsEntreMedecins />
            : chargement ? [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={76} /></div>)
            : erreur ? <EtatErreur titre="Vos documents n’ont pas pu être chargés" reessayer={recharger} />
            : p.total === 0 ? (
              onglet === "envoyes" ? (
                <EtatVide icone={Send} titre="Vous n’avez rien envoyé">
                  Vous pouvez envoyer un résultat d’analyse ou une ancienne ordonnance à l’un de vos médecins.
                </EtatVide>
              ) : (
                <EtatVide icone={FileText} titre="Aucun document pour l’instant">
                  Vos ordonnances et comptes rendus apparaîtront ici dès qu’un médecin vous en remettra un.
                </EtatVide>
              )
            ) : (
              <>
                {types.length > 1 && (
                  <div className="vt-filtres">
                    <Liste
                      compacte libelle="Type de document" value={type}
                      onChange={(e) => {
                        setType(e.target.value);
                        p.setPage(0);
                      }}
                    >
                      <option value="">Tous les types</option>
                      {types.map((t) => <option key={t} value={t}>{libelleType(t)}</option>)}
                    </Liste>
                  </div>
                )}
                <ul className="vt-pieces">
                  {p.tranche.map((d) => (
                    <Piece key={d.id} d={d} partager={() => setAPartager(d)} retirer={() => setARetirer(d)} />
                  ))}
                </ul>
                <PiedPagination {...p} onPage={p.setPage} libelle="documents" />
              </>
            )}
        </div>
      </Carte>

      {envoi && <EnvoyerDocument lecture={medecins} onFermer={() => setEnvoi(false)} apres={recharger} />}
      {aPartager && (
        <PartagerDocument
          document={documents.find((d) => d.id === aPartager.id) ?? aPartager} lecture={medecins}
          onFermer={() => setAPartager(null)} apres={recharger}
        />
      )}
      {aRetirer && (
        <Confirmation
          destructif titre={`Retirer « ${titreDocument(aRetirer)} » ?`} action="Retirer le document" onFermer={() => setARetirer(null)}
          onConfirmer={async () => {
            const res = await supprimerDocument(aRetirer.id, aRetirer.fichierPath);
            if (res.erreur) return lisible(res.erreur);
            notifier("Document retiré.");
            recharger();
          }}
        >
          Le document est supprimé définitivement : ni {aRetirer.medecinNom}, ni les médecins avec qui vous l’avez partagé n’y
          auront plus accès.
        </Confirmation>
      )}
    </PatientShell>
  );
}

function Piece({ d, partager, retirer }: { d: DocumentPatient; partager: () => void; retirer: () => void }) {
  const titre = titreDocument(d);
  const { fichierPath } = d;
  return (
    <li>
      <div className="vt-piece-texte">
        <p className={`vt-fort${d.annuleLe ? " vt-barre-texte" : ""}`}>{titre}</p>
        <p className="vt-meta">
          {[libelleType(d.type), `${d.origine === "medecin" ? "remis par" : "envoyé à"} ${d.medecinNom}`, jourDe(d.creeLe)].join(" · ")}
        </p>
        {(d.procheId || (d.version > 1 && !d.annuleLe)) && (
          <div className="vt-rangee">
            {d.procheId && <Statut ton="info" icone={Users}>Pour {d.pourQui}</Statut>}
            {d.version > 1 && !d.annuleLe && <Statut ton="attente">Corrigé, version {d.version}</Statut>}
          </div>
        )}
        {/* Une ordonnance annulée reste lisible, mais ne doit jamais passer
            pour valable au comptoir d'une pharmacie. */}
        {d.annuleLe && (
          <Message ton="danger" titre="Ce document n’est plus valable">
            Annulé le {jourDe(d.annuleLe)} par {d.medecinNom}.{d.motifAnnulation && ` Motif : ${d.motifAnnulation}.`}
          </Message>
        )}
        {d.contenu && (
          <details className="vt-details">
            <summary>Lire le contenu</summary>
            <p className="vt-texte-libre">{d.contenu}</p>
          </details>
        )}
      </div>
      <div className="vt-rangee" role="group" aria-label={`Actions, ${titre}`}>
        {fichierPath && (
          <Bouton icone={ExternalLink} onClick={() => ouvrirFichier(() => urlSignee(fichierPath))}>Ouvrir</Bouton>
        )}
        <Bouton icone={Users} onClick={partager}>
          Partager
          {d.partages.length > 0 && (
            <span className="vt-num">({d.partages.length}<span className="vt-cache"> autre{d.partages.length > 1 ? "s" : ""} médecin{d.partages.length > 1 ? "s" : ""}</span>)</span>
          )}
        </Bouton>
        {d.origine === "patient" && <Bouton icone={Trash2} className="vt-texte-danger" onClick={retirer}>Retirer</Bouton>}
      </div>
    </li>
  );
}
