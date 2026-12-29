"use client";

import { useState, type ReactNode } from "react";
import CouleursConsole from "@/components/admin/compte/CouleursConsole";
import FenetreMotDePasse from "@/components/admin/FenetreMotDePasse";
import ReglagePin from "@/components/compte/ReglagePin";
import {
  Adresse, Attente, Avatar, Bouton, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Message, Statut, type Ton,
} from "@/components/vitalis/base";
import { Champ, Onglets } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Ban, Download, Wallet } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  basculerSuspension, droitsDuCompte, fermerMonCompte, LIBELLE_EVENEMENT, LIBELLE_STATUT_ABONNEMENT,
  MESSAGE_SANS_ABONNEMENT, useDossierAbonnement,
} from "@/lib/compte";
import { formatDateIntl } from "@/lib/dates";
import { NOMS_PALIERS } from "@/lib/etablissement";
import { formatGNF } from "@/lib/format";
import { changerMotDePasse, useProfilConnecte } from "@/lib/patient";

/*
 * « Mon compte » des espaces passés à VITALIS. Les autres gardent
 * components/compte/MonCompte tant que leur refonte n'est pas faite ; les
 * données et les écritures sont les mêmes.
 */

const MOT_DE_CONFIRMATION = "FERMER";

interface Role {
  nom: string;
  /** Ce que la pause change, puis ce que la fermeture entraîne. */
  pause: string;
  fermeture: string[];
  formules?: { href: string; libelle: string };
}

const ROLES: Record<string, Role> = {
  patient: {
    nom: "Patient",
    pause: "Vous ne pouvez plus réserver tant que le compte est en pause.",
    fermeture: [
      "Vos rendez-vous à venir sont annulés et les créneaux rendus aux médecins.",
      "Vos proches et vos informations personnelles sont effacés.",
      "Vos consultations déjà honorées restent au dossier du praticien, sans votre identité.",
    ],
  },
  medecin: {
    nom: "Médecin",
    pause: "Votre fiche quitte la recherche et vous ne recevez plus de nouveaux rendez-vous.",
    fermeture: [
      "Votre fiche disparaît de la recherche et vos rendez-vous à venir sont annulés.",
      "Vos assistant(e)s perdent l’accès à votre agenda.",
      "Les consultations déjà honorées restent au dossier de vos patients.",
    ],
    formules: { href: "/espace-medecin/abonnement", libelle: "Changer de formule" },
  },
  assistant: {
    nom: "Assistant(e)",
    pause: "Vous n’avez plus accès à l’agenda du cabinet tant que le compte est en pause.",
    fermeture: [
      "Vous perdez l’accès à l’agenda du cabinet.",
      "La place que vous occupiez dans l’équipe est rendue au médecin.",
      "Les rendez-vous que vous avez pris restent à son agenda.",
    ],
  },
  etablissement: {
    nom: "Établissement",
    pause: "La fiche de l’établissement quitte la recherche.",
    fermeture: [
      "La fiche de l’établissement disparaît de la recherche.",
      "Les médecins encore rattachés doivent être détachés au préalable.",
      "L’abonnement en cours est clos.",
    ],
    // Le palier d'une structure se consulte : seule l'administration le change.
    formules: { href: "/espace-etablissement/abonnement", libelle: "Voir les paliers" },
  },
};

const NOM_FORMULE: Record<string, string> = { standard: "Standard", premium: "Premium", ...NOMS_PALIERS };
const MOYENS: Record<string, string> = { orange_money: "Orange Money", mtn_momo: "MTN MoMo", carte: "Carte bancaire" };

const TON_ABONNEMENT: Record<string, Ton> = { actif: "succes", essai: "info" };
const STATUT_VERSEMENT: Record<string, { ton: Ton; mot: string }> = {
  confirme: { ton: "succes", mot: "Confirmé" },
  refuse: { ton: "danger", mot: "Refusé" },
  rembourse: { ton: "neutre", mot: "Remboursé" },
};

const jour = (iso: string) => formatDateIntl(iso, { day: "numeric", month: "long", year: "numeric" });

