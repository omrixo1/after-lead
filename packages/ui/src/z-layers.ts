/**
 * Stacking scale for portaled layers. A modal opened from a drawer always sits above it, and menus / selects /
 * popovers / tooltips sit above both, whatever order they were mounted in. Page chrome stays below 50.
 */
export const Z_LAYER = {
  drawer: 'z-50',
  modal: 'z-[60]',
  floating: 'z-[70]',
  toast: 'z-[200]',
} as const
