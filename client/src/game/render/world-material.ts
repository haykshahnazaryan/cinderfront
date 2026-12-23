import * as THREE from 'three';
import type { Quality } from './quality';
import { generateLayer, type LayerId } from './texture-gen';

const yieldFrame = () => new Promise<void>((r) => setTimeout(r, 0));

/** All tiling surfaces for a map packed into two texture arrays: one bind, one draw call per chunk. */
export class SurfaceArray {
  private constructor(readonly layers: LayerId[], readonly albedo: THREE.DataArrayTexture, readonly normal: THREE.DataArrayTexture) {}

  static async create(layers: LayerId[], q: Quality, progress: (f: number) => void): Promise<SurfaceArray> {
    const s = q.textureSize, bytes = s * s * 4;
    const a = new Uint8Array(bytes * layers.length), n = new Uint8Array(bytes * layers.length);
    for (let i = 0; i < layers.length; i++) {
      generateLayer(layers[i], s, a, n, i * bytes);
      progress((i + 1) / layers.length);
      await yieldFrame();
    }
    const tex = (d: Uint8Array, srgb: boolean) => {
      const t = new THREE.DataArrayTexture(d as Uint8Array<ArrayBuffer>, s, s, layers.length);
      t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true; t.anisotropy = q.anisotropy;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.needsUpdate = true;
      return t;
    };
    return new SurfaceArray(layers, tex(a, true), tex(n, false));
  }
  index(id: LayerId) { return Math.max(0, this.layers.indexOf(id)); }
  dispose() { this.albedo.dispose(); this.normal.dispose(); }
}

const PERTURB = /* glsl */ `
vec3 cfPerturb(vec3 viewPos, vec3 n, vec2 uv, vec2 nxy, float strength) {
  vec3 q0 = dFdx(viewPos), q1 = dFdy(viewPos);
  vec2 st0 = dFdx(uv), st1 = dFdy(uv);
  vec3 q1p = cross(q1, n), q0p = cross(n, q0);
  vec3 T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float s = det == 0.0 ? 0.0 : inversesqrt(det);
  vec3 m = vec3((nxy * 2.0 - 1.0) * strength, 1.0);
  return normalize(T * (m.x * s) + B * (m.y * s) + n * m.z);
}
float cfHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float cfNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cfHash(i), cfHash(i + vec2(1, 0)), f.x), mix(cfHash(i + vec2(0, 1)), cfHash(i + 1.0), f.x), f.y);
}`;

/** Baked sky visibility scales only indirect light, so sun and muzzle flashes still read indoors. */
const AO_APPLY = `#include <aomap_fragment>
  reflectedLight.indirectDiffuse *= cfSky; reflectedLight.indirectSpecular *= cfSky;`;

/** Material for buildings and other merged solids. */
export function createSolidMaterial(surf: SurfaceArray, q: Quality, snow: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  if (q.normalMaps) m.defines = { ...m.defines, CF_NORMALS: '' };
  m.onBeforeCompile = (sh) => {
    sh.uniforms['uAlbedo'] = { value: surf.albedo }; sh.uniforms['uNormalArr'] = { value: surf.normal };
    sh.uniforms['uSnow'] = { value: snow };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aUv; attribute float aLayer; attribute float aTint; attribute float aSky;
        varying vec2 vCfUv; varying float vTint; varying float vSky; varying vec3 vWPos; varying vec3 vWNor; flat varying float vLayer;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCfUv = aUv; vLayer = aLayer; vTint = aTint; vSky = aSky; vWPos = position; vWNor = normal;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray uAlbedo; uniform sampler2DArray uNormalArr; uniform float uSnow;
        varying vec2 vCfUv; varying float vTint; varying float vSky; varying vec3 vWPos; varying vec3 vWNor; flat varying float vLayer;
        float cfSky; float cfSnow; ${PERTURB}`)
      .replace('#include <map_fragment>', `
        vec3 cfUvw = vec3(vCfUv, vLayer + 0.5);
        diffuseColor.rgb *= texture(uAlbedo, vec3(vCfUv, floor(vLayer + 0.5))).rgb;
        float macro = cfNoise(vWPos.xz * 0.17 + vWPos.y * 0.21) * 0.6 + cfNoise(vWPos.zx * 0.53 + vWPos.y * 0.4) * 0.4;
        diffuseColor.rgb *= vTint * (0.78 + macro * 0.42);
        cfSky = 0.27 + vSky * 0.8;
        // Grime gathers where walls meet the street.
        diffuseColor.rgb *= mix(0.66, 1.0, smoothstep(-0.1, 1.3 + macro, vWPos.y + (1.0 - vSky) * 3.0));
        cfSnow = uSnow * smoothstep(0.55, 0.8, vWNor.y + macro * 0.2 - 0.1) * smoothstep(0.45, 0.68, vSky);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.93), cfSnow);`)
      .replace('#include <roughnessmap_fragment>', `
        vec4 cfN = texture(uNormalArr, vec3(vCfUv, floor(vLayer + 0.5)));
        float roughnessFactor = mix(cfN.z, 0.95, cfSnow);`)
      .replace('#include <normal_fragment_maps>', `
        #ifdef CF_NORMALS
          normal = cfPerturb(-vViewPosition, normal, vCfUv, cfN.xy, 1.0 - cfSnow * 0.8);
        #endif`)
      .replace('#include <aomap_fragment>', AO_APPLY);
  };
  return m;
}

