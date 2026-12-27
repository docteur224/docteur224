"use client";

import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import AdminShell from "@/components/admin/AdminShell";
import NumeroTestTelephone from "@/components/admin/NumeroTestTelephone";
import { Attente, Bouton, Carte, EnTetePage, EtatErreur, Message, Statut } from "@/components/vitalis/base";
import { Champ, Liste, Valeur } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Ban, Check, Save, Send, TriangleAlert } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { FOURNISSEURS_PAR_CANAL } from "@/lib/messagerie/catalogue";
import { alerteCout, mesurerSms } from "@/lib/messagerie/cout";
import type { Canal } from "@/lib/messagerie/types";

/*
 * Messagerie : identifiants des opérateurs SMS, WhatsApp et e-mail.
 *
 * Les secrets ne transitent JAMAIS vers cet écran : la route ne rend que
 * « posée » ou « absente ». Un secret laissé vide à l'enregistrement conserve la
 * valeur en base, ce qui permet de changer une URL sans ressaisir un jeton.
 *
 * En mode simulé, tout le circuit tourne (canal, quota, crédits, journal), mais
 * aucun message ne quitte la plateforme et rien n'est facturé.
 */

interface ConfigPublique {
  mode: "simule" | "reel";
  canal_defaut: Canal;
  sms_fournisseur: string | null;
  sms_url: string | null;
  sms_identifiant: string | null;
  sms_expediteur: string | null;
  cout_sms_gnf: number;
  whatsapp_fournisseur: string | null;
  whatsapp_url: string | null;
  whatsapp_numero_id: string | null;
  cout_whatsapp_gnf: number;
  email_fournisseur: string | null;
  email_url: string | null;
  email_expediteur: string | null;
  cout_email_gnf: number;
  email_hote: string | null;
  email_port: number | null;
  email_identifiant: string | null;
  sms_cle_posee: boolean;
  whatsapp_jeton_pose: boolean;
  email_cle_posee: boolean;
}

const MESSAGE_TEST = "Docteur 224 : message de test de la configuration. Aucune action requise.";
const NOMS: Record<Canal, string> = { whatsapp: "WhatsApp", sms: "SMS", email: "e-mail" };

/** Appel de la route ; une coupure réseau rend un message, pas une exception. */
async function appeler<T>(options?: RequestInit): Promise<Partial<T> & { erreur?: string }> {
  try {
    const reponse = await fetch("/api/admin/messagerie", options);
    return await reponse.json();
  } catch {
    return { erreur: "Le serveur n’a pas répondu. Vérifiez votre connexion, puis réessayez." } as Partial<T> & { erreur: string };
  }
}
const envoyer = (method: "POST" | "PUT", corps: unknown): RequestInit => ({
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps),
});

