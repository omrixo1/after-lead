# Contributing — Admin dashboard (`admin-dashboard/`)

## Styling (ERP design system)

The app uses **Tailwind CSS v4**, **shadcn/ui** primitives in `src/components/ui/`, and **CSS variables** in `src/index.css`. See also [FRONTEND_STYLE_AUDIT.md](../FRONTEND_STYLE_AUDIT.md) at the repo root.

### Required patterns (new code)

| Concern | Use |
|---------|-----|
| Text — primary data/toolbar | `text-erp-strong` |
| Text — secondary / labels | `text-erp-muted` |
| Borders — subtle dividers | `border-erp-subtle` |
| Segmented control background | `bg-erp-surface-segmented` |
| Dense table captions | `text-erp-xs` (11px), `text-erp-caption` (12px) |
| Brand / theme colors | `text-foreground`, `text-muted-foreground`, `bg-primary`, `border-border`, `var(--brand-*)` |
| Buttons | `@/components/ui/button` — `<Button variant="…" size="…">` |
| Modals / dialogs | `@/components/ui/dialog` when available; until migration, prefer shared patterns over raw `radix-ui` |
| Class merging | `cn()` from `@/lib/utils` |
| Shared shell / cards | Prefer `@/lib/academy-ui` exports (`academyCard`, `academyShell`, …) over one-off copies |

Semantic ERP tokens are defined in `src/index.css` (`--erp-text-strong`, etc.) and exposed to Tailwind as `text-erp-strong`, `text-erp-muted`, `border-erp-subtle`, `bg-erp-surface-segmented`, `text-erp-xs`, `text-erp-caption`. They match legacy light hex in light mode and `foreground` / `muted-foreground` / `border` in dark mode.

### Forbidden patterns (new code)

Do **not** add arbitrary hex in Tailwind class strings:

```tsx
// Bad — ESLint warns (no-restricted-syntax)
className="text-[#1F2937] bg-[#FAFAFA] border-[#E5E7EB]"
className={cn('hover:bg-[#1F2937]/10')}
```

```tsx
// Good
className="text-erp-strong border-erp-subtle bg-erp-surface-segmented"
className="text-foreground text-muted-foreground border-border"
```

Also avoid:

- Raw `<button>` when `@/components/ui/button` fits (use `variant="ghost" | "outline" | "default"`).
- New hardcoded palette parallel to shadcn tokens without adding a CSS variable first.
- Inline `style={{ color: '#…' }}` for static colors (dynamic layout/chart values are fine).

**Note:** ~1,100 legacy arbitrary hex classes remain (juin 2026, down from ~1,600 at Phase 0); ESLint reports **warnings** only so existing code keeps building. Do not copy those patterns in new files. Progress: [FRONTEND_STYLE_AUDIT.md](../FRONTEND_STYLE_AUDIT.md).

### Linting

```bash
cd admin-dashboard && npm run lint
```

Warnings for `text-[#`, `bg-[#`, `border-[#` in `className`, `cn()`, or `cva()` strings indicate a guardrail hit — switch to ERP or theme tokens.

### Migration phases

Styling cleanup is phased in [FRONTEND_STYLE_AUDIT.md §7](../FRONTEND_STYLE_AUDIT.md#7-plan-de-migration-phases-sans-régression-visuelle). Phase 0 (tokens + guardrails) does not change any page markup.
