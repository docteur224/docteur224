"use client";

import { useState } from "react";
import { Jeton, Jetons } from "@/components/admin/Referentiels";
import { Bouton, Carte } from "@/components/vitalis/base";
import { Champ, Liste } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Plus, Trash2 } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { ajouterCommune, retirerCommune, useCommunesAdmin, useVillesAdmin, type CommuneAdmin } from "@/lib/admin";

/*
 * Communes couvertes, par ville.
 *
 * Une commune n'existe pas seule : elle appartient à une ville, d'où cette
 * carte à part, avec un sélecteur de ville en tête.
 *
 * Le retrait est proposé ici alors qu'il ne l'est ni pour les villes ni pour
 * les assurances : ce référentiel se construit au fil de l'eau et une faute de
 * frappe doit pouvoir se corriger. Retirer une commune n'efface rien chez les
 * professionnels : `medecins.commune` est du texte libre, pas une clé étrangère.
 */

export default function CommunesCouvertes() {
  const { villes, ...lectureVilles } = useVillesAdmin();
  const [villeId, setVilleId] = useState("");
  const [nouvelle, setNouvelle] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [aRetirer, setARetirer] = useState<CommuneAdmin | null>(null);

  // La première ville sert de valeur par défaut. C'est ELLE qu'il faut
  // interroger, et non l'état brut `villeId`, vide au premier rendu.
  const villeCourante = villeId || villes[0]?.id || "";
  const { communes, ...lecture } = useCommunesAdmin(villeCourante || undefined);

  async function ajouter() {
    const nom = nouvelle.trim();
    setErreur(null);
    if (!nom) return;
    if (!villeCourante) return setErreur("Choisissez d’abord une ville.");
    setEnCours(true);
    const res = await ajouterCommune(villeCourante, nom);
    setEnCours(false);
    if (res.erreur) return setErreur(res.erreur);
    setNouvelle("");
    notifier(`${nom} est ajoutée.`);
    lecture.recharger();
  }

  return (
    <Carte titre="Communes couvertes" description="Proposées aux professionnels dans le menu « Commune » de leur adresse, pour la ville sélectionnée.">
      <div className="vt-pile">
        <div className="vt-champ-etroit">
          <Liste libelle="Ville" value={villeCourante} onChange={(e) => setVilleId(e.target.value)}>
            {villes.map((v) => <option key={v.id} value={v.id}>{v.nom}</option>)}
          </Liste>
        </div>
        <Jetons
          lecture={lectureVilles.erreur ? lectureVilles : lecture} enAttente={lectureVilles.chargement}
          vide={communes.length === 0 && "Aucune commune référencée pour cette ville : les professionnels y saisissent leur commune en texte libre."}
        >
          {communes.map((c) => <Jeton key={c.id} nom={c.nom} onRetirer={() => setARetirer(c)} />)}
        </Jetons>
        <form
          className="vt-champ-action vt-champ-etroit"
          onSubmit={(e) => {
            e.preventDefault();
            if (!enCours) void ajouter();
          }}
        >
          <Champ
            libelle="Commune à ajouter" value={nouvelle} erreur={erreur} autoComplete="off"
            onChange={(e) => {
              setNouvelle(e.target.value);
              setErreur(null);
            }}
          />
          <Bouton type="submit" icone={Plus} enCours={enCours}>Ajouter</Bouton>
        </form>
      </div>
      {aRetirer && (
        <Confirmation
          destructif icone={Trash2} titre={`Retirer « ${aRetirer.nom} » ?`} action="Retirer la commune" onFermer={() => setARetirer(null)}
          onConfirmer={async () => {
            const res = await retirerCommune(aRetirer.id, aRetirer.nom);
            if (res.erreur) return res.erreur;
            notifier(`${aRetirer.nom} est retirée.`);
            lecture.recharger();
          }}
        >
          Elle ne sera plus proposée dans le menu « Commune ». Les adresses déjà enregistrées ne changent pas.
        </Confirmation>
      )}
    </Carte>
  );
}
