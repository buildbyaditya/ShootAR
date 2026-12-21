import {
  COMBAT_CONFIG,
  WEAPON_HUMAN_BODY_DAMAGE,
  resolveKillStreakTier,
  type DamageOutcome,
  type HitResult,
  type KillStreakTier,
  type TargetLifeState,
  type TrackedTarget,
  type WeaponCombatProfile,
} from './types';

interface TargetHealthRecord {
  hp: number;
  maxHp: number;
  trailingHp: number;
  lifeState: TargetLifeState;
  immuneStartedAt: number;
  immuneUntil: number;
  lastDamagedAt: number;
}

export interface TargetCombatCallbacks {
  onPointsAwarded?: (payload: {
    pointsAwarded: number;
    isHeadshot: boolean;
    streakTier: KillStreakTier;
    outcome: DamageOutcome;
  }) => void;
  onDamageOutcome?: (outcome: DamageOutcome, weapon: WeaponCombatProfile) => void;
}

/**
 * Pure TypeScript 200-HP Live Camera Human Combat State Machine.
 * - Initializes every detected human at 200 HP.
 * - Body hits reduce HP until 200 total damage eliminates the target.
 * - Limb hits deal 75% of weapon body damage.
 * - Headshots deal instant 200 HP elimination + headshot bonus points + Bloody Blast VFX trigger.
 * - Enforces a post-elimination respawn cooldown (`eliminatedRespawnCooldownMs`) so fast
 *   full-auto fire never double-counts kills on an already-eliminated person.
 * - Tracks continuous kill streaks within `streakWindowMs` ("One Kill!" -> "Master on Fire!" -> "Godlike!").
 */
export class TargetCombatManager {
  private readonly records = new Map<number, TargetHealthRecord>();
  private readonly callbacks: TargetCombatCallbacks;

  private continuousKillCount = 0;
  private spreeKillCount = 0;
  private lastKillTimestamp = 0;
  private totalMatchKills = 0;
  private totalHeadshots = 0;

