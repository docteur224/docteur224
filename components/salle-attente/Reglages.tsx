"use client";

import { useState } from "react";
import ReglagesTv, { MesPatientsSurTv } from "@/components/salle-attente/tv/ReglagesTv";
import { useVerrou } from "@/components/vitalis/verrou";
import { Attente, Bouton, Carte, EtatErreur, EtatVide, Message, Statut } from "@/components/vitalis/base";
import { Champ, Interrupteur } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Armchair, Hospital, Stethoscope, UserPlus } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { appeler, useReglagesSalle, type ReglagesSalle } from "@/lib/salle-attente/donnees";

/*
 * Réglages de la salle d'attente : le gestionnaire pour son établissement, le
 * médecin indépendant pour la sienne. Éteinte au départ ; tant qu'elle l'est,
 * aucun écran ne change.
 */
export default function Reglages({ etablissement, moi }: {
  /** Identifiant de l'établissement, `null` pour un médecin, `undefined` tant qu'il n'est pas connu. */
  etablissement: string | null | undefined;
  /** Le médecin connecté. */
  moi?: string | null;
}) {
  const { reglages, erreur, chargement, recharger } = useReglagesSalle(etablissement);
  if (chargement) return <Carte titre="Réglages"><Attente hauteur={160} /></Carte>;
  if (!reglages) return <Carte corps={false}><EtatErreur titre="Les réglages n’ont pas pu être chargés" reessayer={recharger} /></Carte>;
  const { salle, administrable } = reglages;
  const partagee = !administrable && !reglages.etablissement;
  return (
    <>
      {erreur && <Message ton="danger" action={<Bouton petit onClick={recharger}>Réessayer</Bouton>}>{erreur}</Message>}
      <Invitations invitations={reglages.invitations} apres={recharger} />
      {administrable ? (
        <>
          <Activation etablissement={etablissement ?? null} active={!!salle?.active} apres={recharger} />
          {salle && <Seuils key={salle.id} salle={salle} etablissement={etablissement ?? null} apres={recharger} />}
          {salle && <Medecins reglages={reglages} partage={etablissement === null} moi={moi} apres={recharger} />}
          {salle?.active && (
            <ReglagesTv
              key={`tv-${salle.id}`} salle={salle} medecins={reglages.medecins} apres={recharger}
              enregistrer={(r) => enregistrer(r, etablissement ?? null)}
            />
          )}
        </>
      ) : (
        <>
        <Carte corps={false}>
          <EtatVide icone={Hospital} titre={salle?.active ? `Salle d’attente ouverte${partagee ? ` : ${salle.nom}` : ""}` : "Salle d’attente fermée"}>
            {partagee
              ? "Vous partagez la salle d’un confrère. C’est lui qui la règle."
              : "Le gestionnaire de votre établissement l’ouvre et la règle depuis son espace."}
          </EtatVide>
          {partagee && moi && <Quitter moi={moi} apres={recharger} />}
        </Carte>
        {salle?.active && moi && <MesPatientsSurTv salle={salle.id} moi={moi} />}
        </>
      )}
    </>
  );
}

const enregistrer = (p_reglages: Record<string, unknown>, p_etablissement: string | null) =>
  appeler<string>("enregistrer_salle", { p_reglages, p_etablissement });

/* ---- Ouvrir, fermer ------------------------------------------------------------- */

function Activation({ etablissement, active, apres }: { etablissement: string | null; active: boolean; apres: () => void }) {
  const verrou = useVerrou();
  const [enCours, setEnCours] = useState(false);
  const [fermeture, setFermeture] = useState(false);
  const ouvrir = () => verrou(async () => {
    setEnCours(true);
    const r = await enregistrer({ active: true }, etablissement);
    setEnCours(false);
    if (r.erreur !== undefined) return notifier(r.erreur, "erreur");
    notifier("Salle d’attente ouverte.");
    apres();
  });
  return (
    <Carte titre="Ouverture">
      <div className="vt-reglage">
        <div>
          <p className="vt-fort">Salle d’attente</p>
          <p className="vt-meta">
            {active
              ? "Ouverte. La page « Salle d’attente » apparaît dans le menu des médecins et de leurs assistant(e)s."
              : "Fermée. Arrivées, appels et file du jour se gèrent sur une page dédiée, une fois ouverte."}
          </p>
        </div>
        <Interrupteur libelle="Salle d’attente" actif={active} disabled={enCours} onChange={(v) => (v ? ouvrir() : setFermeture(true))} />
      </div>
      {fermeture && (
        <Confirmation
          titre="Fermer la salle d’attente ?" action="Fermer la salle d’attente" destructif onFermer={() => setFermeture(false)}
          onConfirmer={async () => {
            const r = await enregistrer({ active: false }, etablissement);
            if (r.erreur !== undefined) return r.erreur;
            notifier("Salle d’attente fermée.");
            apres();
          }}
        >
          La page disparaît du menu. Rien n’est effacé : les patients gardent leur statut, à terminer depuis « Rendez-vous »
          ou l’agenda.
        </Confirmation>
      )}
    </Carte>
  );
}

