import * as THREE from 'three';

export type TouhouCastId =
  | 'reimu'
  | 'marisa'
  | 'sakuya'
  | 'remilia'
  | 'flandre'
  | 'youmu'
  | 'yuyuko'
  | 'komachi'
  | 'eiki'
  | 'mokou'
  | 'kaguya'
  | 'lunasa'
  | 'merlin'
  | 'lyrica'
  | 'reisen'
  | 'sanae'
  | 'yukari'
  | 'aya'
  | 'suika'
  | 'alice';

export interface TouhouFigureRig {
  id: TouhouCastId;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  skirt: THREE.Group;
  hairBack: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftHandAnchor: THREE.Object3D;
  rightHandAnchor: THREE.Object3D;
  extraGroup: THREE.Group;
  leftWing?: THREE.Group;
  rightWing?: THREE.Group;
  ribbonLeft?: THREE.Object3D;
  ribbonRight?: THREE.Object3D;
  myonWisp?: THREE.Group;
}

export function resetTouhouPose(rig: TouhouFigureRig) {
  rig.root.position.set(0, 0, 0);
  rig.root.rotation.set(0, 0, 0);
  rig.root.scale.setScalar(1);

  rig.bodyPivot.position.set(0, 0, 0);
  rig.bodyPivot.rotation.set(0, 0, 0);

  rig.torso.position.set(0, 0.88, 0);
  rig.torso.rotation.set(0, 0, 0);

  rig.head.position.set(0, 0.44, 0);
  rig.head.rotation.set(0, 0, 0);

  rig.skirt.position.set(0, 0.04, 0);
  rig.skirt.rotation.set(0, 0, 0);
  rig.skirt.scale.set(1, 1, 1);

  rig.hairBack.rotation.set(0, 0, 0);

  rig.leftArm.rotation.set(0, 0, -0.14);
  rig.rightArm.rotation.set(0, 0, 0.14);
  rig.leftElbow.rotation.set(-0.08, 0, 0);
  rig.rightElbow.rotation.set(-0.08, 0, 0);

  rig.leftLeg.rotation.set(0, 0, -0.04);
  rig.rightLeg.rotation.set(0, 0, 0.04);
  rig.leftKnee.rotation.set(0, 0, 0);
  rig.rightKnee.rotation.set(0, 0, 0);

  if (rig.leftWing) rig.leftWing.rotation.set(0, 0, 0);
  if (rig.rightWing) rig.rightWing.rotation.set(0, 0, 0);
  if (rig.ribbonLeft) rig.ribbonLeft.rotation.set(0, 0, 0);
  if (rig.ribbonRight) rig.ribbonRight.rotation.set(0, 0, 0);
}

// Smooth anime profile head (gives crisp nose, delicate chin, and smooth cranium in silhouette!)
function createAnimeHeadGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.125),
    new THREE.Vector2(0.045, -0.118),
    new THREE.Vector2(0.095, -0.07),
    new THREE.Vector2(0.118, -0.01),
    new THREE.Vector2(0.124, 0.065),
    new THREE.Vector2(0.115, 0.125),
    new THREE.Vector2(0.078, 0.165),
    new THREE.Vector2(0.0, 0.175),
  ];
  return new THREE.LatheGeometry(pts, 20);
}

function createFlaredSkirtGeometry(
  topR: number,
  midR: number,
  botR: number,
  height: number,
  pleatCount = 0,
  pleatAmp = 0
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(topR, 0),
    new THREE.Vector2(midR, -height * 0.45),
    new THREE.Vector2(botR * 0.94, -height * 0.85),
    new THREE.Vector2(botR, -height),
    new THREE.Vector2(botR * 0.85, -height),
    new THREE.Vector2(0.02, -height * 0.15),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  if (pleatCount > 0 && pleatAmp > 0) {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = Math.min(1, Math.max(0, -y / height));
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      if (r > 0.04) {
        const a = Math.atan2(z, x);
        const wave = 1 + Math.sin(a * pleatCount) * pleatAmp * t * t;
        pos.setX(i, x * wave);
        pos.setZ(i, z * wave);
      }
    }
    geo.computeVertexNormals();
  }
  return geo;
}