  constructor(callbacks: TargetCombatCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public getStats(): {
    continuousKillCount: number;
    spreeKillCount: number;
    lastKillTimestamp: number;
    totalMatchKills: number;
    totalHeadshots: number;
  } {
    return {
      continuousKillCount: this.continuousKillCount,
      spreeKillCount: this.spreeKillCount,
      lastKillTimestamp: this.lastKillTimestamp,
      totalMatchKills: this.totalMatchKills,
      totalHeadshots: this.totalHeadshots,
    };
  }

  public resetSpree(): void {
    this.spreeKillCount = 0;
    this.continuousKillCount = 0;
  }

  /**
   * Synchronizes per-target 200-HP health state directly onto `TrackedTarget[]` each frame
   * (zero allocations, zero React re-renders) and automatically revives targets whose respawn
   * cooldown has expired.
   */
  public syncTargets(targets: TrackedTarget[], nowMs = performance.now(), dtSec = 1 / 60): void {
    const activeIds = new Set<number>();

    for (const target of targets) {
      activeIds.add(target.id);
      let rec = this.records.get(target.id);
      if (!rec) {
        rec = {
          hp: COMBAT_CONFIG.humanMaxHp,
          maxHp: COMBAT_CONFIG.humanMaxHp,
          trailingHp: COMBAT_CONFIG.humanMaxHp,
          lifeState: 'alive',
          immuneStartedAt: 0,
          immuneUntil: 0,
          lastDamagedAt: 0,
        };
        this.records.set(target.id, rec);
      }

      // Exact 5.0-second automatic revival back to 200 HP once nowMs >= immuneUntil
      if (rec.lifeState === 'immune_respawn' && nowMs >= rec.immuneUntil) {
        rec.hp = COMBAT_CONFIG.humanMaxHp;
        rec.trailingHp = COMBAT_CONFIG.humanMaxHp;
        rec.lifeState = 'alive';
        rec.immuneStartedAt = 0;
        rec.immuneUntil = 0;
      }

      // Smooth trailing HP decay
      if (rec.trailingHp > rec.hp) {
        rec.trailingHp = Math.max(rec.hp, rec.trailingHp - 210 * Math.max(0.001, dtSec));
      } else {
        rec.trailingHp = rec.hp;
      }

      // Mirror live combat & immunity fields directly onto TrackedTarget for 60-FPS canvas rendering
      target.hp = rec.hp;
      target.maxHp = rec.maxHp;
      target.trailingHp = rec.trailingHp;
      target.lifeState = rec.lifeState;
      target.immuneStartedAt = rec.immuneStartedAt;
      target.immuneUntil = rec.immuneUntil;
      target.eliminatedUntil = rec.immuneUntil;
      target.lastDamagedAt = rec.lastDamagedAt;
    }

    // Expire streak counter cleanly if window elapsed
    if (
      this.continuousKillCount > 0 &&
      this.lastKillTimestamp > 0 &&
      nowMs - this.lastKillTimestamp > COMBAT_CONFIG.streakWindowMs
    ) {
      this.continuousKillCount = 0;
    }

    // Prune stale IDs that vanished long ago (preserve active 5s immunity records!)
    for (const [id, rec] of this.records.entries()) {
      if (!activeIds.has(id) && nowMs - rec.lastDamagedAt > 15_000 && nowMs >= rec.immuneUntil) {
        this.records.delete(id);
      }
    }
  }

  public getTargetRecord(targetId: number): TargetHealthRecord | undefined {
    return this.records.get(targetId);
  }

  /**
   * Applies a single shot hit to a detected live camera human target.
   */
  public applyHit(
    hitResult: HitResult,
    weapon: WeaponCombatProfile,
    nowMs = performance.now(),
  ): DamageOutcome {
    const emptyMiss: DamageOutcome = {
      hit: false,
      zone: 'miss',
      targetId: null,
      damageApplied: 0,
      remainingHp: 0,
      maxHp: COMBAT_CONFIG.humanMaxHp,
      isHeadshot: false,
      isEliminated: false,
      isFirstBlood: false,
      pointsAwarded: 0,
      headshotBonusPoints: 0,
      streakBonusPoints: 0,
      continuousKillCount: this.continuousKillCount,
      streakTier: null,
      hitX: hitResult.hitX,
      hitY: hitResult.hitY,
      effectCenterX: hitResult.hitX,
      effectCenterY: hitResult.hitY,
      headSizePx: 48,
    };

    if (!hitResult.hit || !hitResult.target || hitResult.targetId === null || hitResult.zone === 'miss') {
      return emptyMiss;
    }

    const target = hitResult.target;
    let rec = this.records.get(target.id);
    if (!rec) {
      rec = {
        hp: COMBAT_CONFIG.humanMaxHp,
        maxHp: COMBAT_CONFIG.humanMaxHp,
        trailingHp: COMBAT_CONFIG.humanMaxHp,
        lifeState: 'alive',
        immuneStartedAt: 0,
        immuneUntil: 0,
        lastDamagedAt: 0,
      };
      this.records.set(target.id, rec);
    }

    // Strict 5.0-second immortality enforcement during [immuneStartedAt, immuneUntil):
    // ZERO damage, ZERO blood VFX, ZERO headshot/kill audio, ZERO duplicate kills/points!
    if (rec.lifeState === 'immune_respawn') {
      if (nowMs >= rec.immuneUntil) {
        rec.hp = COMBAT_CONFIG.humanMaxHp;
        rec.trailingHp = COMBAT_CONFIG.humanMaxHp;
        rec.lifeState = 'alive';
        rec.immuneStartedAt = 0;
        rec.immuneUntil = 0;
      } else {
        return {
          ...emptyMiss,
          wasBlockedByImmunity: true,
          targetId: target.id,
          remainingHp: 0,
        };
      }
    }

    const baseBodyDamage =
      weapon.bodyDamage ??
      WEAPON_HUMAN_BODY_DAMAGE[weapon.weaponId] ??
      COMBAT_CONFIG.defaultBodyDamage;

    let damage = 0;
    let isHeadshot = false;
    let isEliminated = false;

    if (hitResult.zone === 'headshot') {
      isHeadshot = true;
      damage = COMBAT_CONFIG.headshotInstantEliminate
        ? Math.max(COMBAT_CONFIG.headshotDamage, rec.hp)
        : Math.max(COMBAT_CONFIG.headshotDamage, weapon.headshotDamage ?? COMBAT_CONFIG.headshotDamage);
      rec.hp = 0;
      isEliminated = true;
    } else if (hitResult.zone === 'body') {
      damage = Math.max(1, Math.round(baseBodyDamage));
      rec.hp = Math.max(0, rec.hp - damage);
      isEliminated = rec.hp <= 0;
    } else {
      // limb
      damage = Math.max(1, Math.round(baseBodyDamage * COMBAT_CONFIG.limbDamageMultiplier));
      rec.hp = Math.max(0, rec.hp - damage);
      isEliminated = rec.hp <= 0;
    }

    rec.lastDamagedAt = nowMs;

    let pointsAwarded = 0;
    let headshotBonusPoints = 0;
    let streakBonusPoints = 0;
    let streakTier: KillStreakTier | null = null;
    let isFirstBlood = false;

    if (isEliminated) {
      rec.hp = 0;
      rec.lifeState = 'immune_respawn';
      rec.immuneStartedAt = nowMs;
      rec.immuneUntil = nowMs + COMBAT_CONFIG.eliminatedRespawnCooldownMs;

      isFirstBlood = this.totalMatchKills === 0;
      if (
        this.lastKillTimestamp > 0 &&
        nowMs - this.lastKillTimestamp <= COMBAT_CONFIG.streakWindowMs
      ) {
        this.continuousKillCount += 1;
      } else {
        this.continuousKillCount = 1;
      }
      this.spreeKillCount += 1;
      this.lastKillTimestamp = nowMs;
      this.totalMatchKills += 1;
      if (isHeadshot) this.totalHeadshots += 1;

      // Combine rapid multi-kill streak with current-life kill spree so performance callouts escalate cleanly
      const performanceRank = Math.max(this.continuousKillCount, this.spreeKillCount);
      streakTier = resolveKillStreakTier(performanceRank, isFirstBlood);
      const basePts = COMBAT_CONFIG.pointsPerBodyKill;
      headshotBonusPoints = isHeadshot
        ? COMBAT_CONFIG.pointsPerHeadshotKill - COMBAT_CONFIG.pointsPerBodyKill
        : 0;
      streakBonusPoints = streakTier.bonusPoints;
      pointsAwarded = basePts + headshotBonusPoints + streakBonusPoints;
    }

    // Mirror updated combat & 5-second immunity state onto TrackedTarget immediately
    target.hp = rec.hp;
    target.maxHp = rec.maxHp;
    target.trailingHp = rec.trailingHp;
    target.lifeState = rec.lifeState;
    target.immuneStartedAt = rec.immuneStartedAt;
    target.immuneUntil = rec.immuneUntil;
    target.eliminatedUntil = rec.immuneUntil;
    target.lastDamagedAt = rec.lastDamagedAt;

    const headSizePx = Math.max(target.headBox.width, target.headBox.height, 36);
    const outcome: DamageOutcome = {
      hit: true,
      zone: hitResult.zone,
      targetId: target.id,
      damageApplied: isHeadshot ? COMBAT_CONFIG.headshotDamage : damage,
      remainingHp: rec.hp,
      maxHp: rec.maxHp,
      isHeadshot,
      isEliminated,
      isFirstBlood,
      pointsAwarded,
      headshotBonusPoints,
      streakBonusPoints,
      continuousKillCount: Math.max(this.continuousKillCount, this.spreeKillCount),
      streakTier,
      hitX: hitResult.hitX,
      hitY: hitResult.hitY,
      effectCenterX: isHeadshot ? target.headBox.centerX : hitResult.hitX,
      effectCenterY: isHeadshot ? target.headBox.centerY : hitResult.hitY,
      headSizePx,
    };

    if (isEliminated && streakTier && pointsAwarded > 0) {
      this.callbacks.onPointsAwarded?.({
        pointsAwarded,
        isHeadshot,
        streakTier,
        outcome,
      });
    }
    this.callbacks.onDamageOutcome?.(outcome, weapon);

    return outcome;
  }

  /**
   * Aggregates multi-pellet shotgun hits cleanly onto each struck target so a point-blank
   * shotgun blast applies full combined damage cleanly without triggering duplicate kills.
   */
  public applyShotgunPellets(
    pelletHits: ReadonlyArray<HitResult>,
    weapon: WeaponCombatProfile,
    nowMs = performance.now(),
  ): DamageOutcome | null {
    const valid = pelletHits.filter((h) => h.hit && h.target && h.targetId !== null);
    if (valid.length === 0) return null;

    // Pick primary target (prioritize any headshot pellet, else most pellets hit)
    const headshotHit = valid.find((h) => h.zone === 'headshot');
    if (headshotHit) {
      return this.applyHit(headshotHit, weapon, nowMs);
    }

    const totalPellets = Math.max(1, weapon.pelletCount ?? pelletHits.length);
    const primary = valid[0]!;
    const matchingHits = valid.filter((h) => h.targetId === primary.targetId);
    const fullBodyDamage =
      weapon.bodyDamage ??
      WEAPON_HUMAN_BODY_DAMAGE[weapon.weaponId] ??
      COMBAT_CONFIG.defaultBodyDamage;
    const scaledDamage = Math.max(
      18,
      Math.round((fullBodyDamage * matchingHits.length) / totalPellets),
    );

    return this.applyHit(
      primary,
      {
        ...weapon,
        bodyDamage: scaledDamage,
      },
      nowMs,
    );
  }

  public reset(): void {
    this.records.clear();
    this.continuousKillCount = 0;
    this.spreeKillCount = 0;
    this.lastKillTimestamp = 0;
    this.totalMatchKills = 0;
    this.totalHeadshots = 0;
  }
}
