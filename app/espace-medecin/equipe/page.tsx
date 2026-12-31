"use client";

import { useState } from "react";
import { FenetreCreation, FenetreInvitation, FenetrePermissions } from "@/components/medecin/FenetresEquipe";
import MedecinShell from "@/components/medecin/MedecinShell";
import {
  Adresse, Attente, Avatar, Bouton, BoutonIcone, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Message, Statut,
} from "@/components/vitalis/base";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Menu } from "@/components/vitalis/flottants";
import { Ban, Check, Ellipsis, Lock, Mail, Trash2, Users, UserPlus } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { NOMS_PALIERS } from "@/lib/etablissement";
import { reglerPermissions, retirerAssistante, useEquipeEnPlus, type AssistantEnPlus } from "@/lib/medecins-confies";
import { libelleProfil } from "@/lib/permissions-assistant";
import {
  majStatutAssistant, supprimerAssistant, useContextePro, useEquipe, useQuotaAssistants, type AssistantEquipe,
} from "@/lib/pro";

/*
 * Les assistant(e)s du médecin. Le nombre de places vient de la formule
 * (migration 0044), lu par la fonction que la base applique elle-même. Aucune
 * permission n'ouvre les dossiers médicaux ni les données financières.
 */
const NOMS: Record<string, string> = { standard: "Standard", premium: "Premium", ...NOMS_PALIERS };
const s = (n: number) => (n > 1 ? "s" : "");

type Ouverte = { fenetre: "permissions" | "statut" | "fermeture"; assistant: AssistantEquipe };

