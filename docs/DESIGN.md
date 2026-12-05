# Design des sites de snacks

Chaque snack a **son site officiel de marque** : le même code pour tous, mais un gabarit (la mise en page) et un kit de marque (couleur, polices, logo, photos, textes) qui le rendent reconnaissable. Le site n'est **pas** une fiche de profil d'application : c'est un vrai site, avec un grand accueil, une histoire, une carte, des infos pratiques. La commande reste fluide (panier en tiroir, fiche produit en feuille, caisse en page), sans panneau « Mon panier » permanent ni colonne de catégories.

## 1. Structure d'une page de snack

`src/app/(site)/[locale]/[tenant]/page.tsx` charge les données puis compose, avec le **gabarit** du snack :

```
SiteFrame (kit de marque + jetons du gabarit en variables CSS)
 ├─ en-tête flottant  (templates/maison/header.tsx → nav.tsx)
 ├─ page : MaisonHome
 │    héros plein écran → bandeau des catégories → « Bienvenue chez… »
 │    → « Nos incontournables » → « La carte » → « Comment commander »
 │    → « Infos pratiques » → appel final
 ├─ pied de page      (footer.tsx : liens légaux, allergènes, « Propulsé par Winorder »)
 └─ barre de panier flottante (mobile) · fiche produit · tiroir panier · choix du mode
```

Les sections, dans l'ordre, et d'où vient leur contenu (tout est déjà éditable dans « Mon site ») :

| Section | Fichier (`src/components/site/templates/maison/`) | Données | Se masque quand… |
|---|---|---|---|
| Héros | `hero.tsx` | photo ou vidéo de couverture, sur-titre, **accroche** (grand titre), état ouvert/fermé | jamais (sans photo : dégradé de la couleur de marque + motif + illustrations) |
| Bandeau défilant | `marquee.tsx` | catégories de la carte | aucune catégorie avec produit |
| Bienvenue chez… | `story.tsx` | sous-titre (texte), engagements (icônes) | ni texte ni engagement |
| Incontournables | `featured.tsx` | produits « mis en avant » | moins de 3 produits mis en avant |
| La carte | `menu.tsx`, `product-card.tsx` | catalogue | carte vide : message « La carte arrive bientôt » |
| Comment commander | `how.tsx` | réglages (créneaux, paiement en ligne / comptoir) | jamais (4 étapes adaptées) |
| Infos pratiques | `info.tsx` | horaires, adresse, téléphone, Instagram, liens de livraison | rien à afficher |
| Appel final | `final-cta.tsx` | même photo que le héros | jamais |

Les liens de la barre du haut (La carte · Notre histoire · Comment commander · Infos pratiques) ne mènent qu'à des sections qui existent. Les pages « commande » (caisse, suivi, pages légales, allergènes) gardent la même barre flottante et le même pied de page, avec les jetons du gabarit (arrondis, boutons, polices).

### Ancres utilisées par le code
`#menu` (la carte : cible de « Commander », de « Je recommande », du lien « Retour à la carte »), `#histoire`, `#comment`, `#infos`, `#suite` (fin du héros). Ne pas les renommer sans chercher `#menu` / `goToMenu` dans `site-context.tsx`.

## 2. Gabarits, jetons et variantes

Tout est déclaré dans **`src/lib/design/templates.ts`** (un fichier sans composant, utilisable partout, testé).

- **Jetons** (`tokens`) : rayons (`radius`, `radiusLg`), rayon des boutons (`btnRadius`, 999 = pilule), épaisseur des bordures, ombres, graisse et espacement des titres. Ils deviennent des variables CSS dans `themeToStyle()` (`src/lib/theme.ts`) : `--radius`, `--r-sheet`, `--btn-radius`, `--sh-card`, `--heading-weight`…, utilisées par Tailwind (`rounded-card`, `rounded-btn`, `shadow-card`, classe `heading`). **Tout composant du site (fiche produit, panier, caisse) suit donc le gabarit sans y toucher.**
- **Variantes de sections** (`variants`) : la *disposition*, pas les couleurs.
  - `hero` : `immersive` (photo plein écran, titre centré), `poster` (titre géant aligné à gauche, en bas), `split` (texte à gauche, photo en arche à droite) ;
  - `card` : `photo` (grande photo arrondie), `sticker` (bordure franche, ombre dure), `menu` (carte de restaurant : nom ····· prix, pointillés).
