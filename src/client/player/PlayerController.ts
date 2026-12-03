import * as THREE from 'three';
import {
  type CameraMode,
  type CharacterAppearance,
  DEFAULT_APPEARANCE,
  EMOTES,
  EMOTE_LIST,
  type EmoteId,
  type HatStyle,
  isViceCityMap,
  PHYSICS_CONSTANTS,
  type PlayerPose,
  type SurfaceType,
  type TeamId,
  type VehicleKind,
  type VehicleSnapshot,
} from '../../shared/protocol.ts';
import {
  WEAPONS,
  calculateZoneDamage,
  getEffectiveAdsFov,
  getEffectiveMagSize,
  getEffectiveReserveAmmo,
  type AttachmentId,
  type HitZone,
  type ThrowableId,
  type WeaponId,
  type WeaponSlot,
  type WeaponSpec,
} from '../../shared/weapons.ts';
import type { WinterAudio } from '../audio/WinterAudio.ts';
import type { LadderVolume, WinterWorld, WorldBoxCollider } from '../world/WinterWorld.ts';
import { CharacterRig, FirstPersonRig } from './CharacterModel.ts';

export interface LocalPlayerHudState {
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  stamina: number;
  bleeding: boolean;
  stunned: boolean;
  isDead: boolean;
  inCover: boolean;
  canTakeCover: boolean;
  cameraMode: CameraMode;
  pose: PlayerPose;
  surface: SurfaceType;
  activeSlot: WeaponSlot;
  weaponId: WeaponId;
  primaryWeaponId: WeaponId;
  secondaryWeaponId: WeaponId;
  weaponName: string;
  weaponCaliber: string;
  weaponCategory: string;
  activeAttachments: AttachmentId[];
  ammo: number;
  magSize: number;
  reserveAmmo: number;
  isReloading: boolean;
  reloadProgress: number;
  isAiming: boolean;
  isAimingGrenade: boolean;
  isLastBullet: boolean;
  activeThrowable: ThrowableId;
  activeEmote: EmoteId | null;
  speed: number;
  spread: number;
  hitMarkerTimer: number;
  hitMarkerHeadshot: boolean;
  lastHitDamage: number;
  lastHitZone: HitZone | null;
  lastHitLastBullet: boolean;
  fallStaggerTimer: number;
  grappleCooldown: number;
  isGrappling: boolean;
  onLadder: boolean;
  drivingVehicleId: string | null;
  drivingVehicleKind: VehicleKind | null;
  vehicleSpeed: number;
  team: TeamId;
}

export interface ShotResult {
  weaponId: WeaponId;
  suppressed: boolean;
  origin: [number, number, number];
  dir: [number, number, number];
  pelletDirs: Array<[number, number, number]>;
  ejectionOrigin: THREE.Vector3;
  hitPoints: THREE.Vector3[];
  hitRemoteTargets: Array<{ playerId: string; zone: HitZone; pellets: number }>;
  targetHits: Array<{ targetId: string; zone: HitZone; damage: number; destroyed: boolean }>;
  barrelHits: Array<{ barrelId: string; damage: number }>;
  isMelee: boolean;
  zone: HitZone;
  damage: number;
  headshot: boolean;
  lastBullet: boolean;
}

export interface GrenadeTrajectoryPreview {
  active: boolean;
  kind: ThrowableId;
  points: THREE.Vector3[];
  impact: THREE.Vector3 | null;
}

interface WeaponAmmoBag {
  ammo: number;
  reserve: number;
}

interface CoverSpot {
  collider: WorldBoxCollider;
  normalX: number;
  normalZ: number;
  snapX: number;
  snapZ: number;
  isLowCover: boolean;
}

const _forward = new THREE.Vector3();
const _pelletDir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camDir = new THREE.Vector3();

export class PlayerController {
  public readonly position = new THREE.Vector3(0, 0, 16);
  public readonly velocity = new THREE.Vector3();
  public yaw = 0;
  public pitch = 0;
  public hp = 100;
  public readonly maxHp = 100;
  public armor = 0;
  public readonly maxArmor = 100;
  public bleeding = false;
  public stunTimer = 0;
  public isDead = false;
  public stamina: number = PHYSICS_CONSTANTS.MAX_STAMINA;
  public cameraMode: CameraMode = 'tps';
  public pose: PlayerPose = 'idle';
  public surface: SurfaceType = 'snow';
  public isGrounded = true;
  public isAiming = false;
  public isAimingGrenade = false;
  public blizzardLevel = 0.25;
  public myTeam: TeamId = 'ffa';
  public mouseSensitivity = 1.0;

  // Укрытия, выглядывание, лёжа, подкат, крюк, лестницы, транспорт
  public isProne = false;
  public inCover = false;
  public canTakeCover = false;
  public peekOffset = 0;
  public onLadder = false;
  private activeCover: CoverSpot | null = null;
  private slideTimer = 0;
  private slideDir = new THREE.Vector3();
  private currentPeekOffset = 0;
  private grappleActive = false;
  private grappleTimer = 0;
  private grappleCooldown = 0;
  private readonly grappleTarget = new THREE.Vector3();
  private drivingVehicle: { id: string; kind: VehicleKind; yaw: number; speed: number } | null = null;

  // Эмоции (Fortnite-style)
  public activeEmote: EmoteId | null = null;
  private emoteTimer = 0;
  private appearance: CharacterAppearance = { ...DEFAULT_APPEARANCE };

  // Арсенал: слоты 1 (основное), 2 (пистолет), 3 (ледоруб)
  public activeSlot: WeaponSlot = 'primary';
  public primaryWeaponId: WeaponId = 'ak_winter';
  public secondaryWeaponId: WeaponId = 'pya_grach';
  public readonly meleeWeaponId: WeaponId = 'ice_pick';
  public activeAttachments: AttachmentId[] = [];
  public activeThrowable: ThrowableId = 'frag';
  public isReloading = false;

  private readonly ammoBags = new Map<WeaponId, WeaponAmmoBag>();
  private reloadTimer = 0;
  private reloadDuration = 1.35;
  private fireCooldown = 0;
  private flashTimer = 0;
  private hitMarkerTimer = 0;
  private hitMarkerHeadshot = false;
  private lastHitDamage = 0;
  private lastHitZone: HitZone | null = null;
  private lastHitLastBullet = false;
  private burstIndex = 0;
  private burstResetTimer = 0;
  private shotBloom = 0;
  private recoilOffsetPitch = 0;
  private recoilOffsetYaw = 0;
  private cameraShake = 0;

  // Перекат и падение
  private rollTimer = 0;
  private rollCooldown = 0;
  private rollDir = new THREE.Vector3();
  private fallStaggerTimer = 0;
  private lastGroundY = 0;

