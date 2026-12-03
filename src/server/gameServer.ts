import type { WebSocket, WebSocketServer } from 'ws';
import {
  type BackpackStyle,
  type BarrelSnapshot,
  type CharacterAppearance,
  type ClientMessage,
  DEFAULT_APPEARANCE,
  EMOTES,
  type EconomySnapshot,
  type EmoteId,
  type GlassesStyle,
  type HatStyle,
  type MapId,
  type MatchMode,
  type MatchStateSnapshot,
  PHYSICS_CONSTANTS,
  type PickupKind,
  type PickupSnapshot,
  type PlayerStateSnapshot,
  SPAWN_POINTS,
  type ServerMessage,
  type TeamId,
  type TorsoStyle,
  type VehicleKind,
  type VehicleSnapshot,
  type WeatherPhase,
} from '../shared/protocol.ts';
import {
  ARMOR_PRICE,
  ATTACHMENTS,
  BANDAGE_PRICE,
  THROWABLES,
  WEAPONS,
  calculateZoneDamage,
  type AttachmentId,
  type HitZone,
  type ThrowableId,
  type WeaponId,
} from '../shared/weapons.ts';

interface ConnectedClient {
  id: string;
  ws: WebSocket;
  state: PlayerStateSnapshot;
  economy: EconomySnapshot;
  lastUpdateMs: number;
  lastShotMs: number;
  lastTargetAwardMs: number;
  bleedTicksLeft: number;
  respawnLeftSec: number;
  pendingExplosions: ThrowableId[];
}

interface BotRaider {
  id: string;
  state: PlayerStateSnapshot;
  waypointIndex: number;
  fireCooldown: number;
  respawnTimer: number;
  pauseTimer: number;
  waypoints: ReadonlyArray<readonly [number, number]>;
}

interface PickupState {
  id: string;
  kind: PickupKind;
  x: number;
  y: number;
  z: number;
  respawnLeft: number;
}

interface BarrelState {
  id: string;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  respawnLeft: number;
}

interface VehicleState {
  id: string;
  kind: VehicleKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  driverId: string | null;
  color: string;
}

interface HazardZone {
  kind: 'smoke' | 'molotov';
  x: number;
  y: number;
  z: number;
  radius: number;
  timeLeft: number;
  ownerId: string;
  ownerName: string;
  ownerTeam: TeamId;
}

const JACKET_PALETTE = ['#2b4c7e', '#8f2d38', '#2f6f5e', '#b5651d', '#514275'];
const ROUND_DURATION_SEC = 180;
const VALID_HATS: readonly HatStyle[] = [
  'none',
  'beanie',
  'ushanka',
  'helmet',
  'balaclava',
  'cap',
  'pompadour',
  'visor_cap',
];
const VALID_GLASSES: readonly GlassesStyle[] = ['none', 'ski_goggles', 'aviators', 'neon_visor'];
const VALID_TORSO: readonly TorsoStyle[] = ['parka', 'hawaiian', 'tactical', 'hoodie'];
const VALID_BACKPACK: readonly BackpackStyle[] = ['none', 'tactical', 'duffel', 'jetpack'];

const MAP_SPAWN_POINTS: Record<MapId, ReadonlyArray<readonly [number, number, number]>> = {
  plaza: SPAWN_POINTS,
  mountain: SPAWN_POINTS,
  vice_beach: [
    [-2, 0, -34],
    [-2, 0, 34],
    [-38, 0, 0],
    [12, 0, -24],
    [12, 0, 28],
    [34, 0, -10],
    [34, 0, 1],
    [28, 0, -38],
  ],
  vice_downtown: [
    [-16, 0, -14],
    [16, 0, -14],
    [-16, 0, 34],
    [16, 0, 34],
    [-35, 0, 14],
    [35, 0, 14],
    [0, 0, -44],
    [0, 0, 46],
  ],
};

const PICKUPS_BY_MAP: Record<
  MapId,
  Array<{ id: string; kind: PickupKind; x: number; y: number; z: number }>
> = {
  plaza: [
    { id: 'plaza_ammo_1', kind: 'ammo', x: 0, y: 0.65, z: -12 },
    { id: 'plaza_medkit_1', kind: 'medkit', x: -14, y: 0.65, z: 0 },
    { id: 'plaza_ammo_2', kind: 'ammo', x: 14, y: 0.65, z: 0 },
    { id: 'plaza_medkit_2', kind: 'medkit', x: 0, y: 0.65, z: 18 },
    { id: 'plaza_ammo_3', kind: 'ammo', x: -42, y: 0.65, z: -32 },
    { id: 'plaza_medkit_3', kind: 'medkit', x: 42, y: 0.65, z: 32 },
  ],
  mountain: [
    { id: 'mnt_ammo_1', kind: 'ammo', x: 0, y: 1.15, z: 0 },
    { id: 'mnt_medkit_1', kind: 'medkit', x: -14, y: 0.65, z: 20 },
    { id: 'mnt_ammo_2', kind: 'ammo', x: -15, y: 6.75, z: -12 },
    { id: 'mnt_medkit_2', kind: 'medkit', x: 15, y: 6.75, z: -12 },
    { id: 'mnt_ammo_3', kind: 'ammo', x: 44, y: 5.15, z: -28 },
    { id: 'mnt_medkit_3', kind: 'medkit', x: -46, y: 5.95, z: -24 },
  ],
  vice_beach: [
    { id: 'vb_ammo_1', kind: 'ammo', x: 2, y: 0.65, z: 0 },
    { id: 'vb_medkit_1', kind: 'medkit', x: -14, y: 0.65, z: 14 },
    { id: 'vb_ammo_2', kind: 'ammo', x: 56, y: 1.4, z: 0 },
    { id: 'vb_medkit_2', kind: 'medkit', x: 20, y: 0.85, z: -14 },
    { id: 'vb_ammo_3', kind: 'ammo', x: -38, y: 0.65, z: -14 },
    { id: 'vb_medkit_3', kind: 'medkit', x: 32, y: 0.65, z: 20 },
  ],
  vice_downtown: [
    { id: 'vd_ammo_1', kind: 'ammo', x: 0, y: 0.65, z: -8 },
    { id: 'vd_medkit_1', kind: 'medkit', x: -16, y: 0.65, z: 14 },
    { id: 'vd_ammo_2', kind: 'ammo', x: 0, y: 5.65, z: -27 },
    { id: 'vd_medkit_2', kind: 'medkit', x: 16, y: 0.65, z: 14 },
    { id: 'vd_ammo_3', kind: 'ammo', x: -34, y: 0.65, z: -14 },
    { id: 'vd_medkit_3', kind: 'medkit', x: 52, y: 0.65, z: -17 },
  ],
};

const BARRELS_BY_MAP: Record<
  MapId,
  Array<{ id: string; x: number; y: number; z: number }>
> = {
  plaza: [
    { id: 'plaza_bar_1', x: -8.5, y: 0, z: -13.5 },
    { id: 'plaza_bar_2', x: 12.5, y: 0, z: -6.5 },
    { id: 'plaza_bar_3', x: -12.5, y: 0, z: 12.5 },
    { id: 'plaza_bar_4', x: 12.5, y: 0, z: 12.5 },
    { id: 'plaza_bar_5', x: -38, y: 0, z: -4 },
    { id: 'plaza_bar_6', x: 38, y: 0, z: 4 },
  ],
  mountain: [
    { id: 'mnt_bar_1', x: -11.5, y: 0, z: -7.5 },
    { id: 'mnt_bar_2', x: 11.5, y: 0, z: -7.5 },
    { id: 'mnt_bar_3', x: -14.5, y: 0, z: 11.5 },
    { id: 'mnt_bar_4', x: 14.5, y: 0, z: 11.5 },
    { id: 'mnt_bar_5', x: 32, y: 0, z: -24 },
    { id: 'mnt_bar_6', x: -34, y: 0, z: -18 },
  ],
  vice_beach: [
    { id: 'vb_bar_1', x: 5, y: 0, z: -16 },
    { id: 'vb_bar_2', x: 15, y: 0, z: 5 },
    { id: 'vb_bar_3', x: 31, y: 0, z: -18 },
    { id: 'vb_bar_4', x: -13, y: 0, z: -10 },
    { id: 'vb_bar_5', x: -36, y: 0, z: 14 },
  ],
  vice_downtown: [
    { id: 'vd_bar_1', x: -10, y: 0, z: -10 },
    { id: 'vd_bar_2', x: 10, y: 0, z: -10 },
    { id: 'vd_bar_3', x: -10, y: 0, z: 16 },
    { id: 'vd_bar_4', x: 10, y: 0, z: 16 },
    { id: 'vd_bar_5', x: 34, y: 0, z: 24 },
  ],
};

