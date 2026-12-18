# Byte (`byte`) — Direction artistique et design system

> **Références visuelles :**
>
> - Planche de marque : [byte-brand-board.jpg](assets/byte-brand-board.jpg)
> - Icône de l'application : [byte-app-icon.jpg](assets/byte-app-icon.jpg)
> - Mise en œuvre de référence : le prototype `docs/prototype/prototype.html`

Ce document fait foi pour toutes les interfaces **Byte** : le prototype, `packages/ui`, `apps/checkout`, `apps/backoffice`, `apps/merchant-test-site` et Storybook. Toute maquette ou tout composant React/Tailwind utilise uniquement ces tokens et respecte les règles d'accessibilité **RGAA / WCAG 2.1 AA**.

En cas de doute, **la planche de marque fait foi** sur ce document.

---

## 1. Identité de marque

- **Nom :** `byte`, toujours en bas de casse, suivi du symbole double aile en Vert Byte `#D6FF3E`.
- **Signatures :**
  - principale : *« Le paiement qui fait avancer vos ambitions »* ;
  - institutionnelle : *« Paiements sécurisés pour demain »*.
- **Trois piliers UX :**
  1. **Simple** — *Une expérience fluide* : paiement en un écran, moyens de paiement clairs, liens et QR codes.
  2. **Sécurisé** — *La confiance à chaque paiement* : badge « Paiement sécurisé », 3-D Secure adaptatif, aucune donnée de carte conservée.
  3. **Intelligent** — *L'IA au service de votre croissance* : score de risque lisible (« 18 / 100 — Risque faible »), règles par donnée, explications sans donnée personnelle.

### 1.1 Logo

- **Mot-symbole :** `byte` en **Oswald 600** (condensé gras), interlettrage `-0.035em`, interligne `0.82`.
- **Double aile :** deux feuilles inclinées, coins arrondis en haut à gauche et en bas à droite, comme sur l'icône. Elle se place **en haut à droite du « e »**, à la manière d'une apostrophe, à **0,42 fois la taille du texte** (`width` et `height : 0.42em`, `margin-left : 0.03em`, `margin-top : -0.06em`).
- **Sur fond sombre** (`#0F0F10`) : mot-symbole Ivoire `#FAF7F0` ou Blanc, aile Vert Byte.
- **Sur fond clair** (`#FAF7F0`, `#FFFFFF`) : mot-symbole Charbon `#0F0F10`, aile Vert Byte.
- **Verrouillage avec la signature** (couverture, supports) : signature en capitales Inter Light, interlettrage `0.22em`, séparée du logo par un filet vertical Gris chaud.
- **Icône de l'application :** carré arrondi Charbon, léger halo Vert Byte sur le contour, double aile centrée.

```xml
<!-- Symbole double aile byte (référence : icône de l'application) -->
<svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
  <path d="M31 2 23.2 12.6Q21.6 14.6 19 14.6H5.6l5.9-9.8Q13.2 2 16.2 2Z" fill="#D6FF3E" />
  <path d="M25.6 17.4 17.8 28Q16.2 30 13.6 30H.2l5.9-9.8q1.7-2.8 4.7-2.8Z" fill="#D6FF3E" />
</svg>
```

```html
<!-- Logo complet : mot-symbole + aile -->
<span class="logo" role="img" aria-label="byte">
  <span class="wordmark">byte</span><svg class="wing" aria-hidden="true"><use href="#byte-wing" /></svg>
</span>
```

### 1.2 Style graphique

- Fonds Charbon avec **rubans sombres en volume**, bordés d'un **liseré Vert Byte lumineux** (dégradé et léger flou), pour les couvertures, le hero de la marketplace et les écrans de marque.
- Le Vert Byte reste un **accent** : boutons principaux, aile du logo, pic d'un graphique, élément actif. Jamais en grande surface derrière du texte courant.

---

## 2. Couleurs

### 2.1 Palette principale

| Token | Hex | Usage |
| :--- | :---: | :--- |
| `byte-charcoal` | `#0F0F10` | Fond sombre (couverture, menu du back-office, hero), texte principal sur fond clair, texte sur bouton Vert Byte |
| `byte-ink` | `#18181B` | Fond du back-office en thème sombre |
| `byte-ivory` | `#FAF7F0` | Fond clair principal (back-office, marketplace, page de paiement) |
| `byte-ivory-deep` | `#F3EFE6` | Fond secondaire clair, survols sur Ivoire |
| `byte-lime` | `#D6FF3E` | Accent : boutons principaux, aile du logo, pic de graphique |
| `byte-lime-hover` | `#C8F529` | Survol des boutons Vert Byte |
| `byte-warm-gray` | `#A7A49D` | Textes secondaires **sur fond sombre**, séries secondaires de graphiques, filets |
| `byte-warm-gray-accessible` | `#5C5954` | Textes secondaires **sur fond clair** (remplace `#A7A49D`) |
| `byte-graphite` | `#2A2A2E` | Surfaces sombres secondaires, cartes en thème sombre |
| `byte-graphite-hover` | `#3A3A40` | Survols sur Graphite |
| `byte-white` | `#FFFFFF` | Cartes sur fond Ivoire, champs de saisie |
| `byte-line` | `#E7E3DA` | Bordures des cartes et séparateurs |
| `byte-line-strong` | `#D4CFC4` | Bordures des champs de saisie |

