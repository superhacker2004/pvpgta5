import * as THREE from 'three';
import {
  type BackpackStyle,
  type CharacterAppearance,
  DEFAULT_APPEARANCE,
  EMOTES,
  type EmoteId,
  type GlassesStyle,
  type HatStyle,
  type PlayerPose,
  type TeamId,
  type TorsoStyle,
} from '../../shared/protocol.ts';
import type { AttachmentId, WeaponId } from '../../shared/weapons.ts';

let sharedShadowTex: THREE.CanvasTexture | null = null;
function getCharacterShadowTexture(): THREE.CanvasTexture {
  if (sharedShadowTex) return sharedShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(48, 48, 6, 48, 48, 46);
  grad.addColorStop(0, 'rgba(6, 10, 20, 0.72)');
  grad.addColorStop(0.55, 'rgba(8, 14, 28, 0.34)');
  grad.addColorStop(1, 'rgba(8, 14, 28, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 96, 96);
  sharedShadowTex = new THREE.CanvasTexture(canvas);
  sharedShadowTex.needsUpdate = true;
  return sharedShadowTex;
}

export interface BuiltWeaponModel {
  group: THREE.Group;
  muzzleTip: THREE.Object3D;
  ejectionPort: THREE.Object3D;
  laserOrigin: THREE.Object3D;
}

export function buildWeaponModel(
  weaponId: WeaponId,
  attachments: readonly AttachmentId[] = [],
): BuiltWeaponModel {
  const gun = new THREE.Group();

  const receiverMat = new THREE.MeshStandardMaterial({
    color: weaponId === 'hevik_osv' ? 0x1b222c : 0x222933,
    roughness: 0.36,
    metalness: 0.84,
  });
  const polymerMat = new THREE.MeshStandardMaterial({
    color: weaponId === 'sv_iney' ? 0x3b4d3f : 0x35404f,
    roughness: 0.72,
    metalness: 0.16,
  });
  const winterWrapMat = new THREE.MeshStandardMaterial({
    color: 0xdbe6f2,
    roughness: 0.85,
    metalness: 0.05,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xb7c6d9,
    roughness: 0.25,
    metalness: 0.92,
  });
  const lensMat = new THREE.MeshBasicMaterial({ color: 0xff5a3c });

  const muzzleTip = new THREE.Object3D();
  const ejectionPort = new THREE.Object3D();
  const laserOrigin = new THREE.Object3D();

  const hasOptic = attachments.includes('optic');
  const hasSuppressor = attachments.includes('suppressor');
  const hasLaser = attachments.includes('laser') || weaponId === 'hevik_osv';
  const hasExtMag = attachments.includes('extended_mag');

  if (weaponId === 'ice_pick') {
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.36, 0.036), polymerMat);
    shaft.position.set(0, 0.02, -0.08);
    shaft.rotation.x = 0.22;
    gun.add(shaft);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.14, 0.042), winterWrapMat);
    grip.position.set(0, -0.09, -0.055);
    grip.rotation.x = 0.22;
    gun.add(grip);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.042, 0.22), chromeMat);
    head.position.set(0, 0.2, -0.15);
    head.rotation.x = 0.28;
    gun.add(head);

    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.12, 4), chromeMat);
    spike.rotation.x = -Math.PI / 2 + 0.25;
    spike.position.set(0, 0.18, -0.29);
    gun.add(spike);

    muzzleTip.position.set(0, 0.18, -0.32);
    ejectionPort.position.set(0, 0.05, -0.1);
    laserOrigin.position.set(0, 0.18, -0.2);
    gun.add(muzzleTip, ejectionPort, laserOrigin);
    return { group: gun, muzzleTip, ejectionPort, laserOrigin };
  }

  if (weaponId === 'pya_grach' || weaponId === 'rsh_buran') {
    const isRevolver = weaponId === 'rsh_buran';
    const slide = new THREE.Mesh(
      new THREE.BoxGeometry(isRevolver ? 0.042 : 0.034, isRevolver ? 0.058 : 0.042, isRevolver ? 0.28 : 0.21),
      isRevolver ? chromeMat : receiverMat,
    );
    slide.position.set(0, 0.02, -0.07);
    gun.add(slide);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.048), polymerMat);
    grip.position.set(0, -0.045, 0.01);
    grip.rotation.x = 0.22;
    gun.add(grip);

    if (isRevolver) {
      const cylinder = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.028, 0.068, 10),
        receiverMat,
      );
      cylinder.rotation.x = Math.PI / 2;
      cylinder.position.set(0, 0.012, -0.055);
      gun.add(cylinder);
    }

    let barrelEndZ = isRevolver ? -0.22 : -0.18;
    if (hasSuppressor) {
      const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.13, 10), polymerMat);
      supp.rotation.x = Math.PI / 2;
      supp.position.set(0, 0.02, barrelEndZ - 0.06);
      gun.add(supp);
      barrelEndZ -= 0.12;
    }

    if (hasOptic) {
      const miniOptic = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.026, 0.045), receiverMat);
      miniOptic.position.set(0, 0.055, -0.05);
      gun.add(miniOptic);
    }

    if (hasLaser) {
      const laserBox = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.022, 0.05), polymerMat);
      laserBox.position.set(0, -0.012, -0.14);
      gun.add(laserBox);
    }

    muzzleTip.position.set(0, 0.02, barrelEndZ - 0.02);
    ejectionPort.position.set(0.024, 0.03, -0.04);
    laserOrigin.position.set(0, -0.012, -0.16);
    gun.add(muzzleTip, ejectionPort, laserOrigin);
    return { group: gun, muzzleTip, ejectionPort, laserOrigin };
  }

  if (weaponId === 'arbalet_yastreb') {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.068, 0.46), receiverMat);
    rail.position.set(0, 0.015, -0.14);
    gun.add(rail);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.1, 0.2), polymerMat);
    stock.position.set(0, -0.01, 0.14);
    gun.add(stock);

    const prod = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.032, 0.045), polymerMat);
    prod.position.set(0, 0.025, -0.35);
    gun.add(prod);

    const stringGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.44, 6);
    stringGeo.rotateZ(Math.PI / 2);
    const bowstring = new THREE.Mesh(stringGeo, chromeMat);
    bowstring.position.set(0, 0.028, -0.2);
    gun.add(bowstring);

    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.34, 6), chromeMat);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(0, 0.042, -0.26);
    gun.add(bolt);

    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.045, 4), lensMat);
    tip.rotation.x = -Math.PI / 2;
    tip.position.set(0, 0.042, -0.45);
    gun.add(tip);

    if (hasOptic) {
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.16, 10), receiverMat);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0, 0.075, -0.06);
      gun.add(scope);
    }

    muzzleTip.position.set(0, 0.042, -0.46);
    ejectionPort.position.set(0.03, 0.03, -0.08);
    laserOrigin.position.set(0, 0.015, -0.37);
    gun.add(muzzleTip, ejectionPort, laserOrigin);
    return { group: gun, muzzleTip, ejectionPort, laserOrigin };
  }

  const isHeavy = weaponId === 'hevik_osv';
  const isLmg = weaponId === 'pkm_buran';
  const isSniper = weaponId === 'sv_iney' || isHeavy;
  const isSmg = weaponId === 'pp_vityaz';
  const isShotgun = weaponId === 'saiga_metel';

  const bodyLen = isHeavy ? 0.52 : isLmg ? 0.45 : isSniper ? 0.44 : isSmg ? 0.25 : 0.36;
  const bodyW = isHeavy ? 0.082 : isLmg ? 0.078 : isShotgun ? 0.072 : 0.062;
  const bodyH = isHeavy ? 0.115 : isLmg ? 0.105 : 0.092;

  const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyLen), receiverMat);
  gun.add(body);

  const handguardLen = isHeavy ? 0.3 : isSmg ? 0.14 : 0.24;
  const handguard = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW * 0.9, bodyH * 0.72, handguardLen),
    isSniper ? polymerMat : winterWrapMat,
  );
  handguard.position.set(0, 0.008, -bodyLen * 0.5 - handguardLen * 0.38);
  gun.add(handguard);

  const barrelLen = isHeavy ? 0.52 : isLmg ? 0.38 : isSniper ? 0.42 : isSmg ? 0.14 : 0.24;
  const barrelRadius = isHeavy ? 0.024 : isShotgun ? 0.02 : isLmg ? 0.017 : 0.013;
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelRadius, barrelRadius, barrelLen, 10),
    receiverMat,
  );
  barrel.rotation.x = Math.PI / 2;
  const barrelStartZ = -bodyLen * 0.5 - handguardLen * 0.6;
  barrel.position.set(0, 0.016, barrelStartZ - barrelLen * 0.5);
  gun.add(barrel);

  let muzzleZ = barrelStartZ - barrelLen;

  if (isHeavy || isLmg) {
    if (isHeavy) {
      const brake = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.055, 0.11), chromeMat);
      brake.position.set(0, 0.016, muzzleZ - 0.04);
      gun.add(brake);
      muzzleZ -= 0.09;
    }

    const bipodL = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.18, 6), polymerMat);
    bipodL.position.set(-0.04, -0.07, -0.34);
    bipodL.rotation.z = 0.25;
    const bipodR = bipodL.clone();
    bipodR.position.x = 0.04;
    bipodR.rotation.z = -0.25;
    gun.add(bipodL, bipodR);
  }

  if (hasSuppressor) {
    const suppLen = isHeavy ? 0.2 : 0.16;
    const suppressor = new THREE.Mesh(
      new THREE.CylinderGeometry(barrelRadius + 0.012, barrelRadius + 0.012, suppLen, 12),
      polymerMat,
    );
    suppressor.rotation.x = Math.PI / 2;
    suppressor.position.set(0, 0.016, muzzleZ - suppLen * 0.45);
    gun.add(suppressor);
    muzzleZ -= suppLen * 0.9;
  }

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.105, 0.22), polymerMat);
  stock.position.set(0, -0.01, bodyLen * 0.5 + 0.09);
  gun.add(stock);

  if (isLmg) {
    const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.15), polymerMat);
    ammoBox.position.set(-0.03, -0.11, -0.04);
    gun.add(ammoBox);
  } else {
    const magH = (isShotgun ? 0.19 : isSmg ? 0.21 : isSniper ? 0.1 : 0.16) * (hasExtMag ? 1.38 : 1.0);
    const magDepth = isShotgun ? 0.095 : isHeavy ? 0.11 : isSmg ? 0.042 : 0.068;
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, magH, magDepth), polymerMat);
    mag.position.set(0, -magH * 0.5 - 0.03, -0.04);
    mag.rotation.x = isSmg ? -0.1 : 0.16;
    gun.add(mag);
  }

  if (isSniper || hasOptic) {
    const scopeLen = isSniper ? 0.26 : 0.16;
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, scopeLen, 12), receiverMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, bodyH * 0.5 + 0.036, -0.02);
    gun.add(scope);

    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 6), lensMat);
    lens.position.set(0, bodyH * 0.5 + 0.036, -0.02 - scopeLen * 0.5);
    gun.add(lens);
  } else {
    const opticBase = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.038, 0.08), receiverMat);
    opticBase.position.set(0, bodyH * 0.5 + 0.02, -0.02);
    gun.add(opticBase);

    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.005, 6, 6), lensMat);
    dot.position.set(0, bodyH * 0.5 + 0.025, -0.025);
    gun.add(dot);
  }

  if (hasLaser) {
    const peq = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.085), polymerMat);
    peq.position.set(bodyW * 0.5 + 0.016, 0.012, barrelStartZ + 0.04);
    const emitter = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 6), lensMat);
    emitter.position.set(bodyW * 0.5 + 0.016, 0.012, barrelStartZ - 0.004);
    gun.add(peq, emitter);
    laserOrigin.position.set(bodyW * 0.5 + 0.016, 0.012, barrelStartZ - 0.01);
  } else {
    laserOrigin.position.set(0, 0.016, muzzleZ);
  }

  muzzleTip.position.set(0, 0.016, muzzleZ - 0.02);
  ejectionPort.position.set(bodyW * 0.5 + 0.015, 0.025, -0.02);
  gun.add(muzzleTip, ejectionPort, laserOrigin);

  return { group: gun, muzzleTip, ejectionPort, laserOrigin };
}

