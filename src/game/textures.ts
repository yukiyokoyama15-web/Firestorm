import * as THREE from 'three';
import type { WeaponSkinId } from './types';

function configureColorTexture(tex: THREE.CanvasTexture, anisotropy: number, repeatX = 1, repeatY = 1) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export interface WeaponSkinTextureSet {
  map: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

const weaponSkinTexCache = new Map<WeaponSkinId, WeaponSkinTextureSet>();

export function getWeaponSkinTextures(skinId: WeaponSkinId): WeaponSkinTextureSet {
  const cached = weaponSkinTexCache.get(skinId);
  if (cached) return cached;

  const size = 256;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const ctx = albedo.getContext('2d')!;

  let emissiveCanvas: HTMLCanvasElement | null = null;
  let eCtx: CanvasRenderingContext2D | null = null;
  const ensureEmissive = () => {
    if (!emissiveCanvas) {
      emissiveCanvas = document.createElement('canvas');
      emissiveCanvas.width = size;
      emissiveCanvas.height = size;
      eCtx = emissiveCanvas.getContext('2d')!;
      eCtx.fillStyle = '#000000';
      eCtx.fillRect(0, 0, size, size);
    }
    return eCtx!;
  };

  if (skinId === 'gold') {
    // Ouro Imperial: brushed 24k gold + ornate filigree lines + carbon inlay bands
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#b45309');
    grad.addColorStop(0.35, '#fbbf24');
    grad.addColorStop(0.55, '#fef08a');
    grad.addColorStop(0.8, '#d97706');
    grad.addColorStop(1, '#92400e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle brushed metal grain
    for (let y = 0; y < size; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(120,53,15,0.08)';
      ctx.fillRect(0, y, size, 1);
    }

    // Dark imperial carbon stripe
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 108, size, 40);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.strokeRect(-4, 108, size + 8, 40);

    // Engraved Damascus / filigree waves
    ctx.strokeStyle = 'rgba(254, 249, 195, 0.55)';
    ctx.lineWidth = 2;
    for (let row = 18; row < size; row += 34) {
      if (row >= 100 && row <= 156) continue;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 8) {
        const wy = row + Math.sin((x / size) * Math.PI * 4 + row) * 7;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }

    const ec = ensureEmissive();
    ec.strokeStyle = '#f59e0b';
    ec.lineWidth = 3;
    ec.beginPath();
    ec.moveTo(0, 108);
    ec.lineTo(size, 108);
    ec.moveTo(0, 148);
    ec.lineTo(size, 148);
    ec.stroke();
  } else if (skinId === 'crimson') {
    // Dragão Carmesim: metallic crimson armor with dragon scales & glowing ember veins
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#450a0a');
    grad.addColorStop(0.5, '#991b1b');
    grad.addColorStop(1, '#2a0505');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Overlapping dragon scales
    const r = 18;
    for (let row = 0; row < size / 14 + 2; row++) {
      const cy = row * 14;
      const offsetX = row % 2 === 0 ? 0 : r;
      for (let col = -1; col < size / (r * 2) + 2; col++) {
        const cx = col * r * 2 + offsetX;
        ctx.fillStyle = (row + col) % 2 === 0 ? 'rgba(220, 38, 38, 0.35)' : 'rgba(69, 10, 10, 0.45)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI);
        ctx.fill();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // Fiery diagonal dragon slash & emissive veins
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 195);
    ctx.lineTo(130, 60);
    ctx.lineTo(size, 60);
    ctx.stroke();

    const ec = ensureEmissive();
    ec.strokeStyle = '#ef4444';
    ec.lineWidth = 6;
    ec.beginPath();
    ec.moveTo(0, 195);
    ec.lineTo(130, 60);
    ec.lineTo(size, 60);
    ec.stroke();
    ec.strokeStyle = '#f97316';
    ec.lineWidth = 2;
    ec.beginPath();
    ec.moveTo(0, 212);
    ec.lineTo(140, 76);
    ec.lineTo(size, 76);
    ec.stroke();
  } else if (skinId === 'cyberpunk') {
    // Neon Cyberpunk: matte dark carbon-indigo with cyan/magenta PCB circuit traces
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);

    // Hex micro-mesh
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1;
    for (let y = 0; y < size; y += 24) {
      for (let x = 0; x < size; x += 24) {
        ctx.strokeRect(x + ((y / 24) % 2) * 12, y, 22, 22);
      }
    }

    // Magenta & Cyan diagonal cyber stripes
    ctx.fillStyle = '#db2777';
    ctx.beginPath();
    ctx.moveTo(0, 180);
    ctx.lineTo(95, 180);
    ctx.lineTo(165, 256);
    ctx.lineTo(65, 256);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(0, 56, size, 12);
    ctx.fillRect(0, 148, size, 6);

    const ec = ensureEmissive();
    ec.strokeStyle = '#22d3ee';
    ec.lineWidth = 4;
    ec.beginPath();
    ec.moveTo(0, 62);
    ec.lineTo(size, 62);
    ec.moveTo(0, 151);
    ec.lineTo(size, 151);
    // Circuit nodes
    ec.moveTo(32, 62);
    ec.lineTo(54, 96);
    ec.lineTo(128, 96);
    ec.lineTo(156, 62);
    ec.moveTo(160, 151);
    ec.lineTo(188, 118);
    ec.lineTo(232, 118);
    ec.stroke();

    ec.fillStyle = '#ec4899';
    ec.fillRect(116, 90, 12, 12);
    ec.fillRect(226, 112, 10, 10);
    ec.beginPath();
    ec.moveTo(12, 195);
    ec.lineTo(92, 195);
    ec.lineTo(148, 252);
    ec.lineTo(74, 252);
    ec.closePath();
    ec.fill();
  } else if (skinId === 'lava') {
    // Fúria Vulcânica: charred volcanic obsidian plates with glowing magma fissures
    ctx.fillStyle = '#1c1010';
    ctx.fillRect(0, 0, size, size);

    // Charred rock speckles
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(68, 22, 14, 0.5)' : 'rgba(10, 5, 5, 0.6)';
      ctx.fillRect((i * 73) % size, (i * 137) % size, 5, 5);
    }

    const cracks: Array<[number, number][]> = [
      [[0, 42], [58, 64], [110, 38], [174, 78], [256, 52]],
      [[58, 64], [82, 128], [46, 188], [94, 256]],
      [[110, 38], [136, 112], [198, 146], [256, 196]],
      [[0, 168], [46, 188], [136, 206], [198, 146]],
    ];

    const ec = ensureEmissive();
    const drawCracks = (targetCtx: CanvasRenderingContext2D, stroke: string, width: number) => {
      targetCtx.strokeStyle = stroke;
      targetCtx.lineWidth = width;
      targetCtx.lineCap = 'round';
      targetCtx.lineJoin = 'round';
      for (const pts of cracks) {
        targetCtx.beginPath();
        pts.forEach(([x, y], idx) => {
          if (idx === 0) targetCtx.moveTo(x, y);
          else targetCtx.lineTo(x, y);
        });
        targetCtx.stroke();
      }
    };

    drawCracks(ctx, '#b91c1c', 12);
    drawCracks(ctx, '#f97316', 6);
    drawCracks(ctx, '#fde047', 2.5);

    drawCracks(ec, '#dc2626', 11);
    drawCracks(ec, '#f97316', 5.5);
    drawCracks(ec, '#fef08a', 2.2);
  } else if (skinId === 'ice') {
    // Cristal Glacial: faceted ice prism shards + frosted chrome edge glints
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#082f49');
    grad.addColorStop(0.5, '#0284c7');
    grad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Crystal facets
    const facets: Array<{ pts: [number, number][]; col: string }> = [
      { pts: [[0, 0], [110, 0], [64, 92]], col: 'rgba(186, 230, 253, 0.35)' },
      { pts: [[110, 0], [210, 48], [64, 92]], col: 'rgba(14, 165, 233, 0.45)' },
      { pts: [[210, 48], [256, 0], [256, 130]], col: 'rgba(224, 242, 254, 0.4)' },
      { pts: [[64, 92], [210, 48], [160, 172]], col: 'rgba(56, 189, 248, 0.38)' },
      { pts: [[0, 110], [64, 92], [108, 224], [0, 256]], col: 'rgba(12, 74, 110, 0.48)' },
      { pts: [[160, 172], [256, 130], [256, 256], [108, 224]], col: 'rgba(186, 230, 253, 0.32)' },
    ];
    for (const f of facets) {
      ctx.fillStyle = f.col;
      ctx.beginPath();
      f.pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(240, 249, 255, 0.72)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    const ec = ensureEmissive();
    ec.strokeStyle = '#38bdf8';
    ec.lineWidth = 2.5;
    for (const f of facets) {
      ec.beginPath();
      f.pts.forEach(([x, y], i) => (i === 0 ? ec.moveTo(x, y) : ec.lineTo(x, y)));
      ec.closePath();
      ec.stroke();
    }
  } else {
    // Tática Padrão: brushed gunmetal steel + tactical carbon weave (neutral bright base for per-weapon tinting)
    ctx.fillStyle = '#d4d4d8';
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 8) {
      for (let x = 0; x < size; x += 8) {
        ctx.fillStyle = ((x + y) / 8) % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.14)';
        ctx.fillRect(x, y, 8, 8);
      }
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, size - 8, size - 8);
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(size, 128);
    ctx.stroke();
  }

  const map = configureColorTexture(new THREE.CanvasTexture(albedo), 4, 1, 1);
  const result: WeaponSkinTextureSet = { map };
  if (emissiveCanvas) {
    result.emissiveMap = configureColorTexture(new THREE.CanvasTexture(emissiveCanvas), 4, 1, 1);
  }
  weaponSkinTexCache.set(skinId, result);
  return result;
}

