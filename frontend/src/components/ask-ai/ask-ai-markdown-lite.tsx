import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

function renderInline(text: string, keyPrefix: string) {
  const parts: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g
  let last = 0
  let m: RegExpExecArray | null
  let i = 0
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      parts.push(<span key={`${keyPrefix}-t-${i++}`}>{text.slice(last, m.index)}</span>)
    }
    const token = m[0]
    if (token.startsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-b-${i++}`} className="font-semibold text-inherit">
          {token.slice(2, -2)}
        </strong>,
      )
    } else {
      parts.push(
        <code
          key={`${keyPrefix}-c-${i++}`}
          className="rounded-md bg-[var(--ask-ai-code-inline)] px-1.5 py-0.5 font-mono text-[0.9em]"
        >
          {token.slice(1, -1)}
        </code>,
      )
    }
    last = m.index + token.length
  }
  if (last < text.length) {
    parts.push(<span key={`${keyPrefix}-t-${i++}`}>{text.slice(last)}</span>)
  }
  return parts
}

type Block =
  | { type: 'p'; lines: string[] }
  | { type: 'ul'; items: string[] }
  | { type: 'code'; content: string }

function parseBlocks(source: string): Block[] {
  const lines = source.split('\n')
  const blocks: Block[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    if (line.trim().startsWith('```')) {
      const buf: string[] = []
      i += 1
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        buf.push(lines[i])
        i += 1
      }
      if (i < lines.length) i += 1
      blocks.push({ type: 'code', content: buf.join('\n') })
      continue
    }

    if (/^[-*]\s+/.test(line.trim())) {
      const items: string[] = []
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''))
        i += 1
      }
      blocks.push({ type: 'ul', items })
      continue
    }

    if (!line.trim()) {
      i += 1
      continue
    }

    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !lines[i].trim().startsWith('```')) {
      if (/^[-*]\s+/.test(lines[i].trim())) break
      para.push(lines[i])
      i += 1
    }
    blocks.push({ type: 'p', lines: para })
  }

  return blocks
}

export function AskAiMarkdownLite({
  content,
  className,
}: {
  content: string
  className?: string
}) {
  const blocks = parseBlocks(content)

  return (
    <div className={cn('ask-ai-prose space-y-3 text-[15px] leading-relaxed', className)}>
      {blocks.map((block, bi) => {
        if (block.type === 'code') {
          return (
            <pre
              key={`code-${bi}`}
              className="overflow-x-auto rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-surface)] px-4 py-3 font-mono text-[13px] text-[var(--ask-ai-text)]"
            >
              <code>{block.content}</code>
            </pre>
          )
        }
        if (block.type === 'ul') {
          return (
            <ul key={`ul-${bi}`} className="list-disc space-y-1.5 pl-5">
              {block.items.map((item, ii) => (
                <li key={`li-${bi}-${ii}`}>{renderInline(item, `ul-${bi}-${ii}`)}</li>
              ))}
            </ul>
          )
        }
        return (
          <p key={`p-${bi}`} className="whitespace-pre-wrap">
            {block.lines.map((line, li) => (
              <span key={`ln-${bi}-${li}`}>
                {li > 0 ? <br /> : null}
                {renderInline(line, `p-${bi}-${li}`)}
              </span>
            ))}
          </p>
        )
      })}
    </div>
  )
}
