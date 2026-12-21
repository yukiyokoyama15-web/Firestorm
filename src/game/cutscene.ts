import * as THREE from 'three';
import { gameAudio } from './audio';
import { animateCharacterRig, createCharacterModel, updateGearVisuals } from './models';
import { createWeaponModel } from './models';
import { createAirdropModel, createGlooWallModel, createPlaneModel } from './models';

export interface CutsceneState {
  time: number;
  duration: number;
  title: string;
  subtitle: string;
  actIndex: number;
  isPaused: boolean;
  cameraInfo: string;
}

export class CutsceneDirector {
  public group = new THREE.Group();
  public time = 0;
  public duration = 120.0; // 2 minutes exact!
  public isPaused = false;

  private crestGroup = new THREE.Group();
  private planeModel: { group: THREE.Group; propellers: THREE.Object3D[] } | null = null;
  private heroRig = createCharacterModel('kael');
  private enemyRig = createCharacterModel('valk');
  private squadRig = createCharacterModel('krono');
  private enemyRig2 = createCharacterModel('kael');
  private glooWall: THREE.Group | null = null;
  private glooWall2: THREE.Group | null = null;
  private airdrop: THREE.Group | null = null;
  private heroM4: THREE.Group;
  private heroAWM: THREE.Group;
  private enemyWeapon: THREE.Group;
  private tracers: Array<{ mesh: THREE.Mesh; start: THREE.Vector3; end: THREE.Vector3; speed: number; progress: number }> = [];
  private sparks: THREE.Points | null = null;
  private islandSilhouette: THREE.Group = new THREE.Group();
  private trainingRacks: THREE.Group = new THREE.Group();

  // Audio triggers
  private triggeredAudio = new Set<string>();

  constructor(private glooTex: THREE.CanvasTexture) {
    this.heroM4 = createWeaponModel('m4a1', 'default');
    this.heroAWM = createWeaponModel('awm', 'gold');
    this.enemyWeapon = createWeaponModel('scar', 'default');
    this.build3DScene();
  }

  private build3DScene() {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }

