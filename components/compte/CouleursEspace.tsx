"use client";

import { normaliserHex } from "@/lib/charte-couleurs";
import { useCharteEspace } from "@/lib/charte-espace";
import { CHARTES_PRETES } from "@/lib/chartes-pretes";
import type { Verdict } from "@/lib/lisibilite";

/*
 * « Couleurs de mon espace » — le réglage de charte, commun aux cinq rôles.
 *
 * Deux couleurs suffisent : tout le reste en découle (voir charte-couleurs).
 * On n'en demande pas davantage parce qu'une palette complète à régler à la
 * main produit surtout des interfaces illisibles.
 *
 * L'aperçu est cantonné à son encadré : les variables sont posées en style
 * en ligne sur ce seul bloc. On compare donc l'essai à l'espace réel qui
 * l'entoure, et rien ne change tant qu'on n'a pas enregistré.
 *
 * Les chartes proposées ont toutes été passées au contrôle de lisibilité :
 * aucune ne déclenche d'avertissement. Des teintes séduisantes en ont été
 * écartées — un accent violet avale le ✔️ des boutons de validation.
 */

const CARTE = "rounded-2xl border border-line bg-white p-5";
const TITRE_CARTE = "mb-1 text-[15px] font-extrabold";

const PASTILLE: Record<Verdict, string> = {
  lisible: "bg-green-soft text-green",
  moyen: "bg-amber-soft text-amber-ink",
  illisible: "bg-red-soft text-red",
};
const MOT: Record<Verdict, string> = {
  lisible: "✓ Lisible",
  moyen: "⚠️ Contraste moyen",
  illisible: "✖ Illisible",
};

