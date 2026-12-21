# Arena Map Schema

```ts
type ArenaMap = {
  version: number;
  seed: string;
  origin: {
    position: [number, number, number];
    rotationY: number;
    scale: number;
  };
  spawns: Spawn[];
  bases: Base[];
  lootZones: LootZone[];
  pickups: Pickup[];
  checkpoints: Checkpoint[];
  objectives: Objective[];
  captureZones: CaptureZone[];
  safeBoundary: Boundary;
  coverVolumes: CoverVolume[];
  respawnBeacons: RespawnBeacon[];
  drones: DroneSpawn[];
};
```

## Determinism

One server seed determines placement.

The client may render the map but cannot select:
- rarity
- ownership
- spawn results
- competitive outcomes

## Cover

Supported virtual cover:
- box
- cylinder
- barrier

Do not require automatic obstacle detection for core gameplay.
