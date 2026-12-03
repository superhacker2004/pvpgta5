// Конфигурация классов оружия, обвесов и метательного снаряжения (Этапы 3–6)

export type HitZone = 'head' | 'body' | 'limb';

export type WeaponSlot = 'primary' | 'secondary' | 'melee';

export type WeaponCategory =
  | 'assault'
  | 'smg'
  | 'shotgun'
  | 'sniper'
  | 'heavy'
  | 'lmg'
  | 'crossbow'
  | 'pistol'
  | 'melee';

export type WeaponId =
  | 'ak_winter'
  | 'pp_vityaz'
  | 'saiga_metel'
  | 'pkm_buran'
  | 'arbalet_yastreb'
  | 'sv_iney'
  | 'hevik_osv'
  | 'pya_grach'
  | 'rsh_buran'
  | 'ice_pick';

export type AttachmentId = 'optic' | 'suppressor' | 'laser' | 'extended_mag';

export type ThrowableId = 'frag' | 'snowball_rock' | 'smoke' | 'molotov';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  slot: WeaponSlot;
  category: WeaponCategory;
  categoryLabel: string;
  caliber: string;
  price: number;
  description: string;
  baseDamage: number;
  pellets: number;
  magSize: number;
  reserveAmmo: number;
  fireIntervalSec: number;
  reloadTimeSec: number;
  auto: boolean;
  baseSpread: number;
  adsSpread: number;
  spreadPerShot: number;
  maxBloomSpread: number;
  crouchSpreadMult: number;
  moveSpreadMult: number;
  airSpreadMult: number;
  adsFov: number;
  adsSpeedFactor: number;
  moveSpeedMult: number;
  telegraphLaser: boolean;
  oneShotKill: boolean;
  meleeRange?: number;
  supportsAttachments: boolean;
  alwaysSuppressed?: boolean;
  lastBulletMultiplier: number;
  zoneMultipliers: Record<HitZone, number>;
  recoilPattern: ReadonlyArray<readonly [number, number]>;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  ak_winter: {
    id: 'ak_winter',
    name: 'АК-74М «Зима»',
    shortName: 'АК-74М',
    slot: 'primary',
    category: 'assault',
    categoryLabel: 'Штурмовая',
    caliber: '5.45×39',
    price: 0,
    description: 'Надёжная штурмовая винтовка с ощутимым разбросом в длинной очереди.',
    baseDamage: 25,
    pellets: 1,
    magSize: 30,
    reserveAmmo: 150,
    fireIntervalSec: 0.105,
    reloadTimeSec: 1.35,
    auto: true,
    baseSpread: 0.036,
    adsSpread: 0.0055,
    spreadPerShot: 0.0065,
    maxBloomSpread: 0.058,
    crouchSpreadMult: 0.52,
    moveSpreadMult: 2.1,
    airSpreadMult: 3.4,
    adsFov: 48,
    adsSpeedFactor: 1.0,
    moveSpeedMult: 1.0,
    telegraphLaser: false,
    oneShotKill: false,
    supportsAttachments: true,
    lastBulletMultiplier: 1.4,
    zoneMultipliers: { head: 2.3, body: 1.0, limb: 0.7 },
    recoilPattern: [
      [0.018, 0.002],
      [0.022, -0.003],
      [0.026, 0.004],
      [0.029, 0.007],
      [0.027, -0.006],
      [0.024, -0.009],
      [0.021, 0.005],
      [0.02, 0.008],
      [0.019, -0.007],
      [0.018, 0.004],
    ],
  },
  pp_vityaz: {
    id: 'pp_vityaz',
    name: 'ПП-19 «Витязь»',
    shortName: 'ПП-19',
    slot: 'primary',
    category: 'smg',
    categoryLabel: 'Пистолет-пулемёт',
    caliber: '9×19',
    price: 220,
    description: 'Высокая скорострельность и мобильность, но широкий разброс на дистанции.',
    baseDamage: 18,
    pellets: 1,
    magSize: 32,
    reserveAmmo: 192,
    fireIntervalSec: 0.072,
    reloadTimeSec: 1.1,
    auto: true,
    baseSpread: 0.044,
    adsSpread: 0.0095,
    spreadPerShot: 0.0055,
    maxBloomSpread: 0.068,
    crouchSpreadMult: 0.6,
    moveSpreadMult: 1.75,
    airSpreadMult: 2.8,
    adsFov: 54,
    adsSpeedFactor: 1.25,
    moveSpeedMult: 1.06,
    telegraphLaser: false,
    oneShotKill: false,
    supportsAttachments: true,
    lastBulletMultiplier: 1.35,
    zoneMultipliers: { head: 2.0, body: 1.0, limb: 0.75 },
    recoilPattern: [
      [0.012, 0.003],
      [0.014, -0.004],
      [0.015, 0.005],
      [0.016, -0.006],
      [0.014, 0.004],
    ],
  },
  saiga_metel: {
    id: 'saiga_metel',
    name: 'Сайга-12К «Метель»',
    shortName: 'Сайга-12К',
    slot: 'primary',
    category: 'shotgun',
    categoryLabel: 'Дробовик',
    caliber: '12/76 Картечь',
    price: 280,
    description: '7 дробин за выстрел с широким конусом картечи. Смертелен вплотную.',
    baseDamage: 14,
    pellets: 7,
    magSize: 8,
    reserveAmmo: 48,
    fireIntervalSec: 0.42,
    reloadTimeSec: 1.75,
    auto: false,
    baseSpread: 0.098,
    adsSpread: 0.068,
    spreadPerShot: 0.015,
    maxBloomSpread: 0.045,
    crouchSpreadMult: 0.8,
    moveSpreadMult: 1.38,
    airSpreadMult: 1.85,
    adsFov: 56,
    adsSpeedFactor: 1.0,
    moveSpeedMult: 0.96,
    telegraphLaser: false,
    oneShotKill: false,
    supportsAttachments: true,
    lastBulletMultiplier: 1.3,
    zoneMultipliers: { head: 1.6, body: 1.0, limb: 0.8 },
    recoilPattern: [
      [0.055, 0.008],
      [0.06, -0.01],
    ],
  },
  pkm_buran: {
    id: 'pkm_buran',
    name: 'ПКМ «Буран»',
    shortName: 'ПКМ',
    slot: 'primary',
    category: 'lmg',
    categoryLabel: 'Пулемёт',
    caliber: '7.62×54R',
    price: 460,
    description: 'Ленточный пулемёт на 75 патронов: мощный огонь на подавление с сильным рассеиванием стоя.',
    baseDamage: 24,
    pellets: 1,
    magSize: 75,
    reserveAmmo: 225,
    fireIntervalSec: 0.092,
    reloadTimeSec: 2.6,
    auto: true,
    baseSpread: 0.054,
    adsSpread: 0.011,
    spreadPerShot: 0.0075,
    maxBloomSpread: 0.082,
    crouchSpreadMult: 0.45,
    moveSpreadMult: 2.4,
    airSpreadMult: 3.8,
    adsFov: 50,
    adsSpeedFactor: 0.78,
    moveSpeedMult: 0.86,
    telegraphLaser: false,
    oneShotKill: false,
    supportsAttachments: true,
    lastBulletMultiplier: 1.5,
    zoneMultipliers: { head: 2.1, body: 1.0, limb: 0.78 },
    recoilPattern: [
      [0.02, 0.004],
      [0.021, -0.005],
      [0.024, 0.006],
      [0.025, -0.006],
      [0.022, 0.003],
    ],
  },
  arbalet_yastreb: {
    id: 'arbalet_yastreb',
    name: 'Арбалет «Ястреб»',
    shortName: 'Арбалет',
    slot: 'primary',
    category: 'crossbow',
    categoryLabel: 'Арбалет',
    caliber: 'Стальной болт',
    price: 320,
    description: 'Бесшумный тяжёлый болт с колоссальным уроном при точном прицеливании.',
    baseDamage: 88,
    pellets: 1,
    magSize: 1,
    reserveAmmo: 16,
    fireIntervalSec: 0.55,
    reloadTimeSec: 1.4,
    auto: false,
    baseSpread: 0.028,
    adsSpread: 0.0014,
    spreadPerShot: 0.012,
    maxBloomSpread: 0.03,
    crouchSpreadMult: 0.5,
    moveSpreadMult: 2.0,
    airSpreadMult: 3.0,
    adsFov: 40,
    adsSpeedFactor: 1.1,
    moveSpeedMult: 1.04,
    telegraphLaser: false,
    oneShotKill: false,
    supportsAttachments: true,
    alwaysSuppressed: true,
    lastBulletMultiplier: 1.18,
    zoneMultipliers: { head: 2.2, body: 1.0, limb: 0.75 },
    recoilPattern: [[0.032, 0.001]],
  },
  sv_iney: {
    id: 'sv_iney',
    name: 'СВ-98 «Иней»',
    shortName: 'СВ-98',
    slot: 'primary',
    category: 'sniper',
    categoryLabel: 'Снайперская',
    caliber: '7.62×54R',
    price: 380,
    description: 'Точная винтовка в прицеле, но огромный разброс без ADS.',
    baseDamage: 72,
    pellets: 1,
    magSize: 5,
    reserveAmmo: 30,
    fireIntervalSec: 0.92,
    reloadTimeSec: 1.95,
    auto: false,
    baseSpread: 0.088,
    adsSpread: 0.0008,
    spreadPerShot: 0.02,
    maxBloomSpread: 0.05,
    crouchSpreadMult: 0.45,
    moveSpreadMult: 2.8,
    airSpreadMult: 4.8,
    adsFov: 28,
    adsSpeedFactor: 0.72,
    moveSpeedMult: 0.92,
    telegraphLaser: false,
    oneShotKill: false,
    supportsAttachments: true,
    lastBulletMultiplier: 1.45,
    zoneMultipliers: { head: 2.5, body: 1.0, limb: 0.72 },
    recoilPattern: [[0.072, 0.004]],
  },
  hevik_osv: {
    id: 'hevik_osv',
    name: 'ХЕВИК ОСВ-96',
    shortName: 'ХЕВИК',
    slot: 'primary',
    category: 'heavy',
    categoryLabel: 'Тяжёлый калибр',
    caliber: '12.7×108',
    price: 650,
    description: 'Ваншот в любую часть тела! Сильный разброс от бедра, долгий зум и красный луч.',
    baseDamage: 120,
    pellets: 1,
    magSize: 4,
    reserveAmmo: 16,
    fireIntervalSec: 1.45,
    reloadTimeSec: 2.85,
    auto: false,
    baseSpread: 0.125,
    adsSpread: 0.0004,
    spreadPerShot: 0.03,
    maxBloomSpread: 0.06,
    crouchSpreadMult: 0.4,
    moveSpreadMult: 3.4,
    airSpreadMult: 5.4,
    adsFov: 22,
    adsSpeedFactor: 0.42,
    moveSpeedMult: 0.78,
    telegraphLaser: true,
    oneShotKill: true,
    supportsAttachments: true,
    lastBulletMultiplier: 1.25,
    zoneMultipliers: { head: 2.0, body: 1.0, limb: 1.0 },
    recoilPattern: [[0.115, 0.008]],
  },
  pya_grach: {
    id: 'pya_grach',
    name: 'ПЯ «Грач»',
    shortName: 'ПЯ-Грач',
    slot: 'secondary',
    category: 'pistol',
    categoryLabel: 'Пистолет',
    caliber: '9×19',
    price: 0,
    description: 'Штатный пистолет во 2-й слот. Быстрая смена и лёгкий разброс при темповой стрельбе.',
    baseDamage: 22,
    pellets: 1,
    magSize: 15,
    reserveAmmo: 75,
    fireIntervalSec: 0.16,
    reloadTimeSec: 1.05,
    auto: false,
    baseSpread: 0.028,
    adsSpread: 0.0042,
    spreadPerShot: 0.007,
    maxBloomSpread: 0.042,
    crouchSpreadMult: 0.55,
    moveSpreadMult: 1.7,
    airSpreadMult: 2.6,
    adsFov: 58,
    adsSpeedFactor: 1.35,
    moveSpeedMult: 1.08,
    telegraphLaser: false,
    oneShotKill: false,
    supportsAttachments: true,
    lastBulletMultiplier: 1.5,
    zoneMultipliers: { head: 2.2, body: 1.0, limb: 0.75 },
    recoilPattern: [
      [0.022, 0.002],
      [0.025, -0.003],
    ],
  },
  rsh_buran: {
    id: 'rsh_buran',
    name: 'РШ-12 «Буран»',
    shortName: 'РШ-12',
    slot: 'secondary',
    category: 'pistol',
    categoryLabel: 'Револьвер',
    caliber: '12.7×55',
    price: 240,
    description: 'Тяжёлый штурмовой револьвер с высоким уроном и ощутимой отдачей.',
    baseDamage: 46,
    pellets: 1,
    magSize: 5,
    reserveAmmo: 30,
    fireIntervalSec: 0.44,
    reloadTimeSec: 1.55,
    auto: false,
    baseSpread: 0.036,
    adsSpread: 0.0032,
    spreadPerShot: 0.015,
    maxBloomSpread: 0.052,
    crouchSpreadMult: 0.5,
    moveSpreadMult: 2.0,
    airSpreadMult: 3.0,
    adsFov: 52,
    adsSpeedFactor: 1.05,
    moveSpeedMult: 1.03,
    telegraphLaser: false,
    oneShotKill: false,
    supportsAttachments: true,
    lastBulletMultiplier: 1.5,
    zoneMultipliers: { head: 2.35, body: 1.0, limb: 0.78 },
    recoilPattern: [[0.068, 0.006]],
  },
  ice_pick: {
    id: 'ice_pick',
    name: 'Альпинистский ледоруб',
    shortName: 'Ледоруб',
    slot: 'melee',
    category: 'melee',
    categoryLabel: 'Ближний бой',
    caliber: 'Холодное',
    price: 0,
    description: 'Мощный удар вплотную, когда кончились патроны. Повышает скорость бега.',
    baseDamage: 52,
    pellets: 1,
    magSize: 1,
    reserveAmmo: 0,
    fireIntervalSec: 0.52,
    reloadTimeSec: 0,
    auto: false,
    baseSpread: 0,
    adsSpread: 0,
    spreadPerShot: 0,
    maxBloomSpread: 0,
    crouchSpreadMult: 1,
    moveSpreadMult: 1,
    airSpreadMult: 1,
    adsFov: 68,
    adsSpeedFactor: 1.2,
    moveSpeedMult: 1.12,
    telegraphLaser: false,
    oneShotKill: false,
    meleeRange: 2.6,
    supportsAttachments: false,
    lastBulletMultiplier: 1.0,
    zoneMultipliers: { head: 1.6, body: 1.0, limb: 0.85 },
    recoilPattern: [[0, 0]],
  },
};

