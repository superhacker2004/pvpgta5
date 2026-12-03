// Общие контракты и константы между клиентом и сервером (Этапы 5–9: Карты Вайс-Сити, эмоции, фулл-кастомизация, КД на спавн)

import type { AttachmentId, HitZone, ThrowableId, WeaponId } from './weapons.ts';

export type CameraMode = 'fps' | 'tps';

export type PlayerPose = 'idle' | 'walk' | 'run' | 'crouch' | 'prone' | 'slide' | 'jump' | 'roll';

export type SurfaceType = 'snow' | 'deep_snow' | 'ice' | 'road' | 'wood' | 'sand' | 'water';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type WeatherPhase = 'calm' | 'snowfall' | 'blizzard';

export type MapId = 'plaza' | 'mountain' | 'vice_beach' | 'vice_downtown';

export type HatStyle =
  | 'none'
  | 'beanie'
  | 'ushanka'
  | 'helmet'
  | 'balaclava'
  | 'cap'
  | 'pompadour'
  | 'visor_cap';

export type GlassesStyle = 'none' | 'ski_goggles' | 'aviators' | 'neon_visor';

export type TorsoStyle = 'parka' | 'hawaiian' | 'tactical' | 'hoodie';

export type BackpackStyle = 'none' | 'tactical' | 'duffel' | 'jetpack';

export interface CharacterAppearance {
  skinTone: string;
  hatStyle: HatStyle;
  hatColor: string;
  glassesStyle: GlassesStyle;
  torsoStyle: TorsoStyle;
  jacketColor: string;
  scarfColor: string;
  glovesColor: string;
  pantsColor: string;
  bootsColor: string;
  backpackStyle: BackpackStyle;
  backpackColor: string;
}

export const DEFAULT_APPEARANCE: CharacterAppearance = {
  skinTone: '#dab49d',
  hatStyle: 'beanie',
  hatColor: '#232d3b',
  glassesStyle: 'ski_goggles',
  torsoStyle: 'parka',
  jacketColor: '#2b4c7e',
  scarfColor: '#8f2d38',
  glovesColor: '#1a1e26',
  pantsColor: '#202733',
  bootsColor: '#16191f',
  backpackStyle: 'tactical',
  backpackColor: '#1e2634',
};

export type EmoteId = 'floss' | 'take_the_l' | 'hype' | 'breakdance' | 'salute' | 'shuffle';

export interface EmoteSpec {
  id: EmoteId;
  name: string;
  subtitle: string;
  keyHint: string;
  durationSec: number;
  bpm: number;
  accentColor: string;
}

export const EMOTES: Record<EmoteId, EmoteSpec> = {
  floss: {
    id: 'floss',
    name: 'Флосс-денс',
    subtitle: 'Быстрый ритм руками и бёдрами',
    keyHint: '5',
    durationSec: 6.5,
    bpm: 124,
    accentColor: '#38bdf8',
  },
  hype: {
    id: 'hype',
    name: 'Хайп-волна',
    subtitle: 'Прыжки и прокачка толпы под басы',
    keyHint: '6',
    durationSec: 6.5,
    bpm: 132,
    accentColor: '#f472b6',
  },
  take_the_l: {
    id: 'take_the_l',
    name: 'Троллинг L',
    subtitle: 'Классический насмешливый степ',
    keyHint: '7',
    durationSec: 6.0,
    bpm: 118,
    accentColor: '#fbbf24',
  },
  shuffle: {
    id: 'shuffle',
    name: 'Неон Шаффл',
    subtitle: 'Электро-слайд в стиле Вайс-Сити',
    keyHint: '8',
    durationSec: 7.0,
    bpm: 128,
    accentColor: '#22d3ee',
  },
  breakdance: {
    id: 'breakdance',
    name: 'Фриз-спин',
    subtitle: 'Акробатическое вращение под брейкбит',
    keyHint: '9',
    durationSec: 5.5,
    bpm: 116,
    accentColor: '#fb923c',
  },
  salute: {
    id: 'salute',
    name: 'Победный флекс',
    subtitle: 'Торжественный флекс чемпиона',
    keyHint: '0',
    durationSec: 4.5,
    bpm: 110,
    accentColor: '#34d399',
  },
};

