import { NextResponse } from "next/server";
import { lireReglages } from "@/lib/chatbot/serveur";
import { clientServiceRole } from "@/lib/gardes-serveur";

/*
 * Onglet « Articles » du widget. Contenu public : articles publiés seuls.
 *   (rien)      tous les titres, avec leur extrait
 *   ?q=         recherche plein texte
 *   ?slug=      un article entier
 */
interface Ligne {
  slug: string;
  titre: string;
  categorie: string;
  audience: string;
  contenu: string;
}

const extrait = (a: Ligne) => ({
  slug: a.slug,
  titre: a.titre,
  categorie: a.categorie,
  audience: a.audience,
  extrait: a.contenu.length > 140 ? `${a.contenu.slice(0, 140).trimEnd()}…` : a.contenu,
});

export async function GET(requete: Request) {
  const admin = clientServiceRole();
  if (!(await lireReglages(admin))?.actif) {
    return NextResponse.json({ erreur: "Indisponible." }, { status: 404 });
  }
  const params = new URL(requete.url).searchParams;
  const entetes = { "Cache-Control": "public, max-age=0, s-maxage=60" };
  const champs = "slug, titre, categorie, audience, contenu";

  const slug = params.get("slug");
  if (slug) {
    const { data } = await admin
      .from("chatbot_articles")
      .select(champs)
      .eq("slug", slug.slice(0, 200))
      .eq("publie", true)
      .maybeSingle();
    return data
      ? NextResponse.json({ article: data }, { headers: entetes })
      : NextResponse.json({ erreur: "Article introuvable." }, { status: 404 });
  }

  const q = params.get("q")?.trim().slice(0, 200);
  const { data, error } = q
    ? await admin.rpc("chatbot_rechercher_articles", { p_question: q, p_limite: 20 })
    : await admin.from("chatbot_articles").select(champs).eq("publie", true).order("position").limit(500);
  if (error) return NextResponse.json({ erreur: "Indisponible." }, { status: 503 });
  return NextResponse.json({ articles: ((data ?? []) as Ligne[]).map(extrait) }, { headers: entetes });
}
