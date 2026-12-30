"use client";

import { Bouton, BoutonIcone } from "@/components/vitalis/base";
import { Choix, ZoneTexte } from "@/components/vitalis/champs";
import { Plus, X } from "@/components/vitalis/icones";
import { rechercherActes } from "@/lib/actes";
import {
  LIGNE_ACTE_VIDE, ligneActeRemplie, optionsEnBase, type DomaineActe, type LigneActe, type OptionsActes,
} from "@/lib/prescription-actes";
import ModelesOrdonnance from "./ModelesOrdonnance";
import RechercheLigne from "./RechercheLigne";

/*
 * Ordonnance d'actes : une ligne par analyse ou par examen, des modèles
 * réutilisables, et le contexte clinique dit UNE FOIS en bas. Ni posologie, ni
 * durée, ni alerte allergie : on ne prescrit pas une NFS « deux fois par jour ».
 */

const chercheur = (domaine: DomaineActe) => async (saisie: string) => {
  const { items, erreur } = await rechercherActes(domaine, saisie);
  return { erreur, propositions: items.map((a) => ({ ligne: { acteId: a.id, libelle: a.libelle }, detail: a.categorie })) };
};

const TEXTES = {
  biologie: {
    unite: "analyse", ajouter: "Ajouter une analyse", exemple: "Bilan préopératoire", jeun: "Prélèvement à jeun",
    invite: "Rechercher : NFS, glycémie, créatinine…", aide: "Facultatif, imprimé sur l’ordonnance : ce qui aide à interpréter.",
    renseignements: "Asthénie depuis 3 semaines, suspicion d’anémie.", chercher: chercheur("biologie"),
  },
  // Renseignements obligatoires : ils décident des incidences et de l'injection.
  imagerie: {
    unite: "examen", ajouter: "Ajouter un examen", exemple: "Bilan traumatologique", jeun: "Patient à jeun",
    invite: "Rechercher : échographie, scanner, radio…", aide: "Le radiologue en tire le protocole de l’examen.",
    renseignements: "Traumatisme du genou droit, suspicion de lésion méniscale.", chercher: chercheur("imagerie"),
  },
};

export default function EditeurActes({ domaine, lignes, onLignes, options, onOptions }: {
  domaine: DomaineActe;
  lignes: LigneActe[];
  onLignes: (lignes: LigneActe[]) => void;
  /** Ce qui porte sur l'ordonnance entière : renseignements cliniques, « à jeun », « urgent ». */
  options: OptionsActes;
  onOptions: (options: OptionsActes) => void;
}) {
  const t = TEXTES[domaine];
  const remplacer = (i: number, ligne: LigneActe) => onLignes(lignes.map((l, j) => (j === i ? ligne : l)));
  const retirer = (i: number) => {
    const reste = lignes.filter((_, j) => j !== i);
    onLignes(reste.length ? reste : [{ ...LIGNE_ACTE_VIDE }]);
  };

  return (
    <div className="vt-pile">
      <ModelesOrdonnance
        domaine={domaine} unite={t.unite} exemple={t.exemple} ligneVide={LIGNE_ACTE_VIDE} lignes={lignes} options={optionsEnBase(options)}
        onCharger={(nouvelles, m) => {
          onLignes(nouvelles);
          onOptions(m.options ?? {});
        }}
      />

      <ol className="vt-prescription">
        {lignes.map((l, i) => (
          <li key={i}>
            <div className="vt-prescription-tete">
              <span className="vt-numero">{i + 1}</span>
              {ligneActeRemplie(l) ? (
                <>
                  <b className="vt-ligne-texte vt-fort vt-coupe">{l.libelle}</b>
                  <Bouton petit niveau="tertiaire" aria-label={`Changer ${l.libelle}`} onClick={() => remplacer(i, { ...LIGNE_ACTE_VIDE })}>Changer</Bouton>
                </>
              ) : (
                <RechercheLigne<LigneActe>
                  libelle={`${domaine === "biologie" ? "Analyse" : "Examen"} ${i + 1}`} invite={t.invite} minimum={2} autoFocus={i > 0}
                  horsBase="Hors référentiel" panne="Le référentiel n’a pas répondu. Vous pouvez saisir l’intitulé à la main."
                  chercher={t.chercher} libre={(libelle) => ({ acteId: null, libelle })} onChoisir={(ligne) => remplacer(i, ligne)}
                />
              )}
              <BoutonIcone petit libelle={`Retirer la ligne ${i + 1}`} icone={X} onClick={() => retirer(i)} />
            </div>
          </li>
        ))}
      </ol>

      <div>
        <Bouton
          icone={Plus} disabled={!ligneActeRemplie(lignes.at(-1) ?? LIGNE_ACTE_VIDE)}
          onClick={() => onLignes([...lignes, { ...LIGNE_ACTE_VIDE }])}
        >
          {t.ajouter}
        </Bouton>
      </div>

      <ZoneTexte
        libelle="Renseignements cliniques" required={domaine === "imagerie"} aide={t.aide} rows={2} maxLength={1000}
        value={options.renseignements ?? ""} placeholder={t.renseignements}
        onChange={(e) => onOptions({ ...options, renseignements: e.target.value })}
      />

      <div>
        <div className="vt-rangee vt-rangee-aeree">
          <Choix checked={!!options.jeun} onChange={(e) => onOptions({ ...options, jeun: e.target.checked })}>{t.jeun}</Choix>
          <Choix checked={!!options.urgent} onChange={(e) => onOptions({ ...options, urgent: e.target.checked })}>Urgent</Choix>
        </div>
        <p className="vt-meta">
          Imprimé en tête de l’ordonnance : « urgent » s’adresse au laboratoire, « à jeun » au patient.
        </p>
      </div>
    </div>
  );
}
