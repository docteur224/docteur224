"use client";

import type { CSSProperties } from "react";
import { ChoixCouleur, Constat, Lisibilite, Theme } from "@/components/admin/compte/communs";
import { Bouton, Carte, Message } from "@/components/vitalis/base";
import { Calendar } from "@/components/vitalis/icones";
import { normaliserHex } from "@/lib/charte-couleurs";
import { useCharteEspace } from "@/lib/charte-espace";
import { estCharteDefaut } from "@/lib/charte-stockage";
import { CHARTES_PRETES } from "@/lib/chartes-pretes";

/*
 * « Couleurs de mon espace », pour la console. Deux couleurs suffisent, le
 * reste en découle (lib/charte-couleurs) ; elles remplacent les couleurs
 * d'action et d'accent, jamais les surfaces ni les statuts.
 *
 * L'aperçu est cantonné à son encadré : on compare l'essai à la console qui
 * l'entoure, et rien ne change tant qu'on n'a pas enregistré.
 */

/** Dans la console, le thème « Docteur 224 » prend les couleurs VITALIS. */
const VITALIS = { principale: "#15506b", accent: "#1a918e" };
const THEMES = CHARTES_PRETES.map((t) => (estCharteDefaut(t) ? { ...t, ...VITALIS } : t));

export default function CouleursConsole() {
  const {
    charte, palette, controles, verdict, accentSombre, problemes, message, enCours, choisir, enregistrer, retablir,
    peutEnregistrer, peutRetablir,
  } = useCharteEspace(VITALIS, { nettes: true });
  const verdictDe = (libelle: string) => controles.find((c) => c.libelle === libelle)!.verdict;

  return (
    <div id="couleurs">
      <Carte
        titre="Couleurs de mon espace"
        description="Ne change que votre affichage. Les autres comptes, le site public et les documents remis gardent les couleurs de Docteur 224."
      >
        <div className="vt-pile">
          <div className="vt-rangee" role="group" aria-label="Thèmes proposés">
            {THEMES.map((t) => (
              <Theme
                key={t.nom} nom={t.nom} couleurs={[t.principale, t.accent]}
                actif={normaliserHex(charte.principale) === t.principale && normaliserHex(charte.accent) === t.accent}
                onChoisir={() => choisir({ principale: t.principale, accent: t.accent })}
              />
            ))}
          </div>
          <div className="vt-grille vt-grille-large">
            <ChoixCouleur
              libelle="Couleur principale" aide="Ton foncé, pour les boutons et la page en cours dans le menu."
              valeur={charte.principale} onChange={(principale) => choisir({ principale })}
            />
            <ChoixCouleur
              libelle="Couleur d’accent" aide="Ton plus clair, pour les icônes et les encarts."
              valeur={charte.accent} onChange={(accent) => choisir({ accent })}
            />
          </div>
          {accentSombre && (
            <Message ton="attente">
              Votre accent est plus foncé que la couleur principale. La hiérarchie s’inverse : choisissez une principale
              foncée et un accent plus clair.
            </Message>
          )}

          <div>
            <p className="vt-legende">Aperçu</p>
            <div
              className="vt-apercu-charte"
              style={{
                "--apercu-principale": palette.blue, "--apercu-sur": palette["sur-principale"], "--apercu-accent": palette["accent-net"],
                "--apercu-nette": palette["principale-nette"],
                "--apercu-doux": palette["teal-soft"], "--apercu-lisible": palette["blue-lisible"],
              } as CSSProperties}
            >
              <div className="vt-apercu-menu">
                <span><Calendar taille={16} />Page en cours</span>
                <Lisibilite verdict={verdictDe("Titres des bandeaux")} />
              </div>
              <div className="vt-apercu-encart">
                <Calendar taille={20} />
                <span className="vt-ligne-texte"><b>Encart mis en avant</b><br />Information à lire en premier</span>
                <Lisibilite verdict={verdictDe("Texte des encarts clairs")} />
              </div>
            </div>
          </div>

          <Constat
            verdict={verdict} tousLisibles="Tout reste lisible avec ces couleurs."
            problemes={problemes.map((p) => ({
              ...p, detail: p.categorie === "icone" ? undefined : `contraste ${p.mesure.toLocaleString("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}:1`,
            }))}
          />
          {verdict === "illisible" && <p className="vt-texte-danger">Corrigez les points illisibles pour pouvoir enregistrer.</p>}
          {message && <Message ton={message.erreur ? "danger" : "succes"} annonce>{message.texte}</Message>}
          <div className="vt-rangee">
            <Bouton niveau="principal" enCours={enCours} disabled={!peutEnregistrer} onClick={() => void enregistrer()}>Enregistrer</Bouton>
            <Bouton disabled={!peutRetablir} onClick={() => void retablir()}>Couleurs d’origine</Bouton>
          </div>
        </div>
      </Carte>
    </div>
  );
}
