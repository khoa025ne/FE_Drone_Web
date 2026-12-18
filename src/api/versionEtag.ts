export function verifiedVersionEtag(header: unknown, version: unknown): string | null {
  if (typeof version !== 'string' || !version || /[^\x21\x23-\x7e\x80-\xff]/.test(version)) return null
  const tag = `"${version}"`
  return header === tag || header === `W/${tag}` ? tag : null
}

/**
 * Strict strong-ETag validator required by BE contract V2 (W08/W14/W15/W18/W20/W26/W27/W30/W31/W39):
 * rejects weak ETags (W/"...") and preserves exact quoted strong ETag.
 */
export function verifiedStrongVersionEtag(header: unknown, version: unknown): string | null {
  if (typeof version !== 'string' || !version || /[^\x21\x23-\x7e\x80-\xff]/.test(version)) return null
  const tag = `"${version}"`
  return header === tag ? tag : null
}