export const EMOTE_LIST: EmoteSpec[] = Object.values(EMOTES);

export function isViceCityMap(mapId: MapId): boolean {
  return mapId === 'vice_beach' || mapId === 'vice_downtown';
}

export type PickupKind = 'ammo' | 'medkit';

export type TeamId = 'ffa' | 'blue' | 'red';

export type MatchMode = 'ffa' | 'tdm';

export interface PickupSnapshot {
  id: string;
  kind: PickupKind;
  x: number;
  y: number;
  z: number;
  active: boolean;
}

export interface BarrelSnapshot {
  id: string;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  active: boolean;
}

export type VehicleKind = 'snowmobile' | 'sedan' | 'suv' | 'pickup' | 'sports' | 'convertible';

export interface VehicleSnapshot {
  id: string;
  kind: VehicleKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  driverId: string | null;
  color: string;
}

export interface MatchStateSnapshot {
  roundNumber: number;
  timeLeftSec: number;
  weather: WeatherPhase;
  blizzardLevel: number;
  botsEnabled: boolean;
  mapId: MapId;
  mode: MatchMode;
  blueScore: number;
  redScore: number;
  pickups: PickupSnapshot[];
  barrels: BarrelSnapshot[];
  vehicles: VehicleSnapshot[];
}

export interface PlayerStateSnapshot {
  id: string;
  name: string;
  isBot?: boolean;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  pose: PlayerPose;
  vx: number;
  vy: number;
  vz: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  bleeding: boolean;
  isAiming: boolean;
  inCover?: boolean;
  peekOffset?: number;
  jacketColor: string;
  hatStyle: HatStyle;
  appearance?: CharacterAppearance;
  emoteId?: EmoteId | null;
  isDead?: boolean;
  weaponId: WeaponId;
  attachments: AttachmentId[];
  fights: number;
  kills: number;
  deaths: number;
  streak: number;
  stunTimer: number;
  vehicleId?: string | null;
}

export interface EconomySnapshot {
  fights: number;
  ownedWeapons: WeaponId[];
  ownedAttachments: AttachmentId[];
  fragCount: number;
  snowballCount: number;
  smokeCount: number;
  molotovCount: number;
  bandages: number;
}

export interface KillFeedEntry {
  id: string;
  attacker: string;
  victim: string;
  weapon: string;
  headshot: boolean;
  damage?: number;
  timestamp: number;
}

// Сообщения от клиента к серверу
export type ClientMessage =
  | {
      type: 'join';
      name: string;
      jacketColor: string;
      hatStyle: HatStyle;
      appearance?: CharacterAppearance;
    }
  | {
      type: 'update';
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
      emoteId?: EmoteId | null;
      weaponId: WeaponId;
      attachments: AttachmentId[];
    }
  | {
      type: 'shoot';
      weaponId: WeaponId;
      suppressed: boolean;
      origin: [number, number, number];
      dir: [number, number, number];
      lastBullet: boolean;
    }
  | {
      type: 'hit_report';
      targetId: string;
      weaponId: WeaponId;
      zone: HitZone;
      lastBullet: boolean;
      pelletsHit?: number;
    }
  | {
      type: 'melee_hit';
      targetId: string;
      zone: HitZone;
    }
  | {
      type: 'throw_grenade';
      kind: ThrowableId;
      origin: [number, number, number];
      vel: [number, number, number];
    }
  | {
      type: 'explode_grenade';
      kind: ThrowableId;
      x: number;
      y: number;
      z: number;
    }
  | {
      type: 'buy_item';
      itemType: 'weapon' | 'attachment' | 'throwable' | 'bandage' | 'armor';
      itemId: string;
    }
  | {
      type: 'use_bandage';
    }
  | {
      type: 'target_destroyed';
      headshot: boolean;
    }
  | {
      type: 'toggle_bots';
      enabled: boolean;
    }
  | {
      type: 'switch_map';
      mapId: MapId;
    }
  | {
      type: 'switch_mode';
      mode: MatchMode;
    }
  | {
      type: 'collect_pickup';
      pickupId: string;
    }
  | {
      type: 'barrel_hit';
      barrelId: string;
      damage: number;
    }
  | {
      type: 'vehicle_toggle';
    }
  | {
      type: 'vehicle_update';
      vehicleId: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
    };

