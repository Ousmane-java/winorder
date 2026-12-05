# Paiement en ligne : carte, Apple Pay, Google Pay

*Ce document décrit ce qui est déjà en place et ce qu'il te reste à faire à la main. Rien ici n'a pu être testé avec de vraies clés Stripe : le serveur local tourne en mode démonstration (`PAYMENTS_MODE=demo`).*

## Comment ça marche

- Le client paie dans la fenêtre **Stripe Payment Element** de la page de suivi de sa commande.
- L'argent passe par ta plateforme puis est reversé au snack, moins la commission (« destination charge », Stripe Connect). Voir `src/lib/payments/stripe.ts`.
- Le navigateur ne dit jamais « payé » : le serveur interroge Stripe (et le webhook signé confirme). Le montant payé doit être exactement le total de la commande, sinon remboursement automatique.
- **Annulation par le client** : une commande payée en ligne peut être annulée pendant la courte fenêtre réglée par le gérant (Réglages → Parcours de commande, 3 minutes par défaut), ou tant qu'elle est « à venir » (commande pour plus tard). Le remboursement est fait par Stripe **avant** que l'annulation soit définitive ; s'il échoue, la commande revient comme avant (jamais d'argent rendu pour une commande qui part en cuisine).

## Apple Pay et Google Pay

Le Payment Element affiche **tout seul** Apple Pay et Google Pay quand :

| Portefeuille | Conditions |
|---|---|
| **Google Pay** | Site en HTTPS, appareil/navigateur compatible (Chrome sur Android, etc.). **Rien à enregistrer.** |
| **Apple Pay** | Site en HTTPS, appareil Apple (Safari), **ET le nom de domaine du site enregistré chez Stripe**. |

Le code les demande explicitement (`wallets: { applePay: 'auto', googlePay: 'auto' }` dans `src/components/site/pay-panel.tsx`) et les intentions de paiement utilisent `automatic_payment_methods` : aucun moyen de paiement n'est « inventé », Stripe affiche ceux que le compte et l'appareil autorisent.

### Étapes manuelles (à faire une seule fois par nom de domaine)

1. Compte Stripe **plateforme** (celui qui a les clés `STRIPE_SECRET_KEY`), Connect activé.
2. Tableau de bord Stripe → **Paramètres → Moyens de paiement → Domaines de moyens de paiement** → *Ajouter un domaine*.
3. Saisir le domaine **exact** utilisé par les clients : `monsnack.winorder.app` (ou le domaine propre du snack, par exemple `commande.monsnack.fr`). Un domaine = une inscription. Les sous-domaines sont séparés.
4. Stripe vérifie le domaine (il propose de déposer un fichier `apple-developer-merchantid-domain-association` : à l'heure où ce document est écrit, Stripe le sert lui-même pour les domaines enregistrés depuis le tableau de bord ; sinon il indique la marche à suivre).
5. Vérifier : le domaine apparaît avec « Apple Pay : actif ».

**Pour chaque nouveau domaine de snack**, refaire l'étape 3 (ou la faire par l'API : `POST /v1/payment_method_domains`, prévue dans le travail « Domaines »).

### Savoir si un domaine est prêt

`walletStatusForDomain(domain)` dans `src/lib/payments/wallets.ts` interroge Stripe et répond :

- `ready` : Apple Pay est actif sur ce domaine ;
- `not_registered` : le domaine n'est pas enregistré ou pas validé → les clients Apple ne verront **pas** le bouton Apple Pay (aucune erreur, juste moins de paiements) ;
- `unknown` : pas de clé Stripe sur ce serveur (développement) ou Stripe injoignable.

La fonction est prête pour être affichée dans le « Centre de connexion » du gérant ou dans la console de l'opérateur (message du genre « Apple Pay n'est pas encore activé sur ton adresse »). Elle n'est pas branchée à une page pour l'instant.

### Ce que le client voit

Sous le formulaire de paiement : « Apple Pay et Google Pay apparaissent automatiquement si ton appareil les prend en charge. » Aucun message d'erreur technique n'est montré au client.

## Ce qui n'a PAS pu être vérifié

- Le rendu réel d'Apple Pay / Google Pay (il faut un vrai appareil, un domaine en HTTPS et des clés Stripe).
- Le remboursement Stripe réel lors d'une annulation (testé avec le mode démonstration, et avec un échec de remboursement simulé).
- Le comportement exact de l'enregistrement de domaine selon les évolutions de Stripe : à contrôler dans leur documentation au moment de la mise en place.

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `STRIPE_SECRET_KEY` | Clé secrète (serveur uniquement). Sa présence active le mode « stripe ». |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Clé publique pour le Payment Element. |
| `STRIPE_WEBHOOK_SECRET` | Signature des webhooks (`/api/stripe/webhook`). |
| `PAYMENTS_MODE=demo` | Fausse carte, **développement et démonstration seulement**, jamais sur un vrai snack. |
