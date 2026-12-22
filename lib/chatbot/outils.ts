import type Anthropic from "@anthropic-ai/sdk";
import type { EtablissementDetail, Medecin } from "@/types";
import { contientTerme, normaliser } from "./texte.ts";

/*
 * Outils métier déclarés à Claude, et leur exécution.
 *
 * Trois règles :
 *  - rien n'est inventé : chaque réponse vient de `SourceDonnees`, branchée sur
 *    la couche publique du site (clé anon + RLS, donc profils validés seuls) ;
 *  - ce que le modèle envoie est une ENTRÉE NON FIABLE, validée ici ;
 *  - une donnée absente est annoncée comme telle, jamais laissée à deviner.
 *
 * La source est injectée pour tester les outils sans base ni réseau.
 */

export interface CreneauLibre {
  date: string;
  heure: string;
}

export interface SourceDonnees {
  medecins(): Promise<Medecin[]>;
  medecin(id: string): Promise<Medecin | undefined>;
  prochainesDispos(ids: string[]): Promise<Map<string, { jour: string; heure: string }>>;
  creneauxLibres(medecin: Medecin, debutISO: string, nbJours: number): Promise<CreneauLibre[]>;
  etablissements(): Promise<{ id: string; nom: string; ville: string }[]>;
  etablissement(id: string): Promise<EtablissementDetail | undefined>;
  medecinsDeEtablissement(id: string): Promise<Medecin[]>;
  specialites(): Promise<string[]>;
  villes(): Promise<string[]>;
  aujourdhui(): string;
}

export interface ResultatOutil {
  /** Renvoyé à Claude, sérialisé. */
  donnees: Record<string, unknown>;
  erreur: boolean;
  nbResultats: number;
  /** Présent si l'outil demande le passage à un humain. */
  escalade?: string;
}

const MAX_PRATICIENS = 5;
const MAX_CRENEAUX = 12;
const MAX_JOURS = 30;

const texteCourt = (description: string) => ({ type: "string" as const, description });