- **Polices proposées** (`fontPairs`) : clés de `FONT_PAIRS`, la première est celle de départ.

| Gabarit | Ambiance | Héros | Cartes | Polices de départ |
|---|---|---|---|---|
| **Maison** (défaut) | site de marque éditorial, très aéré | immersive | photo | Fraunces + DM Sans |
| **Street** | énergie de rue, lettres condensées, mot de couleur en autocollant | poster | sticker | Bebas Neue + DM Sans (capitales) |
| **Bistro** | crème et vert, élégance de restaurant | split | menu | Playfair Display + DM Sans |

Le gabarit enregistré est lu par `resolveTemplate()` : valeur vide, ancienne (`default`, `moderne`) ou inconnue → **Maison**. Un gabarit au statut `soon` n'est ni affiché ni enregistrable (le serveur refuse).

### Les trois gabarits partagent leurs composants
Les sections vivent dans `templates/maison/`. Street et Bistro ne dupliquent pas le code : ils changent les **jetons** (formes, ombres, bordures), les **variantes** (héros, cartes, bandeau) et quelques règles CSS ciblées `[data-template="street"]` (fin de `src/app/globals.css`). Un nouveau gabarit *d'ambiance* se fait donc en quelques lignes. Un gabarit à la **structure** vraiment différente (autre accueil) crée son propre dossier `templates/<clé>/` avec un `ServerKit` complet.

### Ajouter un gabarit d'ambiance
1. `templates.ts` : ajouter la clé à `TEMPLATE_KEYS`, une entrée dans `TEMPLATES` (jetons, variantes, `fontPairs`), `status: 'soon'` tant qu'il n'est pas vérifié.
2. Si une police manque : l'ajouter à `FONT_KEYS` + `FONT_LABELS` (templates.ts), à `FONT_VARS` (theme.ts) **et** à `src/lib/fonts.ts` (`scripts/check-design.ts` vérifie que les trois concordent), puis un couple dans `FONT_PAIRS`.
3. Si nécessaire, une règle CSS `[data-template="<clé>"] …` pour un détail (autocollant, plaque, filet).
4. Contrôler à 375 px et 1280 px (accueil entier, fiche produit, panier, caisse, suivi), avec **et sans** photo de couverture, logo, engagements, photos de produits.
5. Passer `status` à `'ready'`, ajouter son aperçu à `Wireframe` (`src/components/admin/design-tab.tsx`), lancer `check-design.ts`.

### Ajouter une section
Créer le composant dans `templates/maison/`, l'insérer dans `home.tsx`, lui donner un `id` et la classe `mz-rv` (apparition douce), la **masquer elle-même** si le contenu manque (retourner `null`), ajouter ses textes dans `src/i18n/design.ts` (FR **et** EN : le type l'impose), l'ajouter aux liens de `nav.tsx` et `footer.tsx` si elle mérite une ancre.

## 3. Kit de marque (ce que le gérant règle dans « Mon site »)

- **Couleur de marque** (`colors.accent`) : boutons, bandeau, mot en italique du titre, pictogrammes. Dérivations automatiques dans `themeToStyle()` :
  - `--c-accent-text` : texte noir ou blanc **recalculé par le serveur**, toujours lisible sur la couleur (jamais saisi) ;
  - `--c-accent-ink` : l'accent utilisé comme **texte** (prix, liens, surtitres), corrigé pour atteindre le contraste AA sur le fond et les cartes ;
  - `--c-deep` : la couleur de marque très foncée (voile des photos, appel final, pied de page) — le texte blanc y est toujours lisible ;
  - `--c-accent-light` : l'accent éclairci (mot en italique sur fond sombre).