export const AK_WINTER_SPEC = WEAPONS.ak_winter;

export interface AttachmentSpec {
  id: AttachmentId;
  name: string;
  price: number;
  description: string;
}

export const ATTACHMENTS: Record<AttachmentId, AttachmentSpec> = {
  optic: {
    id: 'optic',
    name: 'Оптика «Север-4»',
    price: 120,
    description: 'Снижает разброс на 25% и усиливает зум при прицеливании.',
  },
  suppressor: {
    id: 'suppressor',
    name: 'Глушитель ПБС',
    price: 140,
    description: 'Гасит вспышку выстрела и приглушает звук для врагов.',
  },
  laser: {
    id: 'laser',
    name: 'Лазерный целеуказатель',
    price: 110,
    description: 'Проецирует красный луч ЛЦУ и на 30% точнее бьёт от бедра.',
  },
  extended_mag: {
    id: 'extended_mag',
    name: 'Увеличенный магазин',
    price: 130,
    description: '+50% к ёмкости магазина и запасу патронов.',
  },
};

export interface ThrowableShopSpec {
  id: ThrowableId;
  name: string;
  price: number;
  description: string;
}

export const THROWABLES: Record<ThrowableId, ThrowableShopSpec> = {
  frag: {
    id: 'frag',
    name: 'Граната РГД-Зима',
    price: 75,
    description: 'Взрывная волна в радиусе 6.5 м — до 95 урона и мощная контузия.',
  },
  snowball_rock: {
    id: 'snowball_rock',
    name: 'Снежок с камнем',
    price: 35,
    description: 'Оглушает противника на 2.2 сек, сбивает прицел и сносит мишени.',
  },
  smoke: {
    id: 'smoke',
    name: 'Дымовая шашка РДГ',
    price: 55,
    description: 'Создаёт густую дымовую завесу на 11 сек, скрывая от снайперов и ботов.',
  },
  molotov: {
    id: 'molotov',
    name: 'Коктейль Молотова',
    price: 80,
    description: 'Разбивается при ударе и оставляет зону огня на 7.5 сек (14 урона/сек).',
  },
};

