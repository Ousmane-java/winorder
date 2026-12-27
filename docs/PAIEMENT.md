# Paiement en ligne : carte, Apple Pay, Google Pay

*Ce document décrit ce qui est déjà en place et ce qu'il te reste à faire à la main. Rien ici n'a pu être testé avec de vraies clés Stripe : le serveur local tourne en mode démonstration (`PAYMENTS_MODE=demo`).*

## Comment ça marche

**Au comptoir**, le snack se fait payer sur place (espèces, TPE) puis touche **Encaisser** sur l'écran de service : le total de la commande est enregistré et la cuisine démarre. Ces montants entrent dans le bilan du jour, le chiffre d'affaires et les exports. Une erreur se corrige avec « Annuler l'encaissement » (gérant). La commission de Winorder ne porte jamais sur le comptoir.

**En ligne**, le **snack est le vendeur** (« direct charges », Stripe Connect) :

- Chaque snack a son compte Stripe, avec son tableau de bord complet. Le paiement est créé **sur ce compte**.
- Moyens de paiement en ligne : **carte bancaire, Apple Pay et Google Pay**, rien d'autre (ni Klarna, ni virement). Apple Pay et Google Pay ne s'affichent que sur un appareil compatible, avec un site en https.
- L'argent va directement au snack. **Il paie les frais de carte et les litiges.** Winorder ne reçoit que la commission éventuelle : un montant fixe par commande payée en ligne (ex. 1 €, maximum 5 €), un pourcentage, ou les deux (réglable par snack, 0 possible). Un nouveau snack démarre à **0,50 €** par commande payée en ligne. Elle est versée automatiquement sur le compte Stripe de Winorder, et se règle dans les réglages du snack (opérateur).
- Le client paie dans la fenêtre **Stripe Payment Element** de la page de suivi de sa commande.
- Le navigateur ne dit jamais « payé » : le serveur interroge Stripe (et le webhook signé confirme). Un paiement n'est accepté que s'il vient du compte de ce snack et correspond exactement à la commande, montant compris.
- **Annulation par le client** : possible pendant la courte fenêtre réglée par le gérant (3 minutes par défaut), ou tant que la commande est « à venir ». Le remboursement est fait par Stripe **avant** que l'annulation soit définitive ; la commission est rendue.
- **Remboursement** : toujours depuis Winorder (annuler la commande). Un remboursement fait à la main dans le tableau de bord Stripe n'est pas connu de Winorder.

## Mise en place (clés de test d'abord)

1. Crée ton compte Stripe (plateforme) et active **Connect**.
2. Mets dans `.env.local` (jamais dans git ni dans un message) : `STRIPE_SECRET_KEY` (`sk_test_…`) et `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (`pk_test_…`), puis retire `PAYMENTS_MODE=demo`.
3. Webhook. En local : `stripe listen --forward-connect-to localhost:3210/api/stripe/webhook` (il affiche le secret). En ligne : dans Stripe, ajoute l'adresse `https://TON-DOMAINE/api/stripe/webhook` pour les **comptes connectés**, avec les événements `payment_intent.succeeded`, `payment_intent.payment_failed`, `account.updated`. Mets le secret dans `STRIPE_WEBHOOK_SECRET`.
4. Relance le serveur. Dans les Réglages d'un snack (compte opérateur) : **Créer le compte Stripe du snack**, remplis le formulaire Stripe (données de test), puis **Actualiser l'état**.
5. Active le paiement en ligne et passe une commande avec la carte de test `4242 4242 4242 4242`.

Un compte Stripe d'un ancien type (« express ») est refusé : il ferait payer les frais à Winorder.

## Apple Pay et Google Pay

Le Payment Element affiche **tout seul** Apple Pay et Google Pay quand :

| Portefeuille | Conditions |
|---|---|
| **Google Pay** | Site en HTTPS, appareil/navigateur compatible (Chrome sur Android, etc.). **Rien à enregistrer.** |
| **Apple Pay** | Site en HTTPS, appareil Apple (Safari), **ET le nom de domaine du site enregistré chez Stripe**. |

Le code les demande explicitement (`wallets: { applePay: 'auto', googlePay: 'auto' }` dans `src/components/site/pay-panel.tsx`) et les intentions de paiement utilisent `automatic_payment_methods` : aucun moyen de paiement n'est « inventé », Stripe affiche ceux que le compte et l'appareil autorisent.

### Enregistrer les domaines

Le domaine doit être enregistré **sur le compte Stripe de chaque snack**. Avec `STRIPE_APPLE_PAY_DOMAIN_REGISTRATION=1`, Winorder le fait tout seul :

- quand on touche **Actualiser l'état** sur un compte prêt (adresse de Winorder et domaines vérifiés du snack) ;
- quand un domaine de snack est vérifié, ou avec le bouton **Apple Pay** de la console.

Après l'ajout d'un domaine chez l'hébergeur, touche **Actualiser l'état** si Apple Pay n'apparaît pas.

### Savoir si un domaine est prêt

`walletStatusForDomain(domain, compte)` dans `src/lib/payments/wallets.ts` interroge Stripe et répond :

- `ready` : Apple Pay est actif sur ce domaine ;
- `not_registered` : le domaine n'est pas enregistré ou pas validé → les clients Apple ne verront **pas** le bouton Apple Pay (aucune erreur, juste moins de paiements) ;
- `unknown` : pas de clé Stripe sur ce serveur (développement) ou Stripe injoignable.

La fonction est prête pour être affichée dans le « Centre de connexion » du gérant ou dans la console de l'opérateur (message du genre « Apple Pay n'est pas encore activé sur ton adresse »). Elle n'est pas branchée à une page pour l'instant.

### Ce que le client voit

Sous le formulaire de paiement : « Apple Pay et Google Pay apparaissent automatiquement si ton appareil les prend en charge. » Aucun message d'erreur technique n'est montré au client.

## Ce qui n'a PAS pu être vérifié

- Le rendu réel d'Apple Pay / Google Pay (il faut un vrai appareil, un domaine en HTTPS et des clés Stripe).
- Le remboursement Stripe réel lors d'une annulation (testé avec le mode démonstration, un faux Stripe (`scripts/check-stripe.ts`) et un échec de remboursement simulé).
- Le comportement exact de l'enregistrement de domaine selon les évolutions de Stripe : à contrôler dans leur documentation au moment de la mise en place.

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `STRIPE_SECRET_KEY` | Clé secrète (serveur uniquement). Sa présence active le mode « stripe ». |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Clé publique pour le Payment Element. |
| `STRIPE_WEBHOOK_SECRET` | Signature des webhooks (`/api/stripe/webhook`). |
| `PAYMENTS_MODE=demo` | Fausse carte, **développement et démonstration seulement**, jamais sur un vrai snack. |
