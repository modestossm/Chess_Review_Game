import * as THREE from 'three';
import type { BotChessPieceKind } from '../botCatalog';

function makeLathe(points: Array<[number, number]>, segments = 24): THREE.LatheGeometry {
  const vectors = points.map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(vectors, segments);
}

export function createChessPiece3D(
  kind: BotChessPieceKind,
  colorHex: number,
  emissiveHex: number,
  emissiveIntensity = 0,
): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity,
    metalness: emissiveIntensity > 0 ? 0.65 : 0.35,
    roughness: emissiveIntensity > 0 ? 0.25 : 0.32,
  });

  if (kind === 'pawn') {
    const body = new THREE.Mesh(
      makeLathe([
        [0, 0],
        [0.26, 0],
        [0.24, 0.08],
        [0.18, 0.14],
        [0.12, 0.32],
        [0.09, 0.48],
        [0.14, 0.52],
        [0.08, 0.56],
        [0.14, 0.66],
        [0.12, 0.76],
        [0, 0.8],
      ]),
      material,
    );
    group.add(body);
    return group;
  }

  if (kind === 'rook') {
    const body = new THREE.Mesh(
      makeLathe([
        [0, 0],
        [0.28, 0],
        [0.26, 0.09],
        [0.2, 0.16],
        [0.16, 0.58],
        [0.22, 0.66],
        [0.22, 0.78],
        [0.15, 0.78],
        [0.15, 0.7],
        [0, 0.7],
      ]),
      material,
    );
    group.add(body);
    // Battlements
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2;
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.08), material);
      merlon.position.set(Math.cos(angle) * 0.17, 0.83, Math.sin(angle) * 0.17);
      merlon.rotation.y = -angle;
      group.add(merlon);
    }
    return group;
  }

  if (kind === 'bishop') {
    const body = new THREE.Mesh(
      makeLathe([
        [0, 0],
        [0.27, 0],
        [0.24, 0.09],
        [0.18, 0.16],
        [0.11, 0.45],
        [0.16, 0.5],
        [0.11, 0.56],
        [0.18, 0.7],
        [0.14, 0.85],
        [0.05, 0.96],
        [0.06, 1.02],
        [0, 1.04],
      ]),
      material,
    );
    group.add(body);
    return group;
  }

  if (kind === 'knight') {
    const base = new THREE.Mesh(
      makeLathe([
        [0, 0],
        [0.27, 0],
        [0.25, 0.09],
        [0.19, 0.17],
        [0.14, 0.24],
        [0, 0.24],
      ]),
      material,
    );
    group.add(base);

    const shape = new THREE.Shape();
    shape.moveTo(-0.14, 0.2);
    shape.lineTo(0.14, 0.2);
    shape.lineTo(0.12, 0.45);
    shape.lineTo(0.22, 0.56);
    shape.lineTo(0.24, 0.64);
    shape.lineTo(0.08, 0.74);
    shape.lineTo(0.06, 0.88);
    shape.lineTo(-0.04, 0.82);
    shape.lineTo(-0.14, 0.72);
    shape.lineTo(-0.18, 0.48);
    shape.closePath();

    const headGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 3,
    });
    headGeo.translate(0, 0, -0.08);
    const head = new THREE.Mesh(headGeo, material);
    group.add(head);
    return group;
  }

  if (kind === 'queen') {
    const body = new THREE.Mesh(
      makeLathe([
        [0, 0],
        [0.3, 0],
        [0.27, 0.1],
        [0.2, 0.18],
        [0.13, 0.56],
        [0.19, 0.64],
        [0.13, 0.72],
        [0.22, 0.88],
        [0.16, 0.94],
        [0, 0.92],
      ]),
      material,
    );
    group.add(body);
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 10), material);
      tip.position.set(Math.cos(angle) * 0.18, 0.96, Math.sin(angle) * 0.18);
      group.add(tip);
    }
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), material);
    finial.position.y = 1.03;
    group.add(finial);
    return group;
  }

  // King
  const body = new THREE.Mesh(
    makeLathe([
      [0, 0],
      [0.31, 0],
      [0.28, 0.1],
      [0.21, 0.19],
      [0.14, 0.58],
      [0.2, 0.66],
      [0.14, 0.74],
      [0.24, 0.92],
      [0.18, 0.98],
      [0, 0.96],
    ]),
    material,
  );
  group.add(body);

  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.06), material);
  crossV.position.y = 1.1;
  group.add(crossV);

  const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.06), material);
  crossH.position.y = 1.14;
  group.add(crossH);

  return group;
}