- **Ambiance** (fond, cartes, textes, lignes) : `MODES`, toutes validées AA.
- **Polices** : un couple de `FONT_PAIRS` (liste testée : accents français, chiffres des prix). Le serveur refuse tout autre couple.
- **Logo** : carré ; sans logo, le nom de la marque en écriture de marque (police des titres) dans la barre du haut.
- **Photo de couverture** (et vidéo courte facultative, sans son, en boucle, jamais lancée si l'appareil demande moins d'animations).
- **Accroche** (grand titre) : le **dernier mot** (les deux derniers sur un slogan de 5 mots ou plus) passe en italique de couleur ; pour choisir le mot, l'entourer d'étoiles : `Des *tacos* qui claquent` (`src/lib/design/title.ts`, testé). Un sur-titre et un texte de présentation complètent l'accueil.
- **Ton des textes** : suggestions de sur-titre et de texte.

### Règles de contraste (AA) — `src/lib/design/contrast.ts`
- Texte normal ≥ **4,5:1**, grand texte ≥ **3:1**.
- Contrôlés à l'enregistrement **côté serveur** (`validateDesign`, `src/lib/design/validate.ts`) : texte et texte secondaire sur le fond et sur les cartes, texte des boutons sur la couleur de marque. Une palette illisible est **refusée** avec un message clair ; un accent peu visible sur le fond est **accepté avec avertissement**.
- L'admin affiche le contrôle en direct (« Contrôle de lisibilité (AA) ») et bloque l'enregistrement tant qu'une couleur est illisible.
- Sur les photos, le titre blanc repose sur le **voile** de couleur (`HeroMedia`) : il reste lisible quelle que soit la photo.
- Le mouvement respecte `prefers-reduced-motion` (apparition au défilement, bandeau, zoom du héros, flèche « Découvrir »).

### Validation côté serveur (liste blanche)
`validateDesign` n'accepte que : un gabarit connu **et construit**, un couple de polices de la liste, des couleurs `#RRGGBB`, des médias provenant du stockage du snack. Le navigateur n'est jamais cru. Les valeurs relues en base (`parseTheme`) sont aussi nettoyées : aucune injection dans le CSS.

## 4. Polices (`src/lib/fonts.ts`)
Chargées avec `next/font/google`, `display: 'swap'` (le texte s'affiche tout de suite avec une police de secours ajustée, pas de décalage). Seules **Fraunces** (avec son italique et l'axe de taille optique) et **DM Sans** sont préchargées ; les autres ne sont téléchargées que si la page les utilise.

## 5. Quand il y a peu de contenu
| Il manque | Ce qui s'affiche |
|---|---|
| Photo de couverture | héros en dégradé de la couleur de marque, motif de points, illustrations des plats |
| Logo | le nom de la marque en lettres de marque |
| Engagements et texte de présentation | section « Bienvenue » masquée (et son lien) |
| Produits mis en avant (< 3) | « Nos incontournables » masqué |
| Photo d'un produit | illustration élégante (`ItemImage`) |
| Horaires, adresse, téléphone… | seules les cartes renseignées s'affichent ; section masquée si rien |
| Carte vide | message « La carte arrive bientôt » |

## 6. Conformité visible
Prix TTC (mention dans « La carte » et le pied de page), **badges d'allergènes** sur chaque produit et liste complète dans la fiche produit, **filtre d'allergènes** (mémorisé sur l'appareil), lien vers `/allergenes` (pied de page, filtre), **origine des viandes** (champ `origin` du catalogue) quand elle est renseignée. Composants : `templates/shared/compliance.tsx`, `src/lib/design/allergens.ts`.

## 7. Vérifier
- `npx tsx --conditions=react-server --env-file=.env.local scripts/check-design.ts` : gabarits (repli, variantes, polices), contraste, lecture sûre du thème, validation serveur, allergènes, titre, textes FR/EN.
- À l'œil, à 375 px et 1280 px, sur le snack `demo` (http://localhost:3210/fr/demo) : accueil entier en défilant, fiche produit, panier, caisse, suivi ; puis avec un snack presque vide (sans photo, sans logo, sans engagements).
