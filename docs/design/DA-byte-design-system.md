# Byte (`byte`) — Direction artistique et design system (`v1.0.0`)

> **Références visuelles :**
>
> - Planche de marque : [byte-brand-board.jpg](assets/byte-brand-board.jpg)
> - Icône de l'application : [byte-app-icon.jpg](assets/byte-app-icon.jpg)
> - Mise en œuvre de référence : [../prototype/prototype.html](../prototype/prototype.html)

Ce document fait foi pour toutes les interfaces **Byte** : le prototype, `apps/web` (`/checkout/:token`, `/merchant/*`, `/admin/*`, `/seller/*`), `apps/demo-merchant` et Storybook. Toute maquette ou tout composant React/Tailwind utilise uniquement ces tokens et respecte les règles d'accessibilité **RGAA / WCAG 2.1 AA**.

> **Note typographique (écart documenté vis-à-vis de la planche initiale) :** `byte-brand-board.jpg` mentionne historiquement `Abel` pour les titres. Après tests de lisibilité et de hiérarchie des chiffres financiers (`128 450 €`, `28 / 100`), l'équipe a retenu **`Oswald` 600** (mot-symbole `byte` uniquement) et **`Inter` 600–700** (titres et montants), **`Abel`** étant jugée trop fine pour les KPIs et tableaux denses. Les valeurs hexadécimales et le symbole double aile suivent strictement la planche.

---

## 1. Identité de marque

- **Nom :** `byte`, toujours en bas de casse, suivi du symbole double aile en Vert Byte `#D6FF3E`.
- **Positionnement :** Byte est un **prestataire de paiement** (modèle Stripe Connect), **jamais** le nom d'une boutique marchande. Sur un site marchand (ex. ByteMarket), Byte apparaît uniquement via le badge *« Paiements sécurisés par byte »* et la page hébergée.
- **Signatures :**
  - principale : *« Le paiement qui fait avancer vos ambitions »* ;
  - institutionnelle : *« Paiements sécurisés pour demain »*.
- **Trois piliers UX :**
  1. **Simple** — *Une expérience fluide* : paiement en un écran, moyens de paiement clairs, liens et QR codes.
  2. **Sécurisé** — *La confiance à chaque paiement* : badge « Paiement sécurisé », détection de fraude temps réel, zéro donnée de carte conservée.
  3. **Intelligent** — *L'IA au service de votre croissance* : score de risque lisible (« 18 / 100 — Risque faible »), règles par donnée, explications sans donnée personnelle.

### 1.1 Logo

- **Mot-symbole :** `byte` en **Oswald 600** (condensé gras), interlettrage `-0.035em`, interligne `0.82`.
- **Double aile :** deux feuilles inclinées, coins arrondis en haut à gauche et en bas à droite, placées **en haut à droite du « e »**, taille **`0.42em`** (`margin-left: 0.03em`, `margin-top: -0.06em`).
- **Sur fond sombre** (`#0F0F10`) : mot-symbole Ivoire `#FAF7F0` ou Blanc, aile Vert Byte.
- **Sur fond clair** (`#FAF7F0`, `#FFFFFF`) : mot-symbole Charbon `#0F0F10`, aile Vert Byte.

```xml
<svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
  <path d="M31 2 23.2 12.6Q21.6 14.6 19 14.6H5.6l5.9-9.8Q13.2 2 16.2 2Z" fill="#D6FF3E" />
  <path d="M25.6 17.4 17.8 28Q16.2 30 13.6 30H.2l5.9-9.8q1.7-2.8 4.7-2.8Z" fill="#D6FF3E" />
</svg>
```

---

## 2. Tokens de Design (Couleurs, Espacements, Typographie, Rayons)

### 2.1 Palette principale

| Token | Hex | Usage |
| :--- | :---: | :--- |
| `byte-charcoal` | `#0F0F10` | Fond sombre (couverture, menu du back-office, hero), texte principal sur fond clair, texte sur bouton Vert Byte |
| `byte-ink` | `#18181B` | Fond du back-office en thème sombre |
| `byte-ivory` | `#FAF7F0` | Fond clair principal (back-office, site de test, page de paiement) |
| `byte-ivory-deep` | `#F3EFE6` | Fond secondaire clair, survols sur Ivoire |
| `byte-lime` | `#D6FF3E` | Accent : boutons principaux, aile du logo, pic de graphique |
| `byte-lime-hover` | `#C8F529` | Survol des boutons Vert Byte |
| `byte-warm-gray` | `#A7A49D` | Textes secondaires **sur fond sombre**, séries secondaires, filets |
| `byte-warm-gray-accessible` | `#5C5954` | Textes secondaires **sur fond clair** (remplace `#A7A49D`) |
| `byte-graphite` | `#2A2A2E` | Surfaces sombres secondaires, cartes en thème sombre |
| `byte-graphite-hover` | `#3A3A40` | Survols sur Graphite |
| `byte-white` | `#FFFFFF` | Cartes sur fond Ivoire, champs de saisie |
| `byte-line` | `#E7E3DA` | Bordures des cartes et séparateurs |
| `byte-line-strong` | `#D4CFC4` | Bordures des champs de saisie |
| `byte-sand` | `#C9B79C` | Illustration produit neutre (remplace toute valeur hex en dur) |
| `byte-visa` | `#1A1F71` | Marque tierce Visa (exception logos réseau carte) |

