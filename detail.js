/* Close-range detail for the Songdo diorama.
   - ground / shop-front textures
   - static roof kit (plant rooms, condensers, ducts), bus shelters, subway entrances, car parks
   - facade relief, shop-front joinery and street furniture, built only in the cells around the camera
   Street furniture types follow Kakao roadview of Songdo; where OSM has no position for a piece its spacing is a rule. */
'use strict';

/* ================= textures ================= */
function groundTexOf(canvasTex){
  const cache = {}, R = Math.random;
  const draw = {
    // near-white grains: the material colour carries the hue
    grass: [512, 9, (g, w, h) => {
      g.fillStyle = '#e2e6da'; g.fillRect(0, 0, w, h);
      for(let i=0;i<60;i++){ const x = R()*w, y = R()*h, r = 20 + R()*60, q = g.createRadialGradient(x, y, 0, x, y, r), c = R() < .5 ? '196,206,160' : '250,252,236'; q.addColorStop(0, `rgba(${c},.35)`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, 2*r, 2*r); }
      for(let i=0;i<15000;i++){ const l = 170 + R()*85|0; g.strokeStyle = `rgba(${l*.96|0},${l},${l*.84|0},.7)`; g.lineWidth = .8; const x = R()*w, y = R()*h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + R()*4 - 2, y - 2 - R()*5); g.stroke(); }
    }],
    slab: [512, 9.6, (g, w, h) => {
      g.fillStyle = '#a9a69f'; g.fillRect(0, 0, w, h);
      for(let j=0;j<16;j++) for(let i=0;i<8;i++){ const l = 226 + R()*24|0, x = i*64 + (j%2)*32 - 32; for(const o of [0, w]){ g.fillStyle = `rgb(${l},${l-1},${l-4})`; g.fillRect(x + o + .7, j*32 + .7, 62.6, 30.6); } }
      for(let i=0;i<6000;i++){ g.fillStyle = `rgba(${R() < .6 ? '0,0,0' : '255,255,255'},${R()*.08})`; g.fillRect(R()*w, R()*h, 1.6, 1.6); }
      for(let i=0;i<14;i++){ const x = R()*w, y = R()*h, r = 10 + R()*40, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(90,84,74,.12)'); q.addColorStop(1, 'rgba(90,84,74,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2*r, 2*r); }
    }],
    asphalt: [512, 11, (g, w, h) => {
      g.fillStyle = '#d4d5d8'; g.fillRect(0, 0, w, h);
      for(let i=0;i<22000;i++){ const l = R()*255|0; g.fillStyle = `rgba(${l},${l},${l},.16)`; g.fillRect(R()*w, R()*h, 1.3, 1.3); }
      for(let i=0;i<9;i++){ const x = R()*w, y = R()*h, r = 14 + R()*36, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(20,20,24,.2)'); q.addColorStop(1, 'rgba(20,20,24,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2*r, 2*r); }
    }],
    soil: [1024, 44, (g, w, h) => {
      g.fillStyle = '#e4ded2'; g.fillRect(0, 0, w, h);
      for(let i=0;i<90;i++){ const x = R()*w, y = R()*h, r = 16 + R()*70, q = g.createRadialGradient(x, y, 0, x, y, r), c = R() < .45 ? '150,166,104' : R() < .5 ? '150,128,96' : '252,248,238'; q.addColorStop(0, `rgba(${c},.09)`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, 2*r, 2*r); }
      for(let i=0;i<30000;i++){ g.fillStyle = `rgba(${R() < .6 ? '80,64,44' : '255,252,244'},${R()*.2})`; g.fillRect(R()*w, R()*h, 1.8, 1.8); }
    }]};
  return (kind, k) => cache[kind + (k || '')] || (cache[kind + (k || '')] = (() => { const [n, m, f] = draw[kind], t = canvasTex(n, n, f); t.repeat.set(k || 1/m, k || 1/m); return t; })());
}