export const OUTILS: Anthropic.Tool[] = [
  {
    name: "rechercher_professionnel",
    description:
      "Cherche des praticiens réels dans l'annuaire Docteur 224. À appeler dès qu'un visiteur cherche un médecin, une spécialité ou un nom. Rend au plus 5 praticiens avec leur prochaine disponibilité et le lien de leur fiche. Si rien ne correspond, rend les spécialités et villes connues.",
    input_schema: {
      type: "object",
      properties: {
        specialite: texteCourt("Spécialité, par exemple « cardiologie » ou « pédiatre »."),
        ville: texteCourt("Ville, commune ou quartier, par exemple « Conakry » ou « Ratoma »."),
        langue: texteCourt("Langue parlée par le praticien, par exemple « Peul »."),
        nom: texteCourt("Nom du praticien ou de son établissement."),
      },
      additionalProperties: false,
    },
  },
  {
    name: "voir_disponibilites",
    description:
      "Rend les créneaux réellement libres d'un praticien, avec un lien de réservation par créneau. Le praticien_id vient de rechercher_professionnel ou d'infos_cabinet.",
    input_schema: {
      type: "object",
      properties: {
        praticien_id: texteCourt("Identifiant du praticien."),
        date_debut: texteCourt("Premier jour souhaité, au format AAAA-MM-JJ. Par défaut : aujourd'hui."),
        nb_jours: { type: "integer", description: "Nombre de jours à parcourir, de 1 à 30. Par défaut : 14." },
      },
      required: ["praticien_id"],
      additionalProperties: false,
    },
  },
  {
    name: "infos_cabinet",
    description:
      "Rend l'adresse, le téléphone, les spécialités et les praticiens d'un établissement. Donner cabinet_id s'il est connu, sinon son nom.",
    input_schema: {
      type: "object",
      properties: {
        cabinet_id: texteCourt("Identifiant de l'établissement."),
        nom: texteCourt("Nom de l'établissement, si l'identifiant est inconnu."),
      },
      additionalProperties: false,
    },
  },
  {
    name: "lien_prise_rdv",
    description:
      "Rend l'adresse de la page où réserver avec un praticien. La réservation est faite par le visiteur, jamais par l'assistant.",
    input_schema: {
      type: "object",
      properties: { praticien_id: texteCourt("Identifiant du praticien.") },
      required: ["praticien_id"],
      additionalProperties: false,
    },
  },
  {
    name: "demander_un_humain",
    description:
      "Transmet la conversation à l'équipe Docteur 224. À appeler quand le visiteur demande une personne, quand l'information manque dans les articles et les outils, ou pour une réclamation, une facturation ou des données personnelles.",
    input_schema: {
      type: "object",
      properties: {
        motif: {
          type: "string",
          enum: ["demande_humain", "sans_reponse", "facturation", "reclamation", "donnees_personnelles", "autre"],
          description: "Raison du passage à un humain.",
        },
      },
      required: ["motif"],
      additionalProperties: false,
    },
  },
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MOTIFS = ["demande_humain", "sans_reponse", "facturation", "reclamation", "donnees_personnelles", "autre"];

const echec = (message: string): ResultatOutil => ({
  donnees: { erreur: message },
  erreur: true,
  nbResultats: 0,
});

function lireTexte(entree: Record<string, unknown>, cle: string): string {
  const v = entree[cle];
  return typeof v === "string" ? v.trim().slice(0, 120) : "";
}

/** Date ISO qui existe vraiment (« 2026-02-31 » est refusé). */
function dateValide(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

/** Ce que disent les patients → ce que porte le référentiel. */
const SYNONYMES: Record<string, string> = {
  dentiste: "dentaire",
  generaliste: "generale",
  gyneco: "gynecologie",
  ophtalmo: "ophtalmologie",
  oculiste: "ophtalmologie",
  kine: "kinesitherapie",
};

const MOTS_VIDES = new Set(["de", "du", "des", "la", "le", "les", "et", "en", "un", "une", "medecin", "docteur", "dr", "pr", "specialiste"]);

/**
 * « cardiologue » doit trouver « Cardiologie » : deux mots se valent si l'un
 * contient l'autre, ou s'ils partagent leurs six premières lettres. Six, car
 * cinq confondraient neurologue et neurochirurgie.
 */
function motsProches(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a))) return true;
  return a.length >= 6 && b.length >= 6 && a.slice(0, 6) === b.slice(0, 6);
}

export function specialiteCorrespond(demande: string, specialite: string): boolean {
  const cible = normaliser(specialite).split(" ");
  const tous = normaliser(demande).split(" ").filter(Boolean);
  const mots = tous.filter((m) => !MOTS_VIDES.has(m));
  // « médecin » tout court : c'est un généraliste que l'on cherche.
  if (tous.length > 0 && mots.length === 0) return cible.includes("generale");
  return mots.every((m) => cible.some((c) => motsProches(SYNONYMES[m] ?? m, c)));
}

const tousLesMots = (demande: string, texte: string) => {
  const cible = normaliser(texte);
  return normaliser(demande)
    .split(" ")
    .filter((m) => m && !MOTS_VIDES.has(m))
    .every((m) => cible.includes(m));
};

const nomPraticien = (m: Medecin) => `${m.civilite} ${m.prenom} ${m.nom}`.trim();
const lienFiche = (id: string) => `/medecin/${id}`;

