# 04 — Sécurité dès la Conception (STRIDE, RGPD) & Budgets de Performance

> Complète [01-architecture-applicative.md](./01-architecture-applicative.md) et [02-modele-donnees-mcd-mld.md](./02-modele-donnees-mcd-mld.md) pour couvrir les exigences A2 (p. 6), B6/B8 (p. 8–9) et Q3 (p. 9).

---

## 1. Modèle de Menaces STRIDE

| Menace STRIDE | Surface ciblée | Mesure de mitigation intégrée |
| :--- | :--- | :--- |
| **Spoofing** *(Usurpation)* | API publique, callbacks PSP, webhooks marchand, appel interne Dev → Data, flux SSE | OAuth2 `client_credentials` + JWT courte durée (15 min, `aud: "byte-public-api"`) distincts du back-office (`aud: "byte-backoffice"`). Webhooks et callbacks PSP signés **HMAC-SHA256 avec horodatage** (fenêtre anti-rejeu 300 s, comparaison temps constant). `Authorization: Bearer <INTERNAL_SERVICE_TOKEN>` entre Byte et Data. Ticket SSE éphémère / session checkout signée. |
| **Tampering** *(Falsification)* | Montants checkout, ventilation vendeurs, règles fraude, URLs webhook | Montants en centimes recalculés exclusivement côté serveur depuis PostgreSQL ; contraintes `CHECK` et `UNIQUE` SQL ; validation stricte Zod (API) et JSON Schema `additionalProperties: false` (contrat Data). Protection **SSRF** sur `webhook_url` (whitelist HTTPS/domaines autorisés en prod, blocage des plages privées/metadata hors environnement Docker local). |
| **Repudiation** *(Répudiation)* | Décisions manuelles fraude, impersonation Admin, remboursements, litiges | Collection MongoDB immuable `audit_logs` et journal `payment_events` horodatés avec `actorUserId`, `actorRole`, `correlationId` et motif obligatoire. |
| **Information Disclosure** *(Fuite)* | PAN/CVV, données personnelles, isolation vendeurs (Angle B), prompts IA (B8) | Zéro stockage/journalisation du PAN complet ni du CVV ; empreinte HMAC `cardFingerprint` ; e-mail isolé et chiffré dans `buyer_contacts` ; redaction Pino testée ; réponses RFC 9457 sans corps brut ; filtrage ABAC `sellerId === jwt.sellerId` sur SQL, MongoDB et SSE ; **filtrage strict entrées/sorties vers le service IA B8** (aucun PAN, e-mail, IP ou hash envoyé au LLM — uniquement `featureScores`, `reasonCodes` et libellé agrégé). |
| **Denial of Service** *(Déni de service)* | API publique, moteur fraude Data, webhooks lents, checkout, prompt injection IA | Rate limiting (`429 Too Many Requests` + `RateLimit-*` + `Retry-After`) par `APP_ID` / IP ; limite corps JSON `100 Ko` ; coupure stricte `250 ms` sur `/v1/score` avec mode dégradé sans bloquer le checkout ; timeout `5 s` sur webhooks ; timeout `3 s` et repli sans erreur sur le service IA B8. |
| **Elevation of Privilege** *(Élévation)* | Back-office Admin / Marchand / Vendeur, Checkout XSS/CSRF | RBAC strict à 4 rôles (`PLATFORM_ADMIN`, `MERCHANT_OWNER`, `MERCHANT_DEV_ANALYST`, `MARKETPLACE_SELLER`) + tests automatisés ; impersonation Admin limitée à 15 min et interdite sur actions destructrices (`APP_SECRET`, remboursements, litiges, décisions et politique de fraude, rôles) ; cookies `HttpOnly; Secure; SameSite=Strict`, en-têtes CSP anti-XSS/clickjacking (`frame-ancestors 'none'`) sur `/checkout/:token`. |

---

## 2. Protection des Données de Carte (Test Uniquement)

