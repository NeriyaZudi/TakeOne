import { createHmac, timingSafeEqual } from 'node:crypto'

export function isValidMetaSignature(rawBody, signatureHeader, appSecret) {
  if (!rawBody || !signatureHeader || !appSecret) return false
  const expected = `sha256=${createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex')}`
  const received = Buffer.from(signatureHeader)
  const expectedBuffer = Buffer.from(expected)

  return (
    received.length === expectedBuffer.length &&
    timingSafeEqual(received, expectedBuffer)
  )
}
