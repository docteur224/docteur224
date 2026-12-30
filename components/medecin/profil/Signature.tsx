"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useVerrou } from "@/components/assistant/communs";
import type { Envoyer } from "@/components/medecin/profil/champs";
import { Attente, Bouton, EtatErreur, Message } from "@/components/vitalis/base";
import { Confirmation } from "@/components/vitalis/fenetres";
import { enregistrerSignature, supprimerSignature, useSignature, type Traits } from "@/lib/medicaments";

/*
 * Signature apposée sur les documents du médecin. Le tracé est gardé en
 * VECTEURS, en coordonnées relatives (0 à 1) dans un cadre de proportion fixe :
 * le PDF le redessine net à toute taille. Même tracé que SignatureElectronique,
 * qui sert encore au dépôt de document.
 */
const RATIO = 3;
const ENCRE = "#14244d";

export default function Signature({ envoyer, onModifie }: { envoyer: Envoyer; onModifie: (modifie: boolean) => void }) {
  const verrou = useVerrou();
  const [revision, setRevision] = useState(0);
  const { signature, chargement, erreur: illisible } = useSignature(revision);
  const [edition, setEdition] = useState(false);
  const [aRetirer, setARetirer] = useState(false);
  const [nbTraits, setNbTraits] = useState(0);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const toile = useRef<HTMLCanvasElement>(null);
  const traits = useRef<Traits>([]);
  const enTrace = useRef(false);

  function dessiner() {
    const c = toile.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.lineWidth = Math.max(2, c.width / 260);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = ENCRE;
    for (const t of traits.current) {
      ctx.beginPath();
      t.forEach(([x, y], i) => (i ? ctx.lineTo(x * c.width, y * c.height) : ctx.moveTo(x * c.width, y * c.height)));
      if (t.length === 1) ctx.lineTo(t[0][0] * c.width + 1, t[0][1] * c.height);
      ctx.stroke();
    }
  }

  // Résolution calée sur la taille affichée et la densité de l'écran : sinon le trait est flou.
  useEffect(() => {
    const c = toile.current;
    if (!edition || !c) return;
    const observateur = new ResizeObserver(() => {
      const r = c.getBoundingClientRect();
      const d = window.devicePixelRatio || 1;
      c.width = Math.round(r.width * d);
      c.height = Math.round(r.height * d);
      dessiner();
    });
    observateur.observe(c);
    return () => observateur.disconnect();
  }, [edition]);

  const point = (e: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    ];
  };
  function debut(e: PointerEvent<HTMLCanvasElement>) {
    if (enCours) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    enTrace.current = true;
    traits.current.push([point(e)]);
    dessiner();
  }
  function suite(e: PointerEvent<HTMLCanvasElement>) {
    if (!enTrace.current) return;
    const t = traits.current[traits.current.length - 1];
    const p = point(e);
    const [px, py] = t[t.length - 1];
    // Un point tous les 0,4 % de la largeur : une courbe lisse, sans alourdir la base.
    if (Math.hypot((p[0] - px) * RATIO, p[1] - py) > 0.012) {
      t.push(p);
      dessiner();
    }
  }
  function fin() {
    if (!enTrace.current) return;
    enTrace.current = false;
    setNbTraits(traits.current.length);
    onModifie(true);
  }
  function effacer() {
    traits.current = [];
    setNbTraits(0);
    setErreur(null);
    onModifie(false);
    dessiner();
  }
  function ouvrir(oui: boolean) {
    effacer();
    setEdition(oui);
  }

  async function enregistrer() {
    if (!traits.current.length) return;
    setErreur(null);
    setEnCours(true);
    const echec = await envoyer(
      () => enregistrerSignature(traits.current, RATIO), "Signature enregistrée : elle sera apposée sur vos prochains documents.",
    );
    setEnCours(false);
    if (echec) return setErreur(echec);
    ouvrir(false);
    setRevision((r) => r + 1);
  }

  if (chargement) return <Attente hauteur={120} />;
  if (illisible) return <EtatErreur titre="Votre signature n’a pas pu être chargée" reessayer={() => setRevision((r) => r + 1)} />;

  return (
    <div className="vt-pile">
      {edition ? (
        <>
          <div className="vt-signature" style={{ aspectRatio: RATIO }}>
            <canvas
              ref={toile} aria-label="Zone de signature : tracez votre signature au doigt ou à la souris"
              onPointerDown={debut} onPointerMove={suite} onPointerUp={fin} onPointerCancel={fin}
            />
            {nbTraits === 0 && <span>Signez ici</span>}
          </div>
          <div className="vt-rangee">
            <Bouton niveau="principal" enCours={enCours} disabled={!nbTraits} onClick={() => verrou(enregistrer)}>
              {enCours ? "Enregistrement…" : "Enregistrer la signature"}
            </Bouton>
            <Bouton disabled={!nbTraits || enCours} onClick={effacer}>Effacer</Bouton>
            <Bouton disabled={enCours} onClick={() => ouvrir(false)}>Annuler</Bouton>
          </div>
        </>
      ) : signature ? (
        <>
          <div className="vt-signature" style={{ aspectRatio: signature.ratio }}>
            <svg viewBox={`0 0 ${signature.ratio * 100} 100`} role="img" aria-label="Votre signature enregistrée">
              {signature.traits.map((t, i) => (
                <polyline
                  key={i} points={t.map(([x, y]) => `${(x * signature.ratio * 100).toFixed(1)},${(y * 100).toFixed(1)}`).join(" ")}
                  fill="none" stroke={ENCRE} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"
                />
              ))}
            </svg>
          </div>
          <div className="vt-rangee">
            <Bouton onClick={() => ouvrir(true)}>Refaire ma signature</Bouton>
            <Bouton className="vt-texte-danger" onClick={() => setARetirer(true)}>Retirer</Bouton>
          </div>
        </>
      ) : (
        <>
          <p>Aucune signature enregistrée : vos documents portent la mention « signature non enregistrée ».</p>
          <div><Bouton onClick={() => ouvrir(true)}>Créer ma signature</Bouton></div>
        </>
      )}
      {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      <p className="vt-meta">
        Signature électronique simple. Chaque document émis porte aussi un code et un QR de vérification : c’est ce qui permet à un
        pharmacien ou à un employeur de s’assurer qu’il vient bien de vous.
      </p>
      {aRetirer && (
        <Confirmation
          destructif titre="Retirer votre signature ?" action="Retirer la signature" onFermer={() => setARetirer(false)}
          onConfirmer={async () => {
            const echec = await envoyer(supprimerSignature, "Signature retirée.");
            if (echec) return echec;
            setRevision((r) => r + 1);
          }}
        >
          Vos documents porteront la mention « signature non enregistrée ».
        </Confirmation>
      )}
    </div>
  );
}