- **Cartes de test exclusivement :** la plateforme n'accepte et ne traite que des **numéros de carte de test validés par l'algorithme de Luhn** (scénarios succès, refus bancaire, fonds insuffisants, timeout PSP). Aucune vraie carte bancaire n'est jamais saisie.
- **Zéro PAN complet en clair, zéro CVV conservé :** dès réception sur `POST /v1/checkout/{token}/submit`, le cryptogramme (`cvv`/`cvc`) est détruit en mémoire sans jamais être écrit ni journalisé ; le PAN n'est conservé que sous forme de `cardBin6`, `last4` (affichage reçu) et d'empreinte `HMAC-SHA256(CARD_FINGERPRINT_SECRET, pan)` de 64 hex.
- **Masquage automatique des logs & erreurs :** `requestLogger` (`apps/api/src/http/request-logger.ts`) journalise l'URL **sans sa query string**, masque les en-têtes `Authorization`, `Cookie` et `Set-Cookie`, ainsi que `pan`, `cvv`, `cvc`, `cardNumber`, `password`, `client_secret`, `app_secret`, `webhook_secret` à la racine et jusqu'à deux niveaux de profondeur. Limite : un objet plus profond ne doit pas être journalisé ; `problemMiddleware` ne renvoie jamais les valeurs reçues (`apps/api/test/foundation.test.ts`).

---

## 3. Données Personnelles & RGPD

> *Note : les qualifications juridiques ci-dessous sont des hypothèses pédagogiques de conception, à faire valider par un DPO avant toute mise en production réelle.*

### 3.1 Rôles
- **Le marchand** est responsable du traitement des achats de ses clients.
- **Byte** est **sous-traitant** pour l'exécution du paiement, et **responsable de traitement** pour la prévention de la fraude et la sécurité de sa plateforme.
- **L'équipe Data** (scoring) et le **service IA externe (B8)** sont des sous-traitants de Byte ne recevant aucune donnée en clair (et zéro donnée personnelle / carte pour l'IA).

### 3.2 Registre des Traitements

| Donnée | Emplacement | Finalité | Base légale (art. 6) | Conservation |
| :--- | :--- | :--- | :--- | :--- |
| E-mail acheteur | PostgreSQL `buyer_contacts.email_enc` (chiffré au repos), **jamais dans MongoDB** | Reçu de paiement, contact en cas de litige | Exécution du contrat | 13 mois après paiement, puis effacement |
| Empreintes pseudonymisées (`buyerEmailHash`, `cardFingerprint`, `ipHash`, `deviceFingerprintHash`) | PG, MongoDB (`payment_events`), moteur Data | Détection de la fraude & vélocité | Intérêt légitime (art. 6.1.f, cons. 47) | 13 mois (rotation/purge), détachées de `buyer_contacts` |
| Pays (IP, carte, facturation, livraison) | PG, moteur Data | Détection de la fraude | Intérêt légitime | 13 mois |
| Numéro de carte complet, CVV | **Jamais stockés** ni journalisés | — | — | 0 s |
| Transactions, captures, remboursements, allocations vendeurs, litiges | PostgreSQL | Comptabilité, preuve légale | Obligation légale (art. 6.1.c) | 10 ans |
| Utilisateurs back-office (`email`, `role`, `password_hash` `argon2id`) | PostgreSQL `users` | Accès authentifié | Exécution du contrat | Durée du compte + 1 an |
| Journaux techniques & audit (`payment_events`, `audit_logs`) | MongoDB | Traçabilité, sécurité, preuve des décisions | Intérêt légitime / obligation légale | 12 mois actif (`payment_events`) ; relation + 5 ans (`audit_logs`) |
| Journaux de livraison webhooks (`webhook_deliveries`) | MongoDB | Diagnostic et rejeu manuel | Exécution du contrat | 90 jours (index TTL) |

