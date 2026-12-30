"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Bouton } from "@/components/vitalis/base";
import { Champ, Liste, ZoneTexte } from "@/components/vitalis/champs";
import { notifier } from "@/components/vitalis/notifications";
import { creerClientNavigateur } from "@/lib/supabase/client";

/** Fait partir une écriture, une à la fois. Rend le message d'échec, ou rien. */
export type Envoyer = (envoi: () => Promise<{ erreur?: string }>, succes?: string) => Promise<string | undefined>;

interface Auto {
  valeur: string;
  /** Rend le message d'échec, ou rien. */
  enregistrer: (valeur: string) => Promise<string | undefined>;
  /** Met en forme la frappe : chiffres seuls, numéro groupé. */
  filtrer?: (valeur: string) => string;
  controler?: (valeur: string) => string | null;
}

/** Ce qui part à la sortie du champ. Rien ne part si rien n'a changé ; un échec garde la saisie. */
function useAuto({ valeur, enregistrer, filtrer, controler }: Auto) {
  const [saisie, setSaisie] = useState(valeur);
  const [erreur, setErreur] = useState<string | null>(null);
  const connue = useRef(valeur);

  async function sortir() {
    const v = saisie.trim();
    const avant = connue.current;
    if (v === avant.trim()) return setErreur(null);
    const faute = controler?.(v) ?? null;
    setErreur(faute);
    if (faute) return;
    connue.current = v;
    const echec = await enregistrer(v);
    if (!echec) return;
    if (connue.current === v) connue.current = avant;
    setErreur(`Non enregistré. ${echec}`);
  }

  return {
    value: saisie, erreur, onBlur: () => void sortir(),
    onChange: (e: { target: { value: string } }) => setSaisie(filtrer ? filtrer(e.target.value) : e.target.value),
  };
}

type Reste<C extends "input" | "textarea"> = Omit<ComponentProps<C>, "value" | "onChange" | "onBlur">;

export function ChampAuto({ valeur, enregistrer, filtrer, controler, ...reste }: Auto & Reste<"input"> & Pick<ComponentProps<typeof Champ>, "libelle" | "aide" | "prefixe" | "suffixe">) {
  return <Champ {...reste} {...useAuto({ valeur, enregistrer, filtrer, controler })} />;
}

export function ZoneAuto({ valeur, enregistrer, ...reste }: Auto & Reste<"textarea"> & { libelle: string }) {
  return <ZoneTexte {...reste} {...useAuto({ valeur, enregistrer })} />;
}

/**
 * Commune : une liste quand la ville a un découpage référencé, une saisie libre
 * sinon. Un référentiel incomplet ou illisible n'empêche jamais d'écrire.
 */
export function Commune({ villeId, valeur, enregistrer }: {
  villeId: string;
  valeur: string;
  enregistrer: (commune: string) => Promise<string | undefined>;
}) {
  const [communes, setCommunes] = useState<{ villeId: string; noms: string[] }>({ villeId: "", noms: [] });
  const [libre, setLibre] = useState(false);
  /** Choix en cours d'enregistrement : la liste le montre sans attendre. */
  const [choix, setChoix] = useState<string | null>(null);

  useEffect(() => {
    if (!villeId) return;
    let actif = true;
    creerClientNavigateur().from("communes").select("nom").eq("ville_id", villeId).order("nom").then(({ data }) => {
      if (actif) setCommunes({ villeId, noms: (data ?? []).map((c) => c.nom) });
    });
    return () => {
      actif = false;
    };
  }, [villeId]);

  const noms = communes.villeId === villeId ? communes.noms : [];
  // Une commune enregistrée mais absente du référentiel reste affichée telle quelle.
  if (noms.length === 0 || libre || (valeur !== "" && !noms.includes(valeur))) {
    return (
      <div className="vt-pile-serree">
        <ChampAuto key={valeur} libelle="Commune" placeholder="Ex. Ratoma, Matoto…" valeur={valeur} enregistrer={enregistrer} />
        {noms.length > 0 && (
          <div>
            <Bouton
              petit niveau="tertiaire"
              onClick={async () => {
                if (!valeur || noms.includes(valeur) || !(await enregistrer(""))) setLibre(false);
              }}
            >
              Choisir dans la liste
            </Bouton>
          </div>
        )}
      </div>
    );
  }
  return (
    <Liste
      libelle="Commune" value={choix ?? valeur}
      onChange={async (e) => {
        const commune = e.target.value;
        if (commune === "autre") return setLibre(true);
        setChoix(commune);
        const echec = await enregistrer(commune);
        setChoix(null);
        if (echec) notifier(`La commune n’a pas été enregistrée. ${echec}`, "erreur");
      }}
    >
      <option value="">— Choisir —</option>
      {noms.map((nom) => <option key={nom} value={nom}>{nom}</option>)}
      <option value="autre">Autre (préciser)…</option>
    </Liste>
  );
}
