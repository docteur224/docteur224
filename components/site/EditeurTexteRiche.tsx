"use client";

import { useEffect, useRef, type ClipboardEvent } from "react";
import {
  Bold, ChevronDown, Heading2, Heading3, Italic, List, ListOrdered, Strikethrough, Underline, type Icone,
} from "@/components/vitalis/icones";
import { estHtml, texteVersHtml } from "@/lib/conseils-sante";

/*
 * Éditeur de texte riche, sans dépendance, pour le corps d'un conseil santé ou
 * d'un article du blog. Employé seulement dans la console d'administration.
 *
 * Il écrit directement dans un bloc `contentEditable` et rend le HTML au parent
 * à chaque frappe. La mise en forme possible est volontairement courte (gras,
 * italique, souligné, barré, deux niveaux de titre, listes, taille) : c'est
 * tout ce dont une fiche de prévention a besoin, et c'est exactement ce que
 * l'assainisseur (`nettoyerHtmlConseil`) laisse passer au rendu public.
 *
 * Le collage est ramené en TEXTE BRUT : on ne veut ni la feuille de style d'un
 * traitement de texte, ni une image collée en base64. L'assainisseur reprend
 * de toute façon la main au rendu — mais autant garder le stockage propre.
 */

const TAILLES = [
  { libelle: "Taille…", valeur: "" },
  { libelle: "Petit", valeur: "0.88em" },
  { libelle: "Normal", valeur: "1em" },
  { libelle: "Grand", valeur: "1.3em" },
];

function Outil({ libelle, icone: Pictogramme, onClick }: { libelle: string; icone: Icone; onClick: () => void }) {
  return (
    <button
      type="button" aria-label={libelle} data-infobulle={libelle} className="vt-btn vt-btn-icone vt-btn-petit"
      // La sélection du texte ne doit pas se perdre au clic.
      onMouseDown={(e) => e.preventDefault()} onClick={onClick}
    >
      <Pictogramme taille={16} trait={2} />
    </button>
  );
}

export default function EditeurTexteRiche({
  libelle,
  invite,
  valeur,
  onChange,
}: {
  /** Nom de la zone de saisie, pour un lecteur d'écran. */
  libelle: string;
  invite: string;
  valeur: string;
  onChange: (html: string) => void;
}) {
  const zone = useRef<HTMLDivElement>(null);

  // Montage : on pose le contenu de départ (converti si c'est une ancienne
  // fiche en texte brut) et on règle les séparateurs produits par l'éditeur.
  useEffect(() => {
    const el = zone.current;
    if (!el) return;
    el.innerHTML = estHtml(valeur) ? valeur : texteVersHtml(valeur);
    try {
      document.execCommand("defaultParagraphSeparator", false, "p");
      // Mode CSS DÉSACTIVÉ : on veut des balises propres (<b>, <i>, <u>) plutôt
      // que des styles en ligne, pour un stockage net et un rendu fidèle.
      document.execCommand("styleWithCSS", false, "false");
    } catch {
      /* exécution non supportée : l'éditeur fonctionne sans ce réglage */
    }
    // Contenu de départ posé une seule fois : ensuite, c'est l'utilisateur qui
    // écrit, on ne réinjecte pas (cela remettrait le curseur au début).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function emettre() {
    onChange(zone.current?.innerHTML ?? "");
  }

  function commande(cmd: string, argument?: string) {
    zone.current?.focus();
    document.execCommand(cmd, false, argument);
    emettre();
  }

  function titre(balise: "h2" | "h3") {
    zone.current?.focus();
    const actuel = document.queryCommandValue("formatBlock")?.toLowerCase();
    // Reclic sur le même niveau = retour au paragraphe.
    document.execCommand("formatBlock", false, actuel === balise ? "p" : balise);
    emettre();
  }

  function appliquerTaille(em: string) {
    const el = zone.current;
    if (!el || !em) return;
    el.focus();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const plage = selection.getRangeAt(0);
    if (plage.collapsed) return; // rien de sélectionné : on ne fait rien
    const span = document.createElement("span");
    span.style.fontSize = em;
    try {
      plage.surroundContents(span);
    } catch {
      // La sélection traverse plusieurs éléments : on extrait puis on enveloppe.
      span.appendChild(plage.extractContents());
      plage.insertNode(span);
    }
    selection.removeAllRanges();
    emettre();
  }

  function collerEnTexte(e: ClipboardEvent) {
    e.preventDefault();
    const texte = e.clipboardData.getData("text/plain");
    document.execCommand("insertText", false, texte);
    emettre();
  }

  return (
    <div className="vt-editeur">
      <div role="group" aria-label="Mise en forme">
        <Outil libelle="Gras" icone={Bold} onClick={() => commande("bold")} />
        <Outil libelle="Italique" icone={Italic} onClick={() => commande("italic")} />
        <Outil libelle="Souligné" icone={Underline} onClick={() => commande("underline")} />
        <Outil libelle="Barré" icone={Strikethrough} onClick={() => commande("strikeThrough")} />
        <Outil libelle="Titre" icone={Heading2} onClick={() => titre("h2")} />
        <Outil libelle="Sous-titre" icone={Heading3} onClick={() => titre("h3")} />
        <Outil libelle="Liste à puces" icone={List} onClick={() => commande("insertUnorderedList")} />
        <Outil libelle="Liste numérotée" icone={ListOrdered} onClick={() => commande("insertOrderedList")} />
        <span className="vt-liste">
          <select
            className="vt-saisie" aria-label="Taille du texte" value=""
            onMouseDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              appliquerTaille(e.target.value);
              e.target.selectedIndex = 0;
            }}
          >
            {TAILLES.map((t) => <option key={t.libelle} value={t.valeur}>{t.libelle}</option>)}
          </select>
          <ChevronDown taille={16} />
        </span>
      </div>
      <div
        ref={zone}
        className="prose-sante editeur-riche-zone"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={libelle}
        data-vide={invite}
        onInput={emettre}
        onBlur={emettre}
        onPaste={collerEnTexte}
      />
    </div>
  );
}