/* ---- Nom et délais ------------------------------------------------------------------ */

const DELAIS = [
  ["retard_min", "Retard d’un patient", "Au-delà, il est « À qualifier », et classé selon son heure d’arrivée."],
  ["attente_surveiller_min", "Attente à surveiller", "Depuis l’arrivée du patient."],
  ["attente_longue_min", "Attente trop longue", "Doit dépasser l’attente à surveiller."],
] as const;

function Seuils({ salle, etablissement, apres }: {
  salle: NonNullable<ReglagesSalle["salle"]>;
  etablissement: string | null;
  apres: () => void;
}) {
  const verrou = useVerrou();
  const [saisie, setSaisie] = useState(() => ({
    nom: salle.nom, retard_min: `${salle.retard_min}`, attente_surveiller_min: `${salle.attente_surveiller_min}`,
    attente_longue_min: `${salle.attente_longue_min}`,
  }));
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const envoyer = () => verrou(async () => {
    const [retard, surveiller, longue] = DELAIS.map(([cle]) => Number(saisie[cle]));
    if (!saisie.nom.trim()) return setErreur("Donnez un nom à la salle.");
    if ([retard, surveiller, longue].some((n) => !Number.isInteger(n) || n < 1)) return setErreur("Indiquez des minutes entières. Exemple : 15.");
    if (longue <= surveiller) return setErreur("L’attente trop longue doit dépasser l’attente à surveiller.");
    setErreur(null);
    setEnCours(true);
    const r = await enregistrer({ nom: saisie.nom.trim(), retard_min: retard, attente_surveiller_min: surveiller, attente_longue_min: longue }, etablissement);
    setEnCours(false);
    if (r.erreur !== undefined) return setErreur(r.erreur);
    notifier("Réglages enregistrés.");
    apres();
  });

  return (
    <Carte titre="Nom et délais">
      <form className="vt-pile" onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
        <Champ libelle="Nom de la salle" required maxLength={80} value={saisie.nom} onChange={(e) => setSaisie((s) => ({ ...s, nom: e.target.value }))} />
        <div className="vt-grille">
          {DELAIS.map(([cle, libelle, aide]) => (
            <Champ
              key={cle} libelle={libelle} aide={aide} type="number" inputMode="numeric" min={1} max={240} required suffixe="min"
              value={saisie[cle]} onChange={(e) => setSaisie((s) => ({ ...s, [cle]: e.target.value }))}
            />
          ))}
        </div>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <div className="vt-rangee"><Bouton type="submit" niveau="principal" enCours={enCours}>Enregistrer</Bouton></div>
      </form>
    </Carte>
  );
}

/* ---- Médecins et cabinets ------------------------------------------------------------- */

