import { NextResponse } from "next/server";
import cloudinary from "@/lib/cloudinary";
import { verifierAdmin } from "@/lib/gardes-serveur";

/*
 * Logo du widget : pose le fichier chez Cloudinary et rend son adresse, que
 * l'onglet « Apparence » range ensuite dans les réglages. Pas de SVG : il peut
 * contenir du script.
 */
const TAILLE_MAX = 2 * 1024 * 1024;
const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(requete: Request) {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const fichier = (await requete.formData().catch(() => null))?.get("image");
  if (!(fichier instanceof File)) return NextResponse.json({ erreur: "Aucun fichier reçu." }, { status: 400 });
  if (!TYPES.has(fichier.type)) {
    return NextResponse.json({ erreur: "Format non accepté. Utilisez un JPEG, un PNG ou un WebP." }, { status: 400 });
  }
  if (fichier.size > TAILLE_MAX) {
    return NextResponse.json({ erreur: "Image trop lourde (2 Mo maximum)." }, { status: 400 });
  }
  const octets = Buffer.from(await fichier.arrayBuffer());
  try {
    const url = await new Promise<string>((resoudre, rejeter) => {
      cloudinary.uploader
        .upload_stream(
          {
            folder: "docteur224/chatbot",
            resource_type: "image",
            transformation: [{ width: 256, height: 256, crop: "limit" }, { quality: "auto", fetch_format: "auto" }],
          },
          (erreur, r) => (erreur || !r ? rejeter(erreur ?? new Error("Envoi échoué")) : resoudre(r.secure_url))
        )
        .end(octets);
    });
    return NextResponse.json({ url });
  } catch {
    return NextResponse.json({ erreur: "L’envoi de l’image a échoué. Réessayez." }, { status: 502 });
  }
}
