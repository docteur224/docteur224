"use client";

import { useState } from "react";
import { lisible } from "@/components/assistant/communs";
import FilConversation from "@/components/messages/FilConversation";
import { Attente, BoutonLien, Carte, EtatErreur, EtatVide, Statut, type Ton } from "@/components/vitalis/base";
import { Bell, Check, Clock, MessageSquare, Phone, Settings, X } from "@/components/vitalis/icones";
import { useConsentementRappels, useRappelsPatient, useTitulaireDuProche, type Rappel } from "@/lib/conversations";
import { formatDateCourte } from "@/lib/dates";
import { lirePatientCle } from "@/lib/pro";
import { useSaisieEnCours, type ContexteFiche } from "../contexte";

/*
 * Module « Relation patient » de la fiche (migration 0066) :
 *
 *  - MESSAGERIE avec le patient. Pour la fiche d'un proche, on correspond
 *    avec le titulaire du compte, et les messages portent le nom du proche ;
 *    une fiche créée au cabinet, sans compte, n'a personne à qui écrire ;
 *  - RAPPELS par SMS / WhatsApp : ce à quoi le patient consent, ce que vos
 *    réglages prévoient, et ce qui est parti (ou pas, et pourquoi) ;
 *  - TÉLÉCONSULTATION : annoncée, pas encore ouverte.
 */

const ETATS: Record<Rappel["etat"], [ton: Ton, libelle: string]> = {
  programme: ["info", "Prévu"],
  en_cours: ["info", "Envoi en cours"],
  envoye: ["succes", "Envoyé"],
  simule: ["attente", "Simulé (mode test)"],
  echec: ["danger", "Échec, nouvel essai"],
  abandonne: ["danger", "Non envoyé"],
  annule: ["neutre", "Annulé"],
  ignore: ["neutre", "Non envoyé"],
};

