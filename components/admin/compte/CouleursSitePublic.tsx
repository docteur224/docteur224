"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { ChoixCouleur, Constat, Theme } from "@/components/admin/compte/communs";
import { Attente, Bouton, Carte, EtatErreur, Message, Statut } from "@/components/vitalis/base";
import { Champ } from "@/components/vitalis/champs";
import { Clock, Search } from "@/components/vitalis/icones";
import { construireCharte, contraste, normaliserHex } from "@/lib/charte-couleurs";
import { verdictElement, verdictTexte, type Verdict } from "@/lib/lisibilite";
import {
  CHARTES_PUBLIQUES_PRETES, CHARTE_PUBLIQUE_DEFAUT, prochaineOccurrence,
} from "@/lib/chartes-publiques-pretes";
import {
  ecrireChartePublique, lireChartePublique,
} from "@/lib/charte-publique-compte";
import { estActive, type ChartePublique } from "@/lib/charte-publique";

/*
 * « Couleurs du site public » — RÉSERVÉ À L'ADMINISTRATION (permission
 * Paramètres). Distinct de « Couleurs de mon espace » : ici
 * on habille les pages PUBLIQUES, pour tout le monde, le temps d'une campagne
 * (Octobre Rose…). Passé la date de fin, le site revient de lui-même à la
 * charte Docteur 224.
 *
 * L'aperçu montre une page publique (héros, recherche, spécialités) et non le
 * tableau de bord : c'est bien le site public que ces couleurs touchent.
 */

