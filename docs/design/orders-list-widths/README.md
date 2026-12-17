# Orders list column width budget

- **Articles** never below 220 px (flex min; table scrolls instead of crushing).
- **Client** min 170 px: name truncates (ellipsis + tooltip); phone under name is nowrap, always complete (`98 765 432`), 12 px grey, tabular-nums.
- **Date** 115 px: `7 déc. 22:58` (no « à »).
- **Alertes** 128 px: `Réimprimée ×3` fits without overflowing into row actions.
- **≤1600**: Tél. nests under Client; no separate phone column.
- **<1280**: Gouvernorat leaves the table (row drawer); phone stays under Client.
- **1280–1600**: Gouvernorat stays at max 110 px with ellipsis.
- Order-number hover card footer: `#1066` (with `#`).

Screenshots: `orders-list-1280.png`, `orders-list-1440.png`, `orders-list-1920.png`.
