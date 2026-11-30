import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const source = readFileSync(fileURLToPath(new URL('./App.tsx', import.meta.url)), 'utf8')

function importSpecifiers(code: string): string[] {
  const specs: string[] = []
  const re = /^\s*import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/gm
  for (const m of code.matchAll(re)) specs.push(m[1] as string)
  return specs
}

describe('Sunblock App.tsx smoke', () => {
  // Validates Req 10.1, 10.2, 10.4
  it('imports only from @cartolage/skeleton (and react)', () => {
    const specs = importSpecifiers(source)
    expect(specs).toContain('@cartolage/skeleton')
    for (const s of specs) expect(['@cartolage/skeleton', 'react']).toContain(s)
  })

  it('contains the Phoenix LngLat [-112.0740, 33.4484]', () => {
    expect(source).toMatch(/\[\s*-112\.0740?\s*,\s*33\.4484\s*\]/)
  })

  it('has no scoring, layer, data, or defineApp usage', () => {
    expect(source).not.toMatch(/defineApp/)
    expect(source).not.toMatch(/scor(e|ing)/i)
    expect(source).not.toMatch(/\blayers?\b/i)
    expect(source).not.toMatch(/adapter|geojson|fetch\(|\/data\//i)
  })
})
