# Règles communes pour tous les agents (refonte Winorder)

Plusieurs agents travaillent **en même temps** dans ce dossier, sur la branche `refonte`. Pour ne rien casser les uns chez les autres :

## Périmètre et fichiers
1. Tu travailles uniquement dans ton **périmètre** (donné dans ton énoncé). Tu peux **lire** tout le reste.
2. Pour un fichier **partagé** (dictionnaire `src/i18n/dictionaries.ts`, `site-context.tsx`, `scripts/check.ts`, `database.types.ts`, `package.json`) : privilégie de **nouveaux fichiers**. Si tu dois le modifier, relis-le juste avant, fais de petites modifications avec une ancre unique, et vérifie après coup que ta modification est bien présente et que celles des autres le sont toujours.
3. Ne reformate jamais un fichier entier, ne déplace pas de code qui n'est pas à toi.
4. Les textes de l'interface sont en **français** ; toute nouvelle clé du dictionnaire existe en **FR et EN** (le type `Dict` l'exige).

## Base de données
5. **Jamais** `npm run db:reset`, jamais `supabase db reset` (la base locale est partagée en direct).
6. Migrations : ajoute des fichiers **additifs** dans `supabase/migrations/`, avec **uniquement les numéros de ta plage** (`20261122000NNN_nom.sql`). Ne modifie jamais une migration existante.
7. Applique ta migration sans tout réinitialiser : `docker exec -i supabase_db_snack psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/TON_FICHIER.sql`, puis `npm run db:types`.
8. Toute nouvelle table : **RLS activée** ; sans politique = accessible au serveur seulement (service_role). Pas d'accès public sans raison explicite.
9. Les données de démonstration (modèle de carte, `scripts/seed.ts`) : ne les relance pas ; tu peux modifier le modèle et le seed, c'est l'orchestrateur qui réinitialisera la base à la fin.

## Outils et vérifications
10. **Pas de nouvelle dépendance** (`npm install` interdit : le fichier de verrouillage est partagé). Utilise `fetch`, les API natives et ce qui est déjà installé. Si une dépendance est indispensable, dis-le dans ton rapport.
11. **Pas de `npm run build`** (dossier `.next` partagé), pas de redémarrage du serveur de développement (il tourne sur le port 3210).
12. Vérifie avec : `npx tsc --noEmit`, `npx eslint <tes fichiers>`, et **ton propre fichier de tests** `scripts/check-<ton-domaine>.ts` (lance-le avec `npx tsx --conditions=react-server --env-file=.env.local scripts/check-<domaine>.ts`). Ne modifie pas `scripts/check.ts`. Tes tests créent leurs données et **les nettoient** (jamais de commandes ou de snacks qui traînent). N'utilise pas le snack `demo` pour des écritures destructives.
13. Le navigateur intégré est **partagé** : ne l'utilise que si ton énoncé l'autorise. Pour tester une page, tu peux utiliser `curl http://localhost:3210/...` (le serveur de développement recompile à la demande ; si une modification ne semble pas prise en compte, modifie réellement le fichier à nouveau).
14. **Aucun commit, aucun push, aucune action GitHub** : l'orchestrateur s'en charge.

## Qualité exigée
15. **Le serveur fait foi** : le navigateur n'est jamais cru (prix, droits, états). Contrôle des rôles à chaque action (voir `src/app/actions/admin/shared.ts` : `guard`, `invalidateSite`).
16. Respecte l'architecture existante : Next.js 16 avec Cache Components (lis `node_modules/next/dist/docs/` avant d'écrire du code Next), pages privées avec `export const instant = false`, `npx next typegen` après ajout d'une route, actions serveur avec contrôle de droits, journal d'audit pour les actions sensibles (`src/lib/audit.ts`).
17. **Aucun secret** dans le code, les journaux ou les rapports. Les clés locales de `.env.local` ne sont jamais recopiées.
18. Accessibilité (clavier, contrastes, libellés), responsive mobile d'abord, états vides et d'erreur soignés, textes simples (public non technique).
19. Écris des **tests automatiques** pour toute règle métier ou de sécurité.
20. Mets à jour la section concernée du **README** (courte) et `docs/` si tu crées un mécanisme à connaître.

## Ton rapport final (obligatoire)
Court et honnête : fichiers créés/modifiés, migrations (numéros), tests ajoutés et résultat, ce qui est **fait / partiel / pas fait**, risques et décisions à prendre par l'utilisateur, étapes manuelles restantes (clés à fournir, etc.). Ne prétends jamais qu'une chose est testée si elle ne l'est pas.
