# Byte (`byte`) — Direction Artistique & Design System Officiel

> **Référence visuelle source :**
> - Planche de marque complète : [byte-brand-board.jpg](assets/byte-brand-board.jpg)
> - Icône applicative : [byte-app-icon.jpg](assets/byte-app-icon.jpg)

Ce document fait foi pour l'ensemble des interfaces **Byte** (`docs/prototype`, `packages/ui`, `apps/checkout`, `apps/backoffice`, `apps/merchant-test-site` et Storybook). Toute nouvelle maquette ou composant React/Tailwind doit consommer exclusivement ces tokens et respecter ces règles d'accessibilité **RGAA / WCAG 2.1 AA–AAA**.

---

## 1. Identité de Marque & Piliers UX

- **Nom de la marque :** **`byte`** (affiché en bas de casse en police `Abel`, accompagné du symbole double-aile en `#D6FF3E`).
- **Signatures officielles :**
  - Principale : *« Le paiement qui fait avancer vos ambitions »*
  - Institutionnelle : *« Paiements sécurisés pour demain »*
- **3 Piliers UX :**
  1. **Simple** — *Une expérience fluide* : checkout en un écran, moyens de paiement clairs, liens et QR codes instantanés.
  2. **Sécurisé** — *La confiance à chaque paiement* : badge rassurant `Paiement sécurisé`, authentification forte 3-D Secure adaptative, masquage Luhn, signatures HMAC.
  3. **Intelligent** — *L'IA au service de votre croissance* : score de risque lisible (`18 / 100 — Risque faible`), règles paramétrables par donnée et assistant IA explicatif sans exposition de PII/PAN.

### Variantes du Logo & Spécification SVG Standardisée

- **Sur fond sombre (`#0F0F10`) :** Mot-symbole `byte` en Blanc (`#FFFFFF`) + double-aile en Vert Byte (`#D6FF3E`).
- **Sur fond clair (`#FAF7F0` / `#FFFFFF`) :** Mot-symbole `byte` en Charbon (`#0F0F10`) + double-aile en Vert Byte (`#D6FF3E`).
- **Icône App (`squircle`):** Fond Charbon `#0F0F10` avec léger halo périphérique Vert Byte `#D6FF3E` et double-aile centrée `#D6FF3E`.

```xml
<!-- Symbole double-aile byte (géométrie vectorielle normalisée) -->
<svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
  <path d="M13 6H27L21 15H7L13 6Z" fill="#D6FF3E" />
  <path d="M9 17H23L17 26H3L9 17Z" fill="#D6FF3E" />
</svg>
```

---

## 2. Design Tokens — Palette de Couleurs

### 2.1 Palette Principale

| Token Sémantique | Variable CSS | Token Tailwind | Hex | Rôle & Usage Strict |
| :--- | :--- | :--- | :---: | :--- |
| **Charbon** | `--byte-charcoal` | `byte-charcoal` | `#0F0F10` | Fond principal dark (Hero, Sidebar back-office), texte principal sur fond clair, texte sur bouton Vert Byte |
| **Ivoire** | `--byte-ivory` | `byte-ivory` | `#FAF7F0` | Fond secondaire clair, surface globale du back-office, de la marketplace et du checkout hébergé |
| **Vert Byte** | `--byte-lime` | `byte-lime` | `#D6FF3E` | Accent principal, CTA primaires (`Payer 129,00 €`, `Découvrir`), barres de croissance, ailes du logo |
| **Gris chaud** | `--byte-warm-gray` | `byte-warm-gray` | `#A7A49D` | Labels sur fond sombre, bordures douces, séries comparatives de graphiques |
| **Graphite** | `--byte-graphite` | `byte-graphite` | `#2A2A2E` | Surface secondaire sombre, cartes dark mode, séparateurs en thème sombre |
| **Blanc** | `--byte-white` | `byte-white` | `#FFFFFF` | Cartes de contenu sur fond Ivoire (`#FAF7F0`), contraste pur, texte principal sur fond Charbon |

### 2.2 Couleurs Sémantiques & Cartes de Statut

| Statut | Variable CSS | Hex Accent | Surface Carte (Clair) | Bordure | Texte Sémantique & Exemple |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Succès** | `--byte-success` | `#22C55E` | `#ECFDF5` | `#A7F3D0` | *Paiement accepté* — « La transaction a été validée. » |
| **Erreur** | `--byte-error` | `#EF4444` | `#FEF2F2` | `#FECACA` | *Paiement refusé* — « Risque de fraude détecté. » |
| **Attention** | `--byte-warning` | `#F59E0B` | `#FFFBEB` | `#FDE68A` | *En vérification* — « Analyse en cours par notre système. » |
| **Info / Risque** | `--byte-info` | `#3B82F6` | `#EFF6FF` | `#BFDBFE` | *Score de risque* — « `18 / 100` — Risque faible » |

