"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { capitaliser, formatDateLongue } from "@/lib/dates";
import { heureDe } from "@/lib/salle-attente/regles";
import { T } from "@/lib/salle-attente/textes";
import { creerAnnonceur, sonsDe, type Sons } from "@/lib/salle-attente/tv/annonces";
import { creerAudio, type Audio } from "@/lib/salle-attente/tv/audio";
import { dire, ecouter, ecranEtendu, RYTHME_PRESENCE, type PresenceTv } from "@/lib/salle-attente/tv/canal";
import type { EtatTv } from "@/lib/salle-attente/tv/etat";
import s from "./EcranAppel.module.css";

/*
 * L'écran d'appel, dans la fenêtre glissée sur la TV. Il ne lit ni la base, ni
 * l'appareil : il montre ce que la page de l'accueil lui envoie, déjà réduit.
 */

/** Sans nouvelles de l'accueil : le dire, puis ne plus montrer un appel périmé. */
const SILENCE = 15_000;
const PERIME = 10 * 60_000;
const SON_COUPE = "d224-tv-son-coupe";

interface Recu { etat: EtatTv; lueA: number; geste: number; decalage: number; a: number }

const T_TV = T.tv.ecran;
const lieuDe = (x: { cabinet: number | null; medecin: string }) => (x.cabinet ? T.cabinet(x.cabinet) : x.medecin);