const delai = (h: number) => (h >= 24 ? `J-${h / 24}` : `H-${h}`);
const quand = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { timeZone: "Africa/Conakry", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function ModuleRelation({ ctx }: { ctx: ContexteFiche }) {
  const { type, id } = lirePatientCle(ctx.cle);
  const titulaire = useTitulaireDuProche(type === "proche" ? id : null);
  // À qui l'on écrit : le patient lui-même, ou le titulaire du compte du proche.
  const patientId = type === "compte" ? id : type === "proche" ? titulaire.patientId : null;
  const colonne = type === "compte" ? "patient_id" : type === "proche" ? "proche_id" : "patient_sans_compte_id";
  const [brouillon, setBrouillon] = useState(false);
  useSaisieEnCours(brouillon);

  return (
    <div className="vt-pile">
      {type === "sans_compte" ? (
        <Carte titre="Messagerie" corps={false}>
          <EtatVide icone={MessageSquare} titre="Pas de messagerie pour une fiche cabinet">
            Ce patient n’a pas de compte Docteur 224 : il ne peut ni lire ni recevoir de message. Appelez-le au numéro de sa fiche.
          </EtatVide>
        </Carte>
      ) : titulaire.erreur ? (
        <Carte titre="Messagerie" corps={false}>
          <EtatErreur titre="Le titulaire du compte n’a pas pu être lu" reessayer={titulaire.recharger} />
        </Carte>
      ) : !patientId || !ctx.medecinId || !ctx.dossier ? (
        <Carte titre="Messagerie"><Attente hauteur={160} /></Carte>
      ) : (
        <FilConversation
          integre cote="cabinet" patientId={patientId} medecinId={ctx.medecinId} traduire={lisible}
          interlocuteur={type === "proche" ? ctx.dossier.titulaire || "le titulaire du compte" : ctx.nomComplet}
          sousTitre={
            <p className="vt-meta">
              {type === "proche"
                ? `Messagerie. Vous correspondez avec ${ctx.dossier.titulaire || "le titulaire du compte"}, qui gère le compte de ${ctx.nomComplet}.`
                : "Messagerie. Le patient est prévenu de chaque nouveau message par une notification."}{" "}
              Pas d’urgence par message : il n’y a pas de garde.
            </p>
          }
          procheId={type === "proche" ? id : null} prochesNoms={type === "proche" ? { [id]: ctx.nomComplet } : {}}
          onActivite={() => ctx.signalerChangement("relation")} onBrouillon={setBrouillon}
        />
      )}

      <SectionRappels
        patientId={patientId} colonne={colonne} id={id} sansCompte={type === "sans_compte"} titulaireNonLu={titulaire.erreur}
      />

      <Carte titre="Téléconsultation" action={<Statut ton="attente" icone={Clock}>Bientôt disponible</Statut>}>
        <p>
          Consultations vidéo depuis l’agenda : lien sécurisé envoyé au patient, salle d’attente, compte rendu versé au
          dossier clinique. Cette section les accueillera.
        </p>
      </Carte>
    </div>
  );
}

function SectionRappels({ patientId, colonne, id, sansCompte, titulaireNonLu }: {
  patientId: string | null;
  colonne: "patient_id" | "proche_id" | "patient_sans_compte_id";
  id: string;
  sansCompte: boolean;
  /** L'erreur est déjà dite par la messagerie, avec son bouton. */
  titulaireNonLu: boolean;
}) {
  const [relances, setRelances] = useState(0);
  const { consentement: c, erreur, recharger } = useConsentementRappels(sansCompte ? null : patientId);
  const { rappels, chargement: chargementRappels, erreur: erreurRappels } = useRappelsPatient(colonne, id, relances);

  const accord = (ok: boolean, libelle: string) => (
    <Statut ton={ok ? "succes" : "neutre"} icone={ok ? Check : X}>{libelle}{!ok && " : non"}</Statut>
  );

  return (
    <Carte
      titre="Rappels de rendez-vous" description="SMS · WhatsApp"
      action={<BoutonLien icone={Settings} href="/espace-medecin/abonnement">Régler mes rappels</BoutonLien>}
    >
      <div className="vt-pile">
        {sansCompte ? (
          <p>Fiche cabinet sans compte : aucun consentement enregistré, aucun rappel ne part par SMS ni WhatsApp.</p>
        ) : erreur ? (
          <EtatErreur titre="Le consentement du patient n’a pas pu être lu" reessayer={recharger} />
        ) : titulaireNonLu ? (
          <p className="vt-meta">Consentement non lu : le titulaire du compte n’a pas pu être lu.</p>
        ) : !c ? (
          <Attente hauteur={72} />
        ) : (
          <div className="vt-pile-serree">
            <p className="vt-meta">Consentement du patient</p>
            <div className="vt-rangee">
              {accord(c.whatsapp, "WhatsApp")}
              {accord(c.sms, "SMS")}
              <Statut ton={c.telephone ? "succes" : "neutre"} icone={c.telephone ? Phone : X}>
                {c.telephone ? "Numéro renseigné" : "Aucun numéro"}
              </Statut>
            </div>
            <p>
              <span className="vt-attenue">Vos réglages : </span>
              {c.rappelsActifs
                ? `${c.delais.map(delai).join(" et ")} · WhatsApp ${c.whatsappAutorise ? "autorisé" : "désactivé"} · SMS ${
                    c.smsAutorise ? "autorisé (décompté de votre quota)" : "désactivé"}`
                : "rappels désactivés"}
            </p>
            <p className="vt-fort">
              {!c.rappelsActifs
                ? "Aucun rappel ne partira : vous les avez désactivés."
                : !c.telephone
                  ? "Aucun rappel ne partira : le patient n’a pas de numéro."
                  : c.whatsapp && c.whatsappAutorise
                    ? "Ses rappels partiront par WhatsApp."
                    : c.sms && c.smsAutorise
                      ? "Ses rappels partiront par SMS."
                      : "Aucun rappel ne partira : le patient n’a consenti à aucun des canaux que vous autorisez."}
            </p>
          </div>
        )}

        <div className="vt-pile-serree">
          <h3 className="vt-fort">Historique des envois</h3>
          {chargementRappels ? (
            <Attente hauteur={44} />
          ) : erreurRappels ? (
            <EtatErreur titre="Les envois n’ont pas pu être lus" reessayer={() => setRelances((r) => r + 1)} />
          ) : rappels.length === 0 ? (
            <EtatVide icone={Bell} titre="Aucun rappel programmé pour l’instant">
              Ils se créent avec chaque rendez-vous à venir.
            </EtatVide>
          ) : (
            <ul className="vt-lignes vt-releves vt-releves-envois">
              {rappels.map((r) => (
                <li key={r.id}>
                  <b className="vt-fort vt-num">RDV du {formatDateCourte(r.rdvDate)} · {r.rdvHeure.slice(0, 5)}</b>
                  <div className="vt-coupe">
                    <p className="vt-meta vt-num">
                      {delai(r.delaiHeures)} · {r.canal ? (r.canal === "whatsapp" ? "WhatsApp" : "SMS") : "aucun canal"} ·{" "}
                      {r.envoyeLe ? `parti le ${quand(r.envoyeLe)}` : `prévu le ${quand(r.programmePour)}`}
                    </p>
                    {r.erreur && r.etat !== "envoye" && r.etat !== "simule" && <p className="vt-meta">{r.erreur}</p>}
                  </div>
                  {/* Un échec repasse « programmé » jusqu'à trois tentatives. */}
                  <Statut ton={ETATS[r.etat][0]}>{r.etat === "programme" && r.erreur ? "Nouvel essai prévu" : ETATS[r.etat][1]}</Statut>
                </li>
              ))}
            </ul>
          )}
          {rappels.some((r) => r.etat === "simule") && (
            <p className="vt-meta">
              « Simulé » : aucun fournisseur SMS/WhatsApp n’est encore configuré. Le rappel est compté, pas envoyé.
            </p>
          )}
        </div>
      </div>
    </Carte>
  );
}
