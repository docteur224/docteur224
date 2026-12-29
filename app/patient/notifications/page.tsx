"use client";

import Link from "next/link";
import { useState } from "react";
import PatientShell from "@/components/patient/PatientShell";
import { usePagination } from "@/components/site/Pagination";
import { Attente, Bouton, Carte, EnTetePage, EtatErreur, EtatVide, Message, PiedPagination } from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import { IconeNotification } from "@/components/vitalis/coquille";
import { Bell, ChevronRight } from "@/components/vitalis/icones";
import { ilYA, useNotifications, type Notification } from "@/lib/notifications";

/** Même source que la cloche : une notification lue ici éteint la pastille partout. */
export default function NotificationsPatient() {
  const { notifications, nonLues, chargement, erreur, marquerLue, toutMarquerLu, recharger } = useNotifications();
  const [filtre, setFiltre] = useState<"toutes" | "non-lues">("toutes");
  const visibles = filtre === "non-lues" ? notifications.filter((n) => !n.lu) : notifications;
  const p = usePagination(visibles, 15);
  const illisible = chargement && erreur;
  // Le compteur porte sur tout ; la liste s'arrête aux plus récentes.
  const plusAnciennes = nonLues - notifications.filter((n) => !n.lu).length;

  return (
    <PatientShell>
      <EnTetePage
        titre="Notifications"
        description={chargement ? "Vos notifications les plus récentes"
          : nonLues > 0 ? `${nonLues} notification${nonLues > 1 ? "s" : ""} non lue${nonLues > 1 ? "s" : ""}` : "Tout est lu"}
      >
        {nonLues > 0 && <Bouton onClick={() => void toutMarquerLu()}>Tout marquer comme lu</Bouton>}
      </EnTetePage>
      {erreur && !chargement && (
        <Message ton="attente" action={<Bouton onClick={recharger}>Réessayer</Bouton>}>La liste n’a pas pu être mise à jour.</Message>
      )}
      <Carte corps={false}>
        <div className="vt-filtres">
          <Segments
            libelle="Notifications affichées" valeur={filtre}
            onChange={(cle) => {
              setFiltre(cle);
              p.setPage(0);
            }}
            options={[{ cle: "toutes", libelle: "Toutes" }, { cle: "non-lues", libelle: "Non lues" }]}
          />
        </div>
        {illisible ? (
          <EtatErreur titre="Vos notifications n’ont pas pu être chargées" reessayer={recharger} />
        ) : chargement ? (
          [0, 1, 2, 3].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={52} /></div>)
        ) : visibles.length === 0 ? (
          <EtatVide icone={Bell} titre={filtre === "non-lues" ? "Tout est lu" : "Aucune notification pour l’instant"} />
        ) : (
          <ul>{p.tranche.map((n) => <li key={n.id}><Entree n={n} lire={() => void marquerLue(n.id)} /></li>)}</ul>
        )}
        <PiedPagination {...p} onPage={p.setPage} libelle="notifications" />
      </Carte>
      <p className="vt-meta">
        {notifications.length >= 30 && "Seules les 30 notifications les plus récentes sont affichées"}
        {notifications.length >= 30 && (plusAnciennes > 0 ? ` ; ${plusAnciennes} plus ancienne${plusAnciennes > 1 ? "s" : ""} non lue${plusAnciennes > 1 ? "s" : ""}. ` : ". ")}
        Les rappels par SMS et par e-mail se règlent dans les <Link href="/patient/parametres" className="vt-lien">paramètres</Link>.
      </p>
    </PatientShell>
  );
}

function Entree({ n, lire }: { n: Notification; lire: () => void }) {
  const classe = `vt-ligne vt-ligne-lien${n.lu ? "" : " vt-ligne-choisie"}`;
  const contenu = (
    <>
      <IconeNotification type={n.type} />
      <span className="vt-ligne-texte">
        <span className="vt-fort vt-bloc">{n.titre}</span>
        {n.corps && <span className="vt-bloc">{n.corps}</span>}
        <time dateTime={n.creeLe} className="vt-meta vt-bloc">{ilYA(n.creeLe)}</time>
      </span>
      {!n.lu && <span className="vt-notif-point"><span className="vt-cache">Non lue</span></span>}
      {n.lien && <ChevronRight taille={20} />}
    </>
  );
  return n.lien ? <Link href={n.lien} className={classe} onClick={lire}>{contenu}</Link>
    // Sans page à ouvrir, il ne reste qu'à la marquer lue.
    : n.lu ? <div className="vt-ligne">{contenu}</div>
    : <button type="button" className={classe} onClick={lire}>{contenu}</button>;
}
