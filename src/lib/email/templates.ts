import { formatYmd } from '@/lib/service';
import { formatPrice } from '@/lib/utils';
import { oneLine } from './escape';
import { KINDS, type EmailKind } from './kinds';
import { renderBlocks, type Block, type Rendered } from './layout';

/** Données de chaque modèle. JAMAIS de mot de passe, de jeton ou de clé ici : ces données sont enregistrées dans le journal. */
export type EmailData = {
  team_invite: { role: 'manager' | 'staff'; email: string; loginUrl: string; invitedBy?: string | null };
  /** `link` est un secret à usage unique : jamais enregistré (voir sendSecretEmail). null = le compte existait déjà. */
  manager_invite: { email: string; link: string | null; loginUrl: string; expiresInMinutes: number };
  password_reset_notice: { loginUrl: string; byName?: string | null };
  test: { settingsUrl: string };
  screen_offline: { minutes: number | null; serviceUrl: string; reminder: number; waiting?: number };
  screen_offline_platform: { minutes: number | null; phone: string | null; consoleUrl: string; reminder: number };
  payment_blocked: { reason: 'account_incomplete' | 'account_disabled'; settingsUrl: string };
  refund_failed: { count: number; ordersUrl: string };
  daily_digest: {
    date: string;
    orders: number;
    revenueCents: number;
    averageCents: number;
    onlineCents: number;
    counterCents: number;
    previousRevenueCents: number | null;
    top: { name: string; qty: number }[];
    ruptures: string[];
    reportUrl: string;
  };
  morning_ruptures: { items: string[]; total: number; catalogUrl: string };
  closure_reminder: { when: 'starts' | 'ends'; from: string; to: string; reason: string | null; reopen: string; settingsUrl: string };
  weekly_report: { periodLabel: string; reportUrl: string };
  monthly_invoice: { monthLabel: string; amountCents: number; invoiceUrl: string };
  support_reply: { subject: string; supportUrl: string };
};

export type RenderContext = {
  locale: 'fr' | 'en';
  tenantName: string | null;
  /** lien « gérer mes e-mails » du pied de page (affiché pour les e-mails facultatifs) */
  settingsUrl?: string | null;
};

type Spec = { subject: string; preheader: string; blocks: Block[]; reason: string };

const n = (value: unknown, max = 80) => oneLine(value, max);

