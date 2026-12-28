'use strict';
{
const T = window.THREE, $ = id => document.getElementById(id);
if (!T) { $('go').textContent = 'Could not load'; $('intro').textContent = 'The 3D library did not load. Check your connection and reload.'; throw Error('no three'); }
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const { sin, cos, PI, hypot, max, min, abs, floor, atan2, exp } = Math;

/* ---------- maths and noise ---------- */
let seed = 7;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;      // repeatable, for building the world
const rr = (a, b) => a + Math.random() * (b - a);                       // live, for behaviour
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => max(a, min(b, v));
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const wrap = a => atan2(sin(a), cos(a));
const hash = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
const noise = (x, y) => {
  const i = floor(x), j = floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
};
const fbm = (x, y) => noise(x, y) * .55 + noise(x * 2.1 + 9, y * 2.1) * .3 + noise(x * 4.3, y * 4.3 + 5) * .15;
const C = h => new T.Color(h).convertSRGBToLinear();
const dist = (a, b) => hypot(a.x - b.x, a.z - b.z);

/* ---------- renderer ---------- */
const canvas = $('c');
const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
gl.outputEncoding = T.sRGBEncoding; gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15;
gl.setClearColor(0x080301); gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap;
/* graphics level: 0 low (straight to the screen), 1 medium (colour grade, sun shafts, mirror water), 2 high (also contact shading, soft shadows, motion blur) */
const HDR = gl.capabilities.isWebGL2 && gl.extensions.has('EXT_color_buffer_float'), GFX = ['Low', 'Medium', 'High'], LIN = { value: 0 };   // LIN: 1 while colours stay linear until the last pass
const GFX0 = matchMedia('(pointer: coarse)').matches ? 0 : 2; let gfx = GFX0, gfxAuto = true; try { const v = localStorage.getItem('ant-gfx'); if (v !== null && GFX[v]) { gfx = +v; gfxAuto = false; } } catch (e) { } if (!HDR) gfx = 0;
{ // shadows that are crisp where they touch and blur with distance from what casts them (used on high)
  const k = 'shadowmap_pars_fragment', was = '#if defined( SHADOWMAP_TYPE_PCF )\n', src = T.ShaderChunk[k], i = src.indexOf(was);
  if (i > 0) T.ShaderChunk[k] = src.slice(0, i) + was + `vec2 tx=1./shadowMapSize;float an=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.283,bl=0.,bn=0.;mat2 rt=mat2(cos(an),sin(an),-sin(an),cos(an));
    for(int j=0;j<7;j++){float q=float(j),l=sqrt((q+.3)/7.)*7.,z=unpackRGBAToDepth(texture2D(shadowMap,shadowCoord.xy+rt*vec2(cos(q*2.4),sin(q*2.4))*l*tx));if(z<shadowCoord.z-.0002-.00016*l){bl+=z;bn+=1.;}}
    if(bn>0.){float rad=clamp((shadowCoord.z-bl/bn)*100.,1.2,8.),u=0.;
    for(int j=0;j<14;j++){float q=float(j),l=sqrt((q+.5)/14.)*rad;u+=texture2DCompare(shadowMap,shadowCoord.xy+rt*vec2(cos(q*2.4),sin(q*2.4))*l*tx,shadowCoord.z-.00016*l);}shadow=u/14.;}
    #elif defined( ANT_PLAIN_PCF )\n` + src.slice(i + was.length);
}
let fps = true, mode = 'title'; try { fps = localStorage.getItem('ant-view') !== 'third'; } catch (e) { }
let ratio = min(devicePixelRatio || 1, 1.75);
const scene = new T.Scene(), cam = new T.PerspectiveCamera(52, 1, .2, 420);
scene.fog = new T.Fog(0, 20, 150);
const top3 = new T.Group(), nest3 = new T.Group(); scene.add(top3, nest3);
const resize = () => { gl.setPixelRatio(ratio); gl.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.fov = fps && mode !== 'title' ? (cam.aspect < .8 ? 84 : 72) : cam.aspect < .8 ? 66 : 52; cam.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

const sun = new T.DirectionalLight(0xffffff, 3); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .06;
Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 1, far: 220 });
const hemi = new T.HemisphereLight(0xffffff, 0x553311, 1);
scene.add(sun, sun.target, hemi);
const lamp = (c, d) => { const l = new T.PointLight(C(c), 0, d, 1.4); scene.add(l); return l; };
const lamps = [lamp('#ffe2bd', 24), lamp('#ffd3a0', 34), lamp('#ffc48c', 34), lamp('#ffd9a0', 30), lamp('#cfe6ff', 26)];

/* ---------- textures and geometry helpers ---------- */
const V = (x, y, z) => new T.Vector3(x, y, z), UP = V(0, 1, 0);
const M4 = (x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) =>
  new T.Matrix4().compose(V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), V(sx, sy, sz));
const merge = parts => {                                    // [geometry, colour or fn(point)->Color, matrix]
  const P = [], N = [], K = [];
  for (const [g0, col, m] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0.clone(); if (m) g.applyMatrix4(m);
    const p = g.attributes.position, n = g.attributes.normal, v = V(), fixed = typeof col === 'function' ? null : C(col);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); const c = fixed || col(v);
      P.push(v.x, v.y, v.z); N.push(n.getX(i), n.getY(i), n.getZ(i)); K.push(c.r, c.g, c.b);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(K, 3));
  return g;
};
const ball = (a = 18, b = 12) => new T.SphereGeometry(1, a, b);
const limb = (pts, rs, col) => [...pts.map((p, i) => [ball(10, 7), col, M4(...p, rs[i] * 1.03)]), ...pts.slice(1).map((b, i) => {
  const A = V(...pts[i]), B = V(...b), d = B.clone().sub(A), g = new T.CylinderGeometry(rs[i + 1], rs[i], d.length() * 1.04, 7);
  const m = new T.Matrix4().compose(A.clone().add(B).multiplyScalar(.5), new T.Quaternion().setFromUnitVectors(UP, d.clone().normalize()), V(1, 1, 1));
  return [g, col, m];
})];
const std = o => new T.MeshStandardMaterial({ vertexColors: true, roughness: .8, ...o });

/* ---------- realistic surfaces ---------- */
const TX = window.ANT_TEX, tex = {}, load = { left: [], lost: [], busy: 0, got: 0, all: 0, first: new Set(window.ANT_FIRST), ready: null, fail: null, show: null };
for (const k in TX) if (!k.endsWith('mean')) { // until its picture arrives, a surface is one flat colour: the average of the picture
  const c = document.createElement('canvas'), x = c.getContext('2d'), m = TX[k.slice(0, -2) + '_mean']; c.width = c.height = 1;
  x.fillStyle = k.endsWith('_n') ? '#8080ff' : m ? `rgb(${m.map(v => Math.round(255 * v ** (1 / 2.2)))})` : k === 'sky_c' ? '#a9bfcc' : '#000'; x.fillRect(0, 0, 1, 1);
  const t = tex[k] = new T.Texture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; load.left.push(k); load.all += TX[k][1];
}
const fetchTex = async k => {
  for (let n = 0; ; n++) try {
    const i = !n && window.ANT_IMG[k] || new Image(); if (!i.src) i.src = TX[k][0]; await i.decode(); tex[k].image = i; tex[k].needsUpdate = true; return;
  } catch (e) { if (n === 3) throw e; await new Promise(ok => setTimeout(ok, 700 * 2 ** n)); }
};
const pump = () => { // the first room on its own, then the rest, a few at a time
  while (load.left.length && load.busy < 6 && (!load.first.size || load.first.has(load.left[0]))) {
    const k = load.left.shift(); load.busy++;
    fetchTex(k).then(() => { load.got += TX[k][1]; if (k === 'frost_c') $('frost').style.backgroundImage = `url(${TX.frost_c[0]})`; if (load.first.delete(k) && !load.first.size) load.ready(); }, () => { load.lost.push(k); if (load.first.has(k)) load.fail(); })
      .then(() => { load.busy--; load.show(); pump(); });
  }
};
// the garden seen from the title comes next; a chapter moves what it needs to the front
const NEEDS = { 1: ['cookie'], 4: ['water', 'fur'], 5: ['fur'], 6: ['wing'], 8: ['water', 'wet', 'splash'], 9: ['scales', 'tongue', 'eye'], 10: ['slug', 'slime', 'wet'], 11: ['snow', 'frost', 'flakes'], 13: ['steel', 'fang', 'locust', 'lwing'] };
const hurry = names => { const w = k => load.first.has(k) ? 0 : names.includes(k.slice(0, -2)) ? 1 : 2; load.left.push(...load.lost.splice(0)); load.left.sort((a, b) => w(a) - w(b)); };
hurry(['cookie', 'dust', 'grass', 'mud', 'leaf', 'rock', 'dead', 'berry']);
const patch = (m, key, uni, vert, head, colour, norm, vhead = '', rough = '') => {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, g) => {
    prev.call(m, s, g); Object.assign(s.uniforms, uni);
    s.vertexShader = 'varying vec3 vP,vNo;\n' + vhead + s.vertexShader.replace('#include <project_vertex>', vert + '\n#include <project_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP,vNo;\n' + head).replace('#include <color_fragment>', '#include <color_fragment>\n' + colour).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + norm).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough);
  };
  m.customProgramCacheKey = () => key; return m;
};
// dark cracks are rougher and pale high spots smoother, read from the brightness of the photo
const ROUGH = 'roughnessFactor=clamp(roughnessFactor*clamp(1.35-.35*dot(ph,vec3(.3333)),.6,1.35),.04,1.);';
// light that soaks in and comes out of the far side: thin leaves and petals, soft pale bodies
const glow = (m, k, tint) => {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey() + ['glow', k, tint].join();
  m.onBeforeCompile = (s, g) => {
    prev.call(m, s, g);
    s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
    void RE_Direct_Glow(const in IncidentLight l,const in GeometricContext g,const in PhysicalMaterial m,inout ReflectedLight r){RE_Direct_Physical(l,g,m,r);
      float d=dot(g.normal,l.direction),wrap=max(0.,(d+.5)/1.5)-max(0.,d),thru=pow(saturate(dot(g.viewDir,-normalize(l.direction+g.normal*.3))),3.);
      r.directDiffuse+=l.color*m.diffuseColor*vec3(${tint.map(x => x.toFixed(2)).join()})*(max(0.,-d)*.5+wrap*.5+thru)*${k.toFixed(2)};}
    #undef RE_Direct
    #define RE_Direct RE_Direct_Glow`);
  };
  m.customProgramCacheKey = () => key; return m;
};
// a photo projected from three sides, so steep walls do not smear; tinted by the vertex colours
const photo = (m, name, size, bump = 1) => patch(m, 'photo' + name + size + bump, { tC: { value: tex[name + '_c'] }, tN: { value: tex[name + '_n'] }, tM: { value: V(...TX[name + '_mean']) } },
  'vP=(modelMatrix*vec4(transformed,1.)).xyz;vNo=objectNormal;', `uniform sampler2D tC,tN;uniform vec3 tM;
  vec3 tri(vec3 p,vec3 w){return pow(texture2D(tC,p.zy).rgb*w.x+texture2D(tC,p.xz).rgb*w.y+texture2D(tC,p.xy).rgb*w.z,vec3(2.2));}`,
  `vec3 pw=pow(abs(normalize(vNo)),vec3(4.));pw/=pw.x+pw.y+pw.z;vec3 pp=vP/${size.toFixed(2)};
  vec3 ph=tri(pp,pw)/tM,far=tri(pp*.21+.37,pw)/tM;diffuseColor.rgb*=min(ph*mix(vec3(1.),far,.55),vec3(3.2));`,
  `{vec3 n=normalize(vNo)*faceDirection;vec3 a=texture2D(tN,pp.zy).xyz*2.-1.,b=texture2D(tN,pp.xz).xyz*2.-1.,c=texture2D(tN,pp.xy).xyz*2.-1.;float k=${bump.toFixed(2)};
  vec3 q=pp*.21+.37;a.xy+=(texture2D(tN,q.zy).xy*2.-1.)*.6;b.xy+=(texture2D(tN,q.xz).xy*2.-1.)*.6;c.xy+=(texture2D(tN,q.xy).xy*2.-1.)*.6; // the same bumps again, larger, so they do not visibly repeat
  a=vec3(a.xy*k+n.zy,abs(a.z)*n.x);b=vec3(b.xy*k+n.xz,abs(b.z)*n.y);c=vec3(c.xy*k+n.xy,abs(c.z)*n.z);
  normal=normalize((viewMatrix*vec4(normalize(a.zyx*pw.x+b.xzy*pw.y+c*pw.z),0.)).xyz);}`, '', ROUGH);
// the same, but fixed to the object itself, so it moves with an ant or a leaf; f is repeats per unit along x, y, z
const skinOf = (m, name, f, bump = 1, { flat = false, mix = 1, off = false, extra = '' } = {}) => patch(m, ['skin', name, f, bump, flat, mix, off, extra].join(), { tC: { value: tex[name + '_c'] }, tN: { value: tex[name + '_n'] }, tM: { value: V(...TX[name + '_mean']) } },
  `vP=position;vNo=objectNormal;vOff=vec3(0.);mat3 im=mat3(1.);
  #ifdef USE_INSTANCING
  im=mat3(instanceMatrix);${off ? 'vOff=fract(instanceMatrix[3].xyz*.731);' : ''}
  #endif
  oX=normalize(normalMatrix*(im*vec3(1.,0.,0.)));oY=normalize(normalMatrix*(im*vec3(0.,1.,0.)));oZ=normalize(normalMatrix*(im*vec3(0.,0.,1.)));`,
  `varying vec3 oX,oY,oZ,vOff;uniform sampler2D tC,tN;uniform vec3 tM;` + NOISE,
  `vec3 pw=${flat ? 'vec3(0.,0.,1.)' : 'pow(abs(normalize(vNo)),vec3(4.));pw/=pw.x+pw.y+pw.z'};vec3 pp=vP*vec3(${f.map(x => x.toFixed(2)).join()})+vOff+.5;
  vec3 ph=pow(texture2D(tC,pp.zy).rgb*pw.x+texture2D(tC,pp.xz).rgb*pw.y+texture2D(tC,pp.xy).rgb*pw.z,vec3(2.2))/tM;diffuseColor.rgb*=mix(vec3(1.),min(ph,vec3(3.)),${mix.toFixed(2)});${extra}`,
  `{vec3 n=normalize(vNo)*faceDirection;vec3 a=texture2D(tN,pp.zy).xyz*2.-1.,b=texture2D(tN,pp.xz).xyz*2.-1.,c=texture2D(tN,pp.xy).xyz*2.-1.;float k=${bump.toFixed(2)};
  a=vec3(a.xy*k+n.zy,abs(a.z)*n.x);b=vec3(b.xy*k+n.xz,abs(b.z)*n.y);c=vec3(c.xy*k+n.xy,abs(c.z)*n.z);vec3 q=normalize(a.zyx*pw.x+b.xzy*pw.y+c*pw.z);normal=normalize(oX*q.x+oY*q.y+oZ*q.z);}`,
  'varying vec3 oX,oY,oZ,vOff;\n', ROUGH);
// living surfaces: fine pores, blotches and streaks in the object's own space
const NOISE = `float hs(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
  float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hs(i),hs(i+vec3(1,0,0)),f.x),mix(hs(i+vec3(0,1,0)),hs(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs(i+vec3(0,0,1)),hs(i+vec3(1,0,1)),f.x),mix(hs(i+vec3(0,1,1)),hs(i+vec3(1,1,1)),f.x),f.y),f.z);}
  float hh(vec3 p){return vn(p)*.65+vn(p*2.7+4.)*.35;}
  vec3 dent(vec3 sp,vec3 n,vec2 dh,float fd){vec3 sx=dFdx(sp),sy=dFdy(sp),r1=cross(sy,n),r2=cross(n,sx);float d=dot(sx,r1)*fd;return normalize(abs(d)*n-sign(d)*(dh.x*r1+dh.y*r2));}`;
const alive = (m, { f = [20, 20, 20], b = .02, mott = .3, blot = 2.5, off = false, extra = '' } = {}) => patch(m, ['alive', f, b, mott, blot, off, extra].join(), {},
  `vP=position;vNo=objectNormal;${off ? '\n#ifdef USE_INSTANCING\nvP+=fract(instanceMatrix[3].xyz*.731)*40.;\n#endif' : ''}`, NOISE,
  `vec3 op=vP*vec3(${f.map(x => x.toFixed(2)).join()});float ofar=smoothstep(45.,6.,length(vViewPosition));float oh=hh(op);
  diffuseColor.rgb*=1.+${mott.toFixed(2)}*((hh(vP*${blot.toFixed(2)}+7.)-.5)*1.8+(oh-.5)*ofar*1.2);${extra}`,
  `normal=dent(-vViewPosition,normal,vec2(hh(op+dFdx(op))-oh,hh(op+dFdy(op))-oh)*${b.toFixed(4)}*ofar,faceDirection);`, '', 'roughnessFactor=clamp(roughnessFactor*(1.+.6*(.5-oh)*ofar),.04,1.);');
const hairs = (n, place, len, col, thick = .012) => Array.from({ length: n }, (_, i) => { const [p, d] = place(i), g = new T.ConeGeometry(thick, len * (.6 + R() * .7), 3, 1); g.translate(0, len * .4, 0); return [g, col, new T.Matrix4().compose(p, new T.Quaternion().setFromUnitVectors(UP, d.normalize()), V(1, 1, 1))]; });
const onBall = (c, r, back = .5) => () => { const a = R() * 6.283, y = R() * 1.5 - .5, k = Math.sqrt(max(0, 1 - y * y)), n = V(cos(a) * k, y, sin(a) * k); return [V(c[0] + n.x * r[0], c[1] + n.y * r[1], c[2] + n.z * r[2]), V(n.x, n.y, n.z - back)]; };
const mesh = (g, m, parent, cast = true) => { const o = new T.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; parent.add(o); return o; };

/* ---------- garden shape ---------- */
const stones = [
  { x: -20, z: -24, r: 10, h: 5.2 }, { x: 24, z: -14, r: 6, h: 3 }, { x: 46, z: -30, r: 12, h: 6 }, { x: -38, z: 22, r: 8, h: 4 },
  { x: -8, z: 44, r: 7, h: 3.4 }, { x: 62, z: 48, r: 11, h: 6 }, { x: -70, z: -8, r: 10, h: 5 }, { x: 12, z: -76, r: 9, h: 4 }, { x: -44, z: 70, r: 12, h: 6 }];
const LAUNCH = stones[0], PLANT = { x: 36, z: 34 }, LAIR = { x: 12, z: 45 };   // LAIR: the lizard's sunny clearing
const ground = (x, z) => {
  const d = hypot(x, z), s = smooth(7, 34, d);
  return ((fbm(x * .03 + 3, z * .03) - .5) * 9 + (fbm(x * .16, z * .16) - .5) * 1.3) * s + 2.3 * exp(-(((d - 6) / 3) ** 2)) - 1.2 * exp(-((d / 2.4) ** 2));
};
let rise = null;                                            // extra hills, only there during a colony war
const topY = (x, z) => {
  let y = ground(x, z); if (rise) y += rise(x, z);
  for (const s of stones) { const u = hypot(x - s.x, z - s.z) / s.r; if (u < 1) y += s.h * (1 - u ** 2.6) * (.9 + .2 * noise(x * .3, z * .3)); }
  return y;
};

/* ---------- nest shape: rooms and tunnels carved from solid earth ---------- */
const ROOM = { ent: [0, 0, 4.2], pantry: [-21, 13, 8], nursery: [22, 23, 10], queen: [0, 53, 11], cocoon: [-23, 40, 8], fresh: [32, 55, 8] };
const NODE = { ent: [0, 0], a: [1, 13], b: [-1, 22], c: [0, 34], p1: [-9, 9], n1: [9, 27], k1: [-11, 34], q1: [14, 54], pantry: [-21, 13], nursery: [22, 23], queen: [0, 47], cocoon: [-23, 40], fresh: [32, 55] };
const EDGE = [['ent', 'a'], ['a', 'b'], ['b', 'c'], ['a', 'p1'], ['p1', 'pantry'], ['b', 'n1'], ['n1', 'nursery'], ['c', 'k1'], ['k1', 'cocoon'], ['c', 'queen'], ['queen', 'q1'], ['q1', 'fresh']];
let dug = 0;                                                // 0..1: how much of the new room exists
const digEnd = () => ({ x: lerp(11, ROOM.fresh[0], dug), z: lerp(54, ROOM.fresh[1], dug) });
const seg = (x, z, a, b, c, d) => { const dx = c - a, dz = d - b, t = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1), 0, 1); return hypot(x - a - dx * t, z - b - dz * t); };
const nestD = (x, z) => {                                   // below 0 is open space
  let d = 99;
  for (const k in ROOM) if (k !== 'fresh') { const r = ROOM[k]; d = min(d, hypot(x - r[0], z - r[1]) - r[2]); }
  for (let i = 0; i < EDGE.length - 2; i++) { const p = NODE[EDGE[i][0]], q = NODE[EDGE[i][1]]; d = min(d, seg(x, z, p[0], p[1], q[0], q[1]) - 2.7); }
  const e = digEnd();
  d = min(d, seg(x, z, 8, 54, e.x, e.z) - 2.7, hypot(x - e.x, z - e.z) - lerp(2.7, ROOM.fresh[2], smooth(.45, 1, dug)));
  return d + (noise(x * .45, z * .45) - .5) * 1.5;
};
const nestY = (x, z) => { const d = nestD(x, z); return (fbm(x * .3, z * .3) - .5) * .7 + smooth(-.2, 2.4, d) * (4.2 + noise(x * .7, z * .7) * 1.1); };

/* ---------- build the garden ---------- */
const roofY = (x, z) => 3.3 + smooth(0, 7, -nestD(x, z)) * 3.6 + (fbm(x * .4 + 7, z * .4) - .5) * 1.4 + 24 * (1 - smooth(1.6, 3.2, hypot(x, z)));
const uT = { value: 0 }, uF = { value: 1 }, uS = { value: V(0, 1, 0) };
const blockers = new Map(), cell = (x, z) => floor(x / 8) * 1000 + floor(z / 8);
let blocked = 0;
let owner;                                                  // set while planting something that may have to be cleared away again
const block = (x, z, r, o = owner) => { blocked++; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const k = cell(x + i * 8, z + j * 8); if (!blockers.has(k)) blockers.set(k, []); blockers.get(k).push({ x, z, r, o }); } };
const crowd = (x, z, r) => (blockers.get(cell(x, z)) || []).some(b => hypot(b.x - x, b.z - z) < r + b.r + 1.9);
const field = (x0, z0, w, d, n, m, fy, col, mat, parent, later) => {
  const g = new T.PlaneGeometry(w, d, n, m); g.rotateX(-PI / 2); g.translate(x0 + w / 2, 0, z0 + d / 2);
  g.setAttribute('color', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
  const uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 13, p.getZ(i) / 13);
  const o = mesh(g, mat, parent, false);
  o.steps = function* () {
    const k = g.attributes.color;
    for (let i = 0; i < p.count; i++) { if (i % 400 === 399) yield; const x = p.getX(i), z = p.getZ(i), y = fy(x, z), c = col(x, y, z); p.setY(i, y); k.setXYZ(i, c.r, c.g, c.b); }
    p.needsUpdate = k.needsUpdate = true; g.computeVertexNormals(); o.at = dug;
  };
  o.shape = () => { for (const _ of o.steps()); };
  if (!later) o.shape(); return o;
};
const tmpC = new T.Color();
const soilA = C('#7b6147'), soilB = C('#473526'), moss = C('#59602f'), moundC = C('#a98a63');
const stoneShade = (x, z) => { let k = 1; for (const s of stones) k = min(k, .45 + .55 * smooth(s.r * .97, s.r + 3.5, hypot(x - s.x, z - s.z))); return k; };   // soil is darker where it meets a stone
const soilCol = (x, y, z) => {
  const d = hypot(x, z);
  return tmpC.copy(soilB).lerp(soilA, fbm(x * .2, z * .2) * 1.3).lerp(moss, smooth(.5, .68, fbm(x * .05 + 20, z * .05)) * .75).lerp(moundC, (1 - smooth(6, 13, d)) * .85).multiplyScalar((.45 + .55 * smooth(1, 4, d)) * stoneShade(x, z));
};
const garden = field(-140, -140, 280, 280, 230, 230, ground, soilCol, photo(std({ roughness: .96 }), 'mud', 11, 1.3), top3);

const rockM = photo(std({ roughness: .82, side: T.DoubleSide }), 'rock', 13, 1.4);
const rock = (s, parent) => {
  const g = new T.BufferGeometry(), pos = [], idx = [], A = 40, B = 12, col = [];
  for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
    const u = j / B * 1.07, a = i / A * PI * 2, x = s.x + cos(a) * u * s.r, z = s.z + sin(a) * u * s.r;
    pos.push(x, u < 1 ? topY(x, z) : ground(x, z) - .8, z);
    const c = C('#9a948b').lerp(C('#5f5a54'), fbm(x * .5, z * .5)).lerp(moss, smooth(.55, .7, noise(x * .3, z * .3)) * .5).multiplyScalar(1 - .5 * smooth(.8, 1, u)); col.push(c.r, c.g, c.b);
    if (j < B && i < A) { const k = j * (A + 1) + i; idx.push(k, k + 1, k + A + 1, k + 1, k + A + 2, k + A + 1); }
  }
  g.setIndex(idx); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  mesh(g, rockM, parent);
};
for (const s of stones) rock(s, top3);
const hole = mesh(new T.CircleGeometry(2, 28), new T.MeshBasicMaterial({ color: C('#0c0401') }), top3, false); hole.rotation.x = -PI / 2; hole.position.y = topY(0, 0) + .5;

/* food lying in the garden */
const sources = [
  { kind: 'berry', name: 'strawberry', x: -46, z: -44, r: 6, amt: 30, col: C('#e8283a') },
  { kind: 'cookie', name: 'cookie crumb', x: 45, z: 5, r: 6, amt: 30, col: C('#e0a050') },
  { kind: 'seed', name: 'sunflower seed', x: -14, z: 70, r: 4, amt: 24, col: C('#f3e3b4') }];
const clear = (x, z, pad = 0) => hypot(x, z) > 15 + pad && stones.every(s => hypot(x - s.x, z - s.z) > s.r + 1 + pad) && sources.every(s => hypot(x - s.x, z - s.z) > s.r + 4 + pad) && hypot(x - PLANT.x, z - PLANT.z) > 8 + pad && hypot(x - LAIR.x, z - LAIR.z) > 13 + pad;
const instanced = (g, m, n, parent, cast = true) => { const o = new T.InstancedMesh(g, m, n); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; parent.add(o); return o; };

const KIT = [];                                             // what grows here, so a colony war can plant more of it further out
const blades = [];                                          // where each blade stands, so a hive can clear its yard
{ // grass
  const g = new T.PlaneGeometry(1, 1, 2, 9), p = g.attributes.position, col = [], n = [];
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + .5, side = p.getX(i) * 2, w = (1 - t ** 2.2) * .5 + .015;
    p.setXYZ(i, side * w, t, t * t * .28 + abs(side) * .12 * (1 - t));
    const c = C('#3a5a1c').lerp(C('#86a83a'), t ** .8).multiplyScalar((side ? 1 : .8) * (.5 + .5 * smooth(0, .22, t))); col.push(c.r, c.g, c.b); n.push(side * .5, .5, .8);
  }
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
  const m = std({ side: T.DoubleSide, roughness: .78, envMapIntensity: .3 });
  m.onBeforeCompile = s => {
    s.uniforms.uT = uT; s.uniforms.uF = uF; s.uniforms.uS = uS;
    s.vertexShader = `uniform float uT;
      float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
      ` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float sw=position.y*position.y; vec2 gp=instanceMatrix[3].xz; float ph=gp.x*.13+gp.y*.09;
      float gust=.4+1.6*n2(gp*.04-vec2(uT*.35,uT*.12));                // gusts: noise drifting across the garden
      transformed.z+=sin(uT*1.1+ph)*.05*sw*gust; transformed.x+=cos(uT*.8+ph)*.25*sw*gust;`);
    s.fragmentShader = 'uniform float uF;uniform vec3 uS;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `totalEmissiveRadiance+=vColor*vec3(1.15,1.1,.45)*(.07+.5*pow(max(dot(normalize(-vViewPosition),(viewMatrix*vec4(uS,0.)).xyz),0.),3.));`).replace('#include <clipping_planes_fragment>', `
      float nd=length(vViewPosition); float dz=fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.0671,.00584))));
      if(smoothstep(mix(.3,6.,uF),mix(1.2,13.,uF),nd)<dz) discard;`);
  };
  skinOf(m, 'grass', [.85, 9, 1], .8, { flat: true, extra: `
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.35,smoothstep(.03,0.,abs(vP.x))*.5);
    float dry=smoothstep(.78,1.04,vP.y+hh(vP*9.)*.25)+smoothstep(.76,.84,hh(vP*vec3(9.,14.,9.)+3.))*.6;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.3,.2,.08)*ph,clamp(dry,0.,.8));` });

  const N = 1900, o = instanced(g, m, N, top3), c = new T.Color(); let k = 0; KIT.push({ g, m, o });
  while (k < N) {
    const big = k < 950, a = R() * PI * 2, d = big ? (R() < .3 ? 92 + R() * 34 : 16 + R() * 90) : 13 + R() * 85, x = cos(a) * d, z = sin(a) * d;
    if (d < 100 && (!clear(x, z) || (big && fbm(x * .06 + 40, z * .06) < .46))) { if (R() < .97) continue; if (!clear(x, z)) continue; }
    if (big && d < 90 && crowd(x, z, 1)) continue;
    const h = big ? 13 + R() * 22 : 1.5 + R() * 4, w = big ? 1 + R() * 1.1 : .35 + R() * .4;
    o.setMatrixAt(k, M4(x, ground(x, z) - .3, z, w, h, h * .8, 0, R() * 7, (R() - .5) * .3));
    o.setColorAt(k, c.setHSL(.18 + R() * .09, .42, .55 + R() * .35)); const bl = big ? {} : 0; if (big) block(x, z, w * .4 + .35, bl); blades.push({ x, z, k, bl, im: o }); k++;
  }
}
const scatter = (g, m, n, f, cast) => { const o = instanced(g, m, n, top3, cast); KIT.push({ g, m, f, o }); let k = 0, t = 0; while (k < n && t++ < n * 40) { const a = R() * 7, d = 12 + Math.sqrt(R()) * 95, x = cos(a) * d, z = sin(a) * d; if (clear(x, z, 1) && !crowd(x, z, 1)) { const n0 = blocked; o.setMatrixAt(k, f(x, z)); if (n0 === blocked) blades.push({ x, z, k, im: o }); k++; } } o.count = k; return o; };
{ // pebbles, clover, mushrooms, daisies
  const peb = merge([[new T.IcosahedronGeometry(1, 1), v => C('#a39684').lerp(C('#5d5248'), v.y * .4 + .4)]]);
  scatter(peb, skinOf(std({ roughness: .85 }), 'rock', [.28, .28, .28], 1, { off: true }), 420, (x, z) => { const s = .15 + R() * R() * 1.1; return M4(x, ground(x, z) + s * .15, z, s * 1.3, s * .7, s, 0, R() * 7); });
  const leafC = v => C('#476b2b').lerp(C('#a9bd86'), smooth(.45, .6, hypot(v.x, v.z)) * (1 - smooth(.62, .8, hypot(v.x, v.z))) * .7), cl = [];
  for (let i = 0; i < 3; i++) { const g = new T.SphereGeometry(.62, 14, 6, 0, 7, 0, 1.1); cl.push([g, leafC, M4(0, 0, 0, 1, .32, 1, 0, 0, 0).premultiply(M4(sin(i * 2.1) * .55, .82, cos(i * 2.1) * .55))]); }
  const clover = merge([...cl, ...limb([[0, 0, 0], [.05, .5, .03], [0, .98, 0]], [.05, .04, .035], '#6aa23c')]);
  scatter(clover, glow(skinOf(std({ side: T.DoubleSide, roughness: .7, envMapIntensity: .35 }), 'leaf', [.8, .8, .8], 1.1), .6, [1.1, 1.2, .5]), 130, (x, z) => { const s = 3 + R() * 5; block(x, z, .5); return M4(x, ground(x, z) - .2, z, s * .8, s, s * .8, (R() - .5) * .3, R() * 7, (R() - .5) * .3); });
  const cap = new T.SphereGeometry(1, 24, 10, 0, 7, 0, PI / 2);
  const shroom = merge([[cap, v => fbm(v.x * 5 + 9, v.z * 5) > .6 ? C('#e6d9c0') : C('#a8331b'), M4(0, 1, 0, 1, .75, 1)], [new T.CylinderGeometry(.98, .3, .16, 24), '#f7dfc0', M4(0, .97, 0)], [new T.CylinderGeometry(.2, .32, 1.05, 12), '#fbecd3', M4(0, .5, 0)]]);
  scatter(shroom, alive(std({ roughness: .42 }), { f: [26, 9, 26], b: .03, mott: .5, blot: 4 }), 13, (x, z) => { const s = 3 + R() * 5; block(x, z, s * .34); return M4(x, ground(x, z) - .3, z, s, s * 1.2, s, 0, R() * 7, (R() - .5) * .2); });
  const pet = []; for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; pet.push([ball(8, 6), '#ffffff', M4(0, 0, 0, .12, .025, .36, .2).premultiply(M4(sin(a) * .5, 1, cos(a) * .5, 1, 1, 1, 0, a))]); }
  const daisy = merge([...pet, [ball(14, 8), '#ffc21a', M4(0, 1.01, 0, .24, .1, .24)], ...limb([[0, 0, 0], [.02, .5, .01], [0, 1, 0]], [.022, .018, .016], '#5c9434')]);
  scatter(daisy, glow(alive(std({ side: T.DoubleSide, roughness: .55 }), { f: [40, 40, 40], b: .008, mott: .25, blot: 6 }), .45, [1, .95, .8]), 22, (x, z) => { const s = 9 + R() * 5, h = 20 + R() * 14; block(x, z, .6); return M4(x, ground(x, z), z, s, h, s, (R() - .5) * .16, R() * 7, (R() - .5) * .16); });
  // brown fallen leaves, arched like tents
  const lf = new T.PlaneGeometry(1, 1, 12, 16), lp = lf.attributes.position;
  for (let i = 0; i < lp.count; i++) { const x = lp.getX(i) * 2, y = lp.getY(i) + .5; lp.setXYZ(i, x * sin(PI * y ** .8) * .32, .22 * (1 - x * x * .9) * sin(PI * y) + .02 + .02 * sin(x * 20), y - .5); }
  lf.computeVertexNormals();
  scatter(merge([[lf, v => C('#8f5f35')]]), skinOf(std({ side: T.DoubleSide, roughness: .7 }), 'dead', [1, 1, .95], 1.3), 9, (x, z) => M4(x, ground(x, z) + .2, z, 17, 16, 20, 0, R() * 7));
}
{ // food models
  const berry = [], prof = []; for (let i = 0; i <= 14; i++) { const t = i / 14; prof.push(new T.Vector2(sin(PI * t ** .62) * (.95 - t * .25) + .001, 1.15 - t * 2.3)); }
  berry.push([new T.LatheGeometry(prof.reverse(), 28), v => C('#b01522').lerp(C('#e0a58c'), smooth(.6, 1.2, v.y))]);
  for (let i = 0; i < 70; i++) { const t = .12 + (i / 70) * .78, a = i * 2.4, r = sin(PI * t ** .62) * (.95 - t * .25); berry.push([ball(6, 4), '#c9a04a', M4(cos(a) * r, 1.15 - t * 2.3, sin(a) * r, .035, .06, .035)]); }
  for (let i = 0; i < 7; i++) { const a = i / 7 * PI * 2; berry.push([new T.ConeGeometry(.2, .85, 5), '#4c9a2c', M4(cos(a) * .4, 1.2, sin(a) * .4, 1, 1, .3, 0, 0, -1.25).premultiply(M4())]); }
  const cookie = [[new T.CylinderGeometry(1, 1.08, .42, 22, 1, false, .5, 5), v => C('#c98a3e').lerp(C('#8a5320'), fbm(v.x * 6 + 9, v.z * 6)), M4()]];
  for (let i = 0; i < 9; i++) { const a = 2.2 + R() * 4, d = .2 + R() * .6; cookie.push([new T.IcosahedronGeometry(.16, 0), '#3a1a0c', M4(cos(a) * d, .22, sin(a) * d, 1, .7, 1, R(), R())]); }
  const seedG = [[ball(20, 14), v => C(floor((v.x + 2) * 9) % 2 ? '#f4e6c0' : '#2c2622'), M4(0, 0, 0, .62, .38, 1.1)]];
  const models = { berry: [berry, [1.1, .3, .9]], cookie: [cookie, [.25, 0, .1]], seed: [seedG, [.1, .4, .1]] };
  for (const s of sources) { const [g, rot] = models[s.kind]; s.max = s.amt; s.mesh = mesh(merge(g), (s.kind === 'seed' ? alive(std({ roughness: .7 }), { f: [30, 30, 4], b: .03, mott: .45, blot: 4 }) : s.kind === 'berry' ? skinOf(std({ roughness: .27, side: T.DoubleSide }), 'berry', [.75, .75, .75], .8, { mix: .8 }) : skinOf(std({ roughness: .9, side: T.DoubleSide }), 'cookie', [.7, .7, .7], 1.5)), top3); s.mesh.rotation.set(...rot); }
}
const placeSource = s => { const k = s.r * (.45 + .55 * s.amt / s.max); s.mesh.visible = s.amt > 0; s.mesh.scale.setScalar(k); s.mesh.position.set(s.x, ground(s.x, s.z) + k * (s.kind === 'berry' ? .62 : .3), s.z); };
sources.forEach(placeSource);

/* the aphids' plant */
{
  const y = ground(PLANT.x, PLANT.z), g = [...limb([[0, -1, 0], [.4, 8, .3], [-.3, 18, .2], [.6, 32, -.4]], [1.3, 1, .8, .4], '#6f9f3c')];
  for (let i = 0; i < 11; i++) { const h = 3.5 + i * 2.5, a = i * 2.4, s = 1 - i * .04; g.push([ball(16, 8), v => C('#42672b').lerp(C('#93ab62'), smooth(.12, 0, abs(v.x * cos(a) - v.z * sin(a)))), M4(0, 0, 4.4 * s, 2.1 * s, .14, 4 * s).premultiply(M4(0, h, 0, 1, 1, 1, i < 3 ? .1 : -.25, a))]); }
  mesh(merge(g), glow(skinOf(std({ roughness: .7, envMapIntensity: .35, side: T.DoubleSide }), 'leaf', [.16, .16, .16], 1.1), .6, [1.1, 1.2, .5]), top3).position.set(PLANT.x, y, PLANT.z); block(PLANT.x, PLANT.z, 1.7);
}
const aphids = []; for (let i = 0; i < 22; i++) { const a = R() * 7, on = i < 12; aphids.push(on ? { a, d: 1.25, h: .7 + R() * 5, s: .3 + R() * .16 } : { a, d: 2 + R() * 2.6, h: 0, s: .32 + R() * .2 }); }

/* sky */
const sky = new T.Mesh(new T.SphereGeometry(400, 24, 16), new T.ShaderMaterial({
  side: T.BackSide, depthWrite: false, uniforms: { a: { value: new T.Color() }, b: { value: new T.Color() }, s: { value: new T.Color() }, d: { value: V(0, 1, 0) }, n: { value: 0 }, m: { value: tex.sky_c }, uT },
  vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform vec3 a,b,s,d;uniform sampler2D m;uniform float uT,n;varying vec3 p;
  float star(vec3 v){vec3 q=v*70.,i=floor(q),f=fract(q)-.5;float h=fract(sin(dot(i,vec3(12.99,78.23,37.72)))*43758.5);vec2 o=vec2(fract(h*91.7),fract(h*57.3))-.5;return step(.93,h)*smoothstep(.16,.03,length(f-vec3(o*.6,0.)))*(.4+.6*fract(h*331.));}
  void main(){vec3 v=normalize(p);float k=max(dot(v,d),0.);vec3 c=mix(b,a,smoothstep(-.02,.65,v.y))+s*(pow(k,220.)*3.*(1.-n)+pow(k,7.)*.4*(1.-.8*n));if(n>.01)c+=n*(vec3(.8,.87,1.)*star(v)*smoothstep(.02,.3,v.y)*.9+s*(smoothstep(.9986,.999,k)*2.2+pow(k,300.)*.35));
  float q=pow(texture2D(m,vec2(atan(v.z,v.x)/6.28318+.5+uT*.0004,asin(clamp(v.y,-1.,1.))/3.14159+.5)).r,2.2);c=mix(c,(b*.45+(s*.5+.05)*(1.-.93*n))*(.5+.75*q),smoothstep(.16,.6,q)*smoothstep(.01,.16,v.y)*(.8-.35*n));gl_FragColor=vec4(c*1.4,1.);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
  }` }));
sky.frustumCulled = false; top3.add(sky);

/* ---------- build the nest ---------- */
const wallA = C('#a87a50'), wallB = C('#6b482c'), wallC = C('#1a0e07');
let roof, ray;
const nestM = field(-36, -9, 82, 77, 170, 160, nestY, (x, y, z) => tmpC.copy(wallA).lerp(wallB, clamp(fbm(x * .35, z * .35) * 1.2, 0, 1)).lerp(wallC, smooth(.8, 4.4, y)).multiplyScalar(1 - .35 * smooth(-.1, .7, y) * (1 - smooth(.7, 2.6, y))), photo(std({ roughness: .93 }), 'dirt', 8, 1.5), nest3);
{
  roof = field(-36, -9, 82, 77, 150, 140, roofY, (x, y, z) => tmpC.copy(wallB).lerp(wallA, fbm(x * .3 + 5, z * .3) * .7), photo(std({ roughness: .95, side: T.DoubleSide }), 'dirt', 9, 1.6), nest3);
  ray = new T.Mesh(new T.CylinderGeometry(1.8, 3.4, 26, 24, 1, true), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    uniforms: { uT, L: LIN }, extensions: { derivatives: true },
    vertexShader: 'varying float h;varying vec3 p,n,v;void main(){h=uv.y;vec4 w=modelMatrix*vec4(position,1.),q=viewMatrix*w;p=w.xyz;n=normalize(normalMatrix*normal);v=-q.xyz;gl_Position=projectionMatrix*q;}',
    fragmentShader: 'uniform float uT,L;varying float h;varying vec3 p,n,v;' + NOISE + `void main(){float e=pow(abs(dot(normalize(n),normalize(v))),1.6),f=vn(p*vec3(.8,.3,.8)+vec3(uT*.12,uT*-.22,0.))*.6+vn(p*vec3(2.1,.9,2.1)+vec3(0.,uT*-.4,uT*.2))*.4;
      vec3 c=vec3(.78,.85,.68)*(.12+.5*h)*e*(.25+1.3*f*f);gl_FragColor=vec4(mix(c,c*.6,L),1.);}` }));
  ray.position.y = 13; nest3.add(ray);
  const rt = merge(Array.from({ length: 26 }, () => {           // fine roots poking from the walls
    let x, z, d; do { x = -34 + R() * 78; z = -6 + R() * 72; d = nestD(x, z); } while (d < .9 || d > 2.4 || hypot(x - 22, z - 55) < 20);
    const a = R() * 7, l = 1 + R() * 1.6; return limb([[x, 4.6, z], [x + cos(a) * l, 5 + R(), z + sin(a) * l], [x + cos(a) * l * 2.2, 3.6, z + sin(a) * l * 2]], [.17, .11, .03], '#d8b48a');
  }).flat());
  mesh(rt, std(), nest3);
}

/* ---------- creatures: drawn as instances each frame ---------- */
const bodyGeo = (dark, gx, gz) => {
  const k = v => C(dark), band = v => C(dark).multiplyScalar(.72 + .4 * smooth(-.25, .3, sin(v.z * 9 / gz)));
  return merge([
    [ball(22, 14), band, M4(0, .62 + (gx - 1) * .1, -.38 - .62 * gz, .47 * gx, .43 * gx, .64 * gz)],
    [ball(10, 8), k, M4(0, .6, -.34, .1, .19, .09)],
    [ball(16, 10), k, M4(0, .6, .0, .2, .21, .36)], [ball(16, 10), k, M4(0, .68, .28, .23, .23, .25)],
    [ball(20, 14), k, M4(0, .7, .78, .33, .27, .36)],
    ...hairs(46, onBall([0, .62 + (gx - 1) * .1, -.38 - .62 * gz], [.47 * gx, .43 * gx, .64 * gz], .9), .13, '#c9a27c', .006), ...hairs(16, onBall([0, .7, .78], [.33, .27, .36], -.2), .1, '#c9a27c', .006), ...hairs(12, onBall([0, .68, .2], [.23, .23, .3], .2), .11, '#c9a27c', .006),
    [ball(8, 6), '#0b0605', M4(.25, .78, .86, .07, .08, .09)], [ball(8, 6), '#0b0605', M4(-.25, .78, .86, .07, .08, .09)],
    [ball(6, 4), '#ffffff', M4(.29, .84, .9, .022)], [ball(6, 4), '#ffffff', M4(-.29, .84, .9, .022)],
    ...limb([[.16, .62, 1.02], [.2, .58, 1.24], [.04, .56, 1.38]], [.07, .055, .015], '#b07040'), ...limb([[-.16, .62, 1.02], [-.2, .58, 1.24], [-.04, .56, 1.38]], [.07, .055, .015], '#b07040')]);
};
const skin = skinOf(std({ roughness: .3, side: T.DoubleSide }), 'chitin', [.9, .9, .9], .55, { mix: .8 });
// the wings of a flying ant: clear skin you can see through, brown veins, and a faint rainbow at a slant. In wing_c black is outside, dark grey is skin and white is vein
const wingGeo = () => { // the right pair, pointing back: a front wing and a smaller one behind it
  const P = [], N = [], U = [], K = [], I = [];
  for (const [len, wide, x0, y0, z0, turn] of [[3, 1, 0, 0, 0, 0], [2, .72, -.12, -.03, -.12, .2]]) {
    const o = P.length / 3, s = sin(turn), c = cos(turn);
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 4; j++) { const u = i / 10, v = j / 4, x = (v - .83) * wide, z = -u * len; P.push(x0 + x * c + z * s, y0 + .1 * sin(u * PI) * wide + .05 * sin(v * PI * 2) * u, z0 + z * c - x * s); N.push(0, 1, 0); U.push(u, v); K.push(1, 1, 1); if (i < 10 && j < 4) { const k = o + i * 5 + j; I.push(k, k + 1, k + 5, k + 1, k + 6, k + 5); } }
  }
  const g = new T.BufferGeometry(); for (const [n, a, k] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', K, 3]]) g.setAttribute(n, new T.Float32BufferAttribute(a, k)); g.setIndex(I); g.computeVertexNormals(); return g;
};
const wingMat = patch(std({ transparent: true, depthWrite: false, side: T.DoubleSide, roughness: .3, envMapIntensity: .45 }), 'antwing', { tW: { value: tex.wing_c } }, 'vP=position;vNo=normalize(normalMatrix*mat3(instanceMatrix)*objectNormal);vW=uv;', 'varying vec2 vW;uniform sampler2D tW;',
  `float wg=texture2D(tW,vW).r,vein=smoothstep(.36,.62,wg),slant=1.-abs(dot(normalize(vNo),normalize(vViewPosition)));
  vec3 bow=.5+.5*cos(6.283*(slant*1.6+vW.x*.9+vW.y*.6+vec3(0.,.33,.67)));
  diffuseColor.rgb=mix(mix(vec3(.75,.72,.62),bow,.15+.3*slant),vec3(.14,.06,.022),min(1.,vein*1.6));diffuseColor.a=smoothstep(.08,.24,wg)*mix(.12+.2*slant*slant,.82,vein);if(diffuseColor.a<.01)discard;`, '', 'varying vec2 vW;\n', 'roughnessFactor=mix(roughnessFactor,1.,vein);');
const IM = {
  worker: instanced(bodyGeo('#ffffff', 1, 1), skin, 225, scene), queen: instanced(bodyGeo('#7a3a1c', 1.25, 1.9), skin, 8, scene), alate: instanced(bodyGeo('#5a2c18', 1.05, 1.35), skin, 8, scene),
  leg: instanced(merge(limb([[0, 0, 0], [.5, .4, 0], [1.02, -.32, 0], [1.3, -.56, 0]], [.075, .06, .035, .018], '#e8e0d8')), skin, 1330, scene),
  ant: instanced(merge(limb([[0, 0, 0], [.04, .24, .36], [0, .04, .92]], [.035, .03, .036], '#e8e0d8')), skin, 450, scene),
  wing: instanced(wingGeo(), wingMat, 32, scene, false),
  blob: instanced(merge([[ball(28, 18), '#ffffff']]), glow(skinOf(std({ roughness: .32 }), 'brood', [.4, .4, .4], .5, { mix: .7 }), .35, [1.1, .72, .5]), 260, scene),
  chunk: instanced(merge([[new T.IcosahedronGeometry(1, 2).applyMatrix4(M4(0, 0, 0, 1, .9, 1)), v => new T.Color().setScalar(.7 + .5 * noise(v.x * 4 + 9, v.y * 4 + v.z * 3 + 9))]]), skinOf(std({ roughness: .92 }), 'cookie', [.42, .42, .42], 1.6), 1300, scene),
  jaw: instanced(merge(limb([[0, 0, 0], [.16, .02, .34], [.02, 0, .66]], [.11, .09, .02], '#c98a52')), skin, 340, scene),
  fang: instanced(merge(limb([[0, 0, 0], [.16, .02, .34], [.02, 0, .66]], [.12, .1, .015], '#ffffff')), skinOf(std({ roughness: .3, metalness: .55, envMapIntensity: 1.5 }), 'fang', [1.3, 1.3, 1.3], .8, { off: true }), 420, scene),
  plate: instanced(merge([[new T.SphereGeometry(1, 22, 9, 0, PI * 2, 0, 1.75), '#ffffff'], [new T.TorusGeometry(.985, .045, 6, 26), '#8d949c', M4(0, -.17, 0, 1, 1, 1, PI / 2)]]), skinOf(std({ roughness: .34, metalness: .82, envMapIntensity: 1.7, side: T.DoubleSide }), 'steel', [.55, .55, .55], 1.1, { off: true }), 1100, scene),
  bead: instanced(merge([[ball(22, 16), '#ffffff']]), skinOf(std({ transparent: true, opacity: .62, roughness: .05, envMapIntensity: 1.8 }), 'water', [.3, .3, .3], .5, { mix: .6 }), 90, scene, false),
  numb: instanced(bodyGeo('#ffffff', 1, 1), skinOf(std({ roughness: .55, side: T.DoubleSide }), 'frost', [.8, .8, .8], 1.2), 8, scene),
  mud: instanced(merge([[new T.IcosahedronGeometry(1, 2).applyMatrix4(M4(0, 0, 0, 1, .9, 1)), v => new T.Color().setScalar(.75 + .5 * noise(v.x * 3 + 9, v.y * 3 + v.z * 3 + 9))]]), skinOf(std({ roughness: .5 }), 'wet', [.35, .35, .35], 1.6, { off: true }), 260, scene),
  mark: instanced(merge([[ball(16, 10), '#ffffff']]), std({ roughness: .45 }), 1100, scene),
  larva: instanced(merge([0, 1, 2, 3, 4, 5].map(i => [ball(20, 14), '#ffffff', M4(0, .34 + (i > 3 ? (i - 3) * .14 : 0), -.75 + i * .3, .36 - abs(i - 2) * .055, .34 - abs(i - 2) * .05, .24)])), glow(skinOf(std({ roughness: .3 }), 'brood', [.8, .8, .8], .7, { mix: .8 }), .35, [1.1, .72, .5]), 110, scene)
};
for (const k in IM) { IM[k].setColorAt(0, C('#fff')); IM[k].cap = IM[k].count; IM[k].instanceMatrix.setUsage(T.DynamicDrawUsage); }
const put = (im, m, col) => { if (im.count >= im.cap) return; im.setMatrixAt(im.count, m); im.setColorAt(im.count++, col); };
const m1 = new T.Matrix4(), m2 = new T.Matrix4(), q1 = new T.Quaternion(), e1 = new T.Euler(0, 0, 0, 'YXZ'), v1 = V(), v2 = V(), v3 = V(), vS = V();
const thing = (im, x, y, z, sx, sy, sz, ry, col, rx = 0) => put(im, m1.compose(v1.set(x, y, z), q1.setFromEuler(e1.set(rx, ry, 0)), vS.set(sx, sy, sz)), col);
const yAt = (zone, x, z) => zone === 'top' ? topY(x, z) : nestY(x, z);
const COL = { food: C('#e0a050'), egg: C('#ece2cc'), soil: C('#7d5c3e'), dew: C('#ffd75a'), coc: C('#b89a6c'), larva: C('#e6d6b8'), hungry: C('#ffc9a4'), aphid: C('#8fae52'), pale: C('#f0b878'), dark: C('#3a170b'), steel: C('#8b95a1'), fang: C('#77706a'), old: C('#6a5548'), white: C('#ffffff'), autumn: C('#e8b04a'), moon: C('#5b6c96'), water: C('#b9d2da'), wet: C('#5e4531') };
const SUIT = [[1, .66, .84, .31, .37, .33, .25], [1, .66, .28, .27, .33, .34, 0], [1, .7, -.66, .47, .42, .36, .28], [2, .7, -1.0, .54, .45, .36, 0], [2, .68, -1.34, .45, .4, .36, -.32]]; // armour level, height, along the body, width, thickness, length, tilt
const drawAnt = (a, t) => {
  const s = a.size, Y = f => yAt(a.zone, a.x + f[0], a.z + f[1]), y = Y([0, 0]) + (a.lift || 0);
  if (a.fly == null) {
    const e = .8 * s; v2.set(Y([-e, 0]) - Y([e, 0]), 2 * e, Y([0, -e]) - Y([0, e])).normalize(); if (v2.y < .5) { v2.y = .5; v2.normalize(); }
    a.up.lerp(v2, .2).normalize(); a.y = a.y == null || abs(a.y - y) > 4 ? y : lerp(a.y, y, .35);
  } else { a.up.lerp(UP, .1); }
  v3.set(sin(a.h), 0, cos(a.h)); v1.crossVectors(a.up, v3).normalize(); v3.crossVectors(v1, a.up);
  const bob = abs(sin(a.ph)) * .04 * a.amp, lunge = a.bite > 0 ? sin(a.bite / .25 * PI) * .5 : 0;
  m2.makeBasis(v1, a.up, v3).scale(vS.set(s, s, s)).setPosition(a.x + v3.x * lunge, a.y + bob, a.z + v3.z * lunge);
  const die = a.die || 0, roll = die ? smooth(.2, .75, die) : 0, curl = die ? smooth(.45, 1.5, die) : 0, twitch = die && die < 3 && !calm ? sin(die * 31 + a.id) * .16 * (1 - die / 3) : 0;
  if (die) m2.multiply(new T.Matrix4().makeTranslation(0, .55 - (a.kind === 'queen' ? 0 : smooth(7.5, 9.5, die) * 1.7), 0)).multiply(new T.Matrix4().makeRotationZ(roll * a.side + twitch * .5)).multiply(new T.Matrix4().makeTranslation(0, -.55, 0));
  const base = m2.clone(), col = a.kind === 'worker' ? a.tint : COL.white, lc = a.kind === 'worker' ? a.tint : COL.dark;
  const me = a === P && fps && mode !== 'title'; if (!me) put(IM[a.kind], base, col);
  const add = (im, x, yy, z, ry, rz, rx, c, k = 1) => put(im, m1.compose(v1.set(x, yy, z), q1.setFromEuler(e1.set(rx, ry, rz)), vS.set(k, k, k)).premultiply(base), c);
  const arm = a.hive ? has(a.hive, 'Armour') : 0, big = a.hive ? has(a.hive, 'Jaws') : 0, long = a.hive && has(a.hive, 'Legs') ? 1.16 : 1;
  if (arm && !me) for (const [n, y, z, w, t, l, tilt] of SUIT) if (n <= arm) put(IM.plate, m1.compose(v1.set(0, y, z), q1.setFromEuler(e1.set(tilt, 0, 0)), vS.set(w, t, l)).premultiply(base), COL.steel); // steel plates
  if (a.paint && !me) for (let j = 0; j < 2; j++) put(IM.mark, (j ? m1.compose(v1.set(0, arm ? .95 : .86, .28), q1.identity(), arm ? vS.set(.14, .07, .16) : vS.set(.15, .09, .17)) : m1.compose(v1.set(0, arm ? 1.06 : .92, -.98), q1.identity(), arm ? vS.set(.26, .14, .34) : vS.set(.33, .19, .44))).premultiply(base), a.paint); // a dab of paint, the way people who study ants mark them
  if (big && !me) for (let j = 0; j < 2; j++) { const k = j ? -1 : 1, z = big > 1 ? 1.15 : .85, o = a.bite > 0 ? sin(a.bite / .25 * PI) * .7 : .16; put(IM.fang, m1.compose(v1.set(k * .2, .6, 1.14), q1.setFromEuler(e1.set(0, k * o, j ? PI : 0)), vS.set(z, z, z * 1.15)).premultiply(base), COL.fang); }
  if (me) for (let j = 0; j < 2; j++) { const k = j ? -1 : 1, o = a.bite > 0 ? sin(a.bite / .25 * PI) * .75 : a.carry ? .25 : .08; put(IM.jaw, m1.compose(v1.set(k * .2, .66, 1.12), q1.setFromEuler(e1.set(0, k * o, 0)), vS.set(k * .62, .62, .72)).premultiply(base), COL.white); }
  for (let i = 0; i < (me ? 1 : 3); i++) for (let j = 0; j < 2; j++) {
    const ph = a.ph + ((i + j) % 2) * PI, sw = sin(ph) * .36 * a.amp - [.65, .02, -.7][i], up = max(0, cos(ph)) * .32 * a.amp + (a.fly != null ? .25 : 0);
    add(IM.leg, j ? -.15 : .15, .55, [.3, .06, -.16][i], j ? PI - sw : sw, up - curl * (1.05 + .12 * i) + twitch, 0, lc, (i === 2 ? 1.12 : 1) * long);
  }
  for (let j = 0; j < 2; j++) add(IM.ant, j ? -.13 : .13, .82, .98, (j ? -1 : 1) * (.5 + sin(t * 5 + a.id + j * 2) * .16), 0, sin(t * 7 + a.id * 2 + j) * .14, lc);
  if (a.kind === 'alate') for (let j = 0; j < 2; j++) { const k = j ? -1 : 1, f = a.fly == null ? 0 : smooth(-.7, .1, a.fly), beat = a.fly > 0 ? sin(t * 60 + a.id) * .55 : 0; put(IM.wing, m1.compose(v1.set(k * .13, .9 + j * .03, .24), q1.setFromEuler(e1.set(lerp(.03, .16, f) + beat, k * lerp(.1, -1.3, f), 0)), vS.set(k, 1, 1)).premultiply(base), COL.white); } // folded flat over the back; they open, then beat
  if (a.carry) {
    v1.set(0, .66, 1.6).applyMatrix4(base); const c = a.ccol || COL[a.carry];
    if (a.carry === 'water') thing(IM.bead, v1.x, v1.y, v1.z, .5 * s, .46 * s, .5 * s, 0, COL.water); else if (a.carry === 'grub') thing(IM.larva, v1.x, v1.y - .3, v1.z, .95, .95, .95, a.h + PI / 2, COL.larva); else if (a.carry === 'soil' && (ch === FLOOD || ch === SLUG || ch === WINTER)) thing(IM.mud, v1.x, v1.y, v1.z, .5 * s, .44 * s, .5 * s, a.h, COL.wet); else if (a.carry === 'sister') thing(IM.numb, v1.x + cos(a.h) * .4, v1.y - .45, v1.z - sin(a.h) * .4, .8, .8, .8, a.h + PI / 2, COL.white);
    else if (a.carry === 'egg') thing(IM.blob, v1.x, v1.y, v1.z, .27 * s, .27 * s, .42 * s, a.h, c); else if (a.carry === 'dew') thing(IM.blob, v1.x, v1.y, v1.z, .4 * s, .4 * s, .4 * s, 0, c);
    else thing(IM.chunk, v1.x, v1.y, v1.z, .5 * s, .42 * s, .48 * s, a.h, c);
  }
};

/* spider and ladybirds */
const locusts = (() => { // prey for a colony at war
  const shell = v => C('#b9a052').lerp(C('#6d5a2a'), smooth(.45, .7, fbm(v.x * 1.4 + 20, v.z * 1.4 + 20))), skinL = skinOf(std({ roughness: .5 }), 'locust', [.3, .3, .3], 1.1), wingL = skinOf(std({ roughness: .55, envMapIntensity: .5 }), 'lwing', [.3, .3, .16], .8);
  const b = [[ball(22, 16), v => shell(v).multiplyScalar(.75 + .35 * smooth(-.3, .3, sin(v.z * 5))), M4(0, 2.2, -2.7, .95, 1.05, 3.7)], [ball(22, 16), shell, M4(0, 2.75, 1.4, 1.2, 1.4, 1.75)], [ball(20, 14), shell, M4(0, 2.55, 3.45, .95, 1.3, .85, .25)], [ball(12, 8), '#2a170c', M4(.76, 3.15, 3.6, .3, .46, .36)], [ball(12, 8), '#2a170c', M4(-.76, 3.15, 3.6, .3, .46, .36)]];
  for (const k of [1, -1]) {
    b.push(...limb([[k * .35, 3.6, 4], [k * .8, 4.7, 5.6], [k * 1.3, 4.9, 7]], [.09, .07, .03], '#5a4220'), ...limb([[k * .3, 1.5, 3.9], [k * .25, 1, 4.1]], [.24, .1], '#4a3318'));
    for (const z of [2.2, .5]) b.push(...limb([[k * .8, 1.9, z], [k * 2.1, 2.5, z + .5], [k * 2.6, .5, z + .9], [k * 2.9, .1, z + 1.5]], [.26, .2, .14, .07], '#8d7436'));
  }
  const body = merge(b), wing = merge([1, -1].map(k => [ball(20, 14), v => C('#c2a772').lerp(C('#7a5f36'), smooth(-3, -7, v.z) * .5), M4(k * .42, 2.95, -3, .32, .95, 4.9, 0, 0, k * .42)]));
  const hind = merge([...limb([[0, 0, 0], [.5, 1.4, -1.6], [.8, 2.9, -3.4]], [.5, .52, .2], '#a58b45'), ...limb([[.8, 2.9, -3.4], [.95, .4, -2.6], [1, -2, -1.7], [1.1, -2.15, -.8]], [.2, .15, .12, .07], '#9a4a2a'), ...hairs(26, i => { const u = R() * 1.8, a = V(.8, 2.9, -3.4), b = V(.95, .4, -2.6), c = V(1, -2, -1.7); return [u < 1 ? a.lerp(b, u) : b.lerp(c, u - 1), V(R() - .5, .1, -1)]; }, .4, '#3a2410', .03)]);
  return [0, 1].map(() => { const g = new T.Group(); mesh(body, skinL, g); mesh(wing, wingL, g); const legs = [1, -1].map(k => { const l = mesh(hind, skinL, g); l.position.set(k * .95, 2.2, -.5); l.scale.x = k; return l; }); g.visible = false; top3.add(g); return { g, legs }; });
})();
const spider = (() => {
  const g = new T.Group(), fur = v => C('#6b4a30').lerp(C('#2a1a12'), smooth(.35, .65, fbm(v.x * 2 + 30, v.z * 2 + 30)));
  const b = [[ball(24, 16), fur, M4(0, 2.6, -2.6, 1.9, 1.6, 2.4)], [ball(20, 14), fur, M4(0, 2.3, .9, 1.35, 1.05, 1.6)]];
  for (const [x, y, s] of [[.35, 2.75, .3], [-.35, 2.75, .3], [.85, 2.9, .2], [-.85, 2.9, .2]]) b.push([ball(12, 8), '#050304', M4(x, y, 2.2, s)], [ball(6, 4), '#ffffff', M4(x + .08, y + .1, 2.2 + s * .9, s * .22)]);
  b.push(...limb([[.4, 1.9, 2.2], [.5, 1.2, 2.7], [.2, .7, 2.6]], [.32, .22, .04], '#1c0f0a'), ...limb([[-.4, 1.9, 2.2], [-.5, 1.2, 2.7], [-.2, .7, 2.6]], [.32, .22, .04], '#1c0f0a'));
  b.push(...hairs(420, onBall([0, 2.6, -2.6], [1.9, 1.6, 2.4], .9), .5, '#a08468', .018), ...hairs(220, onBall([0, 2.3, .9], [1.35, 1.05, 1.6], .5), .38, '#a08468', .016));
  const fuzz = skinOf(std({ roughness: .8 }), 'fur', [.3, .3, .3], 1.4);
  mesh(merge(b), fuzz, g);
  const LP = [V(0, 0, 0), V(2.1, 2.2, 0), V(4.2, .4, 0), V(5.2, -2.2, 0)], lg = merge([...limb(LP.map(p => p.toArray()), [.32, .26, .18, .06], '#4d3a2b'), ...hairs(130, i => { const k = i % 3, a = R() * 7; return [LP[k].clone().lerp(LP[k + 1], R()), V(cos(a) * .7 + .4, sin(a) - .2, cos(a * 1.7))]; }, .55, '#a08468', .016)]), legs = [];
  for (let i = 0; i < 8; i++) { const l = mesh(lg, fuzz, g), j = i % 2, r = floor(i / 2); l.position.set(j ? -.9 : .9, 2.2, 1.5 - r * .6); l.base = -(.85 - r * .56); l.j = j; l.r = r; legs.push(l); }
  top3.add(g); return { g, legs, on: true, x: -66, z: 40, h: 0, st: 'roam', t: 0, hp: 20, ph: 0, sp: 0 };
})();
const birds = [0, 1].map(() => {
  const g = new T.Group(), b = [[new T.SphereGeometry(1, 22, 12, 0, 7, 0, PI / 2), v => { if (abs(v.x) < .05) return C('#1a0c08'); for (const [x, z] of [[.8, .4], [.9, -.6], [.4, -1.1], [.5, 1]]) if (hypot(abs(v.x) - x, v.z - z) < .34) return C('#1a0c08'); return C('#e5261a'); }, M4(0, .4, 0, 1.6, 1.5, 1.8)], [ball(14, 10), '#1a0c08', M4(0, .8, 1.7, .8, .6, .6)], [ball(6, 5), '#ffffff', M4(.5, 1.1, 1.9, .2)], [ball(6, 5), '#ffffff', M4(-.5, 1.1, 1.9, .2)]];
  for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, z = 1 - floor(i / 2); b.push(...limb([[s, .6, z], [s * 2, .6, z * 1.2], [s * 2.2, 0, z * 1.3]], [.14, .11, .06], '#1a0c08')); }
  mesh(merge(b), alive(std({ roughness: .16 }), { f: [22, 22, 22], b: .006, mott: .18, blot: 2 }), g); g.visible = false; top3.add(g); return { g, on: false, x: 0, z: 0, y: 0, h: 0, hp: 4, fly: 0 };
});

/* the lizard: scales, eyes and tongue have their own photos */
const loft = (st, col, ring = 26, sub = 5) => { // a smooth tube through [z, y, half width, half height]
  const p = [], ix = [], L = (st.length - 1) * sub, at = (i, k) => (st[clamp(i, 0, st.length - 1)])[k];
  for (let j = 0; j <= L; j++) { const i = min(floor(j / sub), st.length - 2), t = j / sub - i, q = [0, 1, 2, 3].map(k => { const a = at(i - 1, k), b = at(i, k), c = at(i + 1, k), d = at(i + 2, k); return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); });
    for (let n = 0; n < ring; n++) { const a = n / ring * PI * 2; p.push(sin(a) * max(.01, q[2]), q[1] + cos(a) * max(.01, q[3]), q[0]); if (j < L) { const m = j * ring + n, o = j * ring + (n + 1) % ring; ix.push(m, m + ring, o, o, m + ring, o + ring); } } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(st[0][0] < st[st.length - 1][0] ? ix : ix.reverse()); g.computeVertexNormals(); return [g, col];
};
const lz = (() => {
  const g = new T.Group(), head = new T.Group(), jaw = new T.Group(), tail = new T.Group(), hide = skinOf(std({ roughness: .62, envMapIntensity: .6 }), 'scales', [.2, .2, .2], 1.5), wet = skinOf(std({ roughness: .2 }), 'tongue', [.5, .5, .5], 1);
  const back = C('#8a7444'), dark = C('#3a2f1c'), belly = C('#d8cb9c'), hue = (y0, y1) => v => { const u = smooth(y0, y1, v.y), c = belly.clone().lerp(back, u), k = smooth(.5, .62, noise(v.x * .9 + 40, v.z * .55 + 9)); return c.lerp(dark, k * u * .8); };
  mesh(merge([loft([[-10.6, 3.4, 0, 0], [-10.1, 3.4, 1.1, 1], [-9, 3.55, 1.65, 1.45], [-7.5, 3.9, 2.3, 1.9], [-3, 4.1, 3.3, 2.4], [2, 4.3, 3.4, 2.5], [6, 4.7, 2.6, 2.2], [8.5, 5.1, 1.9, 1.8], [10.4, 5.4, 1.5, 1.4], [10.9, 5.4, 0, 0]], hue(2.6, 4.2))]), hide, g);
  head.position.set(0, 5.3, 8.6); g.add(head); jaw.position.set(0, -.75, .6); head.add(jaw);
  mesh(merge([loft([[-1.6, 0, 0, 0], [-1, 0, 1.6, 1.4], [1, .25, 2.05, 1.6], [2.8, .4, 2.35, 1.65], [5, .1, 1.85, 1.2], [7, -.25, 1.25, .72], [8.1, -.42, .7, .38], [8.4, -.45, 0, 0]], hue(-1.6, -.2)), ...[1, -1].flatMap(k => [[new T.TorusGeometry(.8, .2, 10, 24), '#4a3c22', M4(k * 1.98, .95, 3, 1, .86, 1, 0, k * 1.35, 0)], [ball(8, 6), '#120c06', M4(k * .55, -.1, 7.55, .13)]])]), hide, head);
  mesh(merge([loft([[-.6, 0, 0, 0], [0, -.1, 1.6, .6], [2, -.15, 1.95, .6], [4.6, -.1, 1.45, .48], [6.6, 0, .85, .3], [7.3, .05, 0, 0]], () => belly)]), hide, jaw); mesh(merge([[ball(18, 10), '#b05a62', M4(0, .28, 3, 1.5, .28, 3.4)]]), wet, jaw);
  const em = TX.eye_mean, eyeM = skinOf(std({ roughness: .08, envMapIntensity: 1.3 }), 'eye', [.5, .5, .5], .3, { flat: true }); for (const k of [1, -1]) { const e = mesh(merge([[ball(26, 18), () => new T.Color(...em)]]), eyeM, head); e.position.set(k * 1.72, .95, 3); e.rotation.y = k * 1.35; e.scale.set(.82, .74, .62); }
  const legs = [0, 1, 2, 3].map(i => {
    const k = i % 2 ? -1 : 1, f = i < 2, a = f ? [2.2, 4.3, 4.6] : [1.8, 3.8, -6], pts = f ? [[0, 0, 0], [3.3, .5, -1.3], [4.7, -2.9, .5], [5.4, -3.75, 1.2]] : [[0, 0, 0], [3.9, 1.1, 1.8], [5, -2.6, -1.1], [5.8, -3.25, -.5]], foot = pts[3], mir = p => [p[0] * k, p[1], p[2]], parts = limb(pts.map(mir), [1.25, .95, .6, .62], '#7d6a40').map(q => [q[0], hue(-3, .2), q[2]]);
    for (let j = 0; j < 5; j++) { const an = (f ? -.5 : -.7) + j * .52, L = 1.7 + sin(j / 4 * PI) * 1.1, e = [foot[0] + sin(an) * L, foot[1] - .22, foot[2] + cos(an) * L], m = [foot[0] + sin(an) * L * .5, foot[1] + .2, foot[2] + cos(an) * L * .5], c = [foot[0] + sin(an) * (L + .6), foot[1] - .3, foot[2] + cos(an) * (L + .6)]; parts.push(...limb([foot, m, e].map(mir), [.36, .27, .2], '#8a7444'), ...limb([e, c].map(mir), [.15, .02], '#1d140c')); }
    const l = mesh(merge(parts), hide, g); l.position.set(a[0] * k, a[1], a[2]); return l;
  });
  const tm = mesh(merge([loft([[.9, 3.45, 0, 0], [.5, 3.45, 1.2, 1.1], [-.6, 3.42, 1.5, 1.35], [-3, 3.1, 1.35, 1.2], [-8, 2.1, 1, .95], [-15, 1.1, .6, .58], [-22, .6, .3, .3], [-28, .35, .08, .08], [-28.4, .35, 0, 0]], v => hue(-9, 3)(v), 18, 8)]), hide, tail); top3.add(tail);
  const tp = tm.geometry.attributes.position, base = tp.array.slice();
  const tongue = mesh(merge([...limb([[0, 0, 0], [0, 0, .5], [0, 0, .8]], [.42, .34, .36], '#d0606c'), ...[1, -1].flatMap(k => limb([[k * .12, 0, .78], [k * .42, 0, .99]], [.26, .06], '#d0606c'))]), wet, top3); top3.add(g); g.visible = tail.visible = tongue.visible = false;
  return { g, head, jaw, tail, tp, base, tongue, legs, spot: LAIR, on: false, x: 0, z: 0, h: 0, st: 'rest', t: 0, yaw: 0, dip: 0, lick: 0, tgt: { x: 0, z: 0 }, feet: [], mark: -1, spray: 0, off: null, ph: 0, sp: 0, flick: 0, wait: 1, more: 0, side: 0 };
})();

/* the white slug */
const sl = (() => {
  const g = new T.Group(), st = [[-6.6, .25, 0, 0], [-6.2, .35, .35, .3], [-4.6, .75, 1, .75], [-2, 1.25, 1.55, 1.3], [1, 1.35, 1.65, 1.42], [3.6, 1.1, 1.3, 1.12], [5.2, .95, .95, .85], [6, .85, .6, .55], [6.3, .8, 0, 0]], pale = v => C('#a39b92').lerp(C('#7d6860'), smooth(1.1, .1, v.y) * .7);
  const body = mesh(merge([loft(st, pale, 32, 6)]), glow(skinOf(std({ roughness: .3, envMapIntensity: .9 }), 'slug', [.42, .42, .42], 2.2), .12, [1.1, .72, .5]), g);
  const coat = mesh(merge([loft(st.map(q => [q[0] * 1.02, q[1], q[2] && q[2] + .1, q[3] && q[3] + .1]), () => C('#e9f0ea'), 32, 6)]), skinOf(std({ transparent: true, opacity: .8, depthWrite: false, roughness: .04, envMapIntensity: 2.6 }), 'slime', [.24, .24, .24], 1.8, { extra: 'diffuseColor.a*=.16+.84*smoothstep(.8,1.7,ph.r);' }), g, false);
  const horn = mesh(merge([1, -1].flatMap(k => [...limb([[k * .35, 1.35, 5.5], [k * .62, 2.1, 6.3], [k * .75, 2.6, 7]], [.2, .13, .15], '#efe4dc'), ...limb([[k * .3, .75, 5.9], [k * .42, .6, 6.7]], [.13, .09], '#efe4dc')])), body.material, g);
  const rest = [body, coat].map(m => m.geometry.attributes.position.array.slice()); nest3.add(g); g.visible = false;
  return { g, body, coat, horn, rest, on: false, x: 32, z: 55, h: 0, st: 'calm', t: 5, hp: 90, dry: 0, puff: 0, goo: 0, burst: 0, dead: 0, ph: 0 };
})();

/* what shiny things reflect: open sky above, lamplit earth below */
const envOf = (a, b, c, spot, at) => {
  const g = new T.SphereGeometry(10, 48, 32), p = g.attributes.position, k = [], n = V(), q = V(...at).normalize();
  for (let i = 0; i < p.count; i++) { n.fromBufferAttribute(p, i).normalize(); const o = C(c).lerp(C(b), smooth(-.25, .05, n.y)).lerp(C(a), smooth(.05, .7, n.y)); o.lerp(C('#fff2da').multiplyScalar(spot), smooth(.82, .97, n.dot(q))); k.push(o.r, o.g, o.b); }
  g.setAttribute('color', new T.Float32BufferAttribute(k, 3)); const s = new T.Scene(); s.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide }))); const m = new T.PMREMGenerator(gl); return m.fromScene(s, .02).texture;
};
let envTop = envOf('#8fb4d2', '#aeb593', '#39301f', 5, [.5, .7, .5]); const envNest = envOf('#4a3524', '#2c1c10', '#1d120a', 1.6, [.2, .9, .3]);
/* scent dots, pollen */
const DOTS = 1100, dotG = new T.BufferGeometry(), dp = new Float32Array(DOTS * 3), dc = new Float32Array(DOTS * 4);
dotG.setAttribute('position', new T.BufferAttribute(dp, 3)); dotG.setAttribute('k', new T.BufferAttribute(dc, 4));
const dots = new T.Points(dotG, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { L: LIN },
  vertexShader: 'attribute vec4 k;varying vec4 c;void main(){c=k;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=min(60.,projectionMatrix[1][1]*' + '480./-p.z);gl_Position=projectionMatrix*p;}',
  fragmentShader: 'uniform float L;varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,.0,d);gl_FragColor=vec4(mix(c.rgb,pow(c.rgb,vec3(2.2))*1.2,L),(a*a*.75+smoothstep(.42,.3,d)*.6)*c.a);}' }));
dots.frustumCulled = false; scene.add(dots); let nd = 0;
const dot = (x, y, z, r, g, b, a) => { if (nd >= DOTS) return; dp[nd * 3] = x; dp[nd * 3 + 1] = y; dp[nd * 3 + 2] = z; dc.set([r, g, b, a], nd * 4); nd++; };
/* dust and splashes: soft pictures that always face you, and little lit crumbs and drops */
const GRIT = 260, grG = new T.BufferGeometry(), gp = new Float32Array(GRIT * 3), gk = new Float32Array(GRIT * 4), gs = new Float32Array(GRIT * 3); let ng = 0;
grG.setAttribute('position', new T.BufferAttribute(gp, 3)); grG.setAttribute('k', new T.BufferAttribute(gk, 4)); grG.setAttribute('s', new T.BufferAttribute(gs, 3));
const grH = { value: 700 }, grits = new T.Points(grG, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { L: LIN, H: grH, a: { value: tex.dust_c }, b: { value: tex.splash_c } },
  vertexShader: 'attribute vec4 k;attribute vec3 s;uniform float H;varying vec4 c;varying vec2 t;void main(){c=k;t=s.yz;vec4 p=modelViewMatrix*vec4(position,1.);c.a*=smoothstep(.5,2.2,-p.z);gl_PointSize=min(400.,s.x*projectionMatrix[1][1]*H*.5/-p.z);gl_Position=projectionMatrix*p;}',
  fragmentShader: 'uniform sampler2D a,b;uniform float L;varying vec4 c;varying vec2 t;void main(){vec2 u=gl_PointCoord-.5;u=mat2(cos(t.y),sin(t.y),-sin(t.y),cos(t.y))*u;u=clamp(vec2(u.x,-u.y)+.5,0.,1.);float q=dot(t.x<.5?texture2D(a,u).rgb:texture2D(b,u).rgb,vec3(.333));gl_FragColor=vec4(mix(c.rgb,pow(c.rgb,vec3(2.2))*1.2,L)*(.65+.6*q),min(1.,q*1.7)*c.a);}' }));
grits.frustumCulled = false; scene.add(grits);
const grit = (x, y, z, size, kind, turn, r, g, b, a) => { if (ng >= GRIT) return; gp.set([x, y, z], ng * 3); gk.set([r, g, b, a], ng * 4); gs.set([size, kind, turn], ng * 3); ng++; };
const bits = []; let stepT = 0;                              // k: 0 dust, 1 crumb, 2 drop, 3 splash
const bit = (k, x, y, z, vx, vy, vz, life, size) => { if (bits.length < 150) bits.push({ k, x, y, z, vx, vy, vz, t: 0, life, size, a: rr(0, 7), zone: P.zone, snow: k === 0 && P.zone === 'top' && wx.cover > .3 }); };
const burst = (kind, q) => {
  if (calm || mode === 'title') return; const x = q ? q.x : P.x + sin(P.h) * 1.9, z = q ? q.z : P.z + cos(P.h) * 1.9, y = yAt(P.zone, x, z) + .3;
  if (kind === 'dig') { for (let i = 0; i < 11; i++) bit(1, x + rr(-.3, .3), y + .3, z + rr(-.3, .3), rr(-3, 3), rr(2, 6), rr(-3, 3), rr(.7, 1.3), rr(.05, .15)); for (let i = 0; i < 4; i++) bit(0, x, y, z, rr(-1, 1), rr(.4, 1.2), rr(-1, 1), rr(.8, 1.5), rr(1.2, 2.2)); }
  else { for (let i = 0; i < 9; i++) bit(2, x, y, z, rr(-3.5, 3.5), rr(3, 7.5), rr(-3.5, 3.5), rr(.5, .9), rr(.05, .13)); bit(3, x, y + .5, z, 0, .6, 0, .38, 3); }
};
const drawBits = dt => {
  const top = P.zone === 'top'; ng = 0;
  if (!calm && mode !== 'title' && (stepT -= dt) < 0) { // feet kick up dust, or water when it is wet
    stepT = .07; const w = Math.random() < .5 ? P : workers[floor(Math.random() * workers.length)];
    if (w && w.zone === P.zone && w.amp > .35 && dist(w, P) < 28) { const x = w.x + rr(-1, 1), z = w.z + rr(-1, 1), y = yAt(w.zone, x, z) + .2; if (w === P && sodden() || top && wx.rain > .4) bit(2, x, max(y, top ? y : wx.lvl), z, rr(-1.5, 1.5), rr(1.5, 3.5), rr(-1.5, 1.5), .5, rr(.04, .08)); else bit(0, x, y, z, rr(-.5, .5), rr(.2, .7), rr(-.5, .5), rr(.7, 1.3), rr(.8, 1.5)); }
  }
  for (let i = bits.length; i--;) {
    const b = bits[i]; b.t += dt; if (b.t > b.life || b.zone !== P.zone) { bits.splice(i, 1); continue; } const u = b.t / b.life; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    if (b.k === 1 || b.k === 2) { b.vy -= 15 * dt; const g = yAt(b.zone, b.x, b.z) + b.size * .7; if (b.y < g) { b.y = g; b.vy *= -.25; b.vx *= .5; b.vz *= .5; if (b.k === 2) b.t = b.life; } const z = b.size * min(1, (1 - u) * 5); thing(b.k === 1 ? IM.chunk : IM.bead, b.x, b.y, b.z, z, z, z, b.a, b.k === 1 ? COL.soil : COL.water); }
    else if (b.k === 0) { b.vx *= 1 - dt * 1.5; b.vz *= 1 - dt * 1.5; const a = sin(PI * Math.sqrt(u)) * (top ? .3 : .22); if (b.snow) grit(b.x, b.y, b.z, b.size * (.6 + u * 1.3), 0, b.a, .92, .95, 1, a * 1.6); else if (top) grit(b.x, b.y, b.z, b.size * (.6 + u * 1.3), 0, b.a, .8, .7, .55, a); else grit(b.x, b.y, b.z, b.size * (.6 + u * 1.3), 0, b.a, .62, .43, .27, a); }
    else grit(b.x, b.y, b.z, b.size * (.55 + u * .7), 1, 0, .95, .98, 1, (1 - u) * .85);
  }
  if (!top && ray.visible) for (let i = 0; i < 34; i++) { const a = i * 2.4 + uT.value * (.05 + hash(i, 1) * .1), d = Math.sqrt(hash(i, 2)) * 2.4, y = ((hash(i, 3) * 11 - uT.value * (.12 + hash(i, 4) * .2)) % 11 + 11) % 11; grit(cos(a) * d, y + .2, sin(a) * d, .16 + hash(i, 5) * .16, 0, i, 1, .95, .78, .75); }   // motes in the light from the door
  grG.setDrawRange(0, ng); for (const n of ['position', 'k', 's']) grG.attributes[n].needsUpdate = true;
};
const pollen = Array.from({ length: 90 }, () => [R() * 70, R() * 24, R() * 70, R() * 7]);

/* ---------- weather: rain, snow and flood water ---------- */
const uW = { value: new T.Vector2() }, skyT = { value: 0 }, skyC = { value: V() };          // uW: how wet, how snowy
{
  const seen = new Set(); top3.traverse(o => { if (o.material && o.material.isMeshStandardMaterial) seen.add(o.material); });
  for (const m of seen) {
    const prev = m.onBeforeCompile, key = m.customProgramCacheKey() + 'wx';
    const soil = m === garden.material;
    m.onBeforeCompile = (s, g) => {
      prev.call(m, s, g); Object.assign(s.uniforms, { uW, sC: { value: tex.snow_c }, sN: { value: tex.snow_n }, wC: { value: tex.wet_c } });
      s.vertexShader = 'varying vec3 vWx;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wq=vec4(transformed,1.);
        #ifdef USE_INSTANCING
        wq=instanceMatrix*wq;
        #endif
        vWx=(modelMatrix*wq).xyz;`);
      s.fragmentShader = 'uniform vec2 uW;uniform sampler2D sC,sN,wC;varying vec3 vWx;\n' + s.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${soil ? 'diffuseColor.rgb=mix(diffuseColor.rgb,pow(texture2D(wC,vWx.xz/10.).rgb,vec3(2.2))*1.5*(.6+2.*dot(diffuseColor.rgb,vec3(.33))),uW.x*.8);' : 'diffuseColor.rgb*=1.-.4*uW.x;'}roughnessFactor*=1.-.6*uW.x;
        float snowK=0.;if(uW.y>.01){float up=dot(normalize(vNormal),(viewMatrix*vec4(0.,1.,0.,0.)).xyz),lum=dot(diffuseColor.rgb,vec3(.33));
        vec3 sn=pow(texture2D(sC,vWx.xz/9.).rgb,vec3(2.2))*(.55+.6*pow(texture2D(sC,vWx.xz/41.+.3).rgb,vec3(2.2)));
        snowK=uW.y*smoothstep(.45,.85,up+(lum-.12)*.9);diffuseColor.rgb=mix(diffuseColor.rgb,sn*.92,snowK);roughnessFactor=mix(roughnessFactor,.7,snowK);}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if(snowK>.01){vec3 sq=texture2D(sN,vWx.xz/9.).xyz*2.-1.;normal=normalize(normal+snowK*.9*(viewMatrix*vec4(sq.x,0.,-sq.y,0.)).xyz);}`);
    };
    m.customProgramCacheKey = () => key;
  }
}
const falling = (g, n, box, vert, frag, size) => { // falls for ever in a box that follows the camera
  const o = instanced(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { t: skyT, c: skyC, L: LIN, m: { value: tex.flakes_c } },
    vertexShader: `uniform float t;uniform vec3 c;varying vec2 u;varying float d;void main(){u=uv;vec3 o=instanceMatrix[3].xyz,b=vec3(${box}),p=mat3(instanceMatrix)*position;${vert}
      o=mod(o-c,b)-b*.5+c;vec4 q=viewMatrix*vec4(o+p,1.);d=-q.z;gl_Position=projectionMatrix*q;}`,
    fragmentShader: 'uniform sampler2D m;uniform float L;varying vec2 u;varying float d;void main(){' + frag + 'gl_FragColor.rgb=mix(gl_FragColor.rgb,pow(gl_FragColor.rgb,vec3(2.2)),L);gl_FragColor.a*=1.-.4*L;gl_FragColor.a*=smoothstep(1.5,5.,d)*smoothstep(34.,20.,d);}' }), n, top3, false);
  o.receiveShadow = false; for (let i = 0; i < n; i++) { const k = size(); o.setMatrixAt(i, M4(R() * 70, R() * 40, R() * 70, k)); } o.full = calm ? n / 3 : n; o.count = 0; return o;
};
const rain3 = falling(new T.CylinderGeometry(.035, .06, 2.6, 5, 1, true), 900, '70.,40.,70.', 'o.y-=t*52.;o.x+=t*5.;p.x-=p.y*.096;', 'gl_FragColor=vec4(.8,.87,.92,.42);', () => .6 + R() * .8);
const snow3 = falling(new T.PlaneGeometry(1, 1), 800, '70.,40.,70.', `float f=fract(o.x*7.31+o.z*3.17),w=t*(.5+f)+f*40.;o.y-=t*(2.6+f*1.8);o.x+=t*1.4+sin(w)*1.2;o.z+=cos(w*.8)*1.2;
  float a=w,e=w*.7;u=(uv+vec2(step(.5,fract(o.x*3.7)),step(.5,fract(o.z*5.3))))*.5;p.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xy;p.yz=mat2(cos(e),sin(e),-sin(e),cos(e))*p.yz;`,
  `float s=dot(texture2D(m,u).rgb,vec3(.4));s=smoothstep(.05,.42,s);if(s<.04)discard;gl_FragColor=vec4(.93,.96,1.,s*.95);`, () => R() < .25 ? 1 + R() * 1.1 : .3 + R() * .5);
const isDry = (x, z) => max(1 - smooth(11, 16, hypot(x + 21, z - 13)), 1 - smooth(9, 18, z));
const mirror = { t: new T.WebGLRenderTarget(4, 4, HDR ? { type: T.HalfFloatType } : {}), m: { value: new T.Matrix4() }, k: { value: 0 }, cam: new T.PerspectiveCamera() }; mirror.map = { value: mirror.t.texture };
const flood3 = (() => { // the flood creeps up from the deep end; the pantry and the door stay dry
  const g = new T.PlaneGeometry(82, 77, 82, 77); g.rotateX(-PI / 2); g.translate(5, 0, 29.5); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, -2.5 * isDry(p.getX(i), p.getZ(i)));
  g.computeVertexNormals(); const o = mesh(g, photo(new T.MeshStandardMaterial({ color: C('#5d4427'), transparent: true, opacity: .82, roughness: .05, envMapIntensity: 1.6 }), 'water', 13, .6), nest3, false); o.visible = false; const m = o.material, prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, g) => { prev.call(m, s, g); Object.assign(s.uniforms, { uT, rT: mirror.map, rM: mirror.m, rK: mirror.k }); s.fragmentShader = 'uniform float uT,rK;uniform sampler2D rT;uniform mat4 rM;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    vec2 rip;{vec2 q=vP.xz,r=vec2(0.);for(int i=0;i<5;i++){float a=float(i)*1.9+.4,f=.9+float(i)*.75;vec2 d=vec2(cos(a),sin(a));r+=d*cos(dot(q,d)*f+uT*(1.1+float(i)*.35)+sin(dot(q,d.yx)*.6)*1.3)*.085;}rip=r;normal=normalize(normal+(viewMatrix*vec4(r.x,0.,r.y,0.)).xyz);}`).replace('#include <encodings_fragment>', `#include <encodings_fragment>
    if(rK>0.){vec4 rp=rM*vec4(vP,1.);float fr=rK*(.38+.6*pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.5));
    gl_FragColor.rgb=mix(gl_FragColor.rgb*(1.-.45*rK),texture2D(rT,clamp(rp.xy/rp.w+rip*.028,.002,.998)).rgb,fr);gl_FragColor.a=mix(gl_FragColor.a,1.,fr);}`); };
  m.customProgramCacheKey = () => 'flood'; return o;
})();
const wx = { rain: 0, snow: 0, cover: 0, lvl: -1.2, drops: [], next: 0, flash: 0, bolt: 6, piles: [], cold: [], told: false };

/* ---------- state ---------- */
const CH = [
  { n: 'Hatchling', life: 'Hatch', day: 'Day 1', t: 'You are out of the cocoon', b: 'About two months ago you were an egg, then a legless larva, then a cocoon. Now you are a worker ant: female, pale and still soft. Your shell will darken over the next few days. It is nearly pitch black down here, so ants know the world by touch and smell.', d: 'Follow the pink scent. Touch a nestmate for your first meal, then find your mother.', need: 2 },
  { n: 'Nurse', life: 'Nurse', day: 'Week 1', t: 'The youngest look after the babies', b: 'New workers stay deep in the nest, where it is safe. They move eggs to the warmest room, lick them clean so mould cannot grow, and feed the larvae. Larvae can eat solid food; grown ants live mostly on liquids.', d: 'Carry 3 eggs from the queen to the nursery, then feed 3 larvae from the pantry.', need: 6 },
  { n: 'Digger', life: 'Dig', day: 'Week 4', t: 'The nest needs another room', b: 'A bit older, and closer to the door. Ants dig with their jaws, one pellet of soil at a time, and carry each one outside. The ring of crumbs around an ant hole is every pellet anyone ever carried up.', d: 'Bite out 4 pellets beside the queen’s room. Drop each one outside, past the mound.', need: 4 },
  { n: 'Forager', life: 'Forage', day: 'Month 3', t: 'Now you are allowed out', b: 'Foraging is dangerous, so the older ants do it. When you find food you dab scent on the ground all the way home. Nestmates follow it, find the food and add their own scent. When the food runs out, the trail fades.', d: 'Bring food home to the pantry. Your trail will bring helpers. Store 12 pieces together.', need: 12 },
  { n: 'Herder', life: 'Herd', day: 'Month 5', t: 'Ants keep livestock', b: 'Aphids drink plant sap and leak out sugary honeydew. Garden ants stroke them with their antennae to get a drop, and in return they fight off anything that eats aphids. Ladybirds eat a lot of aphids.', d: 'Drive 2 ladybirds away from the plant, then carry 2 drops of honeydew to the pantry.', need: 4 },
  { n: 'Defender', life: 'Defend', day: 'Month 7', t: 'Something is at the door', b: 'One ant cannot beat a hunting spider. A colony can. A frightened ant releases an alarm scent, and every nestmate who smells it runs towards the danger, not away from it.', d: 'Go up, raise the alarm (Q) and bite the spider until it runs. Dodge when it rears up.', need: 20 },
  { n: 'Escort', life: 'Flight', day: 'Month 10', t: 'The wedding flight', b: 'On a warm, still summer day, the winged ants leave. The young queens mate in the air, once, then bite off their own wings and dig in alone. Most die within days. One that makes it can live for more than twenty years.', d: 'Collect 4 winged ants from the room you dug. Lead them up to the top of the flat stone.', need: 4 },
  { n: 'Elder', life: 'Old age', day: 'About a year', t: 'Your last trip out', b: 'You are slower now, and your shell is worn. The oldest ants take the longest and riskiest trips, because the colony loses least if they do not come back. There is one more larva to feed.', d: 'Find one last piece of food and take it all the way to a larva.', need: 2 },
  { n: 'Flood guard', life: 'Flood', day: 'A summer storm', t: 'You hatch again, into rain', b: 'A new ant, the same colony. To you a raindrop is as big as your whole head and hits like a thrown sack. Ants build up the rim of the door with soil, carry the babies to a drier room, and some even drink the flood and spit it out outside.', d: 'Build the wall with 3 soil crumbs, carry 3 larvae to the pantry, then drink the flood and spit it outside twice. Keep off the pale rings: a drop is about to land there.', need: 8 },
  { n: 'Swarm leader', life: 'Lizard', day: 'Late summer', t: 'A mountain with a tongue', b: 'A lizard has settled by the nest and is licking up your sisters. It weighs as much as thousands of ants, and its scales are too thick to bite. But ants have three tricks: numbers, acid, and knowing where it hurts.', d: 'Rally the pantry, the nursery and the queen’s guard. Lead them up and pin all 4 feet, spray acid at its face twice, then go for the tail. When a ring closes around you, move: that is where the tongue will land.', need: 10 },
  { n: 'Slug hunter', life: 'Slug', day: 'Early autumn', t: 'Something pale in the new room', b: 'A white slug has pushed in through the soil. It has no use for eyes down here: it hunts underground, in the dark. Its slime glues ant jaws shut, but ants know what to do with sticky things. They cover them in soil.', d: 'Drop 4 crumbs of dry soil on its slime. Then call the whole nest and attack together. When it swells up, back away: it is about to spray slime.', need: 12 },
  { n: 'Winter ant', life: 'Winter', day: 'First snow', t: 'The garden turns white', b: 'Ants cannot make their own heat. As it gets colder they slow down, and then they stop. Garden ants eat all they can in autumn, close the door, and sleep through winter packed around their queen, deep down where frost cannot reach.', d: 'Bring in 3 last loads of food, carry 3 frozen nestmates home, seal the door, then join the huddle. Being outside drains your energy fast, so warm up below and eat.', need: 10 },
  { n: 'Colony', life: 'Colony', day: 'The next spring', t: 'The soil is warm again', b: 'Another new ant, the same colony. There is no boss here: the queen lays eggs but gives no orders. Everything gets done because each ant does the next small job it smells.', d: 'Do any job you like. Food makes new workers. Grow the colony to 60 ants.', need: 60 },
  { n: 'Colony war', life: 'War', day: 'High summer', t: 'A garden full of nests', b: 'Your colony is young, and it shares a wide garden with others. You are the big worker the rest follow, and each of your ants wears a dab of your colour. Start by making your nest strong.', d: '', need: 1 }];
const FLOOD = 8, LIZARD = 9, SLUG = 10, WINTER = 11, FREE = 12;
const FACT = ['Her antennae say: same smell, same family.', 'She has been cleaning the walls all morning.', 'She smells of cut grass and sugar.', 'About a third of the colony is resting at any moment.', 'She taps you twice and hurries on.', 'She can carry many times her own weight.', 'All the workers here are your sisters.'];
const COCOON = { x: -23, z: 40 }, BROOD = { x: 25, z: 26 }, EGGS = { x: 6, z: 50 }, STORE = { x: -24, z: 13 };
/* ---------- field journal ---------- */
// Discoveries: the stage of life they belong to, what earns them, title, fact. The hint shows until it is found.
const FINDS = {
  crop: [0, 'Touch antennae with a nestmate', 'A stomach for sharing', 'Ants have a second stomach, called the crop, for carrying liquid food. They pass drops of it mouth to mouth, so one good meal spreads through the whole nest.'],
  queen: [0, 'Greet the queen', 'A very long life', 'A garden ant nest usually has one queen. One that was kept in captivity lived for almost 29 years, longer than most cats and dogs.'],
  smell: [0, 'Touch antennae 5 times', 'The family smell', 'Every nest has its own smell, carried in a thin layer of wax on each ant. One touch of the antennae tells an ant whether she has met a sister or a stranger.'],
  egg: [1, 'Settle an egg in the nursery', 'The right room', 'Nurses keep moving eggs, larvae and cocoons to rooms that are warm and damp enough. Within limits, young ants grow faster when it is warmer.'],
  larva: [1, 'Feed a larva', 'Growing up happens once', 'A grown ant never gets any bigger. All her growing is done as a larva, so the food she gets then helps to decide her size for life.'],
  dig: [2, 'Bite out a pellet of soil', 'Building without a plan', 'No ant knows what the finished nest will look like. Each one reacts to what is around her and to what others have already done, and the tunnels take shape from thousands of small jobs.'],
  soil: [2, 'Drop soil outside', 'Good for the garden', 'Digging ants loosen and mix the soil. Their tunnels let in air and water, which helps plants to grow.'],
  strong: [3, 'Pick up a piece of food', 'Small and strong', 'Many ants can carry 10 times their own weight or more. Being tiny helps: the smaller an animal is, the more strength it has for its weight.'],
  trail: [3, 'Carry food home to the pantry', 'The trail decides', 'Garden ants leave more scent when the food is better. The best food gets the strongest trail and the most helpers, and nobody has to give an order.'],
  dew: [4, 'Stroke an aphid', 'Sweet leftovers', 'Plant sap is mostly sugar and water, with very little protein. Aphids have to drink a lot of it, and the spare sugar comes out as honeydew.'],
  lady: [4, 'Bite a ladybird', 'Bleeding knees', 'A ladybird in trouble can ooze bitter yellow blood from its knees. Its bright colours warn other animals that it tastes bad.'],
  alarm: [5, 'Raise the alarm', 'A smell that shouts', 'Alarm scent spreads fast and fades within minutes. That way the nest does not stay in a panic long after the danger has gone.'],
  acid: [5, 'Bite the spider', 'Ant acid', 'Garden ants have no sting. They bite, then squirt formic acid at the bite. The acid is named after formica, the Latin word for ant.'],
  wings: [6, 'Call a winged ant', 'Flying ant day', 'On warm, calm summer days many nests send out their winged ants together, so that queens can meet males from other nests. It happens on more than one day each year, and birds come for the feast.'],
  end: [7, 'Finish your first life', 'Keeping the nest clean', 'Ants carry their dead out of the living rooms, which helps to stop disease. They can tell by smell, because the scent on an ant’s body changes after she dies.'],
  raft: [8, 'Pick up a larva in the flood', 'The living raft', 'When a flood reaches their nest, fire ants hold on to each other and float away as a raft made of ants. The queen and the young ride along.'],
  bail: [8, 'Carry flood water outside', 'Drinking a flood', 'Some ants that live inside bamboo really do this. When rain leaks in, they drink the water and get rid of it outside.'],
  spray: [9, 'Spray the lizard', 'An ant bath', 'Wood ants spray acid when something disturbs their nest. Some birds sit among ants and let themselves be sprayed. Scientists are still not sure why.'],
  tail: [9, 'Bite the lizard’s tail', 'Lost on purpose', 'Many lizards can drop their tail when they are caught. It goes on wriggling while the lizard gets away. In many kinds a new tail grows later, though not quite like the first.'],
  tool: [10, 'Drop soil on the slime', 'Ants with tools', 'Some ants drop bits of soil or leaf into runny food, let them soak it up and carry them home. Many scientists call this using a tool.'],
  slug: [10, 'Bite the slug', 'The ghost slug', 'There is a real white slug like this one. The ghost slug was named in Wales in 2008. It has almost no use for eyes, lives in the soil and hunts earthworms at night.'],
  cold: [11, 'Carry a frozen sister into the warm', 'Below the frost', 'Snow and soil work like a blanket. Deep in the nest it can stay above freezing while the garden is white. Some ants also make a natural antifreeze in their bodies.'],
  many: [12, 'Grow the colony to 60 ants', 'How many ants are there?', 'In 2022 scientists estimated that about 20 quadrillion ants are alive on Earth. That is 20 followed by 15 zeros, or about 2.5 million ants for every person.'],
  battle: [13, 'Send your ants to attack a nest', 'Shoving matches', 'Neighbouring nests of pavement ants meet in huge crowds at their border and push and wrestle for hours. Often only a few of them die.']
};
const REAL = ['Ants do not see scent as pink dots. They smell it with their antennae.', 'You choose what to do next. A real ant reacts to smells, touch and what is around her.', 'Ants may well meet lizards, but this battle, with its three-step plan, is made up.', 'Nobody has seen garden ants hunt a ghost slug. That fight is made up too.', 'Real colonies fight over food and space, but without teams, levels or steel armour.', 'One worker does not always do every job in this order. Some die young, and some live for a year or two.', 'The pictures in this journal were painted by a computer. They are not photos.'];
const DEED = { 'Touch antennae': 'crop', 'Greet the queen': 'queen', 'Settle the egg in': 'egg', 'Feed the larva': 'larva', 'Bite out a pellet': 'dig', 'Drop the soil': 'soil', 'Store it': 'trail', 'Stroke an aphid': 'dew', 'Bite the ladybird': 'lady', 'Bite the spider': 'acid', 'Call the winged ant': 'wings', 'Pick up the larva': 'raft', 'Spit it out': 'bail', 'Spray acid at its face': 'spray', 'Bite the tail': 'tail', 'Drop soil on the slime': 'tool', 'Bite the slug': 'slug', 'Lay her in the warm': 'cold' };
const ALT = { crop: 'Two ants passing a drop of food from mouth to mouth', queen: 'A large queen ant with a pile of eggs and three small workers', smell: 'Two ants touching antennae', egg: 'An ant carrying eggs through a tunnel', larva: 'An ant feeding a white larva', dig: 'An ant biting out a pellet of soil in a tunnel', soil: 'An ant dropping a crumb of soil on the mound round the nest door', strong: 'An ant lifting a sunflower seed bigger than she is', trail: 'A line of ants walking from a strawberry to the nest', dew: 'An ant touching a green aphid that holds a clear drop', lady: 'An ant facing a ladybird with yellow drops at its legs', alarm: 'An excited ant at the nest door as others run out', acid: 'An ant curling her rear forward to spray acid', wings: 'A winged queen ant on a grass blade, ready to fly', end: 'An ant carrying a dead nestmate away', raft: 'Fire ants holding on to each other to make a raft on water', bail: 'Ants in a bamboo stem, one drinking water and one letting a drop go outside', spray: 'A jay sitting on an ant mound with its wings spread', tail: 'A lizard running away from its dropped tail', tool: 'Ants dropping crumbs of soil into honey', slug: 'A white slug beside an earthworm at night', cold: 'Ants huddled round their queen deep below the snow', many: 'Tiny ants walking all over the Earth', battle: 'Two groups of ants wrestling on paving stones' };
// one question for each discovery: the right answer comes first, and they are shuffled when shown
const QUIZ = {
  crop: ['What is an ant’s second stomach for?', 'Sharing liquid food with nestmates', 'Storing soil', 'Making eggs'],
  queen: ['How long did one garden ant queen live in captivity?', 'Almost 29 years', 'About 3 months', 'About 5 years'],
  smell: ['How does an ant know she has met a sister?', 'By her smell', 'By her colour', 'By her voice'],
  egg: ['Why do nurses keep moving the eggs?', 'To find a room that is warm and damp enough', 'To hide them from the queen', 'To count them'],
  larva: ['When does an ant do all her growing?', 'While she is a larva', 'After she leaves the nest', 'Every winter'],
  dig: ['How do ants know what to build?', 'Each ant reacts to what is around her', 'The queen gives orders', 'One ant draws the plan'],
  soil: ['How does digging by ants help plants?', 'It lets air and water into the soil', 'It keeps the soil dry', 'It scares away bees'],
  strong: ['How much can many ants carry?', '10 times their own weight or more', 'Half their own weight', 'Exactly their own weight'],
  trail: ['What makes a garden ant leave a stronger trail?', 'Better food', 'Colder weather', 'An order from the queen'],
  dew: ['What is honeydew?', 'Spare sugar from the sap that aphids drink', 'Honey stolen from bees', 'Morning rain on a leaf'],
  lady: ['What do a ladybird’s bright colours tell other animals?', 'That it tastes bad', 'That it is lost', 'That it is asleep'],
  alarm: ['Why is it useful that alarm scent fades quickly?', 'The nest calms down once the danger has gone', 'Ants dislike strong smells', 'It saves water'],
  acid: ['How do garden ants defend themselves?', 'They bite, then squirt acid', 'They sting', 'They change colour'],
  wings: ['Why do many nests send out winged ants together?', 'So queens can meet males from other nests', 'To look for a warmer country', 'To frighten birds'],
  end: ['How do ants know that a nestmate has died?', 'Her scent changes', 'She turns white', 'She stops answering to her name'],
  raft: ['What do fire ants do when a flood reaches the nest?', 'They hold on to each other and float', 'They dig deeper', 'They fly away'],
  bail: ['How do some bamboo ants get rid of rain water?', 'They drink it and get rid of it outside', 'They soak it up with leaves', 'They wait for the sun'],
  spray: ['Why do some birds let ants spray them with acid?', 'Scientists are still not sure', 'To stay awake', 'To change colour'],
  tail: ['What does a lizard’s dropped tail do?', 'It goes on wriggling while the lizard gets away', 'It turns into a new lizard', 'It sinks into the ground'],
  tool: ['How do some ants carry runny food?', 'They soak it up with bits of soil or leaf', 'They freeze it', 'They roll it into a ball'],
  slug: ['What does the ghost slug hunt?', 'Earthworms', 'Birds', 'Lettuce'],
  cold: ['Why can a nest stay above freezing under snow?', 'Snow and soil work like a blanket', 'Ants light small fires', 'The queen warms it by dancing'],
  many: ['About how many ants are there for every person on Earth?', '2.5 million', '250', 'One'],
  battle: ['What usually happens when nests of pavement ants meet in a crowd?', 'They push and wrestle, and often few die', 'They share their queens', 'They swap nests'] };
const jr = { quiz: null, best: 0, pages: new Set(), finds: new Set(), fresh: new Set(), all: false, open: -1, back: null, t: 0 };
{ const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, list = (v, ok) => Array.isArray(v) ? v.filter(ok) : [], o = get('ant-journal'), old = get('ant-life');
  if (o) { jr.best = clamp(o.best | 0, 0, 100); list(o.pages, n => CH[n]).forEach(n => jr.pages.add(n)); list(o.finds, k => FINDS[k]).forEach(k => jr.finds.add(k)); list(o.fresh, k => jr.finds.has(k)).forEach(k => jr.fresh.add(k)); }
  else if (old && CH[old.ch]) for (let i = 0; i <= (old.ch === 8 && !old.v ? FREE : old.ch); i++) jr.pages.add(i); } // a colony from before there was a journal: those pages have been read
const keepJr = () => { try { localStorage.setItem('ant-journal', JSON.stringify({ pages: [...jr.pages], finds: [...jr.finds], fresh: [...jr.fresh], best: jr.best })); } catch (e) { } };
const jrName = () => jr.fresh.size ? `Journal (${jr.fresh.size} new)` : 'Journal';
const turnPage = n => { if (!jr.pages.has(n)) { jr.pages.add(n); keepJr(); } };
const learn = k => { if (!k || jr.finds.has(k)) return; jr.finds.add(k); jr.fresh.add(k); keepJr(); if (won[FINDS[k][0]] && allFound(FINDS[k][0])) say('All discoveries in this chapter made. That is a star!', 5); $('jnewt').textContent = FINDS[k][2]; $('jnew').hidden = false; clearTimeout(jr.t); jr.t = setTimeout(() => $('jnew').hidden = true, 7000); $('gojr').textContent = jrName(); };
const picture = (box, k) => { const u = (window.ANT_PICS || {})[k]; if (!u) return; const i = new Image(640, 480); i.loading = 'lazy'; i.alt = ALT[k]; i.onerror = () => i.remove(); i.src = u; box.append(i); };
const mixUp = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const startQuiz = () => { jr.quiz = { list: mixUp([...jr.finds]).slice(0, 5).map(k => ({ k, opts: mixUp(QUIZ[k].slice(1)), pick: '' })), i: 0 }; drawJr(); $('jwrap').scrollTop = 0; const b = $('jpages').querySelector('button'); if (b) b.focus({ preventScroll: true }); };
const drawQuiz = (box, el) => {
  const z = jr.quiz, q = z.list[z.i], right = z.list.filter(q => q.pick === QUIZ[q.k][1]).length, btn = (t, c, f) => { const b = el('button', t, c); b.onclick = f; return b; };
  if (!q) { // the score
    const pc = Math.round(right / z.list.length * 100); if (pc > jr.best) { jr.best = pc; keepJr(); } $('jcount').textContent = 'The questions come from the discoveries you have made.';
    box.append(el('h4', `${right} of ${z.list.length} right`, 'jscore'), el('p', right === z.list.length ? 'Perfect. You know your ants!' : 'Read the facts again in the journal, then have another go.')); const row = el('div', '', 'row'); row.append(btn('New quiz', '', startQuiz)); box.append(row); return;
  }
  $('jcount').textContent = `Question ${z.i + 1} of ${z.list.length}`; box.append(el('h4', QUIZ[q.k][0], 'jq')); const list = el('div', '', 'jopts'); box.append(list);
  for (const t of q.opts) { const good = t === QUIZ[q.k][1], b = btn(t, !q.pick ? '' : good ? 'good' : t === q.pick ? 'bad' : 'dull', () => { q.pick = t; good ? sfx.good() : sfx.drop(); drawJr(); $('jnext').focus({ preventScroll: true }); $('jnext').scrollIntoView({ block: 'nearest' }); }); b.disabled = !!q.pick; if (q.pick && good) b.append(el('small', 'Right answer')); else if (t === q.pick) b.append(el('small', 'Your answer')); list.append(b); }
  if (q.pick) { const d = el('div', '', 'jfind'), ok = q.pick === QUIZ[q.k][1]; d.setAttribute('role', 'status'); picture(d, q.k); d.append(el('h4', ok ? 'That is right' : 'Not quite'), el('p', FINDS[q.k][3])); const row = el('div', '', 'row'), n = btn(z.i + 1 < z.list.length ? 'Next question' : 'See my score', '', () => { z.i++; drawJr(); $('jwrap').scrollTop = 0; const b = box.querySelector('button'); if (b) b.focus({ preventScroll: true }); }); n.id = 'jnext'; row.append(n); box.append(d, row); }
};
const drawJr = () => {
  const el = (t, text, c) => { const e = document.createElement(t); if (text) e.textContent = text; if (c) e.className = c; return e; }, F = Object.entries(FINDS), got = jr.pages.size + jr.finds.size, box = $('jpages'); box.replaceChildren(); $('jh').textContent = jr.quiz ? 'Quiz' : 'Field journal'; $('jall').hidden = !!jr.quiz; $('jquiz').hidden = !!jr.quiz || jr.finds.size < 3; $('jback').textContent = jr.quiz ? 'Back to the journal' : 'Back'; $('jquiz').textContent = jr.best ? `Quiz (best ${jr.best}%)` : 'Quiz'; if (jr.quiz) return drawQuiz(box, el);
  $('jcount').textContent = `${got} of ${CH.length + F.length} collected. Play each stage to open its page, and try things out to make discoveries.${jr.finds.size < 3 ? ' Three discoveries open the quiz.' : ''}`; $('jall').textContent = jr.all ? 'Show only what I found' : 'Show every page';
  const page = (i, title, sub, open, fill) => { const h = el('h3'), b = el('button', '', 'jhead'), d = el('div', '', 'jbody'); b.append(el('span', title), el('small', sub)); b.id = 'jh' + i; d.id = 'jb' + i; b.setAttribute('aria-expanded', open); b.setAttribute('aria-controls', d.id); d.hidden = !open; b.onclick = () => { jr.open = jr.open === i ? -1 : i; drawJr(); $('jh' + i).focus({ preventScroll: true }); $('jh' + i).scrollIntoView({ block: 'nearest' }); }; h.append(b); box.append(h, d); if (open) fill(d); };
  CH.forEach((c, i) => {
    const mine = F.filter(f => f[1][0] === i), on = jr.all || jr.pages.has(i), n = mine.filter(f => jr.finds.has(f[0])).length, fresh = mine.some(f => jr.fresh.has(f[0]));
    page(i, on ? c.n : '?', (on ? c.day : 'Not reached yet') + `, ${n} of ${mine.length}` + (fresh ? ', new' : ''), jr.open === i, d => {
      if (on) d.append(el('h4', c.t), el('p', c.b)); else d.append(el('p', 'This page opens when you reach this stage of life.'));
      for (const [k, f] of mine) { const has = jr.all || jr.finds.has(k), q = el('div', '', has ? 'jfind' : 'jfind not'); if (has) picture(q, k); q.append(el('h4', (has ? f[2] : 'Not discovered yet') + (jr.fresh.has(k) ? ' (new)' : '')), el('p', has ? f[3] : on ? f[1] + '.' : 'Reach this stage first.')); d.append(q); }
    });
  });
  page(99, 'Real or made up?', 'What the game changed', jr.open === 99, d => { const u = el('ul'); REAL.forEach(t => u.append(el('li', t))); d.append(u); });
  if (jr.fresh.size && jr.open >= 0) { for (const f of F) if (f[1][0] === jr.open) jr.fresh.delete(f[0]); keepJr(); } $('gojr').textContent = jrName();
};
const openJr = () => { jr.quiz = null; jr.back = document.activeElement; const k = [...jr.fresh].pop(); jr.all = false; jr.open = k ? FINDS[k][0] : mode === 'title' ? -1 : ch; drawJr(); $('jnew').hidden = true; $('jwrap').hidden = false; $('jwrap').scrollTop = 0; const h = jr.open >= 0 && $('jh' + jr.open); (h || $('jback')).focus({ preventScroll: true }); if (h) h.scrollIntoView({ block: 'center' }); };
const shutJr = () => { if (jr.quiz) { jr.quiz = null; drawJr(); $('jwrap').scrollTop = 0; $('jquiz').focus({ preventScroll: true }); return; } $('jwrap').hidden = true; const b = mode === 'card' ? $('card').querySelector('.row:last-child button') : jr.back; if (b && b.isConnected) b.focus({ preventScroll: true }); };
$('jback').onclick = shutJr; $('jquiz').onclick = startQuiz; $('gojr').onclick = openJr; $('gojr').textContent = jrName(); $('jall').onclick = () => { jr.all = !jr.all; drawJr(); }; $('jnew').onclick = () => { pause(); openJr(); };
addEventListener('keydown', e => { if ($('jwrap').hidden) return; if (e.code === 'Escape') { shutJr(); e.stopPropagation(); } if (e.code === 'Tab') { const f = [...$('jcard').querySelectorAll('button:not(:disabled)')].filter(b => b.offsetParent), a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } }, true);

const larvae = Array.from({ length: 9 }, (_, i) => ({ x: 22 + cos(i * .75 + 3.2) * 5.6, z: 23 + sin(i * .75 + 3.2) * 5.6, h: i * 2, s: .8 + R() * .3, hungry: i % 2 === 0, t: 30 + i * 9 }));
larvae.forEach(l => { l.hx = l.x; l.hz = l.z; });
let ch = 0, prog = 0, food = 16, pop = 24, eggs = 6, brood = 7, births = 0, time = 0, alarmT = 0, laid = [], ring = 0, digAnim = 0, lifeSeen = 0;
let stats = { eggs: 0, fed: 0, soil: 0, food: 0, met: 0, far: 0, lost: 0 };
const routes = [], pellets = []; let idn = 0;
const mk = (kind, zone, x, z, size = 1) => ({ id: idn++, kind, zone, x, z, y: null, h: Math.random() * 7, size, tint: COL.dark.clone().lerp(C('#6b3216'), Math.random() * .5), ph: Math.random() * 7, amp: 0, up: V(0, 1, 0), carry: null, ccol: null, bite: 0, st: 'idle', t: Math.random() * 3, path: null, then: null, tt: 0, spd: rr(4.6, 6.4) });
const P = mk('worker', 'top', 3.4, 6.2, 1.12), queen = mk('queen', 'nest', -1, 57, 2.1); P.energy = 100; queen.h = PI;
const workers = [], alates = [];
const inRoom = (k, f = .6) => { const r = ROOM[k], a = Math.random() * 7, d = Math.sqrt(Math.random()) * r[2] * f; return { x: r[0] + cos(a) * d, z: r[1] + sin(a) * d, zone: 'nest' }; };
const addWorker = zone => { if (workers.length >= 46) return; const p = zone === 'top' ? { x: rr(-16, 16), z: rr(-16, 16) } : inRoom(['pantry', 'nursery', 'queen', 'cocoon'][workers.length % 4]); workers.push(mk('worker', zone || 'nest', p.x, p.z, rr(.92, 1.05))); };
for (let i = 0; i < 24; i++) addWorker(i % 3 === 0 ? 'top' : 'nest');

/* ---------- difficulty, goals and upgrades ---------- */
const LEVELS = ['Easy', 'Normal', 'Hard'], TUNE = { // easy, normal, hard
  hit: [.5, 1, 1.4], tough: [.7, 1, 1.35], warn: [1.4, 1, .8], tire: [.6, 1, 1.25], par: [1.6, 1, .85], wild: [.8, 1, 1.2], grow: [.7, 1, 1.3] }; // damage taken, enemy strength, warning before an attack, how fast you tire, time for the first star, wild ants in a war
const diff = k => TUNE[k][set.hard];
// two levels each: name, what it does in the life story, what it does for the whole nest in a war
const UPS = {
  bite: ['Stronger jaws', 'Your bites do a quarter more damage.', 'Your ants bite harder.'], legs: ['Quicker legs', 'You walk and run faster.', 'Your ants walk faster.'],
  shell: ['Thicker shell', 'Attacks take less of your energy.', 'Your ants take less damage.'], carry: ['Stronger back', 'Each load of food you store counts for one more.', 'The food you bring home counts for more.'],
  dig: ['Better digger', 'You move faster while you carry soil.', 'Each pellet clears more room.'], crop: ['Bigger stomach', 'You get tired more slowly.', 'Eggs and larvae grow faster.'] };
antLang.learn({ CH, FINDS, QUIZ, REAL, FACT, UPS, ALT }); const textOf = antLang.src; // compare with textOf, not textContent: the page may be showing Chinese
const NOKIT = { bite: 0, legs: 0, shell: 0, carry: 0, dig: 0, crop: 0 }, kit = { ...NOKIT }, tidyKit = o => Object.fromEntries(Object.keys(UPS).map(k => [k, clamp(Math.floor(+(o || {})[k]) || 0, 0, 2)]));
let paid = [], owed = 0, far = 0;                            // stages that have given this colony an improvement, choices still to make, the furthest stage reached
const kitFrom = s => { Object.assign(kit, tidyKit(s && s.kit)); paid = s && Array.isArray(s.paid) ? s.paid.filter(n => n >= 0 && n < FREE) : []; owed = s ? clamp(Math.floor(+s.owed) || 0, 0, FREE) : 0; far = s ? clamp(Math.floor(+s.far) || s.ch || 0, 0, FREE) : 0; };
const jawsNow = () => 1 + .25 * kit.bite;
// this try at a stage: seconds played, hits taken, lowest energy, lives lost, whether all of it was seen, easiest difficulty used
const newRun = () => ({ t: 0, hurt: 0, low: 100, lost: 0, whole: true, hard: set.hard }); let run = { t: 0, hurt: 0, low: 100, lost: 0, whole: true, hard: 1 };
const PAR = [45, 120, 120, 120, 90, 75, 75, 60, 120, 120, 130, 200], REST = n => n === 11 ? 30 : 50, SAFE = new Set([3, 5, 8, 9, 10]); // seconds for the first star on Normal (about two and a half times a perfect run); the energy to stay above; stages where the second star means not being hit
const won = {}; try { const o = JSON.parse(localStorage.getItem('ant-stars')) || {}; for (let i = 0; i < FREE; i++) if (o[i]) won[i] = { quick: !!o[i].quick, safe: !!o[i].safe, hard: clamp(o[i].hard | 0, 0, 2), t: +o[i].t || 0 }; won.film = !!o.film; } catch (e) { }
const keepWon = () => { try { localStorage.setItem('ant-stars', JSON.stringify(won)); } catch (e) { } };
const allFound = n => Object.keys(FINDS).every(k => FINDS[k][0] !== n || jr.finds.has(k)), clockOf = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const starsOf = n => won[n] ? [won[n].quick, won[n].safe, allFound(n)] : [false, false, false], countStars = n => starsOf(n).filter(Boolean).length, sumStars = () => Array.from({ length: FREE }, (_, n) => countStars(n)).reduce((a, b) => a + b);
const goalsOf = (n, h = set.hard) => [`Finish within ${clockOf(PAR[n] * TUNE.par[h])}`, SAFE.has(n) ? 'Do not get hurt' : `Never drop below ${REST(n)} energy`, 'Make every discovery in this chapter'];
const starRow = n => { const k = countStars(n); return `<span class="stars" role="img" aria-label="${k} of 3 stars">${'★'.repeat(k)}<i>${'★'.repeat(3 - k)}</i></span>`; };
const finishRun = n => { // called once when a stage is done
  const w = won[n] || (won[n] = { quick: false, safe: false, hard: 0, t: 0 }), ok = run.whole && !run.lost; run.now = [run.whole && run.t <= PAR[n] * TUNE.par[run.hard], ok && (SAFE.has(n) ? !run.hurt : run.low >= REST(n)), allFound(n)];
  if (run.now[0]) w.quick = true; if (run.now[1]) w.safe = true; w.hard = max(w.hard, run.hard); if (run.whole) w.t = w.t ? min(w.t, run.t) : run.t; keepWon(); far = max(far, n + 1);
  if (!paid.includes(n)) { paid.push(n); owed++; }
};

/* ---------- paths ---------- */
const LINK = {}; for (const [a, b] of EDGE) { (LINK[a] = LINK[a] || []).push(b); (LINK[b] = LINK[b] || []).push(a); }
const nearNode = (x, z) => { let b = 'ent', d = 1e9; for (const k in NODE) { if (dug < 1 && k === 'fresh') continue; const q = hypot(NODE[k][0] - x, NODE[k][1] - z); if (q < d) { d = q; b = k; } } return b; };
const nestPath = (from, to) => {
  const s = nearNode(from.x, from.z), prev = { [s]: null }, q = [s];
  while (q.length) { const k = q.shift(); if (k === to) break; for (const n of LINK[k]) if (!(n in prev)) { prev[n] = k; q.push(n); } }
  const out = []; for (let k = to; k; k = prev[k]) out.unshift({ x: NODE[k][0], z: NODE[k][1], zone: 'nest' });
  if (out.length > 1) { const [a, b] = out; if (seg(from.x, from.z, a.x, a.z, b.x, b.z) < 2.6 || dist(from, b) < dist(a, b)) out.shift(); } // already past the first node
  return out;
};
const sees = (a, b) => { const d = dist(a, b), n = Math.ceil(d / .8); for (let i = 1; i < n; i++) if (nestD(lerp(a.x, b.x, i / n), lerp(a.z, b.z, i / n)) > -.9) return false; return true; };
const go = (a, path, then) => { a.path = path; a.then = then; a.st = 'walk'; a.tt = 0; };
const jit = p => ({ ...p, x: p.x + rr(-1, 1), z: p.z + rr(-1, 1) });
const homeward = a => a.zone === 'top' ? [{ x: 0, z: 0, zone: 'top' }, { x: 0, z: 1, zone: 'nest' }] : [];

/* ---------- sound ---------- */
const set = { vol: 1, mus: .7, look: 1, inv: false, hard: 1 }; try { const o = JSON.parse(localStorage.getItem('ant-set')) || {}; if (o.vol >= 0 && o.vol <= 1) set.vol = o.vol; if (o.mus >= 0 && o.mus <= 1) set.mus = o.mus; if (o.look >= .25 && o.look <= 3) set.look = o.look; set.inv = o.inv === true; if (LEVELS[o.hard]) set.hard = o.hard | 0; } catch (e) { }
let ac = null, vol0 = null, hum = null;
const setVol = () => { if (vol0) vol0.gain.value = set.vol * set.vol; }; // squared, so the slider sounds even
const hiss = [new Float32Array(144000), new Float32Array(96000)], hissing = (function* () { // three seconds of rumble and two of wind
  let l = 0; for (let i = 0; i < 144000; i++) { l = l * .985 + (Math.random() * 2 - 1) * .015; hiss[0][i] = l * 6; if (i % 6000 === 5999) yield; }
  for (let i = 0; i < 96000; i++) { hiss[1][i] = Math.random() * 2 - 1; if (i % 12000 === 11999) yield; }
})();
const sound = () => {
  if (ac) return; try {
    ac = new (window.AudioContext || window.webkitAudioContext)(); vol0 = ac.createGain(); setVol(); vol0.connect(ac.destination);
    while (!hissing.next().done); const [b, b2] = hiss.map(d => { const b = ac.createBuffer(1, d.length, 48000); b.copyToChannel(d, 0); return b; });
    const s = ac.createBufferSource(); s.buffer = b; s.loop = true; const f = ac.createBiquadFilter(); f.type = 'lowpass'; hum = { f, g: ac.createGain() }; hum.g.gain.value = .05; s.connect(f).connect(hum.g).connect(vol0); s.start();
    const s2 = ac.createBufferSource(), f2 = ac.createBiquadFilter(), g2 = ac.createGain(); s2.buffer = b2; s2.loop = true; f2.type = 'bandpass'; f2.Q.value = .4; g2.gain.value = 0; s2.connect(f2).connect(g2).connect(vol0); s2.start(); hum.wf = f2; hum.wg = g2;
    ['digging', 'pick', 'drop', 'bite', 'hurt', 'touch', 'alarm', 'nest', 'footsteps', 'birds'].forEach(getSnd);
  } catch (e) { ac = null; }
};
document.addEventListener('visibilitychange', () => { if (ac) document.hidden ? ac.suspend() : ac.resume(); });
addEventListener('pointerdown', () => { if (ac && ac.state === 'suspended') ac.resume(); }, true);
const beep = (f, d = .12, type = 'sine', v = .08, to = f) => { if (!ac || !set.vol || ac.state !== 'running') return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(vol0); o.start(); o.stop(t + d); };
const sfx = { pick: () => beep(320, .1, 'triangle', .14, 620), drop: () => beep(420, .13, 'triangle', .14, 210), good: () => [523, 659, 784].forEach((f, i) => setTimeout(() => beep(f, .25, 'triangle', .1), i * 90)), bite: () => beep(150, .09, 'square', .07, 70), hurt: () => beep(190, .35, 'sawtooth', .1, 50), touch: () => { beep(900, .05, 'sine', .06); setTimeout(() => beep(1100, .06, 'sine', .06), 80); }, alarm: () => beep(500, .6, 'sawtooth', .05, 1400), splash: v => beep(700, .16, 'sine', v, 160), thunder: () => { beep(70, 1.6, 'sawtooth', .07, 28); setTimeout(() => beep(52, 1.9, 'triangle', .12, 24), 180); }, dig: () => beep(110, .15, 'square', .08, 60) };
/* recorded sounds: fetched when first wanted, with the plain beeps above standing in until then */
const SND = window.ANT_SND || {}, snd = { buf: {}, busy: {}, on: {}, gap: 5 };
const getSnd = k => {
  if (snd.buf[k]) return snd.buf[k]; if (!SND[k] || !ac || snd.busy[k] || location.protocol === 'file:') return null; snd.busy[k] = true;
  fetch(SND[k][0]).then(q => { if (!q.ok) throw Error(q.status); return q.arrayBuffer(); }).then(d => new Promise((ok, no) => ac.decodeAudioData(d, ok, no))).then(b => { snd.buf[k] = b; snd.busy[k] = false; }).catch(() => setTimeout(() => snd.busy[k] = false, 15000)); return null;
};
const play = (k, vol) => { // true when the recording was played
  if (!ac || !set.vol || ac.state !== 'running') return false; const b = getSnd(k); if (!b) return false; const s = ac.createBufferSource(), a = ac.createGain(); s.buffer = b; s.playbackRate.value = .93 + Math.random() * .14; a.gain.value = vol; s.connect(a).connect(vol0); s.start(); return true;
};
const bed = (k, vol, ease = .5) => { // keep a background sound at this loudness, starting and stopping it as needed
  let o = snd.on[k]; if (!o) { if (vol < .004) return; const b = getSnd(k); if (!b) return; const s = ac.createBufferSource(), a = ac.createGain(), len = SND[k][2]; s.buffer = b; if (len) { s.loop = true; s.loopStart = .1; s.loopEnd = .1 + len; } a.gain.value = 0; s.connect(a).connect(vol0); s.start(); o = snd.on[k] = { s, a, v: 0, t: 0 }; s.onended = () => { if (snd.on[k] === o) delete snd.on[k]; if (k === 'calm') snd.gap = rr(45, 80); if (/^(music|calm)/.test(k)) delete snd.buf[k]; }; }
  if (abs(vol - o.v) > .02 * max(vol, o.v) + .001 || !vol && o.v) { o.v = vol; o.a.gain.setTargetAtTime(vol, ac.currentTime, ease); }
  if (vol) o.t = ac.currentTime; else if (ac.currentTime - o.t > ease * 7) o.s.stop();
};
const BEDS = Object.keys(SND).filter(k => SND[k][2] || k === 'calm');
const mix = dt => {
  if (!ac || ac.state !== 'running') return; const top = P.zone === 'top', live = mode !== 'title', w = {};
  if (live) {
    if (top) w.birds = .5 * (1 - max(wx.rain, wx.snow)); else w.nest = .45; w.rain = wx.rain * (top ? .85 : .16); w.wind = wx.snow * (top ? .7 : .12); if (!top && flood3.visible) w.drips = .5;
    if (mode === 'play') w[top && ch === WINTER ? 'stepsnow' : top && ch === FLOOD || sodden() ? 'stepwet' : 'footsteps'] = P.amp > .08 ? .5 * min(1, P.amp) : 0;
    const boss = war.on ? 'music-war' : ch === 5 && spider.on && spider.st !== 'flee' ? 'music-spider' : ch === LIZARD && lz.on && lz.st !== 'flee' ? 'music-lizard' : ch === SLUG && sl.on && sl.st !== 'dead' ? 'music-slug' : '', m = set.mus * set.mus * (mode === 'card' ? .35 : .7);
    if (boss) { w[boss] = m; snd.gap = max(snd.gap, 12); } else if (snd.on.calm || (snd.gap -= dt) < 0) w.calm = m * .8;
  }
  for (const k of BEDS) bed(k, w[k] || 0, k[0] === 'm' || k === 'calm' ? .9 : k.startsWith('step') || k === 'footsteps' ? .06 : .5);
  if (snd.buf.nest) hum.g.gain.value = 0; if (snd.buf.rain && wx.rain > wx.snow || snd.buf.wind && wx.snow >= wx.rain) hum.wg.gain.value = 0; // the made-up noise can stop
};
{ const swap = (k, name, vol) => { const old = sfx[k]; sfx[k] = v => { if (!play(name, k === 'splash' ? vol * min(1.3, v / .09) : vol)) old(v); }; };
  swap('pick', 'pick', .35); swap('drop', 'drop', .4); swap('bite', 'bite', .45); swap('hurt', 'hurt', .6); swap('touch', 'touch', .3); swap('alarm', 'alarm', .5); swap('splash', 'splash', .45); swap('thunder', 'thunder', .8); swap('dig', 'digging', .5); }
{ const d = sfx.dig, w = sfx.splash; sfx.dig = () => { d(); burst('dig'); }; sfx.splash = (v, q) => { w(v); burst('wet', q); }; }

/* ---------- interface ---------- */
let toastT = 0, resting = false;                             // resting: the pause card is open
const say = (s, t = 3.4) => { $('toast').textContent = s; $('toast').style.opacity = 1; toastT = t; };
const card = (html, buttons) => {
  resting = false; $('card').className = '';
  $('card').innerHTML = html + '<div class="row"></div>'; const row = $('card').querySelector('.row:last-child');
  buttons.forEach(([t, f], i) => { const b = document.createElement('button'); b.textContent = t; if (i) b.className = 'two'; b.onclick = () => { shut(); f && f(); resume(); }; row.append(b); if (!i) setTimeout(() => { if (padCard() === $('card')) b.focus({ preventScroll: true }); }, 30); });
  $('wrap').hidden = false; mode = 'card'; if (document.pointerLockElement) document.exitPointerLock(); keys.clear(); stick.x = stick.y = 0;
};
const shut = () => { $('wrap').hidden = true; mode = 'play'; canvas.focus({ preventScroll: true }); };
const resume = () => { if (mode === 'play') grab(); };
$('life').innerHTML = CH.slice(0, FREE).map(c => `<span>${c.life}</span>`).join('');
const TASK = [
  () => prog < 1 ? 'Touch antennae with a nestmate for your first meal.' : 'Follow the scent to the queen.',
  () => stats.e3 < 3 ? (P.carry === 'egg' ? 'Take the egg to the nursery.' : 'Fetch an egg from the queen’s room.') : (P.carry ? 'Feed a hungry larva in the nursery.' : 'Fetch food from the pantry.'),
  () => P.carry === 'soil' ? 'Carry the soil outside and drop it past the mound.' : 'Bite out a pellet beside the queen’s room.',
  () => P.carry ? 'Carry it home to the pantry. You are laying a trail.' : routes.some(r => r.s > 0) ? 'Helpers are on your trail. Keep bringing food.' : 'Go outside and find food.',
  () => prog < 2 ? 'Bite the ladybirds until they fly off.' : P.carry === 'dew' ? 'Take the honeydew to the pantry.' : 'Stroke an aphid for honeydew.',
  () => P.zone === 'nest' ? 'Get to the surface.' : 'Raise the alarm and bite the spider.',
  () => alates.some(a => a.st === 'wait') ? 'Call the winged ants in the room you dug.' : 'Lead them to the top of the flat stone.',
  () => prog < 1 ? 'Find one last piece of food.' : 'Carry it to a larva in the nursery.',
  () => prog < 3 ? P.carry === 'soil' ? 'Press the soil onto the rim of the door.' : 'Go out and fetch soil for the wall. Keep off the pale rings.' : prog < 6 ? P.carry === 'grub' ? 'Carry the larva to the pantry, where it is dry.' : 'Water is getting in! Save a larva from the nursery.' : P.carry === 'water' ? 'Carry it outside and spit it out.' : 'Drink the flood water in the queen’s room.',
  () => prog < 3 ? 'Rally nestmates in the ' + ['pantry', 'nursery', 'queen’s room'][prog] + '.' : prog < 7 ? 'Its scales are too thick. Bite its toes and the squad will pin them.' : prog < 9 ? 'It cannot run now. Get in front and spray acid at its face.' : 'Now get behind it and bite the tail!',
  () => prog < 4 ? P.carry === 'soil' ? 'Drop the soil on the slug’s slime.' : 'Fetch dry soil from the tunnel by the new room.' : prog < 5 ? 'The slime has dried. Get close and call the swarm!' : sl.st === 'swell' ? 'It is swelling up. Back away!' : 'Attack together! Keep biting.',
  () => prog < 3 ? P.carry ? 'Take the food down to the pantry.' : 'Fetch the last food. The cold drains you, so be quick.' : prog < 6 ? P.carry === 'sister' ? 'Carry your sister to the queen’s room to warm up.' : 'Nestmates are frozen stiff outside. Find one.' : prog < 9 ? P.carry === 'soil' ? 'Push the soil into the doorway.' : 'Fetch loose soil from the tunnel to seal the door.' : 'Go to the queen and join the huddle.',
  () => 'Any job helps. Food makes new workers.', () => ''];
let hudKey = '';
let hpWas = -1;
const hud = () => {
  if (war.on) warHud(); else {
  const c = CH[ch], t = TASK[ch](), n = min(c.need, 12), on = floor(prog / c.need * n + 1e-6), key = [ch, t, on, pop, food].join();
  if (key !== hudKey) {
    hudKey = key; $('tname').textContent = c.n; $('ttext').textContent = t; $('pips').innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('');
    $('nants').textContent = pop; $('nfood').textContent = food; [...$('life').children].forEach((s, i) => s.className = i < ch ? 'was' : i === ch ? 'now' : '');
  }
  }
  const hp = clamp(Math.ceil(P.energy), 0, 100), low = hp < 35; if (hp !== hpWas) { // the white part shows what you just lost
    if (hp < hpWas - 2) { $('nrgw').classList.remove('hit'); void $('nrgw').offsetWidth; $('nrgw').classList.add('hit'); } hpWas = hp; $('nrg').lastElementChild.style.width = $('nrg').firstElementChild.style.width = hp + '%'; $('hpn').textContent = hp; $('nrgw').classList.toggle('mid', hp < 65 && !low); $('nrgw').classList.toggle('low', low);
  }
  const hl = war.on ? 'Health' : 'Energy'; if (textOf($('hpl')) !== hl) $('hpl').textContent = hl;
  const w = guide.find((q, i) => i && dist(P, q) > 2.5) || guide.goal; $('way').toggleAttribute('hidden', !fps || !w || war.on && dist(P, w) < 3); $('dot').hidden = !fps;
  if (fps && w) $('way').style.transform = `rotate(${-wrap(atan2(w.x - P.x, w.z - P.z) - camY)}rad)`;
  $('alarm').hidden = war.on || !(P.zone === 'top' && spider.on && spider.st !== 'flee' && alarmT <= 0 && dist(P, spider) < 48 && ch >= 3);
  $('act').hidden = !near; if (near && textOf($('alabel')) !== near.label) $('alabel').textContent = near.label;
};
const pause = () => {
  if (mode !== 'play') return; if (war.on) return warPause();
  card(`<h2 id="ch">Resting</h2>${ch < FREE ? `<p><b>${CH[ch].n}</b>, ${clockOf(run.t)} so far. Stars in this chapter:</p><ul>${goalsOf(ch, run.hard).map(t => `<li>${t}</li>`).join('')}</ul>` : ''}`,
    [['Keep going', () => { }], ['Chapters', () => { pause(); openCh(); }], ['Controls', () => { pause(); openKeys(); }], [fps ? 'Third-person view' : 'First-person view', () => view(!fps)], [jrName(), () => { pause(); openJr(); }], ['Settings', () => { pause(); openSet(); }], ['Quit to title', quit]]);
  dispatchEvent(new Event('ant-menu')); // party.js adds its button here
  resting = true;
};
const save = () => { // the first stage is too short to keep, and must not wipe an older colony
  if (ch === 0 || war.on || film.back) return; const s = snap(); if (mode === 'wait' || past) { s.ch++; s.prog = 0; s.run = null; } kept = JSON.stringify(s); try { localStorage.setItem('ant-life', kept); } catch (e) { }
};
let kept = null, past = false; const colony = () => { for (const t of [() => localStorage.getItem('ant-life'), () => kept]) try { const o = JSON.parse(t()); if (o && CH[o.ch] && o.stats) return o; } catch (e) { } return null; }, autosave = () => { if (mode !== 'title') save(); };
setInterval(autosave, 10000); addEventListener('pagehide', autosave); document.addEventListener('visibilitychange', () => { if (document.hidden) autosave(); });
const snap = () => ({ v: 2, ch, prog, food, pop, eggs, brood, births, stats, kit: { ...kit }, paid, owed, far: max(far, ch), run: { ...run }, on: mode !== 'title' && !war.on });

/* ---------- chapters ---------- */
const PAL = [ // sky top, horizon, sun colour, strength, height, angle
  ['#6a9fc8', '#e8e0c4', '#ffe9bd', 3.2, .75, .8], ['#6a9fc8', '#e8e0c4', '#ffe9bd', 3.2, .8, .8], ['#659bc4', '#e6dfc8', '#fff0d0', 3.3, .9, .5], ['#5c97c6', '#e4dfc6', '#fff2d6', 3.5, 1, .3],
  ['#5f94bb', '#e8d6a8', '#ffe2a6', 3.4, .7, 1.1], ['#5a7fae', '#ffc27e', '#ffc07a', 3, .42, 1.9], ['#78a8cb', '#ece8da', '#fff4d8', 3.3, .95, .2], ['#6b5b9c', '#ff9a56', '#ff9e58', 3, .3, 2.3], ['#566672', '#8c979c', '#cdd8de', 1.15, .95, .6], ['#7ba4c4', '#efdcae', '#ffe2ac', 3.3, .62, 1.7], ['#7ba0bd', '#ead9b4', '#ffe0b0', 3.1, .6, 1.6], ['#8fa3b6', '#cdd7e0', '#eef3ff', 1.7, .5, 1.2], ['#6a9fc8', '#e8e0c4', '#ffe9bd', 3.2, .7, .8], ['#6496c0', '#f0dcae', '#ffe6b4', 3.4, .85, .9]];
/* light from the painted sky: the panorama tinted for the chapter, with the brightest parts and the sun pushed far above white */
tex.sky_c.generateMipmaps = false; tex.sky_c.minFilter = T.LinearFilter;
// the garden's day: when, sky top, horizon, light colour, strength, height, angle, how much night. Without colours it is the chapter's own daylight
const DAY = [[0], [.34], [.42, '#6b6aa8', '#ff9f5c', '#ffa25e', 2.7, .26, 2.1, 0], [.468, '#3c3f74', '#c8735c', '#ff7a48', .1, .07, 2.4, .3], [.476, '#28305c', '#7a6076', '#9db8ff', .1, .4, -.9, .5], [.52, '#101b42', '#34497c', '#a9c0ff', 2.3, .8, -.7, 1], [.78, '#101b42', '#34497c', '#a9c0ff', 2.3, .85, -.2, 1], [.818, '#28305c', '#6d5c7c', '#9db8ff', .1, .5, 0, .5], [.826, '#434c84', '#d98f7c', '#ff9468', .1, .07, 1.2, .3], [.88, '#7d94c4', '#ffc9a0', '#ffd0a0', 2.5, .3, 1.1, 0], [.96], [1]].map(([u, a, b, s, ...n]) => ({ u, c: a ? [C(a), C(b), C(s)] : null, n }));
const YEARLONG = 540, now = { a: C('#000'), b: C('#000'), s: C('#000'), n: [0, 0, 0, 0], u: -1 };
const hour = () => mode === 'title' || film.on ? -1 : war.on ? war.q ? war.q > 1 ? 1 : 1 - war.clock / ROUND : 0 : ch === FREE ? run.t / YEARLONG % 1 : ch === 3 ? min(1, .835 + run.t / 1200) : ch === 5 ? min(.6, .4 + run.t / 1100) : -1; // forage from dawn, fight the spider as night falls; a colony and a war see the whole day
const skyNow = () => { // where the light should be heading
  const p = film.on && film.i >= 0 ? YEAR[film.i][2](PAL) : PAL[ch], u = now.u = hour(); let i = 0; while (u > 0 && i < DAY.length - 2 && DAY[i + 1].u < u) i++; const A = DAY[i], B = DAY[i + 1], k = u <= 0 ? 0 : clamp((u - A.u) / (B.u - A.u), 0, 1), own = [p[3], p[4], p[5], 0];
  ['a', 'b', 's'].forEach((q, j) => { const o = C(p[j]); now[q].copy(u > 0 && A.c ? A.c[j] : o).lerp(u > 0 && B.c ? B.c[j] : o, k); }); const f = u > 0 && A.c ? A.n : own, t = u > 0 && B.c ? B.n : own; for (let j = 0; j < 4; j++) now.n[j] = lerp(f[j], t[j], k); return now;
};
let envCh = '', envOk = false, envRT = null, envGen = null;
const skyLight = () => {
  const u = now.u, key = film.on ? 'film' + film.i : ch + '|' + (u <= .34 || u >= .96 ? 0 : u > .52 && u < .78 ? 'n' : Math.round(u * 80)); if (!envOk || envCh === key) return; envCh = key; const a = now.a, n = C(PAL[0][0]), [str, e, g, dark] = now.n, sc = new T.Scene(), geo = new T.SphereGeometry(10, 48, 32);
  const m = new T.ShaderMaterial({ side: T.BackSide, uniforms: { m: { value: tex.sky_c }, a: { value: V(...['r', 'g', 'b'].map(q => clamp(a[q] / n[q], dark ? .22 : .4, 2))) }, lo: { value: 1 - .7 * dark }, s: { value: now.s.clone() }, d: { value: V(cos(g) * cos(e), sin(e), sin(g) * cos(e)) }, i: { value: str / 3.2 } },
    vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D m;uniform vec3 a,s,d;uniform float i,lo;varying vec3 p;void main(){vec3 n=normalize(p),c=pow(texture2D(m,vec2(atan(n.z,n.x)/6.28318+.5,asin(clamp(n.y,-1.,1.))/3.14159+.5)).rgb,vec3(2.2));
      float up=smoothstep(-.02,.05,n.y),k=max(dot(n,d),0.);c*=mix(vec3(.55*lo),a*(1.+1.8*smoothstep(.45,.95,c.r)),up);c+=s*i*(pow(k,120.)*9.+pow(k,10.)*.8)*up;gl_FragColor=vec4(c,1.);
      #include <encodings_fragment>
    }` });
  sc.add(new T.Mesh(geo, m)); envGen = envGen || new T.PMREMGenerator(gl); const rt = envGen.fromScene(sc, .02); geo.dispose(); m.dispose(); if (envRT) envRT.dispose(); envRT = rt; envTop = rt.texture;
};
const palNow = { a: C(PAL[0][0]), b: C(PAL[0][1]), s: C(PAL[0][2]), i: 3.2, e: .75, g: .8, n: 0 };
const teleport = (zone, x, z, h) => { P.zone = zone; P.x = x; P.z = z; P.h = camY = h; P.y = null; P.lock = true; camP = zone === 'top' ? .46 : 1.02; eyeP = -.06; trailLog.length = 0; near = null; camPos.set(0, -999, 0); };
const trailLog = [];
const hatch = () => teleport('nest', COCOON.x, COCOON.z, 2);
const FEET = [[7.6, 5.9], [-7.6, 5.9], [7.6, -6.4], [-7.6, -6.4]], lzAt = (x, z) => ({ x: lz.x + x * cos(lz.h) + z * sin(lz.h), z: lz.z - x * sin(lz.h) + z * cos(lz.h) }), footAt = i => lzAt(...FEET[i]);
const lizardSet = () => { // like weather(): matches prog, so it also works when a save is picked up
  workers.forEach(w => { if (w.st === 'squad') w.st = 'idle'; }); const on = ch === LIZARD; Object.assign(lz, { on, ...lz.spot, h: atan2(-lz.spot.x, -lz.spot.z), st: 'rest', t: 2, flick: 0, wait: 1, more: -1, yaw: 0, dip: 0, lick: 0, mark: -1, spray: 0, off: null, sp: 0, feet: FEET.map((_, i) => ({ hp: 8, pin: on && i < prog - 3 })) });
  if (on) for (let i = 0; i < min(3, prog); i++) rally(['pantry', 'nursery', 'queen'][i]);
};
const rally = k => { let n = 0; const r = ROOM[k]; for (const w of workers.filter(w => w.st !== 'squad').sort((a, b) => (a.zone === 'top') - (b.zone === 'top') || hypot(a.x - r[0], a.z - r[1]) - hypot(b.x - r[0], b.z - r[1]))) if (n < 6) { if (w.zone === 'top' || hypot(w.x - r[0], w.z - r[1]) > r[2] + 3) Object.assign(w, inRoom(k), { y: null }); Object.assign(w, { st: 'squad', path: null, then: null, carry: null, route: null, sq: workers.filter(q => q.st === 'squad').length, t: 0 }); n++; } };
const hitFoot = (i, k) => {
  const f = lz.feet[i]; if (!f || f.pin || lz.st === 'flee') return; f.hp -= k / diff('tough'); if (f.hp > 0) return; f.pin = true; if (lz.mark === i) lz.mark = -1; if (ch !== LIZARD || prog >= 7) return;
  sfx.good(); advance(); say(prog === 7 ? 'All four feet are pinned. Go for its face!' : 'Pinned! They will not let go. Next foot.', 4);
};
const slAt = (x, z) => ({ x: sl.x + x * cos(sl.h) + z * sin(sl.h), z: sl.z - x * sin(sl.h) + z * cos(sl.h) });
const slugSet = () => {
  workers.forEach(w => { if (w.st === 'swarm' || w.rush) { w.st = 'idle'; w.path = null; w.lift = 0; w.rush = false; } });
  Object.assign(sl, { on: ch === SLUG, x: ROOM.fresh[0] + .5, z: ROOM.fresh[1], h: -PI / 2, st: 'calm', t: 5, dry: min(prog, 4), hp: 120 * (1 - max(0, prog - 5) / 7), puff: 0, goo: 0, burst: 0, dead: 0 });
  if (sl.on && prog >= 5) summon(true);
};
const summon = now => { // everyone who can come, comes
  let n = 0; for (const w of workers) { if (n >= 26) break; Object.assign(w, { path: null, then: null, carry: null, route: null, sq: n++, rush: true, daze: 0 }); const join = () => { w.st = 'swarm'; w.rush = false; };
    if (now) { Object.assign(w, inRoom('fresh', .8), { y: null }); join(); } else go(w, [...homeward(w), ...nestPath(w.zone === 'top' ? { x: 0, z: 0 } : w, 'fresh')], join); }
};
const hitSlug = k => { if (!sl.on || sl.st === 'dead' || prog < 5) return; sl.hp -= k / diff('tough'); const p = min(12, 5 + floor((120 - sl.hp) / 120 * 7 + 1e-6)); if (p >= 12) { sl.st = 'dead'; food += 20; workers.forEach(w => { if (w.st === 'swarm') { w.st = 'idle'; w.t = rr(1, 6); w.lift = 0; } }); } while (prog < p && mode === 'play') advance(); };
const openSpot = (a, d) => { for (let i = 0; i < 60; i++) { const x = cos(a) * d, z = sin(a) * d; if (clear(x, z, 1) && !crowd(x, z, 1.5)) return { x, z }; a += .21; if (i % 8 === 7) d += 1.5; } return { x: cos(a) * d, z: sin(a) * d }; };
const weather = () => { // lay the weather stages out to match prog, whether just begun or picked up again
  wx.drops.length = 0; wx.told = false; wx.grub = null; larvae.forEach((l, i) => { l.held = false; l.dry = ch === FLOOD && i < prog - 3; if (l.dry) dryOff(l, i); else { l.x = l.hx; l.z = l.hz; } });
  wx.piles = ch === FLOOD ? [.6, 2.6, 4.7].map(a => openSpot(a, 21)) : [];
  wx.cold = ch === WINTER ? [1.2, 3.1, 5.2].map((a, i) => { const p = openSpot(a, 27 + i * 4), w = mk('worker', 'top', p.x, p.z); w.kind = 'numb'; if (i < prog - 3) warm(w, i); return w; }) : [];
};
const dryOff = (l, i) => { l.dry = true; l.held = false; l.x = -18 + (i % 3) * 2.1; l.z = 16.5 - (i % 3) * .6; };
const warm = (w, i) => { w.kind = 'worker'; w.safe = true; w.zone = 'nest'; w.x = -5 + i * 1.7; w.z = 50 - i * .5; w.y = null; w.h = .6; };
const begin = n => {
  if (NEEDS[n]) { hurry(NEEDS[n]); pump(); }
  ch = n; prog = 0; past = false; run = newRun(); stats.e3 = 0; stats.f3 = 0; P.carry = null; laid = []; near = null; alates.length = 0; P.energy = 100; lifeSeen = time; alarmT = 0;
  const want = n > 2 ? 1 : 0; if (dug !== want && !war.on) { dug = want; digAnim = want; nestM.shape(); roof.shape(); }
  if (n === 0 || n === FREE || n === FLOOD) hatch(); else if (mode === 'title' || n === 5 && P.zone === 'top') hatch();
  if (n === 0) { const w = workers.find(w => w.zone === 'nest') || workers[0]; w.zone = 'nest'; w.x = -20; w.z = 38; w.path = null; w.st = 'stay'; }
  else workers.forEach(w => { if (w.st === 'stay') w.st = 'idle'; });
  birds.forEach((b, i) => { b.on = n === 4; b.hp = 4; b.fly = 0; b.y = 0; b.x = PLANT.x + (i ? 9 : -7); b.z = PLANT.z + (i ? 5 : 9); });
  if (n === 4) eggs = max(eggs, 4);
  Object.assign(spider, n === 5 ? { on: true, x: 34, z: 24, st: 'come', hp: 40 } : { on: n === 3 || n === 4 || n === FREE, x: -68, z: 44, st: 'roam', hp: 20, t: 0 });
  if (n === 6) for (let i = 0; i < 4; i++) { const a = mk('alate', 'nest', 32 + cos(i * 1.6) * 3.4, 55 + sin(i * 1.6) * 3.4, i ? 1.35 : 1.6); a.st = 'wait'; alates.push(a); }
  weather(); lizardSet(); slugSet(); if (n === FREE || n === FLOOD) P.tint.copy(COL.pale);
  turnPage(n); save(); const c = CH[n]; card(`<p><b>${c.n}</b>, ${c.day.toLowerCase()}</p><h2 id="ch">${c.t}</h2><p>${c.b}</p>${war.on ? warCard() : `<p class="do">${c.d}</p>${n < FREE ? `<p class="aims">${starRow(n)} ${goalsOf(n).join(' · ')}</p>` : ''}${n ? '' : `<label>Difficulty <select id="cardhard">${LEVELS.map((t, i) => `<option value="${i}"${i === set.hard ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`}`}`, [[n ? 'Get to work' : 'Stand up']]);
  if (n === 0) $('cardhard').onchange = e => { setHard(+e.target.value); for (const o of e.target.options) o.defaultSelected = o.selected; $('card').querySelector('.aims').innerHTML = `${starRow(0)} ${goalsOf(0).join(' · ')}`; };
};
const metres = u => { const m = u * .0017; return m < 1 ? Math.round(m * 100) + ' cm' : m.toFixed(1) + ' m'; };
const advance = (k = 1) => {
  prog += k; if (prog < CH[ch].need || mode !== 'play') return;
  prog = CH[ch].need; sfx.good();
  if (ch === 7) { learn('end'); finishRun(7); past = true; return ending(); } if (ch === FREE) { if (!stats.won) { stats.won = 1; learn('many'); won.film = true; keepWon(); seasons(); } return; }
  mode = 'wait'; past = true; say(['She smells like home.', 'The brood is safe and fed.', 'A new room, one mouthful at a time.', 'The pantry is filling up.', 'The herd is safe.', 'The spider runs. The colony holds.', 'They are gone. You will never see them again.', '', 'The rain stops. The wall held, and every larva is dry.', 'It drops its own tail and runs! The tail will feed the colony for weeks.', 'The slug goes still. Hundreds of meals, and every ant had a bite.', 'One warm ball, one slow heartbeat. Then the snow melts.'][ch], 2.6);
  waitT = 2.4;
};
let waitT = 0;
const setHard = n => { set.hard = clamp(n | 0, 0, 2); try { localStorage.setItem('ant-set', JSON.stringify(set)); } catch (e) { } };
const onward = () => { if (ch === 7) { pop++; begin(FLOOD); } else begin(ch + 1); };
const offers = () => { const k = Object.keys(UPS), a = paid.length * 5 % 6; return k.map((_, i) => k[(a + i * (i % 2 ? 5 : 1) + 6) % 6]).concat(k).filter((q, i, L) => kit[q] < 2 && L.indexOf(q) === i).slice(0, 3); }; // the same three until one is chosen
const report = () => { // how the stage went, then one improvement for the colony
  const c = CH[ch], G = goalsOf(ch, run.hard), N = run.now || [false, false, false], keep = starsOf(ch), up = owed > 0 ? offers() : [];
  card(`<p><b>${c.n}</b>, ${LEVELS[run.hard]}</p><h2 id="ch">${countStars(ch) === 3 ? 'All three stars' : 'Chapter done'}</h2><ul class="goals">${G.map((t, i) => `<li class="${keep[i] ? 'on' : ''}"><span class="stars" aria-hidden="true">${keep[i] ? '★' : '<i>★</i>'}</span><span>${t}<small>${N[i] ? 'Done' : keep[i] ? 'Done before' : i === 0 ? run.whole ? `You took ${clockOf(run.t)}` : 'Only counts when you play the chapter in one go' : i === 1 ? run.whole ? SAFE.has(ch) ? run.lost ? 'You did not survive' : `You were hit ${run.hurt} ${run.hurt === 1 ? 'time' : 'times'}` : `You went down to ${max(0, floor(run.low))}` : 'Only counts when you play the chapter in one go' : 'There is more to find. Look in the journal for hints'}</small></span></li>`).join('')}</ul>${up.length ? '<p class="do">Choose one improvement for your colony. It also counts in a colony war.</p>' : ''}`,
    up.length ? up.map(k => [`${UPS[k][0]}${kit[k] ? ' 2' : ''}|${UPS[k][1]}`, () => { kit[k]++; owed--; sfx.good(); save(); if (owed > 0 && offers().length) report(); else onward(); }])
      : [[`Next: ${CH[ch === 7 ? FLOOD : ch + 1].n}`, onward], ['Play it again', () => begin(ch)], ...(far > ch + 1 ? [[`Back to ${CH[far].n.toLowerCase()}`, () => begin(far)]] : [])]);
  if (up.length) { $('card').className = 'ups'; const B = [...$('card').querySelectorAll('.row:last-child button')]; for (const b of B) { const [t, d] = b.textContent.split('|'); b.replaceChildren(t, Object.assign(document.createElement('small'), { textContent: d })); b.className = ''; b.disabled = true; } setTimeout(() => { for (const b of B) b.disabled = false; if (padCard() === $('card') && B[0].isConnected) B[0].focus({ preventScroll: true }); }, 500); } // a moment's wait, so a key press left over from the game chooses nothing
};
/* the colony through a year: a short film when it reaches 60 ants */
const YEAR = [
  ['Spring', s => `You moved ${s.eggs} ${s.eggs === 1 ? 'egg' : 'eggs'} and fed ${s.fed} ${s.fed === 1 ? 'larva' : 'larvae'}. They are the workers you see now.`, PALS => PALS[0]],
  ['Summer', s => `You carried ${s.food} ${s.food === 1 ? 'load' : 'loads'} home and walked ${metres(s.far)}. Your trails led the others to food.`, PALS => PALS[3]],
  ['Autumn', s => `You moved ${s.soil} ${s.soil === 1 ? 'pellet' : 'pellets'} of soil. The nest is deeper and safer for it.`, () => ['#8fa6bd', '#f0c890', '#ffc987', 2.7, .4, 1.2]],
  ['Winter', () => 'The garden is white and silent. Far below, the whole colony sleeps around its queen.', PALS => PALS[11]],
  ['Spring again', () => `${pop} ants wake up. None of them will remember you, but everything you did is still here.`, () => ['#7d94c4', '#ffc9a0', '#ffd0a0', 2.6, .34, .9]]];
const film = { on: false, t: 0, i: -1, back: null }, SCENE = 8; // back: watched again from the title, so the saved colony is put back as it was
const seasons = () => {
  mode = 'film'; Object.assign(film, { on: true, t: 0, i: -1 }); hideMe = true; P.carry = null; spider.on = false; snd.gap = 0; if (locked()) document.exitPointerLock(); keys.clear(); stick.x = stick.y = 0; teleport('top', 5, 9, 0); mow(0, 0, 27); $('hud').hidden = true; $('film').hidden = false; $('fskip').focus({ preventScroll: true });
};
const filmTick = dt => {
  film.t += dt; const i = min(YEAR.length, floor(film.t / SCENE)); if (i === film.i) return; if (i >= YEAR.length) return filmEnd(); film.i = i; $('fname').textContent = YEAR[i][0]; $('ftext').textContent = YEAR[i][1](stats);
  workers.forEach((w, k) => { if (w.st === 'fight') w.st = 'idle'; if (i === 3 && w.zone === 'top') Object.assign(w, inRoom('queen', .7), { y: null, st: 'idle', path: null, then: null, carry: null, route: null, t: 9 }); else if (i !== 3 && k % 3 === 0 && w.zone === 'nest' && !w.path) { const a = Math.random() * 7, d = rr(5, 15); Object.assign(w, { zone: 'top', x: cos(a) * d, z: sin(a) * d, y: null }); } });
};
const filmEnd = () => {
  if (!film.on) return; film.on = false; resize(); hideMe = false; regrow(); $('film').hidden = true; $('hud').hidden = false; mode = 'play'; if (film.back) { const k = film.back.k; quit(); film.back = null; kept = k; try { k ? localStorage.setItem('ant-life', k) : localStorage.removeItem('ant-life'); } catch (e) { } offer(); return; } const s = stats, item = (v, l) => `<div><dt>${l}</dt><dd>${v}</dd></div>`, ups = Object.keys(UPS).filter(k => kit[k]).map(k => UPS[k][0].toLowerCase() + (kit[k] > 1 ? ' 2' : ''));
  card(`<h2 id="ch">The colony goes on</h2><p>You lived many small lives, and the nest outlived every one. This is what they added up to.</p><dl>${item(pop, 'Ants in the nest')}${item(s.food, 'Loads carried home')}${item(s.eggs, 'Eggs moved')}${item(s.fed, 'Larvae fed')}${item(s.soil, 'Soil moved')}${item(metres(s.far), 'Walked, life size')}${item(s.lost, 'Lives lost')}${item(`${jr.finds.size} of ${Object.keys(FINDS).length}`, 'Discoveries')}${item(`${sumStars()} of ${FREE * 3}`, 'Stars')}</dl>${ups.length ? `<p>Improvements: ${ups.join(', ')}.</p>` : ''}`, [['Keep playing', () => { }], ['Chapters', () => { pause(); openCh(); }], ['Quit to title', quit]]);
};
$('fskip').onclick = filmEnd;
addEventListener('keydown', e => { if (mode !== 'film' || !['Escape', 'KeyP', 'KeyE'].includes(e.code)) return; e.stopPropagation(); filmEnd(); }, true);
const ending = () => {
  const s = stats, item = (v, l) => `<div><dt>${l}</dt><dd>${v}</dd></div>`;
  card(`<h2 id="ch">One small life</h2><p>The larva eats. You tuck your legs in beside the warm brood and do not get up again. Soon a nestmate will carry you out, and someone younger will take your trail.</p><dl>${item(s.eggs, 'Eggs moved')}${item(s.fed, 'Larvae fed')}${item(s.soil, 'Pellets dug')}${item(s.food, 'Loads carried home')}${item(s.met, 'Nestmates touched')}${item(metres(s.far), 'Walked, life size')}</dl><p class="do">The larva you just fed will be a worker by summer.</p>`,
    [['See your stars', report]]);
};
const die = () => {
  stats.lost++; run.lost++; pop = max(8, pop - 1); sfx.hurt(); rumble(500, .7); const c = P.carry; P.carry = null; laid = []; sl.goo = 0; if (wx.grub) { wx.grub.held = false; wx.grub = null; } wx.cold.forEach(w => w.held = false); wx.drops.length = 0;
  card(`<h2 id="ch">You did not make it</h2><p>${c ? 'What you were carrying is lost. ' : ''}In a garden, foragers often live only a few weeks once they start going outside. The colony does not stop: another ant picks up the same job.</p>`, [['Wake as another worker', () => { hatch(); P.energy = 100; if (ch === 5) Object.assign(spider, { x: 34, z: 24, st: 'come' }); alates.forEach(a => { if (a.st === 'follow') { a.st = 'wait'; a.zone = 'nest'; a.x = 32 + rr(-3, 3); a.z = 55 + rr(-3, 3); a.y = null; } }); if (ch === 7) prog = 0; workers.forEach(w => { if (w.st === 'squad') Object.assign(w, { zone: 'nest', x: COCOON.x + rr(-4, 4), z: COCOON.z + rr(-4, 4), y: null }); }); }]]);
};

/* ---------- what you can do right here ---------- */
let near = null;
const stored = who => {
  food++; births++; if (births >= 4) { births = 0; pop++; addWorker(); if (ch === FREE) { prog = pop - 1; advance(); } }
  if (ch === 3) advance();
};
const spots = () => {
  if (war.on) return warSpots();
  const o = [], add = (x, z, r, pr, label, act) => { const d = hypot(P.x - x, P.z - z); if (d < r) o.push({ d, pr, label, act }); }, c = P.carry;
  const take = (k, col) => { P.carry = k; P.ccol = col || null; P.own = false; sfx.pick(); };
  if (P.zone === 'nest') {
    if (ch === 0 && prog === 1) add(queen.x, queen.z, 7, 0, 'Greet the queen', () => { sfx.touch(); say('Your mother. She laid every egg in this nest.'); advance(); });
    if (!c && eggs > 0 && (ch === FREE || ch === 1 && stats.e3 < 3)) add(EGGS.x, EGGS.z, 3.6, 1, 'Pick up an egg', () => { eggs--; take('egg'); });
    if (c === 'egg') add(ROOM.nursery[0], ROOM.nursery[1], 8, 1, 'Settle the egg in', () => { P.carry = null; brood = min(brood + 1, 22); stats.eggs++; sfx.drop(); if (ch === 1 && stats.e3 < 3) { stats.e3++; advance(); } });
    if (c === 'food' || c === 'dew') {
      for (const l of larvae) if (l.hungry || ch === 7) add(l.x, l.z, 3, 0, 'Feed the larva', () => { P.carry = null; l.hungry = false; l.t = rr(50, 90); l.s = min(1.35, l.s + .1); stats.fed++; sfx.drop(); if (ch === 1 && stats.e3 >= 3) advance(); if (ch === 7 && prog >= 1) advance(); });
      if (P.own) { if (ch === FREE) add(STORE.x, STORE.z, 5, 6, 'Put it back', () => { P.carry = null; food++; sfx.drop(); }); }
      else if (ch !== 7) add(STORE.x, STORE.z, 6, 1, 'Store it', () => { P.carry = null; sfx.drop(); stats.food++; if (ch === WINTER && prog < 3) advance(); if (ch === 4 && c === 'dew' && prog >= 2) advance(); stored(); for (let i = 0; i < kit.carry && mode === 'play'; i++) stored(); });
    }
    if (!c && food > 0 && ch > 0) {
      if (P.energy < 80) add(STORE.x, STORE.z, 5, 0, 'Eat', () => { food--; P.energy = 100; sfx.pick(); });
      else if (ch === 1 ? stats.e3 >= 3 : ch === FREE) add(STORE.x, STORE.z, 5, 1, 'Take food', () => { food--; take('food'); P.own = true; });
    }
    if (!c && ch === 2 && prog + (0) < 4 && dug < 1) { const e = digEnd(); add(e.x, e.z, 4.2, 0, 'Bite out a pellet', () => { P.bite = .25; dug = min(1, dug + .25); sfx.dig(); take('soil'); }); }
    if (ch === FLOOD) {
      if (!c && prog >= 3 && prog < 6) for (const l of larvae) if (!l.dry) add(l.x, l.z, 3.2, 0, 'Pick up the larva', () => { take('grub'); l.held = true; wx.grub = l; });
      if (c === 'grub') add(ROOM.pantry[0], ROOM.pantry[1], 7.5, 0, 'Put it down in the dry', () => { P.carry = null; dryOff(wx.grub, prog - 3); wx.grub = null; sfx.drop(); advance(); if (prog === 6) say('The babies are dry. Now get the water out.', 5); });
      if (!c && prog >= 6 && prog < 8) add(0, 47, 6, 0, 'Drink the flood water', () => { sfx.splash(.09); take('water'); });
    }
    if (ch === LIZARD && prog < 3) { const k = ['pantry', 'nursery', 'queen'][prog], q = ROOM[k]; add(q[0], q[1], 7.5, 0, 'Rally the nestmates', () => { sfx.alarm(); ring = .01; rally(k); advance(); say(prog === 3 ? 'Eighteen ants at your back. Up to the garden!' : 'Six more fall in behind you.', 4); }); }
    if (ch === SLUG && sl.st !== 'dead') {
      if (!c && prog < 4) add(14, 54, 3.6, 0, 'Pick up dry soil', () => { sfx.dig(); take('soil'); });
      const near = min(...[-4, -1.5, 1.5, 4].map(z => dist(P, slAt(0, z)))), at = (r, pr, label, act) => { if (near < r) o.push({ d: near, pr, label, act }); };
      if (c === 'soil') at(4.6, -1, 'Drop soil on the slime', () => { P.carry = null; P.bite = .25; stats.soil++; sl.dry++; sfx.drop(); advance(); if (prog === 4) say('The slime is dry and crumbly. Now, everyone!', 4); });
      if (prog === 4) at(8, -1, 'Call the swarm', () => { sfx.alarm(); ring = .01; summon(); advance(); say('The whole nest smells the alarm. Here they come!', 4); });
      if (!c && prog < 4) at(4, 4, 'Bite the slug', () => { if (P.bite > 0) return; P.bite = .25; sfx.splash(.06); sl.goo = 1.2; say('Slime glues your jaws shut. Dry it with soil first.'); });
      if (prog >= 5) at(4.4, -2, 'Bite the slug', () => { if (P.bite > 0) return; P.bite = .25; sfx.bite(); hitSlug(jawsNow()); });
    }
    if (ch === WINTER) {
      if (c === 'sister') add(ROOM.queen[0], ROOM.queen[1], 10, 0, 'Lay her in the warm', () => { P.carry = null; const i = wx.cold.findIndex(w => w.held); wx.cold[i].held = false; warm(wx.cold[i], i); sfx.drop(); say('Her legs twitch. She is thawing out.'); advance(); if (prog === 6) say('Everyone is in. Now shut the winter out.', 5); });
      if (!c && prog >= 6 && prog < 9) add(1, 14, 3.4, 0, 'Pick up loose soil', () => { sfx.dig(); take('soil'); });
      if (c === 'soil') add(0, 0, 6, 0, 'Plug the door', () => { P.carry = null; P.bite = .25; stats.soil++; sfx.drop(); advance(); if (prog === 9) say('The door is shut. It is already warmer.', 5); });
      if (prog === 9) add(queen.x, queen.z, 7.5, 0, 'Join the huddle', () => { sfx.touch(); advance(); });
    }
    for (const a of alates) if (a.st === 'wait') add(a.x, a.z, 4, 0, 'Call the winged ant', () => { a.st = 'follow'; sfx.touch(); });
  } else {
    if (!c && ch !== FLOOD && ch !== LIZARD && !(ch === WINTER && prog >= 3)) for (const s of sources) if (s.amt > 0) add(s.x, s.z, s.r + 3, 1, 'Take a piece of ' + s.name, () => { s.amt--; placeSource(s); take('food', s.col); laid = [{ x: P.x, z: P.z, zone: 'top' }]; laid.src = s; P.bite = .25; if (ch === 7 && prog < 1) advance(); });
    if (!c && ch >= 4 && ch !== 7 && ch !== FLOOD && ch !== LIZARD && ch !== WINTER) add(PLANT.x, PLANT.z, 5.6, 1, 'Stroke an aphid', () => { sfx.touch(); take('dew'); });
    if (ch === FLOOD) {
      if (!c && prog < 3) for (const q of wx.piles) add(q.x, q.z, 3.6, 0, 'Pick up a soil crumb', () => take('soil'));
      if (c === 'soil') add(0, 0, 7, 0, 'Press it onto the wall', () => { P.carry = null; P.bite = .25; stats.soil++; sfx.drop(); advance(); if (prog === 3) say('The wall is up, but water is rising through the soil below!', 5); });
      if (c === 'water' && hypot(P.x, P.z) > 7) o.push({ d: 0, pr: 0, label: 'Spit it out', act: () => { P.carry = null; sfx.splash(.09); advance(); } });
    }
    if (lz.on && lz.st !== 'flee' && prog >= 3) {
      const nip = f => () => { if (P.bite > 0) return; P.bite = .25; sfx.bite(); f(); };
      if (prog < 7) for (let i = 0; i < 4; i++) { const q = footAt(i); if (!lz.feet[i].pin) add(q.x, q.z, 4.6, -2, 'Bite its toes', nip(() => { lz.mark = i; hitFoot(i, jawsNow()); })); }
      const m = lzAt(sin(lz.yaw) * 6, 8.6 + cos(lz.yaw) * 6); if (prog >= 7 && prog < 9 && lz.st !== 'reel') add(m.x, m.z, 8, -2, 'Spray acid at its face', () => { P.bite = .25; lz.spray = .6; lz.st = 'reel'; lz.t = 1.9; sfx.splash(.09); beep(1400, .4, 'sawtooth', .03, 300); knock(atan2(P.x - m.x, P.z - m.z), 0); say(prog === 7 ? 'It shuts its eyes and thrashes! Once more.' : 'It cannot see. Get to the tail!', 4); advance(); });
      if (prog === 9) { const q = lzAt(0, -12); add(q.x, q.z, 6, -2, 'Bite the tail', () => { P.bite = .25; sfx.bite(); rumble(400, 1); lz.off = { x: lz.tail.position.x, z: lz.tail.position.z, h: lz.h, t: 0 }; lz.st = 'flee'; food += 15; workers.forEach(w => { if (w.st === 'squad') { w.st = 'idle'; w.t = rr(2, 5); } }); advance(); }); }
      if (prog < 7) for (const z of [-5, 0, 5]) { const q = lzAt(0, z); add(q.x, q.z, 5.4, 4, 'Bite its scales', nip(() => say('Your jaws slide off. The toes are softer.'))); }
    }
    if (ch === WINTER && !c && prog >= 3 && prog < 6) for (const w of wx.cold) if (!w.safe && !w.held) add(w.x, w.z, 3.6, 0, 'Pick up your frozen sister', () => { take('sister'); w.held = true; });
    if (c === 'soil' && ch !== FLOOD && ch !== WINTER && hypot(P.x, P.z) > 8) o.push({ d: 0, pr: 1, label: 'Drop the soil', act: () => { pellets.push({ x: P.x + sin(P.h) * 1.7, z: P.z + cos(P.h) * 1.7, s: rr(.5, .7) }); P.carry = null; stats.soil++; sfx.drop(); if (ch === 2) advance(); } });
    for (const b of birds) if (b.on && !b.fly) add(b.x, b.z, 4.4, -1, 'Bite the ladybird', () => { P.bite = .25; sfx.bite(); b.x += sin(P.h) * 1.6; b.z += cos(P.h) * 1.6; if ((b.hp -= jawsNow() / diff('tough')) <= 0) { b.fly = .01; if (ch === 4) advance(); } });
    if (spider.on && spider.st !== 'flee') add(spider.x, spider.z, 6.4, -2, 'Bite the spider', () => { if (P.bite > 0) return; P.bite = .25; sfx.bite(); hitSpider(jawsNow()); });
  }
  for (const w of workers) if (w.zone === P.zone && !(ch === 0 && prog === 1)) add(w.x, w.z, 2.8, 5, 'Touch antennae', () => {
    sfx.touch(); stats.met++; w.h = atan2(P.x - w.x, P.z - w.z); if (w.st === 'idle') w.t = 2; if (ch === 0 && prog < 1) { say('She passes you a drop of food, mouth to mouth. Ants share a stomach this way.', 5); P.energy = 100; advance(); return; }
    if (P.energy < 85 && time - (w.gave || -99) > 30) { w.gave = time; P.energy = min(100, P.energy + 25); say('She shares a drop of food with you.'); } else say(FACT[floor(Math.random() * FACT.length)]);
  });
  return o.sort((a, b) => a.pr - b.pr || a.d - b.d)[0] || null;
};
const act = () => { if (mode === 'play' && near) { const n = near; near = null; n.act(); learn(n.label.startsWith('Take a piece') ? 'strong' : DEED[n.label]); if (stats.met >= 5) learn('smell'); if (mode === 'play') near = spots(); } };
const alarm = () => {
  if (mode !== 'play' || P.zone !== 'top' || alarmT > 0 || !spider.on || $('alarm').hidden) return;
  alarmT = 9; ring = .01; sfx.alarm(); say('Alarm scent! Nestmates are coming.'); learn('alarm');
  let n = 0; for (const w of workers) if (n < 16 && w.st !== 'stay') { n++; if (w.zone === 'nest') { w.zone = 'top'; w.x = rr(-2, 2); w.z = rr(-2, 2); w.y = null; } w.carry = null; w.path = null; w.st = 'fight'; w.t = rr(0, 6); }
};
const hitSpider = k => {
  if (!spider.on || spider.st === 'flee') return; spider.hp -= k / diff('tough'); if (ch === 5) prog = clamp((40 - spider.hp) / 2, 0, 19.9);
  if (spider.hp <= 0) { spider.st = 'flee'; spider.t = 6; workers.forEach(w => { if (w.st === 'fight') { w.st = 'idle'; w.t = 1; } }); if (ch === 5) { prog = 19; advance(); } else say('The spider has had enough.'); }
};

/* ---------- movement ---------- */
let LIMIT = 98;                                             // how far from the middle anybody can walk
const push = a => {
  if (a.zone === 'nest') { for (let i = 0; i < 3; i++) { const d = nestD(a.x, a.z) + .75; if (d <= 0) break; const e = .3, gx = nestD(a.x + e, a.z) - nestD(a.x - e, a.z), gz = nestD(a.x, a.z + e) - nestD(a.x, a.z - e), l = hypot(gx, gz) || 1; a.x -= gx / l * d * .8; a.z -= gz / l * d * .8; } return; }
  const near = blockers.get(cell(a.x, a.z)); if (near) for (const b of near) if (!b.o || !b.o.off) out(a, b.x, b.z, b.r + .55);
  for (const s of sources) if (s.amt > 0) out(a, s.x, s.z, s.r * (.45 + .55 * s.amt / s.max) * .95 + .6);
  const d = hypot(a.x, a.z); if (d > LIMIT) { a.x *= LIMIT / d; a.z *= LIMIT / d; }
};
const out = (a, x, z, r) => { const dx = a.x - x, dz = a.z - z, d = hypot(dx, dz); if (d < r) { if (d < .01) { a.x += r; return; } const k = r - d; a.x += (dx - dz * .6) / d * k; a.z += (dz + dx * .6) / d * k; } };
/* a squad in full armour wanders about behind the ant on the title screen */
const steel = [];
const drawSteel = (t, dt) => {
  const spot = (a, jump) => { a.ga = jump ?? clamp(a.ga + rr(-1, 1), 1.15, 5.15); const g = atan2(P.x, P.z) + a.ga, d = rr(6, 9); a.gx = sin(g) * d; a.gz = cos(g) * d; a.wait = rr(.4, 3); a.left = 9; }; // round the rim of the nest, never down the hole
  if (!steel.length) for (let i = 0; i < 9; i++) { const a = mk('worker', 'top', 0, 0, rr(.95, 1.2)); a.hive = { lvl: 5 }; a.paint = PAINT[i % 5].c; spot(a, 1.2 + i * .48); a.x = a.gx; a.z = a.gz; spot(a); steel.push(a); }
  if (P.zone !== 'top') return; dt = min(dt, .05);
  for (const a of steel) {
    if (dist(a, P) > 24) { spot(a, rr(1.2, 5.1)); a.x = a.gx; a.z = a.gz; a.y = null; spot(a); }
    const d = hypot(a.gx - a.x, a.gz - a.z); a.bite = max(0, a.bite - dt); a.left -= dt;
    if (!calm && d > .7 && a.left > 0) walk(a, a.gx, a.gz, 2.6, dt); else { gait(a, 0, dt); if (!calm && (a.wait -= dt) < 0) { if (Math.random() < .5) a.bite = .25; spot(a); } }
    out(a, P.x, P.z, 3); out(a, 0, 0, 5.4); for (const b of steel) if (b !== a) out(a, b.x, b.z, 1.7); drawAnt(a, t);
  }
};
const walk = (a, tx, tz, sp, dt) => { const h = atan2(tx - a.x, tz - a.z), df = wrap(h - a.h); a.h += clamp(df, -7 * dt, 7 * dt); const v = sp * max(.12, cos(min(abs(df), 1.5))); a.x += sin(a.h) * v * dt; a.z += cos(a.h) * v * dt; gait(a, v, dt); push(a); };
const gait = (a, v, dt) => { a.amp = lerp(a.amp, clamp(v / 4, 0, 1), min(1, dt * 10)); a.ph += v * dt * 2.6 / a.size; };

const forage = (w, r) => {
  const outp = r.pts.slice().reverse().map(p => ({ x: p.x + rr(-.6, .6), z: p.z + rr(-.6, .6), zone: 'top' })); w.route = r;
  const take = () => {
    if (r.src.amt <= 0) { r.s = min(r.s, .1); w.route = null; w.st = 'idle'; w.t = 1; return; }
    r.src.amt--; placeSource(r.src); w.carry = 'food'; w.ccol = r.src.col; w.bite = .25;
    go(w, [...r.pts.map(jit), ...homeward(w), ...nestPath({ x: 0, z: 0 }, 'pantry'), inRoom('pantry', .4)], () => { w.carry = null; w.route = null; r.s = min(1, r.s + .1); stored(); w.st = 'idle'; w.t = .4; });
  };
  go(w, w.zone === 'top' ? [{ x: 0, z: 7, zone: 'top' }, ...outp] : [...nestPath(w, 'ent'), { x: 0, z: 0, zone: 'top' }, ...outp], take);
};
const think = (w, dt) => {
  w.bite = max(0, w.bite - dt);
  if (w.st === 'swarm') { // some climb on top, the rest bite round the edge
    if ((w.daze -= dt) > 0) { gait(w, 0, dt); return; } const up = w.sq % 3 === 0, zz = ((w.sq * 2.63) % 9) - 4.5, side = w.sq % 2 ? 1 : -1, q = slAt(up ? side * .35 : side * (3.1 - abs(zz) * .14), zz), l = hypot(q.x - w.x, q.z - w.z);
    if (sl.st === 'swell' && w.sq % 4) { w.lift = 0; walk(w, w.x * 2 - sl.x, w.z * 2 - sl.z, 7, dt); return; }
    if (l > .8) walk(w, q.x, q.z, clamp(l * 3, 4, 12), dt); else { w.h = up ? sl.h + side : atan2(sl.x - w.x, sl.z - w.z); gait(w, 0, dt); if (w.bite <= 0 && Math.random() < dt * 1.1) { w.bite = .25; hitSlug(.3); } }
    w.lift = up && l < 1.6 ? (2.32 - abs(zz) * .27) * (1 + sl.puff * .38) : 0; return;
  }
  if (w.st === 'squad') { // follow the leader, hold a pinned foot, or pile onto the one being bitten
    let q = null, d = 2.2; const a = w.sq * 2.4, top = w.zone === 'top' && lz.on; if (w.zone !== P.zone) { gait(w, 0, dt); return; }
    if (top) { const i = lz.mark >= 0 ? lz.mark : w.sq % 3 && lz.feet[w.sq % 4].pin ? w.sq % 4 : -1; if (i >= 0) { q = footAt(i); q.i = i; } }
    if (!q) { q = w.zone === 'nest' ? trailLog[max(0, trailLog.length - 4 - w.sq * 2)] || P : { x: P.x - sin(P.h) * 5 + cos(a) * (2 + w.sq * .22), z: P.z - cos(P.h) * 5 + sin(a) * (2 + w.sq * .22) }; d = 0; }
    const x = q.x + sin(a) * d, z = q.z + cos(a) * d, l = hypot(x - w.x, z - w.z);
    if (l > (d ? .7 : 1.6)) walk(w, x, z, clamp(l * 2, 5, 14), dt); else { if (d) { w.h = atan2(q.x - w.x, q.z - w.z); if (w.bite <= 0 && Math.random() < dt * 1.1) { w.bite = .25; hitFoot(q.i, .35); } } gait(w, 0, dt); } return;
  }
  if (w.st === 'fight') {
    w.t -= dt; if (!spider.on || spider.st === 'flee' || w.t < -40) { w.st = 'idle'; w.t = 1; return; }
    const a = w.id * 2.4 + time * .25, tx = spider.x + sin(a) * 3.8, tz = spider.z + cos(a) * 3.8;
    if (hypot(tx - w.x, tz - w.z) > 1.2) walk(w, tx, tz, 11, dt); else { w.h = atan2(spider.x - w.x, spider.z - w.z); gait(w, 0, dt); if (w.bite <= 0 && Math.random() < dt * .8) { w.bite = .25; hitSpider(.22); } } return;
  }
  if (w.st === 'walk') {
    const p = w.path[0]; w.tt += dt;
    if (!p) { const f = w.then; w.st = 'idle'; w.t = 1; w.path = null; f && f(); return; }
    if (p.zone !== w.zone) { w.zone = p.zone; w.x = p.x; w.z = p.z; w.y = null; w.path.shift(); w.tt = 0; return; }
    const end = w.path.length === 1; if (hypot(p.x - w.x, p.z - w.z) < (end ? .9 : 1.9) || w.tt > 14) { w.path.shift(); w.tt = 0; } else walk(w, p.x, p.z, w.spd * (w.rush ? 2 : w.route ? 1.5 : 1) * (w.carry ? .9 : 1), dt);
    return;
  }
  gait(w, 0, dt); if (w.st === 'stay') { w.h = atan2(P.x - w.x, P.z - w.z); return; }
  if ((w.t -= dt) > 0) return;
  const r = routes.find(r => r.s > .12 && r.src.amt > 0 && workers.filter(q => q.route === r).length < 3 + r.s * 13);
  const foul = ch === FLOOD || ch === WINTER;
  if (r && ch !== FLOOD && !(ch === WINTER && prog >= 3) && Math.random() < .75) return forage(w, r);
  if (w.zone === 'top') {
    if (foul || Math.random() < .35) return go(w, [...homeward(w), ...nestPath({ x: 0, z: 0 }, 'a')], null);
    const a = Math.random() * 7, d = rr(9, 32); w.t = rr(.5, 3); return go(w, [{ x: cos(a) * d, z: sin(a) * d, zone: 'top' }], null);
  }
  const q = Math.random();
  if (ch === FLOOD && q < .6) return go(w, [...nestPath(w, 'nursery'), inRoom('nursery', .5)], () => { w.carry = 'egg'; go(w, [...nestPath(w, 'pantry'), inRoom('pantry', .5)], () => { w.carry = null; w.t = rr(.5, 2); }); });
  if (ch === WINTER && prog >= 3) return go(w, [...nestPath(w, 'queen'), inRoom('queen', .75)], () => { w.t = rr(20, 50); });
  if (q < .2 && !foul) return go(w, [...nestPath(w, 'ent'), { x: 0, z: 0, zone: 'top' }, { x: rr(-9, 9), z: rr(8, 14), zone: 'top' }], null);
  if (q < .45) return go(w, [...nestPath(w, 'pantry'), inRoom('pantry', .4)], () => { w.carry = 'food'; w.ccol = COL.food; go(w, [...nestPath(w, 'nursery'), inRoom('nursery', .5)], () => { w.carry = null; w.t = rr(1, 4); }); });
  const k = ['pantry', 'nursery', 'queen', 'cocoon', dug >= 1 ? 'fresh' : 'nursery'][floor(Math.random() * 5)];
  go(w, [...nestPath(w, k), inRoom(k)], () => { w.t = rr(1, 6); });
};
const poseSpider = (s, sp, dt) => {
  s.ph += sp * dt * .9;
  const rear = s.st === 'rear' ? 1 : 0; s.rear = lerp(s.rear || 0, rear, min(1, dt * 9));
  s.g.position.set(s.x, topY(s.x, s.z), s.z); s.g.rotation.set(-s.rear * .3, s.h, 0, 'YXZ');
  s.legs.forEach((l, i) => { const ph = s.ph + ((l.r + l.j) % 2) * PI, k = clamp(sp / 4, 0, 1), sw = sin(ph) * .3 * k + l.base; l.rotation.set(0, l.j ? PI - sw : sw, max(0, cos(ph)) * .25 * k + (l.r === 0 ? s.rear * .8 : 0), 'YXZ'); });
};
const tickSpider = dt => {
  const s = spider; s.g.visible = s.on; if (!s.on) return; s.t -= dt; let sp = 0; const pd = P.zone === 'top' ? dist(P, s) : 999, home = hypot(s.x, s.z);
  const to = (x, z, v) => { const h = atan2(x - s.x, z - s.z), df = wrap(h - s.h); s.h += clamp(df, -3.2 * dt, 3.2 * dt); sp = v * max(.2, cos(min(1.5, abs(df)))); };
  if (s.st === 'flee') { to(s.x * 3, s.z * 3, 17); if (home > 118) { s.on = ch === FREE; s.x = -68; s.z = 44; s.hp = 20; s.st = 'roam'; } }
  else if (s.st === 'rear') { s.h += clamp(wrap(atan2(P.x - s.x, P.z - s.z) - s.h), -1.6 * dt, 1.6 * dt); if (s.t < 0) { s.st = 'dash'; s.t = .38; s.hit = false; } }
  else if (s.st === 'dash') { sp = 27; if (!s.hit && pd < (fps ? 5.6 : 3.9)) { s.hit = true; harm(26); sfx.hurt(); rumble(260, .9); hurt = 1; P.kx = sin(s.h) * 26; P.kz = cos(s.h) * 26; say('Hit! Step aside when it rears up.'); } if (s.t < 0) { s.st = 'rest'; s.t = 1.7; } }
  else if (s.st === 'rest') { if (s.t < 0) s.st = ch === 5 ? 'come' : 'hunt'; }
  else {
    const hunt = ch === 5 ? pd < 60 : pd < 22 && home > 24 && ch !== 4;
    if (hunt) { if (pd > 7) to(P.x, P.z, ch === 5 ? 6.5 : 7.5); else to(P.x, P.z, 0); if (pd < 9.5 && abs(wrap(atan2(P.x - s.x, P.z - s.z) - s.h)) < .5) { s.st = 'rear'; s.t = .75 * diff('warn'); play('spider', .55); } }
    else if (ch === 5) { if (home > 17) to(0, 0, 5); }
    else { if (s.t < 0 || !s.to) { s.t = rr(4, 9); const a = rr(2, 3.2); s.to = { x: cos(a) * rr(55, 85), z: sin(a) * rr(40, 80) }; } if (dist(s, s.to) > 3) to(s.to.x, s.to.z, 4); }
  }
  s.x += sin(s.h) * sp * dt; s.z += cos(s.h) * sp * dt; poseSpider(s, sp, dt);
};
let hurt = 0;
const harm = e => { P.energy -= e * diff('hit') * (1 - .15 * kit.shell); run.hurt++; };
const knock = (a, e, k = 24) => { P.kx = sin(a) * k; P.kz = cos(a) * k; if (!e) return; harm(e); sfx.hurt(); rumble(260, .9); hurt = 1; };
const tickSlug = dt => {
  const s = sl; s.g.visible = s.on; s.goo = max(0, s.goo - dt); if (!s.on) return; const live = P.zone === 'nest' && mode === 'play', pd = P.zone === 'nest' ? dist(P, s) : 99; s.t -= dt; s.burst = max(0, s.burst - dt); let sp = 0, puff = 0;
  if (s.st === 'dead') { s.dead = min(1, s.dead + dt * .5); }
  else if (s.st === 'swell') { puff = 1; if (s.t < 0) {
    s.st = 'calm'; s.t = prog < 5 ? rr(6, 9) : rr(4.5, 6.5); s.burst = .7; sfx.splash(.12); beep(90, .5, 'sawtooth', .06, 45);
    if (live && pd < 7.4) { knock(atan2(P.x - s.x, P.z - s.z), 13, 16); s.goo = 2.4; say('Slimed! Back off when it swells.'); }
    for (const w of workers) if (w.st === 'swarm' && dist(w, s) < 6) { w.lift = 0; w.daze = rr(.8, 2); const a = atan2(w.x - s.x, w.z - s.z); w.x += sin(a) * 2.6; w.z += cos(a) * 2.6; push(w); } } }
  else { sp = .5; if (live && pd < 16) s.h += clamp(wrap(atan2(P.x - s.x, P.z - s.z) - s.h), -1, 1) * .2 * dt; if (s.t < 0 && pd < 12) { s.st = 'swell'; s.t = 1.3 * diff('warn'); if (!play('slug', .55)) beep(70, 1.1, 'triangle', .1, 210); } }
  s.puff = lerp(s.puff, puff, min(1, dt * (puff ? 2.5 : 10))); s.ph += dt * (s.st === 'dead' ? 0 : 1.6); const ox = ROOM.fresh[0] + .5, oz = ROOM.fresh[1]; s.x = clamp(s.x + sin(s.h) * sp * dt, ox - 1.2, ox + 1.2); s.z = clamp(s.z + cos(s.h) * sp * dt, oz - 1.2, oz + 1.2);
  if (live && s.st !== 'dead') for (const z of [-4.6, -2.3, 0, 2.3, 4.6]) { const q = slAt(0, z); out(P, q.x, q.z, 2.5 - abs(z) * .16); }
  s.g.position.set(s.x, nestY(s.x, s.z) - .28, s.z); s.g.rotation.y = s.h; const fat = 1 + s.puff * .3 + (s.st === 'swell' && !calm ? sin(time * 26) * .015 : 0), flat = 1 - s.dead * .45; s.g.scale.set(fat * (1 + s.dead * .18), (1 + s.puff * .38) * flat, 1 - s.puff * .13);
  [s.body, s.coat].forEach((m, j) => { const a = m.geometry.attributes.position, b = s.rest[j]; for (let i = 0; i < b.length; i += 3) { const z = b[i + 2], w = sin(z * 1.5 - s.ph * 2.4) * .05 * (1 - s.dead); a.array[i] = b[i] * (1 + w) + sin(z * .32 + s.ph * .5) * .4 * abs(z) / 6; a.array[i + 1] = b[i + 1] * (1 + w); } a.needsUpdate = true; });
  s.horn.position.x = sin(5.8 * .32 + s.ph * .5) * .4; const k = 1 - s.puff * .7 - s.dead * .5; s.horn.scale.set(1, k, .8 + .2 * k); s.coat.material.opacity = lerp(s.coat.material.opacity, .85 - min(4, s.dry) * .17, min(1, dt * 2)); s.coat.material.roughness = .04 + min(4, s.dry) * .12;
};
const tickLizard = dt => {
  const s = lz; s.g.visible = s.on; s.tail.visible = s.on || !!s.off; s.tongue.visible = s.on && (s.lick > .02 || s.flick > 0); if (!s.on && !s.off) return;
  const pins = s.feet.filter(f => f.pin).length, live = P.zone === 'top' && mode === 'play', hp = lzAt(0, 8.6), rel = wrap(atan2(P.x - hp.x, P.z - hp.z) - s.h), pd = live ? dist(P, hp) : 999; s.t -= dt; s.spray = max(0, s.spray - dt); let turn = 0, yaw = 0, dip = 0, gape = 0;
  if (s.st === 'flee') { s.sp = min(34, s.sp + dt * 40); const a = atan2(s.x, s.z); turn = clamp(wrap(a - s.h), -2.4 * dt, 2.4 * dt); s.x += sin(s.h) * s.sp * dt; s.z += cos(s.h) * s.sp * dt; if (hypot(s.x, s.z) > 150) s.on = false; }
  else if (s.st === 'reel') { yaw = sin(time * 13) * .7; dip = -.25; gape = .5; if (s.t < 0) { s.st = 'rest'; s.t = 1.6; } }
  else {
    turn = clamp(wrap((live ? atan2(P.x - s.x, P.z - s.z) : atan2(-s.x, -s.z)) - s.h), -1, 1) * .42 * (1 - pins / 4) * dt; yaw = pd < 40 ? clamp(rel, -1.2, 1.2) : sin(time * .5) * .5; dip = pd < 24 ? .22 : 0;
    if (s.st === 'rest') { if (s.t < 0 && pd < 20 && abs(rel) < 2.1 && prog >= 3) { s.st = 'aim'; s.t = diff('warn'); if (!play('lizard', .55)) beep(120, .5, 'sawtooth', .04, 260); } }
    else if (s.st === 'aim') { dip = .42; gape = .3; if (s.t > .45) { s.tgt.x = P.x; s.tgt.z = P.z; } if (s.t < 0) { s.st = 'lick'; s.t = .42; beep(260, .14, 'square', .07, 90); if (live && dist(P, s.tgt) < 2.3) { knock(atan2(P.x - s.x, P.z - s.z), 22); say('Its tongue got you! Move when the ring closes.'); } } }
    else if (s.st === 'lick') { yaw = s.yaw; dip = .42; gape = .55; if (s.t < 0) { s.st = 'rest'; s.t = rr(1.5, 2.5); } }
  }
  if (s.st === 'rest' && s.on) {
    if (s.flick > 0) { s.flick = max(0, s.flick - dt); gape = max(gape, .13); if (!s.flick) s.wait = s.more-- > 0 ? rr(.08, .2) : rr(1, 3.8); }
    else if ((s.wait -= dt) < 0) { if (s.more < 0) { s.more = floor(rr(0, 3)); s.side = rr(-.45, .45); } s.flick = s.long = rr(.3, .5); if (live && pd < 30) beep(1500, .05, 'triangle', .02, 900); }
    if (s.flick > 0 || s.more >= 0) { yaw = clamp(yaw + s.side, -1.2, 1.2); dip += .06; }
  } else { s.flick = 0; s.more = -1; }
  s.lick = s.st === 'lick' ? sin(clamp(1 - s.t / .42, 0, 1) * PI) ** .5 : 0; s.h += turn; const k = min(1, dt * 8); s.yaw = lerp(s.yaw, yaw, s.st === 'reel' ? 1 : k); s.dip = lerp(s.dip, dip, k); s.gape = lerp(s.gape || 0, gape, min(1, dt * 14)); s.ph += (abs(turn) * 9 + s.sp * dt * .55);
  if (s.on && s.st !== 'flee' && live) for (const z of [-7, -3.5, 0, 3.5, 7]) { const q = lzAt(0, z); out(P, q.x, q.z, abs(z) > 6 ? 2.8 : 3.8); }
  const f = [footAt(0), footAt(1), footAt(2), footAt(3)].map(q => topY(q.x, q.z)), y = (f[0] + f[1] + f[2] + f[3]) / 4 - .3, skew = clamp((f[0] - f[1] - f[2] + f[3]) / 4, -1.1, 1.1);
  s.g.position.set(s.x, y + (calm ? 0 : sin(time * 1.6) * .07), s.z); s.g.rotation.set(atan2(f[2] + f[3] - f[0] - f[1], 24.6) , s.h, atan2(f[0] + f[2] - f[1] - f[3], 30.4), 'YXZ'); s.head.rotation.set(s.dip, s.yaw, 0, 'YXZ'); s.jaw.rotation.x = s.gape;
  const go = s.st === 'flee' ? 1 : min(1, abs(turn) / dt * 4); s.legs.forEach((l, i) => { const p = s.ph + (i === 0 || i === 3 ? 0 : PI), a = s.feet[i] && s.feet[i].pin && s.st !== 'flee'; l.position.y = (i < 2 ? 4.3 : 3.8) + (i === 0 || i === 3 ? skew : -skew); l.rotation.set(0, a ? sin(time * 9 + i) * .025 : sin(p) * .34 * go, (i % 2 ? -1 : 1) * (a ? 0 : max(0, cos(p)) * .22 * go), 'YXZ'); });
  if (s.off) { s.off.t += dt; s.tail.position.set(s.off.x, lerp(s.tail.position.y, topY(s.off.x, s.off.z) - 1.9, min(1, dt * 5)), s.off.z); s.tail.rotation.set(0, s.off.h, 0); }
  else { const q = lzAt(0, -9.2); s.tail.position.set(q.x, y - .1, q.z); s.tail.rotation.copy(s.g.rotation); }
  const w = s.off ? max(.25, 1 - s.off.t * .06) * 4.5 : 1.6, v = s.off ? 13 : 1.9, a = s.tp.array; for (let i = 0; i < a.length; i += 3) { const z = -s.base[i + 2], u = max(0, z) / 28; a[i] = s.base[i] + sin(time * v - z * (s.off ? .32 : .16)) * u * u * w * 2; } s.tp.needsUpdate = true;
  if (s.tongue.visible) { s.g.updateMatrixWorld(true); v1.set(0, -1, 5); s.head.localToWorld(v1); const f = s.flick > 0 && s.st !== 'lick', u = f ? 1 - s.flick / s.long : 0; if (f) s.head.localToWorld(v2.set(sin(time * 9) * .7, -1.75 + sin(u * PI * 5) * .95, 12.4)); else v2.set(s.tgt.x, topY(s.tgt.x, s.tgt.z) + .5, s.tgt.z); s.tongue.position.copy(v1); s.tongue.lookAt(v2); s.tongue.scale.set(f ? .62 : 1, f ? .5 : 1, max(.05, v1.distanceTo(v2) * (f ? sin(u * PI) ** .6 : s.lick))); }
};
const tickBirds = dt => birds.forEach(b => {
  b.g.visible = b.on; if (!b.on) return;
  if (b.fly) { b.fly += dt; b.y += dt * (6 + b.fly * 6); b.x += dt * 9; b.h += dt; if (b.y > 60) b.on = false; }
  else { const d = dist(b, PLANT); if (d > 4.8) { b.h += clamp(wrap(atan2(PLANT.x - b.x, PLANT.z - b.z) - b.h), -2 * dt, 2 * dt); b.x += sin(b.h) * 1.6 * dt; b.z += cos(b.h) * 1.6 * dt; } }
  b.g.position.set(b.x, topY(b.x, b.z) + b.y + abs(sin(time * 6)) * .06, b.z); b.g.rotation.y = b.h;
});

/* ---------- colony war ---------- */
// Up to five hives in one garden, each led by a player or run by the computer. One player's game (the host) works
// everything out and sends it round about ten times a second; if it goes quiet, the next player's game takes over.
const WAR = 13, NEST = 30, ROUND = 900, READY = 15, QUEEN = 200; // most ants in a hive, seconds in a round, seconds to get ready, how much a queen can take
const LAND = 290, SITES = [{ x: 244.5, z: 51.8 }, { x: 35, z: 247.5 }, { x: -240.3, z: 68.7 }, { x: -167.5, z: -185.7 }, { x: 101.7, z: -228.3 }], OPEN = [0, 2, 4, 1, 3];
const PAINT = [['Red', '#e0202a'], ['Blue', '#2478ff'], ['Yellow', '#ffc400'], ['Green', '#1fae46'], ['White', '#fbf7ec']].map(([n, h]) => ({ n, h, c: C(h) }));
/* levels: a third of all the food brought home makes the whole colony stronger, by itself, up to level 5 */
const GROW = ['Armour', 'Jaws', 'Legs', 'Armour', 'Jaws'], COST = [6, 8, 10, 12, 14], GOT = { Armour: 'thicker armour', Jaws: 'stronger jaws', Legs: 'faster legs' };
const has = (h, k) => { let n = 0; for (let i = 0; i < h.lvl; i++) if (GROW[i] === k) n++; return n; };
const WILD = { grow: .75, lvl: 3, brood: 10 };                    // nests nobody leads grow slower, stop at level 3, keep fewer larvae and never dig for more space
const feed = (h, n) => { while (n-- > 0) if (h.lvl < (h.own ? 5 : WILD.lvl) && ++h.got % 3 === 0) { if (++h.pot >= COST[h.lvl]) { h.pot = 0; h.lvl++; } } else h.food++; };
const kitOf = h => !h.own ? NOKIT : h.own === war.me ? kit : h.kit || NOKIT, armour = (h, k) => k * [1, .8, .68][has(h, 'Armour')] * (1 - .06 * kitOf(h).shell), jaws = (h, k) => k * [1, 1.15, 1.45][has(h, 'Jaws')] * (h.own ? 1 + .06 * kitOf(h).bite : diff('wild')), pace = (h, lead) => (has(h, 'Legs') ? lead ? 1.08 : 1.15 : 1) * (1 + .03 * kitOf(h).legs), pellet = h => (1 + .25 * kitOf(h).dig) / DIG;
const DIG = 8, spaceOf = h => 18 + floor(h.dug * 12 + .01);     // a nest starts with room for 18 ants; eight pellets of soil dug out of the new room make space for 30
const QP = { x: -1, z: 57 }, BP = { x: 22, z: 23 };             // underground: the queen, and the larvae in the nursery
const place = (a, inn, x, z) => { a.inn = inn; a.zone = inn < 0 ? 'top' : 'nest'; a.x = x; a.z = z; a.y = null; a.way = null; }; // inn: whose nest somebody is in, or -1 for up in the garden
P.inn = -1;
const twin = b => { const g = b.g.clone(), legs = b.legs.map(l => { const q = g.children[b.g.children.indexOf(l)]; q.base = l.base; q.j = l.j; q.r = l.r; return q; }); g.visible = false; top3.add(g); return { g, legs }; };
const war = { on: false, id: '', host: '', e: 0, r: 0, q: 0, clock: 0, heard: 0, me: 'solo', want: 0, n: 8, aim: -1, known: null, hv: [], stash: null, tp: 0, ts: 0, tj: 0, res: false, cry: 0, puffs: [], dead: [], bs: [0, 1, 1, 0, 1, 1, 0, 1, 1].map((k, i) => ({ k, on: false, x: 0, z: 0, h: 0, ph: 0, u: 0, st: 0, back: 0, seen: 0, ...(i > 2 ? twin(k ? locusts[i % 3 - 1] : spider) : k ? locusts[i - 1] : { g: spider.g, legs: spider.legs }) })) };
const party = () => window.antParty, meId = () => { const p = party(); return p && p.id || 'solo'; };
const mine = () => war.hv.find(h => h.on && h.own === war.me), bodyOf = h => h.own === war.me ? P : h.b;
const nameOf = h => !h.own ? 'Wild ants' : h.own === war.me ? 'You' : (party() && party().name(h.own)) || 'Player';
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = (v, a, b) => { v = +v; return v >= a ? min(v, b) : a; };   // numbers from other players are never trusted; NaN becomes a

/* the hives themselves */
// small pieces of food lie around every nest and come back a while after they are taken
const CRUMBS = 7, crumbAt = (h, i) => { const a = i / CRUMBS * PI * 2 + h.i * 1.3 + .4; return { x: h.x + cos(a) * 12.6, z: h.z + sin(a) * 12.6 }; }, liveOf = h => h.ants.reduce((n, a) => n + a.live, 0), sizeOf = h => h.brood + liveOf(h), rankOf = h => h.out ? h.out - 100 : sizeOf(h);
const hump = d => 2.3 * exp(-(((d - 6) / 3) ** 2)) - 1.2 * exp(-((d / 2.4) ** 2));
/* the wall: soil dug out of a nest goes in a ring round its door. Eight pieces of the ring, and a gap that always stays open and faces the middle of the garden */
const RING = 6.6, PIECE = PI * 2 / 9, gateOf = h => atan2(-h.x, -h.z), slotOf = (h, a) => Math.round(wrap(a - gateOf(h)) / PIECE); // 0 is the gap, then 1, -1, 2, -2 ... round to the back
const wallAt = (h, a) => { const s = slotOf(h, a); return s !== 0 && (s > 0 ? s * 2 - 1 : -s * 2) <= h.wall; };
const wallStop = (h, a, was) => { // keeps strangers on the side they came from
  if (!h.wall) return; const dx = a.x - h.x, dz = a.z - h.z, d = hypot(dx, dz) || .01; if ((d < RING) === (was < RING) && abs(d - RING) > 1.3 || !wallAt(h, atan2(dx, dz))) return;
  const k = (was < RING ? RING - 1.35 : RING + 1.35) / d; a.x = h.x + dx * k; a.z = h.z + dz * k;
};
const roundWall = (h, a, x, z) => { // the way for a stranger: along the wall to the gap, then through it
  const d = dist(a, h), inA = d < RING, inB = hypot(x - h.x, z - h.z) < RING; if (!h.wall || d > 45 || inA === inB) return null; const g = gateOf(h), me = atan2(a.x - h.x, a.z - h.z), off = wrap(g - me);
  if (!wallAt(h, me) && (inA || d < 12) && (abs(slotOf(h, me)) > 0 || abs(off) < .22)) return null; const e = d > 13 ? g : me + clamp(off, -.6, .6), q = inA ? abs(off) < .22 ? 9.5 : 4.3 : d > 13 && abs(off) > 1.2 ? 12 : 9.2, b = d > 13 && abs(off) > 1.2 ? me + clamp(off, -.9, .9) : e;
  return { x: h.x + sin(b) * q, z: h.z + cos(b) * q };
};
for (let i = 0; i < 5; i++) war.hv.push({ i, ...SITES[i], on: false, own: '', col: i, brood: 0, food: 0, hp: 100, dead: 0, c: 0, from: -1, haul: 0, lost: 0, kill: 0, fol: 0, raid: 0, mind: 0, grow: 0, lay: 0, eggs: 0, old: 0, dug: 0, wall: 0, lvl: 0, pot: 0, got: 0, crumb: Array(CRUMBS).fill(0), seen: 0, cool: 0, ants: Array.from({ length: NEST }, (_, k) => Object.assign(mk('worker', 'top', 0, 0, rr(.92, 1.02)), { k, inn: -1, way: null, nt: 0, live: false, o: 0, to: -1, c: 0, from: -1, hp: 30, cd: 0, dig: 0, foe: null, look: 0, stuck: 0, dodge: 0 })), b: Object.assign(mk('worker', 'top', 0, 0, 1.16), { inn: -1 }), seat: null, qhp: QUEEN, out: 0, alarm: false, hot: 0, queen: Object.assign(mk('queen', 'nest', QP.x, QP.z, 2.1), { inn: i, h: PI }) });
const yard = h => { // a mound and a cleared yard, made the first time a hive is needed
  if (!h.seat) {
    const g = new T.BufferGeometry(), pos = [], col = [], idx = [], A = 44, B = 22, red = C('#8a5a3a');
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
      const d = j / B * 15.5, a = i / A * PI * 2, x = h.x + sin(a) * d, z = h.z + cos(a) * d; pos.push(x, ground(x, z) + hump(d) + .05 - smooth(12.5, 15.5, d) * .5, z);
      tmpC.copy(soilA).lerp(red, .35).lerp(moundC, 1 - smooth(5, 13, d)); col.push(tmpC.r, tmpC.g, tmpC.b);
      if (j < B && i < A) { const k = j * (A + 1) + i; idx.push(k, k + A + 1, k + 1, k + 1, k + A + 1, k + A + 2); }
    }
    g.setIndex(idx); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals();
    h.seat = new T.Group(); top3.add(h.seat); mesh(g, garden.material, h.seat, false);
    const o = mesh(hole.geometry, hole.material, h.seat, false); o.rotation.x = -PI / 2; o.position.set(h.x, ground(h.x, h.z) - .7, h.z);
  }
  h.seat.visible = true;
};
const guarded = h => h.ants.some(a => a.live && a.inn === h.i && dist(a, QP) < 17);      // nobody reaches a queen past her guards
const zeroM = new T.Matrix4().makeScale(0, 0, 0), keepM = new Map();
const cut = b => { if (keepM.has(b)) return; const m = new T.Matrix4(); b.im.getMatrixAt(b.k, m); keepM.set(b, m); b.im.setMatrixAt(b.k, zeroM); b.im.instanceMatrix.needsUpdate = true; if (b.bl) b.bl.off = true; };
const thin = () => { // the hedge round the old garden stands in the middle of the wide one: open it up so everybody can walk through
  const L = blades.filter(b => { const d = hypot(b.x, b.z); return b.bl && d > 82 && d < 132; }), kept = []; for (const b of L) kept.some(q => dist(q, b) < 4.6) ? cut(b) : kept.push(b);
};
const mow = (x, z, r) => { for (const b of blades) if (!keepM.has(b) && hypot(b.x - x, b.z - z) < r) { const m = new T.Matrix4(); b.im.getMatrixAt(b.k, m); keepM.set(b, m); b.im.setMatrixAt(b.k, zeroM); b.im.instanceMatrix.needsUpdate = true; if (b.bl) b.bl.off = true; } };
const regrow = () => { for (const [b, m] of keepM) { b.im.setMatrixAt(b.k, m); b.im.instanceMatrix.needsUpdate = true; if (b.bl) b.bl.off = false; } keepM.clear(); };
const setHive = (h, on) => { if (h.on === on) return; h.on = on; if (on) { yard(h); mow(h.x, h.z, 14.5); } else if (h.seat) h.seat.visible = false; };
const warRise = (x, z) => { for (const h of war.hv) if (h.on) { const dx = x - h.x, dz = z - h.z; const d = hypot(dx, dz); if (d < 15.5) return hump(d) + (h.wall && abs(d - RING) < 1.6 && wallAt(h, atan2(dx, dz)) ? 1.9 * (1 - ((d - RING) / 1.6) ** 2) : 0); } return 0; };

/* fog of war, worked out on each player's own machine from what their own ants can see */
const FOG = 100, FC = 6, fog = new Uint8Array(FOG * FOG), fogI = (x, z) => { const i = floor(x / FC + FOG / 2), j = floor(z / FC + FOG / 2); return i < 0 || j < 0 || i >= FOG || j >= FOG ? -1 : j * FOG + i; };
const sight = p => fog[fogI(p.x, p.z)] === 2, spot = (p, r) => { const n = Math.ceil(r / FC); for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (i * i + j * j <= r * r / FC / FC) { const k = fogI(p.x + i * FC, p.z + j * FC); if (k >= 0) fog[k] = 2; } };
const lookOut = () => { // 0 never seen, 1 seen before, 2 in sight now
  const m = mine(); if (!m) return; for (let i = 0; i < fog.length; i++) if (fog[i] === 2) fog[i] = 1;
  spot(m, 32); if (!(m.dead > 0) && P.inn < 0) spot(P, 34); for (const a of m.ants) if (a.live && a.inn < 0) spot(a, 22); // nobody sees the garden from underground
  for (const h of war.hv) if (h.on && !h.known && h !== m && sight(h)) { h.known = true; if (war.q === 1) { sfx.good(); say(`Your ants found ${whose(h)}!`, 4); } }
};

/* the wide garden: ground, rocks, plants and food out beyond the old garden. Built in small pieces while the title or the story is showing, the same on every machine */
const wide = new T.Group(), crags = [], extra = [], tiles = []; wide.visible = false; top3.add(wide);
const openAt = (a, d, r) => { for (let n = 0; n < 60; n++) { const b = a + (n % 2 ? 1 : -1) * n * .035, x = cos(b) * d, z = sin(b) * d; if (stones.every(s => hypot(x - s.x, z - s.z) > s.r + r + 4) && hypot(x - PLANT.x, z - PLANT.z) > 14 + r && SITES.every(s => hypot(x - s.x, z - s.z) > 24 + r)) return { x, z }; } return { x: cos(a) * d, z: sin(a) * d }; };
const laying = (function* () {
    for (let t = 0; crags.length < 52 && t < 2500; t++) { const a = R() * 7, d = Math.sqrt(lerp(104 * 104, (LAND - 6) ** 2, R())), r = 6 + R() * 9, q = { x: cos(a) * d, z: sin(a) * d, r, h: r * (.45 + R() * .15) }; if (SITES.every(s => dist(s, q) > r + 25) && [...stones, ...crags].every(s => dist(s, q) > r + s.r + 9)) crags.push(q); }
    yield; for (const s of crags) { rock(s, wide); yield; }
    const low = (x, z) => ground(x, z) - (max(abs(x), abs(z)) < 142 ? .25 : 0);
    const E = [-355, -247, -139, 0, 139, 247, 355]; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (i < 2 || i > 3 || j < 2 || j > 3) { const w = E[i + 1] - E[i], d = E[j + 1] - E[j]; field(E[i], E[j], w, d, Math.round(w / 2.1), Math.round(d / 2.1), low, soilCol, garden.material, wide, true); yield* wide.children[wide.children.length - 1].steps(); }
    for (let n = 0; n < 10; n++) { const i = n % 5, s = SITES[i]; // something good to eat between each nest and the next, and on the way from each nest to the middle
      const q = SITES[(i + 1) % 5], a = n < 5 ? atan2(s.z + q.z, s.x + q.x) : atan2(s.z, s.x), o = sources[n % 3], e = { ...o, ...openAt(a, n < 5 ? 205 : 135, o.r), amt: o.max }; e.mesh = mesh(o.mesh.geometry, o.mesh.material, wide); e.mesh.rotation.copy(o.mesh.rotation); extra.push(e);
    }
    const box = new Map(), TILE = 80, grow = (j, x, z, m, c, bl) => { const k = floor(x / TILE) * 100 + floor(z / TILE); if (!box.has(k)) box.set(k, { x: (floor(x / TILE) + .5) * TILE, z: (floor(z / TILE) + .5) * TILE, g: KIT.map(() => []) }); box.get(k).g[j].push({ x, z, m, c, bl }); };
    yield; const fits = (x, z) => clear(x, z, 1) && extra.every(s => hypot(x - s.x, z - s.z) > s.r + 3);
    for (let k = 0, t = 0; k < 7600;) { if (++t % 60 === 0) yield; // grass: tall and short, then a thick wall of it round the edge
      const kind = k < 3900 ? 0 : k < 5100 ? 1 : 2, a = R() * 7, d = kind === 1 ? LAND + 2 + R() * 42 : Math.sqrt(lerp(104 * 104, (LAND + 3) ** 2, R())), x = cos(a) * d, z = sin(a) * d, big = kind < 2;
      if (kind !== 1 && !fits(x, z) || kind === 0 && (fbm(x * .06 + 40, z * .06) < .44 && R() < .85 || crowd(x, z, 1))) continue;
      const h = big ? 13 + R() * 22 : 1.5 + R() * 4, w = big ? 1 + R() * 1.1 : .35 + R() * .4, bl = big ? {} : 0; if (big) block(x, z, w * .4 + .35, bl);
      grow(0, x, z, M4(x, ground(x, z) - .3, z, w, h, h * .8, 0, R() * 7, (R() - .5) * .3), new T.Color().setHSL(.18 + R() * .09, .42, .55 + R() * .35), bl); k++;
    }
    for (const [j, n] of [0, 1250, 540, 70, 105, 44].entries()) { for (let k = 0, t = 0; k < n && t++ < n * 40;) { if (t % 40 === 0) yield; const a = R() * 7, d = Math.sqrt(lerp(106 * 106, LAND * LAND, R())), x = cos(a) * d, z = sin(a) * d; if (fits(x, z) && !crowd(x, z, 1)) { owner = {}; const m = KIT[j].f(x, z); grow(j, x, z, m, null, owner); owner = undefined; k++; } } }
    for (const b of box.values()) { const g = new T.Group(); wide.add(g); tiles.push({ x: b.x, z: b.z, g }); b.g.forEach((L, j) => { if (!L.length) return; const o = instanced(KIT[j].g, KIT[j].m, L.length, g); L.forEach((q, k) => { o.setMatrixAt(k, q.m); if (q.c) o.setColorAt(k, q.c); blades.push({ x: q.x, z: q.z, k, bl: q.bl, im: o }); }); }); yield; }
})();
let laySeed = 4242;
const lay = () => { // one more piece; true when all of it is there. The story must not notice, so its own stones and dice are put back
  const keep = seed, n = stones.length; seed = laySeed; stones.push(...crags); try { return laying.next().done; } finally { laySeed = seed; seed = keep; stones.length = n; }
};
const widen = () => {
  while (!lay()); stones.push(...crags); sources.push(...extra); wide.visible = true; LIMIT = LAND;
};
const narrow = () => { stones.length -= crags.length; sources.length -= extra.length; wide.visible = false; LIMIT = 98; for (const q of KIT) q.o.visible = true; };
const frus = new T.Frustum(), frM = new T.Matrix4(), ballT = new T.Sphere(V(0, 0, 0), 66);
const trim = () => { // only draw the parts of the wide garden that can be seen, or that throw a shadow nearby
  cam.updateMatrixWorld(); frus.setFromProjectionMatrix(frM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const p = cam.position, far = scene.fog.far + 57;
  for (const t of tiles) { const d = hypot(t.x - p.x, t.z - p.z); ballT.center.set(t.x, 8, t.z); t.g.visible = d < 95 || d < far && frus.intersectsSphere(ballT); }
  ballT.center.set(0, 8, 0); ballT.radius = 135; const mid = hypot(p.x, p.z) < 175 || frus.intersectsSphere(ballT); ballT.radius = 66; for (const q of KIT) q.o.visible = mid;
};

/* going in and coming out */
const warCard = () => `<ul><li><b>Grow:</b> your ants gather food by themselves, the fed queen lays eggs, and fed larvae become new ants. The more ants stay home, the faster it goes.</li><li><b>Level up:</b> part of the food they bring home makes every ant tougher, stronger or faster. It happens by itself, up to level 5.</li><li><b>Dig:</b> the nest has space for 18 ants. Dig out the new room beside the queen to fit 30. The soil builds a wall round your door. Your ants help when it gets crowded.</li><li><b>Explore:</b> the map is dark until your ants have been there. Recruit ants in your own nest to take them along. There is more food out in the garden, but spiders and locusts too.</li><li><b>Peace first:</b> wild ants stay at home unless you attack a nest. Your ants never attack one unless you tell them to.</li></ul><p class="do">The biggest colony after ${ROUND / 60} minutes wins. A colony is out only when its queen and all its ants are dead.</p>`;
const warEnter = c => {
  if (war.on) return; if (mode === 'title') kitFrom(colony()); autosave(); sound(); if (locked()) document.exitPointerLock();
  war.stash = { w: workers.splice(0), r: routes.splice(0), s: sources.map(s => ({ x: s.x, z: s.z, amt: s.amt })) };
  const join = war.known && time - war.known.t < 3 ? war.known : null;
  Object.assign(war, { on: true, me: meId(), want: c, n: 8, aim: -1, res: false, cry: 0, heard: 0, tj: 0, e: 0, r: 0, q: 0, clock: READY, id: join ? join.id : Math.random().toString(36).slice(2, 10), host: join ? join.host : meId(), born: false, last: null });
  widen(); thin(); rise = warRise; hole.visible = false; sources.forEach((s, i) => { if (i < 3) Object.assign(s, openAt(.75 + i * PI * 2 / 3, 46, s.r)); s.amt = s.max; placeSource(s); mow(s.x, s.z, s.r + 2); });
  for (const h of war.hv) { setHive(h, false); h.own = ''; for (const a of h.ants) a.live = false; }
  if (!join) { give(war.me, c); fill(); newRound(); }
  document.body.classList.add('war'); $('wrap').hidden = true; $('title').hidden = true; $('hud').hidden = false; mode = 'play'; resize(); mode = 'title'; if (hum) hum.g.gain.value = .05;
  hudKey = ''; begin(WAR); settle();
};
const warExit = () => {
  tellHost({ k: 'bye' }, true); war.bs.forEach(b => { b.on = false; b.g.visible = false; }); for (const h of war.hv) { setHive(h, false); h.own = ''; } war.on = false; war.known = null; rise = null; narrow(); hole.visible = true; regrow(); $('tags').replaceChildren(); tags.length = 0;
  workers.length = 0; workers.push(...war.stash.w); routes.length = 0; routes.push(...war.stash.r); sources.forEach((s, i) => { Object.assign(s, war.stash.s[i]); placeSource(s); }); P.paint = P.hive = null; P.inn = -1; document.body.classList.remove('war'); hudKey = '';
};
const reshape = () => { for (const o of [nestM, roof]) if (o.at !== dug) o.shape(); }, carve = h => { dug = digAnim = h.dug; reshape(); };
const settle = () => { // wake up in my own nest
  const h = mine(); if (!h) return; teleport('nest', -1, 21, PI); P.inn = h.i; carve(h); P.kx = P.kz = 0; war.born = true; war.tp = 0;
};

/* messages. Byte 3 starts a snapshot; anything else is a small JSON note */
const enc = new TextEncoder(), dec = new TextDecoder();
const post = (o, sure, to) => { const p = party(); if (p && p.id) p.send(o instanceof Uint8Array ? o : enc.encode(JSON.stringify(o)), sure, to); };
const tellHost = (o, all) => { if (war.host === war.me && !all) return obey(war.me, o); post({ t: 'e', w: war.id, ...o }, true, all ? '' : war.host); };
const snapshot = () => {
  const H = war.hv.filter(h => h.on), g = war.half = 1 - (war.half || 0), j = enc.encode(JSON.stringify({ g, w: war.id, h: war.me, e: war.e, r: war.r, q: war.q, c: +war.clock.toFixed(1), m: sources.map(s => floor(s.amt)), b: war.bs.map(b => b.on ? [+b.x.toFixed(1), +b.z.toFixed(1), +wrap(b.h).toFixed(2), b.st, +b.u.toFixed(2), Math.round(b.hp)] : 0), v: H.map(h => [h.i, h.col, h.own, h.brood, h.food, h.fol, h.raid, Math.round(h.hp), +h.dead.toFixed(1), h.c, h.haul, h.kill, h.crumb.reduce((n, c, i) => n | (c <= 0) << i, 0), Math.round(h.qhp), h.out, h.lost, h.eggs, Math.round(h.dug * DIG), h.wall, h.lvl, h.pot, h.hot]) }));
  const u = new Uint8Array(3 + j.length + H.length * NEST / 2 * 6), d = new DataView(u.buffer); u[0] = 3; d.setUint16(1, j.length); u.set(j, 3); let o = 3 + j.length;
  for (const h of H) for (const a of h.ants) if ((a.k & 1) === g) { d.setInt16(o, a.x * 100); d.setInt16(o + 2, a.z * 100); u[o + 4] = floor((wrap(a.h) / (PI * 2) + 1) * 256) & 254 | (a.c === 5 ? 1 : 0); u[o + 5] = a.live ? 1 | (a.c === 1 || a.c === 4 ? 2 : 0) | (a.c === 2 || a.c === 4 ? 4 : 0) | (a.bite > 0 ? 8 : 0) | (a.o === 1 ? 16 : 0) | (a.inn + 1) << 5 : 0; o += 6; }
  return u;
};
const absorb = (from, u) => {
  const d = new DataView(u.buffer, u.byteOffset, u.length), n = d.getUint16(1), s = JSON.parse(dec.decode(u.subarray(3, 3 + n)));
  if (s.h !== from || typeof s.w !== 'string' || s.w.length > 12 || !Array.isArray(s.v) || s.v.length > 5 || u.length < 3 + n + s.v.length * NEST / 2 * 6) return;
  if (!war.on) { const fresh = !war.known || war.known.id !== s.w; war.known = { id: s.w, host: from, t: time, cols: s.v.map(v => [num(v[1], 0, 4) | 0, String(v[2]).slice(0, 8)]) }; if (fresh) war.ask = true; return; }
  if (s.w !== war.id) { if (s.w > war.id) return; war.id = s.w; war.e = -1; war.born = false; war.tj = 0; } // two wars started at the same moment: both sides keep the same one
  s.e = num(s.e, 0, 1e6); if (s.e < war.e || s.e === war.e && from > war.host) return;
  war.e = s.e; war.host = from; war.heard = 0; const r = num(s.r, 0, 1e6), first = r !== war.r; war.r = r; if (first) war.anew = 4; const again = war.anew > 0; if (again) war.anew--; // a round starts over a few packets, as each carries half the ants
  war.q = num(s.q, 0, 2) | 0; war.clock = num(s.c, 0, 999);
  sources.forEach((q, i) => { const a = num(s.m && s.m[i], 0, q.max); if (a !== q.amt) { q.amt = a; placeSource(q); } });
  war.bs.forEach((b, i) => { const q = Array.isArray(s.b) && s.b[i]; if (!Array.isArray(q)) { b.on = false; return; } const x = num(q[0], -LAND, LAND), z = num(q[1], -LAND, LAND); if (!b.on || dist(b, { x, z }) > 14) { b.x = x; b.z = z; b.ox = x; b.oz = z; } b.on = true; b.tx = x; b.tz = z; b.th = num(q[2], -9, 9); b.st = num(q[3], 0, 1); b.tu = num(q[4], 0, 1); b.hp = num(q[5], 0, 999); });
  const seen = new Set(); let o = 3 + n;
  for (const v of s.v) {
    const h = war.hv[num(v[0], 0, 4) | 0]; seen.add(h); setHive(h, true); const own = String(v[2]).slice(0, 8); if (own !== h.own) h.b.fresh = true;
    Object.assign(h, { col: num(v[1], 0, 4) | 0, own, brood: num(v[3], 0, 99) | 0, food: num(v[4], 0, 99), fol: num(v[5], 0, NEST), raid: num(v[6], 0, NEST), hp: num(v[7], 0, 100), dead: num(v[8], 0, 9), c: num(v[9], 0, 5) | 0, haul: num(v[10], 0, 999), kill: num(v[11], 0, 999), crumb: h.crumb.map((_, i) => num(v[12], 0, 127) >> i & 1 ? 0 : 1), qhp: num(v[13], 0, QUEEN), out: num(v[14], 0, 9) | 0, lost: num(v[15], 0, 999) | 0, eggs: num(v[16], 0, 99) | 0, dug: (num(v[17], 0, DIG) | 0) / DIG, wall: num(v[18], 0, DIG) | 0, lvl: num(v[19], 0, 5) | 0, pot: num(v[20], 0, 99) | 0, hot: num(v[21], 0, 1) | 0 });
    for (const a of h.ants) if ((a.k & 1) === (s.g ? 1 : 0)) {
      const x = clamp(d.getInt16(o) / 100, -LAND, LAND), z = clamp(d.getInt16(o + 2) / 100, -LAND, LAND), f = u[o + 5], live = !!(f & 1), inn = min(4, (f >> 5) - 1); if (live && inn !== a.inn) place(a, inn, x, z); else if (live && (!a.live || again || hypot(a.x - x, a.z - z) > 9)) { a.x = x; a.z = z; a.y = null; } if (!live && a.live && !again) puff(a, h);
      a.live = live; a.tx = x; a.tz = z; a.th = (u[o + 4] & 254) / 256 * PI * 2; a.c = u[o + 4] & 1 ? 5 : (f & 6) === 6 ? 4 : f & 2 ? 1 : f & 4 ? 2 : 0; if (f & 8 && a.bite <= 0) a.bite = .25; a.o = f & 16 ? 1 : 0; o += 6;
    }
  }
  for (const h of war.hv) if (!seen.has(h)) { setHive(h, false); h.own = ''; }
  if (first) fresh();
};
addEventListener('ant-net', e => {
  const { from, bytes: u } = e.detail; if (u.length < 4 || u.length > 6000) return;
  try {
    if (u[0] === 3) return absorb(from, u); const m = JSON.parse(dec.decode(u)); if (!war.on || !m || m.w !== war.id) return;
    if (m.t === 'p') { const h = war.hv.find(h => h.on && h.own === from); if (h) { h.b.tx = num(m.x, -LAND, LAND); h.b.tz = num(m.z, -LAND, LAND); h.b.th = num(m.h, -9, 9); h.seen = 0; if (m.u !== h.ku) { h.ku = m.u; const u = String(m.u || ''); h.kit = tidyKit(Object.fromEntries(Object.keys(NOKIT).map((k, i) => [k, u[i]]))); } const inn = num(m.n, -1, 4) | 0; if (inn !== h.b.inn) place(h.b, inn, h.b.tx, h.b.tz); if (h.b.fresh || dist(h.b, { x: h.b.tx, z: h.b.tz }) > 12) { h.b.fresh = false; h.b.x = h.b.tx; h.b.z = h.b.tz; h.b.y = null; } } }
    else if (m.t === 'e') { if (m.k === 'bye' && from === war.host) war.heard = 60; const h = war.hv.find(h => h.own === from); if (m.k === 'bye' && h) h.seen = 60; if (war.host === war.me) obey(from, m); }
  } catch (err) { }
});

/* ---- everything from here to tickWar runs only on the host ---- */
const free = () => PAINT.findIndex((_, i) => !war.hv.some(h => h.on && h.col === i));
const stock = h => { h.brood = 12; h.food = 4; h.eggs = 2; h.old = 0; h.dug = h.wall = h.lvl = h.pot = h.got = 0; h.qhp = QUEEN; h.out = 0; h.lay = 0; h.crumb.fill(0); h.hp = 100; h.dead = h.c = h.haul = h.lost = h.kill = h.fol = h.raid = h.grow = h.hot = 0; h.mind = rr(50, 80); h.ants.forEach((a, k) => { if (k > 15) return a.live = false; spawn(h, a); const q = nook(h, a); place(a, h.i, q.x, q.z); }); };
const nook = (h, a) => { const k = ['queen', 'queen', 'nursery', 'pantry', 'cocoon', h.dug >= 1 ? 'fresh' : 'nursery'][a.k % 6], q = ROOM[k], b = a.k * 2.4 + sin(time * .11 + a.k) * .8, d = k === 'queen' ? 6.5 + a.k % 3 : 2 + (a.k % 4) * 1.2; return { x: q[0] + cos(b) * d, z: q[1] + sin(b) * d }; }; // where she rests underground
const spawn = (h, a) => { const b = Math.random() * 7; Object.assign(a, { live: true, h: b, hp: 30, o: 0, to: -1, c: 0, foe: null, dig: 0, cd: 0, stuck: 0, dodge: 0 }); place(a, h.i, BP.x + cos(b) * 5, BP.z + sin(b) * 5); };
const give = (id, c) => { // a player gets a hive: their own, then one the computer runs, then a new one
  c = num(c, 0, 4) | 0; let h = war.hv.find(h => h.on && h.own === id) || war.hv.find(h => h.on && !h.own && !h.out) || (OPEN.every(i => war.hv[i].on) ? war.hv.find(h => !h.own) : undefined); const other = war.hv.find(q => q.on && q.col === c && q !== h); if (other && other.own) c = h ? h.col : free();
  if (!h) { const i = OPEN.find(i => !war.hv[i].on); if (i == null) return; h = war.hv[i]; h.col = other && !other.own ? free() : c; setHive(h, true); stock(h); }
  if (other && !other.own && other !== h) other.col = h.col === c ? free() : h.col; h.col = c; if (h.own !== id) { h.own = id; h.kit = h.ku = null; h.hp = 100; h.dead = h.c = 0; h.b.fresh = true; place(h.b, h.i, -1, 21); h.b.tx = null; } h.seen = 0;
};
const fill = () => { while (war.hv.filter(h => h.on).length < 3) { const h = war.hv[OPEN.find(i => !war.hv[i].on)], c = free(); h.col = c; h.own = ''; setHive(h, true); stock(h); } };
const newRound = () => { war.r++; war.q = 0; war.clock = READY; sources.forEach(s => { s.amt = s.max; placeSource(s); }); war.hv.forEach(h => h.on && stock(h)); war.bs.forEach((b, i) => { b.on = false; b.back = i * 3; }); fresh(); };
const giveBack = q => { if (q.c === 1 && war.hv[q.from]) war.hv[q.from].brood++; q.c = 0; };
const atHome = h => { const q = bodyOf(h); return q.inn === h.i || q.inn < 0 && dist(q, h) < 12; }; // ants are recruited in their own nest, or at its door
const pick = (h, n) => h.ants.filter(a => a.live && !a.c && a.o === 0).sort((a, b) => { const q = bodyOf(h), f = a => dist(a, q) + (a.inn === q.inn ? 0 : 60); return f(a) - f(b); }).slice(0, max(0, n));
const obey = (id, m) => {
  if (m.k === 'join') return give(id, m.c); const h = war.hv.find(h => h.on && h.own === id); if (!h) return; h.seen = 0;
  if (m.k === 'bye') { giveBack(h); h.own = ''; h.hot = 0; h.ants.forEach(a => { if (a.o === 1) a.o = 0; }); h.mind = 8; return; }
  if (m.k === 'again') { if (war.q === 2) newRound(); return; } if (war.q === 2 || h.dead > 0 || h.out) return; const me = bodyOf(h);
  if (m.k === 'follow') { const n = num(m.n, 0, NEST) | 0, f = h.ants.filter(a => a.live && a.o === 1); if (f.length > n) f.slice(n).forEach(a => a.o = 0); else if (atHome(h)) pick(h, n - f.length).forEach(a => a.o = 1); count(h); }
  else if (m.k === 'attack') { const to = war.hv[num(m.h, 0, 4) | 0]; if (war.q !== 1 || !to.on || to === h) return; let f = h.ants.filter(a => a.live && a.o === 1); if (!f.length && atHome(h)) f = pick(h, num(m.n, 0, NEST) | 0); f.forEach(a => { a.o = 2; a.to = to.i; a.dig = 0; }); if (f.length) h.hot = 1; count(h); }
  else if (m.k === 'scout') { if (war.q !== 1) return; let f = h.ants.filter(a => a.live && a.o === 1); if (!f.length && atHome(h)) f = pick(h, num(m.n, 0, NEST) | 0); const g = num(m.a, -9, 9); f.forEach((a, i) => { const q = g + (i - (f.length - 1) / 2) * .16; let d = 560; while (d > 10 && hypot(h.x + sin(q) * d, h.z + cos(q) * d) > LAND - 12) d -= 4; a.o = 2; a.to = -1; a.dig = 0; a.sx = h.x + sin(q) * d; a.sz = h.z + cos(q) * d; }); count(h); }
  else if (war.q !== 1) return;
  else if (m.k === 'bite') { if (h.cool > 0) return; h.cool = .2; const v = war.hv[num(m.h, 0, 4) | 0], i = num(m.i, -1, NEST - 1) | 0; if (v === h || !v.on) return; if (me.inn === v.i || me.inn < 0 && dist(me, v) < 25) h.hot = 1; if (m.i === -2) { if (v.qhp > 0 && me.inn === v.i && dist(me, QP) < 9 && !guarded(v)) hurtQueen(v, (8 + jaws(h, 8)) / 2, h); } else if (i < 0) { if (v.own && !(v.dead > 0) && me.inn === bodyOf(v).inn && dist(me, bodyOf(v)) < 8) hurtLeader(v, (8 + jaws(h, 8)) / 2, h); } else { const a = v.ants[i]; if (a.live && me.inn === a.inn && dist(me, a) < 8) hurtAnt(v, a, (8 + jaws(h, 8)) / 2, h); } }
  else if (m.k === 'beast') { const b = war.bs[num(m.i, 0, war.bs.length - 1) | 0]; if (h.cool > 0 || !b.on || me.inn >= 0 || dist(me, b) > 9) return; h.cool = .2; hurtBeast(b, (8 + jaws(h, 8)) / 2, h); }
  else if (m.k === 'grab') { const v = war.hv[num(m.h, 0, 4) | 0]; if (!h.c && v !== h && v.on && v.brood > 0 && me.inn === v.i && dist(me, BP) < 12) { v.brood--; h.c = 1; h.from = v.i; } }
  else if (m.k === 'food') { const s = sources[num(m.i, 0, sources.length - 1) | 0]; if (!h.c && me.inn < 0 && s.amt >= 1 && dist(me, s) < s.r + 6) { s.amt--; placeSource(s); h.c = 3; } }
  else if (m.k === 'dig') { dug = h.dug; if (!h.c && me.inn === h.i && (h.dug < 1 || h.wall < DIG) && dist(me, digEnd()) < 8) { h.dug = min(1, h.dug + pellet(h)); h.c = 5; } }
  else if (m.k === 'drop') { if (h.c === 5 && me.inn < 0 && dist(me, h) < 14) { h.c = 0; h.wall = min(DIG, h.wall + 1); } }
  else if (m.k === 'crumb') { const v = war.hv[num(m.h, 0, 4) | 0], i = num(m.i, 0, CRUMBS - 1) | 0; if (!h.c && me.inn < 0 && v.on && v.crumb[i] <= 0 && dist(me, crumbAt(v, i)) < 7) { v.crumb[i] = 13; h.c = 2; } }
};
const count = h => { h.fol = h.raid = 0; for (const a of h.ants) if (a.live) { if (a.o === 1) h.fol++; else if (a.o === 2) h.raid++; } };
const hurtAnt = (v, a, k, by) => { a.hp -= armour(v, k); a.foe = null; a.look = 0; if (a.hp > 0) return; giveBack(a); a.live = false; by.kill++; v.lost++; puff(a, v); };
const hurtLeader = (v, k, by) => { v.hp -= (k + armour(v, k)) / 2; if (v.hp > 0) return; v.hp = 0; v.dead = 5; by.kill++; v.lost++; giveBack(v); v.ants.forEach(a => { if (a.o === 1) a.o = 0; }); };
const hurtQueen = (v, k, by) => { v.qhp = max(0, v.qhp - k); if (!v.qhp) { by.kill++; v.grow = v.lay = 0; } };
const store = (h, q) => { if (q.c === 5) return; if (q.c === 1) { h.brood++; if (q === h) h.haul++; } else feed(h, (q.c === 3 ? 3 : 1) + (q === h ? kitOf(h).carry : 0)); q.c = 0; };
const enemyNear = (h, a, r) => { let best = null, d = r; for (const v of war.hv) if (v.on && v !== h) { for (const b of v.ants) if (b.live && b.inn === a.inn) { const q = dist(a, b); if (q < d) { d = q; best = { v, a: b }; } } if (v.own && !v.out && !(v.dead > 0) && bodyOf(v).inn === a.inn) { const q = dist(a, bodyOf(v)); if (q < d) { d = q; best = { v, a: null }; } } } return best; };
const inNest = i => { if (i >= 0) dug = war.hv[i].dug; }; // every nest is dug out as far as its own ants got
const nav = (a, x, z, inn, dt) => { // the next step of the way there: through tunnels, out of one door and in at another
  if (a.inn !== inn) {
    if (a.inn >= 0) { if (hypot(a.x, a.z) < 2.6) { const h = war.hv[a.inn], b = Math.random() * 7; place(a, -1, h.x + cos(b) * 3, h.z + sin(b) * 3); return nav(a, x, z, inn, dt); } x = z = 0; }
    else { const h = war.hv[inn]; if (dist(a, h) < 2.6) { inNest(inn); place(a, inn, rr(-1, 1), rr(2, 3.4)); return nav(a, x, z, inn, dt); } return { x: h.x, z: h.z, door: true }; }
  }
  if (a.inn < 0) return { x, z }; const end = { x, z };
  if ((a.nt -= dt) < 0 || !a.way) { a.nt = rr(.35, .6); a.way = hypot(x - a.x, z - a.z) < 3 || sees(a, end) ? [end] : [...nestPath(a, nearNode(x, z)), end]; } else a.way[a.way.length - 1] = end;
  while (a.way.length > 1 && hypot(a.way[0].x - a.x, a.way[0].z - a.z) < 1.9) a.way.shift(); return a.way[0];
};
const antMind = (h, a, dt) => {
  inNest(a.inn); a.bite = max(0, a.bite - dt); a.cd -= dt; const lead = a.o === 1 ? bodyOf(h) : null, to = a.o === 2 && a.to >= 0 ? war.hv[a.to] : null, far = a.o === 2 && a.to < 0, inside = a.inn === h.i, dh = a.inn < 0 ? dist(a, h) : inside ? 0 : 99;
  if (a.c === 4) { if (inside && dist(a, BP) < 6) { a.c = 0; h.brood++; } } else if (a.c && inside && a.z > 5) store(h, a); if (far && ((a.dig += dt) > 70 || a.inn < 0 && hypot(a.sx - a.x, a.sz - a.z) < 4)) a.o = 0; if (to && !a.c && (!to.on || to.brood < 1 && to.qhp <= 0)) a.o = 0;
  if ((a.look -= dt) < 0) { a.look = rr(.15, .3); a.foe = a.c || war.q !== 1 ? null : enemyNear(h, a, inside ? 60 : far ? 4 : to ? a.inn === to.i ? 11 : 5 : a.o === 1 ? 9 : dh < 19 ? 13 : 5); if (a.foe && a.o === 0 && dh > 22) a.foe = null; }
  let x, z, inn = -1, sp = 8, near = 1; const f = a.foe, fb = f && (f.a || bodyOf(f.v)), on = f && fb.inn === a.inn && (f.a ? f.a.live : f.v.own && !(f.v.dead > 0));
  if (on) {
    x = fb.x; z = fb.z; inn = a.inn; near = 2.1; sp = 9; if (dist(a, fb) < 2.7 && a.cd < 0) { a.cd = rr(.75, 1.05); a.bite = .25; f.a ? hurtAnt(f.v, f.a, jaws(h, 7), h) : hurtLeader(f.v, jaws(h, 4), h); }
  } else if (!a.c && a.inn < 0 && war.q === 1 && (a.beast = war.bs.find(b => b.on && !(b.k && b.st) && dist(a, b) < (a.o ? 7.5 : dh < 12 ? 6 : 0)))) { // something big is in the way: take it on together
    const b = a.beast, g = a.k * 2.4, e = b.k ? 2.6 : 2.9; x = b.x + sin(g) * e; z = b.z + cos(g) * e; sp = 9; near = .9; if (dist(a, b) < 4.4 && a.cd < 0) { a.cd = rr(.75, 1.05); a.bite = .25; a.h = atan2(b.x - a.x, b.z - a.z); hurtBeast(b, jaws(h, 7), h); }
  } else if (a.c === 4) { x = BP.x; z = BP.z; inn = h.i; sp = 7; }
  else if (a.c === 5) { const k = min(h.wall, DIG - 1), b = gateOf(h) + (k % 2 ? -(k + 1) / 2 : k / 2 + 1) * PIECE; x = h.x + sin(b) * RING; z = h.z + cos(b) * RING; sp = 7; near = .8; if (a.inn < 0 && hypot(x - a.x, z - a.z) < 1.8) { a.c = 0; h.wall = min(DIG, h.wall + 1); } } // soil goes up and onto the wall
  else if (a.c) { x = 0; z = 20; inn = h.i; sp = a.c === 1 ? 9 : 7.5; }
  else if (lead) {
    inn = lead.inn; x = lead.x; z = lead.z; near = 2.4 + (a.k % 8) * .6; sp = 12;
    if (inn < 0 && a.inn < 0) { const b = a.k * 2.4, e = 1.6 + a.k * .17; x += cos(b) * e - sin(lead.h) * 4.5; z += sin(b) * e - cos(lead.h) * 4.5; near = 1; } if (inn === a.inn) sp = clamp(hypot(x - a.x, z - a.z) * 2, 5, 13.5);
  }
  else if (far && a.o === 2) { x = a.sx; z = a.sz; sp = 12; }
  else if (to) { // down their hole: half of them for the queen, half for the larvae
    const b = a.k * 2.4, q = to.qhp > 0 && (a.k % 2 || to.brood < 1), e = q ? 3.6 : 1 + a.k % 5; x = (q ? QP : BP).x + cos(b) * e; z = (q ? QP : BP).z + sin(b) * e; inn = to.i; near = 1.4; if (a.inn < 0) sp = 10.5;
    if (a.inn === to.i) { if (q) { if (a.cd < 0 && dist(a, QP) < 6 && !guarded(to)) { a.cd = rr(.75, 1.05); a.bite = .25; a.h = atan2(QP.x - a.x, QP.z - a.z); hurtQueen(to, jaws(h, 4), h); } } else if (to.brood > 0 && dist(a, BP) < 7.5 && (a.dig += dt) > 1.6) { a.dig = 0; to.brood--; a.c = 1; a.from = to.i; } }
  }
  else if (h.alarm) { x = 0; z = 30; inn = h.i; sp = 10; }    // raiders below: everyone still up here runs home
  else if (h.eggs > 0 && war.q === 1 && (a.k % 3 === 0 && a.k % 9 || inside && h.eggs > 2)) { // nurses carry the queen's eggs to the nursery
    x = EGGS.x; z = EGGS.z; inn = h.i; sp = 7; near = 1.2; if (inside && dist(a, EGGS) < 2.6) { h.eggs--; a.c = 4; a.bite = .25; }
  } else if (h.own && a.k % 5 === 1 && war.q === 1 && (h.dug < 1 ? h.n >= spaceOf(h) - 3 : h.wall < DIG)) { // it is getting crowded: dig
    dug = h.dug; const e = digEnd(); x = e.x; z = e.z; inn = h.i; sp = 7; near = 1.5; if (inside && dist(a, e) < 3.6 && a.cd < 0) { a.cd = 2; a.bite = .25; h.dug = min(1, h.dug + pellet(h)); a.c = 5; inNest(a.inn); }
  } else if (a.k % 3 && war.q === 1 && h.food < 20 && h.crumb.some(c => c <= 0)) { // two in three bring in the food around the nest; the rest stay below with the queen
    let i = a.k % CRUMBS; while (h.crumb[i] > 0) i = (i + 1) % CRUMBS; const s = crumbAt(h, i); x = s.x; z = s.z; sp = 7; near = 1.2; if (a.inn < 0 && dist(a, s) < 2) { h.crumb[i] = 13; a.c = 2; a.bite = .25; }
  } else if (a.k % 9 === 0) { const b = a.k + sin(time * .13 + a.k) * 1.5, d = 5.5 + a.k % 4; x = h.x + cos(b) * d; z = h.z + sin(b) * d; sp = 5; } // a few guards at the door
  else { const q = nook(h, a); x = q.x; z = q.z; inn = h.i; sp = 5.5; }
  let w = nav(a, x, z, inn, dt); const was = a.inn < 0 ? war.hv.map(v => v.on && v !== h && v.wall ? dist(a, v) : 0) : null; if (was) for (const v of war.hv) if (was[v.i] && was[v.i] < 45) { const q = roundWall(v, a, w.x, w.z); if (q) w = { ...q, door: w.door }; }
  const l = a.inn === inn ? hypot(x - a.x, z - a.z) : 99, ox = a.x, oz = a.z;
  if (l > near) { let tx = w.x, tz = w.z; if (a.dodge > 0) { a.dodge -= dt; const g = atan2(tx - a.x, tz - a.z) + a.side; tx = a.x + sin(g) * 5; tz = a.z + cos(g) * 5; } walk(a, tx, tz, sp * pace(h), dt); a.stuck = hypot(a.x - ox, a.z - oz) < sp * dt * .25 ? a.stuck + dt : max(0, a.stuck - dt); if (a.stuck > .7) { a.stuck = 0; a.way = null; a.dodge = a.inn < 0 ? rr(.5, 1.1) : rr(.15, .4); a.side = Math.random() < .5 ? 1.4 : -1.4; } }
  else { if (on) a.h = atan2(fb.x - a.x, fb.z - a.z); gait(a, 0, dt); }
  if (a.inn < 0 && was) for (const v of war.hv) if (was[v.i] && was[v.i] < 12) wallStop(v, a, was[v.i]);
  if (a.inn < 0) { if (!w.door) { out(a, h.x, h.z, 2.7); if (to) out(a, to.x, to.z, 2.7); } } else if (war.hv[a.inn].qhp > 0) out(a, QP.x, QP.z, 2.6);
};
/* things that live on the roads between the nests */
const HARD = [150, 130], MEAT = [3, 6];                        // spider, locust: how much biting they take, loads of food they are worth
const road = b => { // somewhere between two nests, away from every door
  const H = war.hv.filter(h => h.on); let x = 0, z = 0; for (let i = 0; i < 40; i++) { const p = H[floor(Math.random() * H.length)], q = H[floor(Math.random() * H.length)]; if (p === q) continue; const u = rr(.36, .64); x = lerp(p.x, q.x, u) + rr(-7, 7); z = lerp(p.z, q.z, u) + rr(-7, 7); if (hypot(x, z) > 27 && H.every(h => dist(h, { x, z }) > 23) && war.bs.every(o => o === b || !o.on || dist(o, { x, z }) > 16)) break; }
  Object.assign(b, { on: true, x, z, ox: x, oz: z, h: Math.random() * 7, hp: HARD[b.k], st: 0, t: rr(1, 4), hit: 0, u: 0, to: null, tx: null });
};
const hurtBeast = (b, k, by) => { if (!b.on) return; b.hp -= k; if (b.k && b.st === 0) b.t = min(b.t, b.hp < HARD[1] * .45 ? 3.5 : 1.1); if (b.hp > 0) return; b.on = false; b.back = rr(22, 40); feed(by, MEAT[b.k]); by.kill++; };
const tickBeast = (b, dt) => {
  if (!b.on) { if (war.q === 1 && war.bs.indexOf(b) < war.hv.filter(h => h.on).length * 2 - 1 && (b.back -= dt) < 0) road(b); return; } b.t -= dt; b.hit -= dt;
  let foe = null, d = b.k ? 4.6 : 13; for (const h of war.hv) if (h.on && !h.out) { for (const a of h.ants) if (a.live && a.inn < 0) { const q = dist(a, b); if (q < d) { d = q; foe = { v: h, a }; } } if (h.own && !(h.dead > 0) && bodyOf(h).inn < 0) { const q = dist(bodyOf(h), b); if (q < d) { d = q; foe = { v: h, a: null }; } } }
  const nobody = { kill: 0 }, hit = (f, k) => f.a ? hurtAnt(f.v, f.a, k, nobody) : hurtLeader(f.v, k, nobody), away = hypot(b.x - b.ox, b.z - b.oz);
  if (b.k) { // a locust sits, kicks whoever is behind it, and hops a little way off
    if (b.st) { b.u += dt / .75; b.x += sin(b.h) * 15 * dt; b.z += cos(b.h) * 15 * dt; if (b.u >= 1) { b.u = 0; b.st = 0; b.t = b.hp < HARD[1] * .45 ? rr(7, 10) : rr(4, 8); } }
    else { if (foe && b.hit < 0) { b.hit = 1.7; for (const h of war.hv) if (h.on) for (const a of h.ants) if (a.live && a.inn < 0 && dist(a, b) < 4.4 && Math.random() < .5) { hurtAnt(h, a, 12, nobody); const g = atan2(a.x - b.x, a.z - b.z); a.x += sin(g) * 2.5; a.z += cos(g) * 2.5; } if (!foe.a) hit(foe, 12); } if (b.t < 0) { b.st = 1; b.u = 0; b.h = away > 10 ? atan2(b.ox - b.x, b.oz - b.z) + rr(-.5, .5) : Math.random() * 7; } }
    return;
  }
  let sp = 0; const to = (x, z, v) => { const df = wrap(atan2(x - b.x, z - b.z) - b.h); b.h += clamp(df, -3.6 * dt, 3.6 * dt); sp = v * max(.15, cos(min(1.5, abs(df)))); }; b.st = b.hit > .9 ? 1 : 0;
  if (foe && away < 24) { const p = foe.a || bodyOf(foe.v); if (d > 3.6) to(p.x, p.z, 8.6); else { to(p.x, p.z, 0); sp = 0; } if (d < 4.6 && b.hit < 0) { b.hit = 1.9; hit(foe, foe.a ? 30 : 22); } }
  else { if (!b.to || b.t < 0) { b.t = rr(3, 7); const a = Math.random() * 7; b.to = { x: b.ox + cos(a) * rr(3, 12), z: b.oz + sin(a) * rr(3, 12) }; } if (dist(b, b.to) > 2) to(b.to.x, b.to.z, 4); }
  b.x += sin(b.h) * sp * dt; b.z += cos(b.h) * sp * dt; for (const h of war.hv) if (h.on) out(b, h.x, h.z, 17);
};
const tickHost = dt => {
  war.clock = max(0, war.clock - dt);
  if (war.q === 0 && war.clock <= 0) { war.q = 1; war.clock = ROUND; }
  for (const h of war.hv) if (h.on) {
    h.cool -= dt; if (h.own && h.own !== war.me && (h.seen += dt) > 8) obey(h.own, { k: 'bye' });
    if (war.q === 2 || h.out) continue;
    if (war.q === 1 && h.qhp <= 0 && !liveOf(h)) { h.out = 1 + war.hv.filter(v => v.on && v.out).length; giveBack(h); h.dead = 0; continue; } // no queen and no ants: this colony is finished
    if (h.own) { const at = bodyOf(h).inn; if (war.q === 1 && at >= 0 && at !== h.i) h.hot = 1; if (h.dead > 0) { if ((h.dead -= dt) <= 0) { h.dead = 0; h.hp = 100; } } else { const home = bodyOf(h).inn === h.i; h.hp = min(100, h.hp + dt * (home ? 7 : 1)); if (h.c && home) store(h, h); } }
    else if (!war.hv.some(v => v.on && v.own && v.hot && !v.out)) h.mind = max(h.mind, 25 + h.i * 5); // a hive nobody leads keeps the peace until a player attacks somebody
    else if (war.q === 1 && (h.mind -= dt) < 0) { // then it strikes back at that player
      h.mind = rr(40, 60); const T = war.hv.filter(v => v.on && v.own && v.hot && !v.out), v = T[floor(Math.random() * T.length)]; if (v) pick(h, Math.ceil(liveOf(h) * (h.qhp > 0 ? rr(.3, .45) : 1))).forEach(a => { a.o = 2; a.to = v.i; a.dig = 0; });
    }
    h.n = liveOf(h); h.alarm = war.q === 1 && war.hv.some(v => v.on && v !== h && (v.ants.some(a => a.live && a.inn === h.i) || v.own && !(v.dead > 0) && bodyOf(v).inn === h.i));
    for (const a of h.ants) if (a.live) antMind(h, a, dt); count(h);
    for (let i = 0; i < CRUMBS; i++) if (h.crumb[i] > 0) h.crumb[i] -= dt;
    if (h.qhp > 0) h.qhp = min(QUEEN, h.qhp + dt * 1.5);
    if (war.q === 1 && h.qhp > 0) { // food feeds the queen, she lays eggs, nurses carry them to the nursery, and fed larvae grow into ants. The more ants stay home, the faster it goes
      const home = h.ants.filter(a => a.live && a.o === 0).length, care = min(2, .4 + home * .1) * (h.own ? 1 + .08 * kitOf(h).crop : WILD.grow * diff('grow')), bed = liveOf(h) < spaceOf(h) && h.ants.find(a => !a.live);
      if (h.eggs < 6 && h.brood < (h.own ? 16 : WILD.brood) && (h.lay += dt * care * (h.food > 0 ? 1 : .35)) > 5) { h.lay = 0; h.eggs++; if (h.food > 0) h.food--; }
      if (h.eggs && !home && (h.old += dt) > 14) { h.old = 0; h.eggs--; h.brood++; } // with nobody to carry them, eggs hatch slowly where they lie
      if (bed && h.brood > 0 && (h.food > 0 || liveOf(h) < 3)) { if ((h.grow += dt * (h.food > 0 ? care : .35)) > 3.5) { h.grow = 0; if (h.food > 0) h.food--; h.brood--; spawn(h, bed); } } else h.grow = 0;
    }
  }
  if (war.q < 2) for (const b of war.bs) tickBeast(b, dt);
  const H = war.hv.filter(h => h.on); for (const h of H) for (const a of h.ants) if (a.live) for (const b of h.ants) if (b.live && b.k > a.k && b.inn === a.inn && abs(a.x - b.x) < 1.3 && abs(a.z - b.z) < 1.3) out(b, a.x, a.z, 1.3); // no walking through each other
  for (const s of sources) if (s.amt < s.max) { const w = floor(s.amt); s.amt = min(s.max, s.amt + dt * .22); if (floor(s.amt) !== w) placeSource(s); }
  const up = H.filter(h => !h.out); if (war.q === 1 && (war.clock <= 0 || up.length < 2 || !up.some(h => h.own))) { for (const h of H) { giveBack(h); h.ants.forEach(giveBack); } war.q = 2; war.clock = 0; }
};

/* ---- on every player's machine ---- */
const fall = (a, h, size) => { // leaves a body behind
  if (war.dead.length > 50) war.dead.shift(); const d = mk(size ? 'queen' : 'worker', a.zone, a.x, a.z, size || a.size); Object.assign(d, { inn: a.inn, h: a.h, y: a.y, up: a.up.clone(), tint: a.tint, paint: size ? null : PAINT[h.col].c, die: .001, side: Math.random() < .5 ? 2.85 : -2.85, lift: 0 }); war.dead.push(d); };
const puff = (a, h) => { fall(a, h); war.puffs.push({ x: a.x, z: a.z, inn: a.inn, t: 0, c: PAINT[h.col].c }); if (a.inn === P.inn && dist(a, P) < 26) beep(120, .16, 'triangle', .08, 45); };
const fresh = () => { fog.fill(0); war.hv.forEach(h => h.known = false); war.fogT = 0; war.last = null; war.dead.length = 0; if (war.res) { war.res = false; if (mode === 'card') shut(); } if (mine()) settle(); };
const order = (k, x) => { const h = mine(); if (!h || h.dead > 0 || h.out) return; tellHost({ k, ...x }); };
const squad = v => { const h = mine(); if (!h) return; if (h.fol && v > h.fol && !atHome(h)) { say(GOHOME); return; } war.n = clamp(v, 1, NEST); if (h.fol) order('follow', { n: war.n }); };
const GOHOME = 'Go back to your nest to recruit ants.';
const follow = () => { const h = mine(); if (mode !== 'play' || !h) return; if (h.fol) { order('follow', { n: 0 }); sfx.drop(); } else if (!atHome(h)) say(GOHOME); else if (!h.home) say('No ants are home to recruit.'); else { order('follow', { n: war.n }); sfx.alarm(); ring = .01; } };
const attack = () => { const h = mine(), v = war.hv[war.aim]; if (mode !== 'play' || !h) return; if (war.q !== 1) { say('Wait for the doors to open.'); return; } if (!h.fol && !atHome(h)) { say(GOHOME); return; } const k = h.fol || min(war.n, h.home); if (!k) { say('No ants are home to send.'); return; } sfx.alarm(); ring = .01; if (!v) { order('scout', { n: war.n, a: +wrap(camY).toFixed(2) }); say(`${k} ${k === 1 ? 'scout heads' : 'scouts head'} out that way.`); return; } order('attack', { h: v.i, n: war.n }); say(`${k} ${k === 1 ? 'ant marches' : 'ants march'} on ${whose(v)}.`); learn('battle'); };
const whose = h => h.own ? `${nameOf(h)}’s nest` : `the ${PAINT[h.col].n.toLowerCase()} nest`;
const warSpots = () => {
  const m = mine(), o = []; if (!m || m.dead > 0 || m.out || war.q !== 1) return null;
  const nip = (h, i) => () => { if (P.bite > 0) return; P.bite = .25; sfx.bite(); order('bite', { h: h.i, i }); };
  for (const h of war.hv) if (h.on && h !== m) {
    const col = PAINT[h.col].n.toLowerCase(); for (const a of h.ants) if (a.live && a.inn === P.inn) { const d = dist(P, a); if (d < 4.4) o.push({ d, pr: -2, label: `Bite the ${col} ant`, act: nip(h, a.k) }); }
    if (h.own && !h.out && !(h.dead > 0) && h.b.inn === P.inn) { const d = dist(P, h.b); if (d < 4.6) o.push({ d, pr: -2, label: 'Bite ' + nameOf(h), act: nip(h, -1) }); }
    if (P.inn !== h.i) continue; const d = dist(P, QP), e = dist(P, BP); if (d < 6.4 && h.qhp > 0) guarded(h) ? o.push({ d, pr: 3, label: 'Her guards are in the way', act: () => say('Bite down the ants around the queen first.') }) : o.push({ d, pr: -4, label: 'Bite the queen', act: nip(h, -2) }); if (e < 9 && !m.c && h.brood > 0) o.push({ d: e, pr: -3, label: 'Steal a larva', act: () => { P.bite = .25; order('grab', { h: h.i }); } });
  }
  if (P.inn < 0) war.bs.forEach((b, i) => { const d = dist(P, b); if (b.on && d < (b.k ? 6 : 6.6) && !(b.k && b.st)) o.push({ d, pr: -2, label: b.k ? 'Bite the locust' : 'Bite the spider', act: () => { if (P.bite > 0) return; P.bite = .25; sfx.bite(); order('beast', { i }); } }); });
  if (P.inn === m.i && !m.c && (m.dug < 1 || m.wall < DIG)) { const d = dist(P, digEnd()); if (d < 5) o.push({ d, pr: 0, label: 'Bite out a pellet', act: () => { if (P.bite > 0) return; P.bite = .25; sfx.dig(); order('dig'); } }); }
  if (m.c === 5 && P.inn < 0 && dist(P, m) > 4.5 && dist(P, m) < 13) o.push({ d: 0, pr: 0, label: m.wall < DIG ? 'Pack soil onto the wall' : 'Drop the soil', act: () => { P.bite = .25; sfx.drop(); order('drop'); } });
  if (!m.c && P.inn < 0) sources.forEach((s, i) => { const d = dist(P, s); if (s.amt >= 1 && d < s.r + 3) o.push({ d, pr: 1, label: 'Take a piece of ' + s.name, act: () => { P.bite = .25; order('food', { i }); } }); });
  if (!m.c && P.inn < 0) for (const h of war.hv) if (h.on) for (let i = 0; i < CRUMBS; i++) if (h.crumb[i] <= 0) { const d = dist(P, crumbAt(h, i)); if (d < 3.2) o.push({ d, pr: 1, label: 'Pick up food', act: () => { P.bite = .25; order('crumb', { h: h.i, i }); } }); }
  return o.sort((a, b) => a.pr - b.pr || a.d - b.d)[0] || null;
};
const warTask = m => !m ? 'Finding your nest.' : m.out ? 'Your queen and all your ants are dead. You can watch the rest of the war.' : m.dead > 0 ? `You were bitten down. A new ant wakes in ${Math.ceil(m.dead)}.` : war.q === 0 ? `The doors open in ${Math.ceil(war.clock)}. Your ants are getting ready to gather food.` : m.c === 1 ? 'Carry the larva to your own nest!' : m.c === 5 ? 'Carry the soil out of your nest and pack it onto the wall by the door.' : m.c ? 'Take the food home. It feeds the queen and the larvae.' : m.hp < 35 ? 'You are hurt. You heal faster down in your own nest.' : m.qhp <= 0 ? 'Your queen is dead, so no new ants will hatch. Keep the last ones alive!' : P.inn >= 0 && P.inn !== m.i ? 'You are in their nest! Steal larvae from the nursery, or kill the guards and then the queen.' : P.inn >= 0 && !m.fol && m.dug < 1 && m.live >= spaceOf(m) ? `Your nest is full at ${spaceOf(m)} ants. Dig out the new room beside the queen to make space.` : m.hot && war.hv.some(h => h.on && h !== m && h.known && !h.out) ? 'You are at war. Send ants to a nest you have found, or keep them home to guard your queen.' : m.fol ? 'Your ants follow you. Explore the garden together, or send them home to work.' : P.inn >= 0 ? 'Let your colony grow. Your ants bring food, the queen lays eggs and the larvae hatch.' : 'Gather food for your nest and look around. The map fills in as you explore.'; // nobody is told to attack before they have chosen to
const clockText = () => { const s = Math.ceil(war.clock); return war.q === 1 ? floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : war.q ? 'Over' : 'Get ready'; };
const span = (cls, text) => { const e = document.createElement('span'); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let warKey = '';
const warHud = () => {
  const m = mine(), v = war.hv[war.aim], live = m ? m.live : 0, home = m ? m.home : 0, near = m && atHome(m), go = m ? m.fol || (near ? min(war.n, home) : 0) : 0;
  const t = warTask(m); if (textOf($('ttext')) !== t) $('ttext').textContent = t; if (textOf($('tname')) !== 'Colony war') $('tname').textContent = 'Colony war';
  const H = war.hv.filter(h => h.on), key = [war.aim, war.n, near, clockText(), live, home, war.q, m && [m.fol, m.raid, m.food, m.brood, m.eggs, m.lvl, m.pot, m.dug, m.lost, m.kill], ...H.map(h => [h.col, h.lvl, h.own, h.brood, sizeOf(h), h.out, h.qhp > 0])].join(); if (key === warKey) return; warKey = key;
  $('sclock').textContent = clockText(); $('srows').replaceChildren(...H.slice().sort((a, b) => rankOf(b) - rankOf(a)).map(h => { const li = document.createElement('li'), s = span('sw'); s.style.background = PAINT[h.col].h; li.append(s, span('nm', nameOf(h)), span('ct', h.out ? 'Out' : h.qhp > 0 ? sizeOf(h) : 'No queen, ' + sizeOf(h))); li.className = (h === m ? 'me' : '') + (h.out ? ' gone' : ''); return li; }));
  $('nants').textContent = m ? `${live} of ${spaceOf(m)}` : live; $('nfood').textContent = m ? m.food : 0; $('nbrood').textContent = m ? m.brood : 0; $('neggs').textContent = m ? m.eggs : 0; $('nlvl').textContent = m ? `${m.lvl} of 5` : ''; $('nnextl').textContent = m && m.lvl < 5 ? GROW[m.lvl] : 'Next'; $('nnextl').hidden = $('nnext').hidden = !m || m.lvl > 4; $('nnext').textContent = m && m.lvl < 5 ? `${m.pot} of ${COST[m.lvl]}` : 'Done'; $('nlost').textContent = m ? m.lost : 0; $('nkill').textContent = m ? m.kill : 0; if (!m) return;
  const pips = []; for (let i = 0; i < live; i++) { const p = span(i < go ? 'go' : i < go + (home - (m.fol ? 0 : go)) ? 'stay' : 'out'); if (i < go) p.style.background = PAINT[m.col].h; pips.push(p); } $('cpips').replaceChildren(...pips); $('cpips').className = live > 16 ? 'many' : '';
  const stay = m.fol ? home : home - go; $('cgo').textContent = `${go} ${m.fol ? go === 1 ? 'follows you' : 'follow you' : 'to recruit'}`; $('cstay').textContent = `${stay} ${stay === 1 ? 'stays' : 'stay'} in the nest`; $('cout').textContent = m.raid ? `${m.raid} away` : ''; $('cnum').textContent = war.n;
  $('cfollow').lastElementChild.textContent = m.fol ? 'Send home' : 'Recruit'; $('cfollow').classList.toggle('dim', !m.fol && !near); $('cattack').classList.toggle('dim', !m.fol && !near); $('cattack').lastElementChild.textContent = v ? 'Attack ' + whose(v) : 'Scout ahead'; $('cnext').hidden = war.hv.filter(h => h.on && h !== m && h.known && !h.out).length < 2; $('cattack').style.boxShadow = v ? `inset 0 0 0 4px ${PAINT[v.col].h}` : '';
};
const tags = [], warTags = () => { // names and nests, floating in the view
  const L = [], u = war.hv[P.inn]; if (u) { L.push([QP.x, 6.5, QP.z, u.qhp > 0 ? u.qhp < QUEEN * .97 ? 'Queen, hurt' : 'Queen' : 'No queen', u, 70], [BP.x, 6, BP.z, `${u.brood} larvae`, u, 70], [0, 5, 0, 'Way out', u, 70]); if (u === mine() && (u.dug < 1 || u.wall < DIG)) { const e = digEnd(); L.push([e.x, 5, e.z, u.dug < 1 ? `Dig here, ${Math.round((1 - u.dug) * DIG)} left` : 'Loose soil for the wall', u, 45]); } for (const h of war.hv) if (h.on && h !== mine() && h.own && !h.out && !(h.dead > 0) && h.b.inn === P.inn) L.push([h.b.x, (h.b.y || 0) + 3, h.b.z, nameOf(h), h, 60]); }
  else for (const h of war.hv) if (h.on) { if (h === mine()) L.push([h.x, topY(h.x, h.z) + 7, h.z, 'Your nest', h, 0]); else { h.known && L.push([h.x, topY(h.x, h.z) + 7, h.z, h.out ? `${nameOf(h)}, gone` : h.qhp <= 0 ? `${nameOf(h)}, no queen` : h.qhp < QUEEN * .97 ? `${nameOf(h)}, queen hurt` : `${nameOf(h)}, level ${h.lvl}, ${h.brood} larvae`, h, 0]); if (h.own && !h.out && !(h.dead > 0) && h.b.inn < 0 && sight(h.b)) L.push([h.b.x, (h.b.y || 0) + 3, h.b.z, nameOf(h), h, 60]); } }
  while (tags.length < L.length) { const s = span(''); tags.push(s); $('tags').append(s); }
  tags.forEach((s, i) => { const q = L[i]; let on = !!q; if (on) { v1.set(q[0], q[1], q[2]); const far = v1.distanceTo(cam.position); v1.project(cam); on = v1.z < 1 && abs(v1.x) < 1.05 && abs(v1.y) < 1.05 && (!q[5] || far < q[5]); if (on) { s.style.transform = `translate(${((v1.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - v1.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%,-50%)`; if (textOf(s) !== q[3]) s.textContent = q[3]; s.style.borderColor = PAINT[q[4].col].h; s.className = q[4].i === war.aim && !q[5] ? 'aim' : ''; } } s.hidden = !on; });
};
const tickWar = dt => {
  const id = meId(); if (id !== war.me) { const h = mine(); if (h) h.own = id; if (war.host === war.me) war.host = id; war.me = id; } // joined or left the voice party half way through
  war.heard += dt; const host = war.host === war.me; let m = mine(); const dug0 = dug;
  if (!m && !host && (war.tj -= dt) < 0) { war.tj = 1; post({ t: 'e', w: war.id, k: 'join', c: war.want }, true, war.host); }
  if ((war.tp -= dt) < 0 && m) { war.tp = .08; post({ t: 'p', w: war.id, x: +P.x.toFixed(2), z: +P.z.toFixed(2), h: +wrap(P.h).toFixed(2), n: P.inn, u: Object.values(kit).join('') }, false); }
  if (host) { tickHost(dt); dug = dug0; if ((war.ts -= dt) < 0) { war.ts = .05; post(snapshot(), false); } }
  else { // glide towards what the host last said
    war.clock = max(0, war.clock - dt); const k = 1 - exp(-11 * dt); for (const h of war.hv) if (h.on) { h.dead = max(0, h.dead - dt); for (const a of h.ants) if (a.live) glide(a, k, dt); if (h.own !== war.me) h.seen += dt; }
    for (const b of war.bs) if (b.on && b.tx != null) { b.x = lerp(b.x, b.tx, k); b.z = lerp(b.z, b.tz, k); b.h += wrap(b.th - b.h) * k; b.u = b.st ? lerp(b.u, b.tu, min(1, k * 1.6)) : 0; }
    const others = war.hv.filter(h => h.on && h.own && h.own !== war.host && (h.own === war.me || h.seen < 3)).map(h => h.own).sort(), rank = max(0, others.indexOf(war.me)); // the host went quiet: the next in line carries on
    if (m && war.heard > 2.5 + rank * 1.2) { const old = war.hv.find(h => h.own === war.host); war.e++; war.host = war.me; war.ts = 0; for (const h of war.hv) for (const a of h.ants) { a.hp = 30; a.o = a.o === 1 ? 1 : 0; a.foe = null; if (a.c === 1) a.from = h.i; } for (const h of war.hv) if (h.c === 1) h.from = h.i; if (old) old.seen = max(old.seen, 5); say('The game moved to your computer. Carry on!'); }
  }
  for (const h of war.hv) if (h.on && h.own && h.own !== war.me) { if (h.b.tx != null) glide(h.b, 1 - exp(-13 * dt), dt); h.b.bite = max(0, h.b.bite - dt); }
  for (const h of war.hv) if (h.on) { // leaders and queens fall too
    const gone = h.dead > 0 || h.out > 0; if (gone && !h.wasGone && h.own) fall(bodyOf(h), h); h.wasGone = gone; if (h.qhp <= 0 && h.hadQueen) fall(h.queen, h, 2.1); h.hadQueen = h.qhp > 0;
  }
  for (const d of war.dead) d.die += dt; war.dead = war.dead.filter(d => d.die < (d.kind === 'queen' ? 60 : 9.5));
  for (const q of war.puffs) q.t += dt; war.puffs = war.puffs.filter(q => q.t < .7); war.cry -= dt;
  inNest(P.inn); m = mine(); if (!m) return; if (!war.born) settle(); m.live = liveOf(m); m.home = max(0, m.live - m.fol - m.raid); P.paint = PAINT[m.col].c; P.hive = m; P.energy = m.hp; P.carry = m.c === 1 ? 'grub' : m.c === 5 ? 'soil' : m.c ? 'food' : null; P.ccol = null;
  const w = war.last, now = { hp: m.hp, dead: m.dead > 0, dug: m.dug, wall: m.wall, lvl: m.lvl, brood: m.brood, haul: m.haul, c: m.c, q: war.q, live: m.live, food: m.food, qhp: m.qhp, out: m.out }; war.last = now;
  if (w) {
    if (now.hp < w.hp - 1 && !now.dead) { hurt = max(hurt, .6); sfx.hurt(); rumble(140, .5); } if (now.dead && !w.dead) { hurt = 1; sfx.hurt(); rumble(500, .8); settle(); }
    if (now.c && !w.c && now.c !== 5) sfx.pick(); if (now.haul > w.haul) { sfx.good(); say('You carried a larva home. It is one of yours now.'); }
    if (now.brood < w.brood - (now.live > w.live ? 1 : 0) && war.cry < 0) { war.cry = 7; sfx.alarm(); say('Your nest is being raided!'); } if (now.q === 1 && w.q === 0) { sfx.alarm(); say('The doors are open. Your ants go out for food.'); }
    if (now.dug >= 1 && w.dug < 1 && w.dug > 0) { sfx.good(); say('The new room is finished. There is space for 30 ants now!', 4); }
    if (now.wall >= DIG && w.wall < DIG && w.wall > 0) { sfx.good(); say('The wall is up! Enemies can only come in through the gap.', 4); }
    if (now.lvl > w.lvl) { sfx.good(); say(`Level ${now.lvl}! All your ants have ${GOT[GROW[now.lvl - 1]]} now.`, 4); }
    else if (now.food - w.food >= 4) { sfx.good(); say('Your colony brought down a locust. That is six loads of food!', 4); }
    if (now.qhp < w.qhp - 2 && !(war.qcry > time)) { war.qcry = time + 6; sfx.alarm(); say(now.qhp > 0 ? 'Your queen is being bitten! Get home!' : 'Your queen is dead.', 4); }
    if (now.q === 2 && w.q !== 2) results(); else if (now.out && !w.out) { war.res = true; sfx.hurt(); card(`<h2 id="ch">Your colony is gone</h2><p>Your queen and all your ants are dead. The other colonies fight on, and you can play again in the next round.</p>`, [['Keep watching', () => { war.res = false; }], ['Leave the war', quit]]); }
  }
  if (m && !!m.hot !== !!war.hot) { war.hot = m.hot; if (m.hot && war.hv.some(h => h.on && !h.own && !h.out)) say('You attacked! The wild ants may now strike back at you.', 5); }
  if (P.inn < 0) for (const b of war.bs) { b.seen -= dt; if (b.on && b.seen <= 0 && dist(P, b) < 17 && !m.out) { b.seen = 40; say(b.k ? 'A locust! It kicks, but it is worth six loads of food.' : 'A spider on the road! Fight it together or go round it.', 4); } if (b.on && !m.out) out(P, b.x, b.z, b.k ? 2.3 : 3.4); }
  if ((war.fogT = (war.fogT || 0) - dt) < 0) { war.fogT = .2; lookOut(); }
  const was = war.hv[war.aim], can = h => h && h.on && h !== m && h.known && !h.out; // on the surface you aim by looking; underground the last choice stays
  if (P.inn < 0 && !(war.hold > time)) { let best = .55; war.aim = -1; for (const h of war.hv) if (can(h)) { const d = abs(wrap(atan2(h.x - P.x, h.z - P.z) - camY)) - (h === was ? .08 : 0); if (d < best) { best = d; war.aim = h.i; } } }
  else if (!can(was)) { const h = war.hv.find(can); war.aim = h ? h.i : -1; }
};
const nextAim = () => { const m = mine(), L = war.hv.filter(h => h.on && h !== m && h.known && !h.out); if (!L.length) return; const i = L.findIndex(h => h.i === war.aim); war.aim = L[(i + 1) % L.length].i; war.hold = time + 5; sfx.touch(); };
const warDoor = () => { // the hole you are standing at: { d: how far, i: where it leads }
  if (P.inn >= 0) return { d: hypot(P.x, P.z), i: -1 }; let q = { d: 99, i: -1 }; for (const h of war.hv) if (h.on) { const d = dist(P, h); if (d < q.d) q = { d, i: h.i }; } return q;
};
const warCross = i => {
  $('fade').style.opacity = 1; setTimeout(() => $('fade').style.opacity = 0, 260); beep(180, .3, 'sine', .08, i < 0 ? 380 : 90);
  if (i < 0) { const h = war.hv[P.inn], v = war.hv[war.aim], q = v && v !== h ? v : { x: 0, z: 0 }, a = atan2(q.x - h.x, q.z - h.z); teleport('top', h.x + sin(a) * 4, h.z + cos(a) * 4, a); } else { const h = war.hv[i]; carve(h); teleport('nest', 0, 3, 0); h.known = true; if (h !== mine()) say(`You are inside ${whose(h)}!`, 4); }
  P.inn = i; war.tp = 0;
};
const warGoal = (n, t) => {
  const m = mine(), v = m && (m.hot || P.inn >= 0 && P.inn !== m.i) ? war.hv[war.aim] : null; if (!m || m.out) return t(P); const w = m.c || m.hp < 35 ? m : v; if (m.c === 5) return t(P); if (P.inn < 0) return t(w && w !== m && roundWall(w, P, w.x, w.z) || w || P); if (P.inn === m.i && !w && m.dug < 1 && m.live >= spaceOf(m)) { const e = digEnd(); return n(e.x, e.z, 'q1'); } if (!w || w.i !== P.inn) return t(P);
  return w === m || w.qhp > 0 && (w.brood < 1 || !guarded(w)) ? n(QP.x, QP.z - 4, 'queen') : n(BP.x, BP.z, 'nursery');
};
const glide = (a, k, dt) => { if (a.tx == null) return; const x = a.x, z = a.z; a.x = lerp(a.x, a.tx, k); a.z = lerp(a.z, a.tz, k); a.h += wrap(a.th - a.h) * k; a.bite = max(0, a.bite - dt); gait(a, hypot(a.x - x, a.z - z) / dt, dt); };
const results = () => {
  if (mode === 'card') shut();
  const H = war.hv.filter(h => h.on).sort((a, b) => rankOf(b) - rankOf(a)), top = H.filter(h => rankOf(h) === rankOf(H[0])), m = mine(), won = top.includes(m); if (won) sfx.good(); if (!$('wwrap').hidden) shutPick();
  card(`<h2 id="ch">${top.length > 1 ? won ? 'A draw' : 'They share the win' : won ? 'Your colony wins' : `${esc(nameOf(H[0]))} ${H[0].own ? 'wins' : 'win'}`}</h2><p class="do">${H.filter(h => !h.out).length < 2 ? 'The last colony standing.' : 'Time ran out, so the biggest colony wins.'} ${H.reduce((n, h) => n + h.lost, 0)} ants died in this war.</p><p>${won ? 'The stolen larvae will hatch in your nest and work for you as if they had been born there.' : 'Ants really do this. Some kinds raid other nests for larvae, and the young ants grow up working for the colony that took them.'}</p><table><tr><th>Nest</th><th>Queen</th><th>Ants</th><th>Larvae</th><th>Killed</th><th>Lost</th></tr>${H.map(h => `<tr><td><i style="background:${PAINT[h.col].h}"></i>${esc(nameOf(h))}</td><td>${h.qhp > 0 ? 'Alive' : 'Dead'}</td><td>${liveOf(h)}</td><td>${h.brood}</td><td>${h.kill}</td><td>${h.lost}</td></tr>`).join('')}</table>`, [['Fight again', () => tellHost({ k: 'again' })], ['Leave the war', quit]]); war.res = true;
};
const drawWar = t => {
  const m = mine(), u = war.hv[P.inn], here = q => q.inn === P.inn;
  for (const h of war.hv) if (h.on) {
    const p = PAINT[h.col].c; for (const a of h.ants) if (a.live && here(a)) { a.paint = p; a.hive = h; a.carry = a.c === 1 ? 'grub' : a.c === 2 ? 'food' : a.c === 4 ? 'egg' : a.c === 5 ? 'soil' : null; drawAnt(a, t); if (h === m && a.o === 1) dot(a.x, a.y + 2.1 + sin(t * 4 + a.k) * .1, a.z, p.r, p.g, p.b, .95); }
    if (h.own && h !== m && !h.out && !(h.dead > 0) && here(h.b)) { h.b.paint = p; h.b.hive = h; h.b.carry = h.c === 1 ? 'grub' : h.c === 5 ? 'soil' : h.c ? 'food' : null; drawAnt(h.b, t); }
  }
  for (const d of war.dead) if (here(d)) drawAnt(d, d.die < 2 ? t : 0);
  for (const q of war.puffs) if (here(q)) { const u = q.t / .7, y = yAt(P.zone, q.x, q.z); for (let i = 0; i < 9; i++) { const a = i * .7, d = .4 + u * 2; dot(q.x + cos(a) * d, y + .6 + sin(u * PI) * 1.2, q.z + sin(a) * d, q.c.r, q.c.g, q.c.b, 1 - u); } }
  if (u) { // one nest from the inside
    const p = PAINT[u.col].c; if (u.qhp > 0) { u.queen.amp = 0; u.queen.ph = 0; drawAnt(u.queen, t); }
    for (let i = 0; i < min(u.brood, 60); i++) { const a = i * 2.4, d = 1.1 + Math.sqrt(i) * 1.05, x = BP.x + cos(a) * d, z = BP.z + sin(a) * d, w = sin(t * 1.3 + i) * .03; thing(IM.larva, x, nestY(x, z), z, 1.05, 1.05, 1.05 * (1 + w), a + w, COL.larva); }
    for (let i = 0; i < u.eggs; i++) { const a = i * 2.4, d = Math.sqrt(i + .4) * .6; thing(IM.blob, EGGS.x + cos(a) * d, nestY(EGGS.x, EGGS.z) + .28, EGGS.z + sin(a) * d, .32, .32, .5, a * 3, COL.egg); }
    for (let i = 0; i < min(u.food, 45); i++) { const a = i * 2.4, k = floor(i / 9), d = Math.sqrt(i % 9 + .4) * .85 * (1 - k * .1); thing(IM.chunk, STORE.x + cos(a) * d, nestY(STORE.x, STORE.z) + .5 * (.8 + k * 1.3), STORE.z + sin(a) * d, .6, .5, .55, a * 3, sources[i % 3].col); }
    for (let i = 0; i < 20; i++) { const a = i / 20 * PI * 2, x = QP.x + cos(a) * 5.4, z = QP.z - 1 + sin(a) * 5.4; if (nestD(x, z) < -.6) thing(IM.mark, x, nestY(x, z) + .1, z, .3, .22, .28, i, p); }
    return;
  }
  for (const h of war.hv) if (h.on) {
    const p = PAINT[h.col].c, gy = topY(h.x, h.z);
    for (let k = 0; k < h.wall; k++) for (let i = 0; i < 15; i++) { // packed soil: two rows below, one on top
      const top = i > 9, b = gateOf(h) + (k % 2 ? -(k + 1) / 2 : k / 2 + 1) * PIECE + (top ? (i - 12) * .15 : (i % 5 - 2) * .15 + (i > 4 ? .07 : 0)), d = RING + (top ? 0 : i > 4 ? .62 : -.62), x = h.x + sin(b) * d, z = h.z + cos(b) * d, z0 = .55 + hash(i, k) * .2; thing(IM.chunk, x, topY(h.x + sin(b) * (RING + 1.7), h.z + cos(b) * (RING + 1.7)) + (top ? 1.45 : .5), z, z0, z0 * .85, z0, i * 1.7 + k, COL.soil); }
    for (let i = 0; i < 16; i++) { const b = i / 16 * PI * 2, x = h.x + cos(b) * 9.6, z = h.z + sin(b) * 9.6; thing(IM.mark, x, topY(x, z) + .12, z, .36, .28, .33, i, p); } // a ring of painted pebbles
    if (h.i === war.aim) for (let i = 0; i < 12; i++) dot(h.x, gy + 9 + i * 1.3 + sin(t * 3) * .4, h.z, p.r, p.g, p.b, .95 - i * .06);
  }
  for (const h of war.hv) if (h.on) for (let i = 0; i < CRUMBS; i++) if (h.crumb[i] <= 0) { const q = crumbAt(h, i), y = topY(q.x, q.z), c = sources[(h.i + i) % 3].col; for (let j = 0; j < 4; j++) { const a = j * 2.1 + i, s = j ? .5 : .85; thing(IM.chunk, q.x + (j ? cos(a) * .85 : 0), y + s * .5, q.z + (j ? sin(a) * .85 : 0), s, s * .8, s, a, c); } }
  for (const b of war.bs) {
    b.g.visible = b.on; if (!b.on) continue; const dt = clamp(t - (b.lt || 0), 0, .1), sp = dt > 0 ? min(12, hypot(b.x - (b.lx ?? b.x), b.z - (b.lz ?? b.z)) / dt) : 0; b.lt = t; b.lx = b.x; b.lz = b.z;
    if (!b.k) { const s = b.st; b.st = s ? 'rear' : ''; poseSpider(b, sp, dt); b.st = s; continue; }
    const hop = b.st ? sin(b.u * PI) : 0; b.g.position.set(b.x, topY(b.x, b.z) + hop * 6.5, b.z); b.g.rotation.set(b.st ? (b.u - .5) * .7 : 0, b.h, 0, 'YXZ'); const kick = b.st ? max(0, 1 - b.u * 1.3) * 1.5 : 0; b.legs.forEach((l, i) => l.rotation.x = -kick + (b.st || calm ? 0 : sin(t * 2.3 + i) * .03));
  }
};
const MAP_R = 294, mapC = $('map').getContext('2d'), fogC = document.createElement('canvas'); let mapT = 0; fogC.width = fogC.height = FOG; const fogX = fogC.getContext('2d'), fogD = fogX.createImageData(FOG, FOG);
const warMap = () => { // north is always up; the arrow is you
  if (time - mapT < .1 && time >= mapT) return; mapT = time; const c = $('map'), px = Math.round(c.clientWidth * min(2, devicePixelRatio || 1)); if (!px) return; if (c.width !== px) c.width = c.height = px;
  const g = mapC, k = px / 2 / MAP_R, X = p => px / 2 + p.x * k, Y = p => px / 2 + p.z * k, u = px / 150, disc = (p, r, f, st, w) => { g.beginPath(); g.arc(X(p), Y(p), r * u, 0, 7); if (f) { g.fillStyle = f; g.fill(); } if (st) { g.lineWidth = (w || 1.5) * u; g.strokeStyle = st; g.stroke(); } };
  const arrow = (ax, ay, m) => { g.save(); g.translate(ax, ay); g.rotate(-camY + PI); g.beginPath(); g.moveTo(0, -8 * u); g.lineTo(5.5 * u, 6 * u); g.lineTo(0, 3 * u); g.lineTo(-5.5 * u, 6 * u); g.closePath(); g.fillStyle = PAINT[m.col].h; g.fill(); g.lineWidth = 2 * u; g.strokeStyle = '#fff6dc'; g.stroke(); g.restore(); };
  if (P.inn >= 0) { // the nest you are in, seen from above
    const n = px / 82, x = p => px / 2 + (p.x - 4) * n, y = p => px / 2 + (p.z - 30) * n, v = war.hv[P.inn], me = mine(), mark = (p, r, f, st) => { g.beginPath(); g.arc(x(p), y(p), r * u, 0, 7); g.fillStyle = f; g.fill(); g.lineWidth = u; g.strokeStyle = st || '#1a0b05'; g.stroke(); };
    g.fillStyle = '#1a0b05'; g.fillRect(0, 0, px, px); g.lineCap = 'round'; g.strokeStyle = g.fillStyle = '#7d5c3e'; g.lineWidth = 5 * n; g.beginPath(); const de = digEnd(); for (const [a, b] of EDGE) if (b !== 'fresh') { g.moveTo(x({ x: NODE[a][0] }), y({ z: NODE[a][1] })); g.lineTo(x({ x: NODE[b][0] }), y({ z: NODE[b][1] })); } g.moveTo(x({ x: 14 }), y({ z: 54 })); g.lineTo(x(de), y(de)); g.stroke(); for (const k in ROOM) { const q = k === 'fresh' ? [de.x, de.z, lerp(2.5, ROOM.fresh[2], smooth(.45, 1, dug))] : ROOM[k]; g.beginPath(); g.arc(x({ x: q[0] }), y({ z: q[1] }), q[2] * n, 0, 7); g.fill(); }
    mark({ x: 0, z: 0 }, 5, '#bfe0f2'); if (v.brood) mark(BP, 5, '#f3e6cc'); if (v.qhp > 0) mark(QP, 6.5, PAINT[v.col].h, '#fff6dc'); for (const h of war.hv) if (h.on) for (const a of h.ants) if (a.live && a.inn === P.inn) mark(a, 2.2, PAINT[h.col].h);
    for (const h of war.hv) if (h.on && h.own && h !== me && !(h.dead > 0) && h.b.inn === P.inn) mark(h.b, 4, PAINT[h.col].h, '#fff6dc');
    if (me) arrow(x(P), y(P), me); return;
  }
  g.fillStyle = '#4a4326'; g.fillRect(0, 0, px, px); g.fillStyle = '#7d776b'; for (const s of stones) { g.beginPath(); g.arc(X(s), Y(s), s.r * k, 0, 7); g.fill(); }
  sources.forEach(s => s.amt >= 1 && fog[fogI(s.x, s.z)] && disc(s, 3.4, '#' + s.col.clone().convertLinearToSRGB().getHexString())); const m = mine();
  for (let i = 0; i < fog.length; i++) { fogD.data[i * 4] = 12; fogD.data[i * 4 + 1] = 5; fogD.data[i * 4 + 2] = 2; fogD.data[i * 4 + 3] = fog[i] === 2 ? 0 : fog[i] ? 135 : 255; }
  fogX.putImageData(fogD, 0, 0); { const w = FOG * FC * k; g.drawImage(fogC, px / 2 - w / 2, px / 2 - w / 2, w, w); }
  for (const h of war.hv) if (h.on && (h === m || h.known)) { disc(h, 8, h.out ? '#2b1207' : PAINT[h.col].h, h.i === war.aim ? '#ff4d9d' : '#1a0b05', h.i === war.aim ? 3 : 1.5); if (h.out) { g.strokeStyle = PAINT[h.col].h; g.lineWidth = 2.5 * u; g.beginPath(); for (const e of [1, -1]) { g.moveTo(X(h) - 4 * u, Y(h) - 4 * u * e); g.lineTo(X(h) + 4 * u, Y(h) + 4 * u * e); } g.stroke(); } }
  for (const h of war.hv) if (h.on) for (const a of h.ants) if (a.live && a.inn < 0 && (h === m || sight(a))) disc(a, 1.9, PAINT[h.col].h, '#1a0b05', .8);
  for (const b of war.bs) if (b.on && sight(b)) { g.fillStyle = b.k ? '#c9d94a' : '#0d0503'; g.strokeStyle = b.k ? '#1a0b05' : '#ff5a3c'; g.lineWidth = 1.5 * u; g.beginPath(); g.rect(X(b) - 3 * u, Y(b) - 3 * u, 6 * u, 6 * u); g.fill(); g.stroke(); }
  for (const h of war.hv) if (h.on && h.own && h !== m && !h.out && !(h.dead > 0) && h.b.inn < 0 && sight(h.b)) disc(h.b, 4, PAINT[h.col].h, '#fff6dc', 1.8);
  if (m) arrow(X(P), Y(P), m);
};
const warPause = () => {
  const m = mine();
  card(`<h2 id="ch">Colony war</h2><p><b>The war goes on while this card is open.</b></p>`,
    [['Keep playing', () => { }], ['Controls', () => { warPause(); openKeys(); }], [fps ? 'Third-person view' : 'First-person view', () => view(!fps)], [jrName(), () => { warPause(); openJr(); }], ['Settings', () => { warPause(); openSet(); }], ...(m ? [['Change colour', () => { warPause(); openPick(); }]] : []), ['Leave the war', quit]]);
  dispatchEvent(new Event('ant-menu'));
};

/* choosing a colour, and hearing that a friend has started a war */
const warNow = () => !war.on && war.known && time - war.known.t < 3;
let pickBack = null;
const openPick = () => {
  pickBack = document.activeElement; const live = warNow(), used = war.on ? war.hv.filter(h => h.on).map(h => [h.col, h.own]) : live ? war.known.cols : [], m = mine();
  $('wh').textContent = war.on ? 'Change your colour' : live ? 'Join the war' : 'Colony war'; $('wtext').textContent = 'Your colour is painted on the back of every ant in your colony. Choose one.';
  $('wcols').replaceChildren(...PAINT.map((p, i) => { const u = used.find(q => q[0] === i && q[1] && q[1] !== (war.on ? war.me : '')), b = document.createElement('button'), s = span('sw'); s.style.background = p.h; b.append(s, span('', p.n), span('by', u ? (party() && party().name(u[1])) || 'Taken' : war.on && m && m.col === i ? 'Yours' : '')); b.disabled = !!u; b.onfocus = b.onpointerenter = () => { if (mode === 'title') P.paint = p.c; }; b.onclick = () => { shutPick(); if (war.on) { tellHost({ k: 'join', c: i }); if (mode === 'card' && !war.res) { shut(); resume(); } } else warEnter(i); }; return b; }));
  if (mode === 'title' && !live) setTimeout(() => { if (mode === 'title' && !war.on) { dug = digAnim = 0; reshape(); } }, 60); // a new colony starts without the extra room
  $('wwrap').hidden = false; const f = $('wcols').querySelector('button:not(:disabled)'); if (f && !document.body.classList.contains('touch')) f.focus();
};
const shutPick = () => { $('wwrap').hidden = true; if (!war.on) P.paint = null; if (pickBack && pickBack.isConnected) pickBack.focus({ preventScroll: true }); };
$('wback').onclick = shutPick; $('gowar').onclick = openPick; addEventListener('ant-war', () => { if (war.on) return; filmEnd(); if (mode === 'play') pause(); openPick(); });
addEventListener('keydown', e => { if ($('wwrap').hidden) return; if (e.code === 'Escape') { shutPick(); e.stopPropagation(); } if (e.code === 'Tab') { const f = [...$('wcard').querySelectorAll('button:not(:disabled)')], a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } }, true);
const warInvite = () => { // checked every frame while you are not in the war
  const live = !!warNow(), t = live ? `Join ${(party() && party().name(war.known.host)) || 'your friend'}’s war` : 'Colony war'; if (textOf($('gowar')) !== t) $('gowar').textContent = t;
  if (!live || !war.ask || mode === 'wait' || mode === 'card' || mode === 'film') return; war.ask = false;
  if (mode === 'title') { if ($('wwrap').hidden) dispatchEvent(new CustomEvent('ant-note', { detail: 'A colony war has started. Press “' + t + '”.' })); return; }
  const who = esc((party() && party().name(war.known.host)) || 'A friend');
  card(`<h2 id="ch">${who} started a colony war</h2><p>Everyone gets a nest and a colour. Build up your nest and explore the garden together. Your own colony is saved and will wait for you.</p>`, [['Join the war', () => { pause(); openPick(); }], ['Not now', () => { }]]);
};
$('cless').onclick = () => { squad(war.n - 1); canvas.focus({ preventScroll: true }); }; $('cmore').onclick = () => { squad(war.n + 1); canvas.focus({ preventScroll: true }); }; $('cfollow').onclick = () => { follow(); canvas.focus({ preventScroll: true }); }; $('cnext').onclick = () => { nextAim(); canvas.focus({ preventScroll: true }); }; $('cattack').onclick = () => { attack(); canvas.focus({ preventScroll: true }); };

/* ---------- where the scent leads ---------- */
const nearestSource = () => sources.filter(s => s.amt > 0).sort((a, b) => dist(P, a) - dist(P, b))[0] || { x: 0, z: 20 };
const goal = () => {
  const n = (x, z, room) => ({ zone: 'nest', x, z, room }), t = p => ({ zone: 'top', x: p.x, z: p.z }), c = P.carry;
  const store = () => n(STORE.x, STORE.z, 'pantry'), nurs = () => { const l = larvae.find(l => l.hungry) || larvae[0]; return n(l.x, l.z, 'nursery'); };
  switch (ch) {
    case WAR: return warGoal(n, t);
    case 0: if (prog < 1) { const w = workers.find(w => w.st === 'stay') || P; return n(w.x, w.z, 'cocoon'); } return n(queen.x, queen.z, 'queen');
    case 1: return stats.e3 < 3 ? c === 'egg' ? n(BROOD.x, BROOD.z, 'nursery') : n(EGGS.x, EGGS.z, 'queen') : c ? nurs() : store();
    case 2: if (c === 'soil') return t({ x: 7, z: 11 }); { const e = digEnd(); return n(e.x, e.z, 'q1'); }
    case 3: return c ? store() : t(nearestSource());
    case 4: return prog < 2 ? t(birds.find(b => b.on && !b.fly) || PLANT) : c ? store() : t(PLANT);
    case 5: return t(spider);
    case 6: { const a = alates.find(a => a.st === 'wait'); return a ? n(a.x, a.z, 'fresh') : t(LAUNCH); }
    case 7: return prog < 1 ? t(nearestSource()) : nurs();
    case FLOOD: return prog < 3 ? t(c ? { x: 0, z: 0 } : wx.piles.slice().sort((a, b) => dist(P, a) - dist(P, b))[0]) : prog < 6 ? c ? n(-19, 13.5, 'pantry') : (() => { const l = larvae.find(l => !l.dry); return n(l.x, l.z, 'nursery'); })() : c ? t({ x: 7, z: 11 }) : n(0, 47, 'queen');
    case LIZARD: if (prog < 3) { const k = ['pantry', 'nursery', 'queen'][prog]; return n(ROOM[k][0], k === 'queen' ? 48 : ROOM[k][1], k); } if (prog < 7) return t([0, 1, 2, 3].filter(i => !lz.feet[i].pin).map(footAt).sort((a, b) => dist(P, a) - dist(P, b))[0] || lz); return t(prog < 9 ? lzAt(sin(lz.yaw) * 7, 9 + cos(lz.yaw) * 7) : lzAt(3.4, -12));
    case SLUG: { if (prog < 4 && !c) return n(14, 54, 'q1'); const q = [-3, 0, 3].flatMap(z => [slAt(2.6, z), slAt(-2.6, z)]).sort((a, b) => dist(P, a) - dist(P, b))[0]; return n(q.x, q.z, 'fresh'); }
    case WINTER: return prog < 3 ? c ? store() : t(nearestSource()) : prog < 6 ? c ? n(0, 46, 'queen') : t(wx.cold.filter(w => !w.safe).sort((a, b) => dist(P, a) - dist(P, b))[0] || PLANT) : prog < 9 ? c ? n(0, 0, 'ent') : n(1, 14, 'a') : n(queen.x, queen.z, 'queen');
    default: return c === 'egg' ? n(BROOD.x, BROOD.z, 'nursery') : c === 'soil' ? t({ x: 7, z: 11 }) : c ? P.own ? nurs() : store() : P.energy < 40 ? store() : t(nearestSource());
  }
};
let guide = [], guideT = 0;
const skirt = (a, b) => { // walk round the lizard, not through it
  const loc = p => { const x = p.x - lz.x, z = p.z - lz.z; return { x: x * cos(lz.h) - z * sin(lz.h), z: x * sin(lz.h) + z * cos(lz.h) }; }, A = loc(a), B = loc(b); let hit = false;
  for (let i = 1; i < 12; i++) { const x = lerp(A.x, B.x, i / 12), z = lerp(A.z, B.z, i / 12); if (abs(x) < 4 && abs(z) < 10) hit = true; } if (!hit) return [];
  const sa = A.x < 0 ? -1 : 1, sb = B.x < 0 ? -1 : 1, end = A.z + B.z < 4 ? -13 : 14, out = []; if (abs(A.z) < 10) out.push(lzAt(sa * 5.5, end)); if (sa !== sb || abs(A.z) >= 10) out.push(lzAt(sb * 5.5, end)); return out.map(p => ({ ...p, zone: 'top' }));
};
const lead = () => {
  const g = goal(), pts = [{ x: P.x, z: P.z }];
  if (P.zone === 'nest') { pts.push(...nestPath(P, g.zone === 'nest' ? g.room : 'ent')); if (g.zone === 'nest') { pts.push(g); }
    for (let i = pts.length - 1; i > 1; i--) if (sees(P, pts[i])) { pts.splice(1, i - 1); break; } }
  else { const e = g.zone === 'top' ? g : { x: 0, z: 0 }; if (lz.on && lz.st !== 'flee') pts.push(...skirt(P, e)); pts.push(e); }
  guide = pts; guide.goal = pts[pts.length - 1];
};

/* ---------- input ---------- */
const keys = new Set(), stick = { x: 0, y: 0 }; let camY = 0, camP = .5, eyeP = 0, eyeY = 0, zoom = 1, dragT = 0;
const MAP = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'run', ShiftRight: 'run' };
addEventListener('keydown', e => {
  if (mode === 'card' || mode === 'title') return; if (e.target.closest && e.target.closest('button') && (e.code === 'Space' || e.code === 'Enter')) return;
  if (MAP[e.code]) { keys.add(MAP[e.code]); if (e.code.startsWith('Arrow')) e.preventDefault(); }
  if (e.repeat) return; if (e.code === 'KeyE' || e.code === 'Space') { e.preventDefault(); act(); } if (war.on) { if (e.code === 'KeyQ') follow(); if (e.code === 'KeyF') attack(); if (e.code === 'Tab') { e.preventDefault(); nextAim(); } if (/^(Digit|Numpad)\d$/.test(e.code)) squad(+e.code.slice(-1) || NEST); } else if (e.code === 'KeyQ') alarm(); if (e.code === 'KeyV') view(!fps); if (e.code === 'KeyJ') { pause(); if (mode === 'card') openJr(); return; } if (e.code === 'Escape' || e.code === 'KeyP') pause();
});
addEventListener('keyup', e => keys.delete(MAP[e.code])); addEventListener('blur', () => keys.clear());
let drag = null;
const locked = () => document.pointerLockElement === canvas;
const grab = () => { if (!fps || mode !== 'play' || locked() || document.body.classList.contains('touch') || !canvas.requestPointerLock) return; try { const q = canvas.requestPointerLock(); q && q.catch && q.catch(() => { }); } catch (e) { } }; // if refused, dragging still looks around
const tilt = () => set.inv ? -set.look : set.look; // up and down, the other way round when inverted
addEventListener('mousemove', e => { if (!locked() || mode !== 'play') return; camY -= clamp(e.movementX, -200, 200) * .0024 * set.look; eyeP = clamp(eyeP - clamp(e.movementY, -200, 200) * .0024 * tilt(), -1.2, 1.3); });
document.addEventListener('pointerlockchange', () => { if (!locked() && fps) pause(); });
canvas.addEventListener('click', grab); canvas.addEventListener('mousedown', e => { if (locked() && e.button === 0) act(); });
const view = on => { fps = on; try { localStorage.setItem('ant-view', on ? 'first' : 'third'); } catch (e) { } if (!on && locked()) document.exitPointerLock(); if (on) { camY = P.h; eyeP = -.06; roof.shape(); grab(); } camPos.set(0, -999, 0); resize(); };
canvas.addEventListener('pointerdown', e => { if (locked()) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (!drag || drag.id !== e.pointerId || mode !== 'play') return; camY -= (e.clientX - drag.x) * .006 * set.look; if (fps) eyeP = clamp(eyeP - (e.clientY - drag.y) * .005 * tilt(), -1.2, 1.3); else camP += (e.clientY - drag.y) * .004 * tilt(); drag.x = e.clientX; drag.y = e.clientY; dragT = 1.6; });
for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => drag = null);
canvas.addEventListener('wheel', e => { e.preventDefault(); if (war.on && fps) { if (mode === 'play') squad(war.n - Math.sign(e.deltaY)); return; } zoom = clamp(zoom * (1 + e.deltaY * .001), .55, 1.7); }, { passive: false });
addEventListener('pointerdown', e => { if (e.pointerType === 'touch') document.body.classList.add('touch'); }, true);
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
{
  const s = $('stick'), k = s.firstElementChild; let id = null;
  const mv = e => { const b = s.getBoundingClientRect(); let x = (e.clientX - b.left - 64) / 50, y = (e.clientY - b.top - 64) / 50; const l = hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = -y; k.style.transform = `translate(${x * 38}px,${y * 38}px)`; };
  s.addEventListener('pointerdown', e => { id = e.pointerId; s.setPointerCapture(id); mv(e); }); s.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); });
  for (const n of ['pointerup', 'pointercancel']) s.addEventListener(n, () => { id = null; stick.x = stick.y = 0; k.style.transform = ''; });
}
$('act').onclick = () => { act(); canvas.focus({ preventScroll: true }); }; $('alarm').onclick = () => { alarm(); canvas.focus({ preventScroll: true }); }; $('menu').onclick = pause;

/* ---------- gamepad ---------- */
// Left stick walks, right stick looks. The same buttons drive the cards when one is open.
const pad = { x: 0, y: 0, run: false, on: false, was: [], dir: 0, t: 0, talk: false, id: null };
const padNames = id => /054c|sony|playstation|dualsense|dualshock/i.test(id) ? { E: '✕', Q: '□', C: 'L1', V: '△', B: '○', R: 'R2', S: 'Options' } : /057e|nintendo|joy-con/i.test(id) ? { E: 'B', Q: 'Y', C: 'L', V: 'X', B: 'A', R: 'ZR', S: '+' } : { E: 'A', Q: 'X', C: 'LB', V: 'Y', B: 'B', R: 'RT', S: 'Menu' };
let PN = padNames('');
const padUse = (on, id) => { // swap the on-screen hints to whatever is in your hands
  if (on === pad.on && (!on || id === pad.id)) return; pad.on = on; if (on) { pad.id = id; PN = padNames(id); document.body.classList.remove('touch'); }
  document.body.classList.toggle('pad', on); document.body.dataset.talk = on ? PN.C : 'C';
  for (const k of document.querySelectorAll('.k')) { k.dataset.k = k.dataset.k || k.textContent; k.textContent = on ? PN[k.dataset.k] : k.dataset.k; }
};
addEventListener('keydown', () => padUse(false), true); addEventListener('pointerdown', () => padUse(false), true);
/* the controls screen: every key and gamepad button in one table */
const PADS = [['Xbox', ''], ['PlayStation', 'playstation'], ['Nintendo', 'nintendo']], cap = t => t.split('|').map(k => `<kbd>${k}</kbd>`).join(' '), DP = 'D-pad ';
const KEYMAP = n => [
  ['Moving', ['Walk', 'W|A|S|D', 'Left stick'], ['Run', 'Shift', n.R], ['Look around', 'Mouse', 'Right stick'], ['First or third person', 'V', n.V], ['Menu', 'Esc|P', n.S], ['Field journal', 'J', n.S]],
  ['Doing things', ['Bite, pick up, drop, dig', 'E|Space|Click', n.E], ['Raise the alarm (life story)', 'Q', n.Q], ['Hold to talk to friends', 'C|T', n.C]],
  ['Colony war', ['Recruit ants, or send them home', 'Q', n.Q], ['Attack a nest, or scout', 'F', n.B], ['How many ants', '1 to 9|0 for all|Wheel', DP + 'up|' + DP + 'down'], ['Choose the next nest', 'Tab', DP + 'left|' + DP + 'right']]];
let keysBack = null;
const keyTable = () => { $('ktable').innerHTML = '<thead><tr><th scope="col">Action</th><th scope="col">Keyboard</th><th scope="col">Gamepad</th></tr></thead>' + KEYMAP(padNames(PADS[$('kpad').selectedIndex][1])).map(([h, ...L]) => `<tbody><tr><th scope="rowgroup" colspan="3">${h}</th></tr>${L.map(([a, k, g]) => `<tr><td>${a}</td><td>${cap(k)}</td><td>${cap(g)}</td></tr>`).join('')}</tbody>`).join(''); };
const openKeys = () => {
  keysBack = document.activeElement; const id = pad.gp ? pad.gp.id : '', n = padNames(id).S; $('kpad').selectedIndex = n === 'Options' ? 1 : n === '+' ? 2 : 0; $('kfound').textContent = pad.gp ? 'Gamepad connected.' : 'No gamepad found. Plug one in or pair it, then press any button.';
  keyTable(); $('kwrap').hidden = false; $('kwrap').scrollTop = 0; $('kback').focus({ preventScroll: true });
};
const shutKeys = () => { $('kwrap').hidden = true; const b = mode === 'card' ? $('card').querySelector('.row:last-child button') : keysBack; if (b && b.isConnected) b.focus({ preventScroll: true }); };
$('kpad').onchange = keyTable; $('kback').onclick = shutKeys; $('gokeys').onclick = openKeys;
addEventListener('keydown', e => { if ($('kwrap').hidden) return; if (e.code === 'Escape') { shutKeys(); e.stopPropagation(); } if (e.code === 'Tab') { e.preventDefault(); (document.activeElement === $('kback') ? $('kpad') : $('kback')).focus(); } }, true);
/* the chapter list */
const chs = { open: -1, back: null };
const drawCh = () => {
  $('csum').textContent = `${sumStars()} of ${FREE * 3} stars. Choose a chapter to see its goals. Your colony and its improvements come with you.`; $('chard').value = set.hard; for (const o of $('chard').options) o.defaultSelected = o.selected; const box = $('clist'); box.replaceChildren(); $('cfilm').hidden = !won.film || mode !== 'title';
  CH.slice(0, FREE + 1).forEach((c, i) => {
    const h = document.createElement('h3'), b = document.createElement('button'), d = document.createElement('div'), on = chs.open === i; b.className = 'jhead'; b.id = 'cb' + i; b.setAttribute('aria-expanded', on); b.setAttribute('aria-controls', 'cd' + i); b.innerHTML = `<span>${c.n}<small>${c.day}</small></span>${i < FREE ? starRow(i) : ''}`; b.onclick = () => { chs.open = on ? -1 : i; drawCh(); $('cb' + i).focus({ preventScroll: true }); $('cd' + i).scrollIntoView({ block: 'nearest' }); };
    d.id = 'cd' + i; d.className = 'jbody'; d.hidden = !on; if (on) { const s = starsOf(i), w = won[i]; d.innerHTML = i < FREE ? `<ul class="goals">${goalsOf(i).map((t, k) => `<li class="${s[k] ? 'on' : ''}"><span class="stars" aria-hidden="true">${s[k] ? '★' : '<i>★</i>'}</span><span>${t}${s[k] ? '<small>Done</small>' : ''}</span></li>`).join('')}</ul>${w ? `<p>Finished on ${LEVELS[w.hard]}${w.t ? `. Best time ${clockOf(w.t)}` : ''}.</p>` : ''}` : '<p>Free play. Grow the colony to 60 ants to see its year go by.</p>'; const r = document.createElement('div'), p = document.createElement('button'); r.className = 'row'; p.textContent = 'Play ' + c.n.toLowerCase(); p.onclick = () => playCh(i); r.append(p); d.append(r); }
    h.append(b); box.append(h, d);
  });
};
const openCh = () => { chs.back = document.activeElement; chs.open = mode === 'title' ? -1 : min(ch, FREE); drawCh(); $('cwrap').hidden = false; $('cwrap').scrollTop = 0; const b = chs.open >= 0 && $('cb' + chs.open); (b || $('cback')).focus({ preventScroll: true }); if (b) b.scrollIntoView({ block: 'center' }); };
const shutCh = () => { $('cwrap').hidden = true; const b = mode === 'card' ? $('card').querySelector('.row:last-child button') : chs.back; if (b && b.isConnected) b.focus({ preventScroll: true }); };
const playCh = n => { $('cwrap').hidden = true; if (mode !== 'title') { shut(); begin(n); return; } const old = colony(); start(n, old ? { ...old, ch: n, prog: 0, run: null } : null); };
$('cback').onclick = shutCh; $('goch').onclick = openCh; $('chard').onchange = e => { setHard(+e.target.value); drawCh(); }; $('cfilm').onclick = () => { const o = colony(); film.back = { k: o ? JSON.stringify(o) : null }; playCh(FREE); shut(); seasons(); };
addEventListener('keydown', e => { if ($('cwrap').hidden) return; if (e.code === 'Escape') { shutCh(); e.stopPropagation(); } if (e.code === 'Tab') { const f = [...$('ccard').querySelectorAll('button,select')].filter(b => b.offsetParent), a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } }, true);
/* the settings screen */
let setBack = null;
const drawSet = () => {
  $('svol').value = Math.round(set.vol * 100); $('svolt').textContent = set.vol ? Math.round(set.vol * 100) + '%' : 'Off'; $('smus').value = Math.round(set.mus * 100); $('smust').textContent = set.mus ? Math.round(set.mus * 100) + '%' : 'Off'; $('slook').value = Math.round(set.look * 100); $('slookt').textContent = Math.round(set.look * 100) + '%'; $('sinv').checked = set.inv; $('shard').value = set.hard; for (const o of $('shard').options) o.defaultSelected = o.selected; $('srate').checked = rateOn;
  $('sgfxl').hidden = !HDR; $('sgfx').options[0].textContent = gfxAuto ? `Automatic (now ${GFX[gfx].toLowerCase()})` : 'Automatic'; $('sgfx').value = gfxAuto ? 'auto' : gfx; for (const o of $('sgfx').options) o.defaultSelected = o.selected;
};
const keepSet = () => { try { localStorage.setItem('ant-set', JSON.stringify(set)); } catch (e) { } drawSet(); };
const openSet = () => { setBack = document.activeElement; drawSet(); $('swrap').hidden = false; $('swrap').scrollTop = 0; $('svol').focus({ preventScroll: true }); };
const shutSet = () => { $('swrap').hidden = true; const b = mode === 'card' ? $('card').querySelector('.row:last-child button') : setBack; if (b && b.isConnected) b.focus({ preventScroll: true }); };
$('svol').oninput = e => { set.vol = e.target.value / 100; setVol(); keepSet(); }; $('svol').onchange = () => sfx.pick(); $('smus').oninput = e => { set.mus = e.target.value / 100; keepSet(); }; $('slook').oninput = e => { set.look = e.target.value / 100; keepSet(); }; $('sinv').onchange = e => { set.inv = e.target.checked; keepSet(); };
$('srate').onchange = e => showRate(e.target.checked); $('sgfx').onchange = e => { const v = e.target.value; if (v === 'auto') { gfxAuto = true; try { localStorage.removeItem('ant-gfx'); } catch (e) { } setGfx(GFX0); } else setGfx(+v, true); drawSet(); };
$('shard').onchange = e => { setHard(+e.target.value); drawSet(); }; $('sback').onclick = shutSet; $('goset').onclick = openSet;
addEventListener('keydown', e => { if ($('swrap').hidden) return; if (e.code === 'Escape') { shutSet(); e.stopPropagation(); } if (e.code === 'Tab') { const a = $('svol'), z = $('sback'); if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } }, true);
const padCard = () => film.on ? $('film') : !$('cwrap').hidden ? $('ccard') : !$('jwrap').hidden ? $('jcard') : !$('swrap').hidden ? $('scard') : !$('kwrap').hidden ? $('kcard') : !$('wwrap').hidden ? $('wcard') : !$('pwrap').hidden ? $('pcard') : !$('wrap').hidden ? $('card') : !$('title').hidden ? $('title') : null;
const padMove = (box, d, side) => {
  const f = [...box.querySelectorAll('button,select,input')].filter(e => !e.disabled && e.offsetParent), i = f.indexOf(document.activeElement), e = f[i];
  if (side && e && e.tagName === 'SELECT') { e.selectedIndex = clamp(e.selectedIndex + d, 0, e.options.length - 1); if (e.id === 'kpad') keyTable(); if (e.id === 'sgfx') e.onchange({ target: e }); return; } // others are chosen with the main button
  if (side && e && e.type === 'range') { d > 0 ? e.stepUp() : e.stepDown(); e.oninput({ target: e }); if (e.onchange) e.onchange(); return; }
  const n = f[i < 0 ? 0 : (i + d + f.length) % f.length]; if (n) { n.focus(); n.scrollIntoView({ block: 'nearest' }); }
};
const padPress = box => {
  const e = document.activeElement; if (!e || !box.contains(e)) { const b = box.querySelector('button:not(:disabled):not([hidden])'); if (b) b.click(); return; }
  if (e.tagName === 'SELECT') { if (e.selectedIndex !== [...e.options].findIndex(o => o.defaultSelected)) e.dispatchEvent(new Event('change')); } else if (e.tagName === 'BUTTON' || e.type === 'checkbox') e.click(); else padMove(box, 1);
};
const rumble = (ms, k) => { if (!pad.on || !pad.gp) return; try { const v = pad.gp.vibrationActuator, q = v && v.playEffect && v.playEffect('dual-rumble', { duration: ms, strongMagnitude: k, weakMagnitude: k * .6 }); q && q.catch && q.catch(() => { }); } catch (e) { } };
const padTalk = v => { if (v !== pad.talk) { pad.talk = v; dispatchEvent(new CustomEvent('ant-talk', { detail: v })); } };
const padPoll = dt => {
  let all = []; try { all = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(g => g && g.connected && g.buttons.length > 9); } catch (e) { }
  const busy = g => g.buttons.some(b => b.pressed) || g.axes.slice(0, 4).some(a => abs(a) > .5);
  const g = all.find(g => pad.gp && g.index === pad.gp.index && busy(g)) || all.find(busy) || all.find(g => pad.gp && g.index === pad.gp.index);
  if (!g) { if (pad.gp) { pad.gp = null; pad.was = []; pad.x = pad.y = 0; pad.run = false; padTalk(false); if (pad.on) { padUse(false); pause(); } } return; } // unplugged: stop and wait
  if (!pad.gp || pad.gp.index !== g.index) pad.was = []; pad.gp = g; if (busy(g)) padUse(true, g.id);
  const down = i => !!(g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > .4)), was = pad.was, hit = i => down(i) && !was[i];
  const axes = i => { const x = g.axes[i] || 0, y = g.axes[i + 1] || 0, l = hypot(x, y), k = l < .18 ? 0 : min(1, (l - .18) / .77) / l; return [x * k, y * k]; }; // ignore a worn stick's drift
  const [lx, ly] = axes(0), [rx, ry] = axes(2), dx = down(15) - down(14), dy = down(13) - down(12), box = padCard();
  padTalk(down(4)); pad.x = pad.y = 0; pad.run = false;
  if (box) {
    const h = dx || (abs(lx) > .6 && abs(lx) > abs(ly) ? Math.sign(lx) : 0), v = dy || (abs(ly) > .6 && abs(ly) >= abs(lx) ? Math.sign(ly) : 0), d = v || h, key = v ? v * 2 : h;
    if (key !== pad.dir) { pad.dir = key; pad.t = .4; if (d) padMove(box, d, !v); } else if (d && (pad.t -= dt) < 0) { pad.t = .14; padMove(box, d, !v); }
    if ((box === $('kcard') || box === $('scard') || box === $('jcard') || box === $('ccard')) && ry) box.parentNode.scrollTop += ry * 900 * dt; if (hit(0)) padPress(box);
    else if (hit(1) || hit(9)) { if (box === $('film')) filmEnd(); else if (box === $('ccard')) shutCh(); else if (box === $('jcard')) shutJr(); else if (box === $('scard')) shutSet(); else if (box === $('kcard')) shutKeys(); else if (box === $('wcard')) shutPick(); else if (box === $('pcard')) [$('pback'), $('pback2')].find(b => b.offsetParent).click(); else if (box === $('card') && (resting || war.on && !war.res)) box.querySelector('.row:last-child button').click(); else if (hit(9)) padPress(box); }
  } else {
    pad.dir = 0; pad.x = clamp(lx + (war.on ? 0 : dx), -1, 1); pad.y = clamp(-ly - (war.on ? 0 : dy), -1, 1); if (war.on) { if (hit(12)) squad(war.n + 1); if (hit(13)) squad(war.n - 1); if (hit(1)) attack(); if (hit(2)) follow(); if (hit(14) || hit(15)) nextAim(); } pad.run = down(7) || down(6);
    if (rx || ry) { const c = v => v * (.35 + .65 * abs(v)); camY -= c(rx) * 3.1 * dt * set.look; if (fps) eyeP = clamp(eyeP - c(ry) * 2.2 * dt * tilt(), -1.2, 1.3); else camP += c(ry) * 1.5 * dt * tilt(); dragT = 1.6; }
    if (hit(0)) act(); if (hit(2) && !war.on) alarm(); if (hit(3)) view(!fps); if (hit(9)) pause();
  }
  pad.was = g.buttons.map((b, i) => down(i));
};

/* ---------- one step of the world ---------- */
const cross = zone => {
  $('fade').style.opacity = 1; setTimeout(() => $('fade').style.opacity = 0, 260);
  if (zone === 'nest' && P.carry === 'food' && laid.src && laid.length > 4) {
    let r = routes.find(r => r.src === laid.src); if (!r) routes.push(r = { src: laid.src }); r.pts = laid; r.s = max(r.s || 0, .55); laid = []; let n = 0; for (const w of workers) if (n < 5 && !w.route && !w.carry && w.st !== 'fight' && w.st !== 'stay') { n++; forage(w, r); } if (ch === 3 && !r.told) { r.told = 1; say('Your trail is laid. Nestmates will follow it back to the food.', 5); }
  }
  P.zone = zone; const g = zone === 'top' ? goal() : null, ga = g && g.zone === 'top' ? atan2(g.x, g.z) : 0, gd = zone === 'top' ? 6 : 3; teleport(zone, sin(ga) * gd, cos(ga) * gd, ga); P.lock = false; guideT = 0; guide = []; beep(180, .3, 'sine', .08, zone === 'top' ? 380 : 90);
  let i = 0; for (const a of alates) if (a.st === 'follow') { a.zone = zone; a.x = sin(ga) * (gd - 2.4 - i * .2) + rr(-.5, .5); a.z = cos(ga) * (gd - 2.4 - i * .2) + rr(-.5, .5); a.y = null; i++; }
  for (const w of workers) if (w.st === 'squad') { const b = ga + PI + rr(-1, 1), d = rr(3, 7); w.zone = zone; w.x = zone === 'top' ? sin(b) * d : rr(-1.5, 1.5); w.z = zone === 'top' ? cos(b) * d : rr(1, 9); w.y = null; }
};
const tickWeather = dt => { // the part of the weather that can touch you
  const top = P.zone === 'top';
  if (ch === WINTER && top && mode === 'play') { P.energy -= dt * 2.2 * diff('tire') * (1 - .2 * kit.crop); if (!wx.told) { wx.told = true; say('It is bitterly cold. Go below to eat before your energy runs out.', 5); } }
  if (ch === FLOOD && top && mode === 'play') {
    if ((wx.next -= dt) < 0) {
      wx.next = rr(.3, .6); const lead = Math.random() < .33, a = Math.random() * 7, d = lead ? rr(0, 4.5) : rr(4, 16), x = P.x + (lead ? sin(P.h) * P.amp * 9 : 0) + cos(a) * d, z = P.z + (lead ? cos(P.h) * P.amp * 9 : 0) + sin(a) * d;
      if (hypot(x, z) > 6 && wx.drops.length < 12) wx.drops.push({ x, z, t: 0 });
    }
    if ((wx.bolt -= dt) < 0) { wx.bolt = rr(9, 18); if (!calm) wx.flash = 1; sfx.thunder(); }
  }
  for (const q of wx.drops) {
    const was = q.t; q.t += dt; if (was >= FALL || q.t < FALL || !top) continue; const d = dist(P, q); sfx.splash(clamp(.09 - d * .005, .01, .08), q);
    if (d < 1.9 && mode === 'play') { harm(9); hurt = .7; sfx.hurt(); rumble(180, .7); const k = 15 / (d || 1); P.kx = (P.x - q.x) * k; P.kz = (P.z - q.z) * k; say('Splat! Keep off the pale rings.'); }
  }
  wx.drops = wx.drops.filter(q => q.t < FALL + .5);
};
const FALL = 1.15, sodden = () => ch === FLOOD && P.zone === 'nest' && wx.lvl - 2.5 * isDry(P.x, P.z) > nestY(P.x, P.z) + .25;
const tick = dt => {
  time += dt; const play = mode === 'play' || mode === 'wait'; if (war.on) tickWar(dt);
  if (mode === 'card') return;
  if (mode === 'film') filmTick(dt); if (mode === 'wait' && (waitT -= dt) < 0) { mode = 'play'; finishRun(ch); report(); return; }
  if (mode === 'play' && !war.on) { run.t += dt; run.low = min(run.low, P.energy); run.hard = min(run.hard, set.hard); }
  if (play) {
    let ix = stick.x + pad.x + (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0), iy = stick.y + pad.y + (keys.has('u') ? 1 : 0) - (keys.has('d') ? 1 : 0); const l = hypot(ix, iy); let v = 0; const w = war.on && mine();
    if (l > .12 && !(w && w.dead > 0)) { // when your colony is out you can still walk about and watch
     
      const want = camY + atan2(-ix, iy), fast = (keys.has('run') || pad.run || (stick.x || stick.y) && l > .95) && !(w && w.c === 1); if (!fps) P.h += clamp(wrap(want - P.h), -9 * dt, 9 * dt);
      v = (fast ? 13.5 : 8.8) * min(1, l) * (ch === 7 ? .72 : 1) * (P.carry ? .92 : 1) * (P.energy < 12 ? .7 : 1) * (w && mine() ? pace(mine(), true) : 1) * (sodden() ? .8 : 1) * (sl.goo > 0 ? .45 : 1) * (w ? 1 : (1 + .07 * kit.legs) * (P.carry === 'soil' ? 1 + .15 * kit.dig : 1)); if (!w) P.energy -= dt * (fast ? .75 : .3) * diff('tire') * (1 - .2 * kit.crop);
      const go = fps ? want : P.h; P.x += sin(go) * v * dt; P.z += cos(go) * v * dt; stats.far += v * dt; if (!fps && dragT <= 0) camY += sin(wrap(P.h - camY)) * 1.5 * dt;
    }
    if (fps) { P.h = camY; for (const w of workers) if (w.zone === P.zone) out(w, P.x, P.z, 2); if (P.zone === 'top') { if (spider.on) out(P, spider.x, spider.z, 5); for (const b of birds) if (b.on && !b.fly) out(P, b.x, b.z, 3.4); } }
    if (P.kx || P.kz) { P.x += P.kx * dt; P.z += P.kz * dt; const f = exp(-6 * dt); P.kx *= f; P.kz *= f; if (abs(P.kx) + abs(P.kz) < .4) P.kx = P.kz = 0; }
    dragT -= dt; gait(P, v, dt); push(P); if (P.zone === 'nest') out(P, queen.x, queen.z, 3.2); P.bite = max(0, P.bite - dt);
    tickWeather(dt); if (ch === WINTER && prog >= 9 && P.zone === 'nest') out(P, 0, 0, 3.4);
    if (war.on) { const jump = war.pi !== P.inn || hypot(P.x - (war.px || 0), P.z - (war.pz || 0)) > 4; if (P.inn < 0) for (const h of war.hv) if (h.on && h !== mine() && h.wall) { const d = dist(P, h); if (d < 12) wallStop(h, P, jump ? d : dist({ x: war.px, z: war.pz }, h)); } war.px = P.x; war.pz = P.z; war.pi = P.inn; }
    if (war.on) for (const h of war.hv) if (h.on) if (fps) for (const a of h.ants) if (a.live && a.inn === P.inn) out(P, a.x, a.z, h === w ? .8 : 1.5);
    const door = war.on && warDoor(), d = door ? door.d : hypot(P.x, P.z); if (P.lock) { if (d > 2.4) P.lock = false; } else if (d < 1.9) door ? warCross(door.i) : cross(P.zone === 'top' ? 'nest' : 'top');
    const last = trailLog[trailLog.length - 1]; if (!last || dist(P, last) > .7) { trailLog.push({ x: P.x, z: P.z }); if (trailLog.length > 60) trailLog.shift(); }
    if (P.zone === 'top' && P.carry === 'food' && laid.length) { // lay scent, and cut out loops
      const q = laid[laid.length - 1]; if (dist(P, q) > 1.5) { for (let i = 0; i < laid.length - 6; i++) if (dist(P, laid[i]) < 1.6) { laid.length = i + 1; break; } laid.push({ x: P.x, z: P.z, zone: 'top' }); }
    }
    near = mode === 'play' ? spots() : null; if (P.energy <= 0 && !war.on && mode === 'play') { P.energy = 0; die(); return; }
    // shell darkens with age, then greys
    const tone = ch === 0 ? COL.pale : ch === FREE || ch === FLOOD ? tmpC.copy(COL.pale).lerp(COL.dark, smooth(0, 120, time - lifeSeen)) : ch === 1 ? tmpC.copy(COL.pale).lerp(COL.dark, clamp(prog / 6 + .15, 0, 1)) : ch === 7 ? COL.old : COL.dark; P.tint.lerp(tone, min(1, dt * 1.5));
  }
  workers.forEach(w => think(w, dt));
  if (play) {
    alates.forEach((a, i) => {
      if (a.st === 'follow') {
        const up = a.zone === 'top' && dist(P, LAUNCH) < 8, q = up ? P : trailLog[max(0, trailLog.length - 4 - i * 4)] || P; if (dist(a, P) > 3 + i && dist(a, q) > .8) walk(a, q.x, q.z, clamp(dist(a, q) * 2.4, 4, 15), dt); else gait(a, 0, dt);
        if (a.zone === 'top' && dist(a, LAUNCH) < 9 && dist(P, LAUNCH) < 8) { a.st = 'fly'; a.fly = -i * .9; a.up.copy(UP); if (i === 0) say('Wings open.'); }
      } else if (a.st === 'fly') { a.fly += dt; if (a.fly > 0) { a.y += dt * (2 + a.fly * 4); a.h += dt * 1.4; a.x += sin(a.h) * dt * 7; a.z += cos(a.h) * dt * 7; if (a.y > 34 && !a.gone) { a.gone = 1; advance(); } } } else gait(a, 0, dt);
    });
    larvae.forEach(l => { if (!l.hungry && (l.t -= dt) < 0) l.hungry = true; });
    if (eggs < 8 && Math.random() < dt / 14) eggs++;
    if (toastT > 0 && (toastT -= dt) <= 0) $('toast').style.opacity = 0;
    if ((guideT -= dt) < 0) { guideT = .25; lead(); }
  }
  tickSpider(dt); tickLizard(dt); tickSlug(dt); tickBirds(dt); alarmT -= dt; if (ring) { ring += dt; if (ring > 1.4) ring = 0; } hurt = max(0, hurt - dt * 1.6);
  for (const r of routes) r.s = max(0, r.s - dt * (r.src.amt > 0 ? .006 : .06));
  if (!war.on) for (const s of sources) if (s.amt <= 0 && !routes.some(r => r.src === s && r.s > 0)) { let x, z, n = 0; do { const a = Math.random() * 7, d = rr(42, 74); x = cos(a) * d; z = sin(a) * d; } while (!clear(x, z, 3) && n++ < 80); s.x = x; s.z = z; s.amt = s.max; placeSource(s); }
  if (abs(digAnim - dug) > .002) { const real = dug; digAnim = min(real, digAnim + dt * .6); dug = digAnim; nestM.shape(); if (fps) roof.shape(); dug = real; }
};

/* ---------- draw ---------- */
const bounce = C('#b98a52'), camPos = V(0, -999, 0), camAt = V(), nestFog = C('#120702'), sunD = V();
const draw = dt => {
  const zone = P.zone, topside = zone === 'top', t = time; uT.value = calm ? 0 : t;
  uF.value = fps && mode !== 'title' ? 0 : 1; roof.visible = fps; top3.visible = topside; nest3.visible = !topside;
  { const p = skyNow(), k = min(1, dt * .8), n = p.n; palNow.a.lerp(p.a, k); palNow.b.lerp(p.b, k); palNow.s.lerp(p.s, k); palNow.i = lerp(palNow.i, n[0], k); if (p.u > 0 && n[0] < .7 && abs(n[2] - palNow.g) > .9) { palNow.g = n[2]; palNow.e = n[1]; palNow.i = min(palNow.i, .1); } palNow.e = lerp(palNow.e, n[1], k); palNow.g = lerp(palNow.g, n[2], k); palNow.n = lerp(palNow.n, n[3], k); } // the sun hands over to the moon while neither gives much light
  { // ease the weather in and out
    const on = mode !== 'title' && mode !== 'wait', q = min(1, dt * .9); wx.rain = lerp(wx.rain, ch === FLOOD && on ? 1 : 0, q); wx.snow = lerp(wx.snow, ch === WINTER && mode !== 'title' || film.on && film.i === 3 ? 1 : 0, q); wx.cover = lerp(wx.cover, ch === WINTER && mode !== 'title' ? .55 + min(prog, 9) * .05 : film.on && film.i === 3 ? .95 : 0, q); if (film.on || KIT[0].m.color.b < .999) KIT[0].m.color.lerp(film.on && film.i === 2 ? COL.autumn : COL.white, q);
    uW.value.set(wx.rain, wx.cover); skyT.value += dt; skyC.value.copy(cam.position); rain3.count = floor(rain3.full * (wx.rain < .02 ? 0 : wx.rain)); snow3.count = floor(snow3.full * (wx.snow < .02 ? 0 : wx.snow));
    wx.lvl = lerp(wx.lvl, ch !== FLOOD || mode === 'title' ? -1.2 : prog < 3 ? -.25 + prog * .12 : prog < 6 ? .55 : prog < 7 ? .5 : prog < 8 ? .2 : -1.2, min(1, dt * .5)); flood3.visible = wx.lvl > -.9; flood3.position.y = wx.lvl + (calm ? 0 : sin(t * 1.1) * .03);
    wx.flash = max(0, wx.flash - dt * 2.2); ray.visible = !(ch === WINTER && prog >= 9);
    if (hum && hum.wg) { const w = max(wx.rain, wx.snow * .45); hum.wg.gain.value = mode === 'title' ? 0 : w * (topside ? .05 : .012); hum.wf.frequency.value = (wx.rain > wx.snow ? 1900 : 420 + sin(t * .7) * 130) * (topside ? 1 : .35); }
  }
  sunD.set(cos(palNow.g) * cos(palNow.e), sin(palNow.e), sin(palNow.g) * cos(palNow.e)).normalize();
  uS.value.copy(sunD); sun.color.copy(palNow.s); sun.intensity = topside ? palNow.i : 0; { const px = 92 / 2048, sx = v1.set(sunD.z, 0, -sunD.x).normalize(), sy = v2.crossVectors(sunD, sx), a = P.x * sx.x + P.z * sx.z, b = P.x * sy.x + P.z * sy.z; sun.target.position.set(P.x, 0, P.z).addScaledVector(sx, Math.round(a / px) * px - a).addScaledVector(sy, Math.round(b / px) * px - b); sun.position.copy(sun.target.position).addScaledVector(sunD, 110); } // move the shadow map in whole texels, so edges do not shimmer
  sun.castShadow = shadows;
  skyLight(); scene.environment = topside ? envTop : envNest; hemi.intensity = topside ? .95 + palNow.n * 3.4 + wx.flash * wx.flash * 1.6 : .5; hemi.color.copy(topside ? palNow.a : COL.pale); hemi.groundColor.copy(topside ? bounce : soilB); if (topside && palNow.n > .01) hemi.groundColor.lerp(COL.moon, palNow.n * .7);
  scene.fog.color.copy(topside ? palNow.b : nestFog); if (gfx) unScreen(scene.fog.color); scene.fog.near = topside ? 26 : 26; scene.fog.far = topside ? 165 - 55 * max(wx.rain, wx.snow) : 78;
  const su = sky.material.uniforms; su.a.value.copy(palNow.a); su.b.value.copy(palNow.b); su.s.value.copy(palNow.s); su.d.value.copy(sunD); su.n.value = palNow.n;
  const fl = 1 + sin(t * 1.7) * .05, L = [[P.x, 6, P.z, 1.5], ch === SLUG ? [31, 7, 54, 1.8] : [22, 7, 23, 1.7], [0, 7, 53, 1.7], [-21, 7, 13, 1.3], [0, 7, 0, 1.5]]; lamps.forEach((l, i) => { l.position.set(L[i][0], fps ? min(L[i][1], i ? 4.6 : 2.6) : L[i][1], L[i][2]); l.intensity = topside ? 0 : L[i][3] * fl; });
  if (mode === 'title') { lamps[0].position.set(P.x + 3.5, topY(P.x, P.z) + 4, P.z + 4); lamps[0].intensity = 2.6; }

  for (const n in IM) IM[n].count = 0; nd = 0;
  if (mode === 'title') drawSteel(t, dt);
  if (!hideMe) drawAnt(P, t); for (const w of workers) if (w.zone === zone) drawAnt(w, t); for (const a of alates) if (a.zone === zone && !a.gone) drawAnt(a, t);
  if (war.on) drawWar(t);
  if (!topside && !war.on) {
    queen.ph = 0; drawAnt(queen, t);
    for (const l of larvae) if (!l.held) { const w = l.hungry ? sin(t * 5 + l.h) * .12 : sin(t * 1.3 + l.h) * .03; thing(IM.larva, l.x, nestY(l.x, l.z), l.z, l.s * 1.3, l.s * 1.3, l.s * 1.3 * (1 + w * .5), l.h + w, l.hungry ? COL.hungry : COL.larva); if (l.hungry && (ch === 1 || ch === FREE || ch === 7)) dot(l.x, nestY(l.x, l.z) + 2 + sin(t * 4 + l.h) * .15, l.z, 1, .82, .18, .9); }
    const heap = (n, c, im, f, col, sx, sy, sz) => { for (let i = 0; i < n; i++) { const a = i * 2.4, layer = floor(i / 9), d = Math.sqrt(i % 9 + .4) * f * (1 - layer * .1), x = c.x + cos(a) * d, z = c.z + sin(a) * d; thing(im, x, nestY(c.x, c.z) + sy * (.8 + layer * 1.3), z, sx, sy, sz, a * 3, typeof col === 'function' ? col(i) : col); } };
    heap(eggs, EGGS, IM.blob, .55, COL.egg, .3, .3, .46); heap(ch === FLOOD ? floor(brood * clamp((6 - prog) / 3, 0, 1)) : brood, BROOD, IM.blob, .55, COL.egg, .3, .3, .46);
    if (sl.on) {
      if (prog < 4) for (let i = 0; i < 24 - prog * 4; i++) { const a = i * 2.4, u = floor(i / 9), d = Math.sqrt(i % 9 + .4) * .5 * (1 - u * .15), x = 13 + cos(a) * d, z = 52.6 + sin(a) * d; thing(IM.mud, x, nestY(13, 52.6) + .3 + u * .5, z, .42, .36, .4, a * 3, COL.wet); }
      for (let i = 0; i < min(4, sl.dry) * 22; i++) { const zz = hash(i, 7) * 10.6 - 5.3, an = (hash(i, 8) - .5) * 2.5, R0 = 1.6 * Math.sqrt(max(.05, 1 - (zz / 6.6) ** 2)), q = slAt(sin(an) * R0 * (1 + sl.puff * .3 + sl.dead * .18), zz * (1 - sl.puff * .13)), k = .12 + hash(i, 9) * .2; thing(IM.mud, q.x, nestY(sl.x, sl.z) - .23 + (1.1 * R0 / 1.6 + cos(an) * R0 * .87) * (1 + sl.puff * .38) * (1 - sl.dead * .45), q.z, k, k * .7, k, an * 9, COL.wet); }
      if (sl.st === 'swell') { const k = clamp(sl.t / 1.3, 0, 1); for (let i = 0; i < 44; i++) { const a = i / 44 * PI * 2, d = 7.2, x = sl.x + cos(a) * d, z = sl.z + sin(a) * d; if (nestD(x, z) < -.4) dot(x, nestY(x, z) + .4, z, .9, 1, .9, .3 + .65 * (1 - k)); } }
      if (sl.burst > 0) { const u = 1 - sl.burst / .7; for (let i = 0; i < 34; i++) { const a = i * 2.4, d = 1.5 + u * (3 + hash(i, 2) * 4), r = (.16 + hash(i, 6) * .3) * (1 - u * .7); thing(IM.bead, sl.x + cos(a) * d, nestY(sl.x, sl.z) + 1.5 + sin(u * PI) * 1.8 * hash(i, 1) - u * 1.2, sl.z + sin(a) * d, r, r, r * 1.6, a, COL.white); } }
    }
    for (const w of wx.cold) if (w.safe) drawAnt(w, t * .4);
    if (ch === WINTER) { if (prog >= 6) heap(max(0, 27 - (prog - 6) * 8), { x: 1, z: 14 }, IM.mud, .5, COL.wet, .42, .36, .4); if (prog > 6) for (let i = 0; i < (prog - 6) * 16; i++) { const a = i * 2.4, k = i % 16, d = Math.sqrt(k + .4) * .62; thing(IM.mud, cos(a) * d, nestY(0, 0) + .3 + floor(i / 16) * 1.15, sin(a) * d, .75, .72, .75, a * 3, COL.wet); } }
    heap(10, { x: -26, z: 43 }, IM.blob, 1.1, COL.coc, .55, .5, 1); heap(min(food, 63), STORE, IM.chunk, .85, i => sources[i % 3].col, .6, .5, .55);
  } else {
    if (ch === FLOOD) {
      for (let i = 0; i < min(prog, 3) * 26; i++) { const a = i / 26 * PI * 2 + floor(i / 26) * .12, d = 3.5 + hash(i, 5) * .5, x = cos(a) * d, z = sin(a) * d; thing(IM.mud, x, topY(x, z) + .25 + floor(i / 26) * .6, z, .52, .46, .52, a * 3, COL.wet); }
      if (prog < 3) for (const q of wx.piles) for (let i = 0; i < 16; i++) { const a = i * 2.4, u = floor(i / 9), d = Math.sqrt(i % 9 + .3) * .5 * (1 - u * .4), x = q.x + cos(a) * d, z = q.z + sin(a) * d; thing(IM.mud, x, topY(q.x, q.z) + .3 + u * .6, z, .5, .44, .5, a, COL.wet); }
    }
    for (const w of wx.cold) if (!w.safe && !w.held) drawAnt(w, 0);
    if (lz.on && lz.st === 'aim') { const k = clamp(lz.t, 0, 1); for (let i = 0; i < 26; i++) { const a = i / 26 * PI * 2, d = 2.1 + k * 2.4, x = lz.tgt.x + cos(a) * d, z = lz.tgt.z + sin(a) * d; dot(x, topY(x, z) + .4, z, 1, .3, .2, .95 - k * .5); } }
    if (lz.spray > 0) { lz.head.localToWorld(v3.set(0, .3, 5)); const y = (P.y || 0) + 1; for (let i = 0; i < 40; i++) { const u = (hash(i, 4) + lz.spray * 2.5) % 1, r = u * 1.1; dot(lerp(P.x, v3.x, u) + (hash(i, 1) - .5) * r * 2, lerp(y, v3.y, u) + sin(u * PI) * 1.4 + (hash(i, 2) - .5) * r * 2, lerp(P.z, v3.z, u) + (hash(i, 3) - .5) * r * 2, .92, 1, .55, .9 * (1 - u * .5)); } }
    for (const q of wx.drops) {
      const y = topY(q.x, q.z); if (q.t < FALL) { const k = q.t / FALL, h = (FALL - q.t) * 46; if (h < 40) thing(IM.bead, q.x, y + h + 1, q.z, 1, 1.12, 1, 0, COL.water); for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2, d = 1.9 + (1 - k) * 1.6, x = q.x + cos(a) * d, z = q.z + sin(a) * d; dot(x, topY(x, z) + .35, z, .86, .95, 1, .35 + k * .6); } }
      else { const u = (q.t - FALL) / .5; for (let i = 0; i < 9; i++) { const a = i * .7 + q.x, d = .5 + u * 3.2, r = .3 * (1 - u) + .03; thing(IM.bead, q.x + cos(a) * d, y + .3 + sin(u * PI) * (1.3 + hash(i, 2)), q.z + sin(a) * d, r, r, r, 0, COL.water); } }
    }
    if (ch !== WINTER && !war.on) for (const q of pellets) thing(IM.chunk, q.x, topY(q.x, q.z) + .3, q.z, q.s, q.s * .85, q.s, q.x, COL.soil);
    for (let i = 0; i < 70; i++) { const a = i * 2.4, d = 6 + hash(i, 3) * 5, x = cos(a) * d, z = sin(a) * d, s = .16 + hash(i, 9) * .3; thing(IM.chunk, x, topY(x, z) + s * .3, z, s, s, s, a, COL.soil); }
    const gy = ground(PLANT.x, PLANT.z); if (ch !== WINTER) for (const a of aphids) { const x = PLANT.x + cos(a.a) * a.d, z = PLANT.z + sin(a.a) * a.d, y = a.h ? gy + a.h : topY(x, z) + a.s * .8; thing(IM.blob, x, y, z, a.s * .8, a.h ? a.s * 1.3 : a.s * .8, a.h ? a.s * .8 : a.s * 1.3, a.a + sin(t + a.a * 9) * .1, COL.aphid); }
    if (!calm && wx.rain < .1 && wx.snow < .1) for (const q of pollen) { const x = P.x - 35 + ((q[0] + t * .7 - P.x) % 70 + 70) % 70, z = P.z - 35 + ((q[2] - P.z) % 70 + 70) % 70; dot(x, q[1] + sin(t * .5 + q[3]) + topY(P.x, P.z), z, 1, .95, .7, .35); }
    for (const r of routes) if (r.s > 0) r.pts.forEach((q, i) => dot(q.x, topY(q.x, q.z) + .35, q.z, 1, .3, .62, r.s * (.55 + .3 * sin(t * 4 + i * .5))));
    laid.forEach((q, i) => dot(q.x, topY(q.x, q.z) + .35, q.z, 1, .3, .62, .7 + .2 * sin(t * 5 - i)));
    if (ring) for (let i = 0; i < 60; i++) { const a = i / 60 * PI * 2, d = ring * 26, x = P.x + cos(a) * d, z = P.z + sin(a) * d; dot(x, topY(x, z) + .6, z, 1, .25, .3, 1 - ring / 1.4); }
  }
  if (mode === 'play' && guide.length > 1) { // the scent that leads to the next job
    let run = (t * 2.2) % 2, from = P, far = 0;
    for (let i = 1; i < guide.length && far < 34; i++) { const b = guide[i], d = dist(from, b); while (run < d && far < 34) { const x = lerp(from.x, b.x, run / d), z = lerp(from.z, b.z, run / d); far += 2; if (far > 3) dot(x, yAt(zone, x, z) + .4, z, 1, .35, .68, .85 * (1 - far / 36)); run += 2; } run -= d; from = b; }
    const g = guide.goal; if (g) for (let i = 0; i < 7; i++) dot(g.x, yAt(zone, g.x, g.z) + 5 + i * 1.1 + sin(t * 3) * .4, g.z, 1, .35, .68, .85 - i * .11);
  }
  drawBits(dt);
  for (const n in IM) { IM[n].instanceMatrix.needsUpdate = true; IM[n].instanceColor.needsUpdate = true; }
  dotG.setDrawRange(0, nd); dotG.attributes.position.needsUpdate = dotG.attributes.k.needsUpdate = true;

  if (mode === 'title') {
    const a = .55 + (calm ? 0 : sin(t * .15) * .22), wide = cam.aspect > 1, y = topY(P.x, P.z), k = wide ? 1.7 : 0, D = wide ? 5.6 : 7.5;
    cam.position.set(P.x + sin(a) * D, 0, P.z + cos(a) * D); cam.position.y = max(topY(cam.position.x, cam.position.z) + .9, y + (wide ? 2.1 : 2.5)); camAt.set(P.x - cos(a) * k, y + (wide ? .75 : -.6), P.z + sin(a) * k);
  }
  else if (film.on) { // a slow turn round the nest door
    const a = .6 + (calm ? film.i * .5 : film.t * .07), D = 23; cam.position.set(sin(a) * D, 0, cos(a) * D); cam.position.y = topY(cam.position.x, cam.position.z) + 7.5; camAt.set(0, 2.2, 0); if (cam.fov !== 52) { cam.fov = 52; cam.updateProjectionMatrix(); }
  }
  else if (fps) {
    const y = P.y || 0, bob = calm ? 0 : sin(P.ph) * .035 * P.amp, lunge = P.bite > 0 ? sin(P.bite / .25 * PI) * .3 : 0; eyeY = abs(eyeY - y) > 4 ? y : lerp(eyeY, y, 1 - exp(-14 * dt));
    cam.position.set(P.x + sin(camY) * (.35 + lunge), eyeY + 1.42 + bob, P.z + cos(camY) * (.35 + lunge)); if (hurt > 0 && !calm) cam.position.y += sin(time * 70) * hurt * .12;
    camAt.set(cam.position.x + sin(camY) * cos(eyeP), cam.position.y + sin(eyeP), cam.position.z + cos(camY) * cos(eyeP));
  } else {
    camP = topside ? clamp(camP, .16, 1.25) : clamp(camP, .92, 1.35); const D = (topside ? 13.5 : 17) * zoom, y = P.y || 0;
    v1.set(P.x - sin(camY) * cos(camP) * D, y + 1.2 + sin(camP) * D, P.z - cos(camY) * cos(camP) * D); if (topside) v1.y = max(v1.y, topY(v1.x, v1.z) + 1.1);
    v2.set(P.x + sin(camY) * 1.5, y + 1.3, P.z + cos(camY) * 1.5);
    if (camPos.y < -900) { camPos.copy(v1); camAt.copy(v2); } else { camPos.lerp(v1, 1 - exp(-9 * dt)); camAt.lerp(v2, 1 - exp(-12 * dt)); }
    cam.position.copy(camPos); if (hurt > 0 && !calm) cam.position.y += sin(t * 70) * hurt * .3;
  }
  cam.lookAt(camAt); sky.position.copy(cam.position); $('hurt').style.opacity = max(hurt, mode === 'play' && P.energy < 35 && P.energy > 0 ? .38 + (calm ? 0 : sin(t * 5) * .16) : 0); $('frost').style.opacity = ch === WINTER && topside && mode !== 'title' ? clamp(1.05 - P.energy / 100, .15, 1) : 0;
  if (hum) hum.f.frequency.value = topside ? 900 : 160; mix(dt);
  if (war.on) { warTags(); warMap(); trim(); } if (mode !== 'title' && !film.on) hud(); reflect(); finish(dt);
};

/* the nest seen upside down in the flood water: drawn again from below the surface, at half size */
const mirP = new T.Plane(), mirV = new T.Vector4(), mirQ = new T.Vector4();
const reflect = () => {
  const on = gfx > 0 && flood3.visible && nest3.visible; mirror.k.value = on ? 1 : 0; if (!on) return;   // low graphics go without
  const c = mirror.cam, y = flood3.position.y, w = floor(innerWidth * ratio / 2), h = floor(innerHeight * ratio / 2); if (mirror.t.width !== w || mirror.t.height !== h) mirror.t.setSize(w, h);
  cam.updateMatrixWorld(); if (cam.position.y <= y) { mirror.k.value = 0; return; }
  c.position.set(cam.position.x, 2 * y - cam.position.y, cam.position.z); c.up.set(0, 1, 0).applyQuaternion(cam.quaternion); c.up.y *= -1;
  cam.getWorldDirection(v1); v1.y *= -1; c.lookAt(v1.add(c.position)); c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix);
  mirror.m.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  mirP.setFromNormalAndCoplanarPoint(UP, v1.set(0, y, 0)).applyMatrix4(c.matrixWorldInverse); mirV.set(mirP.normal.x, mirP.normal.y, mirP.normal.z, mirP.constant); // cut away everything under water
  const e = c.projectionMatrix.elements; mirQ.set((Math.sign(mirV.x) + e[8]) / e[0], (Math.sign(mirV.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); mirV.multiplyScalar(2 / mirV.dot(mirQ));
  e[2] = mirV.x; e[6] = mirV.y; e[10] = mirV.z + 1; e[14] = mirV.w;
  const rv = roof.visible, au = gl.shadowMap.autoUpdate; roof.visible = true; flood3.visible = false; gl.shadowMap.autoUpdate = false;
  gl.setRenderTarget(mirror.t); gl.clear(); gl.render(scene, c); gl.setRenderTarget(null);
  roof.visible = rv; flood3.visible = true; gl.shadowMap.autoUpdate = au;
};

/* ---------- the picture after the scene is drawn ---------- */
const LIFT = 1.18, outI = new T.Matrix3().set(1.60475, -.53108, -.07367, -.10208, 1.10813, -.00605, -.00327, -.07276, 1.07602).invert(), inI = new T.Matrix3().set(.59719, .35458, .04823, .076, .90834, .01566, .0284, .13383, .83777).invert();
const unScreen = c => { // the linear light that the film curve turns into this screen colour
  const f = y => { y = clamp(y, 0, .97); const a = 1 - .983729 * y, b = .0245786 - .432951 * y, k = -(.000090537 + .238081 * y); return (-b + Math.sqrt(b * b - 4 * a * k)) / (2 * a); };
  c.convertSRGBToLinear(); v1.set(min(c.r, .9), min(c.g, .9), min(c.b, .9)).applyMatrix3(outI); v1.set(f(v1.x), f(v1.y), f(v1.z)).applyMatrix3(inI).multiplyScalar(.6 / gl.toneMappingExposure / LIFT); c.setRGB(max(0, v1.x), max(0, v1.y), max(0, v1.z)); };
// contrast, colour strength, tint of the shadows, tint of the highlights, dark corners
const LOOK = { day: [1.05, 1.06, [.96, .98, 1.05], [1.03, 1.01, .96], .22], dusk: [1.08, 1.08, [.93, .93, 1.1], [1.06, 1, .92], .3], rain: [1.05, .84, [.92, 1, 1.09], [.97, 1, 1.03], .32], snow: [1.06, .84, [.9, .98, 1.13], [.98, 1, 1.04], .26], night: [1.04, .92, [.92, .97, 1.12], [.98, 1, 1.05], .32], lizard: [1.1, 1.05, [1, .96, .95], [1.06, 1.01, .9], .26], slug: [1.05, .98, [.94, 1.02, .98], [1.01, 1.03, .95], .28], nest: [1.06, 1.03, [.97, .97, 1.04], [1.04, 1, .95], .36], wet: [1.06, .95, [.92, .99, 1.09], [1.02, 1.01, .97], .36] };
const lookOf = top => LOOK[!top ? ch === FLOOD || ch === WINTER ? 'wet' : 'nest' : palNow.n > .6 ? 'night' : now.u > .38 && now.u < .92 ? 'dusk' : film.on ? film.i === 3 ? 'snow' : 'day' : ch === FLOOD ? 'rain' : ch === WINTER ? 'snow' : ch === LIZARD ? 'lizard' : ch === SLUG ? 'slug' : ch === 7 ? 'dusk' : 'day'];
const quad = (frag, uniforms) => { const m = new T.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 u;\n' + frag }), s = new T.Scene(), o = new T.Mesh(new T.PlaneGeometry(2, 2), m); o.frustumCulled = false; s.add(o); return { s, u: uniforms }; };
const flatCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), U = v => ({ value: v }), bufS = new T.Vector2(), vpNow = new T.Matrix4(), vpWas = new T.Matrix4(), camWas = V(0, -999, 0); let buf = null;
const passA = quad(`uniform sampler2D tD;uniform mat4 iP,P4;uniform vec2 px;uniform vec3 su;uniform float ao,asp;
  vec3 at(vec2 q){vec4 p=iP*vec4(vec3(q,texture2D(tD,q).x)*2.-1.,1.);return p.xyz/p.w;}
  void main(){float d=texture2D(tD,u).x,g=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))),A=1.,S=0.;
    if(ao>0.&&d<.9999){vec3 p=at(u),r1=at(u+vec2(px.x,0.))-p,l1=p-at(u-vec2(px.x,0.)),t1=at(u+vec2(0.,px.y))-p,b1=p-at(u-vec2(0.,px.y));
      vec3 n=normalize(cross(abs(r1.z)<abs(l1.z)?r1:l1,abs(t1.z)<abs(b1.z)?t1:b1));float R=1.3,rs=min(R*P4[1][1]*.5/-p.z,.2),o=0.;
      for(int i=0;i<11;i++){float q=(float(i)+g)/11.,a=float(i)*2.4+g*6.283;vec3 v=at(u+vec2(cos(a)/asp,sin(a))*q*rs)-p;float vv=dot(v,v),f=max(R*R-vv,0.);o+=f*f*f*max((dot(v,n)-.03+.002*p.z)/(vv+.02),0.);}
      A=max(0.,1.-o*ao*5./(R*R*R*R*R*R*11.));A=mix(A,1.,smoothstep(35.,80.,-p.z));}
    if(su.z>0.){vec2 w=(su.xy-u)*.92/22.;float q=0.;for(int i=0;i<22;i++){vec2 c=u+w*(float(i)+g);vec2 e=(c-su.xy)*vec2(asp,1.);q+=step(.9999,texture2D(tD,clamp(c,.002,.998)).x)*exp(-length(e)*1.7);}S=q/22.;}
    gl_FragColor=vec4(A,S,0.,1.);}`, { tD: U(null), iP: U(null), P4: U(null), px: U(new T.Vector2()), su: U(V()), ao: U(0), asp: U(1) });
const passB = quad(T.ShaderChunk.tonemapping_pars_fragment.replace('uniform float toneMappingExposure;', 'uniform float ex;').replace(/toneMappingExposure/g, 'ex') + `
  uniform sampler2D tS,tD,tA;uniform mat4 iP,RP;uniform vec2 px,mz;uniform vec3 sc,lo,hi;uniform float mb,con,sat,vig,asp;
  void main(){float g=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));vec3 c=texture2D(tS,u).rgb;
    if(mb>0.){float d=texture2D(tD,u).x;vec4 q=RP*vec4(vec3(u,d)*2.-1.,1.),z=iP*vec4(vec3(u,d)*2.-1.,1.);vec2 v=(u-(q.xy/q.w*.5+.5))*mb;v*=min(1.,.022/max(length(v),1e-5))*smoothstep(mz.x,mz.y,-z.z/z.w);
      if(length(v)>.0008){c=min(c,vec3(12.));for(int i=1;i<7;i++)c+=min(texture2D(tS,clamp(u+v*((float(i)+g-.5)/6.-.5),.001,.999)).rgb,vec3(12.));c/=7.;}}
    vec2 a=(texture2D(tA,u+px*vec2(1.,1.)).xy+texture2D(tA,u+px*vec2(-1.,1.)).xy+texture2D(tA,u+px*vec2(1.,-1.)).xy+texture2D(tA,u-px).xy)*.25;
    c=clamp(c,0.,60.)*a.x+sc*a.y;c=ACESFilmicToneMapping(c);c=mix(c*12.92,1.055*pow(max(c,vec3(.0031)),vec3(.41666))-.055,step(.0031308,c));
    float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,sat)*mix(lo,hi,smoothstep(.05,.85,l));c=mix(c,mix(c,c*c*(3.-2.*c),.5),(con-1.)*6.);
    vec2 e=(u-.5)*vec2(mix(1.,asp,.35),1.);c*=1.-vig*smoothstep(.12,.75,dot(e,e)*1.9);gl_FragColor=vec4(c+(g-.5)/255.,1.);}`,
  { tS: U(null), tD: U(null), tA: U(null), iP: U(null), RP: U(new T.Matrix4()), px: U(new T.Vector2()), mz: U(new T.Vector2()), sc: U(V()), lo: U(V(1, 1, 1)), hi: U(V(1, 1, 1)), mb: U(0), con: U(1.05), sat: U(1), vig: U(.2), asp: U(1), ex: U(1) });
const finish = dt => {
  gl.getDrawingBufferSize(bufS); grH.value = bufS.y; if (!gfx) return gl.render(scene, cam);
  const w = max(2, bufS.x), h = max(2, bufS.y);
  if (!buf || buf.w !== w || buf.h !== h) {
    if (buf) { buf.s.depthTexture.dispose(); buf.s.dispose(); buf.a.dispose(); } const s = new T.WebGLMultisampleRenderTarget(w, h, { type: T.HalfFloatType, stencilBuffer: false }); s.samples = 4; s.depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType);
    buf = { w, h, s, a: new T.WebGLRenderTarget(max(1, w >> 1), max(1, h >> 1), { depthBuffer: false }) };
  }
  gl.setRenderTarget(buf.s); gl.render(scene, cam);
  const a = passA.u, b = passB.u, top = P.zone === 'top', k = min(1, dt * 1.6), L = lookOf(top), asp = w / h;
  v1.copy(cam.position).addScaledVector(sunD, 300).project(cam); cam.getWorldDirection(v2); const face = smooth(.05, .55, v2.dot(sunD)), out = max(0, abs(v1.x) / 2 - .5, abs(v1.y) / 2 - .5), shaft = top ? face * exp(-out * 2.4) * (1 - .85 * max(wx.rain, wx.snow)) : 0;   // weaker when the sun is off the screen
  a.tD.value = b.tD.value = buf.s.depthTexture; a.iP.value = b.iP.value = cam.projectionMatrixInverse; a.P4.value = cam.projectionMatrix; a.px.value.set(1 / w, 1 / h); a.asp.value = b.asp.value = asp; a.ao.value = gfx > 1 ? .48 : 0; a.su.value.set(v1.x * .5 + .5, v1.y * .5 + .5, shaft);
  gl.setRenderTarget(buf.a); gl.render(passA.s, flatCam);
  vpNow.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); const jump = camWas.distanceToSquared(cam.position) > 9; b.RP.value.copy(vpWas).multiply(cam.matrixWorld).multiply(cam.projectionMatrixInverse); vpWas.copy(vpNow); camWas.copy(cam.position);
  b.mb.value = gfx > 1 && !calm && !jump && mode === 'play' ? .5 * clamp(.0167 / dt, .3, 1.5) : 0; if (fps) b.mz.value.set(2.5, 6); else { const d = hypot(cam.position.x - P.x, cam.position.y - (P.y || 0), cam.position.z - P.z); b.mz.value.set(d + 3, d + 10); }   // your own ant stays sharp
  b.tS.value = buf.s.texture; b.tA.value = buf.a.texture; b.px.value.set(1 / w, 1 / h); b.ex.value = gl.toneMappingExposure * LIFT; b.sc.value.set(palNow.s.r, palNow.s.g, palNow.s.b).multiplyScalar(.6 * shaft);
  b.con.value = lerp(b.con.value, L[0], k); b.sat.value = lerp(b.sat.value, L[1], k); b.lo.value.lerp(v3.set(...L[2]), k); b.hi.value.lerp(v3.set(...L[3]), k); b.vig.value = lerp(b.vig.value, L[4], k);
  gl.setRenderTarget(null); gl.render(passB.s, flatCam);
};
const setGfx = (n, keep) => {
  gfx = HDR ? n : 0; LIN.value = gfx ? 1 : 0; gl.toneMapping = gfx ? T.NoToneMapping : T.ACESFilmicToneMapping; gl.shadowMap.type = gfx > 1 ? T.PCFShadowMap : T.PCFSoftShadowMap; frames = slow = 0;
  if (!gfx && buf) { buf.s.depthTexture.dispose(); buf.s.dispose(); buf.a.dispose(); buf = null; }
  scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); if (keep) { gfxAuto = false; try { localStorage.setItem('ant-gfx', gfx); } catch (e) { } }
};

/* ---------- frame rate counter ---------- */
let rateOn = true, rateN = 0, rateT = 0; try { rateOn = localStorage.getItem('ant-fps') !== '0'; } catch (e) { }
const showRate = on => { rateOn = on; rateN = rateT = 0; $('nrate').textContent = '-'; document.querySelectorAll('.rate').forEach(e => e.hidden = !on); try { localStorage.setItem('ant-fps', on ? 1 : 0); } catch (e) { } };
const countRate = raw => { if (raw > .5) { rateN = rateT = 0; return; } rateN++; rateT += raw; if (rateT >= .5) { $('nrate').textContent = Math.round(rateN / rateT); rateN = rateT = 0; } };   // a long gap means the tab was hidden
showRate(rateOn);

/* ---------- getting ready ---------- */
// What a colony war and the later chapters need is made and sent to the graphics card a little after every frame, so nothing has to stop for it.
// Yielding true means: enough for this frame.
const readying = (function* () {
  yield* hissing;
  while (war.on || !lay()) yield war.on;
  for (const h of war.hv) if (!h.seat) { yard(h); h.seat.visible = h.on; yield true; }
  while (!load.warm || load.left.length || load.busy || load.built < load.shaders) yield true;
  const seen = new Set(), pics = new Set(), all = [], look = o => { if (o.material && !Array.isArray(o.material)) all.push(o); }; nest3.traverse(look); top3.traverse(look);
  for (const k in tex) if (tex[k] && tex[k].isTexture) pics.add(tex[k]); for (const p of pics) { gl.initTexture(p); yield true; }
  for (const o of all) { // the real shaders, one by one
    const k = o.material.uuid + !!o.isInstancedMesh + !!o.instanceColor; if (seen.has(k)) continue; seen.add(k); const was = scene.children, to = gl.getRenderTarget();
    try { scene.children = [...was.filter(c => c.isLight), { traverse: f => f(o), traverseVisible: () => { } }]; gl.setRenderTarget(gfx && buf ? buf.s : null); gl.compile(scene, cam); } finally { scene.children = was; gl.setRenderTarget(to); } yield true;
  }
  const rt = new T.WebGLRenderTarget(1, 1), s = new T.Scene(), c = new T.OrthographicCamera(-900, 900, 900, -900, -900, 900), plain = {}; // the shapes: drawn once where nobody sees it
  for (const g of all) {
    if (!g.isMesh) continue; const kind = g.isInstancedMesh ? g.instanceColor ? 2 : 1 : 0; s.overrideMaterial = plain[kind] || (plain[kind] = new T.MeshBasicMaterial());
    const v = g.visible, a = gl.shadowMap.autoUpdate, to = gl.getRenderTarget(); g.visible = true; s.children = [g]; gl.shadowMap.autoUpdate = false;
    try { gl.setRenderTarget(rt); gl.render(s, c); } finally { g.visible = v; gl.shadowMap.autoUpdate = a; gl.setRenderTarget(to); } yield;
  }
  s.children = []; for (const k in plain) plain[k].dispose(); rt.dispose();
})();
let busyT = true;
const getReady = () => { if (!busyT) return; const t = performance.now(); try { for (;;) { const s = readying.next(); if (s.done) { busyT = false; load.set = true; } if (s.done || s.value || performance.now() - t > 2.5) return; } } catch (e) { busyT = false; console.warn('Could not get everything ready ahead', e); } };

/* ---------- start ---------- */
let frozen = false, hideMe = false, shadows = true, last = 0, slow = 0, frames = 0;
const loop = n => {
  requestAnimationFrame(loop); const raw = (n - last) / 1000; last = n; const dt = clamp(raw, .001, .05); if (rateOn) countRate(raw);
  if (raw < .5 && ++frames > 60) { slow = lerp(slow, raw, .03); if (slow > .034 && gfx && gfxAuto) setGfx(gfx - 1); else if (slow > .034 && ratio > .75) { ratio = max(.75, ratio * .8); resize(); slow = 0; frames = 0; } } // keep it smooth on slower machines
  padPoll(dt); if (!war.on) { warInvite(); if (!frozen) tick(dt); } else if (!frozen) for (let left = min(raw, .4); left > .001; left -= .05) tick(min(left, .05)); draw(dt); getReady(); // a war has to keep up with real time, whatever the frame rate
};
const start = (n, s) => {
  sound(); $('title').hidden = true; $('hud').hidden = false; mode = 'play'; resize(); mode = 'title';
  if (hum) hum.g.gain.value = .05;
  if (!s) { s = { food: 16, pop: 24, eggs: 6, brood: 7, births: 0, stats: { eggs: 0, fed: 0, soil: 0, food: 0, met: 0, far: 0, lost: 0 } }; routes.length = pellets.length = 0; }
  food = +s.food || 0; pop = +s.pop || 24; stats = { eggs: 0, fed: 0, soil: 0, food: 0, met: 0, far: 0, lost: 0, ...s.stats }; eggs = s.eggs ?? eggs; brood = s.brood ?? brood; births = s.births || 0; const e3 = stats.e3, f3 = stats.f3;
  workers.length = min(workers.length, max(24, pop)); while (workers.length < min(46, pop)) addWorker();
  kitFrom(s.ch == null ? null : s); if (n === 0) P.tint.copy(COL.pale); begin(n);
  if (s.ch === n && (s.prog || n === FREE)) { const q = s.run; if (q && q.t >= 0 && q.low >= 0) Object.assign(run, { t: +q.t, hurt: q.hurt | 0, low: min(100, +q.low), lost: q.lost | 0, whole: q.whole === true, hard: clamp(q.hard | 0, 0, 2) }); else run.whole = false; }
  if (n === FREE) prog = min(pop, CH[FREE].need);
  else if (s.prog && n !== 0 && n !== 7) { // pick the stage up where it was left
    prog = min(s.prog, CH[n].need - .1); if (n !== 5) prog = floor(prog); if (n === 1) { stats.e3 = e3 || 0; stats.f3 = f3 || 0; }
    if (n === 2) { dug = min(1, prog * .25); digAnim = dug; nestM.shape(); roof.shape(); } if (n === 4) birds.forEach((b, i) => { if (i < prog) b.on = false; });
    if (n === 5) spider.hp = 40 - prog * 2; if (n === 6) alates.splice(0, prog); if (n === FLOOD || n === WINTER) weather(); if (n === LIZARD) lizardSet(); if (n === SLUG) slugSet();
  }
  save();

};
const quit = () => {
  autosave(); if (war.on) warExit(); past = false; mode = 'title'; ch = prog = 0; $('wrap').hidden = true; $('hud').hidden = true; $('title').hidden = false; if (locked()) document.exitPointerLock();
  keys.clear(); stick.x = stick.y = 0; laid = []; alates.length = 0; spider.on = false; lz.on = false; lz.off = null; sl.on = false; sl.goo = 0; hurt = 0; toastT = 0; if (hum) hum.g.gain.value = 0;
  teleport('top', 3.4, 6.2, 1.15); P.carry = null; P.kx = P.kz = 0; P.amp = 0; P.tint.copy(COL.dark); resize(); offer(); ($('cont').hidden ? $('go') : $('cont')).focus({ preventScroll: true });
};
const goName = () => { $('title').classList.toggle('back', !$('cont').hidden); if (!$('go').disabled && envOk) $('go').textContent = $('cont').hidden ? 'Hatch' : 'New colony'; }; // with a colony saved, Continue is the main button
const offer = () => {
  let old = null; try { old = JSON.parse(localStorage.getItem('ant-life') || kept); } catch (e) { try { old = JSON.parse(kept); } catch (e) { } }
  if (old && old.ch === 8 && !old.v) old.ch = FREE; // saved before the weather stages existed
  if (old && CH[old.ch] && old.ch > 0 && old.stats) { $('cont').hidden = false; $('cont').textContent = 'Continue as ' + CH[old.ch].n.toLowerCase(); $('cont').onclick = () => start(old.ch, old); }
  goName();
};
offer();

load.ready = () => { if (load.first.size || !load.warm) return; envOk = true; $('go').disabled = false; goName(); $('go').onclick = () => start(0); };
load.fail = () => { $('go').textContent = 'Could not load. Try again'; $('go').disabled = false; $('go').onclick = () => location.reload(); };
load.show = () => {
  const p = Math.floor(100 * load.got / load.all), done = !load.left.length && !load.busy; $('load').hidden = $('loadt').hidden = done; $('load').firstElementChild.style.width = p + '%'; $('load').setAttribute('aria-valuenow', p);
  if (load.first.size || !load.warm) { if ($('go').disabled) { const a = window.ANT_FIRST, k = a.filter(k => !load.first.has(k)).reduce((s, k) => s + TX[k][1], 0) / a.reduce((s, k) => s + TX[k][1], 0); $('go').textContent = k < 1 ? `Loading ${Math.floor(k * 100)}%` : 'Almost ready'; } } else $('loadt').textContent = `You can start now. The rest of the garden is still loading: ${p}%`;
};
if (location.protocol === 'file:') { $('go').textContent = 'Run node dev.mjs to play'; load.left.length = 0; } else { load.show(); pump(); }
const hot = window.claude && window.claude.hot;
if (hot) { hot.snapshot && hot.snapshot(snap); hot.ready && hot.ready(d => { if (d && d.ch === 8 && !d.v) d.ch = FREE; if (d && d.on && CH[d.ch] && mode === 'title') start(d.ch, d); }); }
/* three.js builds its shaders one by one and freezes the page meanwhile, for seconds on a first visit. So the first frame is
   run dry, only to collect them; the graphics driver builds them side by side, and the real ones then come from its cache.
   The title and the nest are built before Hatch, everything else in the game a few at a time while you play. */
const warmUp = async () => {
  const g = gl.getContext(), ext = g.getExtension('KHR_parallel_shader_compile'); if (!ext) return;
  const text = new Map(), parts = new Map(), names = new Map(), found = [], add = (m, k, v) => m.set(k, [...(m.get(k) || []), v]), real = {}, none = () => { }, rest = ms => new Promise(ok => setTimeout(ok, ms)); let soon = 0; const check = gl.debug.checkShaderErrors;
  const fake = { shaderSource: (s, t) => text.set(s, t), compileShader: none, attachShader: (p, s) => add(parts, p, s), bindAttribLocation: (p, i, n) => add(names, p, [i, n]), linkProgram: p => found.push(p), useProgram: none, getProgramParameter: () => 0, drawArrays: none, drawElements: none, drawArraysInstanced: none, drawElementsInstanced: none };
  const mats = new Set(), see = o => { if (o.material) for (const m of [].concat(o.material)) mats.add(m); };
  try { for (const k in fake) { real[k] = g[k]; g[k] = fake[k]; } gl.debug.checkShaderErrors = false; gl.shadowMap.autoUpdate = false; draw(.016);
    const all = scene.children; gl.setRenderTarget(gfx ? buf.s : null); try { scene.children = all.filter(o => o !== top3); gl.compile(scene, cam); } finally { scene.children = all; } soon = found.length; gl.compile(scene, cam); gl.setRenderTarget(null); }
  finally { for (const k in real) delete g[k]; gl.debug.checkShaderErrors = check; gl.shadowMap.autoUpdate = true; for (const s of [scene, passA.s, passB.s]) s.traverse(see); for (const m of mats) m.dispose(); } // forget the dry ones
  const build = async list => {
    const made = list.map(p => {
      const q = g.createProgram(); parts.get(p).forEach((s, i) => { const t = g.createShader(i ? g.FRAGMENT_SHADER : g.VERTEX_SHADER); g.shaderSource(t, text.get(s)); g.compileShader(t); g.attachShader(q, t); g.deleteShader(t); });
      for (const [i, n] of names.get(p) || []) g.bindAttribLocation(q, i, n); g.linkProgram(q); return q;
    });
    for (const end = performance.now() + 15000; performance.now() < end && !made.every(p => g.getProgramParameter(p, ext.COMPLETION_STATUS_KHR));) await rest(30);
    return () => made.forEach(p => g.deleteProgram(p));
  };
  const clear = await build(found.slice(0, soon)); setTimeout(clear, 4000); load.built = soon; load.shaders = found.length;
  return async () => { for (let i = soon; i < found.length; i += 4) { await rest(120); (await build(found.slice(i, i + 4)))(); load.built = min(i + 4, found.length); } };
};
P.h = 1.15; setGfx(gfx); warmUp().catch(e => console.warn('Shaders were not built ahead', e)).then(later => { requestAnimationFrame(loop); requestAnimationFrame(() => setTimeout(() => { load.warm = true; load.ready(); if (later) later(); }, 0)); });
window.antGame = { war, land: { blockers, sources, stones, SITES }, feed, bites: (h, v) => Math.ceil(30 / armour(v, jaws(h, 7)) - 1e-9), digEnd, door: i => warCross(i), zoom: v => zoom = v, hideMe: v => hideMe = v, fog, kill: (h, a) => hurtAnt(h, a, 99, h), snapSize: () => snapshot().length, mine, squad, follow, attack, sizeOf, liveOf, warEnter, freeze(v) { frozen = v; }, wx, lz, sl, quit, birds, set(o) { if ('pop' in o) { while (pop < o.pop) { pop++; addWorker(); } } if ('food' in o) food = o.food; }, P, keys, tick, draw, act, alarm, begin, shut, workers, spider, routes, alates, get s() { return { ch, prog, mode, food, pop, dug, near: near && near.label, stats, zone: P.zone, x: P.x, z: P.z, en: P.energy }; }, get guide() { return guide; }, face(a) { camY = a; }, look(p) { camP = p; }, eye(p) { eyeP = p; }, view, get fps() { return fps; } };
}