---

## 3. Typographie & Échelle Modulaire

```html
<!-- Chargement sobre (preconnect + display=swap) -->
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link
  href="https://fonts.googleapis.com/css2?family=Abel&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap"
  rel="stylesheet"
/>
```

| Rôle Typographique | Famille | Poids | Tailles | Usage |
| :--- | :--- | :---: | :--- | :--- |
| **Identité & Display** | `Abel` | 400 | `32px–48px` (`2rem–3rem`) | Mot-symbole `byte`, titres hero, grands montants KPI (`128 450 €`) et total checkout (`129,00 €`) |
| **Titres UI** | `Abel` / `Inter` | 400 / 600 | `18px–24px` (`1.125rem–1.5rem`) | En-têtes de section (*« Bonjour, Alex »*, *« Vendeurs populaires »*) |
| **Corps & Interface** | `Inter` | 400, 500, 600 | `13px–16px` (`0.8125rem–1rem`) | Navigation sidebar, libellés de champs, tableaux de transactions, cartes de statut |
| **Identifiants & Code** | `JetBrains Mono` | 400, 500 | `12px–13px` | Références `#BYT-48292`, `tx_...`, `APP_ID`, empreintes HMAC, masques carte `•••• 4242` |

---

## 4. Matrice d'Accessibilité RGAA / WCAG 2.1 AA & AAA

| Paire Premier Plan / Arrière-plan | Ratio Calculé | Niveau | Règle d'Application |
| :--- | :---: | :---: | :--- |
| `#0F0F10` (Charbon) sur `#FAF7F0` (Ivoire) | **18.1 : 1** | **AAA** | Texte principal dans tout le back-office, marketplace et checkout |
| `#0F0F10` (Charbon) sur `#FFFFFF` (Blanc) | **19.3 : 1** | **AAA** | Valeurs KPI, titres de cartes, champs de saisie |
| `#0F0F10` (Charbon) sur `#D6FF3E` (Vert Byte) | **16.4 : 1** | **AAA** | **Règle impérative :** tout libellé ou icône sur bouton/badge `#D6FF3E` doit être en `#0F0F10` (jamais blanc) |
| `#FFFFFF` (Blanc) sur `#0F0F10` (Charbon) | **19.3 : 1** | **AAA** | Texte sur sidebar, hero marketplace et thème sombre |
| `#D6FF3E` (Vert Byte) sur `#0F0F10` (Charbon) | **16.4 : 1** | **AAA** | Accent actif dans la sidebar, ailes du logo, indicateurs dark mode |
| `#A7A49D` (Gris chaud) sur `#0F0F10` (Charbon) | **7.9 : 1** | **AAA** | Sous-titres et labels secondaires sur fond sombre |
| `#5C5954` (Gris chaud accessible) sur `#FFFFFF` / `#FAF7F0` | **6.8 : 1** | **AA / AAA** | Remplace `#A7A49D` pour les textes secondaires lisibles sur fond clair ; `#A7A49D` reste réservé aux bordures/graphiques étiquetés |

- **Focus clavier visible :** Anneau `outline: 2px solid #0F0F10` avec `outline-offset: 2px` sur fond clair, et `outline: 2px solid #D6FF3E` sur fond Charbon (`#0F0F10`).
- **Indépendance à la couleur :** Chaque statut sémantique (`Succès`, `Erreur`, `Attention`, `Info`) associe systématiquement couleur + icône SVG dédiée + libellé textuel explicite.

---

## 5. Configuration Tailwind CSS & Variables CSS (`packages/ui`)

