import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { verifierAdmin } from "@/lib/gardes-serveur";
import { estSon, TAILLE_MAX_SON } from "@/lib/salle-attente/tv/voix";
import { effacer, motif, rangerSon } from "@/lib/salle-attente/tv/voix-serveur";

/* Un son à la fois. POST (formulaire : voix, son, fichier) pose ou remplace · DELETE {voix, son} */
const echec = (erreur: string, status = 400) => NextResponse.json({ erreur }, { status });

export async function POST(requete: Request) {
  const garde = await verifierAdmin("parametres");
  if ("refus" in garde) return garde.refus;
  const f = await requete.formData().catch(() => null);
  const [voix, son, fichier] = [f?.get("voix"), f?.get("son"), f?.get("fichier")];
  if (typeof voix !== "string" || !estSon(son) || !(fichier instanceof File)) return echec("Demande incomplète.");
  if (fichier.size > TAILLE_MAX_SON) return echec("Fichier trop lourd (512 Ko au plus).");
  const r = await rangerSon(garde.acces.admin, voix, son, new Uint8Array(await fichier.arrayBuffer()), false);
  if ("erreur" in r) return echec(r.erreur);
  revalidatePath("/ecran-appel");
  return NextResponse.json({ ok: true });
}

export async function DELETE(requete: Request) {
  const garde = await verifierAdmin("parametres");
  if ("refus" in garde) return garde.refus;
  const corps = await requete.json().catch(() => null);
  if (typeof corps?.voix !== "string" || !estSon(corps.son)) return echec("Demande incomplète.");
  const { data, error } = await garde.acces.admin.rpc("voix_retirer", { p_voix: corps.voix, p_son: corps.son });
  if (error) return echec(motif(error));
  await effacer(garde.acces.admin, data as string[]);
  revalidatePath("/ecran-appel");
  return NextResponse.json({ ok: true });
}
