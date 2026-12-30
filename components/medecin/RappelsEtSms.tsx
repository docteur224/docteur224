"use client";

import { useState } from "react";
import { lisible, useVerrou } from "@/components/assistant/communs";
import Paiement from "@/components/medecin/Paiement";
import {
  Attente, Bouton, Carte, EtatErreur, EtatVide, Indicateur, Indicateurs, Message, Statut,
} from "@/components/vitalis/base";
import { Interrupteur, Valeur } from "@/components/vitalis/champs";
import { Wallet } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { formatDateIntl } from "@/lib/dates";
import { formatGNF } from "@/lib/format";
import { LIBELLES_STATUT, type MoyenPaiement } from "@/lib/paiements";
import { useRappelsEtSms, type PackSms, type PreferencesRappels } from "@/lib/pro";

/*
 * Rappels aux patients et crédits SMS. Le SMS est à la charge du professionnel
 * et coûte bien plus que WhatsApp : il est coupé au départ. Une recharge n'est
 * créditée qu'après confirmation du versement par l'équipe.
 */
const DELAIS = [
  { valeur: 48, label: "J-2" }, { valeur: 24, label: "J-1" }, { valeur: 6, label: "H-6" }, { valeur: 2, label: "H-2" }, { valeur: 1, label: "H-1" },
];
const REGLAGES: [cle: "rappelsActifs" | "whatsappAutorise" | "smsAutorise", titre: string, detail: string][] = [
  ["rappelsActifs", "Envoyer des rappels", "Confirmation et rappel avant le rendez-vous"],
  ["whatsappAutorise", "Rappels par WhatsApp", "Le canal le moins cher, et le plus lu"],
  ["smsAutorise", "Rappels par SMS", "Décompté de votre quota, pour les patients sans WhatsApp"],
];
const dateCourte = (iso: string) => formatDateIntl(iso, { day: "2-digit", month: "short", year: "numeric" });

