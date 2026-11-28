import * as THREE from 'three';
import { bgQuad, FX_DEFAULT } from '../gfx/common.js';

// Neon-on-black loop scenes: thin glowing line work, pure black ground,
// smooth endless motion. Everything is a single full-screen shader.

class ShaderScene {
  constructor(name, frag, fx = {}) {
    this.name = name;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, .1, 10);
    this.fx = { ...FX_DEFAULT, ...fx };
    this.scene.add(bgQuad(LINE + frag));
  }
  resize() {}
  update() {}
}

// shared helpers: a crisp anti-aliased line with a soft neon tail
const LINE = /* glsl */ `
float px() { return 1.5 / uRes.y; }
float neon(float d, float w, float g) {
  d = abs(d);
  return smoothstep(w + px(), w, d) + g * w / (d + w * 2.);
}
`;

// ── 1. NEON TUNNEL ─ flying through rings of light ────────────────────────
export class NeonTunnel extends ShaderScene {
  constructor() {
    super('neon tunnel', /* glsl */ `
      void main() {
        vec2 uv = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
        uv += .07 * vec2(sin(uPhase * .31), cos(uPhase * .23));
        uv *= rot(uPhase * .12 + .3 * sin(uPhase * .07));
        float r = length(uv), a = atan(uv.y, uv.x);
        float N = 4. + 2. * mod(floor(uHue * 3.), 3.);          // square → hexagon → octagon
        float seg = TAU / N;
        float aa = mod(a + seg * .5, seg) - seg * .5;
        float rp = max(r * cos(aa), 1e-3);                     // polygon "radius"
        float z = .45 / rp + uTravel * 1.3;
        float fz = fract(z);
        float dRing = min(fz, 1. - fz) * rp * rp / .45;        // depth distance → screen distance
        float idx = floor(z + .5);
        float flash = 1. + 2.5 * uBeat * step(.5, fract(idx * .5 + .25));
        float w = .0012 + .0025 * uBass;
        vec3 col = pal(idx * .09 + uHue) * neon(dRing, w, .5) * flash;
        // the polygon's corner rails
        float dEdge = (seg * .5 - abs(aa)) * r;
        col += pal(z * .04 + uHue + .5) * neon(dEdge, .001, .35) * (.4 + uHigh);
        col *= smoothstep(.0, .3, rp);                          // depth fog
        col += pal(uHue + uTime * .02) * .25 * exp(-r * 9.) * (.6 + uBass);
        gl_FragColor = vec4(col, 1.);
      }`, { feedback: .45, zoom: .006, hueShift: .006, warp: 0, bloom: .9 });
  }
}

// ── 2. SACRED GEOMETRY ─ nested polygons & circles, infinite zoom ─────────
export class Sacred extends ShaderScene {
  constructor() {
    super('sacred', /* glsl */ `
      float poly(vec2 p, float n, float ap) {
        float a = atan(p.y, p.x), seg = TAU / n;
        float aa = mod(a + seg * .5, seg) - seg * .5;
        return length(p) * cos(aa) - ap;
      }
      void main() {
        vec2 uv = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
        vec3 col = vec3(0.);
        float t = uPhase * .22;
        float ft = fract(t), it = floor(t);
        for (int i = 0; i < 9; i++) {
          float fi = float(i);
          float k = fi + ft;                                    // layers grow forever
          float rad = .025 * pow(1.55, k);
          float fade = smoothstep(.0, 1.2, k) * smoothstep(9., 6.5, k);
          float id = fi - it;                                   // identity that travels with the layer
          float kind = mod(id, 3.);
          float dir = mod(id, 2.) < .5 ? 1. : -1.;
          vec2 p = uv * rot(dir * uPhase * (.05 + .02 * mod(id, 4.)) + id);
          float pulse = 1. + .1 * uBeat * sin(fi * 1.7 + 1.);
          float d;
          if (kind < .5) d = poly(p, 3., rad * pulse);
          else if (kind < 1.5) d = poly(p, 6., rad * pulse);
          else d = length(p) - rad * pulse;
          float w = .0009 + .0016 * uBass;
          vec3 c = pal(id * .11 + uHue);
          col += c * neon(d, w, .35) * fade;
          // flower-of-life petals on the circle layers
          if (kind > 1.5) {
            for (int j = 0; j < 6; j++) {
              vec2 cc = rad * vec2(cos(float(j) * TAU / 6.), sin(float(j) * TAU / 6.));
              col += c * .55 * neon(length(p - cc) - rad, w * .8, .2) * fade * (.4 + .6 * uMid);
            }
          }
        }
        // beat shockwave
        col += pal(uHue + .5) * neon(length(uv) - (1. - uBeat) * .9, .0015, .4) * uBeat;
        col += pal(uHue) * .08 * exp(-length(uv) * 6.) * (1. + uBass);
        gl_FragColor = vec4(col, 1.);
      }`, { feedback: .35, zoom: .004, rotate: .002, hueShift: .004, warp: 0, bloom: .9 });
  }
}

