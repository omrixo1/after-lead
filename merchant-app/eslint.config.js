import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

const ERP_STYLING_GUARD_MSG =
  'Avoid arbitrary hex in Tailwind classes (text-[#…], bg-[#…], border-[#…]). ' +
  'Use ERP tokens: text-erp-strong, text-erp-muted, border-erp-subtle, bg-erp-surface-segmented. ' +
  'See merchant-app/CONTRIBUTING.md.'

const ERP_I18N_GUARD_MSG =
  'Hardcoded user-facing string in a page: use t() from @/lib/i18n with a message key (fr/en/ar).'

const ERP_PX_GUARD_MSG =
  'Hardcoded px value in a component: read design tokens instead (spacing/radius/font vars, data-ui-density). See Réglages → Apparence token layer.'

const ERP_STORAGE_GUARD_MSG =
  'Use @/lib/storage (storageGet/storageSet/storageRemove) instead of touching localStorage/sessionStorage directly.'

const ERP_NATIVE_DIALOG_MSG =
  'Native confirm / prompt / alert are forbidden. Use ConfirmDialog, PromptDialog, useConfirm, usePrompt or useAlert from @afterlead/ui.'

const RAW_PRIMITIVES_GUARD = [
  'error',
  {
    patterns: [
      {
        group: ['radix-ui', '@radix-ui/*', '@headlessui/*', 'vaul', 'cmdk'],
        message:
          'Raw UI primitives are only allowed in packages/ui. Use @afterlead/ui (or the @/components/ui re-exports): Dialog, Sheet, Popover, DropdownMenu, Select, Tabs, Collapsible, Tooltip.',
      },
    ],
  },
]

const ERP_BUTTON_GUARD_MSG =
  'Raw <button> is forbidden: use the universal Button / IconButton from @/components/ui/button (@afterlead/ui). See docs/UI_AUDIT.md.'

const BUTTON_GUARD_SELECTOR = {
  selector: 'JSXOpeningElement[name.name="button"]',
  message: ERP_BUTTON_GUARD_MSG,
}

// Valeurs px arbitraires Tailwind (w-[13px], p-[7px]…) dans les composants
// partagés : avertissement (les pages ont déjà le garde hex en erreur).
const PX_GUARD_SELECTORS = [
  {
    selector:
      'JSXAttribute[name.name="className"] > Literal[value=/\\[[\\d.]+px\\]/]',
    message: ERP_PX_GUARD_MSG,
  },
  {
    selector:
      'JSXAttribute[name.name="className"] TemplateLiteral > TemplateElement[value.raw=/\\[[\\d.]+px\\]/]',
    message: ERP_PX_GUARD_MSG,
  },
]

const HEX_GUARD_SELECTORS = [
  {
      selector:
      'JSXAttribute[name.name="className"] > Literal[value=/\\[#[0-9a-fA-F]{3,8}\\]/]',
    message: ERP_STYLING_GUARD_MSG,
  },
  {
      selector:
      'JSXAttribute[name.name="className"] TemplateLiteral > TemplateElement[value.raw=/\\[#[0-9a-fA-F]{3,8}\\]/]',
    message: ERP_STYLING_GUARD_MSG,
  },
  {
      selector:
      'CallExpression[callee.name="cn"] > Literal[value=/\\[#[0-9a-fA-F]{3,8}\\]/]',
    message: ERP_STYLING_GUARD_MSG,
  },
  {
      selector:
      'CallExpression[callee.name="cn"] > TemplateLiteral > TemplateElement[value.raw=/\\[#[0-9a-fA-F]{3,8}\\]/]',
    message: ERP_STYLING_GUARD_MSG,
  },
  {
      selector:
      'CallExpression[callee.name="cva"] > Literal[value=/\\[#[0-9a-fA-F]{3,8}\\]/]',
    message: ERP_STYLING_GUARD_MSG,
  },
  {
      selector:
      'CallExpression[callee.name="cva"] > TemplateLiteral > TemplateElement[value.raw=/\\[#[0-9a-fA-F]{3,8}\\]/]',
    message: ERP_STYLING_GUARD_MSG,
  },
]

