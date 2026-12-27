"use client";

import { useMemo, useRef, useState } from "react";
import { Jeton, Jetons } from "@/components/admin/Referentiels";
import { Bouton, Carte, Message } from "@/components/vitalis/base";
import { Champ } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Plus, Trash2 } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  ajouterAListeContenu, changerEmojiSpecialite, retirerSpecialite, suggererEmojiSpecialite, useSpecialitesAdmin,
  type SpecialiteAdmin,
} from "@/lib/admin";
import { CATALOGUE_SPECIALITES } from "@/lib/catalogue-specialites";
import { PALETTE_EMOJIS, devinerEmojiSpecialite, estEmoji, normaliser } from "@/lib/icones-specialites";

/*
 * Spécialités proposées, avec l'icône que les patients voient sur l'accueil :
 * elle est devinée à la saisie, et l'administrateur peut la corriger.
 *
 * La saisie reste libre : le catalogue n'est qu'une aide, aucune plateforme ne
 * peut prévoir tous les services qu'un établissement voudra référencer. Les
 * spécialités déjà ouvertes disparaissent des suggestions.
 */

/** Ces emojis sont du contenu, montré tel que le patient le voit. */
function PaletteEmojis({ valeur, onChoisir }: { valeur: string; onChoisir: (emoji: string) => void }) {
  const [libre, setLibre] = useState("");
  return (
    <div className="vt-pile">
      <div className="vt-emojis" role="group" aria-label="Icônes" data-emoji-libre>
        {PALETTE_EMOJIS.map((emoji) => (
          <button key={emoji} type="button" aria-label={`Choisir ${emoji}`} aria-pressed={emoji === valeur} onClick={() => onChoisir(emoji)}>{emoji}</button>
        ))}
      </div>
      <div className="vt-champ-action vt-champ-etroit">
        <Champ libelle="Autre emoji" value={libre} onChange={(e) => setLibre(e.target.value)} data-emoji-libre />
        <Bouton disabled={!estEmoji(libre)} onClick={() => onChoisir(libre.trim())}>Utiliser</Bouton>
      </div>
    </div>
  );
}

export default function SpecialitesProposees() {
  const { specialites, ...lecture } = useSpecialitesAdmin();
  const [ajout, setAjout] = useState(false);
  const [retouche, setRetouche] = useState<SpecialiteAdmin | null>(null);
  const [aRetirer, setARetirer] = useState<SpecialiteAdmin | null>(null);

  return (
    <Carte
      titre="Spécialités proposées" description="L’icône est déduite du nom et reste modifiable : touchez une spécialité pour la changer."
      action={<Bouton icone={Plus} onClick={() => setAjout(true)}>Ajouter une spécialité</Bouton>}
    >
      <Jetons lecture={lecture} vide={specialites.length === 0 && "Aucune spécialité proposée."}>
        {specialites.map((s) => (
          <Jeton key={s.id} nom={s.nom} onRetirer={() => setARetirer(s)}>
            <button type="button" aria-label={`${s.nom} : changer l’icône`} data-infobulle="Changer l’icône" onClick={() => setRetouche(s)}>
              <span aria-hidden="true" data-emoji-libre>{s.emoji}</span>{s.nom}
            </button>
          </Jeton>
        ))}
      </Jetons>

      {ajout && <AjoutSpecialite specialites={specialites} onFermer={() => setAjout(false)} onAjoutee={lecture.recharger} />}
      {retouche && <RetoucheIcone specialite={retouche} onFermer={() => setRetouche(null)} onChangee={lecture.recharger} />}
      {aRetirer && (
        <Confirmation
          destructif icone={Trash2} titre={`Retirer « ${aRetirer.nom} » ?`} action="Retirer la spécialité" onFermer={() => setARetirer(null)}
          onConfirmer={async () => {
            const { erreur } = await retirerSpecialite(aRetirer.id, aRetirer.nom);
            if (erreur) return erreur;
            notifier(`${aRetirer.nom} est retirée.`);
            lecture.recharger();
          }}
        >
          Elle ne sera plus proposée. Le retrait est refusé si des professionnels y sont rattachés.
        </Confirmation>
      )}
    </Carte>
  );
}