export default function MonCompteVitalis({ avant }: {
  /** Ce qui ne concerne qu'un rôle, en tête des cartes. */
  avant?: ReactNode;
}) {
  const { profil, chargement } = useProfilConnecte();
  const [motDePasse, setMotDePasse] = useState(false);
  const role = profil ? ROLES[profil.role] : undefined;
  const acces = droitsDuCompte(profil?.role, null, 0);
  const suspendu = profil?.statut === "suspendu";
  const nom = `${profil?.prenom ?? ""} ${profil?.nom ?? ""}`.trim() || profil?.email || "";

  const reglageMotDePasse = (
    <div className="vt-reglage">
      <div>
        <p className="vt-fort">Mot de passe</p>
        <p className="vt-meta">Changez le mot de passe de connexion à votre compte.</p>
      </div>
      <Bouton aria-label="Modifier le mot de passe" onClick={() => setMotDePasse(true)}>Modifier</Bouton>
    </div>
  );

  return (
    <>
      <EnTetePage titre="Mon compte" description="Identité, sécurité, couleurs, abonnement et fermeture du compte" />
      {avant}

      <Carte>
        {chargement || !profil ? <Attente hauteur={48} /> : (
          <div className="vt-identite">
            <Avatar nom={nom} />
            <div className="vt-ligne-texte">
              <p className="vt-fort">{nom}</p>
              {/* Un compte ouvert par téléphone peut ne pas avoir d'e-mail. */}
              <p className="vt-meta vt-coupe">{role?.nom ?? profil.role} · <Adresse>{profil.email || profil.telephone || "—"}</Adresse></p>
              {profil.creeLe && <p className="vt-meta">Membre depuis le {jour(profil.creeLe)}</p>}
            </div>
            {suspendu ? <Statut ton="attente">Suspendu</Statut> : <Statut ton="succes">Actif</Statut>}
          </div>
        )}
      </Carte>

      <Carte titre="Sécurité">
        {/* Seul un patient peut avoir ouvert son compte par téléphone. */}
        {profil?.role === "patient" ? <ReglagePin repli={reglageMotDePasse} /> : reglageMotDePasse}
        <div className="vt-reglage">
          <div>
            <p className="vt-fort">Authentification à deux facteurs</p>
            <p className="vt-meta">Elle n’est pas encore proposée dans votre espace.</p>
          </div>
          <Statut ton="neutre">Bientôt disponible</Statut>
        </div>
      </Carte>

      <CouleursConsole />

      {!profil ? <Carte titre="Abonnement"><Attente hauteur={96} /></Carte>
        : acces.aUnAbonnement ? <Abonnement formules={role?.formules} avecAssistants={profil.role === "medecin"} />
        : <Carte titre="Abonnement"><p>{MESSAGE_SANS_ABONNEMENT}</p></Carte>}

      {/* L'export rassemble rendez-vous, proches et avis : vide pour un professionnel. */}
      {profil?.role === "patient" && (
        <Carte titre="Mes données">
          <div className="vt-reglage">
            <div>
              <p className="vt-fort">Exporter mes données</p>
              <p className="vt-meta">
                Un fichier JSON avec votre profil, vos rendez-vous, vos proches, vos avis, vos favoris et vos documents.
              </p>
            </div>
            <a href="/api/compte/export" download className="vt-btn vt-btn-secondaire"><Download taille={16} trait={2} />Télécharger</a>
          </div>
        </Carte>
      )}

      {!profil || !role ? <Carte titre="Zone sensible"><Attente hauteur={96} /></Carte> : <ZoneSensible role={role} suspendu={suspendu} />}

      {motDePasse && (
        <FenetreMotDePasse
          changer={changerMotDePasse} onFermer={() => setMotDePasse(false)}
          onFait={() => {
            setMotDePasse(false);
            notifier("Mot de passe modifié.");
          }}
        />
      )}
    </>
  );
}

/* ---- Abonnement ------------------------------------------------------------ */

