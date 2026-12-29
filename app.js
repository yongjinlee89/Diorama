/* 송도 디오라마 — wide area
   World units: metres. x = east, z = south, origin at the HQ podium. */
{
const $ = id => document.getElementById(id);
const stage = $('stage'), labelsEl = $('labels');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const HQ_TOWERS = [377648832, 377648833], HQ_PODIUM = 316290866;

async function loadData(){
  const res = await fetch('data/songdo.json');
  if(!res.ok) throw new Error('HTTP ' + res.status);
  const total = +res.headers.get('content-length') || 0;
  const reader = res.body.getReader();
  const chunks = []; let got = 0;
  for(;;){
    const {done, value} = await reader.read();
    if(done) break;
    chunks.push(value); got += value.length;
    $('pct').textContent = total ? `${Math.round(got/total*100)}%` : `${(got/1048576).toFixed(1)} MB`;
  }
  const all = new Uint8Array(got); let o = 0;
  for(const c of chunks){ all.set(c, o); o += c.length; }
  $('pct').textContent = '장면을 만드는 중…';
  await new Promise(r => setTimeout(r, 30));
  return JSON.parse(new TextDecoder().decode(all));
}
Promise.all([loadData(), fetch('data/traffic.json').then(r => { if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })]).then(([d, t]) => { d.tr = t; start(d); }).catch(err => { $('load').textContent = '지도 데이터를 불러오지 못했습니다: ' + err.message; console.error(err); });

function start(D){
if($('srcDate')) $('srcDate').textContent = ` · ${D.src.split(', ')[1] || ''}`;

/* ================= renderer ================= */
const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:'high-performance', logarithmicDepthBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 640 ? 1.5 : 1.75));   // phones: fewer pixels, steadier frame rate
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe3ef, 9000, 24000);
const camera = new THREE.PerspectiveCamera(38, 1, 2, 40000);
const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI*0.495;
controls.minDistance = 15; controls.maxDistance = 15000;
controls.screenSpacePanning = false;

const hemi = new THREE.HemisphereLight(0xe4f0ff, 0x9a8c78, 0.85);
const sun = new THREE.DirectionalLight(0xfff3e0, 1.3);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.5;
scene.add(hemi, sun, sun.target);

// sky environment for glass reflections
const groundTex = groundTexOf(canvasTex), groundMat = (kind, c, o={}) => flat(c, Object.assign({map: groundTex(kind)}, o));
const envTex = (() => {
  const s = new THREE.Scene();
  const g = new THREE.SphereGeometry(100, 32, 16);
  const c = [], top = new THREE.Color(0x4d86c6), hor = new THREE.Color(0xeef3f6), bot = new THREE.Color(0x7d8389);
  const pos = g.attributes.position;
  for(let i=0;i<pos.count;i++){
    const y = pos.getY(i)/100, k = new THREE.Color();
    if(y > 0) k.copy(hor).lerp(top, Math.pow(y, .6)); else k.copy(hor).lerp(bot, Math.min(1, -y*3));
    c.push(k.r, k.g, k.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({vertexColors:true, side:THREE.BackSide})));
  const sunBlob = new THREE.Mesh(new THREE.SphereGeometry(6, 12, 8), new THREE.MeshBasicMaterial({color:0xffffff}));
  sunBlob.position.set(50, 60, 40); s.add(sunBlob);
  return new THREE.PMREMGenerator(renderer).fromScene(s, 0.01).texture;
})();

/* ================= helpers ================= */
const [MINX, MINZ, MAXX, MAXZ] = D.box;
const CX = (MINX+MAXX)/2, CZ = (MINZ+MAXZ)/2;
const flat = (color, o={}) => new THREE.MeshStandardMaterial(Object.assign({color, roughness:.9}, o));
const shapeOf = (p, holes=[]) => {
  const s = new THREE.Shape(p.map(([x,z]) => new THREE.Vector2(x, -z)));
  for(const h of holes) s.holes.push(new THREE.Path(h.map(([x,z]) => new THREE.Vector2(x, -z))));
  return s;
};
function pip(x, z, poly){
  let c = false;
  for(let i=0, j=poly.length-1; i<poly.length; j=i++){
    const a = poly[i], b = poly[j];
    if((a[1] > z) !== (b[1] > z) && x < (b[0]-a[0])*(z-a[1])/(b[1]-a[1]) + a[0]) c = !c;
  }
  return c;
}
function bbox(p){
  let x0=1e9,z0=1e9,x1=-1e9,z1=-1e9;
  for(const [x,z] of p){ if(x<x0)x0=x; if(x>x1)x1=x; if(z<z0)z0=z; if(z>z1)z1=z; }
  return [x0,z0,x1,z1];
}
const rnd = (a, b) => a + Math.random()*(b-a);
const pick = arr => arr[Math.floor(Math.random()*arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const tmp = new THREE.Object3D();
const col = new THREE.Color();
function canvasTex(w, h, draw, srgb=true){
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if(srgb) t.encoding = THREE.sRGBEncoding;
  return t;
}
// merge geometries keeping position / normal / uv / colour (missing uv -> 0, missing colour -> white); indexed output
function mergeAll(list){
  const pos = [], nor = [], uv = [], colr = [], idx = [];
  for(const g of list){
    if(!g.attributes.normal) g.computeVertexNormals();
    const b = pos.length/3, n = g.attributes.position.count, P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv, C = g.attributes.color;
    for(let i=0;i<n*3;i++){ pos.push(P[i]); nor.push(N[i]); colr.push(C ? C.array[i] : 1); }
    for(let i=0;i<n;i++) uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
    if(g.index) for(const k of g.index.array) idx.push(b + k); else for(let i=0;i<n;i++) idx.push(b + i);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); o.setIndex(idx);
  return o;
}
const paintGeo = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n*3); for(let i=0;i<n;i++){ a[i*3] = c.r; a[i*3+1] = c.g; a[i*3+2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
// tapering tube along a list of points
function tubeGeo(pts, r0, r1, seg = 6){
  const pos = [], uv = [], idx = [], n = pts.length;
  for(let i=0;i<n;i++){
    const a = new THREE.Vector3(...pts[Math.max(0, i-1)]), b = new THREE.Vector3(...pts[Math.min(n-1, i+1)]), t = b.sub(a).normalize();
    const u = new THREE.Vector3(Math.abs(t.y) > .9 ? 1 : 0, Math.abs(t.y) > .9 ? 0 : 1, 0).cross(t).normalize(), w = t.clone().cross(u), r = r0 + (r1 - r0)*i/(n-1);
    for(let k=0;k<=seg;k++){ const an = k/seg*Math.PI*2, c = Math.cos(an)*r, s = Math.sin(an)*r; pos.push(pts[i][0] + u.x*c + w.x*s, pts[i][1] + u.y*c + w.y*s, pts[i][2] + u.z*c + w.z*s); uv.push(k/seg*2, i*1.2); }
    if(i) for(let k=0;k<seg;k++){ const q = (i-1)*(seg+1) + k; idx.push(q, q+1, q+seg+1, q+1, q+seg+2, q+seg+1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/* foliage: crowns are built from leaf-spray cards (alpha-tested) round a dark leafy core, lit with rounded normals so they shade as one soft mass */
const FOLIAGE = (() => {
  // left half: one spray of leaves on transparent; right half: dense leaves (core)
  const leafTex = kind => canvasTex(512, 256, (g) => {
    const leaf = (x, y, r, a, l) => {
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = `rgb(${l*.95|0},${l|0},${l*.8|0})`; g.strokeStyle = `rgba(${l*.6|0},${l*.68|0},${l*.45|0},.8)`; g.lineWidth = .8;
      if(kind === 'needle'){ g.strokeStyle = g.fillStyle; g.lineWidth = 1.7; for(let k=-5;k<=5;k++){ g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(k*.27)*r*2.1, Math.sin(k*.27)*r*2.1); g.stroke(); } }
      else if(kind === 'fan'){ g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r*1.35, -.8, -.06); g.lineTo(r*.75, 0); g.arc(0, 0, r*1.35, .06, .8); g.closePath(); g.fill(); }
      else { g.beginPath(); g.moveTo(-r, 0); g.quadraticCurveTo(0, -r*.75, r*1.1, 0); g.quadraticCurveTo(0, r*.75, -r, 0); g.fill(); g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.stroke(); }
      g.restore();
    };
    g.clearRect(0, 0, 512, 256);
    g.fillStyle = kind === 'needle' ? '#5c6650' : '#59664a'; g.fillRect(262, 0, 250, 256);
    for(let i=0;i<1100;i++) leaf(276 + Math.random()*226, Math.random()*256, rnd(6, 10), Math.random()*6.3, rnd(95, 235));
    g.clearRect(0, 0, 261, 256);
    g.save(); g.beginPath(); g.rect(6, 6, 238, 244); g.clip();
    g.strokeStyle = '#6b5a44'; g.lineWidth = 2;
    const tw = []; for(let i=0;i<11;i++){ const a = Math.random()*6.3, r = rnd(55, 108); tw.push([a, r]); g.beginPath(); g.moveTo(126, 128); g.quadraticCurveTo(126 + Math.cos(a+.3)*r*.5, 128 + Math.sin(a+.3)*r*.5, 126 + Math.cos(a)*r, 128 + Math.sin(a)*r); g.stroke(); }
    const n = kind === 'needle' ? 105 : 175;
    for(let i=0;i<n;i++){ const [a0, R] = tw[i % 11], r = Math.sqrt(Math.random())*R, a = a0 + rnd(-.32, .32); leaf(126 + Math.cos(a)*r, 128 + Math.sin(a)*r, rnd(8, 13), a + rnd(-1, 1), rnd(130, 250)); }
    g.restore();
  });
  const mat = kind => {
    const lt = leafTex(kind); lt.wrapS = lt.wrapT = THREE.ClampToEdgeWrapping;
    const m = new THREE.MeshStandardMaterial({map: lt, alphaTest:.5, side:THREE.DoubleSide, vertexColors:true, roughness:1});
    m.onBeforeCompile = s => {
      s.fragmentShader = s.fragmentShader
        // canvas mip levels fade towards black / transparent: undo both so distant crowns keep their colour and fullness
        .replace('#include <map_fragment>', `vec4 tx = texture2D(map, vUv); vec2 px = dFdx(vUv)*vec2(512., 256.), py = dFdy(vUv)*vec2(512., 256.);
          float mip = max(0., .5*log2(max(dot(px, px), dot(py, py)) + 1e-6));
          diffuseColor.rgb *= min(tx.rgb/max(tx.a, .2), vec3(1.)); diffuseColor.a = tx.a*(1. + mip*.32);`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal); geometryNormal = normal;');
    };
    return m;
  };
  const cache = {}, material = k => cache[k] || (cache[k] = mat(k));
  let seed = 7; const R = () => (seed = (seed*16807) % 2147483647)/2147483647, rr = (a, b) => a + (b - a)*R();
  // lobes [x, y, z, r]; flat = vertical squash of each lobe; n cards of the given size, core detail
  function crown(lobes, flatY, n, size, coreDet, coreK){
    const tot = lobes.reduce((s, l) => s + l[3]*l[3], 0), pos = [], nor = [], uv = [], colr = [], idx = [];
    const y0 = Math.min(...lobes.map(l => l[1] - l[3]*flatY)), y1 = Math.max(...lobes.map(l => l[1] + l[3]*flatY));
    const c = lobes.reduce((s, l) => [s[0] + l[0]*l[3]*l[3]/tot, s[1] + l[1]*l[3]*l[3]/tot, s[2] + l[2]*l[3]*l[3]/tot], [0, 0, 0]);
    const N = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), O = new THREE.Vector3(), T = new THREE.Vector3();
    for(const [lx, ly, lz, lr] of lobes){
      const m = Math.max(1, Math.round(n*lr*lr/tot));
      for(let k=0;k<m;k++){
        const h = 1 - 2*(k + .5)/m, a = k*2.39996 + rr(-.3, .3), s = Math.sqrt(1 - h*h);
        O.set(Math.cos(a)*s, h, Math.sin(a)*s);
        const px = lx + O.x*lr*rr(.72, 1.0), py = ly + O.y*lr*flatY*rr(.72, 1.0), pz = lz + O.z*lr*rr(.72, 1.0);
        T.set(O.x + rr(-.75, .75), O.y + rr(-.55, .75), O.z + rr(-.75, .75)).normalize();
        U.set(rr(-1, 1), rr(-1, 1), rr(-1, 1)).cross(T).normalize(); V.copy(T).cross(U);
        N.set((px - c[0])*.5 + O.x*lr*.7, (py - c[1])*.5 + O.y*lr*.7 + .35, (pz - c[2])*.5 + O.z*lr*.7).normalize();
        const w = size*rr(.8, 1.2)/2, b = pos.length/3, t = (py - y0)/(y1 - y0), sh = (.58 + .42*t)*(.8 + .2*Math.max(0, O.y + .4))*rr(.84, 1.12), fl = R() < .5;
        for(const [q, r] of [[-1,-1],[1,-1],[1,1],[-1,1]]){ pos.push(px + (U.x*q + V.x*r)*w, py + (U.y*q + V.y*r)*w, pz + (U.z*q + V.z*r)*w); nor.push(N.x, N.y, N.z); uv.push(.012 + ((fl ? -q : q)*.5 + .5)*.468, .012 + (r*.5 + .5)*.976); colr.push(sh, sh, sh*.96); }
        idx.push(b, b+1, b+2, b, b+2, b+3);
      }
      // core
      const g = new THREE.IcosahedronGeometry(1, coreDet), P = g.attributes.position, b = pos.length/3;
      for(let i=0;i<P.count;i++){
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i), q = coreK*(1 + .16*Math.sin(x*5.1 + lx*3)*Math.cos(z*4.3 + y*3.7 + ly));
        const X = lx + x*lr*q, Y = ly + y*lr*flatY*q, Z = lz + z*lr*q, t = (Y - y0)/(y1 - y0), sh = coreDet && coreK < .8 ? .34 + .3*t : (.5 + .42*t)*(.82 + .18*Math.max(0, y + .3));
        pos.push(X, Y, Z); N.set((X - c[0])*.4 + x*lr, (Y - c[1])*.4 + y*lr + .25, (Z - c[2])*.4 + z*lr).normalize(); nor.push(N.x, N.y, N.z);
        const f = i % 3, o = (Math.floor(i/3)*37 % 100)/100; uv.push(.53 + (f === 1 ? .2 : f === 2 ? .1 : 0) + o*.22, (f === 2 ? .45 : 0) + o*.5); colr.push(sh, sh, sh*.95); idx.push(b + i);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setIndex(idx); return g;
  }
  return {material, crown, rr};
})();
// spatial index of polygons for fast point queries
function polyIndex(list, cell=60){
  const grid = new Map();
  list.forEach(o => {
    o.b = o.b || bbox(o.p);
    for(let gx=Math.floor(o.b[0]/cell); gx<=Math.floor(o.b[2]/cell); gx++)
      for(let gz=Math.floor(o.b[1]/cell); gz<=Math.floor(o.b[3]/cell); gz++){
        const k = gx*100000 + gz;
        if(!grid.has(k)) grid.set(k, []);
        grid.get(k).push(o);
      }
  });
  return (x, z, m=0) => {
    const l = grid.get(Math.floor(x/cell)*100000 + Math.floor(z/cell));
    if(!l) return null;
    for(const o of l) if(x>=o.b[0]-m && x<=o.b[2]+m && z>=o.b[1]-m && z<=o.b[3]+m && pip(x, z, o.p) && !(o.ho && o.ho.some(h => pip(x, z, h)))) return o;
    return null;
  };
}
// merge triangles into one mesh per material
class Bucket {
  constructor(){ this.pos = []; this.nor = []; this.uv = []; this.ranges = []; this.col = []; this.tinted = false; }
  add(geo, xf, tag, tint){
    const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv;
    const idx = geo.index;
    const start = this.pos.length/9;
    const count = idx ? idx.count : p.count;
    for(let k=0;k<count;k++){
      const i = idx ? idx.getX(k) : k;
      xf(p.getX(i), p.getY(i), p.getZ(i), n ? n.getX(i) : 0, n ? n.getY(i) : 0, n ? n.getZ(i) : 1, this.pos, this.nor);
      this.uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
      if(tint) this.col.push(tint[0], tint[1], tint[2]); else this.col.push(1, 1, 1);
    }
    if(tint) this.tinted = true;
    if(tag !== undefined) this.ranges.push([start, tag]);
  }
  mesh(mat, cast=true){
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if(this.tinted){ g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); mat.vertexColors = true; mat.needsUpdate = true; }
    const m = new THREE.Mesh(g, mat);
    m.castShadow = cast; m.receiveShadow = true;
    m.userData.ranges = this.ranges;
    this.pos = this.nor = this.uv = this.col = null;
    return m;
  }
}
function tagAt(ranges, face){
  let lo = 0, hi = ranges.length-1;
  while(lo < hi){ const mid = (lo+hi+1)>>1; if(ranges[mid][0] <= face) lo = mid; else hi = mid-1; }
  return ranges[lo] ? ranges[lo][1] : null;
}

/* ================= board ================= */
const BW = MAXX-MINX, BD = MAXZ-MINZ;
// the board follows the Songdo outline
const CLIP = D.clip || [[MINX,MINZ],[MAXX,MINZ],[MAXX,MAXZ],[MINX,MAXZ]];
{
  const pg = new THREE.ExtrudeGeometry(shapeOf(CLIP), {depth:90, bevelEnabled:true, bevelThickness:4, bevelSize:14, bevelSegments:2});
  const plinth = new THREE.Mesh(pg, [flat(0x6f4a30, {roughness:.7}), flat(0x8b5d3c, {roughness:.7})]);
  plinth.rotation.x = -Math.PI/2; plinth.position.y = -94.5; plinth.receiveShadow = true; scene.add(plinth);
  const ground = new THREE.Mesh(new THREE.ShapeGeometry(shapeOf(CLIP)), groundMat('slab', 0xe5e2da));
  ground.rotation.x = -Math.PI/2; ground.receiveShadow = true; scene.add(ground);
}

/* ================= areas ================= */
const AREA = {
  sea:{c:0x4f8fbd, y:.1}, res:{c:0xdfe6d2, y:.05}, com:{c:0xe9e5dd, y:.05}, edu:{c:0xe7e0d0, y:.05}, ind:{c:0xe0ddd5, y:.05},
  build:{c:0xd6cab3, y:.08}, sand:{c:0xe6d9b3, y:.08}, lot:{c:0xb8bbbf, y:.12}, grass:{c:0xb3d293, y:.14}, golf:{c:0x9fcf7a, y:.14},
  park:{c:0xa6cc86, y:.18}, play:{c:0xd5bf9b, y:.22}, water:{c:0x6ab0d8, y:.3}, pier:{c:0xcfc7b8, y:.45},
};
// rippling water: a tileable normal map built from summed sine waves; two copies scroll in different directions each frame
const waveNormal = (() => {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), im = g.createImageData(N, N), W = [];
  for(let k=0;k<14;k++) W.push([1 + (Math.random()*7|0), (Math.random()*7|0) - 3, Math.random()*6.28, .6/(1 + k*.35)]);
  const hgt = (x, y) => W.reduce((h, [a, b, ph, amp]) => h + amp*Math.sin((a*x + b*y)/N*Math.PI*2 + ph), 0);
  for(let y=0;y<N;y++) for(let x=0;x<N;x++){
    const dx = hgt(x+1, y) - hgt(x-1, y), dy = hgt(x, y+1) - hgt(x, y-1), L = Math.hypot(dx, dy, 1.6), i = (y*N + x)*4;
    im.data[i] = (-dx/L*.5 + .5)*255; im.data[i+1] = (-dy/L*.5 + .5)*255; im.data[i+2] = (1.6/L*.5 + .5)*255; im.data[i+3] = 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
})();
const waveA = waveNormal, waveB = waveNormal.clone(); waveB.needsUpdate = true;
waveA.repeat.set(1/14, 1/14); waveB.repeat.set(1/37, 1/37);
const waterMat = flat(AREA.water.c, {roughness:.05, metalness:.35, envMap:envTex, envMapIntensity:.6, normalMap:waveA, normalScale:new THREE.Vector2(.45, .45)});
const seaMat = flat(AREA.sea.c, {roughness:.08, metalness:.35, envMap:envTex, envMapIntensity:.6, normalMap:waveB, normalScale:new THREE.Vector2(.6, .6), polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2});
const GROUND = {park:'grass', grass:'grass', golf:'grass', lot:'asphalt', build:'soil', sand:'soil'};
const areaBuckets = {};
const waterList = [], greenList = [], resList = [], lotList = [];
for(const a of D.areas){
  const k = AREA[a.t]; if(!k) continue;
  let geo;
  try { geo = new THREE.ShapeGeometry(shapeOf(a.p, a.ho)); } catch(e){ continue; }
  const b = areaBuckets[a.t] ||= new Bucket();
  b.add(geo, (x,y,z,nx,ny,nz,P,N) => { P.push(x, k.y, -y); N.push(0,1,0); });
  geo.dispose();
  const o = {p:a.p, ho:a.ho, n:a.n, t:a.t};
  if(a.t === 'water' || a.t === 'sea') waterList.push(o);
  if(a.t === 'park' || a.t === 'grass' || a.t === 'golf') greenList.push(o);
  if(a.t === 'res' || a.t === 'edu' || a.t === 'com') resList.push(o);
  if(a.t === 'lot') lotList.push(o);
}
for(const [t, b] of Object.entries(areaBuckets)){
  const m = b.mesh(t === 'water' ? waterMat : t === 'sea' ? seaMat : groundMat(GROUND[t] || 'slab', AREA[t].c, {side:THREE.DoubleSide}), false);
  if(t === 'water' || t === 'sea') m.material.side = THREE.DoubleSide;
  scene.add(m);
}
const inWater = polyIndex(waterList, 120);
const inLot = polyIndex(lotList, 60);

/* ================= paths ================= */
function mkPath(pts, rise=0){
  const cum = [0];
  for(let i=1;i<pts.length;i++) cum.push(cum[i-1] + Math.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1]));
  return {pts, cum, len: cum[cum.length-1], rise};
}
const P = {x:0, y:0, z:0, dx:1, dz:0};
function at(path, s, off){
  const {pts, cum} = path;
  if(s < 0) s = 0; if(s > path.len) s = path.len;
  let i = 1; while(i < cum.length-1 && cum[i] < s) i++;
  const a = pts[i-1], b = pts[i], L = (cum[i]-cum[i-1]) || 1, t = (s-cum[i-1])/L;
  const dx = (b[0]-a[0])/L, dz = (b[1]-a[1])/L;
  P.dx = dx; P.dz = dz;
  P.x = a[0] + (b[0]-a[0])*t - dz*off;   // +off = to the right of travel
  P.z = a[1] + (b[1]-a[1])*t + dx*off;
  const u = clamp(s/path.len, 0, 1);
  P.y = (path.rise ? path.rise*Math.sin(Math.PI*u) : 0) + (path.e0 || path.e1 ? (path.e0 || 0) + ((path.e1 || 0) - (path.e0 || 0))*u : 0);
  return P;
}
/* ribbon between lateral offsets o1..o2 (right = +); with opts.wall a vertical strip at o1 */
function ribbon(acc, path, o1, o2, y, uScale, opts={}){
  const n = path.pts.length;
  const s0 = opts.trim0 || 0, s1 = path.len - (opts.trim1 || 0);
  if(s1 - s0 < 1) return;
  const ss = [s0];
  for(let i=1;i<n-1;i++) if(path.cum[i] > s0 && path.cum[i] < s1) ss.push(path.cum[i]);
  ss.push(s1);
  if(path.rise || path.e0 !== path.e1) for(let s=s0+4; s<s1; s+=4) ss.push(s);
  ss.sort((a,b)=>a-b);
  const base = acc.pos.length/3;
  let k = 0;
  for(const s of ss){
    const p = {...at(path, s, 0)};
    const pa = {...at(path, Math.max(0, s-0.8), 0)}, pb = {...at(path, Math.min(path.len, s+0.8), 0)};
    let dx = pb.x - pa.x, dz = pb.z - pa.z; const L = Math.hypot(dx, dz) || 1; dx/=L; dz/=L;
    const nx = -dz, nz = dx;
    const yy = y + p.y;
    if(opts.wall){
      acc.pos.push(p.x + nx*o1, yy, p.z + nz*o1, p.x + nx*o1, yy + opts.wall, p.z + nz*o1);
      acc.nor.push(nx, 0, nz, nx, 0, nz);
    } else {
      acc.pos.push(p.x + nx*o1, yy, p.z + nz*o1, p.x + nx*o2, yy, p.z + nz*o2);
      acc.nor.push(0,1,0, 0,1,0);
    }
    acc.uv.push(s/uScale, 0, s/uScale, 1);
    if(k){ const q = base + 2*(k-1); acc.idx.push(q, q+1, q+2, q+1, q+3, q+2); }
    k++;
  }
}
const newAcc = () => ({pos:[], nor:[], uv:[], idx:[]});
// 1 m grid of everything paved at kerb / road level, so people step down where a pavement stops
const PAVED = {n: 12000, o: -6000, g: new Uint8Array(12000*12000/8)};
function markPaved(P, I){
  const {n, o, g} = PAVED;
  for(let k=0;k<I.length;k+=3){
    const a = I[k]*3, b = I[k+1]*3, c = I[k+2]*3; if(P[a+1] < .4 || P[a+1] > .8 || P[b+1] > .8 || P[c+1] > .8) continue;
    const ax = P[a]-o, az = P[a+2]-o, bx = P[b]-o, bz = P[b+2]-o, cx = P[c]-o, cz = P[c+2]-o, D2 = (bx-ax)*(cz-az) - (cx-ax)*(bz-az); if(Math.abs(D2) < .02) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(n-1, Math.floor(Math.max(ax, bx, cx))), z0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), z1 = Math.min(n-1, Math.floor(Math.max(az, bz, cz)));
    const e = .5*Math.hypot(1, 1);
    for(let z=z0;z<=z1;z++) for(let x=x0;x<=x1;x++){ const px = x+.5, pz = z+.5;
      const side = (ux, uz, vx, vz) => ((vx-ux)*(pz-uz) - (px-ux)*(vz-uz))*Math.sign(D2) >= -e*Math.hypot(vx-ux, vz-uz)*.8;
      if(side(ax, az, bx, bz) && side(bx, bz, cx, cz) && side(cx, cz, ax, az)){ const q = z*n + x; g[q >> 3] |= 1 << (q & 7); } }
  }
}
const isPaved = (x, z) => { const i = Math.floor(x - PAVED.o), j = Math.floor(z - PAVED.o); if(i < 0 || j < 0 || i >= PAVED.n || j >= PAVED.n) return true; const q = j*PAVED.n + i; return !!(PAVED.g[q >> 3] & 1 << (q & 7)); };
function accMesh(acc, mat, cast=false){
  markPaved(acc.pos, acc.idx);
  // a triangle whose normals point up must also be wound to face up: DoubleSide lights a flipped one from below (dark brown)
  const P = acc.pos, I = acc.idx;
  for(let k=0;k<I.length;k+=3){
    const a = I[k]*3, b = I[k+1]*3, c = I[k+2]*3;
    if(acc.nor[a+1] > .9 && (P[b+2]-P[a+2])*(P[c]-P[a]) - (P[b]-P[a])*(P[c+2]-P[a+2]) < 0){ const t = I[k+1]; I[k+1] = I[k+2]; I[k+2] = t; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  g.setIndex(acc.idx);
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = cast;
  scene.add(m); return m;
}

/* ================= roads ================= */
const LANE = 3.3;
const isMinor = k => k === 'service' || k === 'living_street';
const roadW = r => r.l*LANE + (isMinor(r.k) ? .4 : 1.0);
const MAJOR = new Set(['primary','secondary','tertiary','trunk','primary_link','secondary_link','tertiary_link','motorway','motorway_link']);
const markTex = {};
function roadTexture(l, ow, minor){
  const key = l + '|' + ow + '|' + minor;
  return markTex[key] ||= canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = minor ? '#676b71' : '#53575d'; g.fillRect(0, 0, w, h);
    for(let i=0;i<2200;i++){ g.fillStyle = `rgba(${Math.random()<.5 ? '0,0,0' : '255,255,255'},${Math.random()*.09})`; g.fillRect(Math.random()*w, Math.random()*h, 1, 1); }
    for(let k=0;k<l;k++) for(const q of [.27, .73]){ g.fillStyle = 'rgba(20,20,24,.09)'; g.fillRect(0, h*(k + q)/l - h/l*.09, w, h/l*.18); }        // tyre tracks
    for(let i=0;i<3;i++){ g.strokeStyle = 'rgba(28,28,32,.5)'; g.lineWidth = .8; g.beginPath(); let x = Math.random()*w, y = Math.random()*h; g.moveTo(x, y); for(let q=0;q<7;q++){ x += rnd(-9, 9); y += rnd(-14, 14); g.lineTo(x, y); } g.stroke(); }   // sealed cracks
    if(minor) return;
    const edge = 5; g.fillStyle = '#e9bb3a';
    g.fillRect(0, edge, w, 3); g.fillRect(0, h-edge-3, w, 3); g.fillStyle = '#f2f2ee';
    const inner = h - 2*edge;
    for(let k=1;k<l;k++){
      const y = edge + inner*k/l;
      if(!ow && k === l/2){ g.fillStyle = '#f2c230'; g.fillRect(0, y-5, w, 3); g.fillRect(0, y+2, w, 3); g.fillStyle = '#f2f2ee'; }
      else g.fillRect(0, y-1.5, w*.42, 3);
    }
  });
}
const nodeXZ = D.nodes;
const roadPaths = D.roads.map(r => { const pth = mkPath(r.p, 0); if(r.br) pth.rise = clamp(pth.len*.06, 2, 6); return pth; });   // road bridges arch up over the water
// 인천대교고속도로 runs on a viaduct along 8공구: motorway at deck height, links ramp down to the ground
const VIADUCT = 12;
const viaNodes = new Set(); D.roads.forEach(r => { if(r.k === 'motorway'){ viaNodes.add(r.a); viaNodes.add(r.b); } });
D.roads.forEach((r, i) => {
  const pth = roadPaths[i];
  if(r.k === 'motorway'){ pth.e0 = pth.e1 = VIADUCT; pth.rise = 0; r.elev = 1; }
  else if(r.k === 'motorway_link'){ pth.e0 = viaNodes.has(r.a) ? VIADUCT : 0; pth.e1 = viaNodes.has(r.b) ? VIADUCT : 0; if(pth.e0 || pth.e1) r.elev = 1; }
});
const deg = new Map();
D.roads.forEach((r, i) => {
  for(const [n, atA] of [[r.a, true], [r.b, false]]){
    if(!deg.has(n)) deg.set(n, []);
    deg.get(n).push({i, atA});
  }
});
const nodeW = n => Math.max(...(deg.get(n) || []).map(e => roadW(D.roads[e.i])), 0);
// how far to pull sidewalks/curbs back from a junction node
const trimAt = (n, self) => {
  const l = deg.get(n) || [];
  if(l.length < 2) return 0;
  if(l.length === 2){
    const other = l.find(e => e.i !== self);
    const o = other ? D.roads[other.i] : null;
    if(!o || (o.nm && o.nm === D.roads[self].nm) || o.k === D.roads[self].k) return 0;
    return roadW(o)/2 + 1.5;
  }
  return Math.max(...l.filter(e => e.i !== self).map(e => roadW(D.roads[e.i])))/2 + 2;
};
  // carriageway surface test (ground-level roads only): footways are not painted over asphalt —
  // where an OSM footway crosses or runs along a road, the road / crosswalk is what shows
const onCarriage = (() => {
    const G = 25, grid = new Map();
    D.roads.forEach(r => {
      if(r.br || r.elev) return;
      const p = r.p, hw = roadW(r)/2;
      for(let k=1;k<p.length;k++){
        const n = Math.ceil(Math.hypot(p[k][0]-p[k-1][0], p[k][1]-p[k-1][1])/3);
        for(let t=0;t<=n;t++){ const x = p[k-1][0]+(p[k][0]-p[k-1][0])*t/n, z = p[k-1][1]+(p[k][1]-p[k-1][1])*t/n, key = Math.floor(x/G)*100000 + Math.floor(z/G);
          if(!grid.has(key)) grid.set(key, []); grid.get(key).push([x, z, hw]); }
      }
    });
    return (x, z, m=.4) => { const gx = Math.floor(x/G), gz = Math.floor(z/G);
      for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++){ const l = grid.get((gx+i)*100000 + gz+j); if(l) for(const [px,pz,hw] of l) if((px-x)*(px-x)+(pz-z)*(pz-z) < (hw+m)*(hw+m)) return true; }
      return false; };
  })();
const SIGNALS_SET = new Set(D.signals);
const roadAcc = {};
const curbTop = newAcc(), curbSide = newAcc(), walkAcc = newAcc(), vergeAcc = newAcc(), medianAcc = newAcc(), railAcc = newAcc(), deckSide = newAcc();
const sidewalkOff = new Map();   // road index -> centre offset of its sidewalk
const verges = [];
D.roads.forEach((r, i) => {
  const path = roadPaths[i], minor = isMinor(r.k);
  const key = r.l + '|' + r.ow + '|' + minor;
  const acc = roadAcc[key] ||= Object.assign(newAcc(), {l:r.l, ow:r.ow, minor});
  const w = roadW(r)/2;
  // overlapping ribbons never share a height (z-fighting made overlaps look like a grey/brown mix): bigger roads on top
  const RANK = {motorway:0, trunk:0, primary:1, secondary:2, tertiary:3, unclassified:4, residential:4};
  const rk = RANK[r.k.replace('_link', '')] ?? 5;
  ribbon(acc, path, -w, w, (minor ? .45 : .5) - rk*.012 - (r.k.endsWith('_link') ? .006 : 0), 12);
  if(r.br || r.elev){ // bridge / viaduct: deck sides + railings
    ribbon(deckSide, path, -w-.4, 0, -.8, 4, {wall:1.3});
    ribbon(deckSide, path, w+.4, 0, -.8, 4, {wall:1.3});
    ribbon(railAcc, path, -w-.3, 0, .5, 2, {wall:1.1});
    ribbon(railAcc, path, w+.3, 0, .5, 2, {wall:1.1});
    return;
  }
  if(minor || r.k.endsWith('_link')) return;
  const t0 = trimAt(r.a, i), t1 = trimAt(r.b, i);
  const opts = {trim0:t0, trim1:t1};
  // the roadside (curb, verge, sidewalk, street trees) only where it does not lie on another road's carriageway
  // (e.g. a drop-off loop running alongside a main road would otherwise pave over the main road)
  const pieces = off => {
    const out = [], a0 = t0, a1 = path.len - t1; let st = null;
    for(let s = a0; s <= a1 + 1.5; s += 1.5){
      const ss = Math.min(s, a1), p = at(path, ss, off), ok = s <= a1 && !onCarriage(p.x, p.z, -.6);
      if(ok && st === null) st = ss;
      if((!ok || s > a1) && st !== null){ if(ss - st > 2) out.push({trim0: st, trim1: path.len - ss}); st = null; }
    }
    return out;
  };
  for(const side of [-1, 1]){
    const median = r.ow && side < 0 && MAJOR.has(r.k);      // dual carriageway: driver's left is the median
    const c0 = w, c1 = w + .25;
    const v0 = c1, v1 = c1 + 1.6, s0 = v1, s1 = v1 + 3.6;
    const ps = pieces(side*(median ? c1 + 1.1 : (s0 + s1)/2));
    for(const po of ps){
      ribbon(curbTop, path, side*c0, side*c1, .72, 4, po);
      ribbon(curbSide, path, side*c0, 0, .45, 4, {...po, wall:.27});
      if(median){ ribbon(medianAcc, path, side*c1, side*(c1 + 2.2), .7, 6, po); continue; }
      ribbon(vergeAcc, path, side*v0, side*v1, .7, 6, po);
      ribbon(walkAcc, path, side*s0, side*s1, .71, 3, po);
      verges.push({i, side, off:(v0+v1)/2, t0: po.trim0, t1: po.trim1});
    }
    if(!median && (side > 0 || !r.ow)) sidewalkOff.set(i, (s0+s1)/2);
  }
});
for(const g of Object.values(roadAcc)) accMesh(g, new THREE.MeshStandardMaterial({map:roadTexture(g.l, g.ow, g.minor), roughness:.95, side:THREE.DoubleSide}));
const paverTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#b9b2a6'; g.fillRect(0,0,w,h);                                        // joint sand
  const TONES = ['#dcd7cd','#d4cec3','#e2ddd3','#cfc8bb','#d8d1c4','#c9c2b6','#e0dacf','#bfb3a3'];
  for(let y=0;y<h;y+=32) for(let x=-((y/32)%2)*32; x<w; x+=64){
    g.fillStyle = TONES[Math.random()*TONES.length|0]; g.fillRect(x+2, y+2, 60, 28);
    g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x+2, y+2, 60, 2); g.fillRect(x+2, y+2, 2, 28);   // chamfer highlight
    g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x+2, y+28, 60, 2); g.fillRect(x+60, y+2, 2, 28);       // chamfer shadow
  }
  for(let i=0;i<2600;i++){ g.fillStyle = `rgba(${Math.random()<.5 ? '0,0,0' : '255,255,255'},${Math.random()*.08})`; g.fillRect(Math.random()*w, Math.random()*h, 1.5, 1.5); }
});
paverTex.anisotropy = 8;
accMesh(walkAcc, new THREE.MeshStandardMaterial({map:paverTex, roughness:.95, side:THREE.DoubleSide}));
const kerbT = canvasTex(256, 32, (g, w, h) => { g.fillStyle = '#f4f3f0'; g.fillRect(0, 0, w, h); for(let i=0;i<500;i++){ g.fillStyle = `rgba(0,0,0,${Math.random()*.1})`; g.fillRect(Math.random()*w, Math.random()*h, 2, 2); } g.fillStyle = 'rgba(40,36,30,.6)'; for(let i=0;i<4;i++) g.fillRect(i*64, 0, 2, h); });
accMesh(curbTop, flat(0xd9d6cf, {map:kerbT, side:THREE.DoubleSide}));
accMesh(curbSide, flat(0xb4b0a7, {map:kerbT, side:THREE.DoubleSide}));
accMesh(vergeAcc, flat(0x8fb06a, {map:groundTex('grass', 1), side:THREE.DoubleSide}));
accMesh(medianAcc, flat(0x86a862, {map:groundTex('grass', 1), side:THREE.DoubleSide}));
const railMat = new THREE.MeshStandardMaterial({color:0xf4f4f2, roughness:.4, transparent:true, opacity:.6, side:THREE.DoubleSide, depthWrite:false});
/* viaduct piers under 인천대교고속도로 */
{
  const piers = [];
  D.roads.forEach((r, i) => {
    if(!r.elev) return;
    const pth = roadPaths[i], w = roadW(r)/2;
    for(let s2 = 15; s2 < pth.len - 5; s2 += 32){
      const c = at(pth, s2, 0); if(c.y < 4) continue;
      piers.push([c.x, c.z, c.y, Math.atan2(c.dx, c.dz), w]);
    }
  });
  if(piers.length){
    const colM = flat(0xc9c6bf, {roughness:.9});
    const pierG = new THREE.CylinderGeometry(1.1, 1.3, 1, 12).translate(0, .5, 0);
    const capG = new THREE.BoxGeometry(1, 1.4, 2.6);
    const P1 = new THREE.InstancedMesh(pierG, colM, piers.length), P2 = new THREE.InstancedMesh(capG, colM, piers.length);
    piers.forEach(([x, z, y, a, w], k) => {
      tmp.position.set(x, 0, z); tmp.rotation.set(0, 0, 0); tmp.scale.set(1, y - 1.4, 1); tmp.updateMatrix(); P1.setMatrixAt(k, tmp.matrix);
      tmp.position.set(x, y - 1.6, z); tmp.rotation.set(0, a + Math.PI/2, 0); tmp.scale.set(w*2 - 1, 1, 1); tmp.updateMatrix(); P2.setMatrixAt(k, tmp.matrix);
    });
    P1.castShadow = P2.castShadow = true; scene.add(P1, P2);
  }
}
// D.jx: what Kakao roadview shows at each junction, {node: [crosswalk colour w|y|m|n, red band o|i|b|n (outer, inner, both sides), posts 0|1]};
// a junction without an entry had no usable panorama and gets none of these
const JX = D.jx || {};
/* junctions: real intersection pavement with rounded curb returns, corner sidewalks, stop lines and turn arrows */
const arrowTex = canvasTex(64, 128, (g, w, h) => {
  g.clearRect(0,0,w,h); g.fillStyle = '#f4f4f0';
  g.fillRect(26, 40, 12, 80); g.beginPath(); g.moveTo(32, 4); g.lineTo(54, 44); g.lineTo(10, 44); g.closePath(); g.fill();
});
const arrowLTex = canvasTex(64, 128, (g, w, h) => {
  g.clearRect(0,0,w,h); g.fillStyle = '#f4f4f0';
  g.fillRect(30, 50, 12, 70); g.fillRect(18, 50, 24, 12); g.beginPath(); g.moveTo(2, 56); g.lineTo(24, 34); g.lineTo(24, 78); g.closePath(); g.fill();
});
const asphaltTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#53575d'; g.fillRect(0, 0, w, h);
  for(let i=0;i<2400;i++){ g.fillStyle = `rgba(255,255,255,${Math.random()*.05})`; g.fillRect(Math.random()*w, Math.random()*h, 2, 2); }
  for(let i=0;i<600;i++){ g.fillStyle = `rgba(0,0,0,${Math.random()*.06})`; g.fillRect(Math.random()*w, Math.random()*h, 3, 3); }
});
asphaltTex.wrapS = asphaltTex.wrapT = THREE.RepeatWrapping;
{
  const pave = newAcc(), cornerWalk = newAcc(), cornerCurb = newAcc(), stopAcc = newAcc(), zebraAcc = newAcc(), zebraYAcc = newAcc(), redAcc = newAcc();
  const arrows = [], arrowsL = [];
  const quad = (acc, A, B, C, D2, y) => {
    // keep every ground quad wound counter-clockwise seen from above, so its lit side faces up (back faces render dark brown)
    if((B[1]-A[1])*(C[0]-A[0]) - (B[0]-A[0])*(C[1]-A[1]) < 0){ const t = B; B = D2; D2 = t; }
    const b0 = acc.pos.length/3; for(const P2 of [A, B, C, D2]){ acc.pos.push(P2[0], y, P2[1]); acc.nor.push(0,1,0); acc.uv.push(P2[0]/4, P2[1]/4); } acc.idx.push(b0, b0+1, b0+2, b0, b0+2, b0+3); };
  const bez = (P0, C, P1, t) => [(1-t)*(1-t)*P0[0] + 2*(1-t)*t*C[0] + t*t*P1[0], (1-t)*(1-t)*P0[1] + 2*(1-t)*t*C[1] + t*t*P1[1]];
  const lineX = (P0, d0, P1, d1) => { const den = d0[0]*d1[1] - d0[1]*d1[0]; if(Math.abs(den) < 1e-3) return null; const t = ((P1[0]-P0[0])*d1[1] - (P1[1]-P0[1])*d1[0])/den; return [P0[0] + d0[0]*t, P0[1] + d0[1]*t]; };
  // signalised junctions on dual carriageways are several OSM nodes a few metres apart: a crosswalk is skipped
  // if it would land inside another signal node's junction box, or next to one already drawn
  const zebraAt = [];
  const yellowX = n => JX[n] && JX[n][0] === 'y', posts = n => JX[n] && JX[n][2];
  const postAt = [];
  const sigPts = [...SIGNALS_SET].map(i => nodeXZ[i]).filter(Boolean);
  const inJunctionCore = (x, z, self) => { const me = nodeXZ[self]; return sigPts.some(p => p !== me && Math.hypot(p[0]-x, p[1]-z) < 7); };
  for(const [n, list] of deg){
    if(list.length < 3 || list.some(e => D.roads[e.i].elev)) continue;
    const [nx, nz] = nodeXZ[n];
    const arms = list.map(e => {
      const r = D.roads[e.i], p = r.p, q = e.atA ? p[1] : p[p.length-2], L = Math.hypot(q[0]-nx, q[1]-nz) || 1;
      const d = [(q[0]-nx)/L, (q[1]-nz)/L], w = roadW(r)/2, T = Math.max(trimAt(n, e.i), w*.6 + 1);
      const walk = !(isMinor(r.k) || r.k.endsWith('_link') || r.br);
      return {e, r, d, w, T, walk, ang: Math.atan2(d[1], d[0])};
    }).sort((a, b) => a.ang - b.ang);
    // without signals the crosswalk seen on roadview runs over the side road: the arm with no arm opposite it (else the narrowest)
    const seen = JX[n] ? JX[n][0] : null, signalled = SIGNALS_SET.has(n);
    let side = null;
    if(!signalled && seen && seen !== 'n'){
      const w0 = arms.filter(a => a.walk), lone = w0.filter(a => !arms.some(b => b !== a && a.d[0]*b.d[0] + a.d[1]*b.d[1] < -.86));
      side = lone.length === 1 ? lone[0] : w0.slice().sort((a, b) => a.w - b.w)[0] || null;
    }
    // where the crosswalks of one junction differ, D.jx carries a style per arm (compass bearing -> style); an arm not listed has none
    const armStyle = JX[n] && JX[n][3] ? A => { const b = Math.atan2(A.d[0], -A.d[1])*180/Math.PI; let s = 'n', bd = 10; for(const k in JX[n][3]){ const e = Math.abs(((b - k + 540) % 360) - 180); if(e < bd){ bd = e; s = JX[n][3][k]; } } return s; } : null;
    // perp pointing CCW (left of the outward direction)
    const left = (a, o) => [nx + a.d[0]*a.T - a.d[1]*o, nz + a.d[1]*a.T + a.d[0]*o];
    const ring = [];
    for(let k=0;k<arms.length;k++){
      const A = arms[k], B = arms[(k+1)%arms.length];
      const pa = left(A, A.w), pb = left(B, -B.w);
      ring.push(left(A, -A.w), pa);
      let C = lineX(pa, A.d, pb, B.d);
      const gap = Math.atan2(Math.sin(B.ang - A.ang), Math.cos(B.ang - A.ang));
      if(!C || gap <= 0 || gap > Math.PI*.95 || Math.hypot(C[0]-nx, C[1]-nz) > 60) C = [(pa[0]+pb[0])/2, (pa[1]+pb[1])/2];
      for(let t=1;t<8;t++) ring.push(bez(pa, C, pb, t/8));
      // corner sidewalk between two walked arms
      if(A.walk && B.walk && gap > .2 && gap < Math.PI*.95){
        const o = 5.45, qa = left(A, A.w + o), qb = left(B, -(B.w + o));
        let C2 = lineX(qa, A.d, qb, B.d); if(!C2 || Math.hypot(C2[0]-nx, C2[1]-nz) > 80) C2 = [(qa[0]+qb[0])/2, (qa[1]+qb[1])/2];
        const ca = left(A, A.w + .25), cb = left(B, -(B.w + .25));
        let C3 = lineX(ca, A.d, cb, B.d); if(!C3 || Math.hypot(C3[0]-nx, C3[1]-nz) > 80) C3 = [(ca[0]+cb[0])/2, (ca[1]+cb[1])/2];
        // a corner that would sweep across another carriageway (skewed / closely spaced junctions) is left out
        const crosses = [.25, .5, .75].some(t => { const m = bez(ca, C3, cb, t), q = bez(qa, C2, qb, t); return onCarriage((m[0]+q[0])/2, (m[1]+q[1])/2, -.3) || onCarriage(m[0], m[1], -1); });
        if(!crosses) for(let t=0;t<8;t++){
          const i0 = bez(pa, C, pb, t/8), i1 = bez(pa, C, pb, (t+1)/8), m0 = bez(ca, C3, cb, t/8), m1 = bez(ca, C3, cb, (t+1)/8), o0 = bez(qa, C2, qb, t/8), o1 = bez(qa, C2, qb, (t+1)/8);
          quad(cornerCurb, i0, i1, m1, m0, .75);
          quad(cornerWalk, m0, m1, o1, o0, .74);   // above the straight sidewalks (.71) it overlaps
        }
        // slim dark posts just behind the kerb, about 1.8 m apart
        if(!crosses && posts(n)){
          let last = null;
          for(let t=0;t<=60;t++){
            const m = bez(ca, C3, cb, t/60), q = bez(qa, C2, qb, t/60), px = m[0] + (q[0]-m[0])*.12, pz = m[1] + (q[1]-m[1])*.12;
            if(last && Math.hypot(px-last[0], pz-last[1]) < 1.8) continue;
            last = [px, pz]; if(!onCarriage(px, pz, 0)) postAt.push(last);
          }
        }
      }
      // zebra crosswalk across every walked arm of a signalised junction (between the junction box and the stop line)
      const r = A.r;
      const zc = [nx + A.d[0]*(A.T + 2.9), nz + A.d[1]*(A.T + 2.9)];
      const armLen = roadPaths[A.e.i].len;
      const st = armStyle ? armStyle(A) : null, redOut = JX[n] && /[ob]/.test(JX[n][1]), redIn = JX[n] && /[ib]/.test(JX[n][1]);
      const PQ = (off, dd) => [nx + A.d[0]*dd + A.d[1]*off, nz + A.d[1]*dd - A.d[0]*off];
      const ramp = (d0, d1, both = true) => { for(let o = -A.w + .4, k = 0; o < A.w - .5; o += .55, k++) if(both || k % 2 === 0) quad(both && k % 2 ? zebraAcc : both ? zebraYAcc : zebraAcc, PQ(o, d0), PQ(o + .55, d0), PQ(o + .55, d1), PQ(o, d1), .56); };
      let push = 0;                                            // how far a ramp moves the stop line back
      if(st === 's') ramp(A.T + 8, A.T + 9.6);                  // speed hump on its own
      if((A.walk || st) && armLen > 30 && (st ? !/[ns]/.test(st) : signalled ? seen !== 'n' : A === side) && !D.crossings.some(c => Math.abs(c[0]-zc[0]) < 12 && Math.abs(c[1]-zc[1]) < 12)
         && !zebraAt.some(q => Math.hypot(q[0]-zc[0], q[1]-zc[1]) < (q[2] === n ? 5 : 14)) && !inJunctionCore(zc[0], zc[1], n)){
        zc[2] = n; zebraAt.push(zc);
        const rv = [A.d[1], -A.d[0]], c0 = A.T + .9, c1 = A.T + 4.9;
        for(let o = -A.w + .4; o < A.w - .5; o += 1.1){
          const P = (off, dd) => [nx + A.d[0]*dd + rv[0]*off, nz + A.d[1]*dd + rv[1]*off];
          quad((st ? /[yea]/.test(st) : yellowX(n)) ? zebraYAcc : zebraAcc, P(o, c0), P(o + .55, c0), P(o + .55, c1), P(o, c1), .56);
          if(st === 'a' && o + 1.1 < A.w) quad(zebraAcc, P(o + .55, c0), P(o + 1.1, c0), P(o + 1.1, c1), P(o + .55, c1), .56);
        }
        const far = c1 + (redOut ? 1.25 : .12), nearR = c0 - (redIn ? 1.25 : .12);
        if(st === 'h' || st === 'b'){ ramp(far, far + 1.3); push = far + 1.7 - (A.T + 6.2); }
        if(st === 'h') ramp(nearR - 1.3, nearR);
        if(st === 'e') ramp(c1 + .1, c1 + .9, false);
      }
      // red band(s) across the road next to the crosswalk
      const red = JX[n] ? JX[n][1] : 'n';
      if(A.walk && red !== 'n' && st !== 'n' && st !== 's'){
        let near = null;                                       // distance of this arm's crosswalk from the node
        if(zebraAt.includes(zc)) near = A.T + 2.9;
        else for(const c of D.crossings){ const t = (c[0]-nx)*A.d[0] + (c[1]-nz)*A.d[1], o = Math.abs((c[1]-nz)*A.d[0] - (c[0]-nx)*A.d[1]); if(t > 2 && t < 30 && o < A.w && (near === null || t < near)) near = t; }
        if(near !== null){
          const P = (o, dd) => [nx + A.d[0]*dd + A.d[1]*o, nz + A.d[1]*dd - A.d[0]*o];
          const band = (d0, d1) => quad(redAcc, P(-A.w + .3, d0), P(A.w - .3, d0), P(A.w - .3, d1), P(-A.w + .3, d1), .545);
          if(red !== 'i') band(near + 2.15, near + 3.15);
          if(red !== 'o') band(near - 3.15, near - 2.15);
        }
      }
      // stop line + lane arrows on the inbound side of signalised / major arms
      if(!isMinor(r.k) && !r.br && (signalled || A === side || (!seen && MAJOR.has(r.k)))){   // no stop line where roadview shows neither signal nor crosswalk
        const inbound = r.ow ? !A.e.atA : true;
        if(inbound){
          const rv = [A.d[1], -A.d[0]];                       // right of travel towards the node
          const o0 = r.ow ? -A.w + .3 : .2, o1 = A.w - .4, sd = A.T + 6.2 + push;
          const s0 = [nx + A.d[0]*sd + rv[0]*o0, nz + A.d[1]*sd + rv[1]*o0], s1 = [nx + A.d[0]*sd + rv[0]*o1, nz + A.d[1]*sd + rv[1]*o1];
          const th = .45;
          quad(stopAcc, s0, s1, [s1[0] + A.d[0]*th, s1[1] + A.d[1]*th], [s0[0] + A.d[0]*th, s0[1] + A.d[1]*th], .53);
          const lanes = Math.max(1, r.ow ? r.l : Math.floor(r.l/2));
          for(let li=0; li<lanes; li++){
            const off = o0 + (o1 - o0)*(li + .5)/lanes, ad = A.T + 9 + push;
            const pos = [nx + A.d[0]*ad + rv[0]*off, nz + A.d[1]*ad + rv[1]*off], rot = Math.atan2(A.d[0], A.d[1]);   // arrow tip (plane -z) faces travel, i.e. towards the junction
            (li === 0 && lanes > 1 ? arrowsL : arrows).push([pos[0], pos[1], rot]);
          }
        }
      }
    }
    // fan from the node
    const b0 = pave.pos.length/3; pave.pos.push(nx, .52, nz); pave.nor.push(0,1,0); pave.uv.push(nx/8, nz/8);
    for(const P2 of ring){ pave.pos.push(P2[0], .52, P2[1]); pave.nor.push(0,1,0); pave.uv.push(P2[0]/8, P2[1]/8); }
    // every fan triangle faces up (a skewed arm order can flip some; flipped ones render dark brown under DoubleSide)
    for(let k=0;k<ring.length;k++){
      const P1 = ring[(k+1)%ring.length], P2 = ring[k];
      const cr = (P1[0]-nx)*(P2[1]-nz) - (P1[1]-nz)*(P2[0]-nx);
      if(cr <= 0) pave.idx.push(b0, b0 + 1 + (k+1)%ring.length, b0 + 1 + k); else pave.idx.push(b0, b0 + 1 + k, b0 + 1 + (k+1)%ring.length);
    }
  }
  accMesh(pave, new THREE.MeshStandardMaterial({map:asphaltTex, roughness:.95, side:THREE.DoubleSide}));
  accMesh(cornerWalk, new THREE.MeshStandardMaterial({map:paverTex, roughness:.95, side:THREE.DoubleSide}));
  accMesh(cornerCurb, flat(0xeceae4, {side:THREE.DoubleSide}));
  accMesh(stopAcc, flat(0xf4f4f0, {side:THREE.DoubleSide}));
  accMesh(zebraAcc, flat(0xf4f4f0, {side:THREE.DoubleSide}));
  accMesh(zebraYAcc, flat(0xf0b71c, {side:THREE.DoubleSide}));
  accMesh(redAcc, flat(0xb5443c, {side:THREE.DoubleSide, roughness:.95}));
  if(postAt.length){
    const g = new THREE.CylinderGeometry(.055, .055, .85, 8); g.translate(0, .425, 0);
    const im = new THREE.InstancedMesh(g, flat(0x34383c, {roughness:.6}), postAt.length); im.name = 'posts';
    postAt.forEach(([x, z], i) => { tmp.position.set(x, .7, z); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(1); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); });
    im.castShadow = true; scene.add(im);
  }
  for(const [list, tex] of [[arrows, arrowTex], [arrowsL, arrowLTex]]){
    if(!list.length) continue;
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.3, 5).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({map:tex, transparent:true, depthWrite:false}), list.length);
    list.forEach(([x, z, r], i) => { tmp.position.set(x, .56, z); tmp.rotation.set(0, r, 0); tmp.scale.setScalar(1); tmp.updateMatrix(); m.setMatrixAt(i, tmp.matrix); });
    scene.add(m);
  }
}

/* ================= footpaths, cycleways, park bridges ================= */
const walkPaths = D.walks.map(w => { const pth = mkPath(w.p, 0); if(w.br) pth.rise = clamp(pth.len*.07, 1.8, 5); return pth; });
{
  const accs = {foot:newAcc(), cycle:newAcc(), plaza:newAcc(), deck:newAcc()};
  let clipped = 0;
  D.walks.forEach((w, i) => {
    if(w.x) return;
    const path = walkPaths[i];
    const width = w.w || (w.k === 'pedestrian' ? 6 : w.k === 'cycleway' ? 2.4 : w.k === 'steps' ? 2.4 : w.k === 'path' || w.k === 'track' ? 2 : 2.6);
    const kind = w.br ? 'deck' : w.k === 'cycleway' ? 'cycle' : w.k === 'pedestrian' ? 'plaza' : 'foot';
    if(w.br) ribbon(accs[kind], path, -width/2, width/2, .9, 3);
    else {
      // split the walk into the stretches that are off the carriageway
      const STEP = 1; let start = null;
      for(let s=0; s<=path.len + STEP; s+=STEP){
        const ss = Math.min(s, path.len), p = at(path, ss, 0), off = s <= path.len && !onCarriage(p.x, p.z);
        if(off && start === null) start = ss;
        if((!off || s > path.len) && start !== null){
          const end = off ? path.len : Math.max(start, ss - STEP*.5);
          if(end - start >= 1) ribbon(accs[kind], path, -width/2, width/2, .62, 3, {trim0: start, trim1: path.len - end});
          start = null;
        }
        if(!off && s <= path.len) clipped++;
      }
    }
    if(w.br){
      ribbon(deckSide, path, -width/2, 0, -.5, 4, {wall:1.4});
      ribbon(deckSide, path, width/2, 0, -.5, 4, {wall:1.4});
      ribbon(railAcc, path, -width/2, 0, .9, 2, {wall:1.1});
      ribbon(railAcc, path, width/2, 0, .9, 2, {wall:1.1});
    }
  });
  accs.foot.uv = []; for(let i=0;i<accs.foot.pos.length;i+=3) accs.foot.uv.push(accs.foot.pos[i], accs.foot.pos[i+2]);      // paving in metres, like the squares it crosses
  accMesh(accs.foot, groundMat('slab', 0xe3d8c0, {side:THREE.DoubleSide}));
  accMesh(accs.cycle, flat(0xc7735f, {side:THREE.DoubleSide}));
  accMesh(accs.plaza, new THREE.MeshStandardMaterial({map:paverTex, roughness:.95, side:THREE.DoubleSide}));
  accMesh(accs.deck, flat(0xb88a5a, {side:THREE.DoubleSide}), true);
  accMesh(deckSide, flat(0xd4d0c8, {side:THREE.DoubleSide}), true);
  accMesh(railAcc, railMat);
}

/* ================= crosswalks ================= */
{
  const stripes = [], jxAt = Object.keys(JX).map(n => [D.nodes[n][0], D.nodes[n][1], JX[n][0] === 'y' ? 'y' : 'w', JX[n][3]]);
  for(const [x, z, ang, w] of D.crossings){
    let y = 'w', bd = 32;                                     // takes the colour of the junction it belongs to (the nearest), arm by arm where they differ
    for(const q of jxAt){ const dd = Math.hypot(q[0]-x, q[1]-z); if(dd < bd){ bd = dd; y = q[2];
      if(q[3]){ y = 'w'; const b = Math.atan2(x - q[0], -(z - q[1]))*180/Math.PI; let e0 = 30; for(const k in q[3]){ const e = Math.abs(((b - k + 540) % 360) - 180); if(e < e0){ e0 = e; y = q[3][k]; } } } } }
    const n = Math.max(2, Math.floor(w/1.1)), ax = -Math.sin(ang), az = Math.cos(ang), dx = Math.cos(ang), dz = Math.sin(ang), g = w/n;
    for(let k=0;k<n;k++){ const o = -w/2 + (k+.5)*g; stripes.push([x + ax*o, z + az*o, ang, /[yea]/.test(y), 1]);
      if(y === 'a' && k < n-1) stripes.push([x + ax*(o + g/2), z + az*(o + g/2), ang, false, 1]);
      if(y === 'h' || y === 'b') for(const e of [2.8, -2.8]) for(const f of [0, 1]) stripes.push([x + ax*(o + f*g/2) + dx*e, z + az*(o + f*g/2) + dz*e, ang, f === 0, .33]); }
  }
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(4, .02, .5), flat(0xffffff), stripes.length);
  const cw = new THREE.Color(0xf4f4f0), cy = new THREE.Color(0xf0b71c);
  stripes.forEach(([x,z,a,y,l], i) => { im.setColorAt(i, y ? cy : cw); tmp.position.set(x, .555, z); tmp.rotation.set(0,-a,0); tmp.scale.set(l,1,1); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); });
  im.receiveShadow = true; scene.add(im);
}

/* ================= building materials ================= */
// facade textures are drawn on a 256-unit board of 8 x 8 cells, at 4x resolution (2x on phones).
// The wall shows them bottom-up: a larger y on the board is higher up the building.
const FACE_K = innerWidth < 640 ? 2 : 4;
const faceTex = draw => canvasTex(256*FACE_K, 256*FACE_K, g => { g.scale(FACE_K, FACE_K); draw(g); });
// one window: frame, sashes, glass darker towards the top, now and then a curtain or a half-drawn blind
const drawWin = (g, x, y, w, h, tint, sash=2) => {
  g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x - .8, y - .8, w + 1.6, h + 1.6);
  g.fillStyle = '#d9dcde'; g.fillRect(x, y, w, h);
  const pw = (w - .7*(sash + 1))/sash;
  for(let k=0;k<sash;k++){
    const px = x + .7 + k*(pw + .7), py = y + .7, ph = h - 1.4;
    g.fillStyle = tint; g.fillRect(px, py, pw, ph);
    const gr = g.createLinearGradient(0, py, 0, py + ph); gr.addColorStop(0, 'rgba(20,32,44,.28)'); gr.addColorStop(.55, 'rgba(16,26,38,.5)'); gr.addColorStop(1, 'rgba(8,14,22,.72)');
    g.fillStyle = gr; g.fillRect(px, py, pw, ph);
    const r = Math.random();
    if(r < .24){ g.fillStyle = 'rgba(236,232,222,.5)'; g.fillRect(px, py, pw*.32, ph); if(r < .12) g.fillRect(px + pw*.7, py, pw*.3, ph); }
    else if(r < .36){ g.fillStyle = 'rgba(226,226,220,.55)'; g.fillRect(px, py + ph*.5, pw, ph*.5); }
    else if(r < .5){ g.fillStyle = 'rgba(225,238,248,.16)'; g.beginPath(); g.moveTo(px, py); g.lineTo(px + pw*.55, py); g.lineTo(px + pw, py + ph); g.lineTo(px + pw*.45, py + ph); g.fill(); }
  }
};
// weathering: faint streaks and blotches, so a plain wall is not one flat colour
const grime = (g, a = .035) => { for(let i=0;i<70;i++){ g.fillStyle = `rgba(${Math.random()<.6 ? '30,26,20' : '255,255,255'},${Math.random()*a})`; g.fillRect(Math.random()*256, Math.random()*256, rnd(1, 7), rnd(8, 70)); } };
function facadeTex(kind){
  return faceTex((g) => {
    if(kind === 'glass'){
      g.fillStyle = '#c9d6e1'; g.fillRect(0,0,256,256);
      for(let i=0;i<8;i++) for(let j=0;j<8;j++){
        const s = .84 + Math.random()*.16, x = i*32, y = j*32;
        g.fillStyle = `rgb(${150*s|0},${166*s|0},${182*s|0})`; g.fillRect(x+1, y+3, 30, 7);                    // spandrel panel over the slab
        const gr = g.createLinearGradient(0, y+10, 0, y+31); gr.addColorStop(0, `rgb(${186*s|0},${207*s|0},${226*s|0})`); gr.addColorStop(1, `rgb(${146*s|0},${172*s|0},${198*s|0})`);
        g.fillStyle = gr; g.fillRect(x+1, y+10.6, 30, 20.4);
        const r = Math.random(); if(r < .22){ g.fillStyle = 'rgba(240,242,240,.34)'; g.fillRect(x+1, y + 31 - 20*(r*4), 30, 20*(r*4)); }   // blinds
      }
      g.fillStyle = '#8796a3'; for(let j=0;j<8;j++) g.fillRect(0, j*32, 256, 3);
      g.fillStyle = 'rgba(96,110,124,.8)'; for(let i=0;i<8;i++) g.fillRect(i*32 - .6, 0, 1.4, 256); for(let j=0;j<8;j++) g.fillRect(0, j*32+10, 256, .8);
    } else {
      g.fillStyle = '#f3f0ea'; g.fillRect(0,0,256,256); grime(g);
      g.fillStyle = 'rgba(90,80,66,.16)'; for(let i=0;i<8;i++) g.fillRect(i*32, 0, .5, 256); for(let j=0;j<8;j++) g.fillRect(0, j*32 + 4, 256, .5);
      for(let i=0;i<8;i++) for(let j=0;j<8;j++) drawWin(g, i*32+5, j*32+9, 22, 15, '#9db0bf', 3);
      g.fillStyle = '#dcd6cb'; for(let j=0;j<8;j++) g.fillRect(0, j*32+26, 256, 3);
    }
  });
}
function litTex(p, win){
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#000'; g.fillRect(0,0,256,256);
    for(let i=0;i<8;i++) for(let j=0;j<8;j++) if(Math.random() < p){
      const w = win ? win[i] : [3, 29]; if(!w) continue;
      g.fillStyle = Math.random() < .7 ? '#ffd9a0' : '#e6f0ff'; g.fillRect(i*32+w[0], j*32+(win ? 7 : 5), w[1]-w[0], win ? 17 : 22);
    }
  }, false);
}
const emissives = [];
function wallMat(tex, lit, color, cellW, floorH, o={}){
  const map = tex.clone(); map.needsUpdate = true; map.repeat.set(1/(8*cellW), 1/(8*floorH));
  const em = lit.clone(); em.needsUpdate = true; em.repeat.copy(map.repeat);
  const m = new THREE.MeshStandardMaterial(Object.assign({map, color, emissive:0xffffff, emissiveMap:em, emissiveIntensity:0, roughness:.45, metalness:.1}, o));
  m.userData.cw = cellW; m.userData.fh = floorH;
  if(!(o.metalness > .2)){ m.bumpMap = map; m.bumpScale = .06; m.roughnessMap = map; m.roughness = 1; m.envMap = envTex; m.envMapIntensity = .32; }   // windows sit back in the wall and shine, masonry stays dull
  emissives.push(m); return m;
}
// bays along one wall: a whole number of cells, counted from the end with the smaller x (then z); shared with detail.js
const wallCells = (L, cw) => { const n = Math.max(1, Math.round(L/cw)); return [n, n <= 2 ? 0 : 1]; };
const glassT = facadeTex('glass'), aptT = facadeTex('apt');
const APT_WIN = [null, [3,29], [9,22], [3,29], [3,29], [10,23], [3,29], [9,22]], APT_WY = [7, 24];
const litOffice = litTex(.7), litHome = litTex(.5), litApt = litTex(.5, APT_WIN);
const MAT = {
  office: wallMat(glassT, litOffice, 0xa9b8c6, 1.6, 4.0, {roughness:.18, metalness:.45, envMap:envTex, envMapIntensity:.7}),
  hotel:  wallMat(glassT, litHome,   0xc3c9cf, 1.8, 3.6, {roughness:.3, metalness:.25, envMap:envTex, envMapIntensity:.5}),
  apt:    wallMat(aptStyleTex('#f3f0ea', '#8d8f92', '#8aa0b2'), litApt, 0xffffff, 3.0, 2.9, {roughness:.8}),
  low:    wallMat(aptT,   litOffice, 0xe9e4da, 3.0, 3.8, {roughness:.8}),
};
{ const W = [5, 27], all = Array(8).fill(W), glass = (col, o) => Object.assign({glass: 1, col}, o);
  MAT.apt.userData.rel = {win: APT_WIN, wy: APT_WY, base:'#f3f0ea', acc:'#8d8f92'}; MAT.low.userData.rel = {win: all, wy: [9, 24], base:'#f3f0ea'};
  MAT.office.userData.rel = glass(0xb9c2ca, {}); MAT.hotel.userData.rel = glass(0xc6ccd2, {}); }
// roof slab: screed bays with sealed joints, puddle stains
const roofMat = flat(0xffffff, {map: (() => { const t = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#c6c8c9'; g.fillRect(0, 0, w, h);
  for(let i=0;i<4;i++) for(let j=0;j<4;j++){ const l = 196 + Math.random()*7|0; g.fillStyle = `rgb(${l},${l+2},${l+2})`; g.fillRect(i*128, j*128, 128, 128); }
  for(let i=0;i<26;i++){ const x = Math.random()*w, y = Math.random()*h, r = rnd(14, 60), q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(92,92,86,.05)'); q.addColorStop(.8, 'rgba(92,92,86,.035)'); q.addColorStop(1, 'rgba(92,92,86,0)'); g.fillStyle = q; g.fillRect(x-r, y-r, 2*r, 2*r); }
  g.fillStyle = 'rgba(70,72,74,.55)'; for(let i=0;i<4;i++){ g.fillRect(i*128, 0, 2, h); g.fillRect(0, i*128, w, 2); }
  for(let i=0;i<3000;i++){ g.fillStyle = `rgba(${Math.random()<.5?'0,0,0':'255,255,255'},.05)`; g.fillRect(Math.random()*w, Math.random()*h, 2, 2); }
}); t.repeat.set(1/16, 1/16); return t; })()});
// apartment facades by complex brand (complex name from OSM landuse=residential). Typical Songdo schemes:
// base wall, vertical accent (corner / core band), window glass tint
const APT_STYLE = [
  [/더샵/,            '#eef0f2', '#5d6770', '#7f9fb8'],
  [/힐스테이트/,      '#f1ece3', '#9a8066', '#8aa3b5'],
  [/푸르지오/,        '#eff1ee', '#6f8a7c', '#87a6a8'],
  [/자이/,            '#e9eaec', '#3e444b', '#8fa4b6'],
  [/e편한세상/,       '#f2f3f4', '#2f3e55', '#8ea7bd'],
  [/캐슬/,            '#efe6d6', '#8a6a4c', '#93a7b2'],
  [/SK뷰|SK/,         '#f2f2f0', '#7a7f86', '#8ea6ba'],
  [/호반|베르디움|써밋/, '#f0f2f5', '#2e5c8a', '#8daac2'],
  [/아이파크/,        '#eeeeea', '#8c8f93', '#93aabb'],
  [/풍림|아이원/,     '#efe7da', '#a08870', '#90a6b4'],
  [/웰카운티/,        '#f3f1ea', '#c98f5a', '#9ab0bd'],
  [/해모로/,          '#f0e9dc', '#7c6a58', '#91a7b4'],
  [/어울림/,          '#f1f2ee', '#5f8f6a', '#8fa9b5'],
  [/리벨루스|디에트르|한라|아트윈|이안|더프라우|캠퍼스타운|럭스/, '#ecebe8', '#6b6f75', '#8aa2b6'],
];
function aptStyleTex(base, acc, win){ return faceTex((g) => {
  g.fillStyle = base; g.fillRect(0, 0, 256, 256); grime(g);
  g.fillStyle = acc; g.fillRect(0, 0, 32, 256);                                                    // blank accent bay (stair core / recess)
  g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(4, 0, 2, 256); g.fillStyle = 'rgba(0,0,0,.12)'; for(let j=0;j<16;j++) g.fillRect(0, j*16, 32, .7);
  APT_WIN.forEach((w, i) => { if(w) for(let j=0;j<8;j++){
    drawWin(g, i*32 + w[0], j*32 + APT_WY[0], w[1] - w[0], APT_WY[1] - APT_WY[0], win, w[1] - w[0] > 18 ? 3 : 2);
    if(w[1] - w[0] < 18){ g.fillStyle = 'rgba(70,76,82,.55)'; for(let q=0;q<5;q++) g.fillRect(i*32 + w[1] + 1.6, j*32 + 9 + q*2.4, 4.6, 1.3); }      // louvre of the outdoor-unit room
  } });
  g.fillStyle = 'rgba(0,0,0,.1)'; for(let j=0;j<8;j++) g.fillRect(32, j*32+26, 224, 1);             // slab joints
}); }
const aptKeyOf = (() => {
  const named = resList.filter(a => a.n);
  return (bb) => {
    const cx = (bb[0]+bb[2])/2, cz = (bb[1]+bb[3])/2;
    const a = named.find(a => { const b = a.b || (a.b = bbox(a.p)); return cx >= b[0] && cx <= b[2] && cz >= b[1] && cz <= b[3] && pip(cx, cz, a.p); });
    const i = a ? APT_STYLE.findIndex(s => s[0].test(a.n)) : -1;
    if(i < 0) return 'apt';
    const k = 'apt' + i;
    if(!MAT[k]){ const [, b, c0, w] = APT_STYLE[i], c = '#' + new THREE.Color(c0).lerp(new THREE.Color(b), .3).getHexString(); MAT[k] = wallMat(aptStyleTex(b, c, w), litApt, 0xffffff, 3.0, 2.9, {roughness:1}); MAT[k].userData.rel = {win: APT_WIN, wy: APT_WY, base: b, acc: c}; }
    return k;
  };
})();

/* ================= buildings (merged) ================= */
const bBuckets = {office:new Bucket(), hotel:new Bucket(), apt:new Bucket(), low:new Bucket(), roof:new Bucket()};
const bIndexList = [];
const roofUnits = [], fronts = [];
const isHQ = id => HQ_TOWERS.includes(id) || id === HQ_PODIUM;
const isPavilion = b => /정$/.test(b.n || '') && b.h <= 8;
// 경원재 앰배서더 인천 (hanok hotel) and the Songdo Hanok Village buildings (OSM ids)
const HANOK_IDS = new Set([1035501462,1035501463,1035501464,1035501467,1035501468,1035501469,1035501470,1035501471,1035501473,1035501474,1035501475,1035501476,1035502594,1035502595]);
const isHanok = b => HANOK_IDS.has(b.id);
// landmarks modelled by hand (satellite + photos): Tri-bowl, National Museum of World Writing, G-Tower
const TRIBOWL = 313555557, MUSEUM = 1035289826, GTOWER = 314752454, GWING = [314752455, 314752456, 448332290];
const PTOWER = 312895052, PRND = [314908148, 314908151, 523772218];   // 포스코타워-송도 (POSCO International), POSCO Global R&D Center campus
const isLandmark = b => b.id === TRIBOWL || b.id === MUSEUM || b.id === GTOWER || b.id === PTOWER || PRND.includes(b.id);

/* per-building facades read off Kakao roadview (2025-08 / 2026-08 shots), around the HQ.
   style: texture drawn as 8x8 cells (cellW m wide, floorH m tall each); base: [height m, style] for a different
   ground-floor band; h: wall height where the roadview disagrees with the estimate; gable: pitched metal roof (m) */
const FSTYLE = {
  // 송도센트럴파크호텔: bronze mirror glass, gold horizontal bands, gold metal fins
  bronze: [faceTex((g) => {
    g.fillStyle = '#5b4632'; g.fillRect(0, 0, 256, 256);
    for(let i=0;i<8;i++) for(let j=0;j<8;j++){ const s = .85 + Math.random()*.3; g.fillStyle = `rgb(${120*s|0},${92*s|0},${64*s|0})`; g.fillRect(i*32+1, j*32+1, 30, 30); }
    g.fillStyle = '#c9a75a'; for(let j=0;j<8;j+=3) g.fillRect(0, j*32, 256, 7);
    g.fillStyle = 'rgba(40,30,20,.6)'; for(let i=0;i<8;i++) g.fillRect(i*32, 0, 2, 256);
  }), 1.6, 3.6, 0xffffff, {roughness:.12, metalness:.6, envMap:envTex, envMapIntensity:1.0}],
  // light granite base with deep openings (hotel / tower podiums)
  granite: [faceTex((g) => {
    g.fillStyle = '#d6d3cc'; g.fillRect(0, 0, 256, 256);
    for(let i=0;i<8;i+=2) for(let j=0;j<8;j+=4){ g.fillStyle = '#2b3440'; g.fillRect(i*32+12, j*32+20, 48, 100); }
    g.fillStyle = 'rgba(0,0,0,.08)'; for(let j=0;j<8;j++) g.fillRect(0, j*32, 256, 2);
  }), 2.0, 2.0, 0xffffff, {roughness:.8}],
  // 송도아트포레푸르지오시티: cream stone, punched windows, arched openings at the base
  cream: [faceTex((g) => {
    g.fillStyle = '#ead8b8'; g.fillRect(0, 0, 256, 256);
    for(let i=0;i<8;i++) for(let j=0;j<8;j++){ g.fillStyle = '#6f7f8c'; g.fillRect(i*32+9, j*32+6, 14, 20); g.fillStyle = '#f3e6cc'; g.fillRect(i*32+7, j*32+26, 18, 3); }
  }), 2.4, 3.0, 0xffffff, {roughness:.85}],
  creamArch: [faceTex((g) => {
    g.fillStyle = '#e8dcc6'; g.fillRect(0, 0, 256, 256);
    for(let i=0;i<8;i+=2){ g.fillStyle = '#4c5966'; g.fillRect(i*32+14, 40, 36, 216); g.beginPath(); g.arc(i*32+32, 40, 18, Math.PI, 0); g.fill(); }
  }), 1.5, 1.2, 0xffffff, {roughness:.85}],
  // 아트윈 푸르지오: charcoal stone lower floors, light grey upper body with small punched windows
  charcoal: [faceTex((g) => {
    g.fillStyle = '#4a4f57'; g.fillRect(0, 0, 256, 256);
    for(let i=0;i<8;i++) for(let j=0;j<8;j++){ g.fillStyle = '#9aa7b3'; g.fillRect(i*32+8, j*32+8, 16, 16); }
    g.fillStyle = 'rgba(255,255,255,.06)'; for(let j=0;j<8;j++) g.fillRect(0, j*32+28, 256, 2);
  }), 2.6, 3.0, 0xffffff, {roughness:.75}],
  lightgrey: [faceTex((g) => {
    g.fillStyle = '#e3e4e2'; g.fillRect(0, 0, 256, 256);
    for(let i=0;i<8;i++) for(let j=0;j<8;j++){ g.fillStyle = '#93a3b0'; g.fillRect(i*32+6, j*32+7, 20, 17); }
    g.fillStyle = '#c4c7c9'; g.fillRect(0, 0, 4, 256); g.fillRect(128, 0, 4, 256);
  }), 2.6, 2.9, 0xffffff, {roughness:.8}],
  // 홀리데이인: champagne stone with tight vertical fins and slot windows; blue glass podium
  champagne: [faceTex((g) => {
    g.fillStyle = '#cfc3ab'; g.fillRect(0, 0, 256, 256);
    for(let i=0;i<16;i++) for(let j=0;j<8;j++){ g.fillStyle = '#56616d'; g.fillRect(i*16+5, j*32+5, 7, 24); }
    g.fillStyle = '#e1d7c3'; for(let i=0;i<16;i++) g.fillRect(i*16, 0, 3, 256);
  }), 1.6, 3.2, 0xffffff, {roughness:.7}],
  blueglass: [faceTex((g) => {
    g.fillStyle = '#3d6f9e'; g.fillRect(0, 0, 256, 256);
    for(let i=0;i<8;i++) for(let j=0;j<8;j++){ const s = .85 + Math.random()*.3; g.fillStyle = `rgb(${80*s|0},${135*s|0},${185*s|0})`; g.fillRect(i*32+2, j*32+2, 28, 28); }
    g.fillStyle = 'rgba(220,230,240,.55)'; for(let i=0;i<8;i++) g.fillRect(i*32, 0, 2, 256); for(let j=0;j<8;j++) g.fillRect(0, j*32, 256, 3);
  }), 1.5, 4.0, 0xffffff, {roughness:.1, metalness:.5, envMap:envTex, envMapIntensity:1.0}],
  // 포스코건설 마케팅센터: cream panel box, almost blind
  panel: [faceTex((g) => {
    g.fillStyle = '#e6dccb'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(120,100,80,.25)'; g.lineWidth = 2; for(let i=0;i<8;i++) for(let j=0;j<8;j++) g.strokeRect(i*32, j*32, 32, 32);
    g.fillStyle = '#3a4550'; g.fillRect(96, 200, 64, 56);
  }), 2.0, 2.5, 0xffffff, {roughness:.8}],
  // 인천도시역사관: black skin with a white zig-zag lattice
  zigzag: [faceTex((g) => {
    g.fillStyle = '#23262b'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#eceff1'; g.lineWidth = 6;
    for(let i=0;i<8;i++){ g.beginPath(); for(let j=0;j<=8;j++) g.lineTo(i*32 + (j%2 ? 26 : 6), j*32); g.stroke(); }
  }), 1.2, 3.0, 0xffffff, {roughness:.6}],
  // European-style shop street at 아트윈/아트포레 (brick and stucco gables, big shop windows)
  euro: [faceTex((g) => {
    const cols = ['#9a5a43', '#d9bf8c', '#8e6b55', '#e2cfa6'];
    for(let i=0;i<4;i++){ g.fillStyle = cols[i]; g.fillRect(i*64, 0, 64, 256); }
    for(let i=0;i<4;i++) for(let j=0;j<8;j++){ g.fillStyle = j%4===3 ? '#3e4a52' : '#5d6b76'; g.fillRect(i*64+10, j*32+6, 44, j%4===3 ? 24 : 18); }
  }), 2.0, 2.0, 0xffffff, {roughness:.85}],
  // Costco: grey ribbed metal, red stripe, orange lower panels
  costco: [faceTex((g) => {
    g.fillStyle = '#c9cdd0'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(0,0,0,.08)'; for(let i=0;i<256;i+=6) g.fillRect(i, 0, 2, 256);
    g.fillStyle = '#d3343b'; g.fillRect(0, 70, 256, 8);
    g.fillStyle = '#c9542a'; g.fillRect(0, 150, 256, 106);
  }), 4.0, 2.0, 0xffffff, {roughness:.6, metalness:.2}],
};
// 국제업무지구 (roadview 2025-08 / 2026-08)
// 더샵 송도아크베이: blue glass behind a white slab edge / balcony band on every floor
FSTYLE.blueBand = [faceTex((g) => {
  g.fillStyle = '#4f7fae'; g.fillRect(0, 0, 256, 256);
  for(let i=0;i<8;i++) for(let j=0;j<8;j++){ const s = .85 + Math.random()*.3; g.fillStyle = `rgb(${88*s|0},${138*s|0},${186*s|0})`; g.fillRect(i*32+1, j*32+9, 30, 23); }
  g.fillStyle = '#eef1f3'; for(let j=0;j<8;j++) g.fillRect(0, j*32, 256, 8);
}), 1.6, 3.0, 0xffffff, {roughness:.15, metalness:.4, envMap:envTex, envMapIntensity:.9}];
// 힐스테이트 송도 더스카이: blue glass with white vertical fins
FSTYLE.blueFin = [faceTex((g) => {
  g.fillStyle = '#4a79a8'; g.fillRect(0, 0, 256, 256);
  for(let i=0;i<8;i++) for(let j=0;j<8;j++){ const s = .85 + Math.random()*.3; g.fillStyle = `rgb(${86*s|0},${136*s|0},${185*s|0})`; g.fillRect(i*32+7, j*32+2, 25, 29); }
  g.fillStyle = '#eef0f2'; for(let i=0;i<8;i++) g.fillRect(i*32, 0, 7, 256);
}), 1.5, 3.0, 0xffffff, {roughness:.15, metalness:.4, envMap:envTex, envMapIntensity:.9}];
// office curtain walls (송도 센트로드, IBS타워, 씨워크인테라스): deep blue glass, fine silver grid
FSTYLE.curtain = [faceTex((g) => {
  g.fillStyle = '#2f5d8c'; g.fillRect(0, 0, 256, 256);
  for(let i=0;i<16;i++) for(let j=0;j<8;j++){ const s = .85 + Math.random()*.3; g.fillStyle = `rgb(${58*s|0},${108*s|0},${158*s|0})`; g.fillRect(i*16+1, j*32+2, 14, 29); }
  g.fillStyle = 'rgba(215,225,235,.6)'; for(let j=0;j<8;j++) g.fillRect(0, j*32, 256, 2);
}), 1.5, 4.0, 0xffffff, {roughness:.08, metalness:.55, envMap:envTex, envMapIntensity:1.1}];
// 송도 더샵 센트럴파크 1차 (roadview 2025-08): blue glass, every floor a white balcony slab that bows out in shallow
// scallops, offset floor to floor, so the tower reads as fish scales
FSTYLE.scaleGlass = [faceTex((g) => {
  g.fillStyle = '#4e7fb0'; g.fillRect(0, 0, 256, 256);
  for(let i=0;i<8;i++) for(let j=0;j<8;j++){ const s = .85 + Math.random()*.3; g.fillStyle = `rgb(${84*s|0},${134*s|0},${184*s|0})`; g.fillRect(i*32+2, j*32+6, 28, 24); }
  g.strokeStyle = '#eef2f5'; g.lineWidth = 5;
  for(let j=0;j<8;j++){ const off = (j%2) * 32; for(let i=-1;i<5;i++){ const x0 = i*64 + off; g.beginPath(); g.moveTo(x0, j*32+3); g.quadraticCurveTo(x0+32, j*32+17, x0+64, j*32+3); g.stroke(); } }
}), 1.4, 3.0, 0xffffff, {roughness:.12, metalness:.45, envMap:envTex, envMapIntensity:1.0}];
// 송도 더샵 센트럴파크 2차 오피스텔동: glass behind a champagne-beige frame of piers and floor bands
FSTYLE.beigeFrame = [faceTex((g) => {
  g.fillStyle = '#cdbb98'; g.fillRect(0, 0, 256, 256);
  for(let i=0;i<8;i++) for(let j=0;j<8;j++){ const s = .85 + Math.random()*.3; g.fillStyle = `rgb(${70*s|0},${110*s|0},${150*s|0})`; g.fillRect(i*32+6, j*32+5, 20, 25); }
}), 1.5, 3.0, 0xffffff, {roughness:.3, metalness:.25, envMap:envTex, envMapIntensity:.6}];
const FACADE = {
  // 송도 더샵 센트럴파크 1차·2차, facing Central Park: scale-glass trio; 2차 twin glass towers flare and turn as they rise;
  // glass shopping podiums with roof gardens
  314997447: {s:'scaleGlass', base:[12, 'blueglass']}, 314997449: {s:'scaleGlass', base:[12, 'blueglass']}, 314997451: {s:'scaleGlass', base:[12, 'blueglass']},
  314950390: {s:'curtain', warp:{flare:.14, twist:.16}}, 314950389: {s:'curtain', warp:{flare:.12, twist:-.14}},
  314950392: {s:'beigeFrame', base:[12, 'blueglass']},
  313031065: {s:'blueglass', garden:true}, 314950391: {s:'blueglass', garden:true}, 314950393: {s:'blueglass', garden:true},
  314997454: {s:'blueglass', garden:true}, 314997459: {s:'blueglass', garden:true}, 314997457: {s:'blueglass', garden:true},
  1532647883: {s:'blueBand', base:[10, 'granite']}, 1532647884: {s:'blueBand', base:[10, 'granite']},
  1532647885: {s:'blueBand', base:[10, 'granite']}, 1532647886: {s:'blueBand', base:[10, 'granite']},
  1532655533: {s:'blueFin', base:[12, 'granite']}, 1532655534: {s:'blueFin', base:[12, 'granite']}, 1532655535: {s:'blueFin', base:[12, 'granite']},
  1532655536: {s:'blueFin', base:[12, 'granite']}, 1532655537: {s:'blueFin', base:[12, 'granite']}, 1532655538: {s:'blueFin', base:[12, 'granite']},
  899948054: {s:'curtain'}, 370242078: {s:'curtain'}, 370242082: {s:'curtain'}, 370242084: {s:'curtain'},
  1152443630: {s:'curtain'}, 1532328047: {s:'blueFin'},
  1532323327: {s:'lightgrey', base:[14, 'blueglass']}, 15323233271: {s:'lightgrey', base:[14, 'blueglass']},
  314997470: {s:'bronze', base:[9, 'granite']}, 372728687: {s:'bronze', base:[9, 'granite']},
  372728688: {s:'bronze', base:[9, 'granite']}, 384163837: {s:'bronze', base:[9, 'granite']},
  989805724: {s:'cream', base:[9, 'creamArch']},
  315174631: {s:'lightgrey', base:[36, 'charcoal']}, 315174632: {s:'lightgrey', base:[36, 'charcoal']},
  1039248301: {s:'charcoal'},
  1039248302: {s:'champagne', base:[13, 'blueglass']},
  1103598046: {s:'blueglass'},
  1103598050: {s:'panel'},
  1035508064: {s:'zigzag', h:24},
  989805727: {s:'euro', h:11, gable:5}, 1037312155: {s:'euro', h:11, gable:5}, 1037312156: {s:'euro', h:11, gable:5},
  320229389: {s:'costco'},
};
const FS_REL = {cream:{win:Array(8).fill([9,23]), wy:[6,26], base:'#ead8b8'}, charcoal:{win:Array(8).fill([8,24]), wy:[8,24], base:'#4a4f57'}, lightgrey:{win:Array(8).fill([6,26]), wy:[7,24], base:'#e3e4e2'},
  beigeFrame:{win:Array(8).fill([6,26]), wy:[5,30], base:'#cdbb98'}, curtain:{glass:1, col:0xb8c4cf, half:1}, blueglass:{glass:1, col:0xb4c2ce}, bronze:{glass:1, col:0xb08c48}, blueFin:{glass:1, col:0xeef0f2, d:.32, w:.3},
  blueBand:{glass:1, col:0xdfe5ea, slab:.55, sh:.62}, champagne:{glass:1, col:0xe1d7c3, half:1, d:.22, w:.16}};
const fsMat = k => MAT['fs_' + k] || (MAT['fs_' + k] = (() => { const [t, w, fh, col, o] = FSTYLE[k], m = wallMat(t, litOffice, col, w, fh, o); m.userData.rel = FS_REL[k]; return m; })());
const reliefs = [];      // [building, y0, y1, material key]: walls that get real depth close to the camera (detail.js)
const gableRoofs = [], gardenRoofs = [];
D.buildings.forEach((b, bi) => {
  const bb = bbox(b.p);
  bIndexList.push({p:b.p, ho:b.ho, b:bb});
  if(isHQ(b.id) || isPavilion(b) || isHanok(b) || isLandmark(b)) return;
  const k = b.k;
  let key = (k === 'apartments' || k === 'residential' || k === 'dormitory' || k === 'house') ? 'apt'
    : k === 'hotel' ? 'hotel' : (b.h >= 25 || k === 'office' || k === 'commercial') ? 'office' : 'low';
  if(key === 'apt' && b.h > 15){ key = aptKeyOf(bb); bBuckets[key] ||= new Bucket(); }
  const fc = FACADE[b.id];
  // facade colour measured on Kakao roadview (b.c, hex); divided by the bucket material colour so the wall ends up that colour
  const tintFor = k => {
    if(fc || !b.c || !MAT[k]) return null;
    const v = parseInt(b.c, 16), mc = MAT[k].color, lin = x => Math.pow(x/255, 2.2);   // hex is sRGB, shading is linear
    return [lin((v>>16)&255)/Math.max(mc.r, .2), lin((v>>8)&255)/Math.max(mc.g, .2), lin(v&255)/Math.max(mc.b, .2)];
  };
  if(fc){
    if(fc.h) b.h = fc.h;
    key = 'fs_' + fc.s; fsMat(fc.s); bBuckets[key] ||= new Bucket();
    if(fc.gable) gableRoofs.push([b.p, b.h, fc.gable]);
    if(fc.garden) gardenRoofs.push([b.p, b.h]);
  }
  // one extruded slab from y0 to y1 (sides into bucket k; top cap into the roof bucket when cap)
  // warp (landmark towers): plan scales by 1+flare and turns by twist radians from y0 to y1, about the footprint centre
  const slab = (y0, y1, k, cap, warp) => {
    let geo;
    const H = Math.max(1, y1 - y0);
    try { geo = new THREE.ExtrudeGeometry(shapeOf(b.p, b.ho), {depth: H, bevelEnabled:false, steps: warp ? 16 : 1}); } catch(e){ return false; }
    const wc = warp && [(bb[0]+bb[2])/2, (bb[1]+bb[3])/2];
    const xf = warp ? (x,y,z,nx,ny,nz,P,N) => {
      const t = z / H, s = 1 + warp.flare*t, a = warp.twist*t, c = Math.cos(a), si = Math.sin(a);
      const dx = (x - wc[0])*s, dz = (-y - wc[1])*s;
      P.push(wc[0] + dx*c - dz*si, z + y0, wc[1] + dx*si + dz*c);
      N.push(nx*c + ny*si, nz, nx*si - ny*c);
    } : (x,y,z,nx,ny,nz,P,N) => { P.push(x, z + y0, -y); N.push(nx, nz, -ny); };
    const part = (grp) => {
      const g = new THREE.BufferGeometry();
      for(const a of ['position','normal','uv']){
        const src = geo.attributes[a];
        g.setAttribute(a, new THREE.BufferAttribute(src.array.slice(grp.start*src.itemSize, (grp.start+grp.count)*src.itemSize), src.itemSize));
      }
      return g;
    };
    { // u runs in whole bays along each wall (six vertices per wall and step), so no window is cut by a corner
      const Q = geo.attributes.position, U = geo.attributes.uv, sg = geo.groups.find(g => g.materialIndex === 1), cw = MAT[k].userData.cw;
      if(sg) for(let i=sg.start; i<sg.start + sg.count; i+=6){
        let a = i, c = i;
        for(let q=i;q<i+6;q++){ const x = Q.getX(q), z = -Q.getY(q); if(x < Q.getX(a) - 1e-4 || (Math.abs(x - Q.getX(a)) <= 1e-4 && z < -Q.getY(a) - 1e-4)) a = q; if(x > Q.getX(c) + 1e-4 || (Math.abs(x - Q.getX(c)) <= 1e-4 && z > -Q.getY(c) + 1e-4)) c = q; }
        const L = Math.hypot(Q.getX(c) - Q.getX(a), Q.getY(c) - Q.getY(a)); if(L < .01) continue;
        const [n, k0] = wallCells(L, cw), ax = Q.getX(a), ay = Q.getY(a), at0 = [];
        for(let q=i;q<i+6;q++) at0.push(Math.hypot(Q.getX(q) - ax, Q.getY(q) - ay)/L);
        for(let q=i;q<i+6;q++) U.setX(q, (k0 + at0[q-i]*n)*cw);
      }
    }
    const caps = geo.groups.find(g => g.materialIndex === 0), sides = geo.groups.find(g => g.materialIndex === 1);
    if(caps && cap) bBuckets.roof.add(part(caps), xf, bi);
    if(sides) bBuckets[k].add(part(sides), xf, bi, tintFor(k));
    if(!warp) reliefs.push([b, y0, y1, k]);
    geo.dispose(); return true;
  };
  const mh = b.mh || 0;
  if(fc && fc.base && fc.base[0] > mh && fc.base[0] < b.h - 2){
    const bk = 'fs_' + fc.base[1]; fsMat(fc.base[1]); bBuckets[bk] ||= new Bucket();
    if(!slab(mh, fc.base[0], bk, false)) return;
    slab(fc.base[0], b.h, key, true, fc.warp);
  } else if(!slab(mh, b.h, key, true, fc && fc.warp)) return;
  if(!(fc && (fc.warp || fc.garden || fc.gable))) roofUnits.push(b);
});
// pitched metal roofs on the gabled shop rows: footprint ring pulled 45% toward the centroid, raised by the gable height
{
  const acc = newAcc();
  for(const [p, h, gh] of gableRoofs){
    const n = p.length, c = p.reduce((s, q) => [s[0]+q[0]/n, s[1]+q[1]/n], [0, 0]);
    for(let i=0;i<n;i++){
      const a = p[i], q = p[(i+1)%n], ai = [c[0]+(a[0]-c[0])*.55, c[1]+(a[1]-c[1])*.55], qi = [c[0]+(q[0]-c[0])*.55, c[1]+(q[1]-c[1])*.55];
      const V = [[a[0], h, a[1]], [q[0], h, q[1]], [qi[0], h+gh, qi[1]], [ai[0], h+gh, ai[1]]];
      const u = [V[1][0]-V[0][0], V[1][1]-V[0][1], V[1][2]-V[0][2]], v = [V[3][0]-V[0][0], V[3][1]-V[0][1], V[3][2]-V[0][2]];
      let N = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
      if(N[1] < 0) N = N.map(x => -x);
      const L = Math.hypot(...N) || 1, b0 = acc.pos.length/3;
      for(const P of V){ acc.pos.push(...P); acc.nor.push(N[0]/L, N[1]/L, N[2]/L); acc.uv.push(0, 0); }
      acc.idx.push(b0, b0+1, b0+2, b0, b0+2, b0+3);
    }
  }
  if(gableRoofs.length) scene.add(accMesh(acc, flat(0x5b6168, {roughness:.5, metalness:.4, side:THREE.DoubleSide})));
}
// roof gardens on the glass podiums: lawn inset 2 m from the parapet, with a few shrubs
if(gardenRoofs.length){
  const lawn = flat(0x7aa75a, {roughness:.95}), geos = [];
  for(const [p, h] of gardenRoofs){
    const n = p.length, c = p.reduce((s, q) => [s[0]+q[0]/n, s[1]+q[1]/n], [0, 0]);
    const inset = p.map(q => { const dx = q[0]-c[0], dz = q[1]-c[1], L = Math.hypot(dx, dz) || 1, k = Math.max(0, (L-2)/L); return [c[0]+dx*k, c[1]+dz*k]; });
    const sh = new THREE.Shape(inset.map(q => new THREE.Vector2(q[0], -q[1])));
    const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI/2); g.translate(0, h + .35, 0); geos.push(g);
  }
  for(const g of geos) scene.add(new THREE.Mesh(g, lawn));
}
const pickMeshes = [];
for(const [k, b] of Object.entries(bBuckets)){
  const m = b.mesh(k === 'roof' ? roofMat : MAT[k]);
  scene.add(m); pickMeshes.push(m);
}
const inBuilding = polyIndex(bIndexList, 50);

/* ================= the HQ (from photos) =================
   - twin towers, deep-blue glass, thin silver mullions
   - faces broken into big triangular facets (diagonal creases), flaring slightly outward toward the top
   - one face carries a full-height strip of white horizontal bands
   - flat roof with parapet, window-cleaning crane; helipad on the north tower; "posco E&C" sign near the top
   - glass atrium between the towers: walls lean outward, white branching steel columns inside, sign on its top band */
const hqTex = canvasTex(512, 512, (g, w, h) => {
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, '#1f4f90'); grd.addColorStop(.5, '#2558a0'); grd.addColorStop(1, '#1f4f90');
  g.fillStyle = grd; g.fillRect(0,0,w,h);
  for(let i=0;i<30;i++){ g.fillStyle = `rgba(200,222,245,${Math.random()*.05})`; g.fillRect(Math.random()*w, Math.random()*h, 40 + Math.random()*160, 10 + Math.random()*50); }
  g.fillStyle = 'rgba(214,226,238,.7)'; for(let x=0;x<w;x+=32) g.fillRect(x, 0, 2, h);       // mullions every 1.5 m
  g.fillStyle = 'rgba(14,34,66,.6)'; for(let y=0;y<h;y+=64) g.fillRect(0, y, w, 4);           // slab lines every 4.4 m
});
const hqLit = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#000'; g.fillRect(0,0,w,h);
  for(let i=0;i<16;i++) for(let j=0;j<8;j++) if(Math.random() < .75){ g.fillStyle = Math.random()<.8 ? '#fff0d0' : '#dfeaff'; g.fillRect(i*32+4, j*64+8, 26, 50); }
}, false);
const bandTex = canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = '#16243b'; g.fillRect(0,0,w,h);
  g.fillStyle = '#e9eef3'; g.fillRect(0, 10, w, 9);             // white louvre, one per floor
  g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(0, 19, w, 2);
  g.fillStyle = 'rgba(160,180,205,.5)'; g.fillRect(0, 0, 3, h); g.fillRect(w-3, 0, 3, h);
});
bandTex.wrapS = bandTex.wrapT = THREE.RepeatWrapping;
const slotMat = new THREE.MeshStandardMaterial({map:bandTex, roughness:.35, metalness:.3, envMap:envTex, envMapIntensity:.6});
const HQ_TILE_W = 16*1.5, HQ_TILE_H = 8*4.4;
const hqGlass = new THREE.MeshStandardMaterial({map:hqTex, color:0xffffff, metalness:.85, roughness:.08, envMap:envTex, envMapIntensity:1.3, emissive:0xffffff, emissiveMap:hqLit, emissiveIntensity:0, flatShading:true});
emissives.push(hqGlass);
const hqRoof = flat(0x9aa3ad, {roughness:.7});
const steel = flat(0xe9edf1, {metalness:.5, roughness:.35});
const signTex = canvasTex(512, 160, (g) => {
  g.clearRect(0,0,512,160); g.fillStyle = '#ffffff'; g.textBaseline = 'alphabetic';
  g.font = '700 108px Arial, Helvetica, sans-serif'; g.fillText('posco', 40, 100);
  g.font = '700 44px Arial, Helvetica, sans-serif'; g.fillText('E&C', 238, 150);
});
const signMat = new THREE.MeshBasicMaterial({map:signTex, transparent:true, depthWrite:false});
function outwardEdges(pts, c){
  return pts.map((a, i) => {
    const q = pts[(i+1)%pts.length], L = Math.hypot(q[0]-a[0], q[1]-a[1]);
    let nx = (q[1]-a[1])/L, nz = -(q[0]-a[0])/L;
    if(nx*((a[0]+q[0])/2 - c[0]) + nz*((a[1]+q[1])/2 - c[1]) < 0){ nx = -nx; nz = -nz; }
    return {a, q, L, nx, nz, i};
  });
}
// faceted prism through a list of rings [{y, s, rot}] around the centroid
function facetedPrism(pts, rings, mat, tileW, tileH){
  const n = pts.length;
  const c = pts.reduce((s,p)=>[s[0]+p[0]/n, s[1]+p[1]/n], [0,0]);
  const R = rings.map(r => pts.map(p => {
    const dx = (p[0]-c[0])*r.s, dz = (p[1]-c[1])*r.s, co = Math.cos(r.rot||0), si = Math.sin(r.rot||0);
    return [c[0] + dx*co - dz*si, r.y, c[1] + dx*si + dz*co];
  }));
  const per = [0]; for(let i=0;i<n;i++){ const a = pts[i], q = pts[(i+1)%n]; per.push(per[i] + Math.hypot(q[0]-a[0], q[1]-a[1])); }
  const build = flip => {
    const pos = [], uv = [];
    for(let r=0;r<R.length-1;r++) for(let i=0;i<n;i++){
      const j = (i+1)%n, A = R[r], B = R[r+1], u0 = per[i]/tileW, u1 = per[i+1]/tileW;
      // alternate the diagonal so the creases zig-zag like the real facets
      const alt = (i + r) % 2;
      let tri = alt ? [[A[i],u0],[B[j],u1],[A[j],u1],[A[i],u0],[B[i],u0],[B[j],u1]]
                    : [[A[i],u0],[B[i],u0],[A[j],u1],[A[j],u1],[B[i],u0],[B[j],u1]];
      if(flip) tri = [tri[0],tri[2],tri[1],tri[3],tri[5],tri[4]];
      for(const [p,u] of tri){ pos.push(...p); uv.push(u, p[1]/tileH); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  };
  let g = build(false);
  const nr = g.attributes.normal, p0 = g.attributes.position;
  const mx = (p0.getX(0)+p0.getX(1)+p0.getX(2))/3 - c[0], mz = (p0.getZ(0)+p0.getZ(1)+p0.getZ(2))/3 - c[1];
  if(nr.getX(0)*mx + nr.getZ(0)*mz < 0){ g.dispose(); g = build(true); }
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true;
  return {mesh:m, rings:R, c};
}
function capAt(ring, y, mat){
  const g = new THREE.ShapeGeometry(shapeOf(ring.map(p => [p[0], p[2]])));
  const m = new THREE.Mesh(g, mat); m.rotation.x = -Math.PI/2; m.position.y = y; m.receiveShadow = true; m.castShadow = true;
  return m;
}
function wallRing(ring, y, h, mat){
  const pos = [];
  for(let i=0;i<ring.length;i++){
    const a = ring[i], b = ring[(i+1)%ring.length];
    pos.push(a[0],y,a[2], b[0],y,b[2], b[0],y+h,b[2], a[0],y,a[2], b[0],y+h,b[2], a[0],y+h,a[2]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}
const helipadTex = canvasTex(256, 256, (g) => {
  g.fillStyle = '#7d858d'; g.fillRect(0,0,256,256);
  g.strokeStyle = '#f4f4f0'; g.lineWidth = 10; g.beginPath(); g.arc(128,128,100,0,Math.PI*2); g.stroke();
  g.fillStyle = '#f4f4f0'; g.font = '900 130px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 128, 136);
});
const hqTowersInfo = [];
/* Shape taken from photos + satellite:
   - a ~6-storey glass podium hall runs under both towers (white steel columns, white top band, roof garden)
   - inner faces (towards the other tower) stay vertical; outer faces lean in going up -> the pair forms a "V"
   - roof is a slanted plane, high on the inner side, low on the outer side; helipad + glass parapet frame on each
   - quads are split into triangles with a slight twist, so diagonal folds cross every face
   - a strip of white horizontal bands runs up the inner corner of the west face */
const PODIUM_H = 30;
const HQ_BACK = (() => {
  const TB = D.buildings.filter(x => HQ_TOWERS.includes(x.id));
  let best = null;
  for(const b of TB){
    const c = b.p.reduce((s2,q)=>[s2[0]+q[0]/b.p.length, s2[1]+q[1]/b.p.length], [0,0]);
    for(let i=0;i<b.p.length;i++){
      const A = b.p[i], B = b.p[(i+1)%b.p.length], L = Math.hypot(B[0]-A[0], B[1]-A[1]);
      let nx = (B[1]-A[1])/L, nz = -(B[0]-A[0])/L; if(nx*((A[0]+B[0])/2-c[0]) + nz*((A[1]+B[1])/2-c[1]) < 0){ nx = -nx; nz = -nz; }
      if(L > 15 && (!best || nx < best.nx)) best = {nx, nz, d: nx*A[0] + nz*A[1]};
    }
  }
  // distance behind the back plane (>= 0 inside the building, 0 on the back face)
  return best ? {...best, depth: (x, z) => best.d - (best.nx*x + best.nz*z)} : null;
})();
function loft(rings, mat, tileW, tileH){
  // rings: arrays of [x,y,z] with the same vertex count
  const n = rings[0].length, pos = [], uv = [];
  const per = [0]; for(let i=0;i<n;i++){ const a = rings[0][i], q = rings[0][(i+1)%n]; per.push(per[i] + Math.hypot(q[0]-a[0], q[2]-a[2])); }
  for(let r=0;r<rings.length-1;r++) for(let i=0;i<n;i++){
    const j = (i+1)%n, A = rings[r], B = rings[r+1], u0 = per[i]/tileW, u1 = per[i+1]/tileW;
    const tri = (i + r) % 2 ? [[A[i],u0],[A[j],u1],[B[j],u1],[A[i],u0],[B[j],u1],[B[i],u0]]
                            : [[A[i],u0],[A[j],u1],[B[i],u0],[A[j],u1],[B[j],u1],[B[i],u0]];
    for(const [p,u] of tri){ pos.push(...p); uv.push(u, p[1]/tileH); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  // make sure normals face outwards (footprints come in either winding)
  const cx = rings[0].reduce((s,p)=>s+p[0],0)/n, cz = rings[0].reduce((s,p)=>s+p[2],0)/n;
  const P = g.attributes.position, N = g.attributes.normal;
  const mx = (P.getX(0)+P.getX(1)+P.getX(2))/3 - cx, mz = (P.getZ(0)+P.getZ(1)+P.getZ(2))/3 - cz;
  if(N.getX(0)*mx + N.getZ(0)*mz < 0){
    for(let k=0;k<P.count;k+=3){ for(const at of [P, g.attributes.uv]){ const sz = at.itemSize; for(let d=0; d<sz; d++){ const t = at.array[(k+1)*sz+d]; at.array[(k+1)*sz+d] = at.array[(k+2)*sz+d]; at.array[(k+2)*sz+d] = t; } } }
    g.computeVertexNormals();
  }
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
}
function slantedCap(ring, mat){
  // flat-triangulate in plan, keep each vertex's own height
  const shp = shapeOf(ring.map(p => [p[0], p[2]]));
  const g2 = new THREE.ShapeGeometry(shp), P = g2.attributes.position, pos = [];
  const idx = g2.index ? g2.index.array : [...Array(P.count).keys()];
  const hAt = (x, z) => { let best = 0, bd = 1e9; for(const p of ring){ const d = (p[0]-x)**2 + (p[2]-z)**2; if(d < bd){ bd = d; best = p[1]; } } return best; };
  for(const k of idx){ const x = P.getX(k), z = -P.getY(k); pos.push(x, hAt(x, z), z); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  if(g.attributes.normal.getY(0) < 0){ for(let k=0;k<pos.length;k+=9){ for(let d=0;d<3;d++){ const t = pos[k+3+d]; pos[k+3+d] = pos[k+6+d]; pos[k+6+d] = t; } } g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); }
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
}
{
  const TB = HQ_TOWERS.map(id => D.buildings.find(x => x.id === id)).filter(Boolean);
  const cen = p => p.reduce((s,q)=>[s[0]+q[0]/p.length, s[1]+q[1]/p.length], [0,0]);
  TB.forEach((b, ti) => {
    const other = TB[1-ti] || TB[ti], c = cen(b.p), oc = cen(other.p);
    let ux = oc[0]-c[0], uz = oc[1]-c[1]; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;   // towards the other tower
    const s = b.p.map(p => (p[0]-c[0])*ux + (p[1]-c[1])*uz), smin = Math.min(...s), smax = Math.max(...s);
    const H = b.h, ROOF_DROP = 4, TAPER = .74, TW = (ti ? -1 : 1) * .13;
    // back (west) face stays a plain rectangle; the taper/twist only shapes the front (park side)
    // vertices on the shared back plane don't move, so the two back faces run straight down, flush with each other
    const fwOf = k => HQ_BACK ? Math.max(0, Math.min(1, HQ_BACK.depth(b.p[k][0], b.p[k][1])/18)) : 1;
    const ring = (t, y0) => b.p.map((p, k) => {
      // pull the outer side in towards the inner face as we go up
      const t0 = (PODIUM_H + 2)/H, tt = Math.max(0, (t - t0)/(1 - t0));
      const f = 1 - (1 - TAPER) * tt, sNew = smax - (smax - s[k]) * f, ds = (sNew - s[k]) * fwOf(k);
      let x = p[0] + ux*ds, z = p[1] + uz*ds;
      // slight twist about the inner edge for the diagonal folds
      const a = TW * Math.sin(tt*Math.PI) * fwOf(k), dx = x - (c[0]+ux*smax), dz = z - (c[1]+uz*smax);
      x = c[0]+ux*smax + dx*Math.cos(a) - dz*Math.sin(a); z = c[1]+uz*smax + dx*Math.sin(a) + dz*Math.cos(a);
      const w = (s[k]-smin)/(smax-smin || 1);                 // 0 outer .. 1 inner
      const y = y0 !== undefined ? y0 : H*t - (t === 1 ? (1-w)*ROOF_DROP : 0);
      return [x, y, z];
    });
    const rings = [ring(0, 0), ring((PODIUM_H + 2)/H), ring(.42), ring(.73), ring(1)];
    const T = loft(rings, hqGlass, HQ_TILE_W, HQ_TILE_H);
    T.userData.hq = 'tower'; scene.add(T); pickMeshes.push(T);
    const top = rings[rings.length-1];
    // slanted roof, glass parapet frame (open steel frame above the roof)
    scene.add(slantedCap(top.map(p => [c[0] + (p[0]-c[0])*.985, p[1] - .4, c[1] + (p[2]-c[1])*.985]), hqRoof));
    const fr = top.map(p => [p[0], p[1] + 3, p[2]]);
    const frame = loft([top, fr], new THREE.MeshStandardMaterial({color:0xa9c3dc, transparent:true, opacity:.35, metalness:.6, roughness:.1, envMap:envTex, side:THREE.DoubleSide}), 6, 5);
    frame.castShadow = false; scene.add(frame);
    scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(fr.map(p => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({color:0xeef3f7})));
    for(const p of top){ const post = new THREE.Mesh(new THREE.BoxGeometry(.5, 3, .5), steel); post.position.set(p[0], p[1]+1.5, p[2]); scene.add(post); }
    // helipad on the high (inner) half of each roof
    const tc = top.reduce((s,p)=>[s[0]+p[0]/top.length, s[1]+p[2]/top.length], [0,0]);
    const hx = tc[0] + ux*4, hz = tc[1] + uz*4, hy = H - ROOF_DROP*.35;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 1.2, 36), [flat(0x8a9198), new THREE.MeshStandardMaterial({map:helipadTex, roughness:.8}), flat(0x8a9198)]);
    pad.position.set(hx, hy + 1.6, hz); pad.castShadow = true; scene.add(pad);
    // window-cleaning crane on the low (outer) part
    { const bx = tc[0] - ux*10, bz = tc[1] - uz*10, by = H - ROOF_DROP*.8;
      const mast = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8, 1.4), steel); mast.position.set(bx, by + 4, bz); scene.add(mast);
      const jib = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 18), steel); jib.position.set(bx - ux*6, by + 8, bz - uz*6);
      jib.lookAt(bx - ux*20, by + 10, bz - uz*20); scene.add(jib); }
    // faces of the top ring with outward normals
    const n = top.length, faces = [];
    for(let i=0;i<n;i++){
      const A = top[i], B = top[(i+1)%n], L = Math.hypot(B[0]-A[0], B[2]-A[2]);
      let nx = (B[2]-A[2])/L, nz = -(B[0]-A[0])/L; const mx = (A[0]+B[0])/2, mz = (A[2]+B[2])/2;
      if(nx*(mx-tc[0]) + nz*(mz-tc[1]) < 0){ nx = -nx; nz = -nz; }
      faces.push({i, A, B, L, nx, nz, mx, mz, a0:rings[0][i], b0:rings[0][(i+1)%n]});
    }
    // "posco E&C" signs near the top: back (west) face and front (park, east) face
    const west = faces.filter(f => f.nx < -.3).sort((p, q) => q.L - p.L)[0] || faces[0];
    const east = faces.filter(f => f.nx > .3).sort((p, q) => q.L - p.L)[0];
    for(const F of [west, east]) if(F){
      const sw = Math.min(26, F.L*.62);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw*.31), signMat);
      const y = Math.min(F.A[1], F.B[1]) - sw*.31*.5 - 2.5;
      sign.position.set(F.mx + F.nx*1.5, y, F.mz + F.nz*1.5);
      sign.lookAt(sign.position.x + F.nx, y, sign.position.z + F.nz); scene.add(sign);
    }
    // dark slots with white louvres (photos + satellite):
    //   back (west) face: one at the inner corner + one through the middle;  front (park) face: one at the inner corner
    {
      const nV = b.p.length, inner = [];
      for(let i=0;i<nV;i++) if(s[i] >= smax - 5) inner.push(i);
      const vx = -uz, vz = ux;                                   // across the pair
      const vOf = i => (b.p[i][0]-c[0])*vx + (b.p[i][1]-c[1])*vz;
      // orient v so that +v points west (back)
      const westSign = Math.sign(-vx) || 1;
      const ends = inner.slice().sort((i, j) => westSign*(vOf(j) - vOf(i)));
      const backCorner = ends[0], frontCorner = ends[ends.length-1];
      const outerNb = k => [(k+1)%nV, (k-1+nV)%nV].find(j => !inner.includes(j));
      const strip = (k, j, fr, w, wBottom, toGround) => {
        const wb = wBottom === undefined ? w : wBottom, yTop = rings[rings.length-1][k][1];
        // ribbon on face k->j at fraction fr (0 = at k), from the podium roof to the top
        const pos = [], uv = [];
        const pts = rings.map((R, ri) => {
          const A = R[k], B = R[j];
          let p = [A[0] + (B[0]-A[0])*fr, A[1] + (B[1]-A[1])*fr, A[2] + (B[2]-A[2])*fr];
          const L = Math.hypot(B[0]-A[0], B[2]-A[2]); const dx = (B[0]-A[0])/L, dz = (B[2]-A[2])/L;
          let nx = dz, nz = -dx; const fx = (A[0]+B[0])/2, fz = (A[2]+B[2])/2;
          const rc = R.reduce((s2,q2)=>[s2[0]+q2[0]/R.length, s2[1]+q2[2]/R.length], [0,0]);
          if(nx*(fx-rc[0]) + nz*(fz-rc[1]) < 0){ nx = -nx; nz = -nz; }
          return {p, dx, dz, nx, nz};
        });
        // move the first point up to the podium roof
        if(!toGround){
          const f0 = PODIUM_H / pts[1].p[1];
          pts[0] = {...pts[1], p: pts[0].p.map((v, d) => v + (pts[1].p[d] - v)*f0)};
        } else pts[0].p[1] = .6;                  // back: the strips run on down to the ground
        pts[pts.length-1].p[1] -= 3;
        for(let r=0;r<pts.length-1;r++){
          const P = pts[r], Q = pts[r+1];
          const ww = S => wb + (w - wb)*Math.max(0, Math.min(1, (S.p[1] - PODIUM_H)/(yTop - PODIUM_H)));
          const corner = (S, side) => [S.p[0] + S.dx*side*ww(S)/2 + S.nx*.35, S.p[1], S.p[2] + S.dz*side*ww(S)/2 + S.nz*.35];
          const a1 = corner(P,-1), b1 = corner(P,1), a2 = corner(Q,-1), b2 = corner(Q,1);
          const v1 = (P.p[1]-PODIUM_H)/4.4, v2 = (Q.p[1]-PODIUM_H)/4.4;
          for(const [pp, uu, vv] of [[a1,0,v1],[b1,1,v1],[b2,1,v2],[a1,0,v1],[b2,1,v2],[a2,0,v2]]){ pos.push(...pp); uv.push(uu, vv); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({map:bandTex, roughness:.35, metalness:.3, envMap:envTex, envMapIntensity:.6, side:THREE.DoubleSide}));
        m.castShadow = false; scene.add(m);
      };
      const bj = outerNb(backCorner), fj = outerNb(frontCorner);
      if(bj !== undefined){
        const L = Math.hypot(b.p[bj][0]-b.p[backCorner][0], b.p[bj][1]-b.p[backCorner][1]);
        strip(backCorner, bj, .19, 3.8, 3.8, true);   // back face: two strips (satellite: ~19% and ~69% from the inner corner), down to the ground
        strip(backCorner, bj, .69, 3.8, 3.8, true);
      }
      if(fj !== undefined){
        const L = Math.hypot(b.p[fj][0]-b.p[frontCorner][0], b.p[fj][1]-b.p[frontCorner][1]);
        strip(frontCorner, fj, 5/L, 10, 1.6);     // front face, inner corner: wide at the top, narrow at the bottom
      }
    }
    hqTowersInfo.push({b, c});
  });
}
/* podium (photos + road view):
   - front (park, east): a big glass atrium projecting ~15 m in front of the towers, walls leaning outward,
     structural glass with vertical fins, "posco E&C" on the top band, Woori Bank on the ground floor
   - back (west): dark glass mass leaning out over the street; a red-brown slatted wall underneath
   - raised stone planters with hedges and pines around the base */
function convexHull(pts){
  const P = pts.map(p => [p[0], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0]);
  const lo = [], hi = [];
  for(const p of P){ while(lo.length >= 2 && cr(lo[lo.length-2], lo[lo.length-1], p) <= 0) lo.pop(); lo.push(p); }
  for(const p of P.slice().reverse()){ while(hi.length >= 2 && cr(hi[hi.length-2], hi[hi.length-1], p) <= 0) hi.pop(); hi.push(p); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
function offsetConvex(H, dist){
  // H counter-clockwise or clockwise; dist(edge) -> outward offset
  const n = H.length, c = H.reduce((s2,q)=>[s2[0]+q[0]/n, s2[1]+q[1]/n], [0,0]);
  const lines = H.map((A, i) => {
    const B = H[(i+1)%n], L = Math.hypot(B[0]-A[0], B[1]-A[1]);
    let nx = (B[1]-A[1])/L, nz = -(B[0]-A[0])/L; const mx = (A[0]+B[0])/2, mz = (A[1]+B[1])/2;
    if(nx*(mx-c[0]) + nz*(mz-c[1]) < 0){ nx = -nx; nz = -nz; }
    const d = dist({nx, nz, L, A, B});
    return {p:[A[0]+nx*d, A[1]+nz*d], q:[B[0]+nx*d, B[1]+nz*d], nx, nz};
  });
  return lines.map((l, i) => {
    const m = lines[(i-1+n)%n];
    const d1 = [m.q[0]-m.p[0], m.q[1]-m.p[1]], d2 = [l.q[0]-l.p[0], l.q[1]-l.p[1]];
    const den = d1[0]*d2[1] - d1[1]*d2[0];
    if(Math.abs(den) < 1e-6) return l.p;
    const t = ((l.p[0]-m.p[0])*d2[1] - (l.p[1]-m.p[1])*d2[0]) / den;
    return [m.p[0] + d1[0]*t, m.p[1] + d1[1]*t];
  });
}
const HQ_POD = (() => {
  const pod = D.buildings.find(x => x.id === HQ_PODIUM);
  if(!pod) return null;
  // back: podium kept flush with the towers' common back plane (no bulge, no lean)
  const hull = convexHull(HQ_BACK ? pod.p.filter(p => HQ_BACK.depth(p[0], p[1]) > -.5) : pod.p);
  // the low block juts out towards 8공구 / 송도달빛축제공원 (north-north-east), coming to a ship's-bow prow and raked forward as it rises;
  // the park (east) side stays close to the towers; the back (west) face is flush with the towers
  const D8 = [-.3, -.954];   // 8공구 lies north-north-west of the HQ (road view: the prow is at the north-west end of the park-side wall)
  const toward = e => Math.max(0, e.nx*D8[0] + e.nz*D8[1]);
  const onBack = e => HQ_BACK && Math.abs(HQ_BACK.depth(e.A[0], e.A[1])) < 1.5 && Math.abs(HQ_BACK.depth(e.B[0], e.B[1])) < 1.5;
  // park / 인천도시역사관 side: a straight vertical glass wall, no belly; only the 8공구 end rakes out as a prow
  const base = offsetConvex(hull, e => onBack(e) ? .05 : 2 + 3*toward(e)**2);   // ground floor stays tucked in
  const tPts = new Set(D.buildings.filter(x => HQ_TOWERS.includes(x.id)).flatMap(x => x.p.map(q => q.join(','))));
  const isLink = e => !tPts.has(e.A.join(',')) && !tPts.has(e.B.join(','));
  const top  = offsetConvex(hull, e => onBack(e) ? .05 : 2 + 3*toward(e)**2 + 12*Math.max(0, toward(e) - .35)/.65);   // glass leans out as it rises → overhanging prow
  // which hull edges are the link between the towers (for materials)
  const linkEdge = hull.map((A, i) => isLink({A, B: hull[(i+1)%hull.length]}));
  // back car entrance (road view): at the base of the south tower's west face, next to the link
  const TB = D.buildings.filter(x => HQ_TOWERS.includes(x.id));
  const cenOf = q => q.reduce((s2,v)=>[s2[0]+v[0]/q.length, s2[1]+v[1]/q.length], [0,0]);
  const south = TB.slice().sort((a, b) => cenOf(b.p)[1] - cenOf(a.p)[1])[0], other = TB.find(x => x !== south) || south;
  const sc = cenOf(south.p), oc = cenOf(other.p);
  let F = null;
  for(let i=0;i<south.p.length;i++){
    const A = south.p[i], B = south.p[(i+1)%south.p.length], L = Math.hypot(B[0]-A[0], B[1]-A[1]);
    let nx = (B[1]-A[1])/L, nz = -(B[0]-A[0])/L; const mx = (A[0]+B[0])/2, mz = (A[1]+B[1])/2;
    if(nx*(mx-sc[0]) + nz*(mz-sc[1]) < 0){ nx = -nx; nz = -nz; }
    if(L > 15 && (!F || nx < F.nx)) F = {A, B, L, nx, nz};
  }
  let park = null;
  if(F){
    // start from the end nearer the other tower
    const dA = Math.hypot(F.A[0]-oc[0], F.A[1]-oc[1]), dB = Math.hypot(F.B[0]-oc[0], F.B[1]-oc[1]);
    const S0 = dA < dB ? F.A : F.B, S1 = dA < dB ? F.B : F.A, t = .3;
    const M = [S0[0] + (S1[0]-S0[0])*t + F.nx*1.4, S0[1] + (S1[1]-S0[1])*t + F.nz*1.4];
    park = {M, N:[F.nx, F.nz], T:[-F.nz, F.nx]};
  }
  const skip = park ? (x, z) => Math.hypot(x - park.M[0] - park.N[0]*6, z - park.M[1] - park.N[1]*6) < 11 : null;
  return {pod, hull, base, top, park, skip, linkEdge};
})();
if(HQ_POD){
  const {base, top} = HQ_POD;
  const latTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#7ea6c6'; g.fillRect(0,0,w,h);
    for(let i=0;i<50;i++){ g.fillStyle = `rgba(235,244,252,${Math.random()*.14})`; g.fillRect(Math.random()*w, Math.random()*h, 90, 60); }
    g.strokeStyle = 'rgba(236,242,247,.55)'; g.lineWidth = 1.2;
    for(let x=0;x<=w;x+=12){ g.beginPath(); g.moveTo(x,0); g.lineTo(x,h); g.stroke(); }
    for(let y=0;y<=h;y+=24){ g.beginPath(); g.moveTo(0,y); g.lineTo(w,y); g.stroke(); }
    g.strokeStyle = 'rgba(246,249,252,.8)'; g.lineWidth = 4;                // structural glass fins (roadview: vertical posts, no diagonals)
    for(let x=0;x<=w;x+=48){ g.beginPath(); g.moveTo(x,0); g.lineTo(x,h); g.stroke(); }
    g.lineWidth = 2.2; for(let y=0;y<=h;y+=96){ g.beginPath(); g.moveTo(0,y); g.lineTo(w,y); g.stroke(); }
    g.fillStyle = '#f3f5f7'; g.fillRect(0, 0, w, 14);
  });
  const frontMat = new THREE.MeshStandardMaterial({map:latTex, roughness:.1, metalness:.35, envMap:envTex, envMapIntensity:.9, emissive:0xffffff, emissiveMap:litOffice, emissiveIntensity:0});
  // back: the podium parts that stand out beyond the towers are light sky-blue glass (user photo)
  // back: the towers run straight down into the podium -> same curtain wall as the towers above (colour + grid),
  // texture repeat matched to the towers' tile size
  const backTex = hqTex.clone(); backTex.wrapS = backTex.wrapT = THREE.RepeatWrapping; backTex.repeat.set(30/HQ_TILE_W, PODIUM_H/HQ_TILE_H); backTex.needsUpdate = true;
  const backLit = hqLit.clone(); backLit.wrapS = backLit.wrapT = THREE.RepeatWrapping; backLit.repeat.copy(backTex.repeat); backLit.needsUpdate = true;
  const backMat = hqGlass.clone(); backMat.map = backTex; backMat.emissiveMap = backLit;
  Object.assign(backMat, {polygonOffset:true, polygonOffsetFactor:2, polygonOffsetUnits:2}); emissives.push(backMat);   // tower glass wins where they share a plane
  emissives.push(frontMat);
  const R0 = base.map(p => [p[0], 0, p[1]]), R1 = top.map(p => [p[0], PODIUM_H, p[1]]);
  const P = loft([R0, R1], [frontMat, backMat, new THREE.MeshBasicMaterial({visible:false})], 30, PODIUM_H);
  const TWR = D.buildings.filter(x => HQ_TOWERS.includes(x.id));
  const onTower = (x, z) => TWR.some(t2 => t2.p.some((a2, k2) => { const b2 = t2.p[(k2+1)%t2.p.length], L2 = Math.hypot(b2[0]-a2[0], b2[1]-a2[1]) || 1, u = clamp(((x-a2[0])*(b2[0]-a2[0]) + (z-a2[1])*(b2[1]-a2[1]))/(L2*L2), 0, 1); return Math.hypot(a2[0] + (b2[0]-a2[0])*u - x, a2[1] + (b2[1]-a2[1])*u - z) < 1.5; }));
  // material per wall: back (west-facing) walls dark glass, the rest lattice glass
  const g = P.geometry; g.clearGroups();
  const n = base.length, c0 = base.reduce((s2,q)=>[s2[0]+q[0]/n, s2[1]+q[1]/n], [0,0]);
  for(let i=0;i<n;i++){
    const A = base[i], B = base[(i+1)%n]; let nx = (B[1]-A[1]); const mx = (A[0]+B[0])/2;
    const L = Math.hypot(B[0]-A[0], B[1]-A[1]); nx /= L; let nz = -(B[0]-A[0])/L; const mz = (A[1]+B[1])/2;
    if(nx*(mx-c0[0]) + nz*(mz-c0[1]) < 0){ nx = -nx; nz = -nz; }
    const backEdge = HQ_BACK && Math.abs(HQ_BACK.depth(A[0], A[1])) < 2 && Math.abs(HQ_BACK.depth(B[0], B[1])) < 2;
    // back: where the podium face lies on a tower face the tower's own glass shows; anything else is light sky-blue glass
    g.addGroup(i*6, 6, backEdge ? (onTower(A[0], A[1]) && onTower(B[0], B[1]) && onTower((A[0]+B[0])/2, (A[1]+B[1])/2) ? 2 : 1) : 0);
  }
  P.userData.hq = 'podium'; scene.add(P); pickMeshes.push(P);
  // white top band on the glass podium only, not across the back (road view: no white band between podium and towers there)
  const band = loft([R1.map(p => [p[0], PODIUM_H - 2, p[2]]), R1.map(p => [p[0], PODIUM_H + 1, p[2]])], [flat(0xf1f3f5, {roughness:.4}), new THREE.MeshBasicMaterial({visible:false})], 30, 3);
  band.geometry.clearGroups();
  for(let i=0;i<n;i++){ const A = top[i], B = top[(i+1)%n]; const bk2 = HQ_BACK && Math.abs(HQ_BACK.depth(A[0], A[1])) < 2 && Math.abs(HQ_BACK.depth(B[0], B[1])) < 2; band.geometry.addGroup(i*6, 6, bk2 ? 1 : 0); }
  scene.add(band);
  scene.add(capAt(R1, PODIUM_H + 1, flat(0xc9ced3, {roughness:.8})));
  // roof garden between and around the towers
  const garden = capAt(HQ_POD.hull.map(p => [c0[0] + (p[0]-c0[0])*.75, 0, c0[1] + (p[1]-c0[1])*.75]), PODIUM_H + 1.3, flat(0x7aa35a, {roughness:1}));
  scene.add(garden);
  // signs: "posco E&C" on the front top band, Woori Bank on the ground floor
  let fb = null;
  for(let i=0;i<n;i++){
    const A = top[i], B = top[(i+1)%n], L = Math.hypot(B[0]-A[0], B[1]-A[1]);
    let nx = (B[1]-A[1])/L, nz = -(B[0]-A[0])/L; const mx = (A[0]+B[0])/2, mz = (A[1]+B[1])/2;
    if(nx*(mx-c0[0]) + nz*(mz-c0[1]) < 0){ nx = -nx; nz = -nz; }
    if(nx > .3 && (!fb || L > fb.L)) fb = {L, nx, nz, mx, mz, A, B, i};
  }
  if(fb){
    const ss = new THREE.Mesh(new THREE.PlaneGeometry(18, 18*.31), signMat);
    ss.position.set(fb.mx + fb.nx*.9, PODIUM_H - 5, fb.mz + fb.nz*.9); ss.lookAt(ss.position.x + fb.nx, ss.position.y, ss.position.z + fb.nz); scene.add(ss);
    const bA = base[fb.i], bB = base[(fb.i+1)%n], bm = [(bA[0]+bB[0])/2, (bA[1]+bB[1])/2];
    const woori = canvasTex(512, 96, (c2) => { c2.fillStyle = '#0a4a9c'; c2.fillRect(0,0,512,96); c2.fillStyle = '#fff'; c2.font = '700 52px "Noto Sans KR", sans-serif'; c2.textBaseline = 'middle'; c2.fillText('우리은행  WOORI BANK', 24, 50); });
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(12, 12*96/512), new THREE.MeshBasicMaterial({map:woori}));
    const t = .3; ws.position.set(bA[0] + (bB[0]-bA[0])*t + fb.nx*.4, 4.2, bA[1] + (bB[1]-bA[1])*t + fb.nz*.4);
    ws.lookAt(ws.position.x + fb.nx, ws.position.y, ws.position.z + fb.nz); scene.add(ws);
  }
  // back: red-brown slatted wall under the leaning dark-glass mass (between the towers)
  {
    let bk = null;
    for(let i=0;i<n;i++){
      const A = base[i], B = base[(i+1)%n], L = Math.hypot(B[0]-A[0], B[1]-A[1]);
      let nx = (B[1]-A[1])/L, nz = -(B[0]-A[0])/L; const mx = (A[0]+B[0])/2, mz = (A[1]+B[1])/2;
      if(nx*(mx-c0[0]) + nz*(mz-c0[1]) < 0){ nx = -nx; nz = -nz; }
      if(nx < -.35 && (!bk || L > bk.L)) bk = {L, nx, nz, A, B};
    }
    if(bk){
      const slat = canvasTex(256, 64, (c2, w, h) => { c2.fillStyle = '#5a2e22'; c2.fillRect(0,0,w,h); c2.fillStyle = '#8b4a35'; for(let x=0;x<w;x+=10) c2.fillRect(x, 0, 6, h); });
      slat.repeat.set(4, 1);
      // centre it on the link between the towers
      const link = HQ_POD.pod.p.filter(p => !D.buildings.filter(x => HQ_TOWERS.includes(x.id)).some(t2 => t2.p.some(q2 => q2[0] === p[0] && q2[1] === p[1])));
      const lc = link.length ? link.reduce((s2,q)=>[s2[0]+q[0]/link.length, s2[1]+q[1]/link.length], [0,0]) : [(bk.A[0]+bk.B[0])/2, (bk.A[1]+bk.B[1])/2];
      const dx = bk.B[0]-bk.A[0], dz = bk.B[1]-bk.A[1], t = ((lc[0]-bk.A[0])*dx + (lc[1]-bk.A[1])*dz)/(bk.L*bk.L);
      const px = bk.A[0] + dx*t, pz = bk.A[1] + dz*t;
      const box = new THREE.Mesh(new THREE.BoxGeometry(16, 6.5, 5), new THREE.MeshStandardMaterial({map:slat, roughness:.8}));
      box.position.set(px + bk.nx*2.6, 3.25, pz + bk.nz*2.6); box.rotation.y = Math.atan2(bk.nx, bk.nz); box.castShadow = box.receiveShadow = true; scene.add(box);
      // centre of the back (user photo): a plant block hung between the towers. In section it is a triangle:
      // flush with the wall near the ground and projecting ~10 m at the top; from above it is a plain rectangle.
      // Lower part dark glass with vertical mullions, upper part a silver louvre screen (cooling towers behind it).
      {
        const tx = dx/bk.L, tz = dz/bk.L, Y0 = 3, Y1 = PODIUM_H + 1, YM = (Y0 + Y1)/2;
        // span exactly the gap between the two towers' back faces (no see-through slot left between the buildings)
        let uL = -14, uR = 14;
        { const us = D.buildings.filter(x => HQ_TOWERS.includes(x.id)).flatMap(t2 => t2.p).filter(v => Math.abs(HQ_BACK.depth(v[0], v[1])) < 4).map(v => (v[0]-px)*tx + (v[1]-pz)*tz);
          const neg = us.filter(u => u < 0), pos = us.filter(u => u > 0);
          if(neg.length && pos.length){ uL = Math.max(...neg) - .4; uR = Math.min(...pos) + .4; } }
        const cu = (uL + uR)/2, HW = (uR - uL)/2, cx0 = px + tx*cu, cz0 = pz + tz*cu;
        const rect = (y, hw, dep) => [[cx0 - tx*hw - bk.nx*3, y, cz0 - tz*hw - bk.nz*3], [cx0 - tx*hw + bk.nx*dep, y, cz0 - tz*hw + bk.nz*dep],
                                      [cx0 + tx*hw + bk.nx*dep, y, cz0 + tz*hw + bk.nz*dep], [cx0 + tx*hw - bk.nx*3, y, cz0 + tz*hw - bk.nz*3]];
        const darkT = canvasTex(256, 256, (c2, w, h) => {
          c2.fillStyle = '#1f262d'; c2.fillRect(0,0,w,h);
          c2.fillStyle = '#3a4550'; for(let x=0;x<w;x+=10) c2.fillRect(x, 0, 2, h);           // vertical mullions
        });
        const louvT = canvasTex(256, 256, (c2, w, h) => {
          c2.fillStyle = '#9aa1a8'; c2.fillRect(0,0,w,h);
          c2.fillStyle = '#5e666e'; for(let y=0;y<h;y+=7) c2.fillRect(0, y, w, 3);            // fine horizontal louvres
          c2.fillStyle = '#c9ced3'; for(let x=0;x<w;x+=48) c2.fillRect(x, 0, 2, h);
        });
        const r0 = rect(Y0, HW, .2), rM = rect(YM, HW, 5.2), r1 = rect(Y1, HW, 10);   // rectangle in plan, triangle only in side view
        const low = loft([r0, rM], new THREE.MeshStandardMaterial({map:darkT, roughness:.15, metalness:.6, envMap:envTex, envMapIntensity:.8}), 6, 6);
        const up = loft([rM, r1], new THREE.MeshStandardMaterial({map:louvT, roughness:.5, metalness:.5, envMap:envTex, envMapIntensity:.5}), 6, 6);
        low.castShadow = up.castShadow = true; low.userData.hq = up.userData.hq = 'plant'; scene.add(low, up);
        scene.add(capAt(r1, Y1, flat(0x6f777f, {roughness:.8})));
        scene.add(capAt(r0, Y0, flat(0x1f262d)));
        scene.add(wallRing(r1, Y1 - .3, .6, flat(0xd7dbdf, {side:THREE.DoubleSide})));   // thin metal edge
        const Y1c = Y1 - 6;   // cooling towers sit inside, behind the louvre screen (not visible above the roof line)
        // cooling towers: louvred boxes with fan stacks
        const ctM = flat(0xc5cbd1, {roughness:.6}), fanM = flat(0x5d6670, {roughness:.5, metalness:.4});
        for(const [u, v] of [[-8, 3], [-2.7, 3], [2.7, 3], [8, 3], [-5, 7.5], [0, 7.5], [5, 7.5]]){
          const cx = px + tx*u + bk.nx*v, cz = pz + tz*u + bk.nz*v;
          const ct = new THREE.Mesh(new THREE.BoxGeometry(4.6, 4.2, 4.6), ctM); ct.position.set(cx, Y1c + 2.1, cz); ct.rotation.y = Math.atan2(tx, tz); ct.castShadow = true; scene.add(ct);
          const fan = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, 1.6, 14, 1, true), fanM); fan.position.set(cx, Y1c + 5, cz); scene.add(fan);
          const grill = new THREE.Mesh(new THREE.CircleGeometry(1.7, 14).rotateX(-Math.PI/2), flat(0x2b3138)); grill.position.set(cx, Y1c + 5.6, cz); scene.add(grill);
        }
      }
    }
  }
  // back (road view): glazed tower bases straight to the ground, and a flat white canopy over the rear lobby (north tower)
  if(HQ_BACK){
    const steelW = flat(0xf0f2f4, {roughness:.4, metalness:.3});
    const TB2 = D.buildings.filter(x => HQ_TOWERS.includes(x.id));
    TB2.forEach((tw, k) => {
      let e = null;
      for(let i=0;i<tw.p.length;i++){ const A = tw.p[i], B = tw.p[(i+1)%tw.p.length]; if(Math.abs(HQ_BACK.depth(A[0], A[1])) < 1 && Math.abs(HQ_BACK.depth(B[0], B[1])) < 1) e = [A, B]; }
      if(!e) return;
      const [A, B] = e, L = Math.hypot(B[0]-A[0], B[1]-A[1]), tx = (B[0]-A[0])/L, tz = (B[1]-A[1])/L, out = [HQ_BACK.nx, HQ_BACK.nz];
      const ang = Math.atan2(tx, tz);
      // (road view: no steel bracing on the back; tower glass runs straight to the ground)
      // rear lobby canopy on the north tower (the south tower has the car entrance canopy)
      const southish = (A[1] + B[1])/2 > 0;
      if(!southish){
        const c = new THREE.Mesh(new THREE.BoxGeometry(16, .5, 7), steelW); c.castShadow = true;
        c.position.set((A[0]+B[0])/2 + out[0]*3.6, 6, (A[1]+B[1])/2 + out[1]*3.6); c.rotation.y = ang - Math.PI/2; scene.add(c);
        for(const sd of [-6.5, 6.5]){ const pp = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, 6, 8), steelW); pp.position.set((A[0]+B[0])/2 + tx*sd + out[0]*6.3, 3, (A[1]+B[1])/2 + tz*sd + out[1]*6.3); scene.add(pp); }
      }
    });
  }
  // raised stone planters with hedges and pines (gaps left for the entrances)
  {
    const stone = flat(0xd9d6cf, {roughness:.9}), hedgeM = flat(0x3f7a34, {roughness:1}), pineM = flat(0x2f5f32, {roughness:1}), trunkM = flat(0x6b4b35);
    const segs = [];
    for(let i=0;i<n;i++){
      const A = base[i], B = base[(i+1)%n], L = Math.hypot(B[0]-A[0], B[1]-A[1]);
      let nx = (B[1]-A[1])/L, nz = -(B[0]-A[0])/L; const mx = (A[0]+B[0])/2, mz = (A[1]+B[1])/2;
      if(nx*(mx-c0[0]) + nz*(mz-c0[1]) < 0){ nx = -nx; nz = -nz; }
      for(let d=3; d<L-3; d+=7){
        const t = d/L, x = A[0] + (B[0]-A[0])*t + nx*3.2, z = A[1] + (B[1]-A[1])*t + nz*3.2;
        if(HQ_POD.skip && HQ_POD.skip(x, z)) continue;
        if(nx > .3 && Math.abs(t - .5) < .12) continue;              // front entrance
        segs.push({x, z, ang: Math.atan2(B[0]-A[0], B[1]-A[1])});
      }
    }
    const boxG = new THREE.BoxGeometry(2.4, .8, 5.6), hedgeG = new THREE.BoxGeometry(1.9, .7, 5.1), coneG = new THREE.ConeGeometry(1.5, 4.2, 7), trunkG = new THREE.CylinderGeometry(.15, .2, 1.6, 5);
    const IM = (geo, mat, cnt) => { const m = new THREE.InstancedMesh(geo, mat, cnt); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };
    const bxM = IM(boxG, stone, segs.length), hgM = IM(hedgeG, hedgeM, segs.length);
    const pines = segs.filter((_, i) => i % 2 === 0);
    const pnM = IM(coneG, pineM, pines.length), tkM = IM(trunkG, trunkM, pines.length);
    const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), yy = new THREE.Vector3(0,1,0), ss = new THREE.Vector3(1,1,1), vv = new THREE.Vector3();
    segs.forEach((sg, i) => {
      qq.setFromAxisAngle(yy, sg.ang);
      mm.compose(vv.set(sg.x, .4, sg.z), qq, ss); bxM.setMatrixAt(i, mm);
      mm.compose(vv.set(sg.x, 1.05, sg.z), qq, ss); hgM.setMatrixAt(i, mm);
    });
    pines.forEach((sg, i) => {
      mm.compose(vv.set(sg.x, 1.6 + .8 + 2.1, sg.z), qq, ss); pnM.setMatrixAt(i, mm);
      mm.compose(vv.set(sg.x, 1.6 + .8, sg.z), qq, ss); tkM.setMatrixAt(i, mm);
    });
  }
  // forecourt plaza
  const [x0,z0,x1,z1] = bbox(base);
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(x1-x0+30, z1-z0+30), new THREE.MeshStandardMaterial({map:paverTex.clone(), roughness:.95}));
  plaza.material.map.repeat.set((x1-x0+30)/3, (z1-z0+30)/3); plaza.material.map.needsUpdate = true;
  plaza.rotation.x = -Math.PI/2; plaza.position.set((x0+x1)/2, .4, (z0+z1)/2); plaza.receiveShadow = true; scene.add(plaza);
}

/* ================= landmarks =================
   Tri-bowl: three bowls (two small, one big) standing in a reflecting pool, narrow at the foot, flaring out to a flat roof with triangular skylights
   National Museum of World Writing: low earth-covered mass with white ribbon walls looping across the roof like brush strokes, pools inside the loops
   G-Tower: glass tower with an open sky-garden near the top, roof frame + helipad; low wing with sawtooth glass roof */
const cen2 = p => p.reduce((s2,q)=>[s2[0]+q[0]/p.length, s2[1]+q[1]/p.length], [0,0]);
const panelTex = (base, line, gx, gy) => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0,0,w,h); g.strokeStyle = line; g.lineWidth = 2;
  for(let x=0;x<=w;x+=gx){ g.beginPath(); g.moveTo(x,0); g.lineTo(x,h); g.stroke(); }
  for(let y=0;y<=h;y+=gy){ g.beginPath(); g.moveTo(0,y); g.lineTo(w,y); g.stroke(); }
});
{
  const tb = D.buildings.find(b => b.id === TRIBOWL);
  if(tb){
    const lobes = [[77, -204, 24], [63, -255, 13], [41, -233, 11.5]];
    const near = p => lobes.reduce((a, l) => { const d = Math.hypot(p[0]-l[0], p[1]-l[1]) - l[2]; return d < a.d ? {d, l} : a; }, {d:1e9}).l;
    const H = 17, N = 10, rings = [], OPEN = 8;
    // where two bowls meet the wall stops short: an open passage runs underneath (bridge / pool level)
    const neck = p => lobes.filter(l => Math.hypot(p[0]-l[0], p[1]-l[1]) - l[2] < 8).length >= 2;
    for(let k=0;k<=N;k++){
      const t = k/N, f = .3 + .7*Math.pow(Math.sin(t*Math.PI/2), .75), y = .8 + t*(H - .8);
      rings.push(tb.p.map(p => { const l = near(p); const yy = neck(p) ? Math.max(y, OPEN) : y; return [l[0] + (p[0]-l[0])*f, yy, l[1] + (p[1]-l[1])*f]; }));
    }
    const bowlM = new THREE.MeshStandardMaterial({map:panelTex('#eef0f1', '#c9cdd1', 32, 20), roughness:.35, metalness:.25, envMap:envTex, envMapIntensity:.5});
    bowlM.map.wrapS = bowlM.map.wrapT = THREE.RepeatWrapping;
    const m = loft(rings, bowlM, 18, 6); m.userData.hq = 'tribowl'; scene.add(m); pickMeshes.push(m);
    scene.add(capAt(rings[N], H, flat(0xd8dadc, {roughness:.6})));
    { const soffit = capAt(rings[N], OPEN, flat(0xcfd3d6, {roughness:.7, side:THREE.DoubleSide})); soffit.scale.set(.8, .8, 1); soffit.position.x = 66*.2; soffit.position.z = -222*.2; scene.add(soffit); }
    // glass band just under the rim
    scene.add(wallRing(rings[N-1].map((p, i) => { const q = rings[N][i]; return [p[0] + (q[0]-p[0])*.3, 0, p[2] + (q[2]-p[2])*.3]; }), H - 3.2, 1.8, flat(0x3f5f78, {roughness:.1, metalness:.6})));
    // triangular skylights
    const sky = new THREE.InstancedMesh(new THREE.ConeGeometry(1.7, 1.4, 3), flat(0xf7f7f5, {roughness:.3}), 14);
    let n = 0;
    for(const [lx, lz, lr] of lobes) for(let k=0;k<(lr > 20 ? 6 : 4);k++){
      const a = k*2.1 + lx, r = lr*.45*Math.sqrt((k+1)/6);
      tmp.position.set(lx + Math.cos(a)*r, H + .7, lz + Math.sin(a)*r); tmp.rotation.set(0, a, 0); tmp.scale.setScalar(1); tmp.updateMatrix(); sky.setMatrixAt(n++, tmp.matrix);
    }
    sky.count = n; scene.add(sky);
    // dark reflecting pool around the foot
    const pool = new THREE.Mesh(new THREE.ShapeGeometry(shapeOf(convexHull(tb.p).map(p => [p[0] + (p[0]-66)*.1, p[1] + (p[1]+222)*.1]))), new THREE.MeshStandardMaterial({color:0x1f4a44, roughness:.05, metalness:.5, envMap:envTex}));
    pool.rotation.x = -Math.PI/2; pool.position.y = .35; scene.add(pool);
  }
}
{
  const mu = D.buildings.find(b => b.id === MUSEUM);
  if(mu){
    const H = 6.5, ring = mu.p.map(p => [p[0], 0, p[1]]);
    const wallM = new THREE.MeshStandardMaterial({map:panelTex('#d9d6cf', '#c3beb4', 64, 40), roughness:.8});
    const body = loft([ring, ring.map(p => [p[0], H, p[2]])], wallM, 12, 8); body.userData.hq = 'museum'; scene.add(body); pickMeshes.push(body);
    scene.add(capAt(ring, H, flat(0xa9b27a, {roughness:1})));               // earth / dry grass roof (satellite)
    // frame: longest hull edge
    const hull = convexHull(mu.p); let best = 0, ang = 0;
    for(let i=0;i<hull.length;i++){ const A = hull[i], B = hull[(i+1)%hull.length], L = Math.hypot(B[0]-A[0], B[1]-A[1]); if(L > best){ best = L; ang = Math.atan2(B[1]-A[1], B[0]-A[0]); } }
    const ca = Math.cos(ang), sa = Math.sin(ang);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for(const [x, z] of mu.p){ const u = x*ca + z*sa, v = -x*sa + z*ca; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const toW = (u, v) => [u*ca - v*sa, u*sa + v*ca];
    // looping ribbons (prolate trochoids), like strokes of a brush
    const ribbons = [
      {v:.42, a:.022, b:.075, c:.20, loops:6, t0:.05, t1:.95},
      {v:.70, a:.03, b:.06, c:.14, loops:3, t0:.45, t1:.95},
    ];
    const white = flat(0xf5f5f2, {roughness:.5, side:THREE.DoubleSide}), pos = [], poolPts = [];
    for(const R of ribbons){
      const steps = 360, pts = [];
      for(let i=0;i<=steps;i++){
        const th = i/steps*R.loops*Math.PI*2, U = R.t0 + (R.t1 - R.t0)*i/steps;
        const u = u0 + (u1-u0)*(U - R.b*Math.sin(th)*.5), v = v0 + (v1-v0)*(R.v + R.c*Math.cos(th)*.5);
        pts.push(toW(u, v));
        if(i % Math.round(steps/R.loops) === Math.round(steps/R.loops/2)) poolPts.push(toW(u0 + (u1-u0)*U, v0 + (v1-v0)*R.v));
      }
      for(let i=0;i<pts.length-1;i++){
        const A = pts[i], B = pts[i+1]; if(!pip(A[0], A[1], mu.p) || !pip(B[0], B[1], mu.p)) continue;
        const hA = 1.6 + 2.6*(.5 + .5*Math.sin(i*.05)), hB = 1.6 + 2.6*(.5 + .5*Math.sin((i+1)*.05));
        pos.push(A[0],H,A[1], B[0],H,B[1], B[0],H+hB,B[1], A[0],H,A[1], B[0],H+hB,B[1], A[0],H+hA,A[1]);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const rib = new THREE.Mesh(g, white); rib.castShadow = true; scene.add(rib);
    const pm = new THREE.MeshStandardMaterial({color:0x3e6b74, roughness:.05, metalness:.5, envMap:envTex});
    poolPts.forEach(([x, z], i) => { if(i % 2 || !pip(x, z, mu.p)) return; const c = new THREE.Mesh(new THREE.CircleGeometry(4.5, 20), pm); c.rotation.x = -Math.PI/2; c.scale.set(1, 1.5, 1); c.position.set(x, H + .12, z); scene.add(c); });
  }
}
{
  // G-Tower (ArchDaily photos): square tower wrapped in fine horizontal silver / charcoal louvre bands, built as a stack
  // of twisted blocks so every face folds along a diagonal into triangles; big triangular glass facets low on the tower
  // and in the sloping glass crown (29F sky garden, 33F observatory)
  const gt = D.buildings.find(b => b.id === GTOWER);
  if(gt){
    const H = gt.h, c = cen2(gt.p);
    const bandT = canvasTex(64, 256, (g, w, h) => {
      g.fillStyle = '#d3d8dd'; g.fillRect(0, 0, w, h);
      for(let y=0; y<h; y+=8){ g.fillStyle = '#4a5159'; g.fillRect(0, y + 5, w, 3); }      // fine louvre lines
    });
    bandT.wrapS = bandT.wrapT = THREE.RepeatWrapping;
    const bandM = new THREE.MeshStandardMaterial({map: bandT, roughness: .35, metalness: .55, envMap: envTex, envMapIntensity: .6});
    const glassM = new THREE.MeshStandardMaterial({map: panelTex('#5f8fb8', '#dfe8ef', 6, 6), roughness: .05, metalness: .6, envMap: envTex, envMapIntensity: 1.1, emissive: 0xffffff, emissiveMap: litOffice, emissiveIntensity: 0});
    glassM.map.wrapS = glassM.map.wrapT = THREE.RepeatWrapping; emissives.push(glassM);
    // a right-angled square shaft; the signature is the 'axe cuts': triangular wedges chopped into the faces, glazed
    const ringAt = (y, rot, k) => gt.p.map(([x, z]) => [c[0] + (x - c[0])*k, y, c[1] + (z - c[1])*k]);
    const Ht = H - 24, n = gt.p.length, DEPTH = 5;
    const CUTS = [
      [[[.06,.10],[.62,.22],[.06,.40]], [[.94,.58],[.38,.70],[.94,.88]]],
      [[[.94,.30],[.30,.42],[.94,.62]], [[.06,.74],[.55,.84],[.06,.96]]],
      [[[.06,.20],[.70,.30],[.06,.52]], [[.94,.66],[.45,.78],[.94,.94]]],
      [[[.94,.06],[.40,.16],[.94,.36]], [[.06,.50],[.60,.62],[.06,.82]]]];
    const wallM = bandM.clone(); wallM.side = THREE.DoubleSide;
    const dentPos = [];
    for(let i=0;i<n;i++){
      const A = gt.p[i], B = gt.p[(i+1)%n], L = Math.hypot(B[0]-A[0], B[1]-A[1]);
      if(L < 2) continue;
      const dx = (B[0]-A[0])/L, dz = (B[1]-A[1])/L;
      let nx = dz, nz = -dx; const mx = (A[0]+B[0])/2 - c[0], mz = (A[1]+B[1])/2 - c[1];
      if(nx*mx + nz*mz < 0){ nx = -nx; nz = -nz; }
      const cuts = L > 15 ? CUTS[i % CUTS.length] : [];
      const sh = new THREE.Shape([new THREE.Vector2(0,0), new THREE.Vector2(L,0), new THREE.Vector2(L,Ht), new THREE.Vector2(0,Ht)]);
      for(const t of cuts) sh.holes.push(new THREE.Path(t.map(([fu,fv]) => new THREE.Vector2(fu*L, fv*Ht))));
      const g = new THREE.ShapeGeometry(sh), P = g.attributes.position, UV = g.attributes.uv, NO = g.attributes.normal;
      for(let k=0;k<P.count;k++){ const u = P.getX(k), v = P.getY(k);
        P.setXYZ(k, A[0] + dx*u, v, A[1] + dz*u); UV.setXY(k, u/30, v/14); NO.setXYZ(k, nx, 0, nz); }
      // make the front side face outward
      const I = g.index.array, a0 = new THREE.Vector3().fromBufferAttribute(P, I[0]), a1 = new THREE.Vector3().fromBufferAttribute(P, I[1]), a2 = new THREE.Vector3().fromBufferAttribute(P, I[2]);
      const cr = a1.sub(a0).cross(a2.sub(a0));
      if(cr.x*nx + cr.z*nz < 0) for(let k=0;k<I.length;k+=3){ const t = I[k+1]; I[k+1] = I[k+2]; I[k+2] = t; }
      const m = new THREE.Mesh(g, wallM); m.castShadow = m.receiveShadow = true; m.userData.hq = 'gtower'; scene.add(m); pickMeshes.push(m);
      for(const t of cuts){
        const W = t.map(([fu,fv]) => [A[0] + dx*fu*L, fv*Ht, A[1] + dz*fu*L]);
        // wedge: the edge on the face's long side stays flush, the cut deepens toward the apex of the triangle
        const cx = (W[0][0]+W[1][0]+W[2][0])/3, cy = (W[0][1]+W[1][1]+W[2][1])/3, cz = (W[0][2]+W[1][2]+W[2][2])/3;
        const Q = [cx*.4 + W[1][0]*.6 - nx*DEPTH, cy*.4 + W[1][1]*.6, cz*.4 + W[1][2]*.6 - nz*DEPTH];
        for(let k=0;k<3;k++){ const p0 = W[k], p1 = W[(k+1)%3]; dentPos.push(...p0, ...p1, ...Q); }
      }
    }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dentPos, 3)); dg.computeVertexNormals();
    const uvs = []; for(let k=0;k<dentPos.length/3;k++) uvs.push(dentPos[k*3]/6 + dentPos[k*3+2]/6, dentPos[k*3+1]/6); dg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    const dentM = glassM.clone(); dentM.side = THREE.DoubleSide; emissives.push(dentM);
    scene.add(new THREE.Mesh(dg, dentM));
    const rings = [null, null, null, null, ringAt(Ht, 0, 1)];
    const roofCap = capAt(ringAt(Ht, 0, 1), Ht, bandM); if(roofCap) scene.add(roofCap);
    // sloping crown: highest at the corner nearest the sea (west), falling to the opposite corner, glazed triangle on top
    const top = rings[4];
    let hi = 0; top.forEach((p, i) => { if(p[0] - p[2]*.3 < top[hi][0] - top[hi][2]*.3) hi = i; });
    const far = Math.max(...top.map(p => Math.hypot(p[0]-top[hi][0], p[2]-top[hi][2])));
    const crown = top.map(p => [p[0], H - 22*Math.hypot(p[0]-top[hi][0], p[2]-top[hi][2])/far, p[2]]);
    const C = loft([top, crown], bandM, 30, 14); scene.add(C);
    scene.add(slantedCap(crown, glassM));
    // white frame lines along the crown edges and the shaft corners
    const edgeM = flat(0xf1f3f5, {roughness: .4});
    for(let i=0;i<n;i++){
      const A = crown[i], B = crown[(i+1)%n], L = Math.hypot(B[0]-A[0], B[1]-A[1], B[2]-A[2]);
      const e = new THREE.Mesh(new THREE.BoxGeometry(.8, .8, L), edgeM); e.position.set((A[0]+B[0])/2, (A[1]+B[1])/2 + .3, (A[2]+B[2])/2); e.lookAt(B[0], B[1] + .3, B[2]); scene.add(e);
    }
    // glazed lobby with a thin white canopy
    scene.add(wallRing(ringAt(0, 0, 1.005), 0, 6, glassM));
    const can = new THREE.Mesh(new THREE.BoxGeometry(16, .5, 6), edgeM); const e0 = gt.p[0], e1 = gt.p[1];
    can.position.set((e0[0]+e1[0])/2 + (((e0[0]+e1[0])/2) - c[0])*.15, 6.5, (e0[1]+e1[1])/2 + (((e0[1]+e1[1])/2) - c[1])*.15); can.rotation.y = -Math.atan2(e1[1]-e0[1], e1[0]-e0[0]); scene.add(can);
  }
  // low wing: sawtooth glass roof strips
  for(const id of GWING){
    const w = D.buildings.find(b => b.id === id); if(!w) continue;
    const [x0, z0, x1, z1] = bbox(w.p), hull = convexHull(w.p);
    let best = 0, ang = 0;
    for(let i=0;i<hull.length;i++){ const A = hull[i], B = hull[(i+1)%hull.length], L = Math.hypot(B[0]-A[0], B[1]-A[1]); if(L > best){ best = L; ang = Math.atan2(B[1]-A[1], B[0]-A[0]); } }
    const strip = new THREE.MeshStandardMaterial({color:0x8fb2cc, roughness:.05, metalness:.6, envMap:envTex});
    const span = Math.hypot(x1-x0, z1-z0);
    for(let d=-span/2; d<span/2; d+=5){
      const cx = (x0+x1)/2 - Math.sin(ang)*d, cz = (z0+z1)/2 + Math.cos(ang)*d;
      if(!pip(cx, cz, w.p)) continue;
      // length of the chord through the footprint along the long axis
      let L = 0; for(let s2 = 1; s2 < span; s2 += 1){ if(pip(cx + Math.cos(ang)*s2, cz + Math.sin(ang)*s2, w.p) && pip(cx - Math.cos(ang)*s2, cz - Math.sin(ang)*s2, w.p)) L = s2*2; else break; }
      if(L < 4) continue;
      const m = new THREE.Mesh(new THREE.BoxGeometry(L - 1, .25, 4.6), strip); m.position.set(cx, w.h + 1.3, cz); m.rotation.order = 'YXZ'; m.rotation.y = -ang; m.rotation.x = .45; m.castShadow = true; scene.add(m);
    }
  }
}

/* 포스코타워-송도 (POSCO International HQ, 68 floors, 305 m): glass tower that narrows as it rises, faceted sloping crown,
   vertical white fins, glazed lobby with a canopy; POSCO Global R&D Center campus: glass with horizontal sun-shade bands,
   roof gardens, solar panels on the Green Building */
{
  const pt = D.buildings.find(b => b.id === PTOWER);
  if(pt){
    const H = pt.h, c = cen2(pt.p);
    // the north-east side stays tallest; rings shrink towards a point pulled to that side
    const anchor = [c[0] + 8, c[1] - 6];
    const ringAt = (y, k) => pt.p.map(p => [anchor[0] + (p[0]-anchor[0])*k, y, anchor[1] + (p[1]-anchor[1])*k]);
    const rings = [ringAt(0, 1), ringAt(H*.45, .97), ringAt(H*.75, .88), ringAt(H*.9, .78)];
    const glass = new THREE.MeshStandardMaterial({map:panelTex('#4f7898', '#e6edf3', 10, 14), roughness:.06, metalness:.7, envMap:envTex, envMapIntensity:1.1, emissive:0xffffff, emissiveMap:litOffice, emissiveIntensity:0});
    glass.map.wrapS = glass.map.wrapT = THREE.RepeatWrapping; emissives.push(glass);
    const T = loft(rings, glass, 14, 12); T.userData.hq = 'ptower'; scene.add(T); pickMeshes.push(T);
    // sloping crown: high on the anchor side, low on the far side
    const top = rings[3], far = Math.max(...top.map(p => Math.hypot(p[0]-anchor[0], p[2]-anchor[1])));
    const crown = top.map(p => [p[0], H*.9 + (H*.1)*(1 - Math.hypot(p[0]-anchor[0], p[2]-anchor[1])/far*.85), p[2]]);
    const C = loft([top, crown], glass, 14, 12); scene.add(C);
    scene.add(slantedCap(crown, flat(0x9fb4c6, {roughness:.2, metalness:.6, envMap:envTex})));
    // vertical white fins on every corner, full height
    for(let i=0;i<pt.p.length;i++){
      const a0 = rings[0][i], a3 = crown[i], len = Math.hypot(a3[0]-a0[0], a3[1]-a0[1], a3[2]-a0[2]);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(.9, len, .9), flat(0xeef1f4, {roughness:.4}));
      fin.position.set((a0[0]+a3[0])/2, (a0[1]+a3[1])/2, (a0[2]+a3[2])/2);
      fin.lookAt(a3[0], a3[1], a3[2]); fin.rotateX(Math.PI/2); scene.add(fin);
    }
    // mast on the high corner + aviation light
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.35, .6, 22, 8), steel); mast.position.set(anchor[0], H + 11, anchor[1]); scene.add(mast);
    const red = new THREE.Mesh(new THREE.SphereGeometry(.7, 8, 6), new THREE.MeshBasicMaterial({color:0xff3322})); red.position.set(anchor[0], H + 22.5, anchor[1]); scene.add(red);
    // glazed lobby band + canopy facing the street
    scene.add(wallRing(pt.p.map(p => [c[0] + (p[0]-c[0])*1.02, 0, c[1] + (p[1]-c[1])*1.02]), .3, 9, flat(0x223040, {roughness:.15, metalness:.5})));
    const can = new THREE.Mesh(new THREE.BoxGeometry(26, .6, 8), flat(0xeef0f2)); can.position.set(c[0] - 30, 9, c[1] + 10); can.rotation.y = -.45; can.castShadow = true; scene.add(can);
  }
  // R&D campus
  const bandT = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#6f93ae'; g.fillRect(0,0,w,h);
    g.fillStyle = '#9fbbd0'; for(let x=0;x<w;x+=16) g.fillRect(x+1, 0, 14, h);
    g.fillStyle = '#f1f3f5'; g.fillRect(0, 0, w, 18); g.fillRect(0, 64, w, 18);          // white sun-shade bands each floor
  });
  bandT.wrapS = bandT.wrapT = THREE.RepeatWrapping;
  const rndM = new THREE.MeshStandardMaterial({map:bandT, roughness:.2, metalness:.35, envMap:envTex, envMapIntensity:.7});
  for(const id of PRND){
    const b = D.buildings.find(x => x.id === id); if(!b) continue;
    const H = b.h, ring = b.p.map(p => [p[0], 0, p[1]]), c = cen2(b.p);
    const m = loft([ring, ring.map(p => [p[0], H, p[2]])], rndM, 8, 7.4); m.userData.hq = 'posco-rnd'; scene.add(m); pickMeshes.push(m);
    scene.add(capAt(ring, H, flat(0xc9cdd1)));
    scene.add(wallRing(ring, H, 1.2, flat(0xe9ecef, {side:THREE.DoubleSide})));
    // roof garden (R&D center, 인재창조원) or solar panels (Green Building)
    const inner = b.p.map(p => [c[0] + (p[0]-c[0])*.8, 0, c[1] + (p[1]-c[1])*.8]);
    if(id === 523772218){
      const [x0, z0, x1, z1] = bbox(b.p);
      for(let x = x0 + 3; x < x1 - 2; x += 4) for(let z = z0 + 3; z < z1 - 2; z += 3){
        if(!pip(x, z, b.p)) continue;
        const pv = new THREE.Mesh(new THREE.BoxGeometry(3.4, .12, 2.2), flat(0x1f3550, {roughness:.2, metalness:.6})); pv.position.set(x, H + 1, z); pv.rotation.x = -.35; scene.add(pv);
      }
    } else scene.add(capAt(inner, H + .3, flat(0x7aa35a)));
    // glass lobby + white canopy
    scene.add(wallRing(b.p.map(p => [c[0] + (p[0]-c[0])*1.01, 0, c[1] + (p[1]-c[1])*1.01]), .3, 5, flat(0x26323f, {roughness:.15, metalness:.5})));
  }
}

const nearRoad = (() => {
  const G = 25, grid = new Map();
  const put = (x, z, hw) => { const k = Math.floor(x/G)*100000 + Math.floor(z/G); if(!grid.has(k)) grid.set(k, []); grid.get(k).push([x, z, hw]); };
  D.roads.forEach(r => {
    const p = r.p, hw = roadW(r)/2 + (!isMinor(r.k) && !r.k.endsWith('_link') ? 6 : 1);
    for(let k=1;k<p.length;k++){
      const n = Math.ceil(Math.hypot(p[k][0]-p[k-1][0], p[k][1]-p[k-1][1])/5);
      for(let t=0;t<=n;t++) put(p[k-1][0]+(p[k][0]-p[k-1][0])*t/n, p[k-1][1]+(p[k][1]-p[k-1][1])*t/n, hw);
    }
  });
  D.walks.forEach(w => {
    const p = w.p;
    for(let k=1;k<p.length;k++){
      const n = Math.ceil(Math.hypot(p[k][0]-p[k-1][0], p[k][1]-p[k-1][1])/4);
      for(let t=0;t<=n;t++) put(p[k-1][0]+(p[k][0]-p[k-1][0])*t/n, p[k-1][1]+(p[k][1]-p[k-1][1])*t/n, 1.8);
    }
  });
  return (x, z, m=0) => {
    const gx = Math.floor(x/G), gz = Math.floor(z/G);
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++){
      const l = grid.get((gx+i)*100000 + gz+j);
      if(l) for(const [px,pz,hw] of l) if((px-x)*(px-x) + (pz-z)*(pz-z) < (hw+m)*(hw+m)) return true;
    }
    return false;
  };
})();
/* ================= building detail across Songdo: storefront glass, canopies, parapets, fins,
   apartment balconies + rooftop crowns, shop signboards on every floor of commercial (상가) buildings ================= */
{
  const hqc = [0, 0], R = Infinity;
  const store = newAcc(), parapet = newAcc(), canopy = newAcc(), fins = newAcc();
  const balc = newAcc(), crown = newAcc(), pilot = newAcc();
  const addWall = (acc, A, B, y0, y1, nx, nz, off, uS) => {
    const ax = A[0] + nx*off, az = A[1] + nz*off, bx = B[0] + nx*off, bz = B[1] + nz*off, L = Math.hypot(B[0]-A[0], B[1]-A[1]);
    const b0 = acc.pos.length/3;
    acc.pos.push(ax,y0,az, bx,y0,bz, bx,y1,bz, ax,y1,az);
    for(let k=0;k<4;k++) acc.nor.push(nx, 0, nz);
    acc.uv.push(0,0, L/uS,0, L/uS,(y1-y0)/uS, 0,(y1-y0)/uS);
    acc.idx.push(b0, b0+1, b0+2, b0, b0+2, b0+3);
  };
  const addFlat = (acc, A, B, nx, nz, y, d0, d1) => {
    const b0 = acc.pos.length/3;
    for(const [P2, o] of [[A, d0], [B, d0], [B, d1], [A, d1]]){ acc.pos.push(P2[0] + nx*o, y, P2[1] + nz*o); acc.nor.push(0,1,0); acc.uv.push(0,0); }
    acc.idx.push(b0, b0+1, b0+2, b0, b0+2, b0+3);
  };
  // tall vertical signboard sticking straight out of the facade (text runs down the board)
  const vSign = (acc, x, z, hgt, nx, nz) => {
    const b0 = acc.pos.length/3, y0 = 6, y1 = Math.max(y0 + 4, hgt), w = 1.3, u = Math.random()*8;
    acc.pos.push(x, y0, z, x + nx*w, y0, z + nz*w, x + nx*w, y1, z + nz*w, x, y1, z);
    for(let k=0;k<4;k++) acc.nor.push(-nz, 0, nx);
    acc.uv.push(u, .75, u, 1, u + (y1-y0)/36, 1, u + (y1-y0)/36, .75);
    acc.idx.push(b0, b0+1, b0+2, b0, b0+2, b0+3);
  };
  // one shop front per bay (about 5 m); rows of the atlas: 0 shops, 1 office lobbies, 2 flats
  const addStore = (A, B, H, nx, nz, row, b, e) => {
    const L = Math.hypot(B[0]-A[0], B[1]-A[1]), n = Math.max(1, Math.round(L/5)), dx = (B[0]-A[0])/n, dz = (B[1]-A[1])/n, flip = (dx*nz - dz*nx) < 0;
    let k = Math.abs(Math.round(A[0]*7.3 + A[1]*3.1 + e*5));
    for(let i=0;i<n;i++){
      k = (k*5 + 3 + i) % 97; const c = k % 8, u0 = c/8 + .0006, u1 = (c+1)/8 - .0006, v1 = 1 - row/3 - .001, v0 = v1 - 1/3 + .002, [ua, ub] = flip ? [u1, u0] : [u0, u1], q = store.pos.length/3;
      const ax = A[0] + dx*i + nx*.12, az = A[1] + dz*i + nz*.12, bx = ax + dx, bz = az + dz;
      store.pos.push(ax,.4,az, bx,.4,bz, bx,H,bz, ax,H,az); for(let r=0;r<4;r++) store.nor.push(nx, 0, nz);
      store.uv.push(ua,v0, ub,v0, ub,v1, ua,v1); store.idx.push(q, q+1, q+2, q, q+2, q+3);
      fronts.push([ax, az, dx, dz, nx, nz, H, row, c, b.id + ':' + e]);
    }
  };
  // landscaped buffer between building and street: lawn strip, low hedge and shrubs along every ground-level facade
  const lawn = newAcc(), hedges = [], shrubs = [];
  const signedEdge = new Set((D.signs || []).filter(q => q[5] < 5.7).map(q => q[11] + ':' + q[12]));      // fronts whose real ground-floor boards are known get no stock canopy over them
  for(const b of D.buildings){
    if(isHQ(b.id) || isPavilion(b) || isHanok(b) || isLandmark(b) || b.h < 6) continue;
    const bb = bbox(b.p), cx = (bb[0]+bb[2])/2, cz = (bb[1]+bb[3])/2;
    if(Math.hypot(cx - hqc[0], cz - hqc[1]) > R) continue;
    const resi = /apartments|residential/.test(b.k || ''), mh = b.mh || 0;
    const shopsyB = !resi && (b.k === 'commercial' || b.k === 'retail' || (b.k === 'yes' && b.h < 40));
    for(let i=0;i<b.p.length;i++){
      const A = b.p[i], B = b.p[(i+1)%b.p.length], L = Math.hypot(B[0]-A[0], B[1]-A[1]);
      if(L < 2) continue;
      let nx = (B[1]-A[1])/L, nz = -(B[0]-A[0])/L;
      const mx = (A[0]+B[0])/2, mz = (A[1]+B[1])/2;
      if(pip(mx + nx*.5, mz + nz*.5, b.p)){ nx = -nx; nz = -nz; }
      // parapet on every roof
      addWall(parapet, A, B, b.h, b.h + 1.1, nx, nz, .05, 4);
      addWall(parapet, A, B, b.h, b.h + 1.1, -nx, -nz, .3, 4);
      addFlat(parapet, A, B, nx, nz, b.h + 1.1, -.3, .05);
      if(mh > 0) continue;
      // buffer landscaping (skips faces that sit right on a road or in the water)
      if(L > 5 && !shopsyB){
        const ox = mx + nx*4, oz = mz + nz*4;
        if(!nearRoad(ox, oz, 0) && !inWater(ox, oz) && !inBuilding(ox, oz, 0)){
          addFlat(lawn, A, B, nx, nz, .62, 1.2, 5.2);
          for(let d=1.5; d<L-1; d+=2.2){ const t = d/L; hedges.push([A[0] + (B[0]-A[0])*t + nx*5.6, A[1] + (B[1]-A[1])*t + nz*5.6, Math.atan2(B[0]-A[0], B[1]-A[1])]); }
          for(let d=3; d<L-2; d+=rnd(4, 8)){ const t = d/L; shrubs.push([A[0] + (B[0]-A[0])*t + nx*rnd(2, 4), A[1] + (B[1]-A[1])*t + nz*rnd(2, 4), rnd(.6, 1.3)]); }
        }
      }
      // street level: shop glass + canopy on commercial / office, lobby band on flats
      if(L > 6){
        addStore(A, B, resi ? 4 : Math.min(5.5, b.h - .5), nx, nz, signedEdge.has(b.id + ':' + i) ? 0 : resi ? 2 : b.h > 40 || !shopsyB ? 1 : 0, b, i);
        if(!resi && L > 10 && !signedEdge.has(b.id + ':' + i)) addFlat(canopy, A, B, nx, nz, 5.6, 0, 2.2);
      }
      // apartments: balcony slabs + glass railings on every floor (one see-through layer 0.9 m off the wall),
      // a tall rooftop crown frame, and a recessed ground-floor lobby band
      if(resi && b.h > 20 && L > 7){
        if(FACADE[b.id] && /scaleGlass|blueBand/.test(FACADE[b.id].s)) addWall(balc, A, B, 3.2, b.h - 1.5, nx, nz, .9, 2.9);
        addWall(crown, A, B, b.h + 1.1, b.h + 5.5, nx, nz, .05, 5.5);
        addWall(pilot, A, B, .4, 3.2, nx, nz, -.6, 6);
      }
      // vertical fins on taller office/hotel facades
      if(!resi && b.h > 40 && L > 12){
        for(let d=3; d<L-2; d+=6){
          const t = d/L, x = A[0] + (B[0]-A[0])*t, z = A[1] + (B[1]-A[1])*t;
          addWall(fins, [x - nz*0 , z], [x + nx*.6, z + nz*.6], 6, b.h, -nz, nx, 0, 8);
        }
      }
    }
  }
  const balcT = canvasTex(64, 128, (g, w, h) => {
    g.clearRect(0,0,w,h);
    g.fillStyle = 'rgba(246,247,248,1)'; g.fillRect(0, h-22, w, 22);                    // slab edge
    g.fillStyle = 'rgba(120,160,190,.75)'; g.fillRect(0, h-62, w, 40);                 // glass railing
    g.fillStyle = 'rgba(250,251,252,1)'; g.fillRect(0, h-66, w, 4);                    // handrail
    g.fillStyle = 'rgba(220,224,228,1)'; g.fillRect(0, 0, 3, h);                       // divider between units
  });
  balcT.wrapS = balcT.wrapT = THREE.RepeatWrapping;
  const crownT = canvasTex(128, 64, (g, w, h) => {
    g.clearRect(0,0,w,h); g.fillStyle = '#eceff2';
    g.fillRect(0, 0, w, 8); g.fillRect(0, h-6, w, 6); for(let x=0;x<w;x+=16) g.fillRect(x, 0, 5, h);
  });
  crownT.wrapS = crownT.wrapT = THREE.RepeatWrapping;
  const pilotT = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#3a4450'; g.fillRect(0,0,w,h); g.fillStyle = '#8a9fb2'; for(let x=2;x<w;x+=16) g.fillRect(x, 4, 12, h-6); });
  pilotT.wrapS = pilotT.wrapT = THREE.RepeatWrapping;
  accMesh(balc, new THREE.MeshStandardMaterial({map:balcT, transparent:true, alphaTest:.05, roughness:.5, side:THREE.DoubleSide, depthWrite:false}));
  accMesh(crown, new THREE.MeshStandardMaterial({map:crownT, transparent:true, alphaTest:.3, roughness:.6, side:THREE.DoubleSide}));
  accMesh(pilot, flat(0xffffff, {map:pilotT, roughness:.3}));
  // ---- real shop signs only: every shop read off Kakao map or named in OpenStreetMap gets its own board,
  //      on the facade of the building it sits in (or the nearest facade within 25 m), at its floor
  {
    const clean = n => n.replace(/\(주\)|㈜/g, '').replace(/\s*\([A-Za-z][^)]*\)/g, '').replace(/\s+/g, ' ').trim();
    const BRAND = [[/스타벅스|starbucks/i,'#00704a','#ffffff'],[/^CU$|씨유/i,'#652f8d','#a3d14a'],[/GS25|GS슈퍼/i,'#00a0e0','#ffffff'],[/세븐일레븐|7-?eleven/i,'#ffffff','#008061'],
      [/이마트24|emart24/i,'#ffb81c','#333333'],[/파리바게/,'#123a7a','#ffffff'],[/뚜레쥬르/,'#ffffff','#1a6e3a'],[/맥도날드|mcdonald/i,'#da291c','#ffc72c'],[/버거킹|burger king/i,'#d62300','#ffe9c7'],
      [/롯데리아/,'#e60012','#ffffff'],[/투썸/,'#c8102e','#ffffff'],[/이디야|ediya/i,'#1a2a6c','#ffffff'],[/할리스|hollys/i,'#a6192e','#ffffff'],[/배스킨|baskin/i,'#f0609e','#ffffff'],
      [/던킨|dunkin/i,'#ff671f','#ffffff'],[/다이소/,'#e60012','#ffffff'],[/올리브영/,'#9acd32','#222222'],[/국민은행|KB국민/,'#ffbc00','#4d4639'],[/신한/,'#0046ff','#ffffff'],
      [/우리은행/,'#0067ac','#ffffff'],[/하나은행|KEB/,'#008485','#ffffff'],[/농협|NH/,'#1fa23a','#ffd400'],[/기업은행|IBK/,'#004ea2','#ffffff'],[/메가.?커피|mega.?coffee/i,'#ffd400','#3b2a1a'],
      [/컴포즈/,'#ffd200','#222222'],[/빽다방/,'#ffd400','#1c3f94'],[/홈플러스|homeplus/i,'#e2001a','#ffffff'],[/이마트/,'#ffd400','#333333'],[/롯데마트|롯데슈퍼/,'#e60012','#ffffff'],
      [/CGV/,'#e71a0f','#ffffff'],[/코스트코|costco/i,'#e31837','#ffffff'],[/탐앤탐스|tom n toms/i,'#7b1e23','#ffffff'],[/서브웨이|subway/i,'#008c15','#ffc600'],[/교촌/,'#1b1b1b','#d4a017']];
    const CATC = {restaurant:'#b5352b', cafe:'#5d4037', fast_food:'#d84315', convenience:'#1565c0', bank:'#0d3b66', pharmacy:'#2e7d32', bakery:'#8d6e63', clothes:'#263238',
      hairdresser:'#6a1b9a', internet_cafe:'#37474f', hospital:'#00695c', clinic:'#00796b', doctors:'#00796b', dentist:'#00838f', pub:'#4e342e', bar:'#311b92',
      supermarket:'#c62828', ice_cream:'#ec407a', estate_agent:'#455a64', fuel:'#e65100', laundry:'#0277bd'};
    const BIG = /supermarket|department_store|mall|cinema|wholesale|hospital|fuel/;
    const bl = D.buildings.filter(b => b.h >= 3.5 && !isHQ(b.id)).map(b => ({b, bb: bbox(b.p)}));
    // museums, halls, schools, churches and public offices carry no shop boards
    const PUBLIC_K = /^(school|university|college|church|temple|public|civic|government|kindergarten|train_station|fire_station)$/, PUBLIC_N = /박물관|역사관|문화관|전시관|미술관|도서관|기념관|공연|트라이볼|아트센터|소방서|안전센터|경찰|행정복지|초등학교|중학교|고등학교|대학|교회|성당|체육관|정$/;
    const flatsB = b => /apartments|residential/.test(b.k || '');      // blocks of flats: boards go in front of the balcony glass, over the arcade
    const byIdB = new Map(D.buildings.map(b => [b.id, b]));
    const used = new Map();                                  // facade edge -> occupied [t0, t1] intervals (metres)
    const items = [];
    // boards read off the street photographs: exact place, storey, size and colours
    for(const [x, z, nx, nz, W, y0, H, name, bg, fg, kind, id, i] of D.signs || []){
      const b = byIdB.get(id); if(!b || isHQ(id) || PUBLIC_K.test(b.k) || PUBLIC_N.test(b.n || '')) continue;
      const A = b.p[i], B = b.p[(i+1)%b.p.length], L = Math.hypot(B[0]-A[0], B[1]-A[1]), ex = (B[0]-A[0])/L, ez = (B[1]-A[1])/L, s = (x-A[0])*ex + (z-A[1])*ez, key = id + ':' + i;
      items.push({name, bg, fg, A, ex, ez, nx, nz, L, s, b, key, kind, W, y0, H});
      (used.get(key) || used.set(key, []).get(key)).push({y: y0, h: H, s0: s - W/2, s1: s + W/2});
    }
    for(const [px, pz, name0, cat, lv] of D.pois || []){
      const name = clean(name0); if(!name || /주차장|공구$/.test(name)) continue;
      let best = null;
      for(const {b, bb} of bl){
        if(px < bb[0] - 25 || px > bb[2] + 25 || pz < bb[1] - 25 || pz > bb[3] + 25) continue;
        const inside = pip(px, pz, b.p), n = b.p.length;
        for(let i=0;i<n;i++){
          const A = b.p[i], B = b.p[(i+1)%n], ex = B[0]-A[0], ez = B[1]-A[1], L = Math.hypot(ex, ez); if(L < 3) continue;
          const t = clamp(((px-A[0])*ex + (pz-A[1])*ez)/(L*L), 0, 1), qx = A[0] + ex*t, qz = A[1] + ez*t;
          let d = Math.hypot(px - qx, pz - qz); if(!inside) d += 2;      // prefer the building the shop is mapped inside
          if(d < 25 && (!best || d < best.d)){ let ox = ez/L, oz = -ex/L; if(pip((A[0]+B[0])/2 + ox*.6, (A[1]+B[1])/2 + oz*.6, b.p)){ ox = -ox; oz = -oz; } if(inBuilding(qx + ox*1.5, qz + oz*1.5)) d = 99; }
          if(d < 25 && (!best || d < best.d)) best = {d, b, i, A, B, L, t};
        }
      }
      if(!best) continue;
      if(PUBLIC_K.test(best.b.k) || PUBLIC_N.test(best.b.n || '')) continue;
      const {b, A, B, L} = best, ex = (B[0]-A[0])/L, ez = (B[1]-A[1])/L;
      let nx = ez, nz = -ex; const mx = (A[0]+B[0])/2, mz = (A[1]+B[1])/2;
      if(pip(mx + nx*.6, mz + nz*.6, b.p)){ nx = -nx; nz = -nz; }
      const brand = BRAND.find(r => r[0].test(name)), big = BIG.test(cat);
      items.push({name, bg: brand ? brand[1] : (CATC[cat] || '#37474f'), fg: brand ? brand[2] : '#ffffff', A, ex, ez, nx, nz, L, s: best.t*L, b, lv, big, key: b.id + ':' + best.i});
    }
    // atlas: one cell per sign, packed in rows
    const CW = 2048, CH = 4096, RH = 48;
    let cx = 0, cy = 0, page = 0;
    const meas = document.createElement('canvas').getContext('2d');
    meas.font = '700 30px "Noto Sans KR", "Malgun Gothic", sans-serif';
    for(const it of items){
      const w = it.W ? Math.round(clamp(it.W/it.H*RH, 36, 480)) : Math.min(345, Math.ceil(meas.measureText(it.name).width)) + 30;
      if(cx + w > CW){ cx = 0; cy += RH; } if(cy + RH > CH){ cy = 0; page++; }
      it.page = page; it.cell = [cx, cy, w]; cx += w;
    }
    for(let pg=0; pg<=page; pg++){
    const atlas = canvasTex(CW, CH, (g) => {
      g.clearRect(0, 0, CW, CH); g.font = meas.font; g.textBaseline = 'middle'; g.textAlign = 'center';
      for(const it of items){ if(it.page !== pg) continue; const [x, y, w] = it.cell;
        g.fillStyle = it.bg;
        if(it.W){       // as photographed: the lettering fills the board it was measured on
          g.fillRect(x, y, w, RH); g.fillStyle = it.fg; const tw = g.measureText(it.name).width, k = Math.min(1.25, (w - 8)/tw);
          g.save(); g.translate(x + w/2, y + RH/2 + 1); g.scale(k, Math.max(k, Math.min(1.25, k*1.6))); g.fillText(it.name, 0, 0); g.restore(); continue; }
        g.fillRect(x + 2, y + 3, w - 4, RH - 6);
        g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + 2, y + RH - 7, w - 4, 4);
        g.fillStyle = it.fg; g.fillText(it.name, x + w/2, y + RH/2 - 1, w - 16); }
    });
    atlas.anisotropy = 8;
    const acc = newAcc();
    for(const it of items){
      if(it.page !== pg) continue;
      const [cx0, cy0, cw] = it.cell, sc = it.big ? 2.6 : 1;
      let H = it.H || 1.5*sc, W = it.W || cw/RH*1.5*sc;
      if(!it.W && W > it.L*.95){ const k = it.L*.95/W; W *= k; H *= k; }
      // floor: ground-floor fascia ~4 m, upper floors every 4 m; big stores near the roofline
      let y0 = it.W ? it.y0 : it.big ? Math.max(4, Math.min(it.b.h - H - 1, 12)) : it.lv > 0 ? it.lv*4 + 2.6 : Math.min(flatsB(it.b) ? 3.3 : 5.75, it.b.h - H - .3);
      // keep signs on one facade from overlapping: slide sideways, else stack one row up
      const occ = used.get(it.key) || used.set(it.key, []).get(it.key);
      let s0 = it.W ? it.s - W/2 : clamp(it.s - W/2, .2, it.L - W - .2);
      for(let tries = 0; !it.W && tries < 14; tries++){
        const hit = occ.find(o => y0 < o.y + o.h + .1 && y0 + H > o.y - .1 && s0 < o.s1 + .4 && s0 + W > o.s0 - .4);
        if(!hit) break;
        if(hit.s1 + .4 + W < it.L - .2) s0 = hit.s1 + .4; else { y0 += H + .5; s0 = clamp(it.s - W/2, .2, it.L - W - .2); }
      }
      if(!it.W && y0 + H > it.b.h + .2){ it.skip = true; continue; }
      if(!it.W) occ.push({y: y0, h: H, s0, s1: s0 + W});
      const off = flatsB(it.b) && y0 + H > 3.2 ? 1.04 : it.kind && it.kind !== 'box' ? .2 : .32, ax = it.A[0] + it.ex*s0 + it.nx*off, az = it.A[1] + it.ez*s0 + it.nz*off, bx = ax + it.ex*W, bz = az + it.ez*W;
      // text must read left-to-right from outside: run the quad so its u axis points to the viewer's right
      const flip = (it.ex*it.nz - it.ez*it.nx) < 0;
      const [Lx, Lz, Rx, Rz] = flip ? [bx, bz, ax, az] : [ax, az, bx, bz];
      const b0 = acc.pos.length/3, u0 = cx0/CW, u1 = (cx0 + cw)/CW, v1 = 1 - cy0/CH, v0 = 1 - (cy0 + RH)/CH;
      acc.pos.push(Lx, y0, Lz, Rx, y0, Rz, Rx, y0 + H, Rz, Lx, y0 + H, Lz);
      for(let k=0;k<4;k++) acc.nor.push(it.nx, 0, it.nz);
      acc.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      acc.idx.push(b0, b0+1, b0+2, b0, b0+2, b0+3);
      // sign box depth: a thin dark backing so the board reads as a 3D fascia box
      const d0 = acc.pos.length/3, bk = .3;
      acc.pos.push(Lx, y0 - .05, Lz, Rx, y0 - .05, Rz, Rx - it.nx*bk, y0 - .05, Rz - it.nz*bk, Lx - it.nx*bk, y0 - .05, Lz - it.nz*bk);
      for(let k=0;k<4;k++) acc.nor.push(0, -1, 0);
      for(let k=0;k<4;k++) acc.uv.push(u0 + .0005, v0 + .0005);
      acc.idx.push(d0, d0+2, d0+1, d0, d0+3, d0+2);
    }
    const mat = new THREE.MeshStandardMaterial({map: atlas, roughness: .45, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1});
    emissives.push(mat); mat.userData.day = .28;      // boards keep their colour in the shade
    accMesh(acc, mat);
    }
    window.__shopSigns = items.filter(i => !i.skip).length;
  }
  const lawnT = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#8cbf63'; g.fillRect(0,0,w,h); for(let i=0;i<300;i++){ g.fillStyle = `rgba(40,90,20,${Math.random()*.15})`; g.fillRect(Math.random()*w, Math.random()*h, 2, 3); } });
  accMesh(lawn, flat(0xffffff, {map:lawnT, roughness:1, side:THREE.DoubleSide}));
  if(hedges.length){
    const hm = new THREE.InstancedMesh((() => { const g = new THREE.BoxGeometry(.9, .9, 2.24, 1, 2, 1), U = g.attributes.uv, P = g.attributes.position, c = [];
      for(let i=0;i<U.count;i++){ const wide = Math.abs(g.attributes.normal.getX(i)) > .5 ? 1 : .42; U.setXY(i, .54 + U.getX(i)*.42*wide, .05 + U.getY(i)*.42); const v = .55 + (P.getY(i) + .45)*.5; c.push(v*.62, v*.95, v*.5); }
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; })(), FOLIAGE.material('broad'), hedges.length);
    hedges.forEach(([x, z, a], i) => { tmp.position.set(x, 1.05, z); tmp.rotation.set(0, a, 0); tmp.scale.set(1, rnd(.85, 1.1), 1); tmp.updateMatrix(); hm.setMatrixAt(i, tmp.matrix); hm.setColorAt(i, col.setRGB(.8, .8, .8).multiplyScalar(rnd(.85, 1.05))); });
    hm.castShadow = true; scene.add(hm);
  }
  if(shrubs.length){
    const sm = new THREE.InstancedMesh(FOLIAGE.crown([[0,0,0,.68],[.4,-.12,.22,.42],[-.34,-.08,-.26,.44]], .85, 24, .62, 0, .84), FOLIAGE.material('broad'), shrubs.length);
    shrubs.forEach(([x, z, sc], i) => { tmp.position.set(x, .6 + .6*sc, z); tmp.rotation.set(0, sc*7, 0); tmp.scale.set(sc*1.3, sc, sc*1.3); tmp.updateMatrix(); sm.setMatrixAt(i, tmp.matrix);
      if(Math.random() < .12) col.setHSL(rnd(.9, .98), .42, rnd(.5, .62)); else col.setHSL(rnd(.23, .3), rnd(.28, .4), rnd(.28, .4)); sm.setColorAt(i, col); });
    sm.castShadow = true; scene.add(sm);
  }
  const shopTex = shopAtlas(canvasTex, innerWidth < 640 ? 2048 : 4096);
  const shopM = new THREE.MeshStandardMaterial({map:shopTex, roughness:.35, metalness:.1, envMap:envTex, envMapIntensity:.45, emissive:0xffc98a, emissiveMap:shopTex, emissiveIntensity:0, side:THREE.DoubleSide});
  emissives.push(shopM);
  accMesh(store, shopM);
  accMesh(parapet, flat(0xd5d8dc, {side:THREE.DoubleSide}));
  accMesh(canopy, flat(0xeef0f2, {side:THREE.DoubleSide}), true);
  accMesh(fins, flat(0xe4e7ea, {side:THREE.DoubleSide}), true);
}

/* ================= trees ================= */
const trees = [];
// events (sites from the Kakao map labels 잔디광장 / UN광장): open lawn kept clear of trees
const EVENTS = [
  {k:'concert', name:'버스킹 공연', x:347, z:-157, r:26, h0:12, h1:22, face:-2.5},
  {k:'market', name:'플리마켓', x:416, z:55, r:24, h0:10, h1:19, face:.6},
];
const inEvent = (x, z) => EVENTS.some(e => Math.hypot(x - e.x, z - e.z) < e.r + 4);
const MAXTREES = 95000;
/* ================= Central Park terrain: grassy mounds and hills (paths, water and buildings kept clear) ================= */
const MOUNDS = [];
{
  const parks = greenList.filter(g => g.n && /센트럴파크|조각파크|산책정원|테라스정원/.test(g.n));
  const wg = new Map(), key = (x, z) => Math.floor(x/20)*100000 + Math.floor(z/20);
  D.walks.forEach(w => { for(let i=0;i<w.p.length-1;i++){ const a = w.p[i], b = w.p[i+1], L = Math.hypot(b[0]-a[0], b[1]-a[1]);
    for(let d=0; d<=L; d+=3){ const x = a[0] + (b[0]-a[0])*d/(L||1), z = a[1] + (b[1]-a[1])*d/(L||1), k = key(x, z); (wg.get(k) || wg.set(k, []).get(k)).push([x, z]); } } });
  const nearWalk = (x, z, r) => { const gx = Math.floor(x/20), gz = Math.floor(z/20), n = Math.ceil(r/20);
    for(let i=-n;i<=n;i++) for(let j=-n;j<=n;j++){ const l = wg.get((gx+i)*100000 + gz+j); if(l) for(const [px, pz] of l) if((px-x)**2 + (pz-z)**2 < r*r) return true; } return false; };
  for(const g of parks){
    const [x0, z0, x1, z1] = bbox(g.p), want = Math.min(14, Math.ceil((x1-x0)*(z1-z0)/9000));
    let made = 0;
    for(let t=0; t<want*40 && made < want; t++){
      const r = rnd(14, 34), x = rnd(x0, x1), z = rnd(z0, z1);
      if(!pip(x, z, g.p) || nearWalk(x, z, r + 2) || inBuilding(x, z, r) || nearRoad(x, z, r)) continue;
      let ok = true;
      for(let k=0;k<10 && ok;k++){ const a = k/10*Math.PI*2, px = x + Math.cos(a)*(r+3), pz = z + Math.sin(a)*(r+3); if(inWater(px, pz) || !pip(px, pz, g.p)) ok = false; }
      if(!ok || MOUNDS.some(m => Math.hypot(m.x - x, m.z - z) < m.r + r)) continue;
      MOUNDS.push({x, z, r, h: rnd(2.2, Math.min(7, r*.22))}); made++;
    }
  }
  const prof = []; for(let i=0;i<=12;i++){ const u = i/12; prof.push(new THREE.Vector2(u, (Math.cos(u*Math.PI) + 1)/2)); }
  const lg = new THREE.LatheGeometry(prof.reverse(), 24), mm = new THREE.InstancedMesh(lg, flat(AREA.park.c), Math.max(1, MOUNDS.length));
  mm.count = MOUNDS.length;
  MOUNDS.forEach((m, i) => { tmp.position.set(m.x, AREA.park.y, m.z); tmp.rotation.set(0, 0, 0); tmp.scale.set(m.r, m.h, m.r); tmp.updateMatrix(); mm.setMatrixAt(i, tmp.matrix); });
  mm.receiveShadow = true; mm.castShadow = true; scene.add(mm);
}
const groundH = (x, z) => { let h = 0; for(const m of MOUNDS){ const d = Math.hypot(x - m.x, z - m.z); if(d < m.r) h = Math.max(h, m.h*(Math.cos(d/m.r*Math.PI) + 1)/2); } return h; };
// park walks traced from imagery where OSM has none (merged 1.5 m cells)
const onPPath = (() => {
  const g = new Set(), C = 3;
  for(const [x0, z0, x1, z1] of D.ppaths || []) for(let x = x0; x <= x1; x += C) g.add(Math.floor(x/C)*100000 + Math.floor(z0/C));
  return (x, z) => { const gx = Math.floor(x/C), gz = Math.floor(z/C); for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) if(g.has((gx+i)*100000 + gz+j)) return true; return false; };
})();
if(D.ppaths && D.ppaths.length){
  const acc = newAcc();
  for(const [x0, z0, x1, z1] of D.ppaths){ const b0 = acc.pos.length/3;
    acc.pos.push(x0, .23, z0, x0, .23, z1, x1, .23, z1, x1, .23, z0); for(let k=0;k<4;k++) acc.nor.push(0,1,0);
    acc.uv.push(x0/4, z0/4, x0/4, z1/4, x1/4, z1/4, x1/4, z0/4); acc.idx.push(b0, b0+1, b0+2, b0, b0+2, b0+3); }
  accMesh(acc, new THREE.MeshStandardMaterial({map: paverTex, color: 0xe8e2d6, roughness: .95}));
}
const okTreeLite = (x, z) => !inWater(x, z) && !inBuilding(x, z, 2) && !nearRoad(x, z, 1.5) && !onPPath(x, z);
const okTree = (x, z) => !inWater(x, z) && !inBuilding(x, z, 2) && !inLot(x, z) && !nearRoad(x, z, 1.5) && !onPPath(x, z);
for(const [x, z] of D.trees || []) trees.push([x, z, rnd(.8, 1.1), 0]);
// Central Park first: dense groves (pines on the mounds, broadleaf and zelkova around the lawns), kept off paths and water
{
  const wg = new Map(), K = (x, z) => Math.floor(x/10)*100000 + Math.floor(z/10);
  D.walks.forEach(w => { for(let i=0;i<w.p.length-1;i++){ const a = w.p[i], b = w.p[i+1], L = Math.hypot(b[0]-a[0], b[1]-a[1]) || 1;
    for(let d=0; d<=L; d+=2){ const x = a[0] + (b[0]-a[0])*d/L, z = a[1] + (b[1]-a[1])*d/L, k = K(x, z); (wg.get(k) || wg.set(k, []).get(k)).push([x, z, (w.w || 3)/2]); } } });
  const nearWalk = (x, z) => { const gx = Math.floor(x/10), gz = Math.floor(z/10);
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++){ const l = wg.get((gx+i)*100000 + gz+j); if(l) for(const [px, pz, hw] of l) if((px-x)**2 + (pz-z)**2 < (hw + 2.2)**2) return true; } return false; };
  const parks = greenList.filter(g => g.n && /센트럴파크|조각파크|산책정원|테라스정원|토끼섬|꽃사슴/.test(g.n));
  for(const g of parks){
    const [x0, z0, x1, z1] = g.b || (g.b = bbox(g.p)), area = (x1-x0)*(z1-z0);
    // grove centres, then trees scattered around them (open lawns stay open)
    const groves = Math.ceil(area/2600);
    for(let k=0; k<groves && trees.length < MAXTREES; k++){
      const gx = rnd(x0, x1), gz = rnd(z0, z1); if(!pip(gx, gz, g.p)) continue;
      const kind = Math.random() < .3 ? 1 : Math.random() < .5 ? 2 : 0, r = rnd(10, 26), n = Math.round(r*r*.07);
      for(let t=0; t<n; t++){
        const a = Math.random()*Math.PI*2, d = Math.sqrt(Math.random())*r, x = gx + Math.cos(a)*d, z = gz + Math.sin(a)*d;
        if(!pip(x, z, g.p) || !okTreeLite(x, z) || nearWalk(x, z)) continue;
        trees.push([x, z, rnd(.8, 1.35), Math.random() < .8 ? kind : (kind + 1) % 3]);
      }
    }
    // single trees lining the paths
    D.walks.forEach((w, i) => {
      if(w.br) return; const path = walkPaths[i]; if(path.len < 15) return;
      const mid = at(path, path.len/2, 0); if(!pip(mid.x, mid.z, g.p)) return;
      for(let s2 = 5; s2 < path.len - 3; s2 += 11) for(const sd of [-1, 1]){
        const q2 = at(path, s2, sd*((w.w || 3)/2 + 3)); if(okTreeLite(q2.x, q2.z) && !nearWalk(q2.x, q2.z)) trees.push([q2.x, q2.z, rnd(.85, 1.1), 2]);
      }
    });
  }
}
for(const v of verges){
  const path = roadPaths[v.i];
  const mp = path.pts[Math.floor(path.pts.length/2)], far = Math.hypot(mp[0], mp[1]) > 2200;
  for(let s = v.t0 + 4; s < path.len - v.t1 - 4 && trees.length < MAXTREES; s += far ? 13 : 9){
    const p = at(path, s, v.side*v.off);
    if(!inBuilding(p.x, p.z, 1) && !inWater(p.x, p.z)) trees.push([p.x, p.z, rnd(.55, .7), (v.i % 3 === 0) ? 3 : 2]);
  }
}
const lampsPos = [];
for(const v of verges){
  const path = roadPaths[v.i];
  for(let s = v.t0 + 8; s < path.len - v.t1 - 4; s += 30){ const p = at(path, s, v.side*(v.off+.2)); lampsPos.push([p.x, p.z, Math.atan2(v.side*p.dx, v.side*-p.dz)]); }
}
function scatter(list, per, cap){
  for(const g of list){
    const [x0,z0,x1,z1] = g.b || (g.b = bbox(g.p));
    const n = Math.min(cap, (x1-x0)*(z1-z0)/per);
    for(let i=0;i<n && trees.length < MAXTREES;i++){
      const x = rnd(x0,x1), z = rnd(z0,z1);
      if(!pip(x, z, g.p) || (g.ho && g.ho.some(h => pip(x, z, h))) || !okTree(x, z)) continue;
      trees.push([x, z, rnd(.75, 1.25), Math.random() < .25 ? 1 : Math.random() < .5 ? 2 : 0]);
    }
  }
}
/* ================= apartment complex grounds (단지 내 조경): lawns kept off the building aprons, a looping walk,
   a playground in the most open spot, a pavilion/pergola with benches, and trees planted on the lawns ================= */
{
  const CELL = 6, lawn = newAcc(), walk = newAcc(), pad = newAcc();
  const geos = {red:[], yellow:[], blue:[], green:[], wood:[], white:[], dark:[], roof:[]};
  const box = (c, w, h, d, x, y, z, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); if(ry) g.rotateY(ry); g.translate(x, y, z); geos[c].push(g); return g; };
  const cyl = (c, r, h, x, y, z, seg = 6) => { const g = new THREE.CylinderGeometry(r, r, h, seg); g.translate(x, y, z); geos[c].push(g); };
  const nearB = (x, z, r) => { if(inBuilding(x, z)) return true; for(let k=0;k<8;k++){ const a = k*Math.PI/4; if(inBuilding(x + Math.cos(a)*r, z + Math.sin(a)*r)) return true; } return false; };
  const quadXZ = (acc, x0, z0, x1, z1, y, us = 4) => { const b0 = acc.pos.length/3;
    acc.pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0); for(let k=0;k<4;k++) acc.nor.push(0,1,0);
    acc.uv.push(x0/us, z0/us, x0/us, z1/us, x1/us, z1/us, x1/us, z0/us); acc.idx.push(b0, b0+1, b0+2, b0, b0+2, b0+3); };
  let nPlay = 0, nPav = 0;
  for(const g of resList){
    if(g.t !== 'res') continue;
    const [x0, z0, x1, z1] = g.b || (g.b = bbox(g.p));
    const NX = Math.ceil((x1-x0)/CELL), NZ = Math.ceil((z1-z0)/CELL);
    if(NX*NZ > 40000) continue;
    const st = new Uint8Array(NX*NZ);                    // 1 = lawn
    const cxz = (i, j) => [x0 + (i+.5)*CELL, z0 + (j+.5)*CELL];
    for(let i=0;i<NX;i++) for(let j=0;j<NZ;j++){
      const [x, z] = cxz(i, j);
      if(!pip(x, z, g.p) || (g.ho && g.ho.some(h => pip(x, z, h))) || inWater(x, z) || nearRoad(x, z, 4) || nearB(x, z, 6)) continue;
      st[i*NZ + j] = 1;
    }
    // distance (in cells) to the nearest non-lawn cell
    const dist = new Uint8Array(NX*NZ), q = [];
    for(let k=0;k<NX*NZ;k++) if(st[k]){ const i = (k/NZ)|0, j = k%NZ; let edge = i===0||j===0||i===NX-1||j===NZ-1;
      if(!edge) edge = !st[k-NZ] || !st[k+NZ] || !st[k-1] || !st[k+1]; if(edge){ dist[k] = 1; q.push(k); } }
    for(let h=0; h<q.length; h++){ const k = q[h], i = (k/NZ)|0, j = k%NZ;
      for(const [di, dj] of [[1,0],[-1,0],[0,1],[0,-1]]){ const a = i+di, b = j+dj; if(a<0||b<0||a>=NX||b>=NZ) continue; const kk = a*NZ + b; if(st[kk] && !dist[kk]){ dist[kk] = dist[k] + 1; q.push(kk); } } }
    // lawn tiles, inset 1.3 m where they meet the paved apron (that inset reads as the walk round the blocks)
    const lawnCells = [];
    for(let i=0;i<NX;i++) for(let j=0;j<NZ;j++){
      const k = i*NZ + j; if(!st[k]) continue; lawnCells.push(k);
      const [x, z] = cxz(i, j), h = CELL/2, I = 1.3;
      const l = i>0 && st[k-NZ] ? 0 : I, r = i<NX-1 && st[k+NZ] ? 0 : I, t = j>0 && st[k-1] ? 0 : I, b = j<NZ-1 && st[k+1] ? 0 : I;
      quadXZ(lawn, x - h + l, z - h + t, x + h - r, z + h - b, .21);
    }
    if(lawnCells.length < 6) continue;
    // a meandering walk through the lawns (Catmull-Rom through lawn cells ordered by nearest neighbour)
    const pts = []; const pool = lawnCells.filter(k => dist[k] >= 2);
    for(let t=0; t<Math.min(7, 2 + pool.length/40) && pool.length; t++) pts.push(cxz(...(k => [(k/NZ)|0, k%NZ])(pool[Math.floor(Math.random()*pool.length)])));
    if(pts.length >= 3){
      const ord = [pts.shift()]; while(pts.length){ const L = ord[ord.length-1]; let bi = 0; pts.forEach((p, i) => { if(Math.hypot(p[0]-L[0], p[1]-L[1]) < Math.hypot(pts[bi][0]-L[0], pts[bi][1]-L[1])) bi = i; }); ord.push(pts.splice(bi, 1)[0]); }
      const sm = [];
      for(let i=0;i<ord.length-1;i++){ const p0 = ord[Math.max(0,i-1)], p1 = ord[i], p2 = ord[i+1], p3 = ord[Math.min(ord.length-1, i+2)];
        for(let t=0;t<1;t+=.1){ const t2 = t*t, t3 = t2*t;
          sm.push([.5*((2*p1[0]) + (-p0[0]+p2[0])*t + (2*p0[0]-5*p1[0]+4*p2[0]-p3[0])*t2 + (-p0[0]+3*p1[0]-3*p2[0]+p3[0])*t3),
                   .5*((2*p1[1]) + (-p0[1]+p2[1])*t + (2*p0[1]-5*p1[1]+4*p2[1]-p3[1])*t2 + (-p0[1]+3*p1[1]-3*p2[1]+p3[1])*t3)]); } }
      for(let i=0;i<sm.length-1;i++){
        const a = sm[i], b = sm[i+1], dx = b[0]-a[0], dz = b[1]-a[1], L = Math.hypot(dx, dz) || 1, nx = -dz/L*1.1, nz = dx/L*1.1;
        if(inBuilding(a[0], a[1]) || inBuilding(b[0], b[1]) || nearRoad(a[0], a[1], 2)) continue;
        const b0 = walk.pos.length/3;
        walk.pos.push(a[0]+nx, .24, a[1]+nz, a[0]-nx, .24, a[1]-nz, b[0]-nx, .24, b[1]-nz, b[0]+nx, .24, b[1]+nz);
        for(let k=0;k<4;k++) walk.nor.push(0,1,0);
        walk.uv.push(a[0]/4, a[1]/4, a[0]/4+.5, a[1]/4, b[0]/4+.5, b[1]/4, b[0]/4, b[1]/4);
        const w0 = (nx*dz/L - nz*dx/L) < 0;            // keep the strip facing up
        walk.idx.push(...(w0 ? [b0, b0+1, b0+2, b0, b0+2, b0+3] : [b0, b0+2, b0+1, b0, b0+3, b0+2]));
        if(i % 9 === 4 && Math.random() < .7){            // bench beside the walk
          const bx = (a[0]+b[0])/2 + nx*1.9, bz = (a[1]+b[1])/2 + nz*1.9, ry = -Math.atan2(dz, dx);
          box('wood', 1.7, .08, .45, bx, .66, bz, ry); box('wood', 1.7, .4, .06, bx - Math.sin(ry)*0 , .95, bz, ry); box('dark', .06, .45, .4, bx, .43, bz, ry);
        }
      }
    }
    // playground on the most open lawn, pavilion / pergola on the next
    const best = lawnCells.slice().sort((a, b) => dist[b] - dist[a]);
    const spots = [];
    for(const k of best){ if(dist[k] < 2 || spots.length >= 2) break; const p = cxz((k/NZ)|0, k%NZ); if(spots.every(s => Math.hypot(s[0]-p[0], s[1]-p[1]) > 30)) spots.push(p); }
    if(spots[0]){
      const [px, pz] = spots[0], W = 15, Dp = 11; nPlay++;
      quadXZ(pad, px - W/2, pz - Dp/2, px + W/2, pz + Dp/2, .27, 1);
      // slide tower with a little roof, chute and ladder
      box('yellow', .12, 2.4, .12, px-4.8, 1.2, pz-2.2); box('yellow', .12, 2.4, .12, px-2.8, 1.2, pz-2.2); box('yellow', .12, 2.4, .12, px-4.8, 1.2, pz-.2); box('yellow', .12, 2.4, .12, px-2.8, 1.2, pz-.2);
      box('blue', 2.2, .15, 2.2, px-3.8, 1.5, pz-1.2);
      { const g = new THREE.ConeGeometry(1.7, 1.1, 4); g.rotateY(Math.PI/4); g.translate(px-3.8, 3, pz-1.2); geos.red.push(g); }
      { const g = new THREE.BoxGeometry(3.4, .1, .8); g.rotateZ(-.42); g.translate(px-1.1, .85, pz-1.2); geos.red.push(g); }
      box('green', .7, .06, 1.6, px-5.3, .7, pz-1.2);
      // swing frame
      for(const sx of [1.2, 4.8]){ const g1 = new THREE.CylinderGeometry(.07, .07, 2.6, 5); g1.rotateX(.3); g1.translate(px+sx, 1.25, pz+2.6); geos.blue.push(g1); const g2 = new THREE.CylinderGeometry(.07, .07, 2.6, 5); g2.rotateX(-.3); g2.translate(px+sx, 1.25, pz+3.4); geos.blue.push(g2); }
      { const g = new THREE.CylinderGeometry(.08, .08, 3.8, 5); g.rotateZ(Math.PI/2); g.translate(px+3, 2.45, pz+3); geos.blue.push(g); }
      for(const sx of [2.2, 3.8]){ box('dark', .03, 1.9, .03, px+sx-.2, 1.45, pz+3); box('dark', .03, 1.9, .03, px+sx+.2, 1.45, pz+3); box('red', .55, .06, .25, px+sx, .5, pz+3); }
      // spring riders + sandpit edge
      cyl('green', .35, .7, px+1, .62, pz-2.5, 8); cyl('yellow', .35, .7, px+2.6, .62, pz-2.5, 8);
      box('white', W, .3, .25, px, .4, pz - Dp/2); box('white', W, .3, .25, px, .4, pz + Dp/2); box('white', .25, .3, Dp, px - W/2, .4, pz); box('white', .25, .3, Dp, px + W/2, .4, pz);
    }
    if(spots[1]){
      const [px, pz] = spots[1]; nPav++;
      if(Math.random() < .5){                         // 정자: hipped roof on four posts
        for(const [ox, oz] of [[-1.8,-1.8],[1.8,-1.8],[-1.8,1.8],[1.8,1.8]]) cyl('wood', .14, 2.8, px+ox, 1.6, pz+oz);
        box('wood', 4.2, .25, 4.2, px, .45, pz);
        const g = new THREE.ConeGeometry(3.6, 1.6, 4); g.rotateY(Math.PI/4); g.translate(px, 3.8, pz); geos.roof.push(g);
      } else {                                         // pergola with benches
        for(const ox of [-3, -1, 1, 3]) for(const oz of [-1.3, 1.3]) box('white', .2, 2.6, .2, px+ox, 1.5, pz+oz);
        box('white', 6.6, .15, .2, px, 2.85, pz-1.3); box('white', 6.6, .15, .2, px, 2.85, pz+1.3);
        for(let ox=-3.2; ox<=3.2; ox+=.55) box('wood', .1, .12, 3.2, px+ox, 3, pz);
        box('wood', 5, .08, .45, px, .66, pz-.7); box('wood', 5, .08, .45, px, .66, pz+.7);
      }
    }
    // trees: clumps on the lawns, a row along the lawn edges, ornamental pines near the playground
    for(const k of lawnCells){
      if(trees.length >= MAXTREES) break;
      const [x, z] = cxz((k/NZ)|0, k%NZ);
      if(spots.some(s => Math.hypot(s[0]-x, s[1]-z) < 11)) continue;
      const pr = dist[k] === 1 ? .55 : dist[k] === 2 ? .35 : .18;
      if(Math.random() < pr){ const tx = x + rnd(-2, 2), tz = z + rnd(-2, 2); if(!inWater(tx, tz)) trees.push([tx, tz, rnd(.75, 1.15), Math.random() < .3 ? 1 : Math.random() < .5 ? 2 : 0]); }
    }
  }
  const lawnTex2 = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#9fcb7e'; c.fillRect(0, 0, w, h); for(let i=0;i<600;i++){ c.fillStyle = Math.random() < .5 ? 'rgba(120,170,90,.35)' : 'rgba(190,220,150,.3)'; c.fillRect(Math.random()*w, Math.random()*h, 2, 2); } });
  lawnTex2.wrapS = lawnTex2.wrapT = THREE.RepeatWrapping;
  accMesh(lawn, new THREE.MeshStandardMaterial({map: lawnTex2, roughness: .95}));
  accMesh(walk, new THREE.MeshStandardMaterial({map: paverTex, roughness: .95}));
  accMesh(pad, flat(0x3f9a6b, {roughness: .9}));     // green rubber safety surface
  const PC = {red:0xd8432f, yellow:0xf2c230, blue:0x2f73c9, green:0x41a55e, wood:0x9a6b43, white:0xf1f1ee, dark:0x3a3d42, roof:0x5a5f66};
  for(const [c, list] of Object.entries(geos)){ if(!list.length) continue; const m = new THREE.Mesh(mergeGeo(list), flat(PC[c], {roughness:.7})); m.castShadow = true; m.receiveShadow = true; scene.add(m); }
  console.log('complex grounds: playgrounds', nPlay, 'pavilions', nPav);
}
scatter(greenList.filter(g => g.t !== 'golf'), 130, 6000);
scatter(greenList.filter(g => g.t === 'golf'), 900, 800);
scatter(resList.filter(g => g.t !== 'res'), 420, 1500);
/* tree species: 0 broadleaf (cherry / maple)  1 Korean red pine: flat needle pads on bent reddish limbs  2 zelkova: wide vase crown  3 ginkgo: narrow upright crown.
   Three levels of detail by distance from the camera; every tree keeps its own size, turn and tint in all of them. */
let updateTrees = () => {};
{
  const LOBES = [
    [[0,4.9,0,1.8],[1.3,4.2,.5,1.3],[-1.2,4.3,-.7,1.3],[.2,6.2,-.2,1.25],[-.5,4.0,1.3,1.15],[.7,4.4,-1.4,1.15],[1.1,5.6,-.5,1.0],[-1.2,5.6,.6,1.0]],
    [[0,8.1,0,1.15],[1.0,7.3,.4,1.15],[-1.1,7.0,-.3,1.25],[.4,6.4,-1.2,1.05],[-.5,6.1,1.2,1.1],[1.6,5.8,-.4,.95],[-1.6,5.5,.5,.9]],
    [[0,6.2,0,1.6],[1.7,5.7,0,1.4],[-1.6,5.8,.3,1.4],[.2,5.7,1.7,1.35],[-.1,5.6,-1.7,1.35],[1.0,6.7,.9,1.0],[-1,6.7,-.9,1.0],[1.5,4.8,-1.3,.9],[-1.4,4.8,1.3,.9]],
    [[0,3.6,0,1.25],[.3,4.7,.2,1.2],[-.2,5.8,-.2,1.05],[.1,6.9,.1,.75],[0,7.6,0,.5],[.7,3.9,-.6,.85],[-.7,4.3,.6,.85]]];
  const FLATY = [.85, .4, .72, 1.1], LEAF = ['broad', 'needle', 'broad', 'fan'], FORK = [2.3, 4.2, 2.2, 1.8], TOP = [5.2, 7.9, 4.4, 7.4], BARK = [0x6a5a4c, 0x9a5b3e, 0x84786a, 0x7d7265];
  const barkT = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#c9c4bd'; g.fillRect(0, 0, w, h); for(let i=0;i<260;i++){ const l = rnd(70, 235)|0; g.fillStyle = `rgba(${l},${l*.96|0},${l*.9|0},.5)`; g.fillRect(Math.random()*w, Math.random()*h, rnd(1, 3), rnd(5, 22)); } });
  const barkM = new THREE.MeshStandardMaterial({map: barkT, vertexColors:true, roughness:1});
  const rr = FOLIAGE.rr, NEAR = 230, MID = 750;
  // nothing grows on the sea or in the lakes (mapped OSM trees and scattered greens included)
  for(let i = trees.length - 1; i >= 0; i--) if(inWater(trees[i][0], trees[i][1]) || inEvent(trees[i][0], trees[i][1])) trees.splice(i, 1);
  const variant = (L, v) => v ? L.map(([x, y, z, r]) => [-z + rr(-.25, .25), y + rr(-.25, .25), x + rr(-.25, .25), r*rr(.9, 1.1)]) : L;
  const trunk = (kind, L) => {
    const f = FORK[kind], t = TOP[kind], b = kind === 1 ? .35 : .08, list = [];
    const stem = y => [Math.sin(y*.55)*b, y, Math.cos(y*.4 + 1)*b - Math.cos(1)*b];
    list.push(tubeGeo([[0, -.6, 0], [0, .05, 0], stem(.5), stem(f*.6), stem(f), stem((f + t)/2), stem(t)], kind === 2 ? .3 : .25, .05, 8));
    for(const [x, y, z, r] of L){ const y0 = Math.min(t*.9, Math.max(f*.85, y - (kind === 1 ? .7 : 1.9))), s = stem(y0); list.push(tubeGeo([s, [s[0] + (x - s[0])*.45, y0 + (y - y0)*(kind === 1 ? .75 : .4), s[2] + (z - s[2])*.45], [x*.92, y - r*.1, z*.92]], .095, .025, 5)); }
    const g = mergeAll(list); paintGeo(g, BARK[kind]);
    if(kind === 1){ const P = g.attributes.position, C = g.attributes.color; for(let i=0;i<P.count;i++){ const k = clamp(1.15 - P.getY(i)*.12, 0, .55); C.setXYZ(i, C.getX(i)*(1-k) + .09*k, C.getY(i)*(1-k) + .07*k, C.getZ(i)*(1-k) + .06*k); } }   // dark plated bark at the foot
    return g;
  };
  const stub = kind => paintGeo(tubeGeo([[0, -.6, 0], [0, FORK[kind], 0], [0, TOP[kind]*.95, 0]], .24, .06, 4), BARK[kind]);
  const BASE_H = [7.6, 8.7, 7.7, 8.1], RANGE = [[9, 14], [7, 11], [11, 16], [10, 15]];   // real heights (Songdo); street trees (small s) 8-11 m
  const HUE = [[.24, .3, .34, .46, .36, .48], [.28, .36, .22, .32, .3, .39], [.235, .285, .36, .46, .34, .45], [.2, .245, .42, .54, .4, .52]];
  const sets = [];                                         // one per kind and variant
  const by = Array.from({length: 8}, () => []); trees.forEach((t, i) => by[(t[3] || 0)*2 + i % 2].push(t));
  by.forEach((list, ki) => {
    if(!list.length) return;
    const kind = ki >> 1, L = variant(LOBES[kind], ki & 1), n = list.length, mat = FOLIAGE.material(LEAF[kind]), pine = kind === 1;
    const caps = [Math.min(n, 1500), Math.min(n, 9000), n];
    const crowns = [FOLIAGE.crown(L, FLATY[kind], pine ? 210 : 230, pine ? 1.05 : 1.15, 1, .74), FOLIAGE.crown(L, FLATY[kind], 46, 2.0, 0, .86), FOLIAGE.crown(L.slice(0, kind === 3 ? 5 : 4).map(([x, y, z, r]) => [x*1.05, y, z*1.05, r*1.16]), FLATY[kind], 9, 2.9, 0, 1)];
    const trunks = [trunk(kind, L), stub(kind), stub(kind)];
    const mk = (g, m, c) => { const im = new THREE.InstancedMesh(g, m, c); im.count = 0; im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; scene.add(im); return im; };
    const S = {n, pos: new Float32Array(n*3), mt: new Float32Array(n*16), mc: new Float32Array(n*16), cl: new Float32Array(n*3), tier: new Uint8Array(n).fill(9), caps,
      crowns: crowns.map((g, t) => mk(g, mat, caps[t])), trunks: trunks.map((g, t) => mk(g, barkM, caps[t]))};
    S.crowns.forEach((c, t) => { c.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(caps[t]*3), 3); });
    S.trunks[2].castShadow = false;
    const H = HUE[kind];
    list.forEach(([x, z, s0], i) => {
      const s = (s0 < .75 ? rnd(8, 11) : rnd(...RANGE[kind]))/BASE_H[kind], y = .6 + (MOUNDS.length ? groundH(x, z) : 0);
      tmp.rotation.set(rnd(-.04, .04), Math.random()*6.3, rnd(-.04, .04)); tmp.position.set(x, y, z);
      tmp.scale.setScalar(s); tmp.updateMatrix(); tmp.matrix.toArray(S.mt, i*16);
      tmp.scale.set(s*rnd(.92, 1.1), s*rnd(.95, 1.1), s*rnd(.92, 1.1)); tmp.updateMatrix(); tmp.matrix.toArray(S.mc, i*16);
      col.setHSL(rnd(H[0], H[1]), rnd(H[2], H[3]), rnd(H[4], H[5])).toArray(S.cl, i*3);
      S.pos[i*3] = x; S.pos[i*3+1] = y; S.pos[i*3+2] = z;
    });
    sets.push(S);
  });
  // trees outside the view cone (with a margin for turning and for shadows falling into view) are not drawn at all
  const last = new THREE.Vector3(1e9, 0, 0), fwd = new THREE.Vector3(), lastF = new THREE.Vector3();
  updateTrees = c => {
    camera.getWorldDirection(fwd);
    if(last.distanceTo(c) < 8 && lastF.dot(fwd) > .985) return; last.copy(c); lastF.copy(fwd);
    const half = Math.atan(Math.tan(camera.fov*Math.PI/360)*Math.hypot(1, camera.aspect)) + .3, cosV = Math.cos(Math.min(half, 3)), far = camera.position.distanceTo(controls.target) > 520;
    for(const S of sets){
      let changed = false; const room = S.caps.slice(), {pos, tier} = S;
      for(let i=0;i<S.n;i++){
        const dx = pos[i*3] - c.x, dy = pos[i*3+1] - c.y, dz = pos[i*3+2] - c.z, d = dx*dx + dy*dy + dz*dz;
        let t = 3; if(d < 19600 || dx*fwd.x + dy*fwd.y + dz*fwd.z > cosV*Math.sqrt(d)){ t = d < NEAR*NEAR && room[0] > 0 ? 0 : d < MID*MID && room[1] > 0 ? 1 : 2; room[t]--; }
        if(t !== tier[i]){ tier[i] = t; changed = true; }
      }
      S.crowns[2].castShadow = far;                          // beyond the shadow map when looking from close by
      if(!changed) continue;
      const k = [0, 0, 0];
      for(let i=0;i<S.n;i++){ const t = tier[i]; if(t > 2) continue; const j = k[t]++;
        const a = S.crowns[t].instanceMatrix.array, b = S.trunks[t].instanceMatrix.array, e = S.crowns[t].instanceColor.array;
        for(let q=0;q<16;q++){ a[j*16+q] = S.mc[i*16+q]; b[j*16+q] = S.mt[i*16+q]; }
        e[j*3] = S.cl[i*3]; e[j*3+1] = S.cl[i*3+1]; e[j*3+2] = S.cl[i*3+2]; }
      for(let t=0;t<3;t++){ S.crowns[t].count = S.trunks[t].count = k[t]; S.crowns[t].instanceMatrix.needsUpdate = S.trunks[t].instanceMatrix.needsUpdate = S.crowns[t].instanceColor.needsUpdate = true; }
    }
  };
}
const lampMat = new THREE.MeshStandardMaterial({color:0x444444, emissive:0xffd59a, emissiveIntensity:0});
{
  // tapered steel pole with one curved arm over the road and a flat LED head (roadview)
  const PG = mergeAll([tubeGeo([[0, .5, 0], [0, 1.4, 0]], .15, .15, 6), tubeGeo([[0, 1.4, 0], [0, 5, 0], [0, 8.6, 0], [0, 9.3, .35], [0, 9.6, 1.1], [0, 9.7, 2]], .105, .05, 5)]);
  const HG = new THREE.BoxGeometry(.3, .09, .85); HG.translate(0, 9.68, 2.3);
  const pole = new THREE.InstancedMesh(PG, flat(0x7d8288, {roughness:.5, metalness:.4}), lampsPos.length);
  const head = new THREE.InstancedMesh(HG, lampMat, lampsPos.length);
  lampsPos.forEach(([x, z, a], i) => { tmp.rotation.set(0, a, 0); tmp.scale.setScalar(1); tmp.position.set(x, 0, z); tmp.updateMatrix(); pole.setMatrixAt(i, tmp.matrix); head.setMatrixAt(i, tmp.matrix); });
  scene.add(pole, head);
}
{
  const inGreen = polyIndex(greenList, 80);
  const benches = [];
  D.walks.forEach((w, i) => {
    if(w.br || w.x || w.k === 'cycleway') return;
    const path = walkPaths[i];
    for(let s=10; s<path.len-5; s+=38){
      const p = at(path, s, 2.6);
      if(inGreen(p.x, p.z) && !inWater(p.x, p.z)) benches.push([p.x, p.z, Math.atan2(p.dz, p.dx)]);
    }
  });
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, .45, .55), flat(0x9a6b43), benches.length);
  benches.forEach(([x,z,a], i) => { tmp.position.set(x, .9, z); tmp.rotation.set(0, -a, 0); tmp.scale.set(1,1,1); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); });
  im.castShadow = true; scene.add(im);
}

/* ================= bus stops, subway entrances ================= */
const detail = installDetail({D, scene, camera, canvasTex, groundTex, envTex, flat, at, roadPaths, roadW, verges, onCarriage, inBuilding, inWater, nearRoad, pip, bbox, isMinor,
  reliefs, roofUnits, fronts, lotList, MAT, wallCells, FOLIAGE, mergeAll, paintGeo, tubeGeo, emissives, lampMat, phone: innerWidth < 640});

/* ================= signals ================= */
const SIG = new Set(D.signals);
/* ================= directed lanes ================= */
const SPEED = {motorway:22, trunk:19, primary:16.6, secondary:16.6, tertiary:13.9, primary_link:11, secondary_link:11, tertiary_link:11, residential:8.3, service:5.5, unclassified:8.3, living_street:4, motorway_link:14, trunk_link:12};
const dEdges = [], outOf = new Map();
D.roads.forEach((r, i) => {
  for(const dir of r.ow ? [1] : [1, -1]){
    const pts = dir > 0 ? r.p : r.p.slice().reverse();
    const path = mkPath(pts, 0); if(r.br) path.rise = roadPaths[i].rise;   // same arch as the drawn deck
    if(r.elev){ const rp = roadPaths[i]; path.e0 = dir > 0 ? rp.e0 : rp.e1; path.e1 = dir > 0 ? rp.e1 : rp.e0; }
    const lanes = r.ow ? r.l : Math.max(1, r.l/2);
    const from = dir > 0 ? r.a : r.b, to = dir > 0 ? r.b : r.a;
    const e = {i:dEdges.length, r:i, from, to, path, lanes, ow:r.ow, vmax:SPEED[r.k] || 8.3, k:r.k, stop:null};
    e.laneOff = lane => r.ow ? (lane + .5)*LANE - r.l*LANE/2 : (lane + .5)*LANE;
    if(SIG.has(to) && path.len > 12){
      const cross = Math.max(...deg.get(to).filter(x => x.i !== i).map(x => roadW(D.roads[x.i])), 8);
      e.stop = Math.max(path.len*.4, path.len - (Math.max(cross/2 + 2, roadW(r)*.3 + 1) + 7.2));   // just behind the stop line, which sits behind the crosswalk
    }
    dEdges.push(e);
    if(!outOf.has(from)) outOf.set(from, []);
    outOf.get(from).push(e);
  }
});
const EDGESET = new Set(D.edge || []);
const onBoard = n => EDGESET.has(n);
const entries = dEdges.filter(e => onBoard(e.from) && !isMinor(e.k));
const driveable = dEdges.filter(e => !isMinor(e.k) && e.path.len > 20);
const laneKm = driveable.reduce((s, e) => s + e.path.len*e.lanes, 0)/1000;

const TRF = installTraffic({D, TR:D.tr, dEdges, outOf, roadW, isMinor});
dEdges.forEach(e => { if(!e.j || !e.j.ph) e.stop = null; });               // links inside one junction have no stop line of their own
const heads = dEdges.filter(e => e.stop !== null);
const poleM = new THREE.InstancedMesh(new THREE.CylinderGeometry(.18, .22, 7, 6), flat(0x5b6168), heads.length);
const armM = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1), flat(0x5b6168), heads.length);
const boxM = new THREE.InstancedMesh(new THREE.BoxGeometry(2.9, .8, .5), flat(0x2b2f34), heads.length);
const lampM = new THREE.InstancedMesh(new THREE.SphereGeometry(.28, 10, 8), new THREE.MeshBasicMaterial({color:0xffffff}), Math.max(1, heads.length*3));
// four-lens head as used in Korea: red, yellow, left arrow, green. Pedestrian heads stand at both ends of the crosswalk
const arrowM = new THREE.InstancedMesh(new THREE.ShapeGeometry(new THREE.Shape([[-.27,0],[0,.24],[0,.09],[.26,.09],[.26,-.09],[0,-.09],[0,-.24]].map(q => new THREE.Vector2(q[0], q[1])))), new THREE.MeshBasicMaterial({color:0xffffff, side:THREE.DoubleSide}), Math.max(1, heads.length));
const pedBoxM = new THREE.InstancedMesh(new THREE.BoxGeometry(.36, .78, .3), flat(0x2b2f34), Math.max(1, heads.length*2)), pedLampM = new THREE.InstancedMesh(new THREE.PlaneGeometry(.26, .28), new THREE.MeshBasicMaterial({color:0xffffff, side:THREE.DoubleSide}), Math.max(1, heads.length*4));
heads.forEach((e, hi) => {
  const w = e.ow ? e.lanes*LANE/2 : e.lanes*LANE;
  const base = {...at(e.path, e.stop + 1, w + 1.4)};
  const tip = {...at(e.path, e.stop + 1, Math.max(w*.35, 1))};
  const yaw = -Math.atan2(base.dz, base.dx);
  tmp.rotation.set(0,0,0); tmp.scale.set(1,1,1);
  tmp.position.set(base.x, 4, base.z); tmp.updateMatrix(); poleM.setMatrixAt(hi, tmp.matrix);
  const len = Math.hypot(tip.x-base.x, tip.z-base.z);
  tmp.position.set((base.x+tip.x)/2, 7.3, (base.z+tip.z)/2); tmp.rotation.set(0, yaw, 0); tmp.scale.set(.25, .25, len); tmp.updateMatrix(); armM.setMatrixAt(hi, tmp.matrix);
  tmp.scale.set(1,1,1);
  tmp.position.set(tip.x, 7.1, tip.z); tmp.rotation.set(0, yaw + Math.PI/2, 0); tmp.updateMatrix(); boxM.setMatrixAt(hi, tmp.matrix);
  for(let k=0;k<3;k++){
    const o = [-1.05, -.35, 1.05][k], rx = -base.dz, rz = base.dx;
    tmp.position.set(tip.x + rx*o - base.dx*.3, 7.1, tip.z + rz*o - base.dz*.3); tmp.updateMatrix();
    lampM.setMatrixAt(hi*3+k, tmp.matrix);
  }
  { const o = .35, face = Math.atan2(-base.dx, -base.dz); tmp.position.set(tip.x - base.dz*o - base.dx*.3, 7.1, tip.z + base.dx*o - base.dz*.3); tmp.rotation.set(0, face, 0); tmp.updateMatrix(); arrowM.setMatrixAt(hi, tmp.matrix); }
  for(const side of [0, 1]){                                   // kerb to kerb across this leg, each head facing the other kerb
    const off = side ? w + 1 : -w - 1, p = {...at(e.path, Math.min(e.path.len, e.stop + 4), off)}, f = side ? -1 : 1, fx = -p.dz*f, fz = p.dx*f, yw = Math.atan2(fx, fz), on = onCarriage(p.x, p.z) ? 0 : 1;     // no post where the median is cut away
    tmp.scale.setScalar(on);
    tmp.position.set(p.x, 3.1, p.z); tmp.rotation.set(0, yw, 0); tmp.updateMatrix(); pedBoxM.setMatrixAt(hi*2 + side, tmp.matrix);
    for(const k of [0, 1]){ tmp.position.set(p.x + fx*.17, 3.28 - k*.36, p.z + fz*.17); tmp.updateMatrix(); pedLampM.setMatrixAt(hi*4 + side*2 + k, tmp.matrix); }
    tmp.scale.setScalar(1);
  }
});
{ const pp = new THREE.InstancedMesh(new THREE.CylinderGeometry(.05, .05, 2.8, 6), flat(0x5b6168), Math.max(1, heads.length*2)), m = new THREE.Matrix4(), v = new THREE.Vector3(); for(let i=0;i<heads.length*2;i++){ pedBoxM.getMatrixAt(i, m); v.setFromMatrixPosition(m); const k = m.elements[5]; m.makeTranslation(v.x, 1.4, v.z); if(!k) m.scale(v.set(0, 0, 0)); pp.setMatrixAt(i, m); } scene.add(pp); }
scene.add(poleM, armM, boxM, lampM, arrowM, pedBoxM, pedLampM);
const LAMP_ON = [new THREE.Color(0xff2a1a), new THREE.Color(0xffc21a), new THREE.Color(0x19e07a)], LAMP_OFF = new THREE.Color(0x3a3d42);
let lastLampKey = '';
function updateLamps(T){
  let key = '';
  const blink = Math.floor(T*2) % 2;
  heads.forEach((e, hi) => {
    const a = TRF.light(e, 0), l = TRF.light(e, -1), y = a === 'Y' || (l === 'Y' && a !== 'G'), g = a === 'G', w = TRF.walk(e.j, 1 - e.ax); key += a + l + w + (w === 'B' ? blink : '');
    lampM.setColorAt(hi*3, !g && l !== 'G' && !y || (l === 'G' && !g) ? LAMP_ON[0] : LAMP_OFF);      // left arrow alone shows with red
    lampM.setColorAt(hi*3+1, y ? LAMP_ON[1] : LAMP_OFF);
    lampM.setColorAt(hi*3+2, g ? LAMP_ON[2] : LAMP_OFF);
    arrowM.setColorAt(hi, l === 'G' ? LAMP_ON[2] : LAMP_OFF);
    for(const q of [0, 2]){ pedLampM.setColorAt(hi*4 + q, w === 'R' ? LAMP_ON[0] : LAMP_OFF); pedLampM.setColorAt(hi*4 + q + 1, w === 'G' || (w === 'B' && blink) ? LAMP_ON[2] : LAMP_OFF); }
  });
  if(key !== lastLampKey && lampM.instanceColor){ for(const m of [lampM, arrowM, pedLampM]) m.instanceColor.needsUpdate = true; lastLampKey = key; }
}

/* ================= vehicles ================= */
const MAXCARS = innerWidth < 640 ? 2600 : 6400, MAXBUS = Math.max(4, Math.min(90, Math.round(MAXCARS*.03)));
const CAR_COLORS = [0xf4f4f2,0xf4f4f2,0xd9dde1,0xb8bec5,0x2a2e35,0x1d2430,0x26476e,0x8f1f1f,0xe8e8e8,0xff8c1a,0x9ab5cf,0x50585f];
const G = (w,h,d,x,y) => { const g = new THREE.BoxGeometry(w,h,d); g.translate(x,y,0); return g; };
// merge non-indexed geometries (position + normal)
function mergeGeo(list){
  const pos = [], nor = [], colr = [], anyC = list.some(g => g.attributes.color);
  for(const g0 of list){ const g = g0.index ? g0.toNonIndexed() : g0; if(!g.attributes.normal) g.computeVertexNormals(); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    if(anyC){ if(g.attributes.color) colr.push(...g.attributes.color.array); else for(let i=0;i<g.attributes.position.count;i++) colr.push(1, 1, 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if(anyC) g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  return g;
}
// side profile extruded across the width (x = length, y = up)
const profileGeo = (pts, width, y0 = 0) => {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(sh, {depth: width, bevelEnabled:true, bevelThickness:.06, bevelSize:.05, bevelSegments:1});
  g.translate(0, y0, -width/2); return g;
};
// body: lower body with a sloping bonnet and boot + the roof panel; cabin: tinted glass greenhouse with raked windscreen
const carBodyGeo = mergeGeo([
  profileGeo([[-2.2,.32],[2.2,.32],[2.25,.62],[2.15,.86],[1.25,.98],[-1.75,1.0],[-2.2,.92]], 1.72),
  profileGeo([[.42,1.44],[-.98,1.5],[-1.02,1.56],[.36,1.52]], 1.5),
  G(.5,.18,1.86,2.05,.48), G(.5,.18,1.86,-2.05,.5),                 // bumpers
  G(.12,.1,.22,.85,1.12).translate(0,0,.98), G(.12,.1,.22,.85,1.12).translate(0,0,-.98)   // mirrors
]);
const carCabGeo = profileGeo([[1.25,.98],[.42,1.46],[-.98,1.5],[-1.78,1.0]], 1.56);
const wheelGeo = mergeGeo([[1.38,.82],[1.38,-.82],[-1.38,.82],[-1.38,-.82]].map(([x, z]) => { const g = new THREE.CylinderGeometry(.34, .34, .24, 12); g.rotateX(Math.PI/2); g.translate(x, .34, z); return g; }));
const carBody = new THREE.InstancedMesh(carBodyGeo, flat(0xffffff, {roughness:.3, metalness:.35, envMap:envTex, envMapIntensity:.6}), MAXCARS);
const carCab = new THREE.InstancedMesh(carCabGeo, flat(0x1d2731, {roughness:.08, metalness:.6, envMap:envTex}), MAXCARS);
const carWheel = new THREE.InstancedMesh(wheelGeo, flat(0x1b1c1e, {roughness:.7}), MAXCARS);
const headMat = new THREE.MeshBasicMaterial({color:0xd8d8d0}), tailMat = new THREE.MeshBasicMaterial({color:0x8a1d1d});
const carHead = new THREE.InstancedMesh(mergeGeo([G(.08,.16,.38,2.28,.78).translate(0,0,.62), G(.08,.16,.38,2.28,.78).translate(0,0,-.62)]), headMat, MAXCARS);
const carTail = new THREE.InstancedMesh(mergeGeo([G(.08,.18,.42,-2.28,.82).translate(0,0,.6), G(.08,.18,.42,-2.28,.82).translate(0,0,-.6)]), tailMat, MAXCARS);
const busBody = new THREE.InstancedMesh(mergeGeo([profileGeo([[-5.5,.45],[5.5,.45],[5.55,2.9],[5.3,3.2],[-5.5,3.2]], 2.4), G(10.4,.25,2.2,-.1,3.3)]), flat(0x2a8a4a, {roughness:.4}), MAXBUS);
const busWin = new THREE.InstancedMesh(mergeGeo([G(9.4,1.05,2.56,-.4,2.35), G(.08,1.9,2.2,5.58,2.15), G(1,1.9,.04,4.2,1.4).translate(0,0,1.28), G(1,1.9,.04,.6,1.4).translate(0,0,1.28)]), flat(0x24303a, {roughness:.15, metalness:.4}), MAXBUS);
const busWheel = new THREE.InstancedMesh(mergeGeo([[3.6,1.05],[3.6,-1.05],[-3.2,1.05],[-3.2,-1.05]].map(([x, z]) => { const g = new THREE.CylinderGeometry(.5, .5, .3, 12); g.rotateX(Math.PI/2); g.translate(x, .5, z); return g; })), flat(0x1b1c1e, {roughness:.7}), MAXBUS);
for(const m of [carBody, carCab, busBody, busWin]){ m.castShadow = true; m.count = 0; }
carWheel.count = busWheel.count = 0;
carHead.count = carTail.count = 0;
scene.add(carBody, carCab, carHead, carTail, busBody, busWin, carWheel, busWheel);
for(let i=0;i<MAXCARS;i++) carBody.setColorAt(i, col.setHex(CAR_COLORS[i % CAR_COLORS.length]));
const BUS_COLORS = [0x2a8a4a, 0x1f5fb0, 0x2a8a4a, 0xd23a2a];
for(let i=0;i<MAXBUS;i++) busBody.setColorAt(i, col.setHex(BUS_COLORS[i % 4]));
/* detailed vehicles for everything near the camera: bodies are lofted from cross-sections (smooth shading), and the lamps, grille, glass, pillars and sills
   are cut out of the same surface.  Farther away the plain shapes above are used. */
const VEH = (() => {
  // grid of points -> smooth normals, then each cell goes to the part cls(i, j) names
  const newParts = () => ({paint:[], detail:[], glass:[], head:[], tail:[]});
  const toGeo = (list, tint) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(v => v.p), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(list.flatMap(v => v.n), 3)); return tint === undefined ? g : paintGeo(g, tint); };
  function sheet(parts, rows, cls, cen){
    const R = rows.length, C = rows[0].length, N = rows.map(r => r.map(() => new THREE.Vector3())), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const tris = [];
    for(let i=0;i<R-1;i++) for(let j=0;j<C-1;j++) for(let [p, q, r] of [[[i,j],[i+1,j],[i+1,j+1]], [[i,j],[i+1,j+1],[i,j+1]]]){
      const P = rows[p[0]][p[1]], Q = rows[q[0]][q[1]], S = rows[r[0]][r[1]];
      a.set(Q[0]-P[0], Q[1]-P[1], Q[2]-P[2]); b.set(S[0]-P[0], S[1]-P[1], S[2]-P[2]); c.crossVectors(a, b); if(c.lengthSq() < 1e-12) continue;
      const m = [(P[0]+Q[0]+S[0])/3, (P[1]+Q[1]+S[1])/3, (P[2]+Q[2]+S[2])/3], o = cen(m);
      if(c.x*(m[0]-o[0]) + c.y*(m[1]-o[1]) + c.z*(m[2]-o[2]) < 0){ c.negate(); [q, r] = [r, q]; }
      for(const v of [p, q, r]) N[v[0]][v[1]].add(c);
      tris.push([i, j, p, q, r]);
    }
    const by = {};
    for(const [i, j, ...t] of tris){ const k = cls(i, j); if(!k) continue; const l = by[k] || (by[k] = []); for(const v of t){ const n = N[v[0]][v[1]].clone().normalize(); l.push({p: rows[v[0]][v[1]], n: [n.x, n.y, n.z]}); } }
    for(const k in by){ const [part, tint] = k.split('#'); parts[part].push(toGeo(by[k], part === 'detail' ? parseInt(tint || '16181b', 16) : part === 'paint' ? 0xffffff : undefined)); }
  }
  const box = (parts, part, w, h, d, x, y, z, tint) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); parts[part].push(paintGeo(g, tint === undefined ? 0xffffff : tint)); };
  const lerpY = (tab, x) => { for(let i=1;i<tab.length;i++) if(x <= tab[i][0]){ const [a, b] = [tab[i-1], tab[i]], t = clamp((x - a[0])/(b[0] - a[0]), 0, 1), s = t*t*(3 - 2*t); return a[1] + (b[1] - a[1])*(tab.smooth === false ? t : s); } return tab[tab.length-1][1]; };
  const wheel = (parts, x, z, r, w) => { const sd = Math.sign(z);
    const t = new THREE.CylinderGeometry(r, r, w, 20); t.rotateX(Math.PI/2); t.translate(x, r, z); parts.detail.push(paintGeo(t, 0x17181a));
    const rim = new THREE.CylinderGeometry(r*.68, r*.68, w + .012, 20); rim.rotateX(Math.PI/2); rim.translate(x, r, z); parts.detail.push(paintGeo(rim, 0xaeb3b8));
    for(let k=0;k<5;k++){ const a = k/5*Math.PI*2, g = new THREE.CircleGeometry(r*.2, 8); g.scale(1, .8, 1); if(sd < 0) g.rotateY(Math.PI); g.translate(x + Math.cos(a)*r*.42, r + Math.sin(a)*r*.42, z + sd*(w/2 + .009)); parts.detail.push(paintGeo(g, 0x1e2023)); }
    const hub = new THREE.CircleGeometry(r*.1, 8); if(sd < 0) hub.rotateY(Math.PI); hub.translate(x, r, z + sd*(w/2 + .011)); parts.detail.push(paintGeo(hub, 0x4a4e53));
  };
  function car(o){
    const parts = newParts(), {F, B, W} = o;                          // front / rear end, half width
    const hw = x => W*(1 - .15*Math.pow(clamp((x - F + .75)/.75, 0, 1), 2.2) - .12*Math.pow(clamp((B + .65 - x)/.65, 0, 1), 2.2));
    const yT = x => lerpY(o.deck, x), sill = o.sill || .24;
    const ring = x => { const h = hw(x), t = yT(x), e = Math.max(clamp((x - F + .3)/.3, 0, 1), clamp((B + .3 - x)/.3, 0, 1)), y0 = sill + .05*e;
      return [[y0, 0], [y0, h*.9], [y0 + .07, h*.985], [.42, h], [.56, h*1.0], [Math.min(.72, t - .1), h*.992], [t - .05, h*.955], [t - .012, h*.88], [t + .012, h*.6], [t + .022, 0]]; };
    const xs = [B, B + .06, B + .2, B + .45, B + .8, B + 1.15, B + 1.6, -.2, .4, .9, F - 1.15, F - .8, F - .5, F - .26, F - .09, F].filter(x => x >= B && x <= F).sort((a, b) => a - b);
    const full = x => { const r = ring(x); return [...r.map(([y, z]) => [x, y, z]), ...r.slice(1, -1).reverse().map(([y, z]) => [x, y, -z]), [x, r[0][0], 0]]; };
    const nR = 10, jj = j => j < nR - 1 ? j : 2*(nR - 1) - 1 - j;      // strip index mirrored to the right-hand side
    const cen = m => [clamp(m[0], B + .9, F - .9), .55, 0];
    sheet(parts, xs.map(full), (i, j) => { const k = jj(j), x = (xs[i] + xs[i+1])/2;
      if(k <= 1 || (o.clad && k === 2)) return 'detail#1b1d20';
      if(x > F - .3 && (k === 5 || k === 4)) return 'head'; if(x < B + .25 && (k === 5 || k === 4)) return 'tail';
      return 'paint'; }, cen);
    // front and rear faces: slightly bowed, split into lamps, grille, bumper
    for(const [xe, dir] of [[F, 1], [B, -1]]){
      const r = ring(xe), zz = [-1, -.86, -.62, -.4, 0, .4, .62, .86, 1], bow = [.0, .02, .04, .05, .06, .05, .04, .02, 0];
      sheet(parts, r.slice(0, 9).map(([y, h], i) => zz.map((s, k) => [xe + dir*(i === 8 ? 0 : bow[k]*(i > 5 ? .6 : 1)), y + (i >= 7 ? (1 - Math.abs(s))*.012 : 0), s*Math.max(h, i === 0 ? r[1][1] : 0)])), (i, j) => {
        const out = j <= 1 || j >= 6, mid = j >= 2 && j <= 5;
        if(dir > 0){ if((i === 4 || i === 5) && out) return 'head'; if((i === 3 || i === 4) && mid) return 'detail#0f1113'; if(i <= 2) return i === 2 && mid ? 'detail#15171a' : 'detail#1b1d20'; return 'paint'; }
        if((i === 4 || i === 5) && (out || o.tailBar)) return 'tail'; if(i <= 1) return 'detail#1b1d20'; return 'paint'; }, m => [xe - dir, m[1], m[2]*.6]);
    }
    // greenhouse: one lofted surface; side strips and the sloping ends are glass, the flat top is the painted roof
    const {xf, xr, rf, rr: rb, H} = o, yb = x => yT(clamp(x, B + .3, F - .3)) - .02, prof = [[xr, yb(xr) + .01], [rb, H - .03], [(rb + rf)/2, H], [rf, H - .045], [xf, yb(xf) + .01]];
    const roofY = x => { const t = x > rf ? (xf - x)/(xf - rf) : x < rb ? (x - xr)/(rb - xr) : 1; const top = H - .04*Math.pow(Math.abs((x - (rb + rf)/2)/((rf - rb)/2 || 1)), 2)*(t === 1 ? 1 : 0) - (t < 1 ? .04 : 0), y0 = yb(x); return t >= 1 ? top : y0 + (top - y0)*Math.pow(Math.max(0, t), .88); };
    const P1 = o.pillar, gx = [...new Set([xr, xr + (rb - xr)*.33, xr + (rb - xr)*.66, rb - .02, rb + .1, ...P1.flatMap(p => [p - .045, p + .045]), (P1[0] + rf)/2, rf - .1, rf + .02, rf + (xf - rf)*.33, rf + (xf - rf)*.66, xf])].sort((a, b) => a - b);
    const tw = o.tumble || .77, ringG = x => { const y0 = yb(x), y1 = roofY(x), hB = hw(x)*.93, k = (y1 - y0)/(H - yb(0)); const hT = hB*(1 - (1 - tw)*k);
      return [[y0, hB], [y0 + (y1 - y0)*.5, hB*(1 - (1 - tw)*k*.42)], [y0 + (y1 - y0)*.86, hT*1.03], [y1 - .012*k, hT*.95], [y1 + .008, hT*.8], [y1 + .022*k, 0]]; };
    const fullG = x => { const r = ringG(x); return [...r.map(([y, z]) => [x, y, z]), ...r.slice(0, -1).reverse().map(([y, z]) => [x, y, -z])]; };
    sheet(parts, gx.map(fullG), (i, j) => { const k = j < 5 ? j : 9 - j, x = (gx[i] + gx[i+1])/2, roof = x > rb && x < rf;
      if(k >= 3) return roof ? (o.glassRoof ? 'glass' : 'paint') : k === 3 ? 'paint' : 'glass';
      if(k === 2) return 'paint';
      if(P1.some(p => Math.abs(x - p) < .044)) return 'detail#121416';
      if(o.boxy && x < rb + .1) return 'paint';
      return (x > rf + (xf - rf)*.62 || x < xr + (rb - xr)*.62) ? 'paint' : 'glass'; }, m => [clamp(m[0], rb, rf), .9, 0]);
    // wheels in dark arches
    for(const wx of [o.wf, o.wr]) for(const s of [1, -1]){
      const z = s*(hw(wx) + .004), a = new THREE.CircleGeometry(o.r + .075, 20, -.12, Math.PI + .24); if(s < 0) a.rotateY(Math.PI); a.translate(wx, o.r, z); parts.detail.push(paintGeo(a, o.clad ? 0x1b1d20 : 0x0c0d0e));
      wheel(parts, wx, s*(hw(wx) - .1), o.r, .235);
    }
    // door seams, handles, mirrors, plates, wipers
    for(const s of [1, -1]){
      for(const x of o.seams){ const r = ring(x); for(let k=2;k<6;k++){ const [y0, z0] = r[k], [y1, z1] = r[k+1], g = new THREE.BufferGeometry(); const zz0 = s*(z0 + .004), zz1 = s*(z1 + .004), w = .007;
        g.setAttribute('position', new THREE.Float32BufferAttribute([x-w,y0,zz0, x+w,y0,zz0, x+w,y1,zz1, x-w,y0,zz0, x+w,y1,zz1, x-w,y1,zz1], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(6).fill([0, 0, s]).flat(), 3)); parts.detail.push(paintGeo(g, 0x101214)); } }
      for(const x of o.handles) box(parts, 'detail', .17, .025, .03, x, yT(x) - .13, s*(hw(x)*.985 + .008), 0x8f959b);
      const mx = xf - .42, mz = hw(mx) + .07, m = new THREE.SphereGeometry(.1, 10, 8); m.scale(.75, .72, 1.05); m.translate(mx, yT(mx) + .1, s*mz); parts.paint.push(paintGeo(m, 0xffffff));
      box(parts, 'detail', .05, .03, .14, mx + .01, yT(mx) + .05, s*(mz - .1), 0x16181b);
      if(o.rails) box(parts, 'detail', rf - rb - .1, .035, .035, (rf + rb)/2, H + .035, s*hw(0)*tw*.86, 0x9aa0a6);
    }
    box(parts, 'detail', .02, .11, .5, F + .068, .40, 0, 0xf2f3f0); box(parts, 'detail', .02, .11, .5, B - .068, o.plateY || .62, 0, 0xf2f3f0);
    return parts;
  }
  // one-tonne pickup (cab-over with a drop-side bed): the commonest small lorry on Korean streets
  function truck(){
    const p = car({F:2.45, B:.75, W:.86, deck:[[.75,1.12],[1.9,1.1],[2.3,1.02],[2.45,.95]], sill:.42, xf:2.4, xr:.76, rf:1.95, rr:.8, H:1.93, tumble:.86, pillar:[1.0], boxy:true, wf:1.75, wr:1.75, r:.32, seams:[1.0, 2.05], handles:[1.15], plateY:.6});
    p.tail.length = 0;
    box(p, 'detail', 3.3, .16, .8, -.95, .52, 0, 0x1a1c1f);
    box(p, 'paint', 3.0, .08, 1.7, -.98, .82, 0); for(const s of [1, -1]) box(p, 'paint', 3.0, .36, .05, -.98, 1.03, s*.84);
    box(p, 'paint', .05, .36, 1.7, -2.46, 1.03, 0); box(p, 'paint', .05, .6, 1.7, .5, 1.14, 0);
    for(const s of [1, -1]){ for(const x of [-1.95, -.98, 0]) box(p, 'detail', .05, .34, .015, x, 1.03, s*.872, 0x6c7278); box(p, 'tail', .04, .1, .22, -2.5, .72, s*.66); wheel(p, -1.45, s*.68, .3, .3); }
    box(p, 'detail', .02, .11, .5, -2.5, .56, 0, 0xf2f3f0);
    return p;
  }
  function bus(){
    const p = newParts(), F = 5.5, B = -5.5, W = 1.24, H = 3.12;
    const xs = [B, B + .08, B + .3, -4, -2, 0, 2, 4, F - .35, F - .1, F], e = x => Math.max(clamp((x - F + .35)/.35, 0, 1), clamp((B + .3 - x)/.3, 0, 1));
    const ring = x => { const k = 1 - .1*e(x)*e(x), t = H - .12*e(x)*e(x); return [[.34, 0], [.34, W*.95*k], [.42, W*k], [1.12, W*k], [1.2, W*k], [2.55, W*.985*k], [2.65, W*.98*k], [t - .1, W*.95*k], [t, W*.82*k], [t + .03, 0]]; };
    const full = x => { const r = ring(x); return [...r.map(([y, z]) => [x, y, z]), ...r.slice(1, -1).reverse().map(([y, z]) => [x, y, -z]), [x, r[0][0], 0]]; };
    sheet(p, xs.map(full), (i, j) => { const k = j < 9 ? j : 17 - j; return k <= 1 ? 'detail#1b1d20' : k === 4 ? 'glass' : 'paint'; }, m => [clamp(m[0], B + 1.2, F - 1.2), 1.6, 0]);
    for(const [xe, dir] of [[F, 1], [B, -1]]){ const r = ring(xe), zz = [-1, -.8, -.5, 0, .5, .8, 1];
      sheet(p, r.slice(1, 9).map(([y, h], i) => zz.map(s => [xe + dir*(i === 7 ? 0 : .09*(1 - s*s)), y, s*h])), (i, j) => { const out = j < 1 || j > 4;
        if(i === 0) return 'detail#1b1d20'; if(i === 1) return 'paint'; if(dir > 0) return i <= 3 ? 'glass' : i <= 5 ? 'detail#101215' : 'paint'; return i === 3 ? 'glass' : i === 2 ? 'paint' : 'paint'; }, m => [xe - dir, m[1], m[2]*.6]);
      for(const s of [1, -1]) box(p, dir > 0 ? 'head' : 'tail', .06, dir > 0 ? .16 : .34, .3, xe + dir*.035, dir > 0 ? .78 : 1.0, s*.86);
      box(p, 'detail', .02, .13, .5, xe + dir*.1, .58, 0, 0xf2d24a);
    }
    box(p, 'detail', .03, .2, 1.5, F + .085, 2.78, 0, 0x0b0c0e); box(p, 'detail', .035, .1, 1.0, F + .088, 2.78, 0, 0xff9a2a);     // destination display, unlettered
    for(const s of [1, -1]){ for(let x=-4.6; x<4.6; x+=1.32) box(p, 'detail', .07, 1.36, .02, x, 1.88, s*(W - .002), 0x15181b);
      box(p, 'detail', .3, .42, .1, F + .18, 2.2, s*1.32, 0x15171a); for(const x of [3.55, -2.6]){ const a = new THREE.CircleGeometry(.58, 22, -.1, Math.PI + .2); if(s < 0) a.rotateY(Math.PI); a.translate(x, .48, s*(W + .004)); p.detail.push(paintGeo(a, 0x0c0d0e)); wheel(p, x, s*(W - .13), .48, .28); } }
    for(const [x, w] of [[4.55, 1.05], [.3, 1.25]]){ box(p, 'glass', w, 2.0, .02, x, 1.5, W + .006); for(const q of [-w/2, 0, w/2]) box(p, 'detail', .05, 2.05, .03, x + q, 1.5, W + .01, 0x1a1c1f); }   // doors on the kerb side
    box(p, 'paint', 2.6, .22, 1.7, -2.2, H + .1, 0); box(p, 'detail', 1.5, .2, 1.4, 1.6, H + .09, 0, 0xd9dcdf);
    return p;
  }
  const TYPES = [
    car({F:2.4, B:-2.4, W:.93, deck:[[-2.4,.93],[-2.2,1.02],[-1.5,1.03],[0,.97],[1.0,.95],[1.7,.87],[2.2,.76],[2.4,.68]], xf:1.28, xr:-1.95, rf:.42, rr:-1.02, H:1.46, pillar:[-.32], wf:1.45, wr:-1.42, r:.335, seams:[.98, -.32, -1.3], handles:[-.12, -1.1], tailBar:true}),
    car({F:2.35, B:-2.35, W:.95, deck:[[-2.35,1.08],[-2.0,1.1],[0,1.07],[1.1,1.06],[1.8,1.0],[2.2,.92],[2.35,.84]], xf:1.35, xr:-2.28, rf:.62, rr:-1.9, H:1.7, tumble:.8, pillar:[-.3, -1.3], rails:true, clad:true, wf:1.42, wr:-1.42, r:.37, seams:[1.0, -.3, -1.25], handles:[-.1, -1.05], sill:.3, plateY:.72, tailBar:true}),
    car({F:1.8, B:-1.8, W:.8, deck:[[-1.8,.98],[-1.5,1.0],[0,.97],[.9,.96],[1.4,.88],[1.7,.78],[1.8,.72]], xf:1.12, xr:-1.74, rf:.5, rr:-1.35, H:1.5, tumble:.82, pillar:[-.35], wf:1.2, wr:-1.2, r:.3, seams:[.85, -.35, -1.1], handles:[-.15, -.95], plateY:.74}),
    truck()];
  const mats = {paint: new THREE.MeshPhysicalMaterial({color:0xffffff, vertexColors:true, side:THREE.DoubleSide, roughness:.45, metalness:.1, clearcoat:.55, clearcoatRoughness:.1, envMap:envTex, envMapIntensity:.32}),
    detail: new THREE.MeshStandardMaterial({vertexColors:true, side:THREE.DoubleSide, roughness:.55, metalness:.15}), glass: new THREE.MeshStandardMaterial({color:0x10171d, side:THREE.DoubleSide, roughness:.08, metalness:.35, envMap:envTex, envMapIntensity:.55}), head: headMat, tail: tailMat};
  const mkSet = (parts, cap) => { const S = {n:0, cap, m:{}}; for(const k in parts){ if(!parts[k].length) continue; const im = new THREE.InstancedMesh(mergeAll(parts[k]), mats[k], cap); im.count = 0; im.frustumCulled = false; im.castShadow = k === 'paint' || k === 'glass'; im.receiveShadow = k === 'paint'; im.name = 'veh-' + k; scene.add(im); S.m[k] = im; }
    S.m.paint.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap*3), 3); return S; };
  const sets = TYPES.map(p => mkSet(p, 260)), busSet = mkSet(bus(), 40);
  const WORK = [0xf4f4f2, 0x2f5fa8, 0xf4f4f2, 0x2f5fa8, 0xd9dde1];
  return {begin(){ for(const S of [...sets, busSet]) S.n = 0; },
    put(c, m){ if(c.vt === undefined){ const r = Math.random(); c.vt = r < .42 ? 0 : r < .8 ? 1 : r < .93 ? 2 : 3; if(c.vt === 3 && !c.bus) c.col = WORK[Math.floor(Math.random()*5)]; }
      if(Math.hypot(m.elements[12] - camera.position.x, m.elements[13] - camera.position.y, m.elements[14] - camera.position.z) > 230) return false;
      const S = c.bus ? busSet : sets[c.vt]; if(S.n >= S.cap) return false;
      for(const k in S.m) S.m[k].setMatrixAt(S.n, m); S.m.paint.setColorAt(S.n, col.setHex(c.col)); S.n++; return true; },
    end(){ for(const S of [...sets, busSet]) for(const k in S.m){ S.m[k].count = S.n; if(S.n){ S.m[k].instanceMatrix.needsUpdate = true; if(k === 'paint') S.m[k].instanceColor.needsUpdate = true; } } }};
})();

const cars = [];
let busCount = 0;
const laneBuckets = {m: [], get(k){ const b = this.m[k]; return b && b.length ? b : undefined; }, add(k, c){ (this.m[k] || (this.m[k] = [])).push(c); }, clear(){ for(const b of this.m) if(b) b.length = 0; }};      // one array per lane, reused every step
const keyOf = (e, lane) => e.i*8 + lane;
function laneFree(e, lane, s, back=10, front=10){
  const b = laneBuckets.get(keyOf(e, lane));
  if(!b) return true;
  for(const c of b) if(c.s > s - back && c.s - c.len < s + front) return false;
  return true;
}
// how many vehicles the counted (or estimated) volume puts on each road at this hour
let loadAt = -1, loadSum = 0, loadKey = '';
function refreshLoad(){
  const key = Math.floor(state.hour*30) + (state.we ? 'w' : ''); if(key === loadKey) return; loadKey = key; loadSum = 0;
  for(const e of driveable){ e.want = Math.min(TRF.load(e, state.hour, state.we)*(e.gain || 1), e.path.len*e.lanes/9); loadSum += e.want; }
  loadScale = Math.min(1, MAXCARS*.97/loadSum);
}
let loadScale = 1;
const wantCars = () => { refreshLoad(); return Math.round(loadSum*loadScale); };
// cars missing on a road: judged by how many have come through (due), and by how many are on it; a full road takes no more
const roomy = e => Math.max((e.want || 0)*loadScale*1.6 + 2, e.path.len*e.lanes/7*.5);      // cars a road holds before it counts as jammed
const lack = e => { if(e.inside || e.path.len < 25) return 0;          // nobody joins inside a junction, nor where the part before the count point is packed (a queue further on does not matter)
  const w = e.want*loadScale, d = e.due || 0, tol = 1 + (e.pm || 0)*.4; return e.pre > Math.max(2, e.path.len*e.lanes/14*.5) ? 0 : d > tol ? d - tol + 1 + Math.max(0, w - e.n)*.5 : d < -tol ? 0 : Math.max(0, w - e.n); };
function shortEdge(){                                         // road furthest below its volume, picked at random in proportion
  let tot = 0; for(const e of driveable){ e.n = 0; e.pre = 0; } for(const c of cars){ c.e.n = (c.e.n || 0) + 1; if(c.s < c.e.path.len/2) c.e.pre = (c.e.pre || 0) + 1; }
  const acc = driveable.map(e => (tot += lack(e))); 
  return () => { const r = Math.random()*tot; let lo = 0, hi = acc.length - 1; while(lo < hi){ const m = (lo + hi) >> 1; if(acc[m] < r) lo = m + 1; else hi = m; } return driveable[lo]; };
}
const nearCam = (x, z) => camera.position.y < 260 && Math.hypot(x - camera.position.x, z - camera.position.z) < 260;
function spawnCar(e, initial, s0){
  const bus = busCount < MAXBUS && MAJOR.has(e.k) && Math.random() < .05;
  for(let tries=0; tries<4; tries++){
    const lane = Math.floor(Math.random()*e.lanes), s = s0 || rnd(6, initial ? e.path.len - 6 : Math.max(7, e.path.len/2 - 3));   // volumes are counted at mid-road, so later arrivals join before it
    if(!initial && !s0){ const p = at(e.path, s, 0); if(nearCam(p.x, p.z)) return null; }        // nobody pops up in front of the viewer
    if(e.stop !== null && s > e.stop - 2) continue;
    if(!laneFree(e, lane, s, 14, 9)) continue;
    const c = {e, lane, lat:e.laneOff(lane), s, v:e.stop === null ? e.vmax*.6 : Math.min(e.vmax*.6, Math.sqrt(7*Math.max(0, e.stop - s - 2.5))), len: bus ? 11 : 4.5, bus, drv:rnd(.82, 1.08), next:null, lc:0, col: bus ? BUS_COLORS[Math.floor(Math.random()*4)] : CAR_COLORS[Math.floor(Math.random()*CAR_COLORS.length)]};
    pickNext(c); cars.push(c); if(bus) busCount++;
    laneBuckets.add(keyOf(e, lane), c);
    return c;
  }
}
function fillCars(){ for(const e of driveable) e.due = 0; cars.length = 0; busCount = 0; laneBuckets.clear(); const n = wantCars(); let pickE = shortEdge(); for(let i=0; i < n*3 && cars.length < n*.96; i++){ if(i % 150 === 149) pickE = shortEdge(); spawnCar(pickE(), true); } }
// keep every road at its volume: arrivals at the map edge at the counted rate, side traffic (car parks, side streets) out of sight elsewhere
let ctlAcc = 0;
// turning shares are not measured, so they follow from the volumes: a road that has received fewer cars than its volume is chosen more often, one with too many less
const pull = o => Math.exp((o.due || 0)/(4 + (o.pm || 0)));
function feedCars(dt){
  refreshLoad();
  for(const e of entries){ e.arr = (e.arr || Math.random()) + TRF.flow(e, state.hour, state.we)*loadScale*dt/3600; if(e.arr >= 1){ if(spawnCar(e, false, 6)){ e.arr -= 1; e.due = (e.due || 0) - 1; } else e.arr = Math.min(e.arr, 3); } }
  ctlAcc += dt; if(ctlAcc < 1) return; const span = Math.min(ctlAcc, 3); ctlAcc = 0;
  // signals let cars through in bunches, so the tolerance grows with the volume (pm = cars a minute)
  for(const e of driveable){ e.pm = TRF.flow(e, state.hour, state.we)*loadScale/60; const lim = 8 + e.pm*2.5; e.due = Math.max(-lim, Math.min(lim, (e.due || 0) + e.pm*span/60)); }
  const pickE = shortEdge();
  for(let i=0, n=90*span; i<n && cars.length < MAXCARS; i++){ const e = pickE(); if(lack(e) > 0 && spawnCar(e, false)){ e.n++; e.pre++; e.due--; } }
  // leave into side streets: where more came through than the volume, or where a road is far over its number of cars
  for(const c of cars){ const e = c.e; if(e.inside || !e.n) continue;
    const before = c.s < e.path.len/2, out = (before && e.due < -1.5 - e.pm ? (-e.due - 1.5 - e.pm)*.35 : 0) + (e.n > roomy(e) + 1 ? (e.n - roomy(e) - 1)*.1 : 0);
    if(out && Math.random() < out*span/e.n && !nearCam(c.x || 0, c.z || 0)){ c.dead = true; if(before) e.due++; } }
}
// at a signalled junction the whole way through it is chosen on the approach, so the driver knows the turn before the stop line
const turnLane = (lane, lanes, mv) => mv < 0 ? lane === 0 : mv > 0 ? lane === lanes - 1 : true;      // left from the first lane, right from the last
function pickNext(c, late){
  const e = c.e; c.go = false; c.wait = 0; c.late = !!late;
  if(!late && c.q && c.q.length){ c.next = c.q.shift(); c.want = null; c.mv = 0; return; }
  if(e.ways && e.ways.length){
    const w = e.ways.map(o => (.05 + TRF.flow(o.ex, state.hour, state.we)/1000)*(o.mv === 0 ? 3 : o.mv < 0 ? .8 : 1)*pull(o.ex)*((late || e.path.len < 90) && !turnLane(c.lane, e.lanes, o.mv) ? 1e-6 : 1)); let r = Math.random()*w.reduce((a, b) => a + b, 0), k = 0;
    while(k < w.length - 1 && (r -= w[k]) > 0) k++;
    const o = e.ways[k]; c.q = o.way.slice(1); c.next = o.way[0]; c.mv = o.mv; c.exit = o.ex;
    c.want = o.mv < 0 ? 0 : o.mv > 0 ? e.lanes - 1 : e.lanes > 2 && c.lane === 0 ? 1 : null; return;
  }
  c.mv = 0; c.exit = null; c.next = chooseNext(e); c.want = wantLane(e, c.next);
}
function chooseNext(e){
  const outs = (outOf.get(e.to) || []).filter(o => o.r !== e.r);
  if(!outs.length) return null;
  const n = e.path.pts.length;
  const h = Math.atan2(e.path.pts[n-1][1]-e.path.pts[n-2][1], e.path.pts[n-1][0]-e.path.pts[n-2][0]);
  const w = outs.map(o => {
    const p = o.path.pts;
    let d = Math.atan2(p[1][1]-p[0][1], p[1][0]-p[0][0]) - h; d = Math.atan2(Math.sin(d), Math.cos(d));
    if(Math.abs(d) > 2.6) return outs.length > 1 ? 0 : .03;
    return (Math.abs(d) < .5 ? 4 : 1) * (.05 + TRF.flow(o, state.hour, state.we)/1000)*pull(o);
  });
  let r = Math.random()*w.reduce((a,b)=>a+b,0);
  for(let i=0;i<outs.length;i++){ r -= w[i]; if(r <= 0) return outs[i]; }
  return outs[outs.length-1];
}
// right turns are made from the rightmost lane, left turns from the leftmost (+off = right of travel)
function wantLane(e, nx){
  if(!nx || e.lanes < 2) return null;
  const p = e.path.pts, n = p.length, q = nx.path.pts;
  const a = [p[n-1][0]-p[n-2][0], p[n-1][1]-p[n-2][1]], b = [q[1][0]-q[0][0], q[1][1]-q[0][1]];
  const la = Math.hypot(...a) || 1, lb = Math.hypot(...b) || 1, cr = (a[0]*b[1] - a[1]*b[0])/(la*lb);
  return cr > .45 ? e.lanes - 1 : cr < -.45 ? 0 : null;
}
function turnAngle(a, b){
  const m = a.ta || (a.ta = new Map()); let v = m.get(b.i); if(v === undefined) m.set(b.i, v = turnAngle0(a, b)); return v;
}
function turnAngle0(a, b){
  const p = a.path.pts, n = p.length, q = b.path.pts;
  const h0 = Math.atan2(p[n-1][1]-p[n-2][1], p[n-1][0]-p[n-2][0]), h1 = Math.atan2(q[1][1]-q[0][1], q[1][0]-q[0][0]);
  return Math.abs(Math.atan2(Math.sin(h1-h0), Math.cos(h1-h0)));
}
// smooth junction crossing: within RJ metres either side of a node, the car follows a quadratic curve
// from its lane on the incoming edge to its lane on the outgoing edge (heading eases round instead of snapping)
const RJ = 9;
const jP = {x:0, y:0, z:0, dx:1, dz:0};
function carPose(c, s){
  const e = c.e;
  let A = null, B = null, t = 0;
  const rjA = c.next ? Math.min(RJ, e.path.len/2.5, c.next.path.len/2.5) : 0, rjB = c.prev ? Math.min(RJ, c.prev.path.len/2.5, e.path.len/2.5) : 0;
  if(c.next && rjA > 1.5 && s > e.path.len - rjA){ A = [e, e.path.len - rjA, c.lat]; B = [c.next, rjA, c.next.laneOff(Math.min(c.lane, c.next.lanes-1))]; t = (s - (e.path.len - rjA))/(2*rjA); }
  else if(c.prev && rjB > 1.5 && s < rjB){ A = [c.prev, c.prev.path.len - rjB, c.prevLat]; B = [e, rjB, c.lat]; t = (rjB + s)/(2*rjB); }
  if(!A){
    // heading from a short chord, so the car turns smoothly through OSM polyline vertices instead of snapping
    const p1 = at(e.path, Math.min(e.path.len, s + 2.5), c.lat), x1 = p1.x, z1 = p1.z;
    const p0 = at(e.path, Math.max(0, s - 2.5), c.lat), x0 = p0.x, z0 = p0.z;
    const p = at(e.path, s, c.lat);
    const L = Math.hypot(x1 - x0, z1 - z0);
    if(L > .5){ p.dx = (x1 - x0)/L; p.dz = (z1 - z0)/L; }
    // lane change: nose points into the move
    const lv = (e.laneOff(c.lane) - c.lat)*1.2, yaw = Math.atan2(lv, Math.max(c.v, 3));
    if(Math.abs(yaw) > .005){ const cs = Math.cos(yaw), sn = Math.sin(yaw), dx = p.dx, dz = p.dz; p.dx = dx*cs - dz*sn; p.dz = dz*cs + dx*sn; }
    return p;
  }
  const pa = {...at(A[0].path, A[1], A[2])}, pb = {...at(B[0].path, B[1], B[2])};
  // control point: where the two lane lines meet (fallback: midpoint)
  const den = pa.dx*pb.dz - pa.dz*pb.dx;
  let cx = (pa.x + pb.x)/2, cz = (pa.z + pb.z)/2;
  if(Math.abs(den) > .05){ const k = ((pb.x - pa.x)*pb.dz - (pb.z - pa.z)*pb.dx)/den; if(k > 0 && k < 3*RJ){ cx = pa.x + pa.dx*k; cz = pa.z + pa.dz*k; } }
  t = clamp(t, 0, 1); const u = 1 - t;
  jP.x = u*u*pa.x + 2*u*t*cx + t*t*pb.x; jP.z = u*u*pa.z + 2*u*t*cz + t*t*pb.z; jP.y = u*pa.y + t*pb.y;
  const tx = 2*u*(cx - pa.x) + 2*t*(pb.x - cx), tz = 2*u*(cz - pa.z) + 2*t*(pb.z - cz), L = Math.hypot(tx, tz) || 1;
  jP.dx = tx/L; jP.dz = tz/L;
  return jP;
}
function rebuildBuckets(){
  laneBuckets.clear();
  for(const c of cars) laneBuckets.add(keyOf(c.e, c.lane), c);
  // front to back in every lane, so each car knows its leader without searching
  for(const b of laneBuckets.m) if(b && b.length){
    for(let i=1;i<b.length;i++){ const c = b[i]; let k = i - 1; while(k >= 0 && b[k].s < c.s){ b[k+1] = b[k]; k--; } b[k+1] = c; }
    b.tail = b[b.length-1]; for(let i=0;i<b.length;i++){ b[i].lead = i ? b[i-1] : null; b[i].leadE = b[i].e; b[i].leadL = b[i].lane; }
  }
}
function gapAhead(c, e, lane, s){
  const b = laneBuckets.get(keyOf(e, lane));
  let gap = Infinity;
  if(c.leadE === e && c.leadL === lane && (!c.lead || (c.lead.e === e && c.lead.lane === lane && c.lead.s > s))){ if(c.lead) gap = c.lead.s - c.lead.len - s; }
  else if(b) for(let i=0;i<b.length;i++){ const o = b[i]; if(o.s > s && o !== c){ const g = o.s - o.len - s; if(g < gap) gap = g; } }
  if(gap === Infinity && c.next && e.path.len - s < 70){                       // the road ahead matters only within braking distance
    const nb = laneBuckets.get(keyOf(c.next, Math.min(lane, c.next.lanes-1)));
    if(nb && nb.length){ const o = nb.tail, m = o && o.e === c.next ? o.s - o.len : Math.min(...nb.map(v => v.s - v.len)); gap = (e.path.len - s) + m; }
  }
  return gap;
}
function stepCars(dt, T){
  TRF.tick(T, state.hour); if(!dt) return; rebuildBuckets();
  const ACC = 2.2, BRK = 4.5;
  for(const c of cars){
    const e = c.e;
    let gap = gapAhead(c, e, c.lane, c.s);
    let stopGap = Infinity;
    if(e.stop !== null && c.s < e.stop + .5){
      const toStop = e.stop - c.s;
      if(toStop < 28 && !c.late && c.mv && !turnLane(c.lane, e.lanes, c.mv)) pickNext(c, true);       // did not reach the turning lane: go where this lane goes
      const st = TRF.light(e, c.mv);
      if(!c.go && (st === 'R' || (st === 'Y' && toStop > c.v*c.v/(2*BRK) + 1))){
        stopGap = toStop + 1.5;
        // right turn on red: full stop first (Road Traffic Act rule since 2023), then go when the road is clear and nobody has the walk signal
        if(c.mv > 0 && toStop < 5 && c.v < .3){ c.wait += dt; if(c.wait > 1.5 && c.exit && TRF.walk(e.j, 1 - e.ax) !== 'G' && laneFree(c.exit, Math.min(c.lane, c.exit.lanes - 1), 4, 14, 10)) c.go = true; }
      } else if(toStop < 25 && c.exit){                       // do not enter while the way out is full
        const b = laneBuckets.get(keyOf(c.exit, Math.min(c.lane, c.exit.lanes - 1))); if(b && b.some(o => o.s - o.len < 7 && o.v < 1.5)) stopGap = toStop + 1.5; }
    }
    // the signal of the road ahead is seen before driving onto it (short links have their stop line just behind the junction)
    const nx = c.next; if(nx && nx.stop !== null){ const far = e.path.len - c.s + nx.stop; if(far < 60 && TRF.light(nx, 0) !== 'G' && far > c.v*c.v/(2*BRK) + 1) stopGap = Math.min(stopGap, far + 1.5); }
    const vmax = e.vmax*c.drv*(c.bus ? .85 : 1);
    c.lc -= dt;
    if(e.lanes > 1 && c.lc <= 0 && gap < 30 && gap < stopGap && c.v < vmax*.8 && e.path.len - c.s > 25){
      for(const d of Math.random() < .5 ? [-1, 1] : [1, -1]){
        const nl = c.lane + d;
        if(nl < 0 || nl >= e.lanes) continue;
        if(laneFree(e, nl, c.s, 9, 7)){
          const ng = gapAhead(c, e, nl, c.s);
          if(ng > gap + 8){ c.lane = nl; c.lc = 4; gap = ng; break; }
        }
      }
    }
    // move over early to the lane the coming turn needs
    if(c.want !== null && c.want !== undefined && c.want !== c.lane && c.lc <= 0){
      const left = e.path.len - c.s;
      if(left > 12 && left < 160){ const nl = c.lane + Math.sign(c.want - c.lane); if(laneFree(e, nl, c.s, 7, 6)){ c.lane = nl; c.lc = 2.5; gap = gapAhead(c, e, nl, c.s); } }
    }
    gap = Math.min(gap, stopGap);
    // ease off before a turn so the car rolls through the junction instead of braking inside it
    let vTurn = vmax;
    if(c.next){ const left = e.path.len - c.s, ta = left < 35 ? turnAngle(e, c.next) : 0; if(ta > .35) vTurn = Math.max(5.5, vmax - (vmax - (ta > 1.2 ? 5.5 : 8))*(1 - left/35)); }
    const vt = Math.min(vmax, vTurn, Math.sqrt(2*BRK*Math.max(0, gap - 2.5)*.8));
    c.v = vt > c.v ? Math.min(vt, c.v + ACC*dt) : Math.max(vt, c.v - BRK*2*dt);
    if(gap < .6) c.v = Math.max(0, c.v - BRK*3*dt);
    const s0 = c.s, mid = e.path.len/2; c.s += c.v*dt; if(s0 < mid && c.s >= mid) e.cnt++;
    c.lat += (e.laneOff(c.lane) - c.lat)*Math.min(1, dt*1.5);
    if(c.s >= e.path.len){
      if(!c.next){ c.dead = true; continue; }
      c.s -= e.path.len;
      const nl = Math.min(c.lane, c.next.lanes-1);
      c.prev = c.e; c.prevLat = c.lat;
      c.e = c.next; c.lane = nl; c.lat = c.e.laneOff(nl);
      c.e.due = (c.e.due || 0) - 1; pickNext(c);
    }
  }
  for(let i=cars.length-1;i>=0;i--) if(cars[i].dead){ if(cars[i].bus) busCount--; cars.splice(i, 1); }
}
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0,1,0), v3 = new THREE.Vector3(), one = new THREE.Vector3(1,1,1);
function drawCars(){
  let ci = 0, bi = 0; VEH.begin();
  for(const c of cars){
    const p = carPose(c, c.s - c.len/2);
    c.x = p.x; c.z = p.z; c.dx = p.dx; c.dz = p.dz; c.y = p.y;
    q.setFromAxisAngle(up, -Math.atan2(p.dz, p.dx));
    m4.compose(v3.set(p.x, p.y + .47, p.z), q, one);     // the carriageway lies at .45-.5
    if(VEH.put(c, m4)) continue;                              // near the camera: detailed model
    if(c.bus){ if(bi < MAXBUS){ busBody.setMatrixAt(bi, m4); busWin.setMatrixAt(bi, m4); busWheel.setMatrixAt(bi, m4); busBody.setColorAt(bi, col.setHex(c.col)); bi++; } }
    else if(ci < MAXCARS){ carBody.setMatrixAt(ci, m4); carCab.setMatrixAt(ci, m4); carHead.setMatrixAt(ci, m4); carTail.setMatrixAt(ci, m4); carWheel.setMatrixAt(ci, m4); carBody.setColorAt(ci, col.setHex(c.col)); ci++; }   // colour travels with the car
  }
  ci = drawParking(ci);
  for(const c of detail.parked){                              // cars standing in the car parks mapped in OSM
    const dx = c.x - camera.position.x, dz = c.z - camera.position.z; if(dx*dx + dz*dz > 810000 || camera.position.y > 700) continue;
    if(!c.m) c.m = new THREE.Matrix4().compose(v3.set(c.x, .1, c.z), q.setFromAxisAngle(up, c.a - Math.PI/2), one);
    if(VEH.put(c, c.m) || ci >= MAXCARS) continue;
    carBody.setMatrixAt(ci, c.m); carCab.setMatrixAt(ci, c.m); carHead.setMatrixAt(ci, c.m); carTail.setMatrixAt(ci, c.m); carWheel.setMatrixAt(ci, c.m); carBody.setColorAt(ci, col.setHex(c.col)); ci++;
  }
  if(carBody.instanceColor) carBody.instanceColor.needsUpdate = true;
  VEH.end();
  carBody.count = carCab.count = carHead.count = carTail.count = carWheel.count = ci;
  busBody.count = busWin.count = busWheel.count = bi;
  if(busBody.instanceColor) busBody.instanceColor.needsUpdate = true;
  for(const m of [carBody, carCab, carHead, carTail, busBody, busWin, carWheel, busWheel]) m.instanceMatrix.needsUpdate = true;
}

/* ================= HQ underground car park (back / west side) ================= */
const PARK = (() => {
  const pod = D.buildings.find(x => x.id === HQ_PODIUM);
  if(!pod) return null;
  const towerPts = new Set(D.buildings.filter(x => HQ_TOWERS.includes(x.id)).flatMap(x => x.p.map(p => p.join(','))));
  const P = pod.p, n = P.length;
  const pc = P.reduce((a,q)=>[a[0]+q[0]/n, a[1]+q[1]/n], [0,0]);
  if(!HQ_POD || !HQ_POD.park) return null;
  const M = HQ_POD.park.M, N = HQ_POD.park.N, T = HQ_POD.park.T;
  // nearest road
  let R = null;
  D.roads.forEach(r => { for(let i=0;i<r.p.length-1;i++){
    const a = r.p[i], b = r.p[i+1], dx = b[0]-a[0], dz = b[1]-a[1], L2 = dx*dx + dz*dz || 1;
    const t = Math.max(0, Math.min(1, ((M[0]-a[0])*dx + (M[1]-a[1])*dz)/L2));
    const q = [a[0]+dx*t, a[1]+dz*t], d = Math.hypot(q[0]-M[0], q[1]-M[1]);
    if(!MAJOR.has(r.k) && (!R || d < R.d)){ const L = Math.sqrt(L2); R = {q, d, dir:[dx/L, dz/L]}; }
  }});
  if(!R || R.d > 60) R = {q:[M[0] + N[0]*12, M[1] + N[1]*12], d:12, dir:T};
  const g = new THREE.Group(); scene.add(g);
  const ang = Math.atan2(N[0], N[1]);         // rotation so that local +z = outward normal
  const W = 7.5, Hh = 4.6;
  const place = (mesh, along, out, y) => { mesh.position.set(M[0] + T[0]*along + N[0]*out, y, M[1] + T[1]*along + N[1]*out); mesh.rotation.y = ang; g.add(mesh); return mesh; };
  place(new THREE.Mesh(new THREE.BoxGeometry(W, Hh, 1.2), new THREE.MeshBasicMaterial({color:0x07090c})), 0, .2, Hh/2);           // dark opening (ramp down)
  const white = flat(0xf2f4f6, {roughness:.45, metalness:.2});
  // long thin white canopy over the drop-off, sloping down towards the road, carried on white V struts
  const can = new THREE.Mesh(new THREE.BoxGeometry(18, .45, 12), white); can.castShadow = true;
  can.position.set(M[0] + N[0]*6, 7.2, M[1] + N[1]*6); can.rotation.y = ang; can.rotateX(.06); g.add(can);
  for(const al of [-6.5, 0, 6.5]){
    for(const sd of [-1, 1]){
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, 7.6, 6), white);
      strut.position.set(M[0] + T[0]*(al + sd*1.1) + N[0]*10.5, 3.5, M[1] + T[1]*(al + sd*1.1) + N[1]*10.5);
      strut.rotation.y = ang; strut.rotateZ(sd*.3); strut.castShadow = true; g.add(strut);
    }
  }
  const pt = canvasTex(512, 96, (c) => {
    c.fillStyle = '#1f5fb0'; c.fillRect(0,0,512,96);
    c.fillStyle = '#fff'; c.fillRect(12, 12, 72, 72); c.fillStyle = '#1f5fb0'; c.font = '900 64px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('P', 48, 52);
    c.fillStyle = '#fff'; c.font = '700 40px "Noto Sans KR", sans-serif'; c.textAlign = 'left'; c.fillText('주차장 입구 · 출구', 104, 52);
  });
  place(new THREE.Mesh(new THREE.PlaneGeometry(W, W*96/512), new THREE.MeshBasicMaterial({map:pt})), 0, .9, Hh + .8);
  // driveway from the road to the portal, with a dashed centre line
  const drv = [R.q[0] - M[0], R.q[1] - M[1]], dl = Math.hypot(...drv);
  const dw = new THREE.Mesh(new THREE.PlaneGeometry(W+1, dl+2), flat(0x4a4f55, {roughness:.95}));
  dw.rotation.x = -Math.PI/2; dw.rotation.z = Math.atan2(drv[0], drv[1]) + Math.PI;
  dw.position.set((M[0]+R.q[0])/2, .42, (M[1]+R.q[1])/2); dw.receiveShadow = true; scene.add(dw);
  // barrier arms (in / out)
  const armM = new THREE.MeshStandardMaterial({color:0xffffff, roughness:.5});
  const arms = [-1, 1].map(side => {
    const piv = new THREE.Group(); piv.position.set(M[0] + T[0]*side*(W/2-.2) + N[0]*5, 1.05, M[1] + T[1]*side*(W/2-.2) + N[1]*5); piv.rotation.y = ang; scene.add(piv);
    const post = new THREE.Mesh(new THREE.BoxGeometry(.4, 1.1, .4), flat(0xd8a21a)); post.position.y = -.5; piv.add(post);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(W/2 - .6, .14, .14), armM); arm.position.x = -side*(W/2 - .6)/2; piv.add(arm);
    piv.userData.side = side; return piv;
  });
  // routes (x, z, y) for cars: from both road directions, in and out
  const right = d => [-d[1], d[0]];
  const routes = {in: [], out: []};
  for(const sg of [1, -1]){
    const d = [R.dir[0]*sg, R.dir[1]*sg], rt = right(d), lo = 1.8;
    const far = [R.q[0] - d[0]*120 + rt[0]*lo, R.q[1] - d[1]*120 + rt[1]*lo];
    const near = [R.q[0] - d[0]*8 + rt[0]*lo, R.q[1] - d[1]*8 + rt[1]*lo];
    const mouth = [R.q[0] + rt[0]*lo, R.q[1] + rt[1]*lo];
    const apron = [M[0] + N[0]*7 - T[0]*1.8*0, M[1] + N[1]*7];
    const door = [M[0] + N[0]*.5, M[1] + N[1]*.5], inside = [M[0] - N[0]*10, M[1] - N[1]*10];
    routes.in.push([[...far,0],[...near,0],[...mouth,0],[...apron,0],[...door,0],[...inside,-3]]);
    // leaving: drive out and turn the other way onto the road
    const fwd = [R.dir[0]*-sg, R.dir[1]*-sg], rt2 = right(fwd);
    const m2 = [R.q[0] + rt2[0]*lo, R.q[1] + rt2[1]*lo], far2 = [R.q[0] + fwd[0]*120 + rt2[0]*lo, R.q[1] + fwd[1]*120 + rt2[1]*lo];
    routes.out.push([[...inside,-3],[...door,0],[...apron,0],[...m2,0],[R.q[0] + fwd[0]*8 + rt2[0]*lo, 0, R.q[1] + fwd[1]*8 + rt2[1]*lo].map((v,i,a)=>i===1?0:v), [...far2,0]]);
  }
  // fix the odd point above (x, 0, z) -> (x, z, 0)
  routes.out.forEach(r => { const q = r[4]; r[4] = [q[0], q[2], 0]; });
  const prep = pts => { const segs = []; let L = 0; for(let i=0;i<pts.length-1;i++){ const a = pts[i], b = pts[i+1], l = Math.hypot(b[0]-a[0], b[1]-a[1]); segs.push({a, b, l, s:L}); L += l; } return {pts, segs, L}; };
  for(const k of ['in','out']) routes[k] = routes[k].map(prep);
  return {M, N, routes, arms, list:[]};
})();
const PARK_RATE = h => {           // cars per simulated second, in / out
  const bump = (c, w) => Math.exp(-(((h - c)/w)**2));
  return {in: .002 + .11*bump(8.2, .8) + .03*bump(13, .6) + .01*bump(10.5, 2), out: .002 + .03*bump(12, .6) + .1*bump(18.6, 1) + .01*bump(15, 2)};
};
function stepParking(dt, hour){
  if(!PARK) return;
  const r = PARK_RATE(hour);
  for(const k of ['in','out']) if(PARK.list.length < 16 && Math.random() < r[k]*dt){
    PARK.list.push({route: pick(PARK.routes[k]), s: 0, v: 7, col: CAR_COLORS[Math.floor(Math.random()*CAR_COLORS.length)], dir:k});
  }
  for(const c of PARK.list){
    const rt = c.route, left = rt.L - c.s;
    const inDrive = c.dir === 'in' ? c.s > rt.segs[2].s - 6 : c.s < rt.segs[3].s + 4;
    const vt = inDrive ? 3.2 : 8;
    // keep a gap to the car ahead on the same route
    let gap = Infinity; for(const o of PARK.list) if(o !== c && o.route === rt && o.s > c.s) gap = Math.min(gap, o.s - c.s - 6);
    const want = Math.min(vt, Math.max(0, gap)*.8);
    c.v += Math.max(-6*dt, Math.min(2.5*dt, want - c.v));
    c.s += Math.max(0, c.v)*dt;
    if(left <= 0) c.dead = true;
  }
  PARK.list = PARK.list.filter(c => !c.dead);
  // barriers lift while a car is close
  const near = PARK.list.some(c => { const p = parkAt(c); return Math.hypot(p.x - (PARK.M[0] + PARK.N[0]*5), p.z - (PARK.M[1] + PARK.N[1]*5)) < 9; });
  for(const a of PARK.arms){ const tgt = near ? a.userData.side*1.35 : 0; a.rotation.z += (tgt - a.rotation.z)*Math.min(1, dt*3); }
}
function parkAt(c){
  const rt = c.route; let sg = rt.segs[rt.segs.length-1];
  for(const g2 of rt.segs) if(c.s <= g2.s + g2.l){ sg = g2; break; }
  const t = Math.max(0, Math.min(1, (c.s - sg.s)/(sg.l || 1)));
  return {x: sg.a[0] + (sg.b[0]-sg.a[0])*t, z: sg.a[1] + (sg.b[1]-sg.a[1])*t, y: sg.a[2] + (sg.b[2]-sg.a[2])*t, dx: sg.b[0]-sg.a[0], dz: sg.b[1]-sg.a[1]};
}
function drawParking(ci){
  if(!PARK) return ci;
  for(const c of PARK.list){
    if(ci >= MAXCARS) break;
    const p = parkAt(c);
    q.setFromAxisAngle(up, -Math.atan2(p.dz, p.dx));
    m4.compose(v3.set(p.x, p.y + .45, p.z), q, one);
    if(VEH.put(c, m4)) continue;
    carBody.setMatrixAt(ci, m4); carCab.setMatrixAt(ci, m4); carHead.setMatrixAt(ci, m4); carTail.setMatrixAt(ci, m4); carWheel.setMatrixAt(ci, m4);
    carBody.setColorAt(ci, col.setHex(c.col)); ci++;
  }
  if(carBody.instanceColor) carBody.instanceColor.needsUpdate = true;
  return ci;
}

/* ================= pedestrians ================= */
const walkAdj = new Map();
D.walks.forEach((w, i) => { for(const [n, atA] of [[w.a, true], [w.b, false]]){ if(!walkAdj.has(n)) walkAdj.set(n, []); walkAdj.get(n).push({i, atA}); } });
const sidewalkRoads = [...sidewalkOff.keys()].filter(i => roadPaths[i].len > 8);
const sidewalkSet = new Set(sidewalkRoads);
const walkable = D.walks.map((w, i) => i).filter(i => walkPaths[i].len > 3);
const MAXPED = 3200;
// torso + head + hair, and four limbs hung from hips / shoulders that swing while walking
const pedBody = new THREE.InstancedMesh(mergeGeo([(() => { const g = new THREE.CapsuleGeometry(.17, .38, 3, 8); g.scale(.7, 1, 1.0); g.translate(0, 1.18, 0); return g; })()]), flat(0xffffff, {roughness:.8}), MAXPED);
const pedHead = new THREE.InstancedMesh(mergeGeo([(() => { const g = new THREE.SphereGeometry(.12, 10, 8); g.translate(0, 1.64, 0); return g; })(), (() => { const g = new THREE.CylinderGeometry(.06, .07, .1, 6); g.translate(0, 1.5, 0); return g; })()]), flat(0xe0b896), MAXPED);
const pedHair = new THREE.InstancedMesh((() => { const g = new THREE.SphereGeometry(.128, 10, 6, 0, Math.PI*2, 0, Math.PI*.55); g.translate(-.015, 1.655, 0); return g; })(), flat(0x1c1a19, {roughness:.9}), MAXPED);
const legGeo = (() => { const g = new THREE.CapsuleGeometry(.07, .7, 2, 6); g.translate(0, -.42, 0); return g; })();
const armGeo = (() => { const g = new THREE.CapsuleGeometry(.05, .5, 2, 6); g.translate(0, -.3, 0); return g; })();
const pedLegs = new THREE.InstancedMesh(legGeo, flat(0xffffff, {roughness:.85}), MAXPED*2);
const pedArms = new THREE.InstancedMesh(armGeo, flat(0xffffff, {roughness:.85}), MAXPED*2);
const pedShoe = new THREE.InstancedMesh((() => { const g = new THREE.BoxGeometry(.22, .08, .1); g.translate(.05, -.84, 0); return g; })(), flat(0x2a2a2c), MAXPED*2);
for(const m of [pedBody, pedHead, pedHair, pedLegs, pedArms, pedShoe]){ m.castShadow = m === pedBody || m === pedLegs; m.count = 0; }
scene.add(pedBody, pedHead, pedHair, pedLegs, pedArms, pedShoe);
const PANTS = [0x1f2a3a,0x2b2b2e,0x3c4a5c,0x6b5b45,0x1a1a1d,0x8a8f96,0x2f3d52];
const HAIR = [0x1c1a19,0x1c1a19,0x2e241d,0x4a3627,0x8a8580];
const SKIN = [0xe0b896,0xd8a982,0xedc6a6,0xc99a74];
for(let i=0;i<MAXPED;i++){
  const pc = PANTS[(i*7) % PANTS.length], cc = [0x22252b,0x3a4a5e,0xe8e4dc,0x7a2e2e,0x2e5a7a,0x9a8a6a,0x55606b,0xd4d0c6,0x1d1f24,0xb0473a,0x6a7d4f][i % 11];
  pedLegs.setColorAt(i*2, col.setHex(pc)); pedLegs.setColorAt(i*2+1, col.setHex(pc));
  pedArms.setColorAt(i*2, col.setHex(cc)); pedArms.setColorAt(i*2+1, col.setHex(cc));
  pedHair.setColorAt(i, col.setHex(HAIR[(i*3) % HAIR.length])); pedHead.setColorAt(i, col.setHex(SKIN[(i*5) % SKIN.length]));
}
const limbM = new THREE.Matrix4(), limbT = new THREE.Matrix4(), limbR = new THREE.Matrix4();
const setLimb = (mesh, idx, base, px, py, pz, ang) => { limbT.makeTranslation(px, py, pz); limbR.makeRotationZ(ang); limbM.multiplyMatrices(base, limbT).multiply(limbR); mesh.setMatrixAt(idx, limbM); };
const CLOTHES = [0x22252b,0x3a4a5e,0xe8e4dc,0x7a2e2e,0x2e5a7a,0x9a8a6a,0x55606b,0xd4d0c6,0x1d1f24,0xb0473a,0x6a7d4f];
for(let i=0;i<MAXPED;i++) pedBody.setColorAt(i, col.setHex(CLOTHES[i % CLOTHES.length]));
/* detailed people near the camera: shaped torso, face, hair styles, jointed knees and elbows, shoes, skirts and bags. Farther away the plain figures above are used. */
const FOLK = (() => {
  // stack of ellipses [y, rx (front-back), rz (side), cx]
  const loft = (st, seg = 12) => { const pos = [], idx = [], uvs = [];
    st.forEach(([y, a, b, cx = 0], i) => { for(let k=0;k<=seg;k++){ const t = k/seg*Math.PI*2; pos.push(cx + Math.cos(t)*a, y, Math.sin(t)*b); uvs.push(0, 0); } if(i) for(let k=0;k<seg;k++){ const q = (i-1)*(seg+1) + k; idx.push(q, q+seg+1, q+1, q+1, q+seg+1, q+seg+2); } });
    const up2 = st[st.length-1][0] > st[0][0]; if(!up2) for(let i=0;i<idx.length;i+=3) [idx[i+1], idx[i+2]] = [idx[i+2], idx[i+1]];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const N = g.attributes.normal; for(let i=0;i<st.length;i++){ const a = i*(seg+1), b = a + seg, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x/l, y/l, z/l); N.setXYZ(b, x/l, y/l, z/l); }
    return g; };
  const ball = (r, sx, sy, sz, x, y, z, a = 12, b = 9) => { const g = new THREE.SphereGeometry(r, a, b); g.scale(sx, sy, sz); g.translate(x, y, z); return g; };
  const cut = (g, keep) => { const s = g.toNonIndexed(), P = s.attributes.position, N = s.attributes.normal, p = [], n = []; for(let i=0;i<P.count;i+=3){ const x = (P.getX(i)+P.getX(i+1)+P.getX(i+2))/3, y = (P.getY(i)+P.getY(i+1)+P.getY(i+2))/3, z = (P.getZ(i)+P.getZ(i+1)+P.getZ(i+2))/3; if(keep(x, y, z)) for(let k=i;k<i+3;k++){ p.push(P.getX(k), P.getY(k), P.getZ(k)); n.push(N.getX(k), N.getY(k), N.getZ(k)); } }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return o; };
  const bx = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return paintGeo(g, c); };
  const cap = ball(1, .118, .125, .1, -.012, 1.652, 0, 16, 12), hairline = (x, y) => !(x > .03 && y < 1.69) && !(x > -.045 && y < 1.6) && y > 1.55;
  const G = {
    torso: mergeAll([loft([[.885,.118,.166],[.93,.112,.16],[1.0,.102,.15],[1.1,.095,.14],[1.22,.11,.158,.004],[1.33,.112,.172,.004],[1.39,.096,.166],[1.425,.078,.135],[1.45,.062,.09],[1.475,.052,.056]], 16)]),
    skin: mergeAll([loft([[1.42,.05,.052],[1.54,.046,.05]], 10), ball(1, .103, .128, .083, 0, 1.64, 0, 16, 12), ball(1, .062, .058, .056, .02, 1.562, 0, 12, 9), ball(1, .016, .024, .011, .101, 1.634, 0, 6, 5), ball(1, .02, .03, .012, -.005, 1.635, .085, 6, 5), ball(1, .02, .03, .012, -.005, 1.635, -.085, 6, 5)]),
    face: mergeAll([...[1, -1].flatMap(s => [bx(.012, .013, .024, .0965, 1.655, s*.034, 0x1b1512), bx(.01, .007, .034, .1, 1.682, s*.035, 0x3a2a20)]), bx(.008, .007, .032, .083, 1.586, 0, 0xb06a5e)]),
    hair0: cut(cap, hairline),
    hair1: mergeAll([cut(cap, hairline), loft([[1.68,.07,.103,-.045],[1.55,.062,.108,-.055],[1.42,.05,.105,-.075],[1.32,.03,.08,-.09]], 12)]),
    hair2: mergeAll([cut(cap, hairline), ball(.05, 1, 1, 1, -.12, 1.71, 0, 10, 8)]),
    hair3: mergeAll([cut(cap, (x, y) => y > 1.66 || (x < -.03 && y > 1.57)), cut(ball(1, .124, .125, .108, -.008, 1.665, 0, 16, 10), (x, y) => y > 1.69), (() => { const g = new THREE.CylinderGeometry(.09, .09, .012, 14, 1, false, 0, Math.PI); g.scale(1.1, 1, .95); g.translate(.075, 1.7, 0); return g; })()]),
    thigh: loft([[.03,.06,.06],[-.05,.082,.078],[-.22,.07,.068],[-.44,.053,.052]], 10),
    shin: loft([[.03,.045,.045],[0,.054,.053],[-.12,.056,.052,-.006],[-.3,.042,.04],[-.41,.036,.036]], 10),
    shoe: mergeAll([paintGeo(ball(1, .135, .055, .048, .055, -.405, 0, 12, 8), 0xffffff), bx(.262, .022, .092, .052, -.445, 0, 0xd9d6cf)]),
    upper: loft([[.05,.008,.008],[.043,.028,.027],[.02,.047,.044],[-.02,.05,.047],[-.14,.043,.041],[-.29,.036,.035]], 10),
    fore: loft([[.02,.034,.033],[0,.037,.035],[-.12,.032,.03],[-.23,.024,.022]], 10),
    hand: mergeAll([ball(1, .026, .05, .017, .004, -.275, 0, 8, 7), ball(1, .011, .028, .01, .025, -.26, 0, 6, 5)]),
    hip: loft([[.77,.05,.09],[.81,.092,.142],[.88,.108,.156],[.96,.098,.146]], 14),
    skirt: loft([[1.0,.098,.145],[.9,.12,.17],[.72,.15,.2],[.52,.175,.225]], 16),
    pack: mergeAll([(() => { const g = new THREE.CapsuleGeometry(.12, .2, 4, 10); g.scale(.62, 1, 1.05); g.translate(-.165, 1.2, 0); return paintGeo(g, 0xffffff); })(), bx(.05, .15, .17, -.245, 1.13, 0, 0xc8c8c8), ...[1, -1].map(s => bx(.02, .32, .035, .108, 1.26, s*.095, 0xb0b0b0))]),
    bag: mergeAll([bx(.24, .2, .085, .0, .74, .275, 0xffffff), bx(.012, .46, .012, .0, 1.05, .25, 0x999999)])
  };
  const CAP = 420, mat = o => new THREE.MeshStandardMaterial(Object.assign({color:0xffffff, vertexColors:true, side:THREE.DoubleSide, roughness:.85}, o));
  const cloth = mat(), skinM = mat({roughness:.6}), hairM = mat({roughness:.55}), M = {};
  for(const k in G){ if(!G[k].attributes.color) paintGeo(G[k], 0xffffff); const two = /thigh|shin|shoe|upper|fore|hand/.test(k);
    const im = new THREE.InstancedMesh(G[k], /skin|hand|face/.test(k) ? skinM : /hair/.test(k) ? hairM : cloth, two ? CAP*2 : CAP); im.count = 0; im.frustumCulled = false; im.castShadow = !/face|hand|hair[0-3]/.test(k); im.receiveShadow = true; im.name = 'folk-' + k; im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(im.instanceMatrix.count*3), 3); scene.add(im); M[k] = im; }
  const C = h => new THREE.Color(h), SK = [0xe6bf9f, 0xdcae8a, 0xefcbae, 0xcf9f7a].map(C), HR = [0x17130f, 0x1d1713, 0x2c1f17, 0x4d3526, 0x8c8782].map(C), WHITE = C(0xffffff);
  const TOP = [0x22252b,0x34445a,0xe9e6df,0x7a3034,0x3b627f,0xa79877,0x5b6470,0xd6d1c6,0x1c1e23,0xb7604c,0x6f7f58,0xf2f1ee,0x9fb4c8,0xc9a9a6].map(C), LEG = [0x1f2a3a,0x2b2b2e,0x3f5470,0x7a6a52,0x1a1a1d,0x8a8f96,0x2f3d52,0xc7bca6].map(C), SHOE = [0xf1f0ec,0x222326,0x5a4030,0xe6e4de,0x33363b].map(C), BAG = [0x23262b,0x6b4a33,0x3c4a5e,0xa5502f,0xd9cdb8].map(C);
  const look = p => p.look || (p.look = (() => { const f = Math.random() < .5, r = Math.random(), kid = Math.random() < .05, sk = f && Math.random() < .3;
    return {f, sk, top: pick(TOP), leg: sk && Math.random() < .5 ? pick(TOP) : pick(LEG), skin: pick(SK), hair: pick(HR), shoe: pick(SHOE), bagC: pick(BAG), capC: pick(BAG), hk: f ? (r < .55 ? 1 : r < .8 ? 2 : r < .93 ? 0 : 3) : r < .86 ? 0 : 3, bag: Math.random() < .24 ? 'pack' : f && Math.random() < .4 ? 'bag' : null, short: Math.random() < .55,
      h: (f ? rnd(.9, .97) : rnd(.96, 1.05))*(kid ? .68 : 1), w: f ? .9 : 1.03}; })());
  const n = {}, B = new THREE.Matrix4(), A = new THREE.Matrix4(), T = new THREE.Matrix4(), R2 = new THREE.Matrix4(), S = new THREE.Matrix4();
  const add = (k, m, c) => { const i = n[k]++; M[k].setMatrixAt(i, m); M[k].setColorAt(i, c); };
  let used = 0;
  return {look,
    begin(){ used = 0; for(const k in M) n[k] = 0; },
    // sw: phase of the stride (null = standing), arm: fixed arm angle (cheering), bend: elbow
    put(p, m, ph, arm){
      if(used >= CAP || Math.hypot(m.elements[12] - camera.position.x, m.elements[13] - camera.position.y, m.elements[14] - camera.position.z) > 95) return false;
      used++; const L = look(p); B.copy(m).multiply(S.makeScale(L.h, L.h, L.h*L.w));
      add('torso', B, L.top); add('skin', B, L.skin); add('face', B, WHITE); add('hair' + L.hk, B, L.hk === 3 ? L.capC : L.hair);
      add(L.sk ? 'skirt' : 'hip', B, L.leg); if(L.bag) add(L.bag, B, L.bagC);
      for(const s of [1, -1]){
        const f = ph === null ? 0 : ph + (s > 0 ? 0 : Math.PI), a = ph === null ? .02 : Math.sin(f)*(L.sk ? .34 : .44) + .05, knee = ph === null ? .03 : .1 + .85*Math.max(0, Math.cos(f + .25));
        A.multiplyMatrices(B, T.makeTranslation(0, .9, s*.085)).multiply(R2.makeRotationZ(a)); add('thigh', A, L.sk ? L.skin : L.leg);
        A.multiply(T.makeTranslation(0, -.43, 0)).multiply(R2.makeRotationZ(-knee)); add('shin', A, L.sk ? L.skin : L.leg); add('shoe', A, L.shoe);
        const u = arm !== undefined && arm !== null ? arm : ph === null ? .06 : -Math.sin(f)*.42;
        A.multiplyMatrices(B, T.makeTranslation(0, 1.385, s*.18)).multiply(R2.makeRotationX(-s*.07)).multiply(R2.makeRotationZ(u)); add('upper', A, L.top);
        A.multiply(T.makeTranslation(0, -.28, 0)).multiply(R2.makeRotationZ(arm ? .5 : .22 + (ph === null ? 0 : .25*Math.max(0, -Math.sin(f))))); add('fore', A, L.short ? L.skin : L.top); add('hand', A, L.skin);
      }
      return true; },
    end(){ for(const k in M){ M[k].count = n[k]; if(n[k]){ M[k].instanceMatrix.needsUpdate = true; M[k].instanceColor.needsUpdate = true; } } }};
})();
const peds = [];
const farColors = (k, L) => { pedBody.setColorAt(k, L.top); pedHead.setColorAt(k, L.skin); pedHair.setColorAt(k, L.hair); for(const j of [k*2, k*2+1]){ pedLegs.setColorAt(j, L.leg); pedArms.setColorAt(j, L.short ? L.skin : L.top); } };
// event props and crowd layouts
for(const e of EVENTS){
  const grp = new THREE.Group(), gy = MOUNDS.length ? groundH(e.x, e.z) : 0;
  const fx = Math.cos(e.face), fz = Math.sin(e.face);            // direction the stage faces / market axis
  e.crowd = [];
  if(e.k === 'concert'){
    const sx = e.x - fx*14, sz = e.z - fz*14, yaw = -Math.atan2(fz, fx);
    const stage = new THREE.Mesh(new THREE.BoxGeometry(6, 1, 10), flat(0x2b2f36)); stage.position.set(sx, gy + .5 + .3, sz); stage.rotation.y = yaw; grp.add(stage);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(6.4, .3, 10.4), flat(0xf2f2f2)); roof.position.set(sx, gy + 6.2, sz); roof.rotation.y = yaw; grp.add(roof);
    for(const [a, b] of [[-3, -5], [-3, 5], [3, -5], [3, 5]]){ const post = new THREE.Mesh(new THREE.BoxGeometry(.25, 5.6, .25), flat(0x9aa0a6, {metalness:.6})); post.position.set(sx + a*Math.cos(yaw) + b*Math.sin(yaw), gy + 3.4, sz - a*Math.sin(yaw) + b*Math.cos(yaw)); grp.add(post); }
    for(const b of [-6, 6]){ const spk = new THREE.Mesh(new THREE.BoxGeometry(1, 2.4, 1), flat(0x15171a)); spk.position.set(sx + b*Math.sin(yaw) + fx*1.5, gy + 1.8, sz + b*Math.cos(yaw) + fz*1.5); spk.rotation.y = yaw; grp.add(spk); }
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.6), new THREE.MeshStandardMaterial({map: canvasTex(512, 96, (g, w, h) => { g.fillStyle = '#c62f52'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '700 54px "Noto Sans KR", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('센트럴파크 버스킹', w/2, h/2 + 2); }), side:THREE.DoubleSide}));
    banner.position.set(sx + fx*.2, gy + 5.2, sz + fz*.2); banner.rotation.y = yaw + Math.PI/2; grp.add(banner);
    // performers on stage, audience in a fan in front
    for(let i=0;i<3;i++) e.crowd.push({x: sx + fx*.5 + Math.sin(yaw)*(i - 1)*2.2, z: sz + fz*.5 + Math.cos(yaw)*(i - 1)*2.2, yaw: yaw, ph: i, cheer: false});
    for(let row=0; row<9; row++) for(let j=-(5 + row); j<=5 + row; j++){
      if(Math.random() < .2) continue;
      const d = 5 + row*1.3 + rnd(-.3, .3), a = j*.065 + rnd(-.03, .03), dx = Math.cos(e.face + a), dz = Math.sin(e.face + a);
      const x = sx + dx*d, z = sz + dz*d;
      e.crowd.push({x, z, yaw: -Math.atan2(-dz, -dx), ph: Math.random()*6, cheer: Math.random() < .18});
    }
    // the performers stand 1 m up on the stage
    for(let i=0;i<3;i++) e.crowd[i].stage = true;
  } else {
    const tentMat = [0xf5f5f5, 0xe6eef6, 0xf3e6d6].map(c => flat(c, {side:THREE.DoubleSide})), tableMat = flat(0x8b6b4a);
    const ring = (rr, n) => { for(let i=0;i<n;i++){ const a = i/n*Math.PI*2, x = e.x + Math.cos(a)*rr, z = e.z + Math.sin(a)*rr*.55, g = (rr > 13 ? -1 : 1)/Math.hypot(Math.cos(a)*.55, Math.sin(a)), ox = Math.cos(a)*.55*g, oz = Math.sin(a)*g, yaw = -Math.atan2(oz, ox);   // (ox, oz): the side the stall sells to, the lane between the rings
      const tent = new THREE.Mesh(new THREE.ConeGeometry(2.1, 1.1, 4, 1, true), tentMat[i % 3]); tent.position.set(x, gy + 3.1, z); tent.rotation.y = yaw + Math.PI/4; grp.add(tent);
      for(const [a2, b2] of [[-1.4, -1.4], [-1.4, 1.4], [1.4, -1.4], [1.4, 1.4]]){ const pole = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 2.6, 4), flat(0xb0b4b8)); pole.position.set(x + a2*Math.cos(yaw) - b2*Math.sin(yaw), gy + 1.3 + .3, z + a2*Math.sin(yaw) + b2*Math.cos(yaw)); grp.add(pole); }
      const table = new THREE.Mesh(new THREE.BoxGeometry(.9, .8, 2.2), tableMat); table.position.set(x, gy + .7, z); table.rotation.y = yaw; grp.add(table);
      const goods = new THREE.Mesh(new THREE.BoxGeometry(.6, .25, 1.8), flat([0xd9534f, 0x5bc0de, 0xf0ad4e, 0x5cb85c][i % 4])); goods.position.set(x, gy + 1.22, z); goods.rotation.y = yaw; grp.add(goods);
      e.crowd.push({x: x - ox*.85, z: z - oz*.85, yaw, ph: i, v: 0, static: true});                                   // the seller behind the table
      for(const w of [-.6, .5]) if(Math.random() < .7) e.crowd.push({x: x + ox*.95 - oz*w, z: z + oz*.95 + ox*w, yaw: yaw + Math.PI + rnd(-.3, .3), ph: i, v: 0, static: true});   // customers in front of it
    } };
    ring(17, 14); ring(9, 8);
    for(let i=0;i<60;i++){ const o = i % 2; e.crowd.push({rr: o ? rnd(13.2, 14) : rnd(12, 12.8), v: rnd(.8, 1)*(o ? 1 : -1), ph: (i + rnd(-.3, .3))/60*6.283}); }   // strolling the lane, keeping to one side each way
  }
  grp.position.y = -.12; scene.add(grp); e.stuff = grp;     // props rest on the lawn
  e.lbl = addLabelLater(e.name, e.x, gy + 12, e.z);
}
const hotspots = [[0, 0], ...(D.entrances || []).map(e => [e[0], e[1]])];
function spawnPed(){
  const foot = Math.random() < .5 && walkable.length;
  for(let t=0;t<4;t++){
    let i, path, net;
    if(foot || !sidewalkRoads.length){ i = pick(walkable); path = walkPaths[i]; net = 'w'; }
    else { i = pick(sidewalkRoads); path = roadPaths[i]; net = 'r'; }
    if(!path) return;
    const m = path.pts[Math.floor(path.pts.length/2)];
    const near = hotspots.some(h => Math.abs(h[0]-m[0]) + Math.abs(h[1]-m[1]) < 500);
    if(!near && Math.random() < .45) continue;
    peds.push({net, i, dir: Math.random()<.5 ? 1 : -1, s: rnd(0, path.len), v: rnd(1.0, 1.5), side: Math.random()<.5 ? -1 : 1, off: rnd(-.7, .7), ph: Math.random()*6});
    return;
  }
}
function pedNext(p){
  const edge = (p.net === 'w' ? D.walks : D.roads)[p.i];
  const node = p.dir > 0 ? edge.b : edge.a;
  let opts = ((p.net === 'w' ? walkAdj : deg).get(node) || []).filter(o => o.i !== p.i);
  if(p.net === 'r') opts = opts.filter(o => sidewalkSet.has(o.i));
  if(!opts.length){ if(onBoard(node)) return false; p.dir = -p.dir; return true; }
  const o = pick(opts);
  p.i = o.i; p.dir = o.atA ? 1 : -1;
  p.s = o.atA ? 0 : (p.net === 'w' ? walkPaths : roadPaths)[o.i].len;
  return true;
}
// places where a footpath enters a carriageway at a signal: [s going forward, s going back, junction, axis]
const walkGate = new Map();
D.walks.forEach((w, i) => { const path = walkPaths[i]; if(!path || w.br) return; let a = null; const L = [];
  for(let s=0; s<=path.len; s+=1){ const p = at(path, s, 0), on = onCarriage(p.x, p.z); if(on && a === null) a = s; if((!on || s + 1 > path.len) && a !== null){ if(s - a > 3) L.push([a, s]); a = null; } }
  const g = []; for(const [s0, s1] of L){ const p = at(path, (s0 + s1)/2, 0), x = p.x, z = p.z, an = Math.atan2(p.dz, p.dx); let j = null, bd = 34*34; for(const q of TRF.J) if(q.ph){ let d = 1e9; for(const n of q.nodes) d = Math.min(d, (D.nodes[n][0]-x)**2 + (D.nodes[n][1]-z)**2); if(d < bd){ bd = d; j = q; } } if(j) g.push([s0, s1, j, TRF.axisOf(j, an)]); }
  if(g.length) walkGate.set(i, g); });
// sidewalks run on to the junction centre: hold at the kerb before it
const kerbGate = (p, len) => { const r = D.roads[p.i], j = TRF.at.get(p.dir > 0 ? r.b : r.a); if(!j || !j.ph) return null; let c = p.dir > 0 ? r.gb : r.ga; if(c === undefined){ const n = p.dir > 0 ? r.b : r.a; c = Math.max(...deg.get(n).filter(x => x.i !== p.i).map(x => roadW(D.roads[x.i])/2), 4) + 1.5; if(p.dir > 0) r.gb = c; else r.ga = c; }
  const q = roadPaths[p.i].pts, m = q.length, a = p.dir > 0 ? Math.atan2(q[m-1][1]-q[m-2][1], q[m-1][0]-q[m-2][0]) : Math.atan2(q[1][1]-q[0][1], q[1][0]-q[0][0]); return [p.dir > 0 ? len - c : c, j, TRF.axisOf(j, a)]; };
function mayWalk(p, step, len){
  if(p.net === 'w'){ const g = walkGate.get(p.i); if(g) for(const [s0, s1, j, x] of g){ const k = p.dir > 0 ? s0 - .6 : s1 + .6; if((k - p.s)*p.dir >= 0 && (k - p.s - step)*p.dir <= 0) return TRF.walk(j, x) === 'G'; } return true; }
  const g = kerbGate(p, len); return !g || !((g[0] - p.s)*p.dir >= 0 && (g[0] - p.s - step)*p.dir <= 0) || TRF.walk(g[1], g[2]) === 'G';
}
function stepPeds(dt, target){
  if(!dt) return;
  for(const p of peds){
    const len = (p.net === 'w' ? walkPaths : roadPaths)[p.i].len;
    p.stand = !mayWalk(p, p.v*dt*p.dir, len); if(p.stand) continue;
    p.s += p.v*dt*p.dir;
    if(p.s > len || p.s < 0){ if(peds.length > target*1.03 || !pedNext(p)) p.dead = true; }
  }
  for(let i=peds.length-1;i>=0;i--) if(peds[i].dead) peds.splice(i, 1);
}
function drawPeds(t){
  let k = 0; FOLK.begin();
  for(const p of peds){
    if(k >= MAXPED) break;
    let pos;
    if(p.net === 'w') pos = at(walkPaths[p.i], p.s, p.off);
    else {
      const r = D.roads[p.i], off = sidewalkOff.get(p.i) || roadW(r)/2 + 3;
      pos = at(roadPaths[p.i], p.s, (r.ow ? 1 : p.side)*off + p.off*.5);
    }
    p.x = pos.x; p.z = pos.z; p.dx = pos.dx*p.dir; p.dz = pos.dz*p.dir; p.y = pos.y;
    q.setFromAxisAngle(up, -Math.atan2(p.dz, p.dx));
    const lift = p.net === 'w' && walkPaths[p.i].rise ? 1.1 : (p.net === 'w' ? .63 : .72);
    const low = pos.y > .05 || lift > 1 || isPaved(pos.x, pos.z) ? 0 : lift - .16; p.lo = p.lo === undefined ? low : p.lo + (low - p.lo)*.2;      // bare ground beside the pavement
    const ph = p.stand ? Math.PI/2 : t*p.v*5.2 + p.ph, sw = p.stand ? 0 : Math.sin(ph)*.55;
    m4.compose(v3.set(pos.x, pos.y + lift - p.lo + Math.abs(Math.cos(ph))*.025, pos.z), q, one);
    if(FOLK.put(p, m4, p.stand ? null : ph)) continue;
    farColors(k, FOLK.look(p));
    pedBody.setMatrixAt(k, m4); pedHead.setMatrixAt(k, m4); pedHair.setMatrixAt(k, m4);
    setLimb(pedLegs, k*2, m4, 0, .9, .1, sw); setLimb(pedLegs, k*2+1, m4, 0, .9, -.1, -sw);
    setLimb(pedShoe, k*2, m4, 0, .9, .1, sw); setLimb(pedShoe, k*2+1, m4, 0, .9, -.1, -sw);
    setLimb(pedArms, k*2, m4, 0, 1.43, .23, -sw*.8); setLimb(pedArms, k*2+1, m4, 0, 1.43, -.23, sw*.8);
    k++;
  }
  // event crowds (only while the event runs): audience bobbing and clapping, market-goers drifting between stalls
  for(const e of EVENTS){
    const on = state.hour >= e.h0 && state.hour < e.h1; if(e.lbl) e.lbl.el.style.display = on ? '' : 'none';
    if(e.stuff) e.stuff.visible = on;
    if(!on) continue;
    for(const a of e.crowd){
      if(k >= MAXPED) break;
      let x = a.x, z = a.z, yaw = a.yaw, sw = 0, bob = 0, arm = 0;
      if(e.k === 'concert'){ bob = Math.max(0, Math.sin(t*4.2 + a.ph))*.07; arm = a.cheer ? 2.6 + Math.sin(t*6 + a.ph)*.3 : Math.sin(t*8 + a.ph)*.35; }
      else if(!a.static){ const u = t*.08*a.v + a.ph; x = e.x + Math.cos(u)*a.rr; z = e.z + Math.sin(u)*a.rr*.55; { const g = Math.sign(a.v || 1); yaw = -Math.atan2(Math.cos(u)*.55*g, -Math.sin(u)*g); } sw = Math.sin(t*Math.abs(a.v)*4.5 + a.ph)*.45; }
      const gy = (MOUNDS.length ? groundH(x, z) : 0) + (a.stage ? .99 : 0);
      q.setFromAxisAngle(up, yaw);
      m4.compose(v3.set(x, gy + .19 + bob, z), q, one);      // feet on the park lawn (.18)
      if(FOLK.put(a, m4, e.k !== 'concert' && !a.static ? t*Math.abs(a.v)*4.5 + a.ph : null, e.k === 'concert' ? arm : null)) continue;
      farColors(k, FOLK.look(a));
      pedBody.setMatrixAt(k, m4); pedHead.setMatrixAt(k, m4); pedHair.setMatrixAt(k, m4);
      setLimb(pedLegs, k*2, m4, 0, .9, .1, sw); setLimb(pedLegs, k*2+1, m4, 0, .9, -.1, -sw);
      setLimb(pedShoe, k*2, m4, 0, .9, .1, sw); setLimb(pedShoe, k*2+1, m4, 0, .9, -.1, -sw);
      setLimb(pedArms, k*2, m4, 0, 1.43, .23, e.k === 'concert' ? arm : -sw*.8); setLimb(pedArms, k*2+1, m4, 0, 1.43, -.23, e.k === 'concert' ? arm : sw*.8);
      k++;
    }
  }
  FOLK.end(); for(const m of [pedBody, pedHead, pedHair, pedLegs, pedArms]) if(m.instanceColor) m.instanceColor.needsUpdate = true;
  pedBody.count = pedHead.count = pedHair.count = k; pedLegs.count = pedArms.count = pedShoe.count = k*2;
  for(const m of [pedBody, pedHead, pedHair, pedLegs, pedArms, pedShoe]) m.instanceMatrix.needsUpdate = true;
}

/* ================= Central Park details =================
   Korean pavilions (송하정·청명정·명경정), stone canal banks with reeds, park lamps and benches,
   the sculpture park, flower beds in the terrace / walking gardens */
const CPARK = greenList.filter(g => g.n && /센트럴파크|조각파크|테라스정원|산책정원|토끼섬/.test(g.n));
const inCPark = (x, z) => CPARK.some(g => { const b = g.b || (g.b = bbox(g.p)); return x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && pip(x, z, g.p); });
const CANALS = waterList.filter(w => w.t === 'water' && w.p.some(([x, z]) => inCPark(x, z)));
{
  const IM = (geo, mat, n, shadow = true) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.count = n; m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m; };
  const put = (m, i, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) => { tmp.position.set(x, y, z); tmp.rotation.set(0, ry, 0); tmp.scale.set(sx, sy, sz); tmp.updateMatrix(); m.setMatrixAt(i, tmp.matrix); };

  // --- hanok: 경원재 앰배서더 인천 + Songdo Hanok Village (stone base, white walls with timber frame, hipped giwa roof with lifted corners)
  const hanoks = D.buildings.filter(isHanok);
  if(hanoks.length){
    const wallT = canvasTex(128, 64, (c2, w, h) => { c2.fillStyle = '#f2ede2'; c2.fillRect(0,0,w,h); c2.fillStyle = '#6b3b24';
      for(let x=0;x<=w;x+=32) c2.fillRect(x, 0, 5, h); c2.fillRect(0, 0, w, 6); c2.fillRect(0, h-8, w, 8); c2.fillRect(0, h*.45, w, 3);
      c2.fillStyle = '#b9c7cf'; for(let x=8;x<w;x+=32) c2.fillRect(x, 12, 18, 18); });
    const wallM = new THREE.MeshStandardMaterial({map:wallT, roughness:.85}), giwa = flat(0x34383e, {roughness:.65, side:THREE.DoubleSide}), baseM = flat(0xbdb4a4);
    const roofGeo = (w, d, h, o, lift) => {
      const W = w/2 + o, Dd = d/2 + o, rx = Math.max(.5, w/2 - d*.32);
      const v = [[-W,lift,-Dd],[W,lift,-Dd],[W,lift,Dd],[-W,lift,Dd],[-rx,h,0],[rx,h,0],[0,0,-Dd],[0,0,Dd],[-W,0,0],[W,0,0]];
      // faces with mid-edge vertices so the eaves sag in the middle and lift at the corners
      const f = [[0,6,4],[6,5,4],[6,1,5],[3,4,7],[7,4,5],[7,5,2],[0,4,8],[8,4,3],[1,9,5],[9,2,5]];
      const pos = []; for(const t of f) for(const k of t) pos.push(...v[k]);
      const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g2.computeVertexNormals(); return g2;
    };
    const hullPts = [];
    for(const b of hanoks){
      const H = convexHull(b.p); let best = 0, ang = 0;
      for(let i=0;i<H.length;i++){ const A = H[i], B = H[(i+1)%H.length], L = Math.hypot(B[0]-A[0], B[1]-A[1]); if(L > best){ best = L; ang = Math.atan2(B[1]-A[1], B[0]-A[0]); } }
      const ca = Math.cos(ang), sa = Math.sin(ang);
      let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
      for(const [x, z] of b.p){ const u = x*ca + z*sa, v = -x*sa + z*ca; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      const uc = (u0+u1)/2, vc = (v0+v1)/2, cx = uc*ca - vc*sa, cz = uc*sa + vc*ca, w = Math.max(4, (u1-u0)*.92), d = Math.max(4, Math.min(12, (v1-v0)*.92));
      const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = -ang; scene.add(g);
      const base = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 1, d + 1.2), baseM); base.position.y = .5; base.receiveShadow = true; g.add(base);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 3.4, d), wallM); wall.position.y = 2.7; wall.castShadow = true; g.add(wall);
      const roof = new THREE.Mesh(roofGeo(w, d, Math.min(4.5, d*.42), 1.6, .55), giwa); roof.position.y = 4.4; roof.castShadow = true; g.add(roof);
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(Math.max(.6, w - d*.64), .35, .5), flat(0x23262a)); ridge.position.y = 4.4 + Math.min(4.5, d*.42) + .15; g.add(ridge);
      if(!/^103550259/.test(String(b.id))) hullPts.push(...b.p);
    }
    // stone wall (담장) with a tiled cap around the 경원재 compound
    if(hullPts.length > 3){
      const ring2 = offsetConvex(convexHull(hullPts), () => 7), n2 = ring2.length;
      for(let i=0;i<n2;i++){
        const A = ring2[i], B = ring2[(i+1)%n2], L = Math.hypot(B[0]-A[0], B[1]-A[1]), ry = Math.atan2(B[0]-A[0], B[1]-A[1]);
        const gate = L > 30 && i === 0;
        for(const [t0, t1] of gate ? [[0, .42], [.58, 1]] : [[0, 1]]){
          const len = L*(t1-t0), mx = A[0] + (B[0]-A[0])*(t0+t1)/2, mz = A[1] + (B[1]-A[1])*(t0+t1)/2;
          const wl = new THREE.Mesh(new THREE.BoxGeometry(.7, 2, len), flat(0xd8cdb8)); wl.position.set(mx, 1, mz); wl.rotation.y = ry; wl.castShadow = true; scene.add(wl);
          const cp = new THREE.Mesh(new THREE.BoxGeometry(1.3, .35, len + .4), giwa); cp.position.set(mx, 2.15, mz); cp.rotation.y = ry; scene.add(cp);
        }
      }
    }
  }

  // --- Korean pavilions (정자): stone base, red-brown timber posts, dark tiled hip roof with flared eaves
  const pav = D.buildings.filter(isPavilion);
  const stoneM = flat(0xcfc8bb), postM = flat(0x7a2f22), roofM = flat(0x3d4148, {roughness:.7}), danM = flat(0x2f7a5e);
  for(const b of pav){
    const [x0, z0, x1, z1] = bbox(b.p), cx = (x0+x1)/2, cz = (z0+z1)/2, r = Math.max(4, Math.min(9, Math.max(x1-x0, z1-z0)/2));
    const sides = b.p.length >= 7 ? 6 : 4, g = new THREE.Group(); g.position.set(cx, 0, cz); scene.add(g);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r*1.05, r*1.12, 1, sides), stoneM); base.position.y = .5; base.rotation.y = Math.PI/sides; g.add(base);
    for(let k=0;k<sides;k++){
      const a = k/sides*Math.PI*2, post = new THREE.Mesh(new THREE.CylinderGeometry(.22, .25, 3.2, 6), postM);
      post.position.set(Math.cos(a)*r*.82, 2.6, Math.sin(a)*r*.82); post.castShadow = true; g.add(post);
    }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(r*.9, r*.9, .5, sides, 1, true), danM); beam.position.y = 4.3; beam.rotation.y = Math.PI/sides; g.add(beam);
    const eave = new THREE.Mesh(new THREE.CylinderGeometry(r*.95, r*1.4, .9, sides), roofM); eave.position.y = 4.8; eave.rotation.y = Math.PI/sides; eave.castShadow = true; g.add(eave);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(r*1.02, r*.75, sides), roofM); roof.position.y = 5.25 + r*.375; roof.rotation.y = Math.PI/sides; roof.castShadow = true; g.add(roof);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(.35, 8, 6), roofM); knob.position.y = 5.3 + r*.75; g.add(knob);
  }

  // --- canal banks: stone revetment + reed clumps
  const wallPts = [], reedPts = [];
  for(const w of CANALS){
    const ring = w.p;
    for(let i=0;i<ring.length;i++){
      const A = ring[i], B = ring[(i+1)%ring.length], L = Math.hypot(B[0]-A[0], B[1]-A[1]);
      if(L < .5) continue;
      const ang = Math.atan2(B[0]-A[0], B[1]-A[1]);
      for(let d=0; d<L; d+=3){
        const t = (d + 1.5)/L, x = A[0] + (B[0]-A[0])*t, z = A[1] + (B[1]-A[1])*t;
        if(!inCPark(x, z) && !inWater(x + 3, z) && !inWater(x - 3, z)) continue;
        wallPts.push([x, z, ang, Math.min(3, L - d)]);
        if(Math.random() < .45){
          const nx = (B[1]-A[1])/L, nz = -(B[0]-A[0])/L, side = inWater(x + nx*2, z + nz*2) ? 1 : -1;
          for(let r=0;r<3;r++) reedPts.push([x + nx*side*rnd(.6, 2.2) + rnd(-1, 1), z + nz*side*rnd(.6, 2.2) + rnd(-1, 1)]);
        }
      }
    }
  }
  const wallM = IM(new THREE.BoxGeometry(.9, 1.1, 1), flat(0xb8b0a2, {roughness:1}), wallPts.length);
  wallPts.forEach(([x, z, a, l], i) => put(wallM, i, x, .15, z, a, 1, 1, l));
  const reedM = IM(new THREE.ConeGeometry(.45, 1.8, 5), flat(0x9aa85c), reedPts.length, false);
  reedPts.forEach(([x, z], i) => { put(reedM, i, x, .95, z, rnd(0, 6), rnd(.7, 1.3), rnd(.7, 1.4), rnd(.7, 1.3)); col.setHSL(rnd(.15, .22), .4, rnd(.4, .55)); reedM.setColorAt(i, col); });

  // --- park lamps (low globe lights) and benches along park paths
  const lamp2 = [], bench = [];
  D.walks.forEach((w, i) => {
    if(w.x || w.br) return;
    const path = walkPaths[i]; if(path.len < 12) return;
    const mid = at(path, path.len/2, 0); if(!inCPark(mid.x, mid.z)) return;
    const hw = (w.w || (w.k === 'pedestrian' ? 6 : 2.6))/2;
    for(let s2 = 6; s2 < path.len - 4; s2 += 22){
      const pL = at(path, s2, hw + .7); if(!inWater(pL.x, pL.z)) lamp2.push([pL.x, pL.z]);
      if((s2/22|0) % 2 === 0){ const pB = at(path, s2 + 11, -(hw + .9)); if(!inWater(pB.x, pB.z)) bench.push([pB.x, pB.z, Math.atan2(P.dx, P.dz)]); }
    }
  });
  const lpole = IM(new THREE.CylinderGeometry(.07, .09, 3.6, 5), flat(0x2f3338), lamp2.length, false);
  const lhead = IM(new THREE.SphereGeometry(.32, 8, 6), lampMat, lamp2.length, false);
  lamp2.forEach(([x, z], i) => { put(lpole, i, x, 1.8, z); put(lhead, i, x, 3.75, z); });
  const seat = IM(new THREE.BoxGeometry(1.8, .12, .5), flat(0x9a6b43), bench.length), legs = IM(new THREE.BoxGeometry(1.6, .45, .35), flat(0x55585c), bench.length);
  bench.forEach(([x, z, a], i) => { put(seat, i, x, .5, z, a); put(legs, i, x, .22, z, a); });

  // --- sculpture park: abstract works on plinths
  const sp = greenList.find(g => g.n && /조각파크/.test(g.n));
  if(sp){
    const [x0, z0, x1, z1] = bbox(sp.p), mats = [flat(0xb08d57, {metalness:.7, roughness:.35}), flat(0xf1f1ee, {roughness:.4}), flat(0xc0392b, {roughness:.5}), flat(0x8c959e, {metalness:.8, roughness:.25})];
    const shapes = [() => new THREE.TorusGeometry(2.2, .5, 10, 24), () => new THREE.TorusKnotGeometry(1.4, .35, 60, 8), () => new THREE.BoxGeometry(1.2, 6, 1.2), () => new THREE.SphereGeometry(2, 16, 12), () => new THREE.ConeGeometry(1.6, 5, 3)];
    let placed = 0;
    for(let t=0; t<400 && placed < 14; t++){
      const x = rnd(x0, x1), z = rnd(z0, z1);
      if(!pip(x, z, sp.p) || inWater(x, z)) continue;
      const pl = new THREE.Mesh(new THREE.BoxGeometry(3, 1, 3), flat(0xd7d2c8)); pl.position.set(x, .5, z); pl.castShadow = pl.receiveShadow = true; scene.add(pl);
      const sc = new THREE.Mesh(pick(shapes)(), pick(mats)); sc.position.set(x, 4, z); sc.rotation.set(rnd(0, .6), rnd(0, 6), rnd(0, .4)); sc.castShadow = true; scene.add(sc);
      placed++;
    }
  }

  // --- flower beds: terrace garden, walking garden, sunflower garden + patches by the canal
  const beds = greenList.filter(g => g.n && /테라스정원|산책정원|해바라기화원|화원/.test(g.n));
  const fl = [];
  for(const g of beds){
    const [x0, z0, x1, z1] = bbox(g.p), n = Math.min(900, ((x1-x0)*(z1-z0)/14)|0);
    const sun = /해바라기/.test(g.n);
    for(let t=0; t<n*3 && fl.length < 6000; t++){
      const x = rnd(x0, x1), z = rnd(z0, z1);
      if(!pip(x, z, g.p) || inWater(x, z) || inBuilding(x, z, 1)) continue;
      // rows of colour, like planted beds
      const row = Math.floor((x*.6 + z*.8)/4);
      fl.push([x, z, sun ? 0 : (row % 4 + 4) % 4]);
      if(fl.length % (n|1) === 0) break;
    }
  }
  const FLC = [0xe94b6a, 0xf6c445, 0xb36ad6, 0xf3f0f5];
  const flM = IM(new THREE.CylinderGeometry(.9, .9, .35, 7), flat(0xffffff), fl.length, false);
  fl.forEach(([x, z, c], i) => { put(flM, i, x, .4, z, 0, rnd(.7, 1.2), 1, rnd(.7, 1.2)); col.setHex(FLC[c]); col.offsetHSL(0, 0, rnd(-.06, .06)); flM.setColorAt(i, col); });
}

/* ================= boats on the Central Park canal ================= */
const boats = [];
{
  const canal = (CANALS.length ? CANALS : waterList.filter(w => w.t === 'water')).map(w => ({w, a:(w.b[2]-w.b[0])*(w.b[3]-w.b[1])})).sort((a,b)=>b.a-a.a)[0];
  if(canal){
    const geo = G(5, .8, 2, 0, .7), mat = flat(0xf3f3ef, {roughness:.5});
    for(let i=0;i<14;i++){
      for(let t=0;t<50;t++){
        const x = rnd(canal.w.b[0], canal.w.b[2]), z = rnd(canal.w.b[1], canal.w.b[3]);
        if(!pip(x, z, canal.w.p)) continue;
        const m = new THREE.Mesh(geo, mat); m.position.set(x, 0, z); m.castShadow = true; scene.add(m);
        boats.push({m, poly:canal.w.p, a:Math.random()*6, v:rnd(1, 2.2)}); break;
      }
    }
  }
}
function stepBoats(dt){
  for(const b of boats){
    const nx = b.m.position.x + Math.cos(b.a)*b.v*dt, nz = b.m.position.z + Math.sin(b.a)*b.v*dt;
    if(pip(nx, nz, b.poly) && pip(nx + Math.cos(b.a)*6, nz + Math.sin(b.a)*6, b.poly)){ b.m.position.x = nx; b.m.position.z = nz; }
    else b.a += rnd(1.5, 3);
    b.m.rotation.y = -b.a;
  }
}

/* ================= night show (after the Gwangalli reference): landmark crown lights, bridge lights, sailing yachts,
   a drone light show over the Central Park lake with fireworks (20:00-20:30 and 21:00-21:30; staged, not a real schedule) ================= */
const NIGHT = { glow: canvasTex(64, 64, (g, w, h) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }) };
{
  // --- crown + corner LED strips on the towers over 150 m
  const tall = D.buildings.filter(b => b.h >= 150 && !isHQ(b.id));
  const pos = [], tv = [];
  for(const b of tall){
    const n = b.p.length;
    for(let i=0;i<n;i++){
      const A = b.p[i], B = b.p[(i+1)%n];
      for(const y of [b.h + .3, b.h - 6]){ pos.push(A[0], y, A[1], B[0], y, B[1]); tv.push(y/b.h, y/b.h); }
      if(Math.hypot(B[0]-A[0], B[1]-A[1]) > 8){ pos.push(A[0], b.h*.55, A[1], A[0], b.h + .3, A[1]); tv.push(.55, 1); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pos.length).fill(1), 3)); g.userData.t = tv;
  NIGHT.crown = new THREE.LineSegments(g, new THREE.LineBasicMaterial({vertexColors:true, transparent:true, opacity:.95, blending:THREE.AdditiveBlending, depthWrite:false}));
  NIGHT.crown.visible = false; scene.add(NIGHT.crown);
  // --- bridge lights: a lamp dot every 6 m on both edges of every road bridge
  const pts = [];
  D.roads.forEach((r, i) => { if(!r.br) return; const P = roadPaths[i], hw = roadW(r)/2 + .4;
    for(let s2 = 2; s2 < P.len - 2; s2 += 6) for(const e of [-1, 1]){ const q2 = at(P, s2, e*hw); pts.push(q2.x, (q2.y || 0) + 1.6, q2.z); } });
  const bgeo = new THREE.BufferGeometry(); bgeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  bgeo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pts.length).fill(1), 3));
  NIGHT.bridge = new THREE.Points(bgeo, new THREE.PointsMaterial({size:3.2, map:NIGHT.glow, vertexColors:true, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false}));
  NIGHT.bridge.visible = false; scene.add(NIGHT.bridge);
  // --- yachts on the sea west of the city (sails, mast light at night)
  const seas = waterList.filter(w => w.t === 'sea'); NIGHT.yachts = [];
  const hs = new THREE.Shape([[-3.4, -1.1], [1.6, -1.2], [3.8, 0], [1.6, 1.2], [-3.4, 1.1]].map(([x, y]) => new THREE.Vector2(x, y)));
  const hull = new THREE.ExtrudeGeometry(hs, {depth:1.1, bevelEnabled:false}); hull.rotateX(-Math.PI/2); hull.translate(0, -.1, 0);
  const sail = new THREE.BufferGeometry();
  sail.setAttribute('position', new THREE.Float32BufferAttribute([.5, 1.4, 0, .5, 11, 0, 3.6, 1.4, 0, .3, 1.4, 0, .3, 9.5, 0, -2.8, 1.4, 0], 3)); sail.computeVertexNormals();
  const hm = flat(0xf5f5f2, {roughness:.4}), sm = flat(0xfbfbf8, {side:THREE.DoubleSide, roughness:.8});
  for(let k=0; k<10 && seas.length; k++){
    for(let t=0;t<80;t++){
      const x = rnd(-2400, 1400), z = rnd(-1800, 1800);
      if(!inWater(x, z) || ![[40,0],[-40,0],[0,40],[0,-40]].every(([a, b]) => inWater(x + a, z + b))) continue;
      const grp = new THREE.Group(); grp.add(new THREE.Mesh(hull, hm)); grp.add(new THREE.Mesh(sail, sm));
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 11, 4), flat(0xb8bcc0)); mast.position.set(.4, 6.2, 0); grp.add(mast);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(.35, 6, 4), new THREE.MeshBasicMaterial({color:0xfff2c0})); lamp.position.set(.4, 11.8, 0); grp.add(lamp);
      grp.position.set(x, .3, z); grp.traverse(o => o.castShadow = true); scene.add(grp);
      NIGHT.yachts.push({g:grp, lamp, a:Math.random()*6.28, v:rnd(1.5, 3), ph:Math.random()*6}); break;
    }
  }
  // --- drone show: 2000 drones over the Central Park lake, morphing through shapes
  const lake = (CANALS.length ? CANALS : waterList.filter(w => w.t === 'water')).map(w => ({w, a:(w.b[2]-w.b[0])*(w.b[3]-w.b[1])})).sort((a,b)=>b.a-a.a)[0];
  const C0 = lake ? [(lake.w.b[0]+lake.w.b[2])/2, (lake.w.b[1]+lake.w.b[3])/2] : [400, -150];
  const N = 2000, H0 = 290, SC = 1.9;
  const textPts = (txt) => { const c = document.createElement('canvas'); c.width = 400; c.height = 110; const g2 = c.getContext('2d');
    g2.fillStyle = '#fff'; g2.font = '900 92px "Noto Sans KR", sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText(txt, 200, 58);
    const d2 = g2.getImageData(0, 0, 400, 110).data, P = []; for(let y=0;y<110;y+=2) for(let x=0;x<400;x+=2) if(d2[(y*400 + x)*4] > 128) P.push([(x-200)*.55, (55-y)*.55]); return P; };
  const shapes = [
    // planet with a ring
    i => { if(i < N*.72){ const u = Math.acos(1 - 2*(i + .5)/(N*.72)), v = i*2.39996; return [Math.sin(u)*Math.cos(v)*42, Math.cos(u)*42, Math.sin(u)*Math.sin(v)*42, (Math.cos(u) > .3 ? [.3, .9, .45] : [.2, .45, 1])]; }
           const a = (i - N*.72)/(N*.28)*6.283; return [Math.cos(a)*70, Math.sin(a)*12, Math.sin(a)*70*.35, [1, .78, .3]]; },
    // wave sheet
    i => { const gx = i % 50, gz = Math.floor(i/50), x = (gx - 25)*3, z = (gz - 20)*2.2; const y = Math.sin(x*.06 + z*.03)*18 + Math.cos(z*.09)*8; return [x, y, z*.5, [.25 + gx/70, .6, 1 - gz/60]]; },
    // heart
    i => { const t = i/N*6.283, x = 16*Math.pow(Math.sin(t), 3), y = 13*Math.cos(t) - 5*Math.cos(2*t) - 2*Math.cos(3*t) - Math.cos(4*t); const k = 1 - (i % 4)*.12; return [x*3.6*k, y*3.6*k, (i % 7 - 3)*1.2, [1, .25, .45]]; },
    // 송도 in letters
    (() => { const P = textPts('송도'); return i => { const p = P[i % P.length]; return [p[0], p[1], (i % 3 - 1)*1.5, [1, 1, 1]]; }; })(),
    // ship's wheel / sun burst
    i => { const r = (i % 5 === 0) ? 18 : 55, a = i/N*6.283*(i % 5 === 0 ? 1 : 12); const rr = i % 9 === 0 ? (i/N)*55 : r; return [Math.cos(a)*rr, Math.sin(a)*rr, 0, [1, .6 + (i % 3)*.12, .2]]; },
  ];
  const sp = new Float32Array(N*3), sc = new Float32Array(N*3);
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); dg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  NIGHT.drones = new THREE.Points(dg, new THREE.PointsMaterial({size:6, map:NIGHT.glow, vertexColors:true, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false}));
  NIGHT.drones.frustumCulled = false; NIGHT.drones.visible = false; scene.add(NIGHT.drones);
  NIGHT.dr = {N, H0, SC, C0, shapes, ground: Array.from({length:N}, (_, i) => [C0[0] + (i % 50 - 25)*2.5, 2, C0[1] + (Math.floor(i/50) - 20)*2.5])};
  // --- fireworks: pooled bursts of 260 sparks with gravity and fade
  NIGHT.fw = [];
  for(let k=0;k<6;k++){
    const M = 260, g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M*3), 3)); g2.setAttribute('color', new THREE.BufferAttribute(new Float32Array(M*3), 3));
    const pts2 = new THREE.Points(g2, new THREE.PointsMaterial({size:5, map:NIGHT.glow, vertexColors:true, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false}));
    pts2.frustumCulled = false; pts2.visible = false; scene.add(pts2);
    NIGHT.fw.push({pts:pts2, M, t:-1, v:new Float32Array(M*3), o:[0, 0, 0], col:[1, 1, 1]});
  }
  NIGHT.lbl = addLabelLater('드론 라이트쇼', C0[0], H0 + 140, C0[1]);
}
let showClock = 0, fwNext = 0;
function updateNight(h, realDt){
  const night = h < 5.5 || h > 19 ? 1 : 0;
  const T = performance.now()/1000;
  // crown + bridge colour cycle
  NIGHT.crown.visible = NIGHT.bridge.visible = !!night;
  if(night){
    const cc = NIGHT.crown.geometry.attributes.color, tv = NIGHT.crown.geometry.userData.t;
    for(let i=0;i<cc.count;i++){ c1.setHSL(((T*.04 + tv[i]*.25) % 1), .85, .6); cc.setXYZ(i, c1.r, c1.g, c1.b); } cc.needsUpdate = true;
    const bc = NIGHT.bridge.geometry.attributes.color, bp = NIGHT.bridge.geometry.attributes.position;
    for(let i=0;i<bc.count;i++){ c1.setHSL((.55 + Math.sin(T*.5 + bp.getX(i)*.01)*.1 + 1) % 1, .8, .55); bc.setXYZ(i, c1.r, c1.g, c1.b); } bc.needsUpdate = true;
  }
  for(const y of NIGHT.yachts){
    const nx = y.g.position.x + Math.cos(y.a)*y.v*realDt, nz = y.g.position.z + Math.sin(y.a)*y.v*realDt;
    if(inWater(nx + Math.cos(y.a)*30, nz + Math.sin(y.a)*30)){ y.g.position.x = nx; y.g.position.z = nz; } else y.a += rnd(1.5, 3);
    y.g.rotation.set(Math.sin(T*.9 + y.ph)*.04, -y.a, Math.sin(T*.7 + y.ph)*.03); y.lamp.visible = !!night;
  }
  // drone show window: 20:00-20:30, 21:00-21:30
  const on = (h >= 20 && h < 20.5) || (h >= 21 && h < 21.5);
  NIGHT.drones.visible = on; if(NIGHT.lbl.el && NIGHT.lbl.el.style) NIGHT.lbl.el.style.display = on ? '' : 'none';
  if(!on){ showClock = 0; for(const f of NIGHT.fw){ f.t = -1; f.pts.visible = false; } return; }
  showClock += realDt;
  const {N, H0, SC, C0, shapes, ground} = NIGHT.dr, P = NIGHT.drones.geometry.attributes.position, Cc = NIGHT.drones.geometry.attributes.color;
  const rise = clamp(showClock/8, 0, 1), seg = 14, k = Math.floor(showClock/seg), f = clamp((showClock - k*seg)/4, 0, 1), ease = f*f*(3 - 2*f);
  const sA = shapes[(k + shapes.length - 1) % shapes.length], sB = shapes[k % shapes.length], spin = T*.15;
  for(let i=0;i<N;i++){
    const a = sA(i), b = sB(i), x = a[0] + (b[0]-a[0])*ease, y = a[1] + (b[1]-a[1])*ease, z = a[2] + (b[2]-a[2])*ease;
    const rx = x*Math.cos(spin*(k % 2)) - z*Math.sin(spin*(k % 2)), rz = x*Math.sin(spin*(k % 2)) + z*Math.cos(spin*(k % 2));
    const gx = ground[i];
    P.setXYZ(i, gx[0] + (C0[0] + rx*SC - gx[0])*rise, gx[1] + (H0 + y*SC - gx[1])*rise, gx[2] + (C0[1] + rz*SC - gx[2])*rise);
    const ca = a[3], cb = b[3], tw = .85 + .15*Math.sin(T*6 + i);
    Cc.setXYZ(i, (ca[0] + (cb[0]-ca[0])*ease)*tw, (ca[1] + (cb[1]-ca[1])*ease)*tw, (ca[2] + (cb[2]-ca[2])*ease)*tw);
  }
  P.needsUpdate = Cc.needsUpdate = true;
  // fireworks around the drones
  fwNext -= realDt;
  if(fwNext <= 0 && showClock > 6){
    fwNext = rnd(.8, 2.4);
    const f2 = NIGHT.fw.find(q => q.t < 0) || NIGHT.fw[0];
    f2.t = 0; f2.o = [C0[0] + rnd(-220, 220), H0 + rnd(-90, 60), C0[1] + rnd(-220, 220)]; c1.setHSL(Math.random(), 1, .6); f2.col = [c1.r, c1.g, c1.b];
    for(let j=0;j<f2.M;j++){ const u = Math.acos(rnd(-1, 1)), v = Math.random()*6.283, sp2 = rnd(38, 52); f2.v[j*3] = Math.sin(u)*Math.cos(v)*sp2; f2.v[j*3+1] = Math.cos(u)*sp2; f2.v[j*3+2] = Math.sin(u)*Math.sin(v)*sp2; }
  }
  for(const f2 of NIGHT.fw){
    if(f2.t < 0) continue;
    f2.t += realDt; const t = f2.t, fade = Math.max(0, 1 - t/2.6);
    if(fade <= 0){ f2.t = -1; f2.pts.visible = false; continue; }
    f2.pts.visible = true;
    const pp = f2.pts.geometry.attributes.position, pc = f2.pts.geometry.attributes.color;
    for(let j=0;j<f2.M;j++){
      const drag = (1 - Math.exp(-t*1.6))/1.6;
      pp.setXYZ(j, f2.o[0] + f2.v[j*3]*drag, f2.o[1] + f2.v[j*3+1]*drag - 4.9*t*t*.6, f2.o[2] + f2.v[j*3+2]*drag);
      const sp3 = fade*(.7 + .3*Math.sin(t*30 + j)); pc.setXYZ(j, f2.col[0]*sp3, f2.col[1]*sp3, f2.col[2]*sp3);
    }
    pp.needsUpdate = pc.needsUpdate = true;
  }
}

/* ================= time of day ================= */
const FOOT    = [.05,.03,.02,.02,.03,.08,.25,.7,.9,.5,.42,.62,1,.72,.5,.5,.6,.86,.95,.8,.58,.38,.2,.1];
const lerpProfile = (arr, h) => { const i = Math.floor(h) % 24, f = h - Math.floor(h); return arr[i]*(1-f) + arr[(i+1)%24]*f; };
const SKY = [[0,'#0b1424'],[4.8,'#141e34'],[6,'#e9a985'],[7.3,'#cfe3ef'],[16.8,'#cfe3ef'],[18.3,'#efa477'],[19.4,'#2a3252'],[20.5,'#0b1424'],[24,'#0b1424']];
const c1 = new THREE.Color(), c2 = new THREE.Color();
function skyAt(h){
  for(let i=1;i<SKY.length;i++) if(h <= SKY[i][0]){ const [h0,a] = SKY[i-1], [h1,b] = SKY[i]; return c1.set(a).lerp(c2.set(b), (h-h0)/(h1-h0)).clone(); }
  return c1.set(SKY[0][1]).clone();
}
function moodOf(h){
  if(h < 5) return '심야'; if(h < 7) return '새벽'; if(h < 9.5) return '출근 시간대'; if(h < 11.5) return '오전';
  if(h < 13.5) return '점심시간'; if(h < 17) return '오후'; if(h < 19.5) return '퇴근 시간대'; if(h < 22) return '저녁'; return '밤';
}
const sunDir = new THREE.Vector3(1, 1, .4);
let lastSkyH = -1;
function applyTime(h){
  if(Math.abs(h - lastSkyH) < .02) return;
  lastSkyH = h;
  const sky = skyAt(h);
  scene.background = sky; scene.fog.color.copy(sky);
  stage.style.background = '#' + sky.getHexString();
  const t = (h-6)/12*Math.PI, el = Math.sin(t);
  if(el > -.05){
    sunDir.set(Math.cos(t), Math.max(el, .06)*1.05 + .08, .38 + el*.18).normalize();
    sun.intensity = .25 + clamp(el/.6, 0, 1)*.42 + Math.max(el - .6, 0)*.2; sun.color.setHSL(.09, .9, .6 + Math.max(el,0)*.35);
  } else { sunDir.set(-.4, 1, -.3).normalize(); sun.intensity = .07; sun.color.set(0x8fa4ff); }
  hemi.intensity = .06 + clamp((el + .15)/.75, 0, 1)*.37;   // moonlit nights: the city's own lights carry the scene
  const night = h < 6 || h > 18.6 ? 1 : (h < 7 ? (7-h) : (h > 17.6 ? h-17.6 : 0));
  for(const m of emissives) m.emissiveIntensity = Math.max(night*(m === hqGlass ? .8 : 1.1), m.userData.day || 0);
  lampMat.emissiveIntensity = night > .3 ? 2.2 : 0;
  headMat.color.set(night > .3 ? 0xfff4d0 : 0xd8d8d0);
  tailMat.color.set(night > .3 ? 0xff2a1a : 0x8a1d1d);
  waterMat.color.set(night > .5 ? 0x1f3554 : AREA.water.c);
  seaMat.color.set(night > .5 ? 0x182c46 : AREA.sea.c);
  for(const m of [waterMat, seaMat, hqGlass, MAT.office, MAT.hotel]) m.envMapIntensity = .25 + (1-night)*.9;
}
function updateShadow(){
  const tgt = controls.target, dist = camera.position.distanceTo(tgt);
  const ext = clamp(dist*.9, 160, 3200);
  const sc = sun.shadow.camera;
  if(Math.abs(sc.right - ext) > ext*.1){ sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = ext*4 + 3000; sc.updateProjectionMatrix(); }
  sun.shadow.normalBias = clamp(ext/1000, .15, .5);        // small close up, or shadows come away from people's feet
  sun.target.position.copy(tgt);
  sun.position.copy(tgt).addScaledVector(sunDir, ext*1.5 + 800);
}

/* ================= labels ================= */
const labels = [];
function addLabelLater(text, x, y, z){ const o = {el: {style: {}}}; (window.__lblQ ||= []).push([o, text, x, y, z]); return o; }
function addLabel(text, x, y, z, cls, maxDist=4000){
  const el = document.createElement('div');
  el.className = 'lb' + (cls ? ' ' + cls : ''); el.textContent = text;
  labelsEl.appendChild(el);
  labels.push({el, v:new THREE.Vector3(x, y, z), maxDist});
}
const towersB = D.buildings.filter(b => HQ_TOWERS.includes(b.id));
const hqC = (() => { const ps = towersB.flatMap(b => b.p); return ps.length ? new THREE.Vector3(ps.reduce((s,p)=>s+p[0],0)/ps.length, Math.max(...towersB.map(b=>b.h)) + 26, ps.reduce((s,p)=>s+p[1],0)/ps.length) : new THREE.Vector3(0, 200, 0); })();
{
  const seen = new Set();
  const big = D.buildings.filter(b => b.n && !isHQ(b.id) && b.h >= 120).sort((a,b) => b.h - a.h);
  for(const b of big.slice(0, 14)){
    if(seen.has(b.n)) continue; seen.add(b.n);
    const [x0,z0,x1,z1] = bbox(b.p); addLabel(b.n, (x0+x1)/2, b.h + 10, (z0+z1)/2, '', 2600);
  }
  for(const n of ['트라이볼','국립세계문자박물관','콘서트홀']){
    const b = D.buildings.find(x => x.n === n);
    if(b && !seen.has(n)){ const [x0,z0,x1,z1] = bbox(b.p); addLabel(n, (x0+x1)/2, b.h + 8, (z0+z1)/2, '', 1500); seen.add(n); }
  }
  const parks = new Map();
  for(const g of greenList) if(g.n && /공원|파크/.test(g.n)){
    const a = (g.b[2]-g.b[0])*(g.b[3]-g.b[1]);
    if(a > 40000 && (!parks.has(g.n) || parks.get(g.n).a < a)) parks.set(g.n, {g, a});
  }
  for(const [n, {g}] of parks) addLabel(n, (g.b[0]+g.b[2])/2, 14, (g.b[1]+g.b[3])/2, 'park', 3500);
  for(const [x, z, n] of D.stations || []) addLabel(n, x, 12, z, 'stn', 2200);
  for(const [o, n, x, y, z] of window.__lblQ || []){ addLabel(n, x, y, z, 'ev', 1800); o.el = labels[labels.length - 1].el; }
}

/* ================= views ================= */
const parkLabel = labels.find(l => /센트럴파크/.test(l.el.textContent) && l.el.classList.contains('park'));
const pc = parkLabel ? parkLabel.v : new THREE.Vector3(480, 0, -120);
const VIEWS = {
  all:  {pos:[CX - BW*.42, Math.max(BW, BD)*.62, CZ + BD*.72], tgt:[CX, 0, CZ]},
  hq:   {pos:[hqC.x + 300, 24, hqC.z - 90], tgt:[hqC.x, 82, hqC.z]},
  park: {pos:[pc.x - 380, 260, pc.z + 420], tgt:[pc.x, 0, pc.z]},
};
let follow = null;
const camGoal = {pos:new THREE.Vector3(), tgt:new THREE.Vector3(), t:0};
function setView(v){
  document.querySelectorAll('#views button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
  follow = null;
  if(v === 'car'){
    const pool = cars.filter(c => !c.bus && MAJOR.has(c.e.k) && c.x !== undefined && Math.hypot(c.x - hqC.x, c.z - hqC.z) < 900);
    follow = {kind:'car', obj: pick(pool.length ? pool : cars)};
  } else if(v === 'ped'){
    const pool = peds.filter(p => p.net === 'r' && p.x !== undefined && Math.hypot(p.x - hqC.x, p.z - hqC.z) < 500);
    follow = {kind:'ped', obj: pick(pool.length ? pool : peds)};
  } else {
    camGoal.pos.set(...VIEWS[v].pos); camGoal.tgt.set(...VIEWS[v].tgt); camGoal.t = 1;
    // a tall phone screen sees less width: pull the overview back so all of Songdo fits across
    const asp = stage.clientWidth / Math.max(1, stage.clientHeight);
    if(v === 'all' && asp < 1) camGoal.pos.sub(camGoal.tgt).multiplyScalar(Math.min(2, .85/asp)).add(camGoal.tgt);
  }
  controls.enabled = !follow;
  state.view = v;
}
document.querySelectorAll('#views button').forEach(b => b.addEventListener('click', () => setView(b.dataset.v)));

/* ================= click a building ================= */
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if(!downAt || Math.hypot(e.clientX-downAt[0], e.clientY-downAt[1]) > 5) return;
  const r = renderer.domElement.getBoundingClientRect();
  mouse.set((e.clientX-r.left)/r.width*2 - 1, -(e.clientY-r.top)/r.height*2 + 1);
  ray.setFromCamera(mouse, camera);
  const hit = ray.intersectObjects(pickMeshes, false)[0];
  const box = $('info');
  if(!hit){ box.style.display = 'none'; return; }
  let b, name;
  if(hit.object.userData.hq){
    b = D.buildings.find(x => x.id === (hit.object.userData.hq === 'podium' ? HQ_PODIUM : HQ_TOWERS[0]));
    name = hit.object.userData.hq === 'podium' ? '포스코이앤씨 사옥 · 아트리움 포디움' : '포스코이앤씨 사옥 · 타워';
  } else {
    b = D.buildings[tagAt(hit.object.userData.ranges, hit.faceIndex)];
    name = b && b.n || '이름 없는 건물';
  }
  if(!b){ box.style.display = 'none'; return; }
  const KIND = {apartments:'공동주택', residential:'주거', commercial:'상업·업무', office:'업무', hotel:'호텔', yes:'건물', school:'학교', retail:'판매', university:'대학'};
  $('iName').textContent = name;
  $('iBody').textContent = `${KIND[b.k] || b.k} · 높이 ${Math.round(b.h)}m${b.e ? ' (추정)' : ''}` + (b.n && name !== b.n ? ` · OSM 이름: ${b.n}` : '');
  box.style.display = 'block';
});

/* ================= figures ================= */
{
  const km = D.roads.reduce((s,r,i)=>s+roadPaths[i].len,0)/1000;
  const figs = [[D.buildings.length.toLocaleString() + '동', '실제 건물 윤곽'], [km.toFixed(0) + 'km', '차도 (차로·일방 반영)'],
    [D.signals.length + '곳', '신호 교차로'], [D.crossings.length + '곳', '횡단보도'], [trees.length.toLocaleString() + '그루', '나무 (공원·가로수)']];
  if($('figs')) $('figs').innerHTML = figs.map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('');
}

/* ================= state & controls ================= */
let state = {hour: 8.5, play: true, speed: 1, view: 'all', lb: true, we: false};
const hourEl = $('hour');
const fmtH = h => String(Math.floor(h)).padStart(2,'0') + ':' + String(Math.floor((h%1)*60)).padStart(2,'0');
function syncUI(){
  hourEl.value = state.hour;
  $('play').setAttribute('aria-pressed', state.play); $('we').textContent = state.we ? '주말' : '평일'; $('play').textContent = state.play ? '재생 중' : '정지';
  document.querySelectorAll('[data-s]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.s === state.speed));
  $('lbBtn').setAttribute('aria-pressed', state.lb); labelsEl.style.display = state.lb ? '' : 'none';
}
hourEl.addEventListener('input', () => { state.hour = +hourEl.value; });
$('play').addEventListener('click', () => { state.play = !state.play; syncUI(); });
document.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => { state.speed = +b.dataset.s; syncUI(); }));
$('now').addEventListener('click', () => { const d = new Date(); state.hour = d.getHours() + d.getMinutes()/60; state.we = d.getDay() % 6 === 0; syncUI(); });
$('we').addEventListener('click', () => { state.we = !state.we; syncUI(); });
$('lbBtn').addEventListener('click', () => { state.lb = !state.lb; syncUI(); });
const hot = window.claude?.hot;
hot?.snapshot?.(() => state);
let fillHour = 0, fillWe = false;
function boot(d){
  if(d && typeof d.hour === 'number') Object.assign(state, d);
  syncUI();
  const tp = Math.round(MAXPED*lerpProfile(FOOT, state.hour));
  TRF.tick(0, state.hour); updateLamps(0); fillCars(); fillHour = state.hour; fillWe = state.we;
  for(let i=0;i<tp;i++) spawnPed();
  updateTrees(camera.position); drawCars(); drawPeds(0);
  setView(state.view === 'car' || state.view === 'ped' || !VIEWS[state.view] ? 'all' : state.view);
  camera.position.copy(camGoal.pos); controls.target.copy(camGoal.tgt); camGoal.t = 0;
  $('load').remove();
  requestAnimationFrame(frame);
}
hot?.ready ? hot.ready(boot) : boot(hot?.data);

/* ================= loop ================= */
function resize(){
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w/h; camera.fov = w < 640 ? 52 : 38; camera.updateProjectionMatrix();
}
const ro = new ResizeObserver(resize); ro.observe(stage); resize();
const clock = new THREE.Clock();
let simT = 0, spawnAcc = 0, uiAcc = 0;
const pv = new THREE.Vector3(), look = new THREE.Vector3();
function simStep(dt){
  simT += dt; state.hour = (state.hour + dt/3600) % 24;
  let dh = Math.abs(state.hour - fillHour); dh = Math.min(dh, 24 - dh); if(dh > .25 || fillWe !== state.we) fillCars();        // clock or day changed by hand
  fillHour = state.hour; fillWe = state.we;
  const tp = Math.round(MAXPED*lerpProfile(FOOT, state.hour)), steps = Math.max(1, Math.ceil(dt/(state.speed > 4 ? .15 : .06)));
  for(let i=0;i<steps;i++){ stepCars(dt/steps, simT - dt + dt*(i + 1)/steps); stepPeds(dt/steps, tp); }
  stepParking(dt, state.hour);
  if(dt) stepBoats(dt);
  if(dt) feedCars(dt);
  spawnAcc += dt;
  while(spawnAcc > .1){ spawnAcc -= .1; for(let j=0;j<6 && peds.length < tp;j++) spawnPed(); }
}
function frame(){
  const real = Math.min(clock.getDelta(), .05);
  const dt = state.play ? real*(reduce ? 0 : state.speed) : 0;
  simStep(dt);
  updateTrees(camera.position); detail.update(camera.position); drawCars(); drawPeds(simT); updateLamps(simT); applyTime(state.hour); updateNight(state.hour, real);
  { const tw = performance.now()/1000; waveA.offset.set(tw*.011, tw*.007); waveB.offset.set(-tw*.006, tw*.009); }

  if(follow){
    const o = follow.obj;
    if(!o || (follow.kind === 'car' ? !cars.includes(o) : !peds.includes(o))) setView(follow.kind);
    else if(o.x !== undefined){
      const car = follow.kind === 'car';
      pv.set(o.x - o.dx*(car ? 14 : 5), (o.y||0) + (car ? 5 : 2.4), o.z - o.dz*(car ? 14 : 5));
      camera.position.lerp(pv, car ? .08 : .12);
      look.set(o.x + o.dx*(car ? 30 : 12), (o.y||0) + 1.5, o.z + o.dz*(car ? 30 : 12));
      controls.target.lerp(look, .12);
      camera.lookAt(controls.target);
    }
  } else {
    if(camGoal.t > 0){
      camera.position.lerp(camGoal.pos, .07); controls.target.lerp(camGoal.tgt, .07);
      if(camera.position.distanceTo(camGoal.pos) < 3) camGoal.t = 0;
    }
    controls.update();
  }
  updateShadow();
  renderer.render(scene, camera);

  if(state.lb){
    const w = stage.clientWidth, h = stage.clientHeight;
    for(const l of labels){
      pv.copy(l.v).project(camera);
      const dist = camera.position.distanceTo(l.v);
      const vis = !follow && pv.z < 1 && Math.abs(pv.x) < 1.05 && Math.abs(pv.y) < 1.05 && dist < l.maxDist;
      l.el.style.display = vis ? '' : 'none';
      if(vis) l.el.style.transform = `translate(${(pv.x*.5+.5)*w}px, ${(-pv.y*.5+.5)*h}px) translate(-50%,-100%)`;
    }
  }
  uiAcc += real;
  if(uiAcc > .25){
    uiAcc = 0;
    $('clock').textContent = fmtH(state.hour);
    $('nCars').textContent = cars.length.toLocaleString();
    $('nPeds').textContent = peds.length.toLocaleString();
    $('mood').textContent = moodOf(state.hour);
    if(document.activeElement !== hourEl) hourEl.value = state.hour;
  }
  requestAnimationFrame(frame);
}
}
}
