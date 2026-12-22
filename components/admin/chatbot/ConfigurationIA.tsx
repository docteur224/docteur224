"use client";

import { useState } from "react";
import { MODELES_CHATBOT } from "@/lib/chatbot/modeles";
import { LANGUES_CHATBOT, PLAFONDS_REGLAGES, TEXTES_REGLAGES } from "@/lib/chatbot/validation";
import { BarreEnregistrer, Carte, CHAMP, Champ, useEnregistrement, type LectureReglages } from "./communs";

const EFFORTS = [
  { cle: "low", libelle: "Rapide" },
  { cle: "medium", libelle: "Équilibré (conseillé)" },
  { cle: "high", libelle: "Approfondi, plus lent et plus coûteux" },
];

export default function ConfigurationIA({ reglages, onEnregistre }: LectureReglages & { onEnregistre: () => void }) {
  const [r, setR] = useState(() => ({
    modele: reglages.modele,
    effort: reglages.effort,
    langues: reglages.langues,
    consignes: reglages.consignes,
    message_accueil: reglages.message_accueil,
    max_messages_visiteur_heure: reglages.max_messages_visiteur_heure,
    max_messages_ip_heure: reglages.max_messages_ip_heure,
    max_messages_jour: reglages.max_messages_jour,
  }));
  const etat = useEnregistrement();
  return (
    <div className="max-w-[760px] space-y-4">
      <Carte titre="Modèle">
        <Champ libelle="Modèle d’IA">
          <select value={r.modele} onChange={(e) => setR({ ...r, modele: e.target.value })} className={CHAMP}>
            {MODELES_CHATBOT.map((m) => (
              <option key={m.id} value={m.id}>{m.libelle} · {m.detail}</option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Niveau de réflexion" aide="Il remplace la « température », que les modèles Claude actuels n’acceptent plus.">
          <select
            value={r.effort}
            onChange={(e) => setR({ ...r, effort: e.target.value as typeof r.effort })}
            className={CHAMP}
          >
            {EFFORTS.map((e) => (
              <option key={e.cle} value={e.cle}>{e.libelle}</option>
            ))}
          </select>
        </Champ>
      </Carte>

      <Carte titre="Personnalité">
        <Champ
          libelle="Consignes de ton (prompt système)"
          aide="Vide : ton chaleureux, simple et professionnel, avec vouvoiement. Les règles de sécurité (aucun diagnostic, uniquement des données réelles, confidentialité) s’ajoutent toujours et priment sur ce texte."
        >
          <textarea
            rows={7}
            value={r.consignes}
            maxLength={TEXTES_REGLAGES.consignes.max}
            onChange={(e) => setR({ ...r, consignes: e.target.value })}
            className={CHAMP}
          />
        </Champ>
        <Champ libelle="Message d’accueil">
          <textarea
            rows={2}
            value={r.message_accueil}
            maxLength={TEXTES_REGLAGES.message_accueil.max}
            onChange={(e) => setR({ ...r, message_accueil: e.target.value })}
            className={CHAMP}
          />
        </Champ>
        <fieldset>
          <legend className="mb-1.5 text-[12.5px] font-bold">Langues de réponse</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {LANGUES_CHATBOT.map((l) => (
              <label key={l.cle} className="flex min-h-[32px] items-center gap-2 text-[13.5px]">
                <input
                  type="checkbox"
                  checked={r.langues.includes(l.cle)}
                  onChange={(e) =>
                    setR({ ...r, langues: e.target.checked ? [...r.langues, l.cle] : r.langues.filter((x) => x !== l.cle) })
                  }
                  className="h-[18px] w-[18px] accent-teal"
                />
                {l.libelle}
              </label>
            ))}
          </div>
        </fieldset>
      </Carte>

      <Carte titre="Plafonds de messages" aide="Ils protègent des abus et bornent la facture. Au-delà du plafond du jour, l’assistant se tait jusqu’au lendemain.">
        <div className="grid gap-3.5 md:grid-cols-3">
          {([
            ["max_messages_visiteur_heure", "Par visiteur et par heure"],
            ["max_messages_ip_heure", "Par connexion et par heure"],
            ["max_messages_jour", "Au total, par jour"],
          ] as const).map(([cle, libelle]) => (
            <Champ key={cle} libelle={libelle}>
              <input
                type="number"
                min={1}
                max={PLAFONDS_REGLAGES[cle].max}
                value={r[cle] || ""}
                onChange={(e) => setR({ ...r, [cle]: Number(e.target.value) })}
                className={CHAMP}
              />
            </Champ>
          ))}
        </div>
      </Carte>
      <BarreEnregistrer etat={etat} onClick={async () => (await etat.enregistrer(r)) && onEnregistre()} />
    </div>
  );
}
