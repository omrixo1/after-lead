import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'

test('building outline: L shape, exact length, delete, undo, redo', async ({ page }) => {
  const frames: Buffer[] = []
  const shot = async () => {
    frames.push(await page.screenshot())
  }
  await page.goto('/e2e/outline')
  await shot()
  const points = page.getByTestId('points')
  const lengths = page.getByTestId('lengths')

  await expect(points).toContainText('"x":12')
  const start = JSON.parse(await points.innerText()) as Array<{ x: number; y: number }>
  expect(start).toHaveLength(4)

  const box = await page.getByTestId('canvas').boundingBox()
  if (!box) throw new Error('canvas missing')
  const at = (x: number, y: number) => page.mouse.click(box.x + x, box.y + y)

  // Right-wall + at the middle of (12,0)-(12,8), stage offset 40px, 40px/m.
  await at(520, 200)
  await expect.poll(async () => JSON.parse(await points.innerText()).length).toBe(5)
  await shot()

  // Bottom wall + after the split: (12,8)-(0,8) midpoint.
  await at(280, 360)
  await expect.poll(async () => JSON.parse(await points.innerText()).length).toBe(6)
  await shot()

  // Drag the (12,8) corner to (6,4) so the outline becomes an L.
  await page.mouse.move(box.x + 520, box.y + 360)
  await page.mouse.down()
  await page.mouse.move(box.x + 280, box.y + 200, { steps: 8 })
  await page.mouse.up()

  const lShape = JSON.parse(await points.innerText()) as Array<{ x: number; y: number }>
  expect(lShape).toHaveLength(6)
  expect(lShape.some((p) => Math.abs(p.x - 6) < 0.2 && Math.abs(p.y - 4) < 0.2)).toBe(true)
  await shot()

  // Top wall, then set its length to 1850 cm (18.5 m).
  await at(200, 40)
  await page.getByTestId('wall-length').fill('1850cm')
  await page.getByTestId('wall-length').press('Enter')
  await expect.poll(async () => JSON.parse(await lengths.innerText()) as number[]).toContain(18.5)
  await shot()

  const beforeDelete = JSON.parse(await points.innerText()) as unknown[]
  await at(40, 40)
  await page.keyboard.press('Delete')
  await expect.poll(async () => JSON.parse(await points.innerText()).length).toBe(beforeDelete.length - 1)
  await shot()

  await page.getByTestId('undo').click()
  await expect.poll(async () => JSON.parse(await points.innerText()).length).toBe(beforeDelete.length)
  await page.getByTestId('redo').click()
  await expect.poll(async () => JSON.parse(await points.innerText()).length).toBe(beforeDelete.length - 1)
  await shot()

  const dir = path.resolve('e2e/frames')
  fs.mkdirSync(dir, { recursive: true })
  frames.forEach((buf, i) => fs.writeFileSync(path.join(dir, `frame-${i}.png`), buf))
})