const VEHICLES_BY_MAP: Record<
  MapId,
  Array<{ id: string; kind: VehicleKind; x: number; y: number; z: number; yaw: number; color: string }>
> = {
  plaza: [
    { id: 'car_sedan_1', kind: 'sedan', x: -2.4, y: 0, z: -15.5, yaw: Math.PI + 0.14, color: '#8f2d38' },
    { id: 'car_suv_1', kind: 'suv', x: 15.5, y: 0, z: 2.3, yaw: Math.PI / 2 - 0.18, color: '#2b4c7e' },
    { id: 'car_pickup_1', kind: 'pickup', x: -16.0, y: 0, z: 2.5, yaw: -Math.PI / 2 + 0.1, color: '#3b5c49' },
    { id: 'car_suv_2', kind: 'suv', x: 34.0, y: 0, z: -2.8, yaw: Math.PI / 2, color: '#b5651d' },
    { id: 'snow_1', kind: 'snowmobile', x: -8.5, y: 0, z: 12.5, yaw: 0.45, color: '#d97706' },
    { id: 'snow_2', kind: 'snowmobile', x: 10.5, y: 0, z: -36.0, yaw: -2.6, color: '#0284c7' },
  ],
  mountain: [
    { id: 'car_pickup_1', kind: 'pickup', x: 24.0, y: 0, z: 2.0, yaw: -0.35, color: '#3b5c49' },
    { id: 'car_suv_1', kind: 'suv', x: -32.0, y: 0, z: -14.0, yaw: 0.85, color: '#2b4c7e' },
    { id: 'snow_1', kind: 'snowmobile', x: -6.5, y: 0, z: 14.5, yaw: 0.3, color: '#dc2626' },
    { id: 'snow_2', kind: 'snowmobile', x: 8.5, y: 0, z: 14.5, yaw: -0.3, color: '#0284c7' },
  ],
  vice_beach: [
    { id: 'vb_infernus_1', kind: 'sports', x: 1.5, y: 0, z: -20.0, yaw: 0.05, color: '#f43f5e' },
    { id: 'vb_cabrio_1', kind: 'convertible', x: -4.5, y: 0, z: 18.0, yaw: Math.PI - 0.05, color: '#06b6d4' },
    { id: 'vb_sports_2', kind: 'sports', x: -26.0, y: 0, z: -1.8, yaw: Math.PI / 2, color: '#facc15' },
    { id: 'vb_cabrio_2', kind: 'convertible', x: 1.8, y: 0, z: 30.0, yaw: -0.2, color: '#ec4899' },
  ],
  vice_downtown: [
    { id: 'vd_cheetah_1', kind: 'sports', x: -2.5, y: 0, z: -15.5, yaw: Math.PI / 2, color: '#22d3ee' },
    { id: 'vd_cabrio_1', kind: 'convertible', x: 34.0, y: 0, z: 6.0, yaw: 0.05, color: '#f472b6' },
    { id: 'vd_sports_2', kind: 'sports', x: -34.0, y: 0, z: 20.0, yaw: Math.PI, color: '#a855f7' },
    { id: 'vd_suv_1', kind: 'suv', x: 14.0, y: 0, z: -40.0, yaw: -Math.PI / 2, color: '#0f172a' },
  ],
};

export class WinterGameServer {
  private readonly clients = new Map<string, ConnectedClient>();
  private readonly bots = new Map<string, BotRaider>();
  private readonly wss: WebSocketServer;
  private broadcastTimer: ReturnType<typeof setInterval> | null = null;
  private statusTimer: ReturnType<typeof setInterval> | null = null;
  private nextClientNum = 1;

  private roundNumber = 1;
  private timeLeftSec = ROUND_DURATION_SEC;
  private weather: WeatherPhase = 'snowfall';
  private blizzardLevel = 0.35;
  private botsEnabled = true;
  private mapId: MapId = 'plaza';
  private mode: MatchMode = 'ffa';
  private blueScore = 0;
  private redScore = 0;

  private pickups: PickupState[] = [];
  private barrels: BarrelState[] = [];
  private vehicles: VehicleState[] = [];
  private hazardZones: HazardZone[] = [];

  constructor(wss: WebSocketServer) {
    this.wss = wss;
    this.resetMapProps();
    this.spawnBots();
    this.setup();
  }

  private resetMapProps(): void {
    this.pickups = PICKUPS_BY_MAP[this.mapId].map((p) => ({
      ...p,
      respawnLeft: 0,
    }));
    this.barrels = BARRELS_BY_MAP[this.mapId].map((b) => ({
      ...b,
      hp: 60,
      maxHp: 60,
      respawnLeft: 0,
    }));
    this.vehicles = VEHICLES_BY_MAP[this.mapId].map((v) => ({
      ...v,
      driverId: null,
    }));
    this.hazardZones = [];
    for (const c of this.clients.values()) {
      c.state.vehicleId = null;
    }
  }

  private sanitizeHatStyle(raw: unknown): HatStyle {
    return typeof raw === 'string' && (VALID_HATS as readonly string[]).includes(raw)
      ? (raw as HatStyle)
      : 'beanie';
  }

  private sanitizeHex(raw: unknown, fallback: string): string {
    return typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : fallback;
  }

  private sanitizeAppearance(raw: unknown, fallbackJacket: string, fallbackHat: HatStyle): CharacterAppearance {
    const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<CharacterAppearance>;
    return {
      skinTone: this.sanitizeHex(src.skinTone, DEFAULT_APPEARANCE.skinTone),
      hatStyle:
        typeof src.hatStyle === 'string' && (VALID_HATS as readonly string[]).includes(src.hatStyle)
          ? (src.hatStyle as HatStyle)
          : fallbackHat,
      hatColor: this.sanitizeHex(src.hatColor, DEFAULT_APPEARANCE.hatColor),
      glassesStyle:
        typeof src.glassesStyle === 'string' &&
        (VALID_GLASSES as readonly string[]).includes(src.glassesStyle)
          ? (src.glassesStyle as GlassesStyle)
          : DEFAULT_APPEARANCE.glassesStyle,
      torsoStyle:
        typeof src.torsoStyle === 'string' &&
        (VALID_TORSO as readonly string[]).includes(src.torsoStyle)
          ? (src.torsoStyle as TorsoStyle)
          : DEFAULT_APPEARANCE.torsoStyle,
      jacketColor: this.sanitizeHex(src.jacketColor, fallbackJacket),
      scarfColor: this.sanitizeHex(src.scarfColor, DEFAULT_APPEARANCE.scarfColor),
      glovesColor: this.sanitizeHex(src.glovesColor, DEFAULT_APPEARANCE.glovesColor),
      pantsColor: this.sanitizeHex(src.pantsColor, DEFAULT_APPEARANCE.pantsColor),
      bootsColor: this.sanitizeHex(src.bootsColor, DEFAULT_APPEARANCE.bootsColor),
      backpackStyle:
        typeof src.backpackStyle === 'string' &&
        (VALID_BACKPACK as readonly string[]).includes(src.backpackStyle)
          ? (src.backpackStyle as BackpackStyle)
          : DEFAULT_APPEARANCE.backpackStyle,
      backpackColor: this.sanitizeHex(src.backpackColor, DEFAULT_APPEARANCE.backpackColor),
    };
  }

  private assignTeams(): void {
    if (this.mode === 'ffa') {
      for (const c of this.clients.values()) c.state.team = 'ffa';
      for (const b of this.bots.values()) b.state.team = 'ffa';
      return;
    }

    let idx = 0;
    for (const c of this.clients.values()) {
      c.state.team = idx % 2 === 0 ? 'blue' : 'red';
      idx++;
    }
    for (const b of this.bots.values()) {
      b.state.team = b.id === 'bot_raider_1' ? 'red' : 'blue';
    }
  }

  private areAllies(a: TeamId, b: TeamId): boolean {
    return this.mode === 'tdm' && a !== 'ffa' && a === b;
  }

  private isInsideSmoke(x: number, z: number): boolean {
    for (const hz of this.hazardZones) {
      if (hz.kind === 'smoke' && hz.timeLeft > 0) {
        if (Math.hypot(x - hz.x, z - hz.z) <= hz.radius) return true;
      }
    }
    return false;
  }

