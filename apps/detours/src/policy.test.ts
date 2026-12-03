import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const APP = fileURLToPath(new URL('..', import.meta.url))
const ROOT = join(APP, '..', '..')

function walk(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(p)
  }
  return out
}

const sources = [...walk(join(APP, 'src')), ...walk(join(APP, 'netlify'))].map((p) => ({
  path: p,
  text: readFileSync(p, 'utf8'),
}))
const clientSources = sources.filter((s) => s.path.startsWith(join(APP, 'src')))

describe('Detours policy scans', () => {
  it('index.html has noindex robots meta', () => {
    const html = readFileSync(join(APP, 'index.html'), 'utf8')
    expect(html).toMatch(/<meta\s+name="robots"\s+content="noindex"\s*\/?>/)
  })

  it('netlify.toml has the /api/* redirect and the functions directory', () => {
    const toml = readFileSync(join(APP, 'netlify.toml'), 'utf8')
    // Paths are relative to the repo root (Netlify base directory), not apps/detours.
    expect(toml).toMatch(/functions\s*=\s*"apps\/detours\/netlify\/functions"/)
    expect(toml).toMatch(/from\s*=\s*"\/api\/\*"/)
    expect(toml).toMatch(/to\s*=\s*"\/\.netlify\/functions\/:splat"/)
  })

  it('.env.example lists the Tripadvisor names with empty values and no VITE_ prefix', () => {
    const text = readFileSync(join(ROOT, '.env.example'), 'utf8')
    expect(text).toMatch(/^TRIPADVISOR_API_KEY=$/m)
    expect(text).toMatch(/^TRIPADVISOR_REFERER=$/m)
    expect(text).not.toMatch(/VITE_TRIPADVISOR/i)
  })

  it('has no VITE_-prefixed Tripadvisor name and no key literal in app source', () => {
    for (const s of sources) {
      expect(s.text, s.path).not.toMatch(/VITE_\w*(TRIPADVISOR|TERRA)/i)
      expect(s.text, s.path).not.toMatch(/TRIPADVISOR_(API_KEY|REFERER)\s*[:=]\s*['"`][^'"`\s]+['"`]/)
      expect(s.text, s.path).not.toMatch(/x-api-key['"]?\s*:\s*['"`][A-Za-z0-9_-]{12,}['"`]/i)
    }
  })

  it('client source does not reference the Tripadvisor key variables', () => {
    for (const s of clientSources) expect(s.text, s.path).not.toMatch(/TRIPADVISOR_(API_KEY|REFERER)/)
  })

  it('uses no browser storage under src', () => {
    for (const s of clientSources) {
      expect(s.text, s.path).not.toMatch(/\b(localStorage|sessionStorage|indexedDB)\b/)
      expect(s.text, s.path).not.toMatch(/document\.cookie/)
    }
  })

  it('imports nothing from apps/sunblock', () => {
    for (const s of sources) {
      expect(s.text, s.path).not.toMatch(/from\s+['"][^'"]*(apps\/sunblock|\/sunblock\/|@cartolage\/sunblock)/)
    }
  })

  it('has the skeleton boundary test in place (it runs with pnpm test)', () => {
    expect(existsSync(join(ROOT, 'skeleton', 'src', 'boundary.test.ts'))).toBe(true)
  })
})
