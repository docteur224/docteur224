"use client";

import { useRef, useState } from "react";
import { lisible, OptionsProches } from "@/components/patient/communs";
import { Attente, Bouton, EtatErreur, EtatVide, Message } from "@/components/vitalis/base";
import { Champ, Liste, ZoneTexte } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { FileText, Stethoscope, Upload, X } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import { deposerDocument, TYPES_DOCUMENT, type TypeDocument, type useMesMedecins } from "@/lib/documents";
import { useProches } from "@/lib/patient";

/**
 * Le patient envoie une pièce à l'un de ses médecins. Le destinataire se choisit
 * parmi les praticiens déjà consultés : envoyer un dossier médical à un inconnu
 * n'a pas de sens.
 */
export default function EnvoyerDocument({ lecture, onFermer, apres }: {
  lecture: ReturnType<typeof useMesMedecins>;
  onFermer: () => void;
  apres: () => void;
}) {
  const { medecins } = lecture;
  const { proches } = useProches();
  const verrou = useVerrou();
  const choix = useRef<HTMLInputElement>(null);
  const [destinataire, setDestinataire] = useState("");
  const [pourQui, setPourQui] = useState("");
  const [type, setType] = useState<TypeDocument>("resultat");
  const [titre, setTitre] = useState("");
  const [contenu, setContenu] = useState("");
  const [fichier, setFichier] = useState<File | null>(null);
  const [tente, setTente] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const medecinId = destinataire || medecins[0]?.id || "";
  const sansContenu = !contenu.trim() && !fichier;

  async function envoyer() {
    if (!medecinId) return;
    if (!titre.trim() || sansContenu) return setTente(true);
    setEnCours(true);
    setErreur("");
    const res = await deposerDocument({
      origine: "patient", medecinId, procheId: pourQui || undefined, type, titre, contenu, fichier,
    }).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    notifier(`Document envoyé à ${medecins.find((m) => m.id === medecinId)?.nom ?? "votre médecin"}.`);
    apres();
    onFermer();
  }

  return (
    <Fenetre
      titre="Envoyer un document" sousTitre="À un médecin que vous avez déjà consulté" onFermer={onFermer} bloquee={enCours}
      modifiee={!!(titre || contenu || fichier)} onEnvoyer={() => verrou(envoyer)}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          {medecins.length > 0 && (
            <Bouton niveau="principal" type="submit" enCours={enCours}>{enCours ? "Envoi…" : "Envoyer"}</Bouton>
          )}
        </>
      }
    >
      {medecins.length === 0 ? (
        lecture.chargement ? <Attente hauteur={160} />
          : lecture.erreur ? <EtatErreur titre="La liste de vos médecins n’a pas pu être chargée" reessayer={lecture.recharger} />
          : (
            <EtatVide icone={Stethoscope} titre="Aucun médecin consulté pour le moment">
              Vous pourrez envoyer un document à un médecin après votre premier rendez-vous.
            </EtatVide>
          )
      ) : (
        <div className="vt-pile">
          <Liste libelle="Destinataire" required value={medecinId} onChange={(e) => setDestinataire(e.target.value)}>
            {medecins.map((m) => <option key={m.id} value={m.id}>{[m.nom, m.specialite].filter(Boolean).join(", ")}</option>)}
          </Liste>
          {proches.length > 0 && (
            <Liste libelle="Ce document concerne" value={pourQui} onChange={(e) => setPourQui(e.target.value)}>
              <OptionsProches proches={proches} />
            </Liste>
          )}
          <Liste libelle="Type" value={type} onChange={(e) => setType(e.target.value as TypeDocument)}>
            {TYPES_DOCUMENT.map((t) => <option key={t.valeur} value={t.valeur}>{t.libelle}</option>)}
          </Liste>
          <Champ
            libelle="Titre" required placeholder="Analyse de sang du 12 juillet" value={titre} onChange={(e) => setTitre(e.target.value)}
            erreur={tente && !titre.trim() ? "Donnez un titre, par exemple « Analyse de sang du 12 juillet »." : null}
          />
          <div>
            <input
              ref={choix} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" hidden
              onChange={(e) => setFichier(e.target.files?.[0] ?? null)}
            />
            <Bouton icone={Upload} disabled={enCours} onClick={() => choix.current?.click()}>
              {fichier ? "Changer de fichier" : "Joindre un fichier"}
            </Bouton>
            {fichier ? (
              <div className="vt-rangee">
                <span className="vt-avec-icone vt-coupable"><FileText taille={16} />{fichier.name}</span>
                <Bouton
                  petit niveau="tertiaire" icone={X} disabled={enCours}
                  onClick={() => {
                    setFichier(null);
                    if (choix.current) choix.current.value = "";
                  }}
                >
                  Retirer
                </Bouton>
              </div>
            ) : (
              <p className="vt-champ-aide">PDF ou photo, 8 Mo au maximum.</p>
            )}
          </div>
          <ZoneTexte
            libelle="Message au médecin" rows={4} value={contenu} onChange={(e) => setContenu(e.target.value)}
            placeholder="Voici les résultats demandés lors de la dernière consultation."
            erreur={tente && sansContenu ? "Joignez un fichier ou écrivez un message." : null}
          />
          <p className="vt-meta">Seul le médecin choisi y aura accès. Vous pourrez retirer ce document à tout moment.</p>
          {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        </div>
      )}
    </Fenetre>
  );
}