  private spawnBots(): void {
    this.bots.clear();
    if (!this.botsEnabled) return;

    const defs: Array<{
      id: string;
      name: string;
      weaponId: WeaponId;
      color: string;
      hatStyle: HatStyle;
      team: TeamId;
      appearance?: CharacterAppearance;
      waypoints: ReadonlyArray<readonly [number, number]>;
    }> =
      this.mapId === 'vice_beach'
        ? [
            {
              id: 'bot_raider_1',
              name: 'Сонни «Майами»',
              weaponId: 'pp_vityaz',
              color: '#ec4899',
              hatStyle: 'pompadour',
              team: this.mode === 'tdm' ? 'red' : 'ffa',
              appearance: {
                ...DEFAULT_APPEARANCE,
                hatStyle: 'pompadour',
                hatColor: '#2d1e14',
                glassesStyle: 'aviators',
                torsoStyle: 'hawaiian',
                jacketColor: '#ec4899',
                scarfColor: '#22d3ee',
                pantsColor: '#f5f0e1',
                bootsColor: '#ffffff',
                backpackStyle: 'none',
              },
              waypoints: [
                [-4, -22],
                [10, -22],
                [10, 22],
                [-4, 22],
              ],
            },
            {
              id: 'bot_raider_2',
              name: 'Агент «Неон»',
              weaponId: 'ak_winter',
              color: '#06b6d4',
              hatStyle: 'visor_cap',
              team: this.mode === 'tdm' ? 'blue' : 'ffa',
              appearance: {
                ...DEFAULT_APPEARANCE,
                hatStyle: 'visor_cap',
                hatColor: '#0891b2',
                glassesStyle: 'neon_visor',
                torsoStyle: 'hoodie',
                jacketColor: '#06b6d4',
                scarfColor: '#f472b6',
                pantsColor: '#1e293b',
                backpackStyle: 'duffel',
              },
              waypoints: [
                [27, -20],
                [27, 20],
                [38, 18],
                [38, -16],
              ],
            },
          ]
        : this.mapId === 'vice_downtown'
          ? [
              {
                id: 'bot_raider_1',
                name: 'Синдикат «Неон»',
                weaponId: 'ak_winter',
                color: '#a855f7',
                hatStyle: 'visor_cap',
                team: this.mode === 'tdm' ? 'red' : 'ffa',
                appearance: {
                  ...DEFAULT_APPEARANCE,
                  hatStyle: 'visor_cap',
                  hatColor: '#7e22ce',
                  glassesStyle: 'neon_visor',
                  torsoStyle: 'tactical',
                  jacketColor: '#a855f7',
                  scarfColor: '#22d3ee',
                  backpackStyle: 'jetpack',
                },
                waypoints: [
                  [-16, -13],
                  [16, -13],
                  [16, 15],
                  [-16, 15],
                ],
              },
              {
                id: 'bot_raider_2',
                name: 'Кобра «86»',
                weaponId: 'saiga_metel',
                color: '#f43f5e',
                hatStyle: 'pompadour',
                team: this.mode === 'tdm' ? 'blue' : 'ffa',
                appearance: {
                  ...DEFAULT_APPEARANCE,
                  hatStyle: 'pompadour',
                  hatColor: '#18181b',
                  glassesStyle: 'aviators',
                  torsoStyle: 'hawaiian',
                  jacketColor: '#f43f5e',
                  scarfColor: '#facc15',
                  pantsColor: '#f8fafc',
                  backpackStyle: 'duffel',
                },
                waypoints: [
                  [-34, -14],
                  [34, -14],
                  [34, 34],
                  [-34, 34],
                ],
              },
            ]
          : this.mapId === 'mountain'
            ? [
                {
                  id: 'bot_raider_1',
                  name: 'Рейдер «Буран»',
                  weaponId: 'pkm_buran',
                  color: '#8f2d38',
                  hatStyle: 'ushanka',
                  team: this.mode === 'tdm' ? 'red' : 'ffa',
                  waypoints: [
                    [-14, 20],
                    [14, 20],
                    [26, -18],
                    [-26, -18],
                  ],
                },
                {
                  id: 'bot_raider_2',
                  name: 'Рейдер «Тень»',
                  weaponId: 'pp_vityaz',
                  color: '#2b4c7e',
                  hatStyle: 'balaclava',
                  team: this.mode === 'tdm' ? 'blue' : 'ffa',
                  waypoints: [
                    [28, -2],
                    [24, 24],
                    [-24, 24],
                    [-28, -2],
                  ],
                },
              ]
            : [
                {
                  id: 'bot_raider_1',
                  name: 'Рейдер «Буран»',
                  weaponId: 'ak_winter',
                  color: '#8f2d38',
                  hatStyle: 'ushanka',
                  team: this.mode === 'tdm' ? 'red' : 'ffa',
                  waypoints: [
                    [-13, -13],
                    [13, -13],
                    [32, 6],
                    [-32, 7],
                  ],
                },
                {
                  id: 'bot_raider_2',
                  name: 'Рейдер «Тень»',
                  weaponId: 'pp_vityaz',
                  color: '#2b4c7e',
                  hatStyle: 'balaclava',
                  team: this.mode === 'tdm' ? 'blue' : 'ffa',
                  waypoints: [
                    [14, 14],
                    [-14, 14],
                    [-10, -32],
                    [10, -32],
                  ],
                },
              ];

    for (const def of defs) {
      const start = def.waypoints[0];
      this.bots.set(def.id, {
        id: def.id,
        waypointIndex: 1,
        fireCooldown: 1.5,
        respawnTimer: 0,
        pauseTimer: 0,
        waypoints: def.waypoints,
        state: {
          id: def.id,
          name: def.name,
          isBot: true,
          team: def.team,
          x: start[0],
          y: 0,
          z: start[1],
          yaw: 0,
          pitch: 0,
          pose: 'walk',
          vx: 0,
          vy: 0,
          vz: 0,
          hp: 100,
          maxHp: 100,
          armor: 0,
          maxArmor: 100,
          bleeding: false,
          isAiming: false,
          inCover: false,
          peekOffset: 0,
          jacketColor: def.color,
          hatStyle: def.hatStyle,
          appearance: def.appearance,
          weaponId: def.weaponId,
          attachments: [],
          fights: 0,
          kills: 0,
          deaths: 0,
          streak: 0,
          stunTimer: 0,
        },
      });
    }
  }

  private getMatchSnapshot(): MatchStateSnapshot {
    const pickups: PickupSnapshot[] = this.pickups.map((p) => ({
      id: p.id,
      kind: p.kind,
      x: p.x,
      y: p.y,
      z: p.z,
      active: p.respawnLeft <= 0,
    }));
    const barrels: BarrelSnapshot[] = this.barrels.map((b) => ({
      id: b.id,
      x: b.x,
      y: b.y,
      z: b.z,
      hp: b.hp,
      maxHp: b.maxHp,
      active: b.respawnLeft <= 0,
    }));
    const vehicles: VehicleSnapshot[] = this.vehicles.map((v) => ({
      id: v.id,
      kind: v.kind,
      x: v.x,
      y: v.y,
      z: v.z,
      yaw: v.yaw,
      driverId: v.driverId,
      color: v.color,
    }));
    return {
      roundNumber: this.roundNumber,
      timeLeftSec: this.timeLeftSec,
      weather: this.weather,
      blizzardLevel: this.blizzardLevel,
      botsEnabled: this.botsEnabled,
      mapId: this.mapId,
      mode: this.mode,
      blueScore: this.blueScore,
      redScore: this.redScore,
      pickups,
      barrels,
      vehicles,
    };
  }

  private getAllPlayersSnapshot(): PlayerStateSnapshot[] {
    const list: PlayerStateSnapshot[] = [];
    for (const c of this.clients.values()) list.push(c.state);
    if (this.botsEnabled) {
      for (const b of this.bots.values()) {
        if (b.respawnTimer <= 0) list.push(b.state);
      }
    }
    return list;
  }

