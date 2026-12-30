"use client";

import { Allergies } from "@/components/medecin/fiche/BandeauAllergies";
import { Bouton, BoutonIcone, Message } from "@/components/vitalis/base";
import { Champ, Choix, ZoneTexte } from "@/components/vitalis/champs";
import { Plus, X } from "@/components/vitalis/icones";
import { allergiesConcernees, completerProduit } from "@/lib/allergies";
import { rechercherMedicaments, reconnaitreMedicament } from "@/lib/medicaments";
import { libelleMedicament, LIGNE_VIDE, ligneRemplie, type LignePrescription } from "@/lib/prescription";
import ModelesOrdonnance from "./ModelesOrdonnance";
import RechercheLigne from "./RechercheLigne";

/*
 * Ordonnance structurée : une ligne par médicament (produit, posologie,
 * durée, quantité), des modèles réutilisables, et l'alerte allergie.
 *
 * L'alerte ne bloque pas : un médecin peut avoir de bonnes raisons de
 * prescrire malgré une allergie déclarée (allergie douteuse, désensibilisation).
 * Mais elle exige une confirmation EXPLICITE, case cochée, avant l'envoi. Une
 * alerte qu'on peut ignorer sans geste finit par ne plus être lue.
 */

const POSOLOGIES = [
  "1 comprimé le matin",
  "1 comprimé matin et soir",
  "1 comprimé 3 fois par jour",
  "1 gélule 3 fois par jour",
  "1 comprimé si douleur ou fièvre, 4 par jour au maximum",
  "1 cuillère-mesure 3 fois par jour",
  "2 bouffées si gêne respiratoire",
  "1 application matin et soir",
];
const DUREES = ["3 jours", "5 jours", "7 jours", "10 jours", "14 jours", "1 mois", "3 mois"];

type Produit = Pick<LignePrescription, "medicamentId" | "libelle" | "dci" | "classe">;
const SANS_PRODUIT: Produit = { medicamentId: null, libelle: "", dci: null, classe: null };

async function chercher(saisie: string) {
  const { items, erreur } = await rechercherMedicaments(saisie);
  return {
    erreur,
    propositions: items.map((m) => ({
      ligne: { medicamentId: m.id, libelle: libelleMedicament(m), dci: m.dci, classe: m.classe }, detail: m.classe,
    })),
  };
}

