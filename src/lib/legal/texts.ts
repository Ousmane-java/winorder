import type { Locale } from '@/i18n/config';
import { formatSiret, type PublicLegal } from './types';
import { PLATFORM } from './platform';

/**
 * Modèles des pages légales d'un snack (mentions légales, CGV, confidentialité).
 * Les textes sont produits sous forme de DONNÉES (titres, paragraphes, listes) puis affichés par React, qui échappe tout :
 * ce que le gérant saisit n'est jamais interprété comme du HTML.
 * Ce sont des MODÈLES sérieux, pas des conseils juridiques : le gérant doit les faire valider.
 */

export type LegalBlock =
  | { kind: 'p'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'facts'; rows: { label: string; value: string }[] };

export type LegalSection = { id: string; title: string; blocks: LegalBlock[] };

export type LegalDoc = {
  title: string;
  intro?: string;
  sections: LegalSection[];
  /** informations essentielles encore manquantes dans la fiche (libellés), pour le bandeau « en cours de mise à jour » */
  incomplete: string[];
};

export type LegalContext = {
  locale: Locale;
  tenant: {
    name: string;
    address: string | null;
    phone: string | null;
    acceptTakeaway: boolean;
    acceptDineIn: boolean;
    payOnlineEnabled: boolean;
    payCounterEnabled: boolean;
    hasDelivery: boolean;
    counterExpiryMinutes: number;
  };
  legal: PublicLegal;
  retentionDays: number;
};

type Pair = { fr: string; en: string };
const pick = (ctx: LegalContext, p: Pair) => (ctx.locale === 'en' ? p.en : p.fr);
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Libellés partagés par les pages légales (pied de page, titres, avertissements). */
export const LEGAL_LABELS = {
  fr: {
    notice: 'Mentions légales',
    terms: 'Conditions générales de vente',
    privacy: 'Politique de confidentialité',
    allergens: 'Allergènes et origine des viandes',
    backHome: 'Retour au site',
    template: 'Ce texte est un modèle. Il doit être relu et validé par le commerçant (ou son conseil) avant d’être considéré comme définitif.',
    incomplete: 'Informations en cours de mise à jour : le restaurant n’a pas encore complété',
    updated: 'Dernière mise à jour du modèle',
  },
  en: {
    notice: 'Legal notice',
    terms: 'Terms and conditions of sale',
    privacy: 'Privacy policy',
    allergens: 'Allergens and meat origin',
    backHome: 'Back to the site',
    template: 'This text is a template. The business owner (or their adviser) must review and approve it before it is considered final.',
    incomplete: 'Information being updated: the restaurant has not yet completed',
    updated: 'Template last updated',
  },
} as const;

export const LEGAL_TEMPLATE_VERSION = '2026-12';

function seller(ctx: LegalContext): string {
  return oneLine(ctx.legal.companyName) || ctx.tenant.name;
}
function sellerAddress(ctx: LegalContext): string {
  return oneLine(ctx.legal.headOfficeAddress) || (ctx.tenant.address ? oneLine(ctx.tenant.address) : '');
}
function sellerPhone(ctx: LegalContext): string {
  return oneLine(ctx.legal.phone) || (ctx.tenant.phone ? oneLine(ctx.tenant.phone) : '');
}
function privacyContact(ctx: LegalContext): string {
  return oneLine(ctx.legal.privacyEmail) || oneLine(ctx.legal.contactEmail);
}

function facts(rows: { label: string; value: string }[]): LegalBlock {
  return { kind: 'facts', rows: rows.filter((r) => r.value.trim() !== '') };
}

function mediationSection(ctx: LegalContext): LegalSection {
  const l = ctx.legal;
  const name = oneLine(l.mediatorName);
  const rows = [
    { label: pick(ctx, { fr: 'Médiateur', en: 'Mediator' }), value: name },
    { label: pick(ctx, { fr: 'Adresse', en: 'Address' }), value: oneLine(l.mediatorAddress) },
    { label: pick(ctx, { fr: 'Site internet', en: 'Website' }), value: oneLine(l.mediatorWebsite) },
  ];
  return {
    id: 'mediation',
    title: pick(ctx, { fr: 'Médiation de la consommation', en: 'Consumer mediation' }),
    blocks: [
      {
        kind: 'p',
        text: pick(ctx, {
          fr: 'Conformément aux articles L. 611-1 et suivants du Code de la consommation, le consommateur a le droit de recourir gratuitement à un médiateur de la consommation en vue de la résolution amiable d’un litige qui l’oppose au vendeur, après avoir adressé une réclamation écrite au vendeur.',
          en: 'Under French consumer law (Code de la consommation, articles L. 611-1 et seq.), consumers may use a consumer mediator free of charge to settle a dispute with the seller amicably, after first sending the seller a written complaint.',
        }),
      },
      name
        ? facts(rows)
        : {
            kind: 'p',
            text: pick(ctx, {
              fr: 'Les coordonnées du médiateur seront communiquées par le vendeur sur simple demande.',
              en: 'The mediator’s contact details are available from the seller on request.',
            }),
          },
    ],
  };
}

