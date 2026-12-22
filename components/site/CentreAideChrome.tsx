import Link from "next/link";
import Logo from "@/components/site/Logo";

/**
 * Habillage du centre d'aide — repris de la maquette de référence.
 *
 * Le centre d'aide est volontairement autonome : son propre bandeau (logo,
 * langue, « Aller au site ») au lieu de la barre de navigation du site, afin
 * qu'il forme un espace à part, comme un centre d'assistance dédié. On ne
 * propose ici QUE ce que le produit sait faire : WhatsApp (un vrai numéro) et
 * l'e-mail de contact déjà utilisé ailleurs sur le site. Aucune promesse de
 * chat en direct, de téléphone support, etc. — rien qui n'existe pas.
 */

/** Numéro WhatsApp de l'assistance (format international, sans le « + »). */
export const WHATSAPP_NUMERO = "33764063541";
export const WHATSAPP_AFFICHE = "+33 7 64 06 35 41";
export const WHATSAPP_LIEN = `https://wa.me/${WHATSAPP_NUMERO}`;
/** E-mail de contact public (le même que /maintenance et /protection-donnees). */
export const EMAIL_CONTACT = "contact@docteur224.com";

/**
 * Bandeau haut, bleu, commun à toutes les pages du centre d'aide.
 * `children` : le contenu posé SOUS la barre, dans le même bloc bleu (titre +
 * recherche de la page d'accueil du centre d'aide). Les pages de catégorie ne
 * passent rien : seule la barre reste.
 */
export function CentreAideHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="bg-[linear-gradient(160deg,var(--blue)_0%,var(--blue-deep)_100%)] text-white">
      <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-3 px-4 py-4 md:px-8">
        <Logo hauteur={40} surFonce />
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-[12.5px] font-bold">
            FR <span aria-hidden>⌄</span>
          </span>
          <Link
            href="/"
            className="rounded-lg bg-white/15 px-3.5 py-2 text-[13px] font-bold transition-colors hover:bg-white/25"
          >
            Aller au site
          </Link>
        </div>
      </div>
      {children}
    </header>
  );
}

/**
 * Pied du centre d'aide : « Vous ne trouvez pas… » + WhatsApp.
 * Reproduit le bas de la maquette, cantonné à nos vrais canaux de contact.
 */
export function CentreAideFooter() {
  return (
    <footer className="mt-10 border-t border-line bg-white">
      <div className="mx-auto max-w-[1180px] px-4 py-10 md:px-8">
        <div className="flex flex-col items-start justify-between gap-5 md:flex-row md:items-center">
          <div>
            <h2 className="text-[20px] font-extrabold text-ink md:text-[22px]">
              Vous ne trouvez pas ce que vous cherchez&nbsp;?
            </h2>
            <p className="mt-1.5 text-[14px] text-muted">
              Écrivez-nous sur WhatsApp ou par e-mail, nous vous répondons.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <a
              href={WHATSAPP_LIEN}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-blue px-[18px] py-[12px] text-[14px] font-bold text-white transition-colors hover:bg-blue-deep"
            >
              <span aria-hidden>💬</span> Discuter avec nous
            </a>
            <a
              href={`mailto:${EMAIL_CONTACT}`}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-deep px-[18px] py-[12px] text-[14px] font-bold text-white transition-colors hover:opacity-90"
            >
              <span aria-hidden>✉️</span> Envoyer un e-mail
            </a>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center gap-3 border-t border-line pt-6 text-center sm:flex-row sm:justify-center">
          <span className="text-[14px] font-semibold text-muted">
            Besoin d’aide&nbsp;? Notre assistance est aussi disponible par WhatsApp.
          </span>
          <a
            href={WHATSAPP_LIEN}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-2 text-[14px] font-bold text-white transition-opacity hover:opacity-90"
          >
            <span aria-hidden>💬</span> Écrire sur WhatsApp : {WHATSAPP_AFFICHE}
          </a>
        </div>

        <p className="mt-8 text-center text-[12px] text-muted-soft">
          © 2026 Docteur 224 · Conakry, Guinée
        </p>
      </div>
    </footer>
  );
}
