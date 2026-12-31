"use client";

import { useEffect, useState } from "react";
import { Attente, Bouton, Carte, Message } from "@/components/vitalis/base";
import { Choix, Interrupteur } from "@/components/vitalis/champs";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import { appeler, type ReglagesSalle } from "@/lib/salle-attente/donnees";
import { T } from "@/lib/salle-attente/textes";
import { LANGUES, type Langue } from "@/lib/salle-attente/tv/etat";
import { creerClientNavigateur } from "@/lib/supabase/client";

const R = T.tv.reglages;

/** Les langues que la plateforme propose (migration 0120). Illisibles : toutes. Null tant que ce n'est pas lu. */
function useLanguesProposees() {
  const [langues, setLangues] = useState<readonly Langue[] | null>(null);
  useEffect(() => {
    let actif = true;
    creerClientNavigateur().from("voix_langues").select("langue").eq("active", false)
      .then(({ data }) => {
        if (actif) setLangues(LANGUES.filter((l) => !data?.some((x) => x.langue === l)));
      });
    return () => { actif = false; };
  }, []);
  return langues;
}

/** Qui n'utilise pas la TV. Null tant que ce n'est pas lu. */
function useMedecinsSansTv(salle: string) {
  const [sans, setSans] = useState<Set<string> | null>(null);
  useEffect(() => {
    let actif = true;
    creerClientNavigateur().from("salle_medecins").select("medecin_id").eq("salle_id", salle).eq("utilise_tv", false)
      .then(({ data, error }) => {
        if (actif && !error) setSans(new Set((data ?? []).map((x) => x.medecin_id as string)));
      });
    return () => { actif = false; };
  }, [salle]);
  return [sans, setSans] as const;
}

/** Les patients d'un médecin apparaissent-ils sur la TV ? */
function MedecinsMontres({ salle, medecins, soi }: { salle: string; medecins: { id: string; nom: string }[]; soi?: boolean }) {
  const verrou = useVerrou();
  const [sans, setSans] = useMedecinsSansTv(salle);
  const [enCours, setEnCours] = useState<string | null>(null);
  const regler = (id: string, montre: boolean) => verrou(async () => {
    setEnCours(id);
    const r = await appeler("regler_medecin_salle", { p_medecin: id, p_utilise_tv: montre });
    setEnCours(null);
    if (r.erreur !== undefined) return notifier(r.erreur, "erreur");
    setSans((avant) => {
      const suite = new Set(avant);
      if (montre) suite.delete(id);
      else suite.add(id);
      return suite;
    });
    notifier("Réglage enregistré.");
  });
  return medecins.map((m) => (
    <div key={m.id} className="vt-reglage">
      <div>
        <p className="vt-fort">{soi ? R.mesPatients : m.nom}</p>
        {soi && <p className="vt-meta">{R.mesPatientsAide}</p>}
      </div>
      <Interrupteur
        libelle={soi ? R.mesPatients : R.medecin(m.nom)} actif={!sans?.has(m.id)} disabled={!sans || enCours !== null}
        onChange={(v) => regler(m.id, v)}
      />
    </div>
  ));
}

/** Pour qui règle la salle : langues, numéro seul, médecins montrés. */
export default function ReglagesTv({ salle, medecins, enregistrer, apres }: {
  salle: NonNullable<ReglagesSalle["salle"]>;
  medecins: ReglagesSalle["medecins"];
  enregistrer: (reglages: Record<string, unknown>) => Promise<{ erreur?: string }>;
  apres: () => void;
}) {
  const verrou = useVerrou();
  // Une langue retirée par la plateforme reste dans le choix de la salle, sans être montrée.
  const [langues, setLangues] = useState<string[]>(salle.langues);
  const proposees = useLanguesProposees();
  const [numeroSeul, setNumeroSeul] = useState(salle.tv_numero_seul);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const basculer = (l: string, v: boolean) => {
    setErreur(null);
    setLangues((avant) => LANGUES.filter((x) => (x === l ? v : avant.includes(x))));
  };
  const envoyer = () => verrou(async () => {
    if (!proposees) return;
    if (!proposees.some((l) => langues.includes(l))) return setErreur(R.uneAuMoins);
    setEnCours(true);
    const r = await enregistrer({ langues, tv_numero_seul: numeroSeul });
    setEnCours(false);
    if (r.erreur !== undefined) return setErreur(r.erreur);
    notifier("Réglages enregistrés.");
    apres();
  });
  return (
    <Carte titre={R.titre} description={R.description}>
      <form className="vt-pile" onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
        <fieldset className="vt-salle-langues">
          <legend className="vt-legende">{R.langues}</legend>
          <p className="vt-meta">{R.languesAide}</p>
          {!proposees && <Attente hauteur={72} />}
          {proposees && proposees.length > 1 && (
            <Choix
              checked={proposees.every((l) => langues.includes(l))}
              onChange={(e) => {
                setErreur(null);
                const gardees = new Set<string>(e.target.checked ? proposees : proposees.slice(0, 1));
                setLangues((avant) => LANGUES.filter((l) => gardees.has(l) || (!proposees.includes(l) && avant.includes(l))));
              }}
            >
              <b>{R.toutes}</b>
            </Choix>
          )}
          {proposees?.map((l) => (
            <Choix key={l} checked={langues.includes(l)} onChange={(e) => basculer(l, e.target.checked)}>{R.nomsLangues[l]}</Choix>
          ))}
        </fieldset>
        <div className="vt-reglage">
          <div>
            <p className="vt-fort">{R.numeroSeul}</p>
            <p className="vt-meta">{R.numeroSeulAide}</p>
          </div>
          <Interrupteur libelle={R.numeroSeul} actif={numeroSeul} onChange={setNumeroSeul} />
        </div>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <div className="vt-rangee"><Bouton type="submit" niveau="principal" enCours={enCours}>Enregistrer</Bouton></div>
      </form>
      {medecins.length > 0 && (
        <div className="vt-bloc-suivant">
          <p className="vt-legende">{R.medecins}</p>
          <MedecinsMontres salle={salle.id} medecins={medecins.filter((m) => m.statut === "accepte")} />
        </div>
      )}
    </Carte>
  );
}

/** Pour un médecin dont un autre règle la salle : ses propres patients seulement. */
export function MesPatientsSurTv({ salle, moi }: { salle: string; moi: string }) {
  return (
    <Carte titre={R.titre} description={R.description}>
      <MedecinsMontres salle={salle} medecins={[{ id: moi, nom: "" }]} soi />
    </Carte>
  );
}