### 2.2 Couleurs sémantiques

| Statut | Accent | Surface | Bordure | Texte |
| :--- | :---: | :---: | :---: | :---: |
| **Succès** | `#22C55E` | `#ECFDF5` | `#A7F3D0` | `#15803D` |
| **Attention** | `#F59E0B` | `#FFFBEB` | `#FDE68A` | `#92400E` |
| **Erreur** | `#EF4444` | `#FEF2F2` | `#FECACA` | `#B91C1C` |
| **Info / risque** | `#3B82F6` | `#EFF6FF` | `#BFDBFE` | `#1D4ED8` |

### 2.3 Matrice thème clair / thème sombre (`darkMode: "class"`)

| Rôle UI | Thème clair | Thème sombre (`.dark`) |
| :--- | :--- | :--- |
| Arrière-plan page | `bg-byte-ivory` (`#FAF7F0`) | `dark:bg-byte-charcoal` (`#0F0F10`) |
| Surface workspace | `bg-byte-ivory` | `dark:bg-byte-ink` (`#18181B`) |
| Surface carte | `bg-byte-white` (`#FFFFFF`) | `dark:bg-byte-graphite` (`#2A2A2E`) |
| Bordure carte | `border-byte-line` (`#E7E3DA`) | `dark:border-byte-graphite-hover` (`#3A3A40`) |
| Texte principal | `text-byte-charcoal` | `dark:text-byte-white` |
| Texte secondaire | `text-byte-warm-gray-accessible` (`#5C5954`) | `dark:text-byte-warm-gray` (`#A7A49D`) |
| Focus clavier | `outline: 2px solid #0F0F10` | `outline: 2px solid #D6FF3E` |

### 2.4 Tokens d'espacement (base `4 px`)

| Token Tailwind | Valeur | Usage typique |
| :--- | :---: | :--- |
| `byte-xs` | `4px` (`0.25rem`) | Micro-écarts icône/badge |
| `byte-sm` | `8px` (`0.5rem`) | Espacement interne badges, lignes compactes |
| `byte-md` | `16px` (`1rem`) | Padding interne contrôle / gouttière grille mobile |
| `byte-lg` | `24px` (`1.5rem`) | Padding interne carte / section desktop |
| `byte-xl` | `32px` (`2rem`) | Séparation blocs majeurs |
| `byte-2xl` | `48px` (`3rem`) | Marges hero et respiration d'écran |

Rayons : `card: 16px`, `control: 12px`, `pill: 9999px`.

---

## 3. Typographie

| Rôle | Famille | Graisse | Tailles | Usage |
| :--- | :--- | :---: | :--- | :--- |
| **Logo** | `Oswald` | 600 | selon contexte | Mot-symbole `byte` uniquement |
| **Titres et chiffres** | `Inter` | 600–700 | 24–40 px (hero 48 px) | Titres, KPIs (`128 450 €`), montants, scores (`28 / 100`) |
| **Texte et interface** | `Inter` | 400–500 | 12–16 px | Menus, libellés, tableaux, aides (12 px minimum) |
| **Signature** | `Inter` | 300 | 12–20 px, capitales, `0.22em` | Verrouillage logo + signature |
| **Identifiants et code** | `JetBrains Mono` | 400–500 | 12–13 px | `#BYT-48292`, `tx_…`, `cap_…`, `APP_ID`, `•••• 4242` |

---

## 4. Garde-fous de Personnalisation Marchand (Page de Paiement Hébergée)

La page `/checkout/:token` peut être adaptée à la charte du marchand **uniquement dans des limites strictes contrôlées par Byte** :

| Élément | Personnalisable ? | Limite / Garde-fou technique |
| :--- | :---: | :--- |
| Nom affiché & logo marchand | Oui | SVG/PNG sanitizé, hauteur max `32 px`, ratio contenu |
| Couleur d'accent (`--merchant-accent`) | Oui | Appliquée au bouton principal et au bandeau marchand. **Contrôle WCAG automatique** : si contraste texte/fond `< 4.5:1`, le texte bascule automatiquement en `#0F0F10` ou `#FFFFFF` ; si les deux échouent, repli vers `byte-lime` |
| Typographie (`Inter` / `JetBrains Mono`) | Non | Verrouillée Byte pour lisibilité et anti-phishing |
| Badge « Paiement sécurisé » & pied Byte | Non | Verrouillés Byte |
| Champs carte, validation Luhn, messages d'erreur | Non | Verrouillés Byte (cohérence RGAA) |
| Couleurs sémantiques (succès / alerte / erreur) | Non | Verrouillées Byte |

