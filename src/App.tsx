import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Anchor,
  Bandage,
  Bot,
  Camera,
  Coins,
  Crosshair,
  Droplets,
  Flame,
  Mountain,
  Music,
  Palette,
  Play,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Shuffle,
  Skull,
  Snowflake,
  Sparkles,
  Sun,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { GameEngine, type GameHudSnapshot } from './client/GameEngine.ts';
import { WardrobePreview } from './client/player/WardrobePreview.ts';
import {
  type BackpackStyle,
  type CharacterAppearance,
  DEFAULT_APPEARANCE,
  EMOTE_LIST,
  type EmoteId,
  type GlassesStyle,
  type GraphicsQuality,
  type HatStyle,
  isViceCityMap,
  type MapId,
  type MatchMode,
  type PlayerPose,
  type SurfaceType,
  type TorsoStyle,
  type WeatherPhase,
} from './shared/protocol.ts';
import {
  AK_WINTER_SPEC,
  ARMOR_PRICE,
  ATTACHMENTS,
  BANDAGE_PRICE,
  THROWABLES,
  WEAPONS,
  type AttachmentId,
  type HitZone,
  type ThrowableId,
  type WeaponCategory,
  type WeaponId,
} from './shared/weapons.ts';

const SKIN_TONES = [
  { name: 'Светлый', hex: '#f2ccb7' },
  { name: 'Тёплый', hex: '#dab49d' },
  { name: 'Загар Майами', hex: '#c68b67' },
  { name: 'Смуглый', hex: '#945d3f' },
  { name: 'Тёмный', hex: '#5b3725' },
];

const PART_COLORS = [
  '#2b4c7e',
  '#8f2d38',
  '#2f6f5e',
  '#b5651d',
  '#434c5e',
  '#ec4899',
  '#06b6d4',
  '#a855f7',
  '#facc15',
  '#f8fafc',
  '#181f2a',
  '#f43f5e',
];

const HAT_STYLES: Array<{ id: HatStyle; label: string }> = [
  { id: 'none', label: 'Без шапки' },
  { id: 'beanie', label: 'Шапка' },
  { id: 'ushanka', label: 'Ушанка' },
  { id: 'helmet', label: 'Шлем' },
  { id: 'balaclava', label: 'Балаклава' },
  { id: 'cap', label: 'Кепка' },
  { id: 'pompadour', label: 'Помпадур 86' },
  { id: 'visor_cap', label: 'Козырёк' },
];

const GLASSES_STYLES: Array<{ id: GlassesStyle; label: string }> = [
  { id: 'none', label: 'Без очков' },
  { id: 'ski_goggles', label: 'Лыжная маска' },
  { id: 'aviators', label: 'Авиаторы 86' },
  { id: 'neon_visor', label: 'Неон-визор' },
];

const TORSO_STYLES: Array<{ id: TorsoStyle; label: string }> = [
  { id: 'parka', label: 'Зимняя парка' },
  { id: 'hawaiian', label: 'Гавайка 86' },
  { id: 'tactical', label: 'Тактик жилет' },
  { id: 'hoodie', label: 'Худи' },
];

const BACKPACK_STYLES: Array<{ id: BackpackStyle; label: string }> = [
  { id: 'none', label: 'Нет' },
  { id: 'tactical', label: 'Тактический' },
  { id: 'duffel', label: 'Спортивный даффл' },
  { id: 'jetpack', label: 'Неон-джетпак' },
];

const POSE_LABELS: Record<PlayerPose, string> = {
  idle: 'Стоя',
  walk: 'Шаг',
  run: 'Спринт',
  crouch: 'Присед',
  prone: 'Лёжа',
  slide: 'Подкат',
  jump: 'Прыжок',
  roll: 'Перекат',
};

const WEATHER_LABELS: Record<WeatherPhase, string> = {
  calm: 'Мороз',
  snowfall: 'Снегопад',
  blizzard: 'Метель',
};

const SURFACE_LABELS: Record<SurfaceType, string> = {
  snow: 'Утоптанный снег',
  deep_snow: 'Глубокий снег (замедление)',
  ice: 'Замёрзший лёд (инерция)',
  road: 'Асфальт',
  wood: 'Деревянный настил',
  sand: 'Пляжный песок',
  water: 'Океанский прибой',
};

const ZONE_LABELS: Record<HitZone, string> = {
  head: 'ГОЛОВА',
  body: 'ТЕЛО',
  limb: 'КОНЕЧН.',
};

const MAP_OPTIONS: Array<{
  id: MapId;
  label: string;
  tag: string;
  desc: string;
  accent: string;
}> = [
  {
    id: 'vice_beach',
    label: 'Вайс-Сити: Оушен Бич',
    tag: 'Закат · Океан',
    desc: 'Пальмы, пляж, арт-деко отели, спорткары и блики заката на воде',
    accent: 'from-pink-500/25 via-orange-500/20 to-cyan-500/25',
  },
  {
    id: 'vice_downtown',
    label: 'Вайс-Сити: Неон-Даунтаун',
    tag: 'Закат · Неон',
    desc: 'Неоновые небоскрёбы, эстакада, трамплины и ночной бульвар',
    accent: 'from-purple-500/25 via-pink-500/20 to-amber-500/20',
  },
  {
    id: 'plaza',
    label: 'Квартал «Синий час»',
    tag: 'Зима · Город',
    desc: 'Новогодняя площадь, каток, авто и перестрелки на крышах',
    accent: 'from-sky-500/25 via-blue-600/20 to-indigo-500/20',
  },
  {
    id: 'mountain',
    label: 'Горная база «Пик»',
    tag: 'Зима · Горы',
    desc: 'Вышки, подвесной мост, бункер и вертолётная площадка',
    accent: 'from-cyan-500/20 via-slate-500/20 to-sky-700/25',
  },
];

const MAP_LABELS: Record<MapId, string> = {
  plaza: 'Квартал',
  mountain: 'База «Пик»',
  vice_beach: 'Оушен Бич',
  vice_downtown: 'Неон-Даунтаун',
};

const WEAPON_LIST = Object.values(WEAPONS);
const ATTACHMENT_LIST = Object.values(ATTACHMENTS);
const THROWABLE_LIST = Object.values(THROWABLES);

const THROWABLE_SHORT_LABELS: Record<ThrowableId, string> = {
  frag: 'Граната',
  snowball_rock: 'Снежок',
  smoke: 'Дым',
  molotov: 'Молотов',
};

type MenuTab = 'lobby' | 'wardrobe' | 'shop' | 'emotes' | 'settings';
type ArsenalFilter = 'all' | 'rifle' | 'cqb' | 'precision' | 'sidearm';

function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

const STORAGE_KEY = 'winter_fight_settings_v2';

interface SavedSettings {
  callsign?: string;
  appearance?: Partial<CharacterAppearance>;
  quality?: GraphicsQuality;
  bloomEnabled?: boolean;
  sunGlareEnabled?: boolean;
  sensitivity?: number;
  volume?: number;
  muted?: boolean;
}

function loadSavedSettings(): SavedSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SavedSettings;
  } catch {
    return {};
  }
}

