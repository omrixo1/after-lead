/**
 * Focused guardrails only — used by husky/lint-staged and CI `lint:guardrails`.
 * Does NOT load the full app eslint configs (hex/i18n/button debt stays out of scope).
 */
import tsPlugin from '@typescript-eslint/eslint-plugin'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

const NATIVE_DATE_INPUT_MSG =
  'Native <input type="date"> is forbidden. Use DatePicker from @/components/ui/date-picker (@afterlead/ui).'

const NATIVE_DIALOG_MSG =
  'Native confirm / prompt / alert are forbidden. Use ConfirmDialog, PromptDialog, useConfirm, usePrompt or useAlert from @afterlead/ui.'

export default [
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      react,
      'react-hooks': reactHooks,
      // Registered so existing `eslint-disable @typescript-eslint/…` directives
      // do not fail with « Definition for rule … was not found ».
      '@typescript-eslint': tsPlugin,
    },
    settings: {
      react: { version: 'detect' },
    },
    linterOptions: {
      reportUnusedDisableDirectives: 'off',
    },
    rules: {
      'react/jsx-no-comment-textnodes': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'JSXOpeningElement[name.name="input"] > JSXAttribute[name.name="type"][value.value="date"]',
          message: NATIVE_DATE_INPUT_MSG,
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'confirm', message: NATIVE_DIALOG_MSG },
        { name: 'prompt', message: NATIVE_DIALOG_MSG },
        { name: 'alert', message: NATIVE_DIALOG_MSG },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'confirm', message: NATIVE_DIALOG_MSG },
        { object: 'window', property: 'prompt', message: NATIVE_DIALOG_MSG },
        { object: 'window', property: 'alert', message: NATIVE_DIALOG_MSG },
      ],
    },
  },
]
