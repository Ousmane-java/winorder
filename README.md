# Winorder by Wincom — site et commande en ligne pour snacks

Une seule application sert **tous** les snacks : chaque snack a son propre site (couleurs, polices, structure, textes, carte), sa commande en ligne, son écran de service et son tableau de bord. Next.js 16 (Cache Components) + Supabase (Postgres, Auth, Realtime, Storage).

## Lancer en local

Prérequis : Node 22+, Docker démarré.

```bash
npm install
npx supabase start -x edge-runtime,imgproxy,logflare,vector,supavisor   # base locale (ports 54421/54422, voir supabase/config.toml)
npm run db:reset      # applique le schéma et recrée les données de démonstration
npm run dev           # http://localhost:3210
```

| Quoi | Adresse |
|---|---|
| **Console de la plateforme (opérateur)** | http://localhost:3210/console |
| **Site marketing Winorder by Wincom** | http://localhost:3210/ |
| Site du snack de démonstration (FR / EN) | http://localhost:3210/fr/demo · http://localhost:3210/en/demo |
| Connexion professionnelle | http://localhost:3210/login |
| Écran de service (cuisine / comptoir) | http://localhost:3210/service/demo |
| Tableau de bord | http://localhost:3210/admin/demo |
| Nouveau snack (opérateur) | http://localhost:3210/admin/new |
| Studio Supabase local | http://127.0.0.1:54423 |

Comptes de démonstration (base locale uniquement, mot de passe `Demo1234!snack`) :

