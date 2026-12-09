/**
 * The redactor as a pure function: every placeholder rule, the shapes that
 * withhold a whole value, the deployment rules, and the text that must survive
 * unchanged.
 */
import { describe, expect, it } from 'vitest'
import { SecurityEvidenceError } from '../src/errors.ts'
import { compileRedactRules, redactValue, WITHHELD, type Redaction } from '../src/redact.ts'

/** The text one redaction produced. */
function text(value: string): string {
  return redactValue(value).text
}

describe('redactValue', () => {
  it('replaces addresses, domains, and ports with their placeholders', () => {
    expect(text('nmap -sV 10.0.0.5:22 on web.example.com')).toBe('nmap -sV {target_ip}:{port} on {target_domain}')
    expect(text('host fe80::1 and 2001:db8::8a2e:370:7334')).toBe('host {target_ip} and {target_ip}')
    expect(text('localhost:8080 and port 8443 and port=9000')).toBe('localhost:{port} and port {port} and port={port}')
    // A port number that is not a port stays as it is.
    expect(text('10.0.0.5:99999')).toBe('{target_ip}:99999')
  })

  it('replaces account names, passwords, tokens, and hashes with their placeholders', () => {
    expect(text('http://admin:Passw0rd@10.0.0.5:8080/')).toBe('http://{username}:{password}@{target_ip}:{port}/')
    expect(text('ssh admin:Passw0rd@10.0.0.5')).toBe('ssh {username}:{password}@{target_ip}')
    expect(text('mail from alice@example.com')).toBe('mail from {username}@{target_domain}')
    expect(text('Authorization: Bearer abcdef0123456789')).toBe('Authorization: Bearer {token}')
    expect(text('api_key=AKIAIOSFODNN7EXAMPLE')).toBe('api_key={api_key}')
    expect(text('access_token=abcdef0123456789abcdef')).toBe('access_token={token}')
    expect(text('hash aad3b435b51404eeaad3b435b51404ee:31d6cfe0d16ae931b73c59d7e0c089c0')).toBe('hash {hash}')
    expect(text('shadow $6$rounds=5000$abcdefgh$0123456789abcdefghijklmnopqrstuv')).toBe('shadow {hash}')
    expect(text(`bcrypt $2b$12$${'a'.repeat(53)}`)).toBe('bcrypt {hash}')
  })

  it('replaces the host of a URL, which the path lookbehind of the domain rule cannot see', () => {
    expect(text('https://intranet.example.com/poc')).toBe('https://{target_domain}/poc')
    expect(text('https://10.0.0.5:8443/api')).toBe('https://{target_ip}:{port}/api')
    expect(text('http://[2001:db8::1]:8080/')).toBe('http://[{target_ip}]:{port}/')
    expect(text('https://intranet.example.com/poc and https://10.0.0.5/api'))
      .toBe('https://{target_domain}/poc and https://{target_ip}/api')
    // The host placeholder is stable, so a second pass changes nothing.
    expect(redactValue(text('https://intranet.example.com/poc')))
      .toEqual({ text: 'https://{target_domain}/poc', redacted: false, withheld: false })
  })

  it('replaces the host after the URL credentials, never before them', () => {
    expect(text('https://user:pass@intranet.example.com/x'))
      .toBe('https://{username}:{password}@{target_domain}/x')
    expect(text('http://admin:Passw0rd@10.0.0.5:8080/'))
      .toBe('http://{username}:{password}@{target_ip}:{port}/')
  })

  it('replaces the host of a protocol-relative URL, which carries no scheme', () => {
    expect(text('//intranet.example.com/poc')).toBe('//{target_domain}/poc')
    expect(text('//10.0.0.5:8443/x')).toBe('//{target_ip}:{port}/x')
    expect(text('//[2001:db8::1]/x')).toBe('//[{target_ip}]/x')
  })

  it('replaces an unbracketed IPv6 host of a URL, and keeps a host:port authority whole for the port rule', () => {
    expect(text('http://2001:db8::1/')).toBe('http://{target_ip}/')
    // `isIP` reads four groups beside `::` as a complete address, so the whole authority is one host.
    expect(text('http://2001:db8::1:8080/')).toBe('http://{target_ip}/')
    // A colon that is not part of an address leaves the host to the domain placeholder and the digits to the port rule.
    expect(text('https://intranet.example.com:8443/x')).toBe('https://{target_domain}:{port}/x')
  })

  it('keeps credentials, host, and port in order, and redacts an already redacted text to itself', () => {
    expect(text('https://user:pass@intranet.example.com/x'))
      .toBe('https://{username}:{password}@{target_domain}/x')
    for (const value of [
      '//intranet.example.com/poc',
      '//10.0.0.5:8443/x',
      'http://2001:db8::1/',
      'https://intranet.example.com:8443/x',
      'https://user:pass@intranet.example.com/x',
      'http://[fe80::1%25eth0]/',
      'http://[::ffff:10.0.0.5]/',
      'http://[2001:db8::1]:8080/',
      '\\\\fileserver\\share',
      '\\\\10.0.0.5\\share',
      'file:///var/log/x',
      '[text](https://intranet.example.com)',
    ]) {
      const once = redactValue(value)
      expect(redactValue(once.text)).toEqual({ text: once.text, redacted: false, withheld: false })
    }
  })

  it('replaces a bracketed IPv6 host whole, with its zone identifier, its mapped address, and its port', () => {
    expect(text('http://[fe80::1%25eth0]/')).toBe('http://[{target_ip}]/')
    expect(text('http://[fe80::1%eth0]/')).toBe('http://[{target_ip}]/')
    expect(text('http://[::ffff:10.0.0.5]/')).toBe('http://[{target_ip}]/')
    expect(text('http://[2001:db8::1]:8080/')).toBe('http://[{target_ip}]:{port}/')
    // Bracket content that is not an IPv6 address stays as it is.
    expect(text('[text](https://intranet.example.com)')).toBe('[text](https://{target_domain})')
    expect(redactValue('[1,2,3] and [a,b]')).toEqual({ text: '[1,2,3] and [a,b]', redacted: false, withheld: false })
  })

  it('replaces the host of a UNC path, and leaves a single backslash escape alone', () => {
    expect(text('\\\\fileserver\\share')).toBe('\\\\{target_domain}\\share')
    expect(text('\\\\10.0.0.5\\share')).toBe('\\\\{target_ip}\\share')
    expect(redactValue('C:\\Users\\x')).toEqual({ text: 'C:\\Users\\x', redacted: false, withheld: false })
    expect(redactValue('line\\nbreak and \\t tab')).toEqual({ text: 'line\\nbreak and \\t tab', redacted: false, withheld: false })
  })

  it('leaves a file URL alone, whose third slash is not a protocol-relative URL', () => {
    expect(redactValue('file:///var/log/x')).toEqual({ text: 'file:///var/log/x', redacted: false, withheld: false })
    expect(text('//intranet.example.com/poc')).toBe('//{target_domain}/poc')
  })

  it('keeps a file name inside a path, and a host without a scheme, as the domain rule decides', () => {
    expect(redactValue('/var/log/nginx/access.log'))
      .toEqual({ text: '/var/log/nginx/access.log', redacted: false, withheld: false })
    // The domain rule reads a bare `file.txt` as a domain, and only a path protects a file name.
    expect(text('see file.txt and intranet.example.com')).toBe('see {target_domain} and {target_domain}')
    expect(text('intranet.example.com:8443')).toBe('{target_domain}:{port}')
  })

  it('withholds a whole value whose credential shape survives redaction', () => {
    const withheld: readonly [string, RegExp][] = [
      ['-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----', /./],
      ['-----BEGIN OPENSSH PRIVATE KEY-----', /./],
      ['password=hunter2', /./],
      ['passwd: hunter2', /./],
      ['secret = s3cr3t-value', /./],
      ['password 5f4dcc3b5aa765d61d8327deb882cf99', /./],
      ['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk', /./],
      ['Authorization: Basic dXNlcjpwYXNzd29yZA==', /./],
      // A bearer token the token rule cannot replace, because it is shorter than a token.
      ['Bearer abc', /./],
    ]
    for (const [value] of withheld) {
      const result: Redaction = redactValue(value)
      expect(result).toEqual({ text: WITHHELD, redacted: true, withheld: true })
    }
  })

  it('keeps text that holds no host and no credential exactly as it is', () => {
    for (const value of [
      'uid=0(root) gid=0(root) groups=0(root)',
      'he said "hello world" and left',
      'started 12:34:56 and finished 10:30',
      'uploaded /var/www/shell.jsp and read /etc/passwd',
      'HTTP/1.1 200 OK',
    ]) {
      expect(redactValue(value)).toEqual({ text: value, redacted: false, withheld: false })
    }
  })

  it('keeps spaces and quotes around the text it replaces', () => {
    expect(text('he said "hello world" at 10.0.0.5:8080')).toBe('he said "hello world" at {target_ip}:{port}')
    expect(text("it's 'web.example.com' (port 443)")).toBe("it's '{target_domain}' (port {port})")
  })

  it('is deterministic and idempotent', () => {
    const value = 'admin:Passw0rd@10.0.0.5:8080 Authorization: Bearer abcdef0123456789'
    const once = redactValue(value)
    expect(redactValue(value)).toEqual(once)
    expect(redactValue(once.text)).toEqual({ text: once.text, redacted: false, withheld: false })
  })

  it('applies the deployment rules after the built-in ones', () => {
    const rules = compileRedactRules([{ pattern: 'ACME-\\d+', placeholder: '{ticket}' }])
    expect(redactValue('ticket ACME-1234 on 10.0.0.5', rules).text).toBe('ticket {ticket} on {target_ip}')
    // A deployment rule may not resurrect a withheld credential.
    expect(redactValue('password=hunter2', rules).withheld).toBe(true)
  })

  it('refuses a deployment rule it cannot compile', () => {
    expect(() => compileRedactRules([{ pattern: '(', placeholder: '{x}' }]))
      .toThrow(SecurityEvidenceError)
    try {
      compileRedactRules([{ pattern: '(', placeholder: '{x}' }])
    } catch (error: unknown) {
      expect((error as SecurityEvidenceError).code).toBe('SECURITY_EVIDENCE_REDACT_RULE_INVALID')
    }
    expect(() => compileRedactRules([{ pattern: 'x', placeholder: '  ' }])).toThrow(/empty placeholder/)
  })
})