export default function CouleursEspace() {
  const {
    charte, palette, controles, verdict, accentSombre, problemes, message, enCours, choisir, enregistrer, retablir,
    peutEnregistrer, peutRetablir,
  } = useCharteEspace();

  return (
    // L'ancre sert aux renvois depuis les écrans de réglages propres à un
    // rôle ; la marge de défilement évite que le titre se cale sous le
    // bandeau collant en arrivant.
    <section id="couleurs" className={`${CARTE} scroll-mt-20`}>
      <h3 className={TITRE_CARTE}>Couleurs de mon espace</h3>
      <small className="mb-4 block text-xs text-muted">
        Ne change que votre affichage. Les autres comptes, le site public et les
        documents que vous remettez gardent les couleurs de Docteur&nbsp;224.
      </small>

      {/* ---- chartes prêtes à l'emploi ---- */}
      <div className="mb-4 flex flex-wrap gap-2">
        {CHARTES_PRETES.map((c) => {
          const actif =
            normaliserHex(charte.principale) === c.principale &&
            normaliserHex(charte.accent) === c.accent;
          return (
            <button
              key={c.nom}
              type="button"
              onClick={() => choisir({ principale: c.principale, accent: c.accent })}
              aria-pressed={actif}
              className={`pointer-coarse:py-3 flex items-center gap-2 rounded-full border-[1.5px] px-[13px] py-2 text-[12.5px] font-bold transition-colors ${
                actif ? "border-teal bg-teal-soft text-blue" : "border-line bg-white text-ink hover:bg-bg"
              }`}
            >
              <span aria-hidden className="flex gap-1">
                <i className="block h-[13px] w-[13px] rounded-full" style={{ background: c.principale }} />
                <i className="block h-[13px] w-[13px] rounded-full" style={{ background: c.accent }} />
              </span>
              {c.nom}
            </button>
          );
        })}
      </div>

      {/* ---- les deux couleurs ---- */}
      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        <Choix
          id="charte-principale"
          libelle="Couleur principale"
          aide="Ton foncé — sert de fond aux en-têtes et aux bandeaux."
          valeur={charte.principale}
          sur={(principale) => choisir({ principale })}
        />
        <Choix
          id="charte-accent"
          libelle="Couleur d’accent"
          aide="Ton plus clair — met en valeur les boutons et les liens."
          valeur={charte.accent}
          sur={(accent) => choisir({ accent })}
        />
      </div>

      {accentSombre && (
        <p className="mb-3 rounded-[11px] bg-amber-soft px-[13px] py-2.5 text-[12.5px] font-semibold text-amber-ink">
          ⚠️ Votre accent est plus foncé que la couleur principale. La hiérarchie
          s’inverse : choisissez une principale foncée et un accent plus clair.
        </p>
      )}

      {/* ---- aperçu ---- */}
      <b className="mb-2 block text-[13px] font-bold">Aperçu</b>
      <div
        // Les variables ne valent que dans cet encadré : l'espace autour
        // garde ses couleurs, et l'essai se compare à l'existant.
        style={Object.fromEntries(
          Object.entries(palette).map(([n, v]) => [`--${n}`, v]),
        ) as React.CSSProperties}
        className="overflow-hidden rounded-[13px] border border-line"
      >
        <div className="flex items-center justify-between gap-3 bg-blue px-[15px] py-3">
          <div>
            <b className="block text-[15px] font-extrabold" style={{ color: palette["sur-principale"] }}>
              Votre espace
            </b>
            <small className="text-[12px] opacity-80" style={{ color: palette["sur-principale"] }}>
              Agenda · Patients · Documents
            </small>
          </div>
          <Pastille verdict={controles.find((c) => c.libelle === "Titres des bandeaux")!.verdict} />
        </div>

        <div className="bg-bg p-[15px]">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span
              className="pointer-coarse:py-3 inline-flex items-center gap-1.5 rounded-[10px] bg-teal px-[14px] py-2 text-[13px] font-bold"
              style={{ color: palette["sur-accent"] }}
            >
              <span aria-hidden>📅</span> Bouton principal
            </span>
            <Pastille verdict={controles.find((c) => c.libelle === "Texte des boutons")!.verdict} />
          </div>

          {/* Même composition que les encarts de l'application : texte bleu
              sur fond teinté, bordure claire. */}
          <div className="mb-3 rounded-[11px] border border-teal-line bg-teal-soft p-3">
            <b className="block text-[13px] font-bold text-blue">Encart d’accent clair</b>
            <small className="text-[12px] text-blue opacity-80">Information mise en avant</small>
          </div>

          {/* Les icônes sont des emoji : leurs couleurs ne changent jamais.
              Les montrer sur l'aplat choisi est le seul moyen honnête de
              laisser juger — d'où cette rangée dans l'aperçu. */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex flex-wrap gap-1.5 rounded-[10px] bg-teal px-2.5 py-1.5 text-[15px]" aria-hidden>
              {["🔒", "📅", "✔️", "🏠", "🚩", "📜", "🧑", "✉️"].map((e) => (
                <span key={e}>{e}</span>
              ))}
            </span>
            <Pastille
              verdict={controles.find((c) => c.categorie === "icone" && c.libelle.includes("pastilles"))!.verdict}
            />
          </div>
        </div>
      </div>

      {/* ---- ce qui cloche ---- */}
      <div className="mt-3 flex items-center gap-2">
        <Pastille verdict={verdict} />
        <small className="text-xs text-muted">
          {verdict === "lisible"
            ? "Tout reste lisible avec ces couleurs."
            : `${problemes.length} point${problemes.length > 1 ? "s" : ""} à regarder.`}
        </small>
      </div>
      {problemes.length > 0 && (
        <ul className="mt-2 grid gap-1.5">
          {problemes.map((p) => (
            <li key={p.libelle} className="flex items-start gap-2 text-[12.5px] leading-snug">
              <span aria-hidden className="flex-none">{p.verdict === "illisible" ? "✖" : "⚠️"}</span>
              <span className={p.verdict === "illisible" ? "text-red" : "text-amber-ink"}>
                {p.libelle}
                {p.categorie !== "icone" && (
                  <span className="text-muted"> — contraste {p.mesure.toFixed(1)}:1</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* ---- actions ---- */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={enregistrer}
          disabled={!peutEnregistrer}
          className="pointer-coarse:py-[13px] rounded-[10px] bg-teal px-[18px] py-[11px] text-[13.5px] font-bold text-white transition-colors hover:bg-teal-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
        <button
          type="button"
          onClick={retablir}
          disabled={!peutRetablir}
          className="pointer-coarse:py-[13px] rounded-[10px] border-[1.5px] border-line bg-white px-[18px] py-[11px] text-[13.5px] font-bold text-blue transition-colors hover:bg-bg disabled:cursor-not-allowed disabled:opacity-50"
        >
          Couleurs d’origine
        </button>
        {verdict === "illisible" && (
          <small className="text-[12px] font-semibold text-red">
            Corrigez les points ✖ pour pouvoir enregistrer.
          </small>
        )}
        {message && (
          <small
            role="status"
            className={`text-[12px] font-semibold ${message.erreur ? "text-red" : "text-green"}`}
          >
            {message.texte}
          </small>
        )}
      </div>
    </section>
  );
}

function Pastille({ verdict }: { verdict: Verdict }) {
  return (
    <span className={`flex-none rounded-full px-2.5 py-1 text-[11.5px] font-bold ${PASTILLE[verdict]}`}>
      {MOT[verdict]}
    </span>
  );
}

function Choix({
  id, libelle, aide, valeur, sur,
}: {
  id: string; libelle: string; aide: string; valeur: string; sur: (v: string) => void;
}) {
  const normalisee = normaliserHex(valeur);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[12.5px] font-bold text-ink">
        {libelle}
      </label>
      <div className="flex items-center gap-2">
        <input
          // Le sélecteur natif n'accepte que « #rrggbb » : on ne lui passe
          // jamais une saisie en cours de frappe.
          type="color"
          value={normalisee ?? "#000000"}
          onChange={(e) => sur(e.target.value)}
          aria-label={`${libelle} — nuancier`}
          className="h-[38px] w-[52px] flex-none cursor-pointer rounded-[9px] border border-line bg-white p-1"
        />
        <input
          id={id}
          type="text"
          value={valeur}
          onChange={(e) => sur(e.target.value)}
          spellCheck={false}
          aria-invalid={normalisee === null}
          className={`w-full rounded-[9px] border bg-white px-3 py-2 font-mono text-[13px] uppercase outline-none focus:border-teal ${
            normalisee === null ? "border-red text-red" : "border-line"
          }`}
        />
      </div>
      <small className="mt-1 block text-[11.5px] leading-snug text-muted">
        {normalisee === null ? "Couleur attendue au format #RRGGBB." : aide}
      </small>
    </div>
  );
}