const INITIAL_HUD: GameHudSnapshot = {
  player: {
    hp: 100,
    maxHp: 100,
    armor: 0,
    maxArmor: 100,
    stamina: 100,
    bleeding: false,
    stunned: false,
    isDead: false,
    inCover: false,
    canTakeCover: false,
    cameraMode: 'tps',
    pose: 'idle',
    surface: 'snow',
    activeSlot: 'primary',
    weaponId: AK_WINTER_SPEC.id,
    primaryWeaponId: AK_WINTER_SPEC.id,
    secondaryWeaponId: 'pya_grach',
    weaponName: AK_WINTER_SPEC.name,
    weaponCaliber: AK_WINTER_SPEC.caliber,
    weaponCategory: AK_WINTER_SPEC.categoryLabel,
    activeAttachments: [],
    ammo: AK_WINTER_SPEC.magSize,
    magSize: AK_WINTER_SPEC.magSize,
    reserveAmmo: AK_WINTER_SPEC.reserveAmmo,
    isReloading: false,
    reloadProgress: 0,
    isAiming: false,
    isAimingGrenade: false,
    isLastBullet: false,
    activeThrowable: 'frag',
    activeEmote: null,
    speed: 0,
    spread: 18,
    hitMarkerTimer: 0,
    hitMarkerHeadshot: false,
    lastHitDamage: 0,
    lastHitZone: null,
    lastHitLastBullet: false,
    fallStaggerTimer: 0,
    grappleCooldown: 0,
    isGrappling: false,
    onLadder: false,
    drivingVehicleId: null,
    drivingVehicleKind: null,
    vehicleSpeed: 0,
    team: 'ffa',
  },
  economy: {
    fights: 400,
    ownedWeapons: ['ak_winter', 'pya_grach', 'ice_pick'],
    ownedAttachments: [],
    fragCount: 2,
    snowballCount: 3,
    smokeCount: 1,
    molotovCount: 1,
    bandages: 2,
  },
  match: {
    roundNumber: 1,
    timeLeftSec: 180,
    weather: 'snowfall',
    blizzardLevel: 0.35,
    botsEnabled: true,
    mapId: 'plaza',
    mode: 'ffa',
    blueScore: 0,
    redScore: 0,
    pickups: [],
    barrels: [],
    vehicles: [],
  },
  myTeam: 'ffa',
  myStreak: 0,
  canEnterVehicle: false,
  canEnterVehicleKind: null,
  connected: false,
  playersOnline: 1,
  isPointerLocked: false,
  fps: 60,
  killFeed: [],
  scoreboard: [],
  showScoreboard: false,
  notice: null,
  death: {
    isDead: false,
    killedByName: '',
    killedByWeapon: '',
    killedByHeadshot: false,
    respawnLeftSec: 0,
  },
};

