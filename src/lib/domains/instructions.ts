/**
 * Ce que le gérant doit faire chez son hébergeur de domaine (OVH, Gandi, GoDaddy, IONOS, Cloudflare…), en mots simples.
 * Module PUR.
 */
import { isApexDomain, relativeName, zoneOf } from './normalize';
import { verifyHost, verifyValue, type DnsTarget } from './dns';

export type DnsRecord = {
  type: 'CNAME' | 'A' | 'TXT';
  /** Nom complet (commande.monsnack.fr). */
  host: string;
  /** Nom relatif à la zone, tel qu'on le saisit chez la plupart des hébergeurs (commande). « @ » = le domaine lui-même. */
  name: string;
  value: string;
  purpose: string;
};

export type DnsInstructions = {
  zone: string;
  apex: boolean;
  records: DnsRecord[];
  steps: string[];
  tips: string[];
};

export function dnsInstructions(domain: string, token: string, target: DnsTarget): DnsInstructions {
  const zone = zoneOf(domain);
  const apex = isApexDomain(domain);
  const records: DnsRecord[] = [];

  if (apex) {
    for (const ip of target.apexIps) records.push({ type: 'A', host: domain, name: '@', value: ip, purpose: 'Fait pointer votre domaine vers le site Winorder.' });
  } else {
    records.push({ type: 'CNAME', host: domain, name: relativeName(domain, zone), value: target.cnameTargets[0]!, purpose: 'Fait pointer ce sous-domaine vers le site Winorder.' });
  }
  const txtHost = verifyHost(domain);
  records.push({ type: 'TXT', host: txtHost, name: relativeName(txtHost, zone), value: verifyValue(token), purpose: 'Prouve que le domaine vous appartient (aucun effet sur votre site ni sur vos e-mails).' });

  const steps = [
    `Connectez-vous chez l’entreprise où vous avez acheté ${zone} (votre hébergeur de domaine).`,
    'Ouvrez la « zone DNS » (parfois appelée « enregistrements DNS »).',
    `Ajoutez les ${records.length} enregistrements ci-dessous, tels quels.`,
    'Revenez ici et touchez « Vérifier maintenant ».',
  ];
  const tips = [
    'Selon l’hébergeur, le nom s’écrit en entier (commande.monrestaurant.fr) ou sans la fin (commande) : la colonne « Nom court » est celle que la plupart demandent.',
    'Un changement peut mettre de quelques minutes à quelques heures à se propager. Vous pouvez fermer cette page et revenir plus tard.',
    apex
      ? 'Si votre hébergeur n’accepte pas d’enregistrement A pour le domaine nu, utilisez plutôt un sous-domaine comme commande.' + zone + ' (avec un CNAME).'
      : 'Votre site vitrine ou vos e-mails professionnels (Zoho, Google…) ne sont pas touchés : on n’ajoute que ces enregistrements.',
  ];
  if (!apex) tips.push('Si vous avez déjà un enregistrement pour ce sous-domaine, remplacez-le au lieu d’en ajouter un second.');
  return { zone, apex, records, steps, tips };
}
