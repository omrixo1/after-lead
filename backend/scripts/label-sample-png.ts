/** Screenshot (4×) of the first label page of an HTML produced by label-sample-pdf.ts: `… label-sample-png.ts in.html out.png [wmm hmm]`. */
import { readFileSync } from 'fs'
import { chromium } from 'playwright-core'

async function main() {
  const [inp, out, w = '100', h = '150', idx = '0'] = process.argv.slice(2)
  const browser = await chromium.launch()
  const page = await browser.newPage({
    viewport: { width: Math.round(Number(w) * 3.7795), height: Math.round(Number(h) * 3.7795) },
    deviceScaleFactor: 4,
  })
  await page.emulateMedia({ media: 'print' })
  await page.setContent(readFileSync(inp!, 'utf8'), { waitUntil: 'networkidle' })
  const report = await page.evaluate(() => {
    const out: string[] = []
    document.querySelectorAll('.label').forEach((l, i) => {
      const el = l as HTMLElement
      out.push(`label ${i}: scroll ${el.scrollHeight} vs client ${el.clientHeight}`)
      const c = el.querySelector('.client') as HTMLElement | null
      if (c) out.push(`  client: scroll ${c.scrollHeight} vs client ${c.clientHeight}`)
    })
    return out
  })
  console.log(report.join('\n'))
  const el = (await page.$$(process.env.SHEET ? '.sheet' : '.label'))[Number(idx)]
  if (el) await el.screenshot({ path: out! })
  else await page.screenshot({ path: out!, fullPage: false })
  await browser.close()
}
void main()
