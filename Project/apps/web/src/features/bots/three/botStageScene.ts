import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { BotVisualSpec } from '../botCatalog';
import { buildBotBust, type BotRig } from './botBustBuilder';
import {
  createGradientBackdropTexture,
  createSoftParticleTexture,
  disposeObject3D,
  getCameraPlacement,
} from './disposeObject3D';

export class BotStageController {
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
  private readonly particleTex: THREE.CanvasTexture;
  private readonly particleGeo: THREE.BufferGeometry;
  private readonly particleMat: THREE.PointsMaterial;
  private readonly particlePositions: Float32Array;
  private readonly particleSpeeds: Float32Array;
  private readonly particleCount = 72;
  private readonly botAnchor: THREE.Group;

  private activeSpec: BotVisualSpec | null = null;
  private activeRig: BotRig | null = null;
  private bgTexture: THREE.CanvasTexture | null = null;

  private targetYaw = 0;
  private currentYaw = 0;
  private targetPitch = 0;
  private currentPitch = 0;
  private pointerX = 0;
  private pointerY = 0;
  private isDragging = false;

  private rafId: number | null = null;
  private paused = false;
  private reducedMotion = false;
  private disposed = false;
  private elapsed = 0;
  private lastTs = 0;

  constructor(canvas: HTMLCanvasElement, initialWidth: number, initialHeight: number) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(Math.max(1, initialWidth), Math.max(1, initialHeight), false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;

    this.camera = new THREE.PerspectiveCamera(
      38,
      Math.max(1, initialWidth) / Math.max(1, initialHeight),
      0.1,
      30,
    );

    // Lighting rig
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.45);
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
    this.keyLight.position.set(2.4, 3.2, 2.8);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.PointLight(0x38bdf8, 6, 9);
    this.rimLight.position.set(-2.1, 1.8, -1.7);
    this.scene.add(this.rimLight);

    this.underLight = new THREE.PointLight(0xff4500, 0, 6);
    this.underLight.position.set(0, -0.35, 1.2);
    this.scene.add(this.underLight);

