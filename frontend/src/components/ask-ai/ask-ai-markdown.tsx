import { useNavigate } from 'react-router-dom'

import type { AiEntity } from '@/lib/ask-ai-api'
import { cn } from '@/lib/utils'

/** Rendu markdown léger + chips [[type:id:label]]. */
export function AskAiMarkdown({
  content,
  entities,
  className,
}: {
  content: string
  entities?: AiEntity[] | null
  className?: string
}) {
  const navigate = useNavigate()
  const parts = splitContent(content)

  const openEntity = (e: AiEntity) => {
    if (e.type === 'order' || e.type === 'customer') {
      navigate(`/app/orders?order=${encodeURIComponent(e.id)}`)
    } else if (e.type === 'product') {
      navigate(`/app/products/${encodeURIComponent(e.id)}`)
    } else if (e.type === 'carrier') {
      navigate('/app/settings/integrations')
    }
  }

  return (
    <div className={cn('space-y-2 text-[13px] leading-5 text-neutral-800 dark:text-neutral-100', className)}>
      {parts.map((part, i) => {
        if (part.kind === 'entity') {
          const ent =
            entities?.find((e) => e.type === part.type && e.id === part.id) ??
            ({
              type: part.type,
              id: part.id,
              label: part.label,
            } as AiEntity)
          return (
            <button
              key={`e-${i}`}
              type="button"
              onClick={() => openEntity(ent)}
              className="mx-0.5 inline-flex items-center rounded-md border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 text-[12px] font-medium text-neutral-800 hover:bg-neutral-100 dark:border-white/10 dark:bg-white/5 dark:text-neutral-100 dark:hover:bg-white/10"
            >
              {part.label}
            </button>
          )
        }
        if (part.kind === 'table') {
          return (
            <div key={`t-${i}`} className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-white/10">
              <table className="w-full text-left text-[12px]">
                <tbody>
                  {part.rows.map((row, ri) => (
                    <tr
                      key={ri}
                      className={cn(
                        ri === 0 && 'bg-neutral-50 font-medium dark:bg-white/5',
                        'border-b border-neutral-100 last:border-0 dark:border-white/5',
                      )}
                    >
                      {row.map((cell, ci) => (
                        <td key={ci} className="px-2 py-1.5">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
        return (
          <p key={`p-${i}`} className="whitespace-pre-wrap">
            {formatInline(part.text, (path) => navigate(path))}
          </p>
        )
      })}
      {entities && entities.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {entities.map((e) => (
            <button
              key={`${e.type}-${e.id}`}
              type="button"
              onClick={() => openEntity(e)}
              className="inline-flex items-center rounded-full border border-neutral-200 px-2 py-0.5 text-[11px] text-neutral-600 hover:bg-neutral-50 dark:border-white/10 dark:text-neutral-300 dark:hover:bg-white/5"
            >
              {e.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function formatInline(
  text: string,
  onNavigate?: (path: string) => void,
) {
  const bits = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g)
  return bits.map((b, i) => {
    if (b.startsWith('**') && b.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold">
          {b.slice(2, -2)}
        </strong>
      )
    }
    if (b.startsWith('`') && b.endsWith('`')) {
      return (
        <code
          key={i}
          className="rounded bg-neutral-100 px-1 py-0.5 text-[11px] dark:bg-white/10"
        >
          {b.slice(1, -1)}
        </code>
      )
    }
    const link = b.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
    if (link) {
      const [, label, href] = link
      if (href.startsWith('/app')) {
        return (
          <button
            key={i}
            type="button"
            onClick={() => onNavigate?.(href)}
            className="mx-0.5 inline-flex items-center rounded-md border border-[color-mix(in_srgb,var(--brand-orange)_35%,var(--ask-ai-border,#e4e4e7))] bg-[color-mix(in_srgb,var(--brand-orange)_8%,transparent)] px-2 py-0.5 text-[12px] font-medium text-[var(--ask-ai-fg,#171717)] hover:bg-[color-mix(in_srgb,var(--brand-orange)_14%,transparent)]"
          >
            {label}
          </button>
        )
      }
      return (
        <a key={i} href={href} className="underline underline-offset-2">
          {label}
        </a>
      )
    }
    return <span key={i}>{b}</span>
  })
}

type Part =
  | { kind: 'text'; text: string }
  | { kind: 'entity'; type: AiEntity['type']; id: string; label: string }
  | { kind: 'table'; rows: string[][] }

function splitContent(content: string): Part[] {
  const parts: Part[] = []
  const blocks = content.split(/\n\n+/)
  for (const block of blocks) {
    const lines = block.split('\n')
    if (lines.length >= 2 && lines.every((l) => l.includes('|'))) {
      const rows = lines
        .filter((l) => !/^\s*\|?\s*-+/.test(l))
        .map((l) =>
          l
            .split('|')
            .map((c) => c.trim())
            .filter(Boolean),
        )
        .filter((r) => r.length)
      if (rows.length) {
        parts.push({ kind: 'table', rows })
        continue
      }
    }
    const re = /\[\[(order|product|customer|carrier|agent|help):([^:\]]+):([^\]]+)\]\]/g
    let last = 0
    let m: RegExpExecArray | null
    const text = block
    while ((m = re.exec(text))) {
      if (m.index > last) {
        parts.push({ kind: 'text', text: text.slice(last, m.index) })
      }
      parts.push({
        kind: 'entity',
        type: m[1] as AiEntity['type'],
        id: m[2],
        label: m[3],
      })
      last = m.index + m[0].length
    }
    if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) })
  }
  return parts.length ? parts : [{ kind: 'text', text: content }]
}
