"use client";

import { useState } from "react";
import { TEXTES_REGLAGES } from "@/lib/chatbot/validation";
import { JOURS_LONGS } from "@/lib/dates";
import {
  appeler, BarreEnregistrer, Bouton, Carte, CHAMP, Champ, Charge, Erreur, Interrupteur,
  useEnregistrement, useLecture, type LectureReglages,
} from "./communs";

interface Regle {
  id: string;
  libelle: string;
  type: "urgence" | "escalade";
  mots_cles: string[];
  actif: boolean;
}

export default function ReglesEscalade({ reglages, emailParDefaut, onEnregistre }: LectureReglages & { onEnregistre: () => void }) {
  const lecture = useLecture<{ regles: Regle[] }>("regles");
  const [nouvelle, setNouvelle] = useState(false);
  return (
    <div className="max-w-[760px] space-y-4">
      <Carte
        titre="Mots-clés"
        aide="Un message qui contient l’une de ces expressions passe à l’équipe sans interroger l’IA. Les accents et les majuscules ne comptent pas. Séparez les expressions par des virgules."
      >
        <Charge lecture={lecture}>
          {({ regles }) => (
            <div className="space-y-3">
              {regles.map((r) => (
                <EditeurRegle key={r.id} regle={r} onChange={lecture.recharger} />
              ))}
              {nouvelle ? (
                <EditeurRegle
                  regle={null}
                  onAnnuler={() => setNouvelle(false)}
                  onChange={() => {
                    setNouvelle(false);
                    lecture.recharger();
                  }}
                />
              ) : (
                <Bouton onClick={() => setNouvelle(true)}>Ajouter une règle</Bouton>
              )}
            </div>
          )}
        </Charge>
      </Carte>
      <Relais reglages={reglages} emailParDefaut={emailParDefaut} onEnregistre={onEnregistre} />
    </div>
  );
}