function Abonnement({ formules, avecAssistants }: { formules: Role["formules"]; avecAssistants: boolean }) {
  const { abonnement: a, historique, versements, chargement, erreur, recharger } = useDossierAbonnement();
  const [onglet, setOnglet] = useState<"actuel" | "historique" | "versements">("actuel");
  const compte = (n: number) => (chargement || erreur ? undefined : n);

  return (
    <Carte titre="Abonnement" corps={false} action={formules && <BoutonLien href={formules.href}>{formules.libelle}</BoutonLien>}>
      <Onglets
        libelle="Abonnement" idPanneau="panneau-abonnement" valeur={onglet} onChange={setOnglet}
        onglets={[
          { cle: "actuel", libelle: "En cours" },
          { cle: "historique", libelle: "Historique", nombre: compte(historique.length) },
          { cle: "versements", libelle: "Versements", nombre: compte(versements.length) },
        ]}
      />
      <div id="panneau-abonnement" role="tabpanel" aria-label="Abonnement">
        {chargement ? <div className="vt-carte-corps"><Attente hauteur={120} /></div> : erreur ? (
          <EtatErreur titre="L’abonnement n’a pas pu être chargé" reessayer={recharger} />
        ) : onglet === "actuel" ? (
          !a ? <EtatVide icone={Wallet} titre="Aucun abonnement ouvert" /> : (
            <div className="vt-carte-corps vt-pile">
              <div className="vt-rangee">
                <b className="vt-fort">{NOM_FORMULE[a.formule] ?? a.formule}</b>
                <Statut ton={TON_ABONNEMENT[a.statut] ?? "attente"}>{LIBELLE_STATUT_ABONNEMENT[a.statut] ?? a.statut}</Statut>
                {a.joursRestants !== null && a.joursRestants <= 30 && (
                  <Statut ton="attente">
                    {a.joursRestants === 0 ? "Échéance aujourd’hui"
                      : `${a.joursRestants} jour${a.joursRestants > 1 ? "s" : ""} restant${a.joursRestants > 1 ? "s" : ""}`}
                  </Statut>
                )}
              </div>
              <dl className="vt-recap">
                <div><dt>Périodicité</dt><dd>{a.periode === "annuel" ? "Annuelle" : "Mensuelle"}</dd></div>
                <div>
                  <dt>Montant</dt>
                  <dd>{a.periode === "annuel" ? `${formatGNF(a.prixAnnuel)} par an` : `${formatGNF(a.prixMensuel)} par mois`}</dd>
                </div>
                <div><dt>Souscrit le</dt><dd>{a.dateDebut ? jour(a.dateDebut) : "—"}</dd></div>
                <div><dt>Échéance</dt><dd>{a.dateFin ? jour(a.dateFin) : "Sans terme, période gratuite de lancement"}</dd></div>
                <div><dt>SMS inclus</dt><dd>{a.quotaSms.toLocaleString("fr-FR")} par mois</dd></div>
                {avecAssistants && (
                  <div><dt>Assistant(e)s inclus(es)</dt><dd>{a.assistantsInclus} place{a.assistantsInclus > 1 ? "s" : ""}</dd></div>
                )}
              </dl>
            </div>
          )
        ) : onglet === "historique" ? (
          historique.length === 0 ? <EtatVide icone={Wallet} titre="Aucun mouvement enregistré" /> : (
            <ul className="vt-lignes">
              {historique.map((h) => (
                <li key={h.id} className="vt-ligne">
                  <div className="vt-ligne-texte">
                    <p className="vt-fort">{LIBELLE_EVENEMENT[h.evenement] ?? h.evenement}</p>
                    {h.detail && <p className="vt-meta">{h.detail}</p>}
                  </div>
                  <p className="vt-meta vt-droite">{jour(h.creeLe)}{h.parLaPlateforme && <><br />par la plateforme</>}</p>
                </li>
              ))}
            </ul>
          )
        ) : versements.length === 0 ? (
          <EtatVide icone={Wallet} titre="Aucun versement">Les règlements apparaîtront ici, avec leur référence.</EtatVide>
        ) : (
          <ul className="vt-lignes">
            {versements.map((v) => {
              const { ton, mot } = STATUT_VERSEMENT[v.statut] ?? { ton: "attente" as Ton, mot: "En attente" };
              return (
                <li key={v.id} className="vt-ligne">
                  <div className="vt-ligne-texte">
                    <p className="vt-fort">{v.objet}</p>
                    <p className="vt-meta vt-coupe">
                      {[jour(v.date), MOYENS[v.moyen] ?? v.moyen, v.reference, v.motif].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="vt-ligne-suite">
                    <b className="vt-num">{formatGNF(v.montantGnf)}</b>
                    <Statut ton={ton}>{mot}</Statut>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Carte>
  );
}

/* ---- Suspension et fermeture ------------------------------------------------- */

function ZoneSensible({ role, suspendu }: { role: Role; suspendu: boolean }) {
  const [fenetre, setFenetre] = useState<"suspendre" | "fermer" | null>(null);
  const [enCours, setEnCours] = useState(false);

  async function basculer() {
    const { erreur } = await basculerSuspension(!suspendu);
    if (erreur) return erreur;
    // Rechargement complet : le statut commande tout l'espace, et le cache du
    // profil vit au niveau du module.
    window.location.reload();
  }

  async function reactiver() {
    setEnCours(true);
    const erreur = await basculer();
    setEnCours(false);
    if (erreur) notifier(erreur, "erreur");
  }

  return (
    <Carte titre="Zone sensible">
      <div className="vt-reglage">
        <div>
          <p className="vt-fort">{suspendu ? "Réactiver mon compte" : "Suspendre mon compte"}</p>
          <p className="vt-meta">
            {suspendu
              ? "Vous redevenez visible et pouvez de nouveau utiliser la plateforme."
              : `Mise en pause réversible : rien n’est effacé. ${role.pause}`}
          </p>
        </div>
        <Bouton enCours={enCours} onClick={() => (suspendu ? void reactiver() : setFenetre("suspendre"))}>
          {suspendu ? "Réactiver mon compte" : "Suspendre mon compte"}
        </Bouton>
      </div>
      <div className="vt-reglage">
        <div>
          <p className="vt-fort">Fermer définitivement mon compte</p>
          <p className="vt-meta">Votre compte est anonymisé et la connexion devient impossible.</p>
        </div>
        <Bouton niveau="destructif" onClick={() => setFenetre("fermer")}>Fermer mon compte</Bouton>
      </div>

      {fenetre === "suspendre" && (
        <Confirmation
          destructif icone={Ban} titre="Suspendre mon compte ?" action="Suspendre mon compte"
          onConfirmer={basculer} onFermer={() => setFenetre(null)}
        >
          {role.pause} Rien n’est effacé, et vous pourrez réactiver votre compte à tout moment.
        </Confirmation>
      )}
      {fenetre === "fermer" && <FenetreFermeture consequences={role.fermeture} onFermer={() => setFenetre(null)} />}
    </Carte>
  );
}

function FenetreFermeture({ consequences, onFermer }: { consequences: string[]; onFermer: () => void }) {
  const [saisie, setSaisie] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const confirme = saisie.trim().toUpperCase() === MOT_DE_CONFIRMATION;

  async function fermer() {
    if (!confirme || enCours) return;
    setErreur(null);
    setEnCours(true);
    const res = await fermerMonCompte();
    if (res.erreur) {
      setEnCours(false);
      return setErreur(res.erreur);
    }
    // Rechargement complet : la session est close et tous les caches de module
    // doivent repartir à zéro.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- rechargement voulu, router.push garderait les caches
    window.location.assign("/");
  }

  return (
    <Fenetre
      titre="Fermer définitivement mon compte ?" onFermer={onFermer} bloquee={enCours} onEnvoyer={() => void fermer()}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="destructif" enCours={enCours} disabled={!confirme}>Fermer définitivement</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <Message ton="danger" titre="Cette action est définitive">
          <ul className="vt-puces">{consequences.map((c) => <li key={c}>{c}</li>)}</ul>
        </Message>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <Champ
          libelle={`Tapez « ${MOT_DE_CONFIRMATION} » pour confirmer`} placeholder={MOT_DE_CONFIRMATION} autoComplete="off"
          value={saisie} onChange={(e) => setSaisie(e.target.value)}
        />
      </div>
    </Fenetre>
  );
}
