export class RulesError extends Error {
  constructor(code, message, details) {
    super(message)
    this.code = code
    this.details = details
  }
}

export function throwIfAborted(signal) {
  if (signal?.aborted) throw new RulesError('aborted', 'The rules operation was canceled.')
}

export const MAX_TEXT_BYTES = 256 * 1024

export function checkContent(content) {
  if (typeof content !== 'string') {
    throw new RulesError('invalid-input', 'Content must be a string.')
  }
  if (Buffer.byteLength(content) > MAX_TEXT_BYTES) {
    throw new RulesError('content-too-large', 'Rules content exceeds 256 KiB.')
  }
  // JSON can carry lone surrogates, but writing those as UTF-8 silently changes them.
  if (Buffer.from(content, 'utf8').toString('utf8') !== content) {
    throw new RulesError('invalid-input', 'Rules content must be valid Unicode.')
  }
}
