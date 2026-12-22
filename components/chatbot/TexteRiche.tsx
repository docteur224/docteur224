import Link from "next/link";
import { Fragment } from "react";
import { lireBlocs, type Fragment as Morceau } from "@/lib/chatbot/markdown";

function Ligne({ morceaux, onLien }: { morceaux: Morceau[]; onLien: () => void }) {
  return morceaux.map((m, i) =>
    m.type === "gras" ? (
      <b key={i}>{m.texte}</b>
    ) : m.type === "lien" ? (
      <Link key={i} href={m.href} onClick={onLien} prefetch={false}>
        {m.texte}
      </Link>
    ) : (
      <Fragment key={i}>{m.texte}</Fragment>
    )
  );
}

/** Affiche une réponse de l'assistant. Aucun HTML n'est jamais injecté. */
export default function TexteRiche({ texte, onLien }: { texte: string; onLien: () => void }) {
  return lireBlocs(texte).map((b, i) => {
    if (b.type === "paragraphe") {
      return (
        <p key={i}>
          {b.lignes.map((l, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              <Ligne morceaux={l} onLien={onLien} />
            </Fragment>
          ))}
        </p>
      );
    }
    const Liste = b.ordonnee ? "ol" : "ul";
    return (
      <Liste key={i}>
        {b.elements.map((e, j) => (
          <li key={j}>
            <Ligne morceaux={e} onLien={onLien} />
          </li>
        ))}
      </Liste>
    );
  });
}
