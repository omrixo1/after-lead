/**
 * Props for in-app search fields. Stops the browser from autofilling the login
 * email into sidebar / list search (Password Manager heuristic on unnamed text inputs).
 */
export const APP_SEARCH_INPUT_PROPS = {
  type: 'search',
  name: 'app-search',
  autoComplete: 'off',
} as const