export default function EditeurPrescription({
  lignes, onLignes, remarques, onRemarques, allergies: lues, onRelireAllergies, confirmationAllergie, onConfirmationAllergie,
}: {
  lignes: LignePrescription[];
  onLignes: (lignes: LignePrescription[]) => void;
  remarques: string;
  onRemarques: (texte: string) => void;
  /** Allergies déclarées du patient ; `undefined` = lecture en cours, `null` = échouée. */
  allergies: string[] | null | undefined;
  onRelireAllergies: () => Promise<void>;
  confirmationAllergie: boolean;
  onConfirmationAllergie: (ok: boolean) => void;
}) {
  const allergies = lues ?? [];
  const alertes = lignes.map((l) => (ligneRemplie(l) ? allergiesConcernees(l, allergies) : []));

  const modifier = (i: number, champs: Partial<LignePrescription>) =>
    onLignes(lignes.map((l, j) => (j === i ? { ...l, ...champs } : l)));
  const retirer = (i: number) => {
    const reste = lignes.filter((_, j) => j !== i);
    onLignes(reste.length ? reste : [{ ...LIGNE_VIDE }]);
  };

  return (
    <div className="vt-pile">
      <Allergies allergies={lues} consigne="L’ordonnance ne peut pas être émise sans elles." onRelire={onRelireAllergies} />

      <ModelesOrdonnance
        domaine="medicament" unite="médicament" exemple="Angine de l’adulte" conseil="Vérifiez les posologies pour ce patient."
        ligneVide={LIGNE_VIDE} lignes={lignes} remarques={remarques}
        onCharger={(nouvelles, m) => {
          onLignes(nouvelles);
          onRemarques(m.remarques);
          onConfirmationAllergie(false);
        }}
      />

      <ol className="vt-prescription">
        {lignes.map((l, i) => (
          <li key={i} data-alerte={alertes[i].length ? "" : undefined}>
            <div className="vt-prescription-tete">
              <span className="vt-numero">{i + 1}</span>
              {ligneRemplie(l) ? (
                <>
                  <b className="vt-ligne-texte vt-fort vt-coupe">{l.libelle}</b>
                  <Bouton petit niveau="tertiaire" aria-label={`Changer ${l.libelle}`} onClick={() => modifier(i, SANS_PRODUIT)}>Changer</Bouton>
                </>
              ) : (
                <RechercheLigne<Produit>
                  libelle={`Médicament ${i + 1}`} invite="Rechercher : amoxicilline, paracétamol…" minimum={3} autoFocus={i > 0}
                  horsBase="Hors base"
                  panne="La base de médicaments n’a pas répondu : l’alerte allergie ne peut pas vérifier un produit saisi à la main."
                  chercher={chercher} libre={(libelle) => ({ ...SANS_PRODUIT, libelle })}
                  reconnaitre={reconnaitreMedicament}
                  onChoisir={(choix, references) => {
                    const produit = completerProduit(choix, references, allergies);
                    modifier(i, produit);
                    // La confirmation ne vaut que pour les alertes qu'on a
                    // vues : un NOUVEAU médicament en alerte la redemande ;
                    // un médicament sans alerte ne la retire pas.
                    if (allergiesConcernees(produit, allergies).length) onConfirmationAllergie(false);
                  }}
                />
              )}
              <BoutonIcone petit libelle={`Retirer la ligne ${i + 1}`} icone={X} onClick={() => retirer(i)} />
            </div>
            {alertes[i].length > 0 && (
              <Message ton="danger" annonce>
                <p className="vt-texte-danger">
                  Allergie déclarée : {alertes[i].map((a) => `${a.allergie} (${a.raison})`).join(" ; ")}
                </p>
              </Message>
            )}
            {/* Ni molécule ni classe connues : l'absence d'alerte ne veut rien dire. */}
            {ligneRemplie(l) && allergies.length > 0 && !alertes[i].length && !l.dci && !l.classe && (
              <Message ton="attente">Produit non reconnu dans la base : comparez-le vous-même aux allergies du patient.</Message>
            )}
            <div className="vt-posologie">
              <Champ
                libelle="Posologie" required list="suggestions-posologie" placeholder="1 comprimé matin et soir" value={l.posologie}
                onChange={(e) => modifier(i, { posologie: e.target.value })}
              />
              <Champ
                libelle="Durée" list="suggestions-duree" placeholder="7 jours" value={l.duree}
                onChange={(e) => modifier(i, { duree: e.target.value })}
              />
              <Champ libelle="Quantité" placeholder="2 boîtes" value={l.quantite} onChange={(e) => modifier(i, { quantite: e.target.value })} />
            </div>
          </li>
        ))}
      </ol>
      <datalist id="suggestions-posologie">{POSOLOGIES.map((s) => <option key={s} value={s} />)}</datalist>
      <datalist id="suggestions-duree">{DUREES.map((s) => <option key={s} value={s} />)}</datalist>

      <div>
        <Bouton icone={Plus} disabled={!ligneRemplie(lignes.at(-1) ?? LIGNE_VIDE)} onClick={() => onLignes([...lignes, { ...LIGNE_VIDE }])}>
          Ajouter un médicament
        </Bouton>
      </div>

      <ZoneTexte
        libelle="Remarques" aide="Facultatif, imprimé en bas de l’ordonnance." rows={2} maxLength={1000} value={remarques}
        placeholder="Revoir si la fièvre persiste au-delà de 48 h." onChange={(e) => onRemarques(e.target.value)}
      />

      {alertes.some((a) => a.length) && (
        <div className="vt-message vt-ton-danger">
          <Choix checked={confirmationAllergie} onChange={(e) => onConfirmationAllergie(e.target.checked)}>
            <b className="vt-texte-danger">Je maintiens cette prescription en connaissance de l’allergie déclarée.</b>
          </Choix>
        </div>
      )}
      <p className="vt-meta">
        Alerte allergie : comparaison avec la molécule et sa classe, pour les médicaments de la base. Une aide, pas une garantie :
        une allergie mal orthographiée ou un produit saisi hors base peut passer.
      </p>
    </div>
  );
}

/** Nombre de lignes en alerte, pour bloquer l'envoi sans confirmation. */
export function compterAlertes(lignes: LignePrescription[], allergies: string[]): number {
  return lignes.filter((l) => ligneRemplie(l) && allergiesConcernees(l, allergies).length > 0).length;
}
