import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'

const DIR = dirname(fileURLToPath(import.meta.url))

const sources = readdirSync(DIR)
  .filter((f) => f.endsWith('.ts') && !/\.test\.ts$/.test(f) && !/\.property\.test\.ts$/.test(f))
  .map((f) => ({ name: f, text: readFileSync(join(DIR, f), 'utf8') }))

/** Remove comments and string/template literal contents so only code remains. */
function codeOnly(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``')
}

const importSpecifiers = (text: string): string[] =>
  [...text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1] as string)

const named = (n: string) => sources.filter((s) => s.name === n)[0]

describe('netlify function static policy checks', () => {
  it('finds the function modules', () => {
    for (const n of ['places.ts', 'places-core.ts', 'tripadvisor.ts', 'upstream-log.ts', 'search-tiles.ts']) {
      expect(named(n), n).toBeDefined()
    }
  })

  it.each(['places.ts', 'places-core.ts', 'tripadvisor.ts', 'upstream-log.ts', 'search-tiles.ts'])(
    '%s imports no React and nothing from src/ except bayesian',
    (name) => {
      for (const spec of importSpecifiers(named(name)?.text ?? '')) {
        expect(spec).not.toMatch(/^react($|\/)/)
        expect(spec).not.toMatch(/^react-dom/)
        expect(spec).not.toContain('@cartolage/skeleton')
        if (/(^|\/)src(\/|$)/.test(spec)) expect(spec).toBe('../../../src/bayesian')
      }
    },
  )

  it.each(sources.map((s) => s.name))('%s uses no browser APIs', (name) => {
    const code = codeOnly(named(name)?.text ?? '')
    expect(code).not.toMatch(/\b(window|document|localStorage|sessionStorage|indexedDB|navigator)\b/)
  })

  it.each(sources.map((s) => s.name))('%s has no console, file writes, or localStorage', (name) => {
    let code = codeOnly(named(name)?.text ?? '')
    // The handler's single log site, fed only by formatUpstreamFailure (upstream-log.ts).
    if (name === 'places.ts') code = code.replace('log: (line) => console.warn(line)', '')
    expect(code).not.toMatch(/\bconsole\s*\./)
    expect(code).not.toMatch(/\b(writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream)\b/)
    expect(code).not.toMatch(/\blocalStorage\b/)
  })

  it('reads the key only through process.env', () => {
    for (const s of sources) {
      const code = codeOnly(s.text)
      expect(code, s.name).not.toMatch(/import\.meta\.env/)
      expect(code, s.name).not.toMatch(/\bDeno\.env\b/)
      expect(code, s.name).not.toMatch(/\bVITE_/)
    }
    const handler = named('places.ts')?.text ?? ''
    expect(handler).toContain('process.env.TRIPADVISOR_API_KEY')
    expect(handler).toContain('process.env.TRIPADVISOR_REFERER')
    const withProcessEnv = sources.filter((s) => /\bprocess\.env\b/.test(codeOnly(s.text))).map((s) => s.name)
    expect(withProcessEnv).toEqual(['places.ts'])
  })
})
