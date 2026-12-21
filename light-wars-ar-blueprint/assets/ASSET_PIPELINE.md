# Asset Pipeline

## Formats

Preferred:
- GLB for 3D models
- KTX2/Basis for textures where supported
- WebP/AVIF for UI imagery
- Opus/WebM for browser audio where compatible
- MP3 fallback where needed

## Character asset requirements

- mobile-optimized topology
- limited materials
- compact skeleton
- baked animations
- LODs

## Environment

- modular pieces
- simplified collision
- lightmap/baked lighting where appropriate
- instancing
- texture atlases

## Weapon assets

Use fictional energy weapons with:
- emissive materials
- compact geometry
- simple animation rigs
- LOD
- no real firearm branding

## Asset ledger

Every external asset must appear in `ASSET_LICENSE_LEDGER.csv`.
