"use client";

import { useState } from "react";
import AnnulerRdv from "@/components/assistant/AnnulerRdv";
import AssistantShell from "@/components/assistant/AssistantShell";
import {
  AgendaRestreint, BoutonPermis, CarteRdv, StatutRdv, bornesSemaine, useAgendaAssistant, useGeste,
} from "@/components/assistant/communs";
import {
  Attente, Bouton, BoutonIcone, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Message,
} from "@/components/vitalis/base";
import { Liste, Valeur } from "@/components/vitalis/champs";
import { Armchair, Calendar, CalendarPlus, ChevronLeft, ChevronRight, House } from "@/components/vitalis/icones";
import { capitaliser, creneauPasse, depuisISO, formatDateLongue, versISO } from "@/lib/dates";
import {
  confirmerRdvMedecin, marquerAbsentRdv, qualifierRdv, reprogrammerRdv, useContextePro,
} from "@/lib/pro";
import { aLeDroit, annulerRdvConfie, deplacerRdvConfie, useAgendaConfie, type RdvConfie } from "@/lib/medecins-confies";
import type { PermissionAssistant } from "@/lib/permissions-assistant";
import { useMesMedecins } from "@/lib/salle-attente/donnees";
import { estConfirmable, estCorrigeable, estMarquablePresent, rdvPasse, statutAffiche } from "@/lib/statuts-rdv";

/*
 * Rendez-vous du médecin, jour par jour. La RLS et les fonctions de la base
 * restent seules juges des écritures : l'écran n'évite que de proposer un geste
 * qui serait refusé.
 *
 * Au service de plusieurs médecins, on choisit d'abord lequel. Le médecin
 * principal se lit comme avant ; un autre, par lib/medecins-confies.
 */

/** Jour décalé de `n`, au format ISO. */
function plus(iso: string, n: number) {
  const d = depuisISO(iso);
  d.setDate(d.getDate() + n);
  return versISO(d);
}

/** Panneau ouvert sous un rendez-vous. */
type Panneau = { id: string; genre: "decaler" | "corriger" } | null;

