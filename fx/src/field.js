// Light moving over dark water. Rendered small, then upscaled with dither so
// the near-blacks never band.
import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 1., 1.); }';
const FLOW = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec2 uRes, uPtr, uVel, uCube;
uniform float uT, uScroll, uCubeR, uGain, uQuiet, uPulse, uPtrOn, uOff;
uniform vec3 uA, uB;
// Whole-number hash. The usual fract() one gives neighbouring cells slightly different answers
// for their shared corner on some phone GPUs, which tears the light into hard-edged shards.
float hash(vec2 p){ uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u); uint n = (q.x ^ q.y) * 1597334673u; n ^= n >> 15; return float(n >> 8) / 16777215.; }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
const mat2 R = mat2(.8, .6, -.6, .8);
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<4;i++){ s += a*noise(p); p = R*p*2.03 + 7.1; a *= .5; } return s; }
void main(){
  float asp = uRes.x / uRes.y;
  vec2 p = (vUv - .5) * vec2(asp, 1.);
  vec2 m = (uPtr - .5) * vec2(asp, 1.);
  vec2 d = p - m; float near = exp(-dot(d, d) * 9.) * uPtrOn;
  vec2 w = p * vec2(.85, 1.5) + vec2(uOff, -uScroll);
  w += d * near * .35 - uVel * near * .55;                 // the cursor parts the water
  float t = uT * .045;
  vec2 q = vec2(fbm(w * 1.3 + t), fbm(w * 1.3 + vec2(5.2, 1.3) - t * .8));
  vec2 r = vec2(fbm(w * 1.1 + 2.6*q + vec2(1.7, 9.2) + t * .6), fbm(w * 1.1 + 2.6*q + vec2(8.3, 2.8) - t * .5));
  float n = fbm(w * .9 + 2.9 * r);
  float fold = 1. - abs(n * 2. - 1.);
  float glint = pow(fold, 46.);                            // light caught on a crest
  float sheen = pow(fold, 10.) * .1;
  float patch_ = smoothstep(.5, .8, fbm(w * .7 + vec2(-t * 1.4, 3.)) + near * .2); // mostly dark, lit in places
  vec3 tone = mix(uA, uB, smoothstep(.3, .7, r.x + p.x * .22));
  vec3 c = tone * (glint * .06 + sheen * .11) * patch_;
  c += tone * near * .0055;
  // a pool of light behind the cube, so a black object has an edge
  vec2 cd = (p - (uCube - .5) * vec2(asp, 1.)) / max(uCubeR, .001);
  float halo = exp(-dot(cd, cd) * 1.3) * step(.002, uCubeR);
  c += mix(uA, uB, smoothstep(-.9, .9, cd.x + cd.y * .4)) * halo * (.0085 + uPulse * .045);
  // stay out of the way of the reading column
  float col = 1. - uQuiet * smoothstep(.8, .4, abs(p.x));
  c *= uGain * col;
  c *= 1. - .35 * dot(vUv - .5, vUv - .5) * 2.;
  gl_FragColor = vec4(c, 1.);
}`;
const PRESENT = /* glsl */`
precision highp float;
varying vec2 vUv; uniform sampler2D uMap; uniform float uSeed;
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
// smooth (cubic) enlargement done by hand, so it doesn't depend on the GPU filtering float textures
vec3 at(ivec2 p, ivec2 hi){ return texelFetch(uMap, clamp(p, ivec2(0), hi), 0).rgb; }
vec3 soft(vec2 uv){
  vec2 s = vec2(textureSize(uMap, 0)), p = uv * s - .5, f = fract(p); ivec2 i = ivec2(floor(p)), hi = ivec2(s) - 1;
  vec2 a = (1.-f)*(1.-f)*(1.-f)/6., b = (4. - 6.*f*f + 3.*f*f*f)/6., d = f*f*f/6., c = 1. - a - b - d;
  vec4 wx = vec4(a.x,b.x,c.x,d.x), wy = vec4(a.y,b.y,c.y,d.y); vec3 o = vec3(0.);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) o += at(i + ivec2(x-1, y-1), hi) * wx[x] * wy[y];
  return o;
}
void main(){
  vec3 c = soft(vUv);
  c = pow(max(c, 0.), vec3(1. / 2.2));
  c += (ign(gl_FragCoord.xy + uSeed) - .5) / 255. * 1.6;
  gl_FragColor = vec4(c, 1.);
}`;

export class Field {
  constructor(scene) {
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.u = {
      uRes: { value: new THREE.Vector2(1, 1) }, uPtr: { value: new THREE.Vector2(.5, .5) }, uVel: { value: new THREE.Vector2() },
      uCube: { value: new THREE.Vector2(.5, .5) }, uCubeR: { value: 0 }, uT: { value: 20 }, uScroll: { value: 0 },
      uGain: { value: 1 }, uQuiet: { value: 0 }, uPulse: { value: 0 }, uPtrOn: { value: 0 }, uOff: { value: 0 },
      uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() },
    };
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const mk = (frag, uniforms) => { const m = new THREE.Mesh(tri, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false })); m.frustumCulled = false; return m; };
    this.scene = new THREE.Scene(); this.scene.add(mk(FLOW, this.u)); this.cam = new THREE.Camera();
    this.present = mk(PRESENT, { uMap: { value: this.rt.texture }, uSeed: { value: 0 } });
    this.present.renderOrder = -10; scene.add(this.present);
  }
  resize(w, h, k) { this.u.uRes.value.set(w, h); this.rt.setSize(Math.max(2, w * k | 0), Math.max(2, h * k | 0)); }
  render(r) { r.setRenderTarget(this.rt); r.render(this.scene, this.cam); r.setRenderTarget(null); }
}
