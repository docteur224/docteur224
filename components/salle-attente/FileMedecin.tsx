"use client";

import { BoutonPermis } from "@/components/assistant/communs";
import type { Gestes } from "@/components/salle-attente/gestes";
import { Bouton, BoutonIcone, Message, Statut, type Ton } from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import { Menu, type EntreeFlottante } from "@/components/vitalis/flottants";
import { Clock, Ellipsis, LogOut, Megaphone, Pencil, Undo2 } from "@/components/vitalis/icones";
import {
  duree, heureDe, minutesDepuis, niveauAttente, nomComplet, rangAppel, retardArrivee, retardCabinet,
  type EtatMedecin, type NiveauAttente, type PatientSalle,
} from "@/lib/salle-attente/regles";
import { NIVEAU, T } from "@/lib/salle-attente/textes";
import { cleAppel } from "@/lib/salle-attente/tv/etat";

/*
 * Un médecin : son appel en cours, sa consultation, puis sa file. La même
 * carte sert en colonne étroite et en pleine largeur : elle s'adapte à la place
 * qu'on lui donne (container queries, section « Salle d'attente » de vitalis.css).
 */

const TON: Record<NiveauAttente, Ton> = { normale: "succes", surveiller: "attente", longue: "danger" };
/** En dessous, un écart de quelques minutes n'est pas un retard à annoncer. */
const RETARD_AFFICHE = 15;

export interface OuvrirFenetre {
  arrivee: (p: PatientSalle) => void;
  /** Après trois appels sans réponse. */
  sansReponse: (p: PatientSalle) => void;
}

