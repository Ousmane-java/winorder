import { feeLabel } from '@/lib/payments/fee';
import { addMonths, type ContractData, type Party, type VatMode } from './types';

/**
 * Le texte du contrat. C'est un MODÈLE : il doit être relu par un professionnel du droit avant d'être utilisé.
 * Le texte produit est enregistré avec le contrat ; modifier ce fichier ne change pas les contrats déjà créés.
 */

export type Block = { p: string } | { list: string[] } | { table: [string, string][] };
export type Article = { title: string; blocks: Block[] };
export type ContractDocument = {
  title: string;
  subtitle: string;
  parties: { label: string; alias: string; lines: string[] }[];
  summary: [string, string][];
  preamble: string;
  articles: Article[];
  signatureCity: string;
  signatures: { label: string; name: string; role: string }[];
};

const BLANK = '……………………………………';
const or = (v: string) => v || BLANK;

export const money = (cents: number) => `${(cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
export const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const VAT_SUFFIX: Record<VatMode, string> = { ht: ' HT', franchise: '', ttc: ' TTC' };
const VAT_SENTENCE: Record<VatMode, string> = {
  ht: 'Les prix sont exprimés hors taxes ; la TVA au taux en vigueur s’ajoute à la facturation.',
  franchise: 'TVA non applicable, article 293 B du code général des impôts.',
  ttc: 'Les prix sont exprimés toutes taxes comprises.',
};

const plural = (n: number, word: string) => `${n} ${word}${n > 1 && !word.endsWith('s') ? 's' : ''}`;

function partyLines(p: Party): string[] {
  const head = [p.legalForm, p.capital && `au capital de ${p.capital}`].filter(Boolean).join(' ');
  return [
    or(p.companyName) + (p.tradeName && p.tradeName !== p.companyName ? `, exerçant sous l’enseigne « ${p.tradeName} »` : ''),
    ...(head ? [head] : []),
    `Siège : ${or(p.address)}`,
    `SIRET / RCS : ${or(p.registration)}`,
    ...(p.vatNumber ? [`N° de TVA intracommunautaire : ${p.vatNumber}`] : []),
    `Représenté(e) par ${or(p.representative)}${p.role ? `, ${p.role}` : ''}`,
    `E-mail : ${or(p.email)}${p.phone ? ` · Tél. : ${p.phone.replace(/ /g, '\u00a0')}` : ''}`,
  ];
}

export function buildDocument(data: ContractData, retention = 365): ContractDocument {
  const { provider, client, terms } = data;
  const suffix = VAT_SUFFIX[provider.vatMode];
  const price = (cents: number) => `${money(cents)}${suffix}`;
  const commission = feeLabel(terms.feeBps, terms.feeFixedCents);
  const hasFee = terms.feeBps > 0 || terms.feeFixedCents > 0;
  const duration =
    terms.durationMonths === 0
      ? `Sans engagement, résiliable à tout moment avec un préavis de ${plural(terms.noticeDays, 'jour')}`
      : `${plural(terms.durationMonths, 'mois')}, puis reconduction tacite mois par mois`;

  const summary: [string, string][] = [
    ['Date de prise d’effet', longDate(terms.startDate)],
    ['Durée', duration],
    ['Abonnement mensuel', price(terms.monthlyCents)],
    ...(terms.freeMonths > 0 ? ([['Offert au démarrage', `${plural(terms.freeMonths, 'mois')} d’abonnement, jusqu’au ${longDate(addMonths(terms.startDate, terms.freeMonths))}`]] as [string, string][]) : []),
    ['Frais de mise en place', terms.setupCents > 0 ? price(terms.setupCents) : 'Offerts'],
    ...(terms.marketingCents > 0 ? ([['Option marketing, par mois', price(terms.marketingCents)]] as [string, string][]) : []),
    ['Commission sur les commandes payées en ligne', hasFee ? commission : 'Aucune'],
    ['Commandes payées au comptoir', 'Aucune commission'],
    ...(terms.priceLockMonths > 0 ? ([['Tarifs garantis', `${plural(terms.priceLockMonths, 'mois')} à compter de la prise d’effet`]] as [string, string][]) : []),
  ];

  const articles: Article[] = [
    {
      title: 'Objet',
      blocks: [
        { p: 'Le présent contrat fixe les conditions dans lesquelles le Prestataire met à la disposition du Client la plateforme Winorder, qui permet à ses clients de commander en ligne et à son équipe de suivre ces commandes, et les prestations associées.' },
        { p: 'Il est composé des conditions particulières figurant en tête et des articles qui suivent. En cas de contradiction, les conditions particulières prévalent.' },
      ],
    },
    {
      title: 'Services fournis',
      blocks: [
        { p: 'Le Prestataire fournit :' },
        {
          list: [
            'un site de commande aux couleurs du Client, consultable sur téléphone et ordinateur ;',
            'la prise de commande à emporter et, selon les réglages, sur place, avec paiement au comptoir ou en ligne ;',
            'un écran de service pour recevoir et suivre les commandes ;',
            'un espace d’administration pour gérer la carte, les prix, les horaires, l’équipe et consulter les statistiques ;',
            'la mise en place initiale, l’hébergement, les mises à jour, les sauvegardes et une assistance par la messagerie intégrée.',
          ],
        },
        { p: 'La plateforme n’est ni un logiciel de caisse ni un système d’encaissement. Le matériel, la connexion internet du Client et l’impression ne sont pas compris.' },
      ],
    },
    {
      title: 'Durée et résiliation',
      blocks: [
        { p: `Le contrat prend effet le ${longDate(terms.startDate)}.` },
        {
          p:
            terms.durationMonths === 0
              ? `Il est conclu pour une durée indéterminée. Chaque partie peut le résilier à tout moment, par écrit (e-mail avec accusé de réception ou courrier recommandé), avec un préavis de ${plural(terms.noticeDays, 'jour')}.`
              : `Il est conclu pour une durée initiale de ${plural(terms.durationMonths, 'mois')}. Il se poursuit ensuite par périodes d’un mois. Chaque partie peut y mettre fin au terme de la période initiale ou d’une période suivante, par écrit, avec un préavis de ${plural(terms.noticeDays, 'jour')}.`,
        },
        { p: 'En cas de manquement grave non réparé quinze jours après une mise en demeure écrite, l’autre partie peut résilier le contrat de plein droit. Le Prestataire peut suspendre l’accès après mise en demeure restée sans effet pendant quinze jours en cas d’impayé, et sans délai en cas d’usage illicite ou de risque pour la sécurité.' },
      ],
    },
    {
      title: 'Conditions financières',
      blocks: [
        { p: `${VAT_SENTENCE[provider.vatMode]} L’abonnement mensuel est de ${price(terms.monthlyCents)}${terms.freeMonths > 0 ? `, après ${plural(terms.freeMonths, 'mois')} offert${terms.freeMonths > 1 ? 's' : ''}` : ''}. ${terms.setupCents > 0 ? `Les frais de mise en place sont de ${price(terms.setupCents)}.` : 'La mise en place est offerte.'} L’abonnement se règle ${provider.paymentTerms}.` },
        ...(hasFee
          ? [
              { p: `Pour chaque commande payée en ligne, le Prestataire perçoit une commission de ${commission}. Elle est prélevée automatiquement par Stripe au moment du paiement, sur le montant encaissé par le Client, ce que le Client autorise expressément. Elle est restituée lorsque la commande est intégralement remboursée depuis la plateforme. Aucune commission n’est due sur les commandes réglées au comptoir.` } as Block,
            ]
          : [{ p: 'Aucune commission n’est perçue sur les commandes.' } as Block]),
        { p: 'Tout retard de paiement entraîne de plein droit des pénalités calculées au taux de trois fois le taux d’intérêt légal, ainsi qu’une indemnité forfaitaire de 40 € pour frais de recouvrement (articles L441-10 et D441-5 du code de commerce).' },
        { p: `${terms.priceLockMonths > 0 ? `Les tarifs sont garantis pendant ${plural(terms.priceLockMonths, 'mois')} à compter de la prise d’effet. Ensuite, ils` : 'Les tarifs'} peuvent être révisés avec un préavis écrit de trente jours ; le Client qui refuse la révision peut résilier sans frais avant son entrée en vigueur.` },
      ],
    },
    {
      title: 'Paiement en ligne',
      blocks: [
        { p: 'Le paiement en ligne est assuré par Stripe, prestataire de services de paiement, sur un compte ouvert au nom du Client. Le Client en accepte les conditions et fournit les justificatifs demandés.' },
        { p: 'Le Client est le vendeur : il encaisse directement le prix de ses produits. Le Prestataire ne détient jamais les fonds du Client. Les frais de paiement, les remboursements, les contestations et les impayés liés aux ventes sont à la charge du Client.' },
      ],
    },
    {
      title: 'Obligations du Client',
      blocks: [
        { p: 'Le Client s’engage à :' },
        {
          list: [
            'tenir exacts sa carte, ses prix toutes taxes comprises, ses horaires et ses informations légales ;',
            'renseigner les allergènes et respecter les règles d’hygiène, d’information du consommateur et de vente qui s’appliquent à son activité ;',
            'traiter les commandes reçues, ou mettre la prise de commande en pause lorsqu’il ne peut pas les honorer ;',
            'détenir les droits sur les textes, logos et photographies qu’il publie ;',
            'protéger ses accès, attribuer à chaque membre de son équipe son propre compte et signaler sans délai tout usage anormal.',
          ],
        },
        { p: 'Le Client reste seul responsable de ses produits, de ses prix, de ses ventes et de la relation avec ses clients.' },
      ],
    },
    {
      title: 'Obligations du Prestataire',
      blocks: [
        { p: 'Le Prestataire apporte le soin d’un professionnel à la fourniture du service, à sa sécurité et à la correction des anomalies, au titre d’une obligation de moyens. Il ne garantit pas une disponibilité ininterrompue : des coupures peuvent résulter de la maintenance, des hébergeurs, du réseau ou des prestataires de paiement. Il annonce les maintenances prévisibles.' },
        { p: 'Le Prestataire peut consulter les commandes du Client pour l’assister et dépanner le service ; il n’utilise ces données à aucune autre fin. Chaque ouverture de la liste des commandes ou de l’écran de service est enregistrée au journal.' },
      ],
    },
    {
      title: 'Données personnelles (article 28 du RGPD)',
      blocks: [
        { p: 'Pour les données des clients finaux, le Client est responsable du traitement et le Prestataire est son sous-traitant.' },
        {
          table: [
            ['Finalité', 'Prendre, préparer, encaisser et suivre les commandes ; prévenir les abus'],
            ['Personnes concernées', 'Clients du Client et membres de son équipe'],
            ['Données', 'Prénom, téléphone (facultatif), contenu et montant des commandes, données techniques de sécurité ; identifiants de l’équipe'],
            ['Durée', `Anonymisation des données de commande après ${retention} jours`],
          ],
        },
        { p: 'Le Prestataire :' },
        {
          list: [
            'ne traite ces données que sur instruction documentée du Client, y compris pour tout transfert hors de l’Union européenne, et l’informe si une instruction lui paraît illicite ;',
            'veille à ce que les personnes habilitées soient tenues à la confidentialité et met en œuvre les mesures de sécurité de l’article 32 du RGPD (chiffrement des échanges, contrôle des accès, cloisonnement entre commerces, sauvegardes, journalisation) ;',
            'recourt à des sous-traitants ultérieurs (hébergement, base de données, envoi d’e-mails) soumis aux mêmes obligations, ce que le Client autorise ; la liste est communiquée sur demande, tout changement est annoncé et le Client peut s’y opposer ;',
            'aide le Client à répondre aux demandes des personnes (accès, rectification, effacement) et à remplir ses obligations de sécurité, d’analyse d’impact et de notification ;',
            'informe le Client de toute violation de données dans les meilleurs délais et au plus tard 48 heures après en avoir eu connaissance ;',
            'à la fin du contrat, restitue puis supprime les données, sauf obligation légale de conservation ;',
            'met à disposition les informations démontrant le respect de ces obligations et permet des audits raisonnables, annoncés à l’avance.',
          ],
        },
      ],
    },
    {
      title: 'Propriété intellectuelle',
      blocks: [
        { p: 'La plateforme, son code, son design et la marque Winorder restent la propriété du Prestataire, qui accorde au Client un droit d’utilisation personnel, non exclusif et non cessible pendant la durée du contrat.' },
        { p: 'La carte, les textes, le logo et les photographies du Client restent sa propriété ; il autorise le Prestataire à les héberger et à les afficher pour fournir le service. Le Prestataire ne cite le Client comme référence qu’avec son accord écrit.' },
      ],
    },
    {
      title: 'Responsabilité',
      blocks: [
        { p: 'La responsabilité du Prestataire ne couvre que les dommages directs causés par sa faute. Sauf faute lourde ou intentionnelle, et hors obligations que la loi interdit de limiter, elle est plafonnée aux sommes effectivement payées par le Client au Prestataire au cours des douze derniers mois. Les pertes d’exploitation, de chiffre d’affaires ou de clientèle ne sont pas indemnisées.' },
        { p: 'Aucune partie n’est responsable d’un manquement dû à un cas de force majeure au sens de l’article 1218 du code civil.' },
      ],
    },
    {
      title: 'Fin du contrat',
      blocks: [
        { p: 'À la fin du contrat, le site de commande est mis hors ligne. Pendant trente jours, le Client peut obtenir l’export de sa carte et de ses commandes. Les sommes dues jusqu’à la date de fin restent exigibles. Le compte Stripe du Client lui reste acquis.' },
      ],
    },
    {
      title: 'Dispositions générales',
      blocks: [
        { p: 'Chaque partie garde confidentielles les informations non publiques reçues de l’autre. Le présent contrat contient l’intégralité de l’accord ; toute modification se fait par écrit. La nullité d’une clause n’entraîne pas celle des autres. Le Client ne peut céder le contrat sans accord écrit du Prestataire.' },
        { p: `Le contrat est soumis au droit français. Les parties recherchent d’abord une solution amiable. À défaut, tout litige entre professionnels relève des tribunaux du ressort du siège du Prestataire${provider.city ? ` (${provider.city})` : ''}.` },
      ],
    },
    ...(terms.specialClauses
      ? [{ title: 'Conditions particulières complémentaires', blocks: terms.specialClauses.split(/\n+/).filter(Boolean).map((p) => ({ p })) }]
      : []),
  ];

  return typography({
    title: 'Contrat d’abonnement et de services',
    subtitle: 'Plateforme de commande en ligne Winorder',
    parties: [
      { label: 'Le Prestataire', alias: 'ci-après « le Prestataire »', lines: partyLines(provider) },
      { label: 'Le Client', alias: 'ci-après « le Client »', lines: partyLines(client) },
    ],
    summary,
    preamble: 'Le Prestataire édite et exploite Winorder, une plateforme de commande en ligne pour la restauration rapide. Le Client, professionnel de la restauration, souhaite l’utiliser pour son établissement. Les parties conviennent de ce qui suit.',
    articles,
    signatureCity: provider.city,
    signatures: [
      { label: 'Pour le Prestataire', name: or(provider.representative), role: provider.role },
      { label: 'Pour le Client', name: or(client.representative), role: client.role },
    ],
  });
}

/** Typographie française : jamais de retour à la ligne après « ni avant » : ; */
function typography(doc: ContractDocument): ContractDocument {
  return JSON.parse(JSON.stringify(doc), (_, v) => (typeof v === 'string' ? v.replace(/« /g, '«\u00a0').replace(/ ([»:;])/g, '\u00a0$1') : v)) as ContractDocument;
}
