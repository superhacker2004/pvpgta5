import type {
  CharacterAppearance,
  ClientMessage,
  EconomySnapshot,
  EmoteId,
  HatStyle,
  MapId,
  MatchMode,
  MatchStateSnapshot,
  PickupKind,
  PlayerPose,
  PlayerStateSnapshot,
  ServerMessage,
} from '../../shared/protocol.ts';
import type { AttachmentId, HitZone, ThrowableId, WeaponId } from '../../shared/weapons.ts';

export interface MultiplayerCallbacks {
  onWelcome: (
    myId: string,
    players: PlayerStateSnapshot[],
    economy: EconomySnapshot,
    match: MatchStateSnapshot,
  ) => void;
  onState: (players: PlayerStateSnapshot[], match: MatchStateSnapshot) => void;
  onPlayerJoined: (player: PlayerStateSnapshot) => void;
  onPlayerLeft: (id: string) => void;
  onPlayerShoot: (msg: Extract<ServerMessage, { type: 'player_shoot' }>) => void;
  onPlayerHit: (msg: Extract<ServerMessage, { type: 'player_hit' }>) => void;
  onRespawn: (playerId: string, x: number, y: number, z: number) => void;
  onGrenadeThrown: (msg: Extract<ServerMessage, { type: 'grenade_thrown' }>) => void;
  onGrenadeExploded: (msg: Extract<ServerMessage, { type: 'grenade_exploded' }>) => void;
  onBarrelExploded: (msg: Extract<ServerMessage, { type: 'barrel_exploded' }>) => void;
  onEconomySync: (economy: EconomySnapshot, armor?: number, notice?: string) => void;
  onBandageApplied: (hp: number, bleeding: boolean) => void;
  onPickupCollected: (pickupId: string, kind: PickupKind, hp: number, bleeding: boolean) => void;
  onRoundEnded: (roundNumber: number, winnerName: string, winnerKills: number) => void;
  onConnectionChange: (connected: boolean) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private disposed = false;
  private lastJoinPayload: {
    name: string;
    jacketColor: string;
    hatStyle: HatStyle;
    appearance?: CharacterAppearance;
  } | null = null;
  private readonly callbacks: MultiplayerCallbacks;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
    this.connect();
  }

  private connect(): void {
    if (this.disposed) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.callbacks.onConnectionChange(true);
        if (this.lastJoinPayload) {
          this.send({ type: 'join', ...this.lastJoinPayload });
        }
      });

      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as ServerMessage;
          this.dispatch(msg);
        } catch {
          // Игнорируем некорректные сообщения
        }
      });

      ws.addEventListener('close', () => {
        this.callbacks.onConnectionChange(false);
        this.scheduleReconnect();
      });

      ws.addEventListener('error', () => {
        this.callbacks.onConnectionChange(false);
      });
    } catch {
      this.callbacks.onConnectionChange(false);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2000);
  }

  private dispatch(msg: ServerMessage): void {
    switch (msg.type) {
      case 'welcome':
        this.callbacks.onWelcome(msg.id, msg.players, msg.economy, msg.match);
        break;
      case 'state':
        this.callbacks.onState(msg.players, msg.match);
        break;
      case 'player_joined':
        this.callbacks.onPlayerJoined(msg.player);
        break;
      case 'player_left':
        this.callbacks.onPlayerLeft(msg.id);
        break;
      case 'player_shoot':
        this.callbacks.onPlayerShoot(msg);
        break;
      case 'player_hit':
        this.callbacks.onPlayerHit(msg);
        break;
      case 'respawn':
        this.callbacks.onRespawn(msg.playerId, msg.x, msg.y, msg.z);
        break;
      case 'grenade_thrown':
        this.callbacks.onGrenadeThrown(msg);
        break;
      case 'grenade_exploded':
        this.callbacks.onGrenadeExploded(msg);
        break;
      case 'barrel_exploded':
        this.callbacks.onBarrelExploded(msg);
        break;
      case 'economy_sync':
        this.callbacks.onEconomySync(msg.economy, msg.armor, msg.notice);
        break;
      case 'bandage_applied':
        this.callbacks.onBandageApplied(msg.hp, msg.bleeding);
        break;
      case 'pickup_collected':
        this.callbacks.onPickupCollected(msg.pickupId, msg.kind, msg.hp, msg.bleeding);
        break;
      case 'round_ended':
        this.callbacks.onRoundEnded(msg.roundNumber, msg.winnerName, msg.winnerKills);
        break;
    }
  }

  public join(
    name: string,
    jacketColor: string,
    hatStyle: HatStyle = 'beanie',
    appearance?: CharacterAppearance,
  ): void {
    this.lastJoinPayload = { name, jacketColor, hatStyle, appearance };
    this.send({ type: 'join', name, jacketColor, hatStyle, appearance });
  }

  public sendUpdate(payload: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    pose: PlayerPose;
    vx: number;
    vy: number;
    vz: number;
    isAiming: boolean;
    inCover: boolean;
    peekOffset: number;
    weaponId: WeaponId;
    attachments: AttachmentId[];
    emoteId?: EmoteId | null;
  }): void {
    this.send({ type: 'update', ...payload });
  }

  public sendShoot(
    weaponId: WeaponId,
    suppressed: boolean,
    origin: [number, number, number],
    dir: [number, number, number],
    lastBullet: boolean,
  ): void {
    this.send({ type: 'shoot', weaponId, suppressed, origin, dir, lastBullet });
  }

  public sendHitReport(
    targetId: string,
    weaponId: WeaponId,
    zone: HitZone,
    lastBullet: boolean,
    pelletsHit = 1,
  ): void {
    this.send({ type: 'hit_report', targetId, weaponId, zone, lastBullet, pelletsHit });
  }

  public sendMeleeHit(targetId: string, zone: HitZone): void {
    this.send({ type: 'melee_hit', targetId, zone });
  }

  public sendThrowGrenade(
    kind: ThrowableId,
    origin: [number, number, number],
    vel: [number, number, number],
  ): void {
    this.send({ type: 'throw_grenade', kind, origin, vel });
  }

  public sendExplodeGrenade(kind: ThrowableId, x: number, y: number, z: number): void {
    this.send({ type: 'explode_grenade', kind, x, y, z });
  }

  public sendBuyItem(
    itemType: 'weapon' | 'attachment' | 'throwable' | 'bandage' | 'armor',
    itemId: string,
  ): void {
    this.send({ type: 'buy_item', itemType, itemId });
  }

  public sendUseBandage(): void {
    this.send({ type: 'use_bandage' });
  }

  public sendTargetDestroyed(headshot: boolean): void {
    this.send({ type: 'target_destroyed', headshot });
  }

  public sendToggleBots(enabled: boolean): void {
    this.send({ type: 'toggle_bots', enabled });
  }

  public sendSwitchMap(mapId: MapId): void {
    this.send({ type: 'switch_map', mapId });
  }

  public sendSwitchMode(mode: MatchMode): void {
    this.send({ type: 'switch_mode', mode });
  }

  public sendCollectPickup(pickupId: string): void {
    this.send({ type: 'collect_pickup', pickupId });
  }

  public sendBarrelHit(barrelId: string, damage: number): void {
    this.send({ type: 'barrel_hit', barrelId, damage });
  }

  public sendVehicleToggle(): void {
    this.send({ type: 'vehicle_toggle' });
  }

  public sendVehicleUpdate(
    vehicleId: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
  ): void {
    this.send({ type: 'vehicle_update', vehicleId, x, y, z, yaw });
  }

  private send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public dispose(): void {
    this.disposed = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}