function spec<K extends EmailKind>(kind: K, d: EmailData[K], c: RenderContext): Spec {
  const fr = c.locale !== 'en';
  const t = (a: string, b: string) => (fr ? a : b);
  const tenant = c.tenantName ? n(c.tenantName, 60) : 'Winorder';
  const money = (cents: number) => formatPrice(cents, c.locale);
  const day = (ymd: string) => formatYmd(ymd, c.locale);
  const sorry = t('Vous recevez cet e-mail parce que vous faites partie de l’équipe de ' + tenant + '.', 'You receive this email because you are part of the ' + tenant + ' team.');

  // Le typage garantit que `d` correspond à `kind` ; le « switch » ci-dessous le relit avec le bon type.
  const data = d as EmailData[EmailKind];
  switch (kind as EmailKind) {
    case 'team_invite': {
      const x = data as EmailData['team_invite'];
      const by = x.invitedBy ? n(x.invitedBy, 60) : t('votre gérant', 'your manager');
      return {
        subject: x.role === 'manager' ? t(`Bienvenue sur Winorder — ${tenant}`, `Welcome to Winorder — ${tenant}`) : t(`Votre accès à ${tenant} sur Winorder`, `Your access to ${tenant} on Winorder`),
        preheader: t('Un compte vient d’être créé pour vous.', 'An account has just been created for you.'),
        blocks: [
          { t: 'h', text: t('Bienvenue dans l’équipe', 'Welcome to the team') },
          { t: 'p', text: t(`Un compte ${x.role === 'manager' ? 'gérant' : 'équipe'} vient d’être créé pour vous sur ${tenant}.`, `A ${x.role === 'manager' ? 'manager' : 'team'} account has just been created for you on ${tenant}.`) },
          { t: 'p', text: t(`Pour vous connecter, utilisez cette adresse e-mail : ${n(x.email, 120)}, avec le mot de passe que ${by} vous a communiqué. Pour votre sécurité, vous devrez le remplacer par le vôtre dès votre première connexion.`, `To sign in, use this email address: ${n(x.email, 120)}, with the password that ${by} gave you. For your security you will have to replace it with your own at your first sign-in.`) },
          { t: 'button', label: t('Se connecter', 'Sign in'), url: x.loginUrl },
          { t: 'note', text: t('Vous ne connaissez pas ce restaurant ? Ignorez simplement cet e-mail : personne ne peut entrer sans le mot de passe.', 'You do not know this restaurant? Simply ignore this email: nobody can sign in without the password.') },
        ],
        reason: t('Cet e-mail vous est envoyé parce qu’un compte vient d’être créé à votre nom sur Winorder.', 'This email is sent because an account has just been created in your name on Winorder.'),
      };
    }
    case 'manager_invite': {
      const x = data as EmailData['manager_invite'];
      const minutes = Math.round(x.expiresInMinutes);
      return {
        subject: t(`Votre espace gérant — ${tenant}`, `Your manager account — ${tenant}`),
        preheader: x.link ? t(`Choisissez votre mot de passe (lien valable ${minutes} min).`, `Choose your password (link valid for ${minutes} min).`) : t('Connectez-vous avec votre mot de passe habituel.', 'Sign in with your usual password.'),
        blocks: [
          { t: 'h', text: t('Votre espace gérant est prêt', 'Your manager account is ready') },
          { t: 'p', text: t(`Vous êtes le gérant de ${tenant} sur Winorder. Votre adresse de connexion : ${n(x.email, 120)}.`, `You are the manager of ${tenant} on Winorder. Your sign-in address: ${n(x.email, 120)}.`) },
          ...(x.link
            ? ([
                { t: 'p', text: t(`Choisissez votre mot de passe avec le bouton ci-dessous. Le lien est valable ${minutes} minutes et ne sert qu’une fois.`, `Choose your password with the button below. The link is valid for ${minutes} minutes and works once.`) },
                { t: 'button', label: t('Choisir mon mot de passe', 'Choose my password'), url: x.link },
                { t: 'note', text: t('Lien expiré ? Demandez à Winorder de vous en envoyer un nouveau. Ne transférez cet e-mail à personne.', 'Link expired? Ask Winorder to send a new one. Do not forward this email to anyone.') },
              ] satisfies Block[])
            : ([
                { t: 'p', text: t('Vous avez déjà un compte : connectez-vous avec votre mot de passe habituel.', 'You already have an account: sign in with your usual password.') },
                { t: 'button', label: t('Se connecter', 'Sign in'), url: x.loginUrl },
              ] satisfies Block[])),
        ],
        reason: t('Cet e-mail vous est envoyé parce que Winorder vous a désigné gérant de ce restaurant.', 'This email is sent because Winorder named you manager of this restaurant.'),
      };
    }
    case 'password_reset_notice': {
      const x = data as EmailData['password_reset_notice'];
      const by = x.byName ? n(x.byName, 60) : t('Votre gérant', 'Your manager');
      return {
        subject: t('Votre mot de passe a été réinitialisé', 'Your password has been reset'),
        preheader: t('Connectez-vous avec le mot de passe temporaire que l’on vous a donné.', 'Sign in with the temporary password you were given.'),
        blocks: [
          { t: 'h', text: t('Mot de passe réinitialisé', 'Password reset') },
          { t: 'p', text: t(`${by} vient de réinitialiser votre mot de passe sur ${tenant}. Vous avez reçu un mot de passe temporaire : connectez-vous avec, puis choisissez le vôtre.`, `${by} has just reset your password on ${tenant}. You were given a temporary password: sign in with it, then choose your own.`) },
          { t: 'button', label: t('Se connecter', 'Sign in'), url: x.loginUrl },
          { t: 'note', text: t('Vous n’avez rien demandé ? Prévenez votre gérant ou écrivez au support Winorder.', 'You did not ask for this? Tell your manager or write to Winorder support.') },
        ],
        reason: t('Message de sécurité : il ne peut pas être désactivé.', 'Security message: it cannot be turned off.'),
      };
    }
    case 'test': {
      const x = data as EmailData['test'];
      return {
        subject: t('E-mail de test Winorder', 'Winorder test email'),
        preheader: t('Si vous lisez ceci, tout fonctionne.', 'If you can read this, everything works.'),
        blocks: [
          { t: 'h', text: t('Ça marche !', 'It works!') },
          { t: 'p', text: t(`Les e-mails de ${tenant} arrivent bien jusqu’à vous.`, `Emails from ${tenant} reach you correctly.`) },
          { t: 'button', label: t('Choisir mes e-mails', 'Choose my emails'), url: x.settingsUrl },
        ],
        reason: t('E-mail envoyé à votre demande depuis les réglages.', 'Email sent at your request from the settings.'),
      };
    }
    case 'screen_offline': {
      const x = data as EmailData['screen_offline'];
      const waiting = x.waiting ?? 0;
      const queue = waiting > 0 ? t(` · ${waiting} commande(s) en attente`, ` · ${waiting} order(s) waiting`) : '';
      const last = x.minutes != null ? t(`Dernier signe de vie de l’écran : il y a ${x.minutes} min.`, `Last sign of life from the screen: ${x.minutes} min ago.`) : t('Aucun écran de service n’a encore été démarré.', 'No service screen has been started yet.');
      return {
        subject: (x.reminder > 0 ? t('RAPPEL · ', 'REMINDER · ') : t('URGENT · ', 'URGENT · ')) + t(`Écran de service coupé — ${tenant}`, `Service screen is down — ${tenant}`) + queue,
        preheader: t('Les commandes n’arrivent plus en cuisine. 1 minute pour rétablir.', 'Orders are not reaching the kitchen. 1 minute to fix.'),
        blocks: [
          { t: 'alert', text: t('Votre restaurant est ouvert mais l’écran de service est coupé : les commandes n’arrivent plus en cuisine.', 'Your restaurant is open but the service screen is down: orders are not reaching the kitchen.') + (waiting > 0 ? t(` ${waiting} commande(s) attendent.`, ` ${waiting} order(s) are waiting.`) : '') },
          { t: 'button', label: t('Rétablir l’écran de service', 'Restore the service screen'), url: x.serviceUrl },
          { t: 'list', items: [
            t('Tablette : allumez-la, déverrouillez-la, branchez-la.', 'Tablet: switch it on, unlock it, plug it in.'),
            t('Wi-Fi coupé ? Partagez la connexion d’un téléphone.', 'No Wi-Fi? Share a phone’s connection.'),
            t('Ouvrez l’écran de service, connectez-vous si on vous le demande, puis touchez « Démarrer le service ».', 'Open the service screen, sign in if asked, then tap “Start service”.'),
            t('Tablette en panne ? Ouvrez ce même bouton sur votre téléphone : il devient l’écran de service.', 'Tablet broken? Open this same button on your phone: it becomes the service screen.'),
          ] },
          { t: 'note', text: last },
        ],
        reason: sorry,
      };
    }
    case 'screen_offline_platform': {
      const x = data as EmailData['screen_offline_platform'];
      return {
        subject: (x.reminder > 0 ? t('TOUJOURS COUPÉ · ', 'STILL DOWN · ') : t('URGENT · ', 'URGENT · ')) + t(`Écran coupé chez ${tenant}`, `Screen down at ${tenant}`),
        preheader: t('Appelez le restaurant : ses commandes n’arrivent plus en cuisine.', 'Call the restaurant: its orders are not reaching the kitchen.'),
        blocks: [
          { t: 'alert', text: t(`L’écran de service de ${tenant} ne répond plus alors que le restaurant est ouvert.`, `The service screen of ${tenant} has stopped responding while the restaurant is open.`) },
          { t: 'kv', rows: [
            [t('Téléphone du restaurant', 'Restaurant phone'), x.phone ? n(x.phone, 30) : t('non renseigné', 'not set')],
            [t('Dernier signe de vie', 'Last sign of life'), x.minutes != null ? t(`il y a ${x.minutes} min`, `${x.minutes} min ago`) : t('jamais démarré', 'never started')],
          ] },
          { t: 'p', text: t('Appelez le restaurant : rallumer la tablette ou ouvrir l’écran de service sur un téléphone suffit.', 'Call the restaurant: switching the tablet back on, or opening the service screen on a phone, is enough.') },
          { t: 'button', label: t('Voir la fiche du restaurant', 'Open the restaurant record'), url: x.consoleUrl },
        ],
        reason: t('Vous recevez cet e-mail en tant qu’opérateur Winorder.', 'You receive this email as a Winorder operator.'),
      };
    }
    case 'payment_blocked': {
      const x = data as EmailData['payment_blocked'];
      return {
        subject: t(`Paiement en ligne bloqué — ${tenant}`, `Online payment blocked — ${tenant}`),
        preheader: t('Vos clients ne peuvent plus payer en ligne.', 'Your customers can no longer pay online.'),
        blocks: [
          { t: 'alert', text: x.reason === 'account_disabled' ? t('Stripe a désactivé l’encaissement en ligne pour votre restaurant.', 'Stripe has disabled online payments for your restaurant.') : t('Le compte Stripe de votre restaurant n’est pas encore prêt à encaisser.', 'Your restaurant’s Stripe account is not ready to take payments yet.') },
          { t: 'p', text: x.reason === 'account_disabled' ? t('Le paiement en ligne a été coupé automatiquement. Vos clients peuvent toujours payer au comptoir.', 'Online payment was switched off automatically. Your customers can still pay at the counter.') : t('Stripe attend des informations (identité, coordonnées bancaires). Tant que ce n’est pas terminé, les clients qui choisissent « payer en ligne » sont bloqués.', 'Stripe is waiting for information (identity, bank details). Until it is done, customers who choose “pay online” are blocked.') },
          { t: 'p', text: t('Ouvrez les réglages pour terminer la configuration, ou écrivez au support Winorder.', 'Open the settings to finish the setup, or write to Winorder support.') },
          { t: 'button', label: t('Ouvrir les réglages', 'Open the settings'), url: x.settingsUrl },
        ],
        reason: sorry,
      };
    }
    case 'refund_failed': {
      const x = data as EmailData['refund_failed'];
      return {
        subject: t(`Remboursement échoué — ${tenant}`, `Refund failed — ${tenant}`),
        preheader: t('Un client n’a peut-être pas été remboursé.', 'A customer may not have been refunded.'),
        blocks: [
          { t: 'alert', text: t(`${x.count} remboursement${x.count > 1 ? 's ont' : ' a'} échoué dans les dernières 24 h.`, `${x.count} refund${x.count > 1 ? 's' : ''} failed in the last 24 hours.`) },
          { t: 'p', text: t('Un client n’a peut-être pas été remboursé. Vérifiez la liste des commandes ou écrivez au support Winorder : il peut relancer le remboursement.', 'A customer may not have been refunded. Check the orders list or write to Winorder support: they can retry the refund.') },
          { t: 'button', label: t('Voir les commandes', 'See the orders'), url: x.ordersUrl },
        ],
        reason: sorry,
      };
    }
    case 'daily_digest': {
      const x = data as EmailData['daily_digest'];
      const delta = x.previousRevenueCents && x.previousRevenueCents > 0 ? Math.round(((x.revenueCents - x.previousRevenueCents) / x.previousRevenueCents) * 100) : null;
      const rows: [string, string][] = [
        [t('Commandes', 'Orders'), String(x.orders)],
        [t('Chiffre d’affaires', 'Revenue'), money(x.revenueCents)],
        [t('dont payé en ligne', 'of which paid online'), money(x.onlineCents)],
        [t('dont encaissé au comptoir', 'of which taken at the counter'), money(x.counterCents)],
        [t('Panier moyen', 'Average basket'), money(x.averageCents)],
      ];
      if (delta !== null) rows.push([t('Par rapport à la veille', 'Compared with the day before'), `${delta >= 0 ? '+' : ''}${delta} %`]);
      const blocks: Block[] = [{ t: 'h', text: t(`Résumé du ${day(x.date)}`, `Summary for ${day(x.date)}`) }];
      if (x.orders === 0) blocks.push({ t: 'p', text: t('Aucune commande aujourd’hui.', 'No orders today.') });
      else blocks.push({ t: 'kv', rows });
      if (x.top.length > 0) {
        blocks.push({ t: 'p', text: t('Produits les plus vendus :', 'Best sellers:') });
        blocks.push({ t: 'list', items: x.top.slice(0, 3).map((p) => `${p.qty} × ${n(p.name)}`) });
      }
      if (x.ruptures.length > 0) {
        blocks.push({ t: 'p', text: t('Encore en rupture :', 'Still out of stock:') });
        blocks.push({ t: 'list', items: x.ruptures.slice(0, 8).map((r) => n(r)) });
      }
      blocks.push({ t: 'button', label: t('Voir le détail', 'See the details'), url: x.reportUrl });
      return {
        subject: t(`Votre résumé du ${day(x.date)} — ${tenant}`, `Your summary for ${day(x.date)} — ${tenant}`),
        preheader: x.orders === 0 ? t('Aucune commande aujourd’hui.', 'No orders today.') : t(`${x.orders} commande${x.orders > 1 ? 's' : ''}, ${money(x.revenueCents)}.`, `${x.orders} order${x.orders > 1 ? 's' : ''}, ${money(x.revenueCents)}.`),
        blocks,
        reason: sorry,
      };
    }
    case 'morning_ruptures': {
      const x = data as EmailData['morning_ruptures'];
      const more = x.total - x.items.length;
      return {
        subject: t(`${x.total} produit${x.total > 1 ? 's' : ''} encore en rupture — ${tenant}`, `${x.total} item${x.total > 1 ? 's' : ''} still out of stock — ${tenant}`),
        preheader: t('Pensez à les remettre en vente si le stock est revenu.', 'Remember to put them back on sale if they are back in stock.'),
        blocks: [
          { t: 'h', text: t('Bonne journée !', 'Good morning!') },
          { t: 'p', text: t('Ces produits sont toujours indisponibles à la commande :', 'These items are still unavailable to order:') },
          { t: 'list', items: [...x.items.slice(0, 12).map((i) => n(i)), ...(more > 0 ? [t(`et ${more} autre${more > 1 ? 's' : ''}`, `and ${more} more`)] : [])] },
          { t: 'p', text: t('Si le stock est revenu, remettez-les en vente en un clic.', 'If they are back in stock, put them back on sale in one click.') },
          { t: 'button', label: t('Ouvrir le catalogue', 'Open the catalogue'), url: x.catalogUrl },
        ],
        reason: sorry,
      };
    }
    case 'closure_reminder': {
      const x = data as EmailData['closure_reminder'];
      const why = x.reason ? ` (${n(x.reason, 80)})` : '';
      const range = x.from === x.to ? t(`le ${day(x.from)}`, `on ${day(x.from)}`) : t(`du ${day(x.from)} au ${day(x.to)}`, `from ${day(x.from)} to ${day(x.to)}`);
      return x.when === 'starts'
        ? {
            subject: t(`Fermeture exceptionnelle demain — ${tenant}`, `Exceptional closure tomorrow — ${tenant}`),
            preheader: t(`Votre restaurant sera fermé ${range}.`, `Your restaurant will be closed ${range}.`),
            blocks: [
              { t: 'h', text: t('Fermeture exceptionnelle demain', 'Exceptional closure tomorrow') },
              { t: 'p', text: t(`Votre restaurant sera fermé ${range}${why}. Il rouvrira le ${day(x.reopen)}.`, `Your restaurant will be closed ${range}${why}. It will reopen on ${day(x.reopen)}.`) },
              { t: 'p', text: t('Pendant cette période, vos clients voient « fermé » et ne peuvent pas commander.', 'During this period your customers see “closed” and cannot order.') },
              { t: 'button', label: t('Voir mes fermetures', 'See my closures'), url: x.settingsUrl },
            ],
            reason: sorry,
          }
        : {
            subject: t(`La fermeture se termine demain — ${tenant}`, `The closure ends tomorrow — ${tenant}`),
            preheader: t(`Votre restaurant rouvrira le ${day(x.reopen)}.`, `Your restaurant will reopen on ${day(x.reopen)}.`),
            blocks: [
              { t: 'h', text: t('Réouverture bientôt', 'Reopening soon') },
              { t: 'p', text: t(`La fermeture exceptionnelle ${range}${why} se termine demain. Votre restaurant rouvrira le ${day(x.reopen)}.`, `The exceptional closure ${range}${why} ends tomorrow. Your restaurant will reopen on ${day(x.reopen)}.`) },
              { t: 'p', text: t('Pensez à rallumer l’écran de cuisine et à vérifier les produits en rupture.', 'Remember to switch the kitchen screen back on and check the out-of-stock items.') },
              { t: 'button', label: t('Voir mes réglages', 'See my settings'), url: x.settingsUrl },
            ],
            reason: sorry,
          };
    }
    case 'weekly_report': {
      const x = data as EmailData['weekly_report'];
      return {
        subject: t(`Votre rapport de la semaine — ${tenant}`, `Your weekly report — ${tenant}`),
        preheader: n(x.periodLabel),
        blocks: [{ t: 'h', text: t('Rapport de la semaine', 'Weekly report') }, { t: 'p', text: n(x.periodLabel) }, { t: 'button', label: t('Ouvrir les rapports', 'Open the reports'), url: x.reportUrl }],
        reason: sorry,
      };
    }
    case 'monthly_invoice': {
      const x = data as EmailData['monthly_invoice'];
      return {
        subject: t(`Votre facture Winorder de ${n(x.monthLabel, 30)}`, `Your Winorder invoice for ${n(x.monthLabel, 30)}`),
        preheader: money(x.amountCents),
        blocks: [{ t: 'h', text: t('Votre facture', 'Your invoice') }, { t: 'kv', rows: [[n(x.monthLabel, 30), money(x.amountCents)]] }, { t: 'button', label: t('Voir la facture', 'See the invoice'), url: x.invoiceUrl }],
        reason: sorry,
      };
    }
    case 'support_reply': {
      const x = data as EmailData['support_reply'];
      return {
        subject: t('Winorder a répondu à votre demande', 'Winorder replied to your request'),
        preheader: n(x.subject),
        blocks: [{ t: 'h', text: t('Une réponse du support', 'A reply from support') }, { t: 'p', text: n(x.subject, 120) }, { t: 'button', label: t('Lire la réponse', 'Read the reply'), url: x.supportUrl }],
        reason: sorry,
      };
    }
  }
}

/** Fabrique l'e-mail complet (objet, HTML, texte) d'un type donné, dans la langue donnée. */
export function renderEmail<K extends EmailKind>(kind: K, data: EmailData[K], ctx: RenderContext): Rendered {
  const s = spec(kind, data, ctx);
  return renderBlocks({
    locale: ctx.locale,
    subject: s.subject,
    preheader: s.preheader,
    blocks: s.blocks,
    tenantName: ctx.tenantName,
    settingsUrl: KINDS[kind].mandatory ? null : ctx.settingsUrl,
    reason: s.reason,
  });
}