/* ------------------------------------------------------------------ mentions légales */

export function buildLegalNotice(ctx: LegalContext): LegalDoc {
  const l = ctx.legal;
  const incomplete: string[] = [];
  if (!oneLine(l.companyName)) incomplete.push(pick(ctx, { fr: 'la raison sociale', en: 'the company name' }));
  if (!l.siret) incomplete.push(pick(ctx, { fr: 'le numéro SIRET', en: 'the SIRET number' }));
  if (!sellerAddress(ctx)) incomplete.push(pick(ctx, { fr: 'l’adresse du siège', en: 'the head-office address' }));
  if (!oneLine(l.contactEmail)) incomplete.push(pick(ctx, { fr: 'l’adresse e-mail de contact', en: 'the contact e-mail' }));

  const commercialName = ctx.tenant.name !== seller(ctx) ? ctx.tenant.name : '';
  const host = oneLine(l.hostName) || PLATFORM.name;
  const hostDetails = oneLine(l.hostDetails);

  return {
    title: LEGAL_LABELS[ctx.locale].notice,
    incomplete,
    sections: [
      {
        id: 'editor',
        title: pick(ctx, { fr: 'Éditeur du site', en: 'Site publisher' }),
        blocks: [
          facts([
            { label: pick(ctx, { fr: 'Dénomination', en: 'Company name' }), value: seller(ctx) },
            { label: pick(ctx, { fr: 'Nom commercial', en: 'Trade name' }), value: commercialName },
            { label: pick(ctx, { fr: 'Forme juridique', en: 'Legal form' }), value: oneLine(l.legalForm) },
            { label: 'SIRET', value: l.siret ? formatSiret(l.siret) : '' },
            { label: pick(ctx, { fr: 'TVA intracommunautaire', en: 'EU VAT number' }), value: oneLine(l.vatNumber) },
            { label: pick(ctx, { fr: 'Siège social', en: 'Registered office' }), value: sellerAddress(ctx) },
            { label: pick(ctx, { fr: 'Téléphone', en: 'Phone' }), value: sellerPhone(ctx) },
            { label: 'E-mail', value: oneLine(l.contactEmail) },
            { label: pick(ctx, { fr: 'Directeur de la publication', en: 'Publication director' }), value: oneLine(l.publicationDirector) },
          ]),
        ],
      },
      {
        id: 'technical',
        title: pick(ctx, { fr: 'Prestataire technique', en: 'Technical provider' }),
        blocks: [
          {
            kind: 'p',
            text: pick(ctx, {
              fr: `Le site de commande est fourni par la plateforme ${PLATFORM.name}, éditée par ${PLATFORM.company}${PLATFORM.website ? ` (${PLATFORM.website})` : ''}. ${PLATFORM.name} intervient comme prestataire technique du vendeur : le vendeur reste seul responsable des produits, des prix, des commandes et de la relation avec ses clients.`,
              en: `The ordering site is provided by the ${PLATFORM.name} platform, published by ${PLATFORM.company}${PLATFORM.website ? ` (${PLATFORM.website})` : ''}. ${PLATFORM.name} acts as the seller’s technical provider: the seller alone remains responsible for the products, prices, orders and customer relationship.`,
            }),
          },
        ],
      },
      {
        id: 'hosting',
        title: pick(ctx, { fr: 'Hébergement', en: 'Hosting' }),
        blocks: [
          facts([
            { label: pick(ctx, { fr: 'Hébergeur', en: 'Host' }), value: host },
            { label: pick(ctx, { fr: 'Coordonnées', en: 'Details' }), value: hostDetails },
          ]),
        ],
      },
      {
        id: 'ip',
        title: pick(ctx, { fr: 'Propriété intellectuelle', en: 'Intellectual property' }),
        blocks: [
          {
            kind: 'p',
            text: pick(ctx, {
              fr: `Les textes, photographies, logos et éléments graphiques propres à ${ctx.tenant.name} sont protégés. Toute reproduction ou réutilisation sans autorisation écrite préalable est interdite.`,
              en: `The texts, photographs, logos and graphics specific to ${ctx.tenant.name} are protected. Any reproduction or reuse without prior written permission is prohibited.`,
            }),
          },
        ],
      },
      {
        id: 'data',
        title: pick(ctx, { fr: 'Données personnelles', en: 'Personal data' }),
        blocks: [
          {
            kind: 'p',
            text: pick(ctx, {
              fr: 'Le traitement de vos données est décrit dans la politique de confidentialité du site.',
              en: 'How your data is processed is described in the site’s privacy policy.',
            }),
          },
        ],
      },
      {
        id: 'food',
        title: pick(ctx, { fr: 'Allergènes et origine des viandes', en: 'Allergens and meat origin' }),
        blocks: [
          {
            kind: 'p',
            text: pick(ctx, {
              fr: 'Les allergènes présents dans chaque produit et l’origine des viandes sont indiqués sur la page dédiée du site. En cas de doute ou d’allergie sévère, contactez le restaurant avant de commander.',
              en: 'The allergens in each product and the origin of the meats are listed on the site’s dedicated page. If in doubt, or with a severe allergy, contact the restaurant before ordering.',
            }),
          },
        ],
      },
      mediationSection(ctx),
    ],
  };
}

