"use client";

import { useState } from "react";
import { useVerrou } from "@/components/assistant/communs";
import { Bouton, Message, Statut } from "@/components/vitalis/base";
import { Champ, Interrupteur, Liste, MotDePasse, Valeur } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { Lock } from "@/components/vitalis/icones";
import { motDePasseProvisoire } from "@/lib/permissions-admin";
import { CATALOGUE_ASSISTANT, HORS_PROFIL, libelleProfil, permissionsDuProfil, PROFILS, type CleProfil } from "@/lib/permissions-assistant";
import { inviterAssistante } from "@/lib/medecins-confies";
import { creerAssistant, majPermissionsAssistant, type AssistantEquipe } from "@/lib/pro";
import { useMesMedecins } from "@/lib/salle-attente/donnees";

const majuscule = (texte: string) => texte.charAt(0).toUpperCase() + texte.slice(1);

export function FenetreCreation({ onFermer, onCree }: { onFermer: () => void; onCree: (nom: string) => void }) {
  const verrou = useVerrou();
  const [saisie, setSaisie] = useState({ nom: "", email: "", motDePasse: "" });
  const [profil, setProfil] = useState<CleProfil>("secretariat");
  const [tente, setTente] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const maj = (p: Partial<typeof saisie>) => setSaisie((s) => ({ ...s, ...p }));
  const fautes = {
    nom: saisie.nom.trim() ? null : "Indiquez le nom complet. Exemple : Aïssatou Ba.",
    email: /^[^\s@]+@[^\s@]+$/.test(saisie.email.trim()) ? null : "Indiquez une adresse complète. Exemple : prenom@exemple.com.",
    motDePasse: saisie.motDePasse.length >= 8 ? null : "Huit caractères au minimum.",
  };

  async function creer() {
    setTente(true);
    setErreur(null);
    if (fautes.nom || fautes.email || fautes.motDePasse) return;
    setEnCours(true);
    const nomComplet = saisie.nom.trim();
    const res = await creerAssistant({
      nomComplet, email: saisie.email.trim(), motDePasse: saisie.motDePasse, permissions: permissionsDuProfil(profil),
    });
    setEnCours(false);
    if (res.erreur) setErreur(res.erreur);
    else onCree(nomComplet);
  }

  return (
    <Fenetre
      titre="Ajouter un(e) assistant(e)" onFermer={onFermer} onEnvoyer={() => verrou(creer)} bloquee={enCours}
      modifiee={!!(saisie.nom || saisie.email || saisie.motDePasse)}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours}>{enCours ? "Création…" : "Créer le compte"}</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <Champ
          libelle="Nom complet" required autoComplete="off" placeholder="Ex. Aïssatou Ba" value={saisie.nom}
          erreur={tente ? fautes.nom : null} onChange={(e) => maj({ nom: e.target.value })}
        />
        <Champ
          libelle="Adresse e-mail" type="email" required autoComplete="off" placeholder="prenom@exemple.com" value={saisie.email}
          erreur={tente ? fautes.email : null}
          aide="C’est avec elle que l’assistant(e) se connectera. Elle doit être différente de celle de vos patients et de la vôtre."
          onChange={(e) => maj({ email: e.target.value })}
        />
        <div className="vt-champ-action">
          <MotDePasse
            libelle="Mot de passe provisoire" required value={saisie.motDePasse} erreur={tente ? fautes.motDePasse : null}
            aide="Communiquez-le à la personne : elle pourra le changer une fois connectée. Huit caractères au minimum."
            onChange={(e) => maj({ motDePasse: e.target.value })}
          />
          <Bouton onClick={() => maj({ motDePasse: motDePasseProvisoire() })}>Générer</Bouton>
        </div>
        <Liste
          libelle="Permissions de départ" value={profil} onChange={(e) => setProfil(e.target.value as CleProfil)}
          aide={`${PROFILS.find((p) => p.cle === profil)!.detail}. Elles se règlent ensuite une par une depuis la liste.`}
        >
          {PROFILS.map((p) => <option key={p.cle} value={p.cle}>{majuscule(p.libelle)}</option>)}
        </Liste>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}

