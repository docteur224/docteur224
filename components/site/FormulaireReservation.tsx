"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ESPACE_PAR_ROLE, seDeconnecter, type Role } from "@/lib/auth";
import { calculerAge, capitaliser, formatDateLongue } from "@/lib/dates";
import { formatGNF } from "@/lib/format";
import type { LieuConsultation } from "@/types";
import {
  ajouterProche,
  annulerRendezVous,
  LIENS_PROCHE,
  rdvActifMemeJour,
  reserverRendezVous,
  useProches,
  useProfilConnecte,
} from "@/lib/patient";
import DialogueRdvMemeJour from "@/components/site/DialogueRdvMemeJour";
import CreneauxProches from "@/components/site/CreneauxProches";
import FieldError from "@/components/site/FieldError";
import LoadingButton from "@/components/site/LoadingButton";
import BookingTicket from "@/components/site/BookingTicket";

/**
 * Partie interactive de l'écran de réservation, dans l'ordre où le patient
 * décide :
 *   1. « Où souhaitez-vous consulter ? » — le lieu commande la liste des soins
 *      et le tarif, il vient donc en premier ;
 *   2. « Motif de la consultation » — un soin choisi dans la grille du
 *      praticien ; le montant correspondant ne s'affiche qu'une fois le soin
 *      retenu, pour qu'un seul prix soit visible à la fois ;
 *   3. « Pour qui est ce rendez-vous ? » — moi-même ou un proche, avec ajout
 *      d'un proche sans quitter l'écran (spec C.2.1 / C.3) ;
 *   4. précisions libres, puis bandeau « réservation gratuite ».
 * À la confirmation, écriture réelle dans la table `rendez_vous`.
 */

const NOUVEAU_PROCHE_VIDE = {
  nom: "",
  prenom: "",
  lien: LIENS_PROCHE[0],
  dateNaissance: "",
  genre: "Femme",
};

/* Libellés du refus adressé à un compte non patient : ce qu'il est, puis
 * la porte par laquelle il pose ses rendez-vous. L'établissement n'a pas
 * d'agenda propre — il n'a donc rien à proposer d'autre. */
const LIBELLE_ROLE: Record<string, string> = {
  medecin: "praticien",
  assistant: "assistant",
  etablissement: "établissement",
  admin: "administrateur",
};

const POSER_UN_RDV: Record<string, string> = {
  medecin: "Pour inscrire un patient à votre agenda, passez par « Nouveau rendez-vous » dans votre espace.",
  assistant: "Pour inscrire un patient à l'agenda du praticien, passez par « Nouveau rendez-vous » dans votre espace.",
  admin: "Pour poser un rendez-vous au nom d'un appelant, passez par « Nouveau rendez-vous » dans la console.",
};

/* Carte de refus, commune au visiteur déconnecté et au compte non patient :
 * les deux disent la même chose — vous ne pouvez pas réserver d'ici, voici
 * par où passer. */
function Encart({
  icone,
  titre,
  children,
}: {
  icone: string;
  titre: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-4 my-6 rounded-2xl border border-line bg-white p-6 text-center md:mx-0">
      <div className="text-3xl" aria-hidden>{icone}</div>
      <b className="mt-3 block text-base font-extrabold">{titre}</b>
      {children}
    </div>
  );
}

const initiales = (prenom: string, nom: string) =>
  `${prenom.charAt(0)}${nom.charAt(0)}`.toUpperCase() || "?";