export class CharacterRig {
  public readonly root = new THREE.Group();
  public readonly bodyPivot = new THREE.Group();
  public readonly headHitbox: THREE.Mesh;
  public readonly torsoHitbox: THREE.Mesh;
  public readonly limbHitboxes: THREE.Mesh[] = [];
  public muzzleTip: THREE.Object3D;
  public laserOrigin: THREE.Object3D;

  private readonly rollPivot = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly torsoDetailSlot = new THREE.Group();
  private readonly backpackSlot = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly hatSlot = new THREE.Group();
  private readonly glassesSlot = new THREE.Group();
  private readonly leftArmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly leftElbowPivot = new THREE.Group();
  private readonly rightElbowPivot = new THREE.Group();
  private readonly leftLegPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();
  private readonly leftKneePivot = new THREE.Group();
  private readonly rightKneePivot = new THREE.Group();
  private readonly weaponHoldPivot = new THREE.Group();
  private readonly danceAuraGroup = new THREE.Group();
  private readonly danceRingMat: THREE.MeshBasicMaterial;
  private readonly danceOuterRingMat: THREE.MeshBasicMaterial;

  // Материалы каждой части тела персонажа для фулл-кастомизации
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly jacketMat: THREE.MeshStandardMaterial;
  private readonly pantsMat: THREE.MeshStandardMaterial;
  private readonly bootsMat: THREE.MeshStandardMaterial;
  private readonly glovesMat: THREE.MeshStandardMaterial;
  private readonly scarfMat: THREE.MeshStandardMaterial;
  private readonly hatMat: THREE.MeshStandardMaterial;
  private readonly backpackMat: THREE.MeshStandardMaterial;
  private readonly furMat: THREE.MeshStandardMaterial;
  private readonly visorMat: THREE.MeshPhysicalMaterial;
  private readonly goggleMat: THREE.MeshPhysicalMaterial;
  private readonly neonMat: THREE.MeshStandardMaterial;

  private weaponMount = new THREE.Group();
  private currentWeaponId: WeaponId = 'ak_winter';
  private currentWeaponKey = '';
  private currentAppearance: CharacterAppearance = { ...DEFAULT_APPEARANCE };
  private currentHatStyle: HatStyle = 'beanie';
  private currentGlassesStyle: GlassesStyle = 'ski_goggles';
  private currentTorsoStyle: TorsoStyle = 'parka';
  private currentBackpackStyle: BackpackStyle = 'tactical';
  private nameSprite: THREE.Sprite | null = null;
  private animPhase = 0;
  private wasRolling = false;
  private wasEmoting = false;

