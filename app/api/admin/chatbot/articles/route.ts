import { NextResponse } from "next/server";
import { validerArticle, versSlug } from "@/lib/chatbot/validation";
import { tracerAuditServeur, verifierAdmin } from "@/lib/gardes-serveur";

/*
 * Base de connaissances : ce que l'IA lit avant de répondre, et l'onglet
 * « Articles » du widget.
 *
 *   POST {article} crée · POST {articles: […]} importe en brouillon
 *   PATCH {id, article} ou {id, publie} · DELETE {id}
 */

const MAX_IMPORT = 200;
const echec = (erreur: string, status = 400) => NextResponse.json({ erreur }, { status });

export async function GET() {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const { data, error } = await garde.acces.admin
    .from("chatbot_articles")
    .select("id, slug, titre, audience, categorie, contenu, publie, position, maj_le")
    .order("position")
    .order("titre")
    .limit(1000);
  if (error) return echec("Lecture impossible. Réessayez.", 500);
  return NextResponse.json({ articles: data }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(requete: Request) {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;
  const corps = await requete.json().catch(() => null);

  const importe = Array.isArray(corps?.articles);
  const saisies: unknown[] = importe ? corps.articles : [corps?.article];
  if (!saisies.length) return echec("Aucun article à importer.");
  if (saisies.length > MAX_IMPORT) return echec(`${MAX_IMPORT} articles au plus par import.`);

  const { data: existants, error: erreurLecture } = await admin
    .from("chatbot_articles")
    .select("slug, position")
    .limit(5000);
  if (erreurLecture) return echec("Lecture impossible. Réessayez.", 500);
  const pris = new Set((existants ?? []).map((a) => a.slug as string));
  let position = Math.max(0, ...(existants ?? []).map((a) => a.position as number));

  const lignes = [];
  let ignores = 0;
  for (const s of saisies) {
    const v = validerArticle(s);
    if (v.erreur !== undefined) return echec(v.erreur);
    let slug = versSlug(v.valeur.titre);
    if (pris.has(slug)) {
      // Réimporter le même fichier ne doit rien dupliquer.
      if (importe) {
        ignores++;
        continue;
      }
      const base = slug;
      for (let n = 2; pris.has(slug); n++) slug = `${base}-${n}`;
    }
    pris.add(slug);
    position += 10;
    lignes.push({
      ...v.valeur,
      slug,
      position,
      // Un import se relit avant que l'IA ne s'appuie dessus.
      publie: importe ? false : v.valeur.publie,
      maj_par: appelantId,
    });
  }
  if (lignes.length) {
    const { error } = await admin.from("chatbot_articles").insert(lignes);
    if (error) return echec("L’enregistrement a échoué. Réessayez.", 500);
    await tracerAuditServeur(
      admin,
      appelantId,
      importe ? "A importé des articles du chatbot" : "A créé un article du chatbot",
      importe ? `${lignes.length} article(s)` : lignes[0].titre
    );
  }
  return NextResponse.json({ crees: lignes.length, ignores });
}

export async function PATCH(requete: Request) {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;
  const corps = await requete.json().catch(() => null);
  if (typeof corps?.id !== "string") return echec("Article non précisé.");

  let maj: Record<string, unknown>;
  if (typeof corps.publie === "boolean") maj = { publie: corps.publie };
  else {
    const v = validerArticle(corps.article);
    if (v.erreur !== undefined) return echec(v.erreur);
    maj = { ...v.valeur }; // l'adresse (slug) ne change pas : elle a pu être partagée
  }
  const { data, error } = await admin
    .from("chatbot_articles")
    .update({ ...maj, maj_le: new Date().toISOString(), maj_par: appelantId })
    .eq("id", corps.id)
    .select("titre")
    .maybeSingle();
  if (error) return echec("L’enregistrement a échoué. Réessayez.", 500);
  if (!data) return echec("Article introuvable.", 404);
  await tracerAuditServeur(
    admin,
    appelantId,
    typeof corps.publie === "boolean"
      ? corps.publie ? "A publié un article du chatbot" : "A dépublié un article du chatbot"
      : "A modifié un article du chatbot",
    data.titre
  );
  return NextResponse.json({ ok: true });
}

export async function DELETE(requete: Request) {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;
  const corps = await requete.json().catch(() => null);
  if (typeof corps?.id !== "string") return echec("Article non précisé.");
  const { data, error } = await admin
    .from("chatbot_articles")
    .delete()
    .eq("id", corps.id)
    .select("titre")
    .maybeSingle();
  if (error) return echec("La suppression a échoué. Réessayez.", 500);
  if (!data) return echec("Article introuvable.", 404);
  await tracerAuditServeur(admin, appelantId, "A supprimé un article du chatbot", data.titre);
  return NextResponse.json({ ok: true });
}
