import * as THREE from 'three';

function makeMat(color, roughness = 0.72, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function enableShadows(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

/**
 * Build an articulated leg pivoted at the hip (local y=0 at hip, sole at y=-0.88).
 */
function buildLeg(sideSign, mats) {
  const leg = new THREE.Group();
  leg.name = sideSign < 0 ? 'legL' : 'legR';
  leg.position.set(sideSign * 0.105, 0.88, 0);

  // Upper thigh (denim)
  const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.42, 12), mats.jeans);
  thigh.position.y = -0.21;
  leg.add(thigh);

  // Knee joint
  const knee = new THREE.Mesh(new THREE.SphereGeometry(0.071, 10, 8), mats.jeans);
  knee.position.y = -0.42;
  leg.add(knee);

  // Lower leg / calf (denim)
  const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.36, 12), mats.jeans);
  calf.position.y = -0.60;
  leg.add(calf);

  // Denim cuff
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.06, 0.045, 12), mats.jeansCuff);
  cuff.position.y = -0.77;
  leg.add(cuff);

  // Sneaker assembly (sole rests at y = -0.88)
  const sneaker = new THREE.Group();
  sneaker.position.set(0, -0.835, 0.032);

  // Rubber midsole / outsole
  const sole = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.038, 0.255), mats.sole);
  sole.position.set(0, -0.026, 0);
  sneaker.add(sole);

  // Sneaker upper body
  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.102, 0.068, 0.22), mats.sneaker);
  upper.position.set(0, 0.022, -0.008);
  sneaker.add(upper);

  // Rounded toe cap
  const toe = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), mats.sole);
  toe.scale.set(0.98, 0.56, 1.08);
  toe.position.set(0, 0.006, 0.098);
  sneaker.add(toe);

  // Heel counter
  const heel = new THREE.Mesh(new THREE.BoxGeometry(0.106, 0.078, 0.055), mats.sneakerAccent);
  heel.position.set(0, 0.026, -0.098);
  sneaker.add(heel);

  leg.add(sneaker);
  return leg;
}

/**
 * Build an articulated arm pivoted at the shoulder.
 */
function buildArm(sideSign, mats) {
  const arm = new THREE.Group();
  arm.name = sideSign < 0 ? 'armL' : 'armR';
  // Relative to torso (hip pivot at y=0.88 -> shoulder at y=0.53 above hip = 1.41m)
  arm.position.set(sideSign * 0.225, 0.53, 0);

  // Shoulder cap
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 8), mats.jacket);
  arm.add(shoulder);

  // Upper sleeve
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.26, 10), mats.jacket);
  upper.position.y = -0.13;
  arm.add(upper);

  // Elbow
  const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.049, 10, 8), mats.jacket);
  elbow.position.y = -0.26;
  arm.add(elbow);

  // Forearm sleeve
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.049, 0.041, 0.24, 10), mats.jacket);
  forearm.position.set(0, -0.38, 0.015);
  forearm.rotation.x = -0.12;
  arm.add(forearm);

  // Ribbed jacket cuff
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.04, 0.035, 10), mats.jacketTrim);
  cuff.position.set(0, -0.495, 0.03);
  arm.add(cuff);

  // Sculpted hand + thumb
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), mats.skin);
  palm.scale.set(0.72, 1.25, 0.92);
  palm.position.set(0, -0.55, 0.036);
  arm.add(palm);

  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.025, 4, 6), mats.skin);
  thumb.position.set(-sideSign * 0.022, -0.535, 0.056);
  thumb.rotation.z = sideSign * 0.45;
  arm.add(thumb);

  return arm;
}

/**
 * Create a well-proportioned, articulated human explorer character (~1.76m tall).
 * @returns {{
 *   g: THREE.Group,
 *   legL: THREE.Group,
 *   legR: THREE.Group,
 *   armL: THREE.Group,
 *   armR: THREE.Group,
 *   torso: THREE.Group,
 *   head: THREE.Group
 * }}
 */
