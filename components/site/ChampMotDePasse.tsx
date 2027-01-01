"use client";

import PasswordField from "@/components/site/PasswordField";

/*
 * Champ mot de passe avec œil animé (et jauge de robustesse optionnelle).
 *
 * Un mot de passe saisi à l'aveugle sur mobile est la première cause
 * d'échec d'inscription ; l'œil laisse le relire avant de valider.
 *
 * L'affichage repose désormais sur PasswordField ; ce composant ne fait que
 * conserver l'API existante (valeur / onChange chaîne / variante web ou
 * mobile) et la marge basse (sur mobile elle vit sur `.inp`, elle est donc
 * déplacée sur l'enveloppe pour que l'œil reste centré dans le champ).
 */

const CHAMP_WEB =
  "w-full rounded-xl border border-line bg-white p-[14px] pr-12 text-sm outline-none focus:border-teal";

export default function ChampMotDePasse({
  id,
  valeur,
  onChange,
  placeholder = "••••••••",
  ariaLabel,
  autoComplete = "new-password",
  onKeyDown,
  mobile = false,
  jauge = false,
  regle,
}: {
  id?: string;
  valeur: string;
  onChange: (valeur: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  autoComplete?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  mobile?: boolean;
  /** Jauge de robustesse : à l'inscription et à la réinitialisation, pas à la connexion. */
  jauge?: boolean;
  /** Règle affichée en une phrase sous le champ, avant la saisie. */
  regle?: string;
}) {
  return (
    <div className={mobile ? "" : "mb-3"} style={mobile ? { marginBottom: 11 } : undefined}>
      <PasswordField
        id={id}
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
        className={mobile ? "inp" : CHAMP_WEB}
        style={mobile ? { marginBottom: 0 } : undefined}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoComplete={autoComplete}
        onKeyDown={onKeyDown}
        meter={jauge}
        regle={regle}
      />
    </div>
  );
}
