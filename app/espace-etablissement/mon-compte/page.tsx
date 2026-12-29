"use client";

import MonCompteVitalis from "@/components/compte/MonCompteVitalis";
import EtablissementShell from "@/components/etablissement/EtablissementShell";

export default function MonCompteEtablissement() {
  return <EtablissementShell><MonCompteVitalis /></EtablissementShell>;
}
