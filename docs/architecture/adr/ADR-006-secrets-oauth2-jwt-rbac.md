# ADR-006 : Gestion des Secrets, Authentification OAuth2 / JWT et Isolation RBAC / ABAC

- **Statut :** Accepté
- **Date :** 2026-12-21 *(mis à jour le 2026-12-29)*

## Contexte
La plateforme doit séparer l'authentification machine-à-machine des marchands de celle des utilisateurs des back-offices, interdire tout mot de passe ou secret en clair, signer les JWT de courte durée et isoler strictement les vendeurs tiers (Angle B).

## Options Évaluées
1. **HashiCorp Vault / KMS cloud** : standard entreprise, mais alourdit fortement le déploiement local Docker Compose en une commande et peut entraîner des coûts/dépendances externes.
   **Choix retenu :** variables d'environnement validées au démarrage (Zod `>= 32` caractères, `apps/api/src/config.ts`) + chiffrement applicatif **AES-256-GCM** pour les secrets nécessitant d'être relus (ex. `webhook_secret_enc` pour signer les webhooks sortants).
2. **JWT `RS256` (paire asymétrique) vs `HS256` (secret symétrique)** :
   `RS256` est utile lorsque de nombreux microservices tiers vérifient les jetons sans partager de clé. Ici, **seule `apps/api`** émet et vérifie les JWT : **`HS256`** avec secret haute entropie (`>= 32` car.) et double clé distincte (`JWT_SECRET` vs `CHECKOUT_TOKEN_SECRET`) offre une sécurité équivalente avec une simplicité opérationnelle maximale et rotation documentée.
3. **`scrypt` vs `argon2id` pour les mots de passe et `APP_SECRET`** :
   Retenir **`argon2id`** (standard OWASP moderne, résistant GPU/ASIC) avec affichage unique de `APP_SECRET` à la création/régénération et invalidation immédiate de l'ancien hash (`app_secret_rotated_at`).

## Décision
- **Double flux JWT distinct :**
  - API publique marchands : `POST /oauth/token` (`client_credentials`, supporte `application/x-www-form-urlencoded` et `application/json`) → JWT `HS256`, `aud: "byte-public-api"`, TTL `15 min`.
  - Back-offices : authentification utilisateur distincte → JWT `HS256` (ou cookie `HttpOnly; SameSite=Strict`), `aud: "byte-backoffice"`.
- **4 rôles RBAC explicites :** `PLATFORM_ADMIN`, `MERCHANT_OWNER`, `MERCHANT_DEV_ANALYST`, `MARKETPLACE_SELLER` (aucune confusion entre vendeurs et analystes).
- **Isolation ABAC Angle B :** tout jeton `MARKETPLACE_SELLER` porte le claim `sellerId` obligatoire ; le middleware impose `sellerId === jwt.sellerId` sur PostgreSQL, MongoDB et SSE.
- **Secrets internes Dev ↔ Data :** `Authorization: Bearer <INTERNAL_SERVICE_TOKEN>`, `PSEUDONYM_PEPPER` et `CARD_FINGERPRINT_SECRET` stockés hors dépôt/base, rotation planifiée sur 13 mois.

## Conséquences
- **Positives :** aucun secret en clair en base ou dans Git, révocation immédiate des `APP_SECRET`, compromission back-office isolée de l'API publique, isolation vendeur testable automatiquement.
- **Négatives :** en cas de rotation de `JWT_SECRET` ou `WEBHOOK_ENCRYPTION_KEY`, une fenêtre de double clé temporaire est nécessaire pour éviter de couper les sessions en vol.
