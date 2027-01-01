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

Tour de contrôle de tout Winorder : **problèmes en direct** (snack ouvert sans écran de service connecté, paiements refusés, remboursement échoué, compte Stripe non prêt, tentatives de connexion répétées, demande de démo sans réponse après 24 h, messages urgents, échéances en retard), fiche de chaque snack (liste « prêt à publier ? », statut, pause, export, suppression sécurisée), comptes Stripe et commission, **facturation et échéances** (abonnements, encaissements, rappels), support (messages des snacks), annonces aux snacks, utilisateurs (mot de passe temporaire, suspension, rang d'opérateur), journal d'activité, état du système, **interrupteur général** des commandes, maintenance et anonymisation RGPD. Le journal garde la trace de chaque action ; aucun mot de passe n'y est écrit.

**Séparation opérateur / snack (sécurité et transparence)** : la console sert à faire marcher la plateforme, pas à regarder le commerce des snacks. L'opérateur ne voit **ni les commandes, ni les clients, ni les ventes** d'un snack : ni dans la console, ni dans son espace (redirection côté serveur ; actions et exports refusés), ni directement dans la base avec sa propre session (règles RLS, fonction `is_tenant_member`). Il voit : l'état de chaque snack (publication, écran de service connecté, paiement en ligne prêt, date de la dernière activité), les pannes techniques, ses propres revenus (abonnements, commission), le support, les demandes de démo et les comptes. Il garde la **configuration** (carte, site, réglages, équipe) pour mettre un snack en place, et peut mettre les commandes d'un snack en pause ou couper toute la plateforme. Annuler une commande, rembourser et bloquer l'appareil d'une fausse commande se font **chez le snack**. Des vérifications automatiques empêchent un retour en arrière (`scripts/check.ts`, `scripts/check-securite.ts`).

- Un snack écrit à l'opérateur depuis **Support** (menu admin et écran de service) ; il voit les réponses avec un badge. L'opérateur lui écrit aussi par **annonces** (maintenance, rappel d'échéance).
- **Mot de passe** : « Mot de passe oublié ? » sur la page de connexion (lien par e-mail), **Mon compte** pour le changer (ancien mot de passe revérifié, déconnexion de tous les appareils), mot de passe temporaire à changer obligatoirement à la première connexion. En local, les e-mails arrivent dans Mailpit : http://127.0.0.1:54424.
- **Maintenance quotidienne** : `GET /api/cron/daily` avec `Authorization: Bearer $CRON_SECRET` (planifier chaque jour, par exemple Vercel Cron) ; ou bouton dans Console > Système. Elle fait expirer les commandes oubliées, passe les abonnements en retard en « impayé », envoie les rappels d'échéance et anonymise les commandes de plus de `ORDER_RETENTION_DAYS` jours (365 par défaut).
- **E-mails automatiques du gérant** (`src/lib/email/`, détail et mise en place pas à pas dans `docs/EMAILS.md`) : invitation d'équipe, mot de passe réinitialisé, alertes en direct (écran de cuisine éteint pendant le service, paiement en ligne bloqué, remboursement échoué), résumé du soir dans le fuseau du snack, rappel du matin des ruptures, rappels de fermeture exceptionnelle. Chaque gérant choisit ses e-mails dans Réglages ; les e-mails de compte sont toujours envoyés. File d'envoi avec journal (Console > E-mails envoyés), réessais, déduplication, limites, adresses qui rebondissent bloquées, aucun secret enregistré. Par défaut (`EMAIL_MODE=log`) **rien n'est envoyé**, tout est seulement journalisé ; l'envoi réel passe par Resend (`EMAIL_MODE=resend`, `RESEND_API_KEY`, `EMAIL_FROM`). Planificateur : `GET /api/cron/alerts` toutes les 5 minutes (avec `Authorization: Bearer $CRON_SECRET`, mode test `?dry=1`). Tests : `npx tsx --conditions=react-server --env-file=.env.local scripts/check-emails.ts`.
- Pas d'envoi d'e-mail à l'opérateur ni aux snacks pour l'instant (les rappels et réponses sont dans l'application). À brancher avec un service d'envoi.


### Créer et mettre en ligne un snack (console)

- **Assistant de création** (`/console/snacks/new`) : identité et adresse (unique, mots réservés interdits) → contact → modèle de carte et gabarit de design → horaires et services → gérant → vérification. Le snack existe dès la première étape, en brouillon : on peut quitter et reprendre (`tenant_onboarding`).
- **Gérant invité sans mot de passe** : son compte est créé avec un secret aléatoire que personne ne connaît ; il reçoit un **lien à usage unique** (1 h, route `/auth/confirm`) pour choisir le sien. L'envoi par e-mail passe par `src/lib/onboarding/notify.ts` (journaux seulement pour l'instant : le chantier e-mails le remplace). Le lien n'est jamais écrit dans le journal d'audit.
- **États** (`src/lib/onboarding/states.ts`) : brouillon → en configuration → prêt à vérifier → **en ligne** ⇄ en pause → suspendu → archivé. Transitions explicites, raison obligatoire pour pause, suspension et archivage, historique complet. Seul « en ligne » accepte des commandes (`createOrder` renvoie `not_found` sinon) ; l'adresse d'un snack hors ligne affiche une page claire (`/[langue]/[snack]/indisponible`), sans jamais montrer la raison interne.
- **Contrôle avant mise en ligne** : registre `src/lib/golive` (un contrôle = une petite fonction, bloquant ou avertissement). Pour en brancher un : `registerGoLiveCheck({ key, label, level, group, run })` ou l'ajouter à `src/lib/golive/checks/index.ts`. Affiché dans la fiche du snack (console) et dans son admin (`/admin/[snack]/mise-en-ligne`). La mise en ligne malgré des points bloquants exige une raison et est tracée « forcée ».
- **Import de la carte par CSV** (`/console/snacks/[snack]/import`) : un seul fichier (lignes `groupe`, `option`, `produit`), aperçu sans rien écrire, validation ligne par ligne, **tout ou rien** (une transaction : fonction SQL `import_menu_catalog`), protection contre l'injection de formule, 2 Mo / 400 produits au maximum, modèle téléchargeable, journal des imports. « Remplacer la carte » est refusé sur un snack en ligne ou ayant déjà des commandes.
- Tests : `npx tsx --conditions=react-server --env-file=.env.local scripts/check-creation.ts` (36 contrôles, données de test nettoyées).

### Pages légales de chaque snack et origine des viandes

- **Infos légales** (menu du gérant, `/admin/<snack>/legal`) : raison sociale, forme juridique, SIRET (clé de Luhn vérifiée), TVA facultative, adresse du siège, e-mail de contact, directeur de la publication, **médiateur de la consommation** (obligatoire pour vendre à des particuliers), hébergeur, contact données personnelles, CGV personnalisées (facultatif). Table `tenant_legal` (lecture publique d'un snack en ligne, écriture par le serveur seulement), action serveur `saveLegal` (rôle contrôlé, revalidation complète, audit).
- **4 pages publiques par snack**, FR/EN, sans script : `/<langue>/<snack>/mentions-legales`, `/cgv`, `/confidentialite`, `/allergenes`, liées dans le pied de page. Les textes (`src/lib/legal/texts.ts`) sont des **modèles** générés à partir de la fiche et des réglages du snack (modes de retrait, paiements proposés, durée de conservation réellement appliquée) ; un avertissement « modèle à faire valider » reste affiché tant que le gérant n'a pas confirmé les avoir relus. Tout est affiché comme texte : aucune saisie ne peut devenir du HTML.
- **Allergènes** : tableau des 14 allergènes réglementaires par produit (liste simple sur téléphone) avec date de confirmation du gérant. **Origine des viandes** : champ « origine » (FR/EN) sur les produits et sur les options de viande, présent dans les données du catalogue public.
- **Contrôles de mise en ligne** : `legalChecks(tenantId)` (`src/lib/legal/golive-checks.ts`) renvoie des contrôles `{ id, label, level, ok, hint, href }` : fiche légale, médiateur et allergènes confirmés (bloquants), origine des viandes et relecture des textes (avertissements). À brancher au registre `src/lib/golive`. Tests : `scripts/check-legal.ts`. Ces textes ne sont **pas** un avis juridique : à faire valider.

### Carte, choix obligatoires et photos (gérant autonome)

- Le **gérant règle toute sa carte** : catégories, produits, groupes d'options et **règles de choix**. Pour chaque choix d'un produit (viandes, sauces, sauce des frites, boisson…) : *obligatoire* (nombre exact) ou *facultatif* (jusqu'à N). Bouton **« Appliquer à toute la catégorie »** (ex. 2 sauces pour tous les tacos). Le serveur impose ces règles à la commande, quoi que fasse le navigateur.
- Modèle de carte : tacos = 2 sauces obligatoires, burgers / sandwichs / galettes / salades = 1, triple burger = 2. Les **frites** (en menu comme seules) ont leur propre choix « Sauce des frites », placé juste après le type de frites.
- Dernière étape de la fiche produit : **récapitulatif de l'assiette** (chaque choix avec sa photo, bouton « Modifier » pour revenir à l'étape).
- **Photos** : une photo envoyée sur un produit ou une option s'applique tout de suite sur le site (assiette de composition, cartes, panier). Sans photo, une illustration prend la place.
- **Règles de choix en mots simples** (fiche produit et onglet **« Règles de choix »**, vue d'ensemble de toute la carte) : obligatoire ou facultatif, **nombre à choisir**, **inclus dans le prix**, **maximum possible** (les choix au-delà des inclus coûtent le prix de l'option, additionné automatiquement et affiché sur les tuiles), **même choix plusieurs fois** (ex. la même sauce deux fois). Réglable produit par produit (`product_option_groups`, migration 0015) ou pour toute une catégorie. Modèle : sauces n incluses (tacos 2, burger 1…) jusqu'à n + 2 à 0,50 € ; sauce des frites 1 incluse, jusqu'à 3.
- **Suggestions avant paiement** (`src/lib/catalog/upsell.ts`) : le client se voit toujours proposer ce qui lui manque, seul ou en menu. Mode par catégorie réglé par le gérant : `always` (desserts : après tout produit), `alone_only` (frites, boissons : si le plat est pris seul), `with_main` (suppléments : après n'importe quel plat). Chaque catégorie n'est proposée qu'**une fois par commande**. Le dessert n'est jamais inclus dans un menu : c'est un produit à part, choisi ou non.
- **Ruptures cohérentes** : mettre « Coca » en rupture (produit) le met aussi en rupture dans les choix de menu du même nom, et inversement.
- **Panier** : une seule copie partagée par toutes les pages ouvertes (`src/lib/persisted-store.ts`) : Next.js garde les pages précédentes en mémoire, un panier par page s'écrasait mutuellement (bug « panier vide » après une commande).

### Design des sites de snacks

- Chaque snack a **son site officiel de marque** (pas une fiche de profil) : barre flottante, accueil plein écran avec grand titre éditorial, bandeau des catégories, « Bienvenue chez… », incontournables, carte (onglets collants, recherche, filtre d'allergènes), « Comment commander », infos pratiques, appel final, pied de page avec liens légaux. Panier en tiroir, fiche produit en feuille, caisse en page.
- **3 gabarits** (`src/lib/design/templates.ts`) : **Maison** (défaut, éditorial), **Street** (rue : lettres condensées, autocollants), **Bistro** (crème et vert, carte à pointillés), plus un **kit de marque** par snack (couleur, polices testées, logo, couverture, accroche) réglé dans *Mon site* avec contrôle de contraste AA côté serveur. Les sections se masquent d'elles-mêmes quand le contenu manque.
- Structure, jetons, variantes, ajout d'un gabarit, règles de contraste : **`docs/DESIGN.md`**. Tests : `npx tsx --conditions=react-server --env-file=.env.local scripts/check-design.ts`.

### Bilan du service et encaissement au comptoir

- **Winorder n'est pas une caisse.** Le snack encaisse avec son TPE ou en espèces, puis touche **« Encaisser »** sur la commande (écran de service) : le montant encaissé est **le total de la commande**, sans saisie ni moyen de paiement. En ligne, l'argent passe par Stripe (vérifié). Les montants du comptoir sont *déclarés* par l'équipe : ils servent aux statistiques du gérant, **jamais à la commission** (celle-ci n'est calculée que sur les paiements Stripe, voir `src/lib/payments/stripe.ts`).
- **Une seule définition de « encaissé »** (`src/lib/stats-report.ts`) : commande payée et non annulée (`payment_status = 'paid'` et statut préparation / prête / remise). Elle est utilisée par la Vue d'ensemble, les Rapports, le Bilan, la liste des commandes et les exports : les chiffres se recoupent au centime près (tests : `scripts/check-bilan.ts`).
- **Bilan du service** (menu *Bilan du service*, `/admin/<snack>/service-report`) : onglets **Aujourd'hui / Hier / Ce mois**, ou un **jour** ou un **mois précis** ; encaissé et commandé, écart expliqué (annulées, expirées, en attente d'encaissement, remises, remboursements), chiffre d’affaires, payé en ligne et encaissé au comptoir (détail jour par jour sur un mois), panier moyen, sur place / à emporter, heures de pointe, temps moyen de préparation, produits les plus et les moins vendus, produits sans aucune vente, catégories, choix les plus pris. Comparaison équitable : *hier à la même heure*, *mêmes jours du mois précédent*.
- **Jour = minuit à minuit, à l'heure du snack** (`business_date`). Un snack ouvert après minuit voit ces commandes sur le jour suivant ; un « jour de service » avec heure de coupure est une évolution possible.
- **Exports** : *Export comptable* (`/service-report/export` : une ligne par jour, ou par mois avec `?year=AAAA`) et export des commandes (colonne « Encaissé », ligne « Total »). CSV en UTF-8 avec BOM, séparateur « ; », virgule décimale : s'ouvre directement dans Excel en France. L'API plafonne chaque réponse à 1 000 lignes : tout est lu page par page, jamais tronqué.
- **Annuler l'encaissement** (gérant seulement, dans *Commandes*) : une commande encaissée au comptoir par erreur redevient « à encaisser » (elle sort aussitôt des chiffres). Impossible pour une commande payée en ligne, remise, annulée ou expirée. Tracé : événement de la commande + journal d'audit (qui, quand, raison). Le bandeau « Annuler » de l'écran de service (équipe, quelques secondes après un clic) reste disponible.

**Contrats** (`/console/contracts`) : remplir une fois « Mes informations », puis « Générer un contrat » (les informations du snack connues sont pré-remplies). Le contrat se télécharge en **Word** ou en **PDF** (impression du navigateur, A4), s'envoie au snack depuis ta messagerie, puis sa version signée (PDF ou photo) se range dans l'application. États : brouillon, envoyé, signé, résilié, annulé ; un contrat envoyé n'est plus modifiable (verrou en base). « Signé » peut reporter l'abonnement, les échéances et la commission sur le snack. Le texte (`src/lib/contracts/template.ts`) est un modèle à faire relire par un juriste.

## Espace du snack (`/admin/<snack>`)

Le gérant exploite son snack seul : commandes, catalogue, **Mon site** (couleurs, polices, logo, images, nom, accroche, engagements, avec aperçu en direct), **Annonces** (bandeau en haut du site avec date de fin, message dans le panier, fermetures exceptionnelles), **Codes promo** (pourcentage ou montant, minimum de commande, dates, nombre d'utilisations), **Partager** (liens et QR codes à imprimer), **Réglages** (horaires, délais, paiements, livraison), **Mon équipe** (comptes « équipe » et mots de passe temporaires), rapports et support. Seule la mise en ligne / hors ligne du site reste côté Winorder. L'opérateur de la plateforme n'a aucun lien vers la console depuis cet espace et ne voit que la configuration (carte, site, réglages, comptes) : jamais les commandes, les clients, les ventes ni l'écran de service.

Codes promo : table `promo_codes` (service_role seulement, jamais lisible par le public). Le navigateur affiche la remise, mais le serveur revérifie le code et la recalcule à la commande (`createOrder`) ; l'utilisation est comptée de façon atomique dans `create_order` (limite jamais dépassée, même à deux clients en même temps). Une commande non réglée qui expire garde son utilisation du code. Le frein aux essais au hasard est en mémoire du serveur : c'est un frein, pas une garantie.

## Anti-abus des commandes

Pensé pour que les clients qui commandent depuis le Wi-Fi du snack ne se gênent jamais : chaque navigateur a un identifiant aléatoire (`src/lib/device.ts`), donc deux téléphones sur le même Wi-Fi sont deux appareils. Un appareil ne peut pas laisser plus de **5 paiements en ligne abandonnés** en 30 minutes (les commandes au comptoir ne comptent pas). Un plafond de **40 commandes en attente par réseau** et par 30 minutes ne vise que les envois automatiques. Le gérant peut bloquer l'appareil d'une fausse commande (dans *Commandes*, chez lui seulement) et l'opérateur peut lever un blocage (Console > Système) ; quelqu'un qui efface les données de son navigateur devient un nouvel appareil, mais reste soumis au plafond du réseau. Les empreintes (`ip_hash`, `net_hash`) sont effacées par l'anonymisation RGPD.

## Parcours de commande : mode, pause, fermeture

- **Dès le départ** : quel que soit le point d'entrée (bouton « Je passe ma commande », clic sur un produit, bouton « + »), le site vérifie d'abord l'état du snack. En **pause** ou **fermé**, un bandeau le dit en haut du site avec la raison, et au premier clic une fenêtre explique la situation : **rien n'est ajouté au panier**. Le serveur refuse aussi la commande (le panier d'un ancien passage ne passe pas).
- **Pause avec raison** : depuis l'écran de service (raisons en un clic ou message libre), ou par l'opérateur dans Console > Snack > Contrôles. Reprendre efface le message. L'interrupteur général de la plateforme coupe tout, avec un texte neutre.
- **Choix du mode** : tant que le client n'a pas choisi, le choix « Sur place / À emporter / Livraison » s'ouvre au premier clic (même directement sur un produit), puis l'action reprend là où il en était. Le choix est rappelé au-dessus de la carte et dans le panier (« Changer »).
- **Dans le panier / au paiement** : trois choix, préremplis avec le choix de départ. Passer à « Livraison » affiche les plateformes du snack (Uber Eats, Deliveroo…) et remplace la validation : la commande se termine chez elles, le panier Winorder n'est pas transféré.

### Commande renforcée (créneaux, table, annulation, alertes)

- **Commander pour plus tard** : le client choisit « Dès que possible » ou une heure aujourd'hui (`src/lib/schedule.ts`, `computeSlots`) : dans les horaires, hors fermeture exceptionnelle, jamais dans le passé, avec un **délai minimum** et une **capacité par créneau** réglables (Réglages → Parcours de commande). La réservation du créneau est **atomique** côté base (fonction `create_order_flow`, verrou par snack et créneau) : jamais plus de commandes que la capacité, même simultanées. Le serveur revérifie toujours le créneau. Sur l'écran de service, une commande pour plus tard reste dans « À venir » jusqu'à X minutes avant l'heure, puis rejoint les commandes à faire (l'équipe est prévenue). Une commande au comptoir pour plus tard n'expire pas avant son heure.
- **Numéro de table** (sur place) : désactivé / facultatif / obligatoire par snack ; prérempli par un lien ou un QR (`?table=12`) ; affiché sur l'écran de service et le suivi ; QR par table sur la page « Partager ».
- **Recherche** dans la carte (sans accents ni majuscules ; nom, description, catégorie) avec un emplacement prévu pour d'autres filtres (`filters`/`filter` de `MenuSection`).
- **Recommander** : historique **local** des 5 dernières commandes de l'appareil (prénom, date, choix du panier, rien d'autre) ; chaque ligne est revérifiée avec la carte du jour (`classifyReorder`) : un produit disparu est signalé, une règle changée passe par « À corriger ».
- **Alerte « prête »** sur le suivi : son, vibration, titre d'onglet clignotant, notification du navigateur si le client l'a autorisée (demandée seulement sur un tap). Interface SMS à prévoir plus tard (aucun SMS pour l'instant).
- **Estimation selon la charge** : délai de base (corrigé par le temps réellement observé, sans jamais être trop optimiste) + commandes en préparation + coup de feu ; **fourchette** annoncée quand la cuisine est chargée.
- **Annulation par le client** (jeton de la commande) : tant qu'elle n'est pas réglée ; payée en ligne : courte fenêtre réglable ou tant qu'elle est « à venir », **remboursée automatiquement** ; jamais une fois prête. Si le remboursement échoue, la commande revient comme avant. Journal d'audit.
- **Écran de service** : chronomètre orange puis rouge (seuils réglables), alarme répétée tant qu'une nouvelle commande n'est pas prise en compte, écran maintenu allumé (message clair si l'appareil ne sait pas), bandeau « Connexion perdue » avec reprise automatique, mode sombre pour la cuisine, texte plus grand.
- **Apple Pay / Google Pay** : voir `docs/PAIEMENT.md` (enregistrement du domaine chez Stripe à faire à la main, non testé sans clés).
- Tests : `npx tsx --conditions=react-server --env-file=.env.local scripts/check-commande.ts` (crée son propre snack de test, le supprime).

## Livraison : renvoi vers les plateformes

Un snack peut indiquer une ou plusieurs plateformes (Uber Eats, Deliveroo, Just Eat, Glovo, Wolt, autre) dans Admin > Réglages > Livraison. Sur son site, « Je passe ma commande » propose alors **Sur place / À emporter / Livraison** ; la livraison renvoie vers la plateforme choisie (lien https uniquement, ouvert dans un nouvel onglet). Sans lien, l'option n'apparaît pas. Les commandes passées sur la plateforme ne passent pas par Winorder.

## Site marketing (à la racine `/`)

Page de présentation pour les propriétaires de snacks, **en français (`/`) et en anglais (`/en`)** — un visiteur dont le navigateur est en anglais est envoyé sur `/en` à sa première visite, sauf s'il a déjà choisi sa langue avec le sélecteur FR / EN. Tous les textes sont dans `src/lib/marketing/dictionary.ts` (le build échoue si une langue a un texte de moins que l'autre). Contenu : démo vivante dans un téléphone (le vrai site `/fr/demo`), visite guidée, calculateur, FAQ, formulaire de demande de démo. Code dans `src/components/marketing/` et `src/app/(marketing)/`.

- Les demandes de démo sont enregistrées dans `demo_requests` (illisible depuis un navigateur) et visibles dans l'admin : `/admin/demandes`. Protections : champ piège, délai minimum, 3 demandes par heure et par appareil, consentement horodaté.
- **À compléter avant la mise en ligne** : `src/lib/marketing/legal.ts` (forme juridique, SIRET, adresse, e-mail de contact, hébergeur). Tant que c'est vide, la page affiche « À compléter ». La section « Tarif » n'affiche volontairement aucun montant.
- Pas encore d'e-mail de notification à chaque demande (il faudra un service d'envoi, par exemple Resend).

## Domaines des snacks et Centre de connexion

Chaque snack se comporte comme un site à part : une **adresse automatique** (`monsnack.<domaine de la plateforme>`) et, au choix, **son propre domaine** (`commande.monsnack.fr`) vérifié par DNS. Le gérant suit tout dans **Connexions** (`/admin/<snack>/connections`) : quatre lignes avec coche verte (**Paiement · Domaine · E-mails · Mise en ligne**), chacune vérifiée automatiquement et expliquée en mots simples. L'opérateur voit tous les domaines dans `/console/domains`.

- **Sécurité** : `src/proxy.ts` ne reconnaît un nom d'hôte que s'il est dans une liste blanche (configuration ou domaine vérifié en base) ; l'admin, la console, la connexion et l'écran de service ne sont **jamais** servis sur le domaine d'un snack ; aucune redirection ouverte ; un domaine vérifié = un seul snack ; le premier qui prouve le contrôle du DNS (enregistrement TXT) gagne.
- **Sans clés** : mode manuel (l'opérateur ajoute le domaine à l'hébergeur à la main et le marque « ajouté »). Avec `VERCEL_API_TOKEN` et `VERCEL_PROJECT_ID`, l'ajout est automatique.
- **Référencement** : balise canonique vers le domaine du snack, `robots.txt` et `sitemap.xml` par domaine. Pour fabriquer un lien vers un snack (e-mails, QR code), utiliser `shareUrl()` / `canonicalUrl()` (`src/lib/domains/public-url.ts`).
- Procédure complète, variables et limites : [docs/DOMAINES.md](docs/DOMAINES.md). Contrôles : `npx tsx --conditions=react-server --env-file=.env.local scripts/check-domaines.ts`.

## Sécurité (détails dans `docs/SECURITE.md`)

- **Double authentification (TOTP)** : obligatoire pour les opérateurs en production (`MFA_POLICY`, absent = « enforce » en production, « off » en développement), recommandée aux gérants (bandeau), **obligatoire par snack** au choix de l'opérateur (console › Sécurité des comptes). Un compte qui l'a activée doit toujours valider son code. Contrôlée côté serveur (`src/lib/auth.ts`) pour les pages, les actions ET les exports. Secours : réinitialisation par l'opérateur, ou `scripts/mfa-reset.ts`.
- **Limitation de débit partagée entre serveurs** (compteurs en base, adresses hachées) : connexion, code à 6 chiffres, mot de passe oublié, codes promo, commandes. Toutes les valeurs sont dans `src/lib/rate-limit/rules.ts` ; larges pour les humains (un Wi-Fi de snack n'est jamais bloqué vite).
- **En-têtes de sécurité** (`src/lib/security/headers.ts`) : CSP, HSTS, cadres interdits et pas de cache sur les zones privées ; variante stricte observée en « Report-Only » (rapports dans le journal).
- **Journal d'activité** étendu (MFA, blocages, rapports CSP) ; ménage RGPD par `security_housekeeping()` (à brancher sur la tâche quotidienne).
- Vérification : `npx tsx --conditions=react-server --env-file=.env.local scripts/check-securite.ts` (38 contrôles : redirection sûre, politique MFA, compteurs atomiques, TOTP réel de bout en bout, droits sur toutes les tables, webhook et tâches planifiées, en-têtes réels).

## Contrôles automatiques

```bash
npm run check       # règles de prix/choix + isolation entre snacks (RLS)
npx tsx --conditions=react-server --env-file=.env.local scripts/check-bilan.ts   # bilan du service, export comptable, annulation d'encaissement
npx tsx --conditions=react-server --env-file=.env.local scripts/check-securite.ts   # sécurité : MFA, limites de débit, droits, en-têtes
npx tsx --conditions=react-server --env-file=.env.local scripts/check-stripe.ts   # paiement en ligne (faux Stripe)
npx tsx --conditions=react-server --env-file=.env.local scripts/check-contracts.ts   # contrats : Word, verrou, fichiers signés, report sur la facturation
npm run typecheck && npm run lint && npm run build
```

## Comment c'est construit

- **Multi-snack** : tout est rattaché à un `tenant_id`. Le site d'un snack est le même code, habillé par des variables CSS issues de son thème (`src/lib/theme.ts`).
- **Règles d'options** (`src/lib/catalog/pricing.ts`) : groupes réutilisables (viandes, sauces…) avec minimum / maximum / offerts, règle du groupe par défaut et personnalisation par produit. Le *même* code guide le client dans le navigateur et **valide + recalcule le prix sur le serveur**.
- **Commande** : le client choisit entre **payer en ligne** (carte, Apple Pay, Google Pay) et **payer au comptoir**. Au comptoir, une commande « À encaisser » n'est préparée qu'une fois marquée « Payé » ; en ligne, elle part en cuisine toute seule dès que la banque valide. Statuts `À encaisser → Payé/en préparation → Prête → Remise`.
- **Paiement en ligne** (`src/lib/payments/`) : Stripe Connect, le snack est le vendeur (paiement créé sur son compte ; il paie les frais de carte, Winorder ne reçoit que la commission). Le navigateur ne dit jamais « payé » : le serveur interroge Stripe et le webhook signé (`/api/stripe/webhook`) confirme ; l'encaissement est atomique (`mark_order_paid`), un montant différent est refusé, un paiement tardif sur commande expirée est remboursé automatiquement, une commande annulée par le snack est remboursée avant d'être annulée. Un double clic ou une coupure réseau ne crée jamais deux commandes (`clientRef`).
- **Images** : chaque produit, sauce, viande, supplément, boisson et catégorie a un emplacement photo (admin > Catalogue). Sans photo, une illustration générée (`src/components/visuals/`) s'affiche : jamais de case vide. L'admin affiche l'avancement « photos envoyées ».
- **Parcours de commande** : l'assiette se compose en direct pendant les choix (étapes guidées, ingrédients qui volent vers l'assiette, ajout qui vole vers le panier, suivi avec trajet animé). Respecte « réduire les animations ».
- **Sécurité** : RLS activé partout ; le navigateur n'a que des droits de lecture. Toutes les écritures passent par des Server Actions qui vérifient le rôle (`src/lib/auth.ts`) puis utilisent la clé `service_role`, **jamais exposée au navigateur**. Les prix ne viennent jamais du client.
- **Cache** : les données publiques d'un snack sont en cache et invalidées (`tenant:<slug>`) à chaque enregistrement dans l'admin.

## Paiement en ligne : Stripe

Sans clés Stripe, le serveur est en **mode démonstration** (`PAYMENTS_MODE=demo`, fausse carte `4242 4242 4242 4242`, aucun vrai débit) — réservé aux snacks marqués `is_demo`. Pour de vrais paiements, suis `docs/PAIEMENT.md` (compte Stripe, clés de test, webhook « comptes connectés », compte de chaque snack, Apple Pay).

## Mise en ligne sur Vercel

La base Supabase en ligne est déjà installée. Il reste :

1. **Créer le compte Vercel**, offre Pro (l'alerte lancée chaque minute et l'usage commercial l'exigent), puis importer le dépôt `winorder`, branche `main`. Le serveur est réglé sur Dublin, à côté de la base (`vercel.json`).
2. **Saisir les variables** (Settings > Environment Variables) avant le premier déploiement :

   | Variable | Valeur |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | comme dans `.env.local` |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | comme dans `.env.local` |
   | `SUPABASE_SERVICE_ROLE_KEY` | comme dans `.env.local` |
   | `STRIPE_SECRET_KEY` | clé de test pour les essais |
   | `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | clé publique de test |
   | `NEXT_PUBLIC_SITE_URL` | l'adresse du site, par exemple `https://winorder.vercel.app` |
   | `CRON_SECRET` | une nouvelle valeur longue et aléatoire |
   | `STRIPE_APPLE_PAY_DOMAIN_REGISTRATION` | `1` |

   Ne pas y mettre `SUPABASE_ACCESS_TOKEN`, `PAYMENTS_MODE` ni `MFA_POLICY`. Si l'adresse obtenue diffère de celle saisie, corriger `NEXT_PUBLIC_SITE_URL` et redéployer.
3. **Supabase** (Authentication > URL Configuration) : mettre l'adresse du site dans « Site URL » et `https://<adresse>/**` dans « Redirect URLs ».
4. **Stripe** (Développeurs > Webhooks, « comptes connectés ») : ajouter `https://<adresse>/api/stripe/webhook` avec les événements `payment_intent.succeeded`, `payment_intent.payment_failed`, `account.updated`, puis saisir `STRIPE_WEBHOOK_SECRET` dans Vercel et redéployer.
5. **Apple Pay** : dans les paiements de chaque restaurant, « Actualiser l'état ».
6. **E-mails** : voir `docs/EMAILS.md` (sans cela, « Mot de passe oublié » n'arrive pas aux gérants).

## À venir

Impression des tickets (imprimante cloud), domaines personnalisés, validation des nouveaux comptes.
