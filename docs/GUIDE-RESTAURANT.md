# Guide : ouvrir un nouveau restaurant sur Winorder

Testé sur ton Mac le 22 décembre 2026 avec le restaurant d'essai « Chez Test Burger ».
Les adresses ci-dessous utilisent `http://localhost:3210`. Une fois en ligne, remplace par l'adresse de ton Winorder.

## 1. Les 3 types de comptes

| Compte | Qui | Ce qu'il fait | Ce qu'il ne fait pas |
|---|---|---|---|
| **Opérateur** | Toi (Wincom) | Console `/console` : crée les restaurants, publie, pause, domaines, facturation, support. Peut configurer la carte, le site et les réglages d'un restaurant. | Ne voit ni les commandes, ni les clients, ni les ventes des restaurants. Pas d'écran de service, pas d'encaissement. |
| **Gérant** | Le patron du restaurant | Son espace `/admin/<restaurant>` : carte, prix, photos, site, horaires, commandes, tendances, équipe, et l'écran de service. | Ne voit pas les autres restaurants. |
| **Équipe** | Les employés | L'écran de service `/service/<restaurant>`. | Pas les réglages du restaurant. |

- Le compte gérant se crée dans l'assistant de création (étape 5).
- Les comptes équipe se créent dans **Mon équipe** : tu choisis un mot de passe temporaire, tu le donnes à la personne, elle le change à sa première connexion.
- Active le code sur téléphone (double vérification) sur ton compte opérateur.

## 2. Créer le restaurant (console → Restaurants → Nouveau)

1. **Identité** : nom et adresse courte (ex. `chez-test-burger`).
2. **Contact** : téléphone, Instagram, adresse.
3. **Modèle** : design (Maison, Street ou Bistro) et carte de départ.
4. **Horaires et services** : ouverture, sur place, à emporter.
5. **Gérant** : son e-mail. L'**invitation part par e-mail** avec un lien pour choisir son mot de passe.
   - Valable **1 heure**, utilisable **une seule fois**.
   - L'écran te dit si l'e-mail est parti. Le même lien reste affiché en secours.
   - « L'e-mail n'est pas parti » (Resend pas encore branché, adresse refusée) : copie le lien et envoie-le en message privé.
   - Expiré ? Fiche du restaurant → carte Équipe → **Nouveau lien d'invitation** (un nouvel e-mail part).
6. **Vérification** : la liste de ce qui manque. Termine la création.

## 3. Compléter avant de publier

Obligatoire (bloque la mise en ligne) :
- **Infos légales** : société, SIRET, adresse, directeur de publication, e-mail.
- **Médiateur de la consommation**.
- **Allergènes vérifiés**.

> **Allergènes.** Dans **Catalogue**, chaque produit doit avoir ses allergènes cochés, ou la case « ne contient aucun de ces 14 allergènes ». Tant qu'un produit n'est pas rempli, le site affiche « Allergènes non renseignés » (jamais « aucun allergène »), il est masqué par le filtre allergènes, et la mise en ligne reste bloquée. Le bandeau « produits sans allergènes renseignés » permet de tous les passer en revue. La carte de départ est à remplir.

Conseillé : vraies photos, logo, vrais prix, textes légaux relus par un professionnel.
Dans « Hébergeur » (infos légales), mets le vrai hébergeur (ex. Vercel) une fois en ligne.

## 4. Publier

Fiche du restaurant (console) → **Marquer « prêt à vérifier »** → **Mettre en ligne**.
Le site est alors à l'adresse `/fr/<restaurant>` et les clients peuvent commander.

## 5. L'écran de service (la tablette du restaurant)

À faire sur la tablette ou l'ordinateur du comptoir :
1. Ouvre `http://localhost:3210/service/<restaurant>` (en ligne : ton adresse Winorder, pas le domaine du restaurant).
2. Connecte-toi avec un compte **Équipe** ou **Gérant**.
3. Touche **Démarrer le service**.
4. Laisse la page ouverte : tablette branchée, son activé, verrouillage automatique désactivé.

Déroulé d'une commande : **Encaisser** → **Prêt** → **Remis**. Le client voit l'avancement sur son téléphone.

### Écran coupé en plein rush : quoi faire
1. **Tablette** : allume-la, déverrouille-la, branche-la.
2. **Wi-Fi coupé** : partage la connexion d'un téléphone.
3. Ouvre `/service/<restaurant>`, connecte-toi si on le demande, touche **Démarrer le service**.
4. **Tablette en panne** : fais l'étape 3 sur n'importe quel téléphone. Il devient l'écran de service.

Les commandes ne sont pas perdues : elles réapparaissent dès que l'écran revient.

### Pourquoi un écran se coupe
| Cause | Prévention |
|---|---|
| Tablette en veille ou verrouillée | Veille sur « jamais », tablette branchée |
| Page fermée, ou autre application ouverte longtemps | Réserver la tablette au service |
| Wi-Fi ou internet coupé | Box proche, partage de connexion en secours |
| Tablette éteinte, batterie vide ou redémarrée | Toujours branchée ; après redémarrage, retoucher **Démarrer le service** |
| Compte déconnecté (mot de passe changé, « Se déconnecter partout », compte suspendu) | Un compte **Équipe** réservé à la tablette |
| Panne de Winorder ou de l'hébergeur (rare) | Ajouter une surveillance externe du site avant le lancement |

« Se déconnecter » sur un téléphone ne coupe plus la tablette.

