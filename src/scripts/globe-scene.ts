import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { AsteroidApproach } from '../lib/types';
import { withBase } from '../lib/url';
import { createAsteroidMesh } from './asteroid-mesh';

export interface GlobeCallbacks {
  onSelectAsteroid: (slug: string) => void;
  onCameraRotate?: (quaternion: THREE.Quaternion) => void;
}

interface TrackedAsteroidObject {
  data: AsteroidApproach;
  mesh: THREE.Mesh;
  orbitLine: THREE.Line;
  markerDot: THREE.Mesh;
  labelEl: HTMLButtonElement | null;
  baseOrbitOpacity: number;
  baseColor: number;
}

const EARTH_RADIUS = 2.0;
const MOON_RADIUS = 0.42;
const MOON_ORBIT_RADIUS = 3.65;
const MOON_INCLINATION_RAD = (5.14 * Math.PI) / 180; // Real lunar inclination
const MOON_SIDEREAL_DAYS = 27.32;

export class OrbitalGlobeScene {
  private container: HTMLElement;
  private labelsLayer: HTMLElement;
  private callbacks: GlobeCallbacks;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private textureLoader = new THREE.TextureLoader();

  private earthGroup: THREE.Group;
  private earthMesh!: THREE.Mesh;
  private cloudsMesh!: THREE.Mesh;
  private moonMesh!: THREE.Mesh;
  private moonOrbitLine!: THREE.Line;
  private moonLabelEl: HTMLButtonElement | null = null;
  private moonBasePhase = 0.72; // Nice initial framing to the right/front of Earth

  private orbitsGroup: THREE.Group;
  private asteroidsGroup: THREE.Group;
  private highlightGroup: THREE.Group;
  private targetReticle: THREE.Mesh | null = null;
  private approachVectorLine: THREE.Line | null = null;

  private tracked: TrackedAsteroidObject[] = [];
  private selectedSlug: string | null = null;
  private isTrajectoryFocused = false;
  private dayOffset = 0;
  private elapsedIdleTime = 0;

  // Sun direction shared between Three.js lights and Earth day/night shader
  private sunDirection = new THREE.Vector3(1.1, 0.35, 0.55).normalize();

  // Toggle states
  private showOrbits = true;
  private showLabels = true;
  private showClouds = true;
  private autoRotate = true;
  private layerVisibility: Record<'close' | 'watch' | 'known' | 'moon', boolean> = {
    close: true,
    watch: true,
    known: true,
    moon: true,
  };

