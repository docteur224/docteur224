import { createClient } from "@supabase/supabase-js";
import type { Etablissement, EtablissementDetail, Medecin } from "@/types";
import { creneauReservable, depuisISO, versISO } from "@/lib/dates";
import { JOURS_NOMS, horairesParJour, resumeHeures, resumeJours } from "@/lib/horaires";
import { emojiSpecialite } from "@/lib/icones-specialites";
import { cleGeo, type ReferencesGeo } from "@/lib/carte";
import { trierParDemande } from "@/lib/catalogue-specialites";
import { gradientPour, initialesPour } from "@/lib/avatar-medecin";

/*
 * Couche de données publique (remplace lib/mock-data.ts) : lit les vraies
 * tables Supabase (clé anon — RLS n'expose que les profils validés) et les
 * transpose dans les types UI existants pour que les écrans ne changent pas.
 * Utilisable côté serveur comme côté client (aucune session requise).
 */

function clientPublic() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

// Dégradés et initiales d'avatar : source unique dans lib/avatar-medecin.ts
// (partagée avec les îles clientes, qui ne peuvent importer ce module serveur).

interface LigneMedecin {
  id: string;
  statut?: string;
  civilite: string;
  genre: string | null;
  tarif_consultation: number | null;
  presentation: string | null;
  soins_et_actes: string[];
  diplomes: { titre: string; lieu: string }[];
  parcours: { lieu: string; duree: string }[];
  langues: string[];
  annees_experience: number | null;
  telephone_secretariat: string | null;
  localisation: string | null;
  numero_ordre: string | null;
  rccm: string | null;
  visite_domicile: boolean | null;
  zone_domicile: string | null;
  note_moyenne: number;
  nb_avis: number;
  etablissement_id: string | null;
  commune: string | null;
  quartier: string | null;
  photo_url: string | null;
  horizon_reservation_mois: number | null;
  utilisateurs: { nom: string | null; prenom: string | null } | null;
  specialites: { nom: string } | null;
  etablissements: { nom: string } | null;
  villes: { nom: string } | null;
  medecin_assurances: { assurances: { libelle: string } | null }[];
  horaires_types: { jour_semaine: number; heure_debut: string; heure_fin: string }[];
  tarifs_medecin: { libelle: string; montant: number; position: number; lieu: string }[];
}

const SELECTION_MEDECIN = `
  id, statut, civilite, genre, tarif_consultation, presentation, soins_et_actes, diplomes,
  parcours, langues, annees_experience, telephone_secretariat, localisation, numero_ordre,
  rccm, visite_domicile, zone_domicile,
  note_moyenne, nb_avis, etablissement_id, commune, quartier, photo_url,
  horizon_reservation_mois,
  utilisateurs ( nom, prenom ),
  specialites ( nom ),
  etablissements ( nom ),
  villes ( nom ),
  medecin_assurances ( assurances ( libelle ) ),
  horaires_types ( jour_semaine, heure_debut, heure_fin ),
  tarifs_medecin ( libelle, montant, position, lieu )
`;

/** Normalise le `lieu` d'une ligne tarifaire venu de la base. */
export function lieuTarif(valeur: string | null | undefined): "cabinet" | "domicile" | "tous" {
  return valeur === "domicile" || valeur === "tous" ? valeur : "cabinet";
}

/** Médecin UI enrichi de ses plages horaires (pour calculer les créneaux). */
export type MedecinAvecPlages = Medecin & {
  plages: { jour_semaine: number; heure_debut: string; heure_fin: string }[];
};