### Qui est prévenu, et quand
- **La tablette** : bandeau rouge tout de suite, puis une sonnerie après 20 secondes (si elle est allumée).
- **La console** : alerte après **2 minutes** sans signe de vie.
- **E-mail au gérant et à toi** : 2 à 3 minutes après la coupure en plein service (commandes en attente, ou écran actif peu avant). À l'ouverture, 5 minutes de marge de plus.
- **Rappels au gérant** si ça dure : 10 minutes, puis 30, puis 60. Toi : un seul rappel.

Les e-mails ne partent réellement qu'une fois Resend réglé et le planificateur actif (section 7).

Restaurant pas encore prêt à recevoir : **Mettre les commandes en pause** ou **Mettre en pause** (fiche du restaurant).

## 6. Brancher le domaine du restaurant (ex. acheté chez OVH)

Le restaurant achète le domaine **à son nom**.

1. `/admin/<restaurant>/connections` → ajoute `www.nomdurestaurant.fr`.
2. Winorder affiche 2 lignes à recopier chez OVH (**Zone DNS**) :

| Type | Sous-domaine | Valeur |
|---|---|---|
| CNAME | `www` | celle affichée par Winorder (ex. `cname.vercel-dns.com.`) |
| TXT | `_winorder-verify.www` | le code `winorder-verify=…` affiché |

3. Chez OVH, supprime les anciennes lignes **A / TXT sur `www`**. **Ne touche pas aux lignes MX** (e-mails du restaurant).
4. Reviens et touche **Vérifier maintenant** (quelques minutes à quelques heures).
5. Toi : ajoute le domaine dans Vercel (Project → Settings → Domains), puis console → Domaines → **Ajouté à l'hébergeur**.

Tant que l'étape 5 n'est pas faite, Winorder continue de donner l'ancienne adresse aux clients (QR code, partage).

## 7. Les e-mails : Zoho et Resend

Deux rôles différents, sur **ton** domaine Winorder (les restaurants n'ont rien à régler) :

- **Zoho Mail** = ta boîte aux lettres (`contact@tondomaine`) que tu lis et à laquelle tu réponds.
- **Resend** = le robot qui envoie les e-mails automatiques.

### Ce qui est envoyé automatiquement
Invitation du gérant à la création, compte créé dans « Mon équipe », mot de passe réinitialisé, écran de service coupé (au gérant **et à toi**), paiement bloqué, remboursement échoué, résumé du soir, rappel des ruptures le matin, rappel de fermeture.
Expéditeur : « Nom du restaurant via Winorder ». Si on répond, la réponse va à l'e-mail de contact du restaurant.

L'invitation du gérant contient un lien secret : elle part tout de suite, le journal ne garde pas le lien, et elle ne se « relance » pas. Pour renvoyer : fiche du restaurant → **Nouveau lien d'invitation**.

### A. Zoho (boîte de réception)
1. Crée le compte sur zoho.eu et ajoute ton domaine.
2. Recopie chez OVH **ce que Zoho affiche** : un TXT de vérification, les MX (en général `mx.zoho.eu`, `mx2.zoho.eu`, `mx3.zoho.eu`), un TXT SPF et un TXT DKIM.
3. Sur **ce domaine Winorder**, supprime les MX et le SPF par défaut d'OVH.
4. Offre gratuite : jusqu'à 5 utilisateurs, webmail et application, sans IMAP. Vérifie qu'elle est proposée à l'inscription.

### B. Resend (envoi automatique)
1. Crée le compte sur resend.com → **Domains → Add domain** → `mail.tondomaine` (un sous-domaine réservé à l'envoi).
2. Recopie chez OVH **exactement** les lignes affichées (SPF, MX, DKIM). Elles sont sur des sous-domaines : elles ne gênent pas Zoho.
3. Ajoute un TXT `_dmarc.mail` : `v=DMARC1; p=none; rua=mailto:contact@tondomaine`.
4. **Verify**, puis crée une clé API « envoi seulement ».
5. Offre gratuite (chiffres à confirmer sur resend.com) : 3 000 e-mails par mois, 100 par jour.

### C. Réglages dans Vercel (Settings → Environment Variables)
```
EMAIL_MODE=resend
RESEND_API_KEY=…            (secrète)
EMAIL_FROM=Winorder <noreply@mail.tondomaine>
CRON_SECRET=…               (longue valeur au hasard)
NEXT_PUBLIC_SITE_URL=https://tondomaine
```
Ne colle jamais une clé dans une discussion ni dans le code.
Test : Réglages → E-mails automatiques → **M'envoyer un e-mail de test**.

### D. À ne pas oublier
- **Mot de passe oublié** est envoyé par Supabase : dans Supabase, active le SMTP (`smtp.resend.com`, port `465`, utilisateur `resend`, mot de passe = clé Resend) et déclare `https://tondomaine/auth/callback`.
- **Rebonds** : dans Resend, webhook vers `https://tondomaine/api/email/webhook`, et copie son secret dans `RESEND_WEBHOOK_SECRET`.
- **Planificateur** : le fichier `vercel.json` appelle `/api/cron/alerts` chaque minute et `/api/cron/daily` chaque nuit. Il faut l'offre **Vercel Pro** (l'offre gratuite refuse ce rythme) et la variable `CRON_SECRET`.

Détails techniques : `docs/EMAILS.md` et `docs/DOMAINES.md`.

## 8. Ce qui reste à vérifier une fois en ligne
Vrai domaine OVH, certificat HTTPS, ajout dans Vercel, envoi réel Resend, réception Zoho, et `/admin` ouvert depuis le domaine d'un restaurant (doit renvoyer vers l'adresse Winorder).