  // Smooth camera transition
  private cameraAnim: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    progress: number;
    duration: number;
  } | null = null;

  private defaultCameraPos = new THREE.Vector3(0.4, 2.2, 10.8);
  private defaultTarget = new THREE.Vector3(0, 0, 0);

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private clock = new THREE.Clock();
  private rafId = 0;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    labelsLayer: HTMLElement,
    asteroids: AsteroidApproach[],
    callbacks: GlobeCallbacks
  ) {
    this.container = container;
    this.labelsLayer = labelsLayer;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 200);
    this.camera.position.copy(this.defaultCameraPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 24;
    this.controls.rotateSpeed = 0.65;

    this.earthGroup = new THREE.Group();
    this.orbitsGroup = new THREE.Group();
    this.asteroidsGroup = new THREE.Group();
    this.highlightGroup = new THREE.Group();
    this.scene.add(this.earthGroup);
    this.scene.add(this.orbitsGroup);
    this.scene.add(this.asteroidsGroup);
    this.scene.add(this.highlightGroup);

    this.setupLighting();
    this.setupStarfield();
    this.setupEarth();
    this.setupMoon();
    this.populateAsteroids(asteroids.slice(0, 24));

    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.animate();
  }

  private setupLighting(): void {
    const ambient = new THREE.AmbientLight(0x88b4e8, 0.42);
    this.scene.add(ambient);

    const sunLight = new THREE.DirectionalLight(0xfff8ee, 2.4);
    sunLight.position.copy(this.sunDirection).multiplyScalar(18);
    this.scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x00b4ff, 0.85);
    rimLight.position.set(-10, -4, -8);
    this.scene.add(rimLight);
  }

  private setupStarfield(): void {
    const starCount = 2000;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);

    for (let i = 0; i < starCount; i++) {
      const r = 35 + Math.random() * 65;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);

      const tint = Math.random();
      if (tint > 0.85) {
        colors[i * 3] = 0.65;
        colors[i * 3 + 1] = 0.85;
        colors[i * 3 + 2] = 1.0;
      } else if (tint > 0.72) {
        colors[i * 3] = 1.0;
        colors[i * 3 + 1] = 0.88;
        colors[i * 3 + 2] = 0.72;
      } else {
        colors[i * 3] = 0.85;
        colors[i * 3 + 1] = 0.9;
        colors[i * 3 + 2] = 0.98;
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      sizeAttenuation: true,
    });

    this.scene.add(new THREE.Points(geom, mat));
  }

  private setupEarth(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    const dayMap = this.textureLoader.load(withBase('/textures/earth-day.jpg'));
    dayMap.colorSpace = THREE.SRGBColorSpace;
    dayMap.anisotropy = maxAniso;

    const nightMap = this.textureLoader.load(withBase('/textures/earth-night.jpg'));
    nightMap.colorSpace = THREE.SRGBColorSpace;
    nightMap.anisotropy = maxAniso;

    const specMap = this.textureLoader.load(withBase('/textures/earth-spec.jpg'));
    specMap.anisotropy = maxAniso;

    const cloudsMap = this.textureLoader.load(withBase('/textures/earth-clouds.png'));
    cloudsMap.colorSpace = THREE.SRGBColorSpace;
    cloudsMap.anisotropy = maxAniso;

    // Photorealistic Day + Night City Lights GLSL Shader
    const earthGeom = new THREE.SphereGeometry(EARTH_RADIUS, 72, 72);
    const earthMat = new THREE.ShaderMaterial({
      uniforms: {
        dayTexture: { value: dayMap },
        nightTexture: { value: nightMap },
        specularTexture: { value: specMap },
        sunDir: { value: this.sunDirection.clone() },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D dayTexture;
        uniform sampler2D nightTexture;
        uniform sampler2D specularTexture;
        uniform vec3 sunDir;

        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 L = normalize(sunDir);
          vec3 V = normalize(cameraPosition - vWorldPos);

          float NdotL = dot(N, L);
          // Smooth day/night terminator transition
          float dayMix = smoothstep(-0.18, 0.28, NdotL);

          vec3 dayColor = texture2D(dayTexture, vUv).rgb;
          vec3 nightSample = texture2D(nightTexture, vUv).rgb;
          float specMask = texture2D(specularTexture, vUv).r;

          // Day lighting with subtle ocean specular reflection
          float diffuse = max(NdotL, 0.0);
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 36.0) * specMask * 0.55 * dayMix;
          vec3 litDay = dayColor * (0.16 + 1.08 * diffuse) + vec3(0.45, 0.72, 1.0) * spec;

          // Night side: deep blue-black earth silhouette + warm glowing NASA Black Marble cities
          vec3 darkBase = dayColor * 0.065 + vec3(0.01, 0.025, 0.055);
          vec3 cityLights = pow(nightSample, vec3(1.15)) * vec3(1.45, 1.15, 0.72) * 1.45;
          vec3 nightColor = darkBase + cityLights * (1.0 - smoothstep(-0.08, 0.22, NdotL));

          // Combine day and night
          vec3 color = mix(nightColor, litDay, dayMix);

          // Atmospheric Fresnel blue rim scattering
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
          vec3 atmoTint = vec3(0.16, 0.65, 1.0) * fresnel * (0.42 + 0.55 * dayMix);
          color += atmoTint;

          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });

    this.earthMesh = new THREE.Mesh(earthGeom, earthMat);
    // Frame Americas nicely at initial load (with city lights visible across the terminator)
    this.earthMesh.rotation.y = 0.25;
    this.earthGroup.add(this.earthMesh);

    // Real Satellite Cloud Layer
    const cloudsGeom = new THREE.SphereGeometry(EARTH_RADIUS * 1.014, 64, 64);
    const cloudsMat = new THREE.MeshPhongMaterial({
      map: cloudsMap,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      shininess: 4,
    });
    this.cloudsMesh = new THREE.Mesh(cloudsGeom, cloudsMat);
    this.cloudsMesh.rotation.y = 0.25;
    this.earthGroup.add(this.cloudsMesh);

    // Outer Atmospheric Fresnel Halo
    const atmoGeom = new THREE.SphereGeometry(EARTH_RADIUS * 1.14, 64, 64);
    const atmoMat = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      uniforms: {
        glowColor: { value: new THREE.Color(0x1db8ff) },
      },
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.68 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.1);
          gl_FragColor = vec4(glowColor, clamp(intensity * 1.35, 0.0, 0.92));
        }
      `,
    });
    this.earthGroup.add(new THREE.Mesh(atmoGeom, atmoMat));
  }

  private computeMoonPosition(daysOffset: number): THREE.Vector3 {
    const angle = this.moonBasePhase + (daysOffset / MOON_SIDEREAL_DAYS) * Math.PI * 2;
    const pos = new THREE.Vector3(
      Math.cos(angle) * MOON_ORBIT_RADIUS,
      0,
      Math.sin(angle) * MOON_ORBIT_RADIUS
    );
    pos.applyAxisAngle(new THREE.Vector3(1, 0, 0), MOON_INCLINATION_RAD);
    return pos;
  }

  private setupMoon(): void {
    const moonMap = this.textureLoader.load(withBase('/textures/moon.jpg'));
    moonMap.colorSpace = THREE.SRGBColorSpace;
    moonMap.anisotropy = this.renderer.capabilities.getMaxAnisotropy();

    const moonGeom = new THREE.SphereGeometry(MOON_RADIUS, 48, 48);
    const moonMat = new THREE.MeshStandardMaterial({
      map: moonMap,
      bumpMap: moonMap,
      bumpScale: 0.025,
      roughness: 0.94,
      metalness: 0.04,
    });

    this.moonMesh = new THREE.Mesh(moonGeom, moonMat);
    this.moonMesh.position.copy(this.computeMoonPosition(0));
    this.moonMesh.userData = { isMoon: true };
    this.scene.add(this.moonMesh);

    // Lunar orbit reference ring (1.0 DL)
    const segments = 128;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const p = new THREE.Vector3(
        Math.cos(a) * MOON_ORBIT_RADIUS,
        0,
        Math.sin(a) * MOON_ORBIT_RADIUS
      );
      p.applyAxisAngle(new THREE.Vector3(1, 0, 0), MOON_INCLINATION_RAD);
      pts.push(p);
    }
    const orbitGeom = new THREE.BufferGeometry().setFromPoints(pts);
    const orbitMat = new THREE.LineDashedMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.34,
      dashSize: 0.16,
      gapSize: 0.12,
    });
    this.moonOrbitLine = new THREE.Line(orbitGeom, orbitMat);
    this.moonOrbitLine.computeLineDistances();
    this.orbitsGroup.add(this.moonOrbitLine);
  }

  private createMoonLabel(): void {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'asteroid-label';
    el.innerHTML = `
      <span class="flex items-center gap-1.5">
        <span class="w-2 h-2 rounded-full shrink-0 bg-slate-200 shadow-[0_0_8px_rgba(226,232,240,0.85)]"></span>
        <span class="label-box px-2 py-0.5 rounded bg-[#071124]/80 border border-slate-300/30 backdrop-blur-sm text-left">
          <span class="block text-[10px] font-semibold tracking-wider text-slate-100 leading-tight">LUNA</span>
          <span class="block text-[9px] font-mono text-slate-300 leading-tight">384,400 km · 1.0 DL</span>
        </span>
      </span>
    `;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      this.focusOnMoon();
    });
    this.labelsLayer.appendChild(el);
    this.moonLabelEl = el;
  }

  public focusOnMoon(): void {
    const moonPos = this.moonMesh.position.clone();
    const dir = moonPos.clone().normalize();
    const desiredCamPos = moonPos
      .clone()
      .add(dir.multiplyScalar(2.4))
      .add(new THREE.Vector3(0.6, 0.9, 1.2));

    this.cameraAnim = {
      startPos: this.camera.position.clone(),
      endPos: desiredCamPos,
      startTarget: this.controls.target.clone(),
      endTarget: moonPos.clone().multiplyScalar(0.65),
      progress: 0,
      duration: 0.9,
    };
  }

  private computeOrbitPosition(asteroid: AsteroidApproach, angleRad: number): THREE.Vector3 {
    const { semiMajorAxis, eccentricity, inclinationRad, ascendingNodeRad, argPeriapsisRad } =
      asteroid.orbit;
    // Ensure asteroid orbits sit comfortably outside Earth's atmosphere
    const a = Math.max(2.95, semiMajorAxis);
    const b = a * Math.sqrt(1 - eccentricity * eccentricity);
    const xOrb = a * Math.cos(angleRad) - a * eccentricity * 0.35;
    const zOrb = b * Math.sin(angleRad);

    const pos = new THREE.Vector3(xOrb, 0, zOrb);
    pos.applyAxisAngle(new THREE.Vector3(0, 1, 0), argPeriapsisRad);
    pos.applyAxisAngle(new THREE.Vector3(1, 0, 0), inclinationRad);
    pos.applyAxisAngle(new THREE.Vector3(0, 1, 0), ascendingNodeRad);
    return pos;
  }

  private populateAsteroids(asteroids: AsteroidApproach[]): void {
    this.labelsLayer.innerHTML = '';
    this.createMoonLabel();

    asteroids.forEach((ast, idx) => {
      const isWatch = ast.trajectoryType === 'watch';
      const isClose = ast.trajectoryType === 'close';

      const colorHex = isWatch ? 0xff7a1a : isClose ? 0x00d4ff : 0x64748b;
      const baseOpacity = isWatch ? 0.78 : isClose ? 0.45 : 0.28;

      const segments = 128;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= segments; i++) {
        const theta = (i / segments) * Math.PI * 2;
        pts.push(this.computeOrbitPosition(ast, theta));
      }
      const orbitGeom = new THREE.BufferGeometry().setFromPoints(pts);

      let orbitLine: THREE.Line;
      if (!isWatch && !isClose) {
        const dashedMat = new THREE.LineDashedMaterial({
          color: colorHex,
          transparent: true,
          opacity: baseOpacity,
          dashSize: 0.25,
          gapSize: 0.18,
        });
        orbitLine = new THREE.Line(orbitGeom, dashedMat);
        orbitLine.computeLineDistances();
      } else {
        const lineMat = new THREE.LineBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: baseOpacity,
          blending: THREE.AdditiveBlending,
        });
        orbitLine = new THREE.Line(orbitGeom, lineMat);
      }
      this.orbitsGroup.add(orbitLine);

      const mesh = createAsteroidMesh(ast.orbit.rockSeed, ast.orbit.visualSize, isWatch, idx < 8 ? 3 : 2);
      mesh.userData = { slug: ast.slug };
      this.asteroidsGroup.add(mesh);

      const dotGeom = new THREE.SphereGeometry(ast.orbit.visualSize * 0.42, 10, 10);
      const dotMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.9,
      });
      const markerDot = new THREE.Mesh(dotGeom, dotMat);
      markerDot.userData = { slug: ast.slug };
      this.asteroidsGroup.add(markerDot);

      let labelEl: HTMLButtonElement | null = null;
      if (idx < 7 || (isWatch && idx < 10)) {
        labelEl = document.createElement('button');
        labelEl.type = 'button';
        labelEl.className = `asteroid-label ${isWatch ? 'is-watch' : 'is-close'}`;
        labelEl.innerHTML = `
          <span class="flex items-center gap-1.5">
            <span class="label-dot w-2 h-2 rounded-full shrink-0"></span>
            <span class="label-box px-2 py-0.5 rounded bg-[#071124]/80 border border-sky-400/20 backdrop-blur-sm text-left">
              <span class="block text-[11px] font-semibold text-slate-100 leading-tight">${ast.displayName}</span>
              <span class="block text-[10px] font-mono ${isWatch ? 'text-orange-300' : 'text-cyan-300'} leading-tight">${ast.distanceMillionKm.toFixed(1)} M km</span>
            </span>
          </span>
        `;
        labelEl.addEventListener('click', (e) => {
          e.stopPropagation();
          this.callbacks.onSelectAsteroid(ast.slug);
        });
        this.labelsLayer.appendChild(labelEl);
      }

      this.tracked.push({
        data: ast,
        mesh,
        orbitLine,
        markerDot,
        labelEl,
        baseOrbitOpacity: baseOpacity,
        baseColor: colorHex,
      });
    });

    this.updateCelestialPositions();
  }

  private updateCelestialPositions(): void {
    // Update Moon position (tied to timeline + gentle idle drift)
    const moonPos = this.computeMoonPosition(this.dayOffset + this.elapsedIdleTime * 0.04);
    this.moonMesh.position.copy(moonPos);
    // Tidally lock Moon face towards Earth
    this.moonMesh.lookAt(0, 0, 0);

    // Update Asteroids
    for (const item of this.tracked) {
      const angle = item.data.orbit.phaseAtEpochRad + this.dayOffset * item.data.orbit.angularSpeed;
      const pos = this.computeOrbitPosition(item.data, angle);
      item.mesh.position.copy(pos);
      item.markerDot.position.copy(pos);
    }

    this.syncHighlightAttachments();
  }

  private clearTrajectoryHighlight(): void {
    while (this.highlightGroup.children.length > 0) {
      const child = this.highlightGroup.children[0];
      this.highlightGroup.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
        child.geometry.dispose();
        const m = child.material;
        if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
        else m.dispose();
      }
    }
    this.targetReticle = null;
    this.approachVectorLine = null;
  }

  private buildTrajectoryHighlight(item: TrackedAsteroidObject, emphasized: boolean): void {
    this.clearTrajectoryHighlight();

    const isWatch = item.data.trajectoryType === 'watch';
    const coreColor = isWatch ? 0xff9438 : 0x22e8ff;
    const haloColor = isWatch ? 0xff5e00 : 0x00aaff;

    // 1. High-visibility 3D Glowing Tube Orbit (solves WebGL 1px line limit)
    const segments = 128;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < segments; i++) {
      const theta = (i / segments) * Math.PI * 2;
      pts.push(this.computeOrbitPosition(item.data, theta));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);

    const coreGeom = new THREE.TubeGeometry(curve, 140, emphasized ? 0.024 : 0.015, 8, true);
    const coreMat = new THREE.MeshBasicMaterial({
      color: coreColor,
      transparent: true,
      opacity: emphasized ? 0.96 : 0.72,
    });
    this.highlightGroup.add(new THREE.Mesh(coreGeom, coreMat));

    const haloGeom = new THREE.TubeGeometry(curve, 140, emphasized ? 0.072 : 0.042, 8, true);
    const haloMat = new THREE.MeshBasicMaterial({
      color: haloColor,
      transparent: true,
      opacity: emphasized ? 0.28 : 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.highlightGroup.add(new THREE.Mesh(haloGeom, haloMat));

    // 2. Rotating 3D Target Reticle around the selected asteroid
    const reticleRadius = Math.max(0.24, item.data.orbit.visualSize * 2.1);
    const reticleGeom = new THREE.TorusGeometry(reticleRadius, 0.012, 8, 48);
    const reticleMat = new THREE.MeshBasicMaterial({
      color: coreColor,
      transparent: true,
      opacity: emphasized ? 0.95 : 0.65,
      blending: THREE.AdditiveBlending,
    });
    this.targetReticle = new THREE.Mesh(reticleGeom, reticleMat);
    this.highlightGroup.add(this.targetReticle);

    // 3. Dashed distance vector line from Earth surface to the asteroid
    if (emphasized) {
      const vecGeom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        item.mesh.position.clone(),
      ]);
      const vecMat = new THREE.LineDashedMaterial({
        color: coreColor,
        transparent: true,
        opacity: 0.78,
        dashSize: 0.18,
        gapSize: 0.12,
      });
      this.approachVectorLine = new THREE.Line(vecGeom, vecMat);
      this.approachVectorLine.computeLineDistances();
      this.highlightGroup.add(this.approachVectorLine);
    }

    this.syncHighlightAttachments();
  }

  private syncHighlightAttachments(): void {
    if (!this.selectedSlug) return;
    const selected = this.tracked.find((t) => t.data.slug === this.selectedSlug);
    if (!selected) return;

    const pos = selected.mesh.position;
    if (this.targetReticle) {
      this.targetReticle.position.copy(pos);
    }
    if (this.approachVectorLine) {
      const start = pos.clone().normalize().multiplyScalar(EARTH_RADIUS * 1.03);
      this.approachVectorLine.geometry.setFromPoints([start, pos.clone()]);
      this.approachVectorLine.computeLineDistances();
    }
  }

  public setDayOffset(days: number): void {
    this.dayOffset = days;
    this.updateCelestialPositions();
  }

  public selectAsteroid(slug: string, focusCamera = false): void {
    this.selectedSlug = slug;
    if (focusCamera) {
      this.isTrajectoryFocused = true;
    }

    let selectedItem: TrackedAsteroidObject | null = null;

    for (const item of this.tracked) {
      const isSelected = item.data.slug === slug;
      if (isSelected) selectedItem = item;

      const mat = item.orbitLine.material as THREE.LineBasicMaterial;
      if (this.isTrajectoryFocused) {
        mat.opacity = isSelected ? 0.98 : 0.08;
      } else {
        mat.opacity = isSelected ? 0.95 : item.baseOrbitOpacity * 0.65;
      }
      item.mesh.scale.setScalar(isSelected ? 1.48 : 1.0);

      if (item.labelEl) {
        item.labelEl.classList.toggle('is-selected', isSelected);
      }
    }

    // Dim lunar orbit slightly when focusing an asteroid trajectory
    const moonMat = this.moonOrbitLine.material as THREE.LineDashedMaterial;
    moonMat.opacity = this.isTrajectoryFocused ? 0.14 : 0.34;

    if (selectedItem) {
      this.buildTrajectoryHighlight(selectedItem, this.isTrajectoryFocused);
      if (focusCamera) {
        this.focusOnItem(selectedItem);
      }
    }
  }

  private focusOnItem(item: TrackedAsteroidObject): void {
    const targetPos = item.mesh.position.clone();
    const dir = targetPos.clone().normalize();
    const desiredCamPos = targetPos
      .clone()
      .add(dir.multiplyScalar(3.6))
      .add(new THREE.Vector3(1.1, 1.8, 1.8));

    this.cameraAnim = {
      startPos: this.camera.position.clone(),
      endPos: desiredCamPos,
      startTarget: this.controls.target.clone(),
      endTarget: targetPos.clone().multiplyScalar(0.45),
      progress: 0,
      duration: 0.9,
    };
  }

  public resetView(): void {
    this.isTrajectoryFocused = false;
    const moonMat = this.moonOrbitLine.material as THREE.LineDashedMaterial;
    moonMat.opacity = 0.34;

    for (const item of this.tracked) {
      const isSelected = item.data.slug === this.selectedSlug;
      const mat = item.orbitLine.material as THREE.LineBasicMaterial;
      mat.opacity = isSelected ? 0.95 : item.baseOrbitOpacity;
    }

    if (this.selectedSlug) {
      const selected = this.tracked.find((t) => t.data.slug === this.selectedSlug);
      if (selected) this.buildTrajectoryHighlight(selected, false);
    }

    this.cameraAnim = {
      startPos: this.camera.position.clone(),
      endPos: this.defaultCameraPos.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: this.defaultTarget.clone(),
      progress: 0,
      duration: 0.85,
    };
  }

  public zoomBy(factor: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const newLen = Math.min(22, Math.max(3.4, offset.length() * factor));
    offset.setLength(newLen);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  public toggleOrbits(): boolean {
    this.showOrbits = !this.showOrbits;
    this.syncLayerVisibility();
    return this.showOrbits;
  }

  public toggleTrajectoryLayer(layer: 'close' | 'watch' | 'known' | 'moon'): boolean {
    this.layerVisibility[layer] = !this.layerVisibility[layer];
    this.syncLayerVisibility();
    return this.layerVisibility[layer];
  }

  private syncLayerVisibility(): void {
    // Moon + lunar orbit
    this.moonMesh.visible = this.layerVisibility.moon;
    this.moonOrbitLine.visible = this.showOrbits && this.layerVisibility.moon;
    if (this.moonLabelEl && !this.layerVisibility.moon) {
      this.moonLabelEl.style.opacity = '0';
      this.moonLabelEl.style.pointerEvents = 'none';
    }

    // Asteroids by trajectory category
    for (const item of this.tracked) {
      const visible = this.layerVisibility[item.data.trajectoryType];
      item.mesh.visible = visible;
      item.markerDot.visible = visible;
      item.orbitLine.visible = this.showOrbits && visible;
      if (item.labelEl && !visible) {
        item.labelEl.style.opacity = '0';
        item.labelEl.style.pointerEvents = 'none';
      }
    }
  }

  public toggleLabels(): boolean {
    this.showLabels = !this.showLabels;
    this.labelsLayer.style.display = this.showLabels ? 'block' : 'none';
    return this.showLabels;
  }

  public toggleClouds(): boolean {
    this.showClouds = !this.showClouds;
    this.cloudsMesh.visible = this.showClouds;
    return this.showClouds;
  }

  public toggleAutoRotate(): boolean {
    this.autoRotate = !this.autoRotate;
    return this.autoRotate;
  }

  private onPointerDown = (event: PointerEvent): void => {
    this.pointerDownPos = { x: event.clientX, y: event.clientY };
  };

  private onPointerUp = (event: PointerEvent): void => {
    const dx = event.clientX - this.pointerDownPos.x;
    const dy = event.clientY - this.pointerDownPos.y;
    // Ignore camera orbit drags
    if (Math.hypot(dx, dy) > 6) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const clickTargets: THREE.Object3D[] = [];
    if (this.moonMesh.visible) clickTargets.push(this.moonMesh);
    for (const t of this.tracked) {
      if (t.mesh.visible) {
        clickTargets.push(t.mesh, t.markerDot);
      }
    }

    const hits = this.raycaster.intersectObjects(clickTargets, false);
    if (hits.length > 0) {
      const hitData = hits[0].object.userData;
      if (hitData?.isMoon) {
        this.focusOnMoon();
        return;
      }
      if (hitData?.slug) {
        this.callbacks.onSelectAsteroid(hitData.slug as string);
      }
    }
  };

  private projectLabel(el: HTMLElement, worldPos: THREE.Vector3, width: number, height: number, opacity: number): void {
    const proj = worldPos.clone().project(this.camera);
    if (proj.z > 1) {
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      return;
    }

    const x = (proj.x * 0.5 + 0.5) * width;
    const y = (-proj.y * 0.5 + 0.5) * height;

    const inBounds = x > 70 && x < width - 110 && y > 44 && y < height - 86;
    if (!inBounds) {
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
    } else {
      el.style.opacity = String(opacity);
      el.style.pointerEvents = 'auto';
      el.style.left = `${x.toFixed(1)}px`;
      el.style.top = `${y.toFixed(1)}px`;
    }
  }

  private updateProjectedLabels(): void {
    if (!this.showLabels) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    if (this.moonLabelEl) {
      if (this.layerVisibility.moon) {
        this.projectLabel(this.moonLabelEl, this.moonMesh.position, width, height, 0.92);
      } else {
        this.moonLabelEl.style.opacity = '0';
        this.moonLabelEl.style.pointerEvents = 'none';
      }
    }

    for (const item of this.tracked) {
      if (!item.labelEl) continue;
      if (!this.layerVisibility[item.data.trajectoryType]) {
        item.labelEl.style.opacity = '0';
        item.labelEl.style.pointerEvents = 'none';
        continue;
      }
      this.projectLabel(
        item.labelEl,
        item.mesh.position,
        width,
        height,
        item.data.slug === this.selectedSlug ? 1 : 0.88
      );
    }
  }

  private handleResize(): void {
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 320);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (this.autoRotate) {
      this.earthMesh.rotation.y += dt * 0.04;
      this.cloudsMesh.rotation.y += dt * 0.055;
      this.elapsedIdleTime += dt;
      const moonPos = this.computeMoonPosition(this.dayOffset + this.elapsedIdleTime * 0.04);
      this.moonMesh.position.copy(moonPos);
      this.moonMesh.lookAt(0, 0, 0);
    }

    for (const item of this.tracked) {
      item.mesh.rotation.y += dt * 0.45;
      item.mesh.rotation.x += dt * 0.18;
    }

    if (this.targetReticle) {
      this.targetReticle.lookAt(this.camera.position);
      this.targetReticle.rotation.z += dt * 1.4;
    }

    if (this.cameraAnim) {
      this.cameraAnim.progress += dt / this.cameraAnim.duration;
      const t = Math.min(1, this.cameraAnim.progress);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.camera.position.lerpVectors(this.cameraAnim.startPos, this.cameraAnim.endPos, ease);
      this.controls.target.lerpVectors(this.cameraAnim.startTarget, this.cameraAnim.endTarget, ease);
      if (t >= 1) {
        this.cameraAnim = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.updateProjectedLabels();

    if (this.callbacks.onCameraRotate) {
      this.callbacks.onCameraRotate(this.camera.quaternion);
    }
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