function createTorsoGeometry(shoulderW: number, bustW: number, waistW: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(waistW * 0.92, -0.02),
    new THREE.Vector2(waistW, 0.09),
    new THREE.Vector2(bustW, 0.25),
    new THREE.Vector2(shoulderW, 0.36),
    new THREE.Vector2(shoulderW * 0.55, 0.4),
    new THREE.Vector2(0.048, 0.42),
    new THREE.Vector2(0.0, 0.42),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.scale(1.0, 1.0, 0.72);
  return geo;
}

function createHairRibbonBow(mat: THREE.Material, width: number, height: number): THREE.Group {
  const g = new THREE.Group();
  [-1, 1].forEach((side) => {
    const loopShape = new THREE.Shape();
    loopShape.moveTo(0, 0);
    loopShape.bezierCurveTo(side * width * 0.45, height * 0.95, side * width, height * 0.85, side * width * 0.92, 0.02);
    loopShape.bezierCurveTo(side * width, -height * 0.7, side * width * 0.42, -height * 0.65, 0, 0);
    const loopGeo = new THREE.ExtrudeGeometry(loopShape, { depth: 0.032, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 });
    loopGeo.center();
    const loop = new THREE.Mesh(loopGeo, mat);
    loop.position.set(side * width * 0.44, 0, 0);
    loop.rotation.z = side * 0.14;
    g.add(loop);

    // Long flowing ribbon tail
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.03, -0.01, -0.01),
      new THREE.Vector3(side * 0.11, -0.18, -0.06),
      new THREE.Vector3(side * 0.18, -0.44, -0.11),
      new THREE.Vector3(side * 0.13, -0.66, -0.16),
    ]);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.024, 6, false), mat);
    tail.scale.set(1.3, 1, 0.4);
    g.add(tail);
  });
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), mat);
  g.add(knot);
  return g;
}

function createBatWingShape(side: 1 | -1, scale = 1): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(side * 0.35 * scale, 0.38 * scale, side * 0.85 * scale, 0.56 * scale);
  s.quadraticCurveTo(side * 1.15 * scale, 0.48 * scale, side * 1.28 * scale, 0.14 * scale);
  s.quadraticCurveTo(side * 1.05 * scale, 0.22 * scale, side * 0.94 * scale, -0.08 * scale);
  s.quadraticCurveTo(side * 0.72 * scale, 0.06 * scale, side * 0.62 * scale, -0.22 * scale);
  s.quadraticCurveTo(side * 0.38 * scale, -0.08 * scale, side * 0.24 * scale, -0.26 * scale);
  s.quadraticCurveTo(side * 0.1 * scale, -0.12 * scale, 0, -0.08 * scale);
  return new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: false });
}

// ReSharper: alias helper avoided
function createBatWingMesh(side: 1 | -1, mat: THREE.Material, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(createBatWingShape(side, scale), mat);
  mesh.position.z = -0.012;
  g.add(mesh);
  return g;
}

function createCrystalBranchWing(side: 1 | -1, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const arcPts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(side * 0.42, 0.28, -0.05),
    new THREE.Vector3(side * 0.86, 0.34, -0.1),
    new THREE.Vector3(side * 1.32, 0.16, -0.14),
    new THREE.Vector3(side * 1.62, -0.08, -0.16),
  ];
  const bar = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPts), 14, 0.024, 6, false), mat);
  g.add(bar);

  // Iconic hanging diamond crystals
  for (let i = 0; i < 4; i++) {
    const t = 0.22 + i * 0.23;
    const p = new THREE.CatmullRomCurve3(arcPts).getPoint(t);
    const len = 0.34 + (i % 2) * 0.12;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.06);
    shape.lineTo(0.068, -len * 0.38);
    shape.lineTo(0, -len);
    shape.lineTo(-0.068, -len * 0.38);
    shape.closePath();
    const crystal = new THREE.Mesh(
      new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: false }),
      mat
    );
    crystal.position.set(p.x, p.y - 0.04, p.z - 0.01);
    crystal.rotation.z = side * (i * 0.08 - 0.1);
    g.add(crystal);
  }
  return g;
}

function createFeatheredWing(side: 1 | -1, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const len = 0.65 + (6 - i) * 0.12;
    const feather = new THREE.Mesh(
      new THREE.ConeGeometry(0.068, len, 5),
      mat
    );
    feather.scale.set(1.25, 1, 0.22);
    feather.position.set(side * (0.28 + i * 0.14), 0.14 - i * 0.11, -0.02);
    feather.rotation.z = side * (-1.18 - i * 0.13);
    g.add(feather);
  }
  return g;
}

