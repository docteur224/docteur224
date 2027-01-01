import s from "./SplashScreen.module.css";

/*
 * Écran de lancement. À placer en tout premier dans <body>, dans le layout principal.
 * Il ne s'affiche que dans l'app installée, une fois par ouverture.
 *
 * Repères à poser dans la page d'accueil :
 *   data-splash-hero  sur le bloc bleu du haut
 *   data-splash-logo  sur le logo de l'en-tête
 *   data-splash-rise  sur les blocs qui doivent monter (titre, recherche, spécialités…)
 */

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

    // Le bleu remonte et prend la forme exacte du bloc bleu de l'accueil
    var time = quick ? 420 : 560;
    var b = box.getBoundingClientRect(), h = hero.getBoundingClientRect();
    var round = getComputedStyle(hero).borderBottomLeftRadius || "0px";
    var cut = Math.max(0, b.bottom - h.bottom);
    get("blue").animate(
      { clipPath: ["inset(0px 0px 0px 0px round 0px 0px 0px 0px)", "inset(0px 0px " + cut + "px 0px round 0px 0px " + round + " " + round + ")"] },
      Object.assign({ duration: time }, all)
    );

    // Le logo rejoint sa place dans l'en-tête
    if (logo) {
      var a = get("lock").getBoundingClientRect(), c = logo.getBoundingClientRect(), z = c.height / a.height;
      get("lock").animate(
        { transform: ["none", "translate(" + (c.left - a.left) + "px," + (c.top - a.top) + "px) scale(" + z + ")"] },
        Object.assign({ duration: time }, all)
      );
      logo.animate({ opacity: [0, 0] }, { duration: time + 60 });
    }

    // Le fond s'efface, le contenu monte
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
    // Laisse au plus 1,5 s de plus à une connexion lente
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

    // Version complète une fois par jour, version courte ensuite
    var today = new Date().toDateString(), kind = "full";
    try { if (localStorage.getItem("splash-day") === today) kind = "short"; localStorage.setItem("splash-day", today); } catch (e) {}

    // La barre d'état passe du blanc au bleu en même temps que l'écran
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

/** Remplace ce dessin par le vrai logo SVG : même forme et même cadrage que l'icône de l'app. */
function Mark({ light = false }: { light?: boolean }) {
  return (
    <svg viewBox="0 0 860 1075" className={light ? s.markLight : s.markDark}>
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <path strokeWidth="53" d="M170 64C70 84 28 130 28 225C29 300 42 365 60 430M485 84C580 108 609 160 609 225C607 300 585 370 555 440" />
        <path strokeWidth="57" d="M289 765C289 945 390 1045 512 1045C620 1045 705 965 733 885" />
        <circle strokeWidth="55" cx="760" cy="805" r="70" />
      </g>
      <g fill="currentColor">
        <circle cx="210" cy="61" r="58" />
        <circle cx="445" cy="76" r="57" />
        <path d="M36 435C28 450 32 465 36 480C70 575 140 655 230 692C245 701 245 720 246 741C247 757 254 765 262 773H319C330 765 337 750 338 732C340 715 342 703 360 696C450 668 535 585 575 505C581 490 581 475 577 459L532 430C515 433 504 443 498 457C455 550 380 623 302 623C220 623 145 545 113 435C108 423 100 415 85 412Z" />
        <path className={s.pin} fillRule="evenodd" d="M303 547C240 478 183 390 183 323A128 127 0 0 1 439 323C439 390 372 478 303 547ZM311 266A55 55 0 1 0 311 376A55 55 0 1 0 311 266Z" />
      </g>
      {!light && (
        <path className={s.glow} pathLength={1} fill="none" strokeWidth="30" strokeLinecap="round" d="M690 805C690 880 640 1045 512 1045C390 1045 289 945 289 765V655" />
      )}
    </svg>
  );
}

export default function SplashScreen() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: START }} />
      <div id="splash" className={s.splash} aria-hidden="true">
        <div data-part="white" className={s.white}><Mark /></div>
        <div data-part="blue" className={s.blue}>
          <div data-part="back" className={s.back} />
          <div data-part="lock" className={s.lock}>
            <Mark light />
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