/** Une personne qui travaille déjà pour un confrère : pas de second compte, une invitation. */
export function FenetreInvitation({ onFermer, onInvite }: { onFermer: () => void; onInvite: () => void }) {
  const verrou = useVerrou();
  const [email, setEmail] = useState("");
  const [profil, setProfil] = useState<CleProfil>("secretariat");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const envoyer = () => verrou(async () => {
    if (!/^[^\s@]+@[^\s@]+$/.test(email.trim())) return setErreur("Indiquez une adresse complète. Exemple : prenom@exemple.com.");
    setEnCours(true);
    const r = await inviterAssistante(email.trim(), permissionsDuProfil(profil));
    setEnCours(false);
    if (r.erreur !== undefined) setErreur(r.erreur);
    else onInvite();
  });
  return (
    <Fenetre
      titre="Inviter un(e) assistant(e) déjà inscrit(e)" onFermer={onFermer} onEnvoyer={envoyer} bloquee={enCours} modifiee={!!email}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours}>{enCours ? "Envoi…" : "Envoyer l’invitation"}</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <p>La personne garde son compte et ses autres médecins. Elle rejoint votre équipe après avoir accepté. Une de vos places lui est réservée dès l’invitation.</p>
        <Champ
          libelle="Adresse e-mail de son compte" type="email" required autoComplete="off" placeholder="prenom@exemple.com" value={email}
          erreur={erreur} onChange={(e) => { setEmail(e.target.value); setErreur(null); }}
        />
        <Liste
          libelle="Permissions de départ" value={profil} onChange={(e) => setProfil(e.target.value as CleProfil)}
          aide={`${PROFILS.find((p) => p.cle === profil)!.detail}. Elles ne valent que pour vous.`}
        >
          {PROFILS.map((p) => <option key={p.cle} value={p.cle}>{majuscule(p.libelle)}</option>)}
        </Liste>
      </div>
    </Fenetre>
  );
}

export function FenetrePermissions({ assistant, enregistrer: ecrire, onFermer, onFait }: {
  assistant: Pick<AssistantEquipe, "id" | "nomComplet" | "cles">;
  /** Autre écriture : personne dont ce médecin n'est pas le principal. */
  enregistrer?: (permissions: string[]) => Promise<{ erreur?: string }>;
  onFermer: () => void;
  onFait: () => void;
}) {
  const verrou = useVerrou();
  const salle = useMesMedecins().acceptes.some((m) => m.salle);
  const [brouillon, setBrouillon] = useState<string[]>(assistant.cles);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const profil = libelleProfil(brouillon);

  async function enregistrer() {
    setErreur(null);
    setEnCours(true);
    const res = await (ecrire ? ecrire(brouillon) : majPermissionsAssistant(assistant.id, brouillon)).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) setErreur(res.erreur);
    else onFait();
  }

  return (
    <Fenetre
      format="tiroir" titre={`Permissions de ${assistant.nomComplet}`} sousTitre={`Profil actuel : ${profil}`} onFermer={onFermer}
      bloquee={enCours} modifiee={[...brouillon].sort().join() !== [...assistant.cles].sort().join()}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton niveau="principal" enCours={enCours} onClick={() => verrou(enregistrer)}>{enCours ? "Enregistrement…" : "Enregistrer"}</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        {/* Les profils ne sont que des raccourcis : ce qui s'enregistre, et ce
            que la base applique, reste la liste des permissions. */}
        <div>
          <p className="vt-legende" id="profils-assistant">Appliquer un profil</p>
          <div className="vt-rangee" role="group" aria-labelledby="profils-assistant">
            {PROFILS.map((p) => (
              <Valeur key={p.cle} actif={profil === p.libelle} data-infobulle={p.detail} onClick={() => setBrouillon((b) => permissionsDuProfil(p.cle, b))}>
                {majuscule(p.libelle)}
              </Valeur>
            ))}
          </div>
        </div>
        <div>
          <p className="vt-legende">Permissions</p>
          {CATALOGUE_ASSISTANT.filter((p) => !HORS_PROFIL.includes(p.cle) || salle).map((p) => (
            <div key={p.cle} className="vt-reglage">
              <div>
                <p className="vt-fort">{p.titre}</p>
                <p className="vt-meta">{p.detail}</p>
              </div>
              <Interrupteur
                libelle={p.titre} actif={brouillon.includes(p.cle)} disabled={enCours}
                onChange={(v) => setBrouillon((b) => (v ? [...new Set([...b, p.cle])] : b.filter((c) => c !== p.cle)))}
              />
            </div>
          ))}
          <div className="vt-reglage">
            <div>
              <p className="vt-fort">Dossiers médicaux et données financières</p>
              <p className="vt-meta">Aucune de ces permissions ne les ouvre. La barrière est posée par la base de données.</p>
            </div>
            <Statut ton="danger" icone={Lock}>Interdit</Statut>
          </div>
        </div>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