export default function FormulaireReservation({
  medecinId,
  medecinNom,
  specialite,
  lieuService,
  date,
  heure,
  tarif,
  adresseCabinet,
  visiteDomicile = false,
  zoneDomicile = "",
  tarifs = [],
}: {
  medecinId: string;
  /** Nom complet du praticien, rappelé dans le popup « déjà un RDV ce jour-là ». */
  medecinNom?: string;
  specialite?: string;
  /** Lieu de service (cabinet / établissement), pour ce même popup. */
  lieuService?: string;
  date: string;
  heure: string;
  tarif: number;
  /** Adresse affichée pour l'option « Au cabinet ». */
  adresseCabinet: string;
  /** Le praticien se déplace-t-il ? Sans cela, aucun choix n'est proposé. */
  visiteDomicile?: boolean;
  zoneDomicile?: string;
  /**
   * Soins et actes proposés par le praticien, avec leur prix : depuis la
   * 0027 c'est la liste unique, celle qu'affiche aussi sa fiche publique.
   * `montant` vaut `null` quand le prix n'est pas ferme.
   */
  tarifs?: { libelle: string; montant: number | null; lieu: LieuConsultation | "tous" }[];
}) {
  const router = useRouter();
  const { profil, chargement } = useProfilConnecte();
  const { proches, recharger } = useProches();
  const [selection, setSelection] = useState<string>("moi");
  const [ajoutOuvert, setAjoutOuvert] = useState(false);
  const [nouveau, setNouveau] = useState(NOUVEAU_PROCHE_VIDE);
  const [soinChoisi, setSoinChoisi] = useState("");
  const [precision, setPrecision] = useState("");
  const [lieu, setLieu] = useState<LieuConsultation>("cabinet");
  const [adresse, setAdresse] = useState<{ saisie: string; depuis: string } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  // Le serveur a refusé : le créneau vient d'être pris par quelqu'un d'autre.
  const [pris, setPris] = useState(false);
  /* Ticket de réservation : au retour connecté, le cadenas s'affiche fermé
   * 300 ms puis s'ouvre. Le bouton « Confirmer » reste utilisable tout de
   * suite ; le cadenas ouvert ne vaut pas confirmation (le serveur décide). */
  const [coffreOuvert, setCoffreOuvert] = useState(false);
  const estPatient = !!profil && profil.role === "patient";
  useEffect(() => {
    if (!estPatient) return;
    const t = setTimeout(() => setCoffreOuvert(true), 300);
    return () => clearTimeout(t);
  }, [estPatient]);
  /* Erreurs par champ : on montre au patient quoi corriger, et où. */
  const [errAdresse, setErrAdresse] = useState<string | null>(null);
  const [errMotif, setErrMotif] = useState<string | null>(null);
  /*
   * Règle maison : un seul rendez-vous actif par bénéficiaire chez un même
   * médecin le même jour. Quand on en détecte un à la confirmation, on
   * suspend l'écriture et on laisse le patient trancher : garder l'ancien ou
   * le remplacer. On mémorise l'ancien RDV repéré et la demande prête à
   * poser, pour rejouer l'un ou l'autre sans redemander la saisie.
   */
  const [conflit, setConflit] = useState<{
    ancien: { id: string; heure: string };
    demande: Parameters<typeof reserverRendezVous>[0];
  } | null>(null);

  /*
   * L'adresse de visite est pré-remplie avec le quartier du patient, mais
   * reste modifiable : la visite peut avoir lieu ailleurs (travail, chez un
   * parent). Le pré-remplissage est dérivé au rendu et non posé par un
   * effet — le linter interdit setState dans un effet, et le profil
   * arrive de façon asynchrone.
   */
  const suggestion = profil?.quartier ? `${profil.quartier}, ` : "";
  const adresseVisite = adresse?.depuis === suggestion ? adresse.saisie : suggestion;

  /*
   * Soins proposés au lieu retenu ; « tous » vaut pour les deux. Changer de
   * lieu peut retirer le soin sélectionné de la liste : on le neutralise au
   * rendu plutôt que dans un effet, pour ne jamais confirmer un motif qui
   * n'est plus proposé.
   */
  const soins = tarifs.filter((t) => t.lieu === lieu || t.lieu === "tous");
  const soin = soins.find((t) => t.libelle === soinChoisi) ?? null;
  /*
   * Ce que le bandeau de gratuité annonce comme montant à régler. Trois cas,
   * et un `??` naïf en confondrait deux : aucun soin retenu → le tarif de
   * référence du praticien ; soin retenu et tarifé → son prix ; soin retenu
   * SANS prix ferme → rien. Écrire `soin?.montant ?? tarif` afficherait le
   * prix de la consultation en face d'un acte que le médecin a justement
   * refusé de tarifer.
   */
  const montantARegler = soin ? soin.montant : tarif;
  const libelleARegler = soin
    ? `${soin.libelle}${montantARegler === null ? "" : ` (${formatGNF(montantARegler)})`}`
    : "La consultation";

  /* Contenu du ticket de réservation. On ne met PAS le tarif ici : le prix
   * dépend du soin et du lieu, et n'est annoncé que dans le formulaire une
   * fois ces deux choix faits — deux prix affichés se contrediraient. */
  const dateTicket = capitaliser(formatDateLongue(date));
  const rowsTicket: [string, string][] = [
    ["Médecin", medecinNom ?? ""],
    ["Spécialité", specialite ?? ""],
  ];
  if (!visiteDomicile) {
    rowsTicket.push(["Lieu", lieuService ?? "Cabinet du praticien"]);
    if (adresseCabinet) rowsTicket.push(["Adresse", adresseCabinet]);
  }
  // Retour au même créneau après connexion ou création de compte (interne).
  const retourCreneau = `/reservation?medecin=${medecinId}&date=${date}&heure=${encodeURIComponent(heure)}`;
  const avecRetour = (base: string) => `${base}?retour=${encodeURIComponent(retourCreneau)}`;

  /* Bas du ticket une fois connecté : le cadenas est ouvert, on renvoie
   * simplement vers les champs ci-dessous. Le vrai bouton « Confirmer »
   * reste à sa place (barre collante sur mobile). */
  const basTicketConnecte = (
    <>
      <b className="block text-[14px] font-extrabold" style={{ color: "var(--ink)" }}>
        Tout est prêt
      </b>
      <small className="mt-0.5 block text-[12.5px]" style={{ color: "var(--muted)" }}>
        Vérifiez vos informations ci-dessous, puis confirmez.
      </small>
    </>
  );

  const ticketRecap = (
    <BookingTicket date={dateTicket} time={heure} rows={rowsTicket} locked={!coffreOuvert}>
      {basTicketConnecte}
    </BookingTicket>
  );

  const nouveauValide =
    nouveau.nom.trim() !== "" && nouveau.prenom.trim() !== "" && nouveau.dateNaissance !== "";

  /* Ouvrir l'ajout d'un proche décoche le bénéficiaire : tant que le
   * formulaire est ouvert, le rendez-vous n'est pour personne. */
  function ouvrirAjout() {
    setAjoutOuvert(true);
    setSelection("");
  }

  function choisirBeneficiaire(id: string) {
    setSelection(id);
    setAjoutOuvert(false);
  }

  async function enregistrerNouveauProche() {
    if (!nouveauValide) return;
    const res = await ajouterProche(nouveau);
    if (res.erreur) {
      setErreur(res.erreur);
      return;
    }
    recharger();
    setSelection(res.proche!.id);
    setNouveau(NOUVEAU_PROCHE_VIDE);
    setAjoutOuvert(false);
  }

  async function confirmer() {
    if (enCours) return;
    setErreur(null);
    const eAdresse =
      lieu === "domicile" && !adresseVisite.trim()
        ? "Indiquez l’adresse où le médecin doit se rendre."
        : null;
    const eMotif =
      soins.length > 0 && !soin ? "Choisissez le motif de la consultation." : null;
    setErrAdresse(eAdresse);
    setErrMotif(eMotif);
    if (eAdresse || eMotif) {
      // Curseur dans le premier champ en erreur, dans l'ordre de l'écran.
      const cible = eAdresse ? "adresse-visite" : "soin-motif";
      requestAnimationFrame(() => document.getElementById(cible)?.focus());
      return;
    }
    if (!selection) {
      return setErreur("Indiquez pour qui est ce rendez-vous.");
    }
    setEnCours(true);
    /* Le motif transmis au médecin : le soin retenu, complété des précisions
     * du patient quand il en a saisi. */
    const motif = [soin?.libelle, precision.trim()].filter(Boolean).join(" — ");
    const demande = {
      medecinId,
      date,
      heure,
      motif,
      procheId: selection === "moi" ? undefined : selection,
      lieu,
      adresseDomicile: adresseVisite.trim(),
    };
    /* Déjà un RDV actif ce jour-là chez ce médecin pour ce bénéficiaire ?
     * On s'arrête avant d'écrire et on laisse le patient choisir. */
    const ancien = await rdvActifMemeJour({
      medecinId,
      date,
      procheId: demande.procheId,
    });
    if (ancien) {
      setEnCours(false);
      setConflit({ ancien, demande });
      return;
    }
    await poser(demande);
  }

  /* Écriture réelle du rendez-vous, puis redirection ou message d'erreur.
   * Partagée entre la confirmation directe et le « Remplacer » du popup. */
  async function poser(demande: Parameters<typeof reserverRendezVous>[0]) {
    setEnCours(true);
    setErreur(null);
    /* Réseau très lent : le navigateur ne dit pas « lent », seulement « hors
     * ligne ». Au bout de 15 s, on invite à vérifier « Mes rendez-vous » avant
     * de recommencer, pour ne pas poser deux fois le même créneau. */
    const lent = setTimeout(
      () =>
        setErreur(
          "La réservation prend plus de temps que prévu. Avant de réessayer, vérifiez « Mes rendez-vous » : votre demande est peut-être déjà passée.",
        ),
      15000,
    );
    let res: Awaited<ReturnType<typeof reserverRendezVous>>;
    try {
      res = await reserverRendezVous(demande);
    } catch {
      /* Coupure réseau pendant l'envoi : on garde tout ce qui est saisi et on
       * explique clairement. On n'enregistre RIEN pour plus tard : le créneau
       * pourrait être pris entre-temps. */
      clearTimeout(lent);
      setEnCours(false);
      setErreur(
        "Connexion interrompue. Vos informations sont conservées : vérifiez votre réseau, puis réessayez.",
      );
      return;
    }
    clearTimeout(lent);
    setEnCours(false);
    if (res.erreur === "non_connecte") {
      router.push(`/connexion`);
      return;
    }
    if (res.erreur) {
      setConflit(null);
      // Créneau pris entre-temps : on montre les horaires libres les plus
      // proches plutôt qu'un simple message d'erreur.
      if (res.pris) {
        setPris(true);
        return;
      }
      setErreur(res.erreur);
      return;
    }
    router.push(
      `/confirmation?medecin=${demande.medecinId}&date=${demande.date}&heure=${encodeURIComponent(demande.heure)}`
    );
  }

  /* « Conserver ce rendez-vous » : on abandonne la nouvelle demande et on
   * emmène le patient vers le rendez-vous déjà posé. */
  function conserverAncien() {
    const id = conflit?.ancien.id;
    setConflit(null);
    if (id) router.push(`/mes-rendez-vous/${id}`);
  }

  /* « Remplacer par le nouveau » : on annule l'ancien, puis on pose le
   * nouveau. En Phase 2 une RPC transactionnelle fera les deux d'un bloc ;
   * ici on enchaîne, et on s'arrête si l'annulation échoue. */
  async function remplacerAncien() {
    if (!conflit || enCours) return;
    setEnCours(true);
    setErreur(null);
    const { erreur } = await annulerRendezVous(conflit.ancien.id);
    if (erreur) {
      setEnCours(false);
      setErreur(erreur);
      return;
    }
    const demande = conflit.demande;
    setConflit(null);
    await poser(demande);
  }

  // Identité affichée sur la carte « Moi-même »
  const patient = {
    prenom: profil?.prenom ?? "",
    nom: profil?.nom ?? "",
    dateNaissance: profil?.dateNaissance ?? "",
  };

  if (!chargement && !profil) {
    return (
      <div className="pad md:px-0" style={{ paddingTop: 8, paddingBottom: 24 }}>
        <div className="mx-auto max-w-[480px]">
          <BookingTicket date={dateTicket} time={heure} rows={rowsTicket} locked>
            <b className="block text-[14px] font-extrabold" style={{ color: "var(--ink)" }}>
              Connectez-vous pour réserver
            </b>
            <small className="mt-0.5 block text-[12.5px]" style={{ color: "var(--muted)" }}>
              Le compte patient est gratuit.
            </small>
            <div className="mt-4 flex justify-center gap-3">
              <Link
                href={avecRetour("/connexion")}
                className="rounded-[11px] bg-teal px-[18px] py-[11px] text-[13.5px] font-bold text-white"
              >
                Se connecter
              </Link>
              <Link
                href={avecRetour("/inscription/patient")}
                className="rounded-[11px] border-[1.5px] border-line bg-white px-[18px] py-[11px] text-[13.5px] font-bold text-blue"
              >
                Créer un compte
              </Link>
            </div>
          </BookingTicket>
        </div>
      </div>
    );
  }

  /*
   * Un compte n'est pas un compte patient. Le bénéficiaire d'un rendez-vous
   * est un patient, un de ses proches, ou une fiche sans compte ; un
   * professionnel connecté n'est aucun des trois, et l'insertion se
   * heurtait à la clé étrangère `rendez_vous_patient_id_fkey` — message
   * brut, en pleine confirmation. On l'arrête ici, avec ce qu'il faut
   * faire à la place : son propre écran pour l'agenda de son cabinet, un
   * compte patient séparé pour se soigner lui-même.
   */
  if (profil && profil.role !== "patient") {
    const espace = ESPACE_PAR_ROLE[profil.role as Role];
    return (
      <Encart icone="🩺" titre="Ce parcours est réservé aux comptes patients">
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          Vous êtes connecté{profil.prenom ? ` en tant que ${profil.prenom} ${profil.nom}` : ""} avec un
          compte {LIBELLE_ROLE[profil.role] ?? "professionnel"}.{" "}
          {POSER_UN_RDV[profil.role] ??
            "Pour prendre rendez-vous, utilisez un compte patient."}{" "}
          Pour consulter <b>pour vous-même</b>, créez un compte patient avec une autre adresse
          e-mail : vos rendez-vous personnels restent alors séparés de votre activité
          professionnelle.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          {espace && (
            <Link
              href={espace}
              className="rounded-[11px] bg-teal px-[18px] py-[11px] text-[13.5px] font-bold text-white"
            >
              Aller à mon espace
            </Link>
          )}
          <button
            type="button"
            onClick={async () => {
              const refus = await seDeconnecter();
              if (refus) return window.alert(refus);
              router.push("/inscription/patient");
            }}
            className="rounded-[11px] border-[1.5px] border-line bg-white px-[18px] py-[11px] text-[13.5px] font-bold text-blue"
          >
            Créer un compte patient
          </button>
        </div>
      </Encart>
    );
  }

  const classeChamp =
    "w-full rounded-[11px] border border-line bg-white px-[13px] py-3 text-[13.5px] outline-none focus:border-teal";

  /*
   * Choix du lieu — rendu une seule fois et posé dans les deux mises en
   * page. Il n'apparaît que si le praticien se déplace : proposer un choix
   * qui n'en est pas un ajouterait une étape à tout le monde pour rien.
   * Aucun tarif ici : le prix ne s'affiche qu'avec le motif retenu.
   */
  const blocLieu = visiteDomicile && (
    <div className="rounded-[18px] border border-line bg-white p-5 md:mb-[18px] md:p-6">
      <h3 className="mb-1 text-base font-extrabold">Où souhaitez-vous consulter ?</h3>
      <p className="mb-[14px] text-[12.5px] text-muted">
        Ce praticien reçoit au cabinet et se déplace à domicile.
      </p>
      <div className="grid gap-[10px] sm:grid-cols-2">
        {(
          [
            { valeur: "cabinet" as const, icone: "🏥", titre: "Au cabinet", detail: adresseCabinet },
            {
              valeur: "domicile" as const,
              icone: "🏠",
              titre: "À domicile",
              detail: zoneDomicile ? `Zones desservies : ${zoneDomicile}` : "Le médecin se déplace chez vous",
            },
          ]
        ).map((option) => (
          <button
            key={option.valeur}
            type="button"
            aria-pressed={lieu === option.valeur}
            onClick={() => setLieu(option.valeur)}
            className={`flex items-center gap-[11px] rounded-[13px] border-[1.5px] p-3 text-left transition-colors ${
              lieu === option.valeur ? "border-teal bg-teal-soft" : "border-line bg-white"
            }`}
          >
            <span aria-hidden className="text-xl">
              {option.icone}
            </span>
            <span className="min-w-0 flex-1">
              <b className="block text-[13.5px]">{option.titre}</b>
              <small className="block truncate text-[11.5px] text-muted">{option.detail}</small>
            </span>
            <span
              className={`h-[18px] w-[18px] flex-none rounded-full border-2 ${
                lieu === option.valeur
                  ? "border-teal bg-teal shadow-[inset_0_0_0_3px_#fff]"
                  : "border-line"
              }`}
            />
          </button>
        ))}
      </div>

      {lieu === "domicile" && (
        <FieldError id="err-adresse" error={errAdresse}>
          <div className="mt-[14px]">
            <label className="mb-1.5 block text-[12.5px] font-bold" htmlFor="adresse-visite">
              Adresse de la visite *
            </label>
            <input
              id="adresse-visite"
              className={classeChamp}
              placeholder="Ex. Ratoma, Kipé, immeuble Diallo, 2e étage"
              value={adresseVisite}
              aria-describedby="err-adresse"
              aria-invalid={!!errAdresse}
              onChange={(e) => {
                setAdresse({ saisie: e.target.value, depuis: suggestion });
                if (errAdresse) setErrAdresse(null);
              }}
              onBlur={(e) =>
                setErrAdresse(
                  e.target.value.trim()
                    ? null
                    : "Indiquez l’adresse où le médecin doit se rendre.",
                )
              }
            />
            <p className="mt-1.5 text-[11.5px] text-muted">
              Ajoutez un repère (école, mosquée, boutique) : le médecin doit pouvoir vous trouver.
            </p>
          </div>
        </FieldError>
      )}
    </div>
  );

  /*
   * Motif — la liste des soins que le praticien déclare pratiquer au lieu
   * retenu, puis le montant du soin choisi et un champ de précisions libres.
   * Si le praticien n'a pas renseigné de grille, on retombe sur la saisie
   * libre : mieux vaut un motif écrit que pas de motif du tout.
   */
  const blocMotif = (
    <div className="rounded-[18px] border border-line bg-white p-5 md:mb-[18px] md:p-6">
      <h3 className="mb-1 text-base font-extrabold">Motif de la consultation</h3>
      {soins.length > 0 ? (
        <>
          <p className="mb-[14px] text-[12.5px] text-muted">
            Choisissez le soin souhaité{lieu === "domicile" ? " pour la visite à domicile" : ""}.
          </p>
          {/* Liste déroulante plutôt que des cartes : un praticien peut
              déclarer beaucoup de soins, et une grille les ferait défiler
              sur des écrans entiers. */}
          <FieldError id="err-motif" error={errMotif}>
            <select
              id="soin-motif"
              aria-label="Soin souhaité"
              className={classeChamp}
              value={soin?.libelle ?? ""}
              aria-describedby="err-motif"
              aria-invalid={!!errMotif}
              onChange={(e) => {
                setSoinChoisi(e.target.value);
                if (errMotif) setErrMotif(null);
              }}
            >
              <option value="">Choisissez un soin…</option>
              {soins.map((option) => (
                <option key={option.libelle} value={option.libelle}>
                  {option.libelle}
                </option>
              ))}
            </select>
          </FieldError>

          {soin && (
            <div className="mt-[14px] rounded-xl border border-line bg-bg px-[13px] py-3">
              <div className="flex items-center justify-between gap-3 text-[13.5px]">
                <b>{soin.libelle}</b>
                {soin.montant === null ? (
                  <span className="flex-none text-[12.5px] font-bold italic text-muted">
                    Selon le cas
                  </span>
                ) : (
                  <span className="flex-none font-extrabold text-blue">
                    {formatGNF(soin.montant)}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11.5px] text-muted">
                {soin.montant === null
                  ? "Le prix dépend de votre situation : le médecin vous l’annoncera avant de pratiquer l’acte."
                  : lieu === "domicile"
                    ? "Ce tarif comprend la consultation et le déplacement du médecin."
                    : "Tarif de ce soin au cabinet, réglé sur place."}
              </p>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="mb-[14px] text-[12.5px] text-muted">
            Indiquez en quelques mots la raison de votre venue.
          </p>
          <textarea
            rows={3}
            value={precision}
            onChange={(e) => setPrecision(e.target.value)}
            placeholder="Ex. Vaccination de mon enfant, fièvre depuis 2 jours…"
            className="w-full resize-none rounded-xl border border-line bg-white p-[13px] text-[13.5px] outline-none focus:border-teal"
          />
        </>
      )}
    </div>
  );

  /* Précisions libres — séparées du motif, et facultatives. */
  const blocPrecisions = soins.length > 0 && (
    <div className="rounded-[18px] border border-line bg-white p-5 md:mb-[18px] md:p-6">
      <h3 className="mb-1 text-base font-extrabold">Commentaire ou précisions</h3>
      <p className="mb-[14px] text-[12.5px] text-muted">
        Facultatif — tout ce qui peut aider le médecin à préparer la consultation.
      </p>
      <textarea
        rows={3}
        value={precision}
        onChange={(e) => setPrecision(e.target.value)}
        placeholder="Ex. fièvre depuis 2 jours, traitement en cours, résultats d’analyses…"
        className="w-full resize-none rounded-xl border border-line bg-white p-[13px] text-[13.5px] outline-none focus:border-teal"
      />
    </div>
  );

  /* Bandeau de rassurance : gratuité de la réservation, paiement sur place. */
  const blocGratuite = (
    <div className="flex items-start gap-[9px] rounded-xl border border-green-line bg-green-soft px-[14px] py-3 text-[12.5px] font-semibold leading-normal text-blue">
      <span aria-hidden>✅</span>
      <div>
        <b>Réservation gratuite.</b>{" "}
        {libelleARegler} se règle{" "}
        <b>{lieu === "domicile" ? "sur place, à la fin de la visite" : "sur place, chez le médecin"}</b>.
        Aucun paiement en ligne n’est requis.
      </div>
    </div>
  );

  if (pris) {
    return (
      <div className="pad md:px-0" style={{ paddingTop: 8, paddingBottom: 24 }}>
        <CreneauxProches medecinId={medecinId} date={date} heure={heure} />
      </div>
    );
  }

  return (
    <>
      {/* ================= VERSION MOBILE (écran « reservation » de la maquette mobile) ================= */}
      <div className="md:hidden">
        <div className="pad" style={{ paddingBottom: 0 }}>
          <div style={{ marginBottom: 14 }}>{ticketRecap}</div>
          {erreur && (
            <p className="ui-fade-in mb-3 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] font-semibold text-red-600">
              {erreur}
            </p>
          )}
          {blocLieu && <div style={{ marginBottom: 14 }}>{blocLieu}</div>}
          <div style={{ marginBottom: 14 }}>{blocMotif}</div>

          <span className="labelm">Pour qui est ce rendez-vous ?</span>
          <div className="benelist">
            <button
              type="button"
              className={`bene${selection === "moi" ? " on" : ""}`}
              onClick={() => choisirBeneficiaire("moi")}
            >
              <span
                className="ba"
                aria-hidden
                style={{ background: "var(--avatar-bleu)" }}
              >
                {initiales(patient.prenom, patient.nom)}
              </span>
              <span className="bt">
                <b>Moi-même</b>
                <small>
                  {patient.prenom} {patient.nom} · {patient.dateNaissance ? `${calculerAge(patient.dateNaissance)} ans` : "titulaire du compte"}
                </small>
              </span>
              <span className="rc" />
            </button>
            {proches.map((proche) => (
              <button
                key={proche.id}
                type="button"
                className={`bene${selection === proche.id ? " on" : ""}`}
                onClick={() => choisirBeneficiaire(proche.id)}
              >
                <span className="ba" aria-hidden style={{ background: proche.gradient }}>
                  {initiales(proche.prenom, proche.nom)}
                </span>
                <span className="bt">
                  <b>
                    {proche.prenom} {proche.nom}
                  </b>
                  <small>
                    {proche.lien} · {calculerAge(proche.dateNaissance)} an
                    {calculerAge(proche.dateNaissance) > 1 ? "s" : ""}
                  </small>
                </span>
                <span className="rc" />
              </button>
            ))}
            <button
              type="button"
              className={`bene add${ajoutOuvert ? " on" : ""}`}
              onClick={() => (ajoutOuvert ? setAjoutOuvert(false) : ouvrirAjout())}
            >
              <span className="plus" aria-hidden>
                +
              </span>
              Ajouter un proche
            </button>
          </div>

          {ajoutOuvert && (
            <div className="addbene">
              <div className="abannerm">
                <span aria-hidden>ℹ️</span>
                <div>
                  Le proche <b>n&apos;a pas besoin de compte</b>. Vous gérez ses rendez-vous depuis
                  votre espace.
                </div>
              </div>
              <div className="fgrid2">
                <div>
                  <div className="flabel">Nom *</div>
                  <input
                    className="inp"
                    placeholder="Nom"
                    value={nouveau.nom}
                    onChange={(e) => setNouveau({ ...nouveau, nom: e.target.value })}
                  />
                </div>
                <div>
                  <div className="flabel">Prénom *</div>
                  <input
                    className="inp"
                    placeholder="Prénom"
                    value={nouveau.prenom}
                    onChange={(e) => setNouveau({ ...nouveau, prenom: e.target.value })}
                  />
                </div>
              </div>
              <div className="fgrid2">
                <div>
                  <div className="flabel">Lien *</div>
                  <select
                    className="selm"
                    value={nouveau.lien}
                    onChange={(e) => setNouveau({ ...nouveau, lien: e.target.value })}
                  >
                    {LIENS_PROCHE.map((lien) => (
                      <option key={lien}>{lien}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flabel">Naissance *</div>
                  <input
                    type="date"
                    className="inp"
                    value={nouveau.dateNaissance}
                    onChange={(e) => setNouveau({ ...nouveau, dateNaissance: e.target.value })}
                  />
                </div>
              </div>
              <div className="flabel">Genre</div>
              <select
                className="selm"
                value={nouveau.genre}
                onChange={(e) =>
                  setNouveau({ ...nouveau, genre: e.target.value })
                }
              >
                <option>Femme</option>
                <option>Homme</option>
              </select>
              <div style={{ display: "flex", gap: 9 }}>
                <button
                  type="button"
                  className="btnm gh"
                  onClick={() => choisirBeneficiaire("moi")}
                >
                  Annuler
                </button>
                <button
                  type="button"
                  className="btnm"
                  style={{ flex: 1, opacity: nouveauValide ? 1 : 0.5 }}
                  disabled={!nouveauValide}
                  onClick={enregistrerNouveauProche}
                >
                  Enregistrer
                </button>
              </div>
            </div>
          )}

          {blocPrecisions && <div style={{ marginTop: 14 }}>{blocPrecisions}</div>}
          <div style={{ marginTop: 14 }}>{blocGratuite}</div>
        </div>
        <div className="ctafoot">
          <LoadingButton
            type="button"
            loading={enCours}
            onClick={confirmer}
            style={{ ["--lb-bg"]: "var(--green)", ["--lb-bg-hover"]: "var(--green)" } as React.CSSProperties}
          >
            ✅ Confirmer le rendez-vous
          </LoadingButton>
        </div>
      </div>

      {/* ================= VERSION WEB ================= */}
      <div className="hidden md:block">
      <div className="mb-[18px]">{ticketRecap}</div>
      {erreur && (
        <p className="ui-fade-in mb-3 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] font-semibold text-red-600">
          {erreur}
        </p>
      )}
      {blocLieu}
      {blocMotif}

      {/* ===== Pour qui est ce rendez-vous ? ===== */}
      <div className="mb-[18px] rounded-[18px] border border-line bg-white p-6">
        <h3 className="mb-[14px] text-base font-extrabold">Pour qui est ce rendez-vous ?</h3>
        <div className="grid gap-[10px] sm:grid-cols-2">
          {/* Moi-même */}
          <button
            type="button"
            onClick={() => choisirBeneficiaire("moi")}
            className={`flex items-center gap-[11px] rounded-[13px] border-[1.5px] p-3 text-left transition-colors ${
              selection === "moi" ? "border-teal bg-teal-soft" : "border-line bg-white"
            }`}
          >
            <span
              aria-hidden
              className="grid h-10 w-10 flex-none place-items-center rounded-[11px] text-[13px] font-extrabold text-white"
              style={{ background: "var(--avatar-bleu)" }}
            >
              {initiales(patient.prenom, patient.nom)}
            </span>
            <span className="flex-1">
              <b className="block text-[13.5px]">Moi-même</b>
              <small className="text-[11.5px] text-muted">
                {patient.prenom} {patient.nom} · {patient.dateNaissance ? `${calculerAge(patient.dateNaissance)} ans` : "titulaire du compte"}
              </small>
            </span>
            <span
              className={`h-[18px] w-[18px] flex-none rounded-full border-2 ${
                selection === "moi"
                  ? "border-teal bg-teal shadow-[inset_0_0_0_3px_#fff]"
                  : "border-line"
              }`}
            />
          </button>

          {/* Proches enregistrés */}
          {proches.map((proche) => (
            <button
              key={proche.id}
              type="button"
              onClick={() => choisirBeneficiaire(proche.id)}
              className={`flex items-center gap-[11px] rounded-[13px] border-[1.5px] p-3 text-left transition-colors ${
                selection === proche.id ? "border-teal bg-teal-soft" : "border-line bg-white"
              }`}
            >
              <span
                aria-hidden
                className="grid h-10 w-10 flex-none place-items-center rounded-[11px] text-[13px] font-extrabold text-white"
                style={{ background: proche.gradient }}
              >
                {initiales(proche.prenom, proche.nom)}
              </span>
              <span className="flex-1">
                <b className="block text-[13.5px]">
                  {proche.prenom} {proche.nom}
                </b>
                <small className="text-[11.5px] text-muted">
                  {proche.lien} · {calculerAge(proche.dateNaissance)} an
                  {calculerAge(proche.dateNaissance) > 1 ? "s" : ""}
                </small>
              </span>
              <span
                className={`h-[18px] w-[18px] flex-none rounded-full border-2 ${
                  selection === proche.id
                    ? "border-teal bg-teal shadow-[inset_0_0_0_3px_#fff]"
                    : "border-line"
                }`}
              />
            </button>
          ))}

          {/* Ajouter un proche — ouvrir le formulaire décoche le bénéficiaire */}
          <button
            type="button"
            onClick={() => (ajoutOuvert ? setAjoutOuvert(false) : ouvrirAjout())}
            className={`flex items-center justify-center gap-1 rounded-[13px] border-[1.5px] border-dashed p-3 text-[13.5px] font-bold text-teal transition-colors hover:border-teal ${
              ajoutOuvert ? "border-teal bg-teal-soft" : "border-line bg-white"
            }`}
          >
            <span className="mr-1.5 text-lg" aria-hidden>
              +
            </span>
            Ajouter un proche
          </button>
        </div>

        {/* Formulaire d'ajout inline (comme la maquette) */}
        {ajoutOuvert && (
          <div className="mt-[14px] border-t border-line pt-4">
            <div className="mb-3 flex items-start gap-[9px] rounded-xl border border-teal-line bg-teal-soft px-[14px] py-3 text-[12.5px] font-semibold leading-relaxed text-blue">
              <span aria-hidden>ℹ️</span>
              <div>
                Le proche <b>n’a pas besoin de compte</b>. Vous prenez et gérez ses rendez-vous
                depuis votre espace.
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-[12.5px] font-bold">Nom *</div>
                <input
                  className={classeChamp}
                  placeholder="Nom"
                  value={nouveau.nom}
                  onChange={(e) => setNouveau({ ...nouveau, nom: e.target.value })}
                />
              </div>
              <div>
                <div className="mb-1.5 text-[12.5px] font-bold">Prénom *</div>
                <input
                  className={classeChamp}
                  placeholder="Prénom"
                  value={nouveau.prenom}
                  onChange={(e) => setNouveau({ ...nouveau, prenom: e.target.value })}
                />
              </div>
              <div>
                <div className="mb-1.5 text-[12.5px] font-bold">Lien avec vous *</div>
                <select
                  className={classeChamp}
                  value={nouveau.lien}
                  onChange={(e) => setNouveau({ ...nouveau, lien: e.target.value })}
                >
                  {LIENS_PROCHE.map((lien) => (
                    <option key={lien}>{lien}</option>
                  ))}
                </select>
              </div>
              <div>
                <div className="mb-1.5 text-[12.5px] font-bold">Date de naissance *</div>
                <input
                  type="date"
                  className={classeChamp}
                  value={nouveau.dateNaissance}
                  onChange={(e) => setNouveau({ ...nouveau, dateNaissance: e.target.value })}
                />
              </div>
            </div>
            <div className="mt-3">
              <div className="mb-1.5 text-[12.5px] font-bold">Genre</div>
              <select
                className={classeChamp}
                value={nouveau.genre}
                onChange={(e) =>
                  setNouveau({ ...nouveau, genre: e.target.value })
                }
              >
                <option>Femme</option>
                <option>Homme</option>
              </select>
            </div>
            <div className="mt-3 flex gap-[10px]">
              <button
                type="button"
                onClick={() => choisirBeneficiaire("moi")}
                className="rounded-[9px] border-[1.5px] border-line bg-white px-[14px] py-2 text-[12.5px] font-bold text-blue transition-colors hover:bg-bg"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={enregistrerNouveauProche}
                disabled={!nouveauValide}
                className="flex-1 rounded-[9px] bg-teal px-[14px] py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-teal-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                Enregistrer le proche
              </button>
            </div>
          </div>
        )}
      </div>

      {blocPrecisions}

      <div className="mb-[18px]">{blocGratuite}</div>

      <div className="flex gap-3">
        <Link
          href={`/medecin/${medecinId}`}
          className="pointer-coarse:py-3 ui-btn rounded-[11px] border-[1.5px] border-line bg-white px-[18px] py-[11px] text-[13.5px] font-bold text-blue hover:bg-bg"
        >
          ← Retour
        </Link>
        <LoadingButton
          type="button"
          inline
          loading={enCours}
          onClick={confirmer}
          className="ui-btn flex-1 text-[13.5px]"
          style={{ padding: "11px 18px", ["--lb-bg"]: "var(--green)", ["--lb-bg-hover"]: "var(--green)" } as React.CSSProperties}
        >
          ✅ Confirmer le rendez-vous
        </LoadingButton>
      </div>
      </div>

      {conflit && (
        <DialogueRdvMemeJour
          beneficiaire={
            conflit.demande.procheId
              ? (() => {
                  const p = proches.find((x) => x.id === conflit.demande.procheId);
                  return p ? `${p.prenom} ${p.nom}`.trim() : "Ce proche";
                })()
              : `${patient.prenom} ${patient.nom}`.trim() || "Vous"
          }
          date={date}
          heureAncien={conflit.ancien.heure}
          heureNouveau={heure}
          medecinNom={medecinNom}
          specialite={specialite}
          lieu={lieuService}
          enCours={enCours}
          onConserver={conserverAncien}
          onRemplacer={remplacerAncien}
          onFermer={() => setConflit(null)}
        />
      )}
    </>
  );
}
