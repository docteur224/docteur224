"use client";

import { useCallback, useEffect, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { ROUTE } from "@/components/admin/voix/sons";
import Voix from "@/components/admin/voix/Voix";
import { Attente, Bouton, Carte, EnTetePage, EtatErreur, EtatVide, Message } from "@/components/vitalis/base";
import { Champ, Interrupteur, Onglets } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { Plus, Volume2 } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { requeteAdmin } from "@/lib/requete-admin";
import { T } from "@/lib/salle-attente/textes";
import { LANGUES, type Langue } from "@/lib/salle-attente/tv/etat";
import { LANGUE_GENEREE, type VoixAdmin } from "@/lib/salle-attente/tv/voix";

/*
 * Voix des annonces de la salle d'attente (migration 0120). Une voix publiée,
 * une langue désactivée : cela vaut pour toute la plateforme.
 */
const NOMS = T.tv.reglages.nomsLangues;
interface Lecture { voix: VoixAdmin[]; actives: Langue[]; elevenLabs: boolean }

export default function VoixAdminPage() {
  const [lu, setLu] = useState<Lecture | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [tour, setTour] = useState(0);
  const [langue, setLangue] = useState<Langue>("fr");
  const [edition, setEdition] = useState<{ id?: string; nom: string } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const recharger = useCallback(() => setTour((t) => t + 1), []);

  useEffect(() => {
    let actif = true;
    void requeteAdmin<Lecture>(ROUTE).then((r) => {
      if (!actif) return;
      setErreur(r.erreur ?? null);
      if (r.donnees) setLu(r.donnees);
    });
    return () => { actif = false; };
  }, [tour]);

  const active = !!lu?.actives.includes(langue);
  // La plus récente d'abord, publiée ou non : une carte qui change de place ferait publier l'autre par erreur.
  const liste = (lu?.voix ?? []).filter((v) => v.langue === langue);
  const publiee = liste.find((v) => v.publiee);

  async function basculer(v: boolean) {
    setEnCours(true);
    const r = await requeteAdmin(ROUTE, "PATCH", { langue, active: v });
    setEnCours(false);
    if (r.erreur) return notifier(r.erreur, "erreur");
    setLu((avant) => avant && { ...avant, actives: v ? [...avant.actives, langue] : avant.actives.filter((l) => l !== langue) });
    notifier(v ? `${NOMS[langue]} activé.` : `${NOMS[langue]} désactivé.`);
  }

  return (
    <AdminShell permission="parametres">
      <EnTetePage titre="Voix des annonces" description="Ce que disent les TV des salles d’attente, pour toute la plateforme.">
        <Bouton niveau="principal" icone={Plus} disabled={!lu} onClick={() => setEdition({ nom: "" })}>Nouvelle voix</Bouton>
      </EnTetePage>
      {!lu ? (
        <Carte corps={!erreur}>{erreur ? <EtatErreur titre={erreur} reessayer={recharger} /> : <Attente hauteur={160} />}</Carte>
      ) : (
        <div className="vt-pile">
          {erreur && <Message ton="attente" annonce>La liste n’a pas pu être actualisée. Elle montre la dernière lecture réussie.</Message>}
          <Onglets
            libelle="Langues" valeur={langue} onChange={setLangue} idPanneau="panneau-voix"
            onglets={LANGUES.map((l) => ({ cle: l, libelle: lu.actives.includes(l) ? NOMS[l] : `${NOMS[l]} (désactivé)` }))}
          />
          <div id="panneau-voix" role="tabpanel" aria-label={NOMS[langue]} className="vt-pile">
            <Carte>
              <div className="vt-reglage">
                <div>
                  <p className="vt-fort">Proposer cette langue aux salles d’attente</p>
                  <p className="vt-meta">Éteint : elle disparaît des réglages des médecins et des établissements, et n’est plus annoncée. Leur choix revient si vous la rallumez.</p>
                </div>
                <Interrupteur libelle={`Proposer : ${NOMS[langue]}`} actif={active} disabled={enCours} onChange={basculer} />
              </div>
            </Carte>
            {langue === LANGUE_GENEREE && !lu.elevenLabs && (
              <Message>Pour générer les sons ici, ajoutez la clé ElevenLabs au site (variable ELEVENLABS_API_KEY). L’import de fichiers marche sans elle.</Message>
            )}
            {liste.length === 0 && (
              <Carte corps={false}>
                <EtatVide icone={Volume2} titre="Aucune voix pour cette langue" action={<Bouton icone={Plus} onClick={() => setEdition({ nom: "" })}>Nouvelle voix</Bouton>}>
                  Créez une voix, puis ajoutez ses sons. Les fichiers se nomment ticket-01.mp3 à ticket-150.mp3 et cabinet-01.mp3 à cabinet-20.mp3.
                </EtatVide>
              </Carte>
            )}
            {liste.length > 0 && (
              <Message ton={publiee && active ? "succes" : "attente"} titre={publiee ? `Voix entendue sur les TV : ${publiee.nom}` : "Aucune voix publiée : les TV jouent seulement le carillon"}>
                {publiee && (active ? "Une TV déjà ouverte garde l’ancienne voix : fermez-la, puis rouvrez-la." : "Cette langue est désactivée : elle n’est pas annoncée.")}
              </Message>
            )}
            {liste.map((v) => (
              <Voix
                key={v.id} voix={v} elevenLabs={lu.elevenLabs} recharger={recharger}
                remplace={v.publiee ? undefined : publiee} seule={liste.length === 1} onRenommer={() => setEdition({ id: v.id, nom: v.nom })}
              />
            ))}
          </div>
        </div>
      )}
      {edition && (
        <Nommer
          depart={edition} langue={langue} onFermer={() => setEdition(null)}
          onFait={() => { setEdition(null); recharger(); }}
        />
      )}
    </AdminShell>
  );
}

function Nommer({ depart, langue, onFermer, onFait }: { depart: { id?: string; nom: string }; langue: Langue; onFermer: () => void; onFait: () => void }) {
  const [nom, setNom] = useState(depart.nom);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  async function envoyer() {
    if (enCours) return;
    if (!nom.trim()) return setErreur("Donnez un nom à cette voix.");
    setEnCours(true);
    const r = await requeteAdmin(ROUTE, depart.id ? "PATCH" : "POST", depart.id ? { id: depart.id, nom } : { langue, nom });
    setEnCours(false);
    if (r.erreur) setErreur(r.erreur);
    else onFait();
  }
  return (
    <Fenetre
      titre={depart.id ? "Renommer la voix" : `Nouvelle voix : ${NOMS[langue]}`} onFermer={onFermer} onEnvoyer={envoyer} bloquee={enCours}
      pied={<><BoutonFermer disabled={enCours} /><Bouton type="submit" niveau="principal" enCours={enCours}>{depart.id ? "Renommer" : "Créer"}</Bouton></>}
    >
      <Champ
        libelle="Nom" required maxLength={60} placeholder="Voix d’accueil" autoComplete="off" value={nom} erreur={erreur}
        aide="Pour vous repérer : les patients ne le voient pas." onChange={(e) => { setNom(e.target.value); setErreur(null); }}
      />
    </Fenetre>
  );
}
