import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_WEAPON_IDS, getSkinsForWeapon, WEAPON_SKINS } from '@wve/shared';
import { HAND_MODEL_URLS, resolveWeaponGlbSpec, WEAPON_GLB_CONFIG } from '../engine/weaponModels';

const PUBLIC_ROOT = resolve(import.meta.dirname, '../../public');
const CLOUDFLARE_PAGES_MAX_BYTES = 25 * 1024 * 1024;

describe('ShootAR Strict GLB Weapon, Grouped Skins & Green Hand Models Pipeline', () => {
  it('maps all 8 Base Weapons 1-to-1 with ZERO duplicate weapons, groups all 16 skins cleanly, and preserves green fingerless arms on every weapon', () => {
    expect(ALL_WEAPON_IDS.length).toBe(8);
    expect(WEAPON_SKINS.length).toBe(16);
    const usedWeaponUrls = new Set<string>();
    const usedHandUrls = new Set<string>();

    for (const weaponId of ALL_WEAPON_IDS) {
      const cfg = WEAPON_GLB_CONFIG[weaponId];
      expect(cfg, `Missing GLB config for ${weaponId}`).toBeDefined();
      expect(cfg.weaponUrl.endsWith('.glb')).toBe(true);
      expect(cfg.handUrl).toBe(HAND_MODEL_URLS.fp_arms_fingerless);
      expect(cfg.handFamily).toBe('fp_arms_fingerless');
      // Assert ZERO repeating base gun GLBs across Base Weapons!
      expect(usedWeaponUrls.has(cfg.weaponUrl), `Duplicate gun GLB mapped for ${weaponId}: ${cfg.weaponUrl}`).toBe(false);
      usedWeaponUrls.add(cfg.weaponUrl);
      usedHandUrls.add(cfg.handUrl);

      // Every Base Weapon has at least 1 skin (its default Tier 1 stock model)
      const skins = getSkinsForWeapon(weaponId);
      expect(skins.length, `No skins registered for ${weaponId}`).toBeGreaterThanOrEqual(1);
      expect(skins[0]!.unlockPoints).toBe(0);
    }

    // Verify grouped skin families: AK-47 (5 skins), SCAR-H (3 skins), AR-15 (2 skins)
    expect(getSkinsForWeapon('ak47').map((s) => s.id)).toEqual([
      'ak47_classic',
      'ak47_spider',
      'ak47_jormungandr',
      'ak47_dragon',
      'ak47_gold',
    ]);
    expect(getSkinsForWeapon('scar_h').map((s) => s.id)).toEqual([
      'scar_h_stock',
      'scar_kingkong',
      'scar_drop_the_bass',
    ]);
    expect(getSkinsForWeapon('pulse_carbine').map((s) => s.id)).toEqual([
      'ar15_stock',
      'ar15_urgi_khaki',
    ]);

    // All 8 unique Base Weapon GLBs + consistent green fingerless first-person arms on every weapon
    expect(usedWeaponUrls.size).toBe(8);
    expect(usedHandUrls.size).toBe(1);
    expect(usedHandUrls.has(HAND_MODEL_URLS.fp_arms_fingerless)).toBe(true);
  });

  it('verifies every Base Weapon GLB, grouped Skin GLB, and green Hand GLB exists on disk, has valid glTF 2.0 header, and fits Cloudflare Pages 25 MiB limit', () => {
    const allUrls = new Set<string>([
      ...Object.values(WEAPON_GLB_CONFIG).map((c) => c.weaponUrl),
      ...WEAPON_SKINS.map((s) => resolveWeaponGlbSpec(s.weaponId, s.id).weaponUrl),
      ...Object.values(HAND_MODEL_URLS),
    ]);
    // 16 distinct weapon/skin GLBs + 2 hand GLBs in HAND_MODEL_URLS = 18 unique GLB files!
    expect(allUrls.size).toBe(18);

    for (const url of allUrls) {
      const diskPath = resolve(PUBLIC_ROOT, url.replace(/^\//, ''));
      expect(existsSync(diskPath), `Missing GLB on disk: ${url}`).toBe(true);
      const size = statSync(diskPath).size;
      expect(size, `GLB too small: ${url}`).toBeGreaterThan(50_000);
      expect(size, `GLB exceeds Cloudflare Pages 25 MiB limit: ${url}`).toBeLessThan(
        CLOUDFLARE_PAGES_MAX_BYTES,
      );

      const header = readFileSync(diskPath).subarray(0, 12);
      expect(header.subarray(0, 4).toString('ascii')).toBe('glTF');
      expect(header.readUInt32LE(4)).toBe(2);
    }
  });
});
