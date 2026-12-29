"use client";

import { useState } from "react";
import ChangerEmail from "@/components/patient/ChangerEmail";
import { lisible } from "@/components/patient/communs";
import PatientShell from "@/components/patient/PatientShell";
import { Adresse, Attente, Avatar, Bouton, Carte, EnTetePage, Message } from "@/components/vitalis/base";
import { Champ, Liste } from "@/components/vitalis/champs";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import { formatDateIntl } from "@/lib/dates";
import { enregistrerProfilPatient, useProfilConnecte, useVilles, type ProfilConnecte } from "@/lib/patient";

const champsDe = (p: ProfilConnecte) => ({
  prenom: p.prenom,
  nom: p.nom,
  telephone: p.telephone,
  dateNaissance: p.dateNaissance ?? "",
  genre: p.genre === "M" ? "Masculin" : p.genre === "F" ? "Féminin" : "",
  villeId: p.villeId ?? "",
});

export default function MonProfil() {
  const { profil } = useProfilConnecte();
  return (
    <PatientShell>
      <EnTetePage titre="Mon profil" description="Vos informations personnelles" />
      {/* Le formulaire attend le profil : enregistrer avant l'effacerait. */}
      {profil ? <Formulaire profil={profil} /> : <Carte><Attente hauteur={320} /></Carte>}
    </PatientShell>
  );
}

function Formulaire({ profil }: { profil: ProfilConnecte }) {
  const villes = useVilles();
  const verrou = useVerrou();
  // Modifications non enregistrées, superposées au profil lu.
  const [brouillon, setBrouillon] = useState<Partial<ReturnType<typeof champsDe>>>({});
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const [email, setEmail] = useState(false);

  const lu = champsDe(profil);
  const champs = { ...lu, ...brouillon };
  const nom = `${lu.prenom} ${lu.nom}`.trim();
  const modifie = JSON.stringify(champs) !== JSON.stringify(lu);
  const poser = (cle: keyof typeof lu) => (e: { target: { value: string } }) => {
    const { value } = e.target;
    setBrouillon((b) => ({ ...b, [cle]: value }));
  };

  async function enregistrer() {
    setEnCours(true);
    setErreur("");
    const res = await enregistrerProfilPatient({ ...champs, villeId: champs.villeId || null }).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    // Le brouillon s'efface de lui-même une fois le profil relu : il lui est égal.
    notifier("Profil enregistré.");
  }

  return (
    <Carte>
      <form
        className="vt-pile"
        onSubmit={(e) => {
          e.preventDefault();
          void verrou(enregistrer);
        }}
      >
        <div className="vt-identite">
          <Avatar nom={nom} />
          <div className="vt-ligne-texte">
            <p className="vt-fort">{nom || "—"}</p>
            <p className="vt-meta">
              {lu.genre === "Masculin" ? "Patient" : lu.genre ? "Patiente" : "Compte patient"} · membre depuis{" "}
              {formatDateIntl(profil.creeLe, { month: "long", year: "numeric" })}
            </p>
          </div>
        </div>
        <div className="vt-grille vt-grille-large">
          <Champ libelle="Prénom" autoComplete="given-name" value={champs.prenom} onChange={poser("prenom")} />
          <Champ libelle="Nom" autoComplete="family-name" value={champs.nom} onChange={poser("nom")} />
          <Champ libelle="Téléphone" type="tel" autoComplete="tel" value={champs.telephone} onChange={poser("telephone")} />
          <Champ libelle="Date de naissance" type="date" value={champs.dateNaissance} onChange={poser("dateNaissance")} />
          <Liste libelle="Sexe" value={champs.genre} onChange={poser("genre")}>
            {!lu.genre && <option value="">Non précisé</option>}
            <option>Féminin</option>
            <option>Masculin</option>
          </Liste>
          <Liste libelle="Ville" value={champs.villeId} onChange={poser("villeId")}>
            {!lu.villeId && <option value="">Non renseignée</option>}
            {lu.villeId && !villes.some((v) => v.id === lu.villeId) && <option value={lu.villeId}>Ville enregistrée</option>}
            {villes.map((v) => <option key={v.id} value={v.id}>{v.nom}</option>)}
          </Liste>
        </div>
        <div className="vt-reglage">
          <div>
            <p className="vt-fort">Adresse e-mail</p>
            <p className="vt-meta vt-coupe"><Adresse>{profil.email || "Aucune adresse enregistrée"}</Adresse></p>
          </div>
          <Bouton onClick={() => setEmail(true)}>Changer d’adresse</Bouton>
        </div>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <div className="vt-rangee">
          <Bouton niveau="principal" type="submit" enCours={enCours} disabled={!modifie}>Enregistrer</Bouton>
        </div>
      </form>
      {email && <ChangerEmail emailActuel={profil.email} onFermer={() => setEmail(false)} />}
    </Carte>
  );
}
