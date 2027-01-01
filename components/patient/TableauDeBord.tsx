"use client";

import Link from "next/link";
import { useState } from "react";
import { FenetreAvis } from "@/components/patient/Avis";
import { CarteRdv } from "@/components/patient/communs";
import { MENU_PATIENT } from "@/components/patient/menu-patient";
import PatientShell from "@/components/patient/PatientShell";
import {
  Attente, Avatar, Bouton, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Message, Statut,
} from "@/components/vitalis/base";
import {
  Ban, Calendar, CalendarCheck, ChevronRight, CircleCheck, FileText, MessageSquare, Search, Star, Stethoscope,
} from "@/components/vitalis/icones";
import { useMesAvis } from "@/lib/avis";
import { useConversationsPatient } from "@/lib/conversations";
import { formatDateCourte, ilYaJours, maintenantConakry } from "@/lib/dates";
import { jourDe, titreDocument, useMesDocuments } from "@/lib/documents";
import { useMesRendezVous, useProfilConnecte, type RendezVousPatient } from "@/lib/patient";
import { estRdvAVenir } from "@/lib/statuts-rdv";
import { libelleType } from "@/lib/types-document";

/*
 * Tableau de bord du patient : trois chiffres, les prochains rendez-vous, ce
 * qui attend une action, les soignants, les derniers documents, les raccourcis.
 */

const RDV_VISIBLES = 5;
const ACTIONS_VISIBLES = 4;
const SOIGNANTS_VISIBLES = 10;
const DOCUMENTS_VISIBLES = 4;

const RACCOURCIS = [
  { href: "/resultats", label: "Trouver un médecin", icone: Search },
  ...MENU_PATIENT.filter((l) => ["/mes-rendez-vous", "/patient/proches", "/patient/favoris", "/patient/documents"].includes(l.href)),
];

const quand = (r: RendezVousPatient) => `${r.date} ${r.heure}`;
const LignesEnAttente = () => [0, 1].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={44} /></div>);

export default function TableauDeBord() {
  const { profil } = useProfilConnecte();
  const { rdvs, chargement, erreur, recharger } = useMesRendezVous();

  const maintenant = maintenantConakry();
  const aVenir = rdvs.filter((r) => estRdvAVenir(r, maintenant)).sort((a, b) => quand(a).localeCompare(quand(b)));
  // La liste arrive de la plus récente à la plus ancienne.
  const passes = rdvs.filter((r) => !estRdvAVenir(r, maintenant));
  // Consulté : un rendez-vous honoré, pas seulement pris.
  const honores = rdvs.filter((r) => r.statut === "honore");
  const consultes = new Set(honores.map((r) => r.medecinId)).size;
  const illisible = erreur && rdvs.length === 0;
  const chiffre = (n: number) => (chargement ? <Attente largeur={40} hauteur={28} /> : illisible ? "—" : n);
  const detail = (texte: string) => (chargement ? "" : illisible ? "Lecture impossible" : texte);

  return (
    <PatientShell>
      <EnTetePage titre={profil?.prenom ? `Bonjour ${profil.prenom}` : "Bonjour"} description="Voici un aperçu de vos rendez-vous.">
        <BoutonLien niveau="principal" icone={Search} href="/resultats">Prendre rendez-vous</BoutonLien>
      </EnTetePage>

      {erreur && !illisible && (
        <Message ton="attente" action={<Bouton onClick={recharger}>Réessayer</Bouton>}>
          Vos rendez-vous n’ont pas pu être mis à jour : cette liste date de quelques instants.
        </Message>
      )}

      <nav className="vt-chiffres" aria-label="Vos rendez-vous en chiffres">
        <Link href="/mes-rendez-vous" className="vt-carte vt-chiffre">
          <span>RDV à venir</span>
          <b>{chiffre(aVenir.length)}</b>
          <Calendar />
          <span className="vt-meta">
            {detail(aVenir[0] ? `Prochain : ${formatDateCourte(aVenir[0].date)} à ${aVenir[0].heure}, ${aVenir[0].medecinNom}` : "Aucun rendez-vous à venir")}
          </span>
        </Link>
        <Link href="/mes-rendez-vous?onglet=passes" className="vt-carte vt-chiffre">
          <span>RDV passés</span>
          <b>{chiffre(passes.length)}</b>
          <CalendarCheck />
          <span className="vt-meta">
            {detail(passes[0] ? `Dernier : ${formatDateCourte(passes[0].date)}, ${passes[0].medecinNom}` : "Aucun rendez-vous passé")}
          </span>
        </Link>
        <a href="#mes-soignants" className="vt-carte vt-chiffre">
          <span>Médecins consultés</span>
          <b>{chiffre(consultes)}</b>
          <Stethoscope />
          <span className="vt-meta">
            {detail(honores.length ? `${honores.length} consultation${honores.length > 1 ? "s" : ""} honorée${honores.length > 1 ? "s" : ""}` : "Aucune consultation honorée")}
          </span>
        </a>
      </nav>

      <div className="vt-duo">
        <Carte titre="Prochains rendez-vous" corps={false}>
          {chargement ? (
            <LignesEnAttente />
          ) : illisible ? (
            <EtatErreur titre="Vos rendez-vous n’ont pas pu être chargés" reessayer={recharger} />
          ) : aVenir.length === 0 ? (
            <EtatVide icone={Calendar} titre="Aucun rendez-vous à venir">
              Trouvez un médecin et réservez en quelques instants. La réservation est gratuite.
            </EtatVide>
          ) : (
            <div className="vt-rdvs"><ul>{aVenir.slice(0, RDV_VISIBLES).map((r) => <CarteRdv key={r.id} rdv={r} compteARebours />)}</ul></div>
          )}
          <Link href="/mes-rendez-vous" className="vt-ligne vt-ligne-lien">
            <span className="vt-ligne-texte vt-fort">
              {aVenir.length > RDV_VISIBLES ? `Voir mes ${aVenir.length} rendez-vous à venir` : "Voir tous mes rendez-vous"}
            </span>
            <ChevronRight taille={20} />
          </Link>
        </Carte>
        <AFaire rdvs={rdvs} chargement={chargement} erreur={illisible} recharger={recharger} />
      </div>

      <div className="vt-duo">
        <Soignants rdvs={honores} chargement={chargement} erreur={illisible} recharger={recharger} />
        <DerniersDocuments />
      </div>

      <Carte titre="Accès rapide">
        <nav className="vt-raccourcis" aria-label="Accès rapide">
          {RACCOURCIS.map(({ href, label, icone: Pictogramme }) => (
            <Link key={href} href={href} className="vt-raccourci"><Pictogramme taille={24} />{label}</Link>
          ))}
        </nav>
      </Carte>
    </PatientShell>
  );
}

