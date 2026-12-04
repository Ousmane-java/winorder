# Winorder — Plan de travail final

*Rédigé le 4 décembre 2026, avant la reprise du code. Durées = jours de travail effectif, ordre de grandeur (relecture et tests de l'utilisateur compris). Les points juridiques sont des repères à faire valider par un expert-comptable ou un juriste.*

## 0. Cap

- **Produit :** une plateforme unique (un seul code, une seule base), où **chaque snack fonctionne comme un site à part** : son design, son domaine, son Stripe, ses e-mails. Cible : **10 snacks**.
- **Les sites de snacks doivent être vraiment différents, très soignés, professionnels, conformes aux normes de la restauration**, avec un parcours de commande du niveau d'Uber Eats.
- **Winorder n'est pas une caisse.** Le snack encaisse avec son TPE ou en espèces ; il touche « Encaisser » sur la commande (le total est compté automatiquement).
- **Sécurité, fiabilité et exploitation** font partie du produit, pas d'une phase « plus tard ».

## 1. Décisions déjà prises

| Sujet | Décision |
|---|---|
| Modèle | Hybride (plateforme + sites de marque) |
| Planning d'équipe | **Abandonné** (autre projet) |
| Compte client | Jamais obligatoire. Pas de compte pour l'instant. Bouton **« Recommander »** via l'historique local de l'appareil |
| Imprimante | **Pas au démarrage.** L'écran de service suffit. Imprimante cloud (Star CloudPRNT) beaucoup plus tard |
| Stock | Rupture oui/non seulement. « Quantité du jour » éventuellement plus tard. Jamais de vrai stock |
| Encaissement comptoir | Un bouton **« Encaisser »**, montant = total de la commande, pas de moyen de paiement au début |
| Commission Winorder | Calculée **uniquement** sur les paiements Stripe |
| Dessert | Jamais dans un menu : produit à part, proposé une fois par commande |
| Correction après encaissement | Gérant seul, avec trace |

## 2. Ce que tu fais toi-même (hors code)

1. Créer les comptes : **Supabase** (projet production + projet test), **Vercel**, **Resend**, **Stripe** (compte plateforme avec Connect activé), **GitHub** (déjà fait).
2. Acheter le **nom de domaine Winorder** (et décider du sous-domaine des snacks, ex. `monsnack.winorder.app`).
3. **Juridique :** rendez-vous avec un expert-comptable (statut de « suivi des commandes », TVA, abonnement) et un juriste ou un modèle sérieux pour les **CGU/CGV Winorder**, le **contrat de sous-traitance RGPD** et les **mentions légales**.
4. **Prix :** abonnement mensuel, commission éventuelle sur les paiements en ligne, ce qui est compris (domaine perso, photos…).
5. **Photos :** décider si tu proposes un shooting photo (c'est le plus gros levier de vente).
6. Choisir un **médiateur de la consommation** pour Winorder et en expliquer la démarche aux snacks.
7. Définir la **procédure de support** (qui répond, quand) et l'assurance professionnelle.

## 3. Les sites des snacks : design et normes

### 3.1 Principe
Aujourd'hui : une seule mise en page, seules les couleurs changent. Cible : **plusieurs gabarits réellement différents** + un **kit de marque** par snack.

- **Un gabarit** change : la structure de l'accueil (photo plein écran, vidéo, écran partagé, logo centré), la navigation, le style des cartes de produits (grandes photos, liste avec pointillés, tuiles), les formes (rayons, bordures, ombres), la typographie, l'iconographie, les animations, la fiche produit (en pas à pas, en feuille, en page).
- **Le kit de marque** change : logo, palette (suggérée à partir du logo), couple de polices choisi dans une sélection testée, ton des textes, sections (histoire, galerie, avis, équipe, horaires), réseaux sociaux.
- **Photos d'abord** : tous les gabarits sont conçus autour de vraies photos ; les illustrations ne servent qu'en attendant.

### 3.2 Les 5 gabarits à produire
1. **Street** — typographie condensée, couleurs saturées, autocollants, énergie (tacos, kebab).
2. **Bistro** — serif élégant, crème et bois, accueil chaleureux.
3. **Fresh** — clair, aéré, vert et blanc, formes arrondies (salades, healthy).
4. **Night** — sombre, accents vifs, ambiance premium (burgers, soirées).
5. **Diner** — rétro américain, rouge et crème.

Avant tout code : **3 maquettes** de l'écran de commande à valider (1 à 2 jours), puis construction des gabarits.

### 3.3 Normes de la restauration à respecter (à faire valider)
- **Allergènes (14 allergènes réglementaires)** : déjà saisis par produit ; à rendre **visibles avant l'achat**, avec un lien « Allergènes » clair sur la carte et un filtre « sans gluten », etc.
- **Origine des viandes** : l'affichage de l'origine des viandes (bœuf, puis porc, ovin, volaille) est obligatoire en restauration, et l'obligation a été étendue à la **vente à emporter et à la livraison**. → **Nouveau champ « origine » par produit/viande**, affiché sur le site.
- **Prix TTC**, modes de consommation (sur place / emporter), horaires, adresse.
- **Fiche légale propre à chaque snack** : raison sociale, SIRET, adresse, contact, hébergeur, **médiateur de la consommation**, CGV du snack, politique de confidentialité, information sur le droit de rétractation (les denrées périssables en sont en général exclues, à confirmer). Le snack est le vendeur : ces pages doivent être **les siennes**, générées à partir d'un modèle et éditables.
- **Cookies et données personnelles (RGPD / CNIL)** : seulement des traceurs strictement nécessaires (panier, mode) pour éviter la bannière ; durée de conservation (déjà prévue), droit d'accès et de suppression.
- **Accessibilité** : viser le niveau AA (contrastes, clavier, lecteurs d'écran, tailles de texte).
- **Moyens de paiement** : les **titres-restaurant** ne passent pas par Stripe ; ils restent un paiement au comptoir.

### 3.4 Référencement local
Données structurées « Restaurant » et « Menu », plan du site et adresses canoniques par domaine, images de partage par snack, lien vers la fiche Google du snack.

## 4. Le parcours de commande (niveau Uber Eats)

**Déjà en place :** barre de panier, fiche produit pas à pas, choix obligatoires et facultatifs, quantités, suggestions, suivi en direct, code promo, estimation de l'heure, état ouvert/fermé.

**À ajouter :**
- **Commander pour plus tard** (choix d'un créneau) avec **limite de commandes par créneau** pour ne pas saturer la cuisine.
- **Numéro de table** pour la consommation sur place (et QR par table).
- **Apple Pay / Google Pay** (enregistrement automatique de chaque domaine auprès de Stripe).
- **Recherche** dans la carte, **plats populaires**, **filtres allergènes**.
- **« Recommander »** depuis l'historique de l'appareil.
- **Alerte « ta commande est prête »** : son et vibration sur la page de suivi ; SMS en option payante par snack, plus tard.
- **Estimation dynamique** selon la charge de la cuisine.
- **Fenêtre d'annulation** pour le client (courte, avant le début de la préparation).
- **Écran de service renforcé** : chronomètre par commande qui passe au rouge, bip répété, écran qui ne s'éteint jamais, alerte au gérant si l'écran se déconnecte, bouton **« Encaisser »**.
- **Bilan du service** pour le gérant : Aujourd'hui / Hier / Ce mois ; encaissé en ligne (vérifié) et au comptoir (déclaré) ; commandes, panier moyen, produits les plus vendus et les moins vendus, heures de pointe, annulations, remises, export comptable.

## 5. Le SaaS : créer et faire vivre un snack

### 5.1 Création d'un snack (console Winorder)
Assistant en étapes : identité et adresse → gabarit et kit de marque → carte (modèle, import par fichier tableur) → horaires et modes → équipe et invitations → fiche légale → paiement (Stripe) → domaine → e-mails → contrôle de mise en ligne (photos manquantes, allergènes, origine des viandes, fiche légale, Stripe prêt) → mise en ligne par Winorder.

### 5.2 États d'un snack
Brouillon → en configuration → prêt à vérifier → **en ligne** → en pause → suspendu → archivé. La mise en ligne reste décidée par Winorder.

### 5.3 Offres et facturation
Abonnement du snack à Winorder via Stripe Billing, factures conformes, relances automatiques, suspension en cas d'impayé, options (domaine perso, photos…).

### 5.4 Centre de connexion (admin du snack)
Quatre lignes avec coche verte : **Paiement · Domaine · E-mails · Mise en ligne**. Chaque étape est expliquée en mots simples et **vérifiée automatiquement** (test de paiement, vérification DNS, e-mail de test).

## 6. Les branchements

### 6.1 Domaines
- Par défaut : `monsnack.winorder.app` (adresse générique automatique).
- Option : domaine du snack (ex. `commande.monsnack.fr`) : le gérant ajoute un enregistrement DNS ; Winorder ajoute le domaine à l'hébergeur par programme, le certificat de sécurité est automatique, le site reconnaît le domaine pour afficher le bon snack.
- Par domaine : enregistrement Apple Pay chez Stripe, adresse canonique, plan du site.
- L'administration reste sur le domaine Winorder (jamais sur le domaine du snack).

### 6.2 E-mails
- **E-mails de Winorder** (mots de passe, invitations) : Supabase Auth via **SMTP Resend**, modèles en français.
- **E-mails du gérant** : indispensables d'abord (bienvenue/invitation d'équipe, mot de passe, **écran de cuisine éteint pendant le service**, paiement en ligne bloqué) ; utiles ensuite (résumé du soir, rappel de ruptures du matin, fermeture exceptionnelle) ; plus tard (rapport hebdomadaire, facture mensuelle).
- Envoi au nom de Winorder (« Ton snack via Winorder »), réponse vers le snack ; domaine d'envoi propre au snack en option.
- Préférences par gérant, journal des envois dans la console, gestion des rebonds, file d'attente avec nouvel essai.
- **Boîte pro du snack (Zoho)** : hors de Winorder ; on documente seulement les enregistrements DNS pour ne pas casser le site.

### 6.3 Stripe
Stripe Connect (comptes Express) : l'argent va directement au snack ; commission éventuelle prélevée sur le paiement ; webhooks signés ; test en réel avec un petit montant avant l'ouverture.

## 7. Sécurité

- **Comptes :** double authentification pour les opérateurs et les gérants, règles de mot de passe, durée de session, déconnexion de tous les appareils.
- **Isolation entre snacks :** revue complète des règles de la base, tests automatiques conservés et étendus.
- **Secrets :** uniquement dans les variables de l'hébergeur, rotation planifiée, aucune clé dans le code.
- **Abus :** limite de requêtes partagée entre serveurs (la limite actuelle est en mémoire), protection anti-robots sur la commande et la connexion, règles de pare-feu.
- **En-têtes de sécurité et politique de contenu**, analyse automatique des dépendances.
- **Données :** sauvegardes avec restauration testée, conservation limitée (déjà en place), export et suppression à la demande, registre RGPD, contrat de sous-traitance.
- **Traçabilité :** journal d'audit étendu (changements de règles, de montants, d'accès).
- **Paiement :** protection antifraude de Stripe, procédure de remboursement et de litige.
- **Environnements séparés :** test et production, migrations appliquées d'abord sur le test.
- **Incident :** procédure écrite, page d'état.

## 8. Fiabilité et exploitation

- Mesure d'erreurs (Sentry), surveillance de disponibilité, alertes vers toi.
- **Test de charge** simulant le coup de feu de midi avant le premier snack.
- Mode dégradé si internet tombe côté snack (message clair, alerte au gérant).
- Documentation et courtes vidéos pour les gérants, aide intégrée.
- Support : console de tickets (existe), délai de réponse annoncé.

## 9. Étapes, durées et critères de fin

| # | Étape | Contenu | Durée | Fini quand |
|---|---|---|---|---|
| 0 | **Fondations et mise en ligne** | Supabase cloud (prod + test), hébergement, domaine Winorder, SMTP Resend, secrets, sauvegardes, mesure d'erreurs, limite de requêtes partagée, pages légales Winorder, envoi sur GitHub | 3–5 j | L'application tourne en ligne, un snack de démo fonctionne de bout en bout, e-mails de mot de passe reçus |
| 1 | **Commande renforcée** | Créneaux et capacité, numéro de table, Apple/Google Pay, recherche et filtres, « Recommander », alerte « prête », estimation dynamique, annulation, écran de service renforcé, bouton « Encaisser » | 7–10 j | Parcours complet testé sur téléphone, mobile et ordinateur |
| 2 | **Bilan du service** | Aujourd'hui / Hier / Ce mois, répartition, produits, pics, export | 2–3 j | Les chiffres recoupent la liste des commandes |
| 3 | **Conformité des sites** | Origine des viandes, allergènes visibles et filtre, fiche légale par snack, accessibilité, cookies | 3–4 j | Liste de contrôle « conforme » validée par un professionnel |
| 4 | **Design multi-gabarits** | 3 maquettes → 5 gabarits + kit de marque + photos d'abord | 10–15 j | 2 snacks de test ont des sites visiblement différents |
| 5 | **SaaS : création et connexion** | Assistant de création, import de carte, contrôle de mise en ligne, états, Stripe Billing, domaines (générique + personnalisé), Centre de connexion | 8–12 j | Un snack est créé et mis en ligne sans toi, domaine perso compris |
| 6 | **E-mails du gérant** | Modèles, préférences, événements, résumé du soir, journal d'envoi | 3–4 j | Les trois e-mails indispensables arrivent, les autres sont paramétrables |
| 7 | **Sécurité et conformité** | Double authentification, anti-robots, politique de contenu, revue d'isolation, RGPD, test de charge | 5–7 j | Liste de contrôle sécurité passée, test de charge réussi |
| 8 | **Pilote (1 snack)** | Mise en place réelle, formation, correction | 1–2 sem. | 2 semaines sans incident bloquant |
| 9 | **Déploiement de 9 snacks suivants** | Procédure répétable, ~1 à 2 h de mise en place par snack | continu | 10 snacks en ligne |

**Total de développement : environ 8 à 12 semaines** de travail effectif, hors pilote. Chemin critique : 0 → 1 → 5 ; le design (4) peut avancer en parallèle de 1 et 2.

## 10. Hors périmètre (volontairement)

Planning d'équipe, vrai stock, compte client obligatoire, imprimante de tickets (plus tard), prise de commande au comptoir par l'équipe, caisse certifiée.

## 11. Risques et questions ouvertes

- **Statut légal de « Encaisser »** : à faire valider par un comptable (suivi des commandes vs caisse).
- **Origine des viandes** : l'obligation a évolué plusieurs fois (2022, 2023, 2025) ; vérifier le texte en vigueur avant de promettre la conformité.
- **Titres-restaurant** : au comptoir seulement.
- **Coûts réels** (hébergement, base, e-mails, SMS) à recalculer au moment du choix des offres.
- **Qualité des photos** : sans bonnes photos, même un très beau gabarit déçoit.
- **Charge du coup de feu** : à prouver par un test, pas à supposer.
