import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

const ERP_STYLING_GUARD_MSG =
  'Avoid arbitrary hex in Tailwind classes (text-[#…], bg-[#…], border-[#…]). ' +
  'Use ERP tokens: text-erp-strong, text-erp-muted, border-erp-subtle, bg-erp-surface-segmented. ' +
  'See merchant-app/CONTRIBUTING.md.'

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

const ERP_NATIVE_DIALOG_MSG =
  'Native confirm / prompt / alert are forbidden. Use ConfirmDialog, PromptDialog, useConfirm, usePrompt or useAlert from @afterlead/ui.'

const BUTTON_GUARD_SELECTOR = {
  selector: 'JSXOpeningElement[name.name="button"]',
  message: ERP_BUTTON_GUARD_MSG,
}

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

/**
 * Cliquet design system : fichiers pas encore migrés (hex arbitraires).
 * Ils restent en `warn` (bloc général) ; tout le reste est en `error`,
 * bouton universel inclus. Retirer un fichier dès sa migration — ne
 * jamais en ajouter. Inventaire : docs/UI_AUDIT.md.
 */
const GUARD_LEGACY_FILES = [
  'src/components/ErrorBoundary.tsx',
  'src/components/RouteErrorFallback.tsx',
  'src/components/auth/login-legal-modal.tsx',
  'src/components/layout/language-menu.tsx',
  'src/components/layout/shell-frame.tsx',
  'src/components/layout/shell-topbar.tsx',
  'src/components/layout/theme-toggle.tsx',
  'src/components/layout/user-menu.tsx',
  'src/components/platform/platform-skeletons.tsx',
  'src/pages/AdminShell.tsx',
  'src/pages/LoginPage.tsx',
  'src/pages/apps/AppsCatalogPage.tsx',
  'src/pages/apps/AppsDetailPage.tsx',
  'src/pages/auth/GoogleCallbackPage.tsx',
  'src/pages/auth/NoWorkspacePage.tsx',
  'src/pages/platform/PlatformCompanyPage.tsx',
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
    },
    rules: {
      'no-restricted-imports': RAW_PRIMITIVES_GUARD,
      'no-restricted-syntax': ['warn', ...HEX_GUARD_SELECTORS, BUTTON_GUARD_SELECTOR],
      'no-restricted-globals': [
        'error',
        { name: 'confirm', message: ERP_NATIVE_DIALOG_MSG },
        { name: 'prompt', message: ERP_NATIVE_DIALOG_MSG },
        { name: 'alert', message: ERP_NATIVE_DIALOG_MSG },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'confirm', message: ERP_NATIVE_DIALOG_MSG },
        { object: 'window', property: 'prompt', message: ERP_NATIVE_DIALOG_MSG },
        { object: 'window', property: 'alert', message: ERP_NATIVE_DIALOG_MSG },
      ],
    },
  },
  {
    // Design system en erreur (hex + bouton universel), hors dette listée.
    files: ['src/**/*.{ts,tsx}'],
    ignores: [...GUARD_LEGACY_FILES, 'src/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', ...HEX_GUARD_SELECTORS, BUTTON_GUARD_SELECTOR],
    },
  },
  {
    files: ['src/components/ui/**/*.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
])
