"use client";

import { useState } from "react";
import { FicheAbsente } from "@/components/etablissement/communs";
import EtablissementShell from "@/components/etablissement/EtablissementShell";
import GalerieVitalis from "@/components/pro/GalerieVitalis";
import PhotoVitalis from "@/components/pro/PhotoVitalis";
import { Attente, Bouton, Carte, EnTetePage, Message, Statut } from "@/components/vitalis/base";
import { Champ, ZoneTexte } from "@/components/vitalis/champs";
import { ExternalLink, Globe, MapPin, Phone, Save } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  enregistrerInformationsEtablissement, useEtablissementConnecte, type EtablissementConnecte,
  type InformationsEtablissement as Fiche,
} from "@/lib/etablissement";
import {
  chiffresTelephone, formaterTelephoneGN, INDICATIF_GN, MESSAGE_TELEPHONE_GN, telephoneGuineenValide,
  versTelephoneInternational,
} from "@/lib/telephone";

/*
 * Informations : la fiche publique de l'établissement.
 *
 * Deux champs restent en lecture : le TYPE fixe le palier facturé (verrou de la
 * migration 0054), et la VILLE, une relation, pilote la recherche et la carte.
 * Les deux se changent avec l'administration.
 */

const depuisFiche = (e: EtablissementConnecte): Fiche => ({
  nom: e.nom,
  type: e.type,
  description: e.description,
  adresse: e.adresseRue,
  quartier: e.quartier,
  // Le champ saisit 9 chiffres ; la base garde la forme internationale.
  telephone: chiffresTelephone(e.telephone),
  email: e.email,
  siteWeb: e.siteWeb,
  rccm: e.rccm,
});

