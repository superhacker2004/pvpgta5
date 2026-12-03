import * as THREE from 'three';
import { type GraphicsQuality, isViceCityMap, type MapId, type SurfaceType } from '../../shared/protocol.ts';
import { createWinterTextures, type ProceduralTexturePack } from './textures.ts';

export interface WorldBoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  isRamp?: boolean;
  rampAxis?: 'z' | 'x';
  rampMinY?: number;
  rampMaxY?: number;
}

export interface LadderVolume {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface TargetDummy {
  id: string;
  group: THREE.Group;
  headMesh: THREE.Mesh;
  bodyMesh: THREE.Mesh;
  limbMeshes: THREE.Mesh[];
  hp: number;
  maxHp: number;
  knockdownTimer: number;
  hitFlash: number;
  wobble: number;
}

const SNOW_WORLD_SIZE = 108;

export class WinterWorld {
  public readonly scene: THREE.Scene;
  public readonly colliders: WorldBoxCollider[] = [];
  public readonly ladders: LadderVolume[] = [];
  public readonly cameraCollisionMeshes: THREE.Object3D[] = [];
  public readonly shootableWorldMeshes: THREE.Object3D[] = [];
  public readonly targets: TargetDummy[] = [];
  public currentMapId: MapId = 'plaza';

  private readonly textures: ProceduralTexturePack;
  private readonly persistentDisposables: Array<{ dispose: () => void }> = [];
  private readonly mapDisposables: Array<{ dispose: () => void }> = [];
  private readonly mapGroup = new THREE.Group();

  private snowPoints: THREE.Points | null = null;
  private snowPositions: Float32Array | null = null;
  private snowSpeeds: Float32Array | null = null;
  private snowCount = 1400;
  private skyMat: THREE.ShaderMaterial | null = null;
  private sunFlareMesh: THREE.Mesh | null = null;
  private sunFlareMat: THREE.ShaderMaterial | null = null;
  private waterMats: THREE.ShaderMaterial[] = [];
  private shaderTimeUniforms: Array<{ value: number }> = [];
  private palmCrowns: THREE.Group[] = [];
  private rotatingOrbs: THREE.Object3D[] = [];

  private hemiLight: THREE.HemisphereLight | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private plazaLights: THREE.PointLight[] = [];
  private sunDir = new THREE.Vector3(0.65, 0.42, -0.56).normalize();
  private blizzardLevel = 0.25;
  private sunGlareEnabled = true;

  public get contactShadowTexture(): THREE.CanvasTexture {
    return this.textures.contactShadow;
  }

  constructor(scene: THREE.Scene, maxAnisotropy: number, isSoftwareGl: boolean) {
    this.scene = scene;
    this.textures = createWinterTextures(maxAnisotropy);
    this.scene.add(this.mapGroup);
    this.setupAtmosphereAndLights(isSoftwareGl);
    this.buildSkyDome();
    this.buildSunFlareShader();
    this.buildSnowfall('medium');
    this.loadMap('plaza');
  }

  public setSunGlareEnabled(enabled: boolean): void {
    this.sunGlareEnabled = enabled;
    if (this.sunFlareMesh) {
      this.sunFlareMesh.visible = enabled;
    }
  }

  public loadMap(mapId: MapId): void {
    this.currentMapId = mapId;
    this.clearMapGeometry();
    this.applyMapAtmosphere(mapId);

    if (mapId === 'vice_beach') {
      this.buildViceBeachTerrain();
      this.buildViceBeachCityAndHotels();
      this.buildViceBeachBoardwalkAndOcean();
      this.buildPracticeTargets([
        [10, -22, 0.25],
        [24, 18, -0.4],
        [56, 0, -Math.PI / 2, 0.75],
        [-22, 12, 0.5],
        [-38, -16, 0.2],
      ]);
    } else if (mapId === 'vice_downtown') {
      this.buildViceDowntownTerrain();
      this.buildViceDowntownOverpass();
      this.buildViceDowntownTowers();
      this.buildViceDowntownNeonPlaza();
      this.buildPracticeTargets([
        [-11, -13, 0.2],
        [11, 15, -0.2],
        [0, -27, 0, 5.0],
        [-28, 12, 0.6],
        [48, -17, -0.5],
      ]);
    } else if (mapId === 'mountain') {
      this.buildMountainTerrainAndZones();
      this.buildMountainHelipadAndIce();
      this.buildMountainTowersAndBridge();
      this.buildMountainBunkerAndContainers();
      this.buildMountainCratesAndForest();
      this.buildPracticeTargets([
        [-6.5, -18.5, 0.15],
        [6.5, -18.5, -0.15],
        [-11.5, 10.5, 0.5],
        [0, -12, 0, 6.35],
        [44, -21.5, 0],
      ]);
    } else {
      this.buildPlazaTerrainAndZones();
      this.buildStreetsAndIcePlaza();
      this.buildBuildings();
      this.buildFestiveGarlands();
      this.buildCoverPropsAndWatchtower();
      this.buildSnowmen();
      this.buildPerimeterForest();
      this.buildPracticeTargets([
        [-6.5, -21, 0.2],
        [0, -25, 0],
        [6.5, -21, -0.2],
        [18.5, 12.5, -Math.PI / 2],
        [-41, -34, 0.4],
      ]);
    }
  }

  private clearMapGeometry(): void {
    while (this.mapGroup.children.length > 0) {
      this.mapGroup.remove(this.mapGroup.children[0]);
    }
    this.colliders.length = 0;
    this.ladders.length = 0;
    this.cameraCollisionMeshes.length = 0;
    this.shootableWorldMeshes.length = 0;
    this.targets.length = 0;
    this.waterMats.length = 0;
    this.shaderTimeUniforms.length = 0;
    this.palmCrowns.length = 0;
    this.rotatingOrbs.length = 0;
    while (this.mapDisposables.length > 0) {
      this.mapDisposables.pop()!.dispose();
    }
  }

  private addColliderBox(
    x: number,
    yCenter: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    options?: { camCollide?: boolean; shootable?: boolean; shadow?: boolean },
  ): THREE.Mesh {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, yCenter, z);
    const cast = options?.shadow ?? true;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    this.mapGroup.add(mesh);
    this.mapDisposables.push(geo);

    if (options?.camCollide ?? true) this.cameraCollisionMeshes.push(mesh);
    if (options?.shootable ?? true) this.shootableWorldMeshes.push(mesh);

    this.colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: yCenter - h / 2,
      maxY: yCenter + h / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
    return mesh;
  }

  private buildLadder(
    x: number,
    yBottom: number,
    yTop: number,
    z: number,
    axis: 'z' | 'x',
    mat: THREE.Material,
  ): void {
    const height = Math.max(1, yTop - yBottom);
    const group = new THREE.Group();
    const railGeo = new THREE.BoxGeometry(0.07, height, 0.07);
    const rungGeo = new THREE.BoxGeometry(axis === 'z' ? 0.62 : 0.06, 0.055, axis === 'z' ? 0.06 : 0.62);
    this.mapDisposables.push(railGeo, rungGeo);

    const railOffset = 0.31;
    const r1 = new THREE.Mesh(railGeo, mat);
    const r2 = new THREE.Mesh(railGeo, mat);
    if (axis === 'z') {
      r1.position.set(x - railOffset, yBottom + height / 2, z);
      r2.position.set(x + railOffset, yBottom + height / 2, z);
    } else {
      r1.position.set(x, yBottom + height / 2, z - railOffset);
      r2.position.set(x, yBottom + height / 2, z + railOffset);
    }
    r1.castShadow = true;
    r2.castShadow = true;
    group.add(r1, r2);

    const steps = Math.max(3, Math.floor(height / 0.42));
    for (let i = 0; i < steps; i++) {
      const rung = new THREE.Mesh(rungGeo, mat);
      rung.position.set(x, yBottom + 0.3 + i * ((height - 0.45) / Math.max(1, steps - 1)), z);
      group.add(rung);
    }
    this.mapGroup.add(group);

    this.ladders.push({
      minX: x - 0.78,
      maxX: x + 0.78,
      minY: yBottom,
      maxY: yTop + 0.4,
      minZ: z - 0.78,
      maxZ: z + 0.78,
    });
  }

  private setupAtmosphereAndLights(isSoftwareGl: boolean): void {
    const horizonColor = 0x15253f;
    this.scene.background = new THREE.Color(horizonColor);
    this.scene.fog = new THREE.FogExp2(horizonColor, 0.0072);

    const hemi = new THREE.HemisphereLight(0x7fb0e8, 0x1b273b, 0.54);
    hemi.position.set(0, 60, 0);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    const sun = new THREE.DirectionalLight(0xffd9b0, 2.05);
    sun.position.set(50, 40, -48);
    sun.castShadow = !isSoftwareGl;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    const d = 46;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 175;
    sun.shadow.bias = -0.00025;
    sun.shadow.normalBias = 0.015;
    sun.shadow.radius = 2.0;
    this.scene.add(sun.target);
    this.scene.add(sun);
    this.sunLight = sun;

    const rim = new THREE.DirectionalLight(0x76a8ec, 0.28);
    rim.position.set(-40, 22, 42);
    this.scene.add(rim);
    this.rimLight = rim;

    const plazaLightA = new THREE.PointLight(0xffb45c, 16, 36, 1.7);
    plazaLightA.position.set(-12, 6.2, -12);
    this.scene.add(plazaLightA);

    const plazaLightB = new THREE.PointLight(0xffb45c, 16, 36, 1.7);
    plazaLightB.position.set(12, 6.2, 12);
    this.scene.add(plazaLightB);

    this.plazaLights = [plazaLightA, plazaLightB];
  }