// Allowlist technique : les jetons sans espace (snake_case, kebab, points)
// ne sont pas des libellés — ex. placeholder="on_hold", "round_robin".
const TECHNICAL_TOKEN = String.raw`/^\s*[a-z0-9]+(?:[_.-][a-z0-9]+)*\s*$/`

/**
 * Cliquet i18n : la règle est en `error` partout, sauf pour ces fichiers
 * pas encore migrés vers les clés i18n (ils restent en `warn`).
 * Retirer un fichier de la liste dès qu’il est migré — ne jamais en ajouter.
 */
const I18N_LEGACY_FILES = [
  'src/pages/LoginPage.tsx',
  'src/pages/UseAdminPortalPage.tsx',
  'src/pages/apps/AppsCatalogPage.tsx',
  'src/pages/apps/AppsDetailPage.tsx',
  'src/pages/apps/CarrierStageMappingSection.tsx',
  'src/pages/apps/FulfillmentAppPage.tsx',
  'src/pages/apps/ShopifyMerchantFlow.tsx',
  'src/pages/apps/WooCommerceMerchantFlow.tsx',
  'src/pages/auth/GoogleCallbackPage.tsx',
  'src/pages/auth/NoWorkspacePage.tsx',
  'src/pages/courier/CourierManifestPage.tsx',
  'src/pages/invite/AcceptTeamInvitePage.tsx',
  'src/pages/orders/ChangeWarehouseDialog.tsx',
  'src/pages/orders/ConfirmationQueuePage.tsx',
  'src/pages/orders/ConfirmationSupervisorPage.tsx',
  'src/pages/orders/ManifestsPage.tsx',
  'src/pages/orders/OrderDrawer.tsx',
  'src/pages/orders/OrderStatusPill.tsx',
  'src/pages/orders/OrdersRichPage.tsx',
  'src/pages/orders/ReturnsPage.tsx',
  'src/pages/orders/confirmation-priority-criteria.tsx',
  'src/pages/products/AvailableInlineEdit.tsx',
  'src/pages/products/InventoryPage.tsx',
  'src/pages/products/MovementsPage.tsx',
  'src/pages/products/ProductDetailPage.tsx',
  'src/pages/products/ProductsPage.tsx',
  'src/pages/products/StockActionsDialogs.tsx',
  'src/pages/products/UnmappedProductsPage.tsx',
  'src/pages/products/WarehouseStockChevron.tsx',
  'src/pages/scan/ScanRedirectPage.tsx',
  'src/pages/settings/ChannelsGroupLayout.tsx',
  'src/pages/settings/SettingsBoutiquesPage.tsx',
  'src/pages/settings/SettingsChannelConnectionPage.tsx',
  'src/pages/settings/SettingsCompanyPage.tsx',
  'src/pages/settings/SettingsConfirmationPage.tsx',
  'src/pages/settings/SettingsProfilePage.tsx',
  'src/pages/settings/SettingsSalesChannelsPage.tsx',
  'src/pages/settings/SettingsShippingPage.tsx',
  'src/pages/settings/settings-page-skeleton.tsx',
]

/**
 * Cliquet design system : composants pas encore migrés (boutons bruts ou
 * hex/px arbitraires). Ils restent en `warn` (bloc général) ; tout nouveau
 * composant est en `error`. Retirer un fichier dès sa migration — ne
 * jamais en ajouter. Inventaire : docs/UI_AUDIT.md.
 */
const COMPONENT_GUARD_LEGACY_FILES = [
  'src/components/ErrorBoundary.tsx',
  'src/components/RouteErrorFallback.tsx',
  'src/components/auth/legal-doc-ui.tsx',
  'src/components/auth/login-legal-modal.tsx',
  'src/components/layout/AppShell.tsx',
  'src/components/layout/language-menu.tsx',
  'src/components/layout/shell-frame.tsx',
  'src/components/layout/shell-topbar.tsx',
  'src/components/layout/sidebar-search.tsx',
  'src/components/layout/theme-toggle.tsx',
  'src/components/layout/user-menu.tsx',
  'src/components/platform/platform-skeletons.tsx',
  'src/components/scan/ContextScanBar.tsx',
  'src/components/scan/GlobalScanner.tsx',
  'src/components/scan/QrCameraPane.tsx',
  'src/components/scan/ScanBatchModal.tsx',
  'src/components/scan/ScanModalErrorBoundary.tsx',
  'src/components/ui/tooltip.tsx',
]