export default function EquipeMedecin() {
  const { medecinId, role } = useContextePro();
  const { assistants, chargement, erreur, recharger } = useEquipe(role === "medecin" ? (medecinId ?? undefined) : undefined);
  const { equipe: enPlus, recharger: relireEnPlus } = useEquipeEnPlus(role === "medecin");
  const [version, setVersion] = useState(0);
  const { quota, erreur: quotaIllisible } = useQuotaAssistants(version);
  const [creation, setCreation] = useState(false);
  const [invitation, setInvitation] = useState(false);
  const [ouverte, setOuverte] = useState<Ouverte | null>(null);
  const [partagee, setPartagee] = useState<{ fenetre: "permissions" | "retrait"; assistant: AssistantEnPlus } | null>(null);

  /** Le plafond se relit avec la liste : fermer un compte libère une place. */
  const relire = () => {
    recharger();
    relireEnPlus();
    setVersion((v) => v + 1);
  };
  const fait = (texte: string) => {
    notifier(texte);
    relire();
  };

  const formule = quota?.formule ? (NOMS[quota.formule] ?? quota.formule) : null;
  const blocage = !quota ? null
    : !formule ? "Les places d’assistant(e) sont ouvertes par votre formule : activez un abonnement pour en ouvrir une."
    : quota.complet ? `Votre formule ${formule} ouvre ${quota.places} place${s(quota.places)}. Fermez un compte, ou changez de formule.`
    : null;
  const a = ouverte?.assistant;

  return (
    <MedecinShell reserveAuMedecin>
      <EnTetePage titre="Mes assistant(e)s" description="Définissez précisément les permissions de chaque assistant(e)">
        <Bouton icone={Mail} disabled={!quota || !!blocage} onClick={() => setInvitation(true)}>Inviter une personne déjà inscrite</Bouton>
        <Bouton niveau="principal" icone={UserPlus} disabled={!quota || !!blocage} onClick={() => setCreation(true)}>
          Ajouter un(e) assistant(e)
        </Bouton>
      </EnTetePage>

      {quotaIllisible ? (
        <Message ton="danger" titre="Le nombre de places n’a pas pu être lu" action={<Bouton onClick={() => setVersion((v) => v + 1)}>Réessayer</Bouton>}>
          Un compte ne peut pas être ajouté tant qu’il n’est pas connu.
        </Message>
      ) : blocage && (
        <Message ton="attente" action={<BoutonLien href="/espace-medecin/abonnement">Voir les formules</BoutonLien>}>{blocage}</Message>
      )}

      <Carte
        titre="Comptes de l’équipe" corps={false}
        description={quota
          ? `${quota.occupees} sur ${quota.places} place${s(quota.places)} utilisée${s(quota.places)}${formule ? `, formule ${formule}` : ""}`
          : quotaIllisible ? undefined : "…"}
      >
        {erreur ? (
          <EtatErreur titre="L’équipe n’a pas pu être chargée" reessayer={relire} />
        ) : chargement ? (
          [0, 1].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={44} /></div>)
        ) : assistants.length === 0 ? (
          <EtatVide icone={Users} titre="Aucun(e) assistant(e) rattaché(e) pour le moment" />
        ) : <div className="vt-lignes">{assistants.map((x) => (
          <div key={x.id} className="vt-ligne">
            <Avatar nom={x.nomComplet} />
            <div className="vt-ligne-texte">
              <p className="vt-fort">{x.nomComplet}</p>
              <p className="vt-meta vt-coupe"><Adresse>{x.email}</Adresse></p>
              <p className="vt-meta">Permissions : {libelleProfil(x.cles)}</p>
            </div>
            <div className="vt-ligne-suite">
              {x.actif ? <Statut ton="succes">Actif</Statut> : <Statut ton="neutre" icone={Ban}>Désactivé</Statut>}
              <div className="vt-rangee">
                <Bouton aria-label={`Permissions de ${x.nomComplet}`} onClick={() => setOuverte({ fenetre: "permissions", assistant: x })}>Permissions</Bouton>
                <Menu
                  libelle={`Actions sur le compte de ${x.nomComplet}`}
                  entrees={[
                    {
                      libelle: x.actif ? "Désactiver le compte" : "Réactiver le compte", icone: x.actif ? Ban : Check,
                      action: () => setOuverte({ fenetre: "statut", assistant: x }),
                    },
                    { libelle: "Fermer le compte", icone: Trash2, danger: true, action: () => setOuverte({ fenetre: "fermeture", assistant: x }) },
                  ]}
                  declencheur={(props) => <BoutonIcone libelle={`Gérer le compte de ${x.nomComplet}`} icone={Ellipsis} {...props} />}
                />
              </div>
            </div>
          </div>
        ))}</div>}
      </Carte>

      {enPlus.length > 0 && (
        <Carte
          titre="Partagé(e)s avec un confrère" corps={false}
          description="Ces personnes aident aussi un autre médecin. Leurs permissions ici ne valent que pour vous."
        >
          <div className="vt-lignes">{enPlus.map((x) => (
            <div key={x.id} className="vt-ligne">
              <Avatar nom={x.nomComplet} />
              <div className="vt-ligne-texte">
                <p className="vt-fort">{x.nomComplet}</p>
                <p className="vt-meta vt-coupe"><Adresse>{x.email}</Adresse></p>
                <p className="vt-meta">Permissions : {libelleProfil(x.cles)}</p>
              </div>
              <div className="vt-ligne-suite">
                {x.statut === "invite" ? <Statut ton="attente">Invitation envoyée</Statut>
                  : x.actif ? <Statut ton="succes">Actif</Statut> : <Statut ton="neutre" icone={Ban}>Désactivé</Statut>}
                <div className="vt-rangee">
                  <Bouton aria-label={`Permissions de ${x.nomComplet}`} onClick={() => setPartagee({ fenetre: "permissions", assistant: x })}>Permissions</Bouton>
                  <Bouton
                    className="vt-texte-danger" aria-label={`Retirer ${x.nomComplet} de l’équipe`}
                    onClick={() => setPartagee({ fenetre: "retrait", assistant: x })}
                  >
                    Retirer
                  </Bouton>
                </div>
              </div>
            </div>
          ))}</div>
        </Carte>
      )}

      <Carte titre="Ce qu’aucun(e) assistant(e) ne peut faire">
        {[
          ["Voir les dossiers médicaux", "Données de santé, réservées au médecin"],
          ["Voir les paiements et revenus", "Données financières, réservées au médecin"],
        ].map(([titre, detail]) => (
          <div key={titre} className="vt-reglage">
            <div>
              <p className="vt-fort">{titre}</p>
              <p className="vt-meta">{detail}</p>
            </div>
            <Statut ton="danger" icone={Lock}>Interdit</Statut>
          </div>
        ))}
        <div className="vt-bloc-suivant">
          <Message ton="neutre">
            Les dossiers médicaux et les données financières ne sont jamais accessibles aux assistant(e)s, quelles que soient les
            permissions accordées. Cette barrière est appliquée par la base de données.
          </Message>
        </div>
      </Carte>

      {creation && (
        <FenetreCreation
          onFermer={() => setCreation(false)}
          onCree={(nom) => {
            setCreation(false);
            fait(`Le compte de ${nom} a été créé.`);
          }}
        />
      )}
      {invitation && (
        <FenetreInvitation
          onFermer={() => setInvitation(false)}
          onInvite={() => {
            setInvitation(false);
            fait("Invitation envoyée. La personne doit l’accepter.");
          }}
        />
      )}
      {partagee?.fenetre === "permissions" && (
        <FenetrePermissions
          assistant={partagee.assistant} enregistrer={(p) => reglerPermissions(partagee.assistant, p)} onFermer={() => setPartagee(null)}
          onFait={() => {
            setPartagee(null);
            fait(`Permissions de ${partagee.assistant.nomComplet} enregistrées.`);
          }}
        />
      )}
      {partagee?.fenetre === "retrait" && (
        <Confirmation
          destructif titre={`Retirer ${partagee.assistant.nomComplet} de votre équipe ?`} action="Retirer de l’équipe" onFermer={() => setPartagee(null)}
          onConfirmer={async () => {
            const r = await retirerAssistante(partagee.assistant.id);
            if (r.erreur !== undefined) return r.erreur;
            fait(`${partagee.assistant.nomComplet} ne fait plus partie de votre équipe.`);
          }}
        >
          Cette personne n’accède plus à votre agenda. Son compte reste ouvert pour ses autres médecins, et votre place est libérée.
        </Confirmation>
      )}
      {a && ouverte.fenetre === "permissions" && (
        <FenetrePermissions
          assistant={a} onFermer={() => setOuverte(null)}
          onFait={() => {
            setOuverte(null);
            fait(`Permissions de ${a.nomComplet} enregistrées.`);
          }}
        />
      )}
      {a && ouverte.fenetre === "statut" && (
        <Confirmation
          destructif={a.actif} icone={a.actif ? Ban : Check} titre={`${a.actif ? "Désactiver" : "Réactiver"} le compte de ${a.nomComplet} ?`}
          action={a.actif ? "Désactiver le compte" : "Réactiver le compte"} onFermer={() => setOuverte(null)}
          onConfirmer={async () => {
            const res = await majStatutAssistant(a.id, !a.actif);
            if (res.erreur) return res.erreur;
            fait(`Le compte de ${a.nomComplet} est ${a.actif ? "désactivé" : "réactivé"}.`);
          }}
        >
          {a.actif
            ? "Cette personne ne pourra plus se connecter. Un compte désactivé occupe toujours sa place ; seule la fermeture la libère pour quelqu’un d’autre."
            : "Cette personne pourra de nouveau se connecter, avec les permissions qu’elle avait."}
        </Confirmation>
      )}
      {a && ouverte.fenetre === "fermeture" && (
        <Confirmation
          destructif titre={`Fermer le compte de ${a.nomComplet} ?`} action="Fermer le compte" onFermer={() => setOuverte(null)}
          onConfirmer={async () => {
            const res = await supprimerAssistant(a.id);
            if (res.erreur) return res.erreur;
            fait(res.retiree
              ? `${a.nomComplet} ne fait plus partie de votre équipe. Son compte reste ouvert pour ses autres médecins.`
              : `Le compte de ${a.nomComplet} est fermé, sa place est libérée.`);
          }}
        >
          La fermeture est définitive : le compte est anonymisé et ne pourra plus se connecter. Les rendez-vous qu’il a pris restent à
          votre agenda. Si cette personne aide aussi un autre médecin, elle quitte seulement votre équipe : son compte reste ouvert.
        </Confirmation>
      )}
    </MedecinShell>
  );
}
