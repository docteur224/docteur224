import { NextResponse } from "next/server";
import { equipeOuverte } from "@/lib/chatbot/escalade";
import { lireReglages } from "@/lib/chatbot/serveur";
import { clientServiceRole } from "@/lib/gardes-serveur";

/*
 * Ce que le widget a besoin de savoir pour s'afficher — et rien de plus :
 * ni consignes, ni modèle, ni adresse d'alerte.
 *
 * Gardée une minute par le CDN : la route est appelée par chaque visite, et
 * un interrupteur qui agit en une minute suffit.
 */
export async function GET() {
  const r = await lireReglages(clientServiceRole()).catch(() => null);
  const entetes = { "Cache-Control": "public, max-age=0, s-maxage=60" };
  if (!r?.actif) return NextResponse.json({ actif: false }, { headers: entetes });
  return NextResponse.json(
    {
      actif: true,
      accueil: r.message_accueil,
      enLigne: equipeOuverte(r.horaires),
      tempsAttente: r.temps_attente,
      messageHorsLigne: r.message_hors_ligne,
      apparence: r.apparence,
    },
    { headers: entetes }
  );
}