  private setup(): void {
    this.wss.on('connection', (ws) => {
      const id = `p_${this.nextClientNum++}_${Math.random().toString(36).slice(2, 6)}`;
      const spawns = MAP_SPAWN_POINTS[this.mapId];
      const spawn = spawns[(this.nextClientNum - 1) % spawns.length];
      const defaultColor = JACKET_PALETTE[(this.nextClientNum - 1) % JACKET_PALETTE.length];

      const economy: EconomySnapshot = {
        fights: 400,
        ownedWeapons: ['ak_winter', 'pya_grach', 'ice_pick'],
        ownedAttachments: [],
        fragCount: 2,
        snowballCount: 3,
        smokeCount: 1,
        molotovCount: 1,
        bandages: 2,
      };

      const team: TeamId =
        this.mode === 'tdm' ? (this.clients.size % 2 === 0 ? 'blue' : 'red') : 'ffa';

      const initialState: PlayerStateSnapshot = {
        id,
        name: `Боец-${this.nextClientNum - 1}`,
        team,
        x: spawn[0],
        y: spawn[1],
        z: spawn[2],
        yaw: 0,
        pitch: 0,
        pose: 'idle',
        vx: 0,
        vy: 0,
        vz: 0,
        hp: 100,
        maxHp: 100,
        armor: 0,
        maxArmor: 100,
        bleeding: false,
        isAiming: false,
        inCover: false,
        peekOffset: 0,
        jacketColor: defaultColor,
        hatStyle: 'beanie',
        appearance: { ...DEFAULT_APPEARANCE, jacketColor: defaultColor },
        emoteId: null,
        isDead: false,
        weaponId: 'ak_winter',
        attachments: [],
        fights: economy.fights,
        kills: 0,
        deaths: 0,
        streak: 0,
        stunTimer: 0,
        vehicleId: null,
      };

      const client: ConnectedClient = {
        id,
        ws,
        state: initialState,
        economy,
        lastUpdateMs: Date.now(),
        lastShotMs: 0,
        lastTargetAwardMs: 0,
        bleedTicksLeft: 0,
        respawnLeftSec: 0,
        pendingExplosions: [],
      };
      this.clients.set(id, client);

      this.send(ws, {
        type: 'welcome',
        id,
        players: this.getAllPlayersSnapshot(),
        economy,
        match: this.getMatchSnapshot(),
      });

      this.broadcastExcept(id, {
        type: 'player_joined',
        player: initialState,
      });

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as ClientMessage;
          this.handleMessage(client, msg);
        } catch {
          // Игнорируем некорректные пакеты
        }
      });

