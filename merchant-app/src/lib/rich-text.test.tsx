import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { renderTemplate } from '@/lib/rich-text'

describe('renderTemplate', () => {
  it('replaces slots with nodes and keeps surrounding text', () => {
    const html = renderToStaticMarkup(
      <p>{renderTemplate('I agree to the {terms} and {privacy}.', { terms: <a>terms</a>, privacy: <b>privacy</b> })}</p>,
    )
    expect(html).toBe('<p>I agree to the <a>terms</a> and <b>privacy</b>.</p>')
  })

  it('leaves unknown placeholders as text', () => {
    expect(renderToStaticMarkup(<p>{renderTemplate('Hi {name}', {})}</p>)).toBe('<p>Hi {name}</p>')
  })
})
