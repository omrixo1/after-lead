import type { CSSProperties } from 'react'

export const IDEA_DUMP_COMPOSE_EXIT_MS = 240

export function ideaDumpStaggerStyle(index: number, stepMs = 42): CSSProperties {
  return { ['--idea-stagger-delay' as string]: `${Math.min(index, 14) * stepMs}ms` }
}
