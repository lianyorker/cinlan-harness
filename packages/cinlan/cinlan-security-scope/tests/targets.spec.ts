/**
 * Target vocabulary: which grant entries parse, which tool targets parse, and
 * when an entry covers a target. Every matching class is pinned separately.
 */
import { describe, expect, it } from 'vitest'
import { covers, parseHost, parseTargetEntry } from '../src/targets.ts'

/** Whether the entry text covers the target text; an unparsable entry or target never matches. */
function matches(entry: string, target: string): boolean {
  const parsedEntry = parseTargetEntry(entry)
  const parsedTarget = parseHost(target)
  if (parsedEntry === undefined || parsedTarget === undefined) return false
  return covers(parsedEntry, parsedTarget)
}

describe('address entries', () => {
  it('matches an exact IPv4 address and nothing else', () => {
    expect(matches('10.0.0.5', '10.0.0.5')).toBe(true)
    expect(matches('10.0.0.5', '10.0.0.6')).toBe(false)
  })

  it('matches an exact IPv6 address in compressed and expanded form', () => {
    expect(matches('2001:db8::1', '2001:db8::1')).toBe(true)
    expect(matches('2001:db8::1', '2001:0db8:0000:0000:0000:0000:0000:0001')).toBe(true)
    expect(matches('2001:db8::1', '2001:db8::2')).toBe(false)
  })

  it('keeps an IPv4-mapped IPv6 address in the IPv6 family', () => {
    expect(matches('1.2.3.4', '::ffff:1.2.3.4')).toBe(false)
    expect(matches('::ffff:1.2.3.4', '::ffff:1.2.3.4')).toBe(true)
    expect(matches('::ffff:1.2.3.4', '1.2.3.4')).toBe(false)
  })

  it('never matches an address entry against a domain target', () => {
    expect(matches('10.0.0.5', 'example.com')).toBe(false)
  })

  it('rejects an address with a zone identifier', () => {
    expect(parseTargetEntry('fe80::1%eth0')).toBeUndefined()
    expect(parseHost('fe80::1%eth0')).toBeUndefined()
  })
})

describe('CIDR entries', () => {
  it('matches every address of an IPv4 block and nothing outside it', () => {
    expect(matches('10.0.0.0/24', '10.0.0.0')).toBe(true)
    expect(matches('10.0.0.0/24', '10.0.0.255')).toBe(true)
    expect(matches('10.0.0.0/24', '10.0.1.0')).toBe(false)
  })

  it('matches an address only on its network bits', () => {
    expect(matches('10.0.0.0/25', '10.0.0.127')).toBe(true)
    expect(matches('10.0.0.0/25', '10.0.0.128')).toBe(false)
    expect(matches('10.0.0.7/32', '10.0.0.7')).toBe(true)
    expect(matches('10.0.0.7/32', '10.0.0.8')).toBe(false)
    expect(matches('0.0.0.0/0', '203.0.113.9')).toBe(true)
  })

  it('matches every address of an IPv6 block and nothing outside it', () => {
    expect(matches('2001:db8::/32', '2001:db8:0:1::5')).toBe(true)
    expect(matches('2001:db8::/32', '2001:db9::1')).toBe(false)
  })

  it('rejects a prefix outside the address family and a malformed prefix', () => {
    expect(parseTargetEntry('10.0.0.0/33')).toBeUndefined()
    expect(parseTargetEntry('2001:db8::/129')).toBeUndefined()
    expect(parseTargetEntry('10.0.0.0/')).toBeUndefined()
    expect(parseTargetEntry('10.0.0.0/024')).toBeUndefined()
    expect(parseTargetEntry('10.0.0.0/-1')).toBeUndefined()
  })
})

describe('domain entries', () => {
  it('matches a domain regardless of case and of one trailing dot', () => {
    expect(matches('Example.COM', 'example.com')).toBe(true)
    expect(matches('example.com', 'EXAMPLE.com.')).toBe(true)
    expect(matches('example.com', 'example.com.')).toBe(true)
  })

  it('matches no other domain', () => {
    expect(matches('example.com', 'www.example.com')).toBe(false)
    expect(matches('example.com', 'notexample.com')).toBe(false)
  })

  it('matches only strict subdomains of a wildcard entry', () => {
    expect(matches('*.example.com', 'a.example.com')).toBe(true)
    expect(matches('*.example.com', 'a.b.example.com')).toBe(true)
    expect(matches('*.example.com', 'example.com')).toBe(false)
    expect(matches('*.example.com', 'notexample.com')).toBe(false)
    expect(matches('*.example.com', 'a.example.com.evil.test')).toBe(false)
  })

  it('never matches a domain entry against an address target', () => {
    expect(matches('example.com', '10.0.0.5')).toBe(false)
    expect(matches('*.example.com', '10.0.0.5')).toBe(false)
  })

  it('rejects malformed names', () => {
    for (const entry of ['', 'example.com/path', '-bad.example.com', 'bad-.example.com', 'exa mple.com', '*.*.example.com', 'a.*.example.com', '*.', 'example..com']) {
      expect(parseTargetEntry(entry)).toBeUndefined()
    }
  })
})

describe('tool targets', () => {
  it('parses nothing from a target that is not a bare host', () => {
    expect(parseHost('https://example.com/x')).toBeUndefined()
    expect(parseHost('example.com:443')).toBeUndefined()
    expect(parseHost('10.0.0.0/24')).toBeUndefined()
    expect(parseHost('10.0.0.5 ')).toBeUndefined()
  })
})
