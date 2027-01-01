# Sécurité de Winorder

*Document vivant, à relire avant l'ouverture au public puis chaque trimestre. Les points juridiques (RGPD, contrats) sont des repères : à faire valider par un juriste ou un DPO.*

## 1. En résumé : ce qui est en place

| Domaine | Ce qui protège | Où |
|---|---|---|
| Connexion | Mots de passe forts (10+ caractères, majuscule, minuscule, chiffre), freins contre le devinage (par compte, par adresse, global), messages identiques que le compte existe ou non, redirection après connexion limitée au site | `src/app/actions/auth.ts`, `src/lib/rate-limit/rules.ts`, `src/lib/security/safe-redirect.ts` |
| Double authentification | Code d'une application (TOTP). **Obligatoire pour les opérateurs en production**, au choix du snack pour les gérants/équipe, validation toujours exigée pour qui l'a activée | `src/lib/auth.ts`, `src/lib/security/mfa-policy.ts`, `src/app/actions/mfa.ts` |
| Droits | Contrôle côté serveur à CHAQUE page et action (rôles opérateur / gérant / équipe), l'opérateur n'entre pas dans l'exploitation d'un snack et ne lit ni ses commandes, ni ses clients, ni ses ventes (écrans, exports et base) | `src/lib/auth.ts`, `src/app/actions/admin/shared.ts` |
| Isolation des snacks | Règles de base de données (RLS) : un visiteur ne lit que la carte des snacks en ligne ; un gérant ne voit que son snack ; toutes les tables vérifiées automatiquement (37 aujourd'hui) | `supabase/migrations`, `scripts/check-securite.ts` |
| Abus | Compteurs PARTAGÉS en base (atomiques), protection anti-abus des commandes (appareil / réseau), pièges à robots sur le formulaire de démo | `src/lib/rate-limit`, `src/lib/orders/create.ts` |
| Navigateur | CSP, HSTS, cadres interdits, pas de cache sur les zones privées, cookies « Secure » | `src/lib/security/headers.ts`, `next.config.ts` |
| Paiement | Le navigateur n'est jamais cru (Stripe interrogé), webhook à signature vérifiée, paiement rattaché au compte Stripe du bon snack, montant revérifié, idempotence | `src/lib/payments`, `src/app/api/stripe/webhook` |
| Fichiers | Images : type RÉEL vérifié (octets), SVG refusé, 3 Mo, uniquement dans le dossier du snack ; envoi uniquement par le serveur | `src/app/actions/admin/catalog.ts` |
| Traces | Journal d'activité (connexions, MFA, rôles, exports, prix, domaines…), adresses HACHÉES, jamais de secret | `src/lib/audit.ts`, console > Journal |
| E-mails | Échappement, anti-injection d'en-têtes, webhook de rebonds signé | `src/lib/email` |
| Domaines | Un nom d'hôte n'est reconnu que s'il est vérifié (DNS) et appartient à un seul snack ; jamais d'espace privé sur un domaine de snack | `src/lib/domains`, `src/proxy.ts` |

## 2. Modèle de menaces

| Menace | Exemple | Parade | Risque restant |
|---|---|---|---|
| Vol ou devinage de mot de passe | Attaque par dictionnaire sur un gérant | Freins par compte et par adresse (8 échecs / 15 min), global (60 / h), mots de passe forts, **double authentification** | Faible avec MFA ; moyen sans |
| Compte opérateur compromis | Accès à tous les snacks | MFA obligatoire en production, journal, séparation (pas d'accès à l'exploitation des snacks), exports journalisés | Faible. Garder deux appareils enregistrés |
| Un snack lit un autre snack | Gérant qui change un identifiant dans l'adresse | RLS + contrôle serveur filtré par `tenant_id` sur chaque écriture | Faible (tests automatiques) |
| Falsification du prix / du paiement | Client qui modifie le panier ou le « payé » | Le serveur recalcule tout, interroge Stripe, webhook signé | Faible |
| Robots sur la commande ou le code promo | Inondation de fausses commandes, devinage de codes | Limites partagées + anti-abus existant (appareil / réseau) | Faible ; un robot patient reste possible |
| Spam du formulaire de démo | Remplissage automatique | Piège caché, durée minimale, 3 / heure / adresse | Faible |
| Injection (formules CSV, e-mails, HTML) | Prénom « =HYPERLINK(…) », nom de snack avec `<script>` | Neutralisation CSV, échappement des e-mails, React échappe l'affichage, aucun HTML libre | Faible |
| Détournement de domaine | Un snack déclare le domaine d'un autre | Vérification DNS (TXT) et unicité du domaine | Faible |
| Vol de jetons de session (XSS) | Script injecté qui lit les cookies | CSP, aucun HTML utilisateur, `script-src-attr 'none'` ; cookies non « HttpOnly » (voir §10) | **Moyen** : voir risques restants |
| Fuite d'une clé | Clé de service publiée par erreur | Variables d'environnement seulement, dépôt privé, analyse de secrets, rotation (§6) | Dépend de la discipline |
| Panne ou perte de données | Suppression, incident Supabase | Sauvegardes quotidiennes + restauration à tester (§7) | À valider par un test |
| Hameçonnage d'un gérant | Faux e-mail « Winorder » | MFA, e-mails depuis un domaine vérifié (SPF/DKIM/DMARC), consigne de ne jamais donner son mot de passe | Humain |

## 3. Double authentification

### Politique

| Qui | Règle |
|---|---|
| Opérateurs (comptes de la plateforme) | **Obligatoire** quand `MFA_POLICY=enforce` (défaut en production) |
| Gérants | Recommandée (bandeau) ; **obligatoire** si l'opérateur choisit « Obligatoire pour les gérants » ou « pour tous » pour ce snack (console > Sécurité des comptes) |
| Équipe | Facultative ; obligatoire seulement avec « pour tous » |
| Tout compte qui l'a activée | **Toujours** validée à la connexion, quel que soit le réglage |

- En développement local, `MFA_POLICY` est « off » par défaut : seule la validation volontaire s'applique, pour ne pas gêner les tests. Pour tester les obligations : `MFA_POLICY=enforce` dans `.env.local`.
- **Ne jamais mettre `MFA_POLICY=off` en production** (point de la liste de contrôle).
- Les contrôles sont faits côté serveur dans `getAccess` / `requireAccess` / `assertAccess` / `requireOperator` / `assertOperator` : pages, actions ET routes (exports) y passent.
- Niveau lu dans le jeton de session (`aal1` mot de passe seul, `aal2` code validé) ; liste des appareils lue chez Supabase à chaque requête (pas de copie locale).

### Appareils et codes de secours
- Jusqu'à 3 appareils (applications) par compte ; **enregistrer deux appareils** est recommandé.
- Supabase ne fournit pas de codes de récupération. Le secours est donc :
  1. **Un gérant** perd son téléphone → il contacte le support ; **l'opérateur vérifie son identité** (appel sur le numéro connu, etc.) puis, dans la console > Sécurité des comptes, clique « Réinitialiser » : les appareils sont retirés (journalisé). Le gérant se reconnecte avec son mot de passe et réactive la protection.
  2. **Un opérateur** perd son téléphone → avec le second appareil, ou, à défaut, le propriétaire exécute `npx tsx --env-file=.env.local scripts/mfa-reset.ts <e-mail> --confirm` (avec les variables de production dans son terminal). Journalisé.
- Retirer son dernier appareil est **refusé** quand la double authentification est obligatoire pour le compte.

### Activer côté Supabase (production)
Authentication › Sign In / Providers › Multi-Factor › **TOTP : Enrollment et Verification activés** (le fichier `supabase/config.toml` ne le fait que pour le local).

## 4. Limitation de débit (compteurs partagés en base)

Principe : **strict contre les robots, large pour les humains.** Un snack = un seul Wi-Fi pour l'équipe ; des clients partagent l'adresse d'un opérateur mobile. On ne bloque donc jamais une adresse seule trop vite. Toutes les valeurs sont dans `src/lib/rate-limit/rules.ts`.

| Règle | Limite | Compté |
|---|---|---|
| Connexion, par adresse | 60 / 15 min | toutes les tentatives |
| Connexion, par compte + adresse | 8 / 15 min | échecs seulement ; remis à zéro après un succès |
| Connexion, par compte (toutes adresses) | 60 / h | échecs seulement |
| Code à 6 chiffres (MFA) | 6 / 10 min | échecs |
| Changement de mot de passe | 6 / 15 min | mots de passe actuels faux |
| Mot de passe oublié, par adresse / par e-mail | 10 / h ; 3 / h | demandes (réponse toujours identique) |
| Code promo | 8 / 10 min par adresse et snack | échecs seulement |
| Commandes, par appareil | 40 / 10 min | tentatives (s'ajoute à l'anti-abus de `createOrder`) |
| Commandes, par réseau et snack | 600 / 10 min | tentatives (inondation seulement) |
| Rapports CSP | 1 / h par type de violation | |

- Fenêtre glissante approchée, incrément **atomique** (testé : 60 requêtes simultanées pour une limite de 20 → exactement 20 passent).
- Les clés sont des **empreintes HMAC** : aucune adresse IP ni e-mail en clair en base (`RATE_LIMIT_SECRET`).
- Panne de la base : connexion et MFA **refusent** (sécurité) ; commandes et codes promo **laissent passer** (on ne bloque pas les ventes).
- Ménage : opportuniste (1 appel sur 400) + fonction `security_housekeeping()` à appeler chaque jour (supprime les compteurs de plus de 2 jours et le journal de plus de 400 jours). **À brancher sur la tâche quotidienne** (`runDailyMaintenance`) ; le ménage opportuniste suffit en attendant.
- **Adresse du client** (`clientIp`) : lit `x-vercel-forwarded-for`, puis `x-real-ip`, puis `x-forwarded-for`. Derrière Vercel c'est fiable (la plateforme l'écrase). **Derrière un autre proxy, vérifier quel en-tête il garantit**, sinon un attaquant peut falsifier son adresse et contourner les limites.

