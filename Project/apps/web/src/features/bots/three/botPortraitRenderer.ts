import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { BotVisualSpec } from '../botCatalog';
import { buildBotBust } from './botBustBuilder';
import {
  createGradientBackdropTexture,
  disposeObject3D,
  getCameraPlacement,
} from './disposeObject3D';

function buildFallbackSvgPortrait(spec: BotVisualSpec): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${spec.palette.bgHexTop}"/>
        <stop offset="100%" stop-color="${spec.palette.bgHexBottom}"/>
      </linearGradient>
    </defs>
    <rect width="256" height="256" fill="url(#bg)"/>
    <circle cx="128" cy="112" r="54" fill="#232220" stroke="${spec.glowHex}" stroke-width="5"/>
    <rect x="86" y="100" width="84" height="20" rx="10" fill="${spec.glowHex}" opacity="0.9"/>
    <path d="M64 218 C64 176 92 162 128 162 C164 162 192 176 192 218 Z" fill="#1e1d1b" stroke="${spec.glowHex}" stroke-width="4"/>
    <text x="128" y="242" fill="#e7e5e4" font-family="monospace" font-size="18" font-weight="700" text-anchor="middle">${spec.code}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

class OffscreenPortraitStudio {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly ambientLight: THREE.AmbientLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.PointLight;
  private readonly underLight: THREE.PointLight;
  private readonly pedestalRingMat: THREE.MeshStandardMaterial;

  constructor(width: number, height: number) {
    const canvas = document.createElement('canvas');
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;

    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 25);

    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.45);
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
    this.keyLight.position.set(2.3, 3.1, 2.8);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.PointLight(0x38bdf8, 6, 9);
    this.rimLight.position.set(-2.0, 1.8, -1.6);
    this.scene.add(this.rimLight);

    this.underLight = new THREE.PointLight(0xff4500, 0, 6);
    this.underLight.position.set(0, -0.3, 1.2);
    this.scene.add(this.underLight);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 1.24, 0.22, 6),
      new THREE.MeshStandardMaterial({ color: 0x1a1918, metalness: 0.72, roughness: 0.36 }),
    );
    base.position.y = -0.14;
    this.scene.add(base);

    this.pedestalRingMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 1.4,
      metalness: 0.4,
      roughness: 0.3,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.025, 8, 6), this.pedestalRingMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.02;
    this.scene.add(ring);
  }

  capture(spec: BotVisualSpec): string {
    const width = spec.isBoss ? 480 : 288;
    const height = spec.isBoss ? 256 : 288;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    const bgTex = createGradientBackdropTexture(
      spec.palette.bgHexTop,
      spec.palette.bgHexBottom,
      spec.glowHex,
    );
    this.scene.background = bgTex;

    this.ambientLight.intensity = spec.threatLevel >= 8 ? 0.3 : 0.52;
    this.keyLight.color.setHex(spec.palette.keyLight);
    this.rimLight.color.setHex(spec.palette.rimLight);
    this.rimLight.intensity = 4.6 + spec.threatLevel * 0.7;
    this.underLight.color.setHex(spec.palette.accent);
    this.underLight.intensity = spec.isFinalBoss ? 6.2 : spec.isBoss ? 4.4 : spec.threatLevel >= 7.5 ? 2.0 : 0.3;

    this.pedestalRingMat.color.setHex(spec.palette.accent);
    this.pedestalRingMat.emissive.setHex(spec.palette.accent);

    const rig = buildBotBust(spec);
    // Hero portrait angle: slight 3/4 turn for depth
    rig.root.rotation.y = spec.isBoss ? -0.2 : 0.18;
    rig.pieceOrbit.rotation.y = -0.35;
    this.scene.add(rig.root);

    const placement = getCameraPlacement(spec.cameraAngle);
    const zOffset = spec.isBoss ? 0.52 : 0.22;
    const yOffset = spec.isBoss ? 0.22 : 0.08;
    this.camera.position.set(
      placement.pos[0],
      placement.pos[1] + yOffset,
      placement.pos[2] + zOffset,
    );
    this.camera.lookAt(placement.lookAt[0], placement.lookAt[1] + 0.06, placement.lookAt[2]);

    this.renderer.render(this.scene, this.camera);
    const canvas = this.renderer.domElement;
    let dataUrl = canvas.toDataURL('image/webp', 0.88);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/png');
    }

    this.scene.remove(rig.root);
    disposeObject3D(rig.root);
    bgTex.dispose();
    this.scene.background = null;

    return dataUrl;
  }

  dispose(): void {
    disposeObject3D(this.scene);
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
  }
}

export async function renderBotPortraitSnapshot(spec: BotVisualSpec): Promise<string> {
  if (typeof document === 'undefined') {
    return buildFallbackSvgPortrait(spec);
  }
  let studio: OffscreenPortraitStudio | null = null;
  try {
    studio = new OffscreenPortraitStudio(288, 288);
    return studio.capture(spec);
  } catch {
    return buildFallbackSvgPortrait(spec);
  } finally {
    studio?.dispose();
  }
}

export async function renderBotPortraitBatch(
  specs: BotVisualSpec[],
  onCapture: (spec: BotVisualSpec, dataUrl: string) => void,
): Promise<void> {
  if (specs.length === 0) return;
  if (typeof document === 'undefined') {
    for (const spec of specs) {
      onCapture(spec, buildFallbackSvgPortrait(spec));
    }
    return;
  }

  let studio: OffscreenPortraitStudio | null = null;
  try {
    studio = new OffscreenPortraitStudio(288, 288);
    for (const spec of specs) {
      const url = studio.capture(spec);
      onCapture(spec, url);
      // Yield a frame between renders so UI interactions stay responsive
      await new Promise<void>((resolve) => {
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => resolve());
        } else {
          setTimeout(resolve, 0);
        }
      });
    }
  } catch {
    for (const spec of specs) {
      onCapture(spec, buildFallbackSvgPortrait(spec));
    }
  } finally {
    studio?.dispose();
  }
}