/* ------------------------------------------------------------------ CGV */

export function buildTerms(ctx: LegalContext): LegalDoc {
  const t = ctx.tenant;
  const l = ctx.legal;
  const incomplete: string[] = [];
  if (!oneLine(l.companyName)) incomplete.push(pick(ctx, { fr: 'la raison sociale', en: 'the company name' }));
  if (!oneLine(l.mediatorName)) incomplete.push(pick(ctx, { fr: 'le médiateur de la consommation', en: 'the consumer mediator' }));

  const custom = (ctx.locale === 'en' ? l.cgvCustom.en : l.cgvCustom.fr)?.trim() || (ctx.locale === 'en' ? l.cgvCustom.fr.trim() : '');
  if (custom) {
    // CGV propres au snack : on les publie telles quelles (paragraphes), suivies de la section de médiation obligatoire
    const paragraphs = custom.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    return {
      title: LEGAL_LABELS[ctx.locale].terms,
      incomplete,
      sections: [
        {
          id: 'custom',
          title: pick(ctx, { fr: 'Conditions de vente', en: 'Terms of sale' }),
          blocks: paragraphs.map((text) => ({ kind: 'p' as const, text })),
        },
        mediationSection(ctx),
      ],
    };
  }

  const modes: string[] = [];
  if (t.acceptDineIn) modes.push(pick(ctx, { fr: 'consommation sur place', en: 'eating in' }));
  if (t.acceptTakeaway) modes.push(pick(ctx, { fr: 'vente à emporter', en: 'takeaway' }));
  const modesText = modes.length ? modes.join(pick(ctx, { fr: ' ou ', en: ' or ' })) : pick(ctx, { fr: 'les modes proposés par le site', en: 'the modes offered on the site' });

  const payBlocks: string[] = [];
  if (t.payOnlineEnabled) {
    payBlocks.push(
      pick(ctx, {
        fr: 'Paiement en ligne : par carte bancaire, via le prestataire de paiement sécurisé Stripe. Le vendeur n’a jamais accès à votre numéro de carte. La commande est transmise à la cuisine une fois le paiement confirmé ; un paiement non finalisé dans le délai affiché à l’écran entraîne l’expiration de la commande.',
        en: 'Online payment: by bank card, through the secure payment provider Stripe. The seller never has access to your card number. The order is sent to the kitchen once payment is confirmed; a payment not completed within the time shown on screen causes the order to expire.',
      }),
    );
  }
  if (t.payCounterEnabled) {
    payBlocks.push(
      pick(ctx, {
        fr: `Paiement au comptoir : le règlement s’effectue sur place avant le début de la préparation, par les moyens de paiement acceptés par le restaurant (espèces, carte au terminal de paiement, titres-restaurant selon son acceptation). Une commande non réglée au comptoir dans les ${t.counterExpiryMinutes} minutes peut être annulée.`,
        en: `Payment at the counter: payment is made on site before preparation starts, using the payment methods accepted by the restaurant (cash, card at the restaurant’s terminal, meal vouchers where accepted). An order not paid at the counter within ${t.counterExpiryMinutes} minutes may be cancelled.`,
      }),
    );
  }
  if (payBlocks.length === 0) {
    payBlocks.push(pick(ctx, { fr: 'Les moyens de paiement disponibles sont indiqués lors de la validation de la commande.', en: 'The available payment methods are shown when the order is confirmed.' }));
  }

  const sections: LegalSection[] = [
    {
      id: 'purpose',
      title: pick(ctx, { fr: '1. Objet', en: '1. Purpose' }),
      blocks: [
        {
          kind: 'p',
          text: pick(ctx, {
            fr: `Les présentes conditions régissent les commandes de repas et de boissons passées sur le site de ${t.name} ("le vendeur"). En validant une commande, le client déclare les avoir lues et acceptées.`,
            en: `These terms govern orders for food and drinks placed on the ${t.name} site (“the seller”). By confirming an order, the customer states that they have read and accepted them.`,
          }),
        },
      ],
    },
    {
      id: 'seller',
      title: pick(ctx, { fr: '2. Vendeur', en: '2. Seller' }),
      blocks: [
        facts([
          { label: pick(ctx, { fr: 'Dénomination', en: 'Company name' }), value: seller(ctx) },
          { label: 'SIRET', value: l.siret ? formatSiret(l.siret) : '' },
          { label: pick(ctx, { fr: 'Adresse', en: 'Address' }), value: sellerAddress(ctx) },
          { label: pick(ctx, { fr: 'Téléphone', en: 'Phone' }), value: sellerPhone(ctx) },
          { label: 'E-mail', value: oneLine(l.contactEmail) },
        ]),
      ],
    },
    {
      id: 'prices',
      title: pick(ctx, { fr: '3. Produits et prix', en: '3. Products and prices' }),
      blocks: [
        {
          kind: 'p',
          text: pick(ctx, {
            fr: 'Les prix sont indiqués en euros, toutes taxes comprises (TTC). Le prix applicable est celui affiché au moment de la validation de la commande, options et suppléments compris. La carte peut changer à tout moment ; un produit épuisé n’est plus proposé.',
            en: 'Prices are shown in euros, including all taxes (VAT). The applicable price is the one shown when the order is confirmed, including options and extras. The menu may change at any time; a product that has run out is no longer offered.',
          }),
        },
        {
          kind: 'p',
          text: pick(ctx, {
            fr: 'Les allergènes et l’origine des viandes sont indiqués sur la page « Allergènes » du site.',
            en: 'Allergens and the origin of meats are listed on the site’s “Allergens” page.',
          }),
        },
      ],
    },
    {
      id: 'ordering',
      title: pick(ctx, { fr: '4. Commande et retrait', en: '4. Ordering and collection' }),
      blocks: [
        {
          kind: 'p',
          text: pick(ctx, {
            fr: `Les commandes sont destinées à la ${modesText}. La commande est enregistrée lorsque le client la valide (et, pour un paiement en ligne, lorsque le paiement est confirmé). Le client indique un prénom pour être appelé lors du retrait ; un numéro de téléphone peut être demandé pour le joindre en cas de besoin.`,
            en: `Orders are for ${modesText}. The order is recorded when the customer confirms it (and, for online payment, once payment is confirmed). The customer gives a first name to be called at collection; a phone number may be requested to reach them if needed.`,
          }),
        },
        {
          kind: 'p',
          text: pick(ctx, {
            fr: 'L’heure de retrait indiquée est une estimation, qui dépend de l’affluence : elle n’est pas contractuelle.',
            en: 'The collection time shown is an estimate that depends on how busy the restaurant is; it is not contractual.',
          }),
        },
        ...(t.hasDelivery
          ? [
              {
                kind: 'p' as const,
                text: pick(ctx, {
                  fr: 'Le vendeur n’assure pas lui-même la livraison : le site peut renvoyer vers des plateformes de livraison partenaires, dont les propres conditions s’appliquent.',
                  en: 'The seller does not deliver itself: the site may link to partner delivery platforms, whose own terms apply.',
                }),
              },
            ]
          : []),
      ],
    },
    {
      id: 'payment',
      title: pick(ctx, { fr: '5. Paiement', en: '5. Payment' }),
      blocks: [{ kind: 'list', items: payBlocks }],
    },
    {
      id: 'cancellation',
      title: pick(ctx, { fr: '6. Annulation', en: '6. Cancellation' }),
      blocks: [
        {
          kind: 'p',
          text: pick(ctx, {
            fr: 'Une fois la préparation commencée, la commande ne peut plus être annulée en ligne : contactez le restaurant sans attendre. Le vendeur peut annuler une commande (rupture d’un produit, fermeture exceptionnelle…) ; dans ce cas, un paiement en ligne est remboursé intégralement.',
            en: 'Once preparation has started, an order can no longer be cancelled online: contact the restaurant without delay. The seller may cancel an order (item out of stock, exceptional closure, etc.); in that case an online payment is refunded in full.',
          }),
        },
      ],
    },
    {
      id: 'withdrawal',
      title: pick(ctx, { fr: '7. Droit de rétractation', en: '7. Right of withdrawal' }),
      blocks: [
        {
          kind: 'p',
          text: pick(ctx, {
            fr: 'Conformément à l’article L. 221-28 du Code de la consommation, le droit de rétractation ne s’applique pas aux denrées alimentaires préparées à la demande du client ni aux biens susceptibles de se détériorer rapidement. Les commandes passées sur ce site n’ouvrent donc pas de droit de rétractation.',
            en: 'Under article L. 221-28 of the French Consumer Code, the right of withdrawal does not apply to food prepared to the customer’s order or to goods liable to deteriorate quickly. Orders placed on this site therefore carry no right of withdrawal.',
          }),
        },
      ],
    },
    {
      id: 'claims',
      title: pick(ctx, { fr: '8. Réclamations', en: '8. Complaints' }),
      blocks: [
        {
          kind: 'p',
          text: pick(ctx, {
            fr: `Pour toute réclamation (commande incomplète, produit non conforme, problème de paiement), contactez le vendeur${oneLine(l.contactEmail) ? ` à l’adresse ${oneLine(l.contactEmail)}` : ''}${sellerPhone(ctx) ? `${oneLine(l.contactEmail) ? ' ou' : ''} au ${sellerPhone(ctx)}` : ''}, en précisant votre numéro de commande.`,
            en: `For any complaint (incomplete order, non-conforming product, payment problem), contact the seller${oneLine(l.contactEmail) ? ` at ${oneLine(l.contactEmail)}` : ''}${sellerPhone(ctx) ? `${oneLine(l.contactEmail) ? ' or' : ''} on ${sellerPhone(ctx)}` : ''}, quoting your order number.`,
          }),
        },
      ],
    },
    mediationSection(ctx),
    {
      id: 'data',
      title: pick(ctx, { fr: '9. Données personnelles', en: '9. Personal data' }),
      blocks: [
        {
          kind: 'p',
          text: pick(ctx, {
            fr: 'Le traitement des données personnelles est décrit dans la politique de confidentialité du site.',
            en: 'The processing of personal data is described in the site’s privacy policy.',
          }),
        },
      ],
    },
    {
      id: 'law',
      title: pick(ctx, { fr: '10. Droit applicable', en: '10. Governing law' }),
      blocks: [
        {
          kind: 'p',
          text: pick(ctx, {
            fr: 'Les présentes conditions sont soumises au droit français. Le vendeur peut les modifier à tout moment ; les conditions applicables sont celles en vigueur à la date de la commande.',
            en: 'These terms are governed by French law. The seller may amend them at any time; the terms that apply are those in force on the date of the order.',
          }),
        },
      ],
    },
  ];

  return { title: LEGAL_LABELS[ctx.locale].terms, incomplete, sections };
}

