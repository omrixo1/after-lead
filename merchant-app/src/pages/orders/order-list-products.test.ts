import { describe, expect, it } from 'vitest'

import { productsFromLinesSummary } from './order-list-products'

const money = (amount: number) => `${amount.toFixed(3)} TND`

describe('productsFromLinesSummary', () => {
  it('shows no articles for a lead with an empty cart, even if the API sent Article', () => {
    expect(
      productsFromLinesSummary(
        {
          currency: 'TND',
          linesSummary: { title: 'Article', count: 0, qty: 0, items: [] },
        },
        money,
      ),
    ).toEqual([])
  })

  it('keeps a real product line', () => {
    const products = productsFromLinesSummary(
      {
        currency: 'TND',
        linesSummary: {
          title: 'Sérum',
          count: 1,
          qty: 1,
          items: [{ title: 'Sérum', qty: 1, unitPrice: 39 }],
        },
      },
      money,
    )
    expect(products).toHaveLength(1)
    expect(products[0]?.name).toBe('Sérum')
    expect(products[0]?.qty).toBe(1)
  })
})
