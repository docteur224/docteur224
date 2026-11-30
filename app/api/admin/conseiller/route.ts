import { NextResponse } from "next/server";
import { tracerAuditServeur, verifierAdmin } from "@/lib/gardes-serveur";

/*
 * Demandes « Échangez avec un conseiller » — lecture et traitement côté admin.
 *
 * Les tables `demandes_conseiller` (migration 0097) et `config_conseiller`
 * (migration 0098, l'adresse de notification) n'ont AUCUNE policy : le
 * navigateur ne peut donc pas les interroger en direct comme les autres écrans
 * de la console. On passe par cette route en service_role, derrière la garde
 * `verifierAdmin`, section « pilotage » (croissance) — c'est là que vivent les
 * prospects. Chaque décision (traiter, rouvrir, supprimer, changer l'adresse)
 * est tracée.
 */

const PERMISSION = "pilotage" as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(requete: Request) {
  const garde = await verifierAdmin(PERMISSION);
  if ("refus" in garde) return garde.refus;
  const { admin } = garde.acces;

  // `vue` filtre la file : les nouvelles demandes d'abord par défaut.
  const vue = new URL(requete.url).searchParams.get("vue") ?? "nouvelles";

  let requeteSupabase = admin
    .from("demandes_conseiller")
    .select("id, objet, prenom, nom, email, telephone, specialite, traite, cree_le")
    .order("cree_le", { ascending: false })
    .limit(500);
  if (vue === "nouvelles") requeteSupabase = requeteSupabase.eq("traite", false);
  else if (vue === "traitees") requeteSupabase = requeteSupabase.eq("traite", true);

  const { data, error } = await requeteSupabase;
  if (error) return NextResponse.json({ erreur: error.message }, { status: 500 });

  // Le compteur des nouvelles demandes sert la pastille du menu, indépendant
  // de la vue affichée.
  const { count: nouvelles } = await admin
    .from("demandes_conseiller")
    .select("id", { count: "exact", head: true })
    .eq("traite", false);

  const { data: reglage } = await admin
    .from("config_conseiller")
    .select("email_notification")
    .eq("id", 1)
    .maybeSingle();

  return NextResponse.json({
    demandes: data ?? [],
    nouvelles: nouvelles ?? 0,
    emailNotification: reglage?.email_notification ?? "",
  });
}

/** Change l'adresse qui reçoit l'e-mail de notification. */
export async function PATCH(requete: Request) {
  const garde = await verifierAdmin(PERMISSION);
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;

  const corps = await requete.json().catch(() => null);
  const email = String(corps?.emailNotification ?? "").trim();
  if (!EMAIL.test(email)) {
    return NextResponse.json({ erreur: "Adresse e-mail invalide." }, { status: 400 });
  }

  const { error } = await admin
    .from("config_conseiller")
    .update({ email_notification: email, maj_le: new Date().toISOString(), maj_par: appelantId })
    .eq("id", 1);
  if (error) return NextResponse.json({ erreur: error.message }, { status: 400 });

  await tracerAuditServeur(
    admin,
    appelantId,
    "A changé l’adresse de notification des demandes conseiller",
    email
  );

  return NextResponse.json({ ok: true });
}

export async function POST(requete: Request) {
  const garde = await verifierAdmin(PERMISSION);
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;

  const corps = await requete.json().catch(() => null);
  const id = typeof corps?.id === "string" ? corps.id : "";
  if (!id || typeof corps?.traite !== "boolean") {
    return NextResponse.json({ erreur: "Demande ou état non précisé." }, { status: 400 });
  }
  const traite = corps.traite as boolean;

  const { data: cible, error } = await admin
    .from("demandes_conseiller")
    .update({ traite })
    .eq("id", id)
    .select("prenom, nom, email")
    .maybeSingle();
  if (error) return NextResponse.json({ erreur: error.message }, { status: 400 });
  if (!cible) return NextResponse.json({ erreur: "Demande introuvable." }, { status: 404 });

  const nom = `${cible.prenom} ${cible.nom}`.trim() || cible.email;
  await tracerAuditServeur(
    admin,
    appelantId,
    traite ? "A traité une demande conseiller" : "A rouvert une demande conseiller",
    nom,
    id
  );

  return NextResponse.json({ ok: true });
}

export async function DELETE(requete: Request) {
  const garde = await verifierAdmin(PERMISSION);
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;

  const corps = await requete.json().catch(() => null);
  const id = typeof corps?.id === "string" ? corps.id : "";
  if (!id) return NextResponse.json({ erreur: "Demande non précisée." }, { status: 400 });

  const { data: cible, error } = await admin
    .from("demandes_conseiller")
    .delete()
    .eq("id", id)
    .select("prenom, nom, email")
    .maybeSingle();
  if (error) return NextResponse.json({ erreur: error.message }, { status: 400 });
  if (!cible) return NextResponse.json({ erreur: "Demande introuvable." }, { status: 404 });

  const nom = `${cible.prenom} ${cible.nom}`.trim() || cible.email;
  await tracerAuditServeur(admin, appelantId, "A supprimé une demande conseiller", nom, id);

  return NextResponse.json({ ok: true });
}