const I18N_GUARD_SELECTORS = [
  {
    // Texte visible directement dans le JSX (ex. <p>Bonjour</p>).
    selector: `JSXText[value=/[a-zà-öø-ÿ\u0600-\u06FF]/]:not([value=${TECHNICAL_TOKEN}])`,
    message: ERP_I18N_GUARD_MSG,
  },
  {
    // Attributs d’affichage en littéral (placeholder, title, aria-label, alt).
    selector: `JSXAttribute[name.name=/^(placeholder|title|aria-label|alt)$/] > Literal[value=/[a-zà-öø-ÿ\u0600-\u06FF]/]:not([value=${TECHNICAL_TOKEN}])`,
    message: ERP_I18N_GUARD_MSG,
  },
]

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      react,
    },
    settings: {
      react: { version: 'detect' },
    },
    rules: {
      // Must stay error: conditional hooks crash at runtime (« Rendered more hooks… »).
      'react-hooks/rules-of-hooks': 'error',
      // `// comment` after `>` becomes visible JSX text — force `{/* */}`.
      'react/jsx-no-comment-textnodes': 'error',
      'no-restricted-imports': RAW_PRIMITIVES_GUARD,
      'no-restricted-syntax': [
        'warn',
        ...HEX_GUARD_SELECTORS,
        ...PX_GUARD_SELECTORS,
        BUTTON_GUARD_SELECTOR,
      ],
    },
  },
  {
    // Pages : en plus du garde hex, aucun texte d’interface codé en dur —
    // tout passe par les clés i18n (fr/en/ar) de src/lib/i18n.ts.
    files: ['src/pages/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...HEX_GUARD_SELECTORS,
        ...I18N_GUARD_SELECTORS,
        BUTTON_GUARD_SELECTOR,
      ],
    },
  },
  {
    // Fichiers legacy non migrés : warn temporaire (voir I18N_LEGACY_FILES).
    files: I18N_LEGACY_FILES,
    rules: {
      'no-restricted-syntax': [
        'warn',
        ...HEX_GUARD_SELECTORS,
        ...I18N_GUARD_SELECTORS,
        BUTTON_GUARD_SELECTOR,
      ],
    },
  },
  {
    // Composants partagés : mêmes gardes en erreur (bouton universel inclus),
    // sauf la dette listée ci-dessous (warn via le bloc général).
    files: ['src/components/**/*.{ts,tsx}'],
    ignores: COMPONENT_GUARD_LEGACY_FILES,
    rules: {
      'no-restricted-syntax': [
        'error',
        ...HEX_GUARD_SELECTORS,
        ...PX_GUARD_SELECTORS,
        BUTTON_GUARD_SELECTOR,
      ],
    },
  },
  {
    files: ['src/components/ui/**/*.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/lib/storage.ts', 'src/lib/storage-registry.ts', '**/*.test.ts', '**/*.test.tsx'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'localStorage', message: ERP_STORAGE_GUARD_MSG },
        { name: 'sessionStorage', message: ERP_STORAGE_GUARD_MSG },
        { name: 'confirm', message: ERP_NATIVE_DIALOG_MSG },
        { name: 'prompt', message: ERP_NATIVE_DIALOG_MSG },
        { name: 'alert', message: ERP_NATIVE_DIALOG_MSG },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'localStorage', message: ERP_STORAGE_GUARD_MSG },
        { object: 'window', property: 'sessionStorage', message: ERP_STORAGE_GUARD_MSG },
        { object: 'window', property: 'confirm', message: ERP_NATIVE_DIALOG_MSG },
        { object: 'window', property: 'prompt', message: ERP_NATIVE_DIALOG_MSG },
        { object: 'window', property: 'alert', message: ERP_NATIVE_DIALOG_MSG },
      ],
    },
  },
])