### 3.3 Droits des Personnes & Décision Automatisée (Art. 17, 22 & 35)
- **Accès, portabilité & rectification :** export scoping strict marchand/vendeur ; seule l'adresse e-mail de contact est rectifiable (les opérations financières immuables sont corrigées par un remboursement).
- **Effacement face au journal immuable (sans contradiction cryptographique) :**
  - Les empreintes de vélocité envoyées à Data reposent sur un secret global (`PSEUDONYM_PEPPER`, `CARD_FINGERPRINT_SECRET`) afin de préserver la détection multi-transactions / *card testing* (contrat `v1.0.0` §3.1).
  - En cas de demande d'effacement, `buyer_contacts.email_enc` est **supprimé définitivement** (`erased_at = NOW()`), rompant le lien direct entre l'identité civile et les identifiants techniques de `payment_events` (qui restent immuables sans PII). Les secrets de hachage sont planifiés pour rotation tous les 13 mois avec purge des anciens index de vélocité côté Data. Les écritures comptables sont conservées selon l'exception de l'art. 17.3.b.
- **Décision automatisée (art. 22) :** un refus automatique (`globalScore >= autoRefuseMinScore`) est une décision automatisée encadrée : zone intermédiaire et règles par donnée orientées vers une **validation humaine motivée** (`MANUAL_REVIEW`), droit au réexamen humain via le marchand, motifs `reasonCodes` conservés et expliqués en langage naturel par le module IA B8 sans PII.
- **AIPD (art. 35) :** analyse d'impact prévue avant toute mise en production (profilage fraude à grande échelle).

---

## 4. Budgets de Performance Chiffrés (A2 + Q3 Étape 1 + B6 + B8)

| Domaine | Indicateur | Seuil cible (Budget) | Méthode de vérification |
| :--- | :--- | :---: | :--- |
| **Fraude (A2)** | Décision de fraude de bout en bout | **`p95 < 300 ms`** | Chronométrage middleware + logs structurés |
| **Fraude (Contrat Data)** | Latence moteur Data `POST /v1/score` | **`p95 ≤ 150 ms`**, **`p99 ≤ 220 ms`**, coupure **`250 ms`** (@ 50 req/s) | Champ `latencyMs` + test de charge |
| **Résilience** | Taux de mode dégradé | **`≤ 1 %`** des appels / 24 h | Compteur `degradedMode: true` |
| **API Publique (Q3)** | `POST /oauth/token` | **`p95 < 100 ms`** | Benchmarks HTTP / Vitest / k6 |
| **API Publique (Q3)** | `POST /v1/transactions` (création + job) | **`p95 < 150 ms`** | Benchmarks HTTP / k6 |
| **API Publique (Q3)** | `GET /v1/transactions` (pagination curseur) | **`p95 < 100 ms`** | Benchmarks HTTP + `EXPLAIN ANALYZE` |
| **API Publique (Q3)** | `POST /v1/captures/{id}/refunds` | **`p95 < 150 ms`** | Benchmarks HTTP sous verrou `FOR UPDATE` |
| **Copie PG → Mongo** | Propagation `SYNC_MONGO` (`LISTEN/NOTIFY`) | **`p95 < 500 ms`** | `projectedAt - occurredAt` |
| **Temps réel SSE (B6)** | Mise à jour back-office après événement | **`< 2 000 ms`** | Test E2E + métrique client SSE |
| **Réseau SSE (B6)** | Taille payload / regroupement rafales | **`< 2 Ko` / événement** (gzip/brotli), batching **`100 ms`** | Audit DevTools + test réseau |
| **Front Checkout (Q3)** | Web Vitals (`apps/web` `/checkout/:token`) | **`LCP < 1.5 s`**, **`INP < 100 ms`**, **`CLS < 0.05`** | Lighthouse CI |
| **Front Checkout (Q3)** | Poids initial JS/CSS (gzippé) | **`< 180 Ko`** | Vite bundle analyzer + budget CI |
| **Front Back-office (Q3)** | Web Vitals (`apps/web` `/merchant`, `/admin`) | **`LCP < 2.0 s`**, **`INP < 150 ms`**, **`CLS < 0.05`**, **`< 250 Ko`** gzip | Lighthouse CI |
| **Service IA (B8)** | Latence, coût & repli indisponibilité | Timeout **`3 s`** ; coût plafonné (prompt compact < 400 tokens, cache par `scoringId`) ; repli non bloquant affichant `featureScores`/`reasonCodes` bruts | Logs IA + tests d'erreur mockée |
