/**
 * Bounded capture of one child output stream. The collector keeps the head of
 * the stream up to a byte limit and reports whether anything was dropped; a
 * character that straddles the limit is dropped whole, so the retained text
 * never ends in a partial UTF-8 sequence.
 * @module @cinlan/clh-cinlan-security-backend/src/output
 */

import { StringDecoder } from 'node:string_decoder'

/** The retained text of one stream and whether the limit dropped anything. */
export interface BoundedTextResult {
  readonly text: string
  readonly truncated: boolean
}

/** One output stream captured up to a byte limit. */
export class BoundedText {
  private readonly decoder = new StringDecoder('utf8')
  private text = ''
  private kept = 0
  private cut = false
  private settled = false

  /**
   * @param limit - maximum retained bytes of this stream.
   */
  constructor(private readonly limit: number) {}

  /**
   * Add one chunk of stream bytes.
   * @param chunk - bytes as the process provider delivered them.
   */
  append(chunk: Buffer): void {
    if (this.cut) return
    const room = this.limit - this.kept
    if (chunk.length <= room) {
      this.text += this.decoder.write(chunk)
      this.kept += chunk.length
      return
    }
    // A multi-byte character cut by the limit stays in the decoder and is never emitted.
    this.text += this.decoder.write(chunk.subarray(0, room))
    this.kept = this.limit
    this.cut = true
  }

  /**
   * Settle the capture and read it.
   * @returns the retained text and whether the limit dropped anything.
   */
  finish(): BoundedTextResult {
    if (!this.settled) {
      this.settled = true
      // A complete stream ends on a character boundary; flush an invalid tail as the decoder reports it.
      if (!this.cut) this.text += this.decoder.end()
    }
    return { text: this.text, truncated: this.cut }
  }
}
