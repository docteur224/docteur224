"use client";

import { BoutonPermis } from "@/components/assistant/communs";
import type { Gestes } from "@/components/salle-attente/gestes";
import { useGlisser } from "@/components/salle-attente/glisser";
import { Bouton, BoutonIcone, Message, Statut, type Ton } from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import { Menu, type EntreeFlottante } from "@/components/vitalis/flottants";
import { ArrowRightLeft, ArrowUp, Clock, Ellipsis, GripVertical, LogOut, Megaphone, Pencil, Undo2 } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  duree, heureDe, minutesDepuis, niveauAttente, nomComplet, positionPour, rangAppel, retardArrivee, retardCabinet,
  type EtatMedecin, type MedecinSalle, type NiveauAttente, type PatientSalle,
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
  transferer: (p: PatientSalle) => void;
  absent: (m: MedecinSalle) => void;
}

export default function FileMedecin({ etat, maintenant, gestes, ouvrir, detail, onDetail, tv, origineDe, attendus }: {
  etat: EtatMedecin;
  maintenant: number;
  gestes: Gestes;
  ouvrir: OuvrirFenetre;
  /** Seul médecin affiché : le choix de l'ordre apparaît. */
  detail: boolean;
  onDetail?: () => void;
  /** Ses appels s'affichent sur la TV : « annonces », ceux qu'une voix y annonce. */
  tv?: { annonces: string[] };
  /** Le médecin d'avant le transfert, s'il est connu ici. */
  origineDe: (p: PatientSalle) => string | undefined;
  /** Ses patients pas encore arrivés. */
  attendus: number;
}) {
  const { medecin, seuils, appel, consultation, file } = etat;
  const droit = medecin.droits.statuts;
  const lieu = medecin.cabinet ? T.cabinet(medecin.cabinet) : medecin.nom;
  const parVoix = !!tv && !!appel && tv.annonces.includes(cleAppel(appel, medecin.nom));
  const retard = retardCabinet(appel ?? file[0], maintenant);

  const O = T.organiser;
  // Avant la migration 0118, la base ne sait pas dire à qui confier un patient.
  const peutConfier = medecin.droits.transferer && medecin.absence_salle !== undefined;
  const { affichee, tenu, poser, poignee } = useGlisser({
    file,
    placer: (p, vers) => gestes.placer(p, positionPour(file, p.id, vers, medecin.ordre, seuils.retard_min), vers + 1),
    ailleurs: (p, section) => {
      const autre = document.getElementById(section)?.getAttribute("aria-label");
      if (autre) notifier(O.chezUnAutre(nomComplet(p), medecin.nom), "erreur");
    },
  });
  const deplacable = droit && file.length > 1;
  const modifiee = file.some((p) => p.position_manuelle !== null);
  const appeler = (p: PatientSalle) => {
    if (medecin.absence_salle) notifier(O.medecinAbsent(medecin.nom, nomComplet(p)), "erreur");
    else void gestes.appeler(p);
  };

  const menuPresent = (p: PatientSalle): EntreeFlottante[] => [
    ...(file.indexOf(p) > 0 ? [{ libelle: O.premier, icone: ArrowUp, detail: O.premierAide, action: () => void poser(p.id, 0) }] : []),
    ...(peutConfier ? [{ libelle: O.transferer, icone: ArrowRightLeft, detail: "Vers un autre médecin", action: () => ouvrir.transferer(p) }] : []),
    { libelle: T.modifierArrivee, icone: Clock, action: () => ouvrir.arrivee(p) },
    {
      libelle: T.annulerArrivee, icone: Undo2, action: () => gestes.annulerArrivee(p),
      detail: p.sans_rendez_vous ? "Le retire de la liste du jour" : "Enregistrée par erreur",
    },
    { libelle: T.marquerParti, icone: LogOut, danger: true, detail: "Reparti sans consulter", action: () => gestes.parti(p) },
  ];

  const ligne = (p: PatientSalle, rang: number) => {
    const attente = minutesDepuis(p.arrive_a ?? maintenant, maintenant);
    const niveau = niveauAttente(attente, seuils);
    const enRetard = retardArrivee(p);
    const mentions = [
      p.medecin_origine_id && O.transfereDe(origineDe(p)),
      p.heure_initiale && p.heure_initiale !== p.heure && O.decaleDe(p.heure_initiale),
      enRetard >= seuils.retard_min && `Arrivé avec ${duree(enRetard)} de retard`,
      p.nb_appels > 0 && `Déjà appelé ${p.nb_appels} fois`,
      p.position_manuelle !== null && O.aLaMain,
    ].filter(Boolean);
    const estTenu = tenu?.id === p.id;
    // Où la ligne tenue sera posée : avant celle-ci, ou après la dernière.
    const autres = tenu ? affichee.filter((x) => x.id !== tenu.id) : [];
    const depot = !tenu || estTenu || affichee[tenu.vers]?.id === tenu.id ? "" : autres[tenu.vers] === p ? " vt-salle-avant"
      : tenu.vers === autres.length && autres.at(-1) === p ? " vt-salle-apres" : "";
    return (
      <li key={p.id} className={`vt-salle-patient${deplacable ? " vt-salle-deplacable" : ""}${estTenu ? " vt-salle-tenu" : ""}${depot}`}>
        {deplacable && (
          <button type="button" className="vt-salle-poignee" aria-label={`${O.poignee(nomComplet(p))}. ${O.position(rang + 1)}`} {...poignee(p)}>
            <GripVertical taille={18} />
          </button>
        )}
        <div className="vt-salle-qui">
          <p className="vt-fort">
            {p.ticket && <span className="vt-salle-ticket vt-num"><span className="vt-cache">Ticket </span>{p.ticket}</span>}
            {nomComplet(p)}
          </p>
          <p className="vt-meta">{p.motif || "Consultation"}</p>
          {estTenu && <p className="vt-meta vt-fort">{O.position(tenu.vers + 1)}</p>}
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
            enCours={gestes.estEnCours("salle_appeler", p)} onClick={() => appeler(p)}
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
        <div className="vt-salle-boutons">
          {peutConfier && !medecin.absent && (
            <Bouton niveau="tertiaire" petit aria-label={`${O.absent}, ${medecin.nom}`} onClick={() => ouvrir.absent(medecin)}>{O.absent}</Bouton>
          )}
          {onDetail && <Bouton niveau="tertiaire" petit aria-label={`Détail, ${medecin.nom}`} onClick={onDetail}>Détail</Bouton>}
        </div>
      </div>

      <div className="vt-salle-blocs">
        {medecin.absent && peutConfier && (medecin.absence_salle || file.length + attendus > 0) && (
          <div className="vt-salle-boutons">
            {file.length + attendus > 0 && <Bouton petit onClick={() => ouvrir.absent(medecin)}>{O.repartir}</Bouton>}
            {medecin.absence_salle && (
              <Bouton petit enCours={gestes.estEnCours("salle_declarer_retour", medecin)} onClick={() => gestes.declarerRetour(medecin)}>{O.deRetour}</Bouton>
            )}
          </div>
        )}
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
        ? <ol className="vt-salle-file" aria-label={`File de ${medecin.nom}`}>{affichee.map(ligne)}</ol>
        : <p className="vt-salle-vide vt-meta">{appel ? "Personne d’autre n’attend." : "Personne n’attend."}</p>}
      {modifiee && droit && (
        <div className="vt-salle-ordre">
          <span className="vt-meta">{O.ordreModifie}</span>
          <Bouton niveau="tertiaire" petit enCours={gestes.estEnCours("salle_retablir_ordre", medecin)} onClick={() => gestes.retablirOrdre(medecin)}>
            {O.retablir}
          </Bouton>
        </div>
      )}
    </section>
  );
}
