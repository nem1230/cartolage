import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Validates: Requirements 4.1, 4.2 (fonts), 21.8 (noindex)
const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8')

describe('detours index.html', () => {
  const fontLinks = [...html.matchAll(/<link\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => tag.includes('fonts.googleapis.com'))

  it('loads Bricolage Grotesque and Inter through one Google Fonts link with display=swap', () => {
    expect(fontLinks).toHaveLength(1)
    const tag = fontLinks[0]!
    expect(tag).toContain('rel="stylesheet"')
    expect(tag).toContain('family=Bricolage+Grotesque')
    expect(tag).toContain('family=Inter')
    expect(tag).toContain('display=swap')
  })

  it('keeps the noindex robots meta', () => {
    expect(html).toMatch(/<meta\s+name="robots"\s+content="noindex"\s*\/?>/)
  })
})