// shop fronts, 8 bays x 3 rows (shops, office lobbies, flats); one bay is about 5 m wide and 5 m high. No invented lettering.
function shopAtlas(canvasTex, W){
  const U = W/8, H = W/2, RH = H/3, R = Math.random;
  return canvasTex(W, H, g => {
    const bay = (c, r, f) => { g.save(); g.beginPath(); g.rect(c*U, r*RH, U, RH); g.clip(); g.translate(c*U, r*RH); g.scale(U/100, RH/100); f(); g.restore(); };
    const glass = (x, y, w, h, warm) => {
      const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, warm ? '#6d6250' : '#35424c'); q.addColorStop(.35, warm ? '#4c443a' : '#28333c'); q.addColorStop(1, '#171d22'); g.fillStyle = q; g.fillRect(x, y, w, h);
    };
    const sheen = (x, y, w, h) => { g.fillStyle = 'rgba(210,228,240,.10)'; g.beginPath(); g.moveTo(x + w*.1, y); g.lineTo(x + w*.45, y); g.lineTo(x + w*.2, y + h); g.lineTo(x - w*.02, y + h); g.fill(); g.beginPath(); g.moveTo(x + w*.62, y); g.lineTo(x + w*.72, y); g.lineTo(x + w*.5, y + h); g.lineTo(x + w*.4, y + h); g.fill(); };
    const frame = (x, y, w, h, c, t = 1.3) => { g.strokeStyle = c; g.lineWidth = t; g.strokeRect(x, y, w, h); };
    const door = (x, w, c, two) => { glass(x, 36, w, 62, 1); frame(x, 36, w, 62, c, 1.6); if(two) { g.fillStyle = c; g.fillRect(x + w/2 - .8, 36, 1.6, 62); } g.fillStyle = '#d8dcde'; if(two){ g.fillRect(x + w/2 - 3, 60, 1, 14); g.fillRect(x + w/2 + 2, 60, 1, 14); } else g.fillRect(x + w - 4, 60, 1.1, 14); };
    const lights = (x, w, y) => { for(let i=0;i<4;i++){ g.fillStyle = 'rgba(255,236,196,.95)'; g.fillRect(x + w*(i + .4)/4, y, w*.07, .9); } };
    const goods = (x, w, y0, rows) => { for(let r=0;r<rows;r++){ const y = y0 + r*9; g.fillStyle = 'rgba(214,206,190,.75)'; g.fillRect(x, y + 6.4, w, .8); for(let q=x; q<x+w-2; ){ const ww = 1 + R()*2.4; g.fillStyle = `hsla(${R()*360|0},${22 + R()*38|0}%,${42 + R()*30|0}%,.8)`; g.fillRect(q, y + 6.4 - 2 - R()*3.8, ww, 6); q += ww + .5; } } };
    const tables = (x, w) => { for(let i=0;i<3;i++){ const a = x + w*(i + .5)/3; g.fillStyle = 'rgba(176,134,92,.9)'; g.fillRect(a - 5, 74, 10, 1.2); g.fillRect(a - .5, 75, 1, 12); g.fillStyle = 'rgba(60,52,46,.95)'; g.fillRect(a - 8, 70, 1, 17); g.fillRect(a + 7, 70, 1, 17); g.fillRect(a - 8, 79, 4, 1); g.fillRect(a + 4, 79, 4, 1); g.fillStyle = 'rgba(255,214,140,.95)'; g.beginPath(); g.arc(a, 44, 1.8, 0, 7); g.fill(); g.fillRect(a - .15, 28, .3, 15); } };
    const paper = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(40,44,50,.35)'; for(let k=0;k<4;k++) g.fillRect(x + w*.14, y + h*(.2 + k*.18), w*(.4 + R()*.32), h*.06); };
    const wall = (c) => { g.fillStyle = c; g.fillRect(0, 0, 100, 100); for(let i=0;i<30;i++){ g.fillStyle = `rgba(${R() < .5 ? '0,0,0' : '255,255,255'},.04)`; g.fillRect(R()*100, R()*100, 20, 3 + R()*8); } };
    const SHOP = [
      () => { wall('#8d9194'); glass(4, 30, 58, 68, 1); lights(6, 54, 33); goods(8, 50, 52, 5); frame(4, 30, 58, 68, '#2a2d30'); g.fillStyle = '#2a2d30'; g.fillRect(32, 30, 1.4, 68); door(66, 30, '#2a2d30', 1); sheen(4, 30, 58, 68); },              // general shop, full of shelves
      () => { wall('#5c4a3b'); for(let i=0;i<20;i++){ g.fillStyle = `rgba(${R() < .5 ? '30,20,12' : '150,116,84'},.35)`; g.fillRect(i*5, 0, 4.4, 100); } glass(6, 32, 60, 54, 1); tables(8, 56); frame(6, 32, 60, 54, '#1d1a18', 2); g.fillStyle = '#6e4f35'; g.fillRect(6, 87, 60, 11); door(72, 23, '#1d1a18'); sheen(6, 32, 60, 50); },    // café / restaurant
      () => { wall('#d9d7d0'); glass(3, 28, 94, 70); lights(5, 90, 31); for(const x of [26, 50, 74]){ g.fillStyle = '#c9ced2'; g.fillRect(x, 28, 1.6, 70); } g.fillStyle = 'rgba(236,240,242,.5)'; g.fillRect(3, 58, 94, 12); door(51, 22, '#c9ced2', 1); sheen(3, 28, 94, 70); },                    // clinic / office front with a frosted band
      () => { wall('#b5b0a6'); g.fillStyle = '#a7acb0'; g.fillRect(4, 30, 92, 68); for(let y=31;y<98;y+=2.6){ g.fillStyle = 'rgba(60,66,70,.35)'; g.fillRect(4, y, 92, .7); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(4, y + .8, 92, .5); } g.fillStyle = '#74797d'; g.fillRect(4, 26, 92, 4.5); g.fillRect(48, 94, 5, 1.6); },    // roller shutter
      () => { wall('#43484c'); glass(4, 28, 44, 70, 1); glass(52, 28, 44, 70, 1); goods(6, 40, 50, 5); goods(54, 40, 50, 5); lights(6, 86, 31); frame(4, 28, 44, 70, '#dfe2e4'); door(56, 34, '#dfe2e4', 1); paper(8, 60, 9, 13, '#f2efe2'); paper(20, 62, 8, 11, '#f0d24a'); sheen(4, 28, 88, 70); },       // convenience-type bright front
      () => { wall('#7c4a38'); for(let y=0;y<100;y+=3) for(let x=-(y%2)*3;x<100;x+=6){ g.fillStyle = `rgba(${R() < .5 ? '60,28,18' : '190,120,92'},.3)`; g.fillRect(x, y, 5.6, 2.6); } glass(8, 32, 38, 50); glass(52, 32, 18, 66, 1); tables(9, 36); frame(8, 32, 38, 50, '#e9e4da', 2); door(74, 20, '#e9e4da'); g.fillStyle = '#4f6b45'; for(let i=0;i<40;i++) g.fillRect(8 + R()*38, 82 + R()*7, 2.4, 2.4); g.fillStyle = '#6a4a34'; g.fillRect(8, 89, 38, 8); },   // brick front with planter
      () => { wall('#c8cbcd'); glass(4, 30, 92, 68); g.fillStyle = '#3a3f43'; for(const x of [27, 50, 73]) g.fillRect(x, 30, 1.2, 68); g.fillRect(4, 48, 92, 1); for(const x of [9, 33, 79]) paper(x, 56, 10, 14, '#eef0ea'); door(52, 20, '#3a3f43', 1); sheen(4, 30, 92, 68); },               // empty unit, notices on the glass
      () => { wall('#2d3134'); glass(5, 30, 90, 68, 1); lights(8, 84, 33); for(let i=0;i<5;i++){ const x = 12 + i*17; g.fillStyle = `hsla(${[210, 30, 350, 140, 45][i]},24%,${52 + R()*22|0}%,.9)`; g.fillRect(x - 3, 56, 6.4, 20); g.fillStyle = 'rgba(226,214,200,.9)'; g.beginPath(); g.arc(x, 53, 2, 0, 7); g.fill(); g.fillStyle = 'rgba(50,50,56,.9)'; g.fillRect(x - 2.4, 76, 2, 14); g.fillRect(x + .6, 76, 2, 14); } frame(5, 30, 90, 68, '#b69a6a', 1.6); door(74, 20, '#b69a6a'); sheen(5, 30, 66, 68); }];   // clothes shop
    const LOBBY = i => () => {
      wall(['#b9bdc0', '#8f9498', '#c9c4b8', '#5a6066'][i % 4]); glass(3, 8, 94, 90); g.fillStyle = 'rgba(255,238,204,.22)'; g.fillRect(3, 34, 94, 40); lights(6, 88, 12); lights(6, 88, 38);
      g.fillStyle = '#cfd4d8'; for(let x=3;x<98;x+=15.6) g.fillRect(x, 8, 1, 90); g.fillRect(3, 34, 94, 1); g.fillRect(3, 8, 94, 1);
      if(i % 4 === 1){ g.fillStyle = '#e2e6e9'; g.fillRect(34, 34, 32, 2.4); door(36, 28, '#e2e6e9', 1); }
      if(i % 4 === 3){ g.fillStyle = 'rgba(236,240,242,.35)'; g.fillRect(3, 60, 94, 9); }
      g.fillStyle = 'rgba(30,34,38,.9)'; g.fillRect(3, 94, 94, 4); sheen(3, 8, 94, 88); };
    const FLAT = i => () => {
      wall(['#aaa59b', '#b7b3aa', '#9b9a96', '#c0b9ab'][i % 4]); g.fillStyle = 'rgba(40,36,30,.22)'; for(let y=0;y<100;y+=12.5) g.fillRect(0, y, 100, .6); for(let y=0;y<8;y++) for(let x=(y%2)*12.5;x<100;x+=25) g.fillRect(x, y*12.5, .6, 12.5);
      if(i % 4 === 0){ g.fillStyle = '#5e6468'; g.fillRect(24, 14, 52, 86); glass(28, 20, 44, 78, 1); lights(30, 40, 24); g.fillStyle = '#d5d9dc'; for(const x of [38, 49.4, 61]) g.fillRect(x, 20, 1, 78); g.fillRect(28, 40, 44, 1); }                     // entrance hall
      else if(i % 4 === 2){ glass(12, 34, 30, 38); frame(12, 34, 30, 38, '#e4e6e7'); g.fillStyle = '#e4e6e7'; g.fillRect(26.4, 34, 1.2, 38); glass(58, 34, 30, 38); frame(58, 34, 30, 38, '#e4e6e7'); g.fillRect(72.4, 34, 1.2, 38); }
      else { glass(20, 30, 60, 42); frame(20, 30, 60, 42, '#e4e6e7'); g.fillStyle = '#e4e6e7'; g.fillRect(39, 30, 1.2, 42); g.fillRect(59, 30, 1.2, 42); g.fillStyle = 'rgba(236,232,222,.4)'; g.fillRect(21, 31, 9, 40); } };
    for(let c=0;c<8;c++){ bay(c, 0, SHOP[c]); bay(c, 1, LOBBY(c)); bay(c, 2, FLAT(c)); }
  });
}