    // --- 1. STUDIO LIGHTING & CREST ---
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.65);
    const keySpot = new THREE.SpotLight(0xfff7ed, 4.5, 60, Math.PI / 4, 0.4);
    keySpot.position.set(0, 12, 10);
    const rimSpot = new THREE.SpotLight(0xf59e0b, 3.8, 50, Math.PI / 3, 0.5);
    rimSpot.position.set(-8, 5, -5);
    const blueFill = new THREE.DirectionalLight(0x38bdf8, 1.4);
    blueFill.position.set(8, 4, -3);
    this.group.add(ambientLight, keySpot, rimSpot, blueFill);

    // 3D Golden Crest with Wings & Spartan Helmet
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.94,
      roughness: 0.2,
      emissive: 0x78350f,
      emissiveIntensity: 0.3,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe4e4e7,
      metalness: 0.96,
      roughness: 0.12,
    });

    const shieldMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.2, 0.3, 6), goldMat);
    shieldMesh.rotation.z = Math.PI / 6;
    shieldMesh.position.set(0, 2.2, 0);

    const helmetMesh = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.3, 8), chromeMat);
    helmetMesh.position.set(0, 2.4, 0.28);
    helmetMesh.rotation.x = 0.2;

    const leftWing = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.38, 0.08), goldMat);
    leftWing.position.set(-1.5, 2.4, 0);
    leftWing.rotation.z = 0.45;
    const rightWing = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.38, 0.08), goldMat);
    rightWing.position.set(1.5, 2.4, 0);
    rightWing.rotation.z = -0.45;

    this.crestGroup.add(shieldMesh, helmetMesh, leftWing, rightWing);
    this.group.add(this.crestGroup);

    // Carbon Studio Floor
    const studioFloor = new THREE.Mesh(
      new THREE.CircleGeometry(30, 48),
      new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.2, metalness: 0.88 })
    );
    studioFloor.rotation.x = -Math.PI / 2;
    this.group.add(studioFloor);

    // --- 2. CLASSIC BERMUDA ISLAND SILHOUETTE (Clock Tower / Factory style) ---
    const ocean = new THREE.Mesh(
      new THREE.PlaneGeometry(1600, 1600),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.2, metalness: 0.25 })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(0, -95, -80);
    this.islandSilhouette.add(ocean);

    const islandBeach = new THREE.Mesh(
      new THREE.CylinderGeometry(200, 220, 4, 32),
      new THREE.MeshStandardMaterial({ color: 0xd6c08d, roughness: 0.9 })
    );
    islandBeach.position.set(0, -93.5, -80);
    this.islandSilhouette.add(islandBeach);

    const islandHills = new THREE.Mesh(
      new THREE.CylinderGeometry(180, 195, 8, 32),
      new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.85 })
    );
    islandHills.position.set(0, -92, -80);
    this.islandSilhouette.add(islandHills);

    // Classic Bermuda Factory / Clock Tower towers
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const bldg = new THREE.Mesh(
        new THREE.BoxGeometry(12, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0x52525b, roughness: 0.6 })
      );
      bldg.position.set(Math.cos(angle) * 45, -83, -80 + Math.sin(angle) * 45);
      this.islandSilhouette.add(bldg);
    }
    this.group.add(this.islandSilhouette);

    // Cargo Plane
    this.planeModel = createPlaneModel();
    this.planeModel.group.position.set(25, 45, -60);
    this.planeModel.group.rotation.set(0.08, -0.7, -0.1);
    this.group.add(this.planeModel.group);

    // --- 3. HERO & ENEMY RIGS ---
    updateGearVisuals(this.heroRig, 2, 2, 2);
    this.heroRig.weaponMount.add(this.heroM4);
    this.group.add(this.heroRig.root);

    updateGearVisuals(this.enemyRig, 1, 1, 1);
    this.enemyRig.weaponMount.add(this.enemyWeapon);
    this.group.add(this.enemyRig.root);

    updateGearVisuals(this.squadRig, 2, 2, 2);
    this.squadRig.weaponMount.add(createWeaponModel('mp40', 'default'));
    this.group.add(this.squadRig.root);

    updateGearVisuals(this.enemyRig2, 1, 1, 1);
    this.enemyRig2.weaponMount.add(createWeaponModel('scar', 'default'));
    this.group.add(this.enemyRig2.root);

    // Gloo Walls & Airdrop
    this.glooWall = createGlooWallModel(this.glooTex);
    this.group.add(this.glooWall);

    this.glooWall2 = createGlooWallModel(this.glooTex);
    this.group.add(this.glooWall2);

    this.airdrop = createAirdropModel();
    this.group.add(this.airdrop);

    // --- 4. TRAINING GROUNDS & WEAPON RACKS ---
    for (let i = 0; i < 4; i++) {
      const rack = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 2.2, 0.4),
        new THREE.MeshStandardMaterial({ color: 0x27272a, metalness: 0.8, roughness: 0.3 })
      );
      rack.position.set(-6 + i * 4, 1.1, -10);
      this.trainingRacks.add(rack);
    }
    this.group.add(this.trainingRacks);

    // Sparks & Particles
    const pCount = 400;
    const pGeo = new THREE.BufferGeometry();
    const pos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount * 3; i += 3) {
      pos[i] = (Math.random() - 0.5) * 20;
      pos[i + 1] = Math.random() * 10;
      pos[i + 2] = (Math.random() - 0.5) * 20;
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.sparks = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({ color: 0xfacc15, size: 0.08, transparent: true, opacity: 0.9 })
    );
    this.group.add(this.sparks);
  }

  public reset() {
    this.time = 0;
    this.isPaused = false;
    this.triggeredAudio.clear();
  }

  public seek(targetTime: number) {
    this.time = Math.max(0, Math.min(this.duration, targetTime));
  }

  public update(dt: number, camera: THREE.PerspectiveCamera): CutsceneState {
    if (!this.isPaused) {
      this.time += dt;
      if (this.time > this.duration) {
        this.time = 0;
        this.triggeredAudio.clear();
      }
    }

    const t = this.time;

    if (this.planeModel) {
      this.planeModel.propellers.forEach((p) => {
        p.rotation.z += dt * 32;
      });
    }

    // Default visibility hides
    this.crestGroup.visible = false;
    this.islandSilhouette.visible = false;
    if (this.planeModel) this.planeModel.group.visible = false;
    this.heroRig.root.visible = false;
    this.enemyRig.root.visible = false;
    this.squadRig.root.visible = false;
    this.enemyRig2.root.visible = false;
    if (this.glooWall) this.glooWall.visible = false;
    if (this.glooWall2) this.glooWall2.visible = false;
    if (this.airdrop) this.airdrop.visible = false;
    this.trainingRacks.visible = false;
    this.heroRig.muzzleFlash.visible = false;
    this.enemyRig.muzzleFlash.visible = false;
    this.enemyRig2.muzzleFlash.visible = false;

    // =========================================================================
    // ACT 1: TEAM GUSTAVO STUDIO 3D CINEMATIC INTRO (00:00 - 00:15)
    // =========================================================================
    if (t < 15.0) {
      this.crestGroup.visible = true;
      this.crestGroup.rotation.y = t * 0.5;
      this.crestGroup.position.set(0, 1.8 + Math.sin(t * 1.8) * 0.1, 0);

      const dolly = 5.5 - (t / 15.0) * 2.0;
      camera.position.set(Math.sin(t * 0.3) * 1.5, 1.9 + Math.cos(t * 0.25) * 0.3, dolly);
      camera.lookAt(0, 2.2, 0);

      if (this.sparks) {
        this.sparks.visible = true;
        this.sparks.rotation.y = t * 0.12;
      }

      return {
        time: t,
        duration: this.duration,
        title: 'TEAM GUSTAVO STUDIO',
        subtitle: 'BATTLE ROYALE 3D NEXT-GEN · EXPERIÊNCIA DEFINITIVA',
        actIndex: 1,
        isPaused: this.isPaused,
        cameraInfo: 'CAM: Studio Cinematic Dolly · 60 FPS Engine',
      };
    }

    // =========================================================================
    // ACT 2: 3D CLASSIC BERMUDA SKYDIVE & "LARGA A CÂMERA PRA TRÁS" (00:15 - 00:32)
    // =========================================================================
    if (t < 32.0) {
      const actTime = t - 15.0; // 0 to 17s
      this.islandSilhouette.visible = true;
      if (this.planeModel) this.planeModel.group.visible = true;
      this.heroRig.root.visible = true;

      if (!this.triggeredAudio.has('wind')) {
        this.triggeredAudio.add('wind');
        gameAudio.playWindRush(10.0);
      }

      const fallY = 22 - actTime * 1.3;
      this.heroRig.root.position.set(0, fallY, 0);
      this.heroRig.root.rotation.set(0.3, Math.PI, -0.1);

      const isChute = actTime >= 11.0;
      animateCharacterRig(this.heroRig, t, 0, {
        skydiving: !isChute,
        parachuting: isChute,
      });

      // Camera Pull-back action ("Larga a câmera pra trás")
      if (actTime < 4.0) {
        camera.position.set(0.15, fallY + 0.4, 1.4);
        camera.lookAt(0, fallY, -1.0);
      } else {
        const factor = (actTime - 4.0) / 13.0;
        const backDist = 1.4 + factor * 32.0;
        const height = fallY + 0.4 + factor * 18.0;
        camera.position.set(Math.sin(actTime * 0.35) * 5.0, height, backDist);
        camera.lookAt(0, fallY - 3.0, -20.0);
      }

      return {
        time: t,
        duration: this.duration,
        title: 'SALTO LIVRE NA ANTIGA BERMUDA',
        subtitle: isChute ? 'PARASQUEDAS ABERTO SOBRE FACTORY & CLOCK TOWER' : 'CÂMERA DISPARA PARA TRÁS EM QUEDA LIVRE!',
        actIndex: 2,
        isPaused: this.isPaused,
        cameraInfo: 'CAM: Dynamic Pull-Back Chase · Classic Map',
      };
    }

    // =========================================================================
    // ACT 3: POUSO TÁTICO & LOOT DE ARMAS (00:32 - 00:48)
    // =========================================================================
    if (t < 48.0) {
      const actTime = t - 32.0; // 0 to 16s
      this.heroRig.root.visible = true;
      if (this.airdrop) this.airdrop.visible = true;

      this.heroRig.root.position.set(0, 0, 0);
      this.heroRig.root.rotation.set(0, 0.3, 0);

      if (t >= 38.0 && !this.triggeredAudio.has('reload')) {
        this.triggeredAudio.add('reload');
        gameAudio.playReload();
        this.heroRig.weaponMount.children = [this.heroRig.muzzleFlash];
        this.heroRig.weaponMount.add(this.heroAWM);
      }

      animateCharacterRig(this.heroRig, t, 0, {
        crouching: actTime < 5.0,
        aiming: actTime >= 5.0,
      });

      const ang = actTime * 0.3;
      camera.position.set(Math.sin(ang) * 4.2, 1.5 + Math.sin(actTime * 1.2) * 0.2, Math.cos(ang) * 4.2);
      camera.lookAt(0, 1.2, 0);

      return {
        time: t,
        duration: this.duration,
        title: 'POUSO EM SOLO & LOOT DE ARMAS',
        subtitle: t >= 38.0 ? 'AWM SNIPER DE OURO ENGATILHADA!' : 'COLETANDO EQUIPAMENTOS TÁTICOS...',
        actIndex: 3,
        isPaused: this.isPaused,
        cameraInfo: 'CAM: Ground Sweep Orbit · Tactical Airdrop',
      };
    }

    // =========================================================================
    // ACT 4: CLOCK TOWER & FACTORY FIREFIGTH INTENSO (00:48 - 01:12)
    // =========================================================================
    if (t < 72.0) {
      const actTime = t - 48.0; // 0 to 24s
      this.heroRig.root.visible = true;
      this.enemyRig.root.visible = true;
      this.enemyRig2.root.visible = true;
      if (this.glooWall) this.glooWall.visible = true;
      if (this.glooWall2) this.glooWall2.visible = true;

      this.heroRig.root.position.set(0, 0, 0);
      this.heroRig.root.rotation.y = 0.25;
      this.enemyRig.root.position.set(12, 0, -2.5);
      this.enemyRig.root.rotation.y = -Math.PI / 2;
      this.enemyRig2.root.position.set(15, 0, 4);
      this.enemyRig2.root.rotation.y = -Math.PI / 2 - 0.5;

      if (t >= 52.0 && !this.triggeredAudio.has('gloo2')) {
        this.triggeredAudio.add('gloo2');
        gameAudio.playGlooDeploy();
      }

      const firing = Math.sin(t * 35) > 0;
      this.heroRig.muzzleFlash.visible = firing;
      this.enemyRig.muzzleFlash.visible = !firing;
      this.enemyRig2.muzzleFlash.visible = firing;

      animateCharacterRig(this.heroRig, t, 0, { aiming: true, recoil: 0.3 });
      animateCharacterRig(this.enemyRig, t, 0, { aiming: true });
      animateCharacterRig(this.enemyRig2, t, 0, { aiming: true });

      const camOrbit = actTime * 0.25;
      camera.position.set(-1.5 + Math.sin(camOrbit) * 2.0, 1.6, 2.8 + Math.cos(camOrbit) * 1.5);
      camera.lookAt(12, 1.2, 0);

      return {
        time: t,
        duration: this.duration,
        title: 'TROCAÇÃO INTESA EM CLOCK TOWER',
        subtitle: 'DEFESA GLOO WALL & DISPAROS SIMULTÂNEOS DE SQUAD!',
        actIndex: 4,
        isPaused: this.isPaused,
        cameraInfo: 'CAM: Multi-Angle Firefight Combat · Gloo Walls',
      };
    }

    // =========================================================================
    // ACT 5: AWM SNIPER KILL & CAPA HEADSHOT (01:12 - 01:35)
    // =========================================================================
    if (t < 95.0) {
      const actTime = t - 72.0; // 0 to 23s
      this.heroRig.root.visible = true;
      this.enemyRig.root.visible = true;

      this.heroRig.root.position.set(0, 0, 0);
      this.enemyRig.root.position.set(16, 0, -4);

      const isAwmShot = t >= 82.0;
      if (isAwmShot && !this.triggeredAudio.has('awm2')) {
        this.triggeredAudio.add('awm2');
        gameAudio.playGunshot('awm', 0);
        gameAudio.playCapa();
        gameAudio.playHitmarker(true, true);
      }

      if (isAwmShot) {
        this.enemyRig.root.position.y = Math.max(0, 1.2 - (t - 82.0) * 3.0);
        this.enemyRig.root.rotation.x = -Math.PI / 2;
      }

      animateCharacterRig(this.heroRig, t, 0, { aiming: !isAwmShot });
      animateCharacterRig(this.enemyRig, t, 0, { aiming: !isAwmShot });

      if (t < 80.0) {
        camera.position.set(-0.5, 1.5, 1.8);
        camera.lookAt(16, 1.3, -4);
      } else if (t < 83.0) {
        camera.position.set(-0.25, 1.48, 1.0);
        camera.lookAt(16, 1.5, -4);
      } else {
        const kick = Math.max(0, 0.45 - (t - 82.0) * 0.5);
        camera.position.set(-0.4, 1.55 + kick, 1.3 + kick);
        camera.lookAt(16, 0.8, -4);
      }

      return {
        time: t,
        duration: this.duration,
        title: isAwmShot ? 'CAPA! HEADSHOT -220' : 'MIRA ÓPTICA DE AWM',
        subtitle: isAwmShot ? 'O TIRO DE AWM QUE ATERRORIZA O SQUAD INIMIGO!' : 'ALVO NA MIRA...',
        actIndex: 5,
        isPaused: this.isPaused,
        cameraInfo: isAwmShot ? 'CAM: Slow-Mo Sniper Scope · Headshot Drop' : 'CAM: AWM Precision Aim',
      };
    }

    // =========================================================================
    // ACT 6: MODO TREINAMENTO 3D (01:35 - 01:50)
    // =========================================================================
    if (t < 110.0) {
      const actTime = t - 95.0; // 0 to 15s
      this.heroRig.root.visible = true;
      this.squadRig.root.visible = true;
      this.trainingRacks.visible = true;

      this.heroRig.root.position.set(1.5, 0, 0);
      this.squadRig.root.position.set(-1.5, 0, 0);

      animateCharacterRig(this.heroRig, t, 0, { aiming: false });
      animateCharacterRig(this.squadRig, t, 0, { aiming: false });

      const droneDist = 6.0;
      const droneAng = actTime * 0.4;
      camera.position.set(Math.sin(droneAng) * droneDist, 2.4 + Math.sin(actTime * 0.6) * 0.3, Math.cos(droneAng) * droneDist);
      camera.lookAt(0, 1.2, 0);

      return {
        time: t,
        duration: this.duration,
        title: 'MODO TREINAMENTO 3D',
        subtitle: 'ESTANDE DE TIRO COM ARMAS LENDÁRIAS E RACKS DE LOOT',
        actIndex: 6,
        isPaused: this.isPaused,
        cameraInfo: 'CAM: 360 Drone Sweep · Training Grounds',
      };
    }

    // =========================================================================
    // ACT 7: BOOYAH! #1 VITÓRIA SUPREMA (01:50 - 02:00)
    // =========================================================================
    const actTime = t - 110.0; // 0 to 10s
    this.crestGroup.visible = true;
    this.heroRig.root.visible = true;

    if (!this.triggeredAudio.has('booyah')) {
      this.triggeredAudio.add('booyah');
      gameAudio.playBooyah();
    }

    this.crestGroup.position.set(0, 3.4, -2.5);
    this.crestGroup.rotation.y = t * 0.4;

    this.heroRig.root.position.set(0, 0, 0);
    this.heroRig.root.rotation.y = Math.sin(t * 0.6) * 0.35;
    animateCharacterRig(this.heroRig, t, 0, { aiming: false });

    if (this.sparks) {
      this.sparks.visible = true;
      this.sparks.rotation.y = t * 0.25;
    }

    const orbitDist = 4.0 - (actTime / 10.0) * 0.5;
    const orbitAng = actTime * 0.55;
    camera.position.set(Math.sin(orbitAng) * orbitDist, 1.8 + Math.sin(actTime) * 0.15, Math.cos(orbitAng) * orbitDist);
    camera.lookAt(0, 1.3, 0);

    return {
      time: t,
      duration: this.duration,
      title: 'BOOYAH! #1 · VITÓRIA SUPREMA',
      subtitle: 'PRODUÇÃO EXCLUSIVA: TEAM GUSTAVO STUDIO',
      actIndex: 7,
      isPaused: this.isPaused,
      cameraInfo: 'CAM: Victory Podium Orbit · Golden Fireworks',
    };
  }
}