export default function RappelsEtSms({ moyens, paiementPossible }: {
  moyens: MoyenPaiement[];
  /** Faux tant que les moyens de paiement ne sont pas lus. */
  paiementPossible: boolean;
}) {
  const {
    preferences, erreurs, chargement, etat, packs, achatEnAttente, historiqueAchats, enregistrerPreferences, recharger,
  } = useRappelsEtSms();
  const verrou = useVerrou();
  const [enCours, setEnCours] = useState(false);
  /** Recharge à régler ; nul : fenêtre fermée. */
  const [aRegler, setARegler] = useState<{ pack: PackSms; reprise: boolean } | null>(null);

  const changer = (maj: Partial<PreferencesRappels>) => verrou(async () => {
    if (!preferences) return;
    setEnCours(true);
    const res = await enregistrerPreferences({ ...preferences, ...maj }).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) notifier(`Le réglage n’a pas été enregistré. ${lisible(res.erreur)}`, "erreur");
    else notifier("Préférences enregistrées.");
  });

  // Le nombre de SMS vit dans le catalogue ; un pack retarifé garde son volume.
  const packAttendu = achatEnAttente && (packs.find((p) => p.segments === achatEnAttente.segments) ?? {
    id: "", nom: achatEnAttente.formule, segments: achatEnAttente.segments, prixGnf: achatEnAttente.montantGnf,
  });

  return (
    <>
      <Carte
        titre="Rappels aux patients"
        description="Un patient prévenu se déplace. Les rappels partent d’abord par WhatsApp, bien moins cher que le SMS : vous choisissez si le SMS peut prendre le relais."
        corps={!erreurs.preferences || !!preferences}
      >
        {!preferences ? (
          erreurs.preferences ? <EtatErreur titre="Vos réglages de rappel n’ont pas pu être chargés" reessayer={recharger} /> : <Attente hauteur={220} />
        ) : (
          <>
            {REGLAGES.map(([cle, titre, detail]) => (
              <div key={cle} className="vt-reglage">
                <div>
                  <p className="vt-fort">{titre}</p>
                  <p className="vt-meta">{detail}</p>
                </div>
                <Interrupteur libelle={titre} actif={preferences[cle]} onChange={(v) => changer({ [cle]: v })} />
              </div>
            ))}
            <div className="vt-reglage vt-reglage-choix">
              <div>
                <p className="vt-fort" id="delais-rappels">Quand prévenir</p>
                <p className="vt-meta">Un à quatre rappels avant chaque rendez-vous</p>
              </div>
              <div className="vt-rangee" role="group" aria-labelledby="delais-rappels" aria-busy={enCours || undefined}>
                {DELAIS.map((d) => {
                  const choisis = preferences.delaisHeures;
                  const actif = choisis.includes(d.valeur);
                  const quand = d.valeur >= 24 ? `${d.valeur / 24} jour${d.valeur > 24 ? "s" : ""} avant` : `${d.valeur} heure${d.valeur > 1 ? "s" : ""} avant`;
                  return (
                    // Au moins un délai, au plus quatre : la base refuse le reste.
                    <Valeur
                      key={d.valeur} actif={actif} aria-label={quand} title={quand} disabled={actif ? choisis.length === 1 : choisis.length >= 4}
                      onClick={() => changer({
                        delaisHeures: (actif ? choisis.filter((x) => x !== d.valeur) : [...choisis, d.valeur]).sort((a, b) => b - a),
                      })}
                    >
                      {d.label}
                    </Valeur>
                  );
                })}
              </div>
            </div>
            {!preferences.whatsappAutorise && !preferences.smsAutorise && preferences.rappelsActifs && (
              <div className="vt-bloc-suivant">
                <Message ton="attente">Aucun canal actif : vos patients ne verront leurs rappels que dans l’application.</Message>
              </div>
            )}
          </>
        )}
      </Carte>

      <Carte titre="Crédits SMS" corps={!erreurs.sms}>
        {erreurs.sms ? <EtatErreur titre="Vos crédits SMS n’ont pas pu être chargés" reessayer={recharger} />
          : chargement ? <Attente hauteur={180} />
          : !etat ? <EtatVide icone={Wallet} titre="Disponible dès l’ouverture de votre abonnement" /> : (
          <div className="vt-pile">
            <Indicateurs serres>
              <Indicateur libelle="Quota du mois" valeur={etat.quota} />
              <Indicateur libelle="Consommés" valeur={etat.consommes} />
              <Indicateur libelle="Restants ce mois" valeur={etat.restants} />
              <Indicateur libelle="Crédits achetés" valeur={etat.credits} />
            </Indicateurs>
            <p className="vt-meta">
              {etat.whatsapp > 0 && `${etat.whatsapp.toLocaleString("fr-FR")} message${etat.whatsapp > 1 ? "s" : ""} WhatsApp ce mois-ci, hors quota. `}
              Les crédits achetés ne se périment pas au changement de mois.
            </p>
            {etat.restants + etat.credits === 0 && (
              <Message ton="danger">Quota épuisé : plus aucun SMS ne partira ce mois-ci sans recharge.</Message>
            )}
            {achatEnAttente && packAttendu && (
              <Message
                ton="attente" titre={`Recharge de ${achatEnAttente.segments.toLocaleString("fr-FR")} SMS en attente de règlement`}
                action={<Bouton disabled={!paiementPossible} onClick={() => setARegler({ pack: packAttendu, reprise: true })}>Instructions de paiement</Bouton>}
              >
                {formatGNF(achatEnAttente.montantGnf)}{achatEnAttente.reference ? `, référence ${achatEnAttente.reference}` : ""}. Les crédits
                arrivent dès que le versement est confirmé.
              </Message>
            )}
            {packs.length > 0 && (
              <div>
                <p className="vt-legende">Recharger</p>
                {packs.map((p) => (
                  <div key={p.id} className="vt-reglage">
                    <div>
                      <p className="vt-fort">{p.nom}</p>
                      <p className="vt-meta">{Math.round(p.prixGnf / p.segments)} GNF le SMS</p>
                    </div>
                    <b className="vt-num">{formatGNF(p.prixGnf)}</b>
                    <Bouton aria-label={`Acheter ${p.nom}`} disabled={!paiementPossible} onClick={() => setARegler({ pack: p, reprise: false })}>Acheter</Bouton>
                  </div>
                ))}
              </div>
            )}
            {historiqueAchats.length > 0 && (
              <div>
                <p className="vt-legende">Mes recharges</p>
                {historiqueAchats.map((a) => (
                  <div key={a.id} className="vt-reglage">
                    <div>
                      <p className="vt-fort">{a.segments.toLocaleString("fr-FR")} SMS · {formatGNF(a.montantGnf)}</p>
                      <p className="vt-meta">{[dateCourte(a.creeLe), a.reference && `réf. ${a.reference}`, a.motifRefus].filter(Boolean).join(" · ")}</p>
                    </div>
                    <Statut ton={a.statut === "confirme" ? "succes" : a.statut === "refuse" ? "danger" : "neutre"}>
                      {a.statut === "confirme" ? "Créditée" : LIBELLES_STATUT[a.statut]}
                    </Statut>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Carte>

      {aRegler && (
        <Paiement
          achat={{
            type: "recharge", packId: aRegler.pack.id, libelle: aRegler.pack.nom, segments: aRegler.pack.segments, montantGnf: aRegler.pack.prixGnf,
          }}
          moyens={moyens} reprise={aRegler.reprise ? achatEnAttente : null} onFermer={() => setARegler(null)} apres={recharger}
        />
      )}
    </>
  );
}
