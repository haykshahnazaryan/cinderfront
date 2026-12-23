import * as THREE from 'three';
import type { Atmosphere } from '@cf/maps';

/** Gradient sky dome with drifting procedural clouds and a soft sun. */
export class Sky {
  readonly mesh: THREE.Mesh;
  private readonly uniforms;
  constructor(a: Atmosphere) {
    this.uniforms = {
      uTop: { value: new THREE.Color(a.skyTop) }, uHor: { value: new THREE.Color(a.skyHorizon) }, uSun: { value: new THREE.Color(a.sunColor) },
      uDir: { value: new THREE.Vector3(...a.sunDir).normalize() }, uClouds: { value: a.clouds }, uTime: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: this.uniforms,
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `
        uniform vec3 uTop, uHor, uSun, uDir; uniform float uClouds, uTime; varying vec3 vD;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.0),f.x),f.y); }
        float fbm(vec2 p){ float s = 0.0, a = 0.5; for(int i=0;i<5;i++){ s += n(p)*a; p = p*2.03+7.1; a *= 0.5; } return s; }
        void main(){
          vec3 d = normalize(vD); float y = max(d.y, 0.0);
          vec3 c = mix(uHor, uTop, pow(y, 0.55));
          float sun = max(dot(d, uDir), 0.0);
          c += uSun * (pow(sun, 420.0) * 1.4 * (1.0 - uClouds * 0.7) + pow(sun, 10.0) * 0.18);
          vec2 uv = d.xz / (d.y + 0.16) * 0.9 + uTime * 0.004;
          float f = fbm(uv), f2 = fbm(uv + uDir.xz * 0.35);
          float m = smoothstep(1.0 - uClouds, 1.25 - uClouds * 0.55, f) * smoothstep(0.0, 0.22, d.y);
          vec3 cl = mix(uTop * 0.62, uHor * 1.12 + uSun * 0.1, clamp(0.5 + (f - f2) * 2.2, 0.0, 1.0));
          gl_FragColor = vec4(mix(c, cl, m * 0.85), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -100;
  }
  update(time: number) { this.uniforms.uTime.value = time; }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