/* ================= installer ================= */
function installDetail(C){
  const {D, scene, camera, canvasTex, envTex, flat, at, roadPaths, roadW, verges, onCarriage, inBuilding, inWater, nearRoad, pip, bbox, MAT, wallCells, FOLIAGE, mergeAll, paintGeo, tubeGeo, emissives, phone} = C;
  const col3 = hex => { const c = new THREE.Color(hex).convertSRGBToLinear(); return [c.r, c.g, c.b]; };
  const hash = (a, b = 0) => { const s = Math.sin(a*12.9898 + b*78.233)*43758.5453; return s - Math.floor(s); };
  const shade = (c, k) => [c[0]*k, c[1]*k, c[2]*k];

  /* ---------- geometry writer: oriented boxes with vertex colours ---------- */
  class Geo {
    constructor(){ this.p = []; this.n = []; this.c = []; this.i = []; }
    quad(a, b, c, d, n, k){ const q = this.p.length/3; this.p.push(...a, ...b, ...c, ...d); for(let r=0;r<4;r++){ this.n.push(n[0], n[1], n[2]); this.c.push(k[0], k[1], k[2]); }
      // wind to match the normal
      const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2], vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2], s = (uy*vz-uz*vy)*n[0] + (uz*vx-ux*vz)*n[1] + (ux*vy-uy*vx)*n[2];
      if(s >= 0) this.i.push(q, q+1, q+2, q, q+2, q+3); else this.i.push(q, q+2, q+1, q, q+3, q+2); }
    // centre x,z; y from y0 to y1; e = unit direction of the long side, hw half length, hd half depth. skip: 'b' back, 'u' underside, 't' top, 's' ends
    box(x, z, y0, y1, ex, ez, hw, hd, k, skip = 'u'){
      const nx = -ez, nz = ex, A = [x - ex*hw - nx*hd, z - ez*hw - nz*hd], B = [x + ex*hw - nx*hd, z + ez*hw - nz*hd], E = [x + ex*hw + nx*hd, z + ez*hw + nz*hd], F = [x - ex*hw + nx*hd, z - ez*hw + nz*hd];
      const v = (P, y) => [P[0], y, P[1]];
      this.quad(v(F, y0), v(E, y0), v(E, y1), v(F, y1), [nx, 0, nz], k);
      if(!skip.includes('b')) this.quad(v(A, y0), v(B, y0), v(B, y1), v(A, y1), [-nx, 0, -nz], k);
      if(!skip.includes('s')){ this.quad(v(B, y0), v(E, y0), v(E, y1), v(B, y1), [ex, 0, ez], k); this.quad(v(A, y0), v(F, y0), v(F, y1), v(A, y1), [-ex, 0, -ez], k); }
      if(!skip.includes('t')) this.quad(v(A, y1), v(B, y1), v(E, y1), v(F, y1), [0, 1, 0], k);
      if(!skip.includes('u')) this.quad(v(A, y0), v(B, y0), v(E, y0), v(F, y0), [0, -1, 0], k);
    }
    disc(x, y, z, r, k, seg = 8, up = 1){ const q = this.p.length/3; this.p.push(x, y, z); this.n.push(0, up, 0); this.c.push(...k); for(let i=0;i<seg;i++){ const a = i/seg*Math.PI*2; this.p.push(x + Math.cos(a)*r, y, z + Math.sin(a)*r); this.n.push(0, up, 0); this.c.push(...k); }
      for(let i=0;i<seg;i++) this.i.push(q, q + 1 + (i+1)%seg, q + 1 + i); }
    cyl(x, z, y0, y1, r, k, seg = 6, r1 = r){ const q = this.p.length/3; for(let i=0;i<=seg;i++){ const a = i/seg*Math.PI*2, c = Math.cos(a), s = Math.sin(a); this.p.push(x + c*r, y0, z + s*r, x + c*r1, y1, z + s*r1); this.n.push(c, 0, s, c, 0, s); this.c.push(...k, ...k); if(i < seg){ const b = q + i*2; this.i.push(b, b+1, b+2, b+1, b+3, b+2); } } this.disc(x, y1, z, r1, k, seg); }
    // disc standing upright, facing (nx, nz)
    plate(x, y, z, r, nx, nz, k, seg = 14){ const q = this.p.length/3, ex = -nz, ez = nx; this.p.push(x, y, z); this.n.push(nx, 0, nz); this.c.push(...k); for(let i=0;i<seg;i++){ const a = i/seg*Math.PI*2; this.p.push(x + ex*Math.cos(a)*r, y + Math.sin(a)*r, z + ez*Math.cos(a)*r); this.n.push(nx, 0, nz); this.c.push(...k); }
      for(let i=0;i<seg;i++) this.i.push(q, q + 1 + (i+1)%seg, q + 1 + i); }
    get empty(){ return !this.i.length; }
    build(){ const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g; }
  }
  const solid = new THREE.MeshStandardMaterial({vertexColors:true, roughness:.75, metalness:.05, side:THREE.DoubleSide});
  const decal = new THREE.MeshStandardMaterial({vertexColors:true, roughness:.95, side:THREE.DoubleSide, polygonOffset:true, polygonOffsetFactor:-4, polygonOffsetUnits:-4});
  const clear = new THREE.MeshStandardMaterial({vertexColors:true, transparent:true, opacity:.42, roughness:.06, metalness:.2, envMap:envTex, envMapIntensity:.9, side:THREE.DoubleSide, depthWrite:false});
  const mesh = (G, m, cast) => { const o = new THREE.Mesh(G.build(), m); o.castShadow = !!cast; o.receiveShadow = true; return o; };

  /* ================= roofs: static, in 400 m tiles ================= */
  {
    const tiles = new Map(), T = 400, W = col3(0xd9dcde), M = col3(0xb4b9bd), DK = col3(0x3b4045), DUCT = col3(0xc3c9ce), PAD = col3(0x9a9c9c), DOOR = col3(0x6b7680), RAIL = col3(0xe6e8ea);
    for(const b of C.roofUnits){
      if(b.h < 5) continue;
      const bb = bbox(b.p), w = bb[2]-bb[0], d = bb[3]-bb[1]; if(w*d < 90) continue;
      const cx = (bb[0]+bb[2])/2, cz = (bb[1]+bb[3])/2, key = Math.floor(cx/T) + ',' + Math.floor(cz/T);
      let G = tiles.get(key); if(!G) tiles.set(key, G = new Geo());
      // axis = longest wall
      let e = [1, 0], best = 0; for(let i=0;i<b.p.length;i++){ const A = b.p[i], B = b.p[(i+1)%b.p.length], L = Math.hypot(B[0]-A[0], B[1]-A[1]); if(L > best){ best = L; e = [(B[0]-A[0])/L, (B[1]-A[1])/L]; } }
      const f = [-e[1], e[0]], y = b.h + .02, H = b.holes || b.ho || [];
      const free = (x, z, hw, hd, m = .8) => { for(const [s, t] of [[-1,-1],[1,-1],[1,1],[-1,1],[0,0],[0,1],[0,-1],[1,0],[-1,0]]){ const px = x + e[0]*s*(hw+m) + f[0]*t*(hd+m), pz = z + e[1]*s*(hw+m) + f[1]*t*(hd+m); if(!pip(px, pz, b.p) || H.some(h => pip(px, pz, h))) return false; } return !used.some(u => { const du = Math.abs((x-u[0])*e[0] + (z-u[1])*e[1]), dv = Math.abs((x-u[0])*f[0] + (z-u[1])*f[1]); return du < hw + u[2] + .5 && dv < hd + u[3] + .5; }); };
      const used = [], id = b.id % 1e6, area = Math.min(w*d, 9000), resi = /apartments|residential|dormitory/.test(b.k || ''), ind = /industrial|warehouse/.test(b.k || '');
      // candidate spots on a grid aligned with the building
      const R = Math.hypot(w, d)/2, spots = []; for(let u=-R; u<=R; u+=3) for(let v=-R; v<=R; v+=3) spots.push([cx + e[0]*u + f[0]*v, cz + e[1]*u + f[1]*v, Math.abs(u) + Math.abs(v)]);
      spots.sort((a, q) => a[2] - q[2]);
      const place = (hw, hd, k0 = 0) => { for(let k=Math.floor(k0*spots.length); k<spots.length; k++) if(free(spots[k][0], spots[k][1], hw, hd)){ used.push([spots[k][0], spots[k][1], hw, hd]); return spots[k]; } return null; };
      // stair / lift head-house
      const nH = resi ? 1 + (best > 34) : 1 + (area > 3000);
      for(let q=0;q<nH;q++){ let hw = 3.4, hd = 2.6; let s = place(hw, hd, q*.25); if(!s && !q){ hw = 1.7; hd = 1.4; s = place(hw, hd); } if(!s) break;
        const hh = resi && b.h > 40 ? 4.6 : 3.1; G.box(s[0], s[1], y, y + hh, e[0], e[1], hw, hd, W); G.box(s[0], s[1], y + hh, y + hh + .22, e[0], e[1], hw + .25, hd + .25, M, '');
        G.box(s[0] + f[0]*(hd + .03) - e[0]*hw*.5, s[1] + f[1]*(hd + .03) - e[1]*hw*.5, y, y + 2.1, e[0], e[1], .5, .04, DOOR); for(let r=0;r<5;r++) G.box(s[0] + f[0]*(hd + .04) + e[0]*hw*.4, s[1] + f[1]*(hd + .04) + e[1]*hw*.4, y + 1.1 + r*.22, y + 1.22 + r*.22, e[0], e[1], .7, .04, DK);
        if(b.h > 60){ G.cyl(s[0], s[1], y + hh, y + hh + 6, .07, RAIL, 5); } }
      if(ind){                                                   // ridge ventilators on factories
        const n = Math.min(14, Math.floor(area/350)); for(let q=0;q<n;q++){ const s = place(.8, .8, hash(id, q)*.8); if(!s) break; G.cyl(s[0], s[1], y, y + .9, .55, M, 8); G.cyl(s[0], s[1], y + .9, y + 1.35, .85, W, 8, .4); }
      }
      if(!resi){
        const rows = Math.min(9, 1 + Math.floor(area/420));
        for(let q=0;q<rows;q++){ const n = 2 + Math.floor(hash(id, q + 9)*4), hw = n*.66, s = place(hw, .5, hash(id, q)*.55); if(!s) continue;    // row of outdoor units on a plinth
          G.box(s[0], s[1], y, y + .18, e[0], e[1], hw + .15, .62, PAD);
          for(let r=0;r<n;r++){ const o = (r - (n-1)/2)*1.32, x = s[0] + e[0]*o, z = s[1] + e[1]*o; G.box(x, z, y + .18, y + 1.85, e[0], e[1], .58, .4, W); G.disc(x, y + 1.87, z, .34, DK, 10); G.box(x + f[0]*.41, z + f[1]*.41, y + .4, y + 1.6, e[0], e[1], .48, .02, M); } }
        if(area > 700){ for(let q=0;q<1 + (area > 2500);q++){ const hw = 4 + hash(id, q + 3)*4, s = place(hw, .9, .1 + q*.3); if(!s) continue; for(const o of [-.7, 0, .7]) G.box(s[0] + e[0]*o*hw, s[1] + e[1]*o*hw, y, y + .5, e[0], e[1], .1, .5, M); G.box(s[0], s[1], y + .5, y + 1.25, e[0], e[1], hw, .45, DUCT, ''); G.box(s[0] - e[0]*hw, s[1] - e[1]*hw, y, y + 1.9, e[0], e[1], .7, .8, W); } }
        if(area > 1100){ const s = place(2.2, 1.6, .35); if(s){ G.box(s[0], s[1], y + .3, y + 2.9, e[0], e[1], 2.1, 1.5, M); G.cyl(s[0] + e[0], s[1] + e[1], y + 2.9, y + 3.3, .75, DK, 12); G.cyl(s[0] - e[0], s[1] - e[1], y + 2.9, y + 3.3, .75, DK, 12); } }                              // cooling tower
      }
      const nv = Math.min(8, 1 + Math.floor(area/(resi ? 90 : 500))); for(let q=0;q<nv;q++){ const s = place(.25, .25, hash(id, q + 31)*.9); if(!s) break; G.cyl(s[0], s[1], y, y + .8, .12, RAIL, 5); G.cyl(s[0], s[1], y + .8, y + .95, .2, M, 6); }          // vent pipes
    }
    for(const G of tiles.values()) if(!G.empty) scene.add(mesh(G, solid, true));
  }

  /* ================= streamed cells ================= */
  const CELL = 90, RANGE = phone ? 190 : 340, cells = new Map();
  const cellAt = (x, z) => { const i = Math.floor(x/CELL), j = Math.floor(z/CELL), k = i*100000 + j; let c = cells.get(k); if(!c) cells.set(k, c = {x: (i+.5)*CELL, z: (j+.5)*CELL, jobs: [], group: null, work: null}); return c; };
  const job = (x, z, f) => cellAt(x, z).jobs.push(f);

  /* ---------- walls with depth ---------- */
  const outN = (p, A, B, L) => { let nx = (B[1]-A[1])/L, nz = -(B[0]-A[0])/L; if(pip((A[0]+B[0])/2 + nx*.4, (A[1]+B[1])/2 + nz*.4, p)){ nx = -nx; nz = -nz; } return [nx, nz]; };
  const numBoards = [];
  for(const [b, y0, y1, k] of C.reliefs){
    const m = MAT[k], r = m && m.userData.rel; if(!r) continue;
    const cw = m.userData.cw, fh = m.userData.fh, hues = k.startsWith('fs_') || !b.c ? [m.color.r, m.color.g, m.color.b] : col3('#' + b.c);
    const base = r.base && col3(r.base).map((v, i) => v*hues[i]), acc = r.acc && col3(r.acc).map((v, i) => v*hues[i]);
    let gable = null;
    b.p.forEach((A0, i) => {
      const B0 = b.p[(i+1)%b.p.length], L = Math.hypot(B0[0]-A0[0], B0[1]-A0[1]); if(L < 1.2) return;
      const [A, B] = A0[0] < B0[0] - 1e-4 || (Math.abs(A0[0] - B0[0]) <= 1e-4 && A0[1] < B0[1]) ? [A0, B0] : [B0, A0];
      const ex = (B[0]-A[0])/L, ez = (B[1]-A[1])/L, [nx, nz] = outN(b.p, A, B, L), [n, k0] = wallCells(L, cw), w = L/n;
      if(L > 6 && (!gable || L < gable[2])) gable = [(A[0]+B[0])/2, (A[1]+B[1])/2, L, nx, nz];
      job((A[0]+B[0])/2, (A[1]+B[1])/2, G => {
        // Geo.box puts its front on the side (-ez, ex): flip the run direction when the wall faces the other way
        const s = (-ez*nx + ex*nz) > 0 ? 1 : -1, X = ex*s, Z = ez*s, put = (u, hw, a, c, d, col, skip) => G.solid.box(A[0] + ex*u + nx*d/2, A[1] + ez*u + nz*d/2, a, c, X, Z, hw, d/2, col, skip);
        const top = y1 - .05, bot = y0 ? y0 : /apt/.test(k) ? 4 : 5.5, lo = Math.min(bot, top - 1);
        if(r.glass){
          const col = shade(col3(r.col), .85), d = r.d || .1, hw = (r.w || .07)/2, step = r.half ? .5 : 1;
          for(let q=0; q<=n; q+=step) put(clamp01(q*w, hw, L - hw), hw, lo, top, d, col, 'but');
          for(let y=y0 + 1; y<top; y+=fh){ if(y < lo) continue; if(r.slab) put(L/2, L/2, y, Math.min(top, y + r.sh), r.slab, col, 'b'); else put(L/2, L/2, y, y + .14, .08, col, 'b'); }
        } else {
          const pd = .16;
          for(let q=0;q<=n;q++){                                  // piers between the windows (each bay gives its left half and right half)
            const R = q < n ? r.win[(k0 + q) % 8] : [0], Lw = q > 0 ? r.win[(k0 + q - 1) % 8] : [0, 32];
            const a = q > 0 ? (q - 1 + (Lw ? Lw[1]/32 : 1))*w : 0, c = q < n ? (q + (R ? R[0]/32 : 0))*w : L;
            if(c - a > .12) put((a + c)/2, (c - a)/2, lo, top, pd, base, 'but');
            if(q < n && !R) put((q + .5)*w, w/2 - .02, lo, top, .3, acc || base, 'but');      // blank accent bay stands proud
          }
          const h0 = fh*r.wy[0]/32, h1 = fh*r.wy[1]/32;
          for(let y=y0 + 1 - fh; y<top; y+=fh){                    // spandrels + projecting sills
            const a = Math.max(lo, y + h1), c = Math.min(top, y + fh + h0); if(c - a < .1) continue;
            put(L/2, L/2, a, c, .1, base, 'b'); if(y1 - y0 < 70 && c < top) put(L/2, L/2, c - .1, c, .2, shade(base, 1.06), 'b');
          }
        }
      });
    });
    // block number high on the end wall, only where OpenStreetMap gives one
    const num = /^(\d{1,4})(동)?$/.exec((b.n || '').trim()); if(num && gable && b.h > 25 && /apartments/.test(b.k)) numBoards.push([num[1], gable, b.h]);
  }
  function clamp01(v, a, b){ return v < a ? a : v > b ? b : v; }
  for(const [t, [x, z, L, nx, nz], h] of numBoards){
    const tex = canvasTex(256, 96, g => { g.clearRect(0, 0, 256, 96); g.fillStyle = '#4a4f55'; g.font = '700 84px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 128, 52); });
    const W = Math.min(L*.7, 6), o = new THREE.Mesh(new THREE.PlaneGeometry(W, W*96/256), new THREE.MeshStandardMaterial({map:tex, transparent:true, alphaTest:.3, roughness:.8}));
    o.position.set(x + nx*.42, h - 7, z + nz*.42); o.rotation.y = Math.atan2(nx, nz); scene.add(o);
  }

  /* ---------- shop fronts: piers, plinth, fascia, awnings, steps ---------- */
  const signed = new Set((D.signs || []).map(q => q[11] + ':' + q[12]));
  const AWN = [0xb23a30, 0x2f5a48, 0x274a78, 0x3a3d42, 0xc98a2c, 0x7a3b52].map(col3), STONE = [0xb9bcbe, 0x8c8f92, 0xa99c8a, 0x6b6f73].map(col3), STEEL = col3(0x585e64), FASC = col3(0x4a4f54);
  for(const [x, z, dx, dz, nx, nz, H, row, c, key] of C.fronts){
    const L = Math.hypot(dx, dz), ex = dx/L, ez = dz/L; if(L < 1.5) continue;
    job(x + dx/2, z + dz/2, G => {
      const s = (-ez*nx + ex*nz) > 0 ? 1 : -1, X = ex*s, Z = ez*s, hb = parseInt(key) % 4, st = STONE[hb], h1 = hash(x, z), S = G.solid;
      const put = (u, hw, a, b, d, k, skip = 'b') => S.box(x + ex*u + nx*d/2, z + ez*u + nz*d/2, a, b, X, Z, hw, d/2, k, skip);
      put(0, .24, .1, H, .34, st, 'bu'); put(L, .24, .1, H, .34, st, 'bu'); put(L/2, L/2, .1, .55, .16, shade(st, .8), 'bu');
      if(row === 0){
        put(L/2, L/2 - .24, H - .18, H + .02, .3, FASC, 'b');
        if(c !== 3 && h1 < .34){                                    // sloping canvas awning over the glass, below the board
          const k = AWN[Math.floor(hash(z, x)*6)], y1 = 3.42, y0 = 2.85, d = 1.25, a0 = .35, a1 = L - .35, P = (u, o, y) => [x + ex*u + nx*o, y, z + ez*u + nz*o];
          const l = Math.hypot(d, y1 - y0), N = [nx*(y1-y0)/l, d/l, nz*(y1-y0)/l]; S.quad(P(a0, .05, y1), P(a1, .05, y1), P(a1, d, y0), P(a0, d, y0), N, k); S.quad(P(a0, d, y0), P(a1, d, y0), P(a1, d, y0 - .24), P(a0, d, y0 - .24), [nx, 0, nz], shade(k, .85));
          for(const a of [a0, a1]) S.quad(P(a, .05, y1), P(a, d, y0), P(a, d, y0 - .24), P(a, .05, y0 - .24), [ex*(a === a0 ? -1 : 1), 0, ez*(a === a0 ? -1 : 1)], shade(k, .8));
        }
        if(h1 > .8 && !onCarriage(x + dx/2 + nx*1.4, z + dz/2 + nz*1.4, .5)){            // planters or a folding board (blank) by the door
          const u = L*(.2 + .5*hash(x, 3)), px = x + ex*u + nx*.75, pz = z + ez*u + nz*.75, g0 = .06;
          if(h1 > .9){ S.box(px, pz, g0, .62, X, Z, .42, .2, col3(0x6f5743)); G.leaf.push([px, .72, pz, .42]); }
          else { S.box(px, pz, g0, 1.05, X, Z, .3, .03, col3(0x33373b)); S.box(px + nx*.04, pz + nz*.04, .2, .98, X, Z, .25, .02, col3(0xe9e6dc)); }
        }
      } else if(row === 1){ for(let u=L/4; u<L - .5; u+=L/4) put(u, .05, .5, H, .16, STEEL, 'bu'); put(L/2, L/2, H - .2, H, .4, st, 'b'); if(c % 4 === 1) S.box(x + dx/2 + nx*1.2, z + dz/2 + nz*1.2, 3.35, 3.55, X, Z, 2, 1.2, STEEL, 'b'); }
      else if(c % 4 === 0){ S.box(x + dx/2 + nx*1.1, z + dz/2 + nz*1.1, 3.5, 3.75, X, Z, 1.9, 1.1, st, ''); for(const o of [-1.7, 1.7]) S.box(x + dx/2 + ex*o + nx*2, z + dz/2 + ez*o + nz*2, .1, 3.5, X, Z, .1, .1, st, 'ut'); }                  // porch of the block entrance
    });
  }

  /* ---------- roads and verges: hedges, drains, manholes, hydrants, signs, letter boxes, bicycle racks ---------- */
  const RED = col3(0xc4231c), YEL = col3(0xf0b81e), IRON = col3(0x3c3f42), POLE = col3(0x8a8f94), BLUE = col3(0x1c4fa0), WHITE = col3(0xf0f0ee), BLACK = col3(0x202224), GREEN = col3(0x3aa04f), BIKE = [0x2d8f4e, 0x2f6fb0, 0x2b2d30, 0xb8bcc0, 0xc23b30].map(col3);
  const GREENWAY = /^(primary|secondary|tertiary|trunk)/;
  const stops = [];           // [x, z, ex, ez, nx, nz] n = towards the road
  const vb = new Map(); verges.forEach(v => { const pth = roadPaths[v.i]; for(let s=v.t0; s<pth.len - v.t1; s+=6){ const p = at(pth, s, v.side*v.off), k = Math.floor(p.x/40)*100000 + Math.floor(p.z/40); if(!vb.has(k)) vb.set(k, []); vb.get(k).push([p.x, p.z, p.dx, p.dz, v.side]); } });
  const vergeNear = (x, z, r) => { let b = null, bd = r*r; for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) for(const q of vb.get((Math.floor(x/40)+i)*100000 + Math.floor(z/40)+j) || []){ const d = (q[0]-x)**2 + (q[1]-z)**2; if(d < bd){ bd = d; b = q; } } return b; };
  for(const [x, z] of D.stops){ const v = vergeNear(x, z, 30); if(!v) continue; const nx = v[3]*v[4], nz = -v[2]*v[4];        // towards the road
    // foot of the stop on the verge line, shelter just behind the kerb strip
    const t = (x - v[0])*v[2] + (z - v[1])*v[3], px = v[0] + v[2]*t - nx*1.5, pz = v[1] + v[3]*t - nz*1.5;
    if(stops.some(s => Math.hypot(s[0]-px, s[1]-pz) < 7) || inBuilding(px, pz) || onCarriage(px, pz, .5)) continue; stops.push([px, pz, v[2], v[3], nx, nz]); }
  const bikeRow = (G, x, z, ex, ez, n, seed) => {                  // hoops with parked bicycles standing across the row
    const S = G.solid, fx = -ez, fz = ex, y = .72;
    for(let i=0;i<n;i++){ const px = x + ex*(i - n/2)*.62, pz = z + ez*(i - n/2)*.62; S.cyl(px, pz, y, y + .75, .025, POLE, 4);
      if(hash(px, pz) < .3) continue; const k = BIKE[Math.floor(hash(pz, px)*5)], bx = px + ex*.14, bz = pz + ez*.14, a = [bx - fx*.52, bz - fz*.52], b = [bx + fx*.52, bz + fz*.52];
      for(const w of [a, b]) for(let q=0;q<12;q++){ const t0 = q/12*Math.PI*2, t1 = (q+1)/12*Math.PI*2, r0 = .33, r1 = .28, pt = (t, r) => [w[0] + fx*Math.cos(t)*r, y + .34 + Math.sin(t)*r, w[1] + fz*Math.cos(t)*r]; S.quad(pt(t0, r0), pt(t1, r0), pt(t1, r1), pt(t0, r1), [ex, 0, ez], BLACK); }
      const bar = (u0, h0, u1, h1, c) => { const l = Math.hypot(u1-u0, h1-h0), ox = -(h1-h0)/l*.025, oy = (u1-u0)/l*.025, q = (u, h) => [bx + fx*u, y + h, bz + fz*u]; S.quad(q(u0+ox, h0+oy), q(u1+ox, h1+oy), q(u1-ox, h1-oy), q(u0-ox, h0-oy), [ex, 0, ez], c); };
      bar(-.52, .34, -.12, .34, k); bar(-.12, .34, .3, .8, k); bar(-.2, .8, .3, .8, k); bar(-.12, .34, -.22, .9, k); bar(-.52, .34, -.2, .8, k); bar(.52, .34, .34, .98, k); S.box(bx - fx*.23, bz - fz*.23, y + .9, y + .96, fx, fz, .12, .06, BLACK, ''); S.box(bx + fx*.34, bz + fz*.34, y + .98, y + 1.02, ex, ez, .25, .02, IRON, ''); } };
  const nearStop = (x, z, r = 8) => stops.some(t => Math.hypot(t[0]-x, t[1]-z) < r);
  const hedges = (G, x, z, a) => G.hedge.push([x, z, a]);
  verges.forEach(v => {
    const pth = roadPaths[v.i], r = D.roads[v.i], hw = roadW(r)/2, green = GREENWAY.test(r.k), end = pth.len - v.t1;
    for(let s=v.t0 + 1.2; s<end - 1.2; s+=2.24){ const S = s, q = at(pth, s, v.side*(hw + .85)), x = q.x, z = q.z, dx = q.dx, dz = q.dz;
      const j = Math.round(s/2.24), nx = -dz*v.side, nz = dx*v.side, sx = x + nx*9, sz = z + nz*9;          // away from the road
      const shops = inBuilding(sx, sz) || inBuilding(x + nx*6, z + nz*6);
      if(green && !shops && !inWater(x, z) && !stops.some(t => Math.abs(t[0]-x) + Math.abs(t[1]-z) < 11)) job(x, z, G => hedges(G, x, z, Math.atan2(dx, dz)));
      if(j % 10 === 3){ const p = at(pth, S, v.side*(hw - .62)), px = p.x, pz = p.z; if(!r.br) job(px, pz, G => { G.decal.box(px, pz, .5, .512, dx, dz, .5, .2, IRON, 'us'); for(let g=-4;g<=4;g++) G.decal.box(px + dx*g*.11, pz + dz*g*.11, .512, .516, dx, dz, .02, .16, shade(IRON, .3), 'us'); }); }
      const h = hash(x, z);
      if(j % 46 === 20) job(x, z, G => {                          // fire hydrant behind its yellow guard
        const S = G.solid; S.cyl(x, z, .7, 1.35, .14, RED, 8); S.cyl(x, z, 1.35, 1.5, .16, RED, 8, .05); S.box(x, z, 1.05, 1.25, dx, dz, .26, .08, RED, ''); for(const o of [-.5, .5]) for(const e of [-.32, .32]) S.cyl(x + dx*o + nx*e, z + dz*o + nz*e, .7, 1.5, .045, YEL, 5); for(const e of [-.32, .32]){ S.box(x + nx*e, z + nz*e, 1.42, 1.5, dx, dz, .5, .04, YEL, ''); S.box(x + nx*e, z + nz*e, 1.05, 1.12, dx, dz, .5, .04, YEL, ''); } });
      if(j % 58 === 31) job(x, z, G => {                          // no-parking disc, facing the traffic
        const S = G.solid, fx = -dx*v.side, fz = -dz*v.side; S.cyl(x, z, .7, 3.1, .035, POLE, 6); S.plate(x + fx*.05, 2.8, z + fz*.05, .3, fx, fz, RED); S.plate(x + fx*.058, 2.8, z + fz*.058, .235, fx, fz, BLUE); S.plate(x - fx*.045, 2.8, z - fz*.045, .3, -fx, -fz, POLE);
        const ex = -fz, ez = fx, q = (u, y) => [x + ex*u + fx*.066, y, z + ez*u + fz*.066]; S.quad(q(-.2, 2.95), q(-.15, 3.0), q(.2, 2.65), q(.15, 2.6), [fx, 0, fz], RED); });
      if(shops && j % 34 === 9 && !nearStop(x, z)) job(x, z, G => bikeRow(G, x + nx*.2, z + nz*.2, dx, dz, 7, h));
      if(j % 5 === 2) { const lanes = Math.max(1, r.l), o = (Math.floor(h*lanes) + .5)*(2*hw - 1)/lanes - hw + .5; if(h < .24){ const p = at(pth, S, o), px = p.x, pz = p.z; job(px, pz, G => { G.decal.disc(px, .511, pz, .36, IRON, 14); G.decal.disc(px, .514, pz, .3, shade(IRON, 1.7), 14); G.decal.box(px, pz, .515, .518, 1, 0, .2, .03, IRON, 'us'); G.decal.box(px, pz, .515, .518, 0, 1, .2, .03, IRON, 'us'); }); } }
    }
  });

  /* ---------- bus shelters (roadview: charcoal frame, glass back, timber bench, lit panel) ---------- */
  const adTex = canvasTex(64, 128, g => { const q = g.createLinearGradient(0, 0, 64, 128); q.addColorStop(0, '#dfe9ee'); q.addColorStop(1, '#8fb1c4'); g.fillStyle = q; g.fillRect(0, 0, 64, 128); g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(32, 48, 18, 0, 7); g.fill(); g.fillStyle = 'rgba(40,70,90,.5)'; g.fillRect(12, 84, 40, 4); g.fillRect(12, 94, 28, 3); });
  const adM = new THREE.MeshStandardMaterial({map:adTex, emissive:0xffffff, emissiveMap:adTex, emissiveIntensity:0, roughness:.4}); emissives.push(adM);
  {
    const F = 0x34383c, bx = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return paintGeo(g, new THREE.Color(c).convertSRGBToLinear()); }, W = 6.4;      // x along the kerb, +z towards the road
    const fr = [bx(W + .5, .12, 1.95, 0, 2.62, .15, F), bx(W + .3, .1, .08, 0, 2.5, -.7, F), bx(.75, .07, .07, 0, .38, 0, F)];
    for(const x of [-W/2, -W/6, W/6, W/2]) fr.push(bx(.09, 2.6, .09, x, 1.3, -.7, F)); for(const x of [-W/2, W/2]) fr.push(bx(.09, 2.6, .09, x, 1.3, .55, F), bx(.05, .06, 1.2, x, 2.0, -.05, F), bx(.05, .06, 1.2, x, .25, -.05, F));
    for(let q=0;q<4;q++) fr.push(bx(3.4, .05, .1, -.6, .5, -.48 + q*.12, 0xa87a4e)); for(const x of [-2.1, .9]) fr.push(bx(.06, .48, .4, x, .25, -.3, F));
    fr.push(bx(.12, 2.1, 1.25, W/2 + .02, 1.2, -.05, F), bx(.5, .9, .12, -W/2 + .7, 1.7, -.64, F));
    fr.push(bx(.07, 3, .07, W/2 + 1.2, 1.5, .5, 0x3b7fb8), bx(.5, .7, .05, W/2 + 1.2, 2.75, .5, 0xe9edf0), bx(.5, .2, .06, W/2 + 1.2, 3.02, .5, 0x2f6fb0));
    const glass = [bx(W, 1.95, .02, 0, 1.25, -.7, 0xbfe0d8), bx(.02, 1.7, 1.15, -W/2, 1.12, -.05, 0xbfe0d8)];
    const put = (g, m, cast) => { const im = new THREE.InstancedMesh(g, m, Math.max(1, stops.length)); im.count = stops.length; stops.forEach(([x, z, ex, ez, nx, nz], i) => { const o = new THREE.Object3D(); o.position.set(x, .7, z); o.rotation.y = Math.atan2(nx, nz); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); };
    put(mergeAll(fr), solid, true); put(mergeAll(glass), clear, false);
    const ad = new THREE.PlaneGeometry(1.05, 1.85), ad2 = ad.clone(); ad.rotateY(-Math.PI/2); ad.translate(W/2 - .05, 1.22, -.05); ad2.rotateY(Math.PI/2); ad2.translate(W/2 + .09, 1.22, -.05); put(mergeAll([ad, ad2]), adM, false);
  }

  /* ---------- subway entrances (roadview: white arched shell over the stairs, glass sides, black name pillar) ---------- */
  {
    const S = new Geo(), T = new Geo(), WH = col3(0xeceeef), RIB = col3(0xc9ced2), DARK = col3(0x17191b), STEP = col3(0x7d8083), GLS = col3(0x9fc4c0), TILE = col3(0xb9b5ac), pillars = [];
    for(const [x0, z0] of D.entrances){
      const v = vergeNear(x0, z0, 45); let ex = v ? v[2] : 1, ez = v ? v[3] : 0; const st = D.stations.slice().sort((a, b) => Math.hypot(a[0]-x0, a[1]-z0) - Math.hypot(b[0]-x0, b[1]-z0))[0];
      if((st[0]-x0)*ex + (st[1]-z0)*ez < 0){ ex = -ex; ez = -ez; }       // the stairs run down towards the station
      const fx = -ez, fz = ex, L = 13, W = 2.5, N = 26, y0 = .76, P = (u, w, y) => [x0 + ex*u + fx*w, y0 + y, z0 + ez*u + fz*w];
      const eave = t => .75 + 2.35*(.5 + .5*Math.cos(Math.PI*Math.min(1, Math.max(0, (t - .14)/.86)))), wallH = t => Math.min(.85, eave(t) - .1), RT = .24;
      S.box(x0 + ex*(L/2 - .9), z0 + ez*(L/2 - .9), 0, y0, ex, ez, L/2 + 1.4, W + .5, TILE);                // paved base
      const roof = w => .55*(1 - (w/W)*(w/W)), up = [fx, 0, fz];
      for(let i=0;i<N;i++){ const t0 = i/N, t1 = (i+1)/N, u0 = t0*L - .7, u1 = t1*L - .7, e0 = eave(t0), e1 = eave(t1), sl = (e0 - e1)/(u1 - u0);
        for(let k=0;k<6;k++){ const w0 = -W - .15 + (2*W + .3)*k/6, w1 = -W - .15 + (2*W + .3)*(k+1)/6, c0 = Math.max(0, roof(w0)), c1 = Math.max(0, roof(w1)), nw = -(c1 - c0)/(w1 - w0);
          S.quad(P(u0, w0, e0 + RT + c0), P(u0, w1, e0 + RT + c1), P(u1, w1, e1 + RT + c1), P(u1, w0, e1 + RT + c0), [ex*sl + fx*nw, 1, ez*sl + fz*nw], WH);
          S.quad(P(u0, w0, e0 + c0*.8), P(u0, w1, e0 + c1*.8), P(u1, w1, e1 + c1*.8), P(u1, w0, e1 + c0*.8), [0, -1, 0], RIB);
          if(!i) S.quad(P(u0, w0, e0 + c0*.8), P(u0, w1, e0 + c1*.8), P(u0, w1, e0 + RT + c1), P(u0, w0, e0 + RT + c0), [-ex, 0, -ez], WH); }
        for(const w of [-1, 1]){ const n = [fx*w, 0, fz*w], q = w*(W + .15), g = w*W, h0 = wallH(t0), h1 = wallH(t1);
          S.quad(P(u0, q, e0), P(u1, q, e1), P(u1, q, e1 + RT), P(u0, q, e0 + RT), n, WH);                    // edge beam
          if(i > 1){ S.quad(P(u0, g, 0), P(u1, g, 0), P(u1, g, h1), P(u0, g, h0), n, TILE); T.quad(P(u0, g, h0), P(u1, g, h1), P(u1, g, e1), P(u0, g, e0), n, GLS); }
          if(i > 1 && i % 3 === 2) S.box(P(u0, g, 0)[0], P(u0, g, 0)[2], y0, y0 + e0, ex, ez, .05, .05, WH); } }
      const uE = L - .7, eE = eave(1); S.quad(P(uE, -W, 0), P(uE, W, 0), P(uE, W, eE + RT), P(uE, -W, eE + RT), [ex, 0, ez], TILE);
      for(let i=0;i<9;i++) S.quad(P(1.4 + i*.34, -W + .1, .012), P(1.4 + i*.34, W - .1, .012), P(1.74 + i*.34, W - .1, .012), P(1.74 + i*.34, -W + .1, .012), [0, 1, 0], shade(STEP, Math.max(.12, (1 - i*.1)*(i % 2 ? .82 : 1))));      // treads fading into the dark
      S.quad(P(4.46, -W + .1, .012), P(4.46, W - .1, .012), P(uE, W - .1, .012), P(uE, -W + .1, .012), [0, 1, 0], DARK);
      { const m = 6.2, h = eave((m + .7)/L) - .05; S.quad(P(m, -W + .1, 0), P(m, W - .1, 0), P(m, W - .1, h), P(m, -W + .1, h), [-ex, 0, -ez], DARK); }
      for(const w of [-W + .5, 0, W - .5]) S.quad(P(1.2, w - .025, .95), P(4.8, w - .025, .55), P(4.8, w + .025, .55), P(1.2, w + .025, .95), [0, 1, 0], RIB);      // handrails
      const px = x0 - ex*1.6 + fx*(W + 1), pz = z0 - ez*1.6 + fz*(W + 1); S.box(px, pz, 0, 4.6, ex, ez, .32, .2, DARK); pillars.push([px, pz, fx, fz, st[2]]);
    }
    scene.add(mesh(S, solid, true), mesh(T, clear, false));
    const byName = {}; for(const [x, z, fx, fz, nm] of pillars){
      const m = byName[nm] || (byName[nm] = new THREE.MeshStandardMaterial({roughness:.5, map: canvasTex(64, 512, g => { g.fillStyle = '#17191b'; g.fillRect(0, 0, 64, 512); g.fillStyle = '#7ca8d5'; g.beginPath(); g.arc(32, 44, 22, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '700 30px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('1', 32, 46); g.font = '700 38px "Noto Sans KR", "Malgun Gothic", sans-serif'; [...nm].slice(0, 9).forEach((c, i) => g.fillText(c, 32, 104 + i*43)); })}));
      for(const s of [1, -1]){ const o = new THREE.Mesh(new THREE.PlaneGeometry(.6, 4), m); o.position.set(x + fx*.206*s, 2.56, z + fz*.206*s); o.rotation.y = Math.atan2(fx*s, fz*s); scene.add(o); }
    }
    D.entrances.forEach(([x, z]) => { const v = vergeNear(x, z, 45); if(!v) return; const n = [v[3]*v[4], -v[2]*v[4]]; for(const s of [-1, 1]){ const px = v[0] + v[2]*s*9 - n[0]*1.4, pz = v[1] + v[3]*s*9 - n[1]*1.4; if(!inBuilding(px, pz) && !onCarriage(px, pz) && !nearStop(px, pz)) job(px, pz, G => bikeRow(G, px, pz, v[2], v[3], 12)); } });
  }

  /* ---------- car parks mapped in OpenStreetMap: bays, wheel stops, parked cars ---------- */
  const parked = [];
  {
    const G = new Geo(), LINE = col3(0xe8e8e4), STOPK = col3(0xd9c23a), CARC = [0xf2f2f0, 0xf2f2f0, 0xf2f2f0, 0xf2f2f0, 0xf2f2f0, 0xf2f2f0, 0x1b1d20, 0x1b1d20, 0x1b1d20, 0x1b1d20, 0x8d9296, 0x8d9296, 0x8d9296, 0x6a6f74, 0x6a6f74, 0xc9cccf, 0xc9cccf, 0x24406e, 0x7c1f22, 0x4c5358];
    for(const l of C.lotList){
      const p = l.p, bb = bbox(p); let e = [1, 0], best = 0; for(let i=0;i<p.length;i++){ const A = p[i], B = p[(i+1)%p.length], L = Math.hypot(B[0]-A[0], B[1]-A[1]); if(L > best){ best = L; e = [(B[0]-A[0])/L, (B[1]-A[1])/L]; } }
      const f = [-e[1], e[0]], cx = (bb[0]+bb[2])/2, cz = (bb[1]+bb[3])/2, R = Math.hypot(bb[2]-bb[0], bb[3]-bb[1])/2 + 3, ins = (x, z) => pip(x, z, p) && !(l.ho && l.ho.some(h => pip(x, z, h)));
      let v0 = 1e9, u0 = 1e9; for(const q of p){ v0 = Math.min(v0, (q[0]-cx)*f[0] + (q[1]-cz)*f[1]); u0 = Math.min(u0, (q[0]-cx)*e[0] + (q[1]-cz)*e[1]); }
      // repeating strip: bay row 5 m, aisle 6 m, bay row 5 m
      for(let v=v0 + .6; v<R; v+=16.2) for(const [o, dir] of [[2.5, 1], [13.5, -1]]) for(let u=u0 + 1.6; u<R; u+=2.5){
        const X = (a, b) => [cx + e[0]*(u + a) + f[0]*(v + o + b), cz + e[1]*(u + a) + f[1]*(v + o + b)], c = X(0, 0);
        if(![[-1.25,-2.5],[1.25,-2.5],[1.25,2.5],[-1.25,2.5]].every(([a, b]) => ins(...X(a, b))) || onCarriage(c[0], c[1], 1) || inBuilding(c[0], c[1])) continue;
        for(const a of [-1.25, 1.25]){ const q = X(a, 0); G.box(q[0], q[1], .14, .15, f[0], f[1], 2.5, .05, LINE, 'us'); }
        const w = X(0, -dir*2.0); G.box(w[0], w[1], .14, .26, e[0], e[1], .8, .07, STOPK);
        const h = hash(c[0], c[1]); if(h < .62) parked.push({x: c[0], z: c[1], a: Math.atan2(f[0]*dir, f[1]*dir), col: CARC[Math.floor(hash(c[1], c[0])*20)], len: 4.6, vt: h < .27 ? 0 : h < .52 ? 1 : h < .59 ? 2 : 3});
      }
    }
    if(!G.empty) scene.add(mesh(G, decal, false));
  }

  /* ---------- streaming ---------- */
  const hedgeG = (() => { const g = new THREE.BoxGeometry(.95, .72, 2.3, 2, 2, 4), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, c = [];
    for(let i=0;i<P.count;i++){ const x = P.getX(i), y = P.getY(i), z = P.getZ(i), j = Math.sin(x*9 + z*5.3)*Math.cos(z*4.1 + y*7)*.05; if(Math.abs(z) < 1.1) P.setXYZ(i, x*(1 + j), y + (y > .3 ? j*1.2 : 0), z); const wide = Math.abs(N.getX(i)) > .5 ? 1 : .42; U.setXY(i, .54 + U.getX(i)*.42*wide, .05 + U.getY(i)*.42); const v = .5 + (y + .36)*.62; c.push(v*.62, v*.93, v*.5); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; })();
  const leafG = FOLIAGE.crown([[0, 0, 0, 1], [.5, .1, .2, .6], [-.5, .05, -.2, .6]], .8, 26, .9, 0, .8), leafM = FOLIAGE.material('broad'), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), V1 = new THREE.Vector3(1, 1, 1), K = new THREE.Color();
  const inst = (g, list, f) => { const im = new THREE.InstancedMesh(g, leafM, list.length); list.forEach((q, i) => { f(q); im.setMatrixAt(i, M4); const h = hash(q[0], q[1] + (q[2] || 0)); im.setColorAt(i, K.setRGB(.74 + h*.2, .8 + h*.14, .7 + h*.12)); }); im.castShadow = true; im.receiveShadow = true;
    return im; };
  const finish = c => {
    const W = c.work, g = new THREE.Group(); if(!W.solid.empty) g.add(mesh(W.solid, solid, true)); if(!W.decal.empty) g.add(mesh(W.decal, decal, false));
    const add = im => { im.frustumCulled = false; g.add(im); };
    if(W.hedge.length) add(inst(hedgeG, W.hedge, q => M4.compose(V.set(q[0], 1.04, q[1]), Q.setFromAxisAngle(UP, q[2]), V1)));
    if(W.leaf.length) add(inst(leafG, W.leaf, q => M4.compose(V.set(q[0], q[1], q[2]), Q.setFromAxisAngle(UP, q[0]), new THREE.Vector3(q[3], q[3], q[3]))));
    c.group = g; c.work = null; scene.add(g);
  };
  const drop = c => { scene.remove(c.group); c.group.traverse(o => { if(o.isInstancedMesh) o.dispose(); else if(o.isMesh) o.geometry.dispose(); }); c.group = null; };
  let queue = [], last = new THREE.Vector3(1e9, 0, 0);
  const all = [...cells.values()];
  function update(cam, budget = 5){
    if(last.distanceTo(cam) > 12){ last.copy(cam); queue = [];
      for(const c of all){ const d = Math.hypot(c.x - cam.x, c.z - cam.z, Math.max(0, cam.y - 60)); if(c.group){ if(d > RANGE*1.3) drop(c); } else if(d < RANGE + CELL*.5) queue.push([d, c]); else c.work = null; }
      queue.sort((a, b) => b[0] - a[0]); }
    const t0 = performance.now();
    while(queue.length && performance.now() - t0 < budget){
      const c = queue[queue.length - 1][1]; if(!c.work) c.work = {at: 0, solid: new Geo(), decal: new Geo(), hedge: [], leaf: []};
      while(c.work.at < c.jobs.length && performance.now() - t0 < budget) c.jobs[c.work.at++](c.work);
      if(c.work.at >= c.jobs.length){ finish(c); queue.pop(); }
    }
  }
  return {update, parked, cells: all, get pending(){ return queue.length; }};
}
