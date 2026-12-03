import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  type BarrelSnapshot,
  type CharacterAppearance,
  DEFAULT_APPEARANCE,
  type EconomySnapshot,
  type EmoteId,
  type GraphicsQuality,
  isViceCityMap,
  type KillFeedEntry,
  type MapId,
  type MatchMode,
  type MatchStateSnapshot,
  type PickupKind,
  type PickupSnapshot,
  type PlayerStateSnapshot,
  type TeamId,
  type VehicleKind,
  type VehicleSnapshot,
} from '../shared/protocol.ts';
import {
  WEAPONS,
  type AttachmentId,
  type ThrowableId,
  type WeaponId,
} from '../shared/weapons.ts';
import { WinterAudio } from './audio/WinterAudio.ts';
import { MultiplayerClient } from './net/MultiplayerClient.ts';
import { CharacterRig } from './player/CharacterModel.ts';
import {
  PlayerController,
  type LocalPlayerHudState,
  type ShotResult,
} from './player/PlayerController.ts';
import { WinterWorld } from './world/WinterWorld.ts';

export interface ScoreboardRow {
  id: string;
  name: string;
  team: TeamId;
  kills: number;
  deaths: number;
  streak: number;
  fights: number;
  weaponName: string;
  isLocal: boolean;
  isBot?: boolean;
}

export interface DeathBannerState {
  isDead: boolean;
  killedByName: string;
  killedByWeapon: string;
  killedByHeadshot: boolean;
  respawnLeftSec: number;
}

export interface GameHudSnapshot {
  player: LocalPlayerHudState;
  economy: EconomySnapshot;
  match: MatchStateSnapshot;
  myTeam: TeamId;
  myStreak: number;
  canEnterVehicle: boolean;
  canEnterVehicleKind: VehicleKind | null;
  connected: boolean;
  playersOnline: number;
  isPointerLocked: boolean;
  fps: number;
  killFeed: KillFeedEntry[];
  scoreboard: ScoreboardRow[];
  showScoreboard: boolean;
  notice: string | null;
  death: DeathBannerState;
}

interface RemoteAvatar {
  id: string;
  name: string;
  isBot: boolean;
  team: TeamId;
  streak: number;
  rig: CharacterRig;
  targetPos: THREE.Vector3;
  targetYaw: number;
  targetPitch: number;
  pose: PlayerStateSnapshot['pose'];
  speed: number;
  isAiming: boolean;
  peekOffset: number;
  emoteId: EmoteId | null;
  emoteTime: number;
  isDead: boolean;
  weaponId: WeaponId;
  attachments: AttachmentId[];
  fights: number;
  kills: number;
  deaths: number;
  rollTimer: number;
  laserLine: THREE.Line;
}

interface TracerEffect {
  line: THREE.Line;
  life: number;
}

