import { composeSystemPrompt, type AiLocale } from './persona'

/** Instructions propres à l’assistant marchand (après la persona). */
export function assistantFeatureInstructions(): string {
  return [
    'Feature: merchant assistant (read-only).',
    'Use tools to fetch live tenant data. Never invent numbers or order statuses.',
    'Cite data with entity references like [[order:ID:LABEL]] [[product:ID:LABEL]] when you mention them.',
    'If data is missing, say so clearly.',
    'Never run or invent SQL. Never propose destructive actions in this phase (no cancel/relance/edit).',
    'Prefer concise answers with short markdown tables when helpful.',
  ].join('\n')
}

export function buildSystemPrompt(args: {
  locale: AiLocale
  firstName: string
  role: string
  pagePath?: string
}): string {
  const userContext = [
    `User first name: ${args.firstName}. Role: ${args.role}.`,
    args.pagePath ? `Current page path: ${args.pagePath}.` : '',
  ]
    .filter(Boolean)
    .join('\n')

  return composeSystemPrompt({
    locale: args.locale,
    featureInstructions: assistantFeatureInstructions(),
    userContext,
  })
}
