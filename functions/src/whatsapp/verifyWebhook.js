export function getVerificationChallenge(query, expectedToken) {
  if (
    query?.['hub.mode'] !== 'subscribe' ||
    query?.['hub.verify_token'] !== expectedToken ||
    !query?.['hub.challenge']
  ) {
    return null
  }
  return query['hub.challenge']
}
