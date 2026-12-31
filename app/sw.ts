/// <reference lib="webworker" />
/*
 * Service worker « offline-first », pensé pour les connexions lentes ou
 * instables de Guinée. Stratégies de cache DIFFÉRENCIÉES selon la nature de la
 * ressource — c'est le cœur de la fiabilité réseau de la PWA.
 *
 * Règle de sécurité absolue : AUCUNE donnée sensible (authentification,
 * rendez-vous, dossiers patients) ne doit jamais entrer dans le cache. Ces
 * routes sont servies en `NetworkOnly`, sans exception. Les en-têtes
 * `Cache-Control: no-store` posés par next.config les protègent déjà côté
 * navigateur ; ici on ferme la porte aussi côté service worker.
 *
 * Seule exception, et ce n'en est pas une sur les données : la PAGE de la salle
 * d'attente, préparée à la compilation et identique pour tous. Elle doit se
 * rouvrir pendant une coupure. La liste des patients n'y est pas : elle vit
 * dans IndexedDB (lib/salle-attente/hors-ligne).
 *
 * L'ordre des règles compte : Serwist retient la PREMIÈRE qui correspond. Le
 * sensible passe donc en tête.
 */
import {
  CacheableResponsePlugin,
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  type PrecacheEntry,
  Serwist,
  type SerwistGlobalConfig,
  StaleWhileRevalidate,
} from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    // Manifeste de précache injecté au build par @serwist/next (JS/CSS de
    // l'app shell). Absent en développement.
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

// En contexte service worker, le global `self` est un ServiceWorkerGlobalScope.
// On évite de REDÉCLARER la variable globale `self` (ce qui entrerait en
// conflit avec la lib DOM du projet) : on la relit via un cast local typé.
const sw = self as unknown as ServiceWorkerGlobalScope;

const JOUR = 24 * 60 * 60;

/* Routes qui ne doivent JAMAIS être mises en cache : tout ce qui touche à
   l'authentification, aux rendez-vous et aux dossiers médicaux. */
const CHEMINS_SENSIBLES =
  /^\/(connexion|inscription|mot-de-passe-oublie|mes-rendez-vous|espace-[^/]+|patient|reservation|confirmation|desinscription|verifier|api)(\/|$)/;

/* L'écran d'appel de la TV s'y ajoute : vide lui aussi, il s'ouvre sans réseau. */
const PAGES_SALLE = /^\/(espace-(assistant|medecin)\/salle-attente|ecran-appel)\/?$/;

const manifeste = sw.__SW_MANIFEST ?? [];
/* La page hors-ligne change de scripts à chaque version : sans numéro, l'ancienne
   page restait en cache après une mise à jour, avec des scripts disparus. */
const version = [...JSON.stringify(manifeste)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7).toString(36);

/* Pages de contenu public : on les tente sur le réseau, avec repli cache puis
   page hors-ligne si le réseau manque. */
const serwist = new Serwist({
  precacheEntries: [
    ...manifeste,
    // La page hors-ligne doit rester disponible même sans réseau : on la
    // précharge explicitement pour qu'elle serve de repli de navigation.
    { url: "/offline", revision: version },
  ],
  // On ne prend JAMAIS la main sans l'accord de l'utilisateur : le passage à
  // une nouvelle version se fait via le toast (skipWaiting sur demande).
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // 0) La page vide de la salle d'attente → réseau, sinon la copie gardée. Une
    //    redirection vers la connexion n'est jamais gardée (statut autre que 200).
    //    L'en-tête vient de la page elle-même, qui se fait garder d'avance.
    {
      matcher: ({ url, sameOrigin, request }) =>
        sameOrigin && PAGES_SALLE.test(url.pathname) && (request.mode === "navigate" || request.headers.has("x-d224-page")),
      handler: new NetworkFirst({
        cacheName: "d224-salle",
        networkTimeoutSeconds: 5,
        matchOptions: { ignoreSearch: true, ignoreVary: true },
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          { cacheWillUpdate: async ({ response }) => (response.redirected ? null : response) },
          // Une seule copie par page, sans les paramètres de l'adresse.
          { cacheKeyWillBeUsed: async ({ request }) => { const u = new URL(request.url); return u.origin + u.pathname; } },
        ],
      }),
    },
    // 1) Sensible (même origine) → réseau seul, jamais de cache.
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && CHEMINS_SENSIBLES.test(url.pathname),
      handler: new NetworkOnly(),
    },
    // 2) Supabase / toute origine d'authentification → réseau seul.
    {
      matcher: ({ url }) => url.hostname.endsWith(".supabase.co") || url.hostname.endsWith(".supabase.in"),
      handler: new NetworkOnly(),
    },
    // 3) Assets de build immuables (JS/CSS/polices hachés) → cache d'abord.
    {
      matcher: ({ url, sameOrigin, request }) =>
        sameOrigin &&
        (url.pathname.startsWith("/_next/static/") ||
          request.destination === "style" ||
          request.destination === "script" ||
          request.destination === "font"),
      handler: new CacheFirst({
        cacheName: "d224-statique",
        plugins: [
          new CacheableResponsePlugin({ statuses: [0, 200] }),
          new ExpirationPlugin({ maxEntries: 120, maxAgeSeconds: 365 * JOUR }),
        ],
      }),
    },
    // 3 bis) Annonces vocales de la salle d'attente → cache d'abord. Leur adresse
    //    porte la version du fichier ; la TV les joue sans réseau.
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/sons/"),
      handler: new CacheFirst({
        cacheName: "d224-sons",
        plugins: [new CacheableResponsePlugin({ statuses: [200] }), new ExpirationPlugin({ maxEntries: 1200 })],
      }),
    },
    // 4) Images (optimiseur next/image + Cloudinary) → sert le cache et
    //    rafraîchit en arrière-plan. 60 entrées, 30 jours.
    {
      matcher: ({ url, request }) =>
        request.destination === "image" ||
        url.pathname.startsWith("/_next/image") ||
        url.hostname === "res.cloudinary.com",
      handler: new StaleWhileRevalidate({
        cacheName: "d224-images",
        plugins: [
          new CacheableResponsePlugin({ statuses: [0, 200] }),
          new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 30 * JOUR }),
        ],
      }),
    },
    // 5) Navigations de contenu public → réseau d'abord (timeout 3 s), repli
    //    cache, puis page hors-ligne (voir `fallbacks`).
    {
      matcher: ({ request, sameOrigin }) => sameOrigin && request.mode === "navigate",
      handler: new NetworkFirst({
        cacheName: "d224-pages",
        networkTimeoutSeconds: 3,
        plugins: [
          new CacheableResponsePlugin({ statuses: [0, 200] }),
          new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 7 * JOUR }),
        ],
      }),
    },
    // 6) Reste de même origine (données publiques, RSC) → réseau d'abord, court.
    {
      matcher: ({ sameOrigin }) => sameOrigin,
      handler: new NetworkFirst({
        cacheName: "d224-divers",
        networkTimeoutSeconds: 3,
        plugins: [new ExpirationPlugin({ maxEntries: 32, maxAgeSeconds: JOUR })],
      }),
    },
  ],
  // Repli de navigation : si une page publique est injoignable hors-ligne, on
  // sert la page de marque /offline (préchargée ci-dessus).
  fallbacks: {
    entries: [
      {
        url: "/offline",
        matcher: ({ request }) => request.destination === "document",
      },
    ],
  },
});

serwist.addEventListeners();
