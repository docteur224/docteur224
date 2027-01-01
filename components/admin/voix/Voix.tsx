"use client";

import { Fragment, useState } from "react";
import { Bouton, BoutonIcone, Carte, Message, Progression, Statut } from "@/components/vitalis/base";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Menu } from "@/components/vitalis/flottants";
import { Ellipsis, Pencil, Trash2, Upload, Volume2 } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { requeteAdmin } from "@/lib/requete-admin";
import { adresseSon, CABINETS, LANGUE_GENEREE, nomDuSon, numeroDuSon, sonDuFichier, TICKETS, type VoixAdmin } from "@/lib/salle-attente/tv/voix";
import Generer from "./Generer";
import { choisirFichiers, envoyerSon, essais, ROUTE, TOTAL, useEcoute } from "./sons";

/** Une voix : son état, ses sons, et ce qu'on peut en faire. */
export default function Voix({ voix, remplace, seule, elevenLabs, onRenommer, recharger }: {
  voix: VoixAdmin;
  /** La voix publiée de cette langue, qu'une publication remplacerait. */
  remplace: VoixAdmin | undefined;
  /** La seule de sa langue : ses sons sont montrés d'emblée. */
  seule: boolean;
  elevenLabs: boolean;
  onRenommer: () => void;
  recharger: () => void;
}) {
  const [fenetre, setFenetre] = useState<"generer" | "publier" | "retirer" | "supprimer" | { son: string } | null>(null);
  const [import_, setImport] = useState<{ faits: number; total: number } | null>(null);
  const [voirSons, setVoirSons] = useState<boolean | null>(null);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [refuses, setRefuses] = useState<string[]>([]);
  const ecouter = useEcoute();
  const sons = new Map(voix.sons.map((s) => [s.son, s]));
  const manquants = TOTAL - sons.size;
  const nbEssais = essais(voix);
  // Repliés, les en-têtes de deux voix tiennent ensemble à l'écran.
  const ouverts = voirSons ?? (seule || (sons.size > 0 && manquants > 0));

  async function importer(fichiers: File[]) {
    const echecs: string[] = [];
    let ranges = 0;
    for (const [i, f] of fichiers.entries()) {
      setImport({ faits: i, total: fichiers.length });
      const son = sonDuFichier(f.name);
      const r = son ? await envoyerSon(voix.id, son, f) : { erreur: "nom non reconnu" };
      if (r.erreur) echecs.push(`${f.name} : ${r.erreur}`);
      else ranges++;
    }
    setImport(null);
    setRefuses(echecs);
    if (ranges) notifier(ranges > 1 ? `${ranges} sons enregistrés.` : "1 son enregistré.");
    recharger();
  }
  const poser = (son: string) => choisirFichiers(false, async ([f]) => {
    if (!f) return;
    const r = await envoyerSon(voix.id, son, f);
    notifier(r.erreur ?? `${nomDuSon(son)} enregistré.`, r.erreur ? "erreur" : "succes");
    recharger();
  });
  const agir = async (methode: "PATCH" | "DELETE", corps: object, fait: string, route = ROUTE) => {
    const r = await requeteAdmin(route, methode, corps);
    if (r.erreur) return r.erreur;
    setFenetre(null);
    notifier(fait);
    recharger();
  };

  /** Un clic fait entendre le son, et montre ce qu'on peut en faire. */
  const choisir = (son: string) => {
    setChoisi(son);
    const s = sons.get(son);
    if (s) ecouter(adresseSon(s.empreinte));
  };
  const actions = (son: string) => {
    const s = sons.get(son);
    return (
      <div className="vt-rangee vt-son-actions" role="group" aria-label={`Actions pour ${nomDuSon(son)}`}>
        <span className="vt-fort">{nomDuSon(son)}{!s && " : son manquant"}</span>
        {s && <Bouton petit icone={Volume2} onClick={() => ecouter(adresseSon(s.empreinte))}>Écouter</Bouton>}
        <Bouton petit icone={Upload} onClick={() => poser(son)}>{s ? "Remplacer" : "Ajouter un MP3"}</Bouton>
        {s && <Bouton petit className="vt-texte-danger" icone={Trash2} onClick={() => setFenetre({ son })}>Retirer</Bouton>}
      </div>
    );
  };
  const grille = (titre: string, liste: string[]) => (
    <div className="vt-pile-serree">
      <p className="vt-legende">{titre} ({liste.filter((s) => sons.has(s)).length} sur {liste.length})</p>
      <div className="vt-sons">
        {liste.map((son) => {
          const s = sons.get(son);
          return (
            <Fragment key={son}>
              <button
                type="button" className="vt-son" data-present={!!s} aria-pressed={choisi === son} onClick={() => choisir(son)}
                aria-label={`${nomDuSon(son)}${s ? (s.essai ? ", son d’essai" : "") : ", manquant"}`}
              >
                {numeroDuSon(son)}
              </button>
              {choisi === son && actions(son)}
            </Fragment>
          );
        })}
      </div>
    </div>
  );

  return (
    <Carte
      titre={voix.nom}
      description={
        <span className="vt-rangee">
          {voix.publiee ? <Statut ton="succes">Publiée sur les TV</Statut> : <Statut ton="neutre">Non publiée</Statut>}
          {nbEssais > 0 && <Statut ton="attente">{nbEssais > 1 ? `${nbEssais} sons d’essai` : "1 son d’essai"}</Statut>}
          <span>{sons.size} sons sur {TOTAL}{voix.modele_nom ? `, voix ${voix.modele_nom}` : ""}</span>
        </span>
      }
      action={
        <Menu
          libelle={`Actions pour ${voix.nom}`}
          entrees={[
            { libelle: "Renommer", icone: Pencil, action: onRenommer },
            {
              libelle: "Supprimer cette voix", icone: Trash2, danger: true, desactive: voix.publiee,
              detail: voix.publiee ? "Retirez-la d’abord des TV" : undefined, action: () => setFenetre("supprimer"),
            },
          ]}
          declencheur={(props) => <BoutonIcone libelle={`Actions pour ${voix.nom}`} icone={Ellipsis} {...props} />}
        />
      }
    >
      <div className="vt-pile">
        <div className="vt-rangee">
          <Bouton icone={Upload} enCours={!!import_} onClick={() => choisirFichiers(true, importer)}>Importer des MP3</Bouton>
          {elevenLabs && voix.langue === LANGUE_GENEREE && <Bouton onClick={() => setFenetre("generer")}>Générer avec ElevenLabs</Bouton>}
          {voix.publiee
            ? <Bouton onClick={() => setFenetre("retirer")}>Retirer des TV</Bouton>
            : <Bouton niveau="principal" disabled={sons.size === 0 || nbEssais > 0} onClick={() => setFenetre("publier")}>{remplace ? `Publier à la place de « ${remplace.nom} »` : "Publier"}</Bouton>}
          {!seule && <Bouton niveau="tertiaire" aria-expanded={ouverts} onClick={() => setVoirSons(!ouverts)}>{ouverts ? "Masquer les sons" : "Voir les sons"}</Bouton>}
        </div>
        {nbEssais > 0 && (
          <Message ton="attente" compact>Créée avec un compte ElevenLabs gratuit : à écouter seulement. Elle ne peut pas être publiée.</Message>
        )}
        {import_ && (
          <div className="vt-pile-serree" role="status">
            <p>Envoi du fichier {import_.faits + 1} sur {import_.total}.</p>
            <Progression libelle="Envoi des fichiers" valeur={import_.faits} max={import_.total} />
          </div>
        )}
        {refuses.length > 0 && (
          <Message ton="danger" annonce titre={refuses.length > 1 ? `${refuses.length} fichiers refusés` : "1 fichier refusé"}>
            <ul>{refuses.slice(0, 8).map((r) => <li key={r}>{r}</li>)}</ul>
            {refuses.length > 8 && <p>Et {refuses.length - 8} autres.</p>}
          </Message>
        )}
        {ouverts && grille("Tickets", TICKETS)}
        {ouverts && grille("Cabinets", CABINETS)}
        {ouverts && <p className="vt-meta">
          Cliquez sur un numéro pour l’entendre, le remplacer ou le retirer. En pointillés : son manquant.
          {voix.publiee && " Cette voix est publiée : un changement vaut dès la prochaine ouverture d’une TV."}
        </p>}
      </div>

      {fenetre === "generer" && <Generer voix={voix} onFermer={() => { setFenetre(null); recharger(); }} />}
      {fenetre === "publier" && (
        <Confirmation
          titre={`Publier « ${voix.nom} » ?`} action="Publier" onFermer={() => setFenetre(null)}
          onConfirmer={() => agir("PATCH", { id: voix.id, publiee: true }, remplace ? `« ${voix.nom} » remplace « ${remplace.nom} » sur les TV.` : `« ${voix.nom} » est publiée sur les TV.`)}
        >
          <p>Toutes les salles d’attente qui utilisent cette langue l’entendront à la prochaine ouverture de leur TV.</p>
          {remplace && <p>Elle remplace « {remplace.nom} », qui reste disponible ici.</p>}
          {manquants > 0 && <p>{manquants > 1 ? `${manquants} sons manquent` : "1 son manque"} : ces appels n’auront pas de voix dans cette langue, seulement le carillon.</p>}
        </Confirmation>
      )}
      {fenetre === "retirer" && (
        <Confirmation
          titre={`Retirer « ${voix.nom} » des TV ?`} action="Retirer des TV" onFermer={() => setFenetre(null)}
          onConfirmer={() => agir("PATCH", { id: voix.id, publiee: false }, "Voix retirée des TV.")}
        >
          <p>Cette langue ne sera plus annoncée. Le carillon et l’écran restent. Les sons sont gardés ici.</p>
        </Confirmation>
      )}
      {fenetre === "supprimer" && (
        <Confirmation
          destructif titre={`Supprimer « ${voix.nom} » ?`} action="Supprimer la voix" onFermer={() => setFenetre(null)}
          onConfirmer={() => agir("DELETE", { id: voix.id }, "Voix supprimée.")}
        >
          <p>Ses {sons.size} sons sont effacés définitivement.</p>
        </Confirmation>
      )}
      {fenetre && typeof fenetre === "object" && (
        <Confirmation
          destructif titre={`Retirer « ${nomDuSon(fenetre.son)} » ?`} action="Retirer le son" onFermer={() => setFenetre(null)}
          onConfirmer={() => agir("DELETE", { voix: voix.id, son: fenetre.son }, "Son retiré.", `${ROUTE}/sons`)}
        >
          <p>Le fichier est effacé. {voix.publiee ? "Cet appel n’aura plus de voix dans cette langue." : "Vous pourrez en ajouter un autre."}</p>
        </Confirmation>
      )}
    </Carte>
  );
}