## 5. En-têtes de sécurité (src/lib/security/headers.ts)

| En-tête | Valeur | Pourquoi |
|---|---|---|
| Content-Security-Policy | `default-src 'self'`; scripts : soi-même + `unsafe-inline` + Stripe ; **pas d'`eval` en production** ; `script-src-attr 'none'` ; `object-src 'none'` ; `base-uri 'self'` ; `form-action 'self'` ; images / connexions : soi-même, Supabase, Stripe ; `frame-ancestors 'self'` (`'none'` sur les zones privées) ; `upgrade-insecure-requests` en production | Limite ce que la page peut charger et à qui elle peut parler |
| CSP « Report-Only » (variante stricte) | images limitées au dossier des snacks, connexions Stripe sans joker | Observer sans rien bloquer ; les violations arrivent dans le journal (`csp.violation`, une ligne par type et par heure) |
| Strict-Transport-Security | 2 ans, sous-domaines (production) | HTTPS obligatoire |
| X-Content-Type-Options | nosniff | Le navigateur ne devine plus les types de fichiers |
| X-Frame-Options | SAMEORIGIN ; DENY sur les zones privées | Anti-clickjacking |
| Referrer-Policy | strict-origin-when-cross-origin ; same-origin sur les zones privées | Les jetons de suivi dans les adresses ne fuient pas |
| Permissions-Policy | caméra, micro, géolocalisation, USB… désactivés ; `payment` pour Stripe | Réduit la surface |
| Cross-Origin-Opener-Policy | same-origin-allow-popups | Isole la fenêtre, tout en gardant les fenêtres de paiement de Stripe |
| Cache-Control (zones privées) | `private, no-store` | Pas de page privée relue après déconnexion (bouton « retour »), pas de proxy partagé |

