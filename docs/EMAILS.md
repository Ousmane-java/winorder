# E-mails automatiques du gérant et de l'équipe

Winorder envoie des e-mails **aux gérants et aux équipes des snacks** (jamais aux clients, jamais de publicité).
Ce document explique ce qui est envoyé, comment ça marche, et **ce que tu dois faire à la main** pour passer de « journal seulement » à « envoi réel ».

## 1. Ce qui est envoyé

| E-mail | Pour qui | Quand | Désactivable ? |
|---|---|---|---|
| **Invitation du gérant** | le gérant d'un snack | à la création du snack ou « Nouveau lien d'invitation » : lien à usage unique (1 h) pour choisir son mot de passe | non (compte) |
| **Invitation / bienvenue** | le nouveau membre | un compte est créé pour lui (jamais de mot de passe dans l'e-mail) | non (compte) |
| **Mot de passe réinitialisé** | le membre concerné | son gérant réinitialise son mot de passe (jamais le mot de passe lui-même) | non (sécurité) |
| **E-mail de test** | soi-même | bouton « M'envoyer un e-mail de test » (5 par jour au plus) | non |
| **Écran de cuisine éteint** | les gérants | le snack est ouvert, commandes actives, aucun écran de service connecté depuis plus de 3 min ; premier e-mail après 5 min, rappels à +1 h, +4 h, +7 h au plus | oui |
| **Paiement en ligne bloqué** | les gérants | compte Stripe incomplet (alerte), ou Stripe désactive l'encaissement (immédiat, via le webhook) | oui |
| **Remboursement échoué** | les gérants | un remboursement a échoué dans les dernières 24 h (un seul e-mail par incident) | oui |
| **Résumé du soir** | les gérants | 20 min après la fermeture, dans le fuseau du snack : commandes, chiffre d'affaires, en ligne / au comptoir, panier moyen, top 3, ruptures | oui |
| **Rappel du matin** | les gérants | à partir de 9 h locales, si des produits sont en rupture ; au plus un rappel tous les 3 jours tant que la liste ne change pas | oui |
| **Fermeture exceptionnelle** | les gérants | la veille du début et la veille de la fin, à partir de 18 h locales | oui |
| *Rapport hebdomadaire, facture mensuelle, réponse du support* | — | **structure prête, pas encore envoyés** (cachés des réglages) | — |

Chaque gérant choisit ses e-mails facultatifs dans **Réglages > E-mails automatiques**. L'équipe (rôle « équipe ») ne reçoit que les e-mails de compte.
L'adresse de contact du snack (même carte) est mise en **Répondre à** : c'est là qu'arrivent les réponses.

## 2. Comment ça marche

```
action ou planificateur ─▶ enqueueEmail ─▶ table email_outbox ─▶ envoi (Resend) ─▶ statut + journal
                            │ adresse valide ? liste de blocage ? limites ? clé de déduplication ?
```

- **Modèles** (`src/lib/email/templates.ts`, `layout.ts`) : une liste de « blocs » produit le HTML (adapté au mobile) et le texte. Tout est échappé ; seuls les liens `http(s)` sont acceptés. FR/EN selon la langue du snack.
- **File et journal** (`email_outbox`) : un e-mail = une ligne (état, nombre d'essais, prochaine tentative, erreur, identifiant Resend). États : `queued`, `sending`, `sent`, `logged`, `failed`, `bounced`, `complained`, `cancelled` (limite atteinte), `suppressed` (adresse bloquée).
- **Invitation du gérant (lien secret)** (`sendSecretEmail`) : envoyée immédiatement ; le journal n'en garde qu'une version sans le lien. Aucun réessai automatique et pas de bouton « Relancer » : on refait un lien depuis la fiche du snack. L'écran opérateur dit si l'e-mail est parti et garde le lien à copier en secours.
- **Réessais** : échec temporaire (réseau, 429, 5xx) → nouvel essai après 1 min, 5 min, 30 min, 2 h, 12 h ; abandon après 6 tentatives (« Échec », relançable par l'opérateur). Échec définitif (adresse refusée, domaine non vérifié…) → pas de nouvel essai.
- **Déduplication** : chaque e-mail programmé porte une clé unique (incident + numéro d'envoi + destinataire, ou jour + destinataire…). Deux planificateurs en même temps, un double clic, un rejeu : **jamais deux e-mails**.
- **Incidents** (`alert_incidents`) : une alerte « écran éteint » = un incident avec ses rappels, résolu quand l'alerte du moteur disparaît. Détecté par le moteur d'alertes existant (`loadAlerts`).
- **Limites** : 60 e-mails par heure et par snack (hors e-mails de compte), 20 par jour et par destinataire, 5 tests par jour. Au-delà : l'e-mail est annulé et visible dans le journal.
- **Rebonds et signalements** : Resend prévient le webhook ; un rebond définitif ou un signalement bloque l'adresse (`email_suppressions`).
- **Conservation** : le journal (qui contient des adresses e-mail) est purgé après **90 jours** par la maintenance quotidienne.
- **Journal sans secret** : les données des modèles sont filtrées avant enregistrement (clés « mot de passe », « jeton », « clé API », valeurs qui ressemblent à une clé…). Les erreurs sont nettoyées de toute clé. Aucun mot de passe ne passe jamais par ce système.

La console (**Console > E-mails envoyés**) montre le journal (adresses masquées), les compteurs des dernières 24 h, la configuration de l'envoi et un bouton **Relancer** pour les e-mails échoués.

## 3. Variables d'environnement

| Variable | Rôle |
|---|---|
| `EMAIL_MODE` | `log` (défaut) : rien n'est envoyé, l'e-mail est seulement gardé dans le journal. `resend` : envoi réel. |
| `RESEND_API_KEY` | clé API Resend (droit d'envoi uniquement). **Secrète.** |
| `EMAIL_FROM` | adresse d'envoi, ex. `Winorder <noreply@mail.winorder.app>` (domaine vérifié chez Resend) |
| `RESEND_WEBHOOK_SECRET` | secret `whsec_…` du webhook Resend (rebonds) |
| `CRON_SECRET` | secret du planificateur (au moins 8 caractères, idéalement 32+ aléatoires) |
| `NEXT_PUBLIC_SITE_URL` | adresse publique du site (liens des e-mails) |
| `EMAIL_CRON_ALLOW_NOW` | `1` pour autoriser `?now=` en production (déconseillé) |

En local, ne rien régler : le mode « journal » s'applique.

## 4. Mise en place manuelle, pas à pas

### 4.1 Compte Resend et domaine d'envoi
1. Crée un compte sur [resend.com](https://resend.com).
2. **Domains > Add domain** : utilise un sous-domaine dédié à l'envoi, par exemple `mail.winorder.app` (garde le domaine principal propre).
3. Resend affiche des enregistrements DNS à ajouter chez ton registrar. Ajoute-les tels quels :
   - **SPF** : un enregistrement `TXT` (et un `MX` pour le sous-domaine d'envoi) fournis par Resend ;
   - **DKIM** : un enregistrement `TXT` du type `resend._domainkey` ;
   - **DMARC** (recommandé) : `TXT` sur `_dmarc.mail.winorder.app`, par exemple `v=DMARC1; p=none; rua=mailto:dmarc@winorder.app` ; passe à `p=quarantine` quand tout est stable.
4. Clique sur **Verify** : attends que le domaine soit « Verified » (de quelques minutes à quelques heures).
5. **API Keys > Create API key** avec le droit « Sending access » limité à ce domaine. Copie la clé (elle ne s'affiche qu'une fois).

### 4.2 Variables de l'application
Sur l'hébergeur (Vercel > Settings > Environment Variables), jamais dans le code :
```
EMAIL_MODE=resend
RESEND_API_KEY=<la clé>
EMAIL_FROM=Winorder <noreply@mail.winorder.app>
CRON_SECRET=<une longue valeur aléatoire>
NEXT_PUBLIC_SITE_URL=https://winorder.app
```
Teste ensuite avec **Réglages > E-mails automatiques > M'envoyer un e-mail de test** : le journal de la console doit passer à « Envoyé ».

### 4.3 Webhook des rebonds
Resend > **Webhooks > Add endpoint** : URL `https://TON-DOMAINE/api/email/webhook`, événements `email.bounced` et `email.complained`. Copie le « Signing secret » (`whsec_…`) dans `RESEND_WEBHOOK_SECRET`.

### 4.4 Supabase Auth par SMTP Resend (mot de passe oublié, etc.)
Les e-mails « mot de passe oublié » et de confirmation sont envoyés par **Supabase Auth**, pas par notre file : par défaut Supabase limite fortement l'envoi. Il faut lui donner le SMTP de Resend.

Dans le tableau de bord Supabase du projet :
1. **Authentication > Emails > SMTP Settings** (ou « Project Settings > Authentication ») : active **Custom SMTP** avec :
   - Host : `smtp.resend.com`
   - Port : `465` (SSL) — ou `587`
   - Username : `resend`
   - Password : la clé API Resend
   - Sender email : `noreply@mail.winorder.app` (même domaine vérifié) ; Sender name : `Winorder`
2. **Authentication > URL Configuration** : Site URL = `https://winorder.app` ; **Redirect URLs** : ajoute `https://winorder.app/auth/callback` (et `http://localhost:3210/auth/callback` pour le développement). L'application utilise `redirectTo = <NEXT_PUBLIC_SITE_URL>/auth/callback` : sans cette autorisation, le lien du mail est refusé.
3. **Authentication > Rate Limits** : avec un SMTP personnalisé, relève la limite d'e-mails par heure (30 par défaut) selon tes besoins.
4. **Authentication > Emails > Templates** : colle les modèles français ci-dessous (variables Supabase : `{{ .ConfirmationURL }}`, `{{ .Token }}`, `{{ .Email }}`, `{{ .SiteURL }}`).

**Mot de passe oublié (Reset Password)** — objet : `Réinitialise ton mot de passe Winorder`
```html
<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#18181b">
  <h2 style="margin:0 0 12px">Réinitialiser ton mot de passe</h2>
  <p>Tu as demandé à changer ton mot de passe Winorder. Clique sur le bouton pour en choisir un nouveau (le lien est valable une heure).</p>
  <p><a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#E4572E;color:#fff;padding:13px 22px;border-radius:10px;text-decoration:none;font-weight:700">Choisir un nouveau mot de passe</a></p>
  <p style="color:#71717a;font-size:13px">Tu n'as rien demandé ? Ignore ce message : ton mot de passe ne change pas.</p>
</div>
```
**Confirmer l'inscription (Confirm signup)** — objet : `Confirme ton adresse e-mail`
```html
<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#18181b">
  <h2 style="margin:0 0 12px">Confirme ton adresse e-mail</h2>
  <p><a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#E4572E;color:#fff;padding:13px 22px;border-radius:10px;text-decoration:none;font-weight:700">Confirmer mon adresse</a></p>
</div>
```
**Invitation (Invite user)** — objet : `Tu es invité sur Winorder`
```html
<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#18181b">
  <h2 style="margin:0 0 12px">Tu es invité sur Winorder</h2>
  <p><a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#E4572E;color:#fff;padding:13px 22px;border-radius:10px;text-decoration:none;font-weight:700">Accepter l'invitation</a></p>
</div>
```
**Lien magique (Magic Link)**, **Changement d'adresse (Change Email Address)** et **Réauthentification (Reauthentication)** : même mise en forme ; pour la réauthentification, affiche `{{ .Token }}` (code à 6 chiffres) à la place du bouton.

> L'application n'utilise aujourd'hui que « Reset Password ». Les autres modèles sont fournis pour que, le jour où ils servent, ils soient déjà en français et à ton image.

### 4.5 Planificateur
Les e-mails programmés et les alertes nécessitent un appel régulier :

| Route | Fréquence | Rôle |
|---|---|---|
| `GET /api/cron/alerts` | **chaque minute** | alertes en direct (incidents + rappels), résumé du soir, rappel du matin, fermetures, nouveaux essais d'envoi |
| `GET /api/cron/daily` | une fois par jour | maintenance existante + purge du journal d'e-mails (90 jours) |

Les deux exigent `Authorization: Bearer <CRON_SECRET>` (comparaison à temps constant ; refusé si `CRON_SECRET` n'est pas configuré).

- **Vercel Cron** : dans `vercel.json`, par exemple `{"crons":[{"path":"/api/cron/alerts","schedule":"* * * * *"},{"path":"/api/cron/daily","schedule":"0 3 * * *"}]}`. Vercel envoie automatiquement `Authorization: Bearer $CRON_SECRET` quand la variable existe. Vérifie les limites de fréquence de ton offre (un appel par minute demande l'offre Pro ; le fichier `vercel.json` du projet le déclare déjà) ; Vercel propose aussi « Schedules ».
- **Service externe** (cron-job.org, GitHub Actions…) : `curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://TON-DOMAINE/api/cron/alerts`.

Les appels sont **idempotents** et peuvent se chevaucher sans effet : un même e-mail ne part jamais deux fois.

**Mode test** (il faut le secret) :
```bash
# voir ce qui serait envoyé, sans rien envoyer ni enregistrer
curl -H "Authorization: Bearer $CRON_SECRET" "http://localhost:3210/api/cron/alerts?dry=1"
# simuler une heure (développement seulement ; ignoré en production)
curl -H "Authorization: Bearer $CRON_SECRET" "http://localhost:3210/api/cron/alerts?dry=1&now=2026-12-09T22:30:00Z"
```

### 4.6 Domaine d'envoi propre à un snack (option, plus tard)
Aujourd'hui tout part de `mail.winorder.app` avec l'en-tête « *Nom du snack* via Winorder » et le **Reply-To** du snack. Pour qu'un snack envoie depuis **son** domaine (`commande@monsnack.fr`) :
1. créer le domaine chez Resend (API « Domains »), faire ajouter SPF/DKIM par le snack, attendre « Verified » ;
2. stocker ce domaine pour le snack (colonne ou table à ajouter) ;
3. dans `buildFrom` (`src/lib/email/address.ts`), utiliser ce domaine à la place de celui de `EMAIL_FROM` pour ce snack.
Rien d'autre ne change (file, journal, modèles).

## 5. Utiliser le système depuis le code

```ts
import { notifyManagers, notifyTeamInvite } from '@/lib/email/events';

// invitation / bienvenue d'un membre ou d'un gérant (jamais de mot de passe)
await notifyTeamInvite({ tenantId, to: email, role: 'manager' });

// à tous les gérants qui n'ont pas désactivé ce type
await notifyManagers({ tenantId, kind: 'refund_failed', data: { count: 1, ordersUrl }, dedupe: (r) => `refund:${orderId}:${r.userId}` });
```
Ces fonctions ne lèvent jamais d'erreur (elles notent le problème dans les journaux serveur) : l'action métier continue.
Pour un nouveau type d'e-mail : l'ajouter dans `kinds.ts` (obligatoire ou non, valeur par défaut), ses données et son modèle dans `templates.ts`, puis l'appeler.

## 6. Dépannage

- **« Journalisé (non envoyé) »** : `EMAIL_MODE` n'est pas `resend`. Normal en développement.
- **« Échec : EMAIL_MODE=resend mais RESEND_API_KEY ou EMAIL_FROM manque »** : variable absente. Corrige puis **Relancer** dans la console.
- **« Échec : domaine non vérifié »** : termine la vérification DNS chez Resend.
- **Aucun e-mail d'alerte** : `CRON_SECRET` absent ou planificateur non branché ; vérifie `GET /api/cron/alerts?dry=1`.
- **« Annulé (limite) »** : limite par snack ou par destinataire atteinte ; regarde le motif dans la console.
- **« Adresse bloquée »** : l'adresse a rebondi ou signalé un abus ; elle est dans `email_suppressions` (à retirer à la main après vérification).

## 7. Tests

```bash
npx tsx --conditions=react-server --env-file=.env.local scripts/check-emails.ts
```
34 vérifications : modèles FR/EN sans injection HTML, adresses, expéditeur, préférences, déduplication, mode « log » (aucun réseau), envoi simulé (jamais de vrai e-mail), réessais, abandon, limites, adresses bloquées, journal sans secret, réservation sans double envoi, incidents et rappels, résumé du soir selon le fuseau (Paris, New York, Auckland, passage à l'heure d'été), rappel du matin, fermetures exceptionnelles, planificateur protégé, signature du webhook, purge à 90 jours. Les données de test sont supprimées à la fin.
