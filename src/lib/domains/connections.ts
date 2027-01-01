import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { paymentsMode } from '@/lib/payments/config';
import type { TenantRow } from '@/lib/data/tenant';
import { runGoLiveChecks, summarizeGoLive } from '@/lib/golive';
import { getDomainConfig } from './config';
import { getEmailStatus } from './email-status';
import { listDomains, type DomainRow } from './store';

/**
 * Les quatre lignes du Centre de connexion. Chaque état est calculé à l'ouverture de la page : rien n'est « déclaré », tout est vérifié.
 *   ok   = tout est bon (coche verte) · warn = presque, une action est attendue · todo = pas encore commencé
 */
export type ConnectionState = 'ok' | 'warn' | 'todo';
export type ConnectionKey = 'payments' | 'domain' | 'email' | 'golive';
export type ConnectionRow = {
  key: ConnectionKey;
  title: string;
  state: ConnectionState;
  summary: string;
  next: string | null;
  link?: { label: string; href: string };
  checks?: { label: string; ok: boolean }[];
};

export type ConnectionsData = { rows: ConnectionRow[]; domains: DomainRow[]; publicUrl: string; hostingManual: boolean };

/** Adresse publique actuelle du snack (domaine principal vérifié, sinon adresse générique, sinon adresse de la plateforme). */
export function publicAddress(slug: string, domains: DomainRow[]): string {
  const cfg = getDomainConfig();
  // seulement un domaine qui répond vraiment (actif chez l'hébergeur)
  const custom = domains.filter((d) => d.kind === 'custom' && d.status === 'verified' && d.hosting_state === 'ok').sort((a, b) => Number(b.is_primary) - Number(a.is_primary))[0];
  if (custom) return `https://${custom.domain}`;
  if (cfg.rootDomain) return `https://${slug}.${cfg.rootDomain}`;
  return `${cfg.siteOrigin ?? 'http://localhost:3210'}/fr/${slug}`;
}

