# UI Audit — Premium polish (shared tokens)

Source of truth: `packages/ui` (`theme/tokens.ts`, `tokens.css`, DataTable cells, StatusPill, Surface).

Screenshots (local, gitignored `docs/screenshots/*.png`): `*-before-light|dark.png` / `*-after-light|dark.png`.

## Batch 1 — Commandes ✅ (2026-10-29)

| Screen | Tokens / shared | Light+dark | Notes |
|--------|-----------------|------------|-------|
| Liste des commandes | ✅ EntityCell, PhoneCell, LocationCell, ProductStack, StatusPill, PageShell, SurfaceCard | ✅ after | Specs baseline |
| Confirmation (file) | ✅ page surface | ⏳ | Soft chrome; deeper cell migrate next |
| Supervision | ✅ page + table cards + header tracking | ⏳ | |
| Retour | ✅ page surface | ⏳ | |
| Manifestes | ✅ page + card lift | ⏳ | |
| Lots (+ drawer) | ✅ page + title 22 + controls 40/10 + table card | ⏳ | Drawer polish follows |

## Batch 2 — Produits ⬜

Catalogue, Inventaire, Fournisseurs, Bons de commande, Réceptions, Sync stock, Catégories, Emplacements, Sync catalogue, Mouvements.

## Batch 3 — Analytique / Finance ⬜

All reports + Finance pages + POS + Accueil + Assistant IA.

## Batch 4 — Réglages ⬜

Every settings page + Journal d’activité + Auth (login/signup).

## Batch 5 — Admin console (3004) ⬜

Tableau de bord, Marchands, Demandes, Intégrations, Monitoring, IA, Admins, Journal d’audit, Signalements.

## Rules

- Prefer `typo` / `surface` / `control` / `StatusPill` / DataTable cells from `@afterlead/ui`.
- Soft lint: `node scripts/check-ui-tokens.mjs` (warns on hex / ad-hoc px outside `packages/ui`).
- Every list: skeleton, empty, error+retry, pagination.