  constructor(
    jacketColor = DEFAULT_APPEARANCE.jacketColor,
    playerId = 'local',
    label?: string,
    hatStyle: HatStyle = DEFAULT_APPEARANCE.hatStyle,
    appearance?: CharacterAppearance,
  ) {
    this.root.add(this.bodyPivot);

    // Центр кувырка на высоте пояса (y = 0.72)
    this.rollPivot.position.set(0, 0.72, 0);
    this.bodyPivot.add(this.rollPivot);

    const app: CharacterAppearance = appearance
      ? { ...DEFAULT_APPEARANCE, ...appearance }
      : { ...DEFAULT_APPEARANCE, jacketColor, hatStyle };
    this.currentAppearance = app;

    this.skinMat = new THREE.MeshStandardMaterial({ color: app.skinTone, roughness: 0.65 });
    this.jacketMat = new THREE.MeshStandardMaterial({ color: app.jacketColor, roughness: 0.72, metalness: 0.05 });
    this.pantsMat = new THREE.MeshStandardMaterial({ color: app.pantsColor, roughness: 0.85 });
    this.bootsMat = new THREE.MeshStandardMaterial({ color: app.bootsColor, roughness: 0.68, metalness: 0.16 });
    this.glovesMat = new THREE.MeshStandardMaterial({ color: app.glovesColor, roughness: 0.66, metalness: 0.1 });
    this.scarfMat = new THREE.MeshStandardMaterial({ color: app.scarfColor, roughness: 0.82 });
    this.hatMat = new THREE.MeshStandardMaterial({ color: app.hatColor, roughness: 0.82, metalness: 0.1 });
    this.backpackMat = new THREE.MeshStandardMaterial({ color: app.backpackColor, roughness: 0.72, metalness: 0.15 });
    this.furMat = new THREE.MeshStandardMaterial({ color: 0xc5cedb, roughness: 0.94 });
    this.visorMat = new THREE.MeshPhysicalMaterial({
      color: 0x9be2ff,
      roughness: 0.12,
      metalness: 0.2,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.78,
    });
    this.goggleMat = new THREE.MeshPhysicalMaterial({
      color: 0xff8c3b,
      roughness: 0.14,
      metalness: 0.35,
      clearcoat: 1.0,
    });
    this.neonMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.15,
      roughness: 0.2,
    });

    // Мягкая контактная тень под ногами персонажа
    const contactShadowGeo = new THREE.PlaneGeometry(1.02, 1.02);
    contactShadowGeo.rotateX(-Math.PI / 2);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: getCharacterShadowTexture(),
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    contactShadow.position.y = 0.025;
    this.root.add(contactShadow);

    // Голографическое кольцо на полу во время танца/эмоции
    this.danceRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.danceOuterRingMat = new THREE.MeshBasicMaterial({
      color: 0xf472b6,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.76, 32), this.danceRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.04;
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.06, 32), this.danceOuterRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.05;
    this.danceAuraGroup.add(innerRing, outerRing);
    this.danceAuraGroup.visible = false;
    this.root.add(this.danceAuraGroup);

    // 1. Ноги с коленями (бедро + голень + ботинок)
    const thighGeo = new THREE.BoxGeometry(0.185, 0.42, 0.205);
    const shinGeo = new THREE.BoxGeometry(0.165, 0.36, 0.185);
    const bootGeo = new THREE.BoxGeometry(0.195, 0.16, 0.28);

    const buildLeg = (hipPivot: THREE.Group, kneePivot: THREE.Group, xOffset: number) => {
      hipPivot.position.set(xOffset, 0.14, 0);
      const thigh = new THREE.Mesh(thighGeo, this.pantsMat);
      thigh.position.y = -0.21;
      thigh.castShadow = true;
      thigh.userData = { playerId, zone: 'limb' };
      this.limbHitboxes.push(thigh);
      hipPivot.add(thigh);

      kneePivot.position.set(0, -0.4, 0);
      const shin = new THREE.Mesh(shinGeo, this.pantsMat);
      shin.position.y = -0.18;
      shin.castShadow = true;
      shin.userData = { playerId, zone: 'limb' };
      this.limbHitboxes.push(shin);

      const boot = new THREE.Mesh(bootGeo, this.bootsMat);
      boot.position.set(0, -0.38, -0.04);
      boot.castShadow = true;
      kneePivot.add(shin, boot);
      hipPivot.add(kneePivot);
      this.rollPivot.add(hipPivot);
    };
    buildLeg(this.leftLegPivot, this.leftKneePivot, -0.13);
    buildLeg(this.rightLegPivot, this.rightKneePivot, 0.13);

    // 2. Торс + слот стиля торса + слот рюкзака
    this.torso.position.set(0, 0.46, 0);
    this.rollPivot.add(this.torso);

    const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.64, 0.28), this.jacketMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    torsoMesh.userData = { playerId, zone: 'body' };
    this.torso.add(torsoMesh);
    this.torsoHitbox = torsoMesh;

    this.torso.add(this.torsoDetailSlot, this.backpackSlot);

    // 3. Голова + очки/визоры + шапка/причёска
    this.headGroup.position.set(0, 0.48, 0);
    this.torso.add(this.headGroup);

    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.26, 0.25), this.skinMat);
    headMesh.castShadow = true;
    headMesh.userData = { playerId, zone: 'head' };
    this.headGroup.add(headMesh);
    this.headHitbox = headMesh;

    // Небольшие детали лица (глаза + брови, если нет глухих очков)
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x151922 });
    const eyeGeo = new THREE.BoxGeometry(0.036, 0.025, 0.015);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.055, 0.025, -0.124);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.055;
    this.headGroup.add(eyeL, eyeR);

    this.headGroup.add(this.glassesSlot, this.hatSlot);

    // 4. Руки с локтевыми суставами + узел оружия
    const upperArmGeo = new THREE.BoxGeometry(0.135, 0.29, 0.135);
    const forearmGeo = new THREE.BoxGeometry(0.12, 0.27, 0.12);
    const gloveGeo = new THREE.BoxGeometry(0.115, 0.115, 0.115);

    const buildArm = (shoulderPivot: THREE.Group, elbowPivot: THREE.Group, xOffset: number) => {
      shoulderPivot.position.set(xOffset, 0.22, 0.02);
      shoulderPivot.rotation.order = 'YXZ';
      const upper = new THREE.Mesh(upperArmGeo, this.jacketMat);
      upper.position.y = -0.13;
      upper.castShadow = true;
      upper.userData = { playerId, zone: 'limb' };
      this.limbHitboxes.push(upper);
      shoulderPivot.add(upper);

      elbowPivot.position.set(0, -0.25, 0);
      elbowPivot.rotation.order = 'YXZ';
      const forearm = new THREE.Mesh(forearmGeo, this.jacketMat);
      forearm.position.y = -0.12;
      forearm.castShadow = true;
      forearm.userData = { playerId, zone: 'limb' };
      this.limbHitboxes.push(forearm);

      const glove = new THREE.Mesh(gloveGeo, this.glovesMat);
      glove.position.y = -0.26;
      elbowPivot.add(forearm, glove);
      shoulderPivot.add(elbowPivot);
      this.torso.add(shoulderPivot);
    };

    buildArm(this.leftArmPivot, this.leftElbowPivot, -0.31);
    buildArm(this.rightArmPivot, this.rightElbowPivot, 0.31);

    this.weaponHoldPivot.position.set(0.14, 0.12, -0.32);
    this.weaponHoldPivot.rotation.order = 'YXZ';
    this.weaponMount.rotation.set(0, 0, 0);
    this.weaponHoldPivot.add(this.weaponMount);
    this.torso.add(this.weaponHoldPivot);

    const initial = buildWeaponModel('ak_winter', []);
    this.weaponMount.add(initial.group);
    this.muzzleTip = initial.muzzleTip;
    this.laserOrigin = initial.laserOrigin;
    this.currentWeaponKey = 'ak_winter:';

    this.setTorsoStyle(app.torsoStyle, true);
    this.setBackpackStyle(app.backpackStyle, true);
    this.setGlassesStyle(app.glassesStyle, true);
    this.setHatStyle(app.hatStyle, true);

    if (label) {
      this.setLabel(label);
    }
  }

  public applyAppearance(app: CharacterAppearance): void {
    const merged: CharacterAppearance = { ...DEFAULT_APPEARANCE, ...app };
    this.currentAppearance = merged;
    this.skinMat.color.set(merged.skinTone);
    this.jacketMat.color.set(merged.jacketColor);
    this.pantsMat.color.set(merged.pantsColor);
    this.bootsMat.color.set(merged.bootsColor);
    this.glovesMat.color.set(merged.glovesColor);
    this.scarfMat.color.set(merged.scarfColor);
    this.hatMat.color.set(merged.hatColor);
    this.backpackMat.color.set(merged.backpackColor);

    this.setTorsoStyle(merged.torsoStyle);
    this.setBackpackStyle(merged.backpackStyle);
    this.setGlassesStyle(merged.glassesStyle);
    this.setHatStyle(merged.hatStyle);
  }

  public setWeapon(weaponId: WeaponId, attachments: readonly AttachmentId[]): void {
    const key = `${weaponId}:${[...attachments].sort().join(',')}`;
    if (key === this.currentWeaponKey) return;
    this.currentWeaponKey = key;
    this.currentWeaponId = weaponId;

    while (this.weaponMount.children.length > 0) {
      this.weaponMount.remove(this.weaponMount.children[0]);
    }
    const built = buildWeaponModel(weaponId, attachments);
    this.weaponMount.add(built.group);
    this.muzzleTip = built.muzzleTip;
    this.laserOrigin = built.laserOrigin;
  }

  public getHitboxes(): THREE.Object3D[] {
    return [this.headHitbox, this.torsoHitbox, ...this.limbHitboxes];
  }

  public setJacketColor(hex: string): void {
    this.jacketMat.color.set(hex);
  }

  public setTeamAccent(team: TeamId): void {
    if (team === 'blue') this.scarfMat.color.setHex(0x2563eb);
    else if (team === 'red') this.scarfMat.color.setHex(0xdc2626);
    else this.scarfMat.color.set(this.currentAppearance.scarfColor);
  }

  private clearSlot(slot: THREE.Group): void {
    while (slot.children.length > 0) {
      const child = slot.children[0];
      slot.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    }
  }

  public setTorsoStyle(style: TorsoStyle, force = false): void {
    if (!force && style === this.currentTorsoStyle) return;
    this.currentTorsoStyle = style;
    this.clearSlot(this.torsoDetailSlot);

    if (style === 'parka') {
      const vest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.31), this.pantsMat);
      vest.position.y = 0.02;
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.055, 8, 14), this.scarfMat);
      scarf.rotation.x = Math.PI / 2;
      scarf.position.set(0, 0.32, 0);
      const furCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.1, 12), this.furMat);
      furCollar.position.set(0, 0.29, 0.02);
      this.torsoDetailSlot.add(vest, scarf, furCollar);
    } else if (style === 'tactical') {
      const armor = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.44, 0.32), this.pantsMat);
      armor.position.y = 0.05;
      const pouchL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.08), this.scarfMat);
      pouchL.position.set(-0.14, -0.05, -0.17);
      const pouchR = pouchL.clone();
      pouchR.position.x = 0.14;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.045, 8, 14), this.scarfMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0.32, 0);
      this.torsoDetailSlot.add(armor, pouchL, pouchR, collar);
    } else if (style === 'hawaiian') {
      // Открытый гавайский воротник + полоса галстука/майки
      const tee = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.04), this.skinMat);
      tee.position.set(0, 0.15, -0.132);
      const lapelL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.26, 0.045), this.scarfMat);
      lapelL.position.set(-0.09, 0.19, -0.138);
      lapelL.rotation.z = -0.25;
      const lapelR = lapelL.clone();
      lapelR.position.x = 0.09;
      lapelR.rotation.z = 0.25;
      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.495, 0.075, 0.295), this.bootsMat);
      belt.position.set(0, -0.28, 0);
      this.torsoDetailSlot.add(tee, lapelL, lapelR, belt);
    } else if (style === 'hoodie') {
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.045), this.scarfMat);
      pocket.position.set(0, -0.15, -0.138);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.18), this.jacketMat);
      hood.position.set(0, 0.3, 0.16);
      hood.rotation.x = 0.35;
      this.torsoDetailSlot.add(pocket, hood);
    }
  }

  public setBackpackStyle(style: BackpackStyle, force = false): void {
    if (!force && style === this.currentBackpackStyle) return;
    this.currentBackpackStyle = style;
    this.clearSlot(this.backpackSlot);

    if (style === 'tactical') {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.17), this.backpackMat);
      pack.position.set(0, 0.03, 0.21);
      pack.castShadow = true;
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.07), this.scarfMat);
      pocket.position.set(0, -0.08, 0.3);
      this.backpackSlot.add(pack, pocket);
    } else if (style === 'duffel') {
      const bag = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.48, 12), this.backpackMat);
      bag.rotation.z = 0.85;
      bag.position.set(0, 0.02, 0.22);
      bag.castShadow = true;
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.32), this.bootsMat);
      strap.rotation.z = 0.85;
      strap.position.set(0, 0.02, 0);
      this.backpackSlot.add(bag, strap);
    } else if (style === 'jetpack') {
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.12), this.backpackMat);
      core.position.set(0, 0.05, 0.2);
      const tankL = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.42, 12), this.backpackMat);
      tankL.position.set(-0.14, 0.04, 0.24);
      const tankR = tankL.clone();
      tankR.position.x = 0.14;
      const glowL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.08, 10), this.neonMat);
      glowL.position.set(-0.14, -0.19, 0.24);
      const glowR = glowL.clone();
      glowR.position.x = 0.14;
      this.backpackSlot.add(core, tankL, tankR, glowL, glowR);
    }
  }

  public setGlassesStyle(style: GlassesStyle, force = false): void {
    if (!force && style === this.currentGlassesStyle) return;
    this.currentGlassesStyle = style;
    this.clearSlot(this.glassesSlot);

    if (style === 'ski_goggles') {
      const g = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.076, 0.055), this.goggleMat);
      g.position.set(0, 0.03, -0.126);
      this.glassesSlot.add(g);
    } else if (style === 'aviators') {
      const darkMat = new THREE.MeshPhysicalMaterial({
        color: 0x0b1018,
        roughness: 0.1,
        metalness: 0.75,
        clearcoat: 1.0,
      });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c542, roughness: 0.25, metalness: 0.9 });
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.018, 0.03), goldMat);
      bridge.position.set(0, 0.042, -0.13);
      const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.062, 0.028), darkMat);
      l1.position.set(-0.06, 0.022, -0.132);
      const l2 = l1.clone();
      l2.position.x = 0.06;
      this.glassesSlot.add(bridge, l1, l2);
    } else if (style === 'neon_visor') {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.066, 0.05), this.neonMat);
      frame.position.set(0, 0.028, -0.132);
      this.glassesSlot.add(frame);
    }
  }

  public setHatStyle(hatStyle: HatStyle, force = false): void {
    if (!force && hatStyle === this.currentHatStyle) return;
    this.currentHatStyle = hatStyle;
    this.clearSlot(this.hatSlot);

    if (hatStyle === 'none') {
      return;
    }

    if (hatStyle === 'ushanka') {
      const crown = new THREE.Mesh(new THREE.BoxGeometry(0.285, 0.16, 0.285), this.hatMat);
      crown.position.y = 0.11;
      const frontFlap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.055), this.furMat);
      frontFlap.position.set(0, 0.12, -0.145);
      const earL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.21, 0.14), this.furMat);
      earL.position.set(-0.148, 0.01, 0.01);
      const earR = earL.clone();
      earR.position.x = 0.148;
      this.hatSlot.add(crown, frontFlap, earL, earR);
    } else if (hatStyle === 'helmet') {
      const dome = new THREE.Mesh(new THREE.BoxGeometry(0.295, 0.15, 0.305), this.hatMat);
      dome.position.y = 0.115;
      const topRidge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.24), this.hatMat);
      topRidge.position.y = 0.2;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.088, 0.045), this.visorMat);
      visor.position.set(0, 0.035, -0.15);
      this.hatSlot.add(dome, topRidge, visor);
    } else if (hatStyle === 'balaclava') {
      const mask = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.275, 0.265), this.hatMat);
      mask.position.y = 0.002;
      this.hatSlot.add(mask);
    } else if (hatStyle === 'cap') {
      const crown = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.12, 0.27), this.hatMat);
      crown.position.y = 0.115;
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.028, 0.16), this.hatMat);
      brim.position.set(0, 0.082, -0.17);
      this.hatSlot.add(crown, brim);
    } else if (hatStyle === 'pompadour') {
      // Ретро-причёска Вайс-Сити
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.1, 0.27), this.hatMat);
      base.position.set(0, 0.12, 0.01);
      const wave = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.11, 0.22), this.hatMat);
      wave.position.set(0, 0.165, -0.055);
      wave.rotation.x = -0.22;
      this.hatSlot.add(base, wave);
    } else if (hatStyle === 'visor_cap') {
      const hair = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.08, 0.255), this.bootsMat);
      hair.position.set(0, 0.125, 0);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.275, 0.055, 0.275), this.hatMat);
      band.position.y = 0.085;
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 0.17), this.visorMat);
      brim.position.set(0, 0.07, -0.17);
      this.hatSlot.add(hair, band, brim);
    } else {
      const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), this.hatMat);
      beanie.position.y = 0.095;
      beanie.scale.set(1, 0.8, 1);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.148, 0.06, 12), this.hatMat);
      cuff.position.y = 0.085;
      this.hatSlot.add(beanie, cuff);
    }
  }

  public setLabel(text: string): void {
    if (this.nameSprite) {
      this.root.remove(this.nameSprite);
      (this.nameSprite.material as THREE.SpriteMaterial).map?.dispose();
      this.nameSprite.material.dispose();
    }
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(10, 18, 34, 0.72)';
    ctx.fillRect(16, 12, 224, 40);
    ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 32);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(0, 2.15, 0);
    sprite.scale.set(1.5, 0.38, 1);
    this.root.add(sprite);
    this.nameSprite = sprite;
  }

  public updateAnimation(
    dt: number,
    pose: PlayerPose,
    speedRatio: number,
    pitch: number,
    isAiming: boolean,
    rollProgress: number,
    peekOffset = 0,
    emoteId: EmoteId | null = null,
    emoteTime = 0,
    isDead = false,
  ): void {
    // 1. Поза смерти
    if (isDead) {
      this.weaponHoldPivot.visible = false;
      this.danceAuraGroup.visible = false;
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, -0.58, 10, dt);
      this.bodyPivot.position.z = THREE.MathUtils.damp(this.bodyPivot.position.z, 0.4, 10, dt);
      this.rollPivot.rotation.x = THREE.MathUtils.damp(this.rollPivot.rotation.x, -1.52, 10, dt);
      this.rollPivot.rotation.y = THREE.MathUtils.damp(this.rollPivot.rotation.y, 0.25, 10, dt);
      this.leftArmPivot.rotation.set(-0.3, -0.6, -0.65);
      this.rightArmPivot.rotation.set(-0.2, 0.5, 0.7);
      this.leftLegPivot.rotation.set(0.15, 0, -0.18);
      this.rightLegPivot.rotation.set(-0.1, 0, 0.22);
      return;
    }

    // 2. Анимации танцев / эмоций в стиле Fortnite
    if (emoteId) {
      this.weaponHoldPivot.visible = false;
      this.danceAuraGroup.visible = true;
      const spec = EMOTES[emoteId];
      this.danceRingMat.color.set(spec.accentColor);
      this.danceAuraGroup.rotation.y += dt * 1.9;
      const pulse = 1 + Math.sin(emoteTime * 8) * 0.08;
      this.danceAuraGroup.scale.set(pulse, 1, pulse);

      const beat = (emoteTime * spec.bpm) / 60 * Math.PI;
      this.wasEmoting = true;
      this.bodyPivot.rotation.z = 0;

      if (emoteId === 'floss') {
        const s = Math.sin(beat * 2);
        const dir = Math.sin(beat) >= 0 ? 1 : -1;
        this.bodyPivot.position.set(s * 0.14, Math.abs(Math.cos(beat * 2)) * 0.05, 0);
        this.rollPivot.rotation.set(0.06, 0, -s * 0.14);
        this.leftLegPivot.rotation.set(0.05, 0, -0.16);
        this.rightLegPivot.rotation.set(0.05, 0, 0.16);
        this.leftKneePivot.rotation.set(-0.12, 0, 0);
        this.rightKneePivot.rotation.set(-0.12, 0, 0);

        this.leftArmPivot.rotation.set(dir * 0.55, s * 0.5, -0.45 - s * 0.65);
        this.rightArmPivot.rotation.set(-dir * 0.55, s * 0.5, 0.45 - s * 0.65);
        this.leftElbowPivot.rotation.set(0.18, 0, 0);
        this.rightElbowPivot.rotation.set(0.18, 0, 0);
        this.headGroup.rotation.set(0.08, s * 0.22, -s * 0.1);
      } else if (emoteId === 'hype') {
        const bounce = Math.abs(Math.sin(beat * 2));
        const side = Math.sin(beat);
        this.bodyPivot.position.set(side * 0.09, bounce * 0.16 - 0.08, 0);
        this.rollPivot.rotation.set(-0.14, side * 0.18, side * 0.1);
        this.leftLegPivot.rotation.set(0.42 + Math.max(0, side) * 0.35, 0, -0.1);
        this.rightLegPivot.rotation.set(0.42 + Math.max(0, -side) * 0.35, 0, 0.1);
        this.leftKneePivot.rotation.set(-0.75, 0, 0);
        this.rightKneePivot.rotation.set(-0.75, 0, 0);

        this.leftArmPivot.rotation.set(1.3 + side * 0.5, -0.35, -0.4);
        this.rightArmPivot.rotation.set(1.3 - side * 0.5, 0.35, 0.4);
        this.leftElbowPivot.rotation.set(1.1, 0, 0);
        this.rightElbowPivot.rotation.set(1.1, 0, 0);
        this.headGroup.rotation.set(Math.sin(beat * 2) * 0.24, 0, 0);
      } else if (emoteId === 'take_the_l') {
        const hop = Math.sin(beat * 2);
        const legSwitch = Math.sin(beat);
        this.bodyPivot.position.set(0, Math.abs(hop) * 0.14, 0);
        this.rollPivot.rotation.set(0.08, legSwitch * 0.15, -legSwitch * 0.14);
        this.leftLegPivot.rotation.set(legSwitch > 0 ? 1.05 : -0.15, 0, -0.12);
        this.rightLegPivot.rotation.set(legSwitch <= 0 ? 1.05 : -0.15, 0, 0.12);
        this.leftKneePivot.rotation.set(legSwitch > 0 ? -0.35 : -0.15, 0, 0);
        this.rightKneePivot.rotation.set(legSwitch <= 0 ? -0.35 : -0.15, 0, 0);

        // Правая рука ко лбу в форме "L", левая на поясе
        this.rightArmPivot.rotation.set(2.2, 0.35, 0.45);
        this.rightElbowPivot.rotation.set(1.45, 0.25, 0);
        this.leftArmPivot.rotation.set(-0.1, 0, -0.68);
        this.leftElbowPivot.rotation.set(1.2, 0, 0);
        this.headGroup.rotation.set(-0.08, legSwitch * 0.18, 0.12);
      } else if (emoteId === 'shuffle') {
        const step = Math.sin(beat * 2);
        const glide = Math.sin(beat);
        this.bodyPivot.position.set(glide * 0.24, Math.abs(step) * 0.08, 0);
        this.rollPivot.rotation.set(-0.08, glide * 0.35, -glide * 0.12);
        this.leftLegPivot.rotation.set(step * 0.65, 0, -0.15);
        this.rightLegPivot.rotation.set(-step * 0.65, 0, 0.15);
        this.leftKneePivot.rotation.set(step > 0 ? -0.85 : -0.12, 0, 0);
        this.rightKneePivot.rotation.set(step < 0 ? -0.85 : -0.12, 0, 0);

        this.leftArmPivot.rotation.set(0.55 - step * 0.45, -0.35, -0.32);
        this.rightArmPivot.rotation.set(0.55 + step * 0.45, 0.35, 0.32);
        this.leftElbowPivot.rotation.set(1.15, 0, 0);
        this.rightElbowPivot.rotation.set(1.15, 0, 0);
        this.headGroup.rotation.set(0.05, -glide * 0.25, 0);
      } else if (emoteId === 'breakdance') {
        // Низкий фриз-спин: приседание и эффектное вращение тела
        this.bodyPivot.position.set(0, -0.28 + Math.abs(Math.sin(beat)) * 0.08, 0);
        this.rollPivot.rotation.set(-0.42, emoteTime * 6.2, Math.sin(beat) * 0.25);
        this.leftLegPivot.rotation.set(1.25, -0.35, -0.55);
        this.rightLegPivot.rotation.set(0.55, 0.35, 0.55);
        this.leftKneePivot.rotation.set(-1.35, 0, 0);
        this.rightKneePivot.rotation.set(-0.25, 0, 0);

        this.leftArmPivot.rotation.set(1.15, -0.2, -0.9);
        this.rightArmPivot.rotation.set(-0.45, 0.2, 1.15);
        this.leftElbowPivot.rotation.set(0.5, 0, 0);
        this.rightElbowPivot.rotation.set(0.9, 0, 0);
        this.headGroup.rotation.set(0.25, 0, 0);
      } else {
        // salute — победный флекс и салют
        const sway = Math.sin(beat * 0.8);
        this.bodyPivot.position.set(0, Math.max(0, sway) * 0.04, 0);
        this.rollPivot.rotation.set(0.06, sway * 0.2, 0);
        this.leftLegPivot.rotation.set(0, 0, -0.12);
        this.rightLegPivot.rotation.set(0, 0, 0.12);
        this.leftKneePivot.rotation.set(-0.04, 0, 0);
        this.rightKneePivot.rotation.set(-0.04, 0, 0);

        this.rightArmPivot.rotation.set(2.35, 0.25, 0.55);
        this.rightElbowPivot.rotation.set(1.65, 0.2, 0);
        this.leftArmPivot.rotation.set(0.35, -0.2, -0.85);
        this.leftElbowPivot.rotation.set(1.45, 0, 0);
        this.headGroup.rotation.set(-0.06, sway * 0.15, 0);
      }
      return;
    }

    if (this.wasEmoting) {
      this.wasEmoting = false;
      this.rollPivot.rotation.y = 0;
      this.rollPivot.rotation.z = 0;
      this.leftArmPivot.rotation.z = 0;
      this.rightArmPivot.rotation.z = 0;
      this.leftLegPivot.rotation.set(0, 0, 0);
      this.rightLegPivot.rotation.set(0, 0, 0);
      this.headGroup.rotation.set(0, 0, 0);
    }

    this.danceAuraGroup.visible = false;
    this.weaponHoldPivot.visible = true;

    const strideRate =
      pose === 'run' ? 12.5 : pose === 'crouch' || pose === 'prone' ? 6.4 : 8.5;
    if (
      pose === 'walk' ||
      pose === 'run' ||
      ((pose === 'crouch' || pose === 'prone') && speedRatio > 0.08)
    ) {
      this.animPhase += dt * strideRate;
    } else {
      this.animPhase = THREE.MathUtils.damp(
        this.animPhase,
        Math.round(this.animPhase / Math.PI) * Math.PI,
        8,
        dt,
      );
    }

    const isCrouching = pose === 'crouch';
    const isProne = pose === 'prone';
    const isSlide = pose === 'slide';
    const isRolling = pose === 'roll';

    if (this.wasRolling && !isRolling) {
      this.rollPivot.rotation.x = 0;
    }
    this.wasRolling = isRolling;

    const targetBodyY = isProne
      ? -0.52
      : isSlide
        ? -0.44
        : isCrouching
          ? -0.4
          : isRolling
            ? Math.sin(rollProgress * Math.PI) * 0.46 + 0.08
            : 0;
    const targetBodyZ = isProne ? 0.38 : isSlide ? -0.18 : isCrouching ? 0.06 : 0;

    this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, targetBodyY, 16, dt);
    this.bodyPivot.position.z = THREE.MathUtils.damp(this.bodyPivot.position.z, targetBodyZ, 14, dt);
    this.bodyPivot.position.x = THREE.MathUtils.damp(this.bodyPivot.position.x, peekOffset, 14, dt);
    this.bodyPivot.rotation.z = THREE.MathUtils.damp(
      this.bodyPivot.rotation.z,
      -peekOffset * 0.45,
      14,
      dt,
    );

    this.rollPivot.rotation.y = THREE.MathUtils.damp(this.rollPivot.rotation.y, 0, 14, dt);
    this.rollPivot.rotation.z = THREE.MathUtils.damp(this.rollPivot.rotation.z, 0, 14, dt);

    if (isRolling) {
      this.rollPivot.rotation.x = -rollProgress * Math.PI * 2;
    } else if (isProne) {
      this.rollPivot.rotation.x = THREE.MathUtils.damp(this.rollPivot.rotation.x, -1.34, 12, dt);
    } else if (isSlide) {
      this.rollPivot.rotation.x = THREE.MathUtils.damp(this.rollPivot.rotation.x, 0.56, 16, dt);
    } else if (isCrouching) {
      this.rollPivot.rotation.x = THREE.MathUtils.damp(this.rollPivot.rotation.x, -0.22, 14, dt);
    } else {
      this.rollPivot.rotation.x = THREE.MathUtils.damp(this.rollPivot.rotation.x, 0, 16, dt);
    }

    const isMoving =
      pose === 'walk' ||
      pose === 'run' ||
      ((isCrouching || isProne) && speedRatio > 0.08);
    const swing = isMoving ? Math.sin(this.animPhase) * (pose === 'run' ? 0.68 : 0.42) : 0;
    const cosSwing = isMoving ? Math.cos(this.animPhase) : 0;

    let targetThighL = 0;
    let targetThighR = 0;
    let targetKneeL = 0;
    let targetKneeR = 0;

    if (isRolling) {
      targetThighL = 1.45;
      targetThighR = 1.45;
      targetKneeL = -2.15;
      targetKneeR = -2.15;
    } else if (isCrouching) {
      const walkDelta = isMoving ? swing * 0.48 : 0;
      targetThighL = 1.54 + walkDelta;
      targetThighR = 1.54 - walkDelta;
      targetKneeL = -1.72 - walkDelta * 0.35;
      targetKneeR = -1.72 + walkDelta * 0.35;
    } else if (pose === 'jump') {
      targetThighL = 0.65;
      targetThighR = -0.25;
      targetKneeL = -0.95;
      targetKneeR = -0.45;
    } else if (isSlide) {
      targetThighL = 1.25;
      targetThighR = 0.55;
      targetKneeL = -0.35;
      targetKneeR = -1.25;
    } else if (isProne) {
      targetThighL = swing * 0.2;
      targetThighR = -swing * 0.2;
      targetKneeL = -0.15;
      targetKneeR = -0.15;
    } else {
      targetThighL = swing;
      targetThighR = -swing;
      targetKneeL = isMoving ? Math.min(0, -Math.max(0, cosSwing) * 0.65 - 0.12) : -0.04;
      targetKneeR = isMoving ? Math.min(0, -Math.max(0, -cosSwing) * 0.65 - 0.12) : -0.04;
    }

    this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, targetThighL, 16, dt);
    this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, targetThighR, 16, dt);
    this.leftKneePivot.rotation.x = THREE.MathUtils.damp(this.leftKneePivot.rotation.x, targetKneeL, 16, dt);
    this.rightKneePivot.rotation.x = THREE.MathUtils.damp(this.rightKneePivot.rotation.x, targetKneeR, 16, dt);

    const isMelee = this.currentWeaponId === 'ice_pick';
    const isPistol = this.currentWeaponId === 'pya_grach' || this.currentWeaponId === 'rsh_buran';
    const isTwoHanded = !isMelee && (!isPistol || isAiming);
    const torsoLeanComp = isCrouching ? 0.18 : 0;

    if (isRolling) {
      this.weaponHoldPivot.position.set(0.1, 0.04, -0.22);
      this.weaponHoldPivot.rotation.set(-0.6, 0.4, 0);
      this.rightArmPivot.rotation.set(0.7, 0.35, 0);
      this.rightElbowPivot.rotation.set(1.35, 0.25, 0);
      this.leftArmPivot.rotation.set(0.7, -0.35, 0);
      this.leftElbowPivot.rotation.set(1.35, -0.25, 0);
    } else if (isMelee) {
      this.weaponHoldPivot.position.set(0.27, 0.06, -0.34);
      this.weaponHoldPivot.rotation.set(pitch * 0.7 - 0.25, 0.08, -0.15);
      this.rightArmPivot.rotation.set(0.55 + pitch * 0.4, 0.1, 0);
      this.rightElbowPivot.rotation.set(0.85, 0.15, 0);
      this.leftArmPivot.rotation.set(-0.15 - swing * 0.7, -0.05, 0);
      this.leftElbowPivot.rotation.set(0.35, 0, 0);
    } else {
      const gunX = isAiming ? 0.12 : 0.15;
      const gunY = isAiming ? 0.18 : 0.11;
      const gunZ = isAiming ? -0.36 : -0.31;
      const gunPitch = pitch * 0.88 + torsoLeanComp + (isAiming ? 0.0 : -0.12);
      const gunYaw = isAiming ? 0.03 : 0.24;

      this.weaponHoldPivot.position.set(
        THREE.MathUtils.damp(this.weaponHoldPivot.position.x, gunX, 16, dt),
        THREE.MathUtils.damp(this.weaponHoldPivot.position.y, gunY, 16, dt),
        THREE.MathUtils.damp(this.weaponHoldPivot.position.z, gunZ, 16, dt),
      );
      this.weaponHoldPivot.rotation.x = THREE.MathUtils.damp(this.weaponHoldPivot.rotation.x, gunPitch, 18, dt);
      this.weaponHoldPivot.rotation.y = THREE.MathUtils.damp(this.weaponHoldPivot.rotation.y, gunYaw, 16, dt);
      this.weaponHoldPivot.rotation.z = THREE.MathUtils.damp(this.weaponHoldPivot.rotation.z, 0, 16, dt);

      const rShoulderX = (isAiming ? 0.72 : 0.56) + pitch * 0.45 + torsoLeanComp;
      const rShoulderY = isAiming ? 0.28 : 0.22;
      const rElbowX = (isAiming ? 0.92 : 0.88) + pitch * 0.35;
      const rElbowY = isAiming ? 0.26 : 0.22;

      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, rShoulderX, 16, dt);
      this.rightArmPivot.rotation.y = THREE.MathUtils.damp(this.rightArmPivot.rotation.y, rShoulderY, 16, dt);
      this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, 0, 14, dt);
      this.rightElbowPivot.rotation.x = THREE.MathUtils.damp(this.rightElbowPivot.rotation.x, rElbowX, 16, dt);
      this.rightElbowPivot.rotation.y = THREE.MathUtils.damp(this.rightElbowPivot.rotation.y, rElbowY, 16, dt);

      if (isTwoHanded) {
        const lShoulderX = (isAiming ? 0.76 : 0.62) + pitch * 0.45 + torsoLeanComp;
        const lShoulderY = isAiming ? -0.48 : -0.38;
        const lElbowX = (isAiming ? 0.88 : 0.82) + pitch * 0.35;
        const lElbowY = isAiming ? -0.42 : -0.34;

        this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, lShoulderX, 16, dt);
        this.leftArmPivot.rotation.y = THREE.MathUtils.damp(this.leftArmPivot.rotation.y, lShoulderY, 16, dt);
        this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0, 14, dt);
        this.leftElbowPivot.rotation.x = THREE.MathUtils.damp(this.leftElbowPivot.rotation.x, lElbowX, 16, dt);
        this.leftElbowPivot.rotation.y = THREE.MathUtils.damp(this.leftElbowPivot.rotation.y, lElbowY, 16, dt);
      } else {
        this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, 0.35 - swing * 0.35, 14, dt);
        this.leftArmPivot.rotation.y = THREE.MathUtils.damp(this.leftArmPivot.rotation.y, -0.15, 14, dt);
        this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0, 14, dt);
        this.leftElbowPivot.rotation.x = THREE.MathUtils.damp(this.leftElbowPivot.rotation.x, 0.75, 14, dt);
        this.leftElbowPivot.rotation.y = THREE.MathUtils.damp(this.leftElbowPivot.rotation.y, -0.25, 14, dt);
      }
    }

    this.headGroup.rotation.x = THREE.MathUtils.clamp(pitch * 0.55 + torsoLeanComp, -0.5, 0.6);
    this.headGroup.rotation.y = THREE.MathUtils.damp(this.headGroup.rotation.y, 0, 14, dt);
    this.headGroup.rotation.z = THREE.MathUtils.damp(this.headGroup.rotation.z, 0, 14, dt);
  }
}

