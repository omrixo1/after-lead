# Print pipeline — test matrix

Automated (Vitest) covers document structure: 1/10/100 labels, lot continuation pages, picking, manifest, empty guard, auto-print script.

## Manual / Playwright headed

| Browser | 1 label | 10 | 100 | Lot + suite | Picking A4 | Manifest A4 |
|---------|---------|----|-----|-------------|------------|-------------|
| Chrome  |         |    |     |             |            |             |
| Edge    |         |    |     |             |            |             |
| Safari  |         |    |     |             |            |             |
| Firefox |         |    |     |             |            |             |

Checks:
- [ ] No blank first page
- [ ] `@page` size matches (100×150 vs A4)
- [ ] Toast « Impression lancée — N … »
- [ ] `labelPrintedAt` / `printCount` only after dialog closes (afterprint)
- [ ] Safari iframe block → « Ouvrir l’aperçu » works
- [ ] Mode PDF (Réglages → Livraison) downloads Playwright PDF
- [ ] Batches > 200 show « Impression k/n » + Suivant
