"use client";

import { useRef, useState } from "react";
import Icone from "@/components/site/Icone";
import { appeler, BarreEnregistrer, Bouton, Carte, CHAMP, Champ, Erreur, useEnregistrement, type LectureReglages } from "./communs";

const SANS_CHOIX = "var(--blue)";

export default function Apparence({ reglages, onEnregistre }: LectureReglages & { onEnregistre: () => void }) {
  const [a, setA] = useState(() => ({
    titre: "", sousTitre: "", couleur: "", logo: "", position: "droite",
    ...reglages.apparence,
  }));
  const [envoi, setEnvoi] = useState(false);
  const [erreurLogo, setErreurLogo] = useState<string | null>(null);
  const fichier = useRef<HTMLInputElement>(null);
  const etat = useEnregistrement();
  const couleur = a.couleur || SANS_CHOIX;

  const televerser = async (f: File) => {
    setEnvoi(true);
    setErreurLogo(null);
    const donnees = new FormData();
    donnees.set("image", f);
    const r = await appeler<{ url: string }>("logo", "POST", donnees);
    setEnvoi(false);
    if (r.erreur) return setErreurLogo(r.erreur);
    setA((x) => ({ ...x, logo: r.donnees!.url }));
  };

  return (
    <div className="grid max-w-[1000px] gap-4 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <Carte titre="Textes">
          <Champ libelle="Titre">
            <input value={a.titre} maxLength={40} placeholder="Docteur 224" onChange={(e) => setA({ ...a, titre: e.target.value })} className={CHAMP} />
          </Champ>
          <Champ libelle="Sous-titre">
            <input value={a.sousTitre} maxLength={80} placeholder="Comment pouvons-nous vous aider ?" onChange={(e) => setA({ ...a, sousTitre: e.target.value })} className={CHAMP} />
          </Champ>
        </Carte>
        <Carte titre="Couleur et logo">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="color"
              aria-label="Couleur principale"
              value={a.couleur || "#15506b"}
              onChange={(e) => setA({ ...a, couleur: e.target.value })}
              className="h-11 w-16 cursor-pointer rounded-lg border border-line bg-white p-1"
            />
            <span className="text-[13px] text-muted">{a.couleur || "Couleur du site (suit les campagnes)"}</span>
            {a.couleur && <Bouton onClick={() => setA({ ...a, couleur: "" })}>Couleur du site</Bouton>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Bouton disabled={envoi} onClick={() => fichier.current?.click()}>
              {envoi ? "Envoi…" : a.logo ? "Changer le logo" : "Téléverser un logo"}
            </Bouton>
            {a.logo && <Bouton onClick={() => setA({ ...a, logo: "" })}>Logo du site</Bouton>}
            <input
              ref={fichier}
              type="file"
              hidden
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void televerser(f);
              }}
            />
          </div>
          <Erreur texte={erreurLogo} />
        </Carte>
        <Carte titre="Position de la bulle">
          <div role="radiogroup" aria-label="Position de la bulle" className="flex gap-5">
            {(["droite", "gauche"] as const).map((p) => (
              <label key={p} className="flex min-h-[32px] items-center gap-2 text-[13.5px]">
                <input
                  type="radio"
                  name="position"
                  checked={a.position === p}
                  onChange={() => setA({ ...a, position: p })}
                  className="h-[18px] w-[18px] accent-teal"
                />
                En bas à {p}
              </label>
            ))}
          </div>
        </Carte>
        <BarreEnregistrer etat={etat} onClick={async () => (await etat.enregistrer({ apparence: a })) && onEnregistre()} />
      </div>

      <Carte titre="Aperçu">
        <div aria-hidden className="rounded-2xl bg-bg p-3">
          <div className="rounded-2xl border border-line bg-white p-4 shadow-sm">
            <div className="mb-4 flex items-center justify-center gap-1 text-[12.5px] font-bold">
              <span className="rounded-full px-3 py-1.5 text-white" style={{ background: couleur }}>Messages</span>
              <span className="px-3 py-1.5">Articles</span>
            </div>
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- aperçu d'une adresse réglable */}
              <img src={a.logo || "/Favicon_Docteur224_Transparent.png"} alt="" className="h-10 w-10 object-contain" />
              <span className="min-w-0">
                <b className="block truncate text-[14px]">{a.titre || "Docteur 224"}</b>
                <small className="text-[12px] text-muted">{a.sousTitre || "Comment pouvons-nous vous aider ?"}</small>
              </span>
            </div>
          </div>
          <div className={`mt-3 flex ${a.position === "gauche" ? "" : "justify-end"}`}>
            <span className="grid h-12 w-12 place-items-center rounded-full text-white" style={{ background: couleur }}>
              <Icone nom="message" taille={22} />
            </span>
          </div>
        </div>
      </Carte>
    </div>
  );
}