// Модель от первого лица: руки с динамически сменяемым оружием + видимые ноги + цвета кастомизации
export class FirstPersonRig {
  public readonly armsGroup = new THREE.Group();
  public readonly legsGroup = new THREE.Group();
  public readonly muzzleFlash: THREE.Mesh;
  public ejectionPort: THREE.Object3D;
  public laserOrigin: THREE.Object3D;

  private readonly weaponHolder = new THREE.Group();
  private readonly weaponSlotNode = new THREE.Group();
  private readonly leftSleeve: THREE.Mesh;
  private readonly leftGlove: THREE.Mesh;
  private readonly leftFootPivot = new THREE.Group();
  private readonly rightFootPivot = new THREE.Group();
  private readonly leftFpsKnee = new THREE.Group();
  private readonly rightFpsKnee = new THREE.Group();
  private readonly sleeveMat: THREE.MeshStandardMaterial;
  private readonly gloveMat: THREE.MeshStandardMaterial;
  private readonly pantsMat: THREE.MeshStandardMaterial;
  private readonly bootsMat: THREE.MeshStandardMaterial;
  private currentWeaponId: WeaponId = 'ak_winter';
  private currentKey = '';
  private bobPhase = 0;
  private recoilZ = 0;
  private recoilPitch = 0;
  private meleeSwing = 0;

