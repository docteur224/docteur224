"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnnulerRdv, StatutRdv } from "@/components/patient/communs";
import DeplacerRdv from "@/components/patient/DeplacerRdv";
import MonAvis from "@/components/patient/MonAvis";
import PatientShell from "@/components/patient/PatientShell";
import {
  Attente, Bouton, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Message,
} from "@/components/vitalis/base";
import { Fenetre, BoutonFermer } from "@/components/vitalis/fenetres";
import {
  ArrowLeft, CalendarCheck, CalendarPlus, CalendarX, ExternalLink, House, Phone, RefreshCw,
} from "@/components/vitalis/icones";
import { capitaliser, formatDateLongue, maintenantConakry } from "@/lib/dates";
import { formatGNF } from "@/lib/format";
import { useRendezVous, type DetailRendezVous } from "@/lib/patient";
import {
  construireICS, DUREE_CONSULTATION_MINUTES, formatTelephone, lienCarte, numeroComposable, telechargerICS,
} from "@/lib/rdv-utils";
import { estRdvAVenir, patientPeutGerer } from "@/lib/statuts-rdv";

/** Détail d'un rendez-vous : quand, avec qui, pour qui, où, combien, puis les actions. */
export default function DetailRdv() {
  const { id } = useParams<{ id: string }>();
  const { rdv, chargement, erreur, recharger } = useRendezVous(id);

  return (
    <PatientShell>
      <Link href="/mes-rendez-vous" className="vt-retour"><ArrowLeft taille={20} />Mes rendez-vous</Link>
      {rdv ? (
        <Detail rdv={rdv} perime={erreur} recharger={recharger} />
      ) : (
        <>
          <h1 className="vt-cache">Rendez-vous</h1>
          <Carte corps={false}>
            {chargement ? (
              [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={56} /></div>)
            ) : erreur ? (
              <EtatErreur titre="Ce rendez-vous n’a pas pu être chargé" reessayer={recharger} />
            ) : (
              <EtatVide
                icone={CalendarX} titre="Rendez-vous introuvable"
                action={<BoutonLien niveau="principal" href="/mes-rendez-vous">Voir mes rendez-vous</BoutonLien>}
              >
                Ce rendez-vous n’existe plus ou ne fait pas partie de vos rendez-vous.
              </EtatVide>
            )}
          </Carte>
        </>
      )}
    </PatientShell>
  );
}

/** Pourquoi il n'y a plus rien à modifier. */
function raisonFigee(statut: string): string {
  if (statut === "annule") return "Ce rendez-vous a été annulé.";
  if (statut === "expiree") {
    return "Cette demande n’a pas été confirmée à temps par le cabinet. Vous pouvez en reprendre une depuis la recherche.";
  }
  if (statut === "present") return "Le cabinet a enregistré votre arrivée.";
  if (statut === "appele") return "Le cabinet vous appelle.";
  if (statut === "en_consultation") return "Votre consultation est en cours.";
  return "Ce rendez-vous est passé. Réservez-en un nouveau depuis la recherche.";
}

