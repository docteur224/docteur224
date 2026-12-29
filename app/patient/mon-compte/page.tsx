"use client";

import MonCompteVitalis from "@/components/compte/MonCompteVitalis";
import PatientShell from "@/components/patient/PatientShell";

export default function MonComptePatient() {
  return <PatientShell><MonCompteVitalis /></PatientShell>;
}