  private applyMapAtmosphere(mapId: MapId): void {
    const vice = isViceCityMap(mapId);

    if (vice) {
      // Золотой час Вайс-Сити: отчётливые диагональные тени + тёплый закат над океаном
      this.sunDir.set(0.68, 0.42, -0.58).normalize();
      const fogColor = 0x4b2446;
      this.scene.background = new THREE.Color(fogColor);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(fogColor);
        this.scene.fog.density = 0.0034;
      }
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0xe890c4);
        this.hemiLight.groundColor.setHex(0x221730);
        this.hemiLight.intensity = 0.56;
      }
      if (this.sunLight) {
        this.sunLight.color.setHex(0xffba73);
        this.sunLight.intensity = 2.45;
        this.sunLight.position.copy(this.sunDir).multiplyScalar(86);
        this.sunLight.target.position.set(0, 0, 0);
      }
      if (this.rimLight) {
        this.rimLight.color.setHex(0x38bdf8);
        this.rimLight.intensity = 0.35;
      }
      if (this.plazaLights.length >= 2) {
        this.plazaLights[0].color.setHex(0xff4db8);
        this.plazaLights[0].intensity = 18;
        this.plazaLights[1].color.setHex(0x22d3ee);
        this.plazaLights[1].intensity = 18;
      }
      if (this.skyMat) {
        this.skyMat.uniforms.uViceMode.value = 1.0;
        this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);
      }
      if (this.sunFlareMat) {
        this.sunFlareMat.uniforms.uViceMode.value = 1.0;
      }
      if (this.snowPoints) {
        const mat = this.snowPoints.material as THREE.PointsMaterial;
        mat.color.setHex(0xffd08a);
        mat.opacity = 0.3;
        mat.size = 0.14;
      }
    } else {
      // Зимний синий час с чёткими тенями
      this.sunDir.set(0.58, 0.46, -0.56).normalize();
      const horizonColor = 0x15253f;
      this.scene.background = new THREE.Color(horizonColor);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(horizonColor);
        this.scene.fog.density = 0.0064 + this.blizzardLevel * 0.0068;
      }
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0x7fb0e8);
        this.hemiLight.groundColor.setHex(0x1b273b);
        this.hemiLight.intensity = 0.54;
      }
      if (this.sunLight) {
        this.sunLight.color.setHex(0xffd9b0);
        this.sunLight.intensity = 2.05;
        this.sunLight.position.copy(this.sunDir).multiplyScalar(86);
        this.sunLight.target.position.set(0, 0, 0);
      }
      if (this.rimLight) {
        this.rimLight.color.setHex(0x76a8ec);
        this.rimLight.intensity = 0.28;
      }
      if (this.plazaLights.length >= 2) {
        this.plazaLights[0].color.setHex(0xffb45c);
        this.plazaLights[0].intensity = 16;
        this.plazaLights[1].color.setHex(0xffb45c);
        this.plazaLights[1].intensity = 16;
      }
      if (this.skyMat) {
        this.skyMat.uniforms.uViceMode.value = 0.0;
        this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);
      }
      if (this.sunFlareMat) {
        this.sunFlareMat.uniforms.uViceMode.value = 0.0;
      }
      if (this.snowPoints) {
        const mat = this.snowPoints.material as THREE.PointsMaterial;
        mat.color.setHex(0xffffff);
        mat.opacity = 0.76;
        mat.size = 0.2;
      }
    }
  }

  private buildSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(310, 44, 28);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uViceMode: { value: 0 },
        uSunDir: { value: this.sunDir.clone() },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        uniform float uTime;
        uniform float uViceMode;
        uniform vec3 uSunDir;

        float hash2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbmClouds(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise2(p);
            p = p * 2.04 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          float sunDot = max(0.0, dot(dir, normalize(uSunDir)));

          // Зимнее небо с полярным сиянием
          vec3 wHorizon = vec3(0.082, 0.145, 0.247);
          vec3 wZenith = vec3(0.02, 0.042, 0.105);
          vec3 winterCol = mix(wHorizon, wZenith, pow(h, 0.65));
          winterCol += vec3(0.42, 0.22, 0.12) * pow(sunDot, 10.0) * 0.4;
          float wave = sin(dir.x * 7.0 + uTime * 0.35) * cos(dir.z * 5.0 - uTime * 0.22);
          float auroraMask = smoothstep(0.18, 0.55, h) * (1.0 - smoothstep(0.55, 0.92, h));
          winterCol += vec3(0.1, 0.44, 0.38) * max(0.0, wave) * auroraMask * 0.26;

          // Закат Вайс-Сити: коралловый горизонт, пурпурная середина, глубокий индиго-зенит
          vec3 vHorizon = vec3(0.84, 0.34, 0.32);
          vec3 vMid = vec3(0.46, 0.18, 0.42);
          vec3 vZenith = vec3(0.075, 0.06, 0.22);
          vec3 viceCol = mix(vHorizon, vMid, smoothstep(0.0, 0.28, h));
          viceCol = mix(viceCol, vZenith, smoothstep(0.24, 0.82, h));

          // Объёмные перистые облака на небе
          vec2 cloudUv = dir.xz / (h + 0.16) * 1.1 + vec2(uTime * 0.012, uTime * 0.006);
          float cl = fbmClouds(cloudUv);
          float cloudDensity = smoothstep(0.48, 0.82, cl) * smoothstep(0.06, 0.24, h) * (1.0 - smoothstep(0.5, 0.9, h));
          vec3 cloudLit = mix(vec3(0.58, 0.26, 0.48), vec3(0.96, 0.56, 0.36), pow(sunDot, 2.5));
          viceCol = mix(viceCol, cloudLit, cloudDensity * 0.55);

          // Звёзды в верхнем сумеречном небе
          float starField = pow(hash2(floor(dir.xz * 260.0 + dir.y * 120.0)), 22.0);
          viceCol += vec3(0.85, 0.9, 1.0) * starField * smoothstep(0.38, 0.85, h) * 0.55;

          // Умеренный солнечный диск без пересвета
          float sunHalo = pow(sunDot, 14.0) * 0.34 + pow(sunDot, 90.0) * 0.38;
          float sunDisc = smoothstep(0.9972, 0.999, sunDot);
          viceCol += vec3(0.96, 0.58, 0.26) * sunHalo;
          viceCol = mix(viceCol, vec3(0.98, 0.86, 0.62), sunDisc);

          vec3 col = mix(winterCol, viceCol, uViceMode);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(sky);
    this.skyMat = skyMat;
    this.persistentDisposables.push(skyGeo, skyMat);
  }

  private buildSunFlareShader(): void {
    // Тонкий деликатный оптический блик солнца без засветки экрана
    const flareGeo = new THREE.PlaneGeometry(110, 110);
    const flareMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uViceMode: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uViceMode;

        void main() {
          vec2 p = vUv - 0.5;
          float d = length(p);

          float core = exp(-d * 18.0) * 0.52;
          float halo = exp(-d * 6.0) * 0.22;
          float streakH = exp(-abs(p.y) * 58.0) * exp(-abs(p.x) * 4.5) * 0.34;
          float rays = pow(max(0.0, cos((atan(p.y, p.x) + uTime * 0.03) * 6.0)), 8.0) * exp(-d * 9.0) * 0.16;

          float ringDist = abs(d - 0.22);
          float ring = exp(-ringDist * 65.0) * 0.11;

          float intensity = (core + halo + streakH + rays) * mix(0.16, 0.38, uViceMode);
          vec3 tint = mix(vec3(0.95, 0.82, 0.68), vec3(0.96, 0.62, 0.34), uViceMode);
          vec3 ringTint = vec3(0.92, 0.36, 0.72) * ring * mix(0.15, 0.55, uViceMode);

          vec3 col = tint * intensity + ringTint;
          float alpha = clamp(intensity + ring * 0.25, 0.0, 0.55);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const flare = new THREE.Mesh(flareGeo, flareMat);
    flare.frustumCulled = false;
    flare.renderOrder = 10;
    this.scene.add(flare);
    this.sunFlareMesh = flare;
    this.sunFlareMat = flareMat;
    this.persistentDisposables.push(flareGeo, flareMat);
  }

  private createOceanWaterShaderMaterial(shoreX = 47.0): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDir.clone() },
        uShoreX: { value: shoreX },
      },
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vWave;
        void main() {
          vec3 pos = position;
          float w = sin(pos.x * 0.34 + uTime * 1.9) * 0.15
                  + cos(pos.y * 0.26 - uTime * 1.4) * 0.13
                  + sin((pos.x + pos.y) * 0.55 + uTime * 2.5) * 0.05;
          pos.z += w;
          vWave = w;
          vec4 wp = modelMatrix * vec4(pos, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform float uShoreX;
        varying vec3 vWorldPos;
        varying float vWave;

        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float nx = cos(vWorldPos.x * 0.55 + uTime * 2.1) * 0.14
                   + sin(vWorldPos.z * 0.9 - uTime * 1.7) * 0.09
                   + cos((vWorldPos.x - vWorldPos.z) * 1.4 + uTime * 2.7) * 0.04;
          float nz = sin(vWorldPos.z * 0.62 - uTime * 1.9) * 0.14
                   + cos(vWorldPos.x * 0.72 + uTime * 1.4) * 0.09
                   + sin((vWorldPos.x + vWorldPos.z) * 1.3 - uTime * 2.3) * 0.04;
          vec3 N = normalize(vec3(nx, 1.0, nz));

          float fresnel = pow(1.0 - max(dot(viewDir, N), 0.0), 3.2);
          vec3 deepCol = vec3(0.025, 0.2, 0.34);
          vec3 shallowCol = vec3(0.06, 0.54, 0.58);
          vec3 sunsetReflect = vec3(0.76, 0.34, 0.44);

          float depthT = smoothstep(uShoreX - 1.0, uShoreX + 28.0, vWorldPos.x);
          vec3 baseCol = mix(shallowCol, deepCol, depthT);
          vec3 col = mix(baseCol, sunsetReflect, fresnel * 0.58);

          // Чёткие солнечные блики на волнах без слепящего блума
          vec3 R = reflect(-normalize(uSunDir), N);
          float spec = pow(max(dot(viewDir, R), 0.0), 56.0);
          col += vec3(0.95, 0.66, 0.34) * min(spec * 0.75, 0.62);

          // Волновой прибой и полосы пены у береговой линии
          float shoreDist = max(0.0, vWorldPos.x - uShoreX);
          float foamZone = 1.0 - smoothstep(0.0, 5.5, shoreDist);
          float surfLine = sin(shoreDist * 2.8 - uTime * 3.1 + sin(vWorldPos.z * 0.35) * 1.2);
          float foamMask = smoothstep(0.35, 0.85, surfLine + vWave * 2.2) * foamZone;
          col = mix(col, vec3(0.88, 0.9, 0.92), foamMask * 0.72);

          gl_FragColor = vec4(col, 0.92);
        }
      `,
    });
    this.waterMats.push(mat);
    this.mapDisposables.push(mat);
    return mat;
  }

  private createViceWetRoadMaterial(): THREE.MeshPhysicalMaterial {
    // PBR-материал дороги с кастомным GLSL-шейдером: мокрые лужи + отражение неона и заката + тень!
    const mat = new THREE.MeshPhysicalMaterial({
      map: this.textures.tropicalRoadColor,
      roughness: 0.62,
      metalness: 0.14,
      clearcoat: 0.72,
      clearcoatRoughness: 0.16,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      shader.uniforms.uSunDir = { value: this.sunDir.clone() };
      this.shaderTimeUniforms.push(shader.uniforms.uTime);

      shader.vertexShader =
        `varying vec3 vRoadWorldPos;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vRoadWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );

      shader.fragmentShader =
        `uniform float uTime;
         uniform vec3 uSunDir;
         varying vec3 vRoadWorldPos;
         float roadHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
         }
         float roadNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(roadHash(i), roadHash(i + vec2(1.0, 0.0)), u.x),
             mix(roadHash(i + vec2(0.0, 1.0)), roadHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }\n` +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
             float nPuddle = roadNoise(vRoadWorldPos.xz * 0.14) * 0.65 + roadNoise(vRoadWorldPos.xz * 0.38) * 0.35;
             float puddleMask = smoothstep(0.5, 0.72, nPuddle);
             diffuseColor.rgb *= mix(1.0, 0.64, puddleMask);`,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
             float rPuddle = smoothstep(0.5, 0.72, roadNoise(vRoadWorldPos.xz * 0.14) * 0.65 + roadNoise(vRoadWorldPos.xz * 0.38) * 0.35);
             roughnessFactor = mix(roughnessFactor, 0.07, rPuddle);`,
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             float ePuddle = smoothstep(0.52, 0.74, roadNoise(vRoadWorldPos.xz * 0.14) * 0.65 + roadNoise(vRoadWorldPos.xz * 0.38) * 0.35);
             float ripple = sin(vRoadWorldPos.x * 2.4 + uTime * 1.8) * cos(vRoadWorldPos.z * 2.2 - uTime * 1.4) * 0.5 + 0.5;
             vec3 neonReflect = mix(vec3(0.06, 0.22, 0.28), vec3(0.28, 0.07, 0.22), smoothstep(-30.0, 30.0, sin(vRoadWorldPos.z * 0.12) * 30.0));
             vec3 sunReflect = vec3(0.32, 0.18, 0.08) * ripple;
             totalEmissiveRadiance += (neonReflect + sunReflect) * ePuddle * 0.65;`,
          );
    };
    this.mapDisposables.push(mat);
    return mat;
  }

  private createViceSandMaterial(): THREE.MeshStandardMaterial {
    // Шейдер золотистого пляжа с ветровой рябью и влажной прибрежной полосой
    const mat = new THREE.MeshStandardMaterial({
      map: this.textures.sandColor,
      roughness: 0.88,
      metalness: 0.02,
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader =
        `varying vec3 vSandWorldPos;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vSandWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader =
        `varying vec3 vSandWorldPos;\n` +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float ripple = sin(vSandWorldPos.x * 2.8 + sin(vSandWorldPos.z * 0.6) * 1.5) * 0.04;
           float wetShore = smoothstep(41.5, 48.0, vSandWorldPos.x);
           diffuseColor.rgb *= (0.98 + ripple);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.58, 0.55), wetShore);`,
        );
    };
    this.mapDisposables.push(mat);
    return mat;
  }

  private addGroundContactShadow(
    x: number,
    y: number,
    z: number,
    width: number,
    depth: number,
    opacity = 0.48,
  ): void {
    const geo = new THREE.PlaneGeometry(width, depth);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y + 0.024, z);
    this.mapGroup.add(m);
    this.mapDisposables.push(geo, mat);
  }

  public getGroundHeightAt(x: number, z: number): number {
    if (this.currentMapId === 'vice_beach') {
      // На деревянном пирсе (x = 40..70, z = -4.6..4.6) вода под настилом не затягивает игрока вниз
      if (x >= 40 && x <= 71 && Math.abs(z) <= 5.0) {
        return 0;
      }
      if (x > 46) {
        return Math.max(-1.6, -((x - 46) * 0.12));
      }
      if (x > 26) {
        return Math.sin(z * 0.12) * 0.14;
      }
      return 0;
    }

    if (this.currentMapId === 'vice_downtown') {
      if (x > 60) {
        return Math.max(-1.6, -((x - 60) * 0.14));
      }
      return 0;
    }

    const dist = Math.hypot(x, z);
    if (this.currentMapId === 'mountain') {
      if (dist <= 62) return 0;
      const t = Math.min(1, (dist - 62) / 52);
      const ridge =
        Math.sin(x * 0.065) * Math.cos(z * 0.065) * 5.2 +
        Math.cos((x - z) * 0.04) * 3.6 +
        7.0;
      return Math.max(0, ridge * t * t);
    }
    if (dist <= 68) return 0;
    const t = Math.min(1, (dist - 68) / 56);
    const hill =
      Math.sin(x * 0.055) * Math.cos(z * 0.055) * 3.6 +
      Math.sin((x + z) * 0.038) * 2.6 +
      3.0;
    return hill * t * t;
  }

  public getSurfaceTypeAt(x: number, z: number): SurfaceType {
    if (this.currentMapId === 'vice_beach') {
      if (x >= 40 && x <= 71 && Math.abs(z) <= 4.8) return 'wood'; // Океанский пирс
      if (x > 47.5) return 'water';
      if (x > 24 && x <= 47.5) return 'sand';
      if (x > 18 && x <= 24) return 'wood'; // Променад-настил вдоль пляжа
      if (Math.abs(x + 2) < 8.0 || (Math.abs(z) < 5.8 && x > -56 && x < 18)) return 'road';
      return 'sand';
    }

    if (this.currentMapId === 'vice_downtown') {
      if (x >= 58 && x <= 70 && z >= -21 && z <= -13) return 'wood'; // Деревянный причал
      if (x > 60) return 'water';
      if (Math.abs(x) < 12.5 && z > -9.5 && z < 16.5) return 'wood'; // Мраморная плаза
      return 'road';
    }

    if (this.currentMapId === 'mountain') {
      if (Math.hypot(x, z) < 9.0) return 'road';
      if (Math.abs(z - 16) < 4.2 && Math.abs(x) < 46) return 'ice';
      if (Math.hypot(x, z) > 50) return 'deep_snow';
      return 'snow';
    }
    if (Math.hypot(x, z) < 11.5) return 'ice';
    if (Math.abs(x) < 5.0 || Math.abs(z) < 5.0) return 'road';
    if (x > 16 && x < 24 && z > -24 && z < -14) return 'wood';
    const dist = Math.hypot(x, z);
    if (dist > 58 || (Math.abs(x) > 42 && Math.abs(z) > 42)) return 'deep_snow';
    return 'snow';
  }

  // ==================== КАРТА 3: ВАЙС-СИТИ «ОУШЕН БИЧ» ====================

  private buildPalmTree(x: number, y: number, z: number, height = 7.4, lean = 0.14): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4b35, roughness: 0.9 });
    const frondMat = new THREE.MeshStandardMaterial({ color: 0x2f854b, roughness: 0.72, side: THREE.DoubleSide });
    this.mapDisposables.push(trunkMat, frondMat);

    this.addGroundContactShadow(x, y, z, 3.6, 3.6, 0.42);

    const group = new THREE.Group();
    group.position.set(x, y, z);

    const segs = 5;
    const segH = height / segs;
    let curX = 0;
    let curY = 0;
    for (let i = 0; i < segs; i++) {
      const rBot = 0.28 - i * 0.032;
      const rTop = rBot - 0.025;
      const segGeo = new THREE.CylinderGeometry(rTop, rBot, segH + 0.08, 8);
      const seg = new THREE.Mesh(segGeo, trunkMat);
      curX += Math.sin(i * 0.35) * lean;
      curY += segH * 0.5;
      seg.position.set(curX, curY, 0);
      seg.rotation.z = -lean * 0.65;
      seg.castShadow = true;
      group.add(seg);
      this.mapDisposables.push(segGeo);
      curY += segH * 0.5;
    }

    const crown = new THREE.Group();
    crown.position.set(curX, curY, 0);
    const frondGeo = new THREE.ConeGeometry(0.65, 3.6, 5);
    frondGeo.scale(1.0, 1.0, 0.22);
    frondGeo.translate(0, 1.6, 0);
    this.mapDisposables.push(frondGeo);

    for (let f = 0; f < 7; f++) {
      const frond = new THREE.Mesh(frondGeo, frondMat);
      frond.rotation.y = (f / 7) * Math.PI * 2;
      frond.rotation.x = 1.18 + (f % 2) * 0.16;
      frond.castShadow = true;
      crown.add(frond);
    }

    const cocoGeo = new THREE.SphereGeometry(0.18, 8, 8);
    const cocoMat = new THREE.MeshStandardMaterial({ color: 0x4b321d, roughness: 0.85 });
    for (let c = 0; c < 3; c++) {
      const coco = new THREE.Mesh(cocoGeo, cocoMat);
      const a = (c / 3) * Math.PI * 2;
      coco.position.set(Math.cos(a) * 0.26, -0.18, Math.sin(a) * 0.26);
      crown.add(coco);
    }
    this.mapDisposables.push(cocoGeo, cocoMat);

    group.add(crown);
    group.rotation.y = (x * 0.7 + z * 0.3) % (Math.PI * 2);
    this.palmCrowns.push(crown);
    this.mapGroup.add(group);

    this.colliders.push({
      minX: x - 0.38,
      maxX: x + 0.38,
      minY: y,
      maxY: y + 4.5,
      minZ: z - 0.38,
      maxZ: z + 0.38,
    });
  }

  private buildViceStreetLamp(x: number, z: number, facingYaw: number, neonColor: number): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.82 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: neonColor,
      emissive: neonColor,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.14, 5.4, 8);
    const armGeo = new THREE.BoxGeometry(0.1, 0.1, 1.3);
    const headGeo = new THREE.BoxGeometry(0.32, 0.14, 0.65);

    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = facingYaw;

    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 2.7;
    pole.castShadow = true;
    const arm = new THREE.Mesh(armGeo, poleMat);
    arm.position.set(0, 5.3, 0.55);
    const head = new THREE.Mesh(headGeo, lampMat);
    head.position.set(0, 5.18, 0.95);
    g.add(pole, arm, head);

    this.mapGroup.add(g);
    this.addGroundContactShadow(x, 0, z, 1.1, 1.1, 0.42);
    this.mapDisposables.push(poleMat, lampMat, poleGeo, armGeo, headGeo);
    this.colliders.push({
      minX: x - 0.22,
      maxX: x + 0.22,
      minY: 0,
      maxY: 5.4,
      minZ: z - 0.22,
      maxZ: z + 0.22,
    });
  }

  private buildViceBeachTerrain(): void {
    // Закатный пляж с волнистыми дюнами и мокрым песком у кромки прибоя
    const geo = new THREE.PlaneGeometry(360, 360, 96, 96);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      pos.setY(i, this.getGroundHeightAt(vx, vz));
    }
    geo.computeVertexNormals();

    const sandMat = this.createViceSandMaterial();
    const terrain = new THREE.Mesh(geo, sandMat);
    terrain.receiveShadow = true;
    this.mapGroup.add(terrain);
    this.shootableWorldMeshes.push(terrain);
    this.mapDisposables.push(geo);

    // Мокрый бульвар Оушен Драйв с отражениями луж (x = -9..+5) и поперечная авеню (z = -5..+5)
    const wetRoadMat = this.createViceWetRoadMaterial();
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xded4cb, roughness: 0.78 });

    const roadNsGeo = new THREE.PlaneGeometry(14, 180);
    roadNsGeo.rotateX(-Math.PI / 2);
    const roadNs = new THREE.Mesh(roadNsGeo, wetRoadMat);
    roadNs.position.set(-2, 0.03, 0);
    roadNs.receiveShadow = true;

    const roadEwGeo = new THREE.PlaneGeometry(76, 11);
    roadEwGeo.rotateX(-Math.PI / 2);
    const roadEw = new THREE.Mesh(roadEwGeo, wetRoadMat);
    roadEw.position.set(-20, 0.035, 0);
    roadEw.receiveShadow = true;

    // Тротуары вдоль Оушен Драйв
    const walkWGeo = new THREE.BoxGeometry(5.5, 0.14, 152);
    const walkW = new THREE.Mesh(walkWGeo, curbMat);
    walkW.position.set(-12.2, 0.07, 0);
    walkW.receiveShadow = true;

    const walkEGeo = new THREE.BoxGeometry(4.5, 0.14, 152);
    const walkE = new THREE.Mesh(walkEGeo, curbMat);
    walkE.position.set(7.4, 0.07, 0);
    walkE.receiveShadow = true;

    this.mapGroup.add(roadNs, roadEw, walkW, walkE);
    this.shootableWorldMeshes.push(roadNs, roadEw, walkW, walkE);
    this.mapDisposables.push(curbMat, roadNsGeo, roadEwGeo, walkWGeo, walkEGeo);
  }

  private buildViceBeachCityAndHotels(): void {
    const facadeMat = new THREE.MeshStandardMaterial({
      map: this.textures.artDecoFacade,
      roughness: 0.65,
      metalness: 0.06,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xf7ede8,
      roughness: 0.48,
      metalness: 0.12,
    });
    const acMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.55,
      metalness: 0.45,
    });
    this.mapDisposables.push(facadeMat, trimMat, acMat);

    const hotels = [
      { x: -24, z: -26, w: 14, h: 11, d: 13, neon: 0xff3da5, tint: 0xfde8ef },
      { x: -24, z: 24, w: 14, h: 10, d: 13, neon: 0x22d3ee, tint: 0xe6f8fa },
      { x: -50, z: -28, w: 15, h: 14.5, d: 14, neon: 0xfbbf24, tint: 0xfef3dc },
      { x: -50, z: 28, w: 15, h: 13, d: 14, neon: 0xc084fc, tint: 0xf3e8ff },
    ];

    hotels.forEach((h) => {
      const wallMat = new THREE.MeshStandardMaterial({
        map: this.textures.artDecoFacade,
        color: h.tint,
        roughness: 0.64,
        metalness: 0.06,
      });
      const neonMat = new THREE.MeshStandardMaterial({
        color: h.neon,
        emissive: h.neon,
        emissiveIntensity: 1.25,
        roughness: 0.2,
      });
      const canopyMat = new THREE.MeshStandardMaterial({
        color: h.neon,
        roughness: 0.45,
        metalness: 0.15,
      });
      this.mapDisposables.push(wallMat, neonMat, canopyMat);

      // Основной корпус
      this.addColliderBox(h.x, h.h / 2, h.z, h.w, h.h, h.d, wallMat);
      // Ступенчатый парапет Арт-Деко на крыше
      this.addColliderBox(h.x, h.h + 0.35, h.z, h.w + 0.7, 0.7, h.d + 0.7, trimMat, { camCollide: false });
      this.addColliderBox(h.x, h.h + 0.95, h.z, h.w * 0.45, 0.9, h.d * 0.45, trimMat, { camCollide: false });

      // Вентиляционный блок на крыше (тактическое укрытие сверху!)
      this.addColliderBox(h.x + h.w * 0.25, h.h + 1.15, h.z - h.d * 0.22, 2.2, 1.1, 1.8, acMat);

      // Горизонтальная + вертикальная неоновая вывеска Арт-Деко
      const neonH = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, h.d + 0.35), neonMat);
      neonH.position.set(h.x + h.w / 2 + 0.14, h.h - 0.9, h.z);
      const neonV = new THREE.Mesh(new THREE.BoxGeometry(0.28, h.h * 0.65, 0.4), neonMat);
      neonV.position.set(h.x + h.w / 2 + 0.2, h.h * 0.56, h.z);
      this.mapGroup.add(neonH, neonV);
      this.mapDisposables.push(neonH.geometry, neonV.geometry);

      // Козырёк входа + колонны со стороны Оушен Драйв
      this.addColliderBox(h.x + h.w / 2 + 1.5, 3.2, h.z, 3.0, 0.32, 6.2, canopyMat, { camCollide: false });
      this.addColliderBox(h.x + h.w / 2 + 2.7, 1.6, h.z - 2.6, 0.32, 3.2, 0.32, trimMat);
      this.addColliderBox(h.x + h.w / 2 + 2.7, 1.6, h.z + 2.6, 0.32, 3.2, 0.32, trimMat);
    });

    // Западное ретро-кафе "SUNSET DINER" в конце перекрёстка (x = -58, z = 0)
    const dinerMat = new THREE.MeshStandardMaterial({ color: 0xfef2f2, roughness: 0.52 });
    const dinerNeon = new THREE.MeshStandardMaterial({
      color: 0xff3da5,
      emissive: 0xff3da5,
      emissiveIntensity: 1.3,
    });
    const dinerRoof = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.4 });
    this.addColliderBox(-59, 2.4, 0, 8.5, 4.8, 12.0, dinerMat);
    this.addColliderBox(-57, 5.0, 0, 11.0, 0.45, 13.4, dinerRoof, { camCollide: false });
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.4, 8.0), dinerNeon);
    signBoard.position.set(-54.4, 5.9, 0);
    this.mapGroup.add(signBoard);
    this.mapDisposables.push(dinerMat, dinerNeon, dinerRoof, signBoard.geometry);

    // Лестницы на крыши отелей
    const ladderMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.75 });
    this.mapDisposables.push(ladderMat);
    this.buildLadder(-24, 0, 11.7, -19.3, 'z', ladderMat);
    this.buildLadder(-24, 0, 10.7, 17.3, 'z', ladderMat);

    // Неоновые фонари вдоль Оушен Драйв
    for (let z = -52; z <= 52; z += 26) {
      if (Math.abs(z) < 8) continue;
      this.buildViceStreetLamp(-9.8, z, Math.PI / 2, 0xff3da5);
      this.buildViceStreetLamp(5.8, z + 10, -Math.PI / 2, 0x22d3ee);
    }

    // Пальмы вдоль променада и бульвара
    for (let z = -60; z <= 60; z += 15) {
      if (Math.abs(z) < 7) continue;
      this.buildPalmTree(-10.5, 0, z, 7.2 + (Math.abs(z) % 3) * 0.6, 0.14);
      this.buildPalmTree(7.4, 0, z + 5, 7.6 + (Math.abs(z) % 4) * 0.5, -0.13);
      this.buildPalmTree(26.5, 0, z + 2, 6.9, 0.17);
    }
  }

  private buildViceBeachBoardwalkAndOcean(): void {
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodPlanks,
      color: 0xdab894,
      roughness: 0.76,
    });
    const darkWoodMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodPlanks,
      color: 0x7c5b40,
      roughness: 0.85,
    });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xe2d6ca, roughness: 0.82 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.6 });
    const neonCyan = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.25,
    });
    const neonPink = new THREE.MeshStandardMaterial({
      color: 0xff3da5,
      emissive: 0xff3da5,
      emissiveIntensity: 1.25,
    });

    // Деревянный променад вдоль пляжа (x = 18..24)
    const walkGeo = new THREE.BoxGeometry(6.0, 0.28, 152);
    const walk = new THREE.Mesh(walkGeo, woodMat);
    walk.position.set(21, 0.14, 0);
    walk.castShadow = true;
    walk.receiveShadow = true;
    this.mapGroup.add(walk);
    this.shootableWorldMeshes.push(walk);

    // Пляжный тики-бар "STARFISH BAR" на променаде (x = 20, z = -14) с открытой стойкой и крышей
    this.addColliderBox(20, 0.65, -11.4, 4.8, 1.0, 0.65, woodMat); // барная стойка
    [
      [17.6, -17.0],
      [22.4, -17.0],
      [17.6, -11.4],
      [22.4, -11.4],
    ].forEach(([px, pz]) => {
      this.addColliderBox(px, 1.6, pz, 0.35, 3.2, 0.35, darkWoodMat);
    });
    this.addColliderBox(20, 3.35, -14.2, 6.2, 0.4, 7.0, woodMat); // крыша-палуба бара
    const barSign = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.35, 4.4), neonPink);
    barSign.position.set(16.85, 3.35, -14.2);
    this.mapGroup.add(barSign);
    this.buildLadder(23.2, 0, 3.55, -14.2, 'x', steelMat);

    // Пляжный клуб с бирюзовым бассейном (x = 13, z = 14)
    this.addColliderBox(13, 0.4, 14, 7.2, 0.45, 8.2, concreteMat);
    const poolMat = new THREE.MeshPhysicalMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.48,
      roughness: 0.12,
      clearcoat: 1.0,
    });
    const clubPool = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.16, 6.6), poolMat);
    clubPool.position.set(13, 0.6, 14);
    this.mapGroup.add(clubPool);
    this.mapDisposables.push(poolMat, clubPool.geometry);

    // Невысокие бетонные парапеты-укрытия вдоль дороги и пляжа
    [
      [15, -24, 0.7, 1.05, 4.0],
      [15, 24, 0.7, 1.05, 4.0],
      [5.5, -36, 4.0, 1.05, 0.7],
      [-8.5, 36, 4.0, 1.05, 0.7],
      [30, -10, 1.1, 1.05, 3.8],
      [30, 20, 1.1, 1.05, 3.8],
    ].forEach(([bx, bz, bw, bh, bd]) => {
      this.addColliderBox(bx, bh / 2, bz, bw, bh, bd, concreteMat);
    });

    // Две пастельные спасательные вышки Вайс-Сити с балконами и лестницами
    [
      [35, -26],
      [35, 26],
    ].forEach(([tx, tz]) => {
      const towerMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
      const accentMat = new THREE.MeshStandardMaterial({ color: 0xff5a5f, roughness: 0.5 });
      this.mapDisposables.push(towerMat, accentMat);
      this.addGroundContactShadow(tx, 0, tz, 4.6, 4.6, 0.45);
      this.addColliderBox(tx, 1.2, tz, 3.4, 2.4, 3.4, woodMat);
      this.addColliderBox(tx, 3.2, tz, 3.0, 1.6, 3.0, towerMat);
      this.addColliderBox(tx, 4.25, tz, 3.7, 0.45, 3.7, accentMat, { camCollide: false });
      this.buildLadder(tx - 1.85, 0, 2.45, tz, 'x', steelMat);
    });

    // Пляжный волейбол (x = 35, z = 11)
    const netPostGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.6, 8);
    const netMat = new THREE.MeshStandardMaterial({
      color: 0xfefefe,
      transparent: true,
      opacity: 0.75,
      wireframe: true,
    });
    const postL = new THREE.Mesh(netPostGeo, concreteMat);
    postL.position.set(35, 1.3, 6.8);
    postL.castShadow = true;
    const postR = new THREE.Mesh(netPostGeo, concreteMat);
    postR.position.set(35, 1.3, 15.2);
    postR.castShadow = true;
    const netMesh = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 1.0), netMat);
    netMesh.rotation.y = Math.PI / 2;
    netMesh.position.set(35, 2.05, 11);
    this.mapGroup.add(postL, postR, netMesh);
    this.mapDisposables.push(netPostGeo, netMat, netMesh.geometry);

    // Зонтики + шезлонги с контактными тенями
    const umbrellaGeo = new THREE.ConeGeometry(1.9, 0.75, 8);
    const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8);
    const loungerGeo = new THREE.BoxGeometry(1.9, 0.28, 0.78);
    const umbrellaColors = [0xff4db8, 0x22d3ee, 0xfbbf24, 0x34d399];
    [-38, -16, -8, 26, 40].forEach((uz, idx) => {
      const uMat = new THREE.MeshStandardMaterial({
        color: umbrellaColors[idx % umbrellaColors.length],
        roughness: 0.65,
        side: THREE.DoubleSide,
      });
      const pole = new THREE.Mesh(poleGeo, concreteMat);
      pole.position.set(28.5, 1.2, uz);
      pole.castShadow = true;
      const top = new THREE.Mesh(umbrellaGeo, uMat);
      top.position.set(28.5, 2.45, uz);
      top.castShadow = true;
      const lounger = new THREE.Mesh(loungerGeo, uMat);
      lounger.position.set(29.8, 0.16, uz + 0.9);
      lounger.castShadow = true;
      lounger.receiveShadow = true;
      this.addGroundContactShadow(28.5, 0, uz, 3.2, 3.2, 0.42);
      this.mapGroup.add(pole, top, lounger);
      this.mapDisposables.push(uMat);
    });

    // НОВЫЙ ДЕРЕВЯННЫЙ ОКЕАНСКИЙ ПИРС (x = 40..70, z = -4.6..4.6) над волнами!
    // Пологий въезд/вход с песка
    const pierRampGeo = new THREE.BoxGeometry(4.4, 0.28, 8.8);
    const pierRamp = new THREE.Mesh(pierRampGeo, woodMat);
    pierRamp.position.set(42.0, 0.37, 0);
    pierRamp.rotation.z = Math.atan2(0.75, 4.2);
    pierRamp.castShadow = true;
    pierRamp.receiveShadow = true;
    this.mapGroup.add(pierRamp);
    this.shootableWorldMeshes.push(pierRamp);
    this.colliders.push({
      minX: 40.0,
      maxX: 44.0,
      minY: 0,
      maxY: 0.78,
      minZ: -4.4,
      maxZ: 4.4,
      isRamp: true,
      rampAxis: 'x',
      rampMinY: 0,
      rampMaxY: 0.78,
    });
    // Основной настил пирса + смотровая площадка в конце
    this.addColliderBox(57.0, 0.38, 0, 26.0, 0.78, 9.0, woodMat);
    this.addColliderBox(67.5, 1.3, 0, 5.2, 2.6, 8.8, darkWoodMat); // возвышение на конце пирса
    this.buildLadder(64.8, 0.78, 2.65, 0, 'x', steelMat);
    // Сваи пирса в воде
    for (let px = 46; px <= 68; px += 5.5) {
      for (const pz of [-4.1, 4.1]) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 2.8, 8), darkWoodMat);
        piling.position.set(px, -0.5, pz);
        piling.castShadow = true;
        this.mapGroup.add(piling);
        this.mapDisposables.push(piling.geometry);
      }
    }
    // Неоновая входная арка пирса
    this.addColliderBox(44.2, 2.3, -4.1, 0.45, 3.2, 0.45, concreteMat);
    this.addColliderBox(44.2, 2.3, 4.1, 0.45, 3.2, 0.45, concreteMat);
    this.addColliderBox(44.2, 3.9, 0, 0.55, 0.55, 8.8, neonCyan, { camCollide: false });
    // Ящики-укрытия на пирсе
    this.addColliderBox(52, 1.28, -2.4, 1.4, 1.0, 1.4, darkWoodMat);
    this.addColliderBox(59, 1.28, 2.2, 1.5, 1.0, 1.5, darkWoodMat);

    // Океан с улучшенным GLSL-шейдером прибоя и заката
    const oceanGeo = new THREE.PlaneGeometry(240, 360, 76, 76);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = this.createOceanWaterShaderMaterial(47.0);
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.set(166, -0.04, 0);
    this.mapGroup.add(ocean);

    this.mapDisposables.push(
      woodMat,
      darkWoodMat,
      concreteMat,
      steelMat,
      neonCyan,
      neonPink,
      walkGeo,
      umbrellaGeo,
      poleGeo,
      loungerGeo,
      pierRampGeo,
      barSign.geometry,
      oceanGeo,
    );
  }

  // ==================== КАРТА 4: ВАЙС-СИТИ «НЕОН-ДАУНТАУН» ====================

  private buildViceDowntownTerrain(): void {
    const wetRoadMat = this.createViceWetRoadMaterial();
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xd8d0d6, roughness: 0.78 });

    const groundGeo = new THREE.PlaneGeometry(360, 360);
    groundGeo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(groundGeo, wetRoadMat);
    ground.receiveShadow = true;
    this.mapGroup.add(ground);
    this.shootableWorldMeshes.push(ground);

    // Тротуарные кварталы (визуальное разделение улиц и кварталов)
    const blockSpecs: Array<[number, number, number, number]> = [
      [-23, 23, 22, 22],
      [23, 23, 22, 22],
      [-48, -4, 18, 24],
      [46, -4, 18, 24],
      [-48, 42, 20, 20],
      [44, -46, 20, 18],
    ];
    blockSpecs.forEach(([bx, bz, bw, bd]) => {
      const swGeo = new THREE.BoxGeometry(bw, 0.14, bd);
      const sw = new THREE.Mesh(swGeo, sidewalkMat);
      sw.position.set(bx, 0.07, bz);
      sw.receiveShadow = true;
      this.mapGroup.add(sw);
      this.shootableWorldMeshes.push(sw);
      this.mapDisposables.push(swGeo);
    });

    // Набережная и восточный океанский канал с пришвартованной яхтой (x > 60)
    const quayMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 });
    const woodDockMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodPlanks,
      color: 0xcfa87c,
      roughness: 0.78,
    });
    this.addColliderBox(58.5, 0.35, 0, 3.2, 0.7, 176, quayMat);

    // Деревянный причал (x = 59..69, z = -20..-14)
    this.addColliderBox(64, 0.35, -17, 10, 0.7, 6.2, woodDockMat);

    // Элегантная круизная яхта "VICE PRINCESS" в канале (x = 73, z = -17)
    const hullMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.22,
      metalness: 0.15,
      clearcoat: 0.9,
    });
    const deckWood = new THREE.MeshStandardMaterial({ color: 0xb07d4f, roughness: 0.72 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      roughness: 0.08,
      metalness: 0.65,
      clearcoat: 1.0,
    });
    const hullGeo = new THREE.BoxGeometry(6.2, 2.2, 18.0);
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.set(73, 0.9, -17);
    hull.castShadow = true;
    const bowGeo = new THREE.ConeGeometry(3.1, 5.0, 4);
    bowGeo.rotateY(Math.PI / 4);
    bowGeo.rotateX(Math.PI / 2);
    const bow = new THREE.Mesh(bowGeo, hullMat);
    bow.position.set(73, 1.0, -28.2);
    const cabinGeo = new THREE.BoxGeometry(4.4, 1.8, 9.5);
    const cabin = new THREE.Mesh(cabinGeo, hullMat);
    cabin.position.set(73, 2.7, -15.5);
    cabin.castShadow = true;
    const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.85, 5.2), glassMat);
    bridgeWin.position.set(73, 2.8, -17.5);
    const sunDeck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.15, 16.0), deckWood);
    sunDeck.position.set(73, 2.05, -17);
    this.mapGroup.add(hull, bow, cabin, bridgeWin, sunDeck);

    const oceanGeo = new THREE.PlaneGeometry(200, 360, 56, 56);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = this.createOceanWaterShaderMaterial(60.0);
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.set(160, 0.02, 0);
    this.mapGroup.add(ocean);

    this.mapDisposables.push(
      sidewalkMat,
      quayMat,
      woodDockMat,
      hullMat,
      deckWood,
      glassMat,
      groundGeo,
      hullGeo,
      bowGeo,
      cabinGeo,
      bridgeWin.geometry,
      sunDeck.geometry,
      oceanGeo,
    );
  }

  private buildViceDowntownOverpass(): void {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.78, metalness: 0.14 });
    const deckMat = this.createViceWetRoadMaterial();
    const neonCyan = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.25,
    });
    const neonPink = new THREE.MeshStandardMaterial({
      color: 0xff3da5,
      emissive: 0xff3da5,
      emissiveIntensity: 1.25,
    });
    this.mapDisposables.push(concreteMat, neonCyan, neonPink);

    // Эстакада-шоссе на высоте y = 5.0 вдоль оси X (z = -27, x = -28..28)
    this.addColliderBox(0, 4.7, -27, 56, 0.6, 8.8, deckMat);
    [-22, 0, 22].forEach((px) => {
      this.addColliderBox(px, 2.2, -27, 1.8, 4.4, 2.4, concreteMat);
    });
    // Бортики-отбойники на эстакаде + неоновая подсветка
    this.addColliderBox(0, 5.45, -31.1, 56, 0.9, 0.45, concreteMat);
    this.addColliderBox(0, 5.45, -22.9, 56, 0.9, 0.45, concreteMat);
    this.addColliderBox(0, 5.95, -22.9, 55, 0.16, 0.24, neonPink, { camCollide: false });
    this.addColliderBox(0, 5.95, -31.1, 55, 0.16, 0.24, neonCyan, { camCollide: false });

    // Дорожная арка с указателем на эстакаде (x = 0, z = -27)
    this.addColliderBox(0, 7.3, -22.9, 0.5, 3.6, 0.5, concreteMat, { camCollide: false });
    this.addColliderBox(0, 7.3, -31.1, 0.5, 3.6, 0.5, concreteMat, { camCollide: false });
    this.addColliderBox(0, 8.9, -27, 1.1, 1.1, 9.0, concreteMat, { camCollide: false });
    const gantryNeon = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.22, 7.2), neonCyan);
    gantryNeon.position.set(0, 8.9, -27);
    this.mapGroup.add(gantryNeon);
    this.mapDisposables.push(gantryNeon.geometry);

    // Две пологие рампы (въезд с запада и востока на машине или пешком)
    const rampLen = 14.8;
    const rampAngle = Math.atan2(5.0, 14.0);
    const buildHighwayRamp = (centerX: number, sign: 1 | -1) => {
      const rampGeo = new THREE.BoxGeometry(rampLen, 0.5, 8.4);
      const mesh = new THREE.Mesh(rampGeo, deckMat);
      mesh.position.set(centerX, 2.5, -27);
      mesh.rotation.z = sign * rampAngle;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.mapGroup.add(mesh);
      this.shootableWorldMeshes.push(mesh);
      this.cameraCollisionMeshes.push(mesh);
      this.mapDisposables.push(rampGeo);

      this.colliders.push({
        minX: centerX - 7.0,
        maxX: centerX + 7.0,
        minY: 0,
        maxY: 5.0,
        minZ: -31.2,
        maxZ: -22.8,
        isRamp: true,
        rampAxis: 'x',
        rampMinY: sign > 0 ? 0 : 5.0,
        rampMaxY: sign > 0 ? 5.0 : 0,
      });
    };

    buildHighwayRamp(-35, 1);
    buildHighwayRamp(35, -1);
  }

  private buildViceDowntownTowers(): void {
    const facadeMat = new THREE.MeshStandardMaterial({
      map: this.textures.artDecoFacade,
      roughness: 0.62,
      metalness: 0.12,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b2458,
      roughness: 0.12,
      metalness: 0.72,
      clearcoat: 1.0,
    });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.75 });
    const ladderMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.8 });
    this.mapDisposables.push(facadeMat, glassMat, steelMat, ladderMat);

    const towers = [
      { x: -24, z: 22, w: 13, h: 15, d: 13, neon: 0x22d3ee, tint: 0xeaf6ff },
      { x: 24, z: 22, w: 13, h: 14, d: 13, neon: 0xff3da5, tint: 0xfdebf3 },
      { x: -48, z: -4, w: 12, h: 18, d: 14, neon: 0xfbbf24, tint: 0xfef5e4 },
      { x: 46, z: -4, w: 12, h: 12.5, d: 14, neon: 0x34d399, tint: 0xe8fbf4 },
      { x: -48, z: 42, w: 14, h: 15, d: 12, neon: 0xc084fc, tint: 0xf4ebff },
      { x: 44, z: -46, w: 14, h: 16.5, d: 12, neon: 0xff3da5, tint: 0xfeeff6 },
    ];

    towers.forEach((t) => {
      const wallMat = new THREE.MeshStandardMaterial({
        map: this.textures.artDecoFacade,
        color: t.tint,
        roughness: 0.62,
        metalness: 0.1,
      });
      const neonMat = new THREE.MeshStandardMaterial({
        color: t.neon,
        emissive: t.neon,
        emissiveIntensity: 1.25,
      });
      this.mapDisposables.push(wallMat, neonMat);

      // Подиум + основная башня + остеклённая корона + блоки кондиционеров
      this.addColliderBox(t.x, 2.2, t.z, t.w + 0.8, 4.4, t.d + 0.8, wallMat);
      this.addColliderBox(t.x, t.h / 2, t.z, t.w, t.h, t.d, wallMat);
      this.addColliderBox(t.x, t.h + 0.35, t.z, t.w + 0.4, 0.7, t.d + 0.4, glassMat, { camCollide: false });
      this.addColliderBox(t.x - t.w * 0.22, t.h + 1.15, t.z + t.d * 0.18, 2.2, 0.9, 1.8, steelMat);

      const ringGeo = new THREE.BoxGeometry(t.w + 0.55, 0.28, t.d + 0.55);
      const ring = new THREE.Mesh(ringGeo, neonMat);
      ring.position.set(t.x, t.h - 0.6, t.z);
      this.mapGroup.add(ring);
      this.mapDisposables.push(ringGeo);
    });

    // НОВЫЙ НЕОНОВЫЙ СКАЙБРИДЖ (воздушный переход на высоте y = 9.5 между башнями (-24,22) и (24,22))
    this.addColliderBox(0, 9.3, 22, 35.0, 0.45, 3.8, steelMat);
    this.addColliderBox(0, 10.0, 20.2, 35.0, 1.0, 0.25, glassMat);
    this.addColliderBox(0, 10.0, 23.8, 35.0, 1.0, 0.25, glassMat);
    const bridgeNeon = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.2,
    });
    const bTrim = new THREE.Mesh(new THREE.BoxGeometry(34.6, 0.16, 4.1), bridgeNeon);
    bTrim.position.set(0, 9.15, 22);
    this.mapGroup.add(bTrim);
    this.mapDisposables.push(bridgeNeon, bTrim.geometry);

    // Платформы-выходы со скайбриджа на башни + лестницы на оба уровня
    this.buildLadder(24, 0, 14.5, 15.1, 'z', ladderMat);
    this.buildLadder(-24, 0, 15.5, 15.1, 'z', ladderMat);
    this.buildLadder(-17.2, 0, 9.6, 22, 'x', ladderMat);
    this.buildLadder(17.2, 0, 9.6, 22, 'x', ladderMat);
  }

  private buildViceDowntownNeonPlaza(): void {
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf1e8e6, roughness: 0.45 });
    const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.35 });
    const waterPoolMat = new THREE.MeshPhysicalMaterial({
      color: 0x22d3ee,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.48,
      roughness: 0.1,
      clearcoat: 1.0,
    });
    const neonGold = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xfbbf24,
      emissiveIntensity: 1.25,
    });
    const neonPink = new THREE.MeshStandardMaterial({
      color: 0xff3da5,
      emissive: 0xff3da5,
      emissiveIntensity: 1.25,
    });

    // Центральный двухъярусный фонтан-плаза (x = 0, z = 4)
    this.addColliderBox(0, 0.32, 4, 10.4, 0.64, 10.4, marbleMat);
    const poolGeo = new THREE.BoxGeometry(8.8, 0.18, 8.8);
    const pool = new THREE.Mesh(poolGeo, waterPoolMat);
    pool.position.set(0, 0.7, 4);
    this.mapGroup.add(pool);
    this.addColliderBox(0, 1.55, 4, 2.2, 1.6, 2.2, marbleMat);
    const orbGeo = new THREE.OctahedronGeometry(0.9, 0);
    const orb = new THREE.Mesh(orbGeo, neonGold);
    orb.position.set(0, 3.2, 4);
    this.mapGroup.add(orb);
    this.rotatingOrbs.push(orb);

    // Открытая неоновая арка "CLUB MALIBU" с южной стороны площади (z = 16.5)
    this.addColliderBox(-6.5, 2.3, 16.5, 1.2, 4.6, 1.2, darkTrimMat);
    this.addColliderBox(6.5, 2.3, 16.5, 1.2, 4.6, 1.2, darkTrimMat);
    this.addColliderBox(0, 4.8, 16.5, 14.4, 0.9, 1.4, darkTrimMat);
    const marquee = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.36, 1.5), neonPink);
    marquee.position.set(0, 4.8, 16.5);
    this.mapGroup.add(marquee);

    // Контейнерный двор и укрытия в северо-западной и юго-восточной зонах
    const containerBlue = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.55, metalness: 0.4 });
    const containerPink = new THREE.MeshStandardMaterial({ color: 0xdb2777, roughness: 0.55, metalness: 0.4 });
    this.addColliderBox(-28, 1.35, -4, 2.6, 2.7, 6.2, containerBlue);
    this.addColliderBox(28, 1.35, -4, 2.6, 2.7, 6.2, containerPink);

    // Тактические мраморные парапеты вокруг площади
    [
      [-11, -7.5, 4.2, 1.1, 0.7],
      [11, -7.5, 4.2, 1.1, 0.7],
      [-11, 15.5, 4.2, 1.1, 0.7],
      [11, 15.5, 4.2, 1.1, 0.7],
      [-24, 6, 0.8, 1.15, 4.0],
      [24, 6, 0.8, 1.15, 4.0],
    ].forEach(([bx, bz, bw, bh, bd]) => {
      this.addColliderBox(bx, bh / 2, bz, bw, bh, bd, marbleMat);
    });

    // Неоновые фонари вдоль улиц
    [
      [-12, -14, Math.PI / 4, 0x22d3ee],
      [12, -14, -Math.PI / 4, 0xff3da5],
      [-30, 14, Math.PI / 2, 0xff3da5],
      [30, 14, -Math.PI / 2, 0x22d3ee],
    ].forEach(([lx, lz, yaw, col]) => {
      this.buildViceStreetLamp(lx, lz, yaw, col);
    });

    // Пальмы вдоль центральных улиц Даунтауна
    [
      [-14, -14],
      [14, -14],
      [-14, 24],
      [14, 24],
      [-35, 11],
      [35, 11],
      [-34, -40],
      [34, -40],
      [54, -26],
      [54, 16],
    ].forEach(([px, pz]) => {
      this.buildPalmTree(px, 0, pz, 7.6, 0.1);
    });

    this.mapDisposables.push(
      marbleMat,
      darkTrimMat,
      waterPoolMat,
      neonGold,
      neonPink,
      containerBlue,
      containerPink,
      poolGeo,
      orbGeo,
      marquee.geometry,
    );
  }

  // ==================== КАРТА 1: ЗИМНЯЯ ПЛОЩАДЬ ====================

  private buildPlazaTerrainAndZones(): void {
    const geo = new THREE.PlaneGeometry(360, 360, 96, 96);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      pos.setY(i, this.getGroundHeightAt(vx, vz));
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: this.textures.snowColor,
      roughness: 0.88,
      metalness: 0.02,
    });

    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.mapGroup.add(terrain);
    this.shootableWorldMeshes.push(terrain);
    this.mapDisposables.push(geo, mat);
  }

  private buildStreetsAndIcePlaza(): void {
    const roadMat = new THREE.MeshStandardMaterial({
      map: this.textures.asphaltColor,
      roughness: 0.72,
      metalness: 0.08,
    });

    const roadNsGeo = new THREE.PlaneGeometry(9.6, 178);
    roadNsGeo.rotateX(-Math.PI / 2);
    const roadNs = new THREE.Mesh(roadNsGeo, roadMat);
    roadNs.position.y = 0.025;
    roadNs.receiveShadow = true;
    this.mapGroup.add(roadNs);

    const roadEwGeo = new THREE.PlaneGeometry(178, 9.6);
    roadEwGeo.rotateX(-Math.PI / 2);
    const roadEw = new THREE.Mesh(roadEwGeo, roadMat);
    roadEw.position.y = 0.03;
    roadEw.receiveShadow = true;
    this.mapGroup.add(roadEw);

    const iceGeo = new THREE.CircleGeometry(11.5, 48);
    iceGeo.rotateX(-Math.PI / 2);
    const iceMat = new THREE.MeshPhysicalMaterial({
      map: this.textures.iceColor,
      roughness: 0.09,
      metalness: 0.08,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.45,
    });
    const iceDisc = new THREE.Mesh(iceGeo, iceMat);
    iceDisc.position.y = 0.045;
    iceDisc.receiveShadow = true;
    this.mapGroup.add(iceDisc);

    const curbMat = new THREE.MeshStandardMaterial({
      color: 0xdce8f7,
      roughness: 0.9,
      metalness: 0.0,
    });
    const curbAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    const curbGeo = new THREE.TorusGeometry(11.75, 0.28, 8, 18, Math.PI * 0.34);
    curbAngles.forEach((angle) => {
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.rotation.x = Math.PI / 2;
      curb.rotation.z = angle - Math.PI * 0.17;
      curb.position.y = 0.1;
      curb.receiveShadow = true;
      curb.castShadow = true;
      this.mapGroup.add(curb);
    });

    this.shootableWorldMeshes.push(roadNs, roadEw, iceDisc);
    this.mapDisposables.push(roadNsGeo, roadEwGeo, roadMat, iceGeo, iceMat, curbGeo, curbMat);
  }

  private buildBuildings(): void {
    const specs = [
      { x: -24, z: -22, w: 12, h: 11, d: 10, accent: 0x8f3a3a },
      { x: 25, z: 22, w: 13, h: 13, d: 11, accent: 0x35587a },
      { x: -26, z: 22, w: 11, h: 9.5, d: 12, accent: 0x3a6458 },
      { x: 26, z: -24, w: 12, h: 10.5, d: 10, accent: 0x735238 },
      { x: -48, z: -42, w: 14, h: 10, d: 12, accent: 0x35587a },
      { x: 50, z: 42, w: 15, h: 12, d: 12, accent: 0x8f3a3a },
      { x: -50, z: 44, w: 12, h: 14, d: 12, accent: 0x735238 },
      { x: 48, z: -44, w: 13, h: 9.5, d: 13, accent: 0x3a6458 },
    ];

    const wallMat = new THREE.MeshStandardMaterial({
      map: this.textures.buildingBrick,
      roughness: 0.78,
      metalness: 0.05,
    });
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x1e2736,
      roughness: 0.85,
      metalness: 0.12,
    });
    const snowRoofMat = new THREE.MeshStandardMaterial({
      color: 0xe6effa,
      roughness: 0.92,
      metalness: 0.02,
    });
    const metalTrimMat = new THREE.MeshStandardMaterial({
      color: 0x455368,
      roughness: 0.32,
      metalness: 0.78,
    });

    this.mapDisposables.push(wallMat, plinthMat, snowRoofMat, metalTrimMat);

    specs.forEach((b) => {
      const group = new THREE.Group();
      group.position.set(b.x, 0, b.z);

      const plinthGeo = new THREE.BoxGeometry(b.w + 0.35, 1.2, b.d + 0.35);
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.position.y = 0.6;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      group.add(plinth);

      const bodyGeo = new THREE.BoxGeometry(b.w, b.h - 1.2, b.d);
      const body = new THREE.Mesh(bodyGeo, wallMat);
      body.position.y = 1.2 + (b.h - 1.2) / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const roofTrimGeo = new THREE.BoxGeometry(b.w + 0.7, 0.35, b.d + 0.7);
      const roofTrim = new THREE.Mesh(roofTrimGeo, metalTrimMat);
      roofTrim.position.y = b.h + 0.15;
      roofTrim.castShadow = true;
      group.add(roofTrim);

      const roofSnowGeo = new THREE.BoxGeometry(b.w + 0.5, 0.5, b.d + 0.5);
      const roofSnow = new THREE.Mesh(roofSnowGeo, snowRoofMat);
      roofSnow.position.y = b.h + 0.52;
      roofSnow.castShadow = true;
      roofSnow.receiveShadow = true;
      group.add(roofSnow);

      const signDirX = b.x < 0 ? 1 : -1;
      const awningMat = new THREE.MeshStandardMaterial({
        color: b.accent,
        roughness: 0.55,
        metalness: 0.15,
      });
      const awningGeo = new THREE.BoxGeometry(2.2, 0.25, 4.4);
      const awning = new THREE.Mesh(awningGeo, awningMat);
      awning.position.set(signDirX * (b.w / 2 + 1.0), 3.1, 0);
      awning.castShadow = true;
      group.add(awning);

      const awSnowGeo = new THREE.BoxGeometry(2.1, 0.18, 4.3);
      const awSnow = new THREE.Mesh(awSnowGeo, snowRoofMat);
      awSnow.position.set(signDirX * (b.w / 2 + 1.0), 3.3, 0);
      group.add(awSnow);

      const ventGeo = new THREE.CylinderGeometry(0.45, 0.5, 1.6, 12);
      const vent = new THREE.Mesh(ventGeo, metalTrimMat);
      vent.position.set(-b.w * 0.2, b.h + 1.1, b.d * 0.2);
      vent.castShadow = true;
      group.add(vent);

      this.mapGroup.add(group);
      this.cameraCollisionMeshes.push(body, plinth);
      this.shootableWorldMeshes.push(body, plinth, roofTrim, roofSnow);
      this.mapDisposables.push(plinthGeo, bodyGeo, roofTrimGeo, roofSnowGeo, awningGeo, awSnowGeo, ventGeo, awningMat);

      this.colliders.push({
        minX: b.x - b.w / 2,
        maxX: b.x + b.w / 2,
        minY: 0,
        maxY: b.h + 0.78,
        minZ: b.z - b.d / 2,
        maxZ: b.z + b.d / 2,
      });
    });

    this.buildLadder(-17.85, 0, 11.78, -22, 'x', metalTrimMat);
    this.buildLadder(-48, 0, 10.78, -35.85, 'z', metalTrimMat);
    this.buildLadder(50, 0, 12.78, 35.85, 'z', metalTrimMat);
  }

  private buildFestiveGarlands(): void {
    const poles: Array<[number, number]> = [
      [-12.8, -12.8],
      [12.8, -12.8],
      [12.8, 12.8],
      [-12.8, 12.8],
      [-5.6, -32],
      [5.6, -32],
      [-5.6, 32],
      [5.6, 32],
      [-5.6, -58],
      [5.6, -58],
      [-5.6, 58],
      [5.6, 58],
    ];

    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x222c3a,
      roughness: 0.35,
      metalness: 0.82,
    });
    const lanternGlassMat = new THREE.MeshStandardMaterial({
      color: 0xffdf9e,
      emissive: 0xffa73d,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });

    const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 5.8, 10);
    const armGeo = new THREE.BoxGeometry(0.9, 0.1, 0.1);
    const headGeo = new THREE.CylinderGeometry(0.24, 0.16, 0.42, 8);
    this.mapDisposables.push(poleMat, lanternGlassMat, poleGeo, armGeo, headGeo);

    poles.forEach(([px, pz]) => {
      const g = new THREE.Group();
      g.position.set(px, 0, pz);

      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 2.9;
      pole.castShadow = true;
      g.add(pole);

      g.rotation.y = Math.atan2(-px, -pz);

      const arm = new THREE.Mesh(armGeo, poleMat);
      arm.position.set(0, 5.5, 0.4);
      arm.rotation.y = Math.PI / 2;
      g.add(arm);

      const head = new THREE.Mesh(headGeo, lanternGlassMat);
      head.position.set(0, 5.25, 0.72);
      g.add(head);

      this.mapGroup.add(g);
      this.colliders.push({
        minX: px - 0.25,
        maxX: px + 0.25,
        minY: 0,
        maxY: 5.8,
        minZ: pz - 0.25,
        maxZ: pz + 0.25,
      });
    });

    const pairs: Array<[number, number]> = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [4, 5],
      [6, 7],
      [8, 9],
      [10, 11],
    ];

    const cableMat = new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.8 });
    const bulbGeo = new THREE.SphereGeometry(0.095, 8, 8);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const totalBulbs = pairs.length * 14;
    const bulbInstanced = new THREE.InstancedMesh(bulbGeo, bulbMat, totalBulbs);
    const dummy = new THREE.Object3D();
    const bulbColors = [new THREE.Color(0xffbe55), new THREE.Color(0xff7d45), new THREE.Color(0x9ce2ff)];
    let bulbIdx = 0;

    pairs.forEach(([aIdx, bIdx]) => {
      const a = poles[aIdx];
      const b = poles[bIdx];
      const pts: THREE.Vector3[] = [];
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = THREE.MathUtils.lerp(a[0], b[0], t);
        const z = THREE.MathUtils.lerp(a[1], b[1], t);
        const sag = Math.sin(t * Math.PI) * 1.15;
        pts.push(new THREE.Vector3(x, 5.4 - sag, z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.TubeGeometry(curve, 18, 0.024, 5, false);
      const tube = new THREE.Mesh(tubeGeo, cableMat);
      this.mapGroup.add(tube);
      this.mapDisposables.push(tubeGeo);

      for (let k = 1; k <= 14; k++) {
        const p = curve.getPoint(k / 15);
        dummy.position.set(p.x, p.y - 0.09, p.z);
        dummy.updateMatrix();
        bulbInstanced.setMatrixAt(bulbIdx, dummy.matrix);
        bulbInstanced.setColorAt(bulbIdx, bulbColors[bulbIdx % bulbColors.length]);
        bulbIdx++;
      }
    });

    bulbInstanced.instanceMatrix.needsUpdate = true;
    if (bulbInstanced.instanceColor) bulbInstanced.instanceColor.needsUpdate = true;
    bulbInstanced.computeBoundingSphere();
    this.mapGroup.add(bulbInstanced);
    this.mapDisposables.push(cableMat, bulbGeo, bulbMat);
  }

  private buildCoverPropsAndWatchtower(): void {
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodPlanks,
      roughness: 0.82,
      metalness: 0.04,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x6e7b8c,
      roughness: 0.9,
      metalness: 0.05,
    });
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xe4effb,
      roughness: 0.92,
    });
    const ladderSteelMat = new THREE.MeshStandardMaterial({
      color: 0x3b4758,
      roughness: 0.38,
      metalness: 0.78,
    });

    const deckGroup = new THREE.Group();
    const deckGeo = new THREE.BoxGeometry(6.5, 0.4, 5.2);
    const deck = new THREE.Mesh(deckGeo, woodMat);
    deck.position.set(20, 2.1, -15.5);
    deck.castShadow = true;
    deck.receiveShadow = true;
    deckGroup.add(deck);

    const postGeo = new THREE.BoxGeometry(0.32, 2.1, 0.32);
    [
      [17.1, -13.2],
      [22.9, -13.2],
      [17.1, -17.8],
      [22.9, -17.8],
    ].forEach(([px, pz]) => {
      const post = new THREE.Mesh(postGeo, woodMat);
      post.position.set(px, 1.05, pz);
      post.castShadow = true;
      deckGroup.add(post);
    });

    const railGeo = new THREE.BoxGeometry(6.5, 0.95, 0.24);
    const rail = new THREE.Mesh(railGeo, woodMat);
    rail.position.set(20, 2.75, -13.0);
    rail.castShadow = true;
    deckGroup.add(rail);

    const rampLen = 5.4;
    const rampGeo = new THREE.BoxGeometry(2.8, 0.25, rampLen);
    const ramp = new THREE.Mesh(rampGeo, woodMat);
    ramp.position.set(20, 1.05, -20.6);
    ramp.rotation.x = -Math.atan2(2.1, 5.0);
    ramp.castShadow = true;
    ramp.receiveShadow = true;
    deckGroup.add(ramp);

    this.mapGroup.add(deckGroup);
    this.cameraCollisionMeshes.push(deck, rail);
    this.shootableWorldMeshes.push(deck, rail, ramp);

    this.colliders.push(
      { minX: 16.75, maxX: 23.25, minY: 0, maxY: 2.3, minZ: -18.1, maxZ: -12.9 },
      { minX: 16.75, maxX: 23.25, minY: 2.3, maxY: 3.25, minZ: -13.15, maxZ: -12.85 },
      {
        minX: 18.6,
        maxX: 21.4,
        minY: 0,
        maxY: 2.3,
        minZ: -23.1,
        maxZ: -18.1,
        isRamp: true,
        rampAxis: 'z',
        rampMinY: 0,
        rampMaxY: 2.3,
      },
    );

    this.buildLadder(16.6, 0, 2.3, -15.5, 'x', ladderSteelMat);

    const crates: Array<[number, number, number]> = [
      [-10.5, -6.5, 1.35],
      [-9.1, -6.2, 1.05],
      [9.8, 6.2, 1.4],
      [8.5, -8.5, 1.25],
      [-8.5, 9.2, 1.3],
    ];
    crates.forEach(([cx, cz, size]) => {
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      const cGeo = new THREE.BoxGeometry(size, size, size);
      const box = new THREE.Mesh(cGeo, woodMat);
      box.position.y = size / 2;
      box.castShadow = true;
      box.receiveShadow = true;
      g.add(box);

      const capGeo = new THREE.BoxGeometry(size * 0.96, 0.08, size * 0.96);
      const cap = new THREE.Mesh(capGeo, snowMat);
      cap.position.y = size + 0.04;
      g.add(cap);

      this.mapGroup.add(g);
      this.cameraCollisionMeshes.push(box);
      this.shootableWorldMeshes.push(box);
      this.mapDisposables.push(cGeo, capGeo);

      this.colliders.push({
        minX: cx - size / 2,
        maxX: cx + size / 2,
        minY: 0,
        maxY: size + 0.08,
        minZ: cz - size / 2,
        maxZ: cz + size / 2,
      });
    });

    const barriers: Array<[number, number, number]> = [
      [5.5, -13.5, 0],
      [-5.5, 13.5, 0],
      [13.5, -5.5, Math.PI / 2],
      [-13.5, 5.5, Math.PI / 2],
      [6.2, -38, 0],
      [-6.2, 38, 0],
      [38, 6.2, Math.PI / 2],
      [-38, -6.2, Math.PI / 2],
      [0, -64, 0],
      [0, 64, 0],
    ];
    const barGeo = new THREE.BoxGeometry(3.2, 1.0, 0.7);
    barriers.forEach(([bx, bz, rot]) => {
      const m = new THREE.Mesh(barGeo, concreteMat);
      m.position.set(bx, 0.5, bz);
      m.rotation.y = rot;
      m.castShadow = true;
      m.receiveShadow = true;
      this.mapGroup.add(m);
      this.cameraCollisionMeshes.push(m);
      this.shootableWorldMeshes.push(m);

      const hw = rot === 0 ? 1.6 : 0.35;
      const hd = rot === 0 ? 0.35 : 1.6;
      this.colliders.push({
        minX: bx - hw,
        maxX: bx + hw,
        minY: 0,
        maxY: 1.0,
        minZ: bz - hd,
        maxZ: bz + hd,
      });
    });

    this.mapDisposables.push(woodMat, concreteMat, snowMat, ladderSteelMat, deckGeo, postGeo, railGeo, rampGeo, barGeo);
  }

  private buildSnowmen(): void {
    const spots: Array<[number, number, number]> = [
      [-12.2, 12.2, 0.6],
      [12.4, -12.4, -2.2],
      [-14.5, -13.5, 1.1],
    ];
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xedf4fc, roughness: 0.9 });
    const scarfMat = new THREE.MeshStandardMaterial({ color: 0xb8333a, roughness: 0.75 });
    const hatMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.6 });
    const carrotMat = new THREE.MeshStandardMaterial({ color: 0xe67e22, roughness: 0.6 });

    const s1 = new THREE.SphereGeometry(0.65, 16, 12);
    const s2 = new THREE.SphereGeometry(0.46, 16, 12);
    const s3 = new THREE.SphereGeometry(0.32, 16, 12);
    const scarfGeo = new THREE.TorusGeometry(0.35, 0.08, 8, 16);
    const brimGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.06, 14);
    const crownGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.36, 14);
    const noseGeo = new THREE.ConeGeometry(0.05, 0.28, 8);
    noseGeo.rotateX(Math.PI / 2);

    this.mapDisposables.push(snowMat, scarfMat, hatMat, carrotMat, s1, s2, s3, scarfGeo, brimGeo, crownGeo, noseGeo);

    spots.forEach(([x, z, rot]) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rot;

      const b1 = new THREE.Mesh(s1, snowMat);
      b1.position.y = 0.55;
      b1.castShadow = true;
      g.add(b1);

      const b2 = new THREE.Mesh(s2, snowMat);
      b2.position.y = 1.38;
      b2.castShadow = true;
      g.add(b2);

      const b3 = new THREE.Mesh(s3, snowMat);
      b3.position.y = 1.98;
      b3.castShadow = true;
      g.add(b3);

      const scarf = new THREE.Mesh(scarfGeo, scarfMat);
      scarf.rotation.x = Math.PI / 2;
      scarf.position.y = 1.7;
      g.add(scarf);

      const brim = new THREE.Mesh(brimGeo, hatMat);
      brim.position.y = 2.24;
      g.add(brim);

      const crown = new THREE.Mesh(crownGeo, hatMat);
      crown.position.y = 2.42;
      g.add(crown);

      const nose = new THREE.Mesh(noseGeo, carrotMat);
      nose.position.set(0, 1.98, 0.38);
      g.add(nose);

      this.mapGroup.add(g);
      this.shootableWorldMeshes.push(b1, b2, b3);
      this.colliders.push({
        minX: x - 0.65,
        maxX: x + 0.65,
        minY: 0,
        maxY: 2.3,
        minZ: z - 0.65,
        maxZ: z + 0.65,
      });
    });
  }

  private buildPerimeterForest(skipRoads = true, innerRadius = 74): void {
    const treeCoords: Array<[number, number, number]> = [];
    for (let i = 0; i < 150; i++) {
      const angle = (i / 150) * Math.PI * 2 + (i % 5) * 0.03;
      const dist = innerRadius + ((i * 23) % 56);
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      if (skipRoads && (Math.abs(x) < 7.5 || Math.abs(z) < 7.5)) continue;
      const scale = 0.85 + ((i * 7) % 10) * 0.055;
      treeCoords.push([x, z, scale]);
    }

    const count = treeCoords.length;
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.2, 8);
    trunkGeo.translate(0, 1.1, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 0.92 });

    const foliageGeo = new THREE.ConeGeometry(1.75, 4.4, 9);
    foliageGeo.translate(0, 3.8, 0);
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });

    const snowCapGeo = new THREE.ConeGeometry(1.38, 2.5, 9);
    snowCapGeo.translate(0, 5.05, 0);
    const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xddeaf8, roughness: 0.94 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const foliage = new THREE.InstancedMesh(foliageGeo, foliageMat, count);
    const caps = new THREE.InstancedMesh(snowCapGeo, snowCapMat, count);
    trunks.castShadow = true;
    foliage.castShadow = true;
    caps.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const basePineColor = new THREE.Color();

    treeCoords.forEach(([tx, tz, sc], idx) => {
      const gy = this.getGroundHeightAt(tx, tz);
      dummy.position.set(tx, gy, tz);
      dummy.rotation.y = (idx * 1.1) % (Math.PI * 2);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();

      trunks.setMatrixAt(idx, dummy.matrix);
      foliage.setMatrixAt(idx, dummy.matrix);
      caps.setMatrixAt(idx, dummy.matrix);

      basePineColor.setRGB(
        0.11 + (idx % 4) * 0.014,
        0.24 + (idx % 5) * 0.018,
        0.2 + (idx % 3) * 0.02,
      );
      foliage.setColorAt(idx, basePineColor);

      if (Math.abs(tx) < SNOW_WORLD_SIZE && Math.abs(tz) < SNOW_WORLD_SIZE) {
        this.colliders.push({
          minX: tx - 0.55,
          maxX: tx + 0.55,
          minY: gy,
          maxY: gy + 5.0,
          minZ: tz - 0.55,
          maxZ: tz + 0.55,
        });
      }
    });

    trunks.instanceMatrix.needsUpdate = true;
    foliage.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    foliage.computeBoundingSphere();
    caps.computeBoundingSphere();

    this.mapGroup.add(trunks, foliage, caps);
    this.mapDisposables.push(trunkGeo, trunkMat, foliageGeo, foliageMat, snowCapGeo, snowCapMat);
  }

  // ==================== КАРТА 2: ГОРНАЯ БАЗА «ПИК» ====================

  private buildMountainTerrainAndZones(): void {
    const geo = new THREE.PlaneGeometry(360, 360, 96, 96);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      pos.setY(i, this.getGroundHeightAt(vx, vz));
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: this.textures.snowColor,
      color: 0xd9e8fa,
      roughness: 0.9,
      metalness: 0.02,
    });
    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.mapGroup.add(terrain);
    this.shootableWorldMeshes.push(terrain);
    this.mapDisposables.push(geo, mat);
  }

  private buildMountainHelipadAndIce(): void {
    const concreteMat = new THREE.MeshStandardMaterial({
      map: this.textures.asphaltColor,
      color: 0x8090a6,
      roughness: 0.8,
      metalness: 0.08,
    });
    const padGeo = new THREE.CylinderGeometry(8.5, 9.2, 0.48, 8);
    const pad = new THREE.Mesh(padGeo, concreteMat);
    pad.position.set(0, 0.24, 0);
    pad.receiveShadow = true;
    pad.castShadow = true;
    this.mapGroup.add(pad);
    this.shootableWorldMeshes.push(pad);

    this.colliders.push({
      minX: -8.3,
      maxX: 8.3,
      minY: 0,
      maxY: 0.48,
      minZ: -8.3,
      maxZ: 8.3,
    });

    const paintMat = new THREE.MeshBasicMaterial({ color: 0xf4b942 });
    const hBarGeo = new THREE.BoxGeometry(0.55, 0.04, 4.4);
    const hCrossGeo = new THREE.BoxGeometry(2.8, 0.04, 0.55);
    const hLeft = new THREE.Mesh(hBarGeo, paintMat);
    hLeft.position.set(-1.35, 0.5, 0);
    const hRight = new THREE.Mesh(hBarGeo, paintMat);
    hRight.position.set(1.35, 0.5, 0);
    const hMid = new THREE.Mesh(hCrossGeo, paintMat);
    hMid.position.set(0, 0.5, 0);
    this.mapGroup.add(hLeft, hRight, hMid);

    const iceGeo = new THREE.PlaneGeometry(92, 8.2);
    iceGeo.rotateX(-Math.PI / 2);
    const iceMat = new THREE.MeshPhysicalMaterial({
      map: this.textures.iceColor,
      roughness: 0.09,
      metalness: 0.08,
      clearcoat: 0.94,
      clearcoatRoughness: 0.08,
    });
    const ice = new THREE.Mesh(iceGeo, iceMat);
    ice.position.set(0, 0.04, 16);
    ice.receiveShadow = true;
    this.mapGroup.add(ice);
    this.shootableWorldMeshes.push(ice);

    this.mapDisposables.push(concreteMat, padGeo, paintMat, hBarGeo, hCrossGeo, iceGeo, iceMat);
  }

  private buildMountainTowersAndBridge(): void {
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x334154,
      roughness: 0.42,
      metalness: 0.72,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodPlanks,
      roughness: 0.78,
      metalness: 0.05,
    });
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xe6f0fb,
      roughness: 0.92,
    });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff9f43,
      emissive: 0xff9f43,
      emissiveIntensity: 1.3,
    });
    this.mapDisposables.push(steelMat, deckMat, snowMat, beaconMat);

    [-15, 15].forEach((tx) => {
      const tz = -12;
      [
        [-2.4, -2.4],
        [2.4, -2.4],
        [-2.4, 2.4],
        [2.4, 2.4],
      ].forEach(([ox, oz]) => {
        this.addColliderBox(tx + ox, 3.0, tz + oz, 0.45, 6.0, 0.45, steelMat);
      });

      this.addColliderBox(tx, 6.0, tz, 5.4, 0.36, 5.4, deckMat);
      this.addColliderBox(tx, 6.68, tz - 2.55, 5.4, 1.0, 0.25, steelMat);
      const outerX = tx < 0 ? tx - 2.55 : tx + 2.55;
      this.addColliderBox(outerX, 6.68, tz, 0.25, 1.0, 5.1, steelMat);

      [
        [-2.4, -2.4],
        [2.4, -2.4],
        [-2.4, 2.4],
        [2.4, 2.4],
      ].forEach(([ox, oz]) => {
        this.addColliderBox(tx + ox, 7.85, tz + oz, 0.25, 3.3, 0.25, steelMat, { camCollide: false });
      });
      this.addColliderBox(tx, 9.65, tz, 5.8, 0.32, 5.8, steelMat);
      this.addColliderBox(tx, 9.9, tz, 5.4, 0.2, 5.4, snowMat, { camCollide: false });

      const beaconGeo = new THREE.SphereGeometry(0.24, 10, 8);
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(tx, 10.22, tz);
      this.mapGroup.add(beacon);
      this.mapDisposables.push(beaconGeo);

      this.buildLadder(tx, 0, 6.25, tz + 2.8, 'z', steelMat);
    });

    this.addColliderBox(0, 6.0, -12, 24.6, 0.36, 2.6, deckMat);
    this.addColliderBox(0, 6.62, -13.18, 24.6, 0.88, 0.22, steelMat);
    this.addColliderBox(0, 6.62, -10.82, 24.6, 0.88, 0.22, steelMat);
  }

  private buildMountainBunkerAndContainers(): void {
    const bunkerMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.88,
      metalness: 0.14,
    });
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xe6f0fb,
      roughness: 0.92,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x3b4758,
      roughness: 0.42,
      metalness: 0.72,
    });

    this.addColliderBox(-21, 1.75, 2, 7.6, 3.5, 6.2, bunkerMat);
    this.addColliderBox(-21, 3.62, 2, 7.2, 0.24, 5.8, snowMat, { camCollide: false });
    this.buildLadder(-17.1, 0, 3.8, 2, 'x', steelMat);

    this.addColliderBox(44, 2.2, -28, 9.0, 4.4, 8.0, bunkerMat);
    this.addColliderBox(44, 4.5, -28, 8.6, 0.22, 7.6, snowMat, { camCollide: false });
    this.buildLadder(39.4, 0, 4.6, -28, 'x', steelMat);

    this.addColliderBox(-46, 2.6, -24, 12.0, 5.2, 9.0, bunkerMat);
    this.addColliderBox(-46, 5.32, -24, 11.4, 0.24, 8.4, snowMat, { camCollide: false });
    this.buildLadder(-39.9, 0, 5.45, -24, 'x', steelMat);

    const containers = [
      { x: 18, z: 4, w: 2.6, h: 2.7, d: 6.2, color: 0x8f2d38 },
      { x: 11, z: 24, w: 6.2, h: 2.7, d: 2.6, color: 0x2b4c7e },
      { x: -11, z: 24, w: 5.8, h: 2.7, d: 2.6, color: 0x3a6458 },
      { x: 34, z: 34, w: 6.4, h: 2.8, d: 2.7, color: 0x8f2d38 },
      { x: -34, z: 34, w: 2.7, h: 2.8, d: 6.4, color: 0x2b4c7e },
    ];

    containers.forEach((c) => {
      const mat = new THREE.MeshStandardMaterial({
        color: c.color,
        roughness: 0.58,
        metalness: 0.45,
      });
      this.addColliderBox(c.x, c.h / 2, c.z, c.w, c.h, c.d, mat);
      this.addColliderBox(c.x, c.h + 0.08, c.z, c.w * 0.94, 0.16, c.d * 0.94, snowMat, { camCollide: false });
      this.mapDisposables.push(mat);
    });

    this.mapDisposables.push(bunkerMat, snowMat, steelMat);
  }

  private buildMountainCratesAndForest(): void {
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodPlanks,
      roughness: 0.82,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x526072,
      roughness: 0.92,
      metalness: 0.05,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x6f7d8f,
      roughness: 0.88,
    });

    const crates: Array<[number, number, number]> = [
      [-6.5, 4.5, 1.3],
      [6.5, -4.5, 1.35],
      [0, -18, 1.4],
      [-5.5, -7.5, 1.2],
      [5.5, 7.5, 1.2],
      [26, -16, 1.5],
      [-28, 18, 1.5],
    ];
    crates.forEach(([x, z, s]) => {
      this.addColliderBox(x, s / 2, z, s, s, s, woodMat);
    });

    [
      [0, 9.8, 4.0, 0.95, 0.7],
      [0, -9.8, 4.0, 0.95, 0.7],
      [10.2, 0, 0.7, 0.95, 3.6],
      [-10.2, 0, 0.7, 0.95, 3.6],
    ].forEach(([bx, bz, bw, bh, bd]) => {
      this.addColliderBox(bx, bh / 2, bz, bw, bh, bd, concreteMat);
    });

    const rockGeo = new THREE.DodecahedronGeometry(2.8, 0);
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2 + 0.25;
      const dist = 54 + (i % 3) * 6;
      const rx = Math.cos(ang) * dist;
      const rz = Math.sin(ang) * dist;
      const gy = this.getGroundHeightAt(rx, rz);
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.set(rx, gy + 1.1, rz);
      rock.scale.set(1.2, 0.85, 1.1);
      rock.rotation.set(i * 0.4, i * 0.7, 0);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.mapGroup.add(rock);
      this.shootableWorldMeshes.push(rock);
      this.cameraCollisionMeshes.push(rock);
      this.colliders.push({
        minX: rx - 2.1,
        maxX: rx + 2.1,
        minY: gy,
        maxY: gy + 2.9,
        minZ: rz - 2.1,
        maxZ: rz + 2.1,
      });
    }

    this.mapDisposables.push(woodMat, rockMat, concreteMat, rockGeo);
    this.buildPerimeterForest(false, 72);
  }

  private buildPracticeTargets(targetCoords: Array<[number, number, number, number?]>): void {
    const standGeo = new THREE.CylinderGeometry(0.08, 0.1, 1.3, 8);
    const standMat = new THREE.MeshStandardMaterial({ color: 0x263140, roughness: 0.5, metalness: 0.6 });
    const bodyGeo = new THREE.BoxGeometry(0.54, 0.84, 0.12);
    const limbGeo = new THREE.BoxGeometry(0.16, 0.66, 0.11);
    const headGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.14, 14);
    headGeo.rotateX(Math.PI / 2);

    this.mapDisposables.push(standGeo, standMat, bodyGeo, limbGeo, headGeo);

    targetCoords.forEach(([x, z, rot, yBase = 0], i) => {
      const g = new THREE.Group();
      g.position.set(x, yBase, z);
      g.rotation.y = rot;

      const stand = new THREE.Mesh(standGeo, standMat);
      stand.position.y = 0.65;
      stand.castShadow = true;
      g.add(stand);

      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x3b6088,
        roughness: 0.45,
        metalness: 0.25,
      });
      const limbMat = new THREE.MeshStandardMaterial({
        color: 0x4f647d,
        roughness: 0.52,
        metalness: 0.2,
      });
      const headMat = new THREE.MeshStandardMaterial({
        color: 0xd94848,
        roughness: 0.4,
        metalness: 0.25,
      });

      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 1.25;
      body.castShadow = true;
      body.userData = { targetId: `target_${i}`, zone: 'body' };
      g.add(body);

      const leftLimb = new THREE.Mesh(limbGeo, limbMat);
      leftLimb.position.set(-0.39, 1.22, 0);
      leftLimb.castShadow = true;
      leftLimb.userData = { targetId: `target_${i}`, zone: 'limb' };
      g.add(leftLimb);

      const rightLimb = new THREE.Mesh(limbGeo, limbMat);
      rightLimb.position.set(0.39, 1.22, 0);
      rightLimb.castShadow = true;
      rightLimb.userData = { targetId: `target_${i}`, zone: 'limb' };
      g.add(rightLimb);

      const head = new THREE.Mesh(headGeo, headMat);
      head.position.y = 1.88;
      head.castShadow = true;
      head.userData = { targetId: `target_${i}`, zone: 'head' };
      g.add(head);

      this.mapGroup.add(g);
      this.targets.push({
        id: `target_${i}`,
        group: g,
        headMesh: head,
        bodyMesh: body,
        limbMeshes: [leftLimb, rightLimb],
        hp: 100,
        maxHp: 100,
        knockdownTimer: 0,
        hitFlash: 0,
        wobble: 0,
      });
      this.mapDisposables.push(bodyMat, headMat, limbMat);
    });
  }

  public buildSnowfall(quality: GraphicsQuality): void {
    if (this.snowPoints) {
      this.scene.remove(this.snowPoints);
      this.snowPoints.geometry.dispose();
      (this.snowPoints.material as THREE.Material).dispose();
      this.snowPoints = null;
    }

    this.snowCount = quality === 'low' ? 600 : quality === 'medium' ? 1400 : 2500;
    const positions = new Float32Array(this.snowCount * 3);
    const speeds = new Float32Array(this.snowCount);

    for (let i = 0; i < this.snowCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 68;
      positions[i * 3 + 1] = Math.random() * 24;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 68;
      speeds[i] = 1.8 + Math.random() * 2.4;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const vice = isViceCityMap(this.currentMapId);
    const mat = new THREE.PointsMaterial({
      size: vice ? 0.16 : 0.22,
      color: vice ? 0xffd08a : 0xffffff,
      map: this.textures.snowflakeSprite,
      transparent: true,
      opacity: vice ? 0.42 : 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.snowPositions = positions;
    this.snowSpeeds = speeds;
    this.snowPoints = new THREE.Points(geo, mat);
    this.snowPoints.frustumCulled = false;
    this.scene.add(this.snowPoints);
  }

  public setGraphicsQuality(quality: GraphicsQuality, isSoftwareGl: boolean, renderer: THREE.WebGLRenderer): void {
    this.buildSnowfall(quality);
    if (this.sunLight) {
      this.sunLight.castShadow = !isSoftwareGl && quality !== 'low';
    }
    renderer.shadowMap.enabled = !isSoftwareGl && quality !== 'low';
  }

  public setBlizzardLevel(level: number): void {
    this.blizzardLevel = THREE.MathUtils.clamp(level, 0.08, 1.0);
    if (isViceCityMap(this.currentMapId)) return;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = 0.0068 + this.blizzardLevel * 0.0075;
    }
  }

  public triggerTargetHit(
    targetId: string,
    zone: 'head' | 'body' | 'limb',
    damage: number,
  ): { destroyed: boolean; remainingHp: number } {
    const t = this.targets.find((item) => item.id === targetId);
    if (!t || t.knockdownTimer > 0) return { destroyed: false, remainingHp: 0 };

    t.hp = Math.max(0, t.hp - damage);
    t.hitFlash = 0.22;
    t.wobble = zone === 'head' ? 0.52 : 0.26;

    if (t.hp <= 0) {
      t.knockdownTimer = 3.0;
      return { destroyed: true, remainingHp: 0 };
    }
    return { destroyed: false, remainingHp: t.hp };
  }

  public update(
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    camera?: THREE.Camera,
  ): void {
    const vice = isViceCityMap(this.currentMapId);
    if (this.skyMat) {
      this.skyMat.uniforms.uTime.value = elapsed;
    }

    if (this.sunFlareMat && this.sunFlareMesh) {
      this.sunFlareMat.uniforms.uTime.value = elapsed;
      this.sunFlareMesh.visible = this.sunGlareEnabled;
      const basePos = camera ? camera.position : new THREE.Vector3(playerX, 2, playerZ);
      this.sunFlareMesh.position.copy(basePos).addScaledVector(this.sunDir, 220);
      if (camera) {
        this.sunFlareMesh.quaternion.copy(camera.quaternion);
      }
    }

    for (const wMat of this.waterMats) {
      wMat.uniforms.uTime.value = elapsed;
      wMat.uniforms.uSunDir.value.copy(this.sunDir);
    }

    for (const u of this.shaderTimeUniforms) {
      u.value = elapsed;
    }

    for (const orb of this.rotatingOrbs) {
      orb.rotation.y = elapsed * 1.15;
      orb.position.y = 3.2 + Math.sin(elapsed * 2.2) * 0.14;
    }

    // Привязка теневой камеры солнца к игроку с квантованием под тексель (чёткие тени рядом!)
    if (this.sunLight) {
      const texel = (46 * 2) / 2048;
      const sx = Math.round(playerX / texel) * texel;
      const sz = Math.round(playerZ / texel) * texel;
      this.sunLight.target.position.set(sx, 0, sz);
      this.sunLight.position.set(
        sx + this.sunDir.x * 86,
        this.sunDir.y * 86,
        sz + this.sunDir.z * 86,
      );
      this.sunLight.target.updateMatrixWorld();
    }

    // Лёгкое покачивание крон пальм на океанском бризе
    for (let i = 0; i < this.palmCrowns.length; i++) {
      const crown = this.palmCrowns[i];
      crown.rotation.z = Math.sin(elapsed * 1.4 + i * 0.9) * 0.045;
      crown.rotation.x = Math.cos(elapsed * 1.1 + i * 0.7) * 0.03;
    }

    if (this.snowPositions && this.snowSpeeds && this.snowPoints) {
      const posAttr = this.snowPoints.geometry.attributes.position as THREE.BufferAttribute;
      const windX = vice ? Math.sin(elapsed * 0.45) * 0.65 : Math.sin(elapsed * 0.35) * 1.6 + this.blizzardLevel * 2.2;
      const windZ = vice ? Math.cos(elapsed * 0.35) * 0.45 : Math.cos(elapsed * 0.27) * 1.1;
      const fallMult = vice ? 0.14 : 1.0;

      for (let i = 0; i < this.snowCount; i++) {
        const idx = i * 3;
        this.snowPositions[idx] += (windX + Math.sin(elapsed * 1.8 + i) * 0.35) * dt;
        this.snowPositions[idx + 1] -= this.snowSpeeds[i] * fallMult * dt;
        this.snowPositions[idx + 2] += (windZ + Math.cos(elapsed * 1.5 + i) * 0.35) * dt;

        if (this.snowPositions[idx + 1] < 0) {
          this.snowPositions[idx + 1] = 22 + Math.random() * 3;
          this.snowPositions[idx] = playerX + (Math.random() - 0.5) * 68;
          this.snowPositions[idx + 2] = playerZ + (Math.random() - 0.5) * 68;
        }
        if (this.snowPositions[idx] - playerX > 34) this.snowPositions[idx] -= 68;
        else if (this.snowPositions[idx] - playerX < -34) this.snowPositions[idx] += 68;

        if (this.snowPositions[idx + 2] - playerZ > 34) this.snowPositions[idx + 2] -= 68;
        else if (this.snowPositions[idx + 2] - playerZ < -34) this.snowPositions[idx + 2] += 68;
      }
      posAttr.needsUpdate = true;
    }

    for (const t of this.targets) {
      if (t.hitFlash > 0) {
        t.hitFlash = Math.max(0, t.hitFlash - dt);
        (t.bodyMesh.material as THREE.MeshStandardMaterial).emissive.setHex(t.hitFlash > 0 ? 0xff9f43 : 0x000000);
        (t.headMesh.material as THREE.MeshStandardMaterial).emissive.setHex(t.hitFlash > 0 ? 0xff4757 : 0x000000);
      }

      if (t.knockdownTimer > 0) {
        t.knockdownTimer = Math.max(0, t.knockdownTimer - dt);
        t.group.rotation.x = THREE.MathUtils.damp(t.group.rotation.x, -Math.PI / 2.05, 12, dt);
        if (t.knockdownTimer <= 0) {
          t.hp = t.maxHp;
        }
      } else if (t.wobble > 0.001) {
        t.group.rotation.x = Math.sin(elapsed * 28) * t.wobble;
        t.wobble = THREE.MathUtils.damp(t.wobble, 0, 8, dt);
      } else {
        t.group.rotation.x = THREE.MathUtils.damp(t.group.rotation.x, 0, 12, dt);
      }
    }
  }

  public dispose(): void {
    this.clearMapGeometry();
    this.textures.dispose();
    if (this.snowPoints) {
      this.snowPoints.geometry.dispose();
      (this.snowPoints.material as THREE.Material).dispose();
    }
    this.persistentDisposables.forEach((d) => d.dispose());
  }
}
