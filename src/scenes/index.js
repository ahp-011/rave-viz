import * as THREE from 'three';
import { U, GLSL, bgQuad, FX_DEFAULT } from '../gfx/common.js';
import { Ripple, Organism, Terrain } from './mono.js';
import { NeonTunnel, Sacred, SpectrumRing, Warp, LaserGrid } from './neon.js';

class Base {
  constructor(name, fx = {}) {
    this.name = name;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, .1, 200);
    this.camera.position.z = 8;
    this.fx = { ...FX_DEFAULT, ...fx };
  }
  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  update() {}
}

// ── 2. KALEIDO ─ folded neon fractal mandala ─────────────────────────────────
export class Kaleido extends Base {
  constructor() {
    super('kaleido', { feedback: .3, zoom: -.006, rotate: .003, hueShift: .015, warp: 0 });
    this.scene.add(bgQuad(/* glsl */ `
      void main() {
        vec2 uv = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
        uv *= rot(uPhase * .12);
        float a = atan(uv.y, uv.x), r = length(uv);
        float N = 6. + 2. * floor(mod(uHue * 4., 3.));
        float seg = TAU / N;
        a = mod(a, seg); a = abs(a - seg * .5);
        uv = r * vec2(cos(a), sin(a));
        uv *= 1.3 - .45 * uBass;
        vec2 uv0 = uv;
        vec3 col = vec3(0.);
        for (float i = 0.; i < 4.; i++) {
          uv = fract(uv * (1.45 + .15 * sin(uPhase * .2))) - .5;
          uv *= rot(uPhase * .05 + i);
          float d = length(uv) * exp(-length(uv0));
          vec3 c = pal(length(uv0) + i * .4 + uPhase * .3 + uHue);
          d = sin(d * (8. + 4. * uLowMid) + uPhase * 1.5) / 8.;
          d = pow(.0085 * (1. + uHigh * .8) / max(abs(d), 1e-4), 1.25);
          col += c * d;
        }
        col *= 1. + uBeat * .8;
        col *= smoothstep(1.4, .1, r) * .9 + .1;
        gl_FragColor = vec4(min(col, 6.), 1.);
      }`));
  }
}

// ── 4. GEOMETRY ─ deforming wireframe forms with heavy feedback trails ──────
export class Geometry extends Base {
  constructor() {
    super('geometry', { feedback: .6, zoom: .008, rotate: .004, hueShift: .02, warp: .15, bloom: .9 });
    this.scene.add(bgQuad(/* glsl */ `
      void main() {
        vec2 uv = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
        float r = length(uv);
        vec3 col = pal(r * .6 - uPhase * .1 + uHue) * .07 * (1. - r * .5);
        gl_FragColor = vec4(col, 1.);
      }`));
    const vert = GLSL + /* glsl */ `
      uniform float uAmp, uOff;
      varying vec3 vC;
      void main() {
        vec3 dir = normalize(position);
        float n = noise(dir.xy * 2.3 + uPhase * .5) + noise(dir.yz * 2.3 - uPhase * .4) - 1.;
        float disp = 1. + uAmp * (uBass * .55 * n + .14 * sin(dir.y * 9. + uPhase * 3.) * uMid) + uBeat * .12;
        vec3 p = position * disp;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.5 + 4. * uHigh + 3. * uBeat) * uPxScale * (8. / max(1., -mv.z));
        vC = pal(dot(dir, vec3(.5, .3, .2)) + uHue + uOff + n * .4 + uPhase * .04);
      }`;
    const frag = /* glsl */ `varying vec3 vC; uniform float uGain; void main(){ gl_FragColor = vec4(vC * uGain, 1.); }`;
    const mat = (amp, off, gain) => new THREE.ShaderMaterial({
      uniforms: { ...U, uAmp: { value: amp }, uOff: { value: off }, uGain: { value: gain } },
      vertexShader: vert, fragmentShader: frag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.outer = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(2.4, 3)), mat(1, 0, .7));
    this.inner = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.OctahedronGeometry(1.2, 1)), mat(.6, .5, .9));
    this.knot = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.TorusKnotGeometry(3.4, .12, 220, 6, 2, 3)), mat(.4, .25, .55));
    this.dots = new THREE.Points(new THREE.IcosahedronGeometry(2.4, 12), mat(1, .1, .6));
    this.dots.material.fragmentShader = /* glsl */ `varying vec3 vC; uniform float uGain;
      void main(){ vec2 c = gl_PointCoord - .5; gl_FragColor = vec4(vC * uGain * exp(-dot(c, c) * 14.), 1.); }`;
    this.group = new THREE.Group();
    this.group.add(this.outer, this.inner, this.knot, this.dots);
    this.scene.add(this.group);
  }
  update(f, dt) {
    const spin = .15 + f.lowMid * 1.2 + f.beatPulse * .8;
    this.outer.rotation.y += dt * spin * .6; this.outer.rotation.x += dt * spin * .25;
    this.dots.rotation.copy(this.outer.rotation);
    this.inner.rotation.y -= dt * spin * 1.4; this.inner.rotation.z += dt * spin * .5;
    this.knot.rotation.x += dt * spin * .3; this.knot.rotation.z -= dt * spin * .2;
    const s = 1 + f.beatPulse * .12;
    this.inner.scale.setScalar(s * (1 + f.bass * .6));
    this.camera.position.z = 8.5 - f.bass * 2.2;
  }
}

export const SCENES = [NeonTunnel, Sacred, SpectrumRing, Warp, LaserGrid, Kaleido, Ripple, Organism, Geometry, Terrain]; // keys 1–9, 0
