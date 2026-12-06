import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/**
 * Typography utilities of `typography.css` (`@utility text-*`). tailwind-merge does not know them, so it treated
 * `text-body-md` / `text-input` as a text COLOR and dropped them when a real color (`text-neutral-900`,
 * `text-content`…) came later in the same `cn()`. They are font sizes: they only conflict with other sizes.
 */
export const TYPOGRAPHY_UTILITIES = [
  "display-lg", "display-md", "display-sm",
  "heading-lg", "heading-md", "heading-sm",
  "page-title",
  "body-lg", "body-md", "body-sm", "body-xs",
  "details", "button", "label", "label-sm", "input", "badge", "th",
  "nav", "nav-sub", "nav-section",
  "kpi-label", "kpi-value", "chart-value", "delta", "period",
  "call-phone", "call-confirm", "call-action", "call-title", "call-meta", "call-key",
] as const

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: [...TYPOGRAPHY_UTILITIES] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
