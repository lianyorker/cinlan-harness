/**
 * Placeholder table: one stable placeholder per kind and value, and the
 * values the table needs to restore model output. The placeholder derives from
 * an HMAC key stored under the Harness home, so the same value keeps its
 * placeholder across requests and restarts.
 *
 * @module @cinlan/clh-cinlan-redaction/src/store
 */

import { createHmac, randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'

/** Whether a file-access error means the path is absent. */
function isENOENT(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

/**
 * Encode the first eight bytes of a digest as eight base32 characters.
 * @param digest - HMAC digest.
 * @returns eight lowercase base32 characters.
 */
export function tagOf(digest: Buffer): string {
  let bits = 0
  let value = 0
  let out = ''
  for (let i = 0; i < 8 && out.length < 8; i++) {
    value = ((value << 8) | (digest[i] ?? 0)) >>> 0
    bits += 8
    while (bits >= 5 && out.length < 8) {
      out += BASE32[(value >>> (bits - 5)) & 31] ?? ''
      bits -= 5
    }
  }
  return out
}

/** The placeholder table and its restore list. Values live in this process only. */
export class PlaceholderStore {
  private key: Buffer
  private readonly values = new Map<string, string>()
  private readonly used = new Map<string, number>()
  private clock = 0
  private stored: boolean

  /**
   * Read the key file, or create it when absent. A key file that cannot be read
   * or written leaves a key for this process only.
   * @param keyPath - file holding the 32-byte key; absent keeps the key in memory.
   * @param capacity - most values the table remembers before it drops the least recently used half.
   */
  constructor(keyPath: string | undefined, readonly capacity: number) {
    this.stored = keyPath !== undefined
    this.key = this.loadKey(keyPath)
  }

  private loadKey(keyPath?: string): Buffer {
    if (keyPath === undefined) {
      this.stored = false
      return randomBytes(32)
    }
    try {
      const existing = readFileSync(keyPath)
      if (existing.length >= 32) return existing.subarray(0, 32)
    } catch (error) {
      // Only an absent file is created here; an unreadable file keeps its reason out of the log and falls back to memory.
      if (!isENOENT(error)) {
        this.stored = false
        return randomBytes(32)
      }
    }
    const key = randomBytes(32)
    try {
      mkdirSync(dirname(keyPath), { recursive: true, mode: 0o700 })
      writeFileSync(keyPath, key, { mode: 0o600 })
      restrict(keyPath)
    } catch {
      // The home is not writable: placeholders stay stable for this process only.
      this.stored = false
    }
    return key
  }

  /** Whether the key is stored under the Harness home. */
  get persistent(): boolean {
    return this.stored
  }

  /**
   * Derive the placeholder of a value without remembering the value.
   * @param kind - placeholder kind name.
   * @param value - text the placeholder stands for.
   * @returns the braced placeholder.
   */
  tag(kind: string, value: string): string {
    const digest = createHmac('sha256', this.key).update(kind).update('\0').update(value).digest()
    return `{{${kind}_${tagOf(digest)}}}`
  }

  /**
   * Derive the placeholder of a value and remember the value for restoration.
   * @param kind - placeholder kind name.
   * @param value - text the placeholder stands for.
   * @returns the braced placeholder.
   */
  placeholder(kind: string, value: string): string {
    const placeholder = this.tag(kind, value)
    if (!this.values.has(placeholder)) {
      this.makeRoom()
      this.values.set(placeholder, value)
    }
    this.used.set(placeholder, ++this.clock)
    return placeholder
  }

  /**
   * Look up the value of a placeholder.
   * @param placeholder - braced placeholder.
   * @returns the value, or undefined when the table never held it or already dropped it.
   */
  value(placeholder: string): string | undefined {
    const value = this.values.get(placeholder)
    if (value !== undefined) this.used.set(placeholder, ++this.clock)
    return value
  }

  /**
   * Forget one value; its placeholder then stays as written in later output.
   * @param placeholder - braced placeholder.
   */
  forget(placeholder: string): void {
    this.values.delete(placeholder)
    this.used.delete(placeholder)
  }

  /** Number of values the table remembers. */
  get size(): number {
    return this.values.size
  }

  /** Drop the least recently used half of the values when the table is full. */
  private makeRoom(): void {
    if (this.values.size < this.capacity) return
    const entries = [...this.values.keys()].sort((a, b) => (this.used.get(a) ?? 0) - (this.used.get(b) ?? 0))
    for (const placeholder of entries.slice(0, Math.floor(entries.length / 2))) {
      this.values.delete(placeholder)
      this.used.delete(placeholder)
    }
  }

}

/** Remove group and other access from a file that already exists. */
function restrict(path: string): void {
  try {
    chmodSync(path, 0o600)
  } catch {
    // Windows does not apply POSIX modes; the owner-only directory is the control there.
  }
}
