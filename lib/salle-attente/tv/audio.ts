/*
 * Le son de la TV. Le carillon est fabriqué par le navigateur : il marche sans
 * fichier et sans réseau. Les voix sont des enregistrements ; le service worker
 * les garde sur l'appareil.
 */
import type { Sons } from "@/lib/salle-attente/tv/annonces";

export function creerAudio(sons: Sons) {
  const contexte = new AudioContext();
  /** Une voix publiée donne son adresse ; un fichier de `public/sons`, sa version. */
  const adresse = (son: string) => (sons[son].startsWith("/") ? sons[son] : `/sons/${son}.mp3?v=${sons[son]}`);

  /** Attend la fin d'une source, sans rester bloqué si le son est suspendu entre-temps. */
  const finDe = (source: AudioScheduledSourceNode, secondes: number) => new Promise<void>((ok) => {
    source.onended = () => ok();
    setTimeout(ok, secondes * 1000 + 500);
  });

  return {
    contexte,
    /** Deux notes, « ding dong ». */
    async carillon() {
      const debut = contexte.currentTime + 0.05;
      const note = (hertz: number, a: number, duree: number) => {
        const volume = contexte.createGain();
        volume.connect(contexte.destination);
        volume.gain.setValueAtTime(0, debut + a);
        volume.gain.linearRampToValueAtTime(0.5, debut + a + 0.02);
        volume.gain.exponentialRampToValueAtTime(0.001, debut + a + duree);
        const onde = contexte.createOscillator();
        onde.frequency.value = hertz;
        onde.connect(volume);
        onde.start(debut + a);
        onde.stop(debut + a + duree);
        return onde;
      };
      note(659.25, 0, 1);
      await finDe(note(523.25, 0.55, 1.4), 2);
    },
    /** Un enregistrement. Absent ou illisible : ignoré. */
    async jouer(son: string) {
      try {
        const lu = await fetch(adresse(son));
        if (!lu.ok) return;
        const piste = await contexte.decodeAudioData(await lu.arrayBuffer());
        const source = contexte.createBufferSource();
        source.buffer = piste;
        source.connect(contexte.destination);
        source.start();
        await finDe(source, piste.duration);
      } catch { /* L'annonce suivante reste possible. */ }
    },
    /** Fait garder d'avance les enregistrements de ces langues, sans se presser. */
    async garder(langues: readonly string[]) {
      for (const son of Object.keys(sons)) {
        if (langues.includes(son.split("/")[0])) await fetch(adresse(son)).catch(() => {});
      }
    },
  };
}
export type Audio = ReturnType<typeof creerAudio>;