function Detail({ rdv, perime, recharger }: { rdv: DetailRendezVous; perime: boolean; recharger: () => void }) {
  const [fenetre, setFenetre] = useState<"annuler" | "modifier" | "delai-annuler" | "delai-modifier" | null>(null);
  // Retour visible après le téléchargement du fichier agenda (revient à l'état normal après 4 s).
  const [agendaFait, setAgendaFait] = useState(false);
  const minuteurAgenda = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (minuteurAgenda.current) clearTimeout(minuteurAgenda.current); }, []);
  const modifiable = estRdvAVenir(rdv, maintenantConakry());
  // Une visite à domicile a lieu à l'adresse donnée par le patient.
  const aDomicile = rdv.lieu === "domicile";
  const adresse = aDomicile ? rdv.adresseDomicile : [rdv.adresse, rdv.quartier, rdv.ville].filter(Boolean).join(", ");
  const carte = lienCarte(rdv);

  /** À moins d'une heure, la base refuse : on oriente vers le cabinet. */
  const agir = (action: "annuler" | "modifier") => {
    if (!patientPeutGerer(rdv, maintenantConakry())) setFenetre(`delai-${action}`);
    else setFenetre(action);
  };

  // Sans le motif : une donnée de santé n'a pas à partir dans l'agenda du téléphone.
  const versAgenda = () =>
    telechargerICS(
      `rdv-docteur224-${rdv.date}.ics`,
      construireICS({
        id: rdv.id,
        date: rdv.date,
        heure: rdv.heure,
        titre: `Consultation — ${rdv.medecinNom}`,
        lieu: aDomicile ? `À domicile — ${adresse}` : [rdv.etablissementNom, adresse].filter(Boolean).join(", "),
        description: [
          `${rdv.specialite} · ${rdv.medecinNom}`,
          `Patient : ${rdv.pourQui}`,
          rdv.telephone ? `Téléphone : ${rdv.telephone}` : "",
          "Rendez-vous pris sur Docteur 224.",
        ].filter(Boolean).join("\n"),
      }),
    );

  // Même logique ; on ajoute juste un retour visible (icône + libellé) pendant 4 s.
  const ajouterAgenda = () => {
    versAgenda();
    setAgendaFait(true);
    if (minuteurAgenda.current) clearTimeout(minuteurAgenda.current);
    minuteurAgenda.current = setTimeout(() => setAgendaFait(false), 4000);
  };

  return (
    <>
      <EnTetePage
        titre={rdv.medecinNom}
        description={[rdv.specialite, `durée estimée ${DUREE_CONSULTATION_MINUTES} min`].filter(Boolean).join(" · ")}
      >
        <StatutRdv rdv={rdv} />
      </EnTetePage>
      {perime && (
        <Message ton="attente" action={<Bouton onClick={recharger}>Réessayer</Bouton>}>
          Ce rendez-vous n’a pas pu être mis à jour : il a pu changer depuis.
        </Message>
      )}

      <div className="vt-colonnes">
        <div className="vt-pile">
          <Carte titre="Votre rendez-vous">
            <dl className="vt-fiche">
              <div><dt>Date et heure</dt><dd className="vt-fort">{capitaliser(formatDateLongue(rdv.date))} à {rdv.heure}</dd></div>
              <div><dt>Patient</dt><dd>{rdv.pourQui}</dd></div>
              {rdv.motif && <div><dt>Motif</dt><dd>{rdv.motif}</dd></div>}
              {rdv.tarif > 0 && (
                <div>
                  <dt>Tarif de la consultation</dt>
                  <dd><b className="vt-montant">{formatGNF(rdv.tarif)}</b></dd>
                  <dd className="vt-meta">À régler sur place. La réservation en ligne est gratuite.</dd>
                </div>
              )}
            </dl>
            <BoutonLien href={`/medecin/${rdv.medecinId}`}>Voir la fiche du médecin</BoutonLien>
          </Carte>

          <Carte titre="Lieu de la consultation">
            <div className="vt-pile">
              <div>
                {aDomicile && <p className="vt-fort vt-avec-icone"><House taille={18} />Visite à domicile</p>}
                {!aDomicile && <p className="vt-fort">{rdv.etablissementNom}</p>}
                {!aDomicile && rdv.etablissementType && <p className="vt-meta">{rdv.etablissementType}</p>}
                {adresse && <p className="vt-coupable">{adresse}</p>}
              </div>
              {rdv.telephone && (
                <div>
                  <p className="vt-meta">Téléphone du lieu de consultation</p>
                  <p className="vt-fort vt-num">{formatTelephone(rdv.telephone)}</p>
                </div>
              )}
              {(rdv.telephone || carte) && (
                <div className="vt-rangee">
                  {rdv.telephone && (
                    <a className="vt-btn vt-btn-secondaire" href={`tel:${numeroComposable(rdv.telephone)}`}>
                      <Phone taille={16} trait={2} />Appeler
                    </a>
                  )}
                  {carte && (
                    <a className="vt-btn vt-btn-secondaire" href={carte} target="_blank" rel="noopener noreferrer">
                      <ExternalLink taille={16} trait={2} />{aDomicile ? "Carte du cabinet" : "Ouvrir la carte"}
                    </a>
                  )}
                </div>
              )}
            </div>
          </Carte>

          <MonAvis rdv={rdv} />
        </div>

        <aside>
          <Carte titre="Actions">
            <div className="vt-boutons">
              {!modifiable && <p>{raisonFigee(rdv.statut)}</p>}
              <Bouton icone={agendaFait ? CalendarCheck : CalendarPlus} onClick={ajouterAgenda}>
                {agendaFait ? "Fichier prêt : ouvrez-le" : "Ajouter à mon agenda"}
              </Bouton>
              {modifiable && (
                <>
                  <Bouton icone={RefreshCw} onClick={() => agir("modifier")}>Modifier le rendez-vous</Bouton>
                  <Bouton icone={CalendarX} className="vt-texte-danger" onClick={() => agir("annuler")}>
                    Annuler le rendez-vous
                  </Bouton>
                </>
              )}
            </div>
          </Carte>
        </aside>
      </div>

      {fenetre === "annuler" && <AnnulerRdv rdv={rdv} onFermer={() => setFenetre(null)} apres={recharger} />}
      {fenetre === "modifier" && <DeplacerRdv rdv={rdv} onFermer={() => setFenetre(null)} apres={recharger} />}
      {(fenetre === "delai-annuler" || fenetre === "delai-modifier") && (
        <TropTard
          verbe={fenetre === "delai-annuler" ? "annuler" : "modifier"} telephone={rdv.telephone}
          onFermer={() => setFenetre(null)}
        />
      )}
    </>
  );
}

/** Seul le cabinet peut encore libérer le créneau (garde de la base, migration 0099). */
function TropTard({ verbe, telephone, onFermer }: { verbe: "annuler" | "modifier"; telephone: string; onFermer: () => void }) {
  return (
    <Fenetre
      titre={`Trop tard pour ${verbe} en ligne`} sousTitre="À moins d’une heure du rendez-vous" onFermer={onFermer}
      pied={
        <>
          <BoutonFermer>Fermer</BoutonFermer>
          {telephone && (
            <a className="vt-btn vt-btn-principal" href={`tel:${numeroComposable(telephone)}`}>
              <Phone taille={16} trait={2} />Appeler le cabinet
            </a>
          )}
        </>
      }
    >
      <div className="vt-pile">
        <p>
          Ce rendez-vous commence dans moins d’une heure : vous ne pouvez plus le {verbe} depuis votre espace. Si vous avez un
          empêchement, <b className="vt-fort">prévenez directement le cabinet</b>. Il pourra encore libérer le créneau pour un
          autre patient.
        </p>
        {telephone ? (
          <div>
            <p className="vt-meta">Téléphone du cabinet</p>
            <p className="vt-montant">{formatTelephone(telephone)}</p>
          </div>
        ) : (
          <Message>
            Aucun numéro n’est renseigné pour ce cabinet. Retrouvez ses coordonnées sur la fiche du médecin.
          </Message>
        )}
      </div>
    </Fenetre>
  );
}
