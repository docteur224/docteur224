"use client";

import Link from "next/link";
import { useState } from "react";
import { Attente, Avatar, Carte, EtatErreur, EtatVide, Message, Statut } from "@/components/vitalis/base";
import { ChevronRight, CircleCheck, Mail, MessageSquare, TriangleAlert } from "@/components/vitalis/icones";
import { useConversationsMedecin } from "@/lib/conversations";
import { formatDateCourte, versISO } from "@/lib/dates";
import { labelObjet } from "@/lib/messagerie-objets";
import { useTransmissions } from "@/lib/transmissions";

const VISIBLES = 4;

interface Item {
  id: string;
  adressage: boolean;
  titre: string;
  detail: string;
  urgent: boolean;
  quand: string;
  nombre: number;
  /** Ce que compte `nombre`, au singulier. */
  unite: string;
  href: string;
}

/** « 08 h 47 » aujourd'hui, « 22/09/2026 » sinon. */
function quandCourt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (versISO(d) !== versISO(new Date())) return formatDateCourte(versISO(d));
  return `${String(d.getHours()).padStart(2, "0")} h ${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * Dossiers adressés par des confrères et pas encore lus, messages de patients
 * non lus : l'urgent d'abord, puis le plus récent. Une lecture qui échoue se
 * dit, sans cacher ce que l'autre a rendu.
 */
export default function ATraiter({ sansMessagerie }: {
  /** Assistant(e) sans la permission « Messagerie patients ». */
  sansMessagerie: boolean;
}) {
  // Remonter la carte relance les deux lectures.
  const [essai, setEssai] = useState(0);
  return <Contenu key={essai} sansMessagerie={sansMessagerie} reessayer={() => setEssai((n) => n + 1)} />;
}

function Contenu({ sansMessagerie, reessayer }: { sansMessagerie: boolean; reessayer: () => void }) {
  const messagerie = useConversationsMedecin(0);
  const courrier = useTransmissions("recues");
  const chargement = messagerie.chargement || courrier.chargement;

  const items: Item[] = [
    ...courrier.transmissions.filter((t) => t.statut === "envoyee").map((t) => ({
      id: t.id,
      adressage: true,
      titre: t.patientNom || t.pourQui || "Dossier adressé",
      detail: `Adressé par ${t.confrere}${t.motif ? ` · ${t.motif}` : ""}`,
      urgent: t.urgence === "prioritaire",
      quand: t.creeLe,
      nombre: Math.max(1, t.documents.length),
      unite: "document",
      href: "/espace-medecin/correspondance?vue=recues",
    })),
    ...messagerie.conversations.filter((c) => c.nonLus > 0).map((c) => ({
      id: c.patientId,
      adressage: false,
      titre: c.patient,
      detail: labelObjet(c.objet) || c.dernierMessage,
      urgent: false,
      quand: c.dernierLe,
      nombre: c.nonLus,
      unite: "message",
      href: "/espace-medecin/messages",
    })),
  ].sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.quand.localeCompare(a.quand));

  const urgents = items.filter((i) => i.urgent).length;
  const reste = items.length - VISIBLES;
  const manque = messagerie.erreur && courrier.erreur ? "tout" : messagerie.erreur ? "messages" : courrier.erreur ? "courrier" : null;

  return (
    <Carte
      titre="À traiter" corps={false}
      description={!chargement && items.length > 0 && (
        `${items.length} élément${items.length > 1 ? "s" : ""}${
          urgents ? `, dont ${urgents} urgent${urgents > 1 ? "s" : ""}. L’urgent d’abord` : ""}`
      )}
    >
      {chargement ? (
        [0, 1].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={36} /></div>)
      ) : manque === "tout" ? (
        <EtatErreur titre="Les messages et la correspondance n’ont pas pu être chargés" reessayer={reessayer} />
      ) : (
        <>
          {manque && (
            <div className="vt-carte-corps">
              <Message ton="danger" action={<button type="button" className="vt-lien" onClick={reessayer}>Réessayer</button>}>
                {manque === "messages" ? "Les messages n’ont pas pu être chargés." : "La correspondance n’a pas pu être chargée."} Cette
                liste est incomplète.
              </Message>
            </div>
          )}
          {!manque && items.length === 0 && <EtatVide icone={CircleCheck} titre="Rien à traiter pour le moment" />}
          {items.slice(0, VISIBLES).map((i) => (
            <Link key={`${i.adressage}${i.id}`} href={i.href} className="vt-ligne vt-ligne-lien">
              <Avatar nom={i.titre} />
              <span className="vt-ligne-texte">
                <span className="vt-fort vt-bloc">{i.titre}</span>
                <span className="vt-meta vt-une-ligne">{i.detail}</span>
                <span className="vt-rangee">
                  {i.urgent && <Statut ton="danger" icone={TriangleAlert}>Urgent</Statut>}
                  <span className="vt-meta vt-avec-icone">
                    {i.adressage ? <Mail taille={14} /> : <MessageSquare taille={14} />}
                    {i.adressage ? "Adressage" : "Message"} · <time dateTime={i.quand}>{quandCourt(i.quand)}</time>
                  </span>
                </span>
              </span>
              <span className="vt-compteur">{i.nombre}<span className="vt-cache"> {i.unite}{i.nombre > 1 ? "s" : ""}</span></span>
            </Link>
          ))}
        </>
      )}
      {sansMessagerie && (
        <p className="vt-ligne vt-meta">Les messages des patients demandent la permission « Messagerie patients ».</p>
      )}
      <Link href="/espace-medecin/messages" className="vt-ligne vt-ligne-lien">
        <span className="vt-ligne-texte">
          <span className="vt-fort vt-bloc">Ouvrir la messagerie</span>
          {!chargement && reste > 0 && <span className="vt-meta">{reste} autre{reste > 1 ? "s" : ""} élément{reste > 1 ? "s" : ""} à traiter</span>}
        </span>
        <ChevronRight taille={16} />
      </Link>
    </Carte>
  );
}
