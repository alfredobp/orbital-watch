import * as THREE from 'three';
import { createAsteroidMesh } from './asteroid-mesh';

/**
 * Lightweight rotating 3D asteroid preview renderer for Detail cards and SEO pages.
 */
export class MiniAsteroidPreview {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private mesh: THREE.Mesh | null = null;
  private rafId = 0;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, seed: number, isWatch: boolean) {
    this.container = container;
    this.scene = new THREE.Scene();

    const w = Math.max(container.clientWidth, 160);
    const h = Math.max(container.clientHeight, 90);
    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 50);
    this.camera.position.set(0, 0.25, 3.3);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    const ambient = new THREE.AmbientLight(0x8bb6e8, 0.75);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.3);
    keyLight.position.set(4, 3, 4);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(isWatch ? 0xff7a1a : 0x00d4ff, 1.3);
    rimLight.position.set(-4, -2, -3);
    this.scene.add(rimLight);

    this.setAsteroid(seed, isWatch);

    this.resizeObserver = new ResizeObserver(() => {
      const nw = Math.max(this.container.clientWidth, 160);
      const nh = Math.max(this.container.clientHeight, 90);
      this.camera.aspect = nw / nh;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(nw, nh);
    });
    this.resizeObserver.observe(container);

    this.animate();
  }

  public setAsteroid(seed: number, isWatch: boolean): void {
    if (this.mesh) {
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
    }
    this.mesh = createAsteroidMesh(seed, 0.92, isWatch, 3);
    this.scene.add(this.mesh);
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    if (this.mesh) {
      this.mesh.rotation.y += 0.008;
      this.mesh.rotation.x += 0.003;
    }
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.renderer.dispose();
  }
}