export function createCharacter() {
  const g = new THREE.Group();
  g.name = 'explorerCharacter';

  const mats = {
    skin: makeMat(0xdcb090, 0.65, 0.02),
    hair: makeMat(0x2b211a, 0.85, 0.02),
    jacket: makeMat(0xc45a2d, 0.72, 0.04),
    jacketTrim: makeMat(0x252b32, 0.78, 0.05),
    jeans: makeMat(0x2a3f59, 0.86, 0.02),
    jeansCuff: makeMat(0x223348, 0.88, 0.02),
    sneaker: makeMat(0x364454, 0.74, 0.04),
    sneakerAccent: makeMat(0x202730, 0.7, 0.06),
    sole: makeMat(0xebebe8, 0.65, 0.02),
    backpack: makeMat(0x2e3b36, 0.8, 0.05),
    packAccent: makeMat(0x1b221f, 0.75, 0.08),
    cap: makeMat(0x22384c, 0.76, 0.04),
  };

  // Legs (attached at hip level y=0.88)
  const legL = buildLeg(-1, mats);
  const legR = buildLeg(1, mats);
  g.add(legL, legR);

  // Torso (pivoted at waist/hip y=0.88)
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 0.88, 0);
  g.add(torso);

  // Pelvis / belt
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.165, 0.12, 14), mats.jeans);
  pelvis.scale.set(1.12, 1, 0.78);
  pelvis.position.y = 0.04;
  torso.add(pelvis);

  // Jacket lower & upper chest
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.158, 0.48, 14), mats.jacket);
  chest.scale.set(1.15, 1, 0.76);
  chest.position.y = 0.34;
  torso.add(chest);

  // Front zipper placket
  const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.46, 0.025), mats.jacketTrim);
  zipper.position.set(0, 0.34, 0.135);
  torso.add(zipper);

  // Jacket collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.095, 0.075, 12, 1, false), mats.jacketTrim);
  collar.position.y = 0.60;
  torso.add(collar);

  // Backpack on back (-Z)
  const packGroup = new THREE.Group();
  packGroup.position.set(0, 0.35, -0.185);

  const packMain = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.39, 0.14), mats.backpack);
  packGroup.add(packMain);

  const packTop = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.28, 10), mats.backpack);
  packTop.rotateZ(Math.PI * 0.5);
  packTop.scale.set(0.55, 1, 0.52);
  packTop.position.set(0, 0.19, 0);
  packGroup.add(packTop);

  const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.05), mats.packAccent);
  packPocket.position.set(0, -0.06, -0.075);
  packGroup.add(packPocket);

  // Shoulder straps wrapping over chest
  for (const sx of [-0.11, 0.11]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.38, 0.24), mats.packAccent);
    strap.position.set(sx, 0.04, 0.14);
    packGroup.add(strap);
  }
  torso.add(packGroup);

  // Arms (children of torso so upper-body lean carries arms naturally)
  const armL = buildArm(-1, mats);
  const armR = buildArm(1, mats);
  torso.add(armL, armR);

  // Head (pivoted at neck y=0.61 above hip -> ~1.49m)
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.61, 0);
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.08, 10), mats.skin);
  neck.position.y = 0.03;
  head.add(neck);

  // Cranium + jaw
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.108, 14, 12), mats.skin);
  cranium.scale.set(0.92, 1.12, 0.98);
  cranium.position.y = 0.15;
  head.add(cranium);

  // Nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.042, 6), mats.skin);
  nose.rotation.x = Math.PI * 0.45;
  nose.position.set(0, 0.145, 0.108);
  head.add(nose);

  // Ears
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), mats.skin);
    ear.scale.set(0.45, 1.1, 0.7);
    ear.position.set(sx * 0.098, 0.15, -0.005);
    head.add(ear);
  }

  // Hair tuft at back & sides
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.106, 12, 10), mats.hair);
  hairBack.scale.set(0.94, 0.96, 0.9);
  hairBack.position.set(0, 0.165, -0.022);
  head.add(hairBack);

  // Baseball cap crown + front brim
  const capCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.114, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
    mats.cap
  );
  capCrown.scale.set(0.95, 0.95, 1.02);
  capCrown.position.set(0, 0.17, 0);
  head.add(capCrown);

  const capBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.112, 0.014, 14, 1, false, -1.05, 2.1), mats.cap);
  capBrim.scale.set(1.0, 1.0, 1.35);
  capBrim.position.set(0, 0.185, 0.052);
  capBrim.rotation.x = 0.12;
  head.add(capBrim);

  enableShadows(g);

  return { g, legL, legR, armL, armR, torso, head };
}