interface Rdvs {
  rdvs: RendezVousPatient[];
  chargement: boolean;
  erreur: boolean;
  recharger: () => void;
}

/** Les réponses non lues, puis les consultations à noter. */
function AFaire({ rdvs, ...lecture }: Rdvs) {
  const [essai, setEssai] = useState(0);
  const messagerie = useConversationsPatient(essai);
  const mesAvis = useMesAvis();
  const [tout, setTout] = useState(false);
  const [aNoter, setANoter] = useState<RendezVousPatient | null>(null);

  const chargement = lecture.chargement || messagerie.chargement || mesAvis.chargement;
  const erreur = lecture.erreur || messagerie.erreur || mesAvis.erreur;
  const messages = messagerie.conversations.filter((c) => c.nonLus > 0).sort((a, b) => b.dernierLe.localeCompare(a.dernierLe));
  const notes = new Set(mesAvis.avis.map((a) => a.rendezVousId));
  // La base n'accepte que les consultations du titulaire, jamais celles d'un proche.
  const consultations = rdvs.filter((r) => r.statut === "honore" && !r.procheId && !notes.has(r.id));

  const actions = [
    ...messages.map((c) => (
      <Link key={c.medecinId} href={`/patient/messages?medecin=${c.medecinId}`} className="vt-ligne vt-ligne-lien">
        <MessageSquare />
        <span className="vt-ligne-texte">
          <span className="vt-fort vt-bloc">Réponse de {c.medecin}</span>
          <span className="vt-meta vt-une-ligne">{c.dernierMessage}</span>
        </span>
        <span className="vt-compteur">{c.nonLus}<span className="vt-cache"> non lu{c.nonLus > 1 ? "s" : ""}</span></span>
      </Link>
    )),
    ...consultations.map((r) => (
      <button key={r.id} type="button" className="vt-ligne vt-ligne-lien" onClick={() => setANoter(r)}>
        <Star />
        <span className="vt-ligne-texte">
          <span className="vt-fort vt-bloc">Donner votre avis</span>
          <span className="vt-meta vt-bloc">Consultation avec {r.medecinNom}</span>
        </span>
        <ChevronRight taille={20} />
      </button>
    )),
  ];
  const reste = actions.length - ACTIONS_VISIBLES;

  return (
    <Carte titre="À faire" corps={false}>
      {chargement ? (
        <LignesEnAttente />
      ) : erreur ? (
        <EtatErreur
          titre="Cette liste n’a pas pu être chargée"
          reessayer={() => {
            lecture.recharger();
            mesAvis.recharger();
            setEssai((n) => n + 1);
          }}
        />
      ) : actions.length === 0 ? (
        <EtatVide icone={CircleCheck} titre="Rien à faire pour le moment">
          Les réponses des médecins et les avis à donner apparaîtront ici.
        </EtatVide>
      ) : (
        <>
          {tout ? actions : actions.slice(0, ACTIONS_VISIBLES)}
          {reste > 0 && (
            <div className="vt-ligne">
              <Bouton niveau="tertiaire" aria-expanded={tout} onClick={() => setTout((v) => !v)}>
                {tout ? "Voir moins" : `Voir plus (${reste})`}
              </Bouton>
            </div>
          )}
        </>
      )}
      {aNoter && (
        <FenetreAvis
          consultation={{ rendezVousId: aNoter.id, medecinId: aNoter.medecinId, medecinNom: aNoter.medecinNom }}
          onFermer={() => setANoter(null)} apres={mesAvis.recharger}
        />
      )}
    </Carte>
  );
}