function versMedecinUI(ligne: LigneMedecin): MedecinAvecPlages {
  const prenom = ligne.utilisateurs?.prenom ?? "";
  const nom = ligne.utilisateurs?.nom ?? "";
  const joursOuverts = new Set(ligne.horaires_types.map((h) => h.jour_semaine));
  const joursFermes = [0, 1, 2, 3, 4, 5, 6].filter((j) => !joursOuverts.has(j));

  // Résumé d'horaires pour les cartes (ex. « Lundi — Vendredi, Samedi »)
  const jours = resumeJours(ligne.horaires_types);
  const detail = resumeHeures(ligne.horaires_types);

  const aujourdHui = new Date().getDay();
  const ouvertAujourdHui = joursOuverts.has(aujourdHui);
  let prochainJour = aujourdHui;
  for (let i = 1; i <= 7 && !joursOuverts.has(prochainJour); i++) prochainJour = (aujourdHui + i) % 7;

  return {
    id: ligne.id,
    // Vérifié = dossier contrôlé et validé par l'équipe. Les loaders de liste
    // ne ramènent que des `valide`, mais la fiche se charge quel que soit le
    // statut : on s'appuie donc sur la vraie valeur.
    estVerifie: ligne.statut === "valide",
    civilite: (ligne.civilite === "Pr" ? "Pr" : "Dr") as Medecin["civilite"],
    genre: (ligne.genre === "femme" || ligne.genre === "homme" ? ligne.genre : null) as Medecin["genre"],
    prenom,
    nom,
    initiales: initialesPour(prenom, nom),
    gradient: gradientPour(ligne.id),
    photoUrl: ligne.photo_url,
    specialite: ligne.specialites?.nom ?? "Médecine générale",
    etablissementId: ligne.etablissement_id ?? "",
    etablissementNom: ligne.etablissements?.nom ?? "",
    ville: ligne.villes?.nom ?? "",
    commune: ligne.commune ?? "",
    quartier: ligne.quartier ?? "",
    numeroOrdre: ligne.numero_ordre ?? "",
    rccm: ligne.rccm ?? "",
    visiteDomicile: ligne.visite_domicile ?? false,
    zoneDomicile: ligne.zone_domicile ?? "",
    anneesExperience: ligne.annees_experience ?? 0,
    tarifConsultation: ligne.tarif_consultation ?? 0,
    tarifs: [...(ligne.tarifs_medecin ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((t) => ({ libelle: t.libelle, montant: t.montant, lieu: lieuTarif(t.lieu) })),
    note: Number(ligne.note_moyenne) || 0,
    nbAvis: ligne.nb_avis,
    disponibilite: ouvertAujourdHui
      ? { type: "aujourdhui", label: "Dispo aujourd'hui" }
      : { type: "bientot", label: joursOuverts.size ? JOURS_NOMS[prochainJour] : "Sur demande" },
    telephoneSecretariat: ligne.telephone_secretariat ?? "",
    localisation: ligne.localisation ?? "",
    aPropos: ligne.presentation ?? "",
    soinsEtActes: ligne.soins_et_actes ?? [],
    diplomes: ligne.diplomes ?? [],
    parcours: ligne.parcours ?? [],
    langues: ligne.langues ?? [],
    assurances: ligne.medecin_assurances.map((a) => a.assurances?.libelle ?? "").filter(Boolean),
    horaires: { jours, detail },
    horairesSemaine: horairesParJour(ligne.horaires_types ?? []),
    joursFermes,
    horizonReservationMois: ligne.horizon_reservation_mois ?? 2,
    plages: ligne.horaires_types ?? [],
  };
}

/** Alias des chips d'accueil vers les libellés du référentiel. */
const ALIAS_SPECIALITES: Record<string, string> = {
  généraliste: "médecine générale",
  generaliste: "médecine générale",
  "ophtalmo.": "ophtalmologie",
  ophtalmo: "ophtalmologie",
  cardio: "cardiologie",
  dentiste: "dentaire",
};

const normaliser = (t: string) => t.trim().toLowerCase();

/**
 * Le médecin travaille-t-il ce jour de la semaine, avec encore au moins un
 * créneau réservable à cette date ? Sert au filtre « Disponibilité ».
 */
function ouvertLeJour(
  plages: { jour_semaine: number; heure_debut: string; heure_fin: string }[],
  dateISO: string
): boolean {
  const jour = depuisISO(dateISO).getDay();
  return plages.some(
    (p) =>
      p.jour_semaine === jour &&
      HEURES_JOURNEE.some(
        (h) =>
          h >= p.heure_debut.slice(0, 5) &&
          h < p.heure_fin.slice(0, 5) &&
          creneauReservable(dateISO, h)
      )
  );
}

export async function chargerMedecins(filtres?: {
  specialite?: string;
  ville?: string;
  q?: string;
  /** « aujourdhui » | « 3jours » | « 7jours » | « 14jours » */
  dispo?: string;
  /** Types d'établissement retenus (« Hôpital public »…). */
  types?: string[];
  /** Libellés d'assurance retenus (« NSIA »…). */
  assurances?: string[];
  /** Langues parlées retenues (« Peul »…). */
  langues?: string[];
  /** « femme » | « homme » — les médecins non renseignés sont exclus. */
  genre?: string;
  /** Note minimale (3, 4 ou 4.5). */
  noteMin?: number;
  /** « note » (mieux notés) | « avis » (plus d'avis). Défaut : « note ». */
  tri?: string;
}): Promise<MedecinAvecPlages[]> {
  const { data, error } = await clientPublic()
    .from("medecins")
    .select(SELECTION_MEDECIN)
    .eq("statut", "valide");
  if (error) throw new Error(`chargerMedecins: ${error.message}`);
  let liste = ((data ?? []) as unknown as LigneMedecin[]).map(versMedecinUI);

  if (filtres?.specialite) {
    const cible = ALIAS_SPECIALITES[normaliser(filtres.specialite)] ?? normaliser(filtres.specialite);
    liste = liste.filter((m) => normaliser(m.specialite).includes(cible));
  }
  if (filtres?.ville) {
    liste = liste.filter((m) => normaliser(m.ville).includes(normaliser(filtres.ville!)));
  }
  /*
   * Le champ s'appelle « Médecin OU ÉTABLISSEMENT », et son autocomplétion
   * propose les deux (voir `chargerNomsRecherche`) — mais la comparaison
   * ne portait que sur le praticien. Choisir « Clinique Ambroise Paré »
   * dans la liste de suggestions rendait donc « 0 résultat », de même que
   * les cartes « Établissements en vedette » de l'accueil, qui pointent
   * toutes vers /resultats?q=<nom de l'établissement>.
   *
   * On cherche un lieu de soins autant qu'une personne : le nom de
   * l'établissement de rattachement entre dans la comparaison, et ses
   * praticiens remontent.
   */
  if (filtres?.q) {
    const q = normaliser(filtres.q);
    liste = liste.filter((m) =>
      normaliser(
        `${m.civilite} ${m.prenom} ${m.nom} ${m.specialite} ${m.etablissementNom}`
      ).includes(q)
    );
  }

  // Disponibilité : on regarde les vraies plages horaires, pas la pastille
  // affichée, pour que le filtre reste juste en fin de journée.
  if (filtres?.dispo) {
    const cibles = joursCibles(filtres.dispo);
    if (cibles.length) {
      liste = liste.filter((m) => cibles.some((iso) => ouvertLeJour(m.plages, iso)));
    }
  }
  if (filtres?.assurances?.length) {
    const voulues = filtres.assurances.map(normaliser);
    liste = liste.filter((m) => m.assurances.some((a) => voulues.includes(normaliser(a))));
  }
  if (filtres?.langues?.length) {
    const voulues = filtres.langues.map(normaliser);
    liste = liste.filter((m) => m.langues.some((l) => voulues.includes(normaliser(l))));
  }
  if (filtres?.genre) {
    liste = liste.filter((m) => m.genre === filtres.genre);
  }
  if (filtres?.noteMin) {
    // Un médecin sans avis n'a pas « une note en dessous de 4 » : il n'a pas
    // de note du tout. L'exclure d'un filtre « 4★ et plus » est le bon
    // comportement, et c'est bien ce que fait la comparaison (0 < 4).
    liste = liste.filter((m) => m.note >= filtres.noteMin!);
  }

  if (filtres?.tri === "avis") {
    return liste.sort((a, b) => b.nbAvis - a.nbAvis || b.note - a.note);
  }
  // Tri par défaut (et « Mieux notés ») : la meilleure moyenne d'abord, puis
  // le nombre d'avis — entre deux 5,0, celui qui a 20 avis est plus fiable
  // que celui qui en a un seul.
  return liste.sort((a, b) => b.note - a.note || b.nbAvis - a.nbAvis);
}

/** Horizons du filtre « Disponibilités », en jours à partir d'aujourd'hui. */
const HORIZONS_DISPO: Record<string, number> = {
  aujourdhui: 1,
  "3jours": 3,
  "7jours": 7,
  "14jours": 14,
};

/** Dates couvertes par un horizon de disponibilité (dimanches inclus : le
 *  filtrage réel se fait sur les plages horaires du médecin). */
function joursCibles(dispo: string): string[] {
  const nbJours = HORIZONS_DISPO[dispo];
  if (!nbJours) return [];
  const dates: string[] = [];
  const curseur = new Date();
  for (let i = 0; i < nbJours; i++) {
    dates.push(versISO(curseur));
    curseur.setDate(curseur.getDate() + 1);
  }
  return dates;
}

export async function chargerMedecinParId(id: string): Promise<MedecinAvecPlages | undefined> {
  const { data, error } = await clientPublic()
    .from("medecins")
    .select(SELECTION_MEDECIN)
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return undefined;
  return versMedecinUI(data as unknown as LigneMedecin);
}

interface LigneEtablissement {
  id: string;
  nom: string;
  type: string;
  quartier: string | null;
  villes: { nom: string } | null;
  medecins: { id: string }[];
}

function versEtablissementUI(ligne: LigneEtablissement): Etablissement {
  return {
    id: ligne.id,
    nom: ligne.nom,
    type: ligne.type,
    quartier: ligne.quartier ?? "",
    ville: ligne.villes?.nom ?? "",
    note: 4.5, // pas encore d'avis d'établissement dans le modèle
    nbMedecins: ligne.medecins?.length ?? 0,
    gradient: gradientPour(ligne.id),
  };
}

/**
 * Établissements validés que l'on peut PROPOSER : ceux dont le gestionnaire a
 * coupé « Fiche visible dans la recherche » n'y sont pas. `masques` les ajoute,
 * signalés, pour retrouver le nom du lieu où exerce un médecin.
 */
export async function chargerEtablissements(
  { masques = false }: { masques?: boolean } = {}
): Promise<(Etablissement & { masque: boolean })[]> {
  const { data, error } = await clientPublic()
    .from("etablissements")
    .select("id, nom, type, quartier, affichage:parametres->>affichagePublic, villes ( nom ), medecins ( id )")
    .eq("statut", "valide");
  if (error) throw new Error(`chargerEtablissements: ${error.message}`);
  return ((data ?? []) as unknown as (LigneEtablissement & { affichage: string | null })[])
    .map((ligne) => ({ ...versEtablissementUI(ligne), masque: ligne.affichage === "false" }))
    .filter((e) => masques || !e.masque);
}

/**
 * Libellés d'assurance du référentiel, pour alimenter le filtre de la page de
 * résultats. Lus en base plutôt que codés en dur : les libellés réels
 * (« NSIA Assurances »…) doivent correspondre exactement, sinon le filtre ne
 * retournerait jamais rien.
 */
export async function chargerAssurances(): Promise<string[]> {
  const { data } = await clientPublic().from("assurances").select("libelle").order("libelle");
  return ((data ?? []) as { libelle: string }[]).map((a) => a.libelle).filter(Boolean);
}

/**
 * Photos publiques d'un professionnel. La policy `sel_photos_publiques` ne
 * les rend visibles que si le propriétaire est validé : un dossier en
 * attente ne montre rien, même en connaissant son identifiant.
 */
export async function chargerPhotosPro(
  id: string,
  type: "medecin" | "etablissement"
): Promise<{ id: string; url: string; legende: string }[]> {
  const { data } = await clientPublic()
    .from("photos_pro")
    .select("id, url, legende")
    .eq(type === "medecin" ? "medecin_id" : "etablissement_id", id)
    .order("position")
    .order("cree_le");
  return ((data ?? []) as { id: string; url: string; legende: string | null }[]).map((p) => ({
    id: p.id,
    url: p.url,
    legende: p.legende ?? "",
  }));
}

/** Langues réellement parlées par les médecins validés (filtre « Langues »). */
export async function chargerLangues(): Promise<string[]> {
  const { data } = await clientPublic().from("medecins").select("langues").eq("statut", "valide");
  const langues = new Set(((data ?? []) as { langues: string[] | null }[]).flatMap((m) => m.langues ?? []));
  return [...langues].filter(Boolean).sort((a, b) => a.localeCompare(b, "fr"));
}

/** Le genre est-il renseigné pour au moins un médecin ? (filtre « Sexe ») */
export async function existeGenreRenseigne(): Promise<boolean> {
  const { data } = await clientPublic()
    .from("medecins")
    .select("genre")
    .eq("statut", "valide")
    .not("genre", "is", null)
    .limit(1);
  return (data ?? []).length > 0;
}

/**
 * Noms de médecins et d'établissements, pour l'autocomplétion du champ
 * « Médecin ou établissement » de la recherche.
 */
export async function chargerNomsRecherche(): Promise<string[]> {
  const [med, etab] = await Promise.all([
    clientPublic()
      .from("medecins")
      .select("civilite, utilisateurs ( nom, prenom )")
      .eq("statut", "valide"),
    clientPublic().from("etablissements").select("nom, affichage:parametres->>affichagePublic").eq("statut", "valide"),
  ]);
  const noms = ((med.data ?? []) as unknown as {
    civilite: string;
    utilisateurs: { nom: string; prenom: string } | null;
  }[])
    .map((m) =>
      m.utilisateurs ? `${m.civilite} ${m.utilisateurs.prenom} ${m.utilisateurs.nom}` : ""
    )
    .filter(Boolean);
  // Un établissement masqué ne se suggère pas.
  const etabs = ((etab.data ?? []) as unknown as { nom: string; affichage: string | null }[])
    .filter((e) => e.affichage !== "false")
    .map((e) => e.nom)
    .filter(Boolean);
  return [...noms, ...etabs].sort((a, b) => a.localeCompare(b, "fr"));
}

/** Au moins un médecin validé est-il noté ? (filtre « Note » affiché ou non) */
export async function existeMedecinNote(): Promise<boolean> {
  const { data } = await clientPublic()
    .from("medecins")
    .select("note_moyenne")
    .eq("statut", "valide")
    .gt("note_moyenne", 0)
    .limit(1);
  return (data ?? []).length > 0;
}

/** Types d'établissement présents en base (filtre « Établissement »). */
export async function chargerTypesEtablissement(): Promise<string[]> {
  const { data } = await clientPublic().from("etablissements").select("type").eq("statut", "valide");
  const types = new Set(((data ?? []) as { type: string }[]).map((e) => e.type).filter(Boolean));
  return [...types].sort();
}

export async function chargerEtablissementParId(id: string): Promise<Etablissement | undefined> {
  if (!id) return undefined;
  const { data } = await clientPublic()
    .from("etablissements")
    .select("id, nom, type, quartier, villes ( nom ), medecins ( id )")
    .eq("id", id)
    .maybeSingle();
  return data ? versEtablissementUI(data as unknown as LigneEtablissement) : undefined;
}

interface LigneEtablissementDetail extends LigneEtablissement {
  description: string | null;
  adresse: string | null;
  telephone: string | null;
  email: string | null;
  site_web: string | null;
  photo_url: string | null;
}

/**
 * Fiche publique détaillée d'un établissement, pour la page
 * /etablissement/[id]. Ne lit QUE les établissements validés : la policy
 * anonyme ne doit pas exposer un dossier en attente, même avec son id.
 */
export async function chargerEtablissementDetail(
  id: string
): Promise<EtablissementDetail | undefined> {
  if (!id) return undefined;
  const { data } = await clientPublic()
    .from("etablissements")
    .select(
      "id, nom, type, quartier, description, adresse, telephone, email, site_web, photo_url, villes ( nom ), medecins ( id )"
    )
    .eq("id", id)
    .eq("statut", "valide")
    .maybeSingle();
  if (!data) return undefined;
  const e = data as unknown as LigneEtablissementDetail;
  return {
    id: e.id,
    nom: e.nom,
    type: e.type,
    quartier: e.quartier ?? "",
    ville: e.villes?.nom ?? "",
    adresse: e.adresse ?? "",
    description: e.description ?? "",
    telephone: e.telephone ?? "",
    email: e.email ?? "",
    siteWeb: e.site_web ?? "",
    photoUrl: e.photo_url ?? null,
    gradient: gradientPour(e.id),
    nbMedecins: e.medecins?.length ?? 0,
  };
}

/**
 * Médecins validés rattachés à un établissement, pour sa fiche publique.
 * Même transposition que le reste de l'annuaire (SELECTION_MEDECIN), triés
 * par note décroissante puis nom, pour que la liste soit stable.
 */
export async function chargerMedecinsDeEtablissement(
  etabId: string
): Promise<MedecinAvecPlages[]> {
  if (!etabId) return [];
  const { data, error } = await clientPublic()
    .from("medecins")
    .select(SELECTION_MEDECIN)
    .eq("statut", "valide")
    .eq("etablissement_id", etabId);
  if (error) return [];
  return ((data ?? []) as unknown as LigneMedecin[])
    .map(versMedecinUI)
    .sort(
      (a, b) =>
        b.note - a.note ||
        `${a.prenom} ${a.nom}`.localeCompare(`${b.prenom} ${b.nom}`, "fr")
    );
}

/**
 * Référentiel des spécialités, les plus consultées en tête.
 *
 * L'ordre vient de `trierParDemande` et non de la base : un `order("nom")`
 * ferait remonter « Addictologie » avant « Médecine générale » dans tous les
 * menus déroulants du site.
 */
export async function chargerSpecialites(): Promise<{ id: string; nom: string; emoji: string }[]> {
  const { data } = await clientPublic().from("specialites").select("id, nom, emoji").order("nom");
  // Filet de sécurité pour les lignes créées avant que l'écran admin ne
  // renseigne l'emoji : mieux vaut une icône déduite du nom qu'un stéthoscope
  // par défaut, qui donnait la même vignette à toutes les spécialités ajoutées.
  return trierParDemande(
    (data ?? []).map((s) => ({ ...s, emoji: s.emoji ?? emojiSpecialite(s.nom) })),
    (s) => s.nom
  );
}

export async function chargerVilles(): Promise<string[]> {
  const { data } = await clientPublic().from("villes").select("nom").order("nom");
  return (data ?? []).map((v) => v.nom);
}

/**
 * Centres des villes et des communes (migration 0026), servant de repli à la
 * carte des médecins quand le praticien n'a pas relevé sa position GPS.
 *
 * Les deux tables sont lues en une fois et indexées par nom normalisé :
 * `medecins.commune` est du **texte libre** (règle posée en 0023, un
 * référentiel incomplet ne doit pas bloquer une inscription), donc la
 * jointure ne peut se faire que sur le libellé — « Manéah » saisi sans
 * accent doit retrouver sa commune.
 */
export async function chargerReferencesGeo(): Promise<ReferencesGeo> {
  const sb = clientPublic();
  const [villes, communes] = await Promise.all([
    sb.from("villes").select("id, nom, latitude, longitude"),
    sb.from("communes").select("ville_id, nom, latitude, longitude"),
  ]);

  const nomVille = new Map<string, string>();
  const references: ReferencesGeo = { villes: {}, communes: {} };

  for (const v of villes.data ?? []) {
    nomVille.set(v.id, v.nom);
    if (v.latitude != null && v.longitude != null) {
      references.villes[cleGeo(v.nom)] = { lat: v.latitude, lon: v.longitude };
    }
  }
  for (const c of communes.data ?? []) {
    if (c.latitude == null || c.longitude == null) continue;
    const ville = nomVille.get(c.ville_id);
    if (!ville) continue;
    references.communes[`${cleGeo(ville)}|${cleGeo(c.nom)}`] = {
      lat: c.latitude,
      lon: c.longitude,
    };
  }
  return references;
}

/**
 * Créneaux indisponibles (réservés ou fermés) d'un médecin sur une période,
 * via la fonction SQL `heures_indisponibles` (aucune donnée personnelle).
 * Renvoie une Map « AAAA-MM-JJ|HH:MM » → 'reserve' | 'ferme'.
 */
export type EtatCreneau = "ouvert" | "ferme" | "reserve";

export async function chargerIndisponibilites(
  medecinId: string,
  debutISO?: string,
  finISO?: string
): Promise<Map<string, EtatCreneau>> {
  const debut = debutISO ?? versISO(new Date());
  const fin = finISO ?? versISO(new Date(Date.now() + 30 * 86400000));
  const { data, error } = await clientPublic().rpc("heures_indisponibles", {
    p_medecin_id: medecinId,
    p_debut: debut,
    p_fin: fin,
  });
  if (error) throw new Error(`chargerIndisponibilites: ${error.message}`);
  const map = new Map<string, EtatCreneau>();
  for (const ligne of data ?? []) {
    const cle = `${ligne.jour}|${ligne.heure.slice(0, 5)}`;
    // Un RDV réservé prime toujours sur une exception d'ouverture/fermeture.
    if (map.get(cle) === "reserve") continue;
    map.set(cle, ligne.etat as EtatCreneau);
  }
  return map;
}

/**
 * Premier créneau réservable de chaque médecin d'une liste, en UN seul appel
 * (RPC `prochaines_dispos_medecins`, 0046/0052) : RDV pris, créneaux fermés et
 * congés déjà déduits côté SQL. Sert à trier les résultats par « disponibilité
 * la plus proche » sans une requête par praticien.
 *
 * Un médecin sans aucun créneau sur l'horizon n'apparaît pas dans le résultat :
 * il est absent de la Map, donc classé en fin de liste par l'appelant. En cas
 * d'erreur, on renvoie une Map vide plutôt que de casser la page — le tri
 * retombe alors sur la note.
 */
export async function chargerProchainesDispos(
  ids: string[],
  jours = 14
): Promise<Map<string, { jour: string; heure: string }>> {
  const map = new Map<string, { jour: string; heure: string }>();
  if (ids.length === 0) return map;
  const { data, error } = await clientPublic().rpc("prochaines_dispos_medecins", {
    p_medecin_ids: ids,
    p_jours: jours,
  });
  if (error) return map;
  for (const l of (data ?? []) as { medecin_id: string; jour: string; heure: string }[]) {
    map.set(l.medecin_id, { jour: l.jour, heure: String(l.heure).slice(0, 5) });
  }
  return map;
}

/**
 * Date de l'ouverture MANUELLE la plus lointaine encore à venir (exception
 * `creneaux_exceptions` etat='ouvert'), ou null. Sert à étendre le bandeau de
 * dates au-delà de la fenêtre de réservation quand le médecin a délibérément
 * ouvert un créneau plus loin (Règle 1). Voir migration 0090.
 */
export async function chargerDerniereOuvertureManuelle(medecinId: string): Promise<string | null> {
  const { data, error } = await clientPublic().rpc("derniere_ouverture_manuelle", {
    p_medecin_id: medecinId,
  });
  if (error) return null; // Pas bloquant : sans cette date, la fenêtre reste au défaut.
  return (data as string | null) ?? null;
}

/** Jusqu'à combien de mois à l'avance ce médecin se réserve (migration 0089). */
export async function chargerHorizonReservation(medecinId: string): Promise<number> {
  const { data, error } = await clientPublic()
    .from("medecins").select("horizon_reservation_mois").eq("id", medecinId).maybeSingle();
  if (error) throw new Error(`chargerHorizonReservation: ${error.message}`);
  return data?.horizon_reservation_mois ?? 2;
}

/** Créneaux de 30 minutes, de 08:00 à 20:00 (spec C.4.2). */
export const HEURES_JOURNEE: string[] = (() => {
  const heures: string[] = [];
  for (let h = 8; h <= 20; h++) {
    heures.push(`${String(h).padStart(2, "0")}:00`);
    if (h < 20) heures.push(`${String(h).padStart(2, "0")}:30`);
  }
  return heures;
})();

/**
 * Une absence, telle que la porte la table `absences` (migration 0052) :
 * soit une période, soit un jour de la semaine, jamais les deux.
 */
export interface PeriodeAbsence {
  date_debut: string | null;
  date_fin: string | null;
  jour_semaine: number | null;
  /** Nuls = journée entière. */
  heure_debut: string | null;
  heure_fin: string | null;
}

/**
 * Ce créneau tombe-t-il dans un congé ?
 *
 * Jumeau exact de la fonction SQL `absence_couvre()`, qui fait autorité —
 * c'est elle que consultent la fiche publique, le centre d'appel et la
 * prise de rendez-vous. Cette version-ci ne sert qu'à l'agenda du
 * praticien, qui lit ses propres tables plutôt que `heures_indisponibles`
 * (il lui faut le nom du patient, que la fonction publique ne rend pas).
 */
export function absenceCouvre(
  absences: PeriodeAbsence[],
  dateISO: string,
  heure: string
): boolean {
  const jour = new Date(`${dateISO}T00:00:00`).getDay();
  return absences.some((a) => {
    const dansLaPeriode =
      a.date_debut !== null && a.date_fin !== null
        ? dateISO >= a.date_debut && dateISO <= a.date_fin
        : a.jour_semaine === jour;
    if (!dansLaPeriode) return false;
    if (a.heure_debut === null || a.heure_fin === null) return true;
    return heure >= a.heure_debut.slice(0, 5) && heure < a.heure_fin.slice(0, 5);
  });
}

/**
 * Statut réel d'un créneau.
 *
 * Ordre de précédence, le même qu'en base (migration 0052) :
 *
 *     exception du jour  >  absence  >  horaire-type
 *
 * L'exception garde le dernier mot, et c'est voulu : c'est par elle que le
 * praticien ouvre une vacation exceptionnelle, y compris un jour de congé.
 */
export function statutCreneau(
  horairesTypes: { jour_semaine: number; heure_debut: string; heure_fin: string }[],
  etats: Map<string, EtatCreneau>,
  dateISO: string,
  heure: string,
  /** Omises, l'appelant lit déjà `heures_indisponibles`, qui les a appliquées. */
  absences: PeriodeAbsence[] = []
): EtatCreneau {
  const exception = etats.get(`${dateISO}|${heure}`);
  if (exception) return exception;
  if (absenceCouvre(absences, dateISO, heure)) return "ferme";
  const jour = new Date(`${dateISO}T00:00:00`).getDay();
  const dansPlage = horairesTypes.some(
    (h) =>
      h.jour_semaine === jour &&
      heure >= h.heure_debut.slice(0, 5) &&
      heure < h.heure_fin.slice(0, 5)
  );
  return dansPlage ? "ouvert" : "ferme";
}

/**
 * Premiers créneaux libres d'un jour (mini-créneaux des cartes de résultats).
 * Exclut les créneaux passés ou trop proches : ils mènent vers la réservation,
 * qui les refuserait de toute façon.
 */
export function premiersCreneauxOuverts(
  horairesTypes: { jour_semaine: number; heure_debut: string; heure_fin: string }[],
  etats: Map<string, EtatCreneau>,
  dateISO: string,
  nb = 4
): string[] {
  return HEURES_JOURNEE.filter(
    (h) =>
      statutCreneau(horairesTypes, etats, dateISO, h) === "ouvert" &&
      creneauReservable(dateISO, h)
  ).slice(0, nb);
}

/**
 * Les `nb` prochains créneaux réservables, jours confondus.
 *
 * `prochaineDisponibilite` s'arrête au premier jour qui a de la place ; les
 * cartes « Médecins en vedette » de l'accueil annoncent, elles, « les
 * prochains créneaux à partir de maintenant » et doivent donc pouvoir
 * enjamber la journée (« Aujourd'hui 17:00 » puis « Demain 09:30 »).
 *
 * Même règle du jeu que partout ailleurs : tout passe par
 * `premiersCreneauxOuverts`, donc RDV pris, créneaux fermés et congés sont
 * déduits de la même façon qu'à la réservation. Pas de seconde vérité.
 */
export function prochainsCreneaux(
  horairesTypes: { jour_semaine: number; heure_debut: string; heure_fin: string }[],
  etats: Map<string, EtatCreneau>,
  jours: { iso: string; ferme: boolean }[],
  nb = 3
): { dateISO: string; heure: string }[] {
  const creneaux: { dateISO: string; heure: string }[] = [];
  for (const jour of jours) {
    if (creneaux.length >= nb) break;
    if (jour.ferme) continue;
    const manquants = nb - creneaux.length;
    for (const heure of premiersCreneauxOuverts(horairesTypes, etats, jour.iso, manquants)) {
      creneaux.push({ dateISO: jour.iso, heure });
    }
  }
  return creneaux;
}

/**
 * Prochaine disponibilité réelle d'un médecin, pour les cartes de résultats :
 * parcourt les jours ouverts dans l'ordre et retourne le premier qui a des
 * créneaux encore libres. Un jour ouvert mais entièrement réservé est ignoré —
 * sinon la carte annonce des heures que la réservation refuserait.
 */
export function prochaineDisponibilite(
  horairesTypes: { jour_semaine: number; heure_debut: string; heure_fin: string }[],
  etats: Map<string, EtatCreneau>,
  jours: { iso: string; ferme: boolean }[],
  nb = 4
): { dateISO: string; heures: string[] } | null {
  for (const jour of jours) {
    if (jour.ferme) continue;
    const heures = premiersCreneauxOuverts(horairesTypes, etats, jour.iso, nb);
    if (heures.length) return { dateISO: jour.iso, heures };
  }
  return null;
}

/** Plages horaires-types d'un médecin (pour construire la grille de créneaux). */
export async function chargerHorairesTypes(
  medecinId: string
): Promise<{ jour_semaine: number; heure_debut: string; heure_fin: string }[]> {
  const { data } = await clientPublic()
    .from("horaires_types")
    .select("jour_semaine, heure_debut, heure_fin")
    .eq("medecin_id", medecinId);
  return data ?? [];
}

export function nomComplet(medecin: Medecin): string {
  return `${medecin.civilite} ${medecin.prenom} ${medecin.nom}`;
}

/* ===== Avis publiés (fiche médecin publique) ===== */

export interface AvisPublic {
  id: string;
  note: number;
  commentaire: string;
  /** « Mariama D. » — prénom + initiale, comme le renvoie la fonction SQL. */
  auteur: string;
  creeLe: string;
  reponseMedecin: string;
  reponseLe: string;
}

/**
 * Avis publiés d'un médecin, via la fonction SQL `avis_publies_medecin` :
 * l'anonyme ne peut pas lire `utilisateurs`, c'est elle qui expose le prénom
 * de l'auteur sans ouvrir la table.
 */
export async function chargerAvisMedecin(medecinId: string): Promise<AvisPublic[]> {
  const { data, error } = await clientPublic().rpc("avis_publies_medecin", {
    p_medecin_id: medecinId,
  });
  if (error) return [];
  return ((data ?? []) as {
    id: string;
    note: number;
    commentaire: string | null;
    cree_le: string;
    auteur: string;
    reponse_medecin: string | null;
    reponse_le: string | null;
  }[]).map((a) => ({
    id: a.id,
    note: a.note,
    commentaire: a.commentaire ?? "",
    auteur: a.auteur || "Patient",
    creeLe: a.cree_le,
    reponseMedecin: a.reponse_medecin ?? "",
    reponseLe: a.reponse_le ?? "",
  }));
}

/** Répartition des notes 5→1 (nombre d'avis par étoile) et moyenne. */
export function repartitionNotes(avis: { note: number }[]): {
  moyenne: number;
  total: number;
  lignes: { etoiles: number; nb: number; pourcentage: number }[];
} {
  const total = avis.length;
  const lignes = [5, 4, 3, 2, 1].map((etoiles) => {
    const nb = avis.filter((a) => a.note === etoiles).length;
    return { etoiles, nb, pourcentage: total ? Math.round((nb / total) * 100) : 0 };
  });
  const moyenne = total ? avis.reduce((s, a) => s + a.note, 0) / total : 0;
  return { moyenne, total, lignes };
}
