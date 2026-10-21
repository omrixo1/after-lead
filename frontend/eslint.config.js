import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

const ERP_STYLING_GUARD_MSG =
  'Avoid arbitrary hex in Tailwind classes (text-[#…], bg-[#…], border-[#…]). ' +
  'Use ERP tokens: text-erp-strong, text-erp-muted, border-erp-subtle, bg-erp-surface-segmented. ' +
  'See frontend/CONTRIBUTING.md.'

const ERP_I18N_GUARD_MSG =
  'Hardcoded user-facing string in a page: use t() from @/lib/i18n with a message key (fr/en/ar).'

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

const I18N_GUARD_SELECTORS = [
  {
    // Texte visible directement dans le JSX (ex. <p>Bonjour</p>).
    selector: 'JSXText[value=/[a-zà-öø-ÿ\\u0600-\\u06FF]/]',
    message: ERP_I18N_GUARD_MSG,
  },
  {
    // Attributs d’affichage en littéral (placeholder, title, aria-label, alt).
    selector:
      'JSXAttribute[name.name=/^(placeholder|title|aria-label|alt)$/] > Literal[value=/[a-zà-öø-ÿ\\u0600-\\u06FF]/]',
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
    },
    rules: {
      'no-restricted-syntax': ['warn', ...HEX_GUARD_SELECTORS],
    },
  },
  {
    // Pages : en plus du garde hex, aucun texte d’interface codé en dur —
    // tout passe par les clés i18n (fr/en/ar) de src/lib/i18n.ts.
    files: ['src/pages/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['warn', ...HEX_GUARD_SELECTORS, ...I18N_GUARD_SELECTORS],
    },
  },
  {
    files: ['src/components/ui/**/*.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
])
