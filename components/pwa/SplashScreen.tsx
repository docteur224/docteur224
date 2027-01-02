import s from "./SplashScreen.module.css";
import { SPLASH_SYMBOLE_INNER } from "./splash-symbole";

/*
 * Écran de lancement de l'application installée (anim 44). Placé en tout premier
 * dans <body>. Il ne s'affiche QUE dans l'app installée (display-mode:
 * standalone), une seule fois par ouverture, et jamais en prefers-reduced-motion
 * : un visiteur web classique ne le voit jamais.
 *
 * Principe : l'écran de lancement NATIF d'Android est blanc avec le logo teal
 * centré. Ce splash reprend EXACTEMENT ce visuel (fond blanc, même logo centré)
 * pour qu'il n'y ait pas de « deuxième splash » ni de saut de couleur — le logo
 * déjà à l'écran prend simplement vie :
 *   1. une LUMIÈRE remonte le tube du stéthoscope (bande claire balayée,
 *      découpée par la silhouette) ;
 *   2. le REPÈRE (le badge coloré) BAT une fois comme un cœur ;
 *   3. le nom « Docteur 224 » se dévoile, centré sous le logo ;
 *   4. le splash s'efface en fondu et le contenu de l'accueil monte.
 *
 * L'animation ne démarre qu'une fois le splash réellement peint (après la
 * disparition de l'écran natif), via l'attribut html[data-splash-go] posé au
 * premier rendu — sans quoi elle se jouerait, invisible, sous l'écran natif.
 *
 * Repères posés sur l'accueil (facultatifs, aucune régression sans eux) :
 *   data-splash-hero  sur le bloc bleu du haut (sert aussi de signal « prêt »)
 *   data-splash-rise  sur les blocs qui doivent monter à l'apparition
 */

// Texte brut volontairement : il s'exécute avant React, dès le premier affichage.
const RUN = `function run(box, page, root, kind, end) {
  var quick = kind === "short", left = false, tries = 0, timer, safety;
  var soft = "cubic-bezier(.2,.8,.2,1)";

  // Démarre l'animation quand le splash est vraiment à l'écran (après le natif).
  requestAnimationFrame(function () {
    requestAnimationFrame(function () { root.setAttribute("data-splash-go", ""); });
  });

  function out() {
    if (left) return;
    left = true;
    clearTimeout(timer);
    clearTimeout(safety);
    page.querySelectorAll("[data-splash-rise]").forEach(function (el, i) {
      el.animate(
        [{ opacity: 0, transform: "translateY(28px)" }, { opacity: 1, transform: "none" }],
        { duration: 460, delay: Math.min(i, 6) * 55, easing: soft, fill: "backwards" }
      );
    });
    box.animate({ opacity: [1, 0] }, { duration: 380, easing: "ease", fill: "forwards" }).onfinish = end;
  }

  function ready() {
    if (page.querySelector("[data-splash-hero]") || document.readyState === "complete" || ++tries > 20) out();
    else timer = setTimeout(ready, 100);
  }

  timer = setTimeout(ready, quick ? 1600 : 2900);
  safety = setTimeout(out, quick ? 3200 : 4600);
  box.addEventListener("pointerdown", out, { once: true }); // un appui passe l'animation
  return out;
}`;

const START = `(function () {
  try {
    var root = document.documentElement;
    var app = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    if (!app || sessionStorage.getItem("splash") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    sessionStorage.setItem("splash", "1");

    var today = new Date().toDateString(), kind = "full";
    try { if (localStorage.getItem("splash-day") === today) kind = "short"; localStorage.setItem("splash-day", today); } catch (e) {}

    var metas = [].slice.call(document.querySelectorAll('meta[name="theme-color"]'));
    var old = metas.map(function (m) { return m.content; });
    var paint = function (c) { metas.forEach(function (m, i) { m.content = c || old[i]; }); };
    paint("#ffffff");
    setTimeout(paint, kind === "short" ? 1750 : 3300);

    root.setAttribute("data-splash", kind);
    var end = function () { root.removeAttribute("data-splash"); root.removeAttribute("data-splash-go"); };
    ${RUN}
    var begin = function () { run(document.getElementById("splash"), document, root, kind, end); };
    document.getElementById("splash") ? begin() : new MutationObserver(function (_, o) {
      if (document.getElementById("splash")) { o.disconnect(); begin(); }
    }).observe(root, { childList: true, subtree: true });
  } catch (e) { var r = document.documentElement; r.removeAttribute("data-splash"); r.removeAttribute("data-splash-go"); }
})();`;

export default function SplashScreen() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: START }} />
      <div id="splash" className={s.splash} aria-hidden="true">
        <div className={s.col}>
          <svg
            viewBox="0 0 362 470"
            className={s.markDark}
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: SPLASH_SYMBOLE_INNER }}
          />
          <div className={s.words}>
            <b>Docteur 224</b>
            <span>La santé accessible en Guinée</span>
          </div>
        </div>
      </div>
    </>
  );
}
