"use client";

import { useEffect, useState } from "react";
import { Attente, Bouton, Carte, EtatErreur, Message } from "@/components/vitalis/base";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";

/*
 * « Google Agenda » : les rendez-vous du patient recopiés dans son agenda.
 * « Connecter » est un vrai lien, l'accord se donne chez Google.
 */

interface EtatAgenda {
  configure: boolean;
  connecte: boolean;
  email: string | null;
}

/** Issue de l'accord Google, rapportée dans l'adresse : `?agenda=…`. */
const RETOURS: Record<string, { ton: "succes" | "danger"; texte: string }> = {
  connecte: { ton: "succes", texte: "Google Agenda connecté. Vos rendez-vous à venir y sont ajoutés automatiquement." },
  echec: { ton: "danger", texte: "La connexion a échoué. Réessayez dans un instant." },
  refuse: { ton: "danger", texte: "Connexion annulée : l’accès à l’agenda n’a pas été accordé." },
  refus: { ton: "danger", texte: "Session expirée. Reconnectez-vous, puis réessayez." },
  "non-configure": { ton: "danger", texte: "La synchronisation Google Agenda n’est pas encore activée sur la plateforme." },
};

export default function AgendaGoogle() {
  const verrou = useVerrou();
  const [etat, setEtat] = useState<EtatAgenda | "erreur" | null>(null);
  const [version, setVersion] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const [retour, setRetour] = useState<(typeof RETOURS)[string] | null>(null);

  useEffect(() => {
    let actif = true;
    fetch("/api/agenda-google/etat", { cache: "no-store" })
      .then((r): Promise<EtatAgenda | "erreur"> => (r.ok ? r.json() : Promise.resolve("erreur")))
      .catch((): "erreur" => "erreur")
      .then((e) => {
        if (actif) setEtat(e);
      });
    return () => {
      actif = false;
    };
  }, [version]);

  useEffect(() => {
    let actif = true;
    // Différé : l'état ne se pose pas dans le corps de l'effet.
    void Promise.resolve().then(() => {
      const adresse = new URL(window.location.href);
      const issue = RETOURS[adresse.searchParams.get("agenda") ?? ""];
      if (!actif || !issue) return;
      setRetour(issue);
      adresse.searchParams.delete("agenda");
      window.history.replaceState(null, "", adresse);
    });
    return () => {
      actif = false;
    };
  }, []);

  const deconnecter = () => verrou(async () => {
    setOccupe(true);
    const ok = await fetch("/api/agenda-google/deconnexion", { method: "POST" }).then((r) => r.ok, () => false);
    setOccupe(false);
    if (!ok) return notifier("Google Agenda n’a pas pu être déconnecté. Réessayez dans un instant.", "erreur");
    notifier("Google Agenda déconnecté.");
    setRetour(null);
    setVersion((v) => v + 1);
  });

  return (
    <Carte
      titre="Google Agenda" corps={etat !== "erreur"}
      description="Ajoutez vos rendez-vous à votre agenda Google, avec un rappel avant chaque consultation."
    >
      {etat === "erreur" ? (
        <EtatErreur titre="L’état de Google Agenda n’a pas pu être lu" reessayer={() => setVersion((v) => v + 1)} />
      ) : (
        <div className="vt-pile">
          {retour && <Message ton={retour.ton} annonce>{retour.texte}</Message>}
          {!etat ? <Attente hauteur={48} /> : (
            <div className="vt-reglage">
              <div>
                <p className="vt-fort">{!etat.configure ? "Bientôt disponible" : etat.connecte ? "Compte connecté" : "Non connecté"}</p>
                <p className="vt-meta vt-coupe">
                  {!etat.configure ? "La connexion à Google Agenda sera activée prochainement."
                    : etat.connecte ? etat.email ?? "Votre agenda Google est relié."
                    : "Reliez votre compte Google pour y retrouver vos rendez-vous."}
                </p>
              </div>
              {etat.configure && (etat.connecte
                ? <Bouton enCours={occupe} onClick={deconnecter}>Déconnecter</Bouton>
                : <a href="/api/agenda-google/connexion" className="vt-btn vt-btn-secondaire">Connecter Google Agenda</a>)}
            </div>
          )}
        </div>
      )}
    </Carte>
  );
}
