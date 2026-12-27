"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { usePagination } from "@/components/site/Pagination";
import {
  Attente, Bouton, Carte, EnTetePage, EtatErreur, EtatVide, Message, PiedPagination, Statut,
} from "@/components/vitalis/base";
import { Choix, Liste, ZoneTexte } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Ban, Megaphone, Save } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { envoyerAnnonce, useAnnonces, useListeContenu } from "@/lib/admin";
import { formatDateIntl } from "@/lib/dates";

/*
 * Annonces : message à un segment d'utilisateurs.
 *
 * DÉMONSTRATION. L'annonce est inscrite dans la table `annonces`, que rien ne
 * lit ailleurs : ni SMS, ni e-mail, ni notification. L'écran le dit partout où
 * l'on pourrait croire le contraire.
 */

const SEGMENTS = [
  "Tous les médecins",
  "Tous les patients",
  "Médecins non vérifiés",
  "Tous les établissements",
  "Tous les utilisateurs",
];

/* Le ciblage lit le référentiel : une ville ajoutée dans Paramètres apparaît ici. */
const TOUTES_VILLES = "Toutes les villes";

const CANAUX = ["SMS", "E-mail", "Notification in-app"];

const MESSAGE_DEFAUT =
  "Maintenance prévue dimanche de 02:00 à 04:00. La plateforme sera momentanément indisponible. Merci de votre compréhension.";

export default function AnnoncesAdmin() {
  const lecture = useAnnonces();
  const { liste: villes } = useListeContenu("villes");
  const [segment, setSegment] = useState(SEGMENTS[0]);
  const [ville, setVille] = useState(TOUTES_VILLES);
  const [canaux, setCanaux] = useState<string[]>(["SMS", "E-mail"]);
  const [message, setMessage] = useState(MESSAGE_DEFAUT);
  const [confirmation, setConfirmation] = useState(false);
  const incomplet = !message.trim() || canaux.length === 0;

  async function enregistrer() {
    const cible = ville === TOUTES_VILLES ? segment : `${segment} · ${ville}`;
    const { erreur } = await envoyerAnnonce(message.trim(), cible, canaux);
    if (erreur) return "L’annonce n’a pas pu être enregistrée. Votre message est conservé, réessayez.";
    setMessage("");
    notifier("Annonce ajoutée à l’historique. Personne ne l’a reçue.");
    lecture.recharger();
  }

  return (
    <AdminShell permission="pilotage" refondu>
      <EnTetePage titre="Annonces" description="Préparer un message pour un segment d’utilisateurs" />
      <div className="vt-pile">
        <Message ton="attente" titre="Mode démonstration : rien n’est envoyé">
          Une annonce est seulement ajoutée à l’historique ci-dessous. Aucun SMS, aucun e-mail et aucune notification ne part.
        </Message>

        <Carte titre="Nouvelle annonce">
          <form className="vt-pile" onSubmit={(e) => { e.preventDefault(); if (!incomplet) setConfirmation(true); }}>
            <div className="vt-grille">
              <Liste libelle="Destinataires" value={segment} onChange={(e) => setSegment(e.target.value)}>
                {SEGMENTS.map((s) => <option key={s}>{s}</option>)}
              </Liste>
              <Liste libelle="Ville (facultatif)" value={ville} onChange={(e) => setVille(e.target.value)}>
                {[TOUTES_VILLES, ...villes].map((v) => <option key={v}>{v}</option>)}
              </Liste>
            </div>
            <fieldset className="vt-pile-serree">
              <legend className="vt-legende">Canaux</legend>
              <div className="vt-rangee vt-rangee-aeree">
                {CANAUX.map((canal) => (
                  <Choix
                    key={canal} checked={canaux.includes(canal)}
                    onChange={() => setCanaux(canaux.includes(canal) ? canaux.filter((c) => c !== canal) : [...canaux, canal])}
                  >
                    {canal}
                  </Choix>
                ))}
              </div>
              {canaux.length === 0 && <p className="vt-champ-aide">Choisissez au moins un canal.</p>}
            </fieldset>
            <ZoneTexte libelle="Message" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} />
            <div className="vt-rangee">
              <Bouton type="submit" niveau="principal" icone={Save} disabled={incomplet}>Enregistrer sans envoyer</Bouton>
            </div>
          </form>
        </Carte>

        <Historique {...lecture} />
      </div>

      {confirmation && (
        <Confirmation
          icone={Megaphone} titre="Enregistrer cette annonce sans l’envoyer ?" action="Enregistrer sans envoyer"
          onFermer={() => setConfirmation(false)} onConfirmer={enregistrer}
        >
          <div className="vt-pile">
            <dl className="vt-recap">
              <div><dt>Destinataires</dt><dd>{segment}</dd></div>
              <div><dt>Ville</dt><dd>{ville}</dd></div>
              <div><dt>Canaux prévus</dt><dd>{canaux.join(", ")}</dd></div>
            </dl>
            <blockquote className="vt-texte-libre">{message.trim()}</blockquote>
            <p>Démonstration : l’annonce entre dans l’historique et au journal d’audit, personne ne la reçoit.</p>
          </div>
        </Confirmation>
      )}
    </AdminShell>
  );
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
        <EtatVide icone={Megaphone} titre="Aucune annonce pour l’instant">Les annonces enregistrées s’afficheront ici.</EtatVide>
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
          <div className="vt-ligne-suite"><Statut ton="neutre" icone={Ban}>Non diffusée</Statut></div>
        </div>
      ))}
      <PiedPagination {...pagination} onPage={setPage} libelle="annonces" />
    </Carte>
  );
}