**Pourquoi `unsafe-inline` pour les scripts ?** Next.js avec « Cache Components » fabrique des pages statiques qui contiennent des scripts intégrés. Une politique par jeton (nonce) obligerait à recalculer CHAQUE page à la demande, ce qui supprime le gain de rapidité. Compensation : tout le reste est strict, aucun HTML saisi par un utilisateur n'est injecté (vérifié : les seuls `dangerouslySetInnerHTML` portent sur un script de thème constant et des QR codes générés par le serveur), et un seul script tiers est autorisé (Stripe).

**Passer à une CSP plus stricte plus tard :** observer la variante « Report-Only » quelques semaines, corriger ce qu'elle signale, puis la promouvoir.

Si une nouvelle police ou un nouveau service externe est ajouté : l'ajouter dans `buildCsp` (polices : `next/font` les sert depuis le site, rien à faire ; une feuille de style Google Fonts demanderait d'autoriser `fonts.googleapis.com` et `fonts.gstatic.com`).

## 6. Secrets et rotation

| Variable | Rôle | Où elle vit | Rotation |
|---|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Accès total à la base | Variables d'environnement de l'hébergeur, JAMAIS dans le navigateur | À la moindre suspicion ; sinon annuelle |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clé publique (limitée par RLS) | Publique | Rarement |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Paiements, signature du webhook | Hébergeur | Immédiate si fuite ; annuelle sinon. Préférer une **clé restreinte** |
| `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET` | Envoi d'e-mails, signature des rebonds | Hébergeur | Idem |
| `CRON_SECRET` | Identifie le planificateur (32+ caractères aléatoires) | Hébergeur | Annuelle |
| `RATE_LIMIT_SECRET` | Hachage des compteurs (changer = remise à zéro des compteurs, sans danger) | Hébergeur | Annuelle |
| `VERCEL_API_TOKEN` | Ajout automatique des domaines | Hébergeur | Annuelle, limité au projet |
| `MFA_POLICY`, `EMAIL_CRON_ALLOW_NOW` | Réglages | Hébergeur | — (`MFA_POLICY` ≠ off, `EMAIL_CRON_ALLOW_NOW` absent en production) |

