"use client";

import { useState } from "react";
import { lisible } from "@/components/assistant/communs";
import { Bouton, Message } from "@/components/vitalis/base";
import { Champ, Liste } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Save, Trash2 } from "@/components/vitalis/icones";
import { useVerrou } from "@/components/vitalis/verrou";
import {
  enregistrerModele, supprimerModele, useModelesOrdonnance, type DomaineModele, type ModeleOrdonnance,
} from "@/lib/modeles-ordonnance";
import { ligneRemplie } from "@/lib/prescription";
import type { OptionsActes } from "@/lib/prescription-actes";

const RESEAU = "La connexion a échoué. Vérifiez votre réseau, puis réessayez.";

/** Modèles du médecin : charger, enregistrer l'ordonnance en cours, supprimer. */
export default function ModelesOrdonnance<L extends { libelle: string }>({
  domaine, unite, exemple, conseil = "", ligneVide, lignes, remarques = "", options, onCharger,
}: {
  domaine: DomaineModele;
  /** Ce que compte un modèle : « médicament », « analyse », « examen ». */
  unite: string;
  exemple: string;
  /** À rappeler après un chargement. */
  conseil?: string;
  ligneVide: L;
  lignes: L[];
  remarques?: string;
  options?: OptionsActes | null;
  onCharger: (lignes: L[], modele: ModeleOrdonnance<L>) => void;
}) {
  const verrou = useVerrou();
  const [revision, setRevision] = useState(0);
  const { modeles, chargement, erreur: illisibles } = useModelesOrdonnance<L>(domaine, revision);
  const [courant, setCourant] = useState("");
  /** Les lignes du dernier modèle chargé : les remplacer ne perd rien. */
  const [chargees, setChargees] = useState("");
  const [aCharger, setACharger] = useState<ModeleOrdonnance<L> | null>(null);
  const [aSupprimer, setASupprimer] = useState<ModeleOrdonnance<L> | null>(null);
  const [nom, setNom] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [info, setInfo] = useState<{ texte: string; erreur?: boolean } | null>(null);
  const relire = () => setRevision((r) => r + 1);
  const modele = modeles.find((m) => m.id === courant);

  function charger(m: ModeleOrdonnance<L>) {
    const nouvelles = m.lignes.length ? m.lignes.map((l) => ({ ...ligneVide, ...l })) : [{ ...ligneVide }];
    setCourant(m.id);
    setChargees(JSON.stringify(nouvelles));
    onCharger(nouvelles, m);
    setInfo({ texte: `Modèle « ${m.nom} » chargé.${conseil && ` ${conseil}`}` });
  }

  async function enregistrer() {
    if (nom === null) return;
    // Même nom : le modèle est mis à jour, pas doublé.
    const existant = modeles.find((m) => m.nom.toLowerCase() === nom.trim().toLowerCase());
    setEnCours(true);
    const res = await enregistrerModele(domaine, nom, lignes.filter(ligneRemplie), remarques, existant?.id, options)
      .catch(() => ({ erreur: RESEAU }));
    setEnCours(false);
    if (res.erreur) return setInfo({ texte: lisible(res.erreur), erreur: true });
    setInfo({ texte: `Modèle « ${nom.trim()} » ${existant ? "mis à jour" : "enregistré"}.` });
    setNom(null);
    relire();
  }

  if (illisibles) {
    return (
      <Message ton="danger" annonce action={<Bouton petit onClick={relire}>Réessayer</Bouton>}>
        Vos modèles n’ont pas pu être lus. Vous pouvez prescrire sans eux.
      </Message>
    );
  }

  return (
    <div className="vt-pile-serree">
      <div className="vt-modeles">
        <Liste
          libelle="Modèle" value={courant} disabled={chargement}
          onChange={(e) => {
            const m = modeles.find((x) => x.id === e.target.value);
            if (!m) return setCourant("");
            if (lignes.some(ligneRemplie) && JSON.stringify(lignes) !== chargees) setACharger(m);
            else charger(m);
          }}
        >
          <option value="">{chargement ? "Lecture de vos modèles…" : modeles.length ? "Charger un modèle…" : "Aucun modèle enregistré"}</option>
          {modeles.map((m) => (
            <option key={m.id} value={m.id}>{m.nom} ({m.lignes.length} {unite}{m.lignes.length > 1 ? "s" : ""})</option>
          ))}
        </Liste>
        {nom === null && (
          <div className="vt-rangee">
            <Bouton icone={Save} disabled={chargement || !lignes.some(ligneRemplie)} onClick={() => setNom(modele?.nom ?? "")}>
              Enregistrer comme modèle
            </Bouton>
            {modele && (
              <Bouton icone={Trash2} className="vt-texte-danger" onClick={() => setASupprimer(modele)}>Supprimer ce modèle</Bouton>
            )}
          </div>
        )}
      </div>
      {nom !== null && (
        <div className="vt-modeles">
          <Champ
            libelle="Nom du modèle" autoFocus placeholder={`Nom : ${exemple}…`} value={nom} maxLength={80}
            onChange={(e) => setNom(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              void verrou(enregistrer);
            }}
          />
          <div className="vt-rangee">
            <Bouton enCours={enCours} onClick={() => verrou(enregistrer)}>Enregistrer</Bouton>
            <Bouton niveau="tertiaire" disabled={enCours} onClick={() => setNom(null)}>Annuler</Bouton>
          </div>
        </div>
      )}
      {info && <Message ton={info.erreur ? "danger" : "succes"} annonce>{info.texte}</Message>}
      {aCharger && (
        <Confirmation
          titre={`Charger « ${aCharger.nom} » ?`} action="Remplacer l’ordonnance" onFermer={() => setACharger(null)}
          onConfirmer={() => charger(aCharger)}
        >
          Les lignes déjà saisies dans cette ordonnance seront remplacées par celles du modèle.
        </Confirmation>
      )}
      {aSupprimer && (
        <Confirmation
          destructif titre={`Supprimer le modèle « ${aSupprimer.nom} » ?`} action="Supprimer le modèle"
          onFermer={() => setASupprimer(null)}
          onConfirmer={async () => {
            const res = await supprimerModele(aSupprimer.id);
            if (res.erreur) return lisible(res.erreur);
            setInfo({ texte: `Modèle « ${aSupprimer.nom} » supprimé.` });
            setCourant("");
            relire();
          }}
        >
          Il ne sera plus proposé. L’ordonnance en cours et celles déjà remises ne changent pas.
        </Confirmation>
      )}
    </div>
  );
}