async function rechercherProfessionnel(entree: Record<string, unknown>, source: SourceDonnees) {
  const specialite = lireTexte(entree, "specialite");
  const ville = lireTexte(entree, "ville");
  const langue = lireTexte(entree, "langue");
  const nom = lireTexte(entree, "nom");
  if (!specialite && !ville && !langue && !nom) {
    return echec("Précisez au moins une spécialité, une ville, une langue ou un nom.");
  }

  const trouves = (await source.medecins()).filter(
    (m) =>
      (!specialite || specialiteCorrespond(specialite, m.specialite)) &&
      (!ville || tousLesMots(ville, `${m.ville} ${m.commune} ${m.quartier}`)) &&
      (!langue || m.langues.some((l) => contientTerme(normaliser(l), langue))) &&
      (!nom || tousLesMots(nom, `${m.prenom} ${m.nom} ${m.etablissementNom}`))
  );

  if (trouves.length === 0) {
    const [specialites, villes] = await Promise.all([source.specialites(), source.villes()]);
    return {
      donnees: {
        total: 0,
        praticiens: [],
        note: "Aucun praticien ne correspond. Proposez d'élargir la recherche ; n'inventez aucun nom.",
        specialites_connues: specialites,
        villes_connues: villes,
      },
      erreur: false,
      nbResultats: 0,
    };
  }

  // Le plus tôt disponible d'abord, comme la page de résultats ; à égalité,
  // l'ordre de la source (les mieux notés) est conservé.
  const dispos = await source.prochainesDispos(trouves.map((m) => m.id));
  const cle = (m: Medecin) => {
    const d = dispos.get(m.id);
    return d ? `${d.jour} ${d.heure}` : "9999";
  };
  const tries = [...trouves].sort((a, b) => cle(a).localeCompare(cle(b)));

  /*
   * La RPC ne sert qu'à TRIER : elle ignore le délai de prévenance de deux
   * heures et la fenêtre du praticien, et annoncerait donc parfois une heure
   * que la réservation refuse. Ce qui est dit au visiteur vient du vrai
   * calcul des créneaux, limité aux praticiens affichés.
   */
  const affiches = await Promise.all(
    tries.slice(0, MAX_PRATICIENS).map(async (m) => ({
      m,
      libre: (await source.creneauxLibres(m, source.aujourdhui(), 14))[0],
    }))
  );

  return {
    donnees: {
      total: tries.length,
      praticiens: affiches.map(({ m, libre }) => {
        return {
          praticien_id: m.id,
          nom: nomPraticien(m),
          specialite: m.specialite,
          lieu: [m.quartier, m.commune, m.ville].filter(Boolean).join(", ") || "non renseigné",
          etablissement: m.etablissementNom || null,
          cabinet_id: m.etablissementId || null,
          langues: m.langues,
          note: m.nbAvis > 0 ? { moyenne: m.note, nb_avis: m.nbAvis } : "aucun avis pour le moment",
          prochaine_disponibilite: libre ?? "aucun créneau dans les 14 prochains jours",
          lien_fiche: lienFiche(m.id),
        };
      }),
      ...(tries.length > MAX_PRATICIENS ? { voir_tout: "/resultats" } : {}),
    },
    erreur: false,
    nbResultats: tries.length,
  };
}

/** Praticien demandé par le modèle, ou l'erreur à lui rendre. */
async function lirePraticien(entree: Record<string, unknown>, source: SourceDonnees) {
  const id = lireTexte(entree, "praticien_id");
  if (!UUID.test(id)) {
    return echec("praticien_id invalide : obtenez-le d'abord avec rechercher_professionnel.");
  }
  return (await source.medecin(id)) ?? echec("Ce praticien n'existe pas ou n'est plus en ligne.");
}

const estEchec = (v: Medecin | ResultatOutil): v is ResultatOutil => "donnees" in v;

async function voirDisponibilites(entree: Record<string, unknown>, source: SourceDonnees) {
  const praticien = await lirePraticien(entree, source);
  if (estEchec(praticien)) return praticien;

  const aujourdhui = source.aujourdhui();
  const demandee = lireTexte(entree, "date_debut");
  if (demandee && !dateValide(demandee)) return echec("date_debut doit être une date AAAA-MM-JJ.");
  const debut = demandee && demandee > aujourdhui ? demandee : aujourdhui;

  const brut = entree.nb_jours ?? 14;
  if (typeof brut !== "number" || !Number.isInteger(brut)) return echec("nb_jours doit être un entier.");
  const nbJours = Math.min(Math.max(brut, 1), MAX_JOURS);

  const libres = await source.creneauxLibres(praticien, debut, nbJours);
  return {
    donnees: {
      praticien: nomPraticien(praticien),
      periode: { debut, nb_jours: nbJours },
      total: libres.length,
      creneaux: libres.slice(0, MAX_CRENEAUX).map((c) => ({
        ...c,
        lien_reservation: `/reservation?medecin=${praticien.id}&date=${c.date}&heure=${encodeURIComponent(c.heure)}`,
      })),
      ...(libres.length === 0
        ? { note: "Aucun créneau libre sur cette période.", telephone: praticien.telephoneSecretariat || "non renseigné" }
        : {}),
      lien_fiche: lienFiche(praticien.id),
    },
    erreur: false,
    nbResultats: libres.length,
  };
}

