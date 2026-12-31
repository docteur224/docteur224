"use client";

import { useEffect, useRef, useState } from "react";
import { Attente, Bouton, EtatErreur, Message, Progression } from "@/components/vitalis/base";
import { Liste } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { Volume2 } from "@/components/vitalis/icones";
import { requeteAdmin } from "@/lib/requete-admin";
import type { ModeleVoix } from "@/lib/salle-attente/tv/elevenlabs";
import { SONS_ATTENDUS, type VoixAdmin } from "@/lib/salle-attente/tv/voix";
import { ROUTE, TOTAL, useEcoute } from "./sons";

/** ElevenLabs freine : on attend, de plus en plus, puis on reprend seul. Au bout de ces essais, on s'arrête. */
const PAUSES = [10, 20, 40, 60, 60];

/** Choisir une voix ElevenLabs, l'écouter, puis créer les sons un par un. */
export default function Generer({ voix, onFermer }: { voix: VoixAdmin; onFermer: () => void }) {
  const [compte, setCompte] = useState<{ gratuit: boolean; modeles: ModeleVoix[] } | null>(null);
  const [tour, setTour] = useState(0);
  const [modele, setModele] = useState(voix.modele_id ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [ecoute, setEcoute] = useState(false);
  const [avance, setAvance] = useState<{ faits: number; total: number } | null>(null);
  const [pause, setPause] = useState(false);
  const arret = useRef(false);
  const [faits, setFaits] = useState<Set<string>>(new Set());
  const ecouter = useEcoute();

  useEffect(() => {
    let actif = true;
    void requeteAdmin<{ gratuit: boolean; modeles: ModeleVoix[] }>(`${ROUTE}/elevenlabs`).then((r) => {
      if (!actif) return;
      setErreur(r.erreur ?? null);
      setCompte(r.donnees ?? null);
    });
    return () => { actif = false; arret.current = true; };
  }, [tour]);

  // Un autre timbre au milieu des tickets s'entendrait : une voix ElevenLabs par jeu de sons.
  const fixe = !!voix.modele_id && voix.sons.length > 0;
  const gardes = new Set(voix.sons.filter((s) => !s.essai || compte?.gratuit).map((s) => s.son));
  const aFaire = SONS_ATTENDUS.filter((s) => !gardes.has(s) && !faits.has(s));
  const refuse = !!compte?.gratuit && voix.publiee;

  async function essayer() {
    setEcoute(true);
    setErreur(null);
    const r = await requeteAdmin<Blob>(`${ROUTE}/elevenlabs`, "POST", { modele });
    setEcoute(false);
    if (r.donnees) ecouter(URL.createObjectURL(r.donnees));
    else setErreur(r.erreur!);
  }

  async function generer() {
    arret.current = false;
    setErreur(null);
    const modeleNom = compte?.modeles.find((m) => m.id === modele)?.nom;
    for (const [i, son] of aFaire.entries()) {
      if (arret.current) break;
      setAvance({ faits: i, total: aFaire.length });
      const creer = () => requeteAdmin(`${ROUTE}/elevenlabs`, "POST", { modele, modeleNom, voix: voix.id, son });
      let r = await creer();
      for (const secondes of PAUSES) {
        if (r.statut !== 429 || arret.current) break;
        setPause(true);
        for (let s = 0; s < secondes && !arret.current; s++) await new Promise((ok) => setTimeout(ok, 1000));
        if (!arret.current) r = await creer();
      }
      setPause(false);
      if (arret.current && r.erreur) break;
      if (r.erreur) {
        setErreur(r.erreur);
        break;
      }
      setFaits((avant) => new Set(avant).add(son));
    }
    setAvance(null);
  }

  const fini = !!compte && aFaire.length === 0;
  return (
    <Fenetre
      titre="Générer avec ElevenLabs" sousTitre={voix.nom} onFermer={onFermer} bloquee={!!avance}
      pied={
        avance ? <Bouton onClick={() => { arret.current = true; }}>Arrêter</Bouton> : (
          <>
            <BoutonFermer>Fermer</BoutonFermer>
            {!fini && (
              <Bouton niveau="principal" disabled={!modele || refuse || !compte} onClick={generer}>
                {aFaire.length > 1 ? `Créer ${aFaire.length} sons` : "Créer 1 son"}
              </Bouton>
            )}
          </>
        )
      }
    >
      <div className="vt-pile">
        {!compte && !erreur && <Attente hauteur={96} />}
        {!compte && erreur && <EtatErreur titre={erreur} reessayer={() => { setErreur(null); setTour((t) => t + 1); }} />}
        {compte && (
          <>
            {compte.gratuit && (
              <Message ton="attente" titre="Compte ElevenLabs gratuit : essais seulement">
                {refuse
                  ? "Cette voix est publiée : elle ne peut pas recevoir de sons d’essai. Créez une nouvelle voix pour vos essais."
                  : "Vous pouvez créer et écouter les sons, pas les publier : la formule gratuite interdit l’usage commercial. Avec un abonnement payant, il faudra les créer à nouveau."}
              </Message>
            )}
            <Liste libelle="Voix" value={modele} disabled={fixe || !!avance || faits.size > 0} onChange={(e) => setModele(e.target.value)}
              aide={fixe || faits.size > 0 ? "Pour une autre voix, créez une nouvelle voix : celle-ci reste disponible." : undefined}>
              <option value="">Choisissez une voix</option>
              {voix.modele_id && !compte.modeles.some((m) => m.id === voix.modele_id) && <option value={voix.modele_id}>{voix.modele_nom ?? "Voix actuelle"}</option>}
              {compte.modeles.map((m) => <option key={m.id} value={m.id}>{m.detail ? `${m.nom} (${m.detail})` : m.nom}</option>)}
            </Liste>
            <div><Bouton icone={Volume2} disabled={!modele || !!avance} enCours={ecoute} onClick={essayer}>Écouter un essai</Bouton></div>
            {avance && (
              <div className="vt-pile-serree" role="status">
                <p>{avance.faits} sons créés sur {avance.total}. Gardez cette fenêtre ouverte.</p>
                {pause && <p className="vt-meta">ElevenLabs demande de ralentir. La création reprendra seule dans un instant.</p>}
                <Progression libelle="Création des sons" valeur={avance.faits} max={avance.total} />
              </div>
            )}
            {erreur && <Message ton="danger" annonce>{erreur}</Message>}
            {fini && <Message ton="succes" annonce>Les {TOTAL} sons sont créés. Écoutez-en quelques-uns avant de publier.</Message>}
          </>
        )}
      </div>
    </Fenetre>
  );
}