/* ------------------------------------------------------------------ confidentialité */

export function buildPrivacy(ctx: LegalContext): LegalDoc {
  const t = ctx.tenant;
  const contact = privacyContact(ctx);
  const incomplete: string[] = [];
  if (!contact) incomplete.push(pick(ctx, { fr: 'le contact pour vos données personnelles', en: 'the contact for your personal data' }));
  if (!oneLine(ctx.legal.companyName)) incomplete.push(pick(ctx, { fr: 'la raison sociale', en: 'the company name' }));

  return {
    title: LEGAL_LABELS[ctx.locale].privacy,
    incomplete,
    sections: [
      {
        id: 'controller',
        title: pick(ctx, { fr: 'Qui est responsable de vos données ?', en: 'Who is responsible for your data?' }),
        blocks: [
          {
            kind: 'p',
            text: pick(ctx, {
              fr: `Le responsable du traitement est ${seller(ctx)}${sellerAddress(ctx) ? `, ${sellerAddress(ctx)}` : ''} (le « restaurant »). La plateforme ${PLATFORM.name} (${PLATFORM.company}) agit pour son compte en tant que sous-traitant technique.`,
              en: `The data controller is ${seller(ctx)}${sellerAddress(ctx) ? `, ${sellerAddress(ctx)}` : ''} (the “restaurant”). The ${PLATFORM.name} platform (${PLATFORM.company}) acts on its behalf as technical processor.`,
            }),
          },
        ],
      },
      {
        id: 'data',
        title: pick(ctx, { fr: 'Quelles données collectons-nous ?', en: 'What data do we collect?' }),
        blocks: [
          {
            kind: 'list',
            items: [
              pick(ctx, { fr: 'Votre prénom (pour vous appeler lors du retrait) ;', en: 'Your first name (to call you at collection);' }),
              pick(ctx, { fr: 'Votre numéro de téléphone, uniquement si vous le renseignez ;', en: 'Your phone number, only if you provide it;' }),
              pick(ctx, { fr: 'Le contenu de votre commande, le mode (sur place ou à emporter), votre éventuelle remarque et le moyen de paiement choisi ;', en: 'The contents of your order, the mode (eat in or takeaway), any note and the chosen payment method;' }),
              pick(ctx, { fr: 'Pour un paiement en ligne : l’état et le montant du paiement. Vos données de carte sont traitées par Stripe ; le restaurant et la plateforme n’y ont jamais accès ;', en: 'For online payment: the status and amount of the payment. Your card details are processed by Stripe; neither the restaurant nor the platform ever has access to them;' }),
              pick(ctx, { fr: 'Des données techniques de sécurité : votre adresse IP et votre navigateur ne sont conservés que sous forme d’une empreinte non réversible, afin de limiter les abus.', en: 'Technical security data: your IP address and browser are kept only as a non-reversible fingerprint, to limit abuse.' }),
            ],
          },
        ],
      },
      {
        id: 'purposes',
        title: pick(ctx, { fr: 'Pourquoi, et sur quelle base ?', en: 'Why, and on what legal basis?' }),
        blocks: [
          {
            kind: 'list',
            items: [
              pick(ctx, { fr: 'Prendre, préparer et vous remettre votre commande (exécution du contrat) ;', en: 'Taking, preparing and handing over your order (performance of the contract);' }),
              pick(ctx, { fr: 'Encaisser le paiement et gérer d’éventuels remboursements (exécution du contrat) ;', en: 'Collecting payment and handling any refunds (performance of the contract);' }),
              pick(ctx, { fr: 'Protéger le service contre la fraude et les commandes abusives (intérêt légitime) ;', en: 'Protecting the service against fraud and abusive orders (legitimate interest);' }),
              pick(ctx, { fr: 'Établir des statistiques de ventes sans vous identifier, et respecter les obligations comptables (obligation légale).', en: 'Producing sales statistics without identifying you, and meeting accounting obligations (legal obligation).' }),
            ],
          },
          {
            kind: 'p',
            text: pick(ctx, {
              fr: 'Vos données ne sont ni vendues ni utilisées à des fins publicitaires.',
              en: 'Your data is neither sold nor used for advertising.',
            }),
          },
        ],
      },
      {
        id: 'retention',
        title: pick(ctx, { fr: 'Combien de temps ?', en: 'How long?' }),
        blocks: [
          {
            kind: 'p',
            text: pick(ctx, {
              fr: `Les données qui vous identifient (prénom, téléphone, remarque, empreinte de sécurité) sont anonymisées automatiquement ${ctx.retentionDays} jours après la commande. Seules des données qui ne permettent pas de vous identifier (date, produits, montants) sont conservées, pour la comptabilité et les statistiques.`,
              en: `Data that identifies you (first name, phone, note, security fingerprint) is automatically anonymised ${ctx.retentionDays} days after the order. Only data that does not identify you (date, products, amounts) is kept, for accounting and statistics.`,
            }),
          },
        ],
      },
      {
        id: 'recipients',
        title: pick(ctx, { fr: 'Qui y a accès ?', en: 'Who can access it?' }),
        blocks: [
          {
            kind: 'list',
            items: [
              pick(ctx, { fr: `Le personnel habilité de ${t.name} ;`, en: `Authorised staff of ${t.name};` }),
              pick(ctx, { fr: `La plateforme ${PLATFORM.name}, pour l’exploitation technique et le support ;`, en: `The ${PLATFORM.name} platform, for technical operation and support;` }),
              pick(ctx, { fr: 'Ses prestataires techniques : hébergement et base de données, paiement en ligne (Stripe). Certains peuvent traiter des données hors de l’Union européenne, avec les garanties prévues par la réglementation (clauses contractuelles types ou équivalent).', en: 'Its technical providers: hosting and database, online payment (Stripe). Some may process data outside the European Union, with the safeguards required by law (standard contractual clauses or equivalent).' }),
            ],
          },
        ],
      },
      {
        id: 'local',
        title: pick(ctx, { fr: 'Cookies et stockage sur votre appareil', en: 'Cookies and storage on your device' }),
        blocks: [
          {
            kind: 'p',
            text: pick(ctx, {
              fr: 'Ce site n’utilise ni cookie publicitaire ni outil de suivi. Il enregistre sur votre appareil, dans le stockage local du navigateur, uniquement ce qui est nécessaire à son fonctionnement :',
              en: 'This site uses no advertising cookies or tracking tools. It stores on your device, in the browser’s local storage, only what is needed for it to work:',
            }),
          },
          {
            kind: 'list',
            items: [
              pick(ctx, { fr: 'votre panier en cours ;', en: 'your current basket;' }),
              pick(ctx, { fr: 'votre choix « sur place / à emporter » ;', en: 'your “eat in / takeaway” choice;' }),
              pick(ctx, { fr: 'le prénom saisi lors d’une précédente commande ;', en: 'the first name entered on a previous order;' }),
              pick(ctx, { fr: 'vos dernières commandes sur cet appareil, pour vous proposer de recommander ;', en: 'your latest orders on this device, to offer you a reorder;' }),
              pick(ctx, { fr: 'un identifiant aléatoire de l’appareil, qui permet de distinguer deux clients sur un même réseau Wi-Fi et de limiter les abus, sans vous identifier ;', en: 'a random device identifier, which tells two customers on the same Wi-Fi network apart and limits abuse, without identifying you;' }),
              pick(ctx, { fr: 'les suggestions déjà proposées pendant la commande en cours.', en: 'the suggestions already offered during the current order.' }),
            ],
          },
          {
            kind: 'p',
            text: pick(ctx, {
              fr: 'Ces éléments sont strictement nécessaires au service demandé : ils ne nécessitent pas de bandeau de consentement. Vous pouvez les effacer à tout moment en supprimant les données du site dans votre navigateur.',
              en: 'These items are strictly necessary for the service you request: they do not require a consent banner. You can erase them at any time by clearing the site’s data in your browser.',
            }),
          },
        ],
      },
      {
        id: 'rights',
        title: pick(ctx, { fr: 'Vos droits', en: 'Your rights' }),
        blocks: [
          {
            kind: 'p',
            text: pick(ctx, {
              fr: `Vous disposez d’un droit d’accès, de rectification, d’effacement, de limitation, d’opposition et de portabilité de vos données. Pour les exercer, écrivez à ${contact || 'l’adresse de contact du restaurant indiquée dans les mentions légales'}, en précisant votre prénom et la date de votre commande. Comme les données qui vous identifient sont anonymisées après ${ctx.retentionDays} jours, une demande tardive peut ne plus pouvoir être satisfaite.`,
              en: `You have the right to access, rectify, erase, restrict, object to and port your data. To exercise them, write to ${contact || 'the restaurant’s contact address given in the legal notice'}, stating your first name and the date of your order. Because data that identifies you is anonymised after ${ctx.retentionDays} days, a late request may no longer be possible to fulfil.`,
            }),
          },
          {
            kind: 'p',
            text: pick(ctx, {
              fr: 'Si vous estimez que vos droits ne sont pas respectés, vous pouvez introduire une réclamation auprès de la CNIL (www.cnil.fr).',
              en: 'If you believe your rights are not being respected, you may lodge a complaint with the CNIL (www.cnil.fr).',
            }),
          },
        ],
      },
    ],
  };
}
