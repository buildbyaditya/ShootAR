import * as THREE from 'three';

export interface WeaponSpec {
  id: string;
  name: string;
  damage: number;
  rpm: number;
  mag: number;
  reloadMs: number;
  recoilPitch: number;
  recoilYaw: number;
  tracerColor: string;
}

export const STARTER_LOADOUT: [WeaponSpec, WeaponSpec] = [
  { id: 'viper', name: 'Viper', damage: 25, rpm: 306, mag: 17, reloadMs: 1250, recoilPitch: 0.018, recoilYaw: 0.005, tracerColor: '#00F0FF' },
  { id: 'hornet', name: 'Hornet', damage: 11, rpm: 698, mag: 30, reloadMs: 1450, recoilPitch: 0.013, recoilYaw: 0.008, tracerColor: '#22D3EE' },
];

export class WeaponSystem {
  private loadout: [WeaponSpec, WeaponSpec];
  private activeSlot: 0 | 1 = 0;
  private ammo: [number, number];
  private lastShotTime = 0;
  private reloading = false;
  private recoilOffset = new THREE.Vector2();

  constructor(loadout: [WeaponSpec, WeaponSpec] = STARTER_LOADOUT) {
    this.loadout = loadout;
    this.ammo = [loadout[0].mag, loadout[1].mag];
  }

  get active(): WeaponSpec {
    return this.loadout[this.activeSlot];
  }

  get currentAmmo(): number {
    return this.ammo[this.activeSlot];
  }

  swap(): WeaponSpec {
    this.reloading = false;
    this.activeSlot = this.activeSlot === 0 ? 1 : 0;
    return this.active;
  }

  canFire(nowMs: number): boolean {
    if (this.reloading) return false;
    const minInterval = 60000 / this.active.rpm;
    return nowMs - this.lastShotTime >= minInterval && this.ammo[this.activeSlot] > 0;
  }

  fire(nowMs: number, onAutoReloadDone?: () => void): boolean {
    if (!this.canFire(nowMs)) return false;
    this.lastShotTime = nowMs;
    this.ammo[this.activeSlot] -= 1;

    // Real recoil kick & horizontal jitter
    this.recoilOffset.y += this.active.recoilPitch;
    this.recoilOffset.x += (Math.random() - 0.5) * 2 * this.active.recoilYaw;

    // v8.0.2 auto-refill magazines when running dry
    if (this.ammo[this.activeSlot] === 0) {
      this.reloading = true;
      const slot = this.activeSlot;
      window.setTimeout(() => {
        this.ammo[slot] = this.loadout[slot].mag;
        this.reloading = false;
        onAutoReloadDone?.();
      }, this.active.reloadMs);
    }
    return true;
  }

  update(dt: number): THREE.Vector2 {
    const damping = Math.exp(-10 * dt);
    this.recoilOffset.multiplyScalar(damping);
    return this.recoilOffset;
  }
}
