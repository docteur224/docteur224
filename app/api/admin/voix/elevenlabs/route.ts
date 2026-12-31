import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { verifierAdmin } from "@/lib/gardes-serveur";
import { cleElevenLabs, compteGratuit, compteGratuitSouvenu, dire, estModele, listerModeles } from "@/lib/salle-attente/tv/elevenlabs";
import { estSon, LANGUE_GENEREE, PHRASE_ESSAI, phraseDuSon } from "@/lib/salle-attente/tv/voix";
import { rangerSon } from "@/lib/salle-attente/tv/voix-serveur";

/*
 * Fabrique les sons. Un par demande : la page enchaîne, montre l'avancement et
 * reprend là où elle s'est arrêtée.
 *   GET  voix proposées, et compte gratuit ou non
 *   POST {modele} rend un essai à écouter · {modele, modeleNom, voix, son} crée un son
 */
export const maxDuration = 60;
const echec = (erreur: string, status = 400) => NextResponse.json({ erreur }, { status });
const SANS_CLE = "La clé ElevenLabs n’est pas installée sur le site.";

export async function GET() {
  const garde = await verifierAdmin("parametres");
  if ("refus" in garde) return garde.refus;
  if (!cleElevenLabs()) return echec(SANS_CLE);
  const [gratuit, modeles] = await Promise.all([compteGratuit(), listerModeles()]);
  if ("erreur" in gratuit) return echec(gratuit.erreur);
  if ("erreur" in modeles) return echec(modeles.erreur);
  return NextResponse.json({ gratuit: gratuit.valeur, modeles: modeles.valeur }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(requete: Request) {
  const garde = await verifierAdmin("parametres");
  if ("refus" in garde) return garde.refus;
  if (!cleElevenLabs()) return echec(SANS_CLE);
  const { admin } = garde.acces;
  const corps = await requete.json().catch(() => null);
  if (!estModele(corps?.modele)) return echec("Choisissez une voix.");

  if (corps.voix === undefined) {
    const essai = await dire(corps.modele, PHRASE_ESSAI);
    if ("erreur" in essai) return echec(essai.erreur);
    return new Response(essai.valeur, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  }

  if (typeof corps.voix !== "string" || !estSon(corps.son)) return echec("Demande incomplète.");
  const { data: voix } = await admin.from("voix_annonces").select("langue, publiee, modele_id, voix_sons(son)").eq("id", corps.voix).maybeSingle();
  if (!voix) return echec("Cette voix n’existe plus.", 404);
  if (voix.langue !== LANGUE_GENEREE) return echec("Seul le français peut être généré.");
  if (voix.modele_id && voix.modele_id !== corps.modele && voix.voix_sons.length > 0) return echec("Pour une autre voix, créez une nouvelle voix.");
  // Demandé à ElevenLabs, jamais cru sur parole : c'est ce qui empêche de publier un essai.
  const gratuit = await compteGratuitSouvenu();
  if ("erreur" in gratuit) return echec(gratuit.erreur, gratuit.attendre ? 429 : 400);
  if (gratuit.valeur && voix.publiee) return echec("Avec un compte ElevenLabs gratuit, une voix publiée ne peut pas être complétée.");
  const son = await dire(corps.modele, phraseDuSon(corps.son));
  if ("erreur" in son) return echec(son.erreur, son.attendre ? 429 : 400);
  const r = await rangerSon(admin, corps.voix, corps.son, son.valeur, gratuit.valeur);
  if ("erreur" in r) return echec(r.erreur);
  await admin.from("voix_annonces")
    .update({ modele_id: corps.modele, modele_nom: `${corps.modeleNom ?? ""}`.slice(0, 120) || null }).eq("id", corps.voix);
  if (voix.publiee) revalidatePath("/ecran-appel");
  return NextResponse.json({ empreinte: r.empreinte, essai: gratuit.valeur });
}