export default function EcranAppel({ sons }: { sons: Sons }) {
  const [recu, setRecu] = useState<Recu | null>(null);
  const [maintenant, setMaintenant] = useState<number | null>(null);
  const [son, setSon] = useState<PresenceTv["son"]>("a_demarrer");
  const [plein, setPlein] = useState(false);
  const [remue, setRemue] = useState(false);
  const audio = useRef<Audio | null>(null);
  const presence = useRef<() => void>(() => {});

  /* ---- Échange avec l'accueil ---- */
  useEffect(() => {
    const a = audio.current = creerAudio(sons);
    let coupe = localStorage.getItem(SON_COUPE) === "1";
    const etatSon = (): PresenceTv["son"] => (coupe ? "coupe" : a.contexte.state === "running" ? "actif" : "a_demarrer");
    const annonceur = creerAnnonceur({ carillon: a.carillon, jouer: a.jouer, audible: () => etatSon() === "actif", sons });
    let courant: Recu | null = null;
    let gardees = "";

    const seSignaler = () => {
      setSon(etatSon());
      dire({
        type: "presence", son: etatSon(), etendu: ecranEtendu(),
        annonces: courant?.etat.appels.filter((x) => sonsDe(x, courant!.etat.langues, sons).length > 0).map((x) => x.cle) ?? [],
      });
    };
    presence.current = () => {
      coupe = localStorage.getItem(SON_COUPE) === "1";
      seSignaler();
    };

    const arreter = ecouter((m) => {
      if (m.type === "presence?") return seSignaler();
      if (m.type === "fermer") return window.close();
      if (m.type === "fin") {
        courant = null;
        annonceur.recevoir([], ["fr"]);
        return setRecu(null);
      }
      if (m.type !== "etat") return;
      // Un autre onglet, en retard sur celui-ci : ignoré, sauf si plus personne d'autre ne parle.
      const ancien = courant && Date.now() - courant.a < 8_000 && (m.lueA < courant.lueA || (m.lueA === courant.lueA && m.geste < courant.geste));
      if (ancien) return;
      const avant = courant?.etat.appels.map((x) => x.cle).join();
      courant = { ...m, a: Date.now() };
      setRecu(courant);
      annonceur.recevoir(m.etat.appels, m.etat.langues);
      // L'accueil doit savoir tout de suite si une voix annonce ce patient.
      if (avant !== m.etat.appels.map((x) => x.cle).join()) seSignaler();
      if (gardees !== m.etat.langues.join()) {
        gardees = m.etat.langues.join();
        void a.garder(m.etat.langues);
      }
    });

    const surEcran = () => {
      // La TV débranchée renvoie la fenêtre sur l'ordinateur : ne pas y masquer l'accueil.
      if (ecranEtendu() === false && document.fullscreenElement) void document.exitFullscreen();
      seSignaler();
    };
    const partir = () => dire({ type: "partie" });
    const ecran = window.screen as Screen & Partial<EventTarget>;
    a.contexte.addEventListener("statechange", seSignaler);
    ecran.addEventListener?.("change", surEcran);
    window.addEventListener("pagehide", partir);
    seSignaler();
    const battement = setInterval(surEcran, RYTHME_PRESENCE);
    return () => {
      arreter();
      clearInterval(battement);
      a.contexte.removeEventListener("statechange", seSignaler);
      ecran.removeEventListener?.("change", surEcran);
      window.removeEventListener("pagehide", partir);
      void a.contexte.close();
    };
  }, [sons]);

  /* ---- L'heure, et pas de mise en veille ---- */
  useEffect(() => {
    const battre = () => setMaintenant(Date.now());
    const premier = setTimeout(battre, 0);
    const i = setInterval(battre, 1000);
    let verrou: WakeLockSentinel | null = null;
    // Le navigateur rend la veille dès que la fenêtre est masquée : à redemander au retour.
    const veiller = async () => {
      if (document.visibilityState === "visible" && (!verrou || verrou.released)) {
        verrou = await navigator.wakeLock?.request("screen").catch(() => null) ?? null;
      }
    };
    void veiller();
    const v = setInterval(veiller, 60_000);
    document.addEventListener("visibilitychange", veiller);
    const surPlein = () => setPlein(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", surPlein);
    return () => {
      clearTimeout(premier);
      clearInterval(i);
      clearInterval(v);
      document.removeEventListener("visibilitychange", veiller);
      document.removeEventListener("fullscreenchange", surPlein);
      void verrou?.release();
    };
  }, []);

  /* ---- Les boutons ne se montrent, une fois lancé, que si la souris bouge ---- */
  const minuterie = useRef<ReturnType<typeof setTimeout>>(undefined);
  const remuer = useCallback(() => {
    setRemue(true);
    clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => setRemue(false), 4000);
  }, []);

  const pleinEcran = () => document.documentElement.requestFullscreen?.().catch(() => {});
  const demarrer = async () => {
    localStorage.removeItem(SON_COUPE);
    void pleinEcran();
    await audio.current?.contexte.resume();
    presence.current();
  };
  const basculerSon = () => {
    if (son === "coupe") localStorage.removeItem(SON_COUPE);
    else localStorage.setItem(SON_COUPE, "1");
    void audio.current?.contexte.resume().then(() => presence.current());
    presence.current();
  };

  const silence = recu && maintenant ? maintenant - recu.a : 0;
  const heure = maintenant && maintenant + (recu?.decalage ?? 0);
  const perime = silence > PERIME || (!!recu && !!heure && new Date(heure).toISOString().slice(0, 10) !== recu.etat.date);
  const etat = perime ? null : recu?.etat ?? null;
  const [un, ...autres] = etat?.appels.slice(0, 3) ?? [];
  const pied = recu && silence > SILENCE ? T_TV.perdue(heureDe(recu.a + recu.decalage))
    : etat?.absents.length ? T_TV.absents(etat.absents) : T_TV.accueil;

  return (
    <main className={s.ecran} onPointerMove={remuer}>
      <header className={s.tete}>
        {/* eslint-disable-next-line @next/next/no-img-element -- SVG local, gardé pour s'ouvrir sans réseau. */}
        <img src="/Docteur224_Logos_vectoriels/docteur224-horizontal.svg" alt="Docteur 224" className={s.logo} />
        {heure !== null && (
          <p className={s.quand}>
            <b>{heureDe(heure)}</b>
            <span>{capitaliser(formatDateLongue(new Date(heure).toISOString().slice(0, 10)))}</span>
          </p>
        )}
      </header>

      <div className={s.corps}>
        <section className={s.appels} aria-live="assertive">
          {un ? (
            <div className={s.appel} key={un.cle}>
              {un.ticket && <p className={s.ticket}><span>Ticket</span><b data-long={un.ticket.length > 2 || undefined}>{un.ticket}</b></p>}
              <div className={s.qui}>
                <p>{un.rang > 1 ? T_TV.rappel(un.rang) : T_TV.aVous}</p>
                {un.nom && <h1>{un.nom}</h1>}
                <p className={s.lieu}>{un.cabinet && <b>{T.cabinet(un.cabinet)}</b>}<span>{un.medecin}</span></p>
              </div>
            </div>
          ) : (
            <div className={s.calme}>
              <h1>{T_TV.bienvenue}</h1>
              <p>{T_TV.attendez}</p>
            </div>
          )}
          {autres.map((a) => (
            <div key={a.cle} className={s.autre}>
              {a.ticket && <b className={s.numero}>{a.ticket}</b>}
              <p><span>{T_TV.appeleA(a.heure)}</span>{a.nom && <b>{a.nom}</b>}</p>
              <p className={s.fin}>{a.cabinet && <b>{T.cabinet(a.cabinet)}</b>}<span>{a.medecin}</span></p>
            </div>
          ))}
        </section>

        <section className={s.suite}>
          <h2>{T_TV.ensuite}</h2>
          {etat?.suite.length ? (
            <ol>
              {etat.suite.map((x, i) => (
                <li key={i}>
                  {x.ticket && <b className={s.numero}>{x.ticket}</b>}
                  <p>{x.nom && <b>{x.nom}</b>}<span>{lieuDe(x)}</span></p>
                </li>
              ))}
            </ol>
          ) : <p className={s.personne}>{T_TV.personne}</p>}
        </section>
      </div>

      <footer className={s.pied} data-perdue={silence > SILENCE || undefined}><p>{pied}</p></footer>

      {(son === "a_demarrer" || !plein || remue) && (
        <div className={s.boutons}>
          {son === "a_demarrer" && <button type="button" data-principal onClick={demarrer}>{T_TV.demarrer}</button>}
          {!plein && <button type="button" onClick={pleinEcran}>{T_TV.pleinEcran}</button>}
          {son !== "a_demarrer" && <button type="button" onClick={basculerSon}>{son === "coupe" ? T_TV.remettreSon : T_TV.couperSon}</button>}
        </div>
      )}
    </main>
  );
}