export default function MessagerieAdmin() {
  const [config, setConfig] = useState<ConfigPublique | null>(null);
  const [brouillon, setBrouillon] = useState<Record<string, string>>({});
  const [chargement, setChargement] = useState(true);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [passageReel, setPassageReel] = useState(false);
  const [version, setVersion] = useState(0);
  const recharger = () => setVersion((v) => v + 1);

  useEffect(() => {
    let actif = true;
    appeler<{ config: ConfigPublique | null }>().then((r) => {
      if (!actif) return;
      if (r.config) setConfig(r.config);
      setChargement(false);
    });
    return () => {
      actif = false;
    };
  }, [version]);

  const valeur = (cle: string, defaut: string | number | null | undefined) => brouillon[cle] ?? String(defaut ?? "");
  const modifier = (cle: string, v: string) => {
    setErreur(null);
    setBrouillon((b) => ({ ...b, [cle]: v }));
  };

  /** Rend le message d'échec, ou rien si c'est fait. */
  async function enregistrer(): Promise<string | undefined> {
    setEnvoi(true);
    setErreur(null);
    const { erreur: echec } = await appeler(envoyer("POST", {
      ...brouillon,
      coutSmsGnf: Number(valeur("coutSmsGnf", config?.cout_sms_gnf)) || 0,
      coutWhatsappGnf: Number(valeur("coutWhatsappGnf", config?.cout_whatsapp_gnf)) || 0,
      coutEmailGnf: Number(valeur("coutEmailGnf", config?.cout_email_gnf)) || 0,
    }));
    setEnvoi(false);
    if (echec) return echec;
    setBrouillon({});
    notifier("Configuration enregistrée.");
    recharger();
  }

  const modifie = Object.keys(brouillon).length > 0;
  const versReel = brouillon.mode === "reel" && config?.mode !== "reel";
  const demander = () => (versReel ? setPassageReel(true) : enregistrer().then((echec) => echec && setErreur(echec)));
  const etat = modifie ? "Modifications à enregistrer" : "Aucune modification";
  const boutonEnregistrer = (
    <Bouton niveau="principal" icone={Save} enCours={envoi} disabled={!modifie} onClick={demander}>Enregistrer</Bouton>
  );

  return (
    <AdminShell permission="messagerie" refondu>
      <EnTetePage titre="Messagerie" description="SMS, WhatsApp et e-mail. Les clés ne quittent jamais le serveur.">
        {config && (
          <>
            <p className="vt-meta vt-md" aria-live="polite">{etat}</p>
            <span className="vt-md">{boutonEnregistrer}</span>
          </>
        )}
      </EnTetePage>
      <div className="vt-pile">
        {chargement ? (
          <Carte titre="Mode d’envoi"><Attente hauteur={120} /></Carte>
        ) : !config ? (
          <Carte corps={false}><EtatErreur titre="La configuration n’a pas pu être lue" reessayer={recharger} /></Carte>
        ) : (
          <>
            {config.mode === "reel" ? (
              <Message ton="attente" titre="Mode réel : les messages partent">
                Les SMS, WhatsApp et e-mails sont envoyés aux destinataires et facturés par vos opérateurs.
              </Message>
            ) : (
              <Message titre="Mode simulé : rien ne part">
                Le quota est décompté et les messages sont journalisés, mais personne ne les reçoit et rien n’est facturé.
              </Message>
            )}
            {erreur && <Message ton="danger" annonce>{erreur}</Message>}
            <Reglages config={config} valeur={valeur} modifier={modifier} brouillon={brouillon} />
            <Essai mode={config.mode} modifie={modifie} />
          </>
        )}
        <NumeroTestTelephone />
        {/* Sur téléphone, l'en-tête est loin de la saisie. */}
        {config && modifie && (
          <div className="vt-barre-enregistrer"><p>{etat}</p>{boutonEnregistrer}</div>
        )}
      </div>

      {passageReel && (
        <Confirmation
          icone={TriangleAlert} titre="Passer en mode réel ?" action="Passer en réel" onFermer={() => setPassageReel(false)}
          onConfirmer={enregistrer}
        >
          Dès l’enregistrement, chaque rappel et chaque confirmation part vers de vrais destinataires et vous est facturé.
          Les autres modifications en cours sont enregistrées en même temps.
        </Confirmation>
      )}
    </AdminShell>
  );
}