  // Шаги и дыхание
  private stepAccum = 0;
  private breathTimer = 0;
  private readonly breathPuffs: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; life: number }> = [];

  // Ввод
  private readonly keys = new Set<string>();
  private mouseLeftDown = false;
  private mouseLeftClickPending = false;
  private mouseRightDown = false;
  private isPointerLocked = false;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly scene: THREE.Scene;
  private readonly world: WinterWorld;
  private readonly audio: WinterAudio;
  private readonly tpsRig: CharacterRig;
  private readonly fpsRig: FirstPersonRig;
  private readonly raycaster = new THREE.Raycaster();

  private readonly callbacks: {
    onOpenShop?: () => void;
    onThrowGrenade?: (kind: ThrowableId, origin: [number, number, number], vel: [number, number, number]) => void;
    onUseBandage?: () => void;
    onToggleScoreboard?: (open: boolean) => void;
    onToggleVehicle?: () => void;
    onToggleEmoteWheel?: () => void;
  };

  private currentEyeHeight: number = PHYSICS_CONSTANTS.EYE_HEIGHT_STAND;
  private currentTpsDist = 3.2;

  constructor(
    camera: THREE.PerspectiveCamera,
    scene: THREE.Scene,
    world: WinterWorld,
    audio: WinterAudio,
    jacketColor = DEFAULT_APPEARANCE.jacketColor,
    callbacks: {
      onOpenShop?: () => void;
      onThrowGrenade?: (kind: ThrowableId, origin: [number, number, number], vel: [number, number, number]) => void;
      onUseBandage?: () => void;
      onToggleScoreboard?: (open: boolean) => void;
      onToggleVehicle?: () => void;
      onToggleEmoteWheel?: () => void;
    } = {},
    initialAppearance?: CharacterAppearance,
  ) {
    this.camera = camera;
    this.scene = scene;
    this.world = world;
    this.audio = audio;
    this.callbacks = callbacks;
    if (initialAppearance) {
      this.appearance = { ...DEFAULT_APPEARANCE, ...initialAppearance };
    } else {
      this.appearance = { ...DEFAULT_APPEARANCE, jacketColor };
    }

    this.initAmmoBag('ak_winter');
    this.initAmmoBag('pya_grach');
    this.initAmmoBag('ice_pick');

    this.tpsRig = new CharacterRig(
      this.appearance.jacketColor,
      'local',
      undefined,
      this.appearance.hatStyle,
      this.appearance,
    );
    this.scene.add(this.tpsRig.root);

    this.fpsRig = new FirstPersonRig(this.appearance.jacketColor);
    this.fpsRig.applyAppearance(this.appearance);
    this.camera.add(this.fpsRig.armsGroup);
    this.scene.add(this.fpsRig.legsGroup);
    this.scene.add(this.camera);

    this.applyCameraModeVisibility();
    this.syncWeaponModels();
    this.bindEvents();
  }

  private initAmmoBag(weaponId: WeaponId): WeaponAmmoBag {
    let bag = this.ammoBags.get(weaponId);
    if (!bag) {
      const spec = WEAPONS[weaponId];
      const att = spec.supportsAttachments ? this.activeAttachments : [];
      bag = {
        ammo: getEffectiveMagSize(spec, att),
        reserve: getEffectiveReserveAmmo(spec, att),
      };
      this.ammoBags.set(weaponId, bag);
    }
    return bag;
  }

  public get activeWeaponId(): WeaponId {
    if (this.activeSlot === 'primary') return this.primaryWeaponId;
    if (this.activeSlot === 'secondary') return this.secondaryWeaponId;
    return this.meleeWeaponId;
  }

  public get activeSpec(): WeaponSpec {
    return WEAPONS[this.activeWeaponId];
  }

  public get activeAmmoBag(): WeaponAmmoBag {
    return this.initAmmoBag(this.activeWeaponId);
  }

  public setMouseSensitivity(val: number): void {
    this.mouseSensitivity = THREE.MathUtils.clamp(val, 0.3, 2.5);
  }

  public setAppearance(app: CharacterAppearance): void {
    this.appearance = { ...DEFAULT_APPEARANCE, ...app };
    this.tpsRig.applyAppearance(this.appearance);
    this.fpsRig.applyAppearance(this.appearance);
  }

  public setDead(dead: boolean): void {
    this.isDead = dead;
    if (dead) {
      this.stopEmote();
      this.isAimingGrenade = false;
      this.isAiming = false;
      this.inCover = false;
      this.activeCover = null;
      this.slideTimer = 0;
      this.rollTimer = 0;
      this.grappleActive = false;
      this.drivingVehicle = null;
      this.audio.updateEngineHum(false, 0);
      this.applyCameraModeVisibility();
    }
  }

  public startEmote(emoteId: EmoteId): void {
    if (this.isDead || this.drivingVehicle || !this.isGrounded) return;
    this.inCover = false;
    this.activeCover = null;
    this.isProne = false;
    this.isReloading = false;
    this.isAiming = false;
    this.isAimingGrenade = false;
    this.activeEmote = emoteId;
    this.emoteTimer = 0;
    this.applyCameraModeVisibility();
    this.audio.playEmoteMusic(emoteId, 0.9);
  }

  public stopEmote(): void {
    if (!this.activeEmote) return;
    this.activeEmote = null;
    this.emoteTimer = 0;
    this.audio.stopEmoteMusic();
    this.applyCameraModeVisibility();
  }

  public equipOwnedWeapon(weaponId: WeaponId): void {
    const spec = WEAPONS[weaponId];
    if (!spec) return;
    this.stopEmote();
    if (spec.slot === 'primary') {
      this.primaryWeaponId = weaponId;
      this.activeSlot = 'primary';
    } else if (spec.slot === 'secondary') {
      this.secondaryWeaponId = weaponId;
      this.activeSlot = 'secondary';
    } else {
      this.activeSlot = 'melee';
    }
    this.initAmmoBag(weaponId);
    this.isReloading = false;
    this.burstIndex = 0;
    this.shotBloom = 0;
    this.syncWeaponModels();
  }

  public setAttachments(next: AttachmentId[]): void {
    this.activeAttachments = [...next];
    for (const [id, bag] of this.ammoBags.entries()) {
      const spec = WEAPONS[id];
      if (!spec.supportsAttachments) continue;
      const maxMag = getEffectiveMagSize(spec, this.activeAttachments);
      const maxRes = getEffectiveReserveAmmo(spec, this.activeAttachments);
      bag.ammo = Math.min(maxMag, bag.ammo);
      bag.reserve = Math.max(bag.reserve, Math.min(maxRes, spec.reserveAmmo));
      if (this.activeAttachments.includes('extended_mag') && bag.ammo === spec.magSize) {
        bag.ammo = maxMag;
        bag.reserve = maxRes;
      }
    }
    this.syncWeaponModels();
  }

  private syncWeaponModels(): void {
    const spec = this.activeSpec;
    const att = spec.supportsAttachments ? this.activeAttachments : [];
    this.tpsRig.setWeapon(spec.id, att);
    this.fpsRig.setWeapon(spec.id, att);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('contextmenu', this.preventContextMenu);
  }

  private preventContextMenu = (e: MouseEvent): void => {
    if (this.isPointerLocked) {
      e.preventDefault();
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);

    if (e.code === 'Tab') {
      e.preventDefault();
      this.callbacks.onToggleScoreboard?.(true);
    }

    if (!this.isPointerLocked || this.isDead) return;

    if (e.code === 'KeyU') {
      document.exitPointerLock?.();
      this.callbacks.onToggleEmoteWheel?.();
      return;
    }

    // Быстрый запуск эмоций клавишами 5..0
    const emoteIdx = ['Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'].indexOf(e.code);
    if (emoteIdx !== -1 && EMOTE_LIST[emoteIdx]) {
      const em = EMOTE_LIST[emoteIdx].id;
      if (this.activeEmote === em) {
        this.stopEmote();
      } else {
        this.startEmote(em);
      }
      return;
    }

    if (e.code === 'KeyV') {
      this.toggleCameraMode();
    } else if (e.code === 'Digit1') {
      this.switchSlot('primary');
    } else if (e.code === 'Digit2') {
      this.switchSlot('secondary');
    } else if (e.code === 'Digit3') {
      this.switchSlot('melee');
    } else if (e.code === 'KeyF') {
      this.stopEmote();
      this.callbacks.onToggleVehicle?.();
    } else if (e.code === 'KeyB') {
      document.exitPointerLock?.();
      this.callbacks.onOpenShop?.();
    } else if (e.code === 'KeyX' || e.code === 'Digit4') {
      const order: ThrowableId[] = ['frag', 'snowball_rock', 'smoke', 'molotov'];
      const next = (order.indexOf(this.activeThrowable) + 1) % order.length;
      this.activeThrowable = order[next];
    } else if (e.code === 'KeyG' && !e.repeat && !this.drivingVehicle) {
      // Удерживаем [G] для показа 3D-траектории гранаты; отпускание — бросок!
      this.stopEmote();
      this.isAimingGrenade = true;
    } else if (e.code === 'KeyH') {
      this.callbacks.onUseBandage?.();
    } else if (e.code === 'KeyT') {
      this.stopEmote();
      this.tryStartGrapple();
    } else if (e.code === 'KeyR') {
      this.stopEmote();
      this.tryStartReload();
    } else if (e.code === 'KeyZ') {
      this.stopEmote();
      this.inCover = false;
      this.activeCover = null;
      this.isProne = !this.isProne;
    } else if (e.code === 'KeyE') {
      this.stopEmote();
      if (this.inCover) {
        this.inCover = false;
        this.activeCover = null;
      } else {
        const spot = this.findNearbyCover();
        if (spot) {
          this.inCover = true;
          this.isProne = false;
          this.activeCover = spot;
          this.position.x = spot.snapX;
          this.position.z = spot.snapZ;
          this.velocity.x = 0;
          this.velocity.z = 0;
        }
      }
    } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
      this.stopEmote();
      if (this.isProne) {
        this.isProne = false;
      } else if (
        this.keys.has('ShiftLeft') &&
        this.isGrounded &&
        this.slideTimer <= 0 &&
        this.rollTimer <= 0 &&
        Math.hypot(this.velocity.x, this.velocity.z) > 4.6
      ) {
        this.tryStartSlide();
      }
    } else if (
      (e.code === 'KeyQ' || e.code === 'AltLeft') &&
      this.rollCooldown <= 0 &&
      this.rollTimer <= 0 &&
      this.isGrounded
    ) {
      this.stopEmote();
      this.tryStartRoll();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'Tab') {
      this.callbacks.onToggleScoreboard?.(false);
    }
    if (e.code === 'KeyG' && this.isAimingGrenade) {
      this.isAimingGrenade = false;
      if (this.isPointerLocked && !this.isDead && !this.drivingVehicle) {
        this.triggerThrowGrenade();
      }
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (!this.isPointerLocked || this.isDead) return;
    const order: WeaponSlot[] = ['primary', 'secondary', 'melee'];
    const idx = order.indexOf(this.activeSlot);
    const nextIdx = (idx + (e.deltaY > 0 ? 1 : -1) + order.length) % order.length;
    this.switchSlot(order[nextIdx]);
  };

  public switchSlot(slot: WeaponSlot): void {
    if (this.activeSlot === slot) return;
    this.stopEmote();
    this.activeSlot = slot;
    this.isReloading = false;
    this.burstIndex = 0;
    this.shotBloom = 0;
    this.fireCooldown = 0.14;
    this.syncWeaponModels();
  }

  private findNearbyCover(): CoverSpot | null {
    const px = this.position.x;
    const py = this.position.y;
    const pz = this.position.z;
    const margin = 1.15;

    let best: CoverSpot | null = null;
    let bestDist = 999;

    for (const c of this.world.colliders) {
      if (c.isRamp) continue;
      const height = c.maxY - py;
      if (height < 0.78 || py > c.maxY - 0.3) continue;

      if (px >= c.minX - margin && px <= c.maxX + margin && pz >= c.minZ - margin && pz <= c.maxZ + margin) {
        const dLeft = Math.abs(px - c.minX);
        const dRight = Math.abs(c.maxX - px);
        const dFront = Math.abs(pz - c.minZ);
        const dBack = Math.abs(c.maxZ - pz);
        const minEdge = Math.min(dLeft, dRight, dFront, dBack);

        if (minEdge < bestDist) {
          bestDist = minEdge;
          let nx = 0;
          let nz = 0;
          let sx = px;
          let sz = pz;
          const standOff = PHYSICS_CONSTANTS.PLAYER_RADIUS + 0.14;

          if (minEdge === dLeft) {
            nx = -1;
            sx = c.minX - standOff;
            sz = THREE.MathUtils.clamp(pz, c.minZ + 0.25, c.maxZ - 0.25);
          } else if (minEdge === dRight) {
            nx = 1;
            sx = c.maxX + standOff;
            sz = THREE.MathUtils.clamp(pz, c.minZ + 0.25, c.maxZ - 0.25);
          } else if (minEdge === dFront) {
            nz = -1;
            sz = c.minZ - standOff;
            sx = THREE.MathUtils.clamp(px, c.minX + 0.25, c.maxX - 0.25);
          } else {
            nz = 1;
            sz = c.maxZ + standOff;
            sx = THREE.MathUtils.clamp(px, c.minX + 0.25, c.maxX - 0.25);
          }

          best = {
            collider: c,
            normalX: nx,
            normalZ: nz,
            snapX: sx,
            snapZ: sz,
            isLowCover: height <= 1.75,
          };
        }
      }
    }
    return best;
  }

  private getThrowOriginAndVel(): { origin: [number, number, number]; vel: [number, number, number] } {
    this.camera.getWorldDirection(_forward);
    const origin: [number, number, number] = [
      this.position.x + _forward.x * 0.55,
      this.position.y + this.currentEyeHeight - 0.1,
      this.position.z + _forward.z * 0.55,
    ];
    const speed =
      this.activeThrowable === 'snowball_rock'
        ? 22.0
        : this.activeThrowable === 'molotov'
          ? 18.5
          : 17.5;
    const vel: [number, number, number] = [
      _forward.x * speed + this.velocity.x * 0.35,
      _forward.y * speed + 4.8,
      _forward.z * speed + this.velocity.z * 0.35,
    ];
    return { origin, vel };
  }

  public getGrenadeTrajectoryPreview(): GrenadeTrajectoryPreview {
    if (!this.isAimingGrenade || this.isDead || this.drivingVehicle) {
      return { active: false, kind: this.activeThrowable, points: [], impact: null };
    }
    const { origin, vel } = this.getThrowOriginAndVel();
    const points: THREE.Vector3[] = [];
    const pos = new THREE.Vector3(origin[0], origin[1], origin[2]);
    const v = new THREE.Vector3(vel[0], vel[1], vel[2]);
    const dtStep = 0.045;
    let impact: THREE.Vector3 | null = null;
    points.push(pos.clone());

    for (let i = 0; i < 48; i++) {
      v.y -= 18.5 * dtStep;
      pos.addScaledVector(v, dtStep);
      const gy = this.world.getGroundHeightAt(pos.x, pos.z) + 0.09;
      let hitWall = false;
      for (const c of this.world.colliders) {
        if (c.isRamp) continue;
        if (pos.x >= c.minX && pos.x <= c.maxX && pos.z >= c.minZ && pos.z <= c.maxZ && pos.y >= c.minY && pos.y <= c.maxY) {
          hitWall = true;
          break;
        }
      }
      if (pos.y <= gy || hitWall) {
        if (pos.y <= gy) pos.y = gy;
        impact = pos.clone();
        points.push(impact.clone());
        break;
      }
      points.push(pos.clone());
    }

    return { active: true, kind: this.activeThrowable, points, impact };
  }

  private triggerThrowGrenade(): void {
    const { origin, vel } = this.getThrowOriginAndVel();
    this.callbacks.onThrowGrenade?.(this.activeThrowable, origin, vel);
  }

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.isPointerLocked) return;
    const spec = this.activeSpec;
    const fovRatio = this.isAiming ? getEffectiveAdsFov(spec, this.activeAttachments) / 74 : 1;
    const sensitivity =
      0.0022 * this.mouseSensitivity * (this.isAiming ? Math.max(0.32, fovRatio * 0.88) : 1.0);
    this.yaw -= e.movementX * sensitivity;
    this.pitch -= e.movementY * sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.42, 1.38);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (!this.isPointerLocked || this.isDead) return;
    if (e.button === 2 && this.isAimingGrenade) {
      // Правая кнопка отменяет прицеливание гранаты
      this.isAimingGrenade = false;
      return;
    }
    if (e.button === 0) {
      this.stopEmote();
      this.mouseLeftDown = true;
      this.mouseLeftClickPending = true;
    }
    if (e.button === 2) {
      this.stopEmote();
      this.mouseRightDown = true;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseLeftDown = false;
    if (e.button === 2) this.mouseRightDown = false;
  };

  public setPointerLocked(locked: boolean): void {
    this.isPointerLocked = locked;
    if (!locked) {
      this.keys.clear();
      this.mouseLeftDown = false;
      this.mouseLeftClickPending = false;
      this.mouseRightDown = false;
      this.isAimingGrenade = false;
      this.callbacks.onToggleScoreboard?.(false);
    }
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'fps' ? 'tps' : 'fps';
    this.applyCameraModeVisibility();
  }

  private applyCameraModeVisibility(): void {
    const showTps = this.cameraMode === 'tps' || this.activeEmote !== null || this.isDead;
    this.tpsRig.root.visible = showTps;
    this.fpsRig.armsGroup.visible = !showTps;
    this.fpsRig.legsGroup.visible = !showTps;
  }

  public setJacketColor(hex: string): void {
    this.appearance.jacketColor = hex;
    this.tpsRig.setJacketColor(hex);
    this.fpsRig.setJacketColor(hex);
  }

  public setHatStyle(hatStyle: HatStyle): void {
    this.appearance.hatStyle = hatStyle;
    this.tpsRig.setHatStyle(hatStyle);
  }

  public setTeam(team: TeamId): void {
    this.myTeam = team;
    this.tpsRig.setTeamAccent(team);
  }

  public setDrivingVehicle(vehicle: VehicleSnapshot | null): void {
    if (vehicle) {
      if (!this.drivingVehicle || this.drivingVehicle.id !== vehicle.id) {
        this.stopEmote();
        this.isAimingGrenade = false;
        this.drivingVehicle = {
          id: vehicle.id,
          kind: vehicle.kind,
          yaw: vehicle.yaw,
          speed: 0,
        };
        this.inCover = false;
        this.activeCover = null;
        this.isProne = false;
        this.grappleActive = false;
        this.slideTimer = 0;
        this.rollTimer = 0;
        this.position.set(vehicle.x, vehicle.y + 0.35, vehicle.z);
        this.velocity.set(0, 0, 0);
      }
    } else if (this.drivingVehicle) {
      const yaw = this.drivingVehicle.yaw;
      const exitOffset = this.drivingVehicle.kind === 'snowmobile' ? 1.55 : 2.15;
      this.drivingVehicle = null;
      this.audio.updateEngineHum(false, 0);
      this.position.x += Math.cos(yaw) * exitOffset;
      this.position.z -= Math.sin(yaw) * exitOffset;
      const gy = this.world.getGroundHeightAt(this.position.x, this.position.z);
      this.position.y = gy;
      this.velocity.set(0, 0, 0);
    }
  }

  public getVehicleUpdate(): { vehicleId: string; x: number; y: number; z: number; yaw: number } | null {
    if (!this.drivingVehicle) return null;
    return {
      vehicleId: this.drivingVehicle.id,
      x: this.position.x,
      y: Math.max(0, this.position.y - 0.35),
      z: this.position.z,
      yaw: this.drivingVehicle.yaw,
    };
  }

  public refillAllAmmo(): void {
    for (const [id, bag] of this.ammoBags.entries()) {
      const spec = WEAPONS[id];
      const att = spec.supportsAttachments ? this.activeAttachments : [];
      bag.ammo = getEffectiveMagSize(spec, att);
      bag.reserve = getEffectiveReserveAmmo(spec, att);
    }
    this.isReloading = false;
  }

  public getGrappleCable(): { origin: THREE.Vector3; target: THREE.Vector3 } | null {
    if (!this.grappleActive) return null;
    return {
      origin: new THREE.Vector3(this.position.x, this.position.y + 1.25, this.position.z),
      target: this.grappleTarget.clone(),
    };
  }

  public respawnAt(x: number, y: number, z: number): void {
    this.isDead = false;
    this.stopEmote();
    this.isAimingGrenade = false;
    this.drivingVehicle = null;
    this.audio.updateEngineHum(false, 0);
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.hp = this.maxHp;
    this.armor = 0;
    this.bleeding = false;
    this.stunTimer = 0;
    this.isProne = false;
    this.inCover = false;
    this.activeCover = null;
    this.slideTimer = 0;
    this.grappleActive = false;
    this.onLadder = false;
    this.shotBloom = 0;
    this.lastGroundY = y;
    this.stamina = PHYSICS_CONSTANTS.MAX_STAMINA;
    this.isReloading = false;
    this.refillAllAmmo();
    this.applyCameraModeVisibility();
  }

  private tryStartReload(): void {
    const spec = this.activeSpec;
    if (spec.slot === 'melee' || this.isReloading) return;
    const bag = this.activeAmmoBag;
    const maxMag = getEffectiveMagSize(spec, this.activeAttachments);
    if (bag.ammo >= maxMag || bag.reserve <= 0) return;
    this.isReloading = true;
    this.reloadDuration = spec.reloadTimeSec;
    this.reloadTimer = spec.reloadTimeSec;
    this.burstIndex = 0;
    this.audio.playReload(spec.id);
  }

  private tryStartSlide(): void {
    if (this.stamina < PHYSICS_CONSTANTS.STAMINA_COST_SLIDE) return;
    this.stamina -= PHYSICS_CONSTANTS.STAMINA_COST_SLIDE;
    this.inCover = false;
    this.activeCover = null;
    this.isProne = false;
    this.slideTimer =
      this.surface === 'ice'
        ? PHYSICS_CONSTANTS.SLIDE_DURATION * 1.48
        : PHYSICS_CONSTANTS.SLIDE_DURATION;
    this.slideDir.set(this.velocity.x, 0, this.velocity.z);
    if (this.slideDir.lengthSq() < 0.05) {
      this.slideDir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    } else {
      this.slideDir.normalize();
    }
    this.audio.playFootstep(this.surface, true);
  }

  private tryStartGrapple(): void {
    if (this.grappleActive || this.grappleCooldown > 0) return;
    this.camera.getWorldDirection(_forward);
    this.raycaster.set(this.camera.position, _forward);
    this.raycaster.near = 1.4;
    this.raycaster.far = PHYSICS_CONSTANTS.GRAPPLE_RANGE;
    const hits = this.raycaster.intersectObjects(this.world.shootableWorldMeshes, false);
    if (hits.length === 0 || hits[0].distance < 2.2) return;

    this.grappleTarget.copy(hits[0].point);
    this.grappleTarget.y += 0.2;
    this.grappleActive = true;
    this.grappleTimer = 1.65;
    this.grappleCooldown = PHYSICS_CONSTANTS.GRAPPLE_COOLDOWN;
    this.inCover = false;
    this.activeCover = null;
    this.isProne = false;
    this.slideTimer = 0;
    this.rollTimer = 0;
    this.isGrounded = false;
    this.onLadder = false;
    this.audio.playGrapple();
  }

  private findLadderVolume(): LadderVolume | null {
    const px = this.position.x;
    const py = this.position.y;
    const pz = this.position.z;
    for (const l of this.world.ladders) {
      if (
        px >= l.minX &&
        px <= l.maxX &&
        pz >= l.minZ &&
        pz <= l.maxZ &&
        py >= l.minY - 0.3 &&
        py <= l.maxY
      ) {
        return l;
      }
    }
    return null;
  }

  private tryStartRoll(): void {
    if (this.stamina < PHYSICS_CONSTANTS.STAMINA_COST_ROLL) return;
    this.stamina -= PHYSICS_CONSTANTS.STAMINA_COST_ROLL;
    this.inCover = false;
    this.activeCover = null;
    this.isProne = false;
    this.slideTimer = 0;
    this.rollTimer = PHYSICS_CONSTANTS.ROLL_DURATION;
    this.rollCooldown = PHYSICS_CONSTANTS.ROLL_COOLDOWN;

    this.computeMoveDirection(_moveDir);
    if (_moveDir.lengthSq() < 0.01) {
      _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      this.rollDir.copy(_forward);
    } else {
      this.rollDir.copy(_moveDir).normalize();
    }
  }

  private computeMoveDirection(out: THREE.Vector3): void {
    out.set(0, 0, 0);
    const f = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const r = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    if (f === 0 && r === 0) return;

    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    out.addScaledVector(_forward, f).addScaledVector(_right, r).normalize();
  }

  public getLaserRay(): { active: boolean; origin: THREE.Vector3; dir: THREE.Vector3 } | null {
    if (this.isDead || this.activeEmote) return null;
    const spec = this.activeSpec;
    if (spec.slot === 'melee') return null;
    const hasLaser =
      (spec.supportsAttachments && this.activeAttachments.includes('laser')) ||
      (spec.telegraphLaser && this.isAiming);
    if (!hasLaser) return null;

    const origin = new THREE.Vector3();
    if (this.cameraMode === 'fps') {
      this.fpsRig.laserOrigin.getWorldPosition(origin);
    } else {
      this.tpsRig.laserOrigin.getWorldPosition(origin);
    }
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    return { active: true, origin, dir };
  }

  public update(
    dt: number,
    elapsed: number,
    remoteHitboxes: THREE.Object3D[],
    barrelHitboxes: THREE.Object3D[],
    onShot: (shot: ShotResult) => void,
  ): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.flashTimer = Math.max(0, this.flashTimer - dt);
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    this.rollCooldown = Math.max(0, this.rollCooldown - dt);
    this.grappleCooldown = Math.max(0, this.grappleCooldown - dt);
    this.fallStaggerTimer = Math.max(0, this.fallStaggerTimer - dt);
    this.stunTimer = Math.max(0, this.stunTimer - dt);
    this.burstResetTimer = Math.max(0, this.burstResetTimer - dt);
    if (this.burstResetTimer <= 0) {
      this.burstIndex = 0;
    }
    this.shotBloom = THREE.MathUtils.damp(this.shotBloom, 0, 7.2, dt);
    this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 18, dt);
    this.recoilOffsetPitch = THREE.MathUtils.damp(this.recoilOffsetPitch, 0, 11, dt);
    this.recoilOffsetYaw = THREE.MathUtils.damp(this.recoilOffsetYaw, 0, 11, dt);

    const spec = this.activeSpec;

    // Режим смерти: персонаж лежит на земле, камера плавно парит сверху
    if (this.isDead) {
      this.velocity.set(0, 0, 0);
      this.tpsRig.root.position.copy(this.position);
      this.tpsRig.root.rotation.y = this.yaw;
      this.tpsRig.updateAnimation(dt, 'idle', 0, 0, false, 0, 0, null, 0, true);
      const orbit = elapsed * 0.45;
      this.camera.position.set(
        this.position.x + Math.sin(orbit) * 3.6,
        this.position.y + 2.45,
        this.position.z + Math.cos(orbit) * 3.6,
      );
      this.camera.lookAt(this.position.x, this.position.y + 0.3, this.position.z);
      this.updateBreathVapor(dt, elapsed, false);
      return;
    }

    const bag = this.activeAmmoBag;

    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const maxMag = getEffectiveMagSize(spec, this.activeAttachments);
        const needed = maxMag - bag.ammo;
        const take = Math.min(needed, bag.reserve);
        bag.ammo += take;
        bag.reserve -= take;
        this.isReloading = false;
      }
    }

    this.surface = this.world.getSurfaceTypeAt(this.position.x, this.position.z);
    this.canTakeCover = !this.drivingVehicle && !this.inCover && this.findNearbyCover() !== null;

    if (this.keys.has('ShiftLeft') && this.isProne) {
      this.isProne = false;
    }
    if (this.keys.has('KeyS') && this.inCover) {
      this.inCover = false;
      this.activeCover = null;
    }

    this.computeMoveDirection(_moveDir);
    const hasMoveInput = _moveDir.lengthSq() > 0.01;

    // Прерываем танец, если игрок начал двигаться или прыгнул
    if (this.activeEmote) {
      if (hasMoveInput || this.keys.has('Space')) {
        this.stopEmote();
      } else {
        this.emoteTimer += dt;
        if (this.emoteTimer >= EMOTES[this.activeEmote].durationSec) {
          this.stopEmote();
        }
      }
    }

    const isCrouching = !this.isProne && (this.keys.has('KeyC') || this.keys.has('ControlLeft'));
    const wantsSprint =
      !this.drivingVehicle &&
      this.keys.has('ShiftLeft') &&
      !isCrouching &&
      !this.isProne &&
      !this.inCover &&
      !this.isAiming &&
      this.rollTimer <= 0 &&
      this.slideTimer <= 0;

    const isSprinting =
      wantsSprint && hasMoveInput && this.stamina > 4 && this.fallStaggerTimer <= 0;
    if (isSprinting) {
      this.stamina = Math.max(0, this.stamina - PHYSICS_CONSTANTS.STAMINA_DRAIN_SPRINT * dt);
    } else if (this.rollTimer <= 0 && this.slideTimer <= 0) {
      this.stamina = Math.min(
        PHYSICS_CONSTANTS.MAX_STAMINA,
        this.stamina + PHYSICS_CONSTANTS.STAMINA_REGEN * dt,
      );
    }

    this.isAiming =
      this.mouseRightDown &&
      this.rollTimer <= 0 &&
      !isSprinting &&
      !this.activeEmote &&
      !this.isAimingGrenade &&
      spec.slot !== 'melee';

    let targetPeek = 0;
    if (this.inCover && this.activeCover) {
      if (this.isAiming && !this.activeCover.isLowCover) {
        targetPeek = 0.48;
      }
    } else if (!this.drivingVehicle && this.keys.has('KeyE')) {
      targetPeek = 0.42;
    }
    this.currentPeekOffset = THREE.MathUtils.damp(this.currentPeekOffset, targetPeek, 14, dt);
    this.peekOffset = this.currentPeekOffset;

    let targetSpeed = isSprinting
      ? PHYSICS_CONSTANTS.SPRINT_SPEED
      : this.isProne
        ? PHYSICS_CONSTANTS.PRONE_SPEED
        : isCrouching || this.inCover
          ? PHYSICS_CONSTANTS.CROUCH_SPEED
          : PHYSICS_CONSTANTS.WALK_SPEED;

    targetSpeed *= spec.moveSpeedMult;
    if (this.isAiming) targetSpeed *= 0.68;
    if (this.surface === 'deep_snow') targetSpeed *= PHYSICS_CONSTANTS.DEEP_SNOW_MULTIPLIER;
    if (this.surface === 'water') targetSpeed *= 0.72;
    if (this.hp < 35) targetSpeed *= 0.85;
    if (this.stunTimer > 0) targetSpeed *= 0.55;
    if (this.fallStaggerTimer > 0) targetSpeed *= 0.45;

    const ladder = this.drivingVehicle ? null : this.findLadderVolume();
    this.onLadder = !this.grappleActive && !this.drivingVehicle && ladder !== null;

    if (this.drivingVehicle) {
      const isCar = this.drivingVehicle.kind !== 'snowmobile';
      const throttle = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 0.55 : 0);
      const steer = (this.keys.has('KeyA') ? 1 : 0) - (this.keys.has('KeyD') ? 1 : 0);
      const baseMax = isCar
        ? PHYSICS_CONSTANTS.CAR_MAX_SPEED
        : PHYSICS_CONSTANTS.SNOWMOBILE_MAX_SPEED;
      const maxSpd =
        this.surface === 'deep_snow'
          ? baseMax * (isCar ? 0.72 : 0.78)
          : this.surface === 'road' && isCar
            ? baseMax * 1.06
            : baseMax;
      const desiredSpd = throttle * maxSpd;
      const accelRate = throttle !== 0 ? (isCar ? 4.4 : 5.2) : this.surface === 'ice' ? 1.4 : 3.2;
      this.drivingVehicle.speed = THREE.MathUtils.damp(
        this.drivingVehicle.speed,
        desiredSpd,
        accelRate,
        dt,
      );
      const turnBase = isCar ? 1.4 : 1.65;
      const turnRate = turnBase + Math.min(0.65, Math.abs(this.drivingVehicle.speed) * 0.04);
      const dirSign = this.drivingVehicle.speed >= -0.5 ? 1 : -1;
      const steerScale = isCar ? Math.min(1, Math.abs(this.drivingVehicle.speed) / 2.2 + 0.2) : 1;
      this.drivingVehicle.yaw += steer * dirSign * turnRate * steerScale * dt;

      this.velocity.x = -Math.sin(this.drivingVehicle.yaw) * this.drivingVehicle.speed;
      this.velocity.z = -Math.cos(this.drivingVehicle.yaw) * this.drivingVehicle.speed;
      if (!this.isGrounded) {
        this.velocity.y -= PHYSICS_CONSTANTS.GRAVITY * dt;
      }
      this.moveAndCollide(dt);
      const gy = this.world.getGroundHeightAt(this.position.x, this.position.z);
      if (this.position.y < gy + 0.35) {
        this.position.y = gy + 0.35;
        this.velocity.y = 0;
        this.isGrounded = true;
      }
      this.lastGroundY = this.position.y;
      const engineRatio = Math.min(1, Math.abs(this.drivingVehicle.speed) / baseMax);
      this.audio.updateEngineHum(true, engineRatio);
      this.pose = 'crouch';
    } else if (this.grappleActive) {
      this.audio.updateEngineHum(false, 0);
      this.grappleTimer -= dt;
      const toTarget = this.grappleTarget.clone().sub(
        new THREE.Vector3(this.position.x, this.position.y + 0.7, this.position.z),
      );
      const dist = toTarget.length();
      if (dist < 1.35 || this.grappleTimer <= 0 || this.keys.has('Space')) {
        this.grappleActive = false;
        this.velocity.y = Math.max(this.velocity.y, 4.6);
        this.lastGroundY = this.position.y;
      } else {
        toTarget.normalize();
        this.velocity.copy(toTarget).multiplyScalar(23.5);
        this.position.addScaledVector(this.velocity, dt);
        const limit = PHYSICS_CONSTANTS.ARENA_HALF_SIZE;
        this.position.x = THREE.MathUtils.clamp(this.position.x, -limit, limit);
        this.position.z = THREE.MathUtils.clamp(this.position.z, -limit, limit);
        const gy = this.world.getGroundHeightAt(this.position.x, this.position.z);
        if (this.position.y < gy) this.position.y = gy;
        this.lastGroundY = this.position.y;
        this.isGrounded = false;
      }
    } else {
      this.audio.updateEngineHum(false, 0);
      if (this.rollTimer > 0) {
        this.rollTimer -= dt;
        this.velocity.x = this.rollDir.x * PHYSICS_CONSTANTS.ROLL_SPEED;
        this.velocity.z = this.rollDir.z * PHYSICS_CONSTANTS.ROLL_SPEED;
      } else if (this.slideTimer > 0) {
        this.slideTimer -= dt;
        const slideBoost =
          this.surface === 'ice'
            ? PHYSICS_CONSTANTS.SLIDE_SPEED * 1.15
            : PHYSICS_CONSTANTS.SLIDE_SPEED * (0.6 + 0.4 * (this.slideTimer / PHYSICS_CONSTANTS.SLIDE_DURATION));
        this.velocity.x = this.slideDir.x * slideBoost;
        this.velocity.z = this.slideDir.z * slideBoost;
      } else if (this.inCover && this.activeCover) {
        const c = this.activeCover.collider;
        const strafe = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
        _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        const alongX = Math.abs(this.activeCover.normalZ) > 0.5;
        if (alongX) {
          const dirSign = _right.x >= 0 ? 1 : -1;
          this.velocity.x = strafe * dirSign * targetSpeed * 0.8;
          this.velocity.z = 0;
          const nextX = THREE.MathUtils.clamp(
            this.position.x + this.velocity.x * dt,
            c.minX + 0.25,
            c.maxX - 0.25,
          );
          this.position.x = nextX;
        } else {
          const dirSign = _right.z >= 0 ? 1 : -1;
          this.velocity.z = strafe * dirSign * targetSpeed * 0.8;
          this.velocity.x = 0;
          const nextZ = THREE.MathUtils.clamp(
            this.position.z + this.velocity.z * dt,
            c.minZ + 0.25,
            c.maxZ - 0.25,
          );
          this.position.z = nextZ;
        }
      } else {
        const targetVx = _moveDir.x * targetSpeed;
        const targetVz = _moveDir.z * targetSpeed;
        const accel = this.surface === 'ice' ? 2.6 : this.isGrounded ? 15.0 : 4.5;
        this.velocity.x = THREE.MathUtils.damp(this.velocity.x, targetVx, accel, dt);
        this.velocity.z = THREE.MathUtils.damp(this.velocity.z, targetVz, accel, dt);
      }

      if (this.onLadder && ladder) {
        this.inCover = false;
        this.activeCover = null;
        this.isProne = false;
        this.lastGroundY = this.position.y;
        if (this.keys.has('Space')) {
          this.velocity.y = PHYSICS_CONSTANTS.JUMP_VELOCITY * 0.9;
          this.isGrounded = false;
        } else if (this.keys.has('KeyW')) {
          this.velocity.y = 4.6;
          this.isGrounded = false;
        } else if (this.keys.has('KeyS')) {
          this.velocity.y = -4.2;
        } else {
          this.velocity.y = 0;
        }
      } else {
        if (this.keys.has('Space') && this.isGrounded && this.rollTimer <= 0) {
          this.inCover = false;
          this.activeCover = null;
          this.isProne = false;
          this.slideTimer = 0;
          this.velocity.y = PHYSICS_CONSTANTS.JUMP_VELOCITY;
          this.isGrounded = false;
          this.lastGroundY = this.position.y;
          this.audio.playJumpOrLand(false);
        }

        if (!this.isGrounded) {
          this.velocity.y -= PHYSICS_CONSTANTS.GRAVITY * dt;
        }
      }

      if (!this.inCover) {
        this.moveAndCollide(dt);
      }
    }

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (!this.drivingVehicle) {
      if (this.rollTimer > 0) {
        this.pose = 'roll';
      } else if (this.slideTimer > 0) {
        this.pose = 'slide';
      } else if (!this.isGrounded) {
        this.pose = 'jump';
      } else if (this.isProne) {
        this.pose = 'prone';
      } else if (isCrouching || (this.inCover && !(this.isAiming && this.activeCover?.isLowCover))) {
        this.pose = 'crouch';
      } else if (isSprinting && horizSpeed > 5.4) {
        this.pose = 'run';
      } else if (horizSpeed > 0.45) {
        this.pose = 'walk';
      } else {
        this.pose = 'idle';
      }
    }

    if (
      !this.drivingVehicle &&
      this.isGrounded &&
      horizSpeed > 0.6 &&
      this.pose !== 'roll' &&
      this.pose !== 'slide'
    ) {
      this.stepAccum += horizSpeed * dt;
      const stepStride = this.pose === 'run' ? 2.25 : 1.75;
      if (this.stepAccum >= stepStride) {
        this.stepAccum = 0;
        this.audio.playFootstep(this.surface, this.pose === 'run');
      }
    }
    this.audio.updateWind(
      Math.min(1, horizSpeed / PHYSICS_CONSTANTS.SPRINT_SPEED),
      this.blizzardLevel,
    );

    const wantsFire = spec.auto ? this.mouseLeftDown : this.mouseLeftClickPending;
    if (
      wantsFire &&
      this.isPointerLocked &&
      this.fireCooldown <= 0 &&
      !this.isReloading &&
      this.rollTimer <= 0 &&
      !this.isAimingGrenade
    ) {
      this.mouseLeftClickPending = false;
      this.stopEmote();
      if (spec.slot === 'melee') {
        this.performMeleeAttack(remoteHitboxes, barrelHitboxes, onShot);
      } else if (bag.ammo > 0) {
        this.fireShot(remoteHitboxes, barrelHitboxes, onShot);
      } else if (bag.reserve > 0) {
        this.tryStartReload();
      } else {
        this.switchSlot('melee');
      }
    } else {
      this.mouseLeftClickPending = false;
    }

    const speedRatio = Math.min(1, horizSpeed / PHYSICS_CONSTANTS.SPRINT_SPEED);
    const rollProgress =
      this.rollTimer > 0 ? 1 - this.rollTimer / PHYSICS_CONSTANTS.ROLL_DURATION : 0;

    this.tpsRig.root.position.copy(this.position);
    this.tpsRig.root.rotation.y = this.drivingVehicle ? this.drivingVehicle.yaw : this.yaw;
    this.tpsRig.updateAnimation(
      dt,
      this.pose,
      speedRatio,
      this.pitch,
      this.isAiming,
      rollProgress,
      this.currentPeekOffset,
      this.activeEmote,
      this.emoteTimer,
      false,
    );

    this.fpsRig.legsGroup.position.set(this.position.x, this.position.y, this.position.z);
    this.fpsRig.legsGroup.rotation.y = this.yaw;
    const hideFlash =
      Boolean(spec.alwaysSuppressed) ||
      (spec.supportsAttachments && this.activeAttachments.includes('suppressor'));
    this.fpsRig.update(
      dt,
      this.pose,
      speedRatio,
      this.isAiming,
      this.isReloading,
      this.flashTimer,
      hideFlash,
    );

    this.updateCamera(dt, isCrouching, speedRatio, spec);
    this.updateBreathVapor(dt, elapsed, isSprinting);
  }

  private moveAndCollide(dt: number): void {
    const r = this.drivingVehicle
      ? this.drivingVehicle.kind === 'snowmobile'
        ? 0.65
        : 1.08
      : PHYSICS_CONSTANTS.PLAYER_RADIUS;
    const playerH =
      this.pose === 'prone'
        ? PHYSICS_CONSTANTS.PRONE_HEIGHT
        : this.pose === 'crouch' || this.pose === 'slide'
          ? PHYSICS_CONSTANTS.CROUCH_HEIGHT
          : PHYSICS_CONSTANTS.PLAYER_HEIGHT;

    this.position.x += this.velocity.x * dt;
    this.resolveHorizontalCollisions(r, playerH, 'x');

    this.position.z += this.velocity.z * dt;
    this.resolveHorizontalCollisions(r, playerH, 'z');

    const limit = PHYSICS_CONSTANTS.ARENA_HALF_SIZE;
    this.position.x = THREE.MathUtils.clamp(this.position.x, -limit, limit);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -limit, limit);

    this.position.y += this.velocity.y * dt;
    let floorY = this.world.getGroundHeightAt(this.position.x, this.position.z);

    for (const c of this.world.colliders) {
      if (
        this.position.x + r > c.minX &&
        this.position.x - r < c.maxX &&
        this.position.z + r > c.minZ &&
        this.position.z - r < c.maxZ
      ) {
        if (c.isRamp && c.rampMinY !== undefined && c.rampMaxY !== undefined) {
          const t =
            c.rampAxis === 'x'
              ? THREE.MathUtils.clamp((this.position.x - c.minX) / (c.maxX - c.minX), 0, 1)
              : THREE.MathUtils.clamp((this.position.z - c.minZ) / (c.maxZ - c.minZ), 0, 1);
          const rampH = THREE.MathUtils.lerp(c.rampMinY, c.rampMaxY, t);
          if (this.position.y >= rampH - 0.55) {
            floorY = Math.max(floorY, rampH);
          }
        } else if (this.position.y >= c.maxY - 0.35) {
          floorY = Math.max(floorY, c.maxY);
        }
      }
    }

    if (this.position.y <= floorY + 0.02 && this.velocity.y <= 0) {
      if (!this.isGrounded) {
        const fallSpeed = Math.abs(this.velocity.y);
        if (fallSpeed > 12.8 && this.lastGroundY - floorY > 4.2) {
          this.hp = Math.max(10, this.hp - Math.round((fallSpeed - 11) * 4));
          this.fallStaggerTimer = 1.4;
        }
        if (fallSpeed > 2.5) {
          this.audio.playJumpOrLand(true);
        }
      }
      this.position.y = floorY;
      this.velocity.y = 0;
      this.isGrounded = true;
      this.lastGroundY = floorY;
    } else if (this.position.y > floorY + 0.06) {
      this.isGrounded = false;
    }
  }

  private resolveHorizontalCollisions(r: number, playerH: number, axis: 'x' | 'z'): void {
    const px = this.position.x;
    const py = this.position.y;
    const pz = this.position.z;

    for (const c of this.world.colliders) {
      if (c.isRamp) continue;
      if (py >= c.maxY - 0.28 || py + playerH <= c.minY + 0.05) continue;

      if (px + r > c.minX && px - r < c.maxX && pz + r > c.minZ && pz - r < c.maxZ) {
        if (axis === 'x') {
          if (this.velocity.x > 0) this.position.x = c.minX - r - 0.001;
          else if (this.velocity.x < 0) this.position.x = c.maxX + r + 0.001;
          this.velocity.x = 0;
        } else {
          if (this.velocity.z > 0) this.position.z = c.minZ - r - 0.001;
          else if (this.velocity.z < 0) this.position.z = c.maxZ + r + 0.001;
          this.velocity.z = 0;
        }
      }
    }
  }

  private updateCamera(
    dt: number,
    isCrouching: boolean,
    speedRatio: number,
    spec: WeaponSpec,
  ): void {
    if (this.activeEmote) {
      // Во время эмоции в стиле Fortnite показываем персонажа в красивом обзоре от 3-го лица
      const angle = this.yaw + Math.PI + this.emoteTimer * 0.55;
      const dist = 3.15;
      this.camera.position.set(
        this.position.x + Math.sin(angle) * dist,
        this.position.y + 1.55,
        this.position.z + Math.cos(angle) * dist,
      );
      this.camera.lookAt(this.position.x, this.position.y + 1.0, this.position.z);
      return;
    }

    let targetEye: number = PHYSICS_CONSTANTS.EYE_HEIGHT_STAND;
    if (this.isProne) {
      targetEye = PHYSICS_CONSTANTS.EYE_HEIGHT_PRONE;
    } else if (this.slideTimer > 0) {
      targetEye = 0.78;
    } else if (this.inCover && this.activeCover) {
      targetEye =
        this.isAiming && this.activeCover.isLowCover
          ? PHYSICS_CONSTANTS.EYE_HEIGHT_STAND - 0.06
          : PHYSICS_CONSTANTS.EYE_HEIGHT_CROUCH;
    } else if (isCrouching) {
      targetEye = PHYSICS_CONSTANTS.EYE_HEIGHT_CROUCH;
    }

    this.currentEyeHeight = THREE.MathUtils.damp(this.currentEyeHeight, targetEye, 14, dt);

    const shakeX = (Math.random() - 0.5) * this.cameraShake;
    const shakeY = (Math.random() - 0.5) * this.cameraShake;
    const coldShiver =
      this.hp < 40 || this.stunTimer > 0
        ? Math.sin(performance.now() * 0.048) * (this.stunTimer > 0 ? 0.012 : 0.004)
        : 0;

    const effectivePitch = THREE.MathUtils.clamp(
      this.pitch + this.recoilOffsetPitch + coldShiver,
      -1.45,
      1.4,
    );
    const effectiveYaw = this.yaw + this.recoilOffsetYaw + coldShiver * 0.6;

    const targetFov = this.isAiming
      ? getEffectiveAdsFov(spec, spec.supportsAttachments ? this.activeAttachments : [])
      : this.slideTimer > 0
        ? 82
        : 74 + speedRatio * 7;
    const fovSpeed = this.isAiming ? 13 * spec.adsSpeedFactor : 14;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, fovSpeed, dt);
      this.camera.updateProjectionMatrix();
    }

    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    if (this.cameraMode === 'fps') {
      this.camera.position.set(
        this.position.x + _right.x * this.currentPeekOffset + shakeX * 0.4,
        this.position.y + this.currentEyeHeight + shakeY * 0.4,
        this.position.z + _right.z * this.currentPeekOffset,
      );
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = effectiveYaw;
      this.camera.rotation.x = effectivePitch;
      this.camera.rotation.z = -this.currentPeekOffset * 0.22;
      return;
    }

    const shoulderOffset = this.drivingVehicle
      ? 0
      : (this.isAiming ? 0.52 : 0.68) + this.currentPeekOffset;
    const desiredDist = this.drivingVehicle
      ? this.drivingVehicle.kind === 'snowmobile'
        ? 4.35
        : 5.8
      : this.isAiming
        ? 2.0
        : 3.45;
    _rayOrigin.set(
      this.position.x,
      this.position.y + this.currentEyeHeight + (this.drivingVehicle ? 0.45 : 0.1),
      this.position.z,
    );

    const cosP = Math.cos(effectivePitch);
    const sinP = Math.sin(effectivePitch);
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    _camDir.set(sinY * cosP, -sinP, cosY * cosP).normalize();

    _camDesired
      .copy(_rayOrigin)
      .addScaledVector(_right, shoulderOffset)
      .addScaledVector(_camDir, desiredDist);

    _moveDir.copy(_camDesired).sub(_rayOrigin);
    const maxRayLen = _moveDir.length();
    _moveDir.normalize();

    this.raycaster.set(_rayOrigin, _moveDir);
    this.raycaster.near = 0.1;
    this.raycaster.far = maxRayLen;
    const hits = this.raycaster.intersectObjects(this.world.cameraCollisionMeshes, false);

    const targetDist = hits.length > 0 ? Math.max(0.55, hits[0].distance - 0.25) : maxRayLen;
    this.currentTpsDist = THREE.MathUtils.damp(this.currentTpsDist, targetDist, 22, dt);

    this.camera.position.copy(_rayOrigin).addScaledVector(_moveDir, this.currentTpsDist);
    this.camera.position.x += shakeX * 0.5;
    this.camera.position.y += shakeY * 0.5;

    const camGround =
      this.world.getGroundHeightAt(this.camera.position.x, this.camera.position.z) + 0.28;
    if (this.camera.position.y < camGround) {
      this.camera.position.y = camGround;
    }

    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = effectiveYaw;
    this.camera.rotation.x = effectivePitch;
    this.camera.rotation.z = 0;
  }

  private performMeleeAttack(
    remoteHitboxes: THREE.Object3D[],
    barrelHitboxes: THREE.Object3D[],
    onShot: (shot: ShotResult) => void,
  ): void {
    const spec = WEAPONS.ice_pick;
    this.fireCooldown = spec.fireIntervalSec;
    this.fpsRig.triggerMeleeSwing();
    this.audio.playMeleeSwing();

    this.camera.getWorldDirection(_forward);
    this.raycaster.set(this.camera.position, _forward);
    this.raycaster.near = 0.2;
    this.raycaster.far = spec.meleeRange ?? 2.6;

    const targetMeshes: THREE.Object3D[] = [];
    for (const t of this.world.targets) {
      if (t.knockdownTimer <= 0) {
        targetMeshes.push(t.headMesh, t.bodyMesh, ...t.limbMeshes);
      }
    }
    const candidates = [
      ...remoteHitboxes,
      ...barrelHitboxes,
      ...targetMeshes,
      ...this.world.shootableWorldMeshes,
    ];
    const hits = this.raycaster.intersectObjects(candidates, false);

    const hitPoints: THREE.Vector3[] = [];
    const hitRemoteTargets: Array<{ playerId: string; zone: HitZone; pellets: number }> = [];
    const targetHits: Array<{ targetId: string; zone: HitZone; damage: number; destroyed: boolean }> = [];
    const barrelHits: Array<{ barrelId: string; damage: number }> = [];
    let zone: HitZone = 'body';
    let damage = 0;
    let headshot = false;

    if (hits.length > 0) {
      const first = hits[0];
      hitPoints.push(first.point.clone());
      const ud = first.object.userData as {
        playerId?: string;
        targetId?: string;
        barrelId?: string;
        team?: TeamId;
        zone?: string;
      };
      zone = ud.zone === 'head' ? 'head' : ud.zone === 'limb' ? 'limb' : 'body';
      headshot = zone === 'head';

      if (ud.playerId && ud.playerId !== 'local') {
        if (this.myTeam === 'ffa' || ud.team !== this.myTeam) {
          damage = calculateZoneDamage(spec, zone, false);
          hitRemoteTargets.push({ playerId: ud.playerId, zone, pellets: 1 });
          this.registerHitFeedback(damage, zone, headshot, false);
        }
      } else if (ud.barrelId) {
        damage = calculateZoneDamage(spec, 'body', false);
        barrelHits.push({ barrelId: ud.barrelId, damage });
        this.registerHitFeedback(damage, 'body', false, false);
      } else if (ud.targetId) {
        damage = calculateZoneDamage(spec, zone, false);
        const res = this.world.triggerTargetHit(ud.targetId, zone, damage);
        targetHits.push({ targetId: ud.targetId, zone, damage, destroyed: res.destroyed });
        this.registerHitFeedback(damage, zone, headshot, false);
      }
    }

    onShot({
      weaponId: spec.id,
      suppressed: true,
      origin: [this.camera.position.x, this.camera.position.y - 0.1, this.camera.position.z],
      dir: [_forward.x, _forward.y, _forward.z],
      pelletDirs: [],
      ejectionOrigin: this.camera.position.clone(),
      hitPoints,
      hitRemoteTargets,
      targetHits,
      barrelHits,
      isMelee: true,
      zone,
      damage,
      headshot,
      lastBullet: false,
    });
  }

  private fireShot(
    remoteHitboxes: THREE.Object3D[],
    barrelHitboxes: THREE.Object3D[],
    onShot: (shot: ShotResult) => void,
  ): void {
    const spec = this.activeSpec;
    const bag = this.activeAmmoBag;
    const isLastBullet = bag.ammo === 1;
    bag.ammo--;
    this.fireCooldown = spec.fireIntervalSec;
    this.flashTimer = 0.045;

    const pattern =
      spec.recoilPattern[Math.min(this.burstIndex, spec.recoilPattern.length - 1)];
    const recoilScale =
      (this.isAiming ? 0.58 : 1.0) *
      (this.pose === 'prone' ? 0.55 : this.pose === 'crouch' ? 0.72 : 1.0);
    this.recoilOffsetPitch = Math.min(0.28, this.recoilOffsetPitch + pattern[0] * recoilScale);
    this.recoilOffsetYaw = THREE.MathUtils.clamp(
      this.recoilOffsetYaw + pattern[1] * recoilScale,
      -0.16,
      0.16,
    );
    this.burstIndex++;
    this.burstResetTimer = 0.34;
    this.cameraShake =
      spec.category === 'heavy' ? 0.12 : spec.category === 'lmg' ? 0.055 : isLastBullet ? 0.075 : 0.042;
    this.fpsRig.triggerRecoil(
      spec.category === 'heavy' ? 1.8 : spec.category === 'shotgun' ? 1.45 : 1.0,
    );

    const suppressed =
      Boolean(spec.alwaysSuppressed) ||
      (spec.supportsAttachments && this.activeAttachments.includes('suppressor'));
    this.audio.playGunshot(spec.id, false, isLastBullet, suppressed);

    // Повышенный разброс + динамическое расширение от очереди (shotBloom)
    let spread = (this.isAiming ? spec.adsSpread : spec.baseSpread) + this.shotBloom;
    if (spec.supportsAttachments) {
      if (this.activeAttachments.includes('optic')) spread *= 0.76;
      if (!this.isAiming && this.activeAttachments.includes('laser')) spread *= 0.72;
    }
    if (this.pose === 'prone') spread *= 0.44;
    else if (this.pose === 'crouch') spread *= spec.crouchSpreadMult;
    if (this.pose === 'run' || this.pose === 'slide') spread *= spec.moveSpreadMult;
    else if (this.pose === 'walk') spread *= 1.24;
    if (!this.isGrounded) spread *= spec.airSpreadMult;

    // Увеличиваем разброс на следующий выстрел
    this.shotBloom = Math.min(
      spec.maxBloomSpread,
      this.shotBloom + spec.spreadPerShot * (this.isAiming ? 0.65 : 1.0),
    );

    this.camera.getWorldDirection(_forward);

    const targetMeshes: THREE.Object3D[] = [];
    for (const t of this.world.targets) {
      if (t.knockdownTimer <= 0) {
        targetMeshes.push(t.headMesh, t.bodyMesh, ...t.limbMeshes);
      }
    }
    const candidates = [
      ...remoteHitboxes,
      ...barrelHitboxes,
      ...targetMeshes,
      ...this.world.shootableWorldMeshes,
    ];

    const pelletDirs: Array<[number, number, number]> = [];
    const hitPoints: THREE.Vector3[] = [];
    const remoteAgg = new Map<string, { playerId: string; zone: HitZone; pellets: number }>();
    const targetAgg = new Map<
      string,
      { targetId: string; zone: HitZone; damage: number; destroyed: boolean }
    >();
    const barrelAgg = new Map<string, number>();

    let bestZone: HitZone = 'body';
    let totalDamage = 0;
    let anyHeadshot = false;

    for (let p = 0; p < spec.pellets; p++) {
      _pelletDir.copy(_forward);
      _pelletDir.x += (Math.random() - 0.5) * spread * 1.45;
      _pelletDir.y += (Math.random() - 0.5) * spread * 1.45;
      _pelletDir.z += (Math.random() - 0.5) * spread * 1.45;
      _pelletDir.normalize();
      pelletDirs.push([_pelletDir.x, _pelletDir.y, _pelletDir.z]);

      this.raycaster.set(this.camera.position, _pelletDir);
      this.raycaster.near = 0.3;
      this.raycaster.far = 165;
      const hits = this.raycaster.intersectObjects(candidates, false);
      if (hits.length === 0) continue;

      const first = hits[0];
      hitPoints.push(first.point.clone());
      const ud = first.object.userData as {
        playerId?: string;
        targetId?: string;
        barrelId?: string;
        team?: TeamId;
        zone?: string;
      };
      const z: HitZone = ud.zone === 'head' ? 'head' : ud.zone === 'limb' ? 'limb' : 'body';
      const pelletDmg = calculateZoneDamage(spec, z, isLastBullet);

      if (ud.playerId && ud.playerId !== 'local') {
        if (this.myTeam !== 'ffa' && ud.team === this.myTeam) continue;
        const key = `${ud.playerId}:${z}`;
        const prev = remoteAgg.get(key);
        if (prev) {
          prev.pellets += 1;
        } else {
          remoteAgg.set(key, { playerId: ud.playerId, zone: z, pellets: 1 });
        }
        totalDamage += pelletDmg;
        if (z === 'head') {
          bestZone = 'head';
          anyHeadshot = true;
        }
      } else if (ud.barrelId) {
        barrelAgg.set(ud.barrelId, (barrelAgg.get(ud.barrelId) ?? 0) + pelletDmg);
        totalDamage += pelletDmg;
      } else if (ud.targetId) {
        const res = this.world.triggerTargetHit(ud.targetId, z, pelletDmg);
        const prev = targetAgg.get(ud.targetId);
        if (prev) {
          prev.damage += pelletDmg;
          prev.destroyed = prev.destroyed || res.destroyed;
          if (z === 'head') prev.zone = 'head';
        } else {
          targetAgg.set(ud.targetId, {
            targetId: ud.targetId,
            zone: z,
            damage: pelletDmg,
            destroyed: res.destroyed,
          });
        }
        totalDamage += pelletDmg;
        if (z === 'head') {
          bestZone = 'head';
          anyHeadshot = true;
        } else if (totalDamage === pelletDmg) {
          bestZone = z;
        }
      }
    }

    if (totalDamage > 0) {
      this.registerHitFeedback(totalDamage, bestZone, anyHeadshot, isLastBullet);
    }

    const ejectionOrigin = new THREE.Vector3();
    if (this.cameraMode === 'fps') {
      this.fpsRig.ejectionPort.getWorldPosition(ejectionOrigin);
    } else {
      this.tpsRig.muzzleTip.getWorldPosition(ejectionOrigin);
    }

    onShot({
      weaponId: spec.id,
      suppressed,
      origin: [this.camera.position.x, this.camera.position.y - 0.08, this.camera.position.z],
      dir: pelletDirs[0] ?? [_forward.x, _forward.y, _forward.z],
      pelletDirs,
      ejectionOrigin,
      hitPoints,
      hitRemoteTargets: Array.from(remoteAgg.values()),
      targetHits: Array.from(targetAgg.values()),
      barrelHits: Array.from(barrelAgg.entries()).map(([barrelId, damage]) => ({
        barrelId,
        damage,
      })),
      isMelee: false,
      zone: bestZone,
      damage: totalDamage,
      headshot: anyHeadshot,
      lastBullet: isLastBullet,
    });
  }

  private registerHitFeedback(
    damage: number,
    zone: HitZone,
    headshot: boolean,
    isLastBullet: boolean,
  ): void {
    this.hitMarkerTimer = 0.22;
    this.hitMarkerHeadshot = headshot;
    this.lastHitDamage = damage;
    this.lastHitZone = zone;
    this.lastHitLastBullet = isLastBullet;
    this.audio.playHitMarker(headshot);
  }

  private updateBreathVapor(dt: number, elapsed: number, isSprinting: boolean): void {
    const isVice = isViceCityMap(this.world.currentMapId);
    this.breathTimer -= dt;
    const interval = isSprinting ? 0.55 : 1.55;
    if (!isVice && !this.isDead && this.breathTimer <= 0 && this.cameraMode === 'tps') {
      this.breathTimer = interval;
      const geo = new THREE.SphereGeometry(0.06, 6, 6);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe6f2ff,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      });
      const puff = new THREE.Mesh(geo, mat);
      const eyeY = this.pose === 'prone' ? 0.52 : this.pose === 'crouch' ? 1.02 : 1.52;
      _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      puff.position.set(
        this.position.x + _forward.x * 0.22,
        this.position.y + eyeY,
        this.position.z + _forward.z * 0.22,
      );
      this.scene.add(puff);
      this.breathPuffs.push({
        mesh: puff,
        vel: new THREE.Vector3(_forward.x * 0.6, 0.35 + Math.sin(elapsed) * 0.05, _forward.z * 0.6),
        life: 0.75,
      });
    }

    for (let i = this.breathPuffs.length - 1; i >= 0; i--) {
      const p = this.breathPuffs[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.breathPuffs.splice(i, 1);
      } else {
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.scale.addScalar(dt * 1.4);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = p.life * 0.42;
      }
    }
  }

  public getHudState(): LocalPlayerHudState {
    const spec = this.activeSpec;
    const bag = this.activeAmmoBag;
    const att = spec.supportsAttachments ? this.activeAttachments : [];
    const maxMag = getEffectiveMagSize(spec, att);

    let spread = (this.isAiming ? 5.5 : 18) + this.shotBloom * 460;
    if (att.includes('laser') && !this.isAiming) spread *= 0.75;
    if (spec.category === 'shotgun') spread *= 1.85;
    if (this.pose === 'prone') spread *= 0.48;
    else if (this.pose === 'crouch') spread *= 0.66;
    if (this.pose === 'run' || this.pose === 'slide' || !this.isGrounded) spread *= 1.95;
    else if (this.pose === 'walk') spread *= 1.25;
    spread += Math.min(18, this.recoilOffsetPitch * 68);

    const reloadProgress = this.isReloading
      ? Math.max(0, Math.min(1, 1 - this.reloadTimer / this.reloadDuration))
      : 0;

    return {
      hp: this.hp,
      maxHp: this.maxHp,
      armor: this.armor,
      maxArmor: this.maxArmor,
      stamina: Math.round(this.stamina),
      bleeding: this.bleeding,
      stunned: this.stunTimer > 0,
      isDead: this.isDead,
      inCover: this.inCover,
      canTakeCover: this.canTakeCover,
      cameraMode: this.cameraMode,
      pose: this.pose,
      surface: this.surface,
      activeSlot: this.activeSlot,
      weaponId: spec.id,
      primaryWeaponId: this.primaryWeaponId,
      secondaryWeaponId: this.secondaryWeaponId,
      weaponName: spec.name,
      weaponCaliber: spec.caliber,
      weaponCategory: spec.categoryLabel,
      activeAttachments: [...att],
      ammo: bag.ammo,
      magSize: maxMag,
      reserveAmmo: bag.reserve,
      isReloading: this.isReloading,
      reloadProgress,
      isAiming: this.isAiming,
      isAimingGrenade: this.isAimingGrenade,
      isLastBullet: spec.slot !== 'melee' && bag.ammo === 1,
      activeThrowable: this.activeThrowable,
      activeEmote: this.activeEmote,
      speed: Math.hypot(this.velocity.x, this.velocity.z),
      spread,
      hitMarkerTimer: this.hitMarkerTimer,
      hitMarkerHeadshot: this.hitMarkerHeadshot,
      lastHitDamage: this.lastHitDamage,
      lastHitZone: this.lastHitZone,
      lastHitLastBullet: this.lastHitLastBullet,
      fallStaggerTimer: this.fallStaggerTimer,
      grappleCooldown: Math.max(0, Number(this.grappleCooldown.toFixed(1))),
      isGrappling: this.grappleActive,
      onLadder: this.onLadder,
      drivingVehicleId: this.drivingVehicle?.id ?? null,
      drivingVehicleKind: this.drivingVehicle?.kind ?? null,
      vehicleSpeed: this.drivingVehicle ? Math.abs(this.drivingVehicle.speed) : 0,
      team: this.myTeam,
    };
  }

  public dispose(): void {
    this.audio.stopEmoteMusic();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('contextmenu', this.preventContextMenu);
    this.breathPuffs.forEach((p) => {
      this.scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    });
  }
}
