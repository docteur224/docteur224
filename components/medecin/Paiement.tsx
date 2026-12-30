"use client";

import { useState } from "react";
import { lisible, useVerrou } from "@/components/assistant/communs";
import type { AchatPaye } from "@/components/pro/DialoguePaiement";
import { Bouton, Message } from "@/components/vitalis/base";
import { Champ, Choix } from "@/components/vitalis/champs";
import { Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { formatGNF } from "@/lib/format";
import {
  annulerPaiement, annulerRecharge, declarerReference, declarerReferenceRecharge, demanderPaiement, demanderRecharge,
  estMobileMoney, type CodeMoyen, type MoyenPaiement, type Paiement,
} from "@/lib/paiements";
import { chiffresTelephone, formaterTelephoneGN, INDICATIF_GN, MESSAGE_TELEPHONE_GN, telephoneGuineenValide } from "@/lib/telephone";

/*
 * Régler un abonnement ou une recharge SMS : récapitulatif, moyen, instructions
 * de versement, confirmation. Mêmes étapes et mêmes appels que DialoguePaiement,
 * qui sert à l'inscription.
 *
 * Cet écran ne débite rien : le versement se fait par USSD, et seul l'admin
 * Finance le confirme. Il ne doit jamais annoncer un « paiement accepté ». Un
 * numéro de carte ne se saisit pas ici non plus, mais chez le prestataire.
 */
type Etape = "recap" | "moyen" | "instructions" | "confirme";

const DETAIL_MOYEN: Record<CodeMoyen, string> = {
  orange_money: "Versement depuis votre téléphone",
  mtn_momo: "Versement depuis votre téléphone",
  carte: "Lien de paiement sécurisé par e-mail",
};
const ETAPE: Record<Etape, string> = {
  recap: "Étape 1 sur 3, récapitulatif", moyen: "Étape 2 sur 3, moyen de paiement",
  instructions: "Étape 2 sur 3, versement", confirme: "Étape 3 sur 3, nous vérifions votre règlement",
};

export default function PaiementVitalis({ achat, moyens, reprise = null, onFermer, apres }: {
  achat: AchatPaye;
  moyens: MoyenPaiement[];
  /** Demande déjà ouverte : on rouvre directement ses instructions. */
  reprise?: Paiement | null;
  onFermer: () => void;
  apres: () => void;
}) {
  const verrou = useVerrou();
  const [etape, setEtape] = useState<Etape>(reprise ? (estMobileMoney(reprise.moyen) ? "instructions" : "confirme") : "recap");
  const [moyen, setMoyen] = useState<CodeMoyen | null>(reprise?.moyen ?? null);
  const [numero, setNumero] = useState("");
  const [referenceOperateur, setReferenceOperateur] = useState(reprise?.referenceOperateur ?? "");
  const [paiement, setPaiement] = useState<Paiement | null>(reprise);
  const [tente, setTente] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const [copie, setCopie] = useState("");
  const [abandon, setAbandon] = useState(false);

  const abonnement = achat.type === "abonnement" ? achat : null;
  const recharge = achat.type === "recharge" ? achat : null;
  const sms = `${(recharge?.segments ?? 0).toLocaleString("fr-FR")} SMS`;
  const annuel = abonnement?.periode === "annuel";
  const montant = paiement?.montantGnf
    ?? (abonnement ? (annuel ? abonnement.prix.annuel : abonnement.prix.mensuel) : (recharge?.montantGnf ?? 0));
  const compte = moyens.find((m) => m.code === moyen) ?? null;
  const mobile = !!moyen && estMobileMoney(moyen);
  // En reprise, le numéro repart de celui de la demande.
  const payeur = formaterTelephoneGN(numero || paiement?.numeroPayeur || "");
  const produit = abonnement ? <>Votre abonnement <b>{abonnement.libelle}</b> sera activé</> : <>Vos <b>{sms}</b> seront crédités</>;

  async function copier(texte: string, quoi: string) {
    try {
      await navigator.clipboard.writeText(texte);
      setCopie(quoi);
      setTimeout(() => setCopie(""), 2000);
    } catch {
      // Presse-papiers refusé : le texte reste sélectionnable à la main.
    }
  }

  /** Un envoi, son échec dit, et la suite s'il a réussi. */
  async function envoyer<T extends { erreur?: string }>(appel: () => Promise<T>, suite: (res: T) => void) {
    setEnCours(true);
    setErreur("");
    const res = await appel().catch((e: Error) => ({ erreur: e.message }) as T);
    setEnCours(false);
    if (res.erreur) setErreur(lisible(res.erreur));
    else suite(res);
  }

  /** Ouvre la demande côté serveur : c'est lui qui fixe le montant. */
  const lancer = async () => {
    if (!moyen) return;
    setTente(true);
    setErreur("");
    if (mobile && !telephoneGuineenValide(numero)) return;
    const choix = { moyen, numero: mobile ? numero : undefined };
    await envoyer(
      () => (abonnement
        ? demanderPaiement({ formule: abonnement.formule, periode: abonnement.periode, ...choix })
        : demanderRecharge({ packId: recharge!.packId, ...choix })),
      (res) => {
        if (!res.paiement) return setErreur("Demande impossible.");
        setPaiement(res.paiement);
        setEtape(mobile ? "instructions" : "confirme");
        apres();
      },
    );
  };

  /** On note l'identifiant du SMS de l'opérateur ; rien n'est confirmé ici. */
  const declarer = async () => {
    const reference = referenceOperateur.trim();
    await envoyer(
      async () => (!paiement || !reference ? {} : await (abonnement ? declarerReference : declarerReferenceRecharge)(paiement.id, reference)),
      () => {
        setEtape("confirme");
        apres();
      },
    );
  };

  const avancer = () => {
    if (etape === "recap") setEtape("moyen");
    else if (etape === "moyen") void verrou(lancer);
    else if (etape === "instructions") void verrou(declarer);
    else onFermer();
  };

  return (
    <Fenetre
      titre={etape === "confirme" ? "Demande enregistrée" : abonnement ? `Abonnement ${abonnement.libelle}` : achat.libelle}
      sousTitre={ETAPE[etape]} onFermer={onFermer} bloquee={enCours} onEnvoyer={avancer}
      pied={etape === "recap" ? (
        <Bouton niveau="principal" type="submit">Continuer · {formatGNF(montant)}</Bouton>
      ) : etape === "moyen" ? (
        <>
          <Bouton disabled={enCours} onClick={() => setEtape("recap")}>Retour</Bouton>
          <Bouton niveau="principal" type="submit" enCours={enCours} disabled={!moyen || moyens.length === 0}>
            {enCours ? "Enregistrement…" : moyen && !mobile ? "Recevoir le lien de paiement" : `Payer ${formatGNF(montant)}`}
          </Bouton>
        </>
      ) : etape === "instructions" ? (
        <>
          <Bouton disabled={enCours} onClick={onFermer}>Je paierai plus tard</Bouton>
          <Bouton niveau="principal" type="submit" enCours={enCours}>{enCours ? "Enregistrement…" : "J’ai effectué le versement"}</Bouton>
        </>
      ) : <Bouton niveau="principal" type="submit">Fermer</Bouton>}
    >
      <div className="vt-pile">
        {etape === "recap" && (
          <>
            {abonnement ? (
              <fieldset>
                <legend className="vt-legende">Périodicité</legend>
                {([
                  ["mensuel", "Mensuel", abonnement.prix.mensuel, "par mois", "Sans engagement"],
                  ["annuel", "Annuel", abonnement.prix.annuel, "par an",
                    abonnement.prix.mensuel * 12 > abonnement.prix.annuel
                      ? `Économisez ${formatGNF(abonnement.prix.mensuel * 12 - abonnement.prix.annuel)}` : null],
                ] as const).map(([valeur, libelle, somme, unite, detail]) => (
                  <div key={valeur} className="vt-reglage">
                    <div>
                      <Choix
                        type="radio" name="periodicite" checked={abonnement.periode === valeur} disabled={!abonnement.onPeriode}
                        onChange={() => abonnement.onPeriode?.(valeur)}
                      >
                        <b className="vt-fort">{libelle}</b>
                        {detail && <span className="vt-meta vt-bloc">{detail}</span>}
                      </Choix>
                    </div>
                    <p className="vt-droite"><b className="vt-fort">{formatGNF(somme)}</b><span className="vt-meta vt-bloc">{unite}</span></p>
                  </div>
                ))}
              </fieldset>
            ) : recharge && (
              <dl className="vt-recap">
                <div><dt>Recharge</dt><dd className="vt-fort">{sms}</dd></div>
                <div><dt>Prix du SMS</dt><dd>{Math.round(montant / Math.max(recharge.segments, 1))} GNF</dd></div>
              </dl>
            )}
            <dl className="vt-recap"><div><dt>Total à payer</dt><dd className="vt-fort">{formatGNF(montant)}</dd></div></dl>
            <Message>
              {abonnement
                ? <>Votre abonnement passe en <b>{abonnement.libelle}</b> dès que le règlement est confirmé par notre équipe. La prise de rendez-vous reste gratuite pour vos patients.</>
                : <>Vos <b>{sms}</b> sont crédités dès que le règlement est confirmé par notre équipe. Les crédits achetés ne se périment pas au changement de mois.</>}
            </Message>
          </>
        )}

        {etape === "moyen" && (moyens.length === 0 ? (
          <Message ton="attente">
            Aucun moyen de paiement n’est ouvert pour le moment. Notre équipe vous contactera pour le règlement.
          </Message>
        ) : (
          <>
            <fieldset>
              <legend className="vt-legende">Moyen de paiement</legend>
              {moyens.map((m) => (
                <div key={m.code} className="vt-reglage">
                  <div>
                    <Choix
                      type="radio" name="moyen" checked={moyen === m.code}
                      onChange={() => {
                        setMoyen(m.code);
                        setErreur("");
                      }}
                    >
                      <b className="vt-fort">{m.libelle}</b>
                      <span className="vt-meta vt-bloc">{DETAIL_MOYEN[m.code]}</span>
                    </Choix>
                  </div>
                </div>
              ))}
            </fieldset>
            {compte && (mobile ? (
              <Champ
                key={compte.code} libelle={`Numéro ${compte.libelle} qui effectuera le versement`} required prefixe={INDICATIF_GN}
                inputMode="numeric" autoComplete="tel-national" placeholder="6XX XX XX XX"
                aide="Il sert au rapprochement de votre versement. Aucun débit n’est déclenché depuis cet écran."
                erreur={tente && !telephoneGuineenValide(numero) ? MESSAGE_TELEPHONE_GN : null}
                value={formaterTelephoneGN(numero)} onChange={(e) => setNumero(chiffresTelephone(e.target.value))}
              />
            ) : (
              <Message>
                Nous vous envoyons un <b>lien de paiement sécurisé</b> à l’adresse e-mail de votre compte. Votre numéro de carte se
                saisit sur la page de notre prestataire, jamais sur Docteur 224.
              </Message>
            ))}
          </>
        ))}

        {etape === "instructions" && paiement && (
          <>
            <dl className="vt-recap">
              <div><dt>Montant à verser</dt><dd className="vt-fort">{formatGNF(montant)}</dd></div>
              <div>
                <dt>Référence</dt>
                <dd><Copiable valeur={paiement.reference} copie={copie === "reference"} onCopier={() => copier(paiement.reference, "reference")} /></dd>
              </div>
              {compte?.numeroMarchand && (
                <div>
                  <dt>Numéro marchand {compte.libelle}</dt>
                  <dd><Copiable valeur={compte.numeroMarchand} copie={copie === "numero"} onCopier={() => copier(compte.numeroMarchand, "numero")} /></dd>
                </div>
              )}
            </dl>
            <p className="vt-cache" role="status">{copie ? "Copié" : ""}</p>
            {!compte?.numeroMarchand ? (
              <Message ton="attente">
                Les coordonnées de versement{compte ? ` ${compte.libelle}` : ""} ne sont pas encore publiées. Votre demande est bien
                enregistrée sous la référence <b>{paiement.reference}</b> : notre équipe vous rappelle pour l’encaissement.
              </Message>
            ) : (
              <>
                <ol className="vt-puces vt-numeros">
                  <li>
                    Composez <b>{compte.codeUssd || "le code de votre opérateur"}</b>{" "}
                    {payeur ? `depuis le ${payeur}` : "depuis le téléphone titulaire du compte"}.
                  </li>
                  <li>Envoyez <b>{formatGNF(montant)}</b> au numéro marchand <b>{compte.numeroMarchand}</b>.</li>
                  <li>
                    Indiquez la référence <b>{paiement.reference}</b> en motif, puis conservez l’identifiant de transaction reçu par SMS.
                  </li>
                </ol>
                {compte.instructions && <p className="vt-meta">{compte.instructions}</p>}
              </>
            )}
            <Champ
              libelle="Identifiant de la transaction (facultatif)" placeholder="Ex. PP240815.1432.A12345" autoComplete="off"
              aide="Le renseigner accélère la vérification, mais n’est pas obligatoire : nous retrouvons votre versement avec la référence."
              value={referenceOperateur} onChange={(e) => setReferenceOperateur(e.target.value)}
            />
            <div>
              <Bouton className="vt-texte-danger" disabled={enCours} onClick={() => setAbandon(true)}>Annuler cette demande</Bouton>
            </div>
          </>
        )}

        {etape === "confirme" && paiement && (
          <>
            <Message ton="attente" titre={estMobileMoney(paiement.moyen) ? "Nous vérifions votre versement" : "Lien de paiement demandé"}>
              {estMobileMoney(paiement.moyen)
                ? <>{produit} dès que notre équipe aura rapproché le versement. Vous recevrez une notification : inutile de payer une seconde fois.</>
                : <>Nous vous envoyons le lien de paiement sécurisé à l’adresse e-mail de votre compte. {produit} après le règlement.</>}
            </Message>
            <dl className="vt-recap">
              {[
                abonnement ? ["Formule", `${abonnement.libelle} · ${annuel ? "annuel" : "mensuel"}`] : ["Recharge", sms],
                ["Montant", formatGNF(paiement.montantGnf)],
                ["Moyen", moyens.find((m) => m.code === paiement.moyen)?.libelle ?? "—"],
                ["Référence", paiement.reference],
              ].map(([cle, valeur]) => <div key={cle}><dt>{cle}</dt><dd className="vt-fort">{valeur}</dd></div>)}
            </dl>
          </>
        )}

        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>

      {abandon && paiement && (
        <Confirmation
          destructif titre={`Annuler la demande ${paiement.reference} ?`} action="Annuler la demande" annuler="Garder la demande"
          onFermer={() => setAbandon(false)}
          onConfirmer={async () => {
            const res = await (abonnement ? annulerPaiement : annulerRecharge)(paiement.id);
            if (res.erreur) return lisible(res.erreur);
            apres();
            onFermer();
          }}
        >
          Si vous avez déjà versé {formatGNF(montant)}, ne l’annulez pas : notre équipe s’en sert pour retrouver votre versement.
        </Confirmation>
      )}
    </Fenetre>
  );
}

function Copiable({ valeur, copie, onCopier }: { valeur: string; copie: boolean; onCopier: () => void }) {
  return (
    <span className="vt-copiable">
      <b className="vt-fort">{valeur}</b>
      <Bouton petit aria-label={`Copier ${valeur}`} onClick={onCopier}>{copie ? "Copié" : "Copier"}</Bouton>
    </span>
  );
}
