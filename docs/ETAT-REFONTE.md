# État de la refonte (5 décembre 2026)

Branche `refonte` (commit `4290fe6` et suivants). **Rien n'est poussé sur GitHub.** Pour envoyer : `git push -u origin refonte` (à lancer par toi), puis fusionner dans `main` quand tu es satisfait.

## Fait et vérifié automatiquement (358 vérifications)
`npm run check` (71) + `scripts/check-bilan.ts` (32), `check-emails.ts` (34), `check-securite.ts` (38), `check-creation.ts` (36), `check-domaines.ts` (47), `check-commande.ts` (30), `check-legal.ts` (37), `check-design.ts` (33). Lint, types et build de production passent. Migrations 1 à 42 rejouées depuis zéro sans erreur.

| Domaine | Livré | Document |
|---|---|---|
| Sites de snacks | Gabarit **Maison** (site officiel de marque), **Street**, **Bistro** ; kit de marque ; allergènes, origine des viandes | `docs/DESIGN.md` |
| Commande | Créneaux et capacité, table + QR, recherche, « Recommander », alerte « prête », estimation dynamique, annulation client, écran de service renforcé, portefeuilles de paiement (prêts) | `docs/PAIEMENT.md` |
| Gérant | Bilan du service, « Encaisser », export comptable, annulation d'encaissement (gérant seul), fiche légale, Centre de connexion, e-mails automatiques | `docs/EMAILS.md` |
| Légal | Mentions légales, CGV, confidentialité, allergènes par snack ; contrôles de mise en ligne | README |
| SaaS | Assistant de création, import CSV, états du snack, domaines (adresse automatique + domaine perso), contrôle avant mise en ligne | `docs/DOMAINES.md` |
| Sécurité | Double authentification, limitation de débit partagée, en-têtes et CSP, revue de code | `docs/SECURITE.md` |

## Pas vérifié à l'œil ou en réel (à tester par toi)
- **Rendu visuel** : le design a été contrôlé par l'agent à 375 px et 1280 px (Maison complet ; Street et Bistro en partie). **À juger par toi.** Dis-moi précisément ce qui ne te plaît pas.
- Écrans admin et console (e-mails, domaines, assistant de création, bilan, sécurité) : testés par types, tests et appels serveur, **pas cliqués**.
- Stripe réel, Apple Pay / Google Pay, Resend réel, API Vercel, vérification DNS externe : **aucune clé, donc non testés**.
- Alarme sonore et notification « prête » : écrites, jamais entendues.

## Décisions volontaires
- Le lien d'invitation d'un gérant (création de snack) **n'est pas envoyé par e-mail** : c'est un secret à usage unique, il ne doit pas entrer dans le journal. L'opérateur le copie depuis l'assistant. Un envoi sans journalisation du lien est à concevoir.
- Les textes juridiques sont des **modèles** à faire valider par un professionnel (rétractation, médiateur, origine des viandes).
- Winorder n'est **pas une caisse** : « Encaisser » compte le total de la commande. À faire valider par un expert-comptable.

## Pas fait
- Facturation de l'abonnement des snacks par Stripe Billing (le suivi manuel existant reste).
- Test de charge du coup de feu de midi.
- Redirection `www` ↔ domaine nu ; nouvelles pages légales dans le plan du site.
- Import de carte par le gérant lui-même (opérateur seulement pour l'instant).
- Cookies de session non « HttpOnly » (nécessaire à l'écran de service temps réel) : voir `docs/SECURITE.md`.
- Imprimante de tickets, planning d'équipe, vrai stock, compte client : volontairement hors périmètre.

## Ce que tu dois fournir / faire
1. **Supabase cloud** : URL, clé publique, clé serveur (dans `.env.local`, jamais dans le chat) ; appliquer les migrations 1 à 42.
2. **Vercel** (hébergement), **Resend** (e-mails), **Stripe** (Connect, clés de test d'abord) ; `CRON_SECRET`, `NEXT_PUBLIC_SITE_URL`, `PLATFORM_ROOT_DOMAIN`.
3. **Domaine Winorder** et DNS (voir `docs/DOMAINES.md`, `docs/EMAILS.md`).
4. Avocat / expert-comptable ; choix du médiateur ; prix de l'abonnement ; photos des snacks.
5. Liste de contrôle d'ouverture dans `docs/SECURITE.md`.
