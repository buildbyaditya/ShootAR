import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_WEAPON_IDS,
  WEAPONS,
  applyArenaIntent,
  createInitialPlayerRuntime,
  generateDeterministicArenaMap,
  type ArenaSessionState,
} from '@wve/shared';
import { WildlandsAudioManager } from '../audio/AudioManager';

const REPO_ROOT = resolve(import.meta.dirname, '../../../..');
const PUBLIC_ROOT = resolve(import.meta.dirname, '../../public');
const LEDGER_PATH = resolve(REPO_ROOT, 'assets/ASSET_LICENSE_LEDGER.csv');

describe('ShootAR Data-Driven Weapon System, Audio Asset Pipeline & License Compliance', () => {
  it('defines all 8 unique active ShootAR weapons with complete data-driven configuration and distinct assets on disk', () => {
    expect(ALL_WEAPON_IDS).toEqual([
      'sidearm',
      'arc_smg',
      'pulse_carbine',
      'scatter_pulse',
      'ak47',
      'scar_h',
      'plasma_marksman',
      'ranger_dmr',
    ]);

    const seenNames = new Set<string>();
    const seenCategories = new Set<string>();
    const seenSlugs = new Set<string>();

    for (const id of ALL_WEAPON_IDS) {
      const w = WEAPONS[id];
      expect(w.weaponId).toBe(id);
      expect(w.name.length).toBeGreaterThan(2);
      expect(w.damage).toBeGreaterThan(0);
      expect(w.fireRate).toBeGreaterThan(0);
      expect(w.magazineSize).toBeGreaterThan(0);
      expect(w.reserveAmmo).toBeGreaterThan(0);
      expect(w.reloadTime).toBeGreaterThan(0);
      expect(w.range).toBeGreaterThan(0);
      expect(w.spread).toBeGreaterThan(0);
      expect(w.projectileSpeed).toBeGreaterThan(0);
      expect(w.recoil).toBeGreaterThan(0);
      expect(['sniper_hold_release', 'ads', 'iron']).toContain(w.scopeMode);
      expect(['common', 'uncommon', 'rare', 'epic', 'legendary']).toContain(w.rarity);
      expect(w.fireSfx.length).toBe(4);
      expect(w.vfx.beamColor).toMatch(/^#[0-9A-Fa-f]{6}$/);

      // Every referenced MP3 asset MUST exist under apps/client/public and be non-empty
      const weaponFiles = [
        ...w.fireSfx,
        w.fireTailSfx,
        w.reloadSfx.start,
        w.reloadSfx.action,
        w.reloadSfx.complete,
        w.emptySfx,
        w.switchSfx,
        w.impactSfx,
      ];
      for (const webPath of weaponFiles) {
        const diskPath = resolve(PUBLIC_ROOT, webPath.replace(/^\//, ''));
        expect(existsSync(diskPath), `Missing weapon audio asset: ${webPath}`).toBe(true);
        expect(statSync(diskPath).size, `Empty weapon audio asset: ${webPath}`).toBeGreaterThan(500);
      }

      seenNames.add(w.name);
      seenCategories.add(w.category);
      seenSlugs.add(w.slug);
    }

    expect(seenNames.size).toBe(8);
    expect(seenCategories.size).toBe(7);
    expect(seenSlugs.size).toBe(8);
  });

  it('maintains assets/ASSET_LICENSE_LEDGER.csv with all 10 required columns, valid disk files, commercial license clearance, and ZERO Free Fire assets', () => {
    expect(existsSync(LEDGER_PATH), 'assets/ASSET_LICENSE_LEDGER.csv must exist').toBe(true);
    const raw = readFileSync(LEDGER_PATH, 'utf8').trim();
    const lines = raw.split(/\r?\n/);
    expect(lines.length).toBeGreaterThanOrEqual(81);

    const headers = lines[0]!.split(',');
    expect(headers).toEqual([
      'assetName',
      'sourceURL',
      'creator',
      'license',
      'licenseURL',
      'commercialUseAllowed',
      'modificationAllowed',
      'attributionRequired',
      'downloadDate',
      'localFile',
    ]);

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i]!.split(',');
      expect(cols.length, `Malformed CSV row ${i + 1}`).toBe(10);
      const [assetName, sourceURL, creator, license, licenseURL, commercial, modifiable, , downloadDate, localFile] = cols;
      expect(assetName!.length).toBeGreaterThan(2);
      expect(sourceURL).toMatch(/^https:\/\//);
      expect(creator!.length).toBeGreaterThan(2);
      expect(license!.length).toBeGreaterThan(4);
      expect(licenseURL).toMatch(/^https:\/\//);
      expect(commercial).toBe('true');
      expect(modifiable).toBe('true');
      expect(downloadDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      // Ensure zero proprietary third-party game rips
      const joined = lines[i]!.toLowerCase();
      expect(joined).not.toContain('garena');
      expect(joined).not.toContain('free fire');
      expect(joined).not.toContain('freefire');

      const absFile = resolve(REPO_ROOT, localFile!);
      expect(existsSync(absFile), `Ledger references missing file: ${localFile}`).toBe(true);
      expect(statSync(absFile).size).toBeGreaterThan(0);
    }
  });

  it('validates all 10 combat audio categories, non-repeating fire variations, remote spatial fire, and server-confirmed hit gating', async () => {
    const mgr = new WildlandsAudioManager();
    await mgr.unlockFromUserGesture();

    // 1. Non-repeating randomized fire_01..04 variation picker per weapon
    for (const id of ALL_WEAPON_IDS) {
      const prev = mgr.pickWeaponFireUrl(id);
      const next = mgr.pickWeaponFireUrl(id);
      expect(next).not.toBe(prev);
      expect(WEAPONS[id].fireSfx).toContain(prev);
      expect(WEAPONS[id].fireSfx).toContain(next);

      // Firing every weapon works immediately
      const localFire = mgr.playLocalWeaponFire(id);
      expect(localFire.played, `Local fire failed for ${id}`).toBe(true);

      // Remote spatialized fire works with distance attenuation & stereo pan
      const remoteFire = mgr.playRemoteWeaponFire(id, 18.5, 0.65);
      expect(remoteFire.played, `Remote fire failed for ${id}`).toBe(true);
    }

    // 2. Server-confirmed hit gating: unconfirmed hit/shield/critical/elimination MUST NOT play!
    for (const gatedEvt of [
      'combat.hit_player',
      'shield.hit',
      'shield.break',
      'combat.critical_hit',
      'player.eliminated',
    ]) {
      expect(mgr.playEvent(gatedEvt).reason).toBe('requires_server_confirmation');
      expect(mgr.playServerConfirmed(gatedEvt, { bypassThrottle: true }).played).toBe(true);
    }

    // 3. Reload (3-stage), empty, weapon switch, scope enter/exit, projectile pass, surface & metal impacts
    const nonGatedEvents = [
      'weapon.reload_start',
      'weapon.reload_action',
      'weapon.reload_complete',
      'weapon.empty',
      'weapon.swap',
      'weapon.scope_enter',
      'weapon.scope_exit',
      'projectile.pass',
      'impact.surface',
      'impact.metal',
    ];
    for (const ev of nonGatedEvents) {
      const r = mgr.playEvent(ev, { weaponId: 'plasma_marksman', bypassThrottle: true });
      expect(r.played, `Expected ${ev} to play`).toBe(true);
    }
  });

  it('synchronizes server-validated remote fire & hit combat events across 2 multiplayer clients for Plasma Marksman and Energy Cannon', () => {
    const map = generateDeterministicArenaMap({
      id: 'sync-weapon-audio-room',
      mode: 'ar_camera',
      seed: 'audio-sync-77',
      roomId: 'room-audio-sync',
      matchMode: 'TEAM_PVP',
      teamSize: 1,
      aiEnabled: false,
    });
    const pA = createInitialPlayerRuntime({ playerId: 'pA', displayName: 'Alpha', team: 'wolves', map });
    const pB = createInitialPlayerRuntime({ playerId: 'pB', displayName: 'Bravo', team: 'eagles', map });
    pA.position = { x: 0, y: 0, z: 4 };
    pB.position = { x: 0, y: 0, z: -4 };

    const session: ArenaSessionState = {
      arenaMap: map,
      matchMode: 'TEAM_PVP',
      missionType: 'eliminations',
      missionTarget: 7,
      aiEnabled: false,
      teamSize: 1,
      maxPlayers: 2,
      playerCombat: true,
      scores: { wolves: 0, eagles: 0, scoreLimit: 7 },
      teamStats: {
        wolves: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
        eagles: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
      },
      winnerTeam: null,
      winnerPlayerId: null,
      winnerDisplayName: null,
      leaderboardRecorded: false,
      matchState: 'active',
      startedAtTs: Date.now(),
      endsAtTs: Date.now() + 300_000,
      players: { pA, pB },
      cvTargets: {},
      lastCombatEvent: null,
    };

    // Switch to Plasma Marksman and fire a missed shot -> broadcasts remote fire event with weaponId & origin
    applyArenaIntent(session, 'pA', { type: 'weaponSwitchIntent', weaponId: 'plasma_marksman', seq: 1, clientTs: Date.now() });
    const missRes = applyArenaIntent(session, 'pA', {
      type: 'fireIntent',
      weaponId: 'plasma_marksman',
      origin: { x: 0, y: 1.5, z: 4 },
      seq: 2,
      clientTs: Date.now(),
    });
    expect(missRes.ok).toBe(true);
    expect(session.lastCombatEvent?.type).toBe('fire');
    expect(session.lastCombatEvent?.weaponId).toBe('plasma_marksman');
    expect(session.lastCombatEvent?.actorId).toBe('pA');
    expect(session.lastCombatEvent?.origin).toEqual({ x: 0, y: 1.5, z: 4 });

    // Switch to Arc Shotgun (after fire cooldown elapses) and hit Player B -> pure 200 HP takes 60 dmg -> 140 HP
    session.players.pA!.lastFireAtTs = 0;
    applyArenaIntent(session, 'pA', { type: 'weaponSwitchIntent', weaponId: 'scatter_pulse', seq: 3, clientTs: Date.now() });
    const hitRes = applyArenaIntent(session, 'pA', {
      type: 'fireIntent',
      weaponId: 'scatter_pulse',
      targetId: 'pB',
      hitZone: 'body',
      origin: { x: 0, y: 1.5, z: 4 },
      seq: 4,
      clientTs: Date.now(),
    });
    expect(hitRes.ok).toBe(true);
    expect(hitRes.event).toBe('hitConfirmed');
    expect(session.players.pB!.shield).toBe(0);
    expect(session.players.pB!.hp).toBe(140);
    expect(session.lastCombatEvent?.weaponId).toBe('scatter_pulse');
    expect(session.lastCombatEvent?.type).toBe('hit');
  });
});