export function createInubiaSatelliteTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // 1. Base Terra Roxa (Red Soil Paulista Countryside)
  ctx.fillStyle = '#8c3b22';
  ctx.fillRect(0, 0, 1024, 1024);

  // 2. Sugarcane plantations & pastures (Green patchwork fields)
  ctx.fillStyle = '#2f5233';
  ctx.fillRect(0, 0, 480, 480);
  ctx.fillStyle = '#3a6b3f';
  ctx.fillRect(520, 0, 504, 460);
  ctx.fillStyle = '#28462b';
  ctx.fillRect(0, 520, 460, 504);
  ctx.fillStyle = '#44784a';
  ctx.fillRect(500, 500, 524, 524);

  // Field furrow lines
  ctx.strokeStyle = 'rgba(20, 35, 20, 0.35)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 1024; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 480);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(520, i);
    ctx.lineTo(1024, i);
    ctx.stroke();
  }

  // 3. Central Urban Grid of Inúbia Paulista (Blocks, Praça da Matriz, Avenida Campos Sales)
  ctx.fillStyle = '#d4d4d8'; // Streets
  // Main avenues cross
  ctx.fillRect(440, 0, 144, 1024);
  ctx.fillRect(0, 440, 1024, 144);

  // Urban block tiles with terracotta rooftops (#9a3412)
  const blockSize = 88;
  const gap = 24;
  for (let bx = 48; bx < 976; bx += blockSize + gap) {
    for (let bz = 48; bz < 976; bz += blockSize + gap) {
      // Avoid center square
      if (Math.abs(bx - 512) < 140 && Math.abs(bz - 512) < 140) continue;

      ctx.fillStyle = '#9a3412';
      ctx.fillRect(bx, bz, blockSize, blockSize);

      // Houses inner courtyard / trees
      ctx.fillStyle = '#3f6212';
      ctx.fillRect(bx + 12, bz + 12, blockSize - 24, blockSize - 24);
    }
  }

  // Praça da Matriz (Center Plaza at ~512, 512)
  ctx.fillStyle = '#166534';
  ctx.beginPath();
  ctx.arc(512, 512, 65, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 6;
  ctx.stroke();

  // Avenida Campos Sales label marker line
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(0, 512);
  ctx.lineTo(1024, 512);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  return configureColorTexture(tex, maxAnisotropy, 1, 1);
}

