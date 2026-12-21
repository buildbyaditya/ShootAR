# Security & Privacy

## Camera

- camera permission is user initiated
- raw frames are not uploaded
- no face recognition
- no identity recognition
- no persistent location history

## Rooms

- opaque invite tokens
- at least 96 bits of entropy
- expiration
- revocation
- rate limiting
- server validation

## Secrets

Never expose:
- database credentials
- signing keys
- API secrets
- server admin tokens

## Client authority

Never trust:
- damage
- score
- loot ownership
- spawn
- health
- ammo
- objective ownership

## Abuse

Rate limit:
- room creation
- join attempts
- token guesses
- realtime message frequency
