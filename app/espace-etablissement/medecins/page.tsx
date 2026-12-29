"use client";

import { useEffect, useRef, useState } from "react";
import { FicheAbsente, StatutMedecin } from "@/components/etablissement/communs";
import EtablissementShell from "@/components/etablissement/EtablissementShell";
import FicheMedecin from "@/components/etablissement/FicheMedecin";
import { usePagination } from "@/components/site/Pagination";
import {
  Attente, Avatar, Bouton, Carte, EnTetePage, EtatErreur, EtatVide, Message, PiedPagination, Statut, type Ton,
} from "@/components/vitalis/base";
import { Champ } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Mail, Search, Stethoscope } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  annulerInvitation, detacherMedecin, inviterMedecin, NOM_MASQUE, PLAFOND_MEDECINS_INVITABLES,
  rechercherMedecinsInvitables, useEtablissementConnecte, useInvitations, useMedecinsRattaches,
  type MedecinInvitable, type StatutInvitation,
} from "@/lib/etablissement";

/*
 * Médecins : inviter, suivre les invitations, gérer les rattachements.
 *
 * Le médecin répond depuis son propre compte (`repondre_invitation`), et le
 * retrait passe par `detacher_medecin` : la RLS réserve l'écriture de
 * `medecins.etablissement_id` au médecin. Les deux gestes qui touchent le
 * compte d'un tiers demandent confirmation.
 */

const STATUT_INVITATION: Record<StatutInvitation, { ton: Ton; mot: string }> = {
  envoyee: { ton: "attente", mot: "En attente" },
  acceptee: { ton: "succes", mot: "Acceptée" },
  refusee: { ton: "danger", mot: "Refusée" },
};

/** Les initiales se lisent sur l'identité, pas sur « Dr ». */
const sansTitre = (nom: string) => nom.replace(/^(Dr|Pr) /, "");
/** Un médecin en pause n'a plus de nom pour l'établissement. */
const designer = (nom: string) => (nom === NOM_MASQUE ? "ce médecin" : nom);
const pluriel = (n: number) => (n > 1 ? "s" : "");

const LignesEnAttente = () => [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={36} /></div>);