function Reglages({ config, valeur, modifier, brouillon }: {
  config: ConfigPublique;
  valeur: (cle: string, defaut: string | number | null | undefined) => string;
  modifier: (cle: string, v: string) => void;
  brouillon: Record<string, string>;
}) {
  const champ = (cle: string, defaut: string | number | null, props: ComponentProps<typeof Champ>) => (
    <Champ autoComplete="off" {...props} value={valeur(cle, defaut)} onChange={(e) => modifier(cle, e.target.value)} />
  );
  /** Toujours vide à l'affichage : la valeur en base n'est jamais relue. */
  const secret = (cle: string, libelle: string, pose: boolean, invite: string) => (
    <Champ
      libelle={libelle} type="password" autoComplete="new-password" placeholder={pose ? "Enregistré" : invite}
      aide={pose ? "Laissez vide pour conserver la valeur actuelle." : undefined}
      value={brouillon[cle] ?? ""} onChange={(e) => modifier(cle, e.target.value)}
    />
  );
  const fournisseur = (canal: Canal, cle: string, defaut: string | null) => (
    <Liste libelle="Fournisseur" value={valeur(cle, defaut)} onChange={(e) => modifier(cle, e.target.value)}>
      <option value="">Choisir…</option>
      {FOURNISSEURS_PAR_CANAL[canal].map((f) => <option key={f.valeur} value={f.valeur}>{f.label.replace(" — ", " : ")}</option>)}
    </Liste>
  );
  const mode = valeur("mode", config.mode);
  // Lu sur le brouillon : les champs changent dès que l'on déroule le menu.
  const smtp = valeur("emailFournisseur", config.email_fournisseur) === "smtp";

  return (
    <>
      <Carte titre="Mode et canal">
        <div className="vt-pile">
          <div className="vt-grille" role="group" aria-label="Mode d’envoi">
            <Valeur actif={mode !== "reel"} onClick={() => modifier("mode", "simule")}>
              Simulé<small className="vt-bloc">Rien n’est envoyé</small>
            </Valeur>
            <Valeur actif={mode === "reel"} onClick={() => modifier("mode", "reel")}>
              Réel<small className="vt-bloc">Les messages partent</small>
            </Valeur>
          </div>
          {mode === "reel" && config.mode !== "reel" && (
            <Message ton="attente">Le passage en réel est refusé tant qu’aucun canal n’est complètement configuré.</Message>
          )}
          <Liste
            libelle="Canal par défaut" value={valeur("canalDefaut", config.canal_defaut)} onChange={(e) => modifier("canalDefaut", e.target.value)}
            aide="Le SMS reste le repli quand WhatsApp échoue, et le seul canal pour un patient qui ne l’a pas. Le professionnel doit l’avoir autorisé. L’e-mail part en plus du canal téléphonique dès qu’une adresse est connue, sans le remplacer."
          >
            <option value="whatsapp">WhatsApp, le moins cher</option>
            <option value="sms">SMS</option>
            <option value="email">E-mail</option>
          </Liste>
        </div>
      </Carte>

      <Operateur titre="SMS" pose={config.sms_cle_posee} secret="Clé">
        {fournisseur("sms", "smsFournisseur", config.sms_fournisseur)}
        {champ("smsUrl", config.sms_url, { libelle: "URL de l’API", placeholder: "https://api.exemple.gn/v1/sms", inputMode: "url" })}
        {champ("smsIdentifiant", config.sms_identifiant, { libelle: "Identifiant ou compte" })}
        {secret("smsCle", "Clé secrète", config.sms_cle_posee, "Collez la clé")}
        {champ("smsExpediteur", config.sms_expediteur, {
          libelle: "Expéditeur affiché", placeholder: "DOCTEUR224",
          aide: "À déclarer chez l’opérateur avant usage : un expéditeur non enregistré est rejeté.",
        })}
        {champ("coutSmsGnf", config.cout_sms_gnf, { libelle: "Coût d’un segment", inputMode: "numeric", suffixe: "GNF" })}
      </Operateur>

      <Operateur titre="WhatsApp Business" pose={config.whatsapp_jeton_pose} secret="Jeton">
        {fournisseur("whatsapp", "whatsappFournisseur", config.whatsapp_fournisseur)}
        {champ("whatsappUrl", config.whatsapp_url, { libelle: "URL de l’API", placeholder: "https://…/messages", inputMode: "url" })}
        {champ("whatsappNumeroId", config.whatsapp_numero_id, { libelle: "Identifiant du numéro" })}
        {secret("whatsappJeton", "Jeton d’accès", config.whatsapp_jeton_pose, "Collez le jeton")}
        {champ("coutWhatsappGnf", config.cout_whatsapp_gnf, { libelle: "Coût d’un message", inputMode: "numeric", suffixe: "GNF" })}
      </Operateur>

      <Operateur
        titre="E-mail" pose={config.email_cle_posee} secret="Clé"
        description="Confirmations et rappels, en complément du canal téléphonique. La boîte mail du domaine convient pour démarrer ; au-delà de quelques centaines d’envois par jour, un service transactionnel devient nécessaire."
      >
        {fournisseur("email", "emailFournisseur", config.email_fournisseur)}
        {/* SMTP : un hôte et un compte. API : une URL et une clé. Tout afficher
            ensemble laisserait croire complète une configuration à moitié saisie. */}
        {smtp ? (
          <>
            {champ("emailHote", config.email_hote, { libelle: "Serveur SMTP", placeholder: "smtp.exemple.com" })}
            {champ("emailPort", config.email_port, {
              libelle: "Port", inputMode: "numeric", placeholder: "465",
              aide: "465 pour le TLS direct, 587 pour STARTTLS. Le chiffrement se déduit du port.",
            })}
            {champ("emailIdentifiant", config.email_identifiant, { libelle: "Identifiant", placeholder: "contact@exemple.com" })}
          </>
        ) : (
          champ("emailUrl", config.email_url, { libelle: "URL de l’API", placeholder: "https://api.exemple.com/emails", inputMode: "url" })
        )}
        {champ("emailExpediteur", config.email_expediteur, {
          libelle: "Adresse d’expédition", placeholder: "Docteur 224 <contact@exemple.com>",
          aide: smtp
            ? "L’adresse doit être celle du compte authentifié : les hébergeurs refusent d’expédier au nom d’une autre. Posez SPF, DKIM et DMARC sur le domaine, sans quoi les messages partent en indésirables."
            : "Le domaine doit être vérifié chez le fournisseur (SPF et DKIM), sans quoi les messages n’arrivent pas.",
        })}
        {secret("emailCle", smtp ? "Mot de passe de la boîte mail" : "Clé d’API", config.email_cle_posee, smtp ? "Mot de passe" : "Collez la clé")}
        {champ("coutEmailGnf", config.cout_email_gnf, { libelle: "Coût d’un e-mail", inputMode: "numeric", suffixe: "GNF" })}
      </Operateur>
    </>
  );
}

