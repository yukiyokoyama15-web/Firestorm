import * as THREE from 'three';
import { ToonCharId, ToonEmotion, ToonPose } from './toonShortsData';

export interface ToonCharacterState {
  pose: ToonPose;
  emotion: ToonEmotion;
  speaking: boolean;
  flipX: boolean;
  time: number;
  holding?: 'none' | 'hammer' | 'gear' | 'plank' | 'lantern' | 'magnifying';
}

interface Palette {
  skin: string;
  skinShade: string;
  hair: string;
  shirt: string;
  shirtAccent: string;
  pants: string;
  shoe: string;
  outline: string;
}

const CHAR_PALETTES: Record<ToonCharId, Palette> = {
  kael: {
    skin: '#f9d2b0',
    skinShade: '#e3ad82',
    hair: '#2b1e16',
    shirt: '#ef4444',
    shirtAccent: '#fbbf24',
    pants: '#1e293b',
    shoe: '#f8fafc',
    outline: '#18181b',
  },
  mira: {
    skin: '#f3c19c',
    skinShade: '#d99a72',
    hair: '#3b1f47',
    shirt: '#06b6d4',
    shirtAccent: '#f472b6',
    pants: '#334155',
    shoe: '#facc15',
    outline: '#18181b',
  },
  elgato: {
    skin: '#f59e0b',
    skinShade: '#d97706',
    hair: '#78350f',
    shirt: '#18181b',
    shirtAccent: '#fbbf24',
    pants: '#0f172a',
    shoe: '#ef4444',
    outline: '#09090b',
  },
  prof: {
    skin: '#e8b992',
    skinShade: '#cc976e',
    hair: '#e2e8f0',
    shirt: '#f8fafc',
    shirtAccent: '#0ea5e9',
    pants: '#475569',
    shoe: '#78350f',
    outline: '#18181b',
  },
};

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(9,9,11,0.52)');
  grad.addColorStop(0.55, 'rgba(9,9,11,0.22)');
  grad.addColorStop(1, 'rgba(9,9,11,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * A crisp 2D cartoon character drawn onto a high-res CanvasTexture billboard
 * that sits inside a real 3D Three.js scene with a grounded contact shadow.
 */
export class ToonSprite2D {
  public readonly charId: ToonCharId;
  public readonly root: THREE.Group;
  public readonly billboardMesh: THREE.Mesh;
  public readonly shadowMesh: THREE.Mesh;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly heightUnits: number;
  private lastRedrawKey = '';

  constructor(charId: ToonCharId, heightUnits = 2.65) {
    this.charId = charId;
    this.heightUnits = heightUnits;

    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 640;
    this.ctx = this.canvas.getContext('2d')!;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;

    this.root = new THREE.Group();

    const widthUnits = heightUnits * (512 / 640);
    const geo = new THREE.PlaneGeometry(widthUnits, heightUnits);
    // Pivot bottom-center so position.y = ground level sits feet flush on the floor!
    geo.translate(0, heightUnits * 0.5, 0);

    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      alphaTest: 0.08,
      side: THREE.DoubleSide,
      depthWrite: true,
    });
    this.billboardMesh = new THREE.Mesh(geo, this.material);
    this.billboardMesh.renderOrder = 5;
    this.root.add(this.billboardMesh);

    this.shadowTex = createContactShadowTexture();
    const sGeo = new THREE.PlaneGeometry(widthUnits * 0.72, widthUnits * 0.42);
    sGeo.rotateX(-Math.PI / 2);
    const sMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
    });
    this.shadowMesh = new THREE.Mesh(sGeo, sMat);
    this.shadowMesh.position.y = 0.025;
    this.root.add(this.shadowMesh);

    this.draw({
      pose: 'idle',
      emotion: 'none',
      speaking: false,
      flipX: false,
      time: 0,
      holding: 'none',
    });
  }

  public faceCamera(cam: THREE.Camera) {
    // Cylindrical billboard: stay upright on Y, always face camera cleanly
    const dx = cam.position.x - this.root.position.x;
    const dz = cam.position.z - this.root.position.z;
    this.billboardMesh.rotation.y = Math.atan2(dx, dz);
  }

  public update(state: ToonCharacterState) {
    // Quantize animation step at ~20fps for crisp cartoon "on twos" feel & fast Canvas2D updates
    const frameQ = Math.floor(state.time * 20);
    const key = `${frameQ}|${state.pose}|${state.emotion}|${state.speaking ? 1 : 0}|${state.flipX ? 1 : 0}|${state.holding || 'none'}`;
    if (key === this.lastRedrawKey) return;
    this.lastRedrawKey = key;
    this.draw(state);
  }

  public setShadowGroundOffset(dy: number) {
    this.shadowMesh.position.y = dy;
    const factor = Math.max(0.25, 1 - Math.abs(dy) * 0.16);
    this.shadowMesh.scale.setScalar(factor);
  }

  private draw(state: ToonCharacterState) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const p = CHAR_PALETTES[this.charId];
    const t = state.time;

    ctx.clearRect(0, 0, W, H);
    ctx.save();

    // Base anchor at bottom center (feet touch y = 590)
    const walkCycle = state.pose === 'walk' ? Math.sin(t * 11) : 0;
    const bounce =
      state.pose === 'celebrate'
        ? Math.abs(Math.sin(t * 10)) * 34
        : state.pose === 'panic'
        ? Math.abs(Math.sin(t * 16)) * 18
        : state.pose === 'walk'
        ? Math.abs(Math.sin(t * 11)) * 18
        : Math.sin(t * 3.8) * 5;

    const stretchY =
      state.pose === 'celebrate'
        ? 1 + Math.sin(t * 10) * 0.06
        : state.pose === 'panic'
        ? 1 + Math.sin(t * 16) * 0.05
        : 1 + Math.sin(t * 3.8) * 0.015;
    const squashX = 1 / Math.sqrt(stretchY);

    ctx.translate(W / 2, 594 - bounce);
    ctx.scale(state.flipX ? -squashX : squashX, stretchY);

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const sway =
      state.pose === 'panic'
        ? Math.sin(t * 22) * 0.09
        : state.pose === 'hammer'
        ? Math.sin(t * 12) * 0.06
        : state.pose === 'dive'
        ? 0.45
        : Math.sin(t * 2.8) * 0.025;
    ctx.rotate(sway);

    // Subtle paper cutout white halo sticker border for authentic 2D-in-3D pop!
    const drawLegs = () => {
      const lSwing = state.pose === 'walk' ? walkCycle * 28 : state.pose === 'celebrate' ? -18 : 0;
      const rSwing = state.pose === 'walk' ? -walkCycle * 28 : state.pose === 'celebrate' ? 18 : 0;

      // Back leg
      this.drawLimb(ctx, -32, -162, -36 + lSwing, -38, 30, p.pants, p.outline);
      this.drawShoe(ctx, -36 + lSwing, -22, p.shoe, p.outline, 1);

      // Front leg
      this.drawLimb(ctx, 32, -162, 36 + rSwing, -38, 30, p.pants, p.outline);
      this.drawShoe(ctx, 36 + rSwing, -22, p.shoe, p.outline, 1);
    };

    const drawTorso = () => {
      // Cute rounded-trapezoid cartoon torso
      ctx.beginPath();
      ctx.moveTo(-58, -295);
      ctx.quadraticCurveTo(0, -312, 58, -295);
      ctx.lineTo(68, -158);
      ctx.quadraticCurveTo(0, -142, -68, -158);
      ctx.closePath();
      ctx.fillStyle = p.shirt;
      ctx.fill();

      // Cel-shading highlight on left shoulder
      ctx.save();
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(-70, -310, 42, 170);
      // Cel-shading shadow on right side
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(36, -310, 45, 170);

      // Outfit-specific accent
      if (this.charId === 'kael') {
        // Golden chest stripe + scarf knot
        ctx.fillStyle = p.shirtAccent;
        ctx.fillRect(-70, -220, 140, 22);
        ctx.fillStyle = '#09090b';
        ctx.fillRect(-68, -168, 136, 18);
      } else if (this.charId === 'mira') {
        // Hoodie pocket + lightning emblem
        ctx.fillStyle = p.shirtAccent;
        ctx.beginPath();
        ctx.arc(0, -238, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '900 26px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', 0, -236);
      } else if (this.charId === 'elgato') {
        // Jacket lapel + gold chain
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(-22, -295);
        ctx.lineTo(0, -242);
        ctx.lineTo(22, -295);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, -252, 26, 0.2, Math.PI - 0.2);
        ctx.stroke();
      } else if (this.charId === 'prof') {
        // Lab coat tie & pocket pen
        ctx.fillStyle = '#0ea5e9';
        ctx.beginPath();
        ctx.moveTo(-14, -295);
        ctx.lineTo(14, -295);
        ctx.lineTo(8, -210);
        ctx.lineTo(0, -196);
        ctx.lineTo(-8, -210);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(26, -246, 8, 28);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(18, -228, 34, 6);
      }
      ctx.restore();

      ctx.lineWidth = 10;
      ctx.strokeStyle = p.outline;
      ctx.stroke();

      // Scarf / collar accent for Kael & Mira
      if (this.charId === 'kael') {
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = p.outline;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.ellipse(0, -298, 52, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    };

    const drawArms = () => {
      // Default resting hand positions (local to body origin)
      let lx = -96;
      let ly = -182;
      let rx = 96;
      let ry = -182;

      if (state.pose === 'wave') {
        rx = 114 + Math.sin(t * 14) * 26;
        ry = -345;
        lx = -92;
        ly = -184;
      } else if (state.pose === 'point') {
        rx = 148;
        ry = -275 + Math.sin(t * 6) * 8;
        lx = -88;
        ly = -188;
      } else if (state.pose === 'panic') {
        lx = -112;
        ly = -362 + Math.sin(t * 18) * 18;
        rx = 112;
        ry = -362 - Math.sin(t * 18) * 18;
      } else if (state.pose === 'celebrate') {
        lx = -104;
        ly = -382 + Math.sin(t * 12) * 14;
        rx = 104;
        ry = -382 - Math.sin(t * 12) * 14;
      } else if (state.pose === 'hammer') {
        const swing = Math.sin(t * 15);
        rx = 118 + swing * 22;
        ry = -270 - swing * 66;
        lx = -88;
        ly = -205;
      } else if (state.pose === 'think') {
        rx = 48;
        ry = -305;
        lx = -82;
        ly = -204;
      } else if (state.pose === 'walk') {
        lx = -94;
        ly = -196 + walkCycle * 34;
        rx = 94;
        ry = -196 - walkCycle * 34;
      } else if (state.pose === 'look') {
        rx = 66;
        ry = -386;
        lx = -92;
        ly = -185;
      }

      // Draw arms + round cartoon gloves
      this.drawLimb(ctx, -56, -278, lx, ly, 24, p.shirt, p.outline);
      this.drawHand(ctx, lx, ly, this.charId === 'elgato' ? '#fbbf24' : p.skin, p.outline);

      this.drawLimb(ctx, 56, -278, rx, ry, 24, p.shirt, p.outline);
      this.drawHand(ctx, rx, ry, this.charId === 'elgato' ? '#fbbf24' : p.skin, p.outline);

      // Held cartoon props!
      if (state.holding === 'hammer') {
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(Math.sin(t * 15) * 0.9 - 0.5);
        ctx.fillStyle = '#a16207';
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 7;
        ctx.fillRect(-8, -76, 16, 86);
        ctx.strokeRect(-8, -76, 16, 86);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-32, -96, 64, 34);
        ctx.strokeRect(-32, -96, 64, 34);
        ctx.restore();
      } else if (state.holding === 'gear') {
        ctx.save();
        ctx.translate(rx + 6, ry - 18);
        ctx.rotate(t * 2.5);
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 6;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const rOut = 32;
          const rIn = 21;
          if (i === 0) ctx.moveTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
          else ctx.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
          ctx.lineTo(Math.cos(a + 0.32) * rIn, Math.sin(a + 0.32) * rIn);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#78350f';
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (state.holding === 'magnifying') {
        ctx.save();
        ctx.translate(rx + 18, ry - 18);
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(-12, 12);
        ctx.lineTo(-2, 42);
        ctx.stroke();
        ctx.fillStyle = 'rgba(125,211,252,0.75)';
        ctx.beginPath();
        ctx.arc(6, -12, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (state.holding === 'lantern') {
        ctx.save();
        ctx.translate(rx + 10, ry + 8);
        ctx.fillStyle = '#fef08a';
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 22, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(0, 22, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    const drawHead = () => {
      const headY = -396 + Math.sin(t * 3.8 + 0.6) * 4;
      ctx.save();
      ctx.translate(0, headY);
      if (state.pose === 'think') ctx.rotate(-0.12);
      if (state.pose === 'look') ctx.rotate(-0.08);

      // Cat ears behind head for El Gato
      if (this.charId === 'elgato') {
        const earDraw = (side: number) => {
          ctx.fillStyle = p.skin;
          ctx.strokeStyle = p.outline;
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(side * 28, -58);
          ctx.lineTo(side * 78, -128);
          ctx.lineTo(side * 86, -42);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#fb7185';
          ctx.beginPath();
          ctx.moveTo(side * 42, -64);
          ctx.lineTo(side * 68, -104);
          ctx.lineTo(side * 74, -52);
          ctx.closePath();
          ctx.fill();
        };
        earDraw(-1);
        earDraw(1);
      }

      // Main big expressive chibi head (classic viral Toon proportion!)
      ctx.beginPath();
      ctx.ellipse(0, 0, 92, 86, 0, 0, Math.PI * 2);
      ctx.fillStyle = p.skin;
      ctx.fill();

      // Cel shade inside head
      ctx.save();
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.ellipse(-34, -36, 46, 36, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.skinShade;
      ctx.beginPath();
      ctx.ellipse(66, 26, 44, 72, 0.15, 0, Math.PI * 2);
      ctx.fill();
      // Cute rosy cheeks
      ctx.fillStyle = this.charId === 'elgato' ? 'rgba(251,113,133,0.4)' : 'rgba(244,63,94,0.28)';
      ctx.beginPath();
      ctx.ellipse(-52, 22, 16, 9, 0, 0, Math.PI * 2);
      ctx.ellipse(52, 22, 16, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.lineWidth = 11;
      ctx.strokeStyle = p.outline;
      ctx.stroke();

      // Hair / Hat silhouette
      if (this.charId === 'kael') {
        // Spiky adventure hair + bright red headband
        ctx.fillStyle = p.hair;
        ctx.strokeStyle = p.outline;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(-90, -24);
        ctx.quadraticCurveTo(-96, -108, -22, -104);
        ctx.lineTo(8, -134);
        ctx.lineTo(28, -102);
        ctx.lineTo(68, -120);
        ctx.lineTo(74, -84);
        ctx.quadraticCurveTo(100, -60, 90, -20);
        ctx.quadraticCurveTo(40, -56, 0, -48);
        ctx.quadraticCurveTo(-48, -58, -90, -24);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Iconic red headband
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(-88, -54, 176, 18);
        ctx.strokeRect(-88, -54, 176, 18);
      } else if (this.charId === 'mira') {
        // Stylish bob + cyan hairclip
        ctx.fillStyle = p.hair;
        ctx.strokeStyle = p.outline;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(-96, 12);
        ctx.quadraticCurveTo(-110, -106, 0, -104);
        ctx.quadraticCurveTo(110, -106, 98, 16);
        ctx.lineTo(72, -12);
        ctx.quadraticCurveTo(22, -52, -32, -46);
        ctx.quadraticCurveTo(-74, -40, -96, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.roundRect(-64, -76, 36, 16, 6);
        ctx.fill();
        ctx.stroke();
      } else if (this.charId === 'elgato') {
        // Cool cat stripes + tiny glowing visor glasses
        ctx.strokeStyle = p.hair;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(-26, -78);
        ctx.lineTo(-14, -44);
        ctx.moveTo(0, -84);
        ctx.lineTo(0, -40);
        ctx.moveTo(26, -78);
        ctx.lineTo(14, -44);
        ctx.stroke();
        // Whiskers
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-66, 12);
        ctx.lineTo(-104, 4);
        ctx.moveTo(-66, 26);
        ctx.lineTo(-104, 30);
        ctx.moveTo(66, 12);
        ctx.lineTo(104, 4);
        ctx.moveTo(66, 26);
        ctx.lineTo(104, 30);
        ctx.stroke();
      } else if (this.charId === 'prof') {
        // Fluffy white Einstein hair + round glasses!
        ctx.fillStyle = p.hair;
        ctx.strokeStyle = p.outline;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(-84, -36, 34, 0, Math.PI * 2);
        ctx.arc(-58, -76, 36, 0, Math.PI * 2);
        ctx.arc(0, -86, 40, 0, Math.PI * 2);
        ctx.arc(58, -74, 36, 0, Math.PI * 2);
        ctx.arc(84, -36, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Expressive blinking eyes!
      const blink = Math.sin(t * 1.15) > 0.96 && state.emotion !== 'alert';
      const drawEye = (ex: number) => {
        if (blink) {
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(ex - 16, -2);
          ctx.lineTo(ex + 16, -2);
          ctx.stroke();
        } else if (state.pose === 'panic') {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.ellipse(ex, -4, 18, 22, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#09090b';
          ctx.beginPath();
          ctx.arc(ex, -2, 6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#09090b';
          ctx.beginPath();
          ctx.ellipse(ex, -4, 13, 19, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(ex - 4, -10, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
      };
      drawEye(-32);
      drawEye(32);

      // Glasses for professor or cool shades for El Gato
      if (this.charId === 'prof') {
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 6;
        ctx.fillStyle = 'rgba(186,230,253,0.22)';
        ctx.beginPath();
        ctx.arc(-32, -4, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(32, -4, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-8, -4);
        ctx.lineTo(8, -4);
        ctx.stroke();
      } else if (this.charId === 'elgato') {
        ctx.fillStyle = '#18181b';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.roundRect(-58, -22, 48, 30, 8);
        ctx.roundRect(10, -22, 48, 30, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(-50, -16, 10, 14);
        ctx.fillRect(18, -16, 10, 14);
      }

      // Eyebrows driven by pose/emotion
      ctx.strokeStyle = p.outline;
      ctx.lineWidth = 7;
      if (state.pose === 'panic' || state.emotion === 'alert') {
        ctx.beginPath();
        ctx.moveTo(-48, -32);
        ctx.lineTo(-16, -42);
        ctx.moveTo(48, -32);
        ctx.lineTo(16, -42);
        ctx.stroke();
      } else if (state.emotion === 'angry') {
        ctx.beginPath();
        ctx.moveTo(-48, -38);
        ctx.lineTo(-16, -24);
        ctx.moveTo(48, -38);
        ctx.lineTo(16, -24);
        ctx.stroke();
      }

      // Talking Lip-Sync Mouth!
      const talkOpen = state.speaking ? 0.35 + Math.abs(Math.sin(t * 17)) * 0.65 : 0;
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 7;
      if (state.pose === 'panic') {
        ctx.fillStyle = '#7f1d1d';
        ctx.beginPath();
        ctx.ellipse(0, 38, 18, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (talkOpen > 0.28) {
        ctx.fillStyle = '#7f1d1d';
        ctx.beginPath();
        ctx.ellipse(0, 34, 18, 6 + talkOpen * 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Little white teeth arc
        ctx.fillStyle = '#fff';
        ctx.fillRect(-10, 26, 20, 6);
      } else if (state.pose === 'celebrate' || state.emotion === 'idea' || state.emotion === 'sparkle') {
        ctx.fillStyle = '#9f1239';
        ctx.beginPath();
        ctx.arc(0, 26, 22, 0.1, Math.PI - 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 22, 16, 0.25, Math.PI - 0.25);
        ctx.stroke();
      }

      // Floating Cartoon Emotion Icon above head!
      this.drawEmotionIcon(ctx, state.emotion, t);

      ctx.restore();
    };

    drawLegs();
    drawTorso();
    drawArms();
    drawHead();

    ctx.restore();
    this.texture.needsUpdate = true;
  }

  private drawLimb(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    thickness: number,
    fill: string,
    outline: string
  ) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = thickness + 14;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = fill;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  private drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, fill: string, outline: string) {
    ctx.fillStyle = fill;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  private drawShoe(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    fill: string,
    outline: string,
    dir: number
  ) {
    ctx.fillStyle = fill;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.ellipse(x + dir * 10, y, 28, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  private drawEmotionIcon(ctx: CanvasRenderingContext2D, emotion: ToonEmotion, t: number) {
    if (emotion === 'none') return;
    const bob = Math.sin(t * 9) * 8;
    ctx.save();
    ctx.translate(92, -108 + bob);
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 7;

    if (emotion === 'alert') {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.font = '900 44px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, 2);
    } else if (emotion === 'question') {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 40px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 2);
    } else if (emotion === 'idea') {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#09090b';
      ctx.font = '900 32px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', 0, 2);
    } else if (emotion === 'sparkle') {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(0, -28);
      ctx.lineTo(9, -9);
      ctx.lineTo(28, 0);
      ctx.lineTo(9, 9);
      ctx.lineTo(0, 28);
      ctx.lineTo(-9, 9);
      ctx.lineTo(-28, 0);
      ctx.lineTo(-9, -9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (emotion === 'sweat') {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.quadraticCurveTo(22, 6, 0, 22);
      ctx.quadraticCurveTo(-22, 6, 0, -24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (emotion === 'angry') {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.roundRect(-24, -24, 48, 48, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '900 34px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('×', 0, 0);
    } else if (emotion === 'heart') {
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(-10, -6, 13, 0, Math.PI * 2);
      ctx.arc(10, -6, 13, 0, Math.PI * 2);
      ctx.moveTo(-22, -2);
      ctx.lineTo(0, 24);
      ctx.lineTo(22, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  public getHeightUnits(): number {
    return this.heightUnits;
  }

  public dispose() {
    this.billboardMesh.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
    this.shadowMesh.geometry.dispose();
    (this.shadowMesh.material as THREE.Material).dispose();
    this.shadowTex.dispose();
  }
}
