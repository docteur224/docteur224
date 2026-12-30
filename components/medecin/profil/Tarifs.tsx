"use client";

import { useState } from "react";
import { ChampAuto, type Envoyer } from "@/components/medecin/profil/champs";
import { Attente, Bouton, EtatErreur, EtatVide, Message } from "@/components/vitalis/base";
import { Champ, Liste } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Plus, Stethoscope, Trash2 } from "@/components/vitalis/icones";
import { formatGNF } from "@/lib/format";
import {
  ajouterTarif, LIBELLES_LIEU, ligneDeReference, MAX_TARIFS, modifierTarif, supprimerTarif, useTarifsMedecin,
  type LieuTarif, type TarifMedecin,
} from "@/lib/tarifs";

/*
 * Soins, actes et tarifs : la SEULE liste des actes proposés (migration 0027),
 * celle où le patient choisit son motif. Un prix vide se dit « selon le cas » ;
 * jamais 0, qui annoncerait une gratuité.
 */
const LIEUX: LieuTarif[] = ["cabinet", "domicile", "tous"];
const chiffres = (v: string) => v.replace(/\D/g, "");
const prixFaux = (v: string) => (v && Number(v) <= 0 ? "Indiquez un montant en GNF, ou laissez la case vide." : null);
const SANS_INTITULE = "Donnez un intitulé au soin. Exemple : Consultation.";
const optionsLieu = LIEUX.map((l) => <option key={l} value={l}>{LIBELLES_LIEU[l]}</option>);

export default function Tarifs({ medecinId, visiteDomicile, envoyer }: {
  medecinId: string;
  /** Le lieu ne se choisit que si le médecin se déplace. */
  visiteDomicile: boolean;
  envoyer: Envoyer;
}) {
  const { tarifs, chargement, erreur, recharger } = useTarifsMedecin(medecinId);
  const [ajout, setAjout] = useState(false);
  const [aRetirer, setARetirer] = useState<TarifMedecin | null>(null);
  const reference = ligneDeReference(tarifs);
  const complete = tarifs.length >= MAX_TARIFS;

  if (erreur) return <EtatErreur titre="Vos soins et tarifs n’ont pas pu être chargés" reessayer={recharger} />;
  if (chargement) return <Attente hauteur={160} />;

  const modifier = async (id: string, maj: Parameters<typeof modifierTarif>[1]) => {
    const echec = await envoyer(() => modifierTarif(id, maj));
    if (!echec) recharger();
    return echec;
  };

  return (
    <div className="vt-pile">
      {tarifs.length === 0 && (
        <EtatVide icone={Stethoscope} titre="Aucun soin pour le moment">Ajoutez au moins votre consultation standard.</EtatVide>
      )}
      {tarifs.map((t) => (
        <div key={t.id} className="vt-encadre">
          <div className="vt-tarif">
            <ChampAuto
              libelle="Soin ou acte" valeur={t.libelle} controler={(v) => (v ? null : SANS_INTITULE)}
              enregistrer={(v) => modifier(t.id, { libelle: v })}
            />
            <ChampAuto
              libelle="Prix" suffixe="GNF" inputMode="numeric" placeholder="Selon le cas" filtrer={chiffres} controler={prixFaux}
              valeur={t.montant === null ? "" : String(t.montant)} enregistrer={(v) => modifier(t.id, { montant: v ? Number(v) : null })}
            />
            {visiteDomicile && (
              <Liste libelle="S’applique" value={t.lieu} onChange={(e) => void modifier(t.id, { lieu: e.target.value as LieuTarif })}>
                {optionsLieu}
              </Liste>
            )}
          </div>
          <div className="vt-encadre-tete">
            <p className="vt-meta vt-ligne-texte">
              {t.montant === null ? "Prix selon le cas : vous l’annoncerez au patient."
                : t.id === reference?.id
                  ? `Tarif de référence : ${formatGNF(t.montant)} s’affiche sur votre fiche et dans les résultats de recherche.`
                  : formatGNF(t.montant)}
            </p>
            <Bouton petit niveau="tertiaire" icone={Trash2} aria-label={`Retirer le soin ${t.libelle}`} onClick={() => setARetirer(t)}>Retirer</Bouton>
          </div>
        </div>
      ))}
      <div className="vt-rangee">
        <Bouton icone={Plus} disabled={complete} onClick={() => setAjout(true)}>Ajouter un soin</Bouton>
        {complete && <span className="vt-meta">Liste complète ({MAX_TARIFS} soins) : retirez-en un pour en ajouter un autre.</span>}
      </div>

      {ajout && (
        <FenetreAjout
          visiteDomicile={visiteDomicile} onFermer={() => setAjout(false)}
          enregistrer={(libelle, montant, lieu) => envoyer(() => ajouterTarif(libelle, montant, tarifs.length, lieu), `${libelle} ajouté à vos soins.`)}
          onFait={() => {
            setAjout(false);
            recharger();
          }}
        />
      )}
      {aRetirer && (
        <Confirmation
          destructif titre={`Retirer « ${aRetirer.libelle} » ?`} action="Retirer le soin" onFermer={() => setARetirer(null)}
          onConfirmer={async () => {
            const echec = await envoyer(() => supprimerTarif(aRetirer.id), `${aRetirer.libelle} retiré de vos soins.`);
            if (echec) return echec;
            recharger();
          }}
        >
          Les patients ne pourront plus le choisir en réservant. Les rendez-vous déjà pris ne changent pas.
        </Confirmation>
      )}
    </div>
  );
}

function FenetreAjout({ visiteDomicile, onFermer, enregistrer, onFait }: {
  visiteDomicile: boolean;
  onFermer: () => void;
  enregistrer: (libelle: string, montant: number | null, lieu: LieuTarif) => Promise<string | undefined>;
  onFait: () => void;
}) {
  const [libelle, setLibelle] = useState("");
  const [montant, setMontant] = useState("");
  const [lieu, setLieu] = useState<LieuTarif>("cabinet");
  const [tente, setTente] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function ajouter() {
    if (enCours) return;
    setTente(true);
    setErreur(null);
    if (!libelle.trim() || prixFaux(montant)) return;
    setEnCours(true);
    const echec = await enregistrer(libelle.trim(), montant ? Number(montant) : null, visiteDomicile ? lieu : "cabinet");
    setEnCours(false);
    if (echec) setErreur(echec);
    else onFait();
  }

  return (
    <Fenetre
      titre="Ajouter un soin" onFermer={onFermer} bloquee={enCours} modifiee={!!(libelle || montant)} onEnvoyer={() => void ajouter()}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours}>{enCours ? "Ajout…" : "Ajouter le soin"}</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <Champ
          libelle="Soin ou acte" required placeholder="Ex. Vaccination" value={libelle} erreur={tente && !libelle.trim() ? SANS_INTITULE : null}
          onChange={(e) => setLibelle(e.target.value)}
        />
        <Champ
          libelle="Prix (facultatif)" suffixe="GNF" inputMode="numeric" value={montant} erreur={tente ? prixFaux(montant) : null}
          aide="Laissez vide si le montant dépend du cas : l’acte s’affichera « selon le cas »."
          onChange={(e) => setMontant(chiffres(e.target.value))}
        />
        {visiteDomicile && <Liste libelle="S’applique" value={lieu} onChange={(e) => setLieu(e.target.value as LieuTarif)}>{optionsLieu}</Liste>}
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
