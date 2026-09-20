import type { DocumentParserType } from '@shared/types/settings'
import { describe, expect, test } from 'vitest'
import { ALL_PARSER_OPTIONS, getAvailableParserOptions, resolveCurrentParserType } from './documentParserOptions'

/**
 * Regression cover for the document parser settings screen.
 *
 * The screen crashed on every non-desktop platform: after the Chatbox AI cloud
 * parser was removed, both remaining options were flagged desktop-only, so the
 * filtered list came back empty and `options[0].value` threw inside a useMemo. The
 * error boundary swallowed it into "Something went wrong" on the whole settings
 * page, which is why these tests assert the list is never empty rather than only
 * asserting the happy path.
 */
describe('getAvailableParserOptions', () => {
  test('offers the local parser on desktop', () => {
    const values = getAvailableParserOptions(true).map((o) => o.value)
    expect(values).toContain('local')
    expect(values).toContain('mineru')
  })

  test('offers the local parser on mobile and web', () => {
    const values = getAvailableParserOptions(false).map((o) => o.value)
    expect(values).toContain('local')
  })

  test('withholds mineru everywhere the main process is unreachable', () => {
    const values = getAvailableParserOptions(false).map((o) => o.value)
    expect(values).not.toContain('mineru')
  })

  test('never returns an empty list, on any platform', () => {
    // An empty list is what crashed the screen; if a future edit makes every
    // parser desktop-only this catches it at the source rather than in the DOM.
    expect(getAvailableParserOptions(true).length).toBeGreaterThan(0)
    expect(getAvailableParserOptions(false).length).toBeGreaterThan(0)
  })

  test('does not offer the removed Chatbox AI parser anywhere', () => {
    const all = ALL_PARSER_OPTIONS.map((o) => o.value)
    expect(all).not.toContain('chatbox-ai')
  })
})

describe('resolveCurrentParserType', () => {
  const mobileOptions = getAvailableParserOptions(false)
  const desktopOptions = getAvailableParserOptions(true)

  test('keeps a stored type that is still offered', () => {
    expect(resolveCurrentParserType('local', 'local', desktopOptions)).toBe('local')
  })

  test('replaces the removed chatbox-ai type with the platform default', () => {
    // A snapshot written by an older build can still hold the cloud parser.
    expect(resolveCurrentParserType('chatbox-ai', 'local', mobileOptions)).toBe('local')
  })

  test('replaces a desktop-only type on mobile with the platform default', () => {
    expect(resolveCurrentParserType('mineru', 'local', mobileOptions)).toBe('local')
  })

  test('falls back to the first offered option when the platform default is not offered', () => {
    expect(resolveCurrentParserType('none', 'mineru', mobileOptions)).toBe('local')
  })

  test('returns the stored type instead of throwing when no option is offered', () => {
    // This is the exact shape that threw before the guard: no options at all.
    const stored: DocumentParserType = 'local'
    expect(() => resolveCurrentParserType(stored, 'local', [])).not.toThrow()
    expect(resolveCurrentParserType(stored, 'local', [])).toBe('local')
  })
})
