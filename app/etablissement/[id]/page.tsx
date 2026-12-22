import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import TopNav from "@/components/site/TopNav";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import CarteLocalisation from "@/components/site/CarteLocalisation";
import PartageSocial from "@/components/site/PartageSocial";
import AvatarMedecin from "@/components/site/AvatarMedecin";
import GalerieEtablissement, { type PhotoEtab } from "@/components/site/GalerieEtablissement";
import {
  chargerEtablissementDetail,
  chargerMedecinsDeEtablissement,
  chargerPhotosPro,
  chargerProchainesDispos,
  nomComplet,
} from "@/lib/donnees";
import { formatDateRelative, versISO } from "@/lib/dates";

/*
 * Fiche publique d'un établissement — page premium ouverte depuis « Établissements
 * en vedette » (accueil) et la recherche.
 *
 * Elle REMPLACE l'ancien overlay minimal (logo + 2 stats + un bouton qui quittait
 * la page vers /resultats) : désormais le patient trouve, sans quitter la page,
 * la photo, la présentation, les coordonnées, la localisation ET la liste des
 * médecins de l'établissement avec leur prochaine disponibilité et un accès
 * direct à la réservation.
 *
 * Pas de note affichée : il n'existe pas encore d'avis d'établissement dans le
 * modèle (voir types/EtablissementDetail). On préfère taire la donnée que d'en
 * inventer une sur une fiche premium.
 */

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const etab = await chargerEtablissementDetail(id);
  if (!etab) return { title: "Établissement introuvable | Docteur 224" };
  const lieu = [etab.quartier, etab.ville].filter(Boolean).join(", ");
  return {
    title: `${etab.nom} — ${etab.type}${lieu ? ` à ${lieu}` : ""} | Docteur 224`,
    description:
      etab.description ||
      `${etab.type} à ${lieu || "Conakry"}. Découvrez ses médecins et prenez rendez-vous en ligne.`,
  };
}

/** Normalise une URL saisie sans protocole (« exemple.com » → « https://… »). */
function urlSite(valeur: string): string {
  return /^https?:\/\//i.test(valeur) ? valeur : `https://${valeur}`;
}

/** Libellé court du site, sans protocole ni « www. » ni barre finale. */
function labelSite(valeur: string): string {
  return valeur.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
}

