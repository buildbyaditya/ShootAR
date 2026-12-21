/**
 * Colyseus 0.18 room-code client scaffold for 2-4p FFA and 3v3 Teams.
 * Install `@colyseus/sdk` and point `serverUrl` to your WSS Colyseus backend.
 */
export interface ShotClaimPayload {
  seq: number;
  weaponId: string;
  hitZone: 'head' | 'torso';
  targetColorId: string;
  clientTimeMs: number;
}

export class RoomClient {
  private serverUrl: string;
  private roomCode: string | null = null;
  private seq = 0;

  constructor(serverUrl = 'wss://localhost:2567') {
    this.serverUrl = serverUrl;
  }

  async joinOrCreateByCode(code: string, mode: 'ffa' | 'teams', evenFooting = false): Promise<string> {
    const normalized = code.trim().toUpperCase().slice(0, 4);
    this.roomCode = normalized;
    console.info(`[RoomClient] Ready to connect to ${this.serverUrl} | code=${normalized} mode=${mode} evenFooting=${evenFooting}`);
    return normalized;
  }

  sendShotClaim(claim: Omit<ShotClaimPayload, 'seq' | 'clientTimeMs'>): ShotClaimPayload {
    const packet: ShotClaimPayload = {
      ...claim,
      seq: ++this.seq,
      clientTimeMs: Date.now(),
    };
    if (this.roomCode) {
      // Forward to Colyseus room.send('shot_claim', packet)
    }
    return packet;
  }
}
