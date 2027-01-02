import s from "./SplashScreen.module.css";
import { SPLASH_SYMBOLE_INNER } from "./splash-symbole";

/*
 * Écran de lancement de l'application installée (anim 44). Placé en tout
 * premier dans <body>. Il ne s'affiche QUE dans l'app installée
 * (display-mode: standalone), une seule fois par ouverture, et jamais en
 * prefers-reduced-motion : un visiteur web classique ne le voit jamais.
 *
 * Déroulé : le logo apparaît au centre (sur le même fond blanc que l'écran de
 * lancement d'Android) avec un battement doux, une vague bleue l'efface depuis
 * le centre, le nom « Docteur 224 » se dévoile, puis le logo se range dans
 * l'en-tête pendant que le contenu monte. Repères posés sur l'accueil :
 *   data-splash-hero  sur le bloc bleu du haut
 *   data-splash-logo  sur le logo de l'en-tête
 *   data-splash-rise  sur les blocs qui doivent monter
 * Sans ces repères, le splash se contente d'un fondu — aucune régression.
 *
 * Le gros logo central est le vrai symbole de marque (réseau + silhouette +
 * nœuds), inliné pour animer deux pièces : une LUMIÈRE qui remonte le tube
 * (bande claire balayée vers le haut, découpée par la silhouette) et le REPÈRE
 * (le badge coloré) qui BAT comme un cœur. Le logo rangé dans l'en-tête reste
 * servi en image.
 */

const SYMBOLE_CLAIR = "/Docteur224_Logos_vectoriels/docteur224-symbole-simple-fond-sombre.svg";

// Texte brut volontairement : il s'exécute avant React, dès le premier affichage.
const RUN = `function run(box, page, kind, end) {
  var quick = kind === "short", left = false, tries = 0;
  var ease = "cubic-bezier(.65,0,.2,1)", soft = "cubic-bezier(.2,.8,.2,1)";
  var get = function (n) { return box.querySelector("[data-part=" + n + "]"); };
  box.style.setProperty("--k", quick ? 0.5 : 1);

  function out() {
    if (left) return;
    left = true;
    clearTimeout(timer);
    var hero = page.querySelector("[data-splash-hero]");
    var logo = page.querySelector("[data-splash-logo]");
    var all = { fill: "both", easing: ease };
    get("white").style.visibility = "hidden";

    if (!hero) {
      box.animate({ opacity: [1, 0] }, { duration: 260, fill: "forwards" }).onfinish = end;
      return;
    }

    var time = quick ? 420 : 560;
    var b = box.getBoundingClientRect(), h = hero.getBoundingClientRect();
    var round = getComputedStyle(hero).borderBottomLeftRadius || "0px";
    var cut = Math.max(0, b.bottom - h.bottom);
    get("blue").animate(
      { clipPath: ["inset(0px 0px 0px 0px round 0px 0px 0px 0px)", "inset(0px 0px " + cut + "px 0px round 0px 0px " + round + " " + round + ")"] },
      Object.assign({ duration: time }, all)
    );

    if (logo) {
      var a = get("lock").getBoundingClientRect(), c = logo.getBoundingClientRect(), z = c.height / a.height;
      get("lock").animate(
        { transform: ["none", "translate(" + (c.left - a.left) + "px," + (c.top - a.top) + "px) scale(" + z + ")"] },
        Object.assign({ duration: time }, all)
      );
      logo.animate({ opacity: [0, 0] }, { duration: time + 60 });
    }

    get("back").animate({ opacity: [1, 0] }, { duration: 160, delay: time * 0.72, fill: "both" });
    page.querySelectorAll("[data-splash-rise]").forEach(function (el, i) {
      el.animate(
        [{ opacity: 0, transform: "translateY(36px)" }, { opacity: 1, transform: "none" }],
        { duration: 480, delay: time * 0.62 + Math.min(i, 6) * 60, easing: soft, fill: "backwards" }
      );
    });
    box.animate({ opacity: [1, 0] }, { duration: 120, delay: time + 60, fill: "both" }).onfinish = end;
  }

  function ready() {
    if (page.querySelector("[data-splash-hero]") || document.readyState !== "loading" || ++tries > 15) out();
    else timer = setTimeout(ready, 100);
  }

  var timer = setTimeout(ready, quick ? 950 : 1850);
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
    setTimeout(paint, kind === "short" ? 380 : 760);

    root.setAttribute("data-splash", kind);
    var end = function () { root.removeAttribute("data-splash"); };
    ${RUN}
    var begin = function () { run(document.getElementById("splash"), document, kind, end); };
    document.getElementById("splash") ? begin() : new MutationObserver(function (_, o) {
      if (document.getElementById("splash")) { o.disconnect(); begin(); }
    }).observe(root, { childList: true, subtree: true });
  } catch (e) { document.documentElement.removeAttribute("data-splash"); }
})();`;

export default function SplashScreen() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: START }} />
      <div id="splash" className={s.splash} aria-hidden="true">
        <div data-part="white" className={s.white}>
          <svg
            viewBox="0 0 362 470"
            className={s.markDark}
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: SPLASH_SYMBOLE_INNER }}
          />
        </div>
        <div data-part="blue" className={s.blue}>
          <div data-part="back" className={s.back} />
          <div data-part="lock" className={s.lock}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={SYMBOLE_CLAIR} alt="" className={s.markLight} />
            <div className={s.words}>
              <b>Docteur 224</b>
              <span>La santé accessible en Guinée</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
