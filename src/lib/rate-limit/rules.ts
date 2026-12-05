/**
 * TOUTES les limites de débit de Winorder, au même endroit (une seule vérité, relisible d'un coup d'œil).
 * Principe : strictes contre l'automatique, larges pour les humains. Un snack, c'est un seul Wi-Fi pour toute l'équipe
 * et des clients qui partagent l'adresse d'un opérateur mobile : on ne bloque JAMAIS une adresse seule trop vite.
 */
export type RateRule = { scope: string; limit: number; windowSeconds: number };

const min = (n: number) => n * 60;
const hour = (n: number) => n * 3600;

export const RULES = {
  /* ---- connexion ---- */
  /** Tentatives de connexion par adresse (réussies ou non) : large, car toute l'équipe d'un snack partage la même box. */
  loginIp: { scope: 'login-ip', limit: 60, windowSeconds: min(15) },
  /** Échecs pour un même e-mail depuis une même adresse : le frein principal contre le devinage de mot de passe. */
  loginAccount: { scope: 'login-acct', limit: 8, windowSeconds: min(15) },
  /** Échecs pour un même e-mail, toutes adresses confondues : freine les attaques réparties sans enfermer le vrai propriétaire. */
  loginEmail: { scope: 'login-email', limit: 60, windowSeconds: hour(1) },
  /* ---- double authentification ---- */
  /** Codes faux pour un compte (un code à 6 chiffres ne doit pas pouvoir être deviné). */
  mfaVerify: { scope: 'mfa-verify', limit: 6, windowSeconds: min(10) },
  /** Démarrages d'inscription d'un second facteur. */
  mfaEnroll: { scope: 'mfa-enroll', limit: 10, windowSeconds: hour(1) },
  /* ---- mot de passe ---- */
  /** Mots de passe actuels faux lors d'un changement depuis « Mon compte ». */
  passwordChange: { scope: 'pw-change', limit: 6, windowSeconds: min(15) },
  /** « Mot de passe oublié » par adresse du client. */
  forgotIp: { scope: 'forgot-ip', limit: 10, windowSeconds: hour(1) },
  /** « Mot de passe oublié » pour une même adresse e-mail (protège la boîte de réception de quelqu'un). */
  forgotEmail: { scope: 'forgot-email', limit: 3, windowSeconds: hour(1) },
  /* ---- clients ---- */
  /** Codes promo faux, par snack et par adresse. */
  promoFails: { scope: 'promo-fail', limit: 8, windowSeconds: min(10) },
  /** Tentatives de commande par appareil (en plus des limites anti-abus de createOrder) : large, ne touche que les robots. */
  orderDevice: { scope: 'order-device', limit: 40, windowSeconds: min(10) },
  /** Tentatives de commande par réseau et par snack : très large (un Wi-Fi de snack, un opérateur mobile), vise les inondations. */
  orderNetwork: { scope: 'order-net', limit: 600, windowSeconds: min(10) },
  /* ---- divers ---- */
  /** Rapports de violation de politique de sécurité du navigateur : une même violation n'est notée qu'une fois par heure. */
  cspReport: { scope: 'csp-report', limit: 1, windowSeconds: hour(1) },
  /** Garde-fou sur l'endpoint des rapports eux-mêmes, par adresse. */
  cspReportIp: { scope: 'csp-report-ip', limit: 120, windowSeconds: min(10) },
} as const satisfies Record<string, RateRule>;
