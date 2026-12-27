"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import AdminShell from "@/components/admin/AdminShell";
import AppelsTraites from "@/components/admin/AppelsTraites";
import PriseRdvCentreAppel from "@/components/admin/PriseRdvCentreAppel";

/*
 * Le centre d'appel, en deux vues : prendre un rendez-vous, et revenir sur
 * ceux qui ont été pris.
 *
 * La vue vit dans l'URL (`?vue=appels`) et non dans un état local : un
 * opérateur qui envoie « regarde ce rendez-vous » à un collègue doit pouvoir
 * lui passer un lien.
 *
 * Aucune permission n'est exigée : celles de la migration 0043 cloisonnent
 * des sections de la console (finance, modération, équipe…), alors que
 * répondre au téléphone est le travail de toute l'équipe. La base dit la même
 * chose : `creer_rdv_centre_appel` ne demande qu'`est_admin()`.
 */
export default function NouveauRdvAdmin() {
  return (
    <AdminShell refondu>
      {/* `useSearchParams` exige une frontière Suspense en rendu statique. */}
      <Suspense fallback={null}>
        <CentreAppel />
      </Suspense>
    </AdminShell>
  );
}

function CentreAppel() {
  return useSearchParams().get("vue") === "appels" ? <AppelsTraites /> : <PriseRdvCentreAppel />;
}
