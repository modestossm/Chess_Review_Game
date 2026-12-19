import * as THREE from 'three';
import type { BotVisualSpec } from '../botCatalog';
import { createChessPiece3D } from './chessPieceGeometry';

export interface BotRig {
  root: THREE.Group;
  headGroup: THREE.Group;
  pieceOrbit: THREE.Group;
  spinners: THREE.Object3D[];
  pulsers: Array<{ material: THREE.MeshStandardMaterial; base: number; amp: number; speed: number }>;
  holoRings: THREE.Object3D[];
}

interface BotMaterialSet {
  primary: THREE.MeshStandardMaterial;
  secondary: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  eye: THREE.MeshStandardMaterial;
  darkGlass: THREE.MeshPhysicalMaterial;
  chrome: THREE.MeshStandardMaterial;
}

function createMaterials(spec: BotVisualSpec): BotMaterialSet {
  const { palette } = spec;
  const primary = new THREE.MeshStandardMaterial({
    color: palette.primary,
    metalness: palette.metalness,
    roughness: palette.roughness,
  });
  const secondary = new THREE.MeshStandardMaterial({
    color: palette.secondary,
    metalness: Math.min(0.95, palette.metalness + 0.12),
    roughness: Math.max(0.15, palette.roughness - 0.05),
  });
  const accent = new THREE.MeshStandardMaterial({
    color: palette.accent,
    emissive: palette.accent,
    emissiveIntensity: spec.threatLevel >= 7 ? 0.55 : 0.22,
    metalness: 0.55,
    roughness: 0.28,
  });
  const eye = new THREE.MeshStandardMaterial({
    color: palette.eye,
    emissive: palette.eye,
    emissiveIntensity: spec.threatLevel >= 8 ? 2.4 : spec.threatLevel >= 5 ? 1.5 : 0.9,
    metalness: 0.1,
    roughness: 0.15,
  });
  const darkGlass = new THREE.MeshPhysicalMaterial({
    color: 0x0b0e14,
    metalness: 0.15,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const chrome = new THREE.MeshStandardMaterial({
    color: 0xd4dbe3,
    metalness: 0.94,
    roughness: 0.14,
  });

  return { primary, secondary, accent, eye, darkGlass, chrome };
}

function addShoulderPauldron(
  parent: THREE.Group,
  side: -1 | 1,
  mat: THREE.Material,
  spikeMat: THREE.Material | null,
  options: { width?: number; height?: number; y?: number; spikes?: number; heavy?: boolean; angular?: boolean } = {},
) {
  const { width = 0.28, height = 0.24, y = 0.56, spikes = 0, heavy = false, angular = false } = options;
  const pauldron = new THREE.Group();
  pauldron.position.set(side * (heavy ? 0.62 : 0.48), y, 0);

  if (angular || heavy) {
    // Layered angular mecha armor shoulder + upper arm
    const upperPlate = new THREE.Mesh(
      new THREE.BoxGeometry(width * 1.15, height * 0.62, width * 1.18),
      mat,
    );
    upperPlate.position.set(side * 0.04, 0.06, 0);
    upperPlate.rotation.z = -side * 0.28;
    pauldron.add(upperPlate);

    const bevelCap = new THREE.Mesh(
      new THREE.CylinderGeometry(width * 0.42, width * 0.72, height * 0.45, 4),
      mat,
    );
    bevelCap.position.set(side * 0.06, 0.16, 0);
    bevelCap.rotation.y = Math.PI / 4;
    bevelCap.rotation.z = -side * 0.22;
    pauldron.add(bevelCap);

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(width * 0.36, width * 0.3, 0.44, 6),
      spikeMat ?? mat,
    );
    upperArm.position.set(side * 0.08, -0.22, 0);
    upperArm.rotation.z = side * 0.08;
    pauldron.add(upperArm);

    if (spikes > 0 && spikeMat) {
      for (let i = 0; i < spikes; i += 1) {
        const t = spikes === 1 ? 0 : (i / (spikes - 1) - 0.5) * 2;
        const spikeLen = (heavy ? 0.38 : 0.28) + (1 - Math.abs(t)) * 0.1;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.055, spikeLen, 5), spikeMat);
        spike.position.set(side * (0.1 + i * 0.05), 0.3 + (1 - Math.abs(t)) * 0.04, t * 0.16);
        spike.rotation.z = -side * (0.34 + i * 0.1);
        spike.rotation.x = t * 0.22;
        pauldron.add(spike);
      }
    }
  } else {
    // Sleek compact shoulder + articulated arm for beginner/casual bots
    const cap = new THREE.Mesh(new THREE.SphereGeometry(width * 0.75, 16, 12), mat);
    cap.scale.set(1.0, 0.9, 0.92);
    pauldron.add(cap);

    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(width * 0.42, 0.26, 8, 12), mat);
    arm.position.set(side * 0.06, -0.22, 0.03);
    arm.rotation.z = side * 0.12;
    pauldron.add(arm);
  }

  parent.add(pauldron);
}