export default function RendezVousAssistant() {
  const { permissions, role } = useContextePro();
  const [dateISO, setDateISO] = useState(() => versISO(new Date()));
  const { acceptes } = useMesMedecins();
  const [choisi, setChoisi] = useState<string | null>(null);
  const medecin = acceptes.find((m) => (choisi ? m.id === choisi : m.principal));
  /** Un autre médecin que le principal. */
  const confie = medecin && !medecin.principal ? medecin : null;
  const lundi = plus(dateISO, -((depuisISO(dateISO).getDay() + 6) % 7));
  const agendaPrincipal = useAgendaAssistant(...bornesSemaine(dateISO));
  const agendaConfie = useAgendaConfie(confie?.id ?? null, lundi, plus(lundi, 6));
  const { creneauxJour, recharger, chargement, erreur } = confie ? agendaConfie : agendaPrincipal;
  const rdvs: RdvConfie[] = confie ? agendaConfie.rdvs : agendaPrincipal.rdvs;
  const droit = (p: PermissionAssistant) => (confie ? aLeDroit(confie, p) : permissions[p]);
  const ferme = !!confie && !droit("voirAgenda");
  // La salle d'attente laisse passer un délai avant « À qualifier » : même règle ici.
  const delai = (medecin?.salle?.retard_min ?? 0) * 60_000;
  const etatDe = (r: RdvConfie) => statutAffiche(r, new Date(Date.now() - delai));
  const [panneau, setPanneau] = useState<Panneau>(null);
  const [annulation, setAnnulation] = useState<RdvConfie | null>(null);
  const { enCours, faire } = useGeste(() => {
    setPanneau(null);
    recharger();
  });

  const aujourdhui = versISO(new Date());
  const duJour = rdvs.filter((r) => r.date === dateISO && r.statut !== "annule");
  const libres = creneauxJour(dateISO).filter((c) => c.statut === "ouvert" && !creneauPasse(dateISO, c.heure));

  const allerAu = (iso: string) => {
    setDateISO(iso);
    setPanneau(null);
  };
  const decaler = (jours: number) => allerAu(plus(dateISO, jours));
  const basculer = (id: string, genre: NonNullable<Panneau>["genre"]) =>
    setPanneau(panneau?.id === id && panneau.genre === genre ? null : { id, genre });

  /** Présent, honoré, non honoré : le constat, ou sa correction. */
  const presence = (r: RdvConfie, etat: "present" | "honore" | "absent", correction = false) =>
    faire(
      `${r.id}-${etat}`,
      () => (etat === "absent" ? marquerAbsentRdv(r.id, { correction }) : qualifierRdv(r.id, etat, correction)),
      () => ({ present: "Patient marqué présent.", honore: "Rendez-vous marqué honoré.", absent: "Rendez-vous marqué non honoré." })[etat]
    );
  const boutonPresence = (r: RdvConfie, etat: "present" | "honore" | "absent", correction = false) => (
    <BoutonPermis
      key={etat} permission="confirmerAnnuler" accorde={droit("confirmerAnnuler")} enCours={enCours === `${r.id}-${etat}`}
      className={etat === "absent" ? "vt-texte-danger" : undefined} onClick={() => presence(r, etat, correction)}
    >
      {{ present: "Présent", honore: "Honoré", absent: "Non honoré" }[etat]}
    </BoutonPermis>
  );

  const actions = (r: RdvConfie) => {
    const etat = etatDe(r);
    // Un rendez-vous déjà constaté se corrige ; il ne se déplace ni ne s'annule.
    const ouvert = r.statut === "en_attente" || r.statut === "confirme";
    return (
      <>
        {estConfirmable(r) && (
          <BoutonPermis
            permission="confirmerAnnuler" accorde={droit("confirmerAnnuler")} niveau="principal" enCours={enCours === r.id}
            onClick={() => faire(r.id, () => confirmerRdvMedecin(r.id), () => "Rendez-vous confirmé.")}
          >
            Confirmer
          </BoutonPermis>
        )}
        {estMarquablePresent(r) && boutonPresence(r, "present")}
        {(etat === "present" || etat === "a_qualifier") && boutonPresence(r, "honore")}
        {etat === "a_qualifier" && boutonPresence(r, "absent")}
        {ouvert && (
          <>
            <BoutonPermis
              permission="reprogrammer" accorde={droit("reprogrammer")} aria-expanded={panneau?.id === r.id && panneau.genre === "decaler"}
              onClick={() => basculer(r.id, "decaler")}
            >
              Décaler
            </BoutonPermis>
            <BoutonPermis permission="confirmerAnnuler" accorde={droit("confirmerAnnuler")} className="vt-texte-danger" onClick={() => setAnnulation(r)}>
              Annuler
            </BoutonPermis>
          </>
        )}
        {estCorrigeable(r) && (
          <BoutonPermis
            permission="confirmerAnnuler" accorde={droit("confirmerAnnuler")} aria-expanded={panneau?.id === r.id && panneau.genre === "corriger"}
            onClick={() => basculer(r.id, "corriger")}
          >
            Corriger
          </BoutonPermis>
        )}
      </>
    );
  };

  const contenuPanneau = (r: RdvConfie) => {
    if (panneau?.id !== r.id) return null;
    if (panneau.genre === "corriger") {
      const possibles = (["present", "honore", "absent"] as const).filter(
        (etat) => etat !== r.statut && (etat === "present" || rdvPasse(r.date, r.heure))
      );
      return (
        <div className="vt-rdv-panneau" role="group" aria-label="Corriger le constat">
          <p className="vt-legende">Corriger en :</p>
          <div className="vt-rangee">
            {possibles.map((etat) => boutonPresence(r, etat, true))}
            <Bouton niveau="tertiaire" onClick={() => setPanneau(null)}>Ne rien changer</Bouton>
          </div>
        </div>
      );
    }
    return (
      <div className="vt-rdv-panneau" role="group" aria-label="Choisir un nouvel horaire">
        <p className="vt-legende">Nouvel horaire, le même jour :</p>
        {libres.length === 0 ? (
          <p className="vt-meta">Aucun créneau libre à venir ce jour-là.</p>
        ) : (
          <div className="vt-valeurs">
            {libres.map(({ heure }) => (
              <Valeur
                key={heure} actif={false} disabled={enCours !== null}
                onClick={() => faire(`${r.id}-decaler`, () => (confie ? deplacerRdvConfie : reprogrammerRdv)(r.id, r.date, heure), () => `Rendez-vous décalé à ${heure}.`)}
              >
                {heure}
              </Valeur>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <AssistantShell>
      <EnTetePage titre="Rendez-vous" description="Confirmer, annuler ou reprogrammer, sans accès au dossier médical">
        {medecin?.salle && <BoutonLien icone={Armchair} href="/espace-assistant/salle-attente">Salle d’attente</BoutonLien>}
        {role !== null && !confie && (permissions.creerRdv ? (
          <BoutonLien niveau="principal" icone={CalendarPlus} href="/espace-assistant/nouveau-rdv">Nouveau rendez-vous</BoutonLien>
        ) : (
          <BoutonPermis permission="creerRdv">Nouveau rendez-vous</BoutonPermis>
        ))}
      </EnTetePage>
      <Message>
        Vous voyez le nom du patient et le motif pour organiser le rendez-vous. Le dossier médical reste réservé au médecin.
      </Message>
      {acceptes.length > 1 && (
        <Liste
          libelle="Médecin" value={medecin?.id ?? ""}
          aide={confie ? "Un rendez-vous se crée pour l’instant chez votre médecin principal, ou depuis la salle d’attente." : undefined}
          onChange={(e) => {
            setChoisi(e.target.value);
            setPanneau(null);
          }}
        >
          {acceptes.map((m) => <option key={m.id} value={m.id}>{m.nom}{m.principal ? " (principal)" : ""}</option>)}
        </Liste>
      )}
      {!confie && <AgendaRestreint />}
      {ferme && (
        <Message ton="attente" titre="Cet agenda ne vous est pas ouvert">
          Demandez à {confie.nom} la permission « Voir l’agenda ».
        </Message>
      )}

      {!ferme && <Carte
        titre={capitaliser(formatDateLongue(dateISO))} corps={false}
        description={<span aria-live="polite">{chargement || erreur ? "" : `${duJour.length} rendez-vous`}</span>}
        action={
          <div className="vt-rangee">
            <BoutonIcone libelle="Jour précédent" icone={ChevronLeft} onClick={() => decaler(-1)} />
            <Bouton onClick={() => allerAu(aujourdhui)}>Aujourd’hui</Bouton>
            <BoutonIcone libelle="Jour suivant" icone={ChevronRight} onClick={() => decaler(1)} />
            <label className="vt-agenda-aller">
              Aller au
              <input type="date" className="vt-saisie" value={dateISO} onChange={(e) => e.target.value && allerAu(e.target.value)} />
            </label>
          </div>
        }
      >
        {chargement ? (
          [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={56} /></div>)
        ) : erreur ? (
          <EtatErreur titre="Les rendez-vous n’ont pas pu être chargés" reessayer={recharger} />
        ) : duJour.length === 0 ? (
          <EtatVide icone={Calendar} titre={`Aucun rendez-vous ${dateISO === aujourdhui ? "aujourd’hui" : "ce jour-là"}`} />
        ) : (
          <div className="vt-rdvs">
            <ul>
              {duJour.map((r) => (
                <CarteRdv
                  key={r.id} heure={r.heure} nom={r.beneficiaire} statut={<StatutRdv rdv={r} etat={etatDe(r)} />} actions={actions(r)}
                  detail={
                    <>
                      {r.motif || "Consultation"}
                      {r.lieu === "domicile" && <span className="vt-avec-icone"><House taille={14} />À domicile</span>}
                    </>
                  }
                >
                  {contenuPanneau(r)}
                </CarteRdv>
              ))}
            </ul>
          </div>
        )}
      </Carte>}

      {annulation && <AnnulerRdv rdv={annulation} annuler={confie ? annulerRdvConfie : undefined} onFermer={() => setAnnulation(null)} apres={recharger} />}
    </AssistantShell>
  );
}
