"use client";

import { useState } from "react";
import BarreEnregistrer from "@/components/admin/BarreEnregistrer";
import { Bouton, Carte, Message, Statut } from "@/components/vitalis/base";
import { Champ, Interrupteur, ZoneTexte } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Plus, Save, Trash2, TriangleAlert } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { TEXTES_REGLAGES } from "@/lib/chatbot/validation";
import { JOURS_LONGS } from "@/lib/dates";
import { appeler, Charge, useFormulaire, useLecture, type LectureReglages } from "./communs";

interface Regle {
  id: string;
  libelle: string;
  type: "urgence" | "escalade";
  mots_cles: string[];
  actif: boolean;
}

/** Lundi d'abord ; les clés sont celles de `Date.getDay()`. */
const JOURS = [1, 2, 3, 4, 5, 6, 0];

export default function ReglesEscalade({ reglages, emailParDefaut, onEnregistre }: LectureReglages & { onEnregistre: () => void }) {
  const f = useFormulaire(() => ({
    horaires: reglages.horaires,
    email_escalade: reglages.email_escalade ?? "",
    temps_attente: reglages.temps_attente,
    message_escalade: reglages.message_escalade,
    message_hors_ligne: reglages.message_hors_ligne,
    message_urgence: reglages.message_urgence,
  }), (v) => v, onEnregistre);
  const r = f.valeurs;
  const plage = (jour: number, valeur: { debut: string; fin: string } | null) => {
    const horaires = { ...r.horaires };
    if (valeur) horaires[jour] = valeur;
    else delete horaires[jour];
    f.changer({ horaires });
  };
  const texte = (cle: "message_escalade" | "message_hors_ligne" | "message_urgence", libelle: string, aide: string) => (
    <ZoneTexte
      libelle={libelle} aide={aide} rows={3} maxLength={TEXTES_REGLAGES[cle].max}
      value={r[cle]} onChange={(e) => f.changer({ [cle]: e.target.value })}
    />
  );

  return (
    <div className="vt-pile">
      <MotsCles />

      <Carte titre="Horaires de l’équipe" description="Heure de Conakry. En dehors, le visiteur voit le message d’absence ; l’IA, elle, répond à toute heure.">
        {JOURS.map((j) => {
          const h = r.horaires[j];
          const nom = JOURS_LONGS[j];
          return (
            <div key={j} className="vt-horaire">
              <Interrupteur libelle={`Ouvert : ${nom}`} actif={Boolean(h)} onChange={(o) => plage(j, o ? { debut: "08:00", fin: "18:00" } : null)} />
              <span className="vt-fort">{nom}</span>
              {h ? (
                <span className="vt-bornes">
                  <input type="time" className="vt-saisie" value={h.debut} aria-label={`${nom}, ouverture`} onChange={(e) => plage(j, { ...h, debut: e.target.value })} />
                  à
                  <input type="time" className="vt-saisie" value={h.fin} aria-label={`${nom}, fermeture`} onChange={(e) => plage(j, { ...h, fin: e.target.value })} />
                </span>
              ) : (
                <span className="vt-meta">Fermé</span>
              )}
            </div>
          );
        })}
      </Carte>

      <Carte titre="Alertes et messages">
        <div className="vt-pile">
          <div className="vt-grille vt-grille-large">
            <Champ
              type="email" libelle="Adresse d’alerte" value={r.email_escalade} onChange={(e) => f.changer({ email_escalade: e.target.value })}
              aide={emailParDefaut ? `Vide : l’adresse des demandes conseiller (${emailParDefaut}).` : "Vide : l’adresse des demandes conseiller."}
            />
            <Champ
              libelle="Temps d’attente affiché" aide="Visible dans l’en-tête du chat pendant vos horaires." maxLength={TEXTES_REGLAGES.temps_attente.max}
              value={r.temps_attente} onChange={(e) => f.changer({ temps_attente: e.target.value })}
            />
          </div>
          {texte("message_escalade", "Message de transmission", "Envoyé quand la conversation passe à l’équipe pendant les horaires.")}
          {texte("message_hors_ligne", "Message d’absence", "Envoyé à la place, en dehors des horaires.")}
          {texte("message_urgence", "Message d’urgence", "Affiché dès qu’un mot-clé d’urgence apparaît, à toute heure.")}
        </div>
      </Carte>
      <BarreEnregistrer formulaire={f} objet="Horaires et messages" />
    </div>
  );
}

