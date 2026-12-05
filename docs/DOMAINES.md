# Domaines des snacks

Chaque snack se comporte comme un site à part. Il a deux sortes d'adresses :

| Adresse | Exemple | Qui la configure |
|---|---|---|
| **Automatique** | `monsnack.winorder.app` | Personne : elle existe dès que le domaine racine de la plateforme est configuré |
| **Personnalisée** | `commande.monsnack.fr` | Le gérant (enregistrements DNS) puis, en mode manuel, l'équipe Winorder (ajout à l'hébergeur) |

L'administration (`/admin`), la console, la connexion, l'écran de service, le compte et le support **ne sont jamais servis sur le domaine d'un snack** : ils restent sur l'adresse de la plateforme.

## 1. Mise en place de la plateforme (une fois)

1. Achète le domaine de la plateforme (ex. `winorder.app`) et attache-le au projet chez l'hébergeur, **avec un domaine générique** (`*.winorder.app`) pour les adresses automatiques.
2. Renseigne les variables d'environnement (voir plus bas) : au minimum `NEXT_PUBLIC_SITE_URL` et `PLATFORM_ROOT_DOMAIN`.
3. Déploie. Ouvre `/console/domains` : la section « Configuration du serveur » doit montrer l'adresse de la plateforme et le domaine racine.

> `NEXT_PUBLIC_SITE_URL` est **obligatoire en production** : c'est la seule source des redirections vers l'administration. Sans elle, un domaine de snack qui reçoit une adresse privée répond 404.

## 2. Ce que fait le gérant (page « Connexions »)

1. Il ouvre **Connexions**, ligne « Nom de domaine », saisit par exemple `commande.monsnack.fr` et touche **Ajouter**.
2. La page lui donne deux enregistrements à créer chez l'entreprise où il a acheté son domaine (OVH, Gandi, GoDaddy, IONOS, Cloudflare…), avec des boutons « copier » :
   - **CNAME** : `commande` → `cname.vercel-dns.com` (pour un sous-domaine) ; ou **A** : `@` → `76.76.21.21` (pour un domaine nu) ;
   - **TXT** : `_winorder-verify.commande` = `winorder-verify=<jeton>` (preuve que le domaine lui appartient).
3. Il touche **Vérifier maintenant**. Winorder interroge le DNS (serveurs publics 1.1.1.1 et 8.8.8.8) et dit précisément ce qui manque ou ce qui est faux.
4. Quand les deux preuves sont là, le domaine passe **vérifié**. Le premier domaine vérifié devient le **principal** (liens partagés, QR code, balise canonique).

Conseils à donner : préférer un sous-domaine (`commande.`, `www.`) ; ne pas supprimer ses enregistrements de messagerie (Zoho, Google…) : ils ne sont pas touchés ; compter de quelques minutes à quelques heures de propagation.

### Sécurité de la vérification