// ── 3. SPECTRUM RING ─ the live frequencies as a glowing radial EQ ───────
export class SpectrumRing extends ShaderScene {
  constructor() {
    super('spectrum ring', /* glsl */ `
      void main() {
        vec2 uv = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
        uv *= rot(uPhase * .05);
        float r = length(uv), a = atan(uv.x, uv.y);             // 0 at the top
        float u = abs(a) / 3.14159;                             // mirrored left/right
        float bins = 72.;
        float bi = floor(u * bins);
        float v = texture2D(uSpec, vec2((bi + .5) / bins * .9 + .02, .5)).r;
        v = pow(v, 1.6);
        float R0 = .2 + .035 * uBass + .02 * uBeat;
        float da = abs(fract(u * bins) - .5) / bins * 3.14159 * r; // arc distance to bar centre
        float bw = .0035 * r / .2;
        vec3 c = pal(u * .7 + uHue);
        float L = .012 + v * .32;
        float outer = step(R0 + .006, r) * smoothstep(R0 + L + .002, R0 + L, r);
        float inner = step(r, R0 - .006) * smoothstep(R0 - .01 - v * .07 - .002, R0 - .01 - v * .07, r);
        float bar = smoothstep(bw + px(), bw, da);
        vec3 col = c * bar * (outer + inner * .6) * (1.2 + v);
        col += c * .25 * bw / (da + bw) * outer * .5;           // soft neon tail between bars
        col += pal(uHue + .5) * neon(r - R0, .0015, .5) * (1. + 2. * uBeat);
        // orbiting dots
        for (int i = 0; i < 3; i++) {
          float fi = float(i);
          vec2 o = (R0 * .55) * vec2(cos(uPhase * (.7 + fi * .4) + fi * 2.1), sin(uPhase * (.7 + fi * .4) + fi * 2.1));
          col += pal(uHue + fi * .2) * .002 / (length(uv - o) + .002) * (.5 + uHigh);
        }
        col += pal(uHue + .25) * .12 * exp(-r * 14.) * (1. + 2. * uBass);
        gl_FragColor = vec4(col, 1.);
      }`, { feedback: .45, zoom: .008, rotate: .002, hueShift: .01, warp: 0, bloom: .8 });
  }
}

// ── 4. WARP SPEED ─ light streaks rushing past ────────────────────────────
export class Warp extends ShaderScene {
  constructor() {
    super('warp', /* glsl */ `
      void main() {
        vec2 uv = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
        uv += .05 * vec2(sin(uPhase * .2), cos(uPhase * .17));
        float r = length(uv), a = atan(uv.y, uv.x);
        vec3 col = vec3(0.);
        float speed = .5 + uBass * 1.6 + uDrop * 3. + uBeat * .6;
        for (int L = 0; L < 3; L++) {
          float fl = float(L);
          float cells = 120. + fl * 90.;
          float ai = (a / TAU + .5) * cells;
          float cell = floor(ai);
          float h1 = hash1(cell * 1.731 + fl * 17.);
          if (h1 < .2) continue;
          float zr = fract(h1 * 13.7 + uTravel * (.18 + h1 * .25) * (1. + fl * .35));
          float rr = zr * zr * 1.5;
          float len = (.015 + .09 * speed) * (.3 + rr);
          float dAng = abs(fract(ai) - .5) / cells * TAU * r;
          float w = .0006 + .0018 * rr;
          float along = smoothstep(rr - len, rr, r) * smoothstep(rr + .004, rr, r);
          vec3 c = mix(pal(h1 * .6 + uHue + fl * .15), vec3(1.), .15);
          col += c * smoothstep(w + px(), w, dAng) * along * (.6 + rr * 1.6);
        }
        col += pal(uHue) * .3 * exp(-r * 10.) * (.5 + uBass + uDrop * 2.);
        gl_FragColor = vec4(col, 1.);
      }`, { feedback: .5, zoom: .01, hueShift: .004, warp: 0, bloom: .9 });
  }
}

// ── 5. LASER GRID ─ racing neon floor & ceiling ──────────────────────────
export class LaserGrid extends ShaderScene {
  constructor() {
    super('laser grid', /* glsl */ `
      float grid(vec2 c, float w) {
        vec2 f = abs(fract(c - .5) - .5) / fwidth(c);
        return 1. - min(min(f.x, f.y) / w, 1.);
      }
      void main() {
        vec2 uv = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
        uv *= rot(.06 * sin(uPhase * .2));
        float hy = uv.y;
        float side = sign(hy);
        float y = abs(hy) + 1e-4;
        float z = .35 / y;                                       // depth
        float x = uv.x * z;
        x += sin(z * .4 + uPhase) * .4 * uBass;                  // the floor bends on the bass
        vec2 c = vec2(x * 1.2, z * 1.2 + uTravel * 2.);
        float g = grid(c, 1.3);
        float fog = smoothstep(16., 1.5, z);
        vec3 cf = pal(uHue + (side > 0. ? .5 : 0.) + z * .01);
        float flash = 1. + 1.8 * uBeat * step(.5, fract(floor(c.y) * .25));
        vec3 col = cf * g * fog * flash * (side > 0. ? .55 : 1.);
        // horizon line + glow
        col += pal(uHue + .25) * (neon(hy, .0012, .6) + .25 * exp(-abs(hy) * 18.)) * (.8 + uBass);
        // vertical laser beams rising from the horizon
        for (int i = 0; i < 5; i++) {
          float fi = float(i);
          float bx = sin(uPhase * (.3 + fi * .07) + fi * 1.9) * .75;
          float on = step(.45, fract(fi * .37 + floor(uPhase * .5) * .23)) * (.4 + uHigh);
          col += pal(uHue + fi * .13) * neon(uv.x - bx, .0008, .3) * smoothstep(0., .02, hy) * exp(-hy * 2.) * on;
        }
        gl_FragColor = vec4(col, 1.);
      }`, { feedback: .3, zoom: .0, hueShift: .004, warp: 0, bloom: .8 });
  }
}
