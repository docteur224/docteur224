"use client";

import { useState } from "react";
import { OBJETS_CONSEILLER } from "@/lib/conseiller";
import { MESSAGE_TELEPHONE_GN, telephoneGuineenValide } from "@/lib/telephone";

/*
 * Formulaire « Échangez avec un conseiller » de la page /info-docteur224.
 *
 * Reprend le formulaire de contact de la maquette, adapté au site : on retire
 * les champs barrés par la demande (code postal du cabinet, case de mesure des
 * interactions). La liste « Spécialité » est alimentée par le référentiel réel
 * (passé depuis la page serveur), et « Objet » par une liste figée partagée
 * avec la route serveur (lib/conseiller).
 *
 * L'écran ne persiste rien lui-même : il poste à /api/conseiller, qui valide à
 * nouveau, freine les abus et dépose la demande. En cas de succès, le
 * formulaire cède la place à une confirmation.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function FormulaireConseiller({
  specialites,
}: {
  specialites: string[];
}) {
  const [objet, setObjet] = useState("");
  const [prenom, setPrenom] = useState("");
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [telephone, setTelephone] = useState("");
  const [specialite, setSpecialite] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [envoye, setEnvoye] = useState(false);

  async function soumettre() {
    if (enCours) return;
    setErreur(null);

    if (!objet) return setErreur("Choisissez l’objet de votre demande.");
    if (!prenom.trim() || !nom.trim()) return setErreur("Indiquez votre prénom et votre nom.");
    if (!EMAIL.test(email.trim())) return setErreur("Indiquez une adresse e-mail valide.");
    if (!telephoneGuineenValide(telephone)) return setErreur(MESSAGE_TELEPHONE_GN);
    if (!specialite) return setErreur("Choisissez votre spécialité.");

    setEnCours(true);
    const reponse = await fetch("/api/conseiller", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        objet,
        prenom: prenom.trim(),
        nom: nom.trim(),
        email: email.trim(),
        telephone: telephone.trim(),
        specialite,
      }),
    }).catch(() => null);
    setEnCours(false);

    if (!reponse) return setErreur("Connexion impossible. Réessayez dans un instant.");
    if (!reponse.ok) {
      const { erreur: message } = await reponse
        .json()
        .catch(() => ({ erreur: "Envoi impossible pour le moment." }));
      return setErreur(message);
    }
    setEnvoye(true);
  }

  const champ =
    "w-full rounded-xl border border-line bg-white p-[13px] text-sm text-ink outline-none transition-colors focus:border-teal placeholder:text-muted-soft";
  const label = "mb-1.5 block text-[12.5px] font-bold text-ink";

  if (envoye) {
    return (
      <div className="rounded-2xl border border-line bg-white p-6 md:p-7">
        <div
          className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-green-soft text-[22px] text-green"
          aria-hidden
        >
          ✓
        </div>
        <h2 className="text-[19px] font-extrabold tracking-[-0.3px]">Demande bien reçue</h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          Merci {prenom.trim() || ""}. Un conseiller Docteur224 vous recontactera très vite au
          numéro et à l’adresse indiqués pour répondre à votre demande.
        </p>
        <button
          type="button"
          onClick={() => {
            setEnvoye(false);
            setObjet("");
            setPrenom("");
            setNom("");
            setEmail("");
            setTelephone("");
            setSpecialite("");
          }}
          className="mt-4 text-[13px] font-bold text-teal"
        >
          Envoyer une autre demande
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-line bg-white p-5 shadow-[0_18px_44px_-30px_rgba(14,59,80,0.5)] md:p-7">
      <h2 className="text-[20px] font-extrabold tracking-[-0.3px] md:text-[22px]">
        Échangez avec un conseiller
      </h2>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
        Laissez vos coordonnées : un conseiller vous rappelle pour étudier votre activité.
      </p>

      {erreur && (
        <p
          role="alert"
          className="mt-4 rounded-lg bg-red-soft px-3 py-2 text-[12.5px] font-semibold text-red"
        >
          {erreur}
        </p>
      )}

      <form
        className="mt-4 space-y-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          soumettre();
        }}
      >
        <div>
          <label htmlFor="c-objet" className={label}>
            Objet de votre demande *
          </label>
          <select
            id="c-objet"
            className={`${champ} ${objet ? "" : "text-muted-soft"}`}
            value={objet}
            onChange={(e) => setObjet(e.target.value)}
            required
          >
            <option value="" disabled>
              Choisissez un objet…
            </option>
            {OBJETS_CONSEILLER.map((o) => (
              <option key={o} value={o} className="text-ink">
                {o}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label htmlFor="c-prenom" className={label}>
              Prénom *
            </label>
            <input
              id="c-prenom"
              className={champ}
              autoComplete="given-name"
              value={prenom}
              onChange={(e) => setPrenom(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="c-nom" className={label}>
              Nom *
            </label>
            <input
              id="c-nom"
              className={champ}
              autoComplete="family-name"
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor="c-email" className={label}>
            Adresse e-mail *
          </label>
          <input
            id="c-email"
            className={champ}
            type="email"
            autoComplete="email"
            placeholder="vous@exemple.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="c-tel" className={label}>
            Téléphone portable *
          </label>
          <input
            id="c-tel"
            className={champ}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="6XX XX XX XX"
            value={telephone}
            onChange={(e) => setTelephone(e.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="c-specialite" className={label}>
            Spécialité *
          </label>
          <select
            id="c-specialite"
            className={`${champ} ${specialite ? "" : "text-muted-soft"}`}
            value={specialite}
            onChange={(e) => setSpecialite(e.target.value)}
            required
          >
            <option value="" disabled>
              Choisissez votre spécialité…
            </option>
            {specialites.map((s) => (
              <option key={s} value={s} className="text-ink">
                {s}
              </option>
            ))}
            <option value="Autre" className="text-ink">
              Autre
            </option>
          </select>
        </div>

        <p className="text-[12px] text-muted">* Champs obligatoires</p>

        <button
          type="submit"
          disabled={enCours}
          className="ui-btn flex w-full items-center justify-center gap-2 rounded-[11px] bg-teal px-6 py-[14px] text-[15px] font-bold text-white transition-colors hover:bg-teal-hover disabled:opacity-60"
        >
          {enCours ? "Envoi…" : "Valider votre demande"}
        </button>

        <p className="flex items-start gap-2 pt-1 text-[12px] leading-relaxed text-muted">
          <span aria-hidden>💬</span>
          <span>
            Nos conseillers sont là pour vous aider à choisir l’offre la plus adaptée à votre
            activité.
          </span>
        </p>
      </form>
    </div>
  );
}