/** Les derniers médecins qui ont reçu le titulaire lui-même. */
function Soignants({ rdvs, chargement, erreur, recharger }: Rdvs) {
  const vus = new Map<string, RendezVousPatient>();
  for (const r of rdvs) if (!r.procheId && !vus.has(r.medecinId)) vus.set(r.medecinId, r);
  const soignants = [...vus.values()].slice(0, SOIGNANTS_VISIBLES);
  return (
    <div id="mes-soignants" className="vt-ancrage">
      <Carte titre="Mes soignants" corps={false}>
        {chargement ? (
          <LignesEnAttente />
        ) : erreur ? (
          <EtatErreur titre="Vos soignants n’ont pas pu être chargés" reessayer={recharger} />
        ) : soignants.length === 0 ? (
          <EtatVide icone={Stethoscope} titre="Aucun médecin consulté pour le moment">
            Après une consultation, retrouvez ici le médecin pour reprendre rendez-vous.
          </EtatVide>
        ) : (
          soignants.map((r) => (
            <Link
              key={r.medecinId} href={`/medecin/${r.medecinId}`} className="vt-ligne vt-ligne-lien"
              aria-label={`Reprendre un rendez-vous avec ${r.medecinNom}`}
            >
              <Avatar nom={r.medecinNom.replace(/^(Dr|Pr) /, "")} photo={r.medecinPhoto} />
              <span className="vt-ligne-texte">
                <span className="vt-fort vt-bloc">{r.medecinNom}</span>
                <span className="vt-meta vt-bloc">{[r.specialite, ilYaJours(r.date)].filter(Boolean).join(" · ")}</span>
              </span>
              <ChevronRight taille={20} />
            </Link>
          ))
        )}
      </Carte>
    </div>
  );
}

function DerniersDocuments() {
  const { documents, chargement, erreur, recharger } = useMesDocuments();
  return (
    <Carte titre="Derniers documents" corps={false}>
      {chargement ? (
        <LignesEnAttente />
      ) : erreur ? (
        <EtatErreur titre="Vos documents n’ont pas pu être chargés" reessayer={recharger} />
      ) : documents.length === 0 ? (
        <EtatVide icone={FileText} titre="Aucun document pour le moment" />
      ) : (
        <>
          {documents.slice(0, DOCUMENTS_VISIBLES).map((d) => (
            <Link key={d.id} href="/patient/documents" className="vt-ligne vt-ligne-lien">
              <FileText />
              <span className="vt-ligne-texte">
                <span className="vt-fort vt-bloc">{titreDocument(d)}</span>
                <span className="vt-meta vt-bloc">
                  {[...new Set([libelleType(d.type), d.medecinNom, jourDe(d.creeLe)])].join(" · ")}
                </span>
                {d.annuleLe && <Statut ton="danger" icone={Ban}>Annulé, n’est plus valable</Statut>}
              </span>
              <ChevronRight taille={20} />
            </Link>
          ))}
          <Link href="/patient/documents" className="vt-ligne vt-ligne-lien">
            <span className="vt-ligne-texte vt-fort">Voir tous mes documents</span>
            <ChevronRight taille={20} />
          </Link>
        </>
      )}
    </Carte>
  );
}
