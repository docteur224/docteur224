/**
 * Pied commun du centre d'aide.
 *
 * Les pages du centre d'aide utilisent la navigation principale du site en
 * haut (TopNav / en-tête mobile) ; seul ce pied leur est propre. On n'y
 * propose QUE de vrais canaux : WhatsApp (un vrai numéro) et l'e-mail de
 * contact déjà utilisé ailleurs sur le site. Aucune promesse de chat en
 * direct, de téléphone support, etc. — rien qui n'existe pas.
 */

/** Numéro WhatsApp de l'assistance (format international, sans le « + »). */
export const WHATSAPP_NUMERO = "33764063541";
export const WHATSAPP_AFFICHE = "+33 7 64 06 35 41";
export const WHATSAPP_LIEN = `https://wa.me/${WHATSAPP_NUMERO}`;
/** E-mail de contact public (le même que /maintenance et /protection-donnees). */
export const EMAIL_CONTACT = "contact@docteur224.com";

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