  constructor(jacketColor = DEFAULT_APPEARANCE.jacketColor) {
    this.sleeveMat = new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.72 });
    this.gloveMat = new THREE.MeshStandardMaterial({ color: DEFAULT_APPEARANCE.glovesColor, roughness: 0.68 });
    this.pantsMat = new THREE.MeshStandardMaterial({ color: DEFAULT_APPEARANCE.pantsColor, roughness: 0.85 });
    this.bootsMat = new THREE.MeshStandardMaterial({ color: DEFAULT_APPEARANCE.bootsColor, roughness: 0.7 });

    const sleeveGeo = new THREE.BoxGeometry(0.085, 0.085, 0.34);
    const gloveGeo = new THREE.BoxGeometry(0.072, 0.072, 0.11);

    const rightSleeve = new THREE.Mesh(sleeveGeo, this.sleeveMat);
    rightSleeve.position.set(0.11, -0.1, 0.22);
    rightSleeve.rotation.set(0.25, -0.2, 0);

    const rightGlove = new THREE.Mesh(gloveGeo, this.gloveMat);
    rightGlove.position.set(0.02, -0.055, 0.06);

    this.leftSleeve = new THREE.Mesh(sleeveGeo, this.sleeveMat);
    this.leftSleeve.position.set(-0.18, -0.12, 0.08);
    this.leftSleeve.rotation.set(0.32, 0.45, 0.1);

    this.leftGlove = new THREE.Mesh(gloveGeo, this.gloveMat);
    this.leftGlove.position.set(-0.02, -0.04, -0.18);

    const flashGeo = new THREE.OctahedronGeometry(0.065, 0);
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffc66e,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });
    this.muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
    this.muzzleFlash.visible = false;

    const initial = buildWeaponModel('ak_winter', []);
    this.weaponSlotNode.add(initial.group);
    initial.muzzleTip.add(this.muzzleFlash);
    this.ejectionPort = initial.ejectionPort;
    this.laserOrigin = initial.laserOrigin;
    this.currentKey = 'ak_winter:';

    this.weaponHolder.add(
      this.weaponSlotNode,
      rightSleeve,
      rightGlove,
      this.leftSleeve,
      this.leftGlove,
    );
    this.armsGroup.add(this.weaponHolder);

    const thighGeo = new THREE.BoxGeometry(0.16, 0.4, 0.18);
    const shinGeo = new THREE.BoxGeometry(0.15, 0.34, 0.17);
    const bootGeo = new THREE.BoxGeometry(0.18, 0.15, 0.27);

    const buildFpsLeg = (hip: THREE.Group, knee: THREE.Group, xOff: number) => {
      hip.position.set(xOff, 0.84, 0.08);
      const thigh = new THREE.Mesh(thighGeo, this.pantsMat);
      thigh.position.y = -0.2;
      hip.add(thigh);

      knee.position.set(0, -0.39, 0);
      const shin = new THREE.Mesh(shinGeo, this.pantsMat);
      shin.position.y = -0.17;
      const boot = new THREE.Mesh(bootGeo, this.bootsMat);
      boot.position.set(0, -0.37, -0.04);
      knee.add(shin, boot);
      hip.add(knee);
    };
    buildFpsLeg(this.leftFootPivot, this.leftFpsKnee, -0.14);
    buildFpsLeg(this.rightFootPivot, this.rightFpsKnee, 0.14);

    this.legsGroup.add(this.leftFootPivot, this.rightFootPivot);
  }

  public applyAppearance(app: CharacterAppearance): void {
    this.sleeveMat.color.set(app.jacketColor);
    this.gloveMat.color.set(app.glovesColor);
    this.pantsMat.color.set(app.pantsColor);
    this.bootsMat.color.set(app.bootsColor);
  }

  public setWeapon(weaponId: WeaponId, attachments: readonly AttachmentId[]): void {
    const key = `${weaponId}:${[...attachments].sort().join(',')}`;
    if (key === this.currentKey) return;
    this.currentKey = key;
    this.currentWeaponId = weaponId;

    while (this.weaponSlotNode.children.length > 0) {
      this.weaponSlotNode.remove(this.weaponSlotNode.children[0]);
    }

    const built = buildWeaponModel(weaponId, attachments);
    this.weaponSlotNode.add(built.group);
    built.muzzleTip.add(this.muzzleFlash);
    this.ejectionPort = built.ejectionPort;
    this.laserOrigin = built.laserOrigin;

    const isOneHanded = weaponId === 'pya_grach' || weaponId === 'rsh_buran' || weaponId === 'ice_pick';
    this.leftSleeve.visible = !isOneHanded;
    this.leftGlove.visible = !isOneHanded;
  }

  public setJacketColor(hex: string): void {
    this.sleeveMat.color.set(hex);
  }

  public triggerRecoil(strength = 1.0): void {
    this.recoilZ = 0.065 * strength;
    this.recoilPitch = 0.075 * strength;
  }

  public triggerMeleeSwing(): void {
    this.meleeSwing = 1.0;
  }

  public update(
    dt: number,
    pose: PlayerPose,
    speedRatio: number,
    isAiming: boolean,
    isReloading: boolean,
    flashTimer: number,
    hideFlash = false,
  ): void {
    const isMoving = speedRatio > 0.08 && pose !== 'jump' && pose !== 'roll';
    if (isMoving) {
      this.bobPhase += dt * (pose === 'run' ? 12.5 : pose === 'crouch' ? 6.5 : 8.5);
    }

    const bobAmp = isAiming ? 0.004 : pose === 'run' ? 0.024 : 0.013;
    const bobX = isMoving ? Math.cos(this.bobPhase * 0.5) * bobAmp : 0;
    const bobY = isMoving
      ? Math.abs(Math.sin(this.bobPhase)) * bobAmp
      : Math.sin(performance.now() * 0.002) * 0.0025;

    this.recoilZ = THREE.MathUtils.damp(this.recoilZ, 0, 18, dt);
    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 16, dt);
    this.meleeSwing = THREE.MathUtils.damp(this.meleeSwing, 0, 12, dt);

    const isMelee = this.currentWeaponId === 'ice_pick';
    const targetX = isAiming && !isMelee ? 0.0 : 0.21;
    const targetY = isReloading ? -0.34 : isAiming && !isMelee ? -0.14 : -0.22;
    const targetZ = (isAiming && !isMelee ? -0.34 : -0.44) - this.meleeSwing * 0.22;
    const targetRotX = isReloading
      ? -0.58
      : this.recoilPitch - this.meleeSwing * 0.95;
    const targetRotZ = isReloading
      ? 0.42
      : pose === 'roll'
        ? -0.8
        : pose === 'slide'
          ? 0.18
          : this.meleeSwing * 0.55;

    this.weaponHolder.position.x = THREE.MathUtils.damp(this.weaponHolder.position.x, targetX + bobX, 16, dt);
    this.weaponHolder.position.y = THREE.MathUtils.damp(this.weaponHolder.position.y, targetY - bobY, 16, dt);
    this.weaponHolder.position.z = THREE.MathUtils.damp(this.weaponHolder.position.z, targetZ + this.recoilZ, 18, dt);
    this.weaponHolder.rotation.x = THREE.MathUtils.damp(this.weaponHolder.rotation.x, targetRotX, 16, dt);
    this.weaponHolder.rotation.z = THREE.MathUtils.damp(this.weaponHolder.rotation.z, targetRotZ, 14, dt);

    this.muzzleFlash.visible = flashTimer > 0 && !hideFlash && !isMelee;
    if (this.muzzleFlash.visible) {
      this.muzzleFlash.rotation.z += dt * 35;
      const s = 0.8 + Math.random() * 0.6;
      this.muzzleFlash.scale.set(s, s, s);
    }

    const isCrouch = pose === 'crouch';
    const legSwing = isMoving ? Math.sin(this.bobPhase) * (pose === 'run' ? 0.55 : 0.36) : 0;
    const targetHipL = pose === 'slide' ? 1.15 : isCrouch ? 1.48 + legSwing * 0.45 : legSwing;
    const targetHipR = pose === 'slide' ? 0.55 : isCrouch ? 1.48 - legSwing * 0.45 : -legSwing;
    const targetKneeL = pose === 'slide' ? -0.4 : isCrouch ? -1.68 - legSwing * 0.3 : -0.05;
    const targetKneeR = pose === 'slide' ? -1.2 : isCrouch ? -1.68 + legSwing * 0.3 : -0.05;

    this.leftFootPivot.rotation.x = THREE.MathUtils.damp(this.leftFootPivot.rotation.x, targetHipL, 14, dt);
    this.rightFootPivot.rotation.x = THREE.MathUtils.damp(this.rightFootPivot.rotation.x, targetHipR, 14, dt);
    this.leftFpsKnee.rotation.x = THREE.MathUtils.damp(this.leftFpsKnee.rotation.x, targetKneeL, 14, dt);
    this.rightFpsKnee.rotation.x = THREE.MathUtils.damp(this.rightFpsKnee.rotation.x, targetKneeR, 14, dt);

    const crouchY = pose === 'prone' ? -0.68 : isCrouch || pose === 'slide' ? -0.39 : 0;
    this.legsGroup.position.y = THREE.MathUtils.damp(this.legsGroup.position.y, crouchY, 14, dt);
  }
}