/** Terrain blends three ground layers by painted weights, sharpened by texture brightness. */
export function createTerrainMaterial(surf: SurfaceArray, q: Quality, layers: [LayerId, LayerId, LayerId]): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  if (q.normalMaps) m.defines = { ...m.defines, CF_NORMALS: '' };
  const idx = layers.map((l) => surf.index(l));
  m.onBeforeCompile = (sh) => {
    sh.uniforms['uAlbedo'] = { value: surf.albedo }; sh.uniforms['uNormalArr'] = { value: surf.normal };
    sh.uniforms['uL'] = { value: new THREE.Vector3(...idx) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aBlend; attribute float aSky; varying vec2 vBlend; varying float vSky; varying vec3 vWPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBlend = aBlend; vSky = aSky; vWPos = position;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray uAlbedo; uniform sampler2DArray uNormalArr; uniform vec3 uL;
        varying vec2 vBlend; varying float vSky; varying vec3 vWPos; float cfSky; vec3 cfW; ${PERTURB}`)
      .replace('#include <map_fragment>', `
        vec2 gUv = vWPos.xz / 2.6;
        vec3 cA = texture(uAlbedo, vec3(gUv * 0.7, uL.x)).rgb;
        vec3 cB = texture(uAlbedo, vec3(gUv, uL.y)).rgb;
        vec3 cC = texture(uAlbedo, vec3(gUv, uL.z)).rgb;
        float n = cfNoise(vWPos.xz * 1.7) * 0.5 + cfNoise(vWPos.xz * 5.3) * 0.25;
        float wc = smoothstep(0.35, 0.62, vBlend.y + (n - 0.37) * 0.55);
        float wb = smoothstep(0.3, 0.7, vBlend.x + (n - 0.37) * 0.6) * (1.0 - wc * 0.55);
        cfW = vec3(1.0, wb, wc);
        vec3 g = mix(mix(cA, cC, wc), cB, wb);
        float macro = cfNoise(vWPos.xz * 0.11) * 0.6 + cfNoise(vWPos.xz * 0.37) * 0.4;
        diffuseColor.rgb *= g * (0.8 + macro * 0.36);
        cfSky = 0.27 + vSky * 0.8;`)
      .replace('#include <roughnessmap_fragment>', `
        vec4 nA = texture(uNormalArr, vec3(gUv * 0.7, uL.x)), nB = texture(uNormalArr, vec3(gUv, uL.y)), nC = texture(uNormalArr, vec3(gUv, uL.z));
        vec4 cfN = mix(mix(nA, nC, cfW.z), nB, cfW.y);
        float roughnessFactor = cfN.z;`)
      .replace('#include <normal_fragment_maps>', `
        #ifdef CF_NORMALS
          normal = cfPerturb(-vViewPosition, normal, gUv, cfN.xy, 0.9);
        #endif`)
      .replace('#include <aomap_fragment>', AO_APPLY);
  };
  return m;
}