interface SnowImpactPuff {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface ShellCasing {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  settled: boolean;
}

interface ActiveGrenade {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  kind: ThrowableId;
  fuse: number;
  isLocal: boolean;
  trailAccum: number;
}

interface ShockwaveEffect {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface PickupVisual {
  id: string;
  kind: PickupKind;
  group: THREE.Group;
  pos: THREE.Vector3;
  active: boolean;
  lastCollectTryMs: number;
}

interface BarrelVisual {
  id: string;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  pos: THREE.Vector3;
  active: boolean;
}

interface VehicleVisual {
  id: string;
  kind: VehicleKind;
  group: THREE.Group;
  targetPos: THREE.Vector3;
  targetYaw: number;
  driverId: string | null;
}

interface HazardCloud {
  kind: 'smoke' | 'molotov';
  meshes: Array<{ mesh: THREE.Mesh; baseOffset: THREE.Vector3; phase: number }>;
  origin: THREE.Vector3;
  life: number;
  maxLife: number;
}

const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.12 },
    uContrast: { value: 1.07 },
    uVignette: { value: 0.24 },
    uChromatic: { value: 0.0006 },
    uWarmth: { value: 0.025 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uVignette;
    uniform float uChromatic;
    uniform float uWarmth;
    varying vec2 vUv;

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      vec2 offset = centered * uChromatic * dist * 1.8;

      float r = texture2D(tDiffuse, vUv + offset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - offset).b;
      vec3 col = vec3(r, g, b);

      // Чёткий контраст теней и насыщенность без засветки
      col = (col - 0.5) * uContrast + 0.5;
      col = max(col, vec3(0.0));
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col.r += uWarmth * 0.45;
      col.b -= uWarmth * 0.28;

      // Мягкая виньетка
      float vig = smoothstep(0.98, 0.34, dist);
      col *= mix(1.0 - uVignette, 1.0, vig);

      gl_FragColor = vec4(clamp(col, 0.0, 2.5), 1.0);
    }
  `,
};

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer | null = null;
  private readonly bloomPass: UnrealBloomPass | null = null;
  private readonly gradePass: ShaderPass | null = null;
  private readonly world: WinterWorld;
  private readonly audio: WinterAudio;
  private readonly player: PlayerController;
  private readonly net: MultiplayerClient;
  private readonly isSoftwareGl: boolean;
  private readonly onHudUpdate: (snapshot: GameHudSnapshot) => void;
  private readonly onRequestShop: () => void;
  private readonly onRequestEmoteWheel?: () => void;

  private readonly remoteAvatars = new Map<string, RemoteAvatar>();
  private readonly tracers: TracerEffect[] = [];
  private readonly impactPuffs: SnowImpactPuff[] = [];
  private readonly shellCasings: ShellCasing[] = [];
  private readonly activeGrenades: ActiveGrenade[] = [];
  private readonly shockwaves: ShockwaveEffect[] = [];
  private readonly pickupVisuals = new Map<string, PickupVisual>();
  private readonly barrelVisuals = new Map<string, BarrelVisual>();
  private readonly vehicleVisuals = new Map<string, VehicleVisual>();
  private readonly hazardClouds: HazardCloud[] = [];
  private readonly localLaserLine: THREE.Line;
  private readonly grappleLine: THREE.Line;
  private readonly trajectoryLine: THREE.Line;
  private readonly trajectoryRing: THREE.Mesh;
  private readonly trajectoryDot: THREE.Mesh;
  private readonly laserRaycaster = new THREE.Raycaster();

  private readonly shellGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.036, 6);
  private readonly shellMat = new THREE.MeshStandardMaterial({
    color: 0xd4a44a,
    roughness: 0.25,
    metalness: 0.9,
  });
  private readonly killFeed: KillFeedEntry[] = [];

  private myId: string | null = null;
  private myName: string;
  private myAppearance: CharacterAppearance;
  private myTeam: TeamId = 'ffa';
  private myKills = 0;
  private myDeaths = 0;
  private myStreak = 0;
  private canEnterVehicle = false;
  private canEnterVehicleKind: VehicleKind | null = null;
  private bloomEnabled = true;
  private deathState: DeathBannerState = {
    isDead: false,
    killedByName: '',
    killedByWeapon: '',
    killedByHeadshot: false,
    respawnLeftSec: 0,
  };
  private economy: EconomySnapshot = {
    fights: 400,
    ownedWeapons: ['ak_winter', 'pya_grach', 'ice_pick'],
    ownedAttachments: [],
    fragCount: 2,
    snowballCount: 3,
    smokeCount: 1,
    molotovCount: 1,
    bandages: 2,
  };
  private match: MatchStateSnapshot = {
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
  };
  private showScoreboard = false;
  private notice: string | null = null;
  private noticeTimer = 0;

  private connected = false;
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private elapsed = 0;
  private netSendAccum = 0;
  private hudSendAccum = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private contextLost = false;

  constructor(
    container: HTMLElement,
    initialName: string,
    initialAppearance: CharacterAppearance,
    onHudUpdate: (snapshot: GameHudSnapshot) => void,
    onRequestShop: () => void,
    onRequestEmoteWheel?: () => void,
  ) {
    this.container = container;
    this.myName = initialName;
    this.myAppearance = { ...DEFAULT_APPEARANCE, ...initialAppearance };
    this.onHudUpdate = onHudUpdate;
    this.onRequestShop = onRequestShop;
    this.onRequestEmoteWheel = onRequestEmoteWheel;

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(74, w / h, 0.1, 440);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // Пост-процессинг: RenderPass + мягкий UnrealBloomPass + CinematicGradeShader + OutputPass
    if (!this.isSoftwareGl) {
      const composer = new EffectComposer(this.renderer);
      const renderPass = new RenderPass(this.scene, this.camera);
      const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.035, 0.14, 1.24);
      const gradePass = new ShaderPass(CinematicGradeShader);
      const outputPass = new OutputPass();
      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(gradePass);
      composer.addPass(outputPass);
      this.composer = composer;
      this.bloomPass = bloomPass;
      this.gradePass = gradePass;
    }

    const laserGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, -1),
    ]);
    const laserMat = new THREE.LineBasicMaterial({
      color: 0xff2b3d,
      transparent: true,
      opacity: 0.78,
    });
    this.localLaserLine = new THREE.Line(laserGeo, laserMat);
    this.localLaserLine.visible = false;
    this.scene.add(this.localLaserLine);

    const grappleGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 1, 0),
    ]);
    const grappleMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0 });
    this.grappleLine = new THREE.Line(grappleGeo, grappleMat);
    this.grappleLine.visible = false;
    this.scene.add(this.grappleLine);

    // 3D-превью траектории броска гранаты ([G])
    const trajPoints: THREE.Vector3[] = [];
    for (let i = 0; i < 42; i++) trajPoints.push(new THREE.Vector3());
    const trajGeo = new THREE.BufferGeometry().setFromPoints(trajPoints);
    const trajMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
    });
    this.trajectoryLine = new THREE.Line(trajGeo, trajMat);
    this.trajectoryLine.visible = false;
    this.trajectoryLine.frustumCulled = false;

    const ringGeo = new THREE.RingGeometry(0.45, 0.72, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.trajectoryRing = new THREE.Mesh(ringGeo, ringMat);
    this.trajectoryRing.visible = false;

    const dotGeo = new THREE.SphereGeometry(0.14, 10, 10);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this.trajectoryDot = new THREE.Mesh(dotGeo, dotMat);
    this.trajectoryDot.visible = false;
    this.scene.add(this.trajectoryLine, this.trajectoryRing, this.trajectoryDot);

    this.audio = new WinterAudio();
    this.world = new WinterWorld(
      this.scene,
      this.renderer.capabilities.getMaxAnisotropy(),
      this.isSoftwareGl,
    );
    this.player = new PlayerController(
      this.camera,
      this.scene,
      this.world,
      this.audio,
      this.myAppearance.jacketColor,
      {
        onOpenShop: () => this.onRequestShop(),
        onThrowGrenade: (kind, origin, vel) => this.throwLocalGrenade(kind, origin, vel),
        onUseBandage: () => this.useBandage(),
        onToggleScoreboard: (open) => {
          this.showScoreboard = open;
          this.emitHud();
        },
        onToggleVehicle: () => this.net.sendVehicleToggle(),
        onToggleEmoteWheel: () => this.onRequestEmoteWheel?.(),
      },
      this.myAppearance,
    );

    this.net = new MultiplayerClient({
      onWelcome: (id, players, economy, match) => {
        this.myId = id;
        this.economy = economy;
        this.applyMatchState(match);
        for (const p of players) {
          if (p.id === id) {
            this.myTeam = p.team ?? 'ffa';
            this.myStreak = p.streak ?? 0;
            this.player.setTeam(this.myTeam);
            this.player.respawnAt(p.x, p.y, p.z);
          } else {
            this.upsertRemoteAvatar(p);
          }
        }
        this.emitHud();
      },
      onState: (players, match) => {
        this.applyMatchState(match);
        const seen = new Set<string>();
        for (const p of players) {
          if (p.id === this.myId) {
            this.player.bleeding = p.bleeding;
            this.player.hp = p.hp;
            this.player.armor = p.armor;
            this.player.stunTimer = Math.max(this.player.stunTimer, p.stunTimer || 0);
            this.myKills = p.kills;
            this.myDeaths = p.deaths;
            this.myStreak = p.streak ?? 0;
            this.myTeam = p.team ?? 'ffa';
            this.player.setTeam(this.myTeam);
            if (Boolean(p.isDead) !== this.player.isDead) {
              this.player.setDead(Boolean(p.isDead));
              if (!p.isDead) {
                this.deathState.isDead = false;
                this.deathState.respawnLeftSec = 0;
              }
            }
            const driven = p.vehicleId
              ? (match.vehicles ?? []).find((v) => v.id === p.vehicleId) ?? null
              : null;
            this.player.setDrivingVehicle(driven);
            continue;
          }
          seen.add(p.id);
          this.upsertRemoteAvatar(p);
        }
        for (const id of this.remoteAvatars.keys()) {
          if (!seen.has(id)) this.removeRemoteAvatar(id);
        }
      },
      onPlayerJoined: (p) => {
        if (p.id !== this.myId) this.upsertRemoteAvatar(p);
      },
      onPlayerLeft: (id) => {
        this.removeRemoteAvatar(id);
      },
      onPlayerShoot: (msg) => {
        if (msg.playerId === this.myId) return;
        const spec = WEAPONS[msg.weaponId] ?? WEAPONS.ak_winter;
        const start = new THREE.Vector3(msg.origin[0], msg.origin[1], msg.origin[2]);
        const end = start
          .clone()
          .add(new THREE.Vector3(msg.dir[0], msg.dir[1], msg.dir[2]).multiplyScalar(70));
        this.spawnTracer(start, end, msg.lastBullet, spec.category === 'heavy');
        this.audio.playGunshot(msg.weaponId, true, msg.lastBullet, msg.suppressed);
      },
      onPlayerHit: (msg) => {
        if (msg.targetId === this.myId) {
          this.player.hp = msg.hpLeft;
          this.player.armor = msg.armorLeft;
          this.player.bleeding = msg.bleeding;
          if (msg.stunSec) {
            this.player.stunTimer = Math.max(this.player.stunTimer, msg.stunSec);
          }
          if (msg.killed) {
            this.player.setDead(true);
            this.deathState = {
              isDead: true,
              killedByName: msg.attackerName || 'Противник',
              killedByWeapon: msg.weaponName || 'Оружие',
              killedByHeadshot: Boolean(msg.headshot),
              respawnLeftSec: msg.respawnDelaySec ?? 4.0,
            };
            this.emitHud();
          }
        }
        if (msg.killed) {
          this.pushKillFeed({
            id: `${Date.now()}_${Math.random()}`,
            attacker: msg.attackerName,
            victim: msg.targetName,
            weapon: msg.lastBullet ? `${msg.weaponName} [Финальный]` : msg.weaponName,
            headshot: msg.headshot,
            damage: msg.damage,
            timestamp: Date.now(),
          });
        }
      },
      onRespawn: (playerId, x, y, z) => {
        if (playerId === this.myId) {
          this.deathState.isDead = false;
          this.deathState.respawnLeftSec = 0;
          this.player.setDead(false);
          this.player.respawnAt(x, y, z);
          this.emitHud();
        }
      },
      onGrenadeThrown: (msg) => {
        if (msg.playerId === this.myId) return;
        this.spawnGrenadeProjectile(msg.kind, msg.origin, msg.vel, false);
      },
      onGrenadeExploded: (msg) => {
        if (msg.playerId === this.myId) return;
        this.spawnExplosionVisuals(msg.kind, new THREE.Vector3(msg.x, msg.y, msg.z));
      },
      onBarrelExploded: (msg) => {
        this.spawnExplosionVisuals('frag', new THREE.Vector3(msg.x, msg.y, msg.z), 1.35);
      },
      onEconomySync: (economy, armor, notice) => {
        this.economy = economy;
        if (typeof armor === 'number') {
          this.player.armor = armor;
        }
        if (notice) {
          this.showNotice(notice);
        }
        this.emitHud();
      },
      onBandageApplied: (hp, bleeding) => {
        this.player.hp = hp;
        this.player.bleeding = bleeding;
        this.audio.playBandage();
        this.emitHud();
      },
      onPickupCollected: (_pickupId, kind, hp, bleeding) => {
        this.player.hp = hp;
        this.player.bleeding = bleeding;
        if (kind === 'ammo') {
          this.player.refillAllAmmo();
        }
        this.audio.playPickup();
        this.emitHud();
      },
      onRoundEnded: (roundNumber, winnerName, winnerKills) => {
        this.showNotice(
          `Раунд ${roundNumber} завершён! Победитель: ${winnerName} (${winnerKills})`,
        );
        this.emitHud();
      },
      onConnectionChange: (isConn) => {
        this.connected = isConn;
      },
    });

    this.net.join(
      this.myName,
      this.myAppearance.jacketColor,
      this.myAppearance.hatStyle,
      this.myAppearance,
    );

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.tick();
  }

  private applyMatchState(match: MatchStateSnapshot): void {
    const mapChanged = match.mapId && match.mapId !== this.world.currentMapId;
    this.match = match;
    if (mapChanged) {
      this.clearPickupVisuals();
      this.clearBarrelVisuals();
      this.clearVehicleVisuals();
      this.world.loadMap(match.mapId);
    }
    const vice = isViceCityMap(match.mapId);
    this.audio.setTropicalMode(vice);
    if (this.bloomPass && this.gradePass) {
      this.bloomPass.strength = vice ? 0.065 : 0.035;
      this.bloomPass.radius = 0.14;
      this.bloomPass.threshold = vice ? 1.18 : 1.24;
      this.bloomPass.enabled = this.bloomEnabled;
      this.gradePass.uniforms.uWarmth.value = vice ? 0.04 : -0.015;
      this.gradePass.uniforms.uSaturation.value = vice ? 1.15 : 1.08;
      this.gradePass.uniforms.uContrast.value = vice ? 1.08 : 1.06;
    }

    this.syncPickupVisuals(match.pickups ?? []);
    this.syncBarrelVisuals(match.barrels ?? []);
    this.syncVehicleVisuals(match.vehicles ?? []);
    this.world.setBlizzardLevel(match.blizzardLevel);
    this.player.blizzardLevel = match.blizzardLevel;
  }

  private clearPickupVisuals(): void {
    for (const p of this.pickupVisuals.values()) {
      this.scene.remove(p.group);
      p.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          (obj.material as THREE.Material).dispose();
        }
      });
    }
    this.pickupVisuals.clear();
  }

  private syncPickupVisuals(pickups: PickupSnapshot[]): void {
    const seen = new Set<string>();
    for (const p of pickups) {
      seen.add(p.id);
      const existing = this.pickupVisuals.get(p.id);
      if (existing) {
        existing.active = p.active;
        existing.group.visible = p.active;
      } else {
        const g = new THREE.Group();
        g.position.set(p.x, p.y, p.z);

        const isMed = p.kind === 'medkit';
        const baseMat = new THREE.MeshStandardMaterial({
          color: isMed ? 0xf1f5f9 : 0x3b4d38,
          roughness: 0.45,
          metalness: 0.35,
          emissive: isMed ? 0x10b981 : 0xd97706,
          emissiveIntensity: 0.35,
        });
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.46), baseMat);
        box.castShadow = true;
        g.add(box);

        const accentMat = new THREE.MeshBasicMaterial({
          color: isMed ? 0x10b981 : 0xfbbf24,
        });
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.1, 0.14), accentMat);
        stripe.position.y = 0.08;
        g.add(stripe);

        if (isMed) {
          const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.32), accentMat);
          crossV.position.y = 0.22;
          const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.1), accentMat);
          crossH.position.y = 0.22;
          g.add(crossV, crossH);
        }

        g.visible = p.active;
        this.scene.add(g);
        this.pickupVisuals.set(p.id, {
          id: p.id,
          kind: p.kind,
          group: g,
          pos: new THREE.Vector3(p.x, p.y, p.z),
          active: p.active,
          lastCollectTryMs: 0,
        });
      }
    }

    for (const [id, vis] of this.pickupVisuals.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(vis.group);
        this.pickupVisuals.delete(id);
      }
    }
  }

  private clearBarrelVisuals(): void {
    for (const b of this.barrelVisuals.values()) {
      this.scene.remove(b.group);
      b.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          (obj.material as THREE.Material).dispose();
        }
      });
    }
    this.barrelVisuals.clear();
  }

  private syncBarrelVisuals(barrels: BarrelSnapshot[]): void {
    const seen = new Set<string>();
    for (const b of barrels) {
      seen.add(b.id);
      const existing = this.barrelVisuals.get(b.id);
      if (existing) {
        existing.active = b.active;
        existing.group.visible = b.active;
      } else {
        const g = new THREE.Group();
        g.position.set(b.x, b.y, b.z);

        const bodyMat = new THREE.MeshStandardMaterial({
          color: 0xc81e1e,
          roughness: 0.42,
          metalness: 0.55,
        });
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.06, 14), bodyMat);
        drum.position.y = 0.53;
        drum.castShadow = true;
        drum.receiveShadow = true;
        drum.userData = { barrelId: b.id };
        g.add(drum);

        const stripe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.43, 0.43, 0.16, 14),
          new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
        );
        stripe.position.y = 0.58;
        stripe.userData = { barrelId: b.id };
        g.add(stripe);

        if (!isViceCityMap(this.match.mapId)) {
          const snowCap = new THREE.Mesh(
            new THREE.CylinderGeometry(0.39, 0.41, 0.05, 12),
            new THREE.MeshStandardMaterial({ color: 0xe6f0fb, roughness: 0.92 }),
          );
          snowCap.position.y = 1.08;
          g.add(snowCap);
        }

        g.visible = b.active;
        this.scene.add(g);
        this.barrelVisuals.set(b.id, {
          id: b.id,
          group: g,
          hitMesh: drum,
          pos: new THREE.Vector3(b.x, b.y, b.z),
          active: b.active,
        });
      }
    }
    for (const [id, vis] of this.barrelVisuals.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(vis.group);
        this.barrelVisuals.delete(id);
      }
    }
  }

  private clearVehicleVisuals(): void {
    for (const v of this.vehicleVisuals.values()) {
      this.scene.remove(v.group);
      v.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          (obj.material as THREE.Material).dispose();
        }
      });
    }
    this.vehicleVisuals.clear();
  }

  private syncVehicleVisuals(vehicles: VehicleSnapshot[]): void {
    const vice = isViceCityMap(this.match.mapId);
    const seen = new Set<string>();
    for (const v of vehicles) {
      seen.add(v.id);
      const existing = this.vehicleVisuals.get(v.id);
      if (existing) {
        existing.driverId = v.driverId;
        if (v.driverId !== this.myId) {
          existing.targetPos.set(v.x, v.y, v.z);
          existing.targetYaw = v.yaw;
        }
      } else {
        const g = new THREE.Group();
        g.position.set(v.x, v.y, v.z);
        g.rotation.y = v.yaw;

        const paintMat = new THREE.MeshPhysicalMaterial({
          color: v.color,
          roughness: 0.22,
          metalness: 0.68,
          clearcoat: 0.95,
          clearcoatRoughness: 0.12,
        });
        const darkMat = new THREE.MeshStandardMaterial({
          color: 0x181f2a,
          roughness: 0.78,
          metalness: 0.2,
        });

        if (v.kind === 'snowmobile') {
          const hull = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.48, 2.05), paintMat);
          hull.position.set(0, 0.42, 0);
          hull.castShadow = true;
          g.add(hull);

          const nose = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.34, 0.75), paintMat);
          nose.position.set(0, 0.56, -0.78);
          nose.rotation.x = 0.25;
          g.add(nose);

          const windshield = new THREE.Mesh(
            new THREE.BoxGeometry(0.68, 0.34, 0.06),
            new THREE.MeshStandardMaterial({
              color: 0x93c5fd,
              transparent: true,
              opacity: 0.55,
              roughness: 0.1,
            }),
          );
          windshield.position.set(0, 0.84, -0.52);
          windshield.rotation.x = -0.48;
          g.add(windshield);

          const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.95), darkMat);
          seat.position.set(0, 0.7, 0.32);
          g.add(seat);

          const handleBar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.06, 0.06), darkMat);
          handleBar.position.set(0, 0.92, -0.34);
          g.add(handleBar);

          const track = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.28, 1.35), darkMat);
          track.position.set(0, 0.14, 0.38);
          g.add(track);

          for (const sx of [-0.46, 0.46]) {
            const ski = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 1.15), darkMat);
            ski.position.set(sx, 0.04, -0.82);
            g.add(ski);
          }

          const headlight = new THREE.Mesh(
            new THREE.BoxGeometry(0.42, 0.1, 0.06),
            new THREE.MeshBasicMaterial({ color: 0xfef08a }),
          );
          headlight.position.set(0, 0.58, -1.16);
          g.add(headlight);

          const tail = new THREE.Mesh(
            new THREE.BoxGeometry(0.4, 0.08, 0.05),
            new THREE.MeshBasicMaterial({ color: 0xef4444 }),
          );
          tail.position.set(0, 0.54, 1.03);
          g.add(tail);
        } else {
          // Автомобили (перед строго по -Z, чтобы ехать вперёд по направлению фар!)
          const isSports = v.kind === 'sports';
          const isConvertible = v.kind === 'convertible';

          const rimMat = new THREE.MeshStandardMaterial({
            color: isSports || isConvertible ? 0xe2e8f0 : 0xa2b2c7,
            roughness: 0.2,
            metalness: 0.9,
          });
          const glassMat = new THREE.MeshPhysicalMaterial({
            color: 0x93c5fd,
            roughness: 0.1,
            metalness: 0.12,
            clearcoat: 1.0,
            transparent: true,
            opacity: 0.42,
          });

          const chassisH = isSports ? 0.58 : isConvertible ? 0.62 : 0.72;
          const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.08, chassisH, 4.5), paintMat);
          chassis.position.y = isSports ? 0.58 : 0.68;
          chassis.castShadow = true;
          chassis.receiveShadow = true;
          g.add(chassis);

          if (isConvertible) {
            // Открытый кабриолет с креслами и наклонным лобовым стеклом
            const interior = new THREE.Mesh(
              new THREE.BoxGeometry(1.66, 0.25, 1.85),
              new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.75 }),
            );
            interior.position.set(0, 0.92, 0.25);
            g.add(interior);

            const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.44, 0.08), glassMat);
            windshield.position.set(0, 1.15, -0.78);
            windshield.rotation.x = 0.42;
            g.add(windshield);
          } else {
            const cabinH = v.kind === 'suv' ? 0.68 : isSports ? 0.46 : 0.56;
            const cabinL = v.kind === 'pickup' ? 1.75 : isSports ? 2.15 : 2.35;
            const cabinZ = v.kind === 'pickup' ? -0.45 : 0.2;
            const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.78, cabinH, cabinL), paintMat);
            cabin.position.set(0, (isSports ? 0.86 : 1.04) + cabinH / 2, cabinZ);
            cabin.castShadow = true;
            g.add(cabin);

            const win = new THREE.Mesh(
              new THREE.BoxGeometry(1.81, cabinH * 0.72, cabinL * 0.84),
              glassMat,
            );
            win.position.copy(cabin.position);
            g.add(win);

            if (!vice && !isSports) {
              const snowCapMat = new THREE.MeshStandardMaterial({
                color: 0xe6f0fb,
                roughness: 0.92,
              });
              const roofSnow = new THREE.Mesh(
                new THREE.BoxGeometry(1.64, 0.1, cabinL * 0.9),
                snowCapMat,
              );
              roofSnow.position.set(0, 1.04 + cabinH + 0.05, cabinZ);
              g.add(roofSnow);

              const hoodSnow = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.08, 1.2), snowCapMat);
              hoodSnow.position.set(0, 1.07, -1.48);
              g.add(hoodSnow);
            }
          }

          if (isSports) {
            // Задний спойлер и неоновая подсветка днища
            const wing = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.07, 0.34), darkMat);
            wing.position.set(0, 1.16, 2.02);
            const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.14), darkMat);
            strutL.position.set(-0.62, 1.0, 2.02);
            const strutR = strutL.clone();
            strutR.position.x = 0.62;
            g.add(wing, strutL, strutR);

            const underglow = new THREE.Mesh(
              new THREE.BoxGeometry(1.9, 0.04, 3.8),
              new THREE.MeshBasicMaterial({ color: 0x22d3ee }),
            );
            underglow.position.set(0, 0.22, 0);
            g.add(underglow);
          }

          const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.26, 16);
          wheelGeo.rotateZ(Math.PI / 2);
          const rimGeo = new THREE.CylinderGeometry(0.23, 0.23, 0.28, 12);
          rimGeo.rotateZ(Math.PI / 2);

          const wheelOffsets: Array<[number, number]> = [
            [-0.98, -1.38],
            [0.98, -1.38],
            [-0.98, 1.38],
            [0.98, 1.38],
          ];
          wheelOffsets.forEach(([wx, wz]) => {
            const w = new THREE.Mesh(wheelGeo, darkMat);
            w.position.set(wx, 0.38, wz);
            w.castShadow = true;
            g.add(w);
            const r = new THREE.Mesh(rimGeo, rimMat);
            r.position.set(wx, 0.38, wz);
            g.add(r);
          });

          const headMat = new THREE.MeshBasicMaterial({ color: isSports ? 0x67e8f9 : 0xfff0c2 });
          const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2b55 });
          const lightGeo = new THREE.BoxGeometry(0.38, 0.16, 0.08);
          [-0.68, 0.68].forEach((lx) => {
            const hl = new THREE.Mesh(lightGeo, headMat);
            hl.position.set(lx, 0.72, -2.26);
            g.add(hl);
            const tl = new THREE.Mesh(lightGeo, tailMat);
            tl.position.set(lx, 0.74, 2.26);
            g.add(tl);
          });
        }

        // Контактная тень под транспортом для чёткого заземления
        const shadowW = v.kind === 'snowmobile' ? 1.35 : 2.75;
        const shadowD = v.kind === 'snowmobile' ? 2.55 : 5.2;
        const vehShadowGeo = new THREE.PlaneGeometry(shadowW, shadowD);
        vehShadowGeo.rotateX(-Math.PI / 2);
        const vehShadowMat = new THREE.MeshBasicMaterial({
          map: this.world.contactShadowTexture,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const vehShadow = new THREE.Mesh(vehShadowGeo, vehShadowMat);
        vehShadow.position.y = 0.03;
        g.add(vehShadow);

        this.scene.add(g);
        this.vehicleVisuals.set(v.id, {
          id: v.id,
          kind: v.kind,
          group: g,
          targetPos: new THREE.Vector3(v.x, v.y, v.z),
          targetYaw: v.yaw,
          driverId: v.driverId,
        });
      }
    }
    for (const [id, vis] of this.vehicleVisuals.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(vis.group);
        this.vehicleVisuals.delete(id);
      }
    }
  }

  private showNotice(text: string): void {
    this.notice = text;
    this.noticeTimer = 3.0;
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
  };

  private handlePointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    this.player.setPointerLocked(locked);
    this.emitHud();
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
  };

  public requestPointerLock(): void {
    this.audio.init();
    this.renderer.domElement.requestPointerLock?.();
  }

  public updateProfile(name: string, appearance: CharacterAppearance): void {
    this.myName = name;
    this.myAppearance = { ...DEFAULT_APPEARANCE, ...appearance };
    this.player.setAppearance(this.myAppearance);
    this.net.join(
      name,
      this.myAppearance.jacketColor,
      this.myAppearance.hatStyle,
      this.myAppearance,
    );
  }

  public triggerEmote(emoteId: EmoteId): void {
    this.audio.init();
    this.player.startEmote(emoteId);
    this.emitHud();
  }

  public stopEmote(): void {
    this.player.stopEmote();
    this.emitHud();
  }

  public switchMap(mapId: MapId): void {
    this.net.sendSwitchMap(mapId);
  }

  public switchMode(mode: MatchMode): void {
    this.net.sendSwitchMode(mode);
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.world.setGraphicsQuality(quality, this.isSoftwareGl, this.renderer);
  }

  public setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
    if (this.bloomPass) {
      this.bloomPass.enabled = enabled;
    }
  }

  public setSunGlareEnabled(enabled: boolean): void {
    this.world.setSunGlareEnabled(enabled);
  }

  public setSensitivity(val: number): void {
    this.player.setMouseSensitivity(val);
  }

  public setMasterVolume(vol: number): void {
    this.audio.setMasterVolume(vol);
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public toggleBots(enabled: boolean): void {
    this.net.sendToggleBots(enabled);
  }

  public buyItem(
    itemType: 'weapon' | 'attachment' | 'throwable' | 'bandage' | 'armor',
    itemId: string,
  ): void {
    this.audio.init();
    this.audio.playPurchase();
    this.net.sendBuyItem(itemType, itemId);
  }

  public equipWeapon(weaponId: WeaponId): void {
    if (!this.economy.ownedWeapons.includes(weaponId)) return;
    this.player.equipOwnedWeapon(weaponId);
    this.showNotice(`Экипировано: ${WEAPONS[weaponId].name}`);
    this.emitHud();
  }

  public toggleAttachment(attId: AttachmentId): void {
    if (!this.economy.ownedAttachments.includes(attId)) return;
    const current = new Set(this.player.activeAttachments);
    if (current.has(attId)) current.delete(attId);
    else current.add(attId);
    this.player.setAttachments(Array.from(current));
    this.emitHud();
  }

  public useBandage(): void {
    if (this.economy.bandages <= 0) {
      this.showNotice('Нет бинтов — купите в Арсенале [B]');
      return;
    }
    if (this.player.hp >= this.player.maxHp && !this.player.bleeding) {
      this.showNotice('Здоровье уже полное');
      return;
    }
    this.net.sendUseBandage();
  }

  private throwLocalGrenade(
    kind: ThrowableId,
    origin: [number, number, number],
    vel: [number, number, number],
  ): void {
    if (kind === 'frag' && this.economy.fragCount <= 0) {
      this.showNotice('Гранаты закончились · Купите в Арсенале [B]');
      return;
    }
    if (kind === 'snowball_rock' && this.economy.snowballCount <= 0) {
      this.showNotice('Снежки закончились · Купите в Арсенале [B]');
      return;
    }
    if (kind === 'smoke' && this.economy.smokeCount <= 0) {
      this.showNotice('Дымовые шашки закончились · Купите в Арсенале [B]');
      return;
    }
    if (kind === 'molotov' && this.economy.molotovCount <= 0) {
      this.showNotice('Молотов закончился · Купите в Арсенале [B]');
      return;
    }
    this.audio.playMeleeSwing();
    this.spawnGrenadeProjectile(kind, origin, vel, true);
    this.net.sendThrowGrenade(kind, origin, vel);
  }

  private spawnGrenadeProjectile(
    kind: ThrowableId,
    origin: [number, number, number],
    vel: [number, number, number],
    isLocal: boolean,
  ): void {
    const geo =
      kind === 'smoke'
        ? new THREE.CylinderGeometry(0.055, 0.055, 0.16, 8)
        : kind === 'molotov'
          ? new THREE.CylinderGeometry(0.045, 0.055, 0.2, 8)
          : new THREE.SphereGeometry(kind === 'frag' ? 0.085 : 0.095, 8, 8);
    const mat = new THREE.MeshStandardMaterial({
      color:
        kind === 'frag'
          ? 0x2f4b3c
          : kind === 'smoke'
            ? 0x64748b
            : kind === 'molotov'
              ? 0xf97316
              : 0xdde9f8,
      emissive: kind === 'molotov' ? 0xea580c : kind === 'frag' ? 0xef4444 : 0x38bdf8,
      emissiveIntensity: kind === 'molotov' ? 0.95 : 0.45,
      roughness: kind === 'frag' || kind === 'smoke' ? 0.55 : 0.85,
      metalness: kind === 'frag' ? 0.45 : 0.1,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(origin[0], origin[1], origin[2]);
    this.scene.add(mesh);

    this.activeGrenades.push({
      mesh,
      vel: new THREE.Vector3(vel[0], vel[1], vel[2]),
      kind,
      fuse: kind === 'frag' ? 1.55 : kind === 'smoke' ? 1.35 : 3.0,
      isLocal,
      trailAccum: 0,
    });
  }

  private updateGrenadeTrajectoryPreview(): void {
    const preview = this.player.getGrenadeTrajectoryPreview();
    if (!preview.active || preview.points.length < 2) {
      this.trajectoryLine.visible = false;
      this.trajectoryRing.visible = false;
      this.trajectoryDot.visible = false;
      return;
    }

    const colorHex =
      preview.kind === 'molotov'
        ? 0xf97316
        : preview.kind === 'smoke'
          ? 0x94a3b8
          : preview.kind === 'frag'
            ? 0xf43f5e
            : 0x38bdf8;
    (this.trajectoryLine.material as THREE.LineBasicMaterial).color.setHex(colorHex);
    (this.trajectoryRing.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    (this.trajectoryDot.material as THREE.MeshBasicMaterial).color.setHex(colorHex);

    const posAttr = this.trajectoryLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    const count = Math.min(preview.points.length, posAttr.count);
    const lastPt = preview.points[count - 1];
    for (let i = 0; i < posAttr.count; i++) {
      const pt = i < count ? preview.points[i] : lastPt;
      posAttr.setXYZ(i, pt.x, pt.y, pt.z);
    }
    posAttr.needsUpdate = true;
    this.trajectoryLine.visible = true;

    const targetPt = preview.impact ?? lastPt;
    this.trajectoryRing.position.set(targetPt.x, targetPt.y + 0.04, targetPt.z);
    const pulse = 1 + Math.sin(this.elapsed * 9) * 0.14;
    this.trajectoryRing.scale.set(pulse, 1, pulse);
    this.trajectoryRing.visible = true;

    this.trajectoryDot.position.copy(targetPt);
    this.trajectoryDot.visible = true;
  }

  private spawnExplosionVisuals(kind: ThrowableId, pos: THREE.Vector3, scale = 1): void {
    this.audio.playExplosion(kind);

    if (kind === 'smoke') {
      const meshes: HazardCloud['meshes'] = [];
      for (let i = 0; i < 14; i++) {
        const r = 1.0 + Math.random() * 1.1;
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(r, 10, 8),
          new THREE.MeshBasicMaterial({
            color: i % 2 === 0 ? 0x94a3b8 : 0xcbd5e1,
            transparent: true,
            opacity: 0.58,
            depthWrite: false,
          }),
        );
        const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.4;
        const rad = Math.random() * 3.2;
        const baseOffset = new THREE.Vector3(
          Math.cos(angle) * rad,
          0.7 + Math.random() * 1.8,
          Math.sin(angle) * rad,
        );
        m.position.copy(pos).add(baseOffset);
        this.scene.add(m);
        meshes.push({ mesh: m, baseOffset, phase: Math.random() * Math.PI * 2 });
      }
      this.hazardClouds.push({
        kind: 'smoke',
        meshes,
        origin: pos.clone(),
        life: 11,
        maxLife: 11,
      });
      return;
    }

    if (kind === 'molotov') {
      const meshes: HazardCloud['meshes'] = [];
      for (let i = 0; i < 14; i++) {
        const m = new THREE.Mesh(
          new THREE.ConeGeometry(0.45 + Math.random() * 0.35, 1.0 + Math.random() * 0.7, 6),
          new THREE.MeshBasicMaterial({
            color: i % 3 === 0 ? 0xfef08a : i % 2 === 0 ? 0xf97316 : 0xef4444,
            transparent: true,
            opacity: 0.78,
            depthWrite: false,
          }),
        );
        const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.35;
        const rad = Math.random() * 3.5;
        const baseOffset = new THREE.Vector3(
          Math.cos(angle) * rad,
          0.45,
          Math.sin(angle) * rad,
        );
        m.position.copy(pos).add(baseOffset);
        this.scene.add(m);
        meshes.push({ mesh: m, baseOffset, phase: Math.random() * Math.PI * 2 });
      }
      this.hazardClouds.push({
        kind: 'molotov',
        meshes,
        origin: pos.clone(),
        life: 7.5,
        maxLife: 7.5,
      });
    }

    const isFrag = kind === 'frag';
    const isMolotov = kind === 'molotov';
    const sphereGeo = new THREE.SphereGeometry((isFrag ? 0.8 : 0.45) * scale, 12, 10);
    const sphereMat = new THREE.MeshBasicMaterial({
      color: isFrag || isMolotov ? 0xff8a2b : 0xd9ecff,
      transparent: true,
      opacity: 0.78,
    });
    const shock = new THREE.Mesh(sphereGeo, sphereMat);
    shock.position.copy(pos);
    this.scene.add(shock);
    this.shockwaves.push({
      mesh: shock,
      life: isFrag ? 0.48 : 0.28,
      maxLife: isFrag ? 0.48 : 0.28,
    });

    const count = isFrag ? 14 : 8;
    for (let i = 0; i < count; i++) {
      const puffGeo = new THREE.SphereGeometry((isFrag ? 0.14 : 0.08) * scale, 6, 6);
      const puffMat = new THREE.MeshBasicMaterial({
        color: (isFrag || isMolotov) && i % 2 === 0 ? 0xffa94d : 0xeaf4ff,
        transparent: true,
        opacity: 0.92,
      });
      const mesh = new THREE.Mesh(puffGeo, puffMat);
      mesh.position.copy(pos);
      this.scene.add(mesh);
      this.impactPuffs.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 9 * scale,
          (2.2 + Math.random() * 6) * scale,
          (Math.random() - 0.5) * 9 * scale,
        ),
        life: 0.55,
      });
    }
  }

  private upsertRemoteAvatar(p: PlayerStateSnapshot): void {
    let av = this.remoteAvatars.get(p.id);
    if (!av) {
      const rig = new CharacterRig(
        p.jacketColor,
        p.id,
        p.name,
        p.hatStyle ?? 'beanie',
        p.appearance,
      );
      rig.root.position.set(p.x, p.y, p.z);
      rig.setWeapon(p.weaponId ?? 'ak_winter', p.attachments ?? []);
      rig.setTeamAccent(p.team ?? 'ffa');
      for (const hb of rig.getHitboxes()) {
        hb.userData.team = p.team ?? 'ffa';
      }
      this.scene.add(rig.root);

      const laserGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const laserMat = new THREE.LineBasicMaterial({
        color: 0xff2b3d,
        transparent: true,
        opacity: 0.72,
      });
      const laserLine = new THREE.Line(laserGeo, laserMat);
      laserLine.visible = false;
      this.scene.add(laserLine);

      av = {
        id: p.id,
        name: p.name,
        isBot: Boolean(p.isBot),
        team: p.team ?? 'ffa',
        streak: p.streak ?? 0,
        rig,
        targetPos: new THREE.Vector3(p.x, p.y, p.z),
        targetYaw: p.yaw,
        targetPitch: p.pitch,
        pose: p.pose,
        speed: Math.hypot(p.vx, p.vz),
        isAiming: p.isAiming,
        peekOffset: p.peekOffset ?? 0,
        emoteId: p.emoteId ?? null,
        emoteTime: 0,
        isDead: Boolean(p.isDead),
        weaponId: p.weaponId ?? 'ak_winter',
        attachments: p.attachments ?? [],
        fights: p.fights ?? 0,
        kills: p.kills ?? 0,
        deaths: p.deaths ?? 0,
        rollTimer: 0,
        laserLine,
      };
      this.remoteAvatars.set(p.id, av);
    } else {
      av.name = p.name;
      av.isBot = Boolean(p.isBot);
      av.team = p.team ?? 'ffa';
      av.streak = p.streak ?? 0;
      av.targetPos.set(p.x, p.y, p.z);
      av.targetYaw = p.yaw;
      av.targetPitch = p.pitch;
      if (p.pose === 'roll' && av.pose !== 'roll') {
        av.rollTimer = 0.48;
      }
      av.pose = p.pose;
      av.speed = Math.hypot(p.vx, p.vz);
      av.isAiming = p.isAiming;
      av.peekOffset = p.peekOffset ?? 0;
      if ((p.emoteId ?? null) !== av.emoteId) {
        av.emoteId = p.emoteId ?? null;
        av.emoteTime = 0;
      }
      av.isDead = Boolean(p.isDead);
      av.weaponId = p.weaponId ?? 'ak_winter';
      av.attachments = p.attachments ?? [];
      av.fights = p.fights ?? 0;
      av.kills = p.kills ?? 0;
      av.deaths = p.deaths ?? 0;
      if (p.appearance) {
        av.rig.applyAppearance(p.appearance);
      } else {
        av.rig.setJacketColor(p.jacketColor);
        av.rig.setHatStyle(p.hatStyle ?? 'beanie');
      }
      av.rig.setWeapon(av.weaponId, av.attachments);
      av.rig.setTeamAccent(av.team);
      for (const hb of av.rig.getHitboxes()) {
        hb.userData.team = av.team;
      }
    }
  }

  private removeRemoteAvatar(id: string): void {
    const av = this.remoteAvatars.get(id);
    if (!av) return;
    this.scene.remove(av.rig.root);
    this.scene.remove(av.laserLine);
    av.laserLine.geometry.dispose();
    (av.laserLine.material as THREE.Material).dispose();
    this.remoteAvatars.delete(id);
  }

  private pushKillFeed(entry: KillFeedEntry): void {
    this.killFeed.unshift(entry);
    if (this.killFeed.length > 4) this.killFeed.pop();
  }

  private handleLocalShot = (shot: ShotResult): void => {
    const spec = WEAPONS[shot.weaponId];
    const start = new THREE.Vector3(shot.origin[0], shot.origin[1], shot.origin[2]);

    if (!shot.isMelee) {
      const dirs = shot.pelletDirs.length > 0 ? shot.pelletDirs : [shot.dir];
      dirs.forEach((d, idx) => {
        const end =
          idx < shot.hitPoints.length && dirs.length === 1
            ? shot.hitPoints[0].clone()
            : start.clone().add(new THREE.Vector3(d[0], d[1], d[2]).multiplyScalar(75));
        this.spawnTracer(start, end, shot.lastBullet, spec.category === 'heavy');
      });
      this.spawnShellCasing(shot.ejectionOrigin);
      this.net.sendShoot(shot.weaponId, shot.suppressed, shot.origin, shot.dir, shot.lastBullet);
    }

    for (const pt of shot.hitPoints) {
      this.spawnImpactSnow(pt, shot.hitRemoteTargets.length > 0);
    }

    for (const hit of shot.hitRemoteTargets) {
      if (shot.isMelee) {
        this.net.sendMeleeHit(hit.playerId, hit.zone);
      } else {
        this.net.sendHitReport(hit.playerId, shot.weaponId, hit.zone, shot.lastBullet, hit.pellets);
      }
    }

    for (const bh of shot.barrelHits) {
      this.net.sendBarrelHit(bh.barrelId, bh.damage);
    }

    for (const th of shot.targetHits) {
      const zoneLabel =
        th.zone === 'head' ? 'Голова' : th.zone === 'limb' ? 'Конечность' : 'Тело';
      if (th.destroyed) {
        this.net.sendTargetDestroyed(th.zone === 'head');
        this.pushKillFeed({
          id: `${Date.now()}_${Math.random()}`,
          attacker: this.myName,
          victim: `Мишень сбита! (+${th.zone === 'head' ? 40 : 25} ф.)`,
          weapon: spec.shortName,
          headshot: th.zone === 'head',
          damage: th.damage,
          timestamp: Date.now(),
        });
      } else {
        this.pushKillFeed({
          id: `${Date.now()}_${Math.random()}`,
          attacker: this.myName,
          victim: `Мишень · ${zoneLabel} (-${th.damage})`,
          weapon: spec.shortName,
          headshot: th.zone === 'head',
          damage: th.damage,
          timestamp: Date.now(),
        });
      }
    }
  };

  private spawnTracer(
    start: THREE.Vector3,
    end: THREE.Vector3,
    isLastBullet = false,
    isHeavy = false,
  ): void {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({
      color: isLastBullet ? 0x67e8f9 : isHeavy ? 0xff6b4a : 0xffd384,
      transparent: true,
      opacity: isLastBullet || isHeavy ? 0.98 : 0.85,
    });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: isHeavy ? 0.28 : isLastBullet ? 0.16 : 0.09 });
  }

  private spawnShellCasing(origin: THREE.Vector3): void {
    if (this.shellCasings.length > 24) {
      const oldest = this.shellCasings.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }
    const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
    mesh.position.copy(origin);
    this.scene.add(mesh);

    const rightX = Math.cos(this.player.yaw);
    const rightZ = -Math.sin(this.player.yaw);
    this.shellCasings.push({
      mesh,
      vel: new THREE.Vector3(
        rightX * (1.8 + Math.random() * 0.9) + (Math.random() - 0.5) * 0.4,
        1.6 + Math.random() * 0.8,
        rightZ * (1.8 + Math.random() * 0.9) + (Math.random() - 0.5) * 0.4,
      ),
      rotVel: new THREE.Vector3(12 + Math.random() * 14, 9 + Math.random() * 10, 8),
      life: 2.2,
      settled: false,
    });
  }

  private spawnImpactSnow(point: THREE.Vector3, isBlood: boolean): void {
    const vice = isViceCityMap(this.match.mapId);
    for (let i = 0; i < 4; i++) {
      const geo = new THREE.SphereGeometry(isBlood ? 0.048 : 0.055, 5, 5);
      const mat = new THREE.MeshBasicMaterial({
        color: isBlood ? 0xb91c1c : vice ? 0xf5deb3 : 0xebf4ff,
        transparent: true,
        opacity: 0.9,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(point);
      this.scene.add(mesh);
      this.impactPuffs.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 3.2,
          1.3 + Math.random() * 2.4,
          (Math.random() - 0.5) * 3.2,
        ),
        life: isBlood ? 0.45 : 0.32,
      });
    }
  }

  private updateGrenades(dt: number): void {
    for (let i = this.activeGrenades.length - 1; i >= 0; i--) {
      const g = this.activeGrenades[i];
      g.fuse -= dt;
      g.vel.y -= 18.5 * dt;
      g.mesh.position.addScaledVector(g.vel, dt);
      g.mesh.rotation.x += dt * 7;
      g.mesh.rotation.z += dt * 5;

      // Светящийся след гранаты в воздухе
      g.trailAccum += dt;
      if (g.trailAccum >= 0.03) {
        g.trailAccum = 0;
        const trailGeo = new THREE.SphereGeometry(0.045, 5, 5);
        const trailMat = new THREE.MeshBasicMaterial({
          color: g.kind === 'molotov' ? 0xf97316 : g.kind === 'frag' ? 0xf43f5e : 0x38bdf8,
          transparent: true,
          opacity: 0.78,
        });
        const tMesh = new THREE.Mesh(trailGeo, trailMat);
        tMesh.position.copy(g.mesh.position);
        this.scene.add(tMesh);
        this.impactPuffs.push({
          mesh: tMesh,
          vel: new THREE.Vector3(0, 0.4, 0),
          life: 0.25,
        });
      }

      const gy = this.world.getGroundHeightAt(g.mesh.position.x, g.mesh.position.z) + 0.09;
      let hitGround = false;
      if (g.mesh.position.y <= gy) {
        g.mesh.position.y = gy;
        hitGround = true;
        if (g.kind === 'frag' || g.kind === 'smoke') {
          g.vel.y = Math.abs(g.vel.y) * 0.42;
          g.vel.x *= 0.65;
          g.vel.z *= 0.65;
        }
      }

      const shouldExplode =
        g.fuse <= 0 || ((g.kind === 'snowball_rock' || g.kind === 'molotov') && hitGround);

      if (shouldExplode) {
        const pos = g.mesh.position.clone();
        this.scene.remove(g.mesh);
        g.mesh.geometry.dispose();
        (g.mesh.material as THREE.Material).dispose();
        this.activeGrenades.splice(i, 1);

        if (g.isLocal) {
          this.spawnExplosionVisuals(g.kind, pos);
          this.net.sendExplodeGrenade(g.kind, pos.x, pos.y, pos.z);
          if (g.kind !== 'smoke') {
            const radius = g.kind === 'frag' ? 6.5 : g.kind === 'molotov' ? 4.2 : 3.2;
            const maxDmg = g.kind === 'frag' ? 110 : g.kind === 'molotov' ? 36 : 55;
            for (const t of this.world.targets) {
              if (t.knockdownTimer > 0) continue;
              const d = t.group.position.distanceTo(pos);
              if (d <= radius) {
                const dmg = Math.round(maxDmg * (1 - (d / radius) * 0.55));
                const res = this.world.triggerTargetHit(t.id, 'body', dmg);
                if (res.destroyed) {
                  this.net.sendTargetDestroyed(false);
                }
              }
            }
          }
        }
      }
    }

    for (let i = this.hazardClouds.length - 1; i >= 0; i--) {
      const hz = this.hazardClouds[i];
      hz.life -= dt;
      if (hz.life <= 0) {
        for (const item of hz.meshes) {
          this.scene.remove(item.mesh);
          item.mesh.geometry.dispose();
          (item.mesh.material as THREE.Material).dispose();
        }
        this.hazardClouds.splice(i, 1);
      } else {
        const fade = Math.min(1, hz.life / 1.8);
        for (const item of hz.meshes) {
          if (hz.kind === 'smoke') {
            item.mesh.position.x =
              hz.origin.x + item.baseOffset.x + Math.sin(this.elapsed * 0.8 + item.phase) * 0.35;
            item.mesh.position.y =
              hz.origin.y + item.baseOffset.y + Math.sin(this.elapsed * 0.6 + item.phase) * 0.16;
            (item.mesh.material as THREE.MeshBasicMaterial).opacity = 0.52 * fade;
          } else {
            const flicker = 0.78 + Math.sin(this.elapsed * 16 + item.phase) * 0.25;
            item.mesh.scale.set(1, flicker, 1);
            (item.mesh.material as THREE.MeshBasicMaterial).opacity = 0.75 * fade;
          }
        }
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
      } else {
        const progress = 1 - s.life / s.maxLife;
        const scale = 1 + progress * 5.2;
        s.mesh.scale.set(scale, scale, scale);
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.65;
      }
    }
  }

  private updateLasers(): void {
    const localLaser = this.player.getLaserRay();
    if (localLaser && localLaser.active && !this.deathState.isDead) {
      this.laserRaycaster.set(localLaser.origin, localLaser.dir);
      this.laserRaycaster.near = 0.2;
      this.laserRaycaster.far = 95;
      const hits = this.laserRaycaster.intersectObjects(this.world.shootableWorldMeshes, false);
      const dist = hits.length > 0 ? hits[0].distance : 95;
      const end = localLaser.origin.clone().addScaledVector(localLaser.dir, dist);
      const posAttr = this.localLaserLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      posAttr.setXYZ(0, localLaser.origin.x, localLaser.origin.y, localLaser.origin.z);
      posAttr.setXYZ(1, end.x, end.y, end.z);
      posAttr.needsUpdate = true;
      this.localLaserLine.visible = true;
    } else {
      this.localLaserLine.visible = false;
    }

    for (const av of this.remoteAvatars.values()) {
      const spec = WEAPONS[av.weaponId] ?? WEAPONS.ak_winter;
      const show = !av.isDead && (av.attachments.includes('laser') || (spec.telegraphLaser && av.isAiming));
      if (show) {
        const origin = new THREE.Vector3();
        av.rig.laserOrigin.getWorldPosition(origin);
        const dir = new THREE.Vector3(
          -Math.sin(av.targetYaw) * Math.cos(av.targetPitch),
          Math.sin(av.targetPitch),
          -Math.cos(av.targetYaw) * Math.cos(av.targetPitch),
        ).normalize();
        const end = origin.clone().addScaledVector(dir, 55);
        const posAttr = av.laserLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        posAttr.setXYZ(0, origin.x, origin.y, origin.z);
        posAttr.setXYZ(1, end.x, end.y, end.z);
        posAttr.needsUpdate = true;
        av.laserLine.visible = true;
      } else {
        av.laserLine.visible = false;
      }
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    if (this.noticeTimer > 0) {
      this.noticeTimer -= dt;
      if (this.noticeTimer <= 0) this.notice = null;
    }

    if (this.deathState.isDead && this.deathState.respawnLeftSec > 0) {
      this.deathState.respawnLeftSec = Math.max(0, this.deathState.respawnLeftSec - dt);
    }

    const remoteHitboxes: THREE.Object3D[] = [];
    for (const av of this.remoteAvatars.values()) {
      if (!av.isDead) {
        remoteHitboxes.push(...av.rig.getHitboxes());
      }
    }
    const barrelHitboxes: THREE.Object3D[] = [];
    for (const b of this.barrelVisuals.values()) {
      if (b.active) barrelHitboxes.push(b.hitMesh);
    }

    this.player.update(dt, this.elapsed, remoteHitboxes, barrelHitboxes, this.handleLocalShot);
    this.world.update(dt, this.elapsed, this.player.position.x, this.player.position.z, this.camera);
    this.updateGrenades(dt);
    this.updateGrenadeTrajectoryPreview();

    const cable = this.player.getGrappleCable();
    if (cable) {
      const posAttr = this.grappleLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      posAttr.setXYZ(0, cable.origin.x, cable.origin.y, cable.origin.z);
      posAttr.setXYZ(1, cable.target.x, cable.target.y, cable.target.z);
      posAttr.needsUpdate = true;
      this.grappleLine.visible = true;
    } else {
      this.grappleLine.visible = false;
    }

    const px = this.player.position.x;
    const py = this.player.position.y + 0.9;
    const pz = this.player.position.z;
    const nowMs = Date.now();
    for (const vis of this.pickupVisuals.values()) {
      if (!vis.active) continue;
      vis.group.rotation.y += dt * 1.65;
      vis.group.position.y = vis.pos.y + Math.sin(this.elapsed * 2.8) * 0.12;
      const dist = Math.hypot(px - vis.pos.x, py - vis.pos.y, pz - vis.pos.z);
      if (!this.deathState.isDead && dist <= 1.8 && nowMs - vis.lastCollectTryMs > 500) {
        vis.lastCollectTryMs = nowMs;
        this.net.sendCollectPickup(vis.id);
      }
    }

    const localVeh = this.player.getVehicleUpdate();
    let nearestKind: VehicleKind | null = null;
    let nearestDist = 5.2;
    for (const vis of this.vehicleVisuals.values()) {
      if (localVeh && localVeh.vehicleId === vis.id) {
        vis.group.position.set(localVeh.x, localVeh.y, localVeh.z);
        vis.group.rotation.y = localVeh.yaw;
      } else {
        vis.group.position.x = THREE.MathUtils.damp(vis.group.position.x, vis.targetPos.x, 12, dt);
        vis.group.position.y = THREE.MathUtils.damp(vis.group.position.y, vis.targetPos.y, 12, dt);
        vis.group.position.z = THREE.MathUtils.damp(vis.group.position.z, vis.targetPos.z, 12, dt);
        let diff = vis.targetYaw - vis.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        vis.group.rotation.y += diff * Math.min(1, dt * 12);
        if (!vis.driverId) {
          const d = Math.hypot(px - vis.group.position.x, pz - vis.group.position.z);
          if (d < nearestDist) {
            nearestDist = d;
            nearestKind = vis.kind;
          }
        }
      }
    }
    this.canEnterVehicle = !this.deathState.isDead && !localVeh && nearestKind !== null;
    this.canEnterVehicleKind = !this.deathState.isDead && !localVeh ? nearestKind : null;

    for (const av of this.remoteAvatars.values()) {
      av.rig.root.position.x = THREE.MathUtils.damp(av.rig.root.position.x, av.targetPos.x, 14, dt);
      av.rig.root.position.y = THREE.MathUtils.damp(av.rig.root.position.y, av.targetPos.y, 14, dt);
      av.rig.root.position.z = THREE.MathUtils.damp(av.rig.root.position.z, av.targetPos.z, 14, dt);

      let diff = av.targetYaw - av.rig.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      av.rig.root.rotation.y += diff * Math.min(1, dt * 14);

      if (av.rollTimer > 0) av.rollTimer = Math.max(0, av.rollTimer - dt);
      if (av.emoteId) av.emoteTime += dt;
      const rollProgress = av.rollTimer > 0 ? 1 - av.rollTimer / 0.48 : 0;
      av.rig.updateAnimation(
        dt,
        av.pose,
        Math.min(1, av.speed / 8.8),
        av.targetPitch,
        av.isAiming,
        rollProgress,
        av.peekOffset,
        av.emoteId,
        av.emoteTime,
        av.isDead,
      );
    }

    this.updateLasers();

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (tr.line.material as THREE.LineBasicMaterial).opacity = tr.life / 0.14;
      }
    }

    for (let i = this.shellCasings.length - 1; i >= 0; i--) {
      const s = this.shellCasings[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.shellCasings.splice(i, 1);
      } else if (!s.settled) {
        s.vel.y -= 16 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.rotation.x += s.rotVel.x * dt;
        s.mesh.rotation.y += s.rotVel.y * dt;
        const gy = this.world.getGroundHeightAt(s.mesh.position.x, s.mesh.position.z) + 0.02;
        if (s.mesh.position.y <= gy) {
          s.mesh.position.y = gy;
          s.settled = true;
        }
      }
    }

    for (let i = this.impactPuffs.length - 1; i >= 0; i--) {
      const puff = this.impactPuffs[i];
      puff.life -= dt;
      if (puff.life <= 0) {
        this.scene.remove(puff.mesh);
        puff.mesh.geometry.dispose();
        (puff.mesh.material as THREE.Material).dispose();
        this.impactPuffs.splice(i, 1);
      } else {
        puff.vel.y -= 9.8 * dt;
        puff.mesh.position.addScaledVector(puff.vel, dt);
        (puff.mesh.material as THREE.MeshBasicMaterial).opacity = puff.life * 2.4;
      }
    }

    this.netSendAccum += dt;
    if (this.netSendAccum >= 0.05) {
      this.netSendAccum = 0;
      this.net.sendUpdate({
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        pose: this.player.pose,
        vx: this.player.velocity.x,
        vy: this.player.velocity.y,
        vz: this.player.velocity.z,
        isAiming: this.player.isAiming,
        inCover: this.player.inCover,
        peekOffset: this.player.peekOffset,
        emoteId: this.player.activeEmote,
        weaponId: this.player.activeWeaponId,
        attachments: this.player.activeAttachments,
      });
      if (localVeh && !this.deathState.isDead) {
        this.net.sendVehicleUpdate(
          localVeh.vehicleId,
          localVeh.x,
          localVeh.y,
          localVeh.z,
          localVeh.yaw,
        );
      }
    }

    this.fpsFrames++;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    this.hudSendAccum += dt;
    if (this.hudSendAccum >= 0.065) {
      this.hudSendAccum = 0;
      this.emitHud();
    }

    if (!this.contextLost) {
      if (this.composer && !this.isSoftwareGl) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private buildScoreboard(): ScoreboardRow[] {
    const rows: ScoreboardRow[] = [
      {
        id: this.myId ?? 'local',
        name: this.myName,
        team: this.myTeam,
        kills: this.myKills,
        deaths: this.myDeaths,
        streak: this.myStreak,
        fights: this.economy.fights,
        weaponName: this.player.activeSpec.shortName,
        isLocal: true,
      },
    ];
    for (const av of this.remoteAvatars.values()) {
      rows.push({
        id: av.id,
        name: av.name,
        team: av.team,
        kills: av.kills,
        deaths: av.deaths,
        streak: av.streak,
        fights: av.fights,
        weaponName: (WEAPONS[av.weaponId] ?? WEAPONS.ak_winter).shortName,
        isLocal: false,
        isBot: av.isBot,
      });
    }
    return rows.sort((a, b) => b.kills - a.kills || b.fights - a.fights);
  }

  private emitHud(): void {
    let humanCount = 1;
    for (const av of this.remoteAvatars.values()) {
      if (!av.isBot) humanCount++;
    }
    this.onHudUpdate({
      player: this.player.getHudState(),
      economy: { ...this.economy },
      match: { ...this.match },
      myTeam: this.myTeam,
      myStreak: this.myStreak,
      canEnterVehicle: this.canEnterVehicle,
      canEnterVehicleKind: this.canEnterVehicleKind,
      connected: this.connected,
      playersOnline: humanCount,
      isPointerLocked: document.pointerLockElement === this.renderer.domElement,
      fps: this.currentFps,
      killFeed: [...this.killFeed],
      scoreboard: this.buildScoreboard(),
      showScoreboard: this.showScoreboard,
      notice: this.notice,
      death: { ...this.deathState },
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.net.dispose();
    this.player.dispose();
    this.world.dispose();

    this.clearPickupVisuals();
    this.clearBarrelVisuals();
    this.clearVehicleVisuals();
    for (const hz of this.hazardClouds) {
      for (const item of hz.meshes) {
        this.scene.remove(item.mesh);
        item.mesh.geometry.dispose();
        (item.mesh.material as THREE.Material).dispose();
      }
    }
    this.scene.remove(this.localLaserLine);
    this.localLaserLine.geometry.dispose();
    (this.localLaserLine.material as THREE.Material).dispose();
    this.scene.remove(this.grappleLine);
    this.grappleLine.geometry.dispose();
    (this.grappleLine.material as THREE.Material).dispose();
    this.scene.remove(this.trajectoryLine, this.trajectoryRing, this.trajectoryDot);
    this.trajectoryLine.geometry.dispose();
    (this.trajectoryLine.material as THREE.Material).dispose();
    this.trajectoryRing.geometry.dispose();
    (this.trajectoryRing.material as THREE.Material).dispose();
    this.trajectoryDot.geometry.dispose();
    (this.trajectoryDot.material as THREE.Material).dispose();

    for (const av of this.remoteAvatars.values()) {
      this.scene.remove(av.laserLine);
      av.laserLine.geometry.dispose();
      (av.laserLine.material as THREE.Material).dispose();
    }
    for (const tr of this.tracers) {
      tr.line.geometry.dispose();
      (tr.line.material as THREE.Material).dispose();
    }
    for (const p of this.impactPuffs) {
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    }
    for (const s of this.shellCasings) {
      this.scene.remove(s.mesh);
    }
    for (const g of this.activeGrenades) {
      this.scene.remove(g.mesh);
      g.mesh.geometry.dispose();
      (g.mesh.material as THREE.Material).dispose();
    }
    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
      sw.mesh.geometry.dispose();
      (sw.mesh.material as THREE.Material).dispose();
    }
    this.shellGeo.dispose();
    this.shellMat.dispose();
    this.composer?.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