function EditeurRegle({
  regle,
  onChange,
  onAnnuler,
}: {
  regle: Regle | null;
  onChange: () => void;
  onAnnuler?: () => void;
}) {
  const [libelle, setLibelle] = useState(regle?.libelle ?? "");
  const [mots, setMots] = useState(regle?.mots_cles.join(", ") ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState(false);
  const [occupe, setOccupe] = useState(false);

  const envoyer = async (methode: "POST" | "PATCH" | "DELETE", corps: Record<string, unknown>) => {
    setOccupe(true);
    setErreur(null);
    setFait(false);
    const r = await appeler("regles", methode, corps);
    setOccupe(false);
    if (r.erreur) return setErreur(r.erreur);
    setFait(true);
    onChange();
  };
  const saisie = (actif: boolean) => ({ id: regle?.id, libelle, mots_cles: mots.split(/[,\n]/), actif });
  const nom = regle?.libelle ?? "Nouvelle règle";

  return (
    <div className={`space-y-2.5 rounded-xl border p-3 ${regle?.type === "urgence" ? "border-red-line bg-red-soft" : "border-line"}`}>
      <div className="flex items-center gap-3">
        <input
          value={libelle}
          maxLength={60}
          placeholder="Nom de la règle"
          aria-label={`Nom : ${nom}`}
          onChange={(e) => setLibelle(e.target.value)}
          className={`${CHAMP} font-bold`}
        />
        {regle?.type === "urgence" ? (
          <span className="whitespace-nowrap text-[12px] font-bold text-red">Toujours active</span>
        ) : (
          regle && (
            <Interrupteur
              actif={regle.actif}
              libelle={`Activer : ${nom}`}
              disabled={occupe}
              onChange={(actif) => void envoyer("PATCH", saisie(actif))}
            />
          )
        )}
      </div>
      <textarea
        rows={3}
        value={mots}
        placeholder="remboursement, payé deux fois"
        aria-label={`Mots-clés : ${nom}`}
        onChange={(e) => setMots(e.target.value)}
        className={CHAMP}
      />
      <Erreur texte={erreur} />
      <div className="flex flex-wrap items-center gap-2">
        <Bouton
          style="principal"
          disabled={occupe}
          onClick={() => void envoyer(regle ? "PATCH" : "POST", saisie(regle?.actif ?? true))}
        >
          {regle ? "Enregistrer" : "Créer la règle"}
        </Bouton>
        {onAnnuler && <Bouton onClick={onAnnuler}>Annuler</Bouton>}
        {regle && regle.type !== "urgence" && (
          <Bouton
            style="danger"
            disabled={occupe}
            onClick={() => {
              if (window.confirm(`Supprimer la règle « ${regle.libelle} » ?`)) void envoyer("DELETE", { id: regle.id });
            }}
          >
            Supprimer
          </Bouton>
        )}
        <span role="status" className="text-[12.5px] font-semibold text-green">{fait ? "✓ Enregistré" : ""}</span>
      </div>
    </div>
  );
}

/** Lundi d'abord ; les clés sont celles de `Date.getDay()`. */
const JOURS = [1, 2, 3, 4, 5, 6, 0];

function Relais({ reglages, emailParDefaut, onEnregistre }: Omit<LectureReglages, "cleIa"> & { onEnregistre: () => void }) {
  const [r, setR] = useState(() => ({
    horaires: reglages.horaires,
    email_escalade: reglages.email_escalade ?? "",
    temps_attente: reglages.temps_attente,
    message_escalade: reglages.message_escalade,
    message_hors_ligne: reglages.message_hors_ligne,
    message_urgence: reglages.message_urgence,
  }));
  const etat = useEnregistrement();
  const plage = (jour: number, valeur: { debut: string; fin: string } | null) => {
    const horaires = { ...r.horaires };
    if (valeur) horaires[jour] = valeur;
    else delete horaires[jour];
    setR({ ...r, horaires });
  };
  const texte = (cle: "message_escalade" | "message_hors_ligne" | "message_urgence", libelle: string, aide: string) => (
    <Champ libelle={libelle} aide={aide}>
      <textarea
        rows={3}
        value={r[cle]}
        maxLength={TEXTES_REGLAGES[cle].max}
        onChange={(e) => setR({ ...r, [cle]: e.target.value })}
        className={CHAMP}
      />
    </Champ>
  );
  return (
    <>
      <Carte titre="Horaires de l’équipe" aide="Heure de Conakry. En dehors, le visiteur voit le message d’absence ; l’IA, elle, répond à toute heure.">
        <div className="space-y-2">
          {JOURS.map((j) => {
            const h = r.horaires[j];
            const nom = JOURS_LONGS[j];
            return (
              <div key={j} className="flex min-h-[44px] flex-wrap items-center gap-3">
                <Interrupteur
                  actif={Boolean(h)}
                  libelle={`Ouvert : ${nom}`}
                  onChange={(o) => plage(j, o ? { debut: "08:00", fin: "18:00" } : null)}
                />
                <span className="w-[80px] text-[13.5px] font-semibold capitalize">{nom}</span>
                {h ? (
                  <span className="flex items-center gap-2 text-[13px] text-muted">
                    <input type="time" value={h.debut} aria-label={`${nom}, ouverture`} onChange={(e) => plage(j, { ...h, debut: e.target.value })} className={`${CHAMP} w-auto`} />
                    à
                    <input type="time" value={h.fin} aria-label={`${nom}, fermeture`} onChange={(e) => plage(j, { ...h, fin: e.target.value })} className={`${CHAMP} w-auto`} />
                  </span>
                ) : (
                  <span className="text-[13px] text-muted">Fermé</span>
                )}
              </div>
            );
          })}
        </div>
      </Carte>
      <Carte titre="Alertes et messages">
        <Champ
          libelle="Adresse d’alerte"
          aide={emailParDefaut ? `Vide : l’adresse des demandes conseiller (${emailParDefaut}).` : "Vide : l’adresse des demandes conseiller."}
        >
          <input type="email" value={r.email_escalade} onChange={(e) => setR({ ...r, email_escalade: e.target.value })} className={CHAMP} />
        </Champ>
        <Champ libelle="Temps d’attente affiché" aide="Visible dans l’en-tête du chat pendant vos horaires.">
          <input
            value={r.temps_attente}
            maxLength={TEXTES_REGLAGES.temps_attente.max}
            onChange={(e) => setR({ ...r, temps_attente: e.target.value })}
            className={CHAMP}
          />
        </Champ>
        {texte("message_escalade", "Message de transmission", "Envoyé quand la conversation passe à l’équipe pendant les horaires.")}
        {texte("message_hors_ligne", "Message d’absence", "Envoyé à la place, en dehors des horaires.")}
        {texte("message_urgence", "Message d’urgence", "Affiché dès qu’un mot-clé d’urgence apparaît, à toute heure.")}
        <BarreEnregistrer etat={etat} onClick={async () => (await etat.enregistrer(r)) && onEnregistre()} />
      </Carte>
    </>
  );
}
