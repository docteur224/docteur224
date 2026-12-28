"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { usePagination } from "@/components/site/Pagination";
import {
  Attente, Bouton, Carte, EnTetePage, EtatErreur, EtatVide, PiedPagination, Statut,
} from "@/components/vitalis/base";
import { Choix, Liste, ZoneTexte } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Ban, Check, Megaphone, TriangleAlert } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { compterDestinataires, envoyerAnnonce, useAnnonces, useListeContenu } from "@/lib/admin";
import { LONGUEUR_ANNONCE, SEGMENTS, STATUTS_DIFFUSION, type Segment } from "@/lib/annonces";
import { formatDateIntl } from "@/lib/dates";

/*
 * Annonces : message à un segment d'utilisateurs.
 *
 * L'envoi est réel et ne se rattrape pas. La confirmation donne donc le nombre
 * exact de destinataires, compté par le serveur juste avant.
 */

/* Le ciblage lit le référentiel : une ville ajoutée dans Paramètres apparaît ici. */
const TOUTES_VILLES = "Toutes les villes";

const EXEMPLE = "Exemple : maintenance prévue dimanche de 02:00 à 04:00. La plateforme sera momentanément indisponible.";

const personnes = (n: number) => `${n.toLocaleString("fr-FR")} personne${n > 1 ? "s" : ""}`;

export default function AnnoncesAdmin() {
  const lecture = useAnnonces();
  const { liste: villes } = useListeContenu("villes");
  const [segment, setSegment] = useState<Segment>(SEGMENTS[0]);
  const [ville, setVille] = useState(TOUTES_VILLES);
  const [email, setEmail] = useState(false);
  const [message, setMessage] = useState("");
  const [comptage, setComptage] = useState(false);
  /** Nombre de destinataires annoncé dans la confirmation ouverte. */
  const [destinataires, setDestinataires] = useState<number | null>(null);
  const ciblage = { segment, ville: ville === TOUTES_VILLES ? null : ville, email };

  async function preparer() {
    if (comptage || !message.trim()) return;
    setComptage(true);
    const { erreur, destinataires: nombre } = await compterDestinataires(ciblage);
    setComptage(false);
    if (erreur || nombre === undefined) return notifier(erreur ?? "Les destinataires n’ont pas pu être comptés.", "erreur");
    if (nombre === 0) return notifier("Personne ne correspond à ce ciblage.", "erreur");
    setDestinataires(nombre);
  }

  async function envoyer() {
    const { erreur, notifies = 0, destinataires: vises = 0 } = await envoyerAnnonce(message.trim(), ciblage);
    lecture.recharger();
    if (erreur) return erreur;
    setMessage("");
    if (notifies < vises) notifier(`Diffusion partielle : ${notifies} destinataires sur ${vises} ont reçu l’annonce.`, "erreur");
    else notifier(`Annonce envoyée à ${personnes(notifies)}.`);
  }

  return (
    <AdminShell permission="pilotage">
      <EnTetePage titre="Annonces" description="Envoyer un message à un segment d’utilisateurs" />
      <div className="vt-pile">
        <Carte titre="Nouvelle annonce">
          <form className="vt-pile" onSubmit={(e) => { e.preventDefault(); void preparer(); }}>
            <div className="vt-grille">
              <Liste libelle="Destinataires" value={segment} onChange={(e) => setSegment(e.target.value as Segment)}>
                {SEGMENTS.map((s) => <option key={s}>{s}</option>)}
              </Liste>
              <Liste libelle="Ville (facultatif)" value={ville} onChange={(e) => setVille(e.target.value)}>
                {[TOUTES_VILLES, ...villes].map((v) => <option key={v}>{v}</option>)}
              </Liste>
            </div>
            <fieldset className="vt-pile-serree">
              <legend className="vt-legende">Canaux</legend>
              <div className="vt-rangee vt-rangee-aeree">
                <Choix checked disabled readOnly>Notification</Choix>
                <Choix checked={email} onChange={(e) => setEmail(e.target.checked)}>E-mail</Choix>
              </div>
              <p className="vt-champ-aide">La notification part toujours. L’e-mail s’y ajoute.</p>
            </fieldset>
            <ZoneTexte libelle="Message" aide={EXEMPLE} rows={4} maxLength={LONGUEUR_ANNONCE} value={message} onChange={(e) => setMessage(e.target.value)} />
            <div className="vt-rangee">
              <Bouton type="submit" niveau="principal" icone={Megaphone} enCours={comptage} disabled={!message.trim()}>Envoyer l’annonce</Bouton>
            </div>
          </form>
        </Carte>

        <Historique {...lecture} />
      </div>

      {destinataires !== null && (
        <Confirmation
          icone={Megaphone} titre={`Envoyer cette annonce à ${personnes(destinataires)} ?`} action="Envoyer l’annonce"
          onFermer={() => setDestinataires(null)} onConfirmer={envoyer}
        >
          <div className="vt-pile">
            <dl className="vt-recap">
              <div><dt>Destinataires</dt><dd>{segment}</dd></div>
              <div><dt>Ville</dt><dd>{ville}</dd></div>
              <div><dt>Canaux</dt><dd>{email ? "Notification et e-mail" : "Notification"}</dd></div>
            </dl>
            <blockquote className="vt-texte-libre">{message.trim()}</blockquote>
            <p>L’envoi est immédiat et ne peut pas être annulé.</p>
          </div>
        </Confirmation>
      )}
    </AdminShell>
  );
}

function Diffusion({ statut }: { statut: string }) {
  if (statut === STATUTS_DIFFUSION.diffusee) return <Statut ton="succes" icone={Check}>Diffusée</Statut>;
  if (statut === STATUTS_DIFFUSION.partielle) return <Statut ton="attente" icone={TriangleAlert}>Diffusée en partie</Statut>;
  return <Statut ton="neutre" icone={Ban}>Non diffusée</Statut>;
}

function Historique({ annonces, chargement, erreur, recharger }: ReturnType<typeof useAnnonces>) {
  const { tranche, setPage, ...pagination } = usePagination(annonces, 10);
  return (
    <Carte titre="Historique des annonces" corps={false}>
      {erreur && annonces.length === 0 ? (
        <EtatErreur titre="L’historique n’a pas pu être lu" reessayer={recharger} />
      ) : chargement ? (
        [0, 1].map((i) => <div key={i} className="vt-ligne"><Attente largeur="60%" /></div>)
      ) : annonces.length === 0 ? (
        <EtatVide icone={Megaphone} titre="Aucune annonce pour l’instant">Les annonces envoyées s’afficheront ici.</EtatVide>
      ) : tranche.map((a) => (
        <div key={a.id} className="vt-ligne vt-file">
          <Megaphone />
          <div className="vt-ligne-texte">
            <p className="vt-fort">{a.message}</p>
            <p className="vt-meta">
              {[
                a.segment.replace(" · ", ", "), a.canaux.join(", "),
                a.date && formatDateIntl(a.date, { day: "numeric", month: "long", year: "numeric" }),
              ].filter(Boolean).join(". ")}
            </p>
          </div>
          <div className="vt-ligne-suite"><Diffusion statut={a.statut} /></div>
        </div>
      ))}
      <PiedPagination {...pagination} onPage={setPage} libelle="annonces" />
    </Carte>
  );
}