```ts
// tailwind.config.ts (partagé entre packages/ui, apps/checkout, apps/backoffice, apps/merchant-test-site)
export default {
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        byte: {
          charcoal: "#0F0F10",
          ivory: "#FAF7F0",
          lime: "#D6FF3E",
          "warm-gray": "#A7A49D",
          "warm-gray-accessible": "#5C5954",
          graphite: "#2A2A2E",
          white: "#FFFFFF",
          success: "#22C55E",
          error: "#EF4444",
          warning: "#F59E0B",
          info: "#3B82F6",
        },
      },
      fontFamily: {
        display: ["Abel", "sans-serif"],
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

---

## 6. Blueprints des 4 Écrans de Référence

### 6.1 Back-Office (`apps/backoffice`)
- **Structure :** Sidebar fixe à gauche en Charbon `#0F0F10` (`240px`), logo `byte` blanc/lime en tête, navigation (*Tableau de bord*, *Transactions*, *Vendeurs*, *Fraude*, *Remboursements*, *Paramètres*) avec item actif sur fond Graphite `#2A2A2E` / bordure ou pastille `#D6FF3E`.
- **Zone principale :** Fond Ivoire `#FAF7F0`, barre supérieure blanche `#FFFFFF` avec cloche de notifications temps réel SSE et profil utilisateur (*Alex Martin — Administrateur*).
- **En-tête :** *« Bonjour, Alex — Voici un aperçu de votre activité aujourd'hui. »* + sélecteur de période (`1–30 Nov 2026`).
- **Grille KPI (4 cartes `bg-white rounded-2xl border border-[#E7E3DA]`) :**
  1. *Volume total* : `128 450 €` (`+12%`)
  2. *Transactions* : `1 248` (`+8%`)
  3. *Taux d'acceptation* : `97,2 %` (`+1,4%`)
  4. *Alertes fraude* : `12` (`-32%`)
- **Visualisations :** Histogramme *Volume des transactions* (barres `#0F0F10`, `#D6FF3E`, `#A7A49D`) + Donut *Répartition par statut* (`1 248 transactions` : Acceptées `97,2%`, Vérification `1,9%`, Refusées `0,9%`).

### 6.2 Page de Paiement Hébergée (`apps/checkout`)
- **Conteneur centré (`max-w-[440px]`)** sur fond Ivoire `#FAF7F0`, carte principale Blanc `#FFFFFF` (`rounded-2xl shadow-sm`).
- **En-tête :** Logo `byte` + badge vert `#ECFDF5` / `#22C55E` `🔒 Paiement sécurisé`.
- **Résumé marchand :** Nom du marchand / vendeur (`Atelier Maison`), référence (`Commande #BYT-48292`), montant en `Abel` (`129,00 €`). Option d'accent marchand encadrée dans les limites du Design System.
- **Sélecteur de moyen de paiement :** Cartes empilées radio (`Carte bancaire` avec icônes Visa/Mastercard, `Apple Pay`, `Google Pay`) et champs carte accessibles (`<label for>`, `aria-invalid`, `role="alert"`).
- **CTA Primaire :** Pleine largeur, `bg-[#D6FF3E] hover:bg-[#c8f529] text-[#0F0F10] font-semibold py-3.5 rounded-xl` — libellé **`Payer 129,00 €`**.
- **Pied rassurant :** *« Vos paiements sont sécurisés et protégés par Byte. »*

### 6.3 Marketplace & Site Marchand de Test (`apps/merchant-test-site`)
- **Header :** Logo `byte`, barre de recherche arrondie *« Rechercher un produit, un vendeur... »*, icônes compte & panier multi-vendeurs.
- **Hero Sombre :** Carte pleine largeur `#0F0F10` avec motif de rubans/ondes fluides `#D6FF3E` / `#FAF7F0`, titre *« Des créateurs inspirants, des paiements sécurisés. »*, sous-titre *« Achetez en toute confiance sur notre marketplace. »*, bouton pilule `#D6FF3E` texte `#0F0F10` **`Découvrir`**.
- **Catégories :** 8 pastilles horizontales (*Mode, Maison, High-tech, Beauté, Sport, Culture, Enfants, Autres*).
- **Vendeurs populaires :** Cartes blanches avec photo produit, nom du vendeur, catégorie et note (`Atelier Maison` — *Maison & Déco* ★ `4,8`, `TechLab` — *High-tech* ★ `4,9`, `L'Atelier Mode` — *Mode* ★ `4,7`).

### 6.4 Cartes de Statut & Score de Risque (`packages/ui`)
- 4 variantes normalisées combinant icône dans un badge circulaire coloré, titre gras `#0F0F10` et sous-titre descriptif :
  1. `Paiement accepté` (`#22C55E`) — *La transaction a été validée.*
  2. `En vérification` (`#F59E0B`) — *Analyse en cours par notre système.*
  3. `Paiement refusé` (`#EF4444`) — *Risque de fraude détecté.*
  4. `Score de risque` (`#3B82F6`) — **`18 / 100`** — *Risque faible* (extensible avec jauge des scores par donnée pour le moteur de fraude Data).
