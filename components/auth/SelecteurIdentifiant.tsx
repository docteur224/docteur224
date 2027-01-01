"use client";

import { useState, useSyncExternalStore } from "react";
import SegmentedChoice from "@/components/site/SegmentedChoice";

/*
 * Segmented control « Téléphone | E-mail » des pages Connexion et
 * Inscription patient.
 *
 * L'e-mail reste le mode par défaut : c'est le parcours en service, et celui
 * des professionnels. `?mode=telephone` ouvre directement l'onglet
 * Téléphone (lien « Se connecter » depuis une inscription par téléphone).
 * L'URL est lue par useSyncExternalStore : le serveur rend l'e-mail, le
 * navigateur corrige après l'hydratation — sans écart d'hydratation ni
 * setState dans un effet.
 */

export type ModeIdentifiant = "telephone" | "email";

const sAbonner = () => () => {};
const modeDeLUrl = (): ModeIdentifiant | null =>
  new URLSearchParams(window.location.search).get("mode") === "telephone" ? "telephone" : null;

export function useModeIdentifiant(): [ModeIdentifiant, (m: ModeIdentifiant) => void] {
  const [choisi, setChoisi] = useState<ModeIdentifiant | null>(null);
  const depuisUrl = useSyncExternalStore(sAbonner, modeDeLUrl, () => null);
  return [choisi ?? depuisUrl ?? "email", setChoisi];
}

const OPTIONS: { id: ModeIdentifiant; libelle: string; icone: string }[] = [
  { id: "telephone", libelle: "Téléphone", icone: "📱" },
  { id: "email", libelle: "E-mail", icone: "✉️" },
];

export default function SelecteurIdentifiant({
  mode,
  onChange,
  mobile = false,
}: {
  mode: ModeIdentifiant;
  onChange: (m: ModeIdentifiant) => void;
  mobile?: boolean;
}) {
  return (
    <div className={mobile ? "" : "mb-5"} style={mobile ? { margin: "0 0 18px" } : undefined}>
      <SegmentedChoice
        label="Identifiant de connexion"
        value={mode}
        onChange={onChange}
        options={OPTIONS.map((o) => ({
          value: o.id,
          label: (
            <>
              <span aria-hidden>{o.icone}</span> {o.libelle}
            </>
          ),
        }))}
      />
    </div>
  );
}