/** yyyy-mm-dd (fuseau local) d'une date ISO, pour un <input type="date">. */
function isoVersJour(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
/** Début de journée locale -> ISO ; fin de journée locale -> ISO. */
const jourVersDebut = (j: string) => (j ? new Date(`${j}T00:00:00`).toISOString() : null);
const jourVersFin = (j: string) => (j ? new Date(`${j}T23:59:59.999`).toISOString() : null);

const pireVerdict = (vs: Verdict[]): Verdict =>
  vs.includes("illisible") ? "illisible" : vs.includes("moyen") ? "moyen" : "lisible";

type Etat = "active" | "programmee" | "terminee" | null;
/** Où en est la campagne enregistrée, à l'instant où on la (re)lit. */
function calculerEtat(c: ChartePublique | null): Etat {
  if (!c) return null;
  const now = Date.now();
  if (c.debut && now < Date.parse(c.debut)) return "programmee";
  if (estActive(c, now)) return "active";
  return "terminee";
}

export default function CouleursSitePublic() {
  const [principale, setPrincipale] = useState(CHARTE_PUBLIQUE_DEFAUT.principale);
  const [accent, setAccent] = useState(CHARTE_PUBLIQUE_DEFAUT.accent);
  // Facultative : la chaîne vide vaut « pas de troisième couleur ».
  const [secondaire, setSecondaire] = useState("");
  const [jourDebut, setJourDebut] = useState("");
  const [jourFin, setJourFin] = useState("");
  const [enregistree, setEnregistree] = useState<ChartePublique | null>(null);
  const [etat, setEtat] = useState<Etat>(null);
  const [chargement, setChargement] = useState(true);
  const [illisible, setIllisible] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);

  // Une lecture en échec se dit : montrer « aucune campagne » inviterait à
  // écraser celle qui est peut-être en cours.
  const lire = useCallback(
    () => lireChartePublique()
      .then((c) => {
        setIllisible(false);
        setEnregistree(c);
        setEtat(calculerEtat(c));
        if (!c) return;
        setPrincipale(c.principale);
        setAccent(c.accent);
        setSecondaire(c.secondaire ?? "");
        setJourDebut(isoVersJour(c.debut));
        setJourFin(isoVersJour(c.fin));
      })
      .catch(() => setIllisible(true))
      .finally(() => setChargement(false)),
    []
  );
  useEffect(() => {
    void lire();
  }, [lire]);

  // Vide = aucune troisième couleur, ce qui est un choix valable. Seule une
  // saisie commencée mais mal formée bloque.
  const secondaireHex = normaliserHex(secondaire);
  const secondaireVide = secondaire.trim() === "";
  const valideCouleurs =
    normaliserHex(principale) !== null &&
    normaliserHex(accent) !== null &&
    (secondaireVide || secondaireHex !== null);

  const { palette, controles, verdict } = useMemo(() => {
    const p = construireCharte(principale, accent, secondaireHex) as Record<string, string>;
    const c = [
      { libelle: "Titre sur le héros", v: verdictTexte(contraste(p.blue, p["sur-principale"])) },
      { libelle: "Texte des boutons", v: verdictElement(contraste(p.teal, p["sur-accent"])) },
      { libelle: "Liens d’accent (sur blanc)", v: verdictTexte(contraste(p.teal, "#ffffff")) },
    ];
    // La troisième couleur ne porte aucun texte : on ne lui demande pas un
    // contraste de lecture, seulement de se détacher du filet sur lequel elle
    // est posée — la principale. C'est le seuil des éléments d'interface.
    if (secondaireHex) {
      c.push({
        libelle: "3e couleur sur le filet de campagne",
        v: verdictElement(contraste(secondaireHex, p.blue)),
      });
    }
    return { palette: p, controles: c, verdict: pireVerdict(c.map((x) => x.v)) };
  }, [principale, accent, secondaireHex]);

  const problemes = controles.filter((x) => x.v !== "lisible");

  const datesCompletes = jourDebut !== "" && jourFin !== "";
  const finApresDebut = !datesCompletes || jourDebut <= jourFin;
  const peutEnregistrer =
    valideCouleurs && datesCompletes && finApresDebut && verdict !== "illisible" && !enCours;


  async function activer() {
    if (!peutEnregistrer) return;
    setEnCours(true);
    setMessage(null);
    const charte: ChartePublique = {
      principale: normaliserHex(principale)!,
      accent: normaliserHex(accent)!,
      secondaire: secondaireHex,
      debut: jourVersDebut(jourDebut),
      fin: jourVersFin(jourFin),
    };
    const ok = await ecrireChartePublique(charte).catch(() => false);
    setEnCours(false);
    if (!ok) {
      setMessage({ texte: "Enregistrement impossible. Vérifiez votre connexion.", erreur: true });
      return;
    }
    setEnregistree(charte);
    setEtat(calculerEtat(charte));
    setMessage({ texte: "Campagne enregistrée. Les pages publiques l’afficheront pendant la période choisie.", erreur: false });
  }

  async function reinitialiser() {
    setEnCours(true);
    setMessage(null);
    const ok = await ecrireChartePublique(null).catch(() => false);
    setEnCours(false);
    if (!ok) {
      setMessage({ texte: "Impossible de rétablir les couleurs d’origine.", erreur: true });
      return;
    }
    setEnregistree(null);
    setEtat(null);
    setPrincipale(CHARTE_PUBLIQUE_DEFAUT.principale);
    setAccent(CHARTE_PUBLIQUE_DEFAUT.accent);
    setSecondaire("");
    setJourDebut("");
    setJourFin("");
    setMessage({ texte: "Le site public est revenu aux couleurs Docteur 224.", erreur: false });
  }

  /** Toute retouche efface le message de l'enregistrement précédent. */
  const changer = (poser: (v: string) => void) => (v: string) => { poser(v); setMessage(null); };
  const description = (
    <>
      Habille uniquement les pages publiques (accueil, recherche, À propos, FAQ…) le temps d’une cause : Octobre Rose, le
      2 octobre, un Ramadan. Un filet de campagne coiffe alors chaque page publique et y montre les couleurs choisies. Les
      espaces connectés et les documents remis gardent les leurs. Passé la date de fin, le site revient aux couleurs de
      Docteur&nbsp;224.
    </>
  );

  return (
    <div id="couleurs-site-public">
      <Carte titre="Couleurs du site public" description={description} action={etat && <StatutCampagne etat={etat} />}>
        {chargement ? <Attente hauteur={320} /> : illisible ? (
          <EtatErreur titre="La campagne n’a pas pu être lue" reessayer={() => void lire()} />
        ) : (
          <div className="vt-pile">
            <div className="vt-rangee" role="group" aria-label="Campagnes proposées">
              {CHARTES_PUBLIQUES_PRETES.map((c) => (
                <Theme
                  key={c.nom} nom={c.nom} couleurs={[c.principale, c.accent, ...(c.secondaire ? [c.secondaire] : [])]}
                  actif={
                    normaliserHex(principale) === c.principale && normaliserHex(accent) === c.accent &&
                    (secondaireHex ?? null) === c.secondaire
                  }
                  onChoisir={() => {
                    setPrincipale(c.principale);
                    setAccent(c.accent);
                    setSecondaire(c.secondaire ?? "");
                    // Une cause à date fixe pose sa prochaine occurrence :
                    // personne n'a à retrouver que la journée de la santé tombe
                    // le 7 avril. Une cause mobile (Ramadan, Aïd) ne touche pas
                    // aux dates déjà saisies.
                    if (c.periode) {
                      const { debut, fin } = prochaineOccurrence(c.periode);
                      setJourDebut(debut);
                      setJourFin(fin);
                    }
                    setMessage(null);
                  }}
                />
              ))}
            </div>

            <div className="vt-grille vt-grille-large">
              <ChoixCouleur
                libelle="Couleur principale" aide="Ton foncé, fond du haut des pages et des bandeaux."
                valeur={principale} onChange={changer(setPrincipale)}
              />
              <ChoixCouleur
                libelle="Couleur d’accent" aide="Ton plus clair, pour les boutons et les liens."
                valeur={accent} onChange={changer(setAccent)}
              />
              <ChoixCouleur
                libelle="Couleur secondaire (facultative)" facultative valeur={secondaire} onChange={changer(setSecondaire)}
                aide="N’apparaît que dans le filet en haut des pages. Aucun texte ne s’y pose : une couleur vive (jaune, or, blanc) y est permise."
              />
            </div>
            <div className="vt-grille">
              <Champ libelle="Début de la campagne" type="date" value={jourDebut} onChange={(e) => changer(setJourDebut)(e.target.value)} />
              <Champ
                libelle="Fin de la campagne" type="date" value={jourFin} min={jourDebut || undefined}
                erreur={finApresDebut ? undefined : "La date de fin précède la date de début."}
                onChange={(e) => changer(setJourFin)(e.target.value)}
              />
            </div>

            <div>
              <p className="vt-legende">Aperçu d’une page publique</p>
              <ApercuSite palette={palette} secondaire={secondaireHex} />
            </div>

            <Constat
              verdict={verdict} problemes={problemes.map((p) => ({ libelle: p.libelle, verdict: p.v }))}
              tousLisibles={secondaireHex ? "Tout reste lisible, et le filet montre les trois couleurs." : "Tout reste lisible sur les pages publiques."}
            />
            {verdict === "illisible" && <p className="vt-texte-danger">Corrigez les points illisibles pour pouvoir activer.</p>}
            {!datesCompletes && valideCouleurs && verdict !== "illisible" && (
              <p className="vt-meta">Choisissez une date de début et une date de fin pour activer la campagne.</p>
            )}
            {message && <Message ton={message.erreur ? "danger" : "succes"} annonce>{message.texte}</Message>}
            <div className="vt-rangee">
              <Bouton niveau="principal" enCours={enCours} disabled={!peutEnregistrer} onClick={() => void activer()}>Activer la campagne</Bouton>
              <Bouton disabled={enCours || !enregistree} onClick={() => void reinitialiser()}>Couleurs d’origine</Bouton>
            </div>
          </div>
        )}
      </Carte>
    </div>
  );
}