    // Sculpted hexagonal dark pedestal
    const pedestalGroup = new THREE.Group();
    const baseMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 1.24, 0.22, 6),
      new THREE.MeshStandardMaterial({
        color: 0x1a1918,
        metalness: 0.72,
        roughness: 0.36,
      }),
    );
    baseMesh.position.y = -0.14;
    pedestalGroup.add(baseMesh);

    this.pedestalRingMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 1.4,
      metalness: 0.4,
      roughness: 0.3,
    });
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.025, 8, 6), this.pedestalRingMat);
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.position.y = -0.02;
    pedestalGroup.add(ringMesh);
    this.scene.add(pedestalGroup);

    this.botAnchor = new THREE.Group();
    this.scene.add(this.botAnchor);

    // Ambient / volcanic particle system
    this.particleTex = createSoftParticleTexture();
    this.particlePositions = new Float32Array(this.particleCount * 3);
    this.particleSpeeds = new Float32Array(this.particleCount);
    for (let i = 0; i < this.particleCount; i += 1) {
      this.resetParticle(i, true);
    }
    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    this.particleMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.08,
      map: this.particleTex,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(this.particleGeo, this.particleMat);
    this.scene.add(points);

    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }

  private resetParticle(i: number, randomY: boolean): void {
    const angle = Math.random() * Math.PI * 2;
    const radius = 0.55 + Math.random() * 1.35;
    this.particlePositions[i * 3] = Math.cos(angle) * radius;
    this.particlePositions[i * 3 + 1] = randomY ? Math.random() * 2.4 - 0.1 : -0.15;
    this.particlePositions[i * 3 + 2] = Math.sin(angle) * radius - 0.25;
    this.particleSpeeds[i] = 0.18 + Math.random() * 0.42;
  }

  setBot(spec: BotVisualSpec): void {
    if (this.disposed) return;
    if (this.activeSpec?.id === spec.id) return;
    this.activeSpec = spec;

    if (this.activeRig) {
      this.botAnchor.remove(this.activeRig.root);
      disposeObject3D(this.activeRig.root);
      this.activeRig = null;
    }

    const rig = buildBotBust(spec);
    this.botAnchor.add(rig.root);
    this.activeRig = rig;

    // Gentle reset toward front-hero angle when switching bot
    this.targetYaw = spec.isBoss ? -0.16 : 0.14;
    this.targetPitch = 0;

    // Backdrop gradient
    if (this.bgTexture) {
      this.bgTexture.dispose();
    }
    this.bgTexture = createGradientBackdropTexture(
      spec.palette.bgHexTop,
      spec.palette.bgHexBottom,
      spec.glowHex,
    );
    this.scene.background = this.bgTexture;

    // Lighting mood shifts by menace level
    this.ambientLight.intensity = spec.threatLevel >= 8 ? 0.28 : 0.5;
    this.keyLight.color.setHex(spec.palette.keyLight);
    this.keyLight.intensity = spec.threatLevel >= 8 ? 1.65 : 1.95;

    this.rimLight.color.setHex(spec.palette.rimLight);
    this.rimLight.intensity = 4.5 + spec.threatLevel * 0.7;

    this.underLight.color.setHex(spec.palette.accent);
    this.underLight.intensity = spec.isFinalBoss ? 6.5 : spec.isBoss ? 4.5 : spec.threatLevel >= 7.5 ? 2.2 : 0.3;

    this.pedestalRingMat.color.setHex(spec.palette.accent);
    this.pedestalRingMat.emissive.setHex(spec.palette.accent);
    this.pedestalRingMat.emissiveIntensity = 0.8 + spec.threatLevel * 0.18;

    this.particleMat.color.setHex(spec.palette.particle);
    this.particleMat.opacity = 0.18 + spec.particleIntensity * 0.65;
    this.particleMat.size = spec.isBoss ? 0.115 : 0.075;

    const placement = getCameraPlacement(spec.cameraAngle);
    this.camera.position.set(...placement.pos);
    this.camera.lookAt(...placement.lookAt);

    this.renderFrame(0);
    if (!this.paused && this.rafId === null) {
      this.startLoop();
    }
  }

  rotateBy(deltaX: number, deltaY: number): void {
    this.isDragging = true;
    this.targetYaw += deltaX * 0.011;
    this.targetPitch = Math.max(-0.35, Math.min(0.42, this.targetPitch + deltaY * 0.006));
  }

  endDrag(): void {
    this.isDragging = false;
  }

  setPointerHover(nx: number, ny: number): void {
    this.pointerX = Math.max(-1, Math.min(1, nx));
    this.pointerY = Math.max(-1, Math.min(1, ny));
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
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

    if (!this.isDragging && !this.reducedMotion) {
      // Gentle showcase sway when idle
      this.targetYaw += dt * 0.18;
    }

    const damp = dt > 0 ? Math.min(1, dt * 8) : 1;
    this.currentYaw += (this.targetYaw - this.currentYaw) * damp;
    this.currentPitch += (this.targetPitch - this.currentPitch) * damp;

    this.botAnchor.rotation.y = this.currentYaw;
    this.botAnchor.rotation.x = this.currentPitch;

    if (this.activeRig && this.activeSpec) {
      const rig = this.activeRig;
      const spec = this.activeSpec;

      // Subtle breathing / floating
      rig.root.position.y = Math.sin(this.elapsed * 1.8) * 0.035;

      // Head tracks pointer subtly
      const desiredHeadY = this.isDragging ? 0 : this.pointerX * 0.24;
      const desiredHeadX = this.isDragging ? 0 : -this.pointerY * 0.14;
      rig.headGroup.rotation.y += (desiredHeadY - rig.headGroup.rotation.y) * damp;
      rig.headGroup.rotation.x += (desiredHeadX - rig.headGroup.rotation.x) * damp;

      // Orbiting 3D chess piece
      rig.pieceOrbit.rotation.y = this.elapsed * (0.45 + spec.threatLevel * 0.04);
      rig.pieceOrbit.position.y = Math.sin(this.elapsed * 2.4) * 0.05;

      // Spinners (gears, wind-up key, clock hand)
      for (const spinner of rig.spinners) {
        spinner.rotation.z -= dt * 1.4 * motionScale;
      }

      // Holo rings
      for (const ring of rig.holoRings) {
        ring.rotation.y += dt * 0.65 * motionScale;
      }

      // Emissive pulsing (eyes, molten cores)
      for (const pulser of rig.pulsers) {
        pulser.material.emissiveIntensity =
          pulser.base + Math.sin(this.elapsed * pulser.speed) * pulser.amp;
      }

      // Flickering volcanic under-light for bosses
      if (spec.isFinalBoss) {
        this.underLight.intensity =
          5.8 + Math.sin(this.elapsed * 7.5) * 1.4 + Math.cos(this.elapsed * 13) * 0.7;
      } else if (spec.isBoss) {
        this.underLight.intensity = 4.2 + Math.sin(this.elapsed * 4.2) * 0.9;
      }

      // Update particles
      const speedMult = 0.4 + spec.particleIntensity * 1.5;
      for (let i = 0; i < this.particleCount; i += 1) {
        const idx = i * 3;
        this.particlePositions[idx + 1]! += this.particleSpeeds[i]! * speedMult * dt * motionScale;
        if (spec.isBoss) {
          this.particlePositions[idx]! += Math.sin(this.elapsed * 2.5 + i) * 0.14 * dt * motionScale;
        }
        if (this.particlePositions[idx + 1]! > 2.35) {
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
    if (this.activeRig) {
      disposeObject3D(this.activeRig.root);
      this.activeRig = null;
    }
    disposeObject3D(this.scene);
    this.bgTexture?.dispose();
    this.particleTex.dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
  }
}
