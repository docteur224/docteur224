"use client";

import { useState } from "react";
import type { Envoyer } from "@/components/medecin/profil/champs";
import { Attente, Bouton, BoutonIcone, Carte, EtatErreur, Message } from "@/components/vitalis/base";
import { Champ, Valeur } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Plus, Trash2 } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { useAssurancesMedecin } from "@/lib/pro";

/** Une ligne de la fiche : un intitulé, et ce qui le précise. */
export interface Element {
  titre: string;
  detail?: string;
}

/** Diplômes, parcours ou langues : la liste entière est réécrite à chaque changement. */
export function ListeFiche({ titre, vide, elements, ajout, retrait, enregistrer }: {
  titre: string;
  vide: string;
  elements: Element[];
  ajout: { bouton: string; libelle: string; exemple: string; detail?: { libelle: string; exemple: string } };
  /** Bouton de confirmation du retrait, et nom de l'élément pour le lecteur d'écran. */
  retrait: { action: string; nom: string };
  enregistrer: (elements: Element[]) => Promise<string | undefined>;
}) {
  const [ouverte, setOuverte] = useState(false);
  const [aRetirer, setARetirer] = useState<number | null>(null);

  return (
    <Carte titre={titre} corps={elements.length === 0} action={<Bouton icone={Plus} aria-label={ajout.bouton} onClick={() => setOuverte(true)}>Ajouter</Bouton>}>
      {elements.length === 0 ? <p className="vt-meta">{vide}</p> : elements.map((e, i) => (
        <div key={`${e.titre}-${i}`} className="vt-ligne">
          <div className="vt-ligne-texte">
            <p className="vt-fort">{e.titre}</p>
            {e.detail && <p className="vt-meta">{e.detail}</p>}
          </div>
          <BoutonIcone icone={Trash2} libelle={`Retirer ${retrait.nom} ${e.titre}`} onClick={() => setARetirer(i)} />
        </div>
      ))}
      {ouverte && (
        <FenetreAjout
          {...ajout} dejaPris={ajout.detail ? [] : elements.map((e) => e.titre)} onFermer={() => setOuverte(false)}
          enregistrer={(e) => enregistrer([...elements, e])}
        />
      )}
      {aRetirer !== null && elements[aRetirer] && (
        <Confirmation
          destructif titre={`Retirer « ${elements[aRetirer].titre} » ?`} action={retrait.action} onFermer={() => setARetirer(null)}
          onConfirmer={() => enregistrer(elements.filter((_, i) => i !== aRetirer))}
        >
          Il ne s’affichera plus sur votre fiche publique.
        </Confirmation>
      )}
    </Carte>
  );
}

function FenetreAjout({ bouton, libelle, exemple, detail, dejaPris, onFermer, enregistrer }: {
  bouton: string;
  libelle: string;
  exemple: string;
  detail?: { libelle: string; exemple: string };
  dejaPris: string[];
  onFermer: () => void;
  enregistrer: (element: Element) => Promise<string | undefined>;
}) {
  const [saisie, setSaisie] = useState({ titre: "", detail: "" });
  const [tente, setTente] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const titre = saisie.titre.trim();
  const faute = !titre ? `Ce champ est nécessaire. Exemple : ${exemple}.` : dejaPris.includes(titre) ? `${titre} figure déjà dans la liste.` : null;

  async function ajouter() {
    if (enCours) return;
    setTente(true);
    setErreur(null);
    if (faute) return;
    setEnCours(true);
    const echec = await enregistrer({ titre, detail: saisie.detail.trim() });
    setEnCours(false);
    if (echec) setErreur(echec);
    else onFermer();
  }

  return (
    <Fenetre
      titre={bouton} onFermer={onFermer} bloquee={enCours} modifiee={!!(saisie.titre || saisie.detail)} onEnvoyer={() => void ajouter()}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours}>Ajouter</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <Champ
          libelle={libelle} required placeholder={`Ex. ${exemple}`} value={saisie.titre} erreur={tente ? faute : null}
          onChange={(e) => setSaisie({ ...saisie, titre: e.target.value })}
        />
        {detail && (
          <Champ
            libelle={detail.libelle} placeholder={`Ex. ${detail.exemple}`} value={saisie.detail}
            onChange={(e) => setSaisie({ ...saisie, detail: e.target.value })}
          />
        )}
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}

export function Assurances({ medecinId, envoyer }: { medecinId: string; envoyer: Envoyer }) {
  const { referentiel, actives, basculer, chargement, erreur, recharger } = useAssurancesMedecin(medecinId);
  return (
    <Carte titre="Assurances acceptées" description="Parmi les assurances référencées par la plateforme." corps={!erreur}>
      {erreur ? <EtatErreur titre="Les assurances n’ont pas pu être chargées" reessayer={recharger} />
        : chargement ? <Attente hauteur={44} />
        : referentiel.length === 0 ? <p className="vt-meta">Aucune assurance n’est référencée pour l’instant.</p> : (
        <div className="vt-valeurs" role="group" aria-label="Assurances acceptées">
          {referentiel.map((a) => {
            const active = actives.has(a.id);
            return (
              <Valeur
                key={a.id} actif={active}
                onClick={async () => {
                  const echec = await envoyer(() => basculer(a.id, !active), active ? `${a.libelle} retirée.` : `${a.libelle} ajoutée.`);
                  if (echec) notifier(`${a.libelle} : le changement n’a pas été enregistré. ${echec}`, "erreur");
                }}
              >
                {a.libelle}
              </Valeur>
            );
          })}
        </div>
      )}
    </Carte>
  );
}