export const BANDAGE_PRICE = 45;
export const ARMOR_PRICE = 110;

export function getEffectiveMagSize(spec: WeaponSpec, attachments: readonly AttachmentId[]): number {
  if (spec.slot === 'melee') return 1;
  if (spec.magSize === 1) return 1;
  if (attachments.includes('extended_mag')) {
    return Math.max(spec.magSize + 1, Math.round(spec.magSize * 1.5));
  }
  return spec.magSize;
}

export function getEffectiveReserveAmmo(spec: WeaponSpec, attachments: readonly AttachmentId[]): number {
  if (spec.slot === 'melee') return 0;
  if (attachments.includes('extended_mag')) {
    return Math.round(spec.reserveAmmo * 1.5);
  }
  return spec.reserveAmmo;
}

export function getEffectiveAdsFov(spec: WeaponSpec, attachments: readonly AttachmentId[]): number {
  if (attachments.includes('optic')) {
    return Math.max(16, spec.adsFov - 8);
  }
  return spec.adsFov;
}

export function calculateZoneDamage(
  spec: WeaponSpec,
  zone: HitZone,
  isLastBullet: boolean,
): number {
  if (spec.oneShotKill) {
    return 120;
  }
  const zoneMult = spec.zoneMultipliers[zone] ?? 1.0;
  const lastMult = isLastBullet ? spec.lastBulletMultiplier : 1.0;
  return Math.round(spec.baseDamage * zoneMult * lastMult);
}
