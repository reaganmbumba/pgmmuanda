import type { NextConfig } from "next";

const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const dev = process.env.NODE_ENV !== "production";

/**
 * Politique de sécurité du contenu : le navigateur ne charge que ce qui vient
 * du site lui-même et de la base Supabase. Une page ne peut pas être affichée
 * dans le cadre d'un autre site (protection contre le « clickjacking »).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Le site public montre les vidéos de la chaîne YouTube de la PGM et ses audios
  `img-src 'self' data: blob: https://i.ytimg.com${supabase ? ` ${supabase}` : ""}`,
  "font-src 'self'",
  `connect-src 'self' https://i.ytimg.com${supabase ? ` ${supabase} ${supabase.replace(/^http/, "ws")}` : ""}`,
  `media-src 'self' blob:${supabase ? ` ${supabase}` : ""}`,
  "frame-src https://www.youtube-nocookie.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const entetes = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // La caméra sert uniquement au scanner de cartes, sur ce site
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

/**
 * Régie vidéo « KCC Pika Pende Studio », version web (dossier public/studio/) : la régie
 * de l'application PC, adaptée au navigateur (voir public/studio/web.js). Il lui faut la caméra, le micro, le
 * partage d'écran, un Worker « blob: » (rythme des images) et un cadre « srcdoc »
 * pour le prompteur. Rien n'est envoyé au serveur.
 */
const cspStudio = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: mediastream:",
  "font-src 'self'",
  // connexion au site jesuiskcciste.com (annonce du direct, invité à distance)
  "connect-src 'self' https://jesuiskcciste.com https://anawpwprqvzxgzcpqqwu.supabase.co wss://anawpwprqvzxgzcpqqwu.supabase.co",
  "frame-src 'self' about:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const entetesStudio = [
  { key: "Content-Security-Policy", value: cspStudio },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), fullscreen=(self), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Robots-Tag", value: "noindex" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Fichiers déposés : 4 Mo au plus (+ marge pour l'enveloppe du formulaire)
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  // Ancienne adresse de l'article, déjà partagée : il vit maintenant dans la liste des actualités
  async redirects() {
    return [{ source: "/actualites/numerique", destination: "/actualites", permanent: false }];
  },
  // La régie vidéo s'ouvre à l'adresse courte /studio
  async rewrites() {
    return [{ source: "/studio", destination: "/studio/index.html" }];
  },
  async headers() {
    return [
      { source: "/((?!fichiers/|studio).*)", headers: entetes },
      { source: "/studio", headers: entetesStudio },
      { source: "/studio/:chemin*", headers: entetesStudio },
      // Les fichiers téléchargés reçoivent leur propre politique (voir app/fichiers/[id]/route.ts)
      { source: "/fichiers/:id", headers: entetes.filter((e) => e.key !== "Content-Security-Policy") },
    ];
  },
};

export default nextConfig;