function createWitchHat(mat: THREE.Material, brimR = 0.36, coneH = 0.42, tilt = -0.35): THREE.Group {
  const g = new THREE.Group();
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(brimR * 0.85, brimR, 0.028, 24), mat);
  brim.scale.set(1.06, 1, 1.0);
  g.add(brim);

  // Curved bent witch cone using TubeGeometry with tapered segments (iconic Marisa silhouette!)
  const conePts = [
    new THREE.Vector3(0, 0.01, 0),
    new THREE.Vector3(0.0, 0.16, -0.02),
    new THREE.Vector3(0.0, 0.29, -0.14),
    new THREE.Vector3(0.0, coneH, -0.34),
  ];
  const curve = new THREE.CatmullRomCurve3(conePts);
  const segs = 12;
  for (let i = 0; i < segs; i++) {
    const u0 = i / segs;
    const u1 = (i + 1) / segs;
    const p0 = curve.getPoint(u0);
    const p1 = curve.getPoint(u1);
    const r0 = 0.135 * (1 - u0 * 0.92);
    const r1 = 0.135 * (1 - u1 * 0.92);
    const h = p0.distanceTo(p1) * 1.15;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, 14), mat);
    seg.position.copy(p0).lerp(p1, 0.5);
    seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
    g.add(seg);
  }
  g.rotation.x = tilt * 0.35;
  return g;
}

function createLongHairCurtain(mat: THREE.Material, length: number, width: number, sway = 0): THREE.Group {
  const g = new THREE.Group();
  const strands = 5;
  for (let i = 0; i < strands; i++) {
    const u = (i / (strands - 1)) - 0.5;
    const len = length * (1 - Math.abs(u) * 0.22);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(u * width * 0.72, 0.08, -0.06),
      new THREE.Vector3(u * width * 0.95, -len * 0.32, -0.13),
      new THREE.Vector3(u * width * 1.15 + sway, -len * 0.7, -0.18),
      new THREE.Vector3(u * width * 1.05 + sway * 1.5, -len, -0.15),
    ]);
    const strand = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 12, 0.048 - Math.abs(u) * 0.012, 6, false),
      mat
    );
    strand.scale.set(1.25, 1, 0.65);
    g.add(strand);
  }
  return g;
}

