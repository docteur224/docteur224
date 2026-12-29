"use client";

import { useEffect, useRef, useState } from "react";
import { lisible, useVerrou } from "@/components/assistant/communs";
import MedecinShell from "@/components/medecin/MedecinShell";
import Creneaux from "@/components/pro/Creneaux";
import { Attente, Carte, EnTetePage, EtatVide, Message } from "@/components/vitalis/base";
import { Liste } from "@/components/vitalis/champs";
import { CircleUser } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { horairesParJour } from "@/lib/horaires";
import { enregistrerProfilMedecin, oublierContextePro, useContextePro } from "@/lib/pro";

/*
 * Jours d'ouverture (horaires-types), délai de réservation, créneaux et congés.
 * Un créneau réservé ne se ferme pas ; tout s'enregistre au fur et à mesure et
 * se voit aussitôt côté patient.
 */
export default function DisponibilitesMedecin() {
  const { medecin, permissions, role, chargement } = useContextePro();

  return (
    <MedecinShell refondu>
      <EnTetePage
        titre="Mes disponibilités"
        description="Ouvrez ou fermez vos créneaux de consultation. Vos modifications s’enregistrent automatiquement."
      />
      {!chargement && !medecin ? (
        <Carte corps={false}>
          <EtatVide icone={CircleUser} titre="Profil médecin introuvable">
            Rechargez la page. Si rien ne change, reconnectez-vous avec un compte professionnel.
          </EtatVide>
        </Carte>
      ) : (
        <>
          {role === "assistant" && !permissions.gererCreneaux && (
            <Message ton="attente" titre="Lecture seule">
              La permission « Ouvrir / fermer des créneaux » ne vous a pas été accordée par le médecin : vous consultez les créneaux
              et les absences sans pouvoir les modifier.
            </Message>
          )}
          <Carte titre="Jours d’ouverture">
            {!medecin ? <Attente hauteur={72} /> : (
              <ul className="vt-ouverture">
                {horairesParJour(medecin.plages ?? []).map((j) => (
                  <li key={j.jour}>
                    <b className="vt-fort">{j.nom}</b>
                    {j.plages.length === 0 ? <p className="vt-meta">Fermé</p> : j.plages.map((p, i) => (
                      <p key={i} className="vt-num">{p.debut} – {p.fin}</p>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </Carte>
          <DelaiReservation />
          <Creneaux nommer />
        </>
      )}
    </MedecinShell>
  );
}

/** Jusqu'où les patients peuvent réserver (1 à 12 mois). Seul le médecin le règle : la base refuse les autres. */
function DelaiReservation() {
  const { medecin, role } = useContextePro();
  const verrou = useVerrou();
  const [choix, setChoix] = useState<number | null>(null);
  const [enCours, setEnCours] = useState(false);

  // Le profil est gardé en mémoire d'une page à l'autre : à relire après un
  // changement, mais en partant, pour ne pas vider l'écran sous les yeux.
  const change = useRef(false);
  useEffect(() => () => {
    if (change.current) oublierContextePro();
  }, []);

  async function changer(mois: number) {
    const avant = choix;
    setChoix(mois);
    setEnCours(true);
    const res = await enregistrerProfilMedecin({ horizonReservationMois: mois }).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) {
      setChoix(avant);
      return notifier(`Le délai n’a pas été enregistré. ${lisible(res.erreur)}`, "erreur");
    }
    change.current = true;
    notifier(`Vos patients peuvent réserver jusqu’à ${mois} mois à l’avance.`);
  }

  return (
    <Carte titre="Fenêtre de réservation">
      {!medecin ? <Attente hauteur={72} /> : (
        <div className="vt-delai">
          <Liste
            libelle="Réservable jusqu’à" value={choix ?? medecin.horizonReservationMois ?? 2} disabled={enCours || role !== "medecin"}
            aide={
              role === "assistant" ? "Seul le médecin peut changer ce délai."
                : "Les patients ne voient vos créneaux que jusqu’à cette échéance. Vous pouvez toujours ouvrir un créneau au-delà manuellement."
            }
            onChange={(e) => {
              const mois = Number(e.target.value);
              void verrou(() => changer(mois));
            }}
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m} mois à l’avance</option>)}
          </Liste>
        </div>
      )}
    </Carte>
  );
}