export default function FileMedecin({ etat, maintenant, gestes, ouvrir, detail, onDetail, tv }: {
  etat: EtatMedecin;
  maintenant: number;
  gestes: Gestes;
  ouvrir: OuvrirFenetre;
  /** Seul médecin affiché : le choix de l'ordre apparaît. */
  detail: boolean;
  onDetail?: () => void;
  /** Ses appels s'affichent sur la TV : « annonces », ceux qu'une voix y annonce. */
  tv?: { annonces: string[] };
}) {
  const { medecin, seuils, appel, consultation, file } = etat;
  const droit = medecin.droits.statuts;
  const lieu = medecin.cabinet ? T.cabinet(medecin.cabinet) : medecin.nom;
  const parVoix = !!tv && !!appel && tv.annonces.includes(cleAppel(appel, medecin.nom));
  const retard = retardCabinet(appel ?? file[0], maintenant);

  const menuPresent = (p: PatientSalle): EntreeFlottante[] => [
    { libelle: T.modifierArrivee, icone: Clock, action: () => ouvrir.arrivee(p) },
    {
      libelle: T.annulerArrivee, icone: Undo2, action: () => gestes.annulerArrivee(p),
      detail: p.sans_rendez_vous ? "Le retire de la liste du jour" : "Enregistrée par erreur",
    },
    { libelle: T.marquerParti, icone: LogOut, danger: true, detail: "Reparti sans consulter", action: () => gestes.parti(p) },
  ];

  const ligne = (p: PatientSalle) => {
    const attente = minutesDepuis(p.arrive_a ?? maintenant, maintenant);
    const niveau = niveauAttente(attente, seuils);
    const enRetard = retardArrivee(p);
    const mentions = [
      p.heure_initiale && p.heure_initiale !== p.heure && `Décalé, prévu à ${p.heure_initiale}`,
      enRetard >= seuils.retard_min && `Arrivé avec ${duree(enRetard)} de retard`,
      p.nb_appels > 0 && `Déjà appelé ${p.nb_appels} fois`,
    ].filter(Boolean);
    return (
      <li key={p.id} className="vt-salle-patient">
        <div className="vt-salle-qui">
          <p className="vt-fort">
            {p.ticket && <span className="vt-salle-ticket vt-num"><span className="vt-cache">Ticket </span>{p.ticket}</span>}
            {nomComplet(p)}
          </p>
          <p className="vt-meta">{p.motif || "Consultation"}</p>
          {mentions.length > 0 && <p className="vt-meta">{mentions.join(" · ")}</p>}
        </div>
        <dl className="vt-salle-heures">
          <div><dt>RDV</dt><dd className="vt-num">{p.sans_rendez_vous ? "Sans" : p.heure}</dd></div>
          <div><dt>Arrivée</dt><dd className="vt-num">{p.arrive_a ? heureDe(p.arrive_a) : "—"}</dd></div>
        </dl>
        <div className="vt-salle-attente">
          <b className="vt-num"><span className="vt-cache">Attend depuis </span>{duree(attente)}</b>
          <Statut ton={TON[niveau]}>{NIVEAU[niveau]}</Statut>
        </div>
        <div className="vt-salle-boutons">
          <BoutonPermis
            permission="confirmerAnnuler" accorde={droit} aria-label={`${T.appeler} ${nomComplet(p)}`}
            enCours={gestes.estEnCours("salle_appeler", p)} onClick={() => gestes.appeler(p)}
          >
            {T.appeler}
          </BoutonPermis>
          {droit && (
            <Menu
              libelle={`Actions pour ${nomComplet(p)}`} entrees={menuPresent(p)}
              declencheur={(props) => <BoutonIcone libelle={`Autres actions pour ${nomComplet(p)}`} icone={Ellipsis} {...props} />}
            />
          )}
        </div>
      </li>
    );
  };

  return (
    <section className="vt-carte vt-salle-medecin" id={`salle-${medecin.id}`} tabIndex={-1} aria-label={medecin.nom}>
      <div className="vt-carte-tete">
        <div>
          <h2>{medecin.nom}</h2>
          <p>{[medecin.cabinet && T.cabinet(medecin.cabinet), `${etat.enAttente} ${T.enAttente}`].filter(Boolean).join(" · ")}</p>
        </div>
        {medecin.absent && <Statut ton="neutre">{medecin.retour ? `Absent jusqu’à ${medecin.retour}` : "Absent"}</Statut>}
        {onDetail && <Bouton niveau="tertiaire" petit aria-label={`Détail, ${medecin.nom}`} onClick={onDetail}>Détail</Bouton>}
      </div>

      <div className="vt-salle-blocs">
        {appel && (
          <div className="vt-salle-appel">
            <div className="vt-salle-appel-texte">
              <p className="vt-avec-icone">
                <Megaphone taille={16} />
                {["Appel en cours", appel.ticket && `ticket ${appel.ticket}`].filter(Boolean).join(", ")}
              </p>
              <p className="vt-salle-nom">{nomComplet(appel)}</p>
              {tv && <p>{parVoix ? T.tv.envoye : T.tv.sansVoix}</p>}
              {!parVoix && <p>À annoncer : <b>{T.annonce(appel.ticket, appel.prenom, lieu)}</b></p>}
              <p>
                {rangAppel(appel.nb_appels)}{appel.appele_a && ` à ${heureDe(appel.appele_a)}`}
                {appel.arrive_a && `, attend depuis ${duree(minutesDepuis(appel.arrive_a, maintenant))}`}
              </p>
            </div>
            <div className="vt-salle-appel-boutons">
              <BoutonPermis
                permission="confirmerAnnuler" accorde={droit} niveau="principal"
                enCours={gestes.estEnCours("salle_faire_entrer", appel)} onClick={() => gestes.entrer(appel)}
              >
                {T.faireEntrer}
              </BoutonPermis>
              <BoutonPermis
                permission="confirmerAnnuler" accorde={droit}
                enCours={gestes.estEnCours("salle_appeler", appel)} onClick={() => gestes.appeler(appel)}
              >
                {T.rappeler}
              </BoutonPermis>
              <BoutonPermis
                permission="confirmerAnnuler" accorde={droit} enCours={gestes.estEnCours("salle_ne_repond_pas", appel)}
                onClick={() => (appel.nb_appels >= 3 ? ouvrir.sansReponse(appel) : gestes.neRepondPas(appel))}
              >
                {T.neRepondPas}
              </BoutonPermis>
              {droit && (
                <Bouton
                  niveau="tertiaire" enCours={gestes.estEnCours("salle_corriger", appel)} onClick={() => gestes.corriger(appel)}
                >
                  Annuler l’appel
                </Bouton>
              )}
            </div>
          </div>
        )}
        {consultation ? (
          <div className="vt-salle-consultation">
            <div className="vt-coupe">
              <p className="vt-meta">
                En consultation{consultation.entre_a && `, ${duree(minutesDepuis(consultation.entre_a, maintenant))}`}
              </p>
              <p className="vt-fort">{nomComplet(consultation)}</p>
            </div>
            <div className="vt-salle-boutons">
              <BoutonPermis
                permission="confirmerAnnuler" accorde={droit} aria-label={`Consultation terminée, ${nomComplet(consultation)}`}
                enCours={gestes.estEnCours("salle_terminer", consultation)} onClick={() => gestes.terminer(consultation)}
              >
                {T.terminee}
              </BoutonPermis>
              {droit && (
                <Menu
                  libelle={`Actions pour ${nomComplet(consultation)}`}
                  entrees={[{
                    libelle: T.corriger, icone: Pencil, detail: "Entré par erreur : revient dans la file",
                    action: () => gestes.corriger(consultation),
                  }]}
                  declencheur={(props) => <BoutonIcone libelle={`Autres actions pour ${nomComplet(consultation)}`} icone={Ellipsis} {...props} />}
                />
              )}
            </div>
          </div>
        ) : !appel && !medecin.absent && <div className="vt-salle-libre"><Statut ton="succes">Cabinet libre</Statut></div>}
        {retard >= RETARD_AFFICHE && (
          <Message ton="attente" compact>Le cabinet a {duree(retard)} de retard.</Message>
        )}
        {detail && (
          <Segments
            libelle="Ordre de la file" valeur={medecin.ordre} onChange={(o) => o !== medecin.ordre && gestes.ordre(medecin.id, o, medecin.nom)}
            options={[{ cle: "rdv", libelle: "Heure de rendez-vous" }, { cle: "arrivee", libelle: "Heure d’arrivée" }]}
          />
        )}
      </div>

      {file.length > 0
        ? <ol className="vt-salle-file" aria-label={`File de ${medecin.nom}`}>{file.map(ligne)}</ol>
        : <p className="vt-salle-vide vt-meta">{appel ? "Personne d’autre n’attend." : "Personne n’attend."}</p>}
    </section>
  );
}