- Un domaine n'est **servi** que s'il est vérifié. Une demande « en attente » ne bloque personne : **le premier qui prouve le contrôle du DNS gagne** (impossible de « squatter » le domaine d'un autre).
- Un domaine vérifié appartient à **un seul snack** (index d'unicité en base).
- Domaines refusés : domaines de la plateforme et de ses services, `localhost` et adresses internes, adresses IP, noms invalides ou génériques (`*`).
- Au plus **3 domaines personnalisés** par snack ; une vérification au plus toutes les **8 secondes** par domaine.
- Une panne du service de noms ne dégrade jamais un domaine déjà vérifié ; un vrai changement de DNS le remet « à corriger ».

## 3. Ce que fait l'équipe Winorder

### Mode automatique (variables Vercel renseignées)
Dès qu'un domaine est vérifié, Winorder l'ajoute au projet par l'API de l'hébergeur et relit son état. Le certificat de sécurité est automatique.

### Mode manuel (sans clés — le mode par défaut)
1. Ouvre `/console/domains` : les domaines vérifiés qui ne sont pas encore actifs sont comptés dans « À activer chez l'hébergeur ».
2. Ajoute le domaine dans le tableau de bord de l'hébergeur (Vercel : *Project → Settings → Domains → Add*).
3. Reviens dans la console et touche **« Ajouté à l'hébergeur »** sur la ligne du domaine : le gérant voit alors « Hébergement actif ».

Boutons de la console, par domaine : **Revérifier** (relit le DNS à la place du gérant), **Ajouté à l'hébergeur** (mode manuel) ou **Ajouter à l'hébergeur** (API), **Apple Pay**, **Supprimer**. Chaque action est inscrite au journal d'activité.

## 4. Apple Pay

Apple Pay exige que **chaque domaine** soit enregistré chez Stripe et serve le fichier `/.well-known/apple-developer-merchantid-domain-association`.

- **Le fichier** est servi automatiquement sur la plateforme et sur chaque domaine de snack (route `/api/domains/apple-pay-association`, atteinte par réécriture). Source : la variable `APPLE_PAY_DOMAIN_ASSOCIATION` (contenu du fichier) ou, à défaut, le fichier public de Stripe.
- **L'enregistrement** : automatique si `STRIPE_APPLE_PAY_DOMAIN_REGISTRATION=1` et que les clés Stripe sont présentes (le domaine est enregistré une fois que l'hébergeur répond dessus) ; sinon **manuel** : dans Stripe, *Paramètres → Moyens de paiement → Domaines*, ajoute le domaine, puis touche « Apple Pay fait » dans la console.
- Pense à enregistrer aussi le domaine de la plateforme et les adresses automatiques si tu veux Apple Pay dessus.

## 5. Variables d'environnement

| Variable | Rôle | Défaut |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Adresse de la plateforme (marketing, admin, connexion). **Obligatoire en production.** | `http://localhost:3210` en développement |
| `PLATFORM_ROOT_DOMAIN` | Domaine racine des adresses automatiques (`<snack>.<racine>`) | absent : les snacks restent sur `/fr/<snack>` |
| `PLATFORM_HOSTS` | Autres noms de la plateforme, séparés par des virgules | — |
| `PLATFORM_CNAME_TARGETS` | Cible(s) du CNAME donnée(s) aux snacks | `cname.vercel-dns.com` |
| `PLATFORM_APEX_IPS` | Adresse(s) IP données pour un domaine nu | `76.76.21.21` |
| `VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID` | Ajout automatique des domaines à l'hébergeur (équipe facultative) | absents : mode manuel |
| `STRIPE_APPLE_PAY_DOMAIN_REGISTRATION` | `1` pour enregistrer automatiquement les domaines pour Apple Pay | absent : mode manuel |
| `APPLE_PAY_DOMAIN_ASSOCIATION` | Contenu du fichier de vérification Apple Pay | fichier public de Stripe |
| `TRUST_FORWARDED_HOST` | `1` pour lire `x-forwarded-host` (uniquement derrière un proxy de confiance) | absent : seul `Host` est lu |
| `DNS_SERVERS` | Serveurs DNS interrogés pour la vérification | `1.1.1.1,8.8.8.8` |

Les adresses automatiques d'aperçu de l'hébergeur (`VERCEL_URL`, `VERCEL_BRANCH_URL`, `VERCEL_PROJECT_PRODUCTION_URL`) sont reconnues comme étant la plateforme.

## 6. Fonctionnement technique

- **Proxy** (`src/proxy.ts`) : le nom d'hôte est lu dans l'en-tête `Host`, puis reconnu **uniquement** s'il est dans une liste blanche : la configuration (noms de la plateforme) ou la base (`resolve_host`, domaines vérifiés + adresses automatiques de snacks existants). Hôte inconnu → 404 ; base injoignable → 503 (jamais un « inconnu » inventé). Le résultat est mis en cache 60 s (15 s pour un inconnu) et la dernière réponse connue sert 10 minutes en cas de panne.
- **Adresses** : sur le domaine d'un snack, `/` → `/fr` (ou `/en`), `/fr` → page du snack, `/fr/checkout`, `/fr/order/<jeton>` ; l'ancienne forme `/fr/<snack>/…` est redirigée (308) vers l'adresse courte. Le snack est toujours celui du domaine, jamais celui de l'adresse demandée. Les liens internes du site s'adaptent (`siteBasePath`).
- **API** autorisées sur un domaine de snack : suivi de commande et état du service. Webhook, tâches planifiées et gestion des domaines y sont refusés.
- **Référencement** : balise canonique vers le domaine principal du snack (sinon `/fr/<snack>` sur la plateforme) ; `robots.txt` et `sitemap.xml` propres à chaque domaine ; les snacks de démonstration ne sont jamais indexés. Le plan du site de la plateforme ne liste pas les snacks qui ont leur propre domaine.
- **Liens à donner aux clients** (e-mails, QR code, partage) : `shareUrl()` / `canonicalUrl()` dans `src/lib/domains/public-url.ts`. Les autres chantiers doivent les utiliser plutôt que de fabriquer `/fr/<snack>`.
- **Développement local** : `http://demo.localhost:3210` ouvre le snack `demo` comme sur un domaine (les navigateurs récents résolvent `*.localhost` vers l'ordinateur) ; pour tester avec `curl` : `curl -H 'Host: demo.localhost:3210' http://localhost:3210/fr`.

## 7. Limites connues

- L'intégration à l'hébergeur (API Vercel) et l'enregistrement Apple Pay (API Stripe) sont couverts par des tests avec de **fausses réponses** ; ils n'ont **pas** été exécutés contre les vrais services (aucune clé disponible ici). À essayer avec un vrai domaine avant d'ouvrir à un snack.
- Les adresses automatiques demandent un domaine générique chez l'hébergeur ; sans lui, le domaine racine configuré ne suffit pas.
- Le cache de résolution est propre à chaque instance du serveur : un domaine retiré peut encore répondre jusqu'à 60 s sur une autre instance.
- Pas de redirection `www` ↔ domaine nu : chaque nom s'ajoute séparément.
