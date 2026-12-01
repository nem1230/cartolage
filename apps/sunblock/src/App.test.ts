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

describe('Sunblock App.tsx', () => {
  // Validates Req 12.2, 12.3, 12.4
  it('imports only from @cartolage/skeleton, react, and ./config', () => {
    const specs = importSpecifiers(source)
    expect(specs).toContain('@cartolage/skeleton')
    expect(specs).toContain('./config')
    for (const s of specs) expect(['@cartolage/skeleton', 'react', './config']).toContain(s)
  })

  it('renders AppShell with the config', () => {
    expect(source).toMatch(/import\s*\{[^}]*\bAppShell\b[^}]*\}\s*from\s*'@cartolage\/skeleton'/)
    expect(source).toMatch(/<AppShell\s+config=\{config\}\s*\/>/)
  })

  it('contains no Skeleton deep-path imports', () => {
    expect(source).not.toMatch(/skeleton\/src/)
    expect(source).not.toMatch(/@cartolage\/skeleton\//)
  })
})