Règles : aucun secret dans le code, dans Git, dans une capture d'écran ou un message ; un secret par environnement (test ≠ production) ; accès à l'hébergeur et à GitHub protégés par double authentification ; analyse de secrets de GitHub activée.

**Si une clé fuite :** 1) la révoquer chez le fournisseur (créer la nouvelle d'abord si possible), 2) la remplacer dans l'hébergeur et redéployer, 3) lire le journal et les journaux du fournisseur sur la période, 4) noter l'incident (§8).

## 7. Sauvegardes et restauration (Supabase)

- Activer les **sauvegardes quotidiennes** (offre Pro) et, si possible, la **restauration à un instant précis (PITR)** : objectif de perte de données maximale : quelques minutes avec PITR, 24 h sans.
- **À tester avant l'ouverture, puis chaque trimestre :** restaurer une sauvegarde dans un projet de test, vérifier que les commandes, la carte et les comptes y sont, noter le temps nécessaire (objectif : moins de 2 h).
- Export par snack (console › snack › Exporter) : copie JSON de la configuration, utile pour un client qui part.
- Les images sont dans le stockage Supabase : elles ne sont PAS dans la sauvegarde de la base ; prévoir une copie périodique (ou accepter leur ré-envoi).
- Conserver hors de Supabase : les migrations (dans Git), la liste des variables d'environnement (sans valeurs), ce document.

## 8. Procédure d'incident