function MotsCles() {
  const lecture = useLecture<{ regles: Regle[] }>("regles");
  const [nouvelle, setNouvelle] = useState(false);
  return (
    <Charge lecture={lecture}>
      {({ regles }) => (
        <Carte
          titre="Mots-clés"
          description="Un message qui contient l’une de ces expressions passe à l’équipe sans interroger l’IA. Les accents et les majuscules ne comptent pas. Séparez les expressions par des virgules."
          action={<Bouton icone={Plus} disabled={nouvelle} onClick={() => setNouvelle(true)}>Ajouter une règle</Bouton>}
        >
          <div className="vt-pile">
            {nouvelle && (
              <EditeurRegle
                regle={null}
                onAnnuler={() => setNouvelle(false)}
                onChange={() => {
                  setNouvelle(false);
                  lecture.recharger();
                }}
              />
            )}
            {regles.map((r) => <EditeurRegle key={r.id} regle={r} onChange={lecture.recharger} />)}
          </div>
        </Carte>
      )}
    </Charge>
  );
}

function EditeurRegle({ regle, onChange, onAnnuler }: { regle: Regle | null; onChange: () => void; onAnnuler?: () => void }) {
  const [saisi, setSaisi] = useState({ libelle: regle?.libelle ?? "", mots: regle?.mots_cles.join(", ") ?? "" });
  const [enregistre, setEnregistre] = useState(saisi);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [suppression, setSuppression] = useState(false);
  const urgence = regle?.type === "urgence";
  const nom = regle?.libelle ?? "Nouvelle règle";
  const modifie = saisi.libelle !== enregistre.libelle || saisi.mots !== enregistre.mots;

  const enregistrer = async (actif: boolean) => {
    setOccupe(true);
    setErreur(null);
    const r = await appeler("regles", regle ? "PATCH" : "POST", {
      id: regle?.id, libelle: saisi.libelle, mots_cles: saisi.mots.split(/[,\n]/), actif,
    });
    setOccupe(false);
    if (r.erreur) return setErreur(r.erreur);
    setEnregistre(saisi);
    notifier(regle ? "Règle enregistrée." : "Règle créée.");
    onChange();
  };
  const supprimer = async () => {
    const r = await appeler("regles", "DELETE", { id: regle!.id });
    if (r.erreur) return r.erreur;
    notifier("Règle supprimée.");
    onChange();
  };

  return (
    <section className={`vt-encadre${urgence ? " vt-encadre-danger" : ""}`} aria-label={nom}>
      <div className="vt-encadre-tete">
        <Champ
          libelle="Nom de la règle" value={saisi.libelle} maxLength={60} placeholder="Double paiement"
          onChange={(e) => setSaisi({ ...saisi, libelle: e.target.value })}
        />
        {urgence ? (
          <Statut ton="danger" icone={TriangleAlert}>Toujours active</Statut>
        ) : (
          regle && (
            <span className="vt-rangee">
              <span className="vt-meta" aria-hidden="true">{regle.actif ? "Active" : "Inactive"}</span>
              <Interrupteur libelle={`Règle active : ${nom}`} actif={regle.actif} disabled={occupe} onChange={(actif) => void enregistrer(actif)} />
            </span>
          )
        )}
      </div>
      <ZoneTexte
        libelle="Mots-clés" rows={3} value={saisi.mots} placeholder="remboursement, payé deux fois"
        onChange={(e) => setSaisi({ ...saisi, mots: e.target.value })}
      />
      {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      <div className="vt-rangee">
        <Bouton niveau={regle ? "secondaire" : "principal"} icone={Save} enCours={occupe} disabled={Boolean(regle) && !modifie} onClick={() => void enregistrer(regle?.actif ?? true)}>
          {regle ? "Enregistrer la règle" : "Créer la règle"}
        </Bouton>
        {onAnnuler && <Bouton niveau="tertiaire" onClick={onAnnuler}>Annuler</Bouton>}
        {regle && !urgence && <Bouton niveau="tertiaire" icone={Trash2} disabled={occupe} onClick={() => setSuppression(true)}>Supprimer</Bouton>}
      </div>
      {suppression && (
        <Confirmation
          destructif icone={Trash2} titre={`Supprimer la règle « ${nom} » ?`} action="Supprimer la règle"
          onConfirmer={supprimer} onFermer={() => setSuppression(false)}
        >
          Les messages qui contiennent ces mots-clés seront de nouveau traités par l’IA.
        </Confirmation>
      )}
    </section>
  );
}
