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
      'no-restricted-syntax': [
        'warn',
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
      ],
    },
  },
  {
    files: ['src/components/ui/**/*.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
])