---

## 5. Accessibilité (RGAA / WCAG 2.1 AA)

| Premier plan / fond | Contraste | Règle |
| :--- | :---: | :--- |
| Charbon sur Ivoire / Blanc | 17,9–19,2 : 1 | Texte principal |
| **Charbon sur Vert Byte** | 16,6 : 1 | **Impératif :** jamais de texte blanc sur `#D6FF3E` |
| `#A7A49D` sur Charbon | 7,7 : 1 | Texte secondaire sombre |
| `#5C5954` sur Blanc / Ivoire | 6,5–7,0 : 1 | Texte secondaire clair |
| `#5C5954` sur Graphite | 2,05 : 1 | **Interdit** : utiliser `#A7A49D` en mode sombre |
| Icône pastille Succès / Attention / Erreur / Info | 3,7–9 : 1 | Blanc sur `#15803D`, `#EF4444`, `#3B82F6` ; **Charbon sur `#F59E0B`** |

- Jamais la couleur seule : chaque statut combine couleur + icône + libellé ; les tendances portent flèche et signe (`↑ +12 %`).
- Taille minimale **`12 px`** (`text-xs`) sur tous les libellés et aides (graduations de graphiques exceptées).
- Lien d'évitement « Aller au contenu », focus déplacé sur le `<h1>` lors des changements d'écran, `aria-current`, `aria-pressed`, `role="status"` / `role="alert"`.

---

## 6. Configuration Tailwind (`apps/web/tailwind.config.ts`)

```ts
export default {
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        byte: {
          charcoal: "#0F0F10", ink: "#18181B", ivory: "#FAF7F0", "ivory-deep": "#F3EFE6",
          lime: "#D6FF3E", "lime-hover": "#C8F529",
          "warm-gray": "#A7A49D", "warm-gray-accessible": "#5C5954",
          graphite: "#2A2A2E", "graphite-hover": "#3A3A40",
          white: "#FFFFFF", line: "#E7E3DA", "line-strong": "#D4CFC4",
          sand: "#C9B79C", visa: "#1A1F71",
          success: "#22C55E", "success-surface": "#ECFDF5", "success-border": "#A7F3D0", "success-text": "#15803D",
          warning: "#F59E0B", "warning-surface": "#FFFBEB", "warning-border": "#FDE68A", "warning-text": "#92400E",
          error: "#EF4444", "error-surface": "#FEF2F2", "error-border": "#FECACA", "error-text": "#B91C1C",
          info: "#3B82F6", "info-surface": "#EFF6FF", "info-border": "#BFDBFE", "info-text": "#1D4ED8",
        },
      },
      spacing: { "byte-xs": "4px", "byte-sm": "8px", "byte-md": "16px", "byte-lg": "24px", "byte-xl": "32px", "byte-2xl": "48px" },
      fontFamily: {
        brand: ["Oswald", "Arial Narrow", "sans-serif"],
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
      borderRadius: { card: "16px", control: "12px", pill: "9999px" },
    },
  },
};
```

---

## 7. Catalogue de Composants Réutilisables (`apps/web/src/components/`)

| Composant | Variantes & props clés | Usage |
| :--- | :--- | :--- |
| **`Button`** | `primary` (`byte-lime` + texte `charcoal`), `secondary` (`charcoal` / `ivory`), `ghost`, `danger`, `loading`, `disabled` | Actions Checkout, Back-offices, Modales |
| **`StatusCard` / `Badge`** | `success`, `warning`, `error`, `info` (icône + libellé obligatoires) | Statuts transactions, captures, refunds, litiges |
| **`RiskScoreGauge`** | `score` (`0..100`), `threshold`, `highlightOverThreshold` (`▲`) | File de validation manuelle (`featureScores`, `sellerRiskScores`) |
| **`ThresholdSlider`** | `label`, `min`, `max`, `value`, validation ordre `accept < refuse` | Paramétrage du moteur de fraude marchand |
| **`ImpersonationBanner`** | `merchantName`, `remainingSeconds`, `onExit` | Bandeau persistant session admin tracée (15 min max) |
| **`DegradedModeBanner`** | `fallbackDecision`, `visible` | Alerte temps réel quand moteur Data > 250 ms |
| **`DataTable`** | Pagination curseur, tri, slot actions, caption SR, `overflow-x-auto` | Transactions, captures, vendeurs, livraisons webhooks |
| **`Field` / `CardInput`** | `<label for>`, `aria-describedby`, `aria-invalid`, message `role="alert"` | Formulaire carte Luhn, formulaires remboursement & configuration |
| **`Modal` / `OneTimeSecretReveal`** | Focus trap, `Escape`, bouton copier | Régénération `APP_SECRET`, ouverture/résolution contestation |
| **`QrPaymentCard`** | `label`, `amountCents`, `signedUrl`, `expiresAt`, copie presse-papier | Bonus Liens & QR codes |