| Rôle | E-mail | Voit |
|---|---|---|
| Opérateur | `operateur@winorder.test` | Tout, tous les snacks (design, règles d'options, équipe) |
| Gérant | `gerant@demo.test` | Produits, prix, ruptures, horaires, rapports, commandes |
| Équipe | `equipe@demo.test` | Écran de service uniquement |

## Console de la plateforme (`/console`, opérateur uniquement)

Tour de contrôle de tout Winorder : **problèmes en direct** (snack ouvert sans écran de service connecté, commandes oubliées ou en retard, paiements refusés, remboursement échoué, compte Stripe non prêt, tentatives de connexion répétées, demande de démo sans réponse après 24 h, messages urgents, échéances en retard), chiffres par jour et par snack, fiche de chaque snack (liste « prêt à publier ? », statut, pause, export, suppression sécurisée), commandes de toute la plateforme (recherche, annulation avec remboursement, blocage d'un appareil, export CSV), paiements et commissions, **facturation et échéances** (abonnements, encaissements, rappels), support (messages des snacks), annonces aux snacks, utilisateurs (mot de passe temporaire, suspension, rang d'opérateur), journal d'activité, état du système, **interrupteur général** des commandes, maintenance et anonymisation RGPD. Le journal garde la trace de chaque action ; aucun mot de passe n'y est écrit.

**Séparation opérateur / snack (sécurité et transparence)** : l'opérateur ne peut PAS ouvrir l'écran de service, la vue d'ensemble, les commandes, les rapports ni le support d'un snack (redirection côté serveur ; les actions et exports correspondants lui sont refusés). Il garde la **configuration** (site et apparence, réglages et paiements, équipe et comptes) pour mettre un snack en place, et la console pour l'exploitation de la plateforme (chiffres, alertes, commandes sans téléphone des clients, annulation avec raison obligatoire, pause avec message). Chaque snack voit dans ses Réglages ce que l'équipe Winorder peut faire.

- Un snack écrit à l'opérateur depuis **Support** (menu admin et écran de service) ; il voit les réponses avec un badge. L'opérateur lui écrit aussi par **annonces** (maintenance, rappel d'échéance).
- **Mot de passe** : « Mot de passe oublié ? » sur la page de connexion (lien par e-mail), **Mon compte** pour le changer (ancien mot de passe revérifié, déconnexion de tous les appareils), mot de passe temporaire à changer obligatoirement à la première connexion. En local, les e-mails arrivent dans Mailpit : http://127.0.0.1:54424.
- **Maintenance quotidienne** : `GET /api/cron/daily` avec `Authorization: Bearer $CRON_SECRET` (planifier chaque jour, par exemple Vercel Cron) ; ou bouton dans Console > Système. Elle fait expirer les commandes oubliées, passe les abonnements en retard en « impayé », envoie les rappels d'échéance et anonymise les commandes de plus de `ORDER_RETENTION_DAYS` jours (365 par défaut).
- Pas d'envoi d'e-mail à l'opérateur ni aux snacks pour l'instant (les rappels et réponses sont dans l'application). À brancher avec un service d'envoi.


### Carte, choix obligatoires et photos (gérant autonome)

- Le **gérant règle toute sa carte** : catégories, produits, groupes d'options et **règles de choix**. Pour chaque choix d'un produit (viandes, sauces, sauce des frites, boisson…) : *obligatoire* (nombre exact) ou *facultatif* (jusqu'à N). Bouton **« Appliquer à toute la catégorie »** (ex. 2 sauces pour tous les tacos). Le serveur impose ces règles à la commande, quoi que fasse le navigateur.
- Modèle de carte : tacos = 2 sauces obligatoires, burgers / sandwichs / galettes / salades = 1, triple burger = 2. Les **frites** (en menu comme seules) ont leur propre choix « Sauce des frites », placé juste après le type de frites.
- Dernière étape de la fiche produit : **récapitulatif de l'assiette** (chaque choix avec sa photo, bouton « Modifier » pour revenir à l'étape).
- **Photos** : une photo envoyée sur un produit ou une option s'applique tout de suite sur le site (assiette de composition, cartes, panier). Sans photo, une illustration prend la place.
- **Règles de choix en mots simples** (fiche produit et onglet **« Règles de choix »**, vue d'ensemble de toute la carte) : obligatoire ou facultatif, **nombre à choisir**, **inclus dans le prix**, **maximum possible** (les choix au-delà des inclus coûtent le prix de l'option, additionné automatiquement et affiché sur les tuiles), **même choix plusieurs fois** (ex. la même sauce deux fois). Réglable produit par produit (`product_option_groups`, migration 0015) ou pour toute une catégorie. Modèle : sauces n incluses (tacos 2, burger 1…) jusqu'à n + 2 à 0,50 € ; sauce des frites 1 incluse, jusqu'à 3.
- **Suggestions avant paiement** (`src/lib/catalog/upsell.ts`) : le client se voit toujours proposer ce qui lui manque, seul ou en menu. Mode par catégorie réglé par le gérant : `always` (desserts : après tout produit), `alone_only` (frites, boissons : si le plat est pris seul), `with_main` (suppléments : après n'importe quel plat). Chaque catégorie n'est proposée qu'**une fois par commande**. Le dessert n'est jamais inclus dans un menu : c'est un produit à part, choisi ou non.
- **Ruptures cohérentes** : mettre « Coca » en rupture (produit) le met aussi en rupture dans les choix de menu du même nom, et inversement.
- **Panier** : une seule copie partagée par toutes les pages ouvertes (`src/lib/persisted-store.ts`) : Next.js garde les pages précédentes en mémoire, un panier par page s'écrasait mutuellement (bug « panier vide » après une commande).

## Espace du snack (`/admin/<snack>`)

Le gérant exploite son snack seul : commandes, catalogue, **Mon site** (couleurs, polices, logo, images, nom, accroche, engagements, avec aperçu en direct), **Annonces** (bandeau en haut du site avec date de fin, message dans le panier, fermetures exceptionnelles), **Codes promo** (pourcentage ou montant, minimum de commande, dates, nombre d'utilisations), **Partager** (liens et QR codes à imprimer), **Réglages** (horaires, délais, paiements, livraison), **Mon équipe** (comptes « équipe » et mots de passe temporaires), rapports et support. Seule la mise en ligne / hors ligne du site reste côté Winorder. L'opérateur de la plateforme n'a aucun lien vers la console depuis cet espace et ne voit que la configuration (carte, site, réglages, comptes) : jamais les commandes ni l'écran de service.

Codes promo : table `promo_codes` (service_role seulement, jamais lisible par le public). Le navigateur affiche la remise, mais le serveur revérifie le code et la recalcule à la commande (`createOrder`) ; l'utilisation est comptée de façon atomique dans `create_order` (limite jamais dépassée, même à deux clients en même temps). Une commande non réglée qui expire garde son utilisation du code. Le frein aux essais au hasard est en mémoire du serveur : c'est un frein, pas une garantie.

## Anti-abus des commandes

Pensé pour que les clients qui commandent depuis le Wi-Fi du snack ne se gênent jamais : chaque navigateur a un identifiant aléatoire (`src/lib/device.ts`), donc deux téléphones sur le même Wi-Fi sont deux appareils. Un appareil ne peut pas laisser plus de **5 paiements en ligne abandonnés** en 30 minutes (les commandes au comptoir ne comptent pas). Un plafond de **40 commandes en attente par réseau** et par 30 minutes ne vise que les envois automatiques. L'opérateur peut bloquer un appareil depuis la console ; quelqu'un qui efface les données de son navigateur devient un nouvel appareil, mais reste soumis au plafond du réseau. Les empreintes (`ip_hash`, `net_hash`) sont effacées par l'anonymisation RGPD.

## Parcours de commande : mode, pause, fermeture

- **Dès le départ** : quel que soit le point d'entrée (bouton « Je passe ma commande », clic sur un produit, bouton « + »), le site vérifie d'abord l'état du snack. En **pause** ou **fermé**, un bandeau le dit en haut du site avec la raison, et au premier clic une fenêtre explique la situation : **rien n'est ajouté au panier**. Le serveur refuse aussi la commande (le panier d'un ancien passage ne passe pas).
- **Pause avec raison** : depuis l'écran de service (raisons en un clic ou message libre), ou par l'opérateur dans Console > Snack > Contrôles. Reprendre efface le message. L'interrupteur général de la plateforme coupe tout, avec un texte neutre.
- **Choix du mode** : tant que le client n'a pas choisi, le choix « Sur place / À emporter / Livraison » s'ouvre au premier clic (même directement sur un produit), puis l'action reprend là où il en était. Le choix est rappelé au-dessus de la carte et dans le panier (« Changer »).
- **Dans le panier / au paiement** : trois choix, préremplis avec le choix de départ. Passer à « Livraison » affiche les plateformes du snack (Uber Eats, Deliveroo…) et remplace la validation : la commande se termine chez elles, le panier Winorder n'est pas transféré.

## Livraison : renvoi vers les plateformes

Un snack peut indiquer une ou plusieurs plateformes (Uber Eats, Deliveroo, Just Eat, Glovo, Wolt, autre) dans Admin > Réglages > Livraison. Sur son site, « Je passe ma commande » propose alors **Sur place / À emporter / Livraison** ; la livraison renvoie vers la plateforme choisie (lien https uniquement, ouvert dans un nouvel onglet). Sans lien, l'option n'apparaît pas. Les commandes passées sur la plateforme ne passent pas par Winorder.

## Site marketing (à la racine `/`)

Page de présentation pour les propriétaires de snacks, **en français (`/`) et en anglais (`/en`)** — un visiteur dont le navigateur est en anglais est envoyé sur `/en` à sa première visite, sauf s'il a déjà choisi sa langue avec le sélecteur FR / EN. Tous les textes sont dans `src/lib/marketing/dictionary.ts` (le build échoue si une langue a un texte de moins que l'autre). Contenu : démo vivante dans un téléphone (le vrai site `/fr/demo`), visite guidée, calculateur, FAQ, formulaire de demande de démo. Code dans `src/components/marketing/` et `src/app/(marketing)/`.

- Les demandes de démo sont enregistrées dans `demo_requests` (illisible depuis un navigateur) et visibles dans l'admin : `/admin/demandes`. Protections : champ piège, délai minimum, 3 demandes par heure et par appareil, consentement horodaté.
- **À compléter avant la mise en ligne** : `src/lib/marketing/legal.ts` (forme juridique, SIRET, adresse, e-mail de contact, hébergeur). Tant que c'est vide, la page affiche « À compléter ». La section « Tarif » n'affiche volontairement aucun montant.
- Pas encore d'e-mail de notification à chaque demande (il faudra un service d'envoi, par exemple Resend).

## Contrôles automatiques

```bash
npm run check       # règles de prix/choix + isolation entre snacks (RLS)
npm run typecheck && npm run lint && npm run build
```

## Comment c'est construit

- **Multi-snack** : tout est rattaché à un `tenant_id`. Le site d'un snack est le même code, habillé par des variables CSS issues de son thème (`src/lib/theme.ts`).
- **Règles d'options** (`src/lib/catalog/pricing.ts`) : groupes réutilisables (viandes, sauces…) avec minimum / maximum / offerts, règle du groupe par défaut et personnalisation par produit. Le *même* code guide le client dans le navigateur et **valide + recalcule le prix sur le serveur**.
- **Commande** : le client choisit entre **payer en ligne** (carte, Apple Pay, Google Pay) et **payer au comptoir**. Au comptoir, une commande « À encaisser » n'est préparée qu'une fois marquée « Payé » ; en ligne, elle part en cuisine toute seule dès que la banque valide. Statuts `À encaisser → Payé/en préparation → Prête → Remise`.
- **Paiement en ligne** (`src/lib/payments/`) : Stripe Connect (l'argent va sur le compte du snack, moins la commission de la plateforme). Le navigateur ne dit jamais « payé » : le serveur interroge Stripe et le webhook signé (`/api/stripe/webhook`) confirme ; l'encaissement est atomique (`mark_order_paid`), un montant différent est refusé, un paiement tardif sur commande expirée est remboursé automatiquement, une commande annulée par le snack est remboursée avant d'être annulée. Un double clic ou une coupure réseau ne crée jamais deux commandes (`clientRef`).
- **Images** : chaque produit, sauce, viande, supplément, boisson et catégorie a un emplacement photo (admin > Catalogue). Sans photo, une illustration générée (`src/components/visuals/`) s'affiche : jamais de case vide. L'admin affiche l'avancement « photos envoyées ».
- **Parcours de commande** : l'assiette se compose en direct pendant les choix (étapes guidées, ingrédients qui volent vers l'assiette, ajout qui vole vers le panier, suivi avec trajet animé). Respecte « réduire les animations ».
- **Sécurité** : RLS activé partout ; le navigateur n'a que des droits de lecture. Toutes les écritures passent par des Server Actions qui vérifient le rôle (`src/lib/auth.ts`) puis utilisent la clé `service_role`, **jamais exposée au navigateur**. Les prix ne viennent jamais du client.
- **Cache** : les données publiques d'un snack sont en cache et invalidées (`tenant:<slug>`) à chaque enregistrement dans l'admin.

## Paiement en ligne : Stripe

Sans clés Stripe, le serveur est en **mode démonstration** (`PAYMENTS_MODE=demo`, fausse carte `4242 4242 4242 4242`, aucun vrai débit) — réservé aux snacks marqués `is_demo`. Pour de vrais paiements :

1. Crée un compte Stripe, active **Connect** (comptes Express). Commence avec les clés de **test**.
2. Renseigne `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` (voir `.env.example`) et **retire** `PAYMENTS_MODE`.
3. Webhook Stripe : `https://TON-DOMAINE/api/stripe/webhook`, événements `payment_intent.succeeded`, `payment_intent.payment_failed`, `account.updated`.
4. Admin > Réglages > Paiements : « Créer le compte Stripe du snack » (le gérant remplit ses informations bancaires chez Stripe), « Actualiser l'état », puis activer le paiement en ligne.
5. Apple Pay : à enregistrer pour ton domaine dans Stripe (Paramètres > Moyens de paiement > Domaines).

## Passer en production (Supabase cloud + Vercel)

1. Crée un projet Supabase ; applique les migrations : `npx supabase link --project-ref <ref>` puis `npx supabase db push`.
2. Dans Vercel, renseigne `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (voir `.env.example`).
3. Crée ton compte opérateur (Auth Supabase) puis ajoute son `user_id` dans `platform_admins`.
4. Supabase Auth : désactive les inscriptions publiques et configure l'URL du site.

## À venir

Impression des tickets (imprimante cloud), domaines personnalisés, validation des nouveaux comptes.
