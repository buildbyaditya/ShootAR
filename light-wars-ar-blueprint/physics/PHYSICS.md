# Physics Specification

## Engine

Recommended:
- Rapier
- React Three Rapier

## Uses

Physics is primarily for:
- virtual collision
- drone movement
- pickups
- props
- projectiles where needed
- virtual cover

## Competitive movement

Do not rely on client-side physics for authoritative competitive outcomes.

Use server-side or authoritative simulation for:
- player movement validation
- projectile validation
- damage
- objective interaction

## Mobile

- fixed simulation timestep
- capped rigid bodies
- simplified colliders
- object pooling
- avoid unnecessary dynamic bodies
