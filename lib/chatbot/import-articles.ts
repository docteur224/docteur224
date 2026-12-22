/*
 * Lecture d'un fichier d'articles, dans le navigateur de l'administrateur.
 *
 *   .csv        colonnes titre, contenu (obligatoires), audience, categorie ;
 *               séparateur « ; » ou « , », comme les exports d'Excel
 *   .md, .txt   un article par titre « # … » ; sans titre, le fichier entier
 *               fait un article, nommé d'après le fichier
 */
import { normaliser } from "./texte.ts";

export interface ArticleImporte {
  titre: string;
  contenu: string;
  audience: string;
  categorie: string;
}

function lireCsv(texte: string): string[][] {
  const premiere = texte.split("\n", 1)[0];
  const sep = premiere.split(";").length >= premiere.split(",").length ? ";" : ",";
  const lignes: string[][] = [];
  let ligne: string[] = [];
  let champ = "";
  let guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guillemets) {
      if (c !== '"') champ += c;
      else if (texte[i + 1] === '"') {
        champ += '"';
        i++;
      } else guillemets = false;
    } else if (c === '"' && champ === "") guillemets = true;
    else if (c === sep || c === "\n") {
      ligne.push(champ);
      champ = "";
      if (c === "\n") {
        lignes.push(ligne);
        ligne = [];
      }
    } else champ += c;
  }
  if (champ || ligne.length) lignes.push([...ligne, champ]);
  return lignes.filter((l) => l.some((x) => x.trim()));
}

const AUDIENCES: Record<string, string> = {
  patient: "patient", patients: "patient",
  pro: "pro", professionnel: "pro", professionnels: "pro", medecin: "pro",
};

export function lireArticles(nomFichier: string, brut: string): { articles: ArticleImporte[]; erreur?: string } {
  const texte = brut.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (/\.csv$/i.test(nomFichier)) {
    const [entete, ...lignes] = lireCsv(texte);
    const noms = (entete ?? []).map(normaliser);
    const [iTitre, iContenu, iAudience, iCategorie] = ["titre", "contenu", "audience", "categorie"].map((n) => noms.indexOf(n));
    if (iTitre < 0 || iContenu < 0) {
      return { articles: [], erreur: "La première ligne doit nommer les colonnes « titre » et « contenu »." };
    }
    const articles = lignes
      .map((l) => ({
        titre: (l[iTitre] ?? "").trim(),
        contenu: (l[iContenu] ?? "").trim(),
        audience: AUDIENCES[normaliser(l[iAudience] ?? "")] ?? "tous",
        categorie: (l[iCategorie] ?? "").trim() || "Général",
      }))
      .filter((a) => a.titre || a.contenu);
    return articles.length ? { articles } : { articles, erreur: "Aucun article dans ce fichier." };
  }
  if (!/\.(md|txt)$/i.test(nomFichier)) return { articles: [], erreur: "Formats acceptés : CSV, Markdown ou texte." };

  const commun = { audience: "tous", categorie: "Général" };
  const morceaux = texte.split(/^# +/m);
  const articles = morceaux
    .slice(1)
    .map((m) => {
      const fin = m.indexOf("\n");
      return { titre: (fin < 0 ? m : m.slice(0, fin)).trim(), contenu: fin < 0 ? "" : m.slice(fin).trim(), ...commun };
    })
    .filter((a) => a.titre && a.contenu);
  if (!articles.length && morceaux.length === 1 && texte.trim()) {
    articles.push({ titre: nomFichier.replace(/\.\w+$/, ""), contenu: texte.trim(), ...commun });
  }
  return articles.length ? { articles } : { articles, erreur: "Aucun article dans ce fichier." };
}
