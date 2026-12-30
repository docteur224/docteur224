"use client";

import { useState } from "react";
import { lisible } from "@/components/assistant/communs";
import { useSaisieEnCours } from "@/components/medecin/fiche/contexte";
import { Attente, Bouton, BoutonIcone, Carte, Message } from "@/components/vitalis/base";
import { Champ, Liste, ZoneTexte } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { Pencil, Plus, X } from "@/components/vitalis/icones";
import { useVerrou } from "@/components/vitalis/verrou";
import { orthographeProche } from "@/lib/allergies";
import { enregistrerInfosMedicales, GROUPES_SANGUINS, type DossierPatient, type InfosMedicales as Infos } from "@/lib/pro";

/*
 * Le bloc médical de la fiche : groupe sanguin, allergies, antécédents,
 * traitements en cours — ce qu'on relit avant de prescrire. Les allergies ont
 * leur propre liste plutôt qu'une ligne de texte : noyées dans un paragraphe
 * d'antécédents, elles se ratent.
 *
 * L'écriture est réservée au médecin ; la base le vérifie aussi.
 */
export default function InfosMedicales({ dossier, modifiable, onEnregistre, onRelire }: {
  dossier: DossierPatient | null;
  modifiable: boolean;
  /** Après l'écriture : relit le dossier, la fenêtre se ferme ensuite. */
  onEnregistre: () => Promise<void>;
  onRelire: () => Promise<void>;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [relecture, setRelecture] = useState(false);
  const infos = dossier?.infos;

  if (!dossier) return <Carte titre="Informations médicales"><Attente hauteur={96} /></Carte>;

  /* Rien n'est modifiable tant que rien n'est lu : l'enregistrement remplace
     les quatre rubriques, un formulaire ouvert à vide les effacerait. */
  if (!infos) {
    return (
      <Carte titre="Informations médicales">
        <div className="vt-pile">
          <Message ton="danger" titre="Non lues">
            La lecture a échoué : groupe sanguin, allergies, antécédents et traitements sont inconnus de cet écran.
          </Message>
          <div>
            <Bouton
              enCours={relecture}
              onClick={async () => {
                setRelecture(true);
                await onRelire();
                setRelecture(false);
              }}
            >
              Réessayer
            </Bouton>
          </div>
        </div>
      </Carte>
    );
  }

  return (
    <Carte
      titre="Informations médicales"
      action={modifiable && (
        <Bouton icone={Pencil} aria-label="Modifier les informations médicales" onClick={() => setOuvert(true)}>Modifier</Bouton>
      )}
    >
      <dl className="vt-fiche">
        <div><dt>Groupe sanguin</dt><dd className="vt-fort">{infos.groupeSanguin || "—"}</dd></div>
        <div>
          <dt>Allergies</dt>
          <dd className={infos.allergies.length ? "vt-texte-danger" : undefined}>
            {infos.allergies.length ? infos.allergies.join(", ") : "Aucune renseignée"}
          </dd>
        </div>
        <div><dt>Antécédents</dt><dd className="vt-texte-libre">{infos.antecedents || "—"}</dd></div>
        <div><dt>Traitements en cours</dt><dd className="vt-texte-libre">{infos.traitements || "—"}</dd></div>
      </dl>
      {ouvert && (
        <FormulaireInfos infos={infos} cle={dossier.cle} onFermer={() => setOuvert(false)} onEnregistre={onEnregistre} />
      )}
    </Carte>
  );
}

function FormulaireInfos({ infos, cle, onFermer, onEnregistre }: {
  infos: Infos;
  cle: string;
  onFermer: () => void;
  onEnregistre: () => Promise<void>;
}) {
  // Valeurs de départ figées : la relecture qui suit l'écriture ne les change pas.
  const [depart] = useState(infos);
  const verrou = useVerrou();
  const [groupe, setGroupe] = useState(depart.groupeSanguin ?? "");
  const [allergies, setAllergies] = useState<string[]>(depart.allergies);
  const [saisie, setSaisie] = useState("");
  const [aAjouter, setAAjouter] = useState<string | null>(null);
  const [antecedents, setAntecedents] = useState(depart.antecedents);
  const [traitements, setTraitements] = useState(depart.traitements);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const modifiee =
    groupe !== (depart.groupeSanguin ?? "") || !!saisie.trim() || antecedents !== depart.antecedents ||
    traitements !== depart.traitements || allergies.join("\n") !== depart.allergies.join("\n");
  useSaisieEnCours(modifiee);

  function ajouter() {
    const propre = saisie.trim();
    setAAjouter(null);
    if (!propre) return;
    // Insensible à la casse : « Pénicilline » et « pénicilline » sont la même
    // allergie, et deux entrées pour une seule font douter.
    if (!allergies.some((a) => a.toLowerCase() === propre.toLowerCase())) setAllergies([...allergies, propre]);
    setSaisie("");
  }

  async function enregistrer() {
    // Tapée mais pas ajoutée : l'enregistrement la perdrait sans un mot.
    if (saisie.trim()) {
      return setAAjouter(`« ${saisie.trim()} » n’est pas encore dans la liste. Appuyez sur « Ajouter », ou videz le champ.`);
    }
    setEnCours(true);
    setErreur(null);
    const res = await enregistrerInfosMedicales(cle, {
      groupeSanguin: groupe || null, allergies, antecedents: antecedents.trim(), traitements: traitements.trim(), majLe: null,
    }).catch((e: Error) => ({ erreur: e.message }));
    if (res.erreur) {
      setEnCours(false);
      return setErreur(lisible(res.erreur));
    }
    await onEnregistre();
    onFermer();
  }

  return (
    <Fenetre
      titre="Informations médicales" sousTitre="Ce que vous relirez avant de prescrire" format="large"
      modifiee={modifiee} bloquee={enCours} onFermer={onFermer} onEnvoyer={() => verrou(enregistrer)}
      pied={
        <>
          <BoutonFermer disabled={enCours}>Annuler</BoutonFermer>
          <Bouton type="submit" niveau="principal" enCours={enCours}>Enregistrer</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <Liste libelle="Groupe sanguin" value={groupe} onChange={(e) => setGroupe(e.target.value)}>
          <option value="">Non renseigné</option>
          {GROUPES_SANGUINS.map((g) => <option key={g} value={g}>{g}</option>)}
        </Liste>
        <div className="vt-pile-serree">
          <div className="vt-champ-action">
            <Champ
              libelle="Allergies" value={saisie} maxLength={80} placeholder="Pénicilline, arachides…" autoComplete="off" erreur={aAjouter}
              onChange={(e) => { setSaisie(e.target.value); setAAjouter(null); }}
              onKeyDown={(e) => {
                // Entrée ajoute l'allergie et n'envoie rien : c'est le geste
                // qu'on fait d'instinct après avoir tapé le mot.
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                ajouter();
              }}
            />
            <Bouton icone={Plus} disabled={!saisie.trim()} onClick={ajouter}>Ajouter</Bouton>
          </div>
          {allergies.map((a) => {
            const juste = orthographeProche(a);
            return juste && (
              <Message
                key={a} ton="attente"
                action={
                  <Bouton
                    petit
                    onClick={() => setAllergies([...new Set(allergies.map((x) => (x === a ? juste : x)))])}
                  >
                    Corriger
                  </Bouton>
                }
              >
                « {a} » : vouliez-vous écrire « {juste} » ?
              </Message>
            );
          })}
          {allergies.length > 0 && (
            <ul className="vt-jetons" aria-label="Allergies enregistrées dans la liste">
              {allergies.map((a) => (
                <li key={a} className="vt-jeton">
                  <span className="vt-texte-danger">{a}</span>
                  <BoutonIcone
                    petit libelle={`Retirer l’allergie ${a}`} icone={X}
                    onClick={() => setAllergies(allergies.filter((x) => x !== a))}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
        <ZoneTexte
          libelle="Antécédents" rows={3} maxLength={1000} placeholder="Hypertension · paludisme (2024)…"
          value={antecedents} onChange={(e) => setAntecedents(e.target.value)}
        />
        <ZoneTexte
          libelle="Traitements en cours" rows={3} maxLength={1000} placeholder="Amlodipine 5 mg · 1 par jour…"
          value={traitements} onChange={(e) => setTraitements(e.target.value)}
        />
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
