import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'

/** Chip « Périmètre » + tooltip listant les scopes. */
export function AskAiScopeChip({ scopes }: { scopes: string[] }) {
  const { t } = useI18n()
  if (!scopes.length) return null
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="mt-2 inline-flex h-6 items-center rounded-full border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] px-2.5 text-[11px] font-medium text-[var(--ask-ai-muted)] transition hover:border-[color-mix(in_srgb,var(--brand-orange)_35%,var(--ask-ai-border))] hover:text-[var(--ask-ai-fg)]"
          >
            {t('assistant.scopeChip')}
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-[240px]">
          <p className="mb-1 text-[10px] font-medium uppercase tracking-wide opacity-70">
            {t('assistant.scopeChip')}
          </p>
          <ul className="space-y-0.5 text-[12px] leading-4">
            {scopes.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