function StatutCampagne({ etat }: { etat: NonNullable<Etat> }) {
  if (etat === "active") return <Statut ton="succes">Campagne en cours</Statut>;
  if (etat === "programmee") return <Statut ton="info" icone={Clock}>Programmée</Statut>;
  return <Statut ton="neutre">Terminée</Statut>;
}

/** Une page publique en réduction, toujours en clair : c'est elle, et non la
    console, que ces couleurs touchent. */
function ApercuSite({ palette, secondaire }: { palette: Record<string, string>; secondaire: string | null }) {
  return (
    <div
      className="vt-apercu-site"
      style={{
        "--site-principale": palette.blue, "--site-sur-principale": palette["sur-principale"], "--site-accent": palette.teal,
        "--site-sur-accent": palette["sur-accent"], "--site-fond": palette.bg,
      } as CSSProperties}
    >
      {/* Mêmes proportions que le filet de globals.css. */}
      <div
        aria-hidden="true"
        style={{
          height: 6,
          background: secondaire
            ? `linear-gradient(90deg, ${palette.blue} 0 55%, ${palette.teal} 55% 80%, ${secondaire} 80% 100%)`
            : `linear-gradient(90deg, ${palette.blue} 0 66%, ${palette.teal} 66% 100%)`,
        }}
      />
      <div className="vt-apercu-heros">
        <b>Trouvez un médecin</b>
        <span>Réservez en quelques clics, confirmation par SMS.</span>
        <p><span>Spécialité, ville…</span><b><Search taille={16} />Rechercher</b></p>
      </div>
      <div className="vt-apercu-page">
        <p>{["Médecine générale", "Gynécologie", "Cardiologie", "Ophtalmologie"].map((l) => <span key={l}>{l}</span>)}</p>
        <p><b>Lire nos conseils santé</b></p>
      </div>
    </div>
  );
}