1. **Détecter** : alerte de la console, journal (`auth.login_blocked`, `auth.mfa_failed` en rafale, `csp.violation` nouveau), message d'un client, avis de Stripe/Supabase/Vercel.
2. **Contenir** (dans l'heure) : couper l'interrupteur général des commandes (console › Système) si l'argent est en jeu ; révoquer les clés concernées ; suspendre le compte (console › Utilisateurs) ; retirer ses appareils MFA si besoin ; déconnecter tous les appareils.
3. **Évaluer** : quelles données ? combien de personnes ? depuis quand ? (journal d'activité, journaux Supabase / Vercel / Stripe).
4. **Notifier** : si des données personnelles sont touchées, informer la **CNIL dans les 72 heures** (téléservice de notification de violation) et, si le risque est élevé, les personnes concernées ; **prévenir les snacks concernés sans délai** (Winorder est sous-traitant : il doit alerter le responsable de traitement).
5. **Corriger** : cause racine, correctif, test automatique qui l'empêche de revenir.
6. **Retour d'expérience** : une page (chronologie, cause, ce qui change), classée dans `docs/`.

Modèles de message et contacts d'urgence (à remplir) : Stripe, Supabase, Vercel, hébergeur du domaine, juriste, assurance cyber.

## 9. RGPD

### Rôles
- **Le snack est « responsable de traitement »** des données de ses clients (prénom, téléphone de commande) : il décide pourquoi et comment elles sont utilisées.
- **Winorder est « sous-traitant »** : il les traite pour le compte du snack, sur ses instructions, avec les garanties de l'article 28 du RGPD.
- Pour ses **propres** données (comptes des gérants, demandes de démo, journal), Winorder est responsable de traitement.

### Registre des traitements (modèle)

| Traitement | Données | Finalité | Base légale | Durée | Destinataires |
|---|---|---|---|---|---|
| Commandes des clients (pour le snack) | prénom, téléphone (facultatif), contenu, montant | Préparer et suivre la commande | Exécution du contrat | **365 jours** (réglable, minimum 30) puis **anonymisation** (`anonymize_old_orders`) | Snack, Stripe (paiement) |
| Comptes professionnels | e-mail, rôle, dates de connexion | Accès à l'espace pro | Intérêt légitime / contrat | Durée du contrat + 12 mois *(recommandé, purge à prévoir)* | Winorder, Supabase |
| Journal d'activité | e-mail du compte, action, empreinte d'adresse | Sécurité, preuve | Intérêt légitime | **400 jours** (`security_housekeeping`) | Opérateur |
| Compteurs de limitation | empreintes hachées | Lutte contre l'abus | Intérêt légitime | **2 jours** | — |
| Demandes de démo | nom, snack, téléphone / e-mail | Répondre à la demande | Consentement | 12 mois *(recommandé, purge à prévoir)* | Winorder |
| Empreinte d'appareil (anti-abus) | empreinte hachée adresse + navigateur | Lutte contre l'abus | Intérêt légitime | Effacée avec l'anonymisation des commandes (365 jours par défaut) | — |
| E-mails du gérant | e-mail | Alertes, résumés | Contrat | Durée du compte | Resend |

**Ce que le code applique déjà :** commandes (anonymisation à 365 jours, réglable), journal d'activité (400 jours), compteurs de limitation (2 jours). Les autres durées sont des **recommandations** : la purge automatique correspondante reste à mettre en place.

### Sous-traitants ultérieurs de Winorder
Supabase (base, authentification, stockage), Vercel (hébergement), Stripe (paiement), Resend (e-mails). Vérifier pour chacun : le contrat de traitement signé, l'hébergement dans l'UE (ou clauses contractuelles types), la liste à jour envoyée aux snacks.

### Contrat de sous-traitance (plan, à faire rédiger par un juriste)
Objet et durée · nature et finalité du traitement · catégories de données et de personnes · obligations de Winorder (instructions documentées, confidentialité, sécurité, assistance pour les droits des personnes, notification d'une violation « sans délai », suppression ou restitution en fin de contrat) · sous-traitants ultérieurs autorisés (liste ci-dessus) · audits · transferts hors UE. À joindre aux CGU/CGV Winorder et à signer à la création de chaque snack.

### Droits des personnes
- **Accès / effacement d'un client** : c'est le snack qui est responsable de ces données. Son gérant retrouve les commandes par prénom (Admin > Commandes) ; l'opérateur ne les voit pas. Un effacement avant la durée de conservation n'a pas encore de bouton : il se fait à la demande du snack, directement dans la base par son administrateur ; procédure à exposer au snack.
- **Effacement d'un snack** : export JSON, puis suppression (console › snack).
- **Cookies** : seuls des stockages strictement nécessaires (panier, mode, identifiant d'appareil aléatoire) → pas de bannière requise ; à refaire si un outil de mesure est ajouté.

## 10. Risques restants (honnêtes)

| # | Risque | Gravité | Pourquoi | Piste |
|---|---|---|---|---|
| 1 | **Les cookies de session ne sont pas « HttpOnly »** | Moyen | L'écran de service reçoit les commandes en direct avec un client Supabase dans le navigateur, qui doit lire la session. Un script malveillant (XSS) pourrait la lire. Atténué par la CSP, l'absence de HTML utilisateur, la double authentification | Faire passer l'écran de service par le serveur (flux ou interrogation) ou un jeton court transmis par le serveur ; puis cookies `HttpOnly` |
| 2 | **`unsafe-inline` pour les scripts** | Moyen-faible | Contrainte de Cache Components (voir §5) | Surveiller la variante « Report-Only » ; envisager des pages dynamiques + nonce pour les zones privées |
| 3 | **Les lignes de `tenants` des snacks en ligne sont lisibles par tout visiteur, colonnes comprises** | Faible-moyen | Les pages publiques lisent la table avec la clé publique. Aujourd'hui rien de secret n'y est (réglages publics, paramètres de service) ; toute colonne ajoutée y devient publique | Vue publique dédiée aux colonnes publiques, ou privilèges par colonne ; **règle d'équipe : ne jamais ajouter de donnée sensible à `tenants`** (test d'inventaire à ajouter) |
| 4 | **Limites d'adresse dépendantes de l'en-tête du proxy** | Moyen si hors Vercel | Voir §4 | Vérifier lors de tout changement d'hébergeur |
| 5 | **Pas de codes de récupération MFA natifs** | Faible | Limite de Supabase | Secours par l'opérateur (§3) ; deux appareils recommandés |
| 6 | **Pas de blocage sur un compte volé avant activation MFA** | Faible | La MFA n'est obligatoire que pour les opérateurs (et les snacks qui l'exigent) | Exiger la MFA des gérants dès le pilote |
| 7 | **Dépendance dev : `cross-spawn` (npm audit, critique, Windows seulement)** | Négligeable | Utilisé par ESLint en développement, advisory réservée à Windows ; **0 vulnérabilité en production** (`npm audit --omit=dev`) | Mise à jour du verrouillage à la prochaine passe de dépendances |
| 8 | **Le ménage du journal / des compteurs n'est pas encore branché sur la tâche quotidienne** | Faible | Le ménage opportuniste couvre les compteurs, pas le journal | Appeler `security_housekeeping()` dans `runDailyMaintenance` |
| 9 | **Limite des appels de suivi (`/api/orders/[token]`, `/api/service/[slug]`)** | Faible | Publics, interrogés toutes les quelques secondes par les pages ; non limités volontairement (un Wi-Fi de snack ne doit jamais être bloqué) | Protection de la plateforme (pare-feu Vercel) ; cache court |
| 10 | **Journal modifiable par le serveur** | Faible | Le service a accès en écriture | Copie périodique hors base si les exigences l'imposent |

## 11. Liste de contrôle avant ouverture

**Comptes et accès**
- [ ] Double authentification activée chez : GitHub, Vercel, Supabase, Stripe, Resend, registraire du domaine, e-mail du propriétaire
- [ ] `MFA_POLICY` absent ou `enforce` en production ; chaque opérateur a **deux** appareils enregistrés
- [ ] Un seul compte opérateur par personne ; comptes de test supprimés

**Supabase (projet de production)**
- [ ] Authentication › Multi-Factor › TOTP activé (enrollment + verification)
- [ ] Inscription publique **désactivée** (`enable_signup = false` équivalent)
- [ ] URL du site et URL de redirection = domaine de production uniquement
- [ ] SMTP personnalisé (Resend) configuré ; modèles d'e-mails en français
- [ ] Protection contre les mots de passe compromis activée ; longueur minimale 10 ; durée de validité des liens à 1 h
- [ ] « Secure password change » et « double confirm changes » activés
- [ ] Sauvegardes + PITR activés ; **restauration testée**
- [ ] Toutes les migrations appliquées (`supabase db push`) ; aucune table sans RLS (`scripts/check-securite.ts` passe contre la base de test)
- [ ] Restrictions réseau de la base si disponibles ; clé de service uniquement chez l'hébergeur

**Vercel**
- [ ] Variables d'environnement de production renseignées (aucune clé de test) ; `NEXT_PUBLIC_SITE_URL` correct
- [ ] **Protection des déploiements de prévisualisation** activée (sinon une prévisualisation pointant sur la base de production est publique)
- [ ] Règles de pare-feu / protection anti-robots activées sur l'inscription, la connexion, la commande
- [ ] `CRON_SECRET` défini ; tâches planifiées (quotidienne, toutes les 5 minutes) configurées

**Stripe**
- [ ] Clés **de production** ; clé secrète restreinte si possible ; webhook en production (**comptes connectés**) avec son secret ; événements `payment_intent.succeeded`, `payment_intent.payment_failed`, `account.updated`
- [ ] Radar actif ; test d'un vrai paiement de 1 € puis remboursement
- [ ] `PAYMENTS_MODE=demo` **absent** en production (la fausse carte ne doit jamais exister)

**Application**
- [ ] `npm run check` et `npx tsx --conditions=react-server --env-file=.env.local scripts/check-securite.ts` passent
- [ ] En-têtes vérifiés sur le domaine réel (https://securityheaders.com ou `curl -I`)
- [ ] Page « Sécurité des comptes » de la console : opérateurs avec MFA
- [ ] Mentions légales, confidentialité, CGU/CGV, contrat de sous-traitance prêts ; registre RGPD rempli
- [ ] Procédure d'incident relue, contacts d'urgence remplis

## 12. Étapes manuelles pour toi (hors code)

1. Activer la double authentification sur tous tes comptes de services (liste ci-dessus), enregistrer deux appareils pour ton compte opérateur Winorder.
2. Dans le projet Supabase de production : cocher les réglages de la liste de contrôle (MFA TOTP, mots de passe compromis, SMTP, sauvegardes).
3. Créer les variables d'environnement de production (voir `.env.example`) dans Vercel, **jamais** dans un fichier du dépôt.
4. Faire relire par un juriste les CGU/CGV, le contrat de sous-traitance et les mentions légales ; désigner un médiateur de la consommation.
5. Planifier l'appel quotidien de `security_housekeeping()` (ou demander son branchement dans la tâche quotidienne).
6. Tester une restauration de sauvegarde avant le premier snack.

## Plusieurs comptes dans le même navigateur

- Une connexion par **espace** : `wo-winorder` (console), `wo-snack-<adresse>` (administration, service et aide d'un snack), `wo-compte` (choix du snack), `wo-reinit` (lien « mot de passe oublié » ou d'invitation). Les cookies ne contiennent que les jetons ; 8 connexions au plus.
- L'adresse de la page désigne le cookie (`src/lib/supabase/space.ts`) ; les droits restent vérifiés côté serveur à chaque requête. Un snack n'utilise jamais la connexion d'un autre snack, la console jamais celle d'un snack.
- Sur un snack sans connexion propre, la connexion Winorder sert (configuration, dépannage) ; si un gérant de ce snack est connecté dans le navigateur, ses pages s'ouvrent avec son compte.
- « Se déconnecter » ferme ce compte dans ce navigateur ; les autres comptes restent connectés.
- Limite : deux comptes différents sur le **même** espace en même temps demandent une fenêtre privée.
