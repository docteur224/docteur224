"use client";

import BarreEnregistrer from "@/components/admin/BarreEnregistrer";
import { Carte } from "@/components/vitalis/base";
import { Champ, Choix, Liste, ZoneTexte } from "@/components/vitalis/champs";
import { MODELES_CHATBOT } from "@/lib/chatbot/modeles";
import { LANGUES_CHATBOT, PLAFONDS_REGLAGES, TEXTES_REGLAGES } from "@/lib/chatbot/validation";
import { useFormulaire, type LectureReglages } from "./communs";

const EFFORTS = [
  { cle: "low", libelle: "Rapide" },
  { cle: "medium", libelle: "Équilibré (conseillé)" },
  { cle: "high", libelle: "Approfondi, plus lent et plus coûteux" },
];
const PLAFONDS = [
  ["max_messages_visiteur_heure", "Par visiteur et par heure"],
  ["max_messages_ip_heure", "Par connexion et par heure"],
  ["max_messages_jour", "Au total, par jour"],
] as const;

export default function ConfigurationIA({ reglages, onEnregistre }: LectureReglages & { onEnregistre: () => void }) {
  const f = useFormulaire(() => ({
    modele: reglages.modele,
    effort: reglages.effort,
    langues: reglages.langues,
    consignes: reglages.consignes,
    message_accueil: reglages.message_accueil,
    max_messages_visiteur_heure: reglages.max_messages_visiteur_heure,
    max_messages_ip_heure: reglages.max_messages_ip_heure,
    max_messages_jour: reglages.max_messages_jour,
  }), (v) => v, onEnregistre);
  const r = f.valeurs;
  return (
    <div className="vt-pile">
      <Carte titre="Modèle">
        <div className="vt-grille vt-grille-large">
          <Liste libelle="Modèle d’IA" value={r.modele} onChange={(e) => f.changer({ modele: e.target.value })}>
            {MODELES_CHATBOT.map((m) => <option key={m.id} value={m.id}>{m.libelle} · {m.detail}</option>)}
          </Liste>
          <Liste
            libelle="Niveau de réflexion" aide="Il remplace la « température », que les modèles Claude actuels n’acceptent plus."
            value={r.effort} onChange={(e) => f.changer({ effort: e.target.value as typeof r.effort })}
          >
            {EFFORTS.map((e) => <option key={e.cle} value={e.cle}>{e.libelle}</option>)}
          </Liste>
        </div>
      </Carte>

      <Carte titre="Personnalité">
        <div className="vt-pile">
          <ZoneTexte
            libelle="Consignes de ton (prompt système)" rows={7} maxLength={TEXTES_REGLAGES.consignes.max}
            aide="Vide : ton chaleureux, simple et professionnel, avec vouvoiement. Les règles de sécurité (aucun diagnostic, uniquement des données réelles, confidentialité) s’ajoutent toujours et priment sur ce texte."
            value={r.consignes} onChange={(e) => f.changer({ consignes: e.target.value })}
          />
          <ZoneTexte
            libelle="Message d’accueil" rows={2} maxLength={TEXTES_REGLAGES.message_accueil.max}
            value={r.message_accueil} onChange={(e) => f.changer({ message_accueil: e.target.value })}
          />
          <fieldset>
            <legend className="vt-legende">Langues de réponse</legend>
            <div className="vt-rangee vt-rangee-aeree">
              {LANGUES_CHATBOT.map((l) => (
                <Choix
                  key={l.cle} checked={r.langues.includes(l.cle)}
                  onChange={(e) => f.changer({ langues: e.target.checked ? [...r.langues, l.cle] : r.langues.filter((x) => x !== l.cle) })}
                >
                  {l.libelle}
                </Choix>
              ))}
            </div>
          </fieldset>
        </div>
      </Carte>

      <Carte titre="Plafonds de messages" description="Ils protègent des abus et bornent la facture. Au-delà du plafond du jour, l’assistant se tait jusqu’au lendemain.">
        <div className="vt-grille">
          {PLAFONDS.map(([cle, libelle]) => (
            <Champ
              key={cle} libelle={libelle} type="number" min={1} max={PLAFONDS_REGLAGES[cle].max}
              value={r[cle] || ""} onChange={(e) => f.changer({ [cle]: Number(e.target.value) })}
            />
          ))}
        </div>
      </Carte>
      <BarreEnregistrer formulaire={f} />
    </div>
  );
}
