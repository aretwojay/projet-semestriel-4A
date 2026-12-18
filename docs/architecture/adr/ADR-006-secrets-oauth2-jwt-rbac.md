# ADR-006 : Gestion des Secrets, Authentification OAuth2 `client_credentials` / JWT et Isolation RBAC/ABAC

- **Statut :** Accepté
- **Date :** 2026-11-24

## Contexte
La plateforme doit séparer l'authentification API des marchands de celle des utilisateurs back-office, ne jamais stocker de secret ou mot de passe en clair, et garantir l'isolation stricte des vendeurs tiers (Angle B).

## Décision
1. **Zéro secret en clair :** Les `APP_SECRET` générés ne sont affichés qu'une fois à la création/régénération et stockés sous forme de hash salé (`scrypt`/`argon2id`). Les secrets de signature webhook par marchand sont chiffrés au repos (AES-256-GCM via clé maître d'environnement).
2. **Double flux JWT distinct :**
   - API marchands : OAuth2 `client_credentials` (`POST /oauth/token`) délivrant un JWT `aud: "byte-public-api"` valable `15 min`.
   - Back-offices : Connexion utilisateur distincte (`aud: "byte-backoffice"`) avec 4 rôles (`PLATFORM_ADMIN`, `MERCHANT_OWNER`, `MERCHANT_DEV_ANALYST`, `MARKETPLACE_SELLER`).
3. **Isolation Vendeur ABAC :** Tout jeton `MARKETPLACE_SELLER` porte un claim obligatoire `sellerId` ; le middleware d'autorisation impose `query.sellerId === jwt.sellerId` sur PostgreSQL, MongoDB et SSE.

## Conséquences
- **Positives :** Compromission d'un secret back-office sans impact direct sur les tokens machine-à-machine et inversement ; isolation vendeur vérifiable par tests automatisés.
- **Négatives :** Nécessite une gestion propre de l'horloge et du renouvellement de token côté `@byte/sdk`.