      ws.on('close', () => {
        for (const v of this.vehicles) {
          if (v.driverId === id) v.driverId = null;
        }
        this.clients.delete(id);
        this.broadcast({ type: 'player_left', id });
      });
    });

    this.broadcastTimer = setInterval(() => {
      if (this.clients.size === 0) return;
      for (const client of this.clients.values()) {
        if (client.state.isDead && client.respawnLeftSec > 0) {
          client.respawnLeftSec = Math.max(0, client.respawnLeftSec - 0.05);
          if (client.respawnLeftSec <= 0) {
            this.respawnClient(client);
          }
        }
      }
      if (this.botsEnabled) {
        this.stepBots(0.05);
      }
      this.broadcast({
        type: 'state',
        players: this.getAllPlayersSnapshot(),
        match: this.getMatchSnapshot(),
      });
    }, 50);

    this.statusTimer = setInterval(() => {
      for (const client of this.clients.values()) {
        if (client.state.stunTimer > 0) {
          client.state.stunTimer = Math.max(0, client.state.stunTimer - 1);
        }
        if (client.bleedTicksLeft > 0 && client.state.hp > 0) {
          client.bleedTicksLeft--;
          client.state.hp = Math.max(1, client.state.hp - 2);
          client.state.bleeding = client.bleedTicksLeft > 0;
        } else if (client.state.bleeding) {
          client.state.bleeding = false;
        }
      }

      for (const pickup of this.pickups) {
        if (pickup.respawnLeft > 0) {
          pickup.respawnLeft = Math.max(0, pickup.respawnLeft - 1);
        }
      }

      for (const barrel of this.barrels) {
        if (barrel.respawnLeft > 0) {
          barrel.respawnLeft = Math.max(0, barrel.respawnLeft - 1);
          if (barrel.respawnLeft === 0) {
            barrel.hp = barrel.maxHp;
          }
        }
      }

      // Обработка активных дымовых завес и огня Молотова
      for (let i = this.hazardZones.length - 1; i >= 0; i--) {
        const hz = this.hazardZones[i];
        hz.timeLeft -= 1;
        if (hz.kind === 'molotov') {
          const ownerClient = this.clients.get(hz.ownerId);
          for (const c of this.clients.values()) {
            if (c.state.hp <= 0) continue;
            if (c.id !== hz.ownerId && this.areAllies(hz.ownerTeam, c.state.team)) continue;
            const d = Math.hypot(c.state.x - hz.x, c.state.z - hz.z);
            if (d <= hz.radius && c.state.y < hz.y + 2.5 && ownerClient) {
              this.applyDamageToTarget(
                ownerClient,
                c,
                14,
                'Молотов',
                'body',
                false,
                false,
                0,
                true,
              );
            }
          }
          if (ownerClient && this.botsEnabled) {
            for (const b of this.bots.values()) {
              if (b.respawnTimer > 0 || this.areAllies(hz.ownerTeam, b.state.team)) continue;
              const d = Math.hypot(b.state.x - hz.x, b.state.z - hz.z);
              if (d <= hz.radius) {
                this.applyDamageToBot(ownerClient, b, 16, 'Молотов', 'body', false, 0);
              }
            }
          }
        }
        if (hz.timeLeft <= 0) {
          this.hazardZones.splice(i, 1);
        }
      }

      if (this.clients.size > 0) {
        this.timeLeftSec--;
        const phase = this.timeLeftSec % 90;
        if (phase > 60) {
          this.weather = 'blizzard';
          this.blizzardLevel = 0.85;
        } else if (phase > 25) {
          this.weather = 'snowfall';
          this.blizzardLevel = 0.35;
        } else {
          this.weather = 'calm';
          this.blizzardLevel = 0.12;
        }

        if (this.timeLeftSec <= 0) {
          this.finishRound();
        }
      }
    }, 1000);
  }

  private stepBots(dt: number): void {
    const humans = Array.from(this.clients.values());
    for (const bot of this.bots.values()) {
      if (bot.respawnTimer > 0) {
        bot.respawnTimer = Math.max(0, bot.respawnTimer - dt);
        if (bot.respawnTimer <= 0) {
          const wp = bot.waypoints[0];
          bot.state.x = wp[0];
          bot.state.y = 0;
          bot.state.z = wp[1];
          bot.state.hp = 100;
          bot.state.armor = 0;
          bot.state.streak = 0;
          bot.state.stunTimer = 0;
        }
        continue;
      }

      if (bot.state.stunTimer > 0) {
        bot.state.stunTimer = Math.max(0, bot.state.stunTimer - dt);
        bot.state.pose = 'idle';
        continue;
      }

      let nearest: ConnectedClient | null = null;
      let nearestDist = 28;
      const botSmoked = this.isInsideSmoke(bot.state.x, bot.state.z);
      if (!botSmoked) {
        for (const h of humans) {
          if (h.state.isDead) continue;
          if (this.areAllies(bot.state.team, h.state.team)) continue;
          if (this.isInsideSmoke(h.state.x, h.state.z)) continue;
          const d = Math.hypot(h.state.x - bot.state.x, h.state.z - bot.state.z);
          if (d < nearestDist) {
            nearestDist = d;
            nearest = h;
          }
        }
      }

      if (nearest && nearestDist < 24 && nearest.state.y < 9.5) {
        const dx = nearest.state.x - bot.state.x;
        const dz = nearest.state.z - bot.state.z;
        bot.state.yaw = Math.atan2(-dx, -dz);
        bot.state.isAiming = true;
        bot.state.pose = nearestDist < 12 ? 'crouch' : 'walk';

        if (nearestDist > 8) {
          const step = 2.6 * dt;
          bot.state.x += (dx / nearestDist) * step;
          bot.state.z += (dz / nearestDist) * step;
        }

        bot.fireCooldown -= dt;
        if (bot.fireCooldown <= 0) {
          bot.fireCooldown = 1.05 + Math.random() * 0.7;
          const spec = WEAPONS[bot.state.weaponId];
          const aimX = dx / nearestDist + (Math.random() - 0.5) * 0.22;
          const aimY = (nearest.state.y + 1.15 - (bot.state.y + 1.35)) / Math.max(1, nearestDist);
          const aimZ = dz / nearestDist + (Math.random() - 0.5) * 0.22;
          const len = Math.hypot(aimX, aimY, aimZ) || 1;
          const dir: [number, number, number] = [aimX / len, aimY / len, aimZ / len];

          this.broadcast({
            type: 'player_shoot',
            playerId: bot.id,
            weaponId: bot.state.weaponId,
            suppressed: false,
            origin: [bot.state.x, bot.state.y + 1.38, bot.state.z],
            dir,
            lastBullet: false,
          });

          const coverPenalty = nearest.state.inCover && !nearest.state.isAiming ? 0.1 : 1.0;
          if (
            nearest.state.pose !== 'roll' &&
            Math.random() < (0.36 - this.blizzardLevel * 0.08) * coverPenalty
          ) {
            this.applyDamageFromBot(bot, nearest, Math.round(spec.baseDamage * 0.55));
          }
        }
      } else {
        bot.state.isAiming = false;
        if (bot.pauseTimer > 0) {
          bot.pauseTimer -= dt;
          bot.state.pose = 'idle';
          bot.state.vx = 0;
          bot.state.vz = 0;
        } else {
          const wp = bot.waypoints[bot.waypointIndex % bot.waypoints.length];
          const dx = wp[0] - bot.state.x;
          const dz = wp[1] - bot.state.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.7) {
            bot.waypointIndex = (bot.waypointIndex + 1) % bot.waypoints.length;
            bot.pauseTimer = 1.1;
          } else {
            const speed = 3.6;
            bot.state.vx = (dx / dist) * speed;
            bot.state.vz = (dz / dist) * speed;
            bot.state.x += bot.state.vx * dt;
            bot.state.z += bot.state.vz * dt;
            bot.state.yaw = Math.atan2(-dx, -dz);
            bot.state.pose = 'walk';
          }
        }
      }
    }
  }

  private applyDamageFromBot(bot: BotRaider, target: ConnectedClient, rawDamage: number): void {
    if (target.state.isDead || this.areAllies(bot.state.team, target.state.team)) return;
    let dmg = rawDamage;
    if (target.state.armor > 0) {
      const absorbed = Math.min(target.state.armor, Math.round(dmg * 0.6));
      target.state.armor -= absorbed;
      dmg = Math.max(2, dmg - absorbed);
    }
    target.state.hp = Math.max(0, target.state.hp - dmg);
    const killed = target.state.hp <= 0;
    if (killed) {
      bot.state.kills += 1;
      bot.state.streak += 1;
      target.state.deaths += 1;
      target.state.streak = 0;
      target.state.isDead = true;
      target.state.emoteId = null;
      target.respawnLeftSec = PHYSICS_CONSTANTS.RESPAWN_COOLDOWN_SEC;
      for (const v of this.vehicles) {
        if (v.driverId === target.id) v.driverId = null;
      }
      target.state.vehicleId = null;
      if (this.mode === 'tdm') {
        if (bot.state.team === 'blue') this.blueScore++;
        else if (bot.state.team === 'red') this.redScore++;
      }
    }

    this.broadcast({
      type: 'player_hit',
      targetId: target.id,
      attackerId: bot.id,
      attackerName: bot.state.name,
      targetName: target.state.name,
      weaponName: WEAPONS[bot.state.weaponId].shortName,
      damage: dmg,
      zone: 'body',
      headshot: false,
      lastBullet: false,
      hpLeft: target.state.hp,
      armorLeft: target.state.armor,
      bleeding: target.state.bleeding,
      killed,
      respawnDelaySec: killed ? PHYSICS_CONSTANTS.RESPAWN_COOLDOWN_SEC : undefined,
    });
  }

  private finishRound(): void {
    let winnerName = 'Ничья';
    let winnerKills = -1;
    let winnerClient: ConnectedClient | null = null;

    if (this.mode === 'tdm') {
      if (this.blueScore > this.redScore) {
        winnerName = 'Команда Синих';
        winnerKills = this.blueScore;
      } else if (this.redScore > this.blueScore) {
        winnerName = 'Команда Красных';
        winnerKills = this.redScore;
      } else {
        winnerName = 'Ничья команд';
        winnerKills = this.blueScore;
      }
      for (const c of this.clients.values()) {
        const won =
          (c.state.team === 'blue' && this.blueScore > this.redScore) ||
          (c.state.team === 'red' && this.redScore > this.blueScore);
        if (won) {
          c.economy.fights += 140;
          this.sendEconomy(c, `Победа команды в раунде ${this.roundNumber}! +140 файтов`);
        }
      }
    } else {
      for (const c of this.clients.values()) {
        if (c.state.kills > winnerKills) {
          winnerKills = c.state.kills;
          winnerName = c.state.name;
          winnerClient = c;
        }
      }
      if (winnerClient && winnerKills > 0) {
        winnerClient.economy.fights += 150;
        this.sendEconomy(winnerClient, `Победа в раунде ${this.roundNumber}! +150 файтов`);
      }
    }

    this.broadcast({
      type: 'round_ended',
      roundNumber: this.roundNumber,
      winnerName,
      winnerKills: Math.max(0, winnerKills),
    });

    this.roundNumber++;
    this.timeLeftSec = ROUND_DURATION_SEC;
    this.blueScore = 0;
    this.redScore = 0;
    for (const c of this.clients.values()) {
      c.state.kills = 0;
      c.state.deaths = 0;
      c.state.streak = 0;
      c.state.hp = c.state.maxHp;
      c.state.bleeding = false;
      c.bleedTicksLeft = 0;
    }
    for (const b of this.bots.values()) {
      b.state.kills = 0;
      b.state.deaths = 0;
      b.state.streak = 0;
    }
  }

  private respawnClient(target: ConnectedClient): void {
    for (const v of this.vehicles) {
      if (v.driverId === target.id) v.driverId = null;
    }
    target.state.vehicleId = null;
    target.state.isDead = false;
    target.state.emoteId = null;
    target.respawnLeftSec = 0;

    const spawns = MAP_SPAWN_POINTS[this.mapId];
    const spawn = spawns[Math.floor(Math.random() * spawns.length)];
    target.state.hp = target.state.maxHp;
    target.state.armor = 0;
    target.state.bleeding = false;
    target.bleedTicksLeft = 0;
    target.state.stunTimer = 0;
    target.state.streak = 0;
    target.state.x = spawn[0];
    target.state.y = spawn[1];
    target.state.z = spawn[2];
    this.broadcast({
      type: 'respawn',
      playerId: target.id,
      x: spawn[0],
      y: spawn[1],
      z: spawn[2],
    });
  }

  private sanitizeWeapon(client: ConnectedClient, weaponId: unknown): WeaponId {
    if (
      typeof weaponId === 'string' &&
      weaponId in WEAPONS &&
      client.economy.ownedWeapons.includes(weaponId as WeaponId)
    ) {
      return weaponId as WeaponId;
    }
    return client.state.weaponId;
  }

  private sanitizeAttachments(client: ConnectedClient, raw: unknown): AttachmentId[] {
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (id): id is AttachmentId =>
        typeof id === 'string' &&
        id in ATTACHMENTS &&
        client.economy.ownedAttachments.includes(id as AttachmentId),
    );
  }

  private grantStreakReward(attacker: ConnectedClient): string {
    attacker.state.streak += 1;
    const s = attacker.state.streak;
    if (s === 3) {
      attacker.economy.fights += 40;
      return ' · Серия 3! (+40 ф.)';
    }
    if (s === 5) {
      attacker.economy.fights += 75;
      return ' · Доминирование 5! (+75 ф.)';
    }
    if (s >= 7 && s % 2 === 1) {
      attacker.economy.fights += 120;
      return ` · Буран ${s}! (+120 ф.)`;
    }
    return '';
  }

  private applyDamageToBot(
    attacker: ConnectedClient,
    bot: BotRaider,
    damage: number,
    weaponName: string,
    zone: HitZone,
    isLastBullet: boolean,
    stunSec = 0,
  ): void {
    if (bot.respawnTimer > 0) return;
    if (this.areAllies(attacker.state.team, bot.state.team)) return;
    bot.state.hp = Math.max(0, bot.state.hp - damage);
    if (stunSec > 0 && bot.state.hp > 0) {
      bot.state.stunTimer = Math.max(bot.state.stunTimer, stunSec);
    }

    const killed = bot.state.hp <= 0;
    if (killed) {
      attacker.state.kills += 1;
      bot.state.deaths += 1;
      bot.state.streak = 0;
      if (this.mode === 'tdm') {
        if (attacker.state.team === 'blue') this.blueScore++;
        else if (attacker.state.team === 'red') this.redScore++;
      }
      const reward = 65 + (zone === 'head' ? 25 : 0);
      attacker.economy.fights += reward;
      const streakNote = this.grantStreakReward(attacker);
      attacker.state.fights = attacker.economy.fights;
      this.sendEconomy(attacker, `+${reward} файтов за рейдера!${streakNote}`);
      bot.respawnTimer = 4.0;
    }

    this.broadcast({
      type: 'player_hit',
      targetId: bot.id,
      attackerId: attacker.id,
      attackerName: attacker.state.name,
      targetName: bot.state.name,
      weaponName,
      damage,
      zone,
      headshot: zone === 'head',
      lastBullet: isLastBullet,
      hpLeft: bot.state.hp,
      armorLeft: 0,
      bleeding: false,
      killed,
      stunSec: stunSec > 0 ? stunSec : undefined,
    });
  }

  private applyDamageToTarget(
    attacker: ConnectedClient,
    target: ConnectedClient,
    rawDamage: number,
    weaponName: string,
    zone: HitZone,
    isLastBullet: boolean,
    causeBleed: boolean,
    stunSec = 0,
    ignoreArmor = false,
  ): void {
    if (target.state.isDead) return;
    if (rawDamage <= 0 && stunSec <= 0) return;
    const isSelf = attacker.id === target.id;
    if (!isSelf && this.areAllies(attacker.state.team, target.state.team)) return;

    let dmg = rawDamage;
    if (!ignoreArmor && zone !== 'head' && target.state.armor > 0) {
      const absorbed = Math.min(target.state.armor, Math.round(dmg * 0.65));
      target.state.armor -= absorbed;
      dmg = Math.max(2, dmg - absorbed);
    }

    target.state.hp = Math.max(0, target.state.hp - dmg);
    if (stunSec > 0 && target.state.hp > 0) {
      target.state.stunTimer = Math.max(target.state.stunTimer, stunSec);
    }
    if (causeBleed && target.state.hp > 0 && (zone === 'head' || target.state.hp <= 45)) {
      target.bleedTicksLeft = 6;
      target.state.bleeding = true;
    }

    const killed = target.state.hp <= 0;
    if (killed) {
      target.state.isDead = true;
      target.state.emoteId = null;
      target.respawnLeftSec = PHYSICS_CONSTANTS.RESPAWN_COOLDOWN_SEC;
      for (const v of this.vehicles) {
        if (v.driverId === target.id) v.driverId = null;
      }
      target.state.vehicleId = null;
    }
    if (killed && !isSelf) {
      attacker.state.kills += 1;
      target.state.deaths += 1;
      if (this.mode === 'tdm') {
        if (attacker.state.team === 'blue') this.blueScore++;
        else if (attacker.state.team === 'red') this.redScore++;
      }
      const reward = 100 + (zone === 'head' ? 35 : 0);
      attacker.economy.fights += reward;
      const streakNote = this.grantStreakReward(attacker);
      attacker.state.fights = attacker.economy.fights;
      this.sendEconomy(attacker, `+${reward} файтов за устранение!${streakNote}`);
    } else if (killed && isSelf) {
      target.state.deaths += 1;
    }

    this.broadcast({
      type: 'player_hit',
      targetId: target.id,
      attackerId: attacker.id,
      attackerName: attacker.state.name,
      targetName: target.state.name,
      weaponName,
      damage: dmg,
      zone,
      headshot: zone === 'head',
      lastBullet: isLastBullet,
      hpLeft: target.state.hp,
      armorLeft: target.state.armor,
      bleeding: target.state.bleeding,
      killed,
      respawnDelaySec: killed ? PHYSICS_CONSTANTS.RESPAWN_COOLDOWN_SEC : undefined,
      stunSec: stunSec > 0 ? stunSec : undefined,
    });
  }

  private detonateBarrel(attacker: ConnectedClient, barrel: BarrelState): void {
    barrel.hp = 0;
    barrel.respawnLeft = 22;

    this.broadcast({
      type: 'barrel_exploded',
      barrelId: barrel.id,
      x: barrel.x,
      y: barrel.y + 0.6,
      z: barrel.z,
    });

    const radius = 6.5;
    const maxDamage = 105;
    for (const bot of this.bots.values()) {
      if (!this.botsEnabled || bot.respawnTimer > 0) continue;
      const d = Math.hypot(bot.state.x - barrel.x, bot.state.y + 0.8 - barrel.y, bot.state.z - barrel.z);
      if (d <= radius) {
        const dmg = Math.round(maxDamage * (1 - (d / radius) * 0.6));
        this.applyDamageToBot(attacker, bot, dmg, 'Бочка', 'body', false);
      }
    }

    for (const target of this.clients.values()) {
      if (target.state.pose === 'roll') continue;
      const d = Math.hypot(
        target.state.x - barrel.x,
        target.state.y + 0.8 - barrel.y,
        target.state.z - barrel.z,
      );
      if (d <= radius) {
        const dmg = Math.round(maxDamage * (1 - (d / radius) * 0.6));
        this.applyDamageToTarget(attacker, target, dmg, 'Бочка', 'body', false, true);
      }
    }
  }

  private sendEconomy(client: ConnectedClient, notice?: string): void {
    client.state.fights = client.economy.fights;
    this.send(client.ws, {
      type: 'economy_sync',
      economy: { ...client.economy },
      armor: client.state.armor,
      notice,
    });
  }

  private handleMessage(client: ConnectedClient, msg: ClientMessage): void {
    switch (msg.type) {
      case 'join': {
        const cleanName = String(msg.name || '').trim().slice(0, 18) || client.state.name;
        client.state.name = cleanName;
        const cleanJacket = this.sanitizeHex(msg.jacketColor, client.state.jacketColor);
        const cleanHat = this.sanitizeHatStyle(msg.hatStyle);
        const appearance = this.sanitizeAppearance(msg.appearance, cleanJacket, cleanHat);
        client.state.appearance = appearance;
        client.state.jacketColor = appearance.jacketColor;
        client.state.hatStyle = appearance.hatStyle;
        this.broadcastExcept(client.id, {
          type: 'player_joined',
          player: client.state,
        });
        break;
      }

      case 'update': {
        if (client.state.isDead) return;
        const now = Date.now();
        const dt = Math.max(0.016, (now - client.lastUpdateMs) / 1000);
        client.lastUpdateMs = now;

        const limit = PHYSICS_CONSTANTS.ARENA_HALF_SIZE + 2;
        const clampedX = Math.max(-limit, Math.min(limit, Number(msg.x) || 0));
        const clampedZ = Math.max(-limit, Math.min(limit, Number(msg.z) || 0));
        const clampedY = Math.max(-2, Math.min(35, Number(msg.y) || 0));

        const dx = clampedX - client.state.x;
        const dz = clampedZ - client.state.z;
        const dist = Math.hypot(dx, dz);
        const maxStep = 30 * dt + 4.0;

        if (dist <= maxStep) {
          client.state.x = clampedX;
          client.state.y = clampedY;
          client.state.z = clampedZ;
        }

        client.state.yaw = Number(msg.yaw) || 0;
        client.state.pitch = Number(msg.pitch) || 0;
        client.state.pose = msg.pose;
        client.state.vx = Number(msg.vx) || 0;
        client.state.vy = Number(msg.vy) || 0;
        client.state.vz = Number(msg.vz) || 0;
        client.state.isAiming = Boolean(msg.isAiming);
        client.state.inCover = Boolean(msg.inCover);
        client.state.peekOffset = Number(msg.peekOffset) || 0;
        client.state.emoteId =
          typeof msg.emoteId === 'string' && msg.emoteId in EMOTES
            ? (msg.emoteId as EmoteId)
            : null;
        client.state.weaponId = this.sanitizeWeapon(client, msg.weaponId);
        client.state.attachments = this.sanitizeAttachments(client, msg.attachments);
        break;
      }

      case 'shoot': {
        if (client.state.isDead) return;
        const weaponId = this.sanitizeWeapon(client, msg.weaponId);
        const spec = WEAPONS[weaponId];
        const now = Date.now();
        const minInterval = Math.max(45, Math.floor(spec.fireIntervalSec * 680));
        if (now - client.lastShotMs < minInterval) return;
        client.lastShotMs = now;

        const suppressed =
          Boolean(spec.alwaysSuppressed) ||
          (Boolean(msg.suppressed) && client.economy.ownedAttachments.includes('suppressor'));

        this.broadcastExcept(client.id, {
          type: 'player_shoot',
          playerId: client.id,
          weaponId,
          suppressed,
          origin: msg.origin,
          dir: msg.dir,
          lastBullet: Boolean(msg.lastBullet),
        });
        break;
      }

      case 'hit_report': {
        if (client.state.isDead) return;
        const weaponId = this.sanitizeWeapon(client, msg.weaponId);
        const spec = WEAPONS[weaponId];
        const validZone: HitZone =
          msg.zone === 'head' || msg.zone === 'limb' ? msg.zone : 'body';
        const isLastBullet = Boolean(msg.lastBullet);
        const pellets = Math.max(1, Math.min(spec.pellets, Number(msg.pelletsHit) || 1));
        const perPellet = calculateZoneDamage(spec, validZone, isLastBullet);
        const damage = spec.oneShotKill ? 120 : perPellet * pellets;

        const botTarget = this.bots.get(msg.targetId);
        if (botTarget) {
          this.applyDamageToBot(client, botTarget, damage, spec.shortName, validZone, isLastBullet);
          return;
        }

        const target = this.clients.get(msg.targetId);
        if (!target || target.id === client.id || target.state.isDead) return;
        if (target.state.pose === 'roll') return;

        const dist = Math.hypot(
          target.state.x - client.state.x,
          target.state.z - client.state.z,
        );
        if (dist > 165) return;

        this.applyDamageToTarget(
          client,
          target,
          damage,
          spec.shortName,
          validZone,
          isLastBullet,
          true,
          0,
          spec.oneShotKill,
        );
        break;
      }

      case 'melee_hit': {
        if (client.state.isDead) return;
        const validZone: HitZone = msg.zone === 'head' ? 'head' : 'body';
        const damage = calculateZoneDamage(WEAPONS.ice_pick, validZone, false);

        const botTarget = this.bots.get(msg.targetId);
        if (botTarget) {
          const dist = Math.hypot(
            botTarget.state.x - client.state.x,
            botTarget.state.z - client.state.z,
          );
          if (dist <= 4.2) {
            this.applyDamageToBot(client, botTarget, damage, 'Ледоруб', validZone, false);
          }
          return;
        }

        const target = this.clients.get(msg.targetId);
        if (!target || target.id === client.id || target.state.isDead) return;
        if (target.state.pose === 'roll') return;
        const dist = Math.hypot(
          target.state.x - client.state.x,
          target.state.z - client.state.z,
        );
        if (dist > 4.2) return;
        this.applyDamageToTarget(client, target, damage, 'Ледоруб', validZone, false, true);
        break;
      }

      case 'barrel_hit': {
        const barrel = this.barrels.find((b) => b.id === msg.barrelId);
        if (!barrel || barrel.respawnLeft > 0) return;
        const dmg = Math.min(130, Math.max(5, Number(msg.damage) || 20));
        barrel.hp = Math.max(0, barrel.hp - dmg);
        if (barrel.hp <= 0) {
          this.detonateBarrel(client, barrel);
        }
        break;
      }

      case 'throw_grenade': {
        if (client.state.isDead) return;
        const kind: ThrowableId =
          msg.kind === 'snowball_rock' || msg.kind === 'smoke' || msg.kind === 'molotov'
            ? msg.kind
            : 'frag';
        if (kind === 'frag') {
          if (client.economy.fragCount <= 0) return;
          client.economy.fragCount--;
        } else if (kind === 'snowball_rock') {
          if (client.economy.snowballCount <= 0) return;
          client.economy.snowballCount--;
        } else if (kind === 'smoke') {
          if (client.economy.smokeCount <= 0) return;
          client.economy.smokeCount--;
        } else {
          if (client.economy.molotovCount <= 0) return;
          client.economy.molotovCount--;
        }
        client.pendingExplosions.push(kind);
        this.sendEconomy(client);

        this.broadcastExcept(client.id, {
          type: 'grenade_thrown',
          playerId: client.id,
          kind,
          origin: msg.origin,
          vel: msg.vel,
        });
        break;
      }

      case 'explode_grenade': {
        const kind: ThrowableId =
          msg.kind === 'snowball_rock' || msg.kind === 'smoke' || msg.kind === 'molotov'
            ? msg.kind
            : 'frag';
        const idx = client.pendingExplosions.indexOf(kind);
        if (idx === -1) return;
        client.pendingExplosions.splice(idx, 1);

        const gx = Number(msg.x) || 0;
        const gy = Number(msg.y) || 0;
        const gz = Number(msg.z) || 0;

        this.broadcast({
          type: 'grenade_exploded',
          playerId: client.id,
          kind,
          x: gx,
          y: gy,
          z: gz,
        });

        if (kind === 'smoke') {
          this.hazardZones.push({
            kind: 'smoke',
            x: gx,
            y: gy,
            z: gz,
            radius: 5.5,
            timeLeft: 11,
            ownerId: client.id,
            ownerName: client.state.name,
            ownerTeam: client.state.team,
          });
          return;
        }

        if (kind === 'molotov') {
          this.hazardZones.push({
            kind: 'molotov',
            x: gx,
            y: gy,
            z: gz,
            radius: 4.5,
            timeLeft: 7.5,
            ownerId: client.id,
            ownerName: client.state.name,
            ownerTeam: client.state.team,
          });
        }

        const radius = kind === 'frag' ? 6.5 : kind === 'molotov' ? 4.2 : 3.2;
        const maxDamage = kind === 'frag' ? 95 : kind === 'molotov' ? 24 : 18;
        const stunSec = kind === 'snowball_rock' ? 2.2 : 0;

        for (const bot of this.bots.values()) {
          if (!this.botsEnabled || bot.respawnTimer > 0) continue;
          const d = Math.hypot(bot.state.x - gx, bot.state.y + 0.9 - gy, bot.state.z - gz);
          if (d <= radius) {
            const dmg = Math.round(maxDamage * (1 - (d / radius) * 0.65));
            const label =
              kind === 'frag'
                ? 'РГД-Зима'
                : kind === 'molotov'
                  ? 'Молотов'
                  : 'Снежок с камнем';
            this.applyDamageToBot(client, bot, dmg, label, 'body', false, stunSec);
          }
        }

        for (const target of this.clients.values()) {
          if (target.state.pose === 'roll') continue;
          const d = Math.hypot(
            target.state.x - gx,
            target.state.y + 0.9 - gy,
            target.state.z - gz,
          );
          if (d <= radius) {
            const falloff = 1 - (d / radius) * 0.65;
            const dmg = Math.round(maxDamage * falloff);
            const label =
              kind === 'frag'
                ? 'РГД-Зима'
                : kind === 'molotov'
                  ? 'Молотов'
                  : 'Снежок с камнем';
            this.applyDamageToTarget(
              client,
              target,
              dmg,
              label,
              'body',
              false,
              kind === 'frag',
              target.id === client.id ? 0 : stunSec,
            );
          }
        }
        break;
      }

      case 'buy_item': {
        if (msg.itemType === 'weapon') {
          const weaponId = msg.itemId as WeaponId;
          const spec = WEAPONS[weaponId];
          if (!spec) return;
          if (client.economy.ownedWeapons.includes(weaponId)) {
            this.sendEconomy(client, `«${spec.shortName}» уже в арсенале`);
            return;
          }
          if (client.economy.fights < spec.price) {
            this.sendEconomy(client, `Недостаточно файтов (нужно ${spec.price})`);
            return;
          }
          client.economy.fights -= spec.price;
          client.economy.ownedWeapons.push(weaponId);
          this.sendEconomy(client, `Куплено оружие: ${spec.name}`);
        } else if (msg.itemType === 'attachment') {
          const attId = msg.itemId as AttachmentId;
          const spec = ATTACHMENTS[attId];
          if (!spec) return;
          if (client.economy.ownedAttachments.includes(attId)) {
            this.sendEconomy(client, `Обвес «${spec.name}» уже куплен`);
            return;
          }
          if (client.economy.fights < spec.price) {
            this.sendEconomy(client, `Недостаточно файтов (нужно ${spec.price})`);
            return;
          }
          client.economy.fights -= spec.price;
          client.economy.ownedAttachments.push(attId);
          this.sendEconomy(client, `Установлен обвес: ${spec.name}`);
        } else if (msg.itemType === 'throwable') {
          const kind = msg.itemId as ThrowableId;
          const spec = THROWABLES[kind];
          if (!spec) return;
          const current =
            kind === 'frag'
              ? client.economy.fragCount
              : kind === 'snowball_rock'
                ? client.economy.snowballCount
                : kind === 'smoke'
                  ? client.economy.smokeCount
                  : client.economy.molotovCount;
          if (current >= 5) {
            this.sendEconomy(client, 'Максимум 5 шт. в подсумке');
            return;
          }
          if (client.economy.fights < spec.price) {
            this.sendEconomy(client, `Недостаточно файтов (нужно ${spec.price})`);
            return;
          }
          client.economy.fights -= spec.price;
          if (kind === 'frag') client.economy.fragCount++;
          else if (kind === 'snowball_rock') client.economy.snowballCount++;
          else if (kind === 'smoke') client.economy.smokeCount++;
          else client.economy.molotovCount++;
          this.sendEconomy(client, `Пополнено: ${spec.name}`);
        } else if (msg.itemType === 'bandage') {
          if (client.economy.bandages >= 5) {
            this.sendEconomy(client, 'Максимум 5 бинтов с собой');
            return;
          }
          if (client.economy.fights < BANDAGE_PRICE) {
            this.sendEconomy(client, `Недостаточно файтов (нужно ${BANDAGE_PRICE})`);
            return;
          }
          client.economy.fights -= BANDAGE_PRICE;
          client.economy.bandages++;
          this.sendEconomy(client, 'Куплен тактический бинт');
        } else if (msg.itemType === 'armor') {
          if (client.state.armor >= client.state.maxArmor) {
            this.sendEconomy(client, 'Бронежилет уже целый (100%)');
            return;
          }
          if (client.economy.fights < ARMOR_PRICE) {
            this.sendEconomy(client, `Недостаточно файтов (нужно ${ARMOR_PRICE})`);
            return;
          }
          client.economy.fights -= ARMOR_PRICE;
          client.state.armor = client.state.maxArmor;
          this.sendEconomy(client, 'Надет бронежилет 3-го класса (+100 брони)');
        }
        break;
      }

      case 'use_bandage': {
        if (client.economy.bandages <= 0) return;
        if (client.state.hp >= client.state.maxHp && !client.state.bleeding) return;
        client.economy.bandages--;
        client.bleedTicksLeft = 0;
        client.state.bleeding = false;
        client.state.hp = Math.min(client.state.maxHp, client.state.hp + 38);
        this.send(client.ws, {
          type: 'bandage_applied',
          hp: client.state.hp,
          bleeding: false,
        });
        this.sendEconomy(client, 'Бинт применён · Кровотечение остановлено');
        break;
      }

      case 'target_destroyed': {
        const now = Date.now();
        if (now - client.lastTargetAwardMs < 380) return;
        client.lastTargetAwardMs = now;
        const bonus = msg.headshot ? 40 : 25;
        client.economy.fights += bonus;
        this.sendEconomy(client, `+${bonus} файтов за мишень`);
        break;
      }

      case 'toggle_bots': {
        this.botsEnabled = Boolean(msg.enabled);
        if (this.botsEnabled) {
          this.spawnBots();
          this.assignTeams();
        } else {
          this.bots.clear();
        }
        this.sendEconomy(
          client,
          this.botsEnabled ? 'Рейдеры-боты включены на арене' : 'Боты отключены (чистый PvP)',
        );
        break;
      }

      case 'switch_map': {
        const nextMap: MapId =
          msg.mapId === 'mountain' || msg.mapId === 'vice_beach' || msg.mapId === 'vice_downtown'
            ? msg.mapId
            : 'plaza';
        if (this.mapId === nextMap) return;
        this.mapId = nextMap;
        this.resetMapProps();
        this.spawnBots();
        this.assignTeams();
        const mapTitle =
          nextMap === 'mountain'
            ? 'Горная база «Пик»'
            : nextMap === 'vice_beach'
              ? 'Вайс-Сити: Оушен Бич'
              : nextMap === 'vice_downtown'
                ? 'Вайс-Сити: Неон-Даунтаун'
                : 'Квартал «Синий час»';
        for (const c of this.clients.values()) {
          this.respawnClient(c);
          this.sendEconomy(c, `Локация изменена: ${mapTitle}`);
        }
        this.broadcast({
          type: 'state',
          players: this.getAllPlayersSnapshot(),
          match: this.getMatchSnapshot(),
        });
        break;
      }

      case 'switch_mode': {
        const nextMode: MatchMode = msg.mode === 'tdm' ? 'tdm' : 'ffa';
        if (this.mode === nextMode) return;
        this.mode = nextMode;
        this.blueScore = 0;
        this.redScore = 0;
        this.assignTeams();
        for (const c of this.clients.values()) {
          c.state.streak = 0;
          this.sendEconomy(
            c,
            nextMode === 'tdm'
              ? `Командный бой · Вы в команде ${c.state.team === 'blue' ? 'Синих' : 'Красных'}`
              : 'Режим: Каждый за себя (FFA)',
          );
        }
        this.broadcast({
          type: 'state',
          players: this.getAllPlayersSnapshot(),
          match: this.getMatchSnapshot(),
        });
        break;
      }

      case 'collect_pickup': {
        if (client.state.isDead) return;
        const pickup = this.pickups.find((p) => p.id === msg.pickupId);
        if (!pickup || pickup.respawnLeft > 0) return;
        const dist = Math.hypot(
          client.state.x - pickup.x,
          client.state.y + 0.9 - pickup.y,
          client.state.z - pickup.z,
        );
        if (dist > 4.2) return;

        pickup.respawnLeft = 18;
        if (pickup.kind === 'medkit') {
          client.bleedTicksLeft = 0;
          client.state.bleeding = false;
          client.state.hp = Math.min(client.state.maxHp, client.state.hp + 45);
          this.sendEconomy(client, 'Подобрана аптечка (+45 HP · Кровотечение остановлено)');
        } else {
          this.sendEconomy(client, 'Подобран ящик БК (Боезапас полностью восполнен)');
        }

        this.send(client.ws, {
          type: 'pickup_collected',
          pickupId: pickup.id,
          kind: pickup.kind,
          hp: client.state.hp,
          bleeding: client.state.bleeding,
        });
        this.broadcast({
          type: 'state',
          players: this.getAllPlayersSnapshot(),
          match: this.getMatchSnapshot(),
        });
        break;
      }

      case 'vehicle_toggle': {
        if (client.state.isDead) return;
        if (client.state.vehicleId) {
          const current = this.vehicles.find((v) => v.id === client.state.vehicleId);
          if (current && current.driverId === client.id) {
            current.driverId = null;
            const exitOffset = current.kind === 'snowmobile' ? 1.55 : 2.15;
            client.state.x = current.x + Math.cos(current.yaw) * exitOffset;
            client.state.z = current.z - Math.sin(current.yaw) * exitOffset;
          }
          client.state.vehicleId = null;
        } else {
          let best: VehicleState | null = null;
          let bestD = 5.5;
          for (const v of this.vehicles) {
            if (v.driverId) continue;
            const d = Math.hypot(v.x - client.state.x, v.z - client.state.z);
            if (d < bestD) {
              bestD = d;
              best = v;
            }
          }
          if (best) {
            best.driverId = client.id;
            client.state.vehicleId = best.id;
            client.state.x = best.x;
            client.state.y = best.y + 0.35;
            client.state.z = best.z;
          } else {
            this.sendEconomy(client, 'Подойдите ближе к машине или снегоходу [F]');
            return;
          }
        }
        this.broadcast({
          type: 'state',
          players: this.getAllPlayersSnapshot(),
          match: this.getMatchSnapshot(),
        });
        break;
      }

      case 'vehicle_update': {
        if (client.state.vehicleId !== msg.vehicleId) return;
        const v = this.vehicles.find((item) => item.id === msg.vehicleId);
        if (!v || v.driverId !== client.id) return;

        const limit = PHYSICS_CONSTANTS.ARENA_HALF_SIZE - 1;
        const nx = Math.max(-limit, Math.min(limit, Number(msg.x) || 0));
        const nz = Math.max(-limit, Math.min(limit, Number(msg.z) || 0));
        const ny = Math.max(-1, Math.min(22, Number(msg.y) || 0));
        const dist = Math.hypot(nx - v.x, nz - v.z);
        if (dist <= 6.5) {
          v.x = nx;
          v.y = ny;
          v.z = nz;
          v.yaw = Number(msg.yaw) || 0;
          client.state.x = nx;
          client.state.y = ny + 0.35;
          client.state.z = nz;
        }
        break;
      }
    }
  }

  private send(ws: WebSocket, payload: ServerMessage): void {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private broadcast(payload: ServerMessage): void {
    const raw = JSON.stringify(payload);
    for (const c of this.clients.values()) {
      if (c.ws.readyState === c.ws.OPEN) {
        c.ws.send(raw);
      }
    }
  }

  private broadcastExcept(skipId: string, payload: ServerMessage): void {
    const raw = JSON.stringify(payload);
    for (const c of this.clients.values()) {
      if (c.id !== skipId && c.ws.readyState === c.ws.OPEN) {
        c.ws.send(raw);
      }
    }
  }

  public getPlayerCount(): number {
    return this.clients.size;
  }

  public dispose(): void {
    if (this.broadcastTimer) {
      clearInterval(this.broadcastTimer);
      this.broadcastTimer = null;
    }
    if (this.statusTimer) {
      clearInterval(this.statusTimer);
      this.statusTimer = null;
    }
  }
}