export async function loadConnections(tenant: TenantRow, slug: string): Promise<ConnectionsData> {
  const admin = createSupabaseAdminClient();
  const [{ data: pay }, domains, email, goLiveResults] = await Promise.all([
    admin.from('tenant_payments').select('stripe_account_id, charges_enabled').eq('tenant_id', tenant.id).maybeSingle(),
    listDomains(tenant.id),
    getEmailStatus(tenant.id),
    // le registre des contrôles de mise en ligne (src/lib/golive) : le même que la console et la page « Mise en ligne »
    runGoLiveChecks(admin, tenant.id).catch(() => []),
  ]);

  // ---- Paiement
  const mode = paymentsMode();
  let payments: ConnectionRow;
  const settings = `/admin/${slug}/settings`;
  if (mode === 'off') {
    payments = { key: 'payments', title: 'Paiement en ligne', state: 'todo', summary: 'Le paiement en ligne n’est pas configuré sur ce serveur : vos clients paient au comptoir.', next: 'Winorder doit renseigner les clés Stripe du serveur.', link: { label: 'Voir les réglages de paiement', href: settings } };
  } else if (mode === 'demo') {
    payments = { key: 'payments', title: 'Paiement en ligne', state: 'warn', summary: 'Mode démonstration : une fausse carte, aucun vrai débit.', next: 'Pour encaisser pour de vrai, Winorder branche les clés Stripe du serveur et votre compte.', link: { label: 'Voir les réglages de paiement', href: settings } };
  } else if (pay?.stripe_account_id && pay.charges_enabled) {
    payments = tenant.pay_online_enabled
      ? { key: 'payments', title: 'Paiement en ligne', state: 'ok', summary: 'Votre compte Stripe est prêt et le paiement en ligne est ouvert à vos clients (carte, Apple Pay, Google Pay).', next: null, link: { label: 'Réglages de paiement', href: settings } }
      : { key: 'payments', title: 'Paiement en ligne', state: 'warn', summary: 'Votre compte Stripe est prêt, mais le paiement en ligne n’est pas encore ouvert à vos clients.', next: 'Activez « Paiement en ligne » dans vos réglages.', link: { label: 'Ouvrir les réglages', href: settings } };
  } else if (pay?.stripe_account_id) {
    payments = { key: 'payments', title: 'Paiement en ligne', state: 'warn', summary: 'Votre compte Stripe existe, mais Stripe attend encore des informations (identité, compte bancaire).', next: 'Terminez la démarche chez Stripe, puis touchez « Actualiser » dans les réglages de paiement.', link: { label: 'Terminer la démarche', href: settings } };
  } else {
    payments = { key: 'payments', title: 'Paiement en ligne', state: 'todo', summary: 'Aucun compte Stripe n’est encore relié à votre restaurant. L’argent des paiements en ligne arrivera directement sur votre compte bancaire.', next: 'Winorder crée votre compte Stripe avec vous (5 minutes).', link: { label: 'Voir les réglages de paiement', href: settings } };
  }

  // ---- Domaine
  const custom = domains.filter((d) => d.kind === 'custom');
  const verified = custom.find((d) => d.status === 'verified');
  const waiting = custom.find((d) => d.status !== 'verified');
  const url = publicAddress(slug, domains);
  let domain: ConnectionRow;
  if (verified && verified.hosting_state !== 'ok') {
    domain = { key: 'domain', title: 'Nom de domaine', state: 'warn', summary: `${verified.domain} est vérifié, mais il n’est pas encore actif chez l’hébergeur.`, next: verified.hosting_state === 'manual' ? 'L’équipe Winorder l’ajoute à l’hébergeur (en général sous un jour ouvré).' : (verified.hosting_error ?? 'Touchez « Vérifier maintenant » pour relire l’état.') };
  } else if (verified) {
    domain = { key: 'domain', title: 'Nom de domaine', state: 'ok', summary: `Votre site répond sur ${verified.domain}.`, next: null };
  } else if (waiting) {
    domain = { key: 'domain', title: 'Nom de domaine', state: 'warn', summary: `${waiting.domain} attend votre configuration chez votre hébergeur de domaine.`, next: 'Ajoutez les enregistrements indiqués ci-dessous, puis touchez « Vérifier maintenant ».' };
  } else {
    domain = { key: 'domain', title: 'Nom de domaine', state: 'ok', summary: `Votre site est en ligne sur ${url.replace(/^https?:\/\//, '')}.`, next: 'Facultatif : vous pouvez ajouter votre propre nom de domaine (par exemple commande.monrestaurant.fr).' };
  }

  // ---- E-mails
  const emailRow: ConnectionRow = {
    key: 'email',
    title: 'E-mails automatiques',
    state: email.state === 'ready' ? 'ok' : email.state === 'partial' ? 'warn' : 'todo',
    summary: email.summary,
    next: email.next,
    link: { label: 'Régler mes e-mails', href: `/admin/${slug}/settings` },
  };

  // ---- Mise en ligne : l'état du snack + le registre des contrôles (bloquants d'abord)
  const summary = summarizeGoLive(goLiveResults);
  const pending = [...summary.blockers, ...summary.warnings];
  const checks = [...pending.slice(0, 6).map((r) => ({ label: r.label, ok: false })), ...(goLiveResults.length ? [{ label: `${summary.passed} contrôle${summary.passed > 1 ? 's' : ''} sur ${summary.total} réussi${summary.passed > 1 ? 's' : ''}`, ok: summary.ready }] : [])];
  const goLivePage = { label: 'Voir la liste complète', href: `/admin/${slug}/mise-en-ligne` };
  let golive: ConnectionRow;
  if (tenant.status === 'live') {
    golive = { key: 'golive', title: 'Mise en ligne', state: summary.warnings.length ? 'warn' : 'ok', summary: summary.warnings.length ? `Votre restaurant est en ligne. ${summary.warnings.length} point${summary.warnings.length > 1 ? 's' : ''} à améliorer.` : 'Votre restaurant est en ligne : vos clients peuvent commander.', next: summary.warnings.length ? 'Ces points ne bloquent rien, mais ils améliorent votre site.' : null, link: summary.warnings.length ? goLivePage : undefined, checks: summary.warnings.length ? checks : undefined };
  } else if (tenant.status === 'pending_review') {
    golive = { key: 'golive', title: 'Mise en ligne', state: 'warn', summary: 'Winorder vérifie votre restaurant avant de l’ouvrir au public.', next: 'Rien à faire : vous serez prévenu dès l’ouverture.', link: goLivePage, checks };
  } else if (tenant.status === 'suspended') {
    golive = { key: 'golive', title: 'Mise en ligne', state: 'warn', summary: 'Votre restaurant est suspendu par Winorder : il n’est pas visible.', next: 'Contactez le support pour en connaître la raison.', link: { label: 'Écrire au support', href: `/support/${slug}` } };
  } else {
    golive = {
      key: 'golive',
      title: 'Mise en ligne',
      state: summary.ready ? 'warn' : 'todo',
      summary: summary.ready ? 'Tout ce qui bloque est réglé : votre restaurant peut être soumis à Winorder pour ouverture.' : `Votre restaurant n’est pas encore ouvert au public : ${summary.blockers.length} point${summary.blockers.length > 1 ? 's' : ''} à régler.`,
      next: summary.ready ? 'Demandez l’ouverture à Winorder depuis « Aide et support ».' : 'Réglez les points ci-dessous.',
      link: goLivePage,
      checks,
    };
  }

  return { rows: [payments, domain, emailRow, golive], domains, publicUrl: url, hostingManual: !process.env.VERCEL_API_TOKEN || !process.env.VERCEL_PROJECT_ID };
}