function Medecins({ reglages, partage, moi, apres }: {
  reglages: ReglagesSalle;
  /** Salle d'un indépendant : il peut y inviter un confrère. */
  partage: boolean;
  moi?: string | null;
  apres: () => void;
}) {
  const [invite, setInvite] = useState(false);
  const [aRetirer, setARetirer] = useState<{ id: string; nom: string } | null>(null);
  return (
    <Carte
      titre="Médecins et cabinets" corps={false} description="Le numéro du cabinet est annoncé au patient à chaque appel."
      action={partage && <Bouton icone={UserPlus} onClick={() => setInvite(true)}>Inviter un confrère</Bouton>}
    >
      {reglages.medecins.length === 0 ? <EtatVide icone={Stethoscope} titre="Aucun médecin rattaché pour le moment" /> : (
        <div className="vt-lignes vt-lignes-sans-avatar">
          {reglages.medecins.map((m) => (
            <div key={m.id} className="vt-ligne">
              <div className="vt-ligne-texte"><p className="vt-fort">{m.nom}</p></div>
              <div className="vt-ligne-suite">
                {m.statut === "invite" ? <Statut ton="attente">Invitation envoyée</Statut> : <Cabinet key={m.cabinet} medecin={m} apres={apres} />}
                {partage && m.id !== moi && (
                  <Bouton className="vt-texte-danger" aria-label={`Retirer ${m.nom} de la salle`} onClick={() => setARetirer(m)}>Retirer</Bouton>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {invite && <InviterConfrere onFermer={() => setInvite(false)} apres={apres} />}
      {aRetirer && (
        <Confirmation
          titre={`Retirer ${aRetirer.nom} de votre salle ?`} action="Retirer de la salle" destructif onFermer={() => setARetirer(null)}
          onConfirmer={async () => {
            const r = await appeler("quitter_salle", { p_medecin: aRetirer.id });
            if (r.erreur !== undefined) return r.erreur;
            notifier(`${aRetirer.nom} ne partage plus votre salle.`);
            apres();
          }}
        >
          Ses rendez-vous et ses patients ne changent pas. Sa file ne s’affiche plus dans cette salle.
        </Confirmation>
      )}
    </Carte>
  );
}

function Cabinet({ medecin, apres }: { medecin: ReglagesSalle["medecins"][number]; apres: () => void }) {
  const verrou = useVerrou();
  const [numero, setNumero] = useState(medecin.cabinet ? `${medecin.cabinet}` : "");
  const [enCours, setEnCours] = useState(false);
  const change = numero !== `${medecin.cabinet ?? ""}` && numero !== "";
  const envoyer = () => verrou(async () => {
    const n = Number(numero);
    if (!Number.isInteger(n) || n < 1 || n > 20) return notifier("Le numéro du cabinet va de 1 à 20.", "erreur");
    setEnCours(true);
    const r = await appeler("regler_medecin_salle", { p_medecin: medecin.id, p_cabinet: n });
    setEnCours(false);
    if (r.erreur !== undefined) return notifier(r.erreur, "erreur");
    notifier(`${medecin.nom} : cabinet ${n}.`);
    apres();
  });
  return (
    <form className="vt-salle-cabinet" onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
      <label>
        Cabinet<span className="vt-cache"> de {medecin.nom}</span>
        <input type="number" inputMode="numeric" min={1} max={20} className="vt-saisie" value={numero} onChange={(e) => setNumero(e.target.value)} />
      </label>
      <Bouton type="submit" disabled={!change} enCours={enCours}>Enregistrer</Bouton>
    </form>
  );
}

/* ---- Partage entre indépendants ---------------------------------------------------------- */

function InviterConfrere({ onFermer, apres }: { onFermer: () => void; apres: () => void }) {
  const verrou = useVerrou();
  const [email, setEmail] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const envoyer = () => verrou(async () => {
    if (!/^[^\s@]+@[^\s@]+$/.test(email.trim())) return setErreur("Indiquez une adresse complète. Exemple : prenom@exemple.com.");
    setEnCours(true);
    const r = await appeler("inviter_confrere_salle", { p_email: email.trim() });
    setEnCours(false);
    if (r.erreur !== undefined) return setErreur(r.erreur);
    notifier("Invitation envoyée. Votre confrère doit l’accepter.");
    apres();
    onFermer();
  });
  return (
    <Fenetre
      titre="Inviter un confrère" onFermer={onFermer} onEnvoyer={envoyer} bloquee={enCours} modifiee={!!email}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours}>Envoyer l’invitation</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <p>
          Vos patients et les siens suivront les mêmes numéros de ticket. Chacun ne voit que ses propres patients ; un(e)
          assistant(e) ne voit que les médecins qui l’ont accepté(e).
        </p>
        <Champ
          libelle="Adresse e-mail du confrère" type="email" required autoComplete="off" placeholder="prenom@exemple.com" value={email}
          erreur={erreur} aide="Celle de son compte Docteur 224. Il doit exercer en indépendant."
          onChange={(e) => { setEmail(e.target.value); setErreur(null); }}
        />
      </div>
    </Fenetre>
  );
}

function Invitations({ invitations, apres }: { invitations: ReglagesSalle["invitations"]; apres: () => void }) {
  const verrou = useVerrou();
  const [enCours, setEnCours] = useState<string | null>(null);
  if (invitations.length === 0) return null;
  const repondre = (salle: string, accepter: boolean) => verrou(async () => {
    setEnCours(`${salle}-${accepter}`);
    const r = await appeler("repondre_invitation_salle", { p_salle: salle, p_accepter: accepter });
    setEnCours(null);
    if (r.erreur !== undefined) return notifier(r.erreur, "erreur");
    notifier(accepter ? "Vous partagez maintenant cette salle." : "Invitation refusée.");
    apres();
  });
  return (
    <Carte titre="Invitation à partager une salle" corps={false} description="Accepter ferme votre propre salle, si vous en avez une.">
      <div className="vt-lignes vt-lignes-sans-avatar">
        {invitations.map((i) => (
          <div key={i.salle_id} className="vt-ligne">
            <Armchair />
            <div className="vt-ligne-texte">
              <p className="vt-fort">{i.nom}</p>
              <p className="vt-meta">De {i.de}</p>
            </div>
            <div className="vt-ligne-suite">
              <Bouton niveau="principal" enCours={enCours === `${i.salle_id}-true`} onClick={() => repondre(i.salle_id, true)}>Accepter</Bouton>
              <Bouton className="vt-texte-danger" enCours={enCours === `${i.salle_id}-false`} onClick={() => repondre(i.salle_id, false)}>Refuser</Bouton>
            </div>
          </div>
        ))}
      </div>
    </Carte>
  );
}

function Quitter({ moi, apres }: { moi: string; apres: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <div className="vt-carte-corps">
      <Bouton className="vt-texte-danger" onClick={() => setOuvert(true)}>Quitter cette salle</Bouton>
      {ouvert && (
        <Confirmation
          titre="Quitter la salle de votre confrère ?" action="Quitter la salle" destructif onFermer={() => setOuvert(false)}
          onConfirmer={async () => {
            const r = await appeler("quitter_salle", { p_medecin: moi });
            if (r.erreur !== undefined) return r.erreur;
            notifier("Vous ne partagez plus cette salle.");
            apres();
          }}
        >
          Vos rendez-vous ne changent pas. Vous pourrez ouvrir votre propre salle.
        </Confirmation>
      )}
    </div>
  );
}
