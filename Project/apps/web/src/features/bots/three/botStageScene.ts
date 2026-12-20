import * as THREE from 'three';
import type { BotVisualSpec } from '../botCatalog';
import { createSoftParticleTexture, disposeObject3D } from './disposeObject3D';

const LIVING_PORTRAIT_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LIVING_PORTRAIT_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uHasMap;
  uniform float uTime;
  uniform vec2 uPointer;
  uniform vec2 uPlaneAspect;
  uniform float uTexAspect;
  uniform vec3 uGlowColor;
  uniform float uThreat;
  uniform float uScanline;
  uniform float uHeatShimmer;

  varying vec2 vUv;

  vec2 coverUv(vec2 uv, float planeAspect, float texAspect) {
    vec2 s = vec2(1.0);
    if (planeAspect > texAspect) {
      s.y = texAspect / planeAspect;
    } else {
      s.x = planeAspect / texAspect;
    }
    return (uv - 0.5) * s + 0.5;
  }

  void main() {
    float planeAspect = max(0.25, uPlaneAspect.x / max(0.01, uPlaneAspect.y));
    // Slight overscan (0.93) so breathing & parallax never expose edges
    vec2 centered = (vUv - 0.5) * 0.93 + 0.5;
    vec2 uv = coverUv(centered, planeAspect, max(0.25, uTexAspect));

    // Organic idle breathing concentrated in torso/head area
    float breathWave = sin(uTime * (1.45 + uThreat * 0.08));
    float torsoMask = smoothstep(0.05, 0.45, uv.y) * smoothstep(0.96, 0.52, uv.y);
    uv.y -= breathWave * 0.0085 * torsoMask;
    uv.x += (uv.x - 0.5) * (-breathWave * 0.006 * torsoMask);

    // Subtle 2.5D depth parallax shift driven by pointer (never rotates 360°)
    float depthWeight = smoothstep(0.05, 0.85, 1.0 - length(uv - vec2(0.5, 0.48)));
    uv -= uPointer * 0.018 * (0.45 + depthWeight * 0.55);

    // Volcanic heat shimmer rising from bottom on Boss tiers (2400 & 2800)
    if (uHeatShimmer > 0.01) {
      float heatMask = smoothstep(0.75, 0.0, uv.y);
      float shimmer = sin(uv.y * 28.0 - uTime * 5.2 + uv.x * 9.0) * 0.0028 * uHeatShimmer * heatMask;
      uv.x += shimmer;
    }

    vec3 col = vec3(0.08, 0.08, 0.08);
    if (uHasMap > 0.5) {
      col = texture2D(uMap, clamp(uv, 0.002, 0.998)).rgb;
    }

    // Subtle moving metallic sheen across the portrait
    float sweepPos = fract(uTime * 0.14) * 2.4 - 0.7;
    float sheenAxis = (vUv.x * 0.85 + vUv.y * 0.45) - (uPointer.x * 0.15);
    float sheen = exp(-pow((sheenAxis - sweepPos) * 5.5, 2.0)) * (0.045 + uThreat * 0.006);
    col += uGlowColor * sheen;

    // Subtle holographic scanlines for tactical/cyber bots (1600 / 2000)
    if (uScanline > 0.01) {
      float scan = sin(vUv.y * 190.0 - uTime * 4.0) * 0.5 + 0.5;
      float band = exp(-pow((vUv.y - fract(-uTime * 0.22)) * 9.0, 2.0));
      col += uGlowColor * (scan * 0.018 + band * 0.075) * uScanline;
    }

    // Dramatic bottom ember / rim under-glow that intensifies with Elo threat
    float bottomGlow = smoothstep(0.58, 0.0, vUv.y);
    float pulse = 0.72 + 0.28 * sin(uTime * (2.2 + uThreat * 0.25));
    col += uGlowColor * bottomGlow * (0.035 + uThreat * 0.02) * pulse;

    // Cinematic dark edge vignette for contrast with UI
    float dist = length((vUv - 0.5) * vec2(1.15, 1.05));
    float vig = smoothstep(0.95, 0.32, dist);
    col *= mix(0.64, 1.04, vig);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export class BotStageController {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly textureLoader: THREE.TextureLoader;
  private readonly textureCache = new Map<string, { tex: THREE.Texture; aspect: number }>();

  private readonly portraitGroup: THREE.Group;
  private readonly portraitMesh: THREE.Mesh;
  private readonly portraitMat: THREE.ShaderMaterial;

  private readonly particleTex: THREE.CanvasTexture;
  private readonly particleGeo: THREE.BufferGeometry;
  private readonly particleMat: THREE.PointsMaterial;
  private readonly particlePositions: Float32Array;
  private readonly particleSpeeds: Float32Array;
  private readonly particlePhases: Float32Array;
  private readonly particleCount = 78;

  private activeSpec: BotVisualSpec | null = null;
  private width: number;
  private height: number;

  private targetPointerX = 0;
  private targetPointerY = 0;
  private pointerX = 0;
  private pointerY = 0;

  private rafId: number | null = null;
  private paused = false;
  private reducedMotion = false;
  private disposed = false;
  private elapsed = 0;
  private lastTs = 0;

  constructor(canvas: HTMLCanvasElement, initialWidth: number, initialHeight: number) {
    this.width = Math.max(1, initialWidth);
    this.height = Math.max(1, initialHeight);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x131211);

    this.camera = new THREE.PerspectiveCamera(34, this.width / this.height, 0.1, 20);
    this.camera.position.set(0, 0, 3.2);
    this.camera.lookAt(0, 0, 0);

    this.textureLoader = new THREE.TextureLoader();

    // 2.5D Living Portrait Plane
    this.portraitGroup = new THREE.Group();
    this.portraitMat = new THREE.ShaderMaterial({
      vertexShader: LIVING_PORTRAIT_VERTEX,
      fragmentShader: LIVING_PORTRAIT_FRAGMENT,
      uniforms: {
        uMap: { value: null },
        uHasMap: { value: 0 },
        uTime: { value: 0 },
        uPointer: { value: new THREE.Vector2(0, 0) },
        uPlaneAspect: { value: new THREE.Vector2(this.width, this.height) },
        uTexAspect: { value: 1.0 },
        uGlowColor: { value: new THREE.Color(0x38bdf8) },
        uThreat: { value: 1.0 },
        uScanline: { value: 0.0 },
        uHeatShimmer: { value: 0.0 },
      },
      toneMapped: false,
    });

    this.portraitMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.portraitMat);
    this.portraitGroup.add(this.portraitMesh);
    this.scene.add(this.portraitGroup);
    this.fitPortraitPlane();

    // Multi-depth GPU particles floating in front of the portrait for real 3D parallax
    this.particleTex = createSoftParticleTexture();
    this.particlePositions = new Float32Array(this.particleCount * 3);
    this.particleSpeeds = new Float32Array(this.particleCount);
    this.particlePhases = new Float32Array(this.particleCount);
    for (let i = 0; i < this.particleCount; i += 1) {
      this.resetParticle(i, true);
    }
    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    this.particleMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.055,
      map: this.particleTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(this.particleGeo, this.particleMat);
    this.scene.add(points);

    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }

  private fitPortraitPlane(): void {
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const visibleHeight = 2 * Math.tan(vFovRad / 2) * this.camera.position.z;
    const visibleWidth = visibleHeight * this.camera.aspect;
    // Slight overscan (1.1) so subtle 2.5D tilt never reveals edges
    this.portraitMesh.scale.set(visibleWidth * 1.1, visibleHeight * 1.1, 1);
    (this.portraitMat.uniforms.uPlaneAspect!.value as THREE.Vector2).set(this.width, this.height);
  }

  private resetParticle(i: number, randomY: boolean): void {
    this.particlePositions[i * 3] = (Math.random() - 0.5) * 3.2;
    this.particlePositions[i * 3 + 1] = randomY ? (Math.random() - 0.5) * 2.4 : -1.25;
    this.particlePositions[i * 3 + 2] = 0.25 + Math.random() * 0.95;
    this.particleSpeeds[i] = 0.14 + Math.random() * 0.36;
    this.particlePhases[i] = Math.random() * Math.PI * 2;
  }

  private loadPortraitTexture(spec: BotVisualSpec): void {
    const cached = this.textureCache.get(spec.avatarUrl);
    if (cached) {
      this.portraitMat.uniforms.uMap!.value = cached.tex;
      this.portraitMat.uniforms.uHasMap!.value = 1;
      this.portraitMat.uniforms.uTexAspect!.value = cached.aspect;
      this.renderFrame(0);
      return;
    }

    const requestedId = spec.id;
    this.textureLoader.load(
      spec.avatarUrl,
      (tex) => {
        if (this.disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        const img = tex.image as { width?: number; height?: number } | undefined;
        const aspect = img && img.width && img.height ? img.width / img.height : spec.isBoss ? 1.83 : 1.0;
        this.textureCache.set(spec.avatarUrl, { tex, aspect });

        if (this.activeSpec?.id === requestedId) {
          this.portraitMat.uniforms.uMap!.value = tex;
          this.portraitMat.uniforms.uHasMap!.value = 1;
          this.portraitMat.uniforms.uTexAspect!.value = aspect;
          this.renderFrame(0);
        }
      },
      undefined,
      () => {
        // Keep current fallback if texture fails
      },
    );
  }

  setBot(spec: BotVisualSpec): void {
    if (this.disposed) return;
    if (this.activeSpec?.id === spec.id) return;
    this.activeSpec = spec;

    this.scene.background = new THREE.Color(spec.palette.bgHexBottom);
    (this.portraitMat.uniforms.uGlowColor!.value as THREE.Color).set(spec.glowHex);
    this.portraitMat.uniforms.uThreat!.value = spec.threatLevel;
    this.portraitMat.uniforms.uScanline!.value =
      spec.archetype === 'stealth' ? 0.9 : spec.archetype === 'valkyr' ? 0.45 : 0.0;
    this.portraitMat.uniforms.uHeatShimmer!.value = spec.isFinalBoss
      ? 1.0
      : spec.isBoss
        ? 0.65
        : 0.0;

    this.loadPortraitTexture(spec);

    this.particleMat.color.setHex(spec.palette.particle);
    this.particleMat.opacity = 0.22 + spec.particleIntensity * 0.65;
    this.particleMat.size = spec.isFinalBoss ? 0.085 : spec.isBoss ? 0.07 : 0.05;

    this.renderFrame(0);
    if (!this.paused && this.rafId === null) {
      this.startLoop();
    }
  }

  setPointerHover(nx: number, ny: number): void {
    this.targetPointerX = Math.max(-1, Math.min(1, nx));
    this.targetPointerY = Math.max(-1, Math.min(1, ny));
  }

  resetPointerHover(): void {
    this.targetPointerX = 0;
    this.targetPointerY = 0;
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
    this.fitPortraitPlane();
    this.renderFrame(0);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused && this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    } else if (!paused && !this.disposed && this.rafId === null) {
      this.lastTs = performance.now();
      this.startLoop();
    }
  }

  private startLoop(): void {
    this.lastTs = performance.now();
    const tick = (now: number) => {
      if (this.disposed || this.paused) {
        this.rafId = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.renderFrame(dt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private renderFrame(dt: number): void {
    if (this.disposed) return;
    const motionScale = this.reducedMotion ? 0.12 : 1;
    this.elapsed += dt * motionScale;

    const damp = dt > 0 ? Math.min(1, dt * 5.5) : 1;
    // Blend gentle automatic idle drift with subtle pointer parallax (no 360° spin)
    const autoX = this.reducedMotion ? 0 : Math.sin(this.elapsed * 0.55) * 0.22;
    const autoY = this.reducedMotion ? 0 : Math.cos(this.elapsed * 0.42) * 0.14;
    const desiredX = this.targetPointerX * 0.8 + autoX;
    const desiredY = this.targetPointerY * 0.8 + autoY;

    this.pointerX += (desiredX - this.pointerX) * damp;
    this.pointerY += (desiredY - this.pointerY) * damp;

    // Gentle bounded 2.5D tilt (max ~5 degrees, never rotates around)
    this.portraitGroup.rotation.y = this.pointerX * 0.085;
    this.portraitGroup.rotation.x = this.pointerY * 0.05;

    this.portraitMat.uniforms.uTime!.value = this.elapsed;
    (this.portraitMat.uniforms.uPointer!.value as THREE.Vector2).set(this.pointerX, this.pointerY);

    if (this.activeSpec) {
      const spec = this.activeSpec;
      const speedMult = 0.35 + spec.particleIntensity * 1.55;
      for (let i = 0; i < this.particleCount; i += 1) {
        const idx = i * 3;
        this.particlePositions[idx + 1]! += this.particleSpeeds[i]! * speedMult * dt * motionScale;
        const sway = spec.isBoss ? 0.22 : 0.07;
        this.particlePositions[idx]! +=
          Math.sin(this.elapsed * 2.1 + this.particlePhases[i]!) * sway * dt * motionScale;
        if (this.particlePositions[idx + 1]! > 1.3) {
          this.resetParticle(i, false);
        }
      }
      const posAttr = this.particleGeo.getAttribute('position') as THREE.BufferAttribute;
      posAttr.needsUpdate = true;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const entry of this.textureCache.values()) {
      entry.tex.dispose();
    }
    this.textureCache.clear();
    disposeObject3D(this.scene);
    this.portraitMat.dispose();
    this.particleTex.dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.renderer.dispose();
  }
}