async function infosCabinet(entree: Record<string, unknown>, source: SourceDonnees) {
  let id = lireTexte(entree, "cabinet_id");
  const nom = lireTexte(entree, "nom");
  if (id && !UUID.test(id)) return echec("cabinet_id invalide.");
  if (!id) {
    if (!nom) return echec("Donnez un cabinet_id ou un nom.");
    const trouves = (await source.etablissements()).filter((e) => tousLesMots(nom, e.nom));
    if (trouves.length === 0) return echec("Aucun établissement de ce nom dans l'annuaire.");
    if (trouves.length > 1) {
      return {
        donnees: {
          note: "Plusieurs établissements correspondent : demandez lequel.",
          etablissements: trouves.slice(0, 8).map((e) => ({ cabinet_id: e.id, nom: e.nom, ville: e.ville })),
        },
        erreur: false,
        nbResultats: trouves.length,
      };
    }
    id = trouves[0].id;
  }

  const cabinet = await source.etablissement(id);
  if (!cabinet) return echec("Cet établissement n'existe pas ou n'est plus en ligne.");
  const medecins = await source.medecinsDeEtablissement(id);
  const absent = "non renseigné sur la plateforme : inviter à téléphoner";
  return {
    donnees: {
      nom: cabinet.nom,
      type: cabinet.type,
      adresse: [cabinet.adresse, cabinet.quartier, cabinet.ville].filter(Boolean).join(", ") || "non renseignée",
      telephone: cabinet.telephone || "non renseigné",
      specialites: [...new Set(medecins.map((m) => m.specialite))],
      praticiens: medecins.slice(0, 10).map((m) => ({
        praticien_id: m.id,
        nom: nomPraticien(m),
        specialite: m.specialite,
      })),
      // Le modèle de données ne porte ni l'un ni l'autre pour un établissement.
      horaires: absent,
      moyens_paiement: absent,
      lien_fiche: `/etablissement/${id}`,
    },
    erreur: false,
    nbResultats: 1,
  };
}

/** Exécute un outil. Ne lève jamais : une panne devient une erreur lisible par le modèle. */
export async function executerOutil(
  nom: string,
  entree: unknown,
  source: SourceDonnees
): Promise<ResultatOutil> {
  if (typeof entree !== "object" || entree === null || Array.isArray(entree)) {
    return echec("Paramètres illisibles.");
  }
  const e = entree as Record<string, unknown>;
  try {
    switch (nom) {
      case "rechercher_professionnel":
        return await rechercherProfessionnel(e, source);
      case "voir_disponibilites":
        return await voirDisponibilites(e, source);
      case "infos_cabinet":
        return await infosCabinet(e, source);
      case "lien_prise_rdv": {
        const p = await lirePraticien(e, source);
        if (estEchec(p)) return p;
        return {
          donnees: { praticien: nomPraticien(p), lien_reservation: lienFiche(p.id) },
          erreur: false,
          nbResultats: 1,
        };
      }
      case "demander_un_humain": {
        const motif = lireTexte(e, "motif");
        return {
          donnees: { transmis: true },
          erreur: false,
          nbResultats: 0,
          escalade: MOTIFS.includes(motif) ? motif : "autre",
        };
      }
      default:
        return echec("Outil inconnu.");
    }
  } catch (erreur) {
    // Le nom de l'outil seulement : l'entrée peut contenir ce qu'a écrit le visiteur.
    console.error(`[chatbot] outil ${nom} en échec`, erreur instanceof Error ? erreur.name : "");
    return echec("Service momentanément indisponible. Ne donnez aucun résultat de mémoire.");
  }
}