### 2.2 Couleurs sémantiques

Chaque statut a quatre tokens : l'accent, la surface de la carte, sa bordure et le texte lisible sur cette surface.

| Statut | Accent | Surface | Bordure | Texte | Exemple |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Succès** | `#22C55E` | `#ECFDF5` | `#A7F3D0` | `#15803D` | *Paiement accepté* — « La transaction a été validée. » |
| **Attention** | `#F59E0B` | `#FFFBEB` | `#FDE68A` | `#92400E` | *En vérification* — « Analyse en cours par notre système. » |
| **Erreur** | `#EF4444` | `#FEF2F2` | `#FECACA` | `#B91C1C` | *Paiement refusé* — « Risque de fraude détecté. » |
| **Info / risque** | `#3B82F6` | `#EFF6FF` | `#BFDBFE` | `#1D4ED8` | *Score de risque* — « 18 / 100 — Risque faible » |

Tokens Tailwind : `byte-success`, `byte-success-surface`, `byte-success-border`, `byte-success-text`, et de même pour `warning`, `error` et `info`.

---

## 3. Typographie

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link
  href="https://fonts.googleapis.com/css2?family=Oswald:wght@500;600&family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap"
  rel="stylesheet"
/>
```

| Rôle | Famille | Graisse | Tailles | Usage |
| :--- | :--- | :---: | :--- | :--- |
| **Logo** | `Oswald` | 600 | selon le contexte | Le mot-symbole `byte` **uniquement** |
| **Titres et chiffres** | `Inter` | 600–700 | 24–40 px (écran), jusqu'à 48 px pour un hero | « Bonjour, Alex », « Vendeurs populaires », indicateurs (`128 450 €`), montants (`129,00 €`), score (`18 / 100`) |
| **Texte et interface** | `Inter` | 400–500 | 13–16 px | Menus, libellés, tableaux, cartes de statut |
| **Signature** | `Inter` | 300 | 11–20 px, capitales, interlettrage `0.22em` | Verrouillage logo + signature |
| **Identifiants et code** | `JetBrains Mono` | 400–500 | 11–13 px | `#BYT-48292`, `tx_…`, `APP_ID`, empreintes, `•••• 4242` |

> Les titres et les chiffres sont en **Inter gras**, comme sur la planche : une police fine fait perdre la hiérarchie. Oswald est réservé au logo.

---

## 4. Accessibilité (RGAA / WCAG 2.1 AA)

| Premier plan / fond | Contraste | Règle |
| :--- | :---: | :--- |
| Charbon sur Ivoire | 17,9 : 1 | Texte principal |
| Charbon sur Blanc | 19,2 : 1 | Indicateurs, titres de cartes, champs |
| **Charbon sur Vert Byte** | 16,6 : 1 | **Règle impérative :** texte et icônes sur Vert Byte toujours en Charbon, jamais en blanc |
| Blanc ou Ivoire sur Charbon | 17,9 à 19,2 : 1 | Menu, hero, thème sombre |
| Gris chaud `#A7A49D` sur Charbon | 7,7 : 1 | Textes secondaires sur fond sombre |
| Gris chaud accessible `#5C5954` sur Blanc / Ivoire | 6,5 à 7,0 : 1 | Textes secondaires sur fond clair |
| Gris chaud accessible `#5C5954` sur Graphite | 2,05 : 1 | **Interdit** : en thème sombre, utiliser `#A7A49D` |
| Texte sémantique sur sa surface | 4,8 à 6,2 : 1 | Par exemple `#15803D` sur `#ECFDF5` |

**Icônes dans les pastilles de statut** (contraste graphique ≥ 3 : 1) :

| Statut | Pastille | Icône | Contraste |
| :--- | :---: | :---: | :---: |
| Succès | `#15803D` | blanche | ≈ 5 : 1 |
| Attention | `#F59E0B` | **Charbon** | ≈ 9 : 1 |
| Erreur | `#EF4444` | blanche | ≈ 3,8 : 1 |
| Info | `#3B82F6` | blanche | ≈ 3,7 : 1 |

> Une icône blanche sur `#22C55E` ou sur `#F59E0B` ne fait que 2,2 à 2,3 : 1 : à éviter.

- **Focus clavier :** `outline: 2px solid #0F0F10; outline-offset: 2px` sur fond clair, contour Vert Byte sur fond sombre.
- **Jamais la couleur seule :** chaque statut associe couleur, icône et libellé. Les évolutions des indicateurs portent une flèche et un signe (`↑ +12 %`, `↓ −32 %`).
- **Tailles de texte :** 12 px minimum, sauf les graduations des graphiques.
- **Lien d'évitement** « Aller au contenu », `aria-current` sur l'écran actif, `aria-pressed` sur les boutons à bascule, description textuelle des graphiques.

---

## 5. Configuration Tailwind (`packages/ui`)

