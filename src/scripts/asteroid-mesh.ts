import * as THREE from 'three';
import { seededRandom } from '../lib/orbital-math';

/**
 * Generates a unique, craggy rocky 3D asteroid mesh from a deterministic seed.
 */
export function createAsteroidMesh(
  seed: number,
  radius: number,
  isWatch: boolean,
  detail = 3
): THREE.Mesh {
  const rand = seededRandom(seed);
  const geom = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geom.attributes.position;

  // Deterministic axis stretch for organic potato/boulder silhouette
  const scaleX = 0.82 + rand() * 0.46;
  const scaleY = 0.72 + rand() * 0.38;
  const scaleZ = 0.78 + rand() * 0.44;

  // Generate 5-7 impact craters
  const craters: Array<{ dir: THREE.Vector3; radius: number; depth: number }> = [];
  const craterCount = 5 + Math.floor(rand() * 4);
  for (let i = 0; i < craterCount; i++) {
    const dir = new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize();
    craters.push({
      dir,
      radius: 0.25 + rand() * 0.42,
      depth: 0.08 + rand() * 0.14,
    });
  }

  const p1 = rand() * 10;
  const p2 = rand() * 10;
  const p3 = rand() * 10;

  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const dir = v.clone().normalize();

    // Multi-frequency rocky surface displacement
    const n1 = Math.sin(dir.x * 3.4 + p1) * Math.cos(dir.y * 3.1 + p2) * Math.sin(dir.z * 3.7 + p3);
    const n2 = Math.sin(dir.x * 8.2 + p2) * Math.sin(dir.y * 7.5 + p3) * Math.cos(dir.z * 8.9 + p1);
    let disp = 1 + n1 * 0.18 + n2 * 0.06;

    // Crater indentations
    let craterShade = 0;
    for (const c of craters) {
      const ang = dir.distanceTo(c.dir);
      if (ang < c.radius) {
        const t = ang / c.radius;
        // Parabolic bowl with slight raised rim
        const bowl = (1 - t * t) * c.depth;
        disp -= bowl;
        craterShade += (1 - t) * 0.22;
      } else if (ang < c.radius * 1.2) {
        const rimT = 1 - (ang - c.radius) / (c.radius * 0.2);
        disp += rimT * c.depth * 0.25;
      }
    }

    v.x = dir.x * radius * disp * scaleX;
    v.y = dir.y * radius * disp * scaleY;
    v.z = dir.z * radius * disp * scaleZ;
    pos.setXYZ(i, v.x, v.y, v.z);

    // Basalt / regolith vertex color shading
    const base = Math.max(0.18, Math.min(0.68, 0.38 + n1 * 0.1 + n2 * 0.06 - craterShade));
    colors[i * 3] = base * (isWatch ? 1.12 : 1.02);
    colors[i * 3 + 1] = base * (isWatch ? 0.96 : 0.96);
    colors[i * 3 + 2] = base * (isWatch ? 0.82 : 0.9);
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.08,
    emissive: new THREE.Color(isWatch ? '#3a1504' : '#081524'),
    emissiveIntensity: isWatch ? 0.22 : 0.12,
  });

  return new THREE.Mesh(geom, material);
}