export default async function FicheEtablissement({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const etab = await chargerEtablissementDetail(id);
  if (!etab) notFound();

  const [medecins, galerie] = await Promise.all([
    chargerMedecinsDeEtablissement(etab.id),
    chargerPhotosPro(etab.id, "etablissement"),
  ]);
  const dispos = await chargerProchainesDispos(
    medecins.map((m) => m.id),
    14
  );

  // Galerie affichée : la photo principale d'abord, puis les photos déposées,
  // sans doublon d'URL (la principale est parfois aussi dans la galerie).
  const photos: PhotoEtab[] = [];
  const vues = new Set<string>();
  if (etab.photoUrl) {
    photos.push({ id: "principale", url: etab.photoUrl, legende: "" });
    vues.add(etab.photoUrl);
  }
  for (const p of galerie) {
    if (vues.has(p.url)) continue;
    vues.add(p.url);
    photos.push(p);
  }

  const lieu = [etab.quartier, etab.ville].filter(Boolean).join(" · ");
  const adresseComplete =
    [etab.adresse, etab.quartier, etab.ville].filter(Boolean).join(", ") || lieu;
  const aujourdHui = versISO(new Date());

  const nbSpecialites = new Set(medecins.map((m) => m.specialite).filter(Boolean)).size;
  const nbDispoAujourdhui = medecins.filter(
    (m) => dispos.get(m.id)?.jour === aujourdHui
  ).length;

  const telBrut = etab.telephone.replace(/\s/g, "");
  const lienItineraire = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${etab.nom} ${etab.quartier} ${etab.ville}`.trim()
  )}`;

  /** Étiquette de disponibilité d'un médecin, d'après son vrai prochain créneau. */
  function dispoDe(mid: string): { texte: string; aujourdhui: boolean } | null {
    const d = dispos.get(mid);
    if (!d) return null;
    if (d.jour === aujourdHui)
      return { texte: `Dispo aujourd’hui · ${d.heure}`, aujourdhui: true };
    return {
      texte: `Dès ${formatDateRelative(d.jour).toLowerCase()} · ${d.heure}`,
      aujourdhui: false,
    };
  }

  /* ============================ Fragments partagés ============================ */

  const badgeType = (
    <span className="inline-flex items-center rounded-full bg-teal-soft px-[11px] py-1 text-[12px] font-bold text-blue">
      {etab.type}
    </span>
  );

  const actions = (
    <div className="flex flex-wrap items-center gap-2.5">
      {telBrut && (
        <a
          href={`tel:${telBrut}`}
          className="inline-flex items-center gap-2 rounded-xl bg-teal px-[16px] py-[11px] text-[13.5px] font-bold text-white transition-colors hover:bg-teal-hover"
        >
          📞 Appeler
        </a>
      )}
      <a
        href={lienItineraire}
        target="_blank"
        rel="noopener"
        className="inline-flex items-center gap-2 rounded-xl border-[1.5px] border-line bg-white px-[16px] py-[11px] text-[13.5px] font-bold text-blue transition-colors hover:bg-bg"
      >
        🧭 Itinéraire
      </a>
      {etab.siteWeb && (
        <a
          href={urlSite(etab.siteWeb)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-xl border-[1.5px] border-line bg-white px-[16px] py-[11px] text-[13.5px] font-bold text-blue transition-colors hover:bg-bg"
        >
          🌐 Site web
        </a>
      )}
      <PartageSocial titre={`${etab.nom} — ${etab.type} sur Docteur 224`} compact />
    </div>
  );

  const stats = (
    <div className="grid grid-cols-3 overflow-hidden rounded-2xl border border-line bg-white">
      <div className="px-3 py-4 text-center">
        <b className="block text-[22px] font-extrabold text-blue">{etab.nbMedecins}</b>
        <small className="text-[11.5px] font-semibold text-muted">
          {etab.nbMedecins > 1 ? "Médecins" : "Médecin"}
        </small>
      </div>
      <div className="border-x border-line px-3 py-4 text-center">
        <b className="block text-[22px] font-extrabold text-blue">{nbSpecialites}</b>
        <small className="text-[11.5px] font-semibold text-muted">
          {nbSpecialites > 1 ? "Spécialités" : "Spécialité"}
        </small>
      </div>
      <div className="px-3 py-4 text-center">
        <b className="block text-[22px] font-extrabold text-green">{nbDispoAujourdhui}</b>
        <small className="text-[11.5px] font-semibold text-muted">Dispo. aujourd’hui</small>
      </div>
    </div>
  );

  const coordonnees =
    telBrut || etab.email || etab.siteWeb ? (
      <div className="overflow-hidden rounded-2xl border border-line bg-white">
        {telBrut && (
          <a
            href={`tel:${telBrut}`}
            className="flex items-center gap-3 px-4 py-[13px] text-[13.5px] transition-colors hover:bg-bg"
          >
            <span className="w-5 flex-none text-center" aria-hidden>
              📞
            </span>
            <span className="min-w-0">
              <b className="block font-bold">{etab.telephone}</b>
              <small className="text-xs text-muted">Appeler l’établissement</small>
            </span>
          </a>
        )}
        {etab.email && (
          <a
            href={`mailto:${etab.email}`}
            className="flex items-center gap-3 border-t border-line px-4 py-[13px] text-[13.5px] transition-colors hover:bg-bg"
          >
            <span className="w-5 flex-none text-center" aria-hidden>
              ✉️
            </span>
            <span className="min-w-0">
              <b className="block truncate font-bold">{etab.email}</b>
              <small className="text-xs text-muted">Envoyer un e-mail</small>
            </span>
          </a>
        )}
        {etab.siteWeb && (
          <a
            href={urlSite(etab.siteWeb)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 border-t border-line px-4 py-[13px] text-[13.5px] transition-colors hover:bg-bg"
          >
            <span className="w-5 flex-none text-center" aria-hidden>
              🌐
            </span>
            <span className="min-w-0">
              <b className="block truncate font-bold text-teal">{labelSite(etab.siteWeb)}</b>
              <small className="text-xs text-muted">Visiter le site</small>
            </span>
          </a>
        )}
        <div className="flex items-start gap-3 border-t border-line px-4 py-[13px] text-[13.5px]">
          <span className="w-5 flex-none text-center" aria-hidden>
            📍
          </span>
          <span>
            <b className="block font-bold">{adresseComplete}</b>
            <small className="text-xs text-muted">Adresse</small>
          </span>
        </div>
      </div>
    ) : (
      <div className="flex items-start gap-3 rounded-2xl border border-line bg-white px-4 py-[13px] text-[13.5px]">
        <span className="w-5 flex-none text-center" aria-hidden>
          📍
        </span>
        <span>
          <b className="block font-bold">{adresseComplete}</b>
          <small className="text-xs text-muted">Adresse</small>
        </span>
      </div>
    );

  const listeMedecins =
    medecins.length > 0 ? (
      <div className="grid gap-3 sm:grid-cols-2">
        {medecins.map((m) => {
          const d = dispoDe(m.id);
          return (
            <article
              key={m.id}
              className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4"
            >
              <Link href={`/medecin/${m.id}`} className="flex items-center gap-3">
                <AvatarMedecin
                  photoUrl={m.photoUrl}
                  initiales={m.initiales}
                  gradient={m.gradient}
                  taille={54}
                  arrondi={16}
                />
                <span className="min-w-0">
                  <b className="block truncate text-[14px] font-extrabold">{nomComplet(m)}</b>
                  <span className="block truncate text-[12.5px] font-bold text-teal">
                    {m.specialite}
                  </span>
                  {d ? (
                    <span
                      className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        d.aujourdhui ? "bg-green-soft text-green" : "bg-teal-soft text-blue"
                      }`}
                    >
                      🕐 {d.texte}
                    </span>
                  ) : (
                    <span className="mt-1 inline-block text-[11px] font-semibold text-muted">
                      Aucun créneau en ligne
                    </span>
                  )}
                </span>
              </Link>
              <Link
                href={`/medecin/${m.id}/creneaux`}
                className="mt-auto inline-flex items-center justify-center gap-2 rounded-xl bg-teal px-4 py-2.5 text-[13px] font-bold text-white transition-colors hover:bg-teal-hover"
              >
                📅 Prendre rendez-vous
              </Link>
            </article>
          );
        })}
      </div>
    ) : (
      <div className="rounded-2xl border border-dashed border-line bg-white px-4 py-10 text-center">
        <div className="mb-2 text-3xl" aria-hidden>
          🩺
        </div>
        <b className="block text-[14px] font-extrabold">Aucun médecin en ligne pour le moment</b>
        <p className="mt-1 text-[12.5px] text-muted">
          Cet établissement n’a pas encore de praticien réservable sur Docteur 224.
        </p>
      </div>
    );

  const hero = (
    <section className="overflow-hidden rounded-[22px] border border-line bg-white">
      {/* Bandeau au dégradé de l'établissement, avec un filigrane d'icône :
          pas de photo ici (elle vit dans la section « Photos » plus bas). */}
      <div className="relative h-[84px] overflow-hidden md:h-[104px]" style={{ background: etab.gradient }}>
        <span
          className="pointer-events-none absolute -right-2 -top-5 select-none text-[112px] leading-none opacity-[0.16] md:-top-6 md:text-[140px]"
          aria-hidden
        >
          🏥
        </span>
      </div>
      <div className="px-5 pb-5 md:px-7 md:pb-6">
        {/* Le logo chevauche légèrement le bandeau puis le nom passe EN DESSOUS,
            sur sa propre ligne : il ne colle pas au bandeau et le titre ne se
            superpose à rien. */}
        <span
          className="relative -mt-7 grid h-[64px] w-[64px] place-items-center rounded-[18px] border-[3px] border-white bg-white text-[30px] shadow-[0_6px_16px_rgba(16,59,80,.16)] md:-mt-8 md:h-[76px] md:w-[76px]"
          style={{ background: etab.gradient }}
          aria-hidden
        >
          🏥
        </span>
        <div className="mt-3">
          <h1 className="text-[21px] font-extrabold leading-tight tracking-[-0.3px] md:text-[25px]">
            {etab.nom}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {badgeType}
            <span className="inline-flex items-center gap-1 rounded-full bg-green-soft px-[11px] py-1 text-[12px] font-bold text-green">
              ✓ Vérifié
            </span>
            {lieu && (
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-muted">
                📍 {lieu}
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );

  return (
    <div className="min-h-screen bg-bg">
      <TopNav />

      {/* En-tête mobile */}
      <div className="md:hidden">
        <EnTeteMobile retour="/" titre="Établissement" recherche />
      </div>

      {/* Fil d'ariane (web) */}
      <div className="hidden border-b border-line bg-white px-[30px] py-[14px] md:block">
        <div className="mx-auto max-w-[1040px] text-xs font-semibold text-muted">
          <Link href="/">Accueil</Link> › Établissement › {etab.nom}
        </div>
      </div>

      <main className="mx-auto max-w-[1040px] px-4 py-5 pb-28 md:px-[30px] md:py-7 md:pb-12">
        {hero}

        <div className="mt-4 md:mt-5">{actions}</div>

        <div className="mt-4 md:mt-5">{stats}</div>

        {etab.description && (
          <section className="mt-5 rounded-2xl border border-line bg-white p-5 md:p-6">
            <h2 className="mb-2 text-[15px] font-extrabold">À propos</h2>
            <p className="whitespace-pre-line text-[13.5px] leading-[1.65] text-[#3f5360]">
              {etab.description}
            </p>
          </section>
        )}

        <section className="mt-6">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="text-[16px] font-extrabold">
              Médecins de l’établissement{" "}
              <span className="text-[13px] font-bold text-muted">({medecins.length})</span>
            </h2>
          </div>
          {listeMedecins}
        </section>

        <section className="mt-6">
          <h2 className="mb-3 text-[16px] font-extrabold">Coordonnées</h2>
          {coordonnees}
        </section>

        {photos.length > 0 && (
          <section className="mt-6">
            <h2 className="mb-3 text-[16px] font-extrabold">
              Photos{" "}
              {photos.length > 1 && (
                <span className="text-[13px] font-bold text-muted">({photos.length})</span>
              )}
            </h2>
            {/* Vignettes recadrées de taille maîtrisée ; clic = agrandissement. */}
            <GalerieEtablissement photos={photos} nom={etab.nom} />
          </section>
        )}

        <section className="mt-6">
          <h2 className="mb-1 text-[16px] font-extrabold">Localisation</h2>
          <CarteLocalisation
            etablissementNom={etab.nom}
            quartier={etab.quartier}
            ville={etab.ville}
            telephone={etab.telephone}
          />
        </section>
      </main>

      {/* CTA collant (mobile) */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 px-4 py-3 backdrop-blur md:hidden">
        {telBrut ? (
          <a
            href={`tel:${telBrut}`}
            className="flex items-center justify-center gap-2 rounded-xl bg-teal py-[13px] text-[14px] font-bold text-white"
          >
            📞 Appeler l’établissement
          </a>
        ) : (
          <a
            href={lienItineraire}
            target="_blank"
            rel="noopener"
            className="flex items-center justify-center gap-2 rounded-xl bg-teal py-[13px] text-[14px] font-bold text-white"
          >
            🧭 Voir l’itinéraire
          </a>
        )}
      </div>
    </div>
  );
}
