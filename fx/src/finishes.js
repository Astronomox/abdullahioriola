// Six blacks. Each face of the cube is the same colour in a different finish,
// so "solved" is something you read from the light, not from paint.
import * as THREE from 'three';

const TAU = Math.PI * 2;

// Height field -> tangent-space normal map. h(u, v) must tile on [0, 1).
function normalMap(size, strength, h) {
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = h(x / size, y / size);
  const px = new Uint8Array(size * size * 4), w = i => (i + size) % size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (H[y * size + w(x + 1)] - H[y * size + w(x - 1)]) * strength;
    const dy = (H[w(y + 1) * size + x] - H[w(y - 1) * size + x]) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    px[i] = (-dx / l * .5 + .5) * 255; px[i + 1] = (-dy / l * .5 + .5) * 255; px[i + 2] = (1 / l * .5 + .5) * 255; px[i + 3] = 255;
  }
  return texture(px, size);
}
function pixelMap(size, f) {
  const px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const c = f(x / size, y / size), i = (y * size + x) * 4;
    px[i] = c[0] * 255; px[i + 1] = c[1] * 255; px[i + 2] = c[2] * 255; px[i + 3] = 255;
  }
  return texture(px, size);
}
function texture(px, size) {
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

// Tint the studio reflections with the page's two current light colours.
export const light = { a: { value: new THREE.Color(1, 1, 1) }, b: { value: new THREE.Color(1, 1, 1) } };
function lit(material) {
  material.onBeforeCompile = s => {
    s.uniforms.uTintA = light.a; s.uniforms.uTintB = light.b;
    const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment;
    const hit = 'return envMapColor.rgb * envMapIntensity;';
    if (!chunk.includes(hit)) return;
    s.fragmentShader = s.fragmentShader
      .replace('#include <envmap_physical_pars_fragment>',
        'uniform vec3 uTintA; uniform vec3 uTintB;\n' + chunk.replace(hit,
          'return envMapColor.rgb * envMapIntensity * mix(uTintA, uTintB, smoothstep(-.75, .75, reflectVec.x + reflectVec.y * .35));'));
  };
  return material;
}
const physical = o => lit(new THREE.MeshPhysicalMaterial({ envMapIntensity: 1, ...o }));

export function makeFinishes() {
  // 1. Piano lacquer
  const lacquer = physical({ color: 0x020203, roughness: .3, metalness: 0, clearcoat: .8, clearcoatRoughness: .035, specularIntensity: .6 });

  // 2. Brushed gunmetal: long fine strokes, one direction
  const r = rng(77), N = 512, lines = new Float32Array(N);
  for (let i = 0; i < N; i++) lines[i] = r();
  const grain = [3, 7, 13].map(() => r() * TAU);
  const brushedH = (u, v) => { const i = (v * N) | 0; return lines[i] * (.75 + .25 * Math.sin(u * TAU * 2 + lines[i] * 40 + grain[0])); };
  const brushed = physical({
    color: 0x2a2b31, metalness: 1, roughness: .36, anisotropy: .92,
    normalMap: normalMap(N, .55, brushedH), normalScale: new THREE.Vector2(.35, .35),
  });

  // 3. Carbon fibre: 2x2 twill under clear resin. Warp and weft tows reflect at right angles.
  const TW = 12, over = (u, v) => ((Math.floor(u * TW) + Math.floor(v * TW)) % 4 + 4) % 4 < 2;
  const tow = (u, v) => { const x = (u * TW) % 1, y = (v * TW) % 1; return over(u, v) ? Math.sin(Math.PI * y) ** .6 : Math.sin(Math.PI * x) ** .6; };
  const carbon = physical({
    color: 0x17181c, metalness: .85, roughness: .38, anisotropy: 1, clearcoat: 1, clearcoatRoughness: .05,
    normalMap: normalMap(512, 9, (u, v) => tow(u, v) * .5 + .04 * Math.sin((over(u, v) ? v : u) * TAU * 96)),
    normalScale: new THREE.Vector2(.55, .55),
    anisotropyMap: pixelMap(512, (u, v) => over(u, v) ? [1, .5, 1] : [.5, 1, 1]),
  });

  // 4. Knurled steel: diamond pyramids
  const K = 11, tri = x => Math.abs(((x % 1) + 1) % 1 - .5) * 2;
  const knurled = physical({
    color: 0x24252a, metalness: 1, roughness: .27,
    normalMap: normalMap(512, 15, (u, v) => Math.min(tri((u + v) * K), tri((u - v) * K)) ** .9 * .5),
    normalScale: new THREE.Vector2(.9, .9),
  });

  // 5. Bead-blasted satin
  const r2 = rng(9), S = 256, grit = new Float32Array(S * S).map(() => r2());
  const satin = physical({
    color: 0x303138, metalness: 1, roughness: .48,
    normalMap: normalMap(S, .9, (u, v) => grit[((v * S) | 0) * S + ((u * S) | 0)]),
    normalScale: new THREE.Vector2(.28, .28),
  });

  // 6. Record groove: concentric rings that catch a rotating wedge of light
  const groove = physical({
    color: 0x131317, metalness: .9, roughness: .3, anisotropy: 1,
    normalMap: normalMap(1024, 5, (u, v) => { const d = Math.hypot(u - .5, v - .5); return (.5 + .5 * Math.sin(d * TAU * 46)) * .32; }),
    normalScale: new THREE.Vector2(.42, .42),
    anisotropyMap: pixelMap(256, (u, v) => { const a = Math.atan2(v - .5, u - .5) + Math.PI / 2; return [Math.cos(a) * .5 + .5, Math.sin(a) * .5 + .5, 1]; }),
  });

  const core = physical({ color: 0x050506, roughness: .62, metalness: 0, envMapIntensity: .55 });
  const edge = physical({ color: 0x24252b, roughness: .24, metalness: 1 }); // polished chamfer around every tile
  return { faces: [lacquer, brushed, carbon, knurled, satin, groove], core, edge };
}

// A dark photo studio: a few hard strips and softboxes, mostly nothing.
// Black objects are only ever seen through what they reflect.
export function makeStudio(renderer) {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(.012, .013, .018), side: THREE.BackSide }));
  s.add(room);
  // feather: 0 = hard-edged strip, 1 = light that falls away across the whole panel
  const panel = (w, h, power, pos, feather = 0, slant = 0) => {
    const geo = new THREE.PlaneGeometry(w, h, 16, 16), n = geo.attributes.position, c = new Float32Array(n.count * 3);
    for (let i = 0; i < n.count; i++) {
      const x = n.getX(i) / w * 2, y = n.getY(i) / h * 2;
      const edge = Math.max(0, 1 - feather * (x * x * .5 + y * y * .5)) * (1 + slant * x);
      c.fill(power * edge * edge, i * 3, i * 3 + 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m);
  };
  // Aimed at what a three-quarter cube really reflects: left face looks left and
  // down, right face looks right and behind, the top looks up and behind.
  panel(15, 17, .8, [-19, -8, 1], 1, .7);
  panel(1, 22, 15, [-17, -3, 9]);
  panel(.8, 20, 11, [-18, -6, -7]);
  panel(13, 16, .6, [18, -6, -8], 1, -.7);
  panel(.9, 24, 20, [19, -2, 1]);
  panel(.6, 20, 12, [12, -4, -17]);
  panel(20, 9, 1.15, [0, 17, -10], 1);
  panel(24, .9, 15, [2, 18, -3]);
  panel(1, 15, 8, [-6, 15, -13]);
  // from the camera's side, so a face turned straight at you still has a gradient and a glint
  panel(17, 15, 3.6, [-7, 5, 18], 1, .8);
  panel(.5, 17, 8, [6, 1, 19]);
  panel(.25, 17, 5, [7.3, 1, 18.6]);
  panel(17, 9, .5, [-3, -15, 12], 1, .8);
  panel(17, .5, 8, [0, -17, 8]);
  panel(.5, 13, 7, [5, -14, 12]);
  panel(.25, 13, 5, [6.4, -14, 12]);
  const g = new THREE.PMREMGenerator(renderer), rt = g.fromScene(s, .012);
  g.dispose();
  s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  return rt.texture;
}
