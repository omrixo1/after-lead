# Analytique tab timings (vea · localhost · preset=30d)

Measured in Chromium via tab click → first non-busy tabpanel with digits.

## Warm (after prefetch / cache)

| Tab | UI ms |
| --- | ---: |
| Vue d’ensemble | 35 |
| Commandes | 16 |
| Confirmations | 14 |
| Agents | 13 |
| Équipes | 18 |
| Présence | 17 |
| Entrepôt | 13 |
| Préparation | 2760 |
| Livraison | 18 |
| Produits | 13 |

Report tabs (incl. Livraison) paint from React Query cache after workspace prefetch.

Préparation still hits WMS prep analytics on first visit (not in the report prefetch list).

## Frames

See `frames/` — cold skeleton (header + tabs + 3×2 MetricCards + 2 charts + table) and Livraison tab after switch.