function RetoucheIcone({ specialite, onFermer, onChangee }: {
  specialite: SpecialiteAdmin;
  onFermer: () => void;
  onChangee: () => void;
}) {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  async function choisir(emoji: string) {
    if (enCours) return;
    setEnCours(true);
    setErreur(null);
    const { erreur: refus } = await changerEmojiSpecialite(specialite.id, specialite.nom, emoji);
    setEnCours(false);
    if (refus) return setErreur(refus);
    notifier(`L’icône de ${specialite.nom} est changée.`);
    onChangee();
    onFermer();
  }
  return (
    <Fenetre titre={`Icône de ${specialite.nom}`} sousTitre="Elle change dès que vous la choisissez." onFermer={onFermer} bloquee={enCours}>
      <div className="vt-pile">
        <PaletteEmojis valeur={specialite.emoji} onChoisir={(e) => void choisir(e)} />
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}

function AjoutSpecialite({ specialites, onFermer, onAjoutee }: {
  specialites: SpecialiteAdmin[];
  onFermer: () => void;
  onAjoutee: () => void;
}) {
  const [nom, setNom] = useState("");
  const [emoji, setEmoji] = useState("");
  // `auto` distingue l'icône déduite du nom de celle que l'admin a imposée :
  // une fois qu'il a choisi, plus rien ne doit la remplacer sous ses doigts.
  const [auto, setAuto] = useState(true);
  const [palette, setPalette] = useState(false);
  const [recherche, setRecherche] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const champ = useRef<HTMLInputElement>(null);

  const dejaOuvertes = useMemo(() => new Set(specialites.map((s) => normaliser(s.nom))), [specialites]);
  // Liste entière, sans plafond : la couper donnait l'impression que le
  // catalogue s'arrêtait à la lettre A.
  const suggestions = useMemo(() => {
    const saisie = normaliser(nom.trim());
    return CATALOGUE_SPECIALITES.filter((s) => !dejaOuvertes.has(normaliser(s)) && (!saisie || normaliser(s).includes(saisie)));
  }, [nom, dejaOuvertes]);
  const doublon = nom.trim() !== "" && dejaOuvertes.has(normaliser(nom.trim()));

  function saisir(valeur: string) {
    setNom(valeur);
    setErreur(null);
    if (auto) setEmoji(devinerEmojiSpecialite(valeur) ?? "");
  }

  /** Complète l'icône par la route serveur si le dictionnaire a séché. */
  async function completerIcone(valeur: string) {
    if (!auto || !valeur.trim() || devinerEmojiSpecialite(valeur)) return;
    setRecherche(true);
    const propose = await suggererEmojiSpecialite(valeur.trim());
    setRecherche(false);
    // L'admin a pu choisir son icône pendant l'appel : sa décision prime.
    setEmoji((actuel) => (actuel ? actuel : propose));
  }

  async function ajouter() {
    const valeur = nom.trim();
    if (!valeur) return setErreur("Saisissez ou choisissez une spécialité.");
    if (doublon) return;
    setEnvoi(true);
    // Une icône vide signifie « pas encore résolue » : on la demande avant
    // d'écrire, plutôt que de laisser la colonne vide.
    const icone = emoji || (await suggererEmojiSpecialite(valeur));
    const { erreur: refus } = await ajouterAListeContenu("specialites", valeur, icone);
    setEnvoi(false);
    if (refus) return setErreur(refus);
    notifier(`${valeur} est ajoutée.`);
    onAjoutee();
    onFermer();
  }

  return (
    <Fenetre
      titre="Ajouter une spécialité" onFermer={onFermer} onEnvoyer={() => void ajouter()} bloquee={envoi}
      pied={
        <>
          <BoutonFermer disabled={envoi} />
          <Bouton type="submit" niveau="principal" icone={Plus} enCours={envoi || recherche} disabled={!nom.trim() || doublon}>Ajouter</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <Champ
          ref={champ} libelle="Nom de la spécialité" aide="Choisissez dans la liste ou saisissez un autre nom." autoComplete="off"
          value={nom} onChange={(e) => saisir(e.target.value)} onBlur={() => void completerIcone(nom)}
          erreur={doublon ? `« ${nom.trim()} » est déjà proposée.` : erreur}
        />
        <div className="vt-rangee">
          <span className="vt-emoji-choisi" aria-hidden="true" data-emoji-libre>{emoji || "–"}</span>
          <Bouton aria-expanded={palette} onClick={() => setPalette(!palette)}>Choisir l’icône</Bouton>
          <span className="vt-meta" role="status">{recherche ? "Recherche d’une icône…" : emoji ? "" : "Proposée d’après le nom."}</span>
        </div>
        {palette && (
          <PaletteEmojis
            valeur={emoji}
            onChoisir={(choisi) => {
              setEmoji(choisi);
              setAuto(false);
              setPalette(false);
            }}
          />
        )}
        {suggestions.length > 0 && (
          <ul className="vt-suggestions" aria-label="Spécialités du catalogue">
            {suggestions.map((s) => (
              <li key={s}>
                <button
                  type="button" className="vt-menu-entree"
                  // Le clic doit compter avant que le champ ne perde le focus.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    saisir(s);
                    void completerIcone(s);
                    champ.current?.focus();
                  }}
                >
                  <span aria-hidden="true" data-emoji-libre>{devinerEmojiSpecialite(s) ?? "⚕️"}</span>{s}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Fenetre>
  );
}