export default function MedecinsEtablissement() {
  const { etablissement, chargement, erreur, recharger } = useEtablissementConnecte();
  const medecins = useMedecinsRattaches(etablissement?.id);
  const demandes = useInvitations(etablissement?.id);
  const { rattaches } = medecins;
  const { invitations } = demandes;
  const pagi = usePagination(rattaches, 12);
  const pagiInvitations = usePagination(invitations, 10);

  const [aConfirmer, setAConfirmer] = useState<{ genre: "retirer" | "annuler"; id: string; nom: string } | null>(null);
  /** Médecin dont on regarde la fiche, rattaché ou non. */
  const [ficheId, setFicheId] = useState<string | null>(null);

  const [recherche, setRecherche] = useState("");
  /** « Tous les disponibles » : déroule la liste complète, un second clic la replie. */
  const [toutListe, setToutListe] = useState(false);
  const [invite, setInvite] = useState<string | null>(null);
  const [essai, setEssai] = useState(0);
  const boutonListe = useRef<HTMLButtonElement>(null);

  /*
   * Les résultats sont gardés AVEC la recherche qui les a produits : on sait
   * ainsi, sans le stocker, s'ils répondent encore à ce qui est demandé.
   */
  const [resultats, setResultats] = useState<{ cle: string; liste: MedecinInvitable[]; erreur: boolean } | null>(null);
  const saisie = recherche.trim();
  /** `null` = il n'y a rien à chercher, donc rien à montrer. */
  const cleRecherche = saisie === "" && !toutListe ? null : `${saisie}#${toutListe}#${essai}`;
  const reponse = cleRecherche !== null && resultats?.cle === cleRecherche ? resultats : null;

  /*
   * Recherche au fil de la frappe, 300 ms après la dernière touche. `annule`
   * ignore la réponse d'une frappe dépassée : deux requêtes lancées coup sur
   * coup ne reviennent pas forcément dans l'ordre.
   */
  useEffect(() => {
    if (cleRecherche === null) return;
    let annule = false;
    const minuteur = setTimeout(async () => {
      const trouves = await rechercherMedecinsInvitables(saisie);
      if (!annule) setResultats({ cle: cleRecherche, ...trouves });
    }, 300);
    return () => {
      annule = true;
      clearTimeout(minuteur);
    };
  }, [cleRecherche, saisie]);

  if (!chargement && !etablissement) return <FicheAbsente erreur={erreur} recharger={recharger} />;

  /** Rend le message d'erreur éventuel. */
  async function inviter(medecinId: string, nom: string): Promise<string | undefined> {
    if (!etablissement || invite) return;
    setInvite(medecinId);
    const res = await inviterMedecin(etablissement.id, medecinId);
    setInvite(null);
    if (res.erreur) return res.erreur;
    // Le champ se vide et la liste se replie : la recherche courante n'a plus
    // lieu d'être. Le bouton d'invitation disparaît avec elle, d'où le focus.
    setRecherche("");
    setToutListe(false);
    boutonListe.current?.focus();
    notifier(`Invitation envoyée à ${nom}.`);
    demandes.recharger();
  }

  async function confirmer() {
    if (!aConfirmer) return;
    const { genre, id, nom } = aConfirmer;
    const res = genre === "retirer" ? await detacherMedecin(id) : await annulerInvitation(id);
    if (res.erreur) return res.erreur;
    notifier(genre === "retirer" ? `${nom} n’est plus rattaché à l’établissement.` : `Invitation de ${nom} annulée.`);
    // Un retrait change les deux listes : le médecin sort des rattachés et son
    // invitation acceptée disparaît (voir detacher_medecin).
    medecins.recharger();
    demandes.recharger();
  }

  /*
   * De quoi RECONNAÎTRE quelqu'un : deux praticiens peuvent porter le même nom
   * et la même spécialité. La photo, le numéro d'ordre, le lieu et l'ancienneté
   * les départagent, dans cet ordre.
   */
  const ligneResultat = (m: MedecinInvitable) => (
    <li key={m.id} className="vt-ligne">
      <Avatar nom={sansTitre(m.nom)} photo={m.photoUrl} />
      <div className="vt-ligne-texte">
        <p className="vt-fort">{m.nom}</p>
        <p className="vt-meta">
          {[
            m.specialite || "Spécialité non renseignée",
            m.numeroOrdre && `N° ${m.numeroOrdre}`,
            m.lieu,
            m.anneesExperience !== null && `${m.anneesExperience} an${pluriel(m.anneesExperience)} d’exercice`,
          ].filter(Boolean).join(" · ")}
        </p>
        {/* Trouvé par ses coordonnées : confirmé sans les réafficher. */}
        {m.correspondance && (
          <Message compact ton="succes">
            Correspond {m.correspondance === "email" ? "à l’e-mail" : "au numéro"} recherché
          </Message>
        )}
        {m.homonyme && (
          <Message compact ton="attente">
            Un autre médecin porte le même nom et la même spécialité. Ouvrez la fiche avant d’inviter.
          </Message>
        )}
      </div>
      <div className="vt-ligne-suite">
        <div className="vt-gestes">
          <Bouton petit niveau="tertiaire" aria-label={`Fiche de ${m.nom}`} onClick={() => setFicheId(m.id)}>Fiche</Bouton>
          <Bouton
            petit enCours={invite === m.id} aria-label={`Inviter ${m.nom}`}
            onClick={async () => {
              const echec = await inviter(m.id, m.nom);
              if (echec) notifier(echec, "erreur");
            }}
          >
            Inviter
          </Bouton>
        </div>
      </div>
    </li>
  );

  const nombre = reponse?.liste.length ?? 0;

  return (
    <EtablissementShell>
      <EnTetePage titre="Médecins" description="Gérez les médecins rattachés à votre établissement" />

      <div className="vt-duo">
        <div className="vt-pile">
          <Carte
            titre="Inviter un médecin" corps={false}
            description="Le médecin choisit d’accepter ou de refuser depuis son espace. Il ne peut être rattaché qu’à un seul établissement."
          >
            <div className="vt-carte-corps">
              <div className="vt-pile" role="search">
                <Champ
                  type="search" libelle="Rechercher un médecin à inviter" icone={Search} autoComplete="off"
                  aide="Nom, spécialité, ville, n° d’ordre, e-mail ou téléphone. En cas de doute entre deux praticiens, l’e-mail ou le téléphone tranche."
                  value={recherche} onChange={(e) => setRecherche(e.target.value)}
                />
                <div className="vt-rangee">
                  <Bouton
                    ref={boutonListe} aria-expanded={toutListe}
                    onClick={() => {
                      setRecherche("");
                      setToutListe((ouvert) => !ouvert);
                    }}
                  >
                    {toutListe ? "Masquer la liste" : "Tous les disponibles"}
                  </Bouton>
                  <span className="vt-meta" role="status">
                    {cleRecherche === null ? "" : !reponse ? "Recherche…" : reponse.erreur || nombre === 0 ? "" : (
                      // Le filtrage se fait dans le navigateur : au-delà du plafond, quelqu'un
                      // pourrait manquer à l'appel sans qu'on le sache.
                      `${nombre} médecin${pluriel(nombre)} disponible${pluriel(nombre)}${
                        nombre >= PLAFOND_MEDECINS_INVITABLES ? ", liste plafonnée : affinez la recherche" : ""}`
                    )}
                  </span>
                </div>
              </div>
            </div>
            {reponse?.erreur ? (
              <EtatErreur titre="La recherche n’a pas abouti" reessayer={() => setEssai((n) => n + 1)} />
            ) : reponse && nombre === 0 ? (
              <EtatVide icone={Search} titre="Aucun médecin ne correspond">
                Seuls les médecins déjà inscrits, validés et rattachés à aucun établissement peuvent être invités.
              </EtatVide>
            ) : reponse && (
              /* La liste défile au lieu de repousser les invitations hors de l'écran. */
              <ul className="vt-lignes vt-lignes-hautes" tabIndex={nombre > 4 ? 0 : undefined} aria-label="Médecins disponibles">
                {reponse.liste.map(ligneResultat)}
              </ul>
            )}
          </Carte>

          <Carte titre={demandes.chargement || demandes.erreur ? "Invitations" : `Invitations (${invitations.length})`} corps={false}>
            {demandes.chargement ? <LignesEnAttente /> : demandes.erreur ? (
              <EtatErreur titre="Les invitations n’ont pas pu être chargées" reessayer={demandes.recharger} />
            ) : invitations.length === 0 ? (
              <EtatVide icone={Mail} titre="Aucune invitation envoyée" />
            ) : (
              <ul className="vt-lignes vt-lignes-courtes">
                {pagiInvitations.tranche.map((i) => (
                  <li key={i.id} className="vt-ligne">
                    <Avatar nom={sansTitre(i.nom)} />
                    <div className="vt-ligne-texte">
                      <p className="vt-fort">{i.nom}</p>
                      <p className="vt-meta">{i.specialite && `${i.specialite} · `}envoyée le {i.envoyeeLe}</p>
                    </div>
                    <div className="vt-ligne-suite">
                      <Statut ton={STATUT_INVITATION[i.statut].ton}>{STATUT_INVITATION[i.statut].mot}</Statut>
                      {/* Une réponse déjà donnée appartient au médecin. */}
                      {i.statut === "envoyee" && (
                        <Bouton
                          petit niveau="tertiaire" aria-label={`Annuler l’invitation de ${i.nom}`}
                          onClick={() => setAConfirmer({ genre: "annuler", id: i.id, nom: i.nom })}
                        >
                          Annuler
                        </Bouton>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <PiedPagination {...pagiInvitations} onPage={pagiInvitations.setPage} libelle="invitations" />
          </Carte>
        </div>

        <Carte
          titre={medecins.chargement || medecins.erreur ? "Médecins rattachés" : `Médecins rattachés (${rattaches.length})`}
          description="Chaque médecin garde son agenda et son compte. L’établissement gère le rattachement et les informations communes."
          corps={false}
        >
          {medecins.chargement ? <LignesEnAttente /> : medecins.erreur ? (
            <EtatErreur titre="La liste des médecins n’a pas pu être chargée" reessayer={medecins.recharger} />
          ) : rattaches.length === 0 ? (
            <EtatVide icone={Stethoscope} titre="Aucun médecin rattaché pour l’instant">
              Invitez un médecin : il apparaîtra ici dès qu’il aura accepté.
            </EtatVide>
          ) : (
            <ul className="vt-lignes vt-lignes-courtes">
              {pagi.tranche.map((m) => (
                <li key={m.id} className="vt-ligne">
                  <Avatar nom={sansTitre(m.nom)} />
                  <div className="vt-ligne-texte">
                    <p className="vt-fort">{m.nom}</p>
                    <p className="vt-meta">{m.specialite}</p>
                  </div>
                  <div className="vt-ligne-suite">
                    <StatutMedecin statut={m.statut} />
                    <div className="vt-gestes">
                      <Bouton petit niveau="tertiaire" aria-label={`Détail de ${designer(m.nom)}`} onClick={() => setFicheId(m.id)}>
                        Détail
                      </Bouton>
                      <Bouton
                        petit niveau="tertiaire" aria-label={`Retirer ${designer(m.nom)}`}
                        onClick={() => setAConfirmer({ genre: "retirer", id: m.id, nom: m.nom })}
                      >
                        Retirer
                      </Bouton>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <PiedPagination {...pagi} onPage={pagi.setPage} libelle="médecins" />
        </Carte>
      </div>

      {ficheId && (
        <FicheMedecin
          medecinId={ficheId} onFermer={() => setFicheId(null)}
          // Un médecin déjà rattaché ne s'invite pas.
          onInviter={rattaches.some((m) => m.id === ficheId) ? undefined : (nom) => inviter(ficheId, nom)}
        />
      )}

      {aConfirmer?.genre === "retirer" && (
        <Confirmation
          destructif titre={`Retirer ${designer(aConfirmer.nom)} de l’établissement ?`} action="Retirer le médecin"
          onConfirmer={confirmer} onFermer={() => setAConfirmer(null)}
        >
          Le médecin sera notifié. Son compte, son agenda et ses rendez-vous ne changent pas : seul le rattachement est
          défait. Vous pourrez l’inviter à nouveau.
        </Confirmation>
      )}
      {aConfirmer?.genre === "annuler" && (
        <Confirmation
          destructif titre={`Annuler l’invitation de ${designer(aConfirmer.nom)} ?`} action="Annuler l’invitation" annuler="Retour"
          onConfirmer={confirmer} onFermer={() => setAConfirmer(null)}
        >
          Le médecin ne pourra plus y répondre, et vous pourrez lui en envoyer une nouvelle.
        </Confirmation>
      )}
    </EtablissementShell>
  );
}