export function createTouhouFigure(id: TouhouCastId, mat: THREE.Material): TouhouFigureRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const isTall = id === 'yukari' || id === 'komachi' || id === 'yuyuko' || id === 'kaguya' || id === 'mokou' || id === 'sakuya' || id === 'reisen';
  const heightScale = isTall ? 1.04 : id === 'flandre' || id === 'remilia' || id === 'suika' ? 0.91 : 0.98;
  bodyPivot.scale.setScalar(heightScale);

  // Smooth sculpted torso
  const torso = new THREE.Group();
  torso.position.set(0, 0.88, 0);
  bodyPivot.add(torso);

  const torsoMesh = new THREE.Mesh(
    createTorsoGeometry(0.145, 0.132, 0.095),
    mat
  );
  torso.add(torsoMesh);

  // Delicate neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.12, 10), mat);
  neck.position.set(0, 0.43, 0);
  torso.add(neck);

  // Sculpted anime head with subtle profile nose & bangs silhouette
  const head = new THREE.Group();
  head.position.set(0, 0.44, 0);
  torso.add(head);

  const cranium = new THREE.Mesh(createAnimeHeadGeometry(), mat);
  cranium.position.set(0, 0.11, 0);
  cranium.scale.set(0.95, 1.02, 1.0);
  head.add(cranium);

  // Subtle nose tip for iconic crisp side profiles!
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.042, 6), mat);
  nose.rotation.x = Math.PI * 0.48;
  nose.position.set(0, 0.088, 0.122);
  head.add(nose);

  // Anime hair cap + swept front bangs
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.68), mat);
  hairCap.position.set(0, 0.155, -0.015);
  hairCap.scale.set(1.04, 1.05, 1.08);
  head.add(hairCap);

  // Side framing bangs (iconic anime cheek-framing tufts)
  [-1, 1].forEach((s) => {
    const bang = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.24, 6), mat);
    bang.position.set(s * 0.105, 0.075, 0.068);
    bang.rotation.z = s * 0.09;
    bang.rotation.x = 0.08;
    bang.rotation.z += Math.PI;
    head.add(bang);
  });

  // Back hair container (can animate in the wind!)
  const hairBack = new THREE.Group();
  hairBack.position.set(0, 0.16, -0.04);
  head.add(hairBack);

  // Flared anime skirt / hakama / dress
  const skirt = new THREE.Group();
  skirt.position.set(0, 0.04, 0);
  torso.add(skirt);

  const longDress = id === 'yukari' || id === 'kaguya' || id === 'yuyuko' || id === 'komachi' || id === 'sanae' || id === 'eiki';
  const skirtHeight = longDress ? 0.8 : id === 'alice' || id === 'marisa' || id === 'sakuya' ? 0.56 : 0.48;
  const skirtBotR = longDress ? 0.36 : id === 'marisa' || id === 'sakuya' ? 0.38 : 0.3;
  const skirtMesh = new THREE.Mesh(
    createFlaredSkirtGeometry(0.098, skirtBotR * 0.64, skirtBotR, skirtHeight, longDress ? 8 : 12, 0.065),
    mat
  );
  skirt.add(skirtMesh);

  // Tapered anime arms with optional billowing shrine/kimono sleeves!
  const wideSleeves = id === 'reimu' || id === 'yuyuko' || id === 'kaguya' || id === 'sanae' || id === 'komachi' || id === 'aya';
  const buildArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.165, 0.36, 0);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.28, 10), mat);
    upper.position.y = -0.14;
    arm.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    arm.add(elbow);

    if (wideSleeves) {
      // Iconic flared hanging kimono sleeve!
      const sleeveShape = new THREE.Shape();
      sleeveShape.moveTo(-0.04, 0.05);
      sleeveShape.lineTo(0.04, 0.05);
      sleeveShape.lineTo(0.11, -0.24);
      sleeveShape.quadraticCurveTo(0.02, -0.34, -0.12, -0.26);
      sleeveShape.quadraticCurveTo(-0.09, -0.08, -0.04, 0.05);
      const sleeve = new THREE.Mesh(
        new THREE.ExtrudeGeometry(sleeveShape, { depth: 0.075, bevelEnabled: false }),
        mat
      );
      sleeve.position.set(side * 0.01, 0, -0.038);
      elbow.add(sleeve);
    }

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, 0.25, 10), mat);
    forearm.position.y = -0.125;
    elbow.add(forearm);

    // Delicate hand
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), mat);
    hand.scale.set(0.82, 1.18, 0.65);
    hand.position.y = -0.265;
    elbow.add(hand);

    const handAnchor = new THREE.Object3D();
    handAnchor.position.set(0, -0.28, 0.03);
    elbow.add(handAnchor);

    torso.add(arm);
    return { arm, elbow, handAnchor };
  };

  const { arm: leftArm, elbow: leftElbow, handAnchor: leftHandAnchor } = buildArm(-1);
  const { arm: rightArm, elbow: rightElbow, handAnchor: rightHandAnchor } = buildArm(1);

  // Tapered legs + boots/shoes
  const buildLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.078, 0.86, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.042, 0.42, 10), mat);
    thigh.position.y = -0.21;
    leg.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    leg.add(knee);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.028, 0.4, 10), mat);
    shin.position.y = -0.2;
    knee.add(shin);

    const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), mat);
    shoe.scale.set(0.82, 0.56, 1.65);
    shoe.position.set(0, -0.42, 0.045);
    knee.add(shoe);

    bodyPivot.add(leg);
    return { leg, knee };
  };

  const { leg: leftLeg, knee: leftKnee } = buildLeg(-1);
  const { leg: rightLeg, knee: rightKnee } = buildLeg(1);

  // Character-specific iconic headgear, hair & wings!
  const extraGroup = new THREE.Group();
  torso.add(extraGroup);

  let leftWing: THREE.Group | undefined;
  let rightWing: THREE.Group | undefined;
  let myonWisp: THREE.Group | undefined;

  if (id === 'reimu') {
    // Giant iconic twin-loop Reimu hair bow + high ponytail
    const bow = createHairRibbonBow(mat, 0.28, 0.14);
    bow.position.set(0, 0.24, -0.11);
    head.add(bow);
    hairBack.add(createLongHairCurtain(mat, 0.68, 0.26, 0));
  } else if (id === 'marisa') {
    // Iconic oversized bent witch hat + wavy hair + waist ribbon
    const hat = createWitchHat(mat, 0.38, 0.48, -0.5);
    hat.position.set(0, 0.23, -0.02);
    head.add(hat);
    hairBack.add(createLongHairCurtain(mat, 0.56, 0.32, 0));
    const backBow = createHairRibbonBow(mat, 0.16, 0.08);
    backBow.position.set(0, 0.02, -0.14);
    torso.add(backBow);
  } else if (id === 'sakuya') {
    // Short bob hair + maid headband frill + back bow
    const bob = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.165, 0.22, 16), mat);
    bob.position.set(0, 0.08, -0.03);
    head.add(bob);
    const frill = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.022, 6, 16, Math.PI), mat);
    frill.position.set(0, 0.22, 0.02);
    head.add(frill);
    const backBow = createHairRibbonBow(mat, 0.16, 0.08);
    backBow.position.set(0, 0.03, -0.15);
    torso.add(backBow);
  } else if (id === 'remilia') {
    // Mobcap bonnet + fluffy bob + iconic Bat Wings!
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 12), mat);
    cap.scale.set(1.08, 0.72, 1.05);
    cap.position.set(0, 0.235, -0.01);
    head.add(cap);
    const bob = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.165, 0.18, 14), mat);
    bob.position.set(0, 0.09, -0.03);
    head.add(bob);

    leftWing = createBatWingMesh(-1, mat, 0.92);
    leftWing.position.set(-0.08, 0.24, -0.11);
    rightWing = createBatWingMesh(1, mat, 0.92);
    rightWing.position.set(0.08, 0.24, -0.11);
    extraGroup.add(leftWing, rightWing);
  } else if (id === 'flandre') {
    // Cute cap + signature side ponytail + 7-prong crystal branch wings!
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10), mat);
    cap.scale.set(1.04, 0.65, 1.04);
    cap.position.set(0, 0.23, -0.01);
    head.add(cap);
    const sideTail = createLongHairCurtain(mat, 0.42, 0.1, 0.06);
    sideTail.position.set(0.14, 0.15, 0);
    head.add(sideTail);

    leftWing = createCrystalBranchWing(-1, mat);
    leftWing.position.set(-0.06, 0.22, -0.12);
    rightWing = createCrystalBranchWing(1, mat);
    rightWing.position.set(0.06, 0.22, -0.12);
    extraGroup.add(leftWing, rightWing);
  } else if (id === 'youmu') {
    // Short crisp bob + cute headband bow + floating Myon spirit wisp!
    const bob = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.165, 0.2, 16), mat);
    bob.position.set(0, 0.09, -0.03);
    head.add(bob);
    const bow = createHairRibbonBow(mat, 0.12, 0.06);
    bow.position.set(-0.1, 0.24, -0.04);
    bow.rotation.z = 0.45;
    head.add(bow);

    myonWisp = new THREE.Group();
    const mOrb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), mat);
    const mTail = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, -0.05, 0),
          new THREE.Vector3(0.12, -0.22, -0.08),
          new THREE.Vector3(-0.05, -0.44, -0.12),
        ]),
        10,
        0.05,
        8,
        false
      ),
      mat
    );
    myonWisp.add(mOrb, mTail);
    myonWisp.position.set(0.55, 0.65, -0.25);
    extraGroup.add(myonWisp);
  } else if (id === 'yuyuko') {
    // Spirit hat cap + wispy veil + fluffy bob
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.12, 16), mat);
    hat.position.set(0, 0.24, 0);
    head.add(hat);
    const emblem = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 4), mat);
    emblem.position.set(0, 0.28, 0.16);
    head.add(emblem);
    hairBack.add(createLongHairCurtain(mat, 0.34, 0.28, 0));
  } else if (id === 'komachi') {
    // Long flowing ponytail hair + wide side hair tie
    hairBack.add(createLongHairCurtain(mat, 0.72, 0.3, 0.08));
    const bow = createHairRibbonBow(mat, 0.13, 0.06);
    bow.position.set(0.11, 0.16, -0.08);
    head.add(bow);
  } else if (id === 'eiki') {
    // Tall stern Judge Hat (iconic silhouette in the 50/50 split!)
    const hatBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.13, 18), mat);
    hatBase.position.set(0, 0.25, 0);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.025, 18), mat);
    brim.position.set(0, 0.19, 0);
    head.add(hatBase, brim);
    hairBack.add(createLongHairCurtain(mat, 0.3, 0.24, 0));
  } else if (id === 'mokou') {
    // Wild ultra-long spiky hair + hair bows
    hairBack.add(createLongHairCurtain(mat, 0.92, 0.38, 0.04));
    const bow = createHairRibbonBow(mat, 0.16, 0.07);
    bow.position.set(0, 0.26, -0.06);
    head.add(bow);
  } else if (id === 'kaguya') {
    // Ultra-long royal flowing hime-cut hair
    hairBack.add(createLongHairCurtain(mat, 1.05, 0.36, 0));
  } else if (id === 'lunasa' || id === 'merlin' || id === 'lyrica') {
    // Prismriver Trio pointed musical hats!
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.3, 12), mat);
    hat.position.set(0, 0.3, 0);
    head.add(hat);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.025, 16), mat);
    brim.position.set(0, 0.2, 0);
    head.add(brim);
    hairBack.add(createLongHairCurtain(mat, 0.38, 0.24, 0));
  } else if (id === 'reisen') {
    // Iconic tall bent bunny ears + sleek long straight hair!
    [-0.065, 0.065].forEach((ex, i) => {
      const ear = new THREE.Group();
      ear.position.set(ex, 0.24, -0.02);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.28, 10), mat);
      base.position.y = 0.14;
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.032, 0.22, 10), mat);
      tip.position.set(i === 0 ? -0.03 : 0.02, 0.34, i === 0 ? -0.06 : -0.02);
      tip.rotation.x = i === 0 ? -0.42 : -0.18;
      ear.add(base, tip);
      ear.rotation.z = i === 0 ? 0.14 : -0.1;
      head.add(ear);
    });
    hairBack.add(createLongHairCurtain(mat, 0.78, 0.3, 0));
  } else if (id === 'sanae') {
    // Long flowing hair + frog hairpin + hair bow
    hairBack.add(createLongHairCurtain(mat, 0.74, 0.3, 0));
    const bow = createHairRibbonBow(mat, 0.15, 0.07);
    bow.position.set(0.11, 0.21, -0.05);
    head.add(bow);
  } else if (id === 'yukari') {
    // Large mobcap bonnet with long streaming ribbons + wavy hair
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 12), mat);
    cap.scale.set(1.08, 0.78, 1.06);
    cap.position.set(0, 0.24, -0.01);
    head.add(cap);
    const bow = createHairRibbonBow(mat, 0.2, 0.09);
    bow.position.set(0, 0.24, 0.09);
    head.add(bow);
    hairBack.add(createLongHairCurtain(mat, 0.68, 0.34, 0));
  } else if (id === 'aya') {
    // Small iconic tokin cap + sweeping feathered crow wing!
    const tokin = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.08, 8), mat);
    tokin.position.set(0, 0.27, 0.06);
    head.add(tokin);
    const bob = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.165, 0.19, 14), mat);
    bob.position.set(0, 0.09, -0.03);
    head.add(bob);
    rightWing = createFeatheredWing(1, mat);
    rightWing.position.set(0.08, 0.26, -0.11);
    leftWing = createFeatheredWing(-1, mat);
    leftWing.position.set(-0.08, 0.26, -0.11);
    extraGroup.add(leftWing, rightWing);
  } else if (id === 'suika') {
    // Iconic twin oni curved horns + bouncy hair ribbons!
    [-0.08, 0.08].forEach((hx, i) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.26, 8), mat);
      horn.position.set(hx, 0.31, 0.04);
      horn.rotation.z = i === 0 ? 0.36 : -0.36;
      horn.rotation.x = 0.28;
      head.add(horn);
    });
    const bow = createHairRibbonBow(mat, 0.16, 0.08);
    bow.position.set(0, 0.2, -0.14);
    head.add(bow);
    hairBack.add(createLongHairCurtain(mat, 0.45, 0.26, 0));
  } else if (id === 'alice') {
    // Sleek bob hair + delicate headband bow
    const bob = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.175, 0.24, 16), mat);
    bob.position.set(0, 0.08, -0.03);
    head.add(bob);
    const bow = createHairRibbonBow(mat, 0.13, 0.06);
    bow.position.set(0, 0.25, 0.02);
    head.add(bow);
  }

  return {
    id,
    root,
    bodyPivot,
    torso,
    head,
    skirt,
    hairBack,
    leftArm,
    rightArm,
    leftElbow,
    rightElbow,
    leftLeg,
    rightLeg,
    leftKnee,
    rightKnee,
    leftHandAnchor,
    rightHandAnchor,
    extraGroup,
    leftWing,
    rightWing,
    myonWisp,
  };
}
