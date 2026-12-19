import * as THREE from 'three';

function disposeMaterial(mat: THREE.Material): void {
  const rec = mat as unknown as Record<string, unknown>;
  for (const key of ['map', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'normalMap', 'alphaMap']) {
    const tex = rec[key];
    if (tex instanceof THREE.Texture) {
      tex.dispose();
    }
  }
  mat.dispose();
}

export function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach(disposeMaterial);
      } else {
        disposeMaterial(mesh.material);
      }
    }
  });
}

export function createGradientBackdropTexture(topHex: string, bottomHex: string, glowHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, topHex);
    grad.addColorStop(1, bottomHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    const radial = ctx.createRadialGradient(64, 58, 6, 64, 58, 62);
    radial.addColorStop(0, `${glowHex}36`);
    radial.addColorStop(1, `${glowHex}00`);
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftParticleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

export function getCameraPlacement(specAngle: 'high' | 'level' | 'heroic' | 'low'): {
  pos: [number, number, number];
  lookAt: [number, number, number];
} {
  switch (specAngle) {
    case 'high':
      return { pos: [0, 1.48, 3.15], lookAt: [0, 0.82, 0] };
    case 'level':
      return { pos: [0, 1.08, 3.1], lookAt: [0, 0.88, 0] };
    case 'heroic':
      return { pos: [0, 0.86, 3.18], lookAt: [0, 0.94, 0] };
    case 'low':
      return { pos: [0, 0.82, 3.65], lookAt: [0, 0.96, 0] };
  }
}