// Сообщения от сервера к клиенту
export type ServerMessage =
  | {
      type: 'welcome';
      id: string;
      players: PlayerStateSnapshot[];
      economy: EconomySnapshot;
      match: MatchStateSnapshot;
    }
  | {
      type: 'state';
      players: PlayerStateSnapshot[];
      match: MatchStateSnapshot;
    }
  | {
      type: 'player_joined';
      player: PlayerStateSnapshot;
    }
  | {
      type: 'player_left';
      id: string;
    }
  | {
      type: 'player_shoot';
      playerId: string;
      weaponId: WeaponId;
      suppressed: boolean;
      origin: [number, number, number];
      dir: [number, number, number];
      lastBullet: boolean;
    }
  | {
      type: 'player_hit';
      targetId: string;
      attackerId: string;
      attackerName: string;
      targetName: string;
      weaponName: string;
      damage: number;
      zone: HitZone;
      headshot: boolean;
      lastBullet: boolean;
      hpLeft: number;
      armorLeft: number;
      bleeding: boolean;
      killed: boolean;
      respawnDelaySec?: number;
      stunSec?: number;
    }
  | {
      type: 'respawn';
      playerId: string;
      x: number;
      y: number;
      z: number;
    }
  | {
      type: 'grenade_thrown';
      playerId: string;
      kind: ThrowableId;
      origin: [number, number, number];
      vel: [number, number, number];
    }
  | {
      type: 'grenade_exploded';
      playerId: string;
      kind: ThrowableId;
      x: number;
      y: number;
      z: number;
    }
  | {
      type: 'barrel_exploded';
      barrelId: string;
      x: number;
      y: number;
      z: number;
    }
  | {
      type: 'economy_sync';
      economy: EconomySnapshot;
      armor?: number;
      notice?: string;
    }
  | {
      type: 'bandage_applied';
      hp: number;
      bleeding: boolean;
    }
  | {
      type: 'pickup_collected';
      pickupId: string;
      kind: PickupKind;
      hp: number;
      bleeding: boolean;
    }
  | {
      type: 'round_ended';
      roundNumber: number;
      winnerName: string;
      winnerKills: number;
    };

// Параметры движения и физики игрока (общие для клиента и серверной валидации)
export const PHYSICS_CONSTANTS = {
  PLAYER_HEIGHT: 1.78,
  CROUCH_HEIGHT: 1.12,
  PRONE_HEIGHT: 0.56,
  EYE_HEIGHT_STAND: 1.62,
  EYE_HEIGHT_CROUCH: 0.96,
  EYE_HEIGHT_PRONE: 0.44,
  PLAYER_RADIUS: 0.4,
  WALK_SPEED: 5.4,
  SPRINT_SPEED: 8.9,
  CROUCH_SPEED: 3.0,
  PRONE_SPEED: 1.85,
  SLIDE_SPEED: 12.2,
  SLIDE_DURATION: 0.56,
  ROLL_SPEED: 11.4,
  ROLL_DURATION: 0.48,
  ROLL_COOLDOWN: 0.85,
  GRAPPLE_RANGE: 36,
  GRAPPLE_COOLDOWN: 5.2,
  JUMP_VELOCITY: 7.6,
  GRAVITY: 21.5,
  MAX_STAMINA: 100,
  STAMINA_DRAIN_SPRINT: 22,
  STAMINA_COST_ROLL: 24,
  STAMINA_COST_SLIDE: 16,
  STAMINA_REGEN: 18,
  DEEP_SNOW_MULTIPLIER: 0.62,
  ARENA_HALF_SIZE: 96,
  SNOWMOBILE_MAX_SPEED: 19.5,
  CAR_MAX_SPEED: 25.5,
  RESPAWN_COOLDOWN_SEC: 4.0,
} as const;

export const SPAWN_POINTS: ReadonlyArray<readonly [number, number, number]> = [
  [-20, 0, -34],
  [20, 0, 34],
  [-36, 0, 14],
  [36, 0, -14],
  [0, 0, -48],
  [0, 0, 48],
  [-48, 0, -6],
  [48, 0, 6],
];
