"use client";

import { useMemo, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { ChampImage, LignePublication, useDonnees, useImageProvisoire, Vignette } from "@/components/admin/Publication";
import { usePagination } from "@/components/site/Pagination";
import EditeurTexteRiche from "@/components/site/EditeurTexteRiche";
import { Attente, Bouton, BoutonIcone, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Message, PiedPagination } from "@/components/vitalis/base";
import { Champ, Choix, Liste, ZoneTexte } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { ExternalLink, HeartPulse, Plus, X } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { CATEGORIES_SUGGEREES, type ConseilSante } from "@/lib/conseils-sante";
import {
  basculerDrapeau, creerConseil, echangerPositions, listerConseils, modifierConseil, supprimerConseil, televerserImage,
  type BrouillonConseil,
} from "@/lib/conseils-sante-admin";

/*
 * Conseils santé : l'écran qui alimente la page publique /conseils-sante.
 *
 * Réservé à la permission « Paramètres » (comme la charte publique). Les
 * écritures passent par la session de l'administrateur, la RLS (0091) fait le
 * reste ; seule l'image part par une route serveur, vers Cloudinary.
 */

const VIDE: BrouillonConseil = {
  emoji: "", categorie: "", titre: "", resume: "", contenu: "", gestes: [""], quand_consulter: "",
  image_url: null, image_id: null, vedette: false, publie: true,
};
const NOUVELLE = "__nouvelle__";

export default function ConseilsSanteAdmin() {
  const { donnees: liste, chargement, erreur, recharger } = useDonnees<ConseilSante[]>(listerConseils, []);
  const { tranche, setPage, ...pagination } = usePagination(liste, 20);
  const [edition, setEdition] = useState<{ conseil: ConseilSante | null } | null>(null);
  const illisible = erreur && liste.length === 0;

  return (
    <AdminShell permission="parametres" refondu>
      <EnTetePage titre="Conseils santé" description="Rédiger, illustrer et publier les fiches de prévention.">
        <BoutonLien href="/conseils-sante" target="_blank" icone={ExternalLink}>Voir la page</BoutonLien>
        <Bouton niveau="principal" icone={Plus} disabled={chargement || illisible} onClick={() => setEdition({ conseil: null })}>Nouvelle fiche</Bouton>
      </EnTetePage>
      {erreur && !illisible && <Message ton="attente" annonce>La liste n’a pas pu être actualisée. Elle montre la dernière lecture réussie.</Message>}
      <Carte corps={false}>
        {illisible ? (
          <EtatErreur titre="Les fiches n’ont pas pu être lues" reessayer={recharger} />
        ) : chargement ? (
          [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={56} /></div>)
        ) : liste.length === 0 ? (
          <EtatVide icone={HeartPulse} titre="Aucune fiche pour l’instant">
            Créez la première : elle apparaîtra aussitôt sur la page publique Conseils santé.
          </EtatVide>
        ) : (
          <ul>
            {tranche.map((c) => {
              const i = liste.indexOf(c);
              const [avant, apres] = [liste[i - 1], liste[i + 1]];
              return (
                <LignePublication
                  key={c.id} nom={c.titre} publie={c.publie} vedette={c.vedette} recharger={recharger}
                  detail={`${c.categorie ? `${c.categorie} · ` : ""}${c.resume}`}
                  vignette={<Vignette url={c.image_url} emoji={c.emoji} icone={HeartPulse} />}
                  onPublier={() => basculerDrapeau(c, "publie", !c.publie)}
                  onVedette={() => basculerDrapeau(c, "vedette", !c.vedette)}
                  onMonter={avant ? () => echangerPositions(c, avant) : null}
                  onDescendre={apres ? () => echangerPositions(c, apres) : null}
                  onModifier={() => setEdition({ conseil: c })}
                  suppression={{
                    action: () => supprimerConseil(c), titre: `Supprimer « ${c.titre} » ?`, bouton: "Supprimer la fiche",
                    consequence: "La fiche et son image sont supprimées définitivement. Un lien déjà partagé ne mènera plus nulle part.",
                  }}
                />
              );
            })}
          </ul>
        )}
        <PiedPagination {...pagination} onPage={setPage} libelle="fiches" />
      </Carte>
      {edition && (
        <Editeur
          conseil={edition.conseil} onFerme={() => setEdition(null)}
          categoriesExistantes={liste.flatMap((c) => c.categorie ?? [])}
          onEnregistre={() => {
            setEdition(null);
            notifier("Fiche enregistrée.");
            void recharger();
          }}
        />
      )}
    </AdminShell>
  );
}

function Editeur({ conseil, categoriesExistantes, onFerme, onEnregistre }: {
  conseil: ConseilSante | null;
  categoriesExistantes: string[];
  onFerme: () => void;
  onEnregistre: () => void;
}) {
  const [depart] = useState<BrouillonConseil>(() => conseil
    ? {
        emoji: conseil.emoji ?? "", categorie: conseil.categorie ?? "", titre: conseil.titre, resume: conseil.resume,
        contenu: conseil.contenu, gestes: conseil.gestes.length ? conseil.gestes : [""],
        quand_consulter: conseil.quand_consulter ?? "", image_url: conseil.image_url, image_id: conseil.image_id,
        vedette: conseil.vedette, publie: conseil.publie,
      }
    : VIDE);
  const [b, setB] = useState(depart);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const maj = (p: Partial<BrouillonConseil>) => setB((v) => ({ ...v, ...p }));
  const image = useImageProvisoire({
    route: "/api/admin/conseils-sante/image", courante: { url: b.image_url, id: b.image_id }, televerser: televerserImage,
    onChange: ({ url, id }) => maj({ image_url: url, image_id: id }), onErreur: setErreur,
  });

  // Les suggestions et les catégories déjà utilisées, dédoublonnées et triées.
  const categories = useMemo(
    () => [...new Set([...CATEGORIES_SUGGEREES, ...categoriesExistantes])].sort((x, y) => x.localeCompare(y, "fr")),
    [categoriesExistantes]
  );
  const [categorieLibre, setCategorieLibre] = useState(!!depart.categorie && !categories.includes(depart.categorie));

  async function enregistrer() {
    setErreur(null);
    setEnCours(true);
    const res = conseil ? await modifierConseil(conseil.id, b) : await creerConseil(b);
    setEnCours(false);
    if (!res.ok) return setErreur(res.erreur ?? "Enregistrement refusé.");
    image.solder();
    onEnregistre();
  }

  return (
    <Fenetre
      format="plein" titre={conseil ? "Modifier la fiche" : "Nouvelle fiche"} sousTitre={conseil?.titre}
      bloquee={enCours || image.envoi} modifiee={JSON.stringify(b) !== JSON.stringify(depart)}
      onFermer={() => {
        image.abandonner();
        onFerme();
      }}
      pied={
        <>
          <BoutonFermer disabled={enCours || image.envoi} />
          <Bouton niveau="principal" enCours={enCours} disabled={image.envoi} onClick={() => void enregistrer()}>
            {conseil ? "Enregistrer les modifications" : "Créer la fiche"}
          </Bouton>
        </>
      }
    >
      <div className="vt-pile vt-centre vt-redaction">
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <Champ libelle="Titre" required value={b.titre} onChange={(e) => maj({ titre: e.target.value })} placeholder="Se protéger du paludisme" />
        <div className="vt-grille">
          <Liste
            libelle="Catégorie" value={categorieLibre ? NOUVELLE : b.categorie}
            onChange={(e) => {
              const libre = e.target.value === NOUVELLE;
              setCategorieLibre(libre);
              maj({ categorie: libre ? "" : e.target.value });
            }}
          >
            <option value="">Aucune</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            <option value={NOUVELLE}>Nouvelle catégorie…</option>
          </Liste>
          {categorieLibre && <Champ libelle="Nom de la nouvelle catégorie" autoFocus value={b.categorie} onChange={(e) => maj({ categorie: e.target.value })} />}
          <Champ libelle="Emoji" aide="Affiché quand la fiche n’a pas d’image." maxLength={4} value={b.emoji} onChange={(e) => maj({ emoji: e.target.value })} data-emoji-libre />
        </div>
        <ZoneTexte
          libelle="Résumé" aide="Affiché sur la carte et en aperçu de partage." required rows={2} value={b.resume} onChange={(e) => maj({ resume: e.target.value })}
          placeholder="En une ou deux phrases, ce que le lecteur retiendra."
        />
        <ChampImage libelle="Image" url={b.image_url} image={image} />
        <div>
          <p className="vt-legende">Contenu détaillé</p>
          <EditeurTexteRiche libelle="Contenu détaillé" invite="Rédigez le contenu détaillé de la fiche…" valeur={b.contenu} onChange={(contenu) => maj({ contenu })} />
        </div>
        <div className="vt-pile-serree" role="group" aria-label="Gestes clés">
          <p className="vt-legende">Gestes clés</p>
          <p className="vt-champ-aide">La liste à puces de la fiche.</p>
          {b.gestes.map((geste, i) => (
            <div key={i} className="vt-champ-ligne vt-geste">
              <input
                className="vt-saisie" aria-label={`Geste ${i + 1}`} value={geste} placeholder="Un geste concret, à l’impératif."
                onChange={(e) => maj({ gestes: b.gestes.map((g, j) => (j === i ? e.target.value : g)) })}
              />
              <BoutonIcone libelle={`Retirer le geste ${i + 1}`} icone={X} onClick={() => maj({ gestes: b.gestes.filter((_, j) => j !== i) })} />
            </div>
          ))}
          <div><Bouton niveau="tertiaire" icone={Plus} onClick={() => maj({ gestes: [...b.gestes, ""] })}>Ajouter un geste</Bouton></div>
        </div>
        <ZoneTexte
          libelle="Quand consulter" aide="Le garde-fou de la fiche." rows={2} value={b.quand_consulter} onChange={(e) => maj({ quand_consulter: e.target.value })}
          placeholder="Les signes qui doivent amener à consulter sans attendre."
        />
        <div className="vt-rangee vt-rangee-aeree">
          <Choix checked={b.publie} onChange={(e) => maj({ publie: e.target.checked })}>Publiée (visible du public)</Choix>
          <Choix checked={b.vedette} onChange={(e) => maj({ vedette: e.target.checked })}>À la une</Choix>
        </div>
      </div>
    </Fenetre>
  );
}
