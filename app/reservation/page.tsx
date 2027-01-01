import type { Metadata } from "next";
import { redirect } from "next/navigation";
import TopNav from "@/components/site/TopNav";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import FormulaireReservation from "@/components/site/FormulaireReservation";
import BookingStepsAnime from "@/components/site/BookingStepsAnime";
import { creneauReservable } from "@/lib/dates";

const ETAPES_RDV = ["Créneau", "Confirmation", "Terminé"];
import { chargerEtablissementParId, chargerMedecinParId, nomComplet } from "@/lib/donnees";

export const metadata: Metadata = {
  title: "Confirmer le rendez-vous | Docteur 224",
};

/*
 * Écran de réservation — fil d'étapes puis récapitulatif du créneau. Le
 * récapitulatif ne porte aucun tarif : le prix dépend du soin choisi et du
 * lieu, et n'est annoncé qu'une fois ces deux choix faits, dans le
 * formulaire. Celui-ci enchaîne lieu, motif, bénéficiaire, précisions et
 * bandeau « réservation gratuite / paiement sur place ».
 */
export default async function Reservation({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const medecinId = typeof sp.medecin === "string" ? sp.medecin : "";
  const date = typeof sp.date === "string" ? sp.date : "";
  const heure = typeof sp.heure === "string" ? sp.heure : "";

  const medecin = await chargerMedecinParId(medecinId);
  if (!medecin || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(heure)) {
    redirect("/");
  }
  // Masquer le créneau dans la grille ne suffit pas : l'URL peut être forgée
  // ou simplement rouverte plus tard. On revalide le délai de prévenance ici
  // et on renvoie vers la fiche, dont la grille ne montrera plus ce créneau.
  if (!creneauReservable(date, heure)) {
    redirect(`/medecin/${medecinId}`);
  }
  const etab = await chargerEtablissementParId(medecin.etablissementId);
  // Comme sur la fiche : l'adresse part de ce que le médecin a saisi, pas
  // de l'établissement — un praticien indépendant n'en a pas.
  const adresseCabinet =
    [
      medecin.quartier && `Quartier ${medecin.quartier}`,
      medecin.commune,
      medecin.ville || etab?.ville,
    ]
      .filter(Boolean)
      .join(" · ") || medecin.ville;

  return (
    <div className="min-h-screen bg-bg">
      <TopNav minimale />

      <div className="mx-auto w-full max-w-[680px] md:px-[30px] md:py-[34px]">
        {/* ===== Mobile : appbar + récapitulatif (écran « reservation » de la maquette mobile) ===== */}
        <div className="md:hidden">
          <EnTeteMobile retour={`/medecin/${medecin.id}/creneaux`} titre="Confirmer le rendez-vous" />
          <div className="pad" style={{ paddingTop: 14, paddingBottom: 0 }}>
            <BookingStepsAnime steps={ETAPES_RDV} current={1} />
          </div>
          {/* Le récapitulatif est désormais rendu comme un ticket par
              FormulaireReservation (il dépend de l'état connecté). */}
        </div>

        {/* Fil d'étapes (animé à l'affichage) */}
        <div className="mx-auto mb-[26px] hidden max-w-[420px] md:block">
          <BookingStepsAnime steps={ETAPES_RDV} current={1} />
        </div>

        {/* Le récapitulatif (ticket) est rendu par FormulaireReservation :
            il porte le cadenas qui s'ouvre une fois le patient connecté. */}

        {/* Lieu, « Pour qui ? » (moi-même ou un proche), motif et confirmation */}
        <FormulaireReservation
          medecinId={medecin.id}
          medecinNom={nomComplet(medecin)}
          specialite={medecin.specialite}
          lieuService={etab?.nom ?? "Cabinet du praticien"}
          date={date}
          heure={heure}
          tarif={medecin.tarifConsultation}
          adresseCabinet={adresseCabinet}
          visiteDomicile={medecin.visiteDomicile}
          zoneDomicile={medecin.zoneDomicile}
          tarifs={medecin.tarifs}
        />
      </div>
    </div>
  );
}