```ts
// tailwind.config.ts — partagé par packages/ui, apps/checkout, apps/backoffice, apps/merchant-test-site
export default {
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        byte: {
          charcoal: "#0F0F10",
          ink: "#18181B",
          ivory: "#FAF7F0",
          "ivory-deep": "#F3EFE6",
          lime: "#D6FF3E",
          "lime-hover": "#C8F529",
          "warm-gray": "#A7A49D",
          "warm-gray-accessible": "#5C5954",
          graphite: "#2A2A2E",
          "graphite-hover": "#3A3A40",
          white: "#FFFFFF",
          line: "#E7E3DA",
          "line-strong": "#D4CFC4",
          success: "#22C55E", "success-surface": "#ECFDF5", "success-border": "#A7F3D0", "success-text": "#15803D",
          warning: "#F59E0B", "warning-surface": "#FFFBEB", "warning-border": "#FDE68A", "warning-text": "#92400E",
          error: "#EF4444", "error-surface": "#FEF2F2", "error-border": "#FECACA", "error-text": "#B91C1C",
          info: "#3B82F6", "info-surface": "#EFF6FF", "info-border": "#BFDBFE", "info-text": "#1D4ED8",
        },
      },
      fontFamily: {
        brand: ["Oswald", "Arial Narrow", "sans-serif"], // logo uniquement
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
      borderRadius: {
        card: "16px",
        control: "12px",
        pill: "9999px",
      },
    },
  },
};
```

> Aucune couleur écrite en dur dans les classes (`bg-[#D6FF3E]`) : toujours un token (`bg-byte-lime`). Seule exception : les couleurs de marques tierces (logo Visa, Mastercard).

---

## 6. Écrans de référence

### 6.1 Back-office (`apps/backoffice`)

- **Menu latéral** Charbon (230–240 px) : logo en tête, liens avec icône au trait (*Tableau de bord, Transactions, Vendeurs, Fraude, Remboursements, Paramètres*). **L'élément actif est une pastille blanche, texte Charbon.** Compteurs en pastille (vendeurs, alertes fraude en Vert Byte).
- **En-tête directement sur le fond Ivoire** (pas dans une carte) : « Bonjour, Alex » en Inter gras, sous-titre, cloche des notifications et avatar en haut à droite, sélecteur de période dessous.
- **4 indicateurs** en cartes blanches (`rounded-card`, bordure `byte-line`) : libellé, chiffre en Inter gras (≈ 26 px), évolution en pastille (`↑ +12 %` vert ; une hausse défavorable ou une baisse en rouge, par exemple « Alertes fraude ↓ −32 % »).
- **Histogramme « Volume des transactions » :** barres fines **groupées** par jour (Charbon, Vert Byte, Gris chaud), grille horizontale graduée, légende.
- **Donut « Répartition par statut » :** total au centre (« 1248 transactions »), légende avec icône et pourcentage.
- **File de validation manuelle**, placée juste sous les indicateurs : scores par famille en jauges, score dépassant son seuil encadré en rouge avec ▲, motif obligatoire.

### 6.2 Page de paiement (`apps/checkout`)

- Présentée **dans un cadre de téléphone** (≈ 380 × 800) sur fond Charbon pour les démonstrations ; en production, carte centrée de 440 px maximum sur fond Ivoire.
- En-tête : logo + badge « Paiement sécurisé » (cadenas, surface succès).
- **Carte marchand** blanche : nom, référence (`Commande #BYT-48292`), montant en Inter gras ; pour une marketplace, la répartition par vendeur dessous.
- **Moyens de paiement** en lignes blanches avec icône à gauche (carte, Apple Pay, Google Pay) et logos à droite ; la ligne choisie a une bordure Charbon. Les champs carte n'apparaissent que pour « Carte bancaire » (`<label for>`, `aria-invalid`, `role="alert"`).
- **Bouton principal** pleine largeur Vert Byte, texte Charbon : « Payer 129,00 € ».
- Pied rassurant avec icône bouclier : « Vos paiements sont sécurisés et protégés par Byte. »

### 6.3 Marketplace et site marchand de test (`apps/merchant-test-site`)

- **En-tête :** logo, recherche arrondie centrée (« Rechercher un produit, un vendeur… »), panier avec compteur, avatar.
- **Hero Charbon** avec rayons lumineux Vert Byte, titre en Inter gras blanc (« Des créateurs inspirants, des paiements sécurisés. »), bouton pilule Vert Byte « Découvrir ».
- **8 catégories en tuiles rondes avec icône** au-dessus du libellé (*Mode, Maison, High-tech, Beauté, Sport, Culture, Enfants, Autres*).
- **Vendeurs populaires :** cartes blanches avec visuel produit, nom, catégorie et note (★ 4,8).

### 6.4 Cartes de statut (`packages/ui`)

- Quatre variantes : surface et bordure du statut, **icône dans une pastille ronde pleine** (couleurs de la section 4), titre gras Charbon, sous-titre en gris accessible.
- **Score de risque :** « 18 / 100 » en Inter gras, « Risque faible » aligné à droite, jauge de progression dessous.
