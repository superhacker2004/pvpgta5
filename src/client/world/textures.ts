import * as THREE from 'three';

export interface ProceduralTexturePack {
  snowColor: THREE.CanvasTexture;
  iceColor: THREE.CanvasTexture;
  asphaltColor: THREE.CanvasTexture;
  buildingBrick: THREE.CanvasTexture;
  woodPlanks: THREE.CanvasTexture;
  snowflakeSprite: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  sandColor: THREE.CanvasTexture;
  tropicalRoadColor: THREE.CanvasTexture;
  artDecoFacade: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(
  tex: THREE.CanvasTexture,
  anisotropy: number,
  repeatX: number,
  repeatY: number,
  isColor = true,
): THREE.CanvasTexture {
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createWinterTextures(maxAnisotropy: number): ProceduralTexturePack {
  const anisotropy = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Текстура снега с ветровой рябью и мягкими голубоватыми тенями
  const snowCanvas = document.createElement('canvas');
  snowCanvas.width = 512;
  snowCanvas.height = 512;
  const sctx = snowCanvas.getContext('2d')!;
  sctx.fillStyle = '#dce7f5';
  sctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 1 + Math.random() * 3.5;
    sctx.fillStyle = Math.random() > 0.45 ? 'rgba(255,255,255,0.45)' : 'rgba(165,190,222,0.3)';
    sctx.beginPath();
    sctx.arc(x, y, r, 0, Math.PI * 2);
    sctx.fill();
  }
  for (let y = 0; y < 512; y += 16) {
    sctx.strokeStyle = 'rgba(255,255,255,0.18)';
    sctx.lineWidth = 3;
    sctx.beginPath();
    sctx.moveTo(0, y);
    sctx.bezierCurveTo(170, y + 6, 340, y - 6, 512, y);
    sctx.stroke();
  }
  const snowColor = configureTexture(new THREE.CanvasTexture(snowCanvas), anisotropy, 24, 24, true);

  // 2. Текстура замёрзшего льда
  const iceCanvas = document.createElement('canvas');
  iceCanvas.width = 512;
  iceCanvas.height = 512;
  const ictx = iceCanvas.getContext('2d')!;
  const iceGrad = ictx.createLinearGradient(0, 0, 512, 512);
  iceGrad.addColorStop(0, '#78b0d8');
  iceGrad.addColorStop(0.5, '#8ec2e6');
  iceGrad.addColorStop(1, '#6ba4cf');
  ictx.fillStyle = iceGrad;
  ictx.fillRect(0, 0, 512, 512);
  ictx.strokeStyle = 'rgba(230, 246, 255, 0.55)';
  ictx.lineWidth = 1.4;
  for (let c = 0; c < 18; c++) {
    let cx = Math.random() * 512;
    let cy = Math.random() * 512;
    ictx.beginPath();
    ictx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (Math.random() - 0.5) * 90;
      cy += (Math.random() - 0.5) * 90;
      ictx.lineTo(cx, cy);
    }
    ictx.stroke();
  }
  for (let i = 0; i < 600; i++) {
    ictx.fillStyle = 'rgba(240, 250, 255, 0.14)';
    ictx.fillRect(Math.random() * 512, Math.random() * 512, 6, 2);
  }
  const iceColor = configureTexture(new THREE.CanvasTexture(iceCanvas), anisotropy, 4, 4, true);