/** « clinique.gn » sans protocole mènerait à une page de Docteur 224. */
const adresseSite = (site: string) => (/^https?:\/\//i.test(site) ? site : `https://${site}`);

export default function InformationsEtablissement() {
  const { etablissement, chargement, erreur, recharger } = useEtablissementConnecte();
  if (!chargement && !etablissement) return <FicheAbsente erreur={erreur} recharger={recharger} />;

  return (
    <EtablissementShell>
      <EnTetePage titre="Informations" description="La fiche de votre établissement telle que les patients la voient">
        {etablissement && <div>{etablissement.statut === "valide"
          ? <Statut ton="succes">Établissement vérifié</Statut>
          : etablissement.statut === "refuse"
            ? <Statut ton="danger">Validation refusée</Statut>
            : <Statut ton="attente">En cours de validation</Statut>}</div>}
      </EnTetePage>

      {etablissement ? <Formulaire etab={etablissement} recharger={recharger} /> : (
        <Carte titre="Fiche publique"><Attente hauteur={320} /></Carte>
      )}

      <div className="vt-duo">
        <Carte titre="Photo de l’établissement" description="Elle illustre votre fiche publique.">
          {etablissement
            ? <PhotoVitalis photoUrl={etablissement.photoUrl} nom={etablissement.nom} onChangement={recharger} />
            : <Attente hauteur={72} />}
        </Carte>
        {etablissement && <Coordonnees etab={etablissement} />}
      </div>

      <Carte titre="Photos de l’établissement" description="Affichées sur votre fiche publique.">
        <GalerieVitalis proprietaireId={etablissement?.id} type="etablissement" />
      </Carte>
    </EtablissementShell>
  );
}

function Formulaire({ etab, recharger }: { etab: EtablissementConnecte; recharger: () => void }) {
  /*
   * La saisie ne vit que tant que la fiche du serveur n'a pas bougé : le
   * formulaire se recale de lui-même après chaque enregistrement.
   */
  const [saisie, setSaisie] = useState<{ depuis: string; valeurs: Fiche } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const serveur = depuisFiche(etab);
  const reference = JSON.stringify(serveur);
  const v = saisie?.depuis === reference ? saisie.valeurs : serveur;
  const modifie = JSON.stringify(v) !== reference;

  const champ = (cle: keyof Fiche) => ({
    value: v[cle],
    onChange: (e: { target: { value: string } }) => modifier(cle, e.target.value),
  });
  function modifier(cle: keyof Fiche, valeur: string) {
    setErreur(null);
    setSaisie({ depuis: reference, valeurs: { ...v, [cle]: valeur } });
  }

  const nomVide = v.nom.trim() === "";
  const telephoneInvalide = v.telephone !== "" && !telephoneGuineenValide(v.telephone);
  const emailInvalide = v.email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email);
  const bloque = nomVide || telephoneInvalide || emailInvalide;

  async function enregistrer() {
    if (bloque || !modifie || enCours) return;
    setErreur(null);
    setEnCours(true);
    const res = await enregistrerInformationsEtablissement(etab.id, {
      nom: v.nom.trim(),
      description: v.description.trim(),
      adresse: v.adresse.trim(),
      quartier: v.quartier.trim(),
      // Chaîne vide plutôt que numéro tronqué : un « 622 00 » à moitié saisi
      // ne doit pas se retrouver sur la fiche publique.
      telephone: versTelephoneInternational(v.telephone),
      email: v.email.trim(),
      siteWeb: v.siteWeb.trim(),
      rccm: v.rccm.trim(),
    });
    setEnCours(false);
    if (res.erreur) return setErreur(res.erreur);
    notifier("Fiche enregistrée.");
    recharger();
  }

  return (
    <form
      className="vt-pile" noValidate aria-label="Fiche publique"
      onSubmit={(e) => {
        e.preventDefault();
        void enregistrer();
      }}
    >
      <Carte titre="Fiche publique">
        <div className="vt-grille vt-grille-large">
          <div className="vt-toute-largeur">
            <Champ libelle="Nom de l’établissement" required erreur={nomVide ? "Le nom ne peut pas être vide." : null} {...champ("nom")} />
          </div>
          <Champ
            libelle="Type" readOnly value={v.type || "—"}
            aide="Il détermine le palier d’abonnement : sa modification passe par l’administration de la plateforme."
          />
          <Champ libelle="RCCM" placeholder="Ex. GC-KAL/123.456A/2021" aide="Registre du Commerce et du Crédit Mobilier." {...champ("rccm")} />
          <div className="vt-toute-largeur">
            <ZoneTexte libelle="Description" rows={4} placeholder="Ce que les patients doivent savoir de votre établissement." {...champ("description")} />
          </div>
          <Champ libelle="Adresse" placeholder="Rue, immeuble, repère" {...champ("adresse")} />
          <Champ libelle="Quartier" {...champ("quartier")} />
          <Champ
            libelle="Ville" readOnly value={etab.ville || "—"}
            aide="Elle sert à la recherche et à la carte : elle se change avec l’administration."
          />
          <Champ
            libelle="Téléphone" prefixe={INDICATIF_GN} inputMode="numeric" autoComplete="tel-national" placeholder="6XX XX XX XX"
            value={formaterTelephoneGN(v.telephone)} onChange={(e) => modifier("telephone", chiffresTelephone(e.target.value))}
            erreur={telephoneInvalide ? MESSAGE_TELEPHONE_GN : null}
          />
          <Champ libelle="E-mail" type="email" autoComplete="email" erreur={emailInvalide ? "Adresse e-mail incomplète." : null} {...champ("email")} />
          <Champ libelle="Site web" type="url" placeholder="https://…" {...champ("siteWeb")} />
        </div>
      </Carte>
      {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      <div className={`vt-barre-enregistrer vt-barre-fixe${modifie ? "" : " vt-md"}`}>
        <p aria-live="polite">
          {!modifie ? "Aucune modification" : bloque ? "Champs à corriger" : "À enregistrer"}
        </p>
        <div className="vt-rangee">
          {modifie && !enCours && (
            <Bouton onClick={() => { setErreur(null); setSaisie(null); }}>Annuler</Bouton>
          )}
          <Bouton type="submit" niveau="principal" icone={Save} enCours={enCours} disabled={!modifie || bloque}>Enregistrer</Bouton>
        </div>
      </div>
    </form>
  );
}

/** Ce qui est ENREGISTRÉ, pour vérifier d'un geste que chaque lien aboutit. */
function Coordonnees({ etab }: { etab: EtablissementConnecte }) {
  const liens = [
    etab.adresse && {
      libelle: "Itinéraire", valeur: etab.adresse, icone: MapPin, externe: true,
      href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(etab.adresse)}`,
    },
    etab.telephone && {
      libelle: "Appeler", valeur: `${INDICATIF_GN} ${formaterTelephoneGN(etab.telephone)}`, icone: Phone, externe: false,
      href: `tel:${etab.telephone.replace(/\s/g, "")}`,
    },
    etab.siteWeb && { libelle: "Site web", valeur: etab.siteWeb, icone: Globe, externe: true, href: adresseSite(etab.siteWeb) },
  ].filter((l) => !!l);

  return (
    <Carte titre="Coordonnées enregistrées" corps={liens.length === 0}>
      {liens.length === 0 ? <p className="vt-meta">Aucune coordonnée enregistrée pour l’instant.</p> : liens.map((l) => (
        <a key={l.libelle} className="vt-ligne vt-ligne-lien" href={l.href} {...(l.externe && { target: "_blank", rel: "noopener noreferrer" })}>
          <l.icone />
          <span className="vt-ligne-texte">
            <span className="vt-fort">{l.libelle}</span>
            <span className="vt-meta vt-coupe vt-ligne-seconde">{l.valeur}</span>
          </span>
          {l.externe && <ExternalLink taille={16} />}
        </a>
      ))}
    </Carte>
  );
}
