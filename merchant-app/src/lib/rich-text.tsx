import { Fragment, type ReactNode } from 'react'

/** Renders a translated template, replacing `{slot}` placeholders with React nodes (links, bold text). */
export function renderTemplate(template: string, slots: Record<string, ReactNode>): ReactNode {
  return template.split(/(\{\w+\})/).map((part, i) => {
    const slot = /^\{(\w+)\}$/.exec(part)?.[1]
    if (slot && slot in slots) return <Fragment key={i}>{slots[slot]}</Fragment>
    return part ? <Fragment key={i}>{part}</Fragment> : null
  })
}