function ColorRow({
  label,
  value,
  onChange,
  palette = PART_COLORS,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  palette?: string[];
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
        <span>{label}</span>
        <span className="font-mono-hud text-[10px] text-slate-400 uppercase">{value}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {palette.map((hex) => (
          <button
            key={hex}
            type="button"
            onClick={() => onChange(hex)}
            className={`w-6 h-6 rounded-md border-2 transition-transform cursor-pointer ${
              value.toLowerCase() === hex.toLowerCase()
                ? 'border-amber-400 scale-110'
                : 'border-white/20 hover:border-white/55'
            }`}
            style={{ backgroundColor: hex }}
            title={hex}
          />
        ))}
        <label
          className="w-6 h-6 rounded-md border border-white/25 bg-[#08101e] flex items-center justify-center cursor-pointer hover:border-amber-400"
          title="Свой цвет"
        >
          <Palette className="w-3.5 h-3.5 text-slate-300" />
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="sr-only"
          />
        </label>
      </div>
    </div>
  );
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const wardrobeCanvasRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const wardrobePreviewRef = useRef<WardrobePreview | null>(null);
  const initialSettings = useRef<SavedSettings>(loadSavedSettings()).current;

  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [callsign, setCallsign] = useState(initialSettings.callsign || 'Снежный Волк');
  const [appearance, setAppearance] = useState<CharacterAppearance>({
    ...DEFAULT_APPEARANCE,
    ...(initialSettings.appearance ?? {}),
  });
  const [quality, setQuality] = useState<GraphicsQuality>(initialSettings.quality || 'medium');
  const [bloomEnabled, setBloomEnabled] = useState(initialSettings.bloomEnabled ?? true);
  const [sunGlareEnabled, setSunGlareEnabled] = useState(initialSettings.sunGlareEnabled ?? true);
  const [sensitivity, setSensitivity] = useState(initialSettings.sensitivity ?? 1.0);
  const [volume, setVolume] = useState(initialSettings.volume ?? 0.85);
  const [muted, setMuted] = useState(Boolean(initialSettings.muted));

  const [menuTab, setMenuTab] = useState<MenuTab>('lobby');
  const [arsenalFilter, setArsenalFilter] = useState<ArsenalFilter>('all');
  const [wardrobeEmote, setWardrobeEmote] = useState<EmoteId | null>(null);
  const [emoteWheelOpen, setEmoteWheelOpen] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          callsign,
          appearance,
          quality,
          bloomEnabled,
          sunGlareEnabled,
          sensitivity,
          volume,
          muted,
        }),
      );
    } catch {
      // Игнорируем ограничения storage
    }
  }, [callsign, appearance, quality, bloomEnabled, sunGlareEnabled, sensitivity, volume, muted]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(
      container,
      callsign,
      appearance,
      setHud,
      () => {
        setEmoteWheelOpen(false);
        setMenuTab('shop');
      },
      () => {
        setEmoteWheelOpen((prev) => !prev);
      },
    );
    if (initialSettings.quality && initialSettings.quality !== 'medium') {
      engine.setGraphicsQuality(initialSettings.quality);
    }
    engine.setBloomEnabled(initialSettings.bloomEnabled ?? true);
    engine.setSunGlareEnabled(initialSettings.sunGlareEnabled ?? true);
    engine.setSensitivity(initialSettings.sensitivity ?? 1.0);
    engine.setMasterVolume(initialSettings.volume ?? 0.85);
    if (initialSettings.muted) {
      engine.setMuted(true);
    }
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Инициализация 3D-подиума в Гардеробе только когда вкладка активна и меню открыто
  const isMenuOpen = !hud.isPointerLocked && !emoteWheelOpen && !hud.death.isDead;

  useEffect(() => {
    if (!isMenuOpen || menuTab !== 'wardrobe') {
      if (wardrobePreviewRef.current) {
        wardrobePreviewRef.current.dispose();
        wardrobePreviewRef.current = null;
      }
      return;
    }

    const container = wardrobeCanvasRef.current;
    if (!container) return;

    const preview = new WardrobePreview(container, appearance, hud.player.weaponId);
    preview.setEmote(wardrobeEmote);
    wardrobePreviewRef.current = preview;

    return () => {
      preview.dispose();
      wardrobePreviewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMenuOpen, menuTab]);

  useEffect(() => {
    wardrobePreviewRef.current?.setAppearance(appearance);
  }, [appearance]);

  useEffect(() => {
    wardrobePreviewRef.current?.setWeapon(hud.player.weaponId, hud.player.activeAttachments);
  }, [hud.player.weaponId, hud.player.activeAttachments]);

  useEffect(() => {
    wardrobePreviewRef.current?.setEmote(wardrobeEmote);
  }, [wardrobeEmote]);

  // Закрываем колесо эмоций автоматически при захвате курсора или смерти
  useEffect(() => {
    if (hud.isPointerLocked || hud.death.isDead) {
      setEmoteWheelOpen(false);
    }
  }, [hud.isPointerLocked, hud.death.isDead]);

  const updateAppearancePart = <K extends keyof CharacterAppearance>(
    key: K,
    val: CharacterAppearance[K],
  ) => {
    setAppearance((prev) => {
      const next = { ...prev, [key]: val };
      engineRef.current?.updateProfile(callsign, next);
      return next;
    });
  };

  const applyPreset = (preset: 'winter' | 'vice' | 'random') => {
    let next: CharacterAppearance;
    if (preset === 'winter') {
      next = { ...DEFAULT_APPEARANCE };
    } else if (preset === 'vice') {
      next = {
        skinTone: '#c68b67',
        hatStyle: 'pompadour',
        hatColor: '#221814',
        glassesStyle: 'aviators',
        torsoStyle: 'hawaiian',
        jacketColor: '#ec4899',
        scarfColor: '#22d3ee',
        glovesColor: '#181f2a',
        pantsColor: '#f8fafc',
        bootsColor: '#f8fafc',
        backpackStyle: 'duffel',
        backpackColor: '#06b6d4',
      };
    } else {
      const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
      next = {
        skinTone: pick(SKIN_TONES).hex,
        hatStyle: pick(HAT_STYLES).id,
        hatColor: pick(PART_COLORS),
        glassesStyle: pick(GLASSES_STYLES).id,
        torsoStyle: pick(TORSO_STYLES).id,
        jacketColor: pick(PART_COLORS),
        scarfColor: pick(PART_COLORS),
        glovesColor: pick(PART_COLORS),
        pantsColor: pick(PART_COLORS),
        bootsColor: pick(PART_COLORS),
        backpackStyle: pick(BACKPACK_STYLES).id,
        backpackColor: pick(PART_COLORS),
      };
    }
    setAppearance(next);
    engineRef.current?.updateProfile(callsign, next);
  };

  const handleEnterGame = () => {
    if (hud.death.isDead) return;
    setEmoteWheelOpen(false);
    engineRef.current?.updateProfile(callsign, appearance);
    engineRef.current?.requestPointerLock();
  };

  const handlePlayEmoteInGame = (emoteId: EmoteId) => {
    setEmoteWheelOpen(false);
    engineRef.current?.updateProfile(callsign, appearance);
    engineRef.current?.triggerEmote(emoteId);
    engineRef.current?.requestPointerLock();
  };

  const handleQualityChange = (q: GraphicsQuality) => {
    setQuality(q);
    engineRef.current?.setGraphicsQuality(q);
  };

  const handleBloomToggle = () => {
    const next = !bloomEnabled;
    setBloomEnabled(next);
    engineRef.current?.setBloomEnabled(next);
  };

  const handleSunGlareToggle = () => {
    const next = !sunGlareEnabled;
    setSunGlareEnabled(next);
    engineRef.current?.setSunGlareEnabled(next);
  };

  const handleSensitivityChange = (val: number) => {
    setSensitivity(val);
    engineRef.current?.setSensitivity(val);
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    engineRef.current?.setMasterVolume(val);
    if (val > 0 && muted) {
      setMuted(false);
      engineRef.current?.setMuted(false);
    }
  };

  const handleMuteToggle = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.setMuted(next);
  };

  const getThrowableCount = (id: ThrowableId): number => {
    if (id === 'frag') return hud.economy.fragCount;
    if (id === 'snowball_rock') return hud.economy.snowballCount;
    if (id === 'smoke') return hud.economy.smokeCount;
    return hud.economy.molotovCount;
  };

  const filteredWeapons = useMemo(() => {
    const list = WEAPON_LIST.filter((w) => w.slot !== 'melee');
    if (arsenalFilter === 'all') return list;
    const mapCat: Record<Exclude<ArsenalFilter, 'all'>, WeaponCategory[]> = {
      rifle: ['assault', 'lmg'],
      cqb: ['smg', 'shotgun'],
      precision: ['sniper', 'heavy'],
      sidearm: ['pistol', 'crossbow'],
    };
    return list.filter((w) => mapCat[arsenalFilter].includes(w.category));
  }, [arsenalFilter]);

  const { player, economy, match, death } = hud;
  const isVice = isViceCityMap(match.mapId);
  const gapPx = Math.round(player.spread);
  const isSniperAim =
    hud.isPointerLocked &&
    player.isAiming &&
    (player.weaponId === 'sv_iney' ||
      player.weaponId === 'hevik_osv' ||
      player.activeAttachments.includes('optic'));

  const vehicleLabel = (kind: GameHudSnapshot['canEnterVehicleKind']) => {
    if (kind === 'snowmobile') return 'снегоход';
    if (kind === 'sports') return 'спорткар';
    if (kind === 'convertible') return 'кабриолет';
    return 'машину';
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#09111e]">
      {/* Изолированный контейнер под WebGL Canvas */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Кровь, иней или оглушение по краям экрана */}
      {(player.hp < 40 || player.bleeding || player.stunned || player.fallStaggerTimer > 0) &&
        !death.isDead && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              boxShadow:
                player.bleeding || player.hp < 40
                  ? 'inset 0 0 115px rgba(220, 38, 38, 0.44)'
                  : player.stunned
                    ? 'inset 0 0 130px rgba(147, 197, 253, 0.65)'
                    : 'inset 0 0 110px rgba(186, 224, 255, 0.45)',
            }}
          />
        )}

      {/* Экран смерти с КД на спавн и именем убийцы */}
      {death.isDead && (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center bg-[#18050a]/78"
          style={{ boxShadow: 'inset 0 0 170px rgba(220, 38, 38, 0.65)' }}
        >
          <div className="w-full max-w-lg mx-4 rounded-2xl bg-[#0e0b16]/96 border-2 border-rose-500/60 p-7 text-center shadow-2xl">
            <div className="mx-auto w-14 h-14 rounded-full bg-rose-500/20 border border-rose-400/50 flex items-center justify-center mb-3">
              <Skull className="w-7 h-7 text-rose-400" />
            </div>
            <div className="text-xs font-mono-hud uppercase tracking-[0.22em] text-rose-300">
              Вы выбыли из боя
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-wide mt-1">
              ВАС УБИЛ <span className="text-rose-400">{death.killedByName}</span>
            </h2>
            <div className="mt-2.5 flex items-center justify-center gap-2 text-xs text-slate-300">
              <span className="px-2.5 py-1 rounded bg-white/8 border border-white/10 font-medium">
                Оружие: {death.killedByWeapon}
              </span>
              {death.killedByHeadshot && (
                <span className="px-2.5 py-1 rounded bg-amber-400/20 border border-amber-400/50 text-amber-300 font-bold">
                  ВЫСТРЕЛ В ГОЛОВУ
                </span>
              )}
            </div>

            <div className="mt-6 pt-5 border-t border-white/10">
              <div className="text-xs text-slate-300 mb-2">
                Возрождение через{' '}
                <span className="font-mono-hud text-lg font-bold text-amber-300">
                  {death.respawnLeftSec.toFixed(1)} сек...
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 transition-[width] duration-75"
                  style={{
                    width: `${Math.max(0, Math.min(100, ((4 - death.respawnLeftSec) / 4) * 100))}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Колесо эмоций Fortnite-style по клавише [U] */}
      {emoteWheelOpen && !death.isDead && (
        <div className="absolute inset-0 z-25 flex items-center justify-center bg-[#060c18]/75 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-[#0b1528]/96 border border-cyan-400/35 p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Music className="w-5 h-5 text-pink-400" />
                <h2 className="font-display text-xl font-bold text-white tracking-wide">
                  ЭМОЦИИ И ТАНЦЫ
                </h2>
              </div>
              <button
                onClick={() => {
                  setEmoteWheelOpen(false);
                  engineRef.current?.requestPointerLock();
                }}
                className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
              >
                Закрыть [Esc]
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-4">
              {EMOTE_LIST.map((em) => (
                <button
                  key={em.id}
                  onClick={() => handlePlayEmoteInGame(em.id)}
                  className="group rounded-xl bg-[#08101e] hover:bg-[#111d36] border border-white/12 hover:border-cyan-400/60 p-3.5 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: em.accentColor }}
                    />
                    <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono-hud text-[10px] text-amber-300">
                      [{em.keyHint}]
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-white group-hover:text-cyan-200">
                    {em.name}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    {em.subtitle}
                  </div>
                  <div className="mt-2 text-[10px] font-mono-hud text-pink-300">{em.bpm} BPM</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Прицельная сетка ADS */}
      {hud.isPointerLocked && player.isAiming && !death.isDead && (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          style={{
            background: isSniperAim
              ? 'radial-gradient(circle at center, transparent 150px, rgba(4, 8, 16, 0.88) 290px)'
              : 'radial-gradient(circle at center, transparent 170px, rgba(6, 12, 24, 0.46) 380px)',
          }}
        >
          {isSniperAim ? (
            <div className="relative w-72 h-72 rounded-full border border-white/25 flex items-center justify-center">
              <div className="absolute inset-x-0 h-[1px] bg-white/25" />
              <div className="absolute inset-y-0 w-[1px] bg-white/25" />
              {player.weaponId === 'hevik_osv' && (
                <div className="absolute bottom-4 text-[10px] font-mono-hud text-red-400 tracking-wider uppercase">
                  ХЕВИК 12.7 · ЛАЗЕР АКТИВЕН
                </div>
              )}
            </div>
          ) : (
            <div className="w-44 h-44 rounded-full border border-white/15" />
          )}
        </div>
      )}

      {/* Верхняя левая панель */}
      <div className="pointer-events-none absolute top-4 left-5 flex flex-wrap items-center gap-2.5 px-3.5 py-2 rounded-lg bg-[#0a1322]/90 border border-white/10 text-xs text-slate-200">
        <span className="font-display tracking-wide text-sm font-semibold text-amber-300">
          {isVice ? 'VICE & WINTER PvP' : 'WINTER FIGHT'}
        </span>
        <span className="text-slate-500">·</span>
        <span className={isVice ? 'text-pink-300 font-medium' : 'text-sky-200 font-medium'}>
          {MAP_LABELS[match.mapId]}
        </span>
        <span className="text-slate-500">·</span>
        {match.mode === 'tdm' ? (
          <span className="font-mono-hud font-semibold flex items-center gap-1.5">
            <span className="text-sky-400">Синие {match.blueScore}</span>
            <span className="text-slate-400">:</span>
            <span className="text-rose-400">{match.redScore} Красные</span>
            <span className="text-slate-500">·</span>
          </span>
        ) : null}
        <span className="font-mono-hud text-white font-semibold">
          Раунд {match.roundNumber} · {formatClock(match.timeLeftSec)}
        </span>
        <span className="text-slate-500">·</span>
        <span className="flex items-center gap-1 text-sky-200">
          {isVice ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-300" />
              <span className="text-amber-200">Закат</span>
            </>
          ) : (
            <>
              <Snowflake className="w-3.5 h-3.5 text-sky-300" />
              {WEATHER_LABELS[match.weather]}
            </>
          )}
        </span>
        <span className="text-slate-500">·</span>
        <span className="font-mono-hud text-amber-300 font-semibold flex items-center gap-1">
          <Coins className="w-3.5 h-3.5" />
          {economy.fights} ф.
        </span>
        {hud.myStreak >= 2 && (
          <>
            <span className="text-slate-500">·</span>
            <span className="font-mono-hud text-orange-300 font-semibold">
              Серия {hud.myStreak}
            </span>
          </>
        )}
        <span className="text-slate-500">·</span>
        <span className="font-mono-hud">
          {hud.connected ? `Игроки: ${hud.playersOnline}` : 'Локально'}
        </span>
        <span className="text-slate-500">·</span>
        <span className="font-mono-hud text-sky-300">{hud.fps} FPS</span>
      </div>

      {/* Верхнее уведомление */}
      {hud.notice && (
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-lg bg-[#0a1322]/95 border border-amber-400/40 text-xs font-medium text-amber-200 shadow-lg">
          {hud.notice}
        </div>
      )}

      {/* Подсказка прицеливания гранатой / эмоций / транспорта / лестниц / укрытий */}
      {hud.isPointerLocked &&
        !death.isDead &&
        (player.isAimingGrenade ||
          player.activeEmote ||
          player.drivingVehicleId ||
          hud.canEnterVehicle ||
          player.onLadder ||
          player.inCover ||
          player.canTakeCover) && (
          <div className="pointer-events-none absolute bottom-52 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-lg bg-[#0a1322]/92 border border-sky-400/40 text-xs text-sky-100 font-mono-hud">
            {player.isAimingGrenade
              ? `ТРАЕКТОРИЯ: ${THROWABLE_SHORT_LABELS[player.activeThrowable]} · Отпустите [G] — бросок · ПКМ — отмена`
              : player.activeEmote
                ? `Танец активен · Движение или выстрел — отмена · [5-0] / [U] Сменить эмоцию`
                : player.drivingVehicleId
                  ? `${player.drivingVehicleKind === 'snowmobile' ? 'Снегоход' : player.drivingVehicleKind === 'sports' ? 'Спорткар' : player.drivingVehicleKind === 'convertible' ? 'Кабриолет' : 'Автомобиль'} · ${Math.round(player.vehicleSpeed * 3.6)} км/ч · WASD — управление · [F] Выйти`
                  : hud.canEnterVehicle
                    ? `Нажмите [F], чтобы сесть в ${vehicleLabel(hud.canEnterVehicleKind)}`
                    : player.onLadder
                      ? 'На лестнице · [W]/[S] — вверх/вниз · [Space] — спрыгнуть'
                      : player.inCover
                        ? 'В укрытии · A/D вдоль стены · ПКМ — выглянуть · [E] или [S] — выйти'
                        : 'Нажмите [E], чтобы прижаться к укрытию'}
          </div>
        )}

      {/* Верхний правый блок: лог попаданий */}
      {hud.killFeed.length > 0 && (
        <div className="pointer-events-none absolute top-4 right-5 flex flex-col items-end gap-1.5">
          {hud.killFeed.map((item) => (
            <div
              key={item.id}
              className="px-3 py-1.5 rounded-md bg-[#0a1322]/85 border border-white/10 text-xs text-slate-100 flex items-center gap-2"
            >
              <span className="font-semibold text-sky-300">{item.attacker}</span>
              <span className="text-slate-400">[{item.weapon}]</span>
              <span className="text-slate-400">→</span>
              <span className={item.headshot ? 'font-semibold text-amber-300' : 'text-slate-200'}>
                {item.victim}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Таблица боя по [Tab] */}
      {hud.isPointerLocked && hud.showScoreboard && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#050b16]/55">
          <div className="w-full max-w-lg rounded-xl bg-[#0b1526]/95 border border-white/15 p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2 font-display text-lg font-semibold text-white">
                <Trophy className="w-4 h-4 text-amber-400" />
                {match.mode === 'tdm'
                  ? `КОМАНДНЫЙ БОЙ · Синие ${match.blueScore} : ${match.redScore} Красные`
                  : `РАУНД ${match.roundNumber} · ${formatClock(match.timeLeftSec)}`}
              </div>
              <span className="text-xs text-slate-400">
                Бойцов: {hud.scoreboard.length} · {formatClock(match.timeLeftSec)}
              </span>
            </div>
            <div className="mt-3 space-y-1.5 text-xs">
              <div className="grid grid-cols-12 text-slate-400 px-2 pb-1">
                <span className="col-span-5">Боец</span>
                <span className="col-span-3">Оружие</span>
                <span className="col-span-2 text-right">У/С (Сер.)</span>
                <span className="col-span-2 text-right">Файты</span>
              </div>
              {hud.scoreboard.map((row) => (
                <div
                  key={row.id}
                  className={`grid grid-cols-12 items-center px-2.5 py-2 rounded-lg ${
                    row.isLocal
                      ? 'bg-amber-400/15 text-amber-100 border border-amber-400/30'
                      : 'bg-white/5 text-slate-200'
                  }`}
                >
                  <span className="col-span-5 font-semibold truncate flex items-center gap-1.5">
                    {row.team !== 'ffa' && (
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          row.team === 'blue' ? 'bg-sky-400' : 'bg-rose-400'
                        }`}
                      />
                    )}
                    <span className="truncate">
                      {row.name}
                      {row.isBot ? ' [Бот]' : ''}
                    </span>
                  </span>
                  <span className="col-span-3 text-slate-300 truncate">{row.weaponName}</span>
                  <span className="col-span-2 text-right font-mono-hud">
                    {row.kills}/{row.deaths}
                    {row.streak >= 2 ? ` (${row.streak})` : ''}
                  </span>
                  <span className="col-span-2 text-right font-mono-hud text-amber-300">
                    {row.isBot ? '—' : row.fights}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Динамический прицел и цифры урона */}
      {hud.isPointerLocked && !death.isDead && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="relative w-0 h-0">
            {!player.isAiming && player.activeSlot !== 'melee' && (
              <>
                <div
                  className="absolute w-[2px] h-2.5 bg-white/90 -translate-x-1/2"
                  style={{ bottom: `${gapPx}px` }}
                />
                <div
                  className="absolute w-[2px] h-2.5 bg-white/90 -translate-x-1/2"
                  style={{ top: `${gapPx}px` }}
                />
                <div
                  className="absolute h-[2px] w-2.5 bg-white/90 -translate-y-1/2"
                  style={{ right: `${gapPx}px` }}
                />
                <div
                  className="absolute h-[2px] w-2.5 bg-white/90 -translate-y-1/2"
                  style={{ left: `${gapPx}px` }}
                />
              </>
            )}

            <div
              className={`absolute rounded-full -translate-x-1/2 -translate-y-1/2 ${
                player.isAiming
                  ? 'w-1.5 h-1.5 bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]'
                  : 'w-1 h-1 bg-amber-300'
              }`}
            />

            {player.hitMarkerTimer > 0 && (
              <>
                <div
                  className={`absolute w-5 h-5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 ${
                    player.hitMarkerHeadshot ? 'border-red-500' : 'border-amber-300'
                  }`}
                />
                {player.lastHitZone && player.lastHitDamage > 0 && (
                  <div
                    className={`absolute left-5 -top-5 whitespace-nowrap font-mono-hud text-xs font-bold ${
                      player.hitMarkerHeadshot ? 'text-red-400' : 'text-amber-300'
                    }`}
                  >
                    -{player.lastHitDamage} {ZONE_LABELS[player.lastHitZone]}
                    {player.lastHitLastBullet ? ' · ФИНАЛ!' : ''}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Нижняя левая панель: Броня, Здоровье, Выносливость */}
      <div className="pointer-events-none absolute bottom-5 left-5 w-76 rounded-xl bg-[#0a1322]/90 border border-white/10 p-3.5 flex flex-col gap-2">
        {player.armor > 0 && (
          <>
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span className="flex items-center gap-1.5 font-medium text-sky-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                Бронежилет
              </span>
              <span className="font-mono-hud font-bold text-sky-200">
                {player.armor} / {player.maxArmor}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden mb-0.5">
              <div
                className="h-full bg-sky-400 transition-[width] duration-75"
                style={{ width: `${(player.armor / player.maxArmor) * 100}%` }}
              />
            </div>
          </>
        )}

        <div className="flex items-center justify-between text-xs text-slate-300">
          <span className="flex items-center gap-1.5 font-medium">
            <Shield className="w-3.5 h-3.5 text-emerald-400" />
            Здоровье
            {player.bleeding && (
              <span className="ml-1 inline-flex items-center gap-1 text-red-400 font-semibold">
                <Droplets className="w-3 h-3" />
                Кровь [H]
              </span>
            )}
            {player.stunned && <span className="ml-1 text-sky-300 font-semibold">Оглушён!</span>}
          </span>
          <span
            className={`font-mono-hud font-bold ${
              player.hp < 35 ? 'text-red-400' : 'text-white'
            }`}
          >
            {player.hp} / {player.maxHp}
          </span>
        </div>
        <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
          <div
            className={`h-full transition-[width] duration-75 ${
              player.hp < 35 ? 'bg-red-500' : 'bg-emerald-500'
            }`}
            style={{ width: `${(player.hp / player.maxHp) * 100}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-xs text-slate-300 mt-0.5">
          <span className="flex items-center gap-1.5 font-medium">
            <Zap className="w-3.5 h-3.5 text-sky-400" />
            Выносливость
          </span>
          <span className="font-mono-hud text-sky-200">{player.stamina}%</span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-sky-400 transition-[width] duration-75"
            style={{ width: `${player.stamina}%` }}
          />
        </div>

        <div className="pt-1.5 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-300">
          <span>
            Поза: <strong className="text-white">{POSE_LABELS[player.pose]}</strong>
            {player.inCover ? ' (Укрытие)' : ''}
          </span>
          <span className="flex items-center gap-1 text-amber-300 font-medium">
            <Camera className="w-3.5 h-3.5" />
            {player.cameraMode === 'fps' ? '1-е лицо [V]' : '3-е лицо [V]'}
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>
            Покрытие: <span className="text-slate-200">{SURFACE_LABELS[player.surface]}</span>
          </span>
          <span
            className={`flex items-center gap-1 font-mono-hud font-semibold ${
              player.grappleCooldown <= 0 ? 'text-emerald-300' : 'text-slate-400'
            }`}
          >
            <Anchor className="w-3 h-3" />
            {player.isGrappling
              ? 'Трос...'
              : player.grappleCooldown <= 0
                ? 'Крюк [T]'
                : `${player.grappleCooldown.toFixed(1)}с`}
          </span>
        </div>
      </div>

      {/* Нижняя правая панель */}
      <div className="pointer-events-none absolute bottom-5 right-5 rounded-xl bg-[#0a1322]/90 border border-white/10 p-3.5 flex flex-col gap-2.5 min-w-80">
        <div className="grid grid-cols-3 gap-1.5 text-[11px]">
          <div
            className={`px-2 py-1 rounded border ${
              player.activeSlot === 'primary'
                ? 'bg-amber-400/15 border-amber-400/50 text-amber-200 font-semibold'
                : 'bg-white/5 border-white/10 text-slate-400'
            }`}
          >
            [1] {WEAPONS[player.primaryWeaponId].shortName}
          </div>
          <div
            className={`px-2 py-1 rounded border ${
              player.activeSlot === 'secondary'
                ? 'bg-amber-400/15 border-amber-400/50 text-amber-200 font-semibold'
                : 'bg-white/5 border-white/10 text-slate-400'
            }`}
          >
            [2] {WEAPONS[player.secondaryWeaponId].shortName}
          </div>
          <div
            className={`px-2 py-1 rounded border ${
              player.activeSlot === 'melee'
                ? 'bg-amber-400/15 border-amber-400/50 text-amber-200 font-semibold'
                : 'bg-white/5 border-white/10 text-slate-400'
            }`}
          >
            [3] Ледоруб
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[11px] text-slate-400">
              {player.weaponCategory} · {player.weaponCaliber}
            </div>
            <div className="font-display text-base font-semibold tracking-wide text-white">
              {player.weaponName}
            </div>
          </div>
          {player.activeSlot === 'melee' ? (
            <div className="font-mono-hud text-sm font-bold text-sky-300">БЛИЖНИЙ БОЙ</div>
          ) : (
            <div className="font-mono-hud text-2xl font-bold flex items-baseline gap-1">
              <span
                className={
                  player.isLastBullet
                    ? 'text-cyan-300'
                    : player.ammo === 0
                      ? 'text-red-400'
                      : 'text-white'
                }
              >
                {player.ammo}
              </span>
              <span className="text-sm text-slate-400 font-normal">/ {player.reserveAmmo}</span>
            </div>
          )}
        </div>

        {player.activeAttachments.length > 0 && player.activeSlot !== 'melee' && (
          <div className="text-[11px] text-slate-300 flex flex-wrap gap-x-2">
            {player.activeAttachments.map((att) => (
              <span key={att} className="text-sky-300">
                + {ATTACHMENTS[att].name}
              </span>
            ))}
          </div>
        )}

        {player.isLastBullet && !player.isReloading && (
          <div className="text-[11px] font-medium text-cyan-300">
            Последний патрон · усиленный урон
          </div>
        )}

        {player.isReloading && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-amber-300 font-medium">
              <span>Перезарядка</span>
              <span className="font-mono-hud">{Math.round(player.reloadProgress * 100)}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-[width] duration-75"
                style={{ width: `${player.reloadProgress * 100}%` }}
              />
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-[11px] text-slate-300">
          <span className="flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-orange-400" />
            [G]{' '}
            <strong className="text-white">
              {THROWABLE_SHORT_LABELS[player.activeThrowable]} ({getThrowableCount(player.activeThrowable)})
            </strong>
            <span className="text-slate-500">[X]</span>
          </span>
          <span className="flex items-center gap-1">
            <Bandage className="w-3.5 h-3.5 text-emerald-400" />
            [H] {economy.bandages}
          </span>
          <span className="text-pink-300 font-medium">[U] Танцы</span>
          <span className="text-amber-300 font-medium">[B] Магазин</span>
        </div>
      </div>

      {/* Главное меню / Пауза */}
      {isMenuOpen && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#060b16]/78 p-3 sm:p-5">
          <div className="w-full max-w-5xl max-h-[93vh] flex flex-col rounded-2xl bg-[#0b1424]/96 border border-white/14 shadow-2xl overflow-hidden">
            {/* Шапка меню */}
            <div className="px-6 py-4 border-b border-white/10 bg-[#08101d] flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-pink-500 via-amber-400 to-cyan-400 flex items-center justify-center text-slate-950 font-display font-bold text-lg shadow-lg">
                  WF
                </div>
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white leading-none">
                    WINTER &amp; VICE PvP
                  </h1>
                  <p className="text-xs text-slate-400 mt-1">
                    Зима и Вайс-Сити · Шейдеры Bloom · Кастомизация 3D · Эмоции с музыкой
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="px-3 py-1.5 rounded-lg bg-[#0d192c] border border-amber-400/35 flex items-center gap-1.5 text-sm font-mono-hud font-bold text-amber-300">
                  <Coins className="w-4 h-4" />
                  {economy.fights} ф.
                </div>
                <button
                  onClick={() => engineRef.current?.toggleBots(!match.botsEnabled)}
                  className={`px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    match.botsEnabled
                      ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                      : 'bg-[#0d192c] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  Боты: {match.botsEnabled ? 'Вкл' : 'Выкл'}
                </button>
                <button
                  onClick={handleMuteToggle}
                  className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
                  title={muted ? 'Включить звук' : 'Выключить звук'}
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Навигация по вкладкам */}
            <div className="px-6 pt-3 pb-2 border-b border-white/10 flex flex-wrap items-center gap-2 bg-[#0a1220]">
              {(
                [
                  { id: 'lobby', label: 'Лобби и карты', icon: Mountain },
                  { id: 'wardrobe', label: 'Гардероб 3D', icon: Palette },
                  { id: 'shop', label: 'Арсенал', icon: ShoppingBag },
                  { id: 'emotes', label: 'Эмоции', icon: Music },
                  { id: 'settings', label: 'Графика и звук', icon: Settings },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => setMenuTab(id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    menuTab === id
                      ? 'bg-amber-400 text-slate-950 shadow'
                      : 'bg-[#0e192d] text-slate-300 hover:text-white border border-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {/* Контент вкладок */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {/* 1. ЛОББИ И КАРТЫ */}
              {menuTab === 'lobby' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 space-y-4">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                        <Mountain className="w-3.5 h-3.5 text-amber-300" />
                        Выберите арену (Зима или Вайс-Сити)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {MAP_OPTIONS.map((m) => (
                          <button
                            key={m.id}
                            onClick={() => engineRef.current?.switchMap(m.id)}
                            className={`p-3 rounded-xl border text-left transition-all cursor-pointer bg-gradient-to-br ${m.accent} ${
                              match.mapId === m.id
                                ? 'border-amber-400 ring-1 ring-amber-400/50 text-white'
                                : 'border-white/12 text-slate-300 hover:border-white/35'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-white">{m.label}</span>
                              <span className="text-[10px] font-mono-hud px-1.5 py-0.5 rounded bg-black/40 text-amber-200">
                                {m.tag}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-300 mt-1 leading-snug">
                              {m.desc}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">
                          Позывной игрока
                        </label>
                        <input
                          type="text"
                          maxLength={18}
                          value={callsign}
                          onChange={(e) => {
                            setCallsign(e.target.value);
                            engineRef.current?.updateProfile(e.target.value, appearance);
                          }}
                          className="w-full px-3 py-2 rounded-lg bg-[#08101e] border border-white/15 text-sm text-white focus:outline-none focus:border-amber-400"
                          placeholder="Введите позывной..."
                        />
                      </div>

                      <div>
                        <div className="text-xs font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-sky-300" />
                          Режим боя
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {(
                            [
                              ['ffa', 'Каждый за себя'],
                              ['tdm', 'Команды 2×2'],
                            ] as ReadonlyArray<readonly [MatchMode, string]>
                          ).map(([mId, mLabel]) => (
                            <button
                              key={mId}
                              onClick={() => engineRef.current?.switchMode(mId)}
                              className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                                match.mode === mId
                                  ? 'bg-sky-400/20 border-sky-400/60 text-sky-100'
                                  : 'bg-[#08101e] border-white/10 text-slate-300 hover:border-white/30'
                              }`}
                            >
                              {mLabel}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-5 rounded-xl bg-[#08101e] border border-white/10 p-4 text-xs text-slate-300 space-y-2">
                    <div className="font-semibold text-white mb-2 flex items-center gap-1.5">
                      <Crosshair className="w-3.5 h-3.5 text-amber-400" />
                      Управление в бою
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Сесть / выйти из авто и спорткара</span>
                      <span className="font-mono-hud text-amber-300">F</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Траектория гранаты (зажать)</span>
                      <span className="font-mono-hud text-cyan-300">Зажать G · ПКМ отмена</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Эмоции и танцы с музыкой</span>
                      <span className="font-mono-hud text-pink-300">5–0 или U (Колесо)</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Крюк-кошка на крыши и вышки</span>
                      <span className="font-mono-hud text-emerald-300">T (до 36 м)</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Укрытие / Выглянуть</span>
                      <span className="font-mono-hud text-sky-300">E / ПКМ у стены</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Присед / Лёжа / Подкат / Перекат</span>
                      <span className="font-mono-hud text-white">C / Z / Shift+C / Q</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Смена типа гранат / Бинт</span>
                      <span className="font-mono-hud text-white">X (или 4) / H</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Камера 1-е / 3-е лицо</span>
                      <span className="font-mono-hud text-white">V</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Арсенал / Таблица счёта</span>
                      <span className="font-mono-hud text-amber-300">B / Tab</span>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. ГАРДЕРОБ 3D (ФУЛЛ КАСТОМИЗАЦИЯ) */}
              {menuTab === 'wardrobe' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-5 flex flex-col gap-3">
                    <div className="relative rounded-2xl bg-gradient-to-b from-[#131d36] via-[#0b1324] to-[#080d18] border border-cyan-400/25 overflow-hidden h-[360px]">
                      <div ref={wardrobeCanvasRef} className="w-full h-full" />
                      <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded bg-black/55 text-[10px] font-mono-hud text-cyan-200">
                        Потяните мышью, чтобы вращать модель
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        onClick={() => applyPreset('vice')}
                        className="px-2.5 py-1.5 rounded-lg bg-pink-500/20 hover:bg-pink-500/30 border border-pink-400/40 text-xs font-semibold text-pink-200 cursor-pointer"
                      >
                        Стиль Вайс-Сити 86
                      </button>
                      <button
                        onClick={() => applyPreset('winter')}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-semibold text-sky-200 cursor-pointer"
                      >
                        Зимний спецназ
                      </button>
                      <button
                        onClick={() => applyPreset('random')}
                        className="px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        Случайно
                      </button>
                    </div>

                    <div className="rounded-xl bg-[#08101e] border border-white/10 p-2.5">
                      <div className="text-[11px] text-slate-400 mb-1.5">Предпросмотр эмоции на подиуме:</div>
                      <div className="flex flex-wrap gap-1.5">
                        {EMOTE_LIST.map((em) => (
                          <button
                            key={em.id}
                            onClick={() => setWardrobeEmote((prev) => (prev === em.id ? null : em.id))}
                            className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer border ${
                              wardrobeEmote === em.id
                                ? 'bg-pink-500 text-white border-pink-400'
                                : 'bg-[#0d182d] text-slate-300 border-white/10 hover:text-white'
                            }`}
                          >
                            {em.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-7 space-y-3.5 pr-1">
                    <ColorRow
                      label="Тон кожи"
                      value={appearance.skinTone}
                      palette={SKIN_TONES.map((s) => s.hex)}
                      onChange={(hex) => updateAppearancePart('skinTone', hex)}
                    />

                    <div>
                      <div className="text-[11px] text-slate-300 mb-1">Головной убор / Причёска</div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {HAT_STYLES.map((h) => (
                          <button
                            key={h.id}
                            onClick={() => updateAppearancePart('hatStyle', h.id)}
                            className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                              appearance.hatStyle === h.id
                                ? 'bg-amber-400 text-slate-950 border-amber-400 font-semibold'
                                : 'bg-[#08101e] text-slate-300 border-white/10 hover:text-white'
                            }`}
                          >
                            {h.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <ColorRow
                      label="Цвет головного убора / волос"
                      value={appearance.hatColor}
                      onChange={(hex) => updateAppearancePart('hatColor', hex)}
                    />

                    <div>
                      <div className="text-[11px] text-slate-300 mb-1">Очки и визор</div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {GLASSES_STYLES.map((g) => (
                          <button
                            key={g.id}
                            onClick={() => updateAppearancePart('glassesStyle', g.id)}
                            className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                              appearance.glassesStyle === g.id
                                ? 'bg-cyan-400 text-slate-950 border-cyan-400 font-semibold'
                                : 'bg-[#08101e] text-slate-300 border-white/10 hover:text-white'
                            }`}
                          >
                            {g.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-300 mb-1">Стиль торса (куртка / рубашка)</div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {TORSO_STYLES.map((t) => (
                          <button
                            key={t.id}
                            onClick={() => updateAppearancePart('torsoStyle', t.id)}
                            className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                              appearance.torsoStyle === t.id
                                ? 'bg-amber-400 text-slate-950 border-amber-400 font-semibold'
                                : 'bg-[#08101e] text-slate-300 border-white/10 hover:text-white'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <ColorRow
                        label="Цвет куртки / верха"
                        value={appearance.jacketColor}
                        onChange={(hex) => updateAppearancePart('jacketColor', hex)}
                      />
                      <ColorRow
                        label="Цвет шарфа / воротника"
                        value={appearance.scarfColor}
                        onChange={(hex) => updateAppearancePart('scarfColor', hex)}
                      />
                      <ColorRow
                        label="Цвет перчаток"
                        value={appearance.glovesColor}
                        onChange={(hex) => updateAppearancePart('glovesColor', hex)}
                      />
                      <ColorRow
                        label="Цвет штанов"
                        value={appearance.pantsColor}
                        onChange={(hex) => updateAppearancePart('pantsColor', hex)}
                      />
                      <ColorRow
                        label="Цвет обуви"
                        value={appearance.bootsColor}
                        onChange={(hex) => updateAppearancePart('bootsColor', hex)}
                      />
                      <ColorRow
                        label="Цвет рюкзака"
                        value={appearance.backpackColor}
                        onChange={(hex) => updateAppearancePart('backpackColor', hex)}
                      />
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-300 mb-1">Снаряжение на спине</div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {BACKPACK_STYLES.map((b) => (
                          <button
                            key={b.id}
                            onClick={() => updateAppearancePart('backpackStyle', b.id)}
                            className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                              appearance.backpackStyle === b.id
                                ? 'bg-amber-400 text-slate-950 border-amber-400 font-semibold'
                                : 'bg-[#08101e] text-slate-300 border-white/10 hover:text-white'
                            }`}
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 3. АРСЕНАЛ */}
              {menuTab === 'shop' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Оружие (Слоты 1 и 2)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['all', 'Всё'],
                          ['rifle', 'Автоматы и ПКМ'],
                          ['cqb', 'ПП и Дробовики'],
                          ['precision', 'Снайперки / ХЕВИК'],
                          ['sidearm', 'Пистолеты / Арбалет'],
                        ] as ReadonlyArray<readonly [ArsenalFilter, string]>
                      ).map(([fId, fLabel]) => (
                        <button
                          key={fId}
                          onClick={() => setArsenalFilter(fId)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                            arsenalFilter === fId
                              ? 'bg-sky-400 text-slate-950 font-semibold'
                              : 'bg-[#08101e] text-slate-300 border border-white/10 hover:text-white'
                          }`}
                        >
                          {fLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {filteredWeapons.map((w) => {
                      const owned = economy.ownedWeapons.includes(w.id);
                      const equipped =
                        player.primaryWeaponId === w.id || player.secondaryWeaponId === w.id;
                      const canAfford = economy.fights >= w.price;
                      return (
                        <div
                          key={w.id}
                          className={`rounded-xl p-3 border flex flex-col justify-between gap-2 ${
                            equipped
                              ? 'bg-amber-400/10 border-amber-400/45'
                              : 'bg-[#08101e] border-white/10'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-[11px] text-sky-300 font-medium">
                                {w.categoryLabel} · {w.caliber}
                              </div>
                              <div className="text-sm font-semibold text-white">{w.name}</div>
                            </div>
                            <span className="font-mono-hud text-xs text-slate-300">
                              Урон{' '}
                              {w.oneShotKill
                                ? '120 (1 выстр.)'
                                : w.pellets > 1
                                  ? `${w.baseDamage}×${w.pellets}`
                                  : w.baseDamage}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-snug">{w.description}</p>
                          <div className="flex items-center justify-end pt-1">
                            {owned ? (
                              <button
                                onClick={() => engineRef.current?.equipWeapon(w.id as WeaponId)}
                                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                                  equipped
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-slate-700 hover:bg-slate-600 text-white'
                                }`}
                              >
                                {equipped ? 'В руках' : 'Выбрать'}
                              </button>
                            ) : (
                              <button
                                disabled={!canAfford}
                                onClick={() => engineRef.current?.buyItem('weapon', w.id)}
                                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                                  canAfford
                                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                }`}
                              >
                                Купить за {w.price} ф.
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                        Обвесы для оружия
                      </div>
                      <div className="space-y-2">
                        {ATTACHMENT_LIST.map((att) => {
                          const owned = economy.ownedAttachments.includes(att.id);
                          const active = player.activeAttachments.includes(att.id);
                          const canAfford = economy.fights >= att.price;
                          return (
                            <div
                              key={att.id}
                              className="rounded-xl bg-[#08101e] border border-white/10 p-3 flex items-center justify-between gap-3"
                            >
                              <div>
                                <div className="text-xs font-semibold text-white">{att.name}</div>
                                <div className="text-[11px] text-slate-400">{att.description}</div>
                              </div>
                              {owned ? (
                                <button
                                  onClick={() =>
                                    engineRef.current?.toggleAttachment(att.id as AttachmentId)
                                  }
                                  className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 cursor-pointer ${
                                    active
                                      ? 'bg-amber-400 text-slate-950'
                                      : 'bg-slate-700 hover:bg-slate-600 text-white'
                                  }`}
                                >
                                  {active ? 'Снять' : 'Надеть'}
                                </button>
                              ) : (
                                <button
                                  disabled={!canAfford}
                                  onClick={() => engineRef.current?.buyItem('attachment', att.id)}
                                  className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 cursor-pointer ${
                                    canAfford
                                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                  }`}
                                >
                                  {att.price} ф.
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                        Броня, гранаты и медицина
                      </div>
                      <div className="space-y-2">
                        <div className="rounded-xl bg-[#08101e] border border-sky-400/25 p-3 flex items-center justify-between gap-3">
                          <div>
                            <div className="text-xs font-semibold text-white">
                              Бронежилет 3-го класса{' '}
                              <span className="text-sky-300 font-mono-hud">
                                ({player.armor}/{player.maxArmor})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Поглощает 65% урона по телу и конечностям.
                            </div>
                          </div>
                          <button
                            disabled={economy.fights < ARMOR_PRICE || player.armor >= player.maxArmor}
                            onClick={() => engineRef.current?.buyItem('armor', 'kevlar')}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 cursor-pointer ${
                              economy.fights >= ARMOR_PRICE && player.armor < player.maxArmor
                                ? 'bg-sky-400 hover:bg-sky-300 text-slate-950'
                                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            {player.armor >= player.maxArmor ? '100%' : `${ARMOR_PRICE} ф.`}
                          </button>
                        </div>

                        {THROWABLE_LIST.map((th) => {
                          const count = getThrowableCount(th.id);
                          const canAfford = economy.fights >= th.price && count < 5;
                          return (
                            <div
                              key={th.id}
                              className="rounded-xl bg-[#08101e] border border-white/10 p-3 flex items-center justify-between gap-3"
                            >
                              <div>
                                <div className="text-xs font-semibold text-white">
                                  {th.name}{' '}
                                  <span className="text-amber-300 font-mono-hud">({count}/5)</span>
                                </div>
                                <div className="text-[11px] text-slate-400">{th.description}</div>
                              </div>
                              <button
                                disabled={!canAfford}
                                onClick={() =>
                                  engineRef.current?.buyItem('throwable', th.id as ThrowableId)
                                }
                                className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 cursor-pointer ${
                                  canAfford
                                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                }`}
                              >
                                +{th.price} ф.
                              </button>
                            </div>
                          );
                        })}

                        <div className="rounded-xl bg-[#08101e] border border-white/10 p-3 flex items-center justify-between gap-3">
                          <div>
                            <div className="text-xs font-semibold text-white">
                              Тактический бинт{' '}
                              <span className="text-emerald-300 font-mono-hud">
                                ({economy.bandages}/5)
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Останавливает кровотечение и лечит +38 HP по [H].
                            </div>
                          </div>
                          <button
                            disabled={economy.fights < BANDAGE_PRICE || economy.bandages >= 5}
                            onClick={() => engineRef.current?.buyItem('bandage', 'bandage')}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 cursor-pointer ${
                              economy.fights >= BANDAGE_PRICE && economy.bandages < 5
                                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            +{BANDAGE_PRICE} ф.
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 4. ЭМОЦИИ (FORTNITE-STYLE) */}
              {menuTab === 'emotes' && (
                <div className="space-y-4">
                  <div className="rounded-xl bg-[#08101e] border border-pink-400/25 p-3.5 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Во время боя нажимайте клавиши <strong className="text-amber-300">5–0</strong> или{' '}
                      <strong className="text-cyan-300">[U]</strong> для колеса эмоций. Персонаж
                      автоматически переключится в вид от 3-го лица и запустит синт-трек!
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {EMOTE_LIST.map((em) => (
                      <div
                        key={em.id}
                        className="rounded-xl bg-[#08101e] border border-white/12 p-4 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span
                              className="px-2 py-0.5 rounded text-[10px] font-mono-hud font-bold text-slate-950"
                              style={{ backgroundColor: em.accentColor }}
                            >
                              {em.bpm} BPM
                            </span>
                            <span className="font-mono-hud text-xs text-amber-300">
                              Клавиша [{em.keyHint}]
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-white mt-2">{em.name}</h3>
                          <p className="text-xs text-slate-400 mt-0.5">{em.subtitle}</p>
                        </div>
                        <button
                          onClick={() => handlePlayEmoteInGame(em.id)}
                          className="w-full py-2 rounded-lg bg-gradient-to-r from-pink-500 to-cyan-500 hover:opacity-90 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Запустить в игре
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 5. НАСТРОЙКИ ГРАФИКИ И ЗВУКА */}
              {menuTab === 'settings' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="rounded-xl bg-[#08101e] border border-white/10 p-4 space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      Графика и пост-шейдеры
                    </div>

                    <div>
                      <div className="text-xs text-slate-300 mb-1.5">Качество теней и частиц</div>
                      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#0d182b] border border-white/10">
                        {(
                          [
                            ['low', 'Низкое'],
                            ['medium', 'Среднее'],
                            ['high', 'Высокое'],
                          ] as const
                        ).map(([q, label]) => (
                          <button
                            key={q}
                            onClick={() => handleQualityChange(q)}
                            className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                              quality === q
                                ? 'bg-amber-400 text-slate-950 font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/10">
                      <div>
                        <div className="text-xs font-semibold text-white">Bloom и цветокоррекция</div>
                        <div className="text-[11px] text-slate-400">
                          Неоновое свечение, закатный грейдинг и виньетка
                        </div>
                      </div>
                      <button
                        onClick={handleBloomToggle}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          bloomEnabled
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {bloomEnabled ? 'Вкл' : 'Выкл'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/10">
                      <div>
                        <div className="text-xs font-semibold text-white">Солнечные блики (Sun Glare)</div>
                        <div className="text-[11px] text-slate-400">
                          Лучи и ореол закатного солнца на небе Вайс-Сити
                        </div>
                      </div>
                      <button
                        onClick={handleSunGlareToggle}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          sunGlareEnabled
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {sunGlareEnabled ? 'Вкл' : 'Выкл'}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#08101e] border border-white/10 p-4 space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Volume2 className="w-4 h-4 text-sky-300" />
                      Управление и аудио
                    </div>

                    <div>
                      <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                        <span>Чувствительность мыши</span>
                        <span className="font-mono-hud text-amber-300">{sensitivity.toFixed(2)}×</span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={2.5}
                        step={0.05}
                        value={sensitivity}
                        onChange={(e) => handleSensitivityChange(Number(e.target.value))}
                        className="w-full accent-amber-400 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                        <span>Общая громкость (выстрелы и музыка)</span>
                        <span className="font-mono-hud text-sky-300">{Math.round(volume * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={muted ? 0 : volume}
                        onChange={(e) => handleVolumeChange(Number(e.target.value))}
                        className="w-full accent-sky-400 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Нижний футер с главной кнопкой входа */}
            <div className="px-6 py-3.5 bg-[#08101d] border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-slate-400">
                Локация: <strong className="text-white">{MAP_OPTIONS.find((m) => m.id === match.mapId)?.label}</strong> ·{' '}
                {match.mode === 'tdm' ? 'Команды 2×2' : 'Каждый за себя'} · Уникальные звуки каждого ствола
              </div>
              <button
                onClick={handleEnterGame}
                className="px-7 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-lg"
              >
                Играть / В бой
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