  // 3. Текстура зимней дороги
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = 512;
  roadCanvas.height = 512;
  const rctx = roadCanvas.getContext('2d')!;
  rctx.fillStyle = '#252e3d';
  rctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4500; i++) {
    rctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(10,16,26,0.22)';
    rctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  rctx.fillStyle = 'rgba(205, 224, 245, 0.28)';
  rctx.fillRect(0, 0, 42, 512);
  rctx.fillRect(470, 0, 42, 512);
  rctx.fillStyle = 'rgba(235, 195, 110, 0.7)';
  for (let y = 16; y < 512; y += 64) {
    rctx.fillRect(250, y, 12, 34);
  }
  const asphaltColor = configureTexture(new THREE.CanvasTexture(roadCanvas), anisotropy, 1, 10, true);

  // 4. Текстура зимнего фасада
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 512;
  bCanvas.height = 512;
  const bctx = bCanvas.getContext('2d')!;
  bctx.fillStyle = '#394659';
  bctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 16) {
    bctx.fillStyle = 'rgba(22, 30, 44, 0.35)';
    bctx.fillRect(0, y, 512, 2);
  }
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 32 + col * 120;
      const wy = 28 + row * 120;
      const lit = (row + col) % 3 !== 0;
      bctx.fillStyle = '#1b2432';
      bctx.fillRect(wx - 4, wy - 4, 68, 76);
      if (lit) {
        const wGrad = bctx.createLinearGradient(wx, wy, wx, wy + 68);
        wGrad.addColorStop(0, '#ffd89a');
        wGrad.addColorStop(1, '#e89643');
        bctx.fillStyle = wGrad;
      } else {
        bctx.fillStyle = '#24354c';
      }
      bctx.fillRect(wx, wy, 60, 68);
      bctx.fillStyle = '#1d2736';
      bctx.fillRect(wx + 28, wy, 4, 68);
      bctx.fillRect(wx, wy + 32, 60, 4);
      bctx.fillStyle = '#dde9f7';
      bctx.fillRect(wx - 6, wy + 68, 72, 6);
    }
  }
  const buildingBrick = configureTexture(new THREE.CanvasTexture(bCanvas), anisotropy, 2, 2, true);

  // 5. Текстура досок
  const wCanvas = document.createElement('canvas');
  wCanvas.width = 256;
  wCanvas.height = 256;
  const wctx = wCanvas.getContext('2d')!;
  wctx.fillStyle = '#6c4f37';
  wctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i++) {
    wctx.fillStyle = i % 2 === 0 ? 'rgba(92, 64, 42, 0.5)' : 'rgba(122, 88, 60, 0.4)';
    wctx.fillRect(0, i * 32, 256, 30);
    wctx.fillStyle = 'rgba(30, 18, 10, 0.6)';
    wctx.fillRect(0, i * 32 + 30, 256, 2);
  }
  const woodPlanks = configureTexture(new THREE.CanvasTexture(wCanvas), anisotropy, 1, 1, true);

  // 6. Спрайт снежинки / солнечной пылинки
  const fCanvas = document.createElement('canvas');
  fCanvas.width = 64;
  fCanvas.height = 64;
  const fctx = fCanvas.getContext('2d')!;
  const fGrad = fctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  fGrad.addColorStop(0, 'rgba(255,255,255,1)');
  fGrad.addColorStop(0.45, 'rgba(225,240,255,0.75)');
  fGrad.addColorStop(1, 'rgba(225,240,255,0)');
  fctx.fillStyle = fGrad;
  fctx.fillRect(0, 0, 64, 64);
  const snowflakeSprite = new THREE.CanvasTexture(fCanvas);
  snowflakeSprite.colorSpace = THREE.SRGBColorSpace;
  snowflakeSprite.needsUpdate = true;

  // 7. Контактная тень
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 128;
  cCanvas.height = 128;
  const cctx = cCanvas.getContext('2d')!;
  const cGrad = cctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  cGrad.addColorStop(0, 'rgba(6, 12, 24, 0.72)');
  cGrad.addColorStop(0.55, 'rgba(10, 18, 36, 0.32)');
  cGrad.addColorStop(1, 'rgba(10, 18, 36, 0)');
  cctx.fillStyle = cGrad;
  cctx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(cCanvas);
  contactShadow.needsUpdate = true;

  // 8. Золотистый пляжный песок Вайс-Сити
  const sandCanvas = document.createElement('canvas');
  sandCanvas.width = 512;
  sandCanvas.height = 512;
  const snCtx = sandCanvas.getContext('2d')!;
  snCtx.fillStyle = '#e7c58a';
  snCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    snCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,242,208,0.34)' : 'rgba(176,132,74,0.22)';
    snCtx.fillRect(x, y, 2, 2);
  }
  for (let y = 0; y < 512; y += 22) {
    snCtx.strokeStyle = 'rgba(204,160,96,0.2)';
    snCtx.lineWidth = 4;
    snCtx.beginPath();
    snCtx.moveTo(0, y);
    snCtx.bezierCurveTo(160, y + 7, 350, y - 7, 512, y);
    snCtx.stroke();
  }
  const sandColor = configureTexture(new THREE.CanvasTexture(sandCanvas), anisotropy, 22, 22, true);

  // 9. Тёплая южная дорога Вайс-Сити (чистый асфальт + двойная жёлтая полоса)
  const trCanvas = document.createElement('canvas');
  trCanvas.width = 512;
  trCanvas.height = 512;
  const trCtx = trCanvas.getContext('2d')!;
  trCtx.fillStyle = '#2d323e';
  trCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4200; i++) {
    trCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(12,14,20,0.18)';
    trCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  // Белые края полосы
  trCtx.fillStyle = 'rgba(248, 250, 252, 0.65)';
  trCtx.fillRect(28, 0, 10, 512);
  trCtx.fillRect(474, 0, 10, 512);
  // Двойная оранжево-жёлтая разделительная
  trCtx.fillStyle = 'rgba(251, 191, 36, 0.85)';
  trCtx.fillRect(244, 0, 8, 512);
  trCtx.fillRect(260, 0, 8, 512);
  const tropicalRoadColor = configureTexture(new THREE.CanvasTexture(trCanvas), anisotropy, 1, 12, true);

  // 10. Арт-деко фасад отелей Вайс-Сити (пастельный бетон + закатные и неоновые окна)
  const adCanvas = document.createElement('canvas');
  adCanvas.width = 512;
  adCanvas.height = 512;
  const adCtx = adCanvas.getContext('2d')!;
  adCtx.fillStyle = '#ede3dc';
  adCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) {
    adCtx.fillStyle = 'rgba(140, 110, 120, 0.16)';
    adCtx.fillRect(0, y, 512, 4);
  }
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 30 + col * 120;
      const wy = 24 + row * 120;
      const litWarm = (row + col * 2) % 3 !== 0;
      adCtx.fillStyle = '#31253a';
      adCtx.fillRect(wx - 4, wy - 4, 72, 82);
      const wg = adCtx.createLinearGradient(wx, wy, wx, wy + 74);
      if (litWarm) {
        wg.addColorStop(0, '#ffd485');
        wg.addColorStop(0.55, '#ff7eb6');
        wg.addColorStop(1, '#7c3aed');
      } else {
        wg.addColorStop(0, '#5eead4');
        wg.addColorStop(1, '#1e293b');
      }
      adCtx.fillStyle = wg;
      adCtx.fillRect(wx, wy, 64, 74);
      adCtx.fillStyle = '#fff5f7';
      adCtx.fillRect(wx - 6, wy + 74, 76, 6);
    }
  }
  const artDecoFacade = configureTexture(new THREE.CanvasTexture(adCanvas), anisotropy, 2, 2, true);

  return {
    snowColor,
    iceColor,
    asphaltColor,
    buildingBrick,
    woodPlanks,
    snowflakeSprite,
    contactShadow,
    sandColor,
    tropicalRoadColor,
    artDecoFacade,
    dispose: () => {
      snowColor.dispose();
      iceColor.dispose();
      asphaltColor.dispose();
      buildingBrick.dispose();
      woodPlanks.dispose();
      snowflakeSprite.dispose();
      contactShadow.dispose();
      sandColor.dispose();
      tropicalRoadColor.dispose();
      artDecoFacade.dispose();
    },
  };
}
