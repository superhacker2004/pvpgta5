import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CharacterAppearance, EmoteId } from '../../shared/protocol.ts';
import type { AttachmentId, WeaponId } from '../../shared/weapons.ts';
import { CharacterRig } from './CharacterModel.ts';

// 3D-подиум персонажа для вкладки «Гардероб 3D» в главном меню (вращение мышью + превью эмоций)
export class WardrobePreview {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly rig: CharacterRig;
  private readonly container: HTMLElement;
  private readonly envRT: THREE.WebGLRenderTarget;
  private rafId: number | null = null;
  private lastTs = performance.now();
  private elapsed = 0;

  private orbitYaw = 0.38;
  private isDragging = false;
  private lastPointerX = 0;
  private previewEmote: EmoteId | null = null;
  private previewEmoteTime = 0;

  private readonly onPointerDown = (e: PointerEvent) => {
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.renderer.domElement.setPointerCapture(e.pointerId);
  };
  private readonly onPointerMove = (e: PointerEvent) => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    this.orbitYaw += dx * 0.012;
  };
  private readonly onPointerUp = (e: PointerEvent) => {
    this.isDragging = false;
    try {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };
  private readonly onResize = () => {
    const w = Math.max(220, this.container.clientWidth);
    const h = Math.max(260, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  constructor(container: HTMLElement, initialAppearance: CharacterAppearance, weaponId: WeaponId) {
    this.container = container;
    const w = Math.max(240, container.clientWidth);
    const h = Math.max(300, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.cursor = 'grab';
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = new RoomEnvironment();
    this.envRT = pmrem.fromScene(env, 0.04);
    this.scene.environment = this.envRT.texture;
    env.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 30);
    this.camera.position.set(0, 1.25, 3.35);
    this.camera.lookAt(0, 0.96, 0);

    const key = new THREE.DirectionalLight(0xffe0c2, 1.9);
    key.position.set(2.5, 3.8, 3.2);
    const rimCyan = new THREE.DirectionalLight(0x38bdf8, 1.3);
    rimCyan.position.set(-3.2, 2.2, -2.5);
    const rimPink = new THREE.DirectionalLight(0xf472b6, 1.1);
    rimPink.position.set(3.2, 1.6, -2.2);
    this.scene.add(key, rimCyan, rimPink, new THREE.HemisphereLight(0xa5d8ff, 0x1e293b, 0.75));

    // Подиум под ногами
    const podiumGeo = new THREE.CylinderGeometry(0.95, 1.08, 0.14, 36);
    const podiumMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.25,
      metalness: 0.85,
    });
    const podium = new THREE.Mesh(podiumGeo, podiumMat);
    podium.position.y = -0.07;
    const rimGeo = new THREE.TorusGeometry(0.96, 0.025, 10, 48);
    const rimMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const rimRing = new THREE.Mesh(rimGeo, rimMat);
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 0.01;
    this.scene.add(podium, rimRing);

    this.rig = new CharacterRig(
      initialAppearance.jacketColor,
      'wardrobe',
      undefined,
      initialAppearance.hatStyle,
      initialAppearance,
    );
    this.rig.setWeapon(weaponId, []);
    // Разворачиваем модель лицом к камере (+Z в локальных координатах, т.к. rig смотрит в -Z)
    this.rig.root.rotation.y = Math.PI + this.orbitYaw;
    this.scene.add(this.rig.root);

    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('resize', this.onResize);

    this.tick();
  }

  public setAppearance(app: CharacterAppearance): void {
    this.rig.applyAppearance(app);
  }

  public setWeapon(weaponId: WeaponId, attachments: readonly AttachmentId[]): void {
    this.rig.setWeapon(weaponId, attachments);
  }

  public setEmote(emoteId: EmoteId | null): void {
    this.previewEmote = emoteId;
    this.previewEmoteTime = 0;
  }

  private tick = (): void => {
    this.rafId = requestAnimationFrame(this.tick);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTs) / 1000);
    this.lastTs = now;
    this.elapsed += dt;

    if (!this.isDragging && !this.previewEmote) {
      this.orbitYaw += dt * 0.28;
    }
    this.rig.root.rotation.y = Math.PI + this.orbitYaw;

    if (this.previewEmote) {
      this.previewEmoteTime += dt;
    }

    this.rig.updateAnimation(
      dt,
      'idle',
      0,
      0,
      false,
      0,
      0,
      this.previewEmote,
      this.previewEmoteTime,
      false,
    );

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('resize', this.onResize);
    this.envRT.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