function Operateur({ titre, description, pose, secret, children }: {
  titre: string;
  description?: string;
  pose: boolean;
  secret: "Clé" | "Jeton";
  children: ReactNode;
}) {
  const accord = secret === "Clé" ? "e" : "";
  return (
    <Carte
      titre={titre} description={description}
      action={pose
        ? <Statut ton="succes" icone={Check}>{secret} enregistré{accord}</Statut>
        : <Statut ton="neutre" icone={Ban}>{secret} absent{accord}</Statut>}
    >
      <div className="vt-grille vt-grille-large">{children}</div>
    </Carte>
  );
}

interface ResultatEnvoi {
  erreur?: string;
  simule: boolean;
  segments: number;
  coutGnf: number;
}

/** La seule façon de savoir qu'une configuration fonctionne. */
function Essai({ mode, modifie }: { mode: ConfigPublique["mode"]; modifie: boolean }) {
  const [destinataire, setDestinataire] = useState("");
  const [enCours, setEnCours] = useState<Canal | null>(null);
  const [aConfirmer, setAConfirmer] = useState<Canal | null>(null);
  const [resultat, setResultat] = useState<{ ton: "succes" | "danger"; texte: string } | null>(null);
  const mesure = mesurerSms(MESSAGE_TEST);
  const alerte = alerteCout(MESSAGE_TEST);
  const reel = mode === "reel";

  async function tester(canal: Canal) {
    setEnCours(canal);
    setResultat(null);
    const { resultat: r, erreur } = await appeler<{ resultat: ResultatEnvoi }>(envoyer("PUT", { destinataire, canal }));
    setEnCours(null);
    if (erreur || !r) setResultat({ ton: "danger", texte: erreur ?? "L’essai n’a rendu aucun résultat." });
    else if (r.erreur) setResultat({ ton: "danger", texte: `Échec de l’essai en ${NOMS[canal]} : ${r.erreur}` });
    else {
      setResultat({
        ton: "succes",
        texte: `Essai ${r.simule ? "simulé, rien n’est parti" : "envoyé pour de vrai"} en ${NOMS[canal]} : ${r.segments} segment${r.segments > 1 ? "s" : ""}, ${r.coutGnf.toLocaleString("fr-FR")} GNF.`,
      });
    }
  }

  return (
    <Carte
      titre="Envoi d’essai"
      description={`Le message d’essai fait ${mesure.segments} segment${mesure.segments > 1 ? "s" : ""} en ${mesure.gsm7 ? "GSM-7" : "UCS-2"}.${alerte ? ` ${alerte}` : ""}`}
      action={reel
        ? <Statut ton="attente" icone={TriangleAlert}>Envoi réel</Statut>
        : <Statut ton="info" icone={Ban}>Envoi simulé</Statut>}
    >
      <div className="vt-pile">
        <div className="vt-champ-etroit">
          <Champ
            libelle="Destinataire de l’essai" autoComplete="off" placeholder="Numéro ou adresse e-mail"
            aide={modifie ? "L’essai utilise la configuration enregistrée, pas les modifications en cours." : "Avec l’indicatif, par exemple +224 620 00 00 00."}
            value={destinataire} onChange={(e) => setDestinataire(e.target.value)}
          />
        </div>
        <div className="vt-rangee">
          {(["whatsapp", "sms", "email"] as const).map((c) => (
            <Bouton
              key={c} icone={Send} enCours={enCours === c} disabled={!destinataire || enCours !== null}
              onClick={() => (reel ? setAConfirmer(c) : tester(c))}
            >
              Tester en {NOMS[c]}
            </Bouton>
          ))}
        </div>
        {resultat && <Message ton={resultat.ton === "succes" ? "succes" : "danger"} annonce>{resultat.texte}</Message>}
      </div>
      {aConfirmer && (
        <Confirmation
          icone={Send} titre={`Envoyer un essai réel en ${NOMS[aConfirmer]} ?`} action="Envoyer l’essai" onFermer={() => setAConfirmer(null)}
          onConfirmer={() => tester(aConfirmer)}
        >
          Le message part vraiment à <b className="vt-fort">{destinataire}</b> et peut être facturé par l’opérateur.
        </Confirmation>
      )}
    </Carte>
  );
}