export function createGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return createInubiaSatelliteTexture(maxAnisotropy);
}

export function createConcreteTexture(maxAnisotropy: number, baseHex = '#8d8c86'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    ctx.fillStyle = v;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 252, 252);
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, 2, 2);
}

export function createMetalCorrugatedTexture(maxAnisotropy: number, tint = '#4b5563'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(x, 0, 6, 256);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(x + 8, 0, 6, 256);
  }

  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  for (let y = 16; y < 256; y += 64) {
    for (let x = 12; x < 256; x += 32) {
      ctx.fillRect(x, y, 3, 3);
    }
  }

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, 2, 1);
}

export function createCrateWoodTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#8b5a2b';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = y % 64 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect(0, y, 256, 30);
    ctx.fillStyle = '#5c3a1a';
    ctx.fillRect(0, y + 30, 256, 2);
  }

  ctx.strokeStyle = '#5c3a1a';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, 238, 238);
  ctx.beginPath();
  ctx.moveTo(14, 14);
  ctx.lineTo(242, 242);
  ctx.stroke();

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, 1, 1);
}

export function createRoadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3b3c40';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  ctx.fillStyle = '#eab308';
  ctx.fillRect(123, 18, 10, 88);
  ctx.fillRect(123, 146, 10, 88);

  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(12, 0, 5, 256);
  ctx.fillRect(239, 0, 5, 256);

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, 1, 16);
}

export function createGlooHexTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#0284c7');
  grad.addColorStop(0.5, '#0ea5e9');
  grad.addColorStop(1, '#0369a1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
  ctx.lineWidth = 2;
  const step = 32;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      const ox = (y / step) % 2 === 0 ? 0 : step / 2;
      ctx.beginPath();
      ctx.moveTo(x + ox, y);
      ctx.lineTo(x + ox + step * 0.5, y + step * 0.35);
      ctx.lineTo(x + ox + step * 0.5, y + step * 0.85);
      ctx.lineTo(x + ox, y + step * 1.15);
      ctx.stroke();
    }
  }

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, 2, 2);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createLobbyFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvasEl = document.createElement('canvas');
  canvasEl.width = 512;
  canvasEl.height = 512;
  const ctx = canvasEl.getContext('2d')!;

  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(245, 158, 11, 0.14)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(256, 256, 170, 0, Math.PI * 2);
  ctx.stroke();

  return configureColorTexture(new THREE.CanvasTexture(canvasEl), maxAnisotropy, 1, 1);
}