function addHologramGrid(parent: THREE.Group, colorHex: number, radius: number, y: number): THREE.Group {
  const ringGroup = new THREE.Group();
  ringGroup.position.set(0, y, 0);

  const ringMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  const outer = new THREE.Mesh(new THREE.RingGeometry(radius * 0.88, radius, 36), ringMat);
  outer.rotation.x = Math.PI / 2;
  ringGroup.add(outer);

  const inner = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.56, radius * 0.6, 36),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    }),
  );
  inner.rotation.x = Math.PI / 2;
  ringGroup.add(inner);

  parent.add(ringGroup);
  return ringGroup;
}

export function buildBotBust(spec: BotVisualSpec): BotRig {
  const root = new THREE.Group();
  const headGroup = new THREE.Group();
  const spinners: THREE.Object3D[] = [];
  const pulsers: BotRig['pulsers'] = [];
  const holoRings: THREE.Object3D[] = [];

  const m = createMaterials(spec);
  const { archetype } = spec;

  // Base torso anchor sits around y = 0.0 .. 0.65, head sits around y = 0.95 .. 1.45
  switch (archetype) {
    case 'baby': {
      // BOT-100 Pip: cute ceramic baby bot with blue pacifier
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.28, 12, 20), m.primary);
      torso.position.y = 0.34;
      root.add(torso);

      const bib = new THREE.Mesh(new THREE.SphereGeometry(0.39, 18, 14, 0, Math.PI * 2, 0.8, 1.1), m.secondary);
      bib.position.set(0, 0.36, 0.04);
      root.add(bib);

      // Chubby arms
      for (const side of [-1, 1] as const) {
        const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.22, 8, 12), m.primary);
        arm.position.set(side * 0.44, 0.34, 0.14);
        arm.rotation.z = side * 0.45;
        arm.rotation.x = -0.35;
        root.add(arm);
      }

      headGroup.position.set(0, 0.98, 0);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.47, 24, 20), m.primary);
      head.scale.set(1.04, 0.96, 0.98);
      headGroup.add(head);

      // Ear caps
      for (const side of [-1, 1] as const) {
        const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 16), m.secondary);
        ear.rotation.z = Math.PI / 2;
        ear.position.set(side * 0.47, 0, 0);
        headGroup.add(ear);
      }

      // Big cute eyes with bright catchlights
      const scleraMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.15 });
      const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      for (const side of [-1, 1] as const) {
        const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 14), scleraMat);
        sclera.position.set(side * 0.17, 0.07, 0.39);
        headGroup.add(sclera);

        const iris = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 12), m.eye);
        iris.position.set(side * 0.17, 0.07, 0.445);
        headGroup.add(iris);

        const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), catchMat);
        catchlight.position.set(side * 0.17 + 0.03, 0.1, 0.515);
        headGroup.add(catchlight);
      }

      // Pacifier shield + handle ring
      const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.05, 18), m.accent);
      shield.rotation.x = Math.PI / 2;
      shield.position.set(0, -0.14, 0.44);
      headGroup.add(shield);

      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 10, 18), m.secondary);
      handle.position.set(0, -0.19, 0.48);
      handle.rotation.x = 0.45;
      headGroup.add(handle);

      root.add(headGroup);
      break;
    }

    case 'pod': {
      // BOT-200 Bibo: friendly egg-pod droid with glowing LED smile
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 20), m.primary);
      body.scale.set(0.98, 1.08, 0.92);
      body.position.y = 0.48;
      root.add(body);

      for (const side of [-1, 1] as const) {
        const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.24, 8, 12), m.primary);
        arm.position.set(side * 0.52, 0.42, 0.12);
        arm.rotation.z = side * 0.35;
        arm.rotation.x = -0.25;
        root.add(arm);
      }

      headGroup.position.set(0, 1.02, 0);
      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.44, 24, 20), m.primary);
      helm.scale.set(1.06, 0.92, 0.96);
      headGroup.add(helm);

      const visor = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 16), m.darkGlass);
      visor.scale.set(1.08, 0.72, 0.7);
      visor.position.set(0, 0.01, 0.2);
      headGroup.add(visor);

      // Glowing emerald eyes + happy arc dots
      for (const side of [-1, 1] as const) {
        const ledEye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 12), m.eye);
        ledEye.scale.set(1.15, 0.9, 0.6);
        ledEye.position.set(side * 0.14, 0.06, 0.44);
        headGroup.add(ledEye);
      }
      for (let i = -2; i <= 2; i += 1) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), m.eye);
        dot.position.set(i * 0.048, -0.08 + Math.abs(i) * 0.014, 0.455 - Math.abs(i) * 0.015);
        headGroup.add(dot);
      }
      root.add(headGroup);
      break;
    }

    case 'windup': {
      // BOT-400 Tico: yellow clockwork tin toy with exposed gears & spinning back key
      const chest = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.68, 0.52), m.primary);
      chest.position.y = 0.42;
      root.add(chest);

      const chestInset = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.08), m.secondary);
      chestInset.position.set(0, 0.42, 0.24);
      root.add(chestInset);

      // Rotating gear on chest
      const gear = new THREE.Group();
      gear.position.set(0, 0.42, 0.29);
      gear.add(new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 16), m.accent));
      for (let i = 0; i < 8; i += 1) {
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.055, 0.03), m.accent);
        const a = (i / 8) * Math.PI * 2;
        tooth.position.set(Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0);
        tooth.rotation.z = a;
        gear.add(tooth);
      }
      root.add(gear);
      spinners.push(gear);

      // Spinning wind-up key on back
      const windupKey = new THREE.Group();
      windupKey.position.set(0, 0.46, -0.34);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 10), m.accent);
      shaft.rotation.x = Math.PI / 2;
      windupKey.add(shaft);
      for (const side of [-1, 1] as const) {
        const wing = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.026, 8, 16), m.accent);
        wing.position.set(side * 0.11, 0, -0.1);
        windupKey.add(wing);
      }
      root.add(windupKey);
      spinners.push(windupKey);

      for (const side of [-1, 1] as const) {
        const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.16, 14), m.secondary);
        shoulder.rotation.z = Math.PI / 2;
        shoulder.position.set(side * 0.46, 0.56, 0);
        root.add(shoulder);
      }

      headGroup.position.set(0, 1.08, 0);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.39, 20, 16), m.primary);
      headGroup.add(dome);

      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.24, 8), m.secondary);
      antenna.position.y = 0.46;
      headGroup.add(antenna);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), m.accent);
      tip.position.y = 0.59;
      headGroup.add(tip);

      for (const side of [-1, 1] as const) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.025, 10, 18), m.secondary);
        rim.position.set(side * 0.15, 0.04, 0.35);
        headGroup.add(rim);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 12), m.eye);
        bulb.position.set(side * 0.15, 0.04, 0.34);
        headGroup.add(bulb);
      }
      root.add(headGroup);
      break;
    }

    case 'rusty': {
      // BOT-600 Ferrugem: retro iron workshop bot with binocular camera lenses
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.72, 12), m.primary);
      torso.position.y = 0.38;
      root.add(torso);

      const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.34, 0.12), m.secondary);
      chestPlate.position.set(0, 0.44, 0.38);
      root.add(chestPlate);

      addShoulderPauldron(root, -1, m.primary, null, { width: 0.24, height: 0.24, y: 0.56 });
      addShoulderPauldron(root, 1, m.primary, null, { width: 0.24, height: 0.24, y: 0.56 });

      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.22, 10), m.secondary);
      neck.position.y = 0.82;
      root.add(neck);

      headGroup.position.set(0, 1.12, 0);
      const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.46, 0.52), m.primary);
      headGroup.add(headBox);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 0.14, 12), m.secondary);
      cap.position.y = 0.29;
      headGroup.add(cap);

      // Twin binocular camera barrels
      for (const side of [-1, 1] as const) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.2, 16), m.secondary);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(side * 0.17, 0.02, 0.3);
        headGroup.add(barrel);

        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 12), m.eye);
        lens.scale.set(1, 1, 0.45);
        lens.position.set(side * 0.17, 0.02, 0.39);
        headGroup.add(lens);
      }
      root.add(headGroup);
      break;
    }

    case 'helper': {
      // BOT-800 Byte: sleek white/graphite attentive droid with focused turquoise visor
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.72, 18), m.primary);
      torso.position.y = 0.38;
      root.add(torso);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 10, 24), m.accent);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 0.72;
      root.add(collar);

      addShoulderPauldron(root, -1, m.primary, null, { width: 0.26, height: 0.24, y: 0.54 });
      addShoulderPauldron(root, 1, m.primary, null, { width: 0.26, height: 0.24, y: 0.54 });

      headGroup.position.set(0, 1.08, 0);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.43, 24, 20), m.primary);
      head.scale.set(1.1, 0.9, 0.95);
      headGroup.add(head);

      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.3, 0.22), m.darkGlass);
      visor.position.set(0, 0.02, 0.32);
      headGroup.add(visor);

      // Focused slightly angled digital eyes
      for (const side of [-1, 1] as const) {
        const eyeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.075, 0.04), m.eye);
        eyeMesh.position.set(side * 0.16, 0.03, 0.435);
        eyeMesh.rotation.z = -side * 0.12;
        headGroup.add(eyeMesh);
      }
      root.add(headGroup);
      break;
    }

    case 'humanoid': {
      // BOT-1000 Vetor: athletic silver-white android with sky-blue optical bar
      const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.34, 0.76, 8), m.primary);
      chest.position.y = 0.4;
      root.add(chest);

      const sternum = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), m.accent);
      sternum.scale.set(1, 1.1, 0.45);
      sternum.position.set(0, 0.48, 0.41);
      root.add(sternum);

      addShoulderPauldron(root, -1, m.primary, null, { width: 0.28, height: 0.25, y: 0.58 });
      addShoulderPauldron(root, 1, m.primary, null, { width: 0.28, height: 0.25, y: 0.58 });

      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.2, 12), m.secondary);
      neck.position.y = 0.84;
      root.add(neck);

      headGroup.position.set(0, 1.14, 0);
      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 16), m.primary);
      helm.scale.set(0.95, 1.08, 1.02);
      headGroup.add(helm);

      const facePlate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.22), m.darkGlass);
      facePlate.position.set(0, 0.02, 0.25);
      headGroup.add(facePlate);

      const opticBar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, 0.05), m.eye);
      opticBar.position.set(0, 0.04, 0.365);
      headGroup.add(opticBar);
      root.add(headGroup);
      break;
    }

    case 'steampunk': {
      // BOT-1200 Chronos: aged-brass steampunk automaton with ticking analog clock chest
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.42, 0.78, 14), m.primary);
      torso.position.y = 0.42;
      root.add(torso);

      // Analog clock face on chest
      const clockGroup = new THREE.Group();
      clockGroup.position.set(0, 0.46, 0.45);
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 10, 24), m.accent);
      clockGroup.add(bezel);
      const dial = new THREE.Mesh(
        new THREE.CircleGeometry(0.2, 24),
        new THREE.MeshStandardMaterial({ color: 0xf5ebd6, roughness: 0.55 }),
      );
      clockGroup.add(dial);

      const minuteHand = new THREE.Group();
      const handMesh = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.16, 0.015), m.secondary);
      handMesh.position.y = 0.06;
      minuteHand.add(handMesh);
      minuteHand.position.z = 0.015;
      clockGroup.add(minuteHand);
      spinners.push(minuteHand);

      const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.1, 0.015), m.secondary);
      hourHand.position.set(0.04, 0.02, 0.012);
      hourHand.rotation.z = -1.1;
      clockGroup.add(hourHand);
      root.add(clockGroup);

      addShoulderPauldron(root, -1, m.primary, m.secondary, { width: 0.3, height: 0.26, y: 0.58, angular: true });
      addShoulderPauldron(root, 1, m.primary, m.secondary, { width: 0.3, height: 0.26, y: 0.58, angular: true });

      headGroup.position.set(0, 1.15, 0);
      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.37, 20, 16), m.primary);
      helm.scale.set(0.95, 1.05, 1);
      headGroup.add(helm);

      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.52), m.accent);
      crest.position.set(0, 0.34, 0);
      headGroup.add(crest);

      for (const side of [-1, 1] as const) {
        const goggleRim = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.026, 10, 18), m.secondary);
        goggleRim.position.set(side * 0.14, 0.04, 0.34);
        headGroup.add(goggleRim);
        const goggleEye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), m.eye);
        goggleEye.scale.set(1, 1, 0.5);
        goggleEye.position.set(side * 0.14, 0.04, 0.34);
        headGroup.add(goggleEye);
      }
      root.add(headGroup);
      break;
    }

    case 'chrome': {
      // BOT-1400 Cromo: mirror-chrome athletic cyborg with sharp amber slit visor
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.36, 0.8, 8), m.primary);
      torso.position.y = 0.42;
      root.add(torso);

      const pecPlate = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.28, 0.24), m.chrome);
      pecPlate.position.set(0, 0.52, 0.33);
      root.add(pecPlate);

      addShoulderPauldron(root, -1, m.chrome, m.secondary, { width: 0.3, height: 0.26, y: 0.6, angular: true });
      addShoulderPauldron(root, 1, m.chrome, m.secondary, { width: 0.3, height: 0.26, y: 0.6, angular: true });

      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.22, 10), m.secondary);
      neck.position.y = 0.88;
      root.add(neck);

      headGroup.position.set(0, 1.18, 0);
      const helm = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), m.chrome);
      helm.scale.set(0.92, 1.12, 1.04);
      headGroup.add(helm);

      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.58), m.secondary);
      fin.position.set(0, 0.36, -0.02);
      headGroup.add(fin);

      // Sharp horizontal amber visor slit
      const visorBack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.12, 0.14), m.secondary);
      visorBack.position.set(0, 0.04, 0.31);
      headGroup.add(visorBack);
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.06), m.eye);
      slit.position.set(0, 0.04, 0.38);
      headGroup.add(slit);
      root.add(headGroup);
      break;
    }

    case 'stealth': {
      // BOT-1600 Espectro: dark carbon stealth cyborg with translucent cyan HUD visor
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.34, 0.8, 6), m.primary);
      torso.position.y = 0.42;
      root.add(torso);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.18, 6), m.secondary);
      collar.position.y = 0.8;
      root.add(collar);

      addShoulderPauldron(root, -1, m.primary, m.secondary, { width: 0.3, height: 0.26, y: 0.58, angular: true });
      addShoulderPauldron(root, 1, m.primary, m.secondary, { width: 0.3, height: 0.26, y: 0.58, angular: true });

      headGroup.position.set(0, 1.16, 0);
      const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 1), m.primary);
      skull.scale.set(0.9, 1.08, 1.05);
      headGroup.add(skull);

      // Glowing translucent wrap-around HUD visor
      const hudMat = new THREE.MeshPhysicalMaterial({
        color: 0x06b6d4,
        emissive: 0x0891b2,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.72,
        roughness: 0.1,
        metalness: 0.2,
      });
      const hudVisor = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4, 0.39, 0.16, 20, 1, true, -Math.PI * 0.38, Math.PI * 0.76),
        hudMat,
      );
      hudVisor.position.set(0, 0.04, 0.04);
      headGroup.add(hudVisor);

      for (const side of [-1, 1] as const) {
        const innerEye = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.032, 0.04), m.eye);
        innerEye.position.set(side * 0.13, 0.04, 0.36);
        headGroup.add(innerEye);
      }

      holoRings.push(addHologramGrid(root, 0x22d3ee, 0.92, 0.14));
      root.add(headGroup);
      break;
    }

    case 'sentinel': {
      // BOT-1800 Sentinela: heavy gunmetal combat sentinel with sculpted tactical helm & crimson slit
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.38, 0.82, 6), m.primary);
      torso.position.y = 0.44;
      root.add(torso);

      const armorChest = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.24), m.secondary);
      armorChest.position.set(0, 0.52, 0.34);
      root.add(armorChest);

      addShoulderPauldron(root, -1, m.primary, m.secondary, { width: 0.34, height: 0.3, y: 0.62, spikes: 1, heavy: true });
      addShoulderPauldron(root, 1, m.primary, m.secondary, { width: 0.34, height: 0.3, y: 0.62, spikes: 1, heavy: true });

      headGroup.position.set(0, 1.18, 0);
      const helmCore = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.25, 0.56, 6), m.primary);
      headGroup.add(helmCore);

      const helmDome = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.33, 0.18, 6), m.secondary);
      helmDome.position.y = 0.34;
      headGroup.add(helmDome);

      const visorRecess = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.18), m.darkGlass);
      visorRecess.position.set(0, 0.04, 0.24);
      headGroup.add(visorRecess);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.11, 0.38), m.secondary);
      brow.position.set(0, 0.16, 0.14);
      brow.rotation.x = 0.22;
      headGroup.add(brow);

      // Angled menacing crimson V-visor
      for (const side of [-1, 1] as const) {
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.044, 0.06), m.eye);
        slit.position.set(side * 0.11, 0.04, 0.32);
        slit.rotation.z = -side * 0.2;
        headGroup.add(slit);
      }
      pulsers.push({ material: m.eye, base: 1.9, amp: 0.6, speed: 2.6 });
      root.add(headGroup);
      break;
    }

    case 'valkyr': {
      // BOT-2000 Valkyr: spiked obsidian war-mech with multi-optic predator cluster
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.38, 0.86, 6), m.primary);
      torso.position.y = 0.44;
      root.add(torso);

      const chestVent = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), m.eye);
      chestVent.scale.set(1.1, 0.7, 0.45);
      chestVent.position.set(0, 0.54, 0.48);
      root.add(chestVent);

      addShoulderPauldron(root, -1, m.primary, m.secondary, {
        width: 0.4,
        height: 0.35,
        y: 0.62,
        spikes: 3,
        heavy: true,
      });
      addShoulderPauldron(root, 1, m.primary, m.secondary, {
        width: 0.4,
        height: 0.35,
        y: 0.62,
        spikes: 3,
        heavy: true,
      });

      headGroup.position.set(0, 1.2, 0);
      const helm = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 1), m.primary);
      helm.scale.set(0.88, 1.15, 1.05);
      headGroup.add(helm);

      // Swept horn fins
      for (const side of [-1, 1] as const) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.42, 5), m.secondary);
        horn.position.set(side * 0.28, 0.3, -0.05);
        horn.rotation.z = -side * 0.36;
        horn.rotation.x = -0.25;
        headGroup.add(horn);
      }

      // 6 predatory crimson optical sensors
      const eyeCoords: Array<[number, number, number, number]> = [
        [-0.14, 0.08, 0.35, 0.045],
        [0.14, 0.08, 0.35, 0.045],
        [-0.21, 0.01, 0.32, 0.032],
        [0.21, 0.01, 0.32, 0.032],
        [-0.08, -0.02, 0.37, 0.03],
        [0.08, -0.02, 0.37, 0.03],
      ];
      for (const [x, y, z, r] of eyeCoords) {
        const optic = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 10), m.eye);
        optic.position.set(x, y, z);
        headGroup.add(optic);
      }

      pulsers.push({ material: m.eye, base: 2.2, amp: 0.8, speed: 3.2 });
      holoRings.push(addHologramGrid(root, 0xe11d48, 1.02, 0.12));
      root.add(headGroup);
      break;
    }

    case 'sovereign': {
      // BOT-2200 Soberano: obsidian & gold royal knight overlord
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.38, 0.88, 8), m.primary);
      torso.position.y = 0.45;
      root.add(torso);

      // Gold royal breastplate filigree
      const goldTrim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 8, 6), m.secondary);
      goldTrim.position.set(0, 0.56, 0.36);
      goldTrim.scale.set(1.2, 0.85, 0.5);
      root.add(goldTrim);

      // Royal high collar
      const highCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.38, 0.28, 8, 1, true, Math.PI * 0.4, Math.PI * 1.2),
        m.secondary,
      );
      highCollar.position.y = 0.96;
      root.add(highCollar);

      addShoulderPauldron(root, -1, m.primary, m.secondary, {
        width: 0.42,
        height: 0.36,
        y: 0.64,
        spikes: 2,
        heavy: true,
      });
      addShoulderPauldron(root, 1, m.primary, m.secondary, {
        width: 0.42,
        height: 0.36,
        y: 0.64,
        spikes: 2,
        heavy: true,
      });

      headGroup.position.set(0, 1.24, 0);
      const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 0.62, 6), m.primary);
      headGroup.add(helm);

      // Gold crown crest
      for (let i = -2; i <= 2; i += 1) {
        const crownSpike = new THREE.Mesh(
          new THREE.ConeGeometry(0.055, 0.26 - Math.abs(i) * 0.03, 4),
          m.secondary,
        );
        crownSpike.position.set(i * 0.11, 0.38, 0.12 - Math.abs(i) * 0.05);
        crownSpike.rotation.z = -i * 0.14;
        headGroup.add(crownSpike);
      }

      // Fierce glowing royal crimson eyes
      for (const side of [-1, 1] as const) {
        const eyeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.042, 0.06), m.eye);
        eyeMesh.position.set(side * 0.12, 0.06, 0.3);
        eyeMesh.rotation.z = -side * 0.28;
        headGroup.add(eyeMesh);
      }

      pulsers.push({ material: m.eye, base: 2.3, amp: 0.7, speed: 2.8 });
      holoRings.push(addHologramGrid(root, 0x38bdf8, 1.08, 0.1));
      root.add(headGroup);
      break;
    }

    case 'titan': {
      // BOT-2400 Titã (Boss): colossal volcanic juggernaut with molten chest core
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.46, 0.94, 8), m.primary);
      torso.position.y = 0.48;
      root.add(torso);

      // Pulsating molten magma chest reactor
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0xff5500,
        emissive: 0xff3b00,
        emissiveIntensity: 2.8,
        roughness: 0.2,
      });
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), coreMat);
      core.scale.set(1, 1, 0.55);
      core.position.set(0, 0.56, 0.52);
      root.add(core);
      pulsers.push({ material: coreMat, base: 2.4, amp: 1.2, speed: 3.4 });

      const coreCage = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 8, 6), m.secondary);
      coreCage.position.set(0, 0.56, 0.54);
      root.add(coreCage);

      addShoulderPauldron(root, -1, m.primary, m.secondary, {
        width: 0.48,
        height: 0.42,
        y: 0.68,
        spikes: 3,
        heavy: true,
      });
      addShoulderPauldron(root, 1, m.primary, m.secondary, {
        width: 0.48,
        height: 0.42,
        y: 0.68,
        spikes: 3,
        heavy: true,
      });

      headGroup.position.set(0, 1.24, 0);
      const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.27, 0.58, 6), m.primary);
      headGroup.add(helm);

      const helmCrest = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.32, 4), m.secondary);
      helmCrest.position.set(0, 0.42, 0);
      headGroup.add(helmCrest);

      // Twin fierce brow horns
      for (const side of [-1, 1] as const) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.34, 5), m.secondary);
        horn.position.set(side * 0.24, 0.32, 0.04);
        horn.rotation.z = -side * 0.42;
        horn.rotation.x = 0.18;
        headGroup.add(horn);
      }

      const visorRecess = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.15, 0.2), m.darkGlass);
      visorRecess.position.set(0, 0.04, 0.25);
      headGroup.add(visorRecess);

      // Heavy angled brow + fierce fiery visor
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 0.4), m.secondary);
      brow.position.set(0, 0.16, 0.15);
      brow.rotation.x = 0.26;
      headGroup.add(brow);

      for (const side of [-1, 1] as const) {
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.052, 0.07), m.eye);
        slit.position.set(side * 0.12, 0.04, 0.33);
        slit.rotation.z = -side * 0.28;
        headGroup.add(slit);
      }

      pulsers.push({ material: m.eye, base: 2.6, amp: 1.0, speed: 3.8 });
      holoRings.push(addHologramGrid(root, 0xff4500, 1.15, 0.08));
      root.add(headGroup);
      break;
    }

    case 'nemesis': {
      // BOT-2800 Nêmesis (Final Boss): crowned cyber-lich with blazing skull & furnace core
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.4, 0.96, 6), m.primary);
      torso.position.y = 0.48;
      root.add(torso);

      // Jagged rib plates over burning chest furnace
      const furnaceMat = new THREE.MeshStandardMaterial({
        color: 0xff2200,
        emissive: 0xff2a00,
        emissiveIntensity: 3.2,
        roughness: 0.15,
      });
      const furnace = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 1), furnaceMat);
      furnace.scale.set(0.95, 1.25, 0.5);
      furnace.position.set(0, 0.54, 0.44);
      root.add(furnace);
      pulsers.push({ material: furnaceMat, base: 2.8, amp: 1.4, speed: 4.5 });

      for (let i = 0; i < 3; i += 1) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.38 - i * 0.04, 0.032, 6, 12, Math.PI), m.secondary);
        rib.position.set(0, 0.68 - i * 0.14, 0.24);
        rib.rotation.x = Math.PI * 0.55;
        root.add(rib);
      }

      addShoulderPauldron(root, -1, m.primary, m.secondary, {
        width: 0.5,
        height: 0.44,
        y: 0.7,
        spikes: 4,
        heavy: true,
      });
      addShoulderPauldron(root, 1, m.primary, m.secondary, {
        width: 0.5,
        height: 0.44,
        y: 0.7,
        spikes: 4,
        heavy: true,
      });

      headGroup.position.set(0, 1.3, 0);

      // Sculpted dark cyber-skull
      const cranium = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 1), m.primary);
      cranium.scale.set(0.92, 1.05, 1.04);
      cranium.position.y = 0.08;
      headGroup.add(cranium);

      const cheekbones = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.18, 0.44), m.primary);
      cheekbones.position.set(0, -0.08, 0.08);
      headGroup.add(cheekbones);

      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.36), m.secondary);
      jaw.position.set(0, -0.24, 0.12);
      headGroup.add(jaw);

      // Metallic skull teeth grill
      for (let i = -2; i <= 2; i += 1) {
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.11, 0.04), m.chrome);
        tooth.position.set(i * 0.06, -0.21, 0.31);
        headGroup.add(tooth);
      }

      // 5-spike jagged dark iron crown
      const crownHeights = [0.28, 0.42, 0.56, 0.42, 0.28];
      crownHeights.forEach((h, idx) => {
        const offset = idx - 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.055, h, 4), m.secondary);
        spike.position.set(offset * 0.125, 0.38 + h * 0.35, 0.08 - Math.abs(offset) * 0.06);
        spike.rotation.z = -offset * 0.18;
        headGroup.add(spike);
      });

      // Blazing infernal eye sockets
      for (const side of [-1, 1] as const) {
        const socket = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), m.darkGlass);
        socket.position.set(side * 0.135, 0.02, 0.3);
        headGroup.add(socket);

        const ember = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), m.eye);
        ember.position.set(side * 0.135, 0.02, 0.355);
        headGroup.add(ember);
      }

      pulsers.push({ material: m.eye, base: 3.0, amp: 1.5, speed: 5.2 });
      holoRings.push(addHologramGrid(root, 0xff2200, 1.24, 0.06));
      root.add(headGroup);
      break;
    }
  }

  // Orbiting 3D chess piece representing the bot's rank
  const pieceOrbit = new THREE.Group();
  const pieceEmissiveIntensity = spec.isFinalBoss ? 1.8 : spec.isBoss ? 1.2 : spec.threatLevel >= 8 ? 0.5 : 0;
  const chessPiece = createChessPiece3D(
    spec.pieceKind,
    spec.palette.pieceColor,
    spec.palette.pieceEmissive,
    pieceEmissiveIntensity,
  );
  const pieceScale = spec.isBoss ? 0.72 : 0.62;
  chessPiece.scale.setScalar(pieceScale);
  chessPiece.position.set(spec.isBoss ? 0.96 : 0.8, 0.35, 0.35);
  pieceOrbit.add(chessPiece);
  root.add(pieceOrbit);

  return { root, headGroup, pieceOrbit, spinners, pulsers, holoRings };
}
