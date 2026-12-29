/* Traffic volume and signal control for the Songdo diorama.
   Counts: Incheon city detectors on 16 Songdo carriageways, hourly medians of Jan-Mar 2021 (data.go.kr 15082052).
   Cycle lengths: Incheon Metropolitan Police signal list, morning / day / evening cycle per coordination group (data.go.kr 15095520, end of 2024).
   Not published, therefore computed here: phase order, green split (volume based, with the pedestrian minimum 7 s + 1 s per metre), offsets, and volumes on roads without a detector. */
'use strict';
function installTraffic({D, TR, dEdges, outOf, roadW, isMinor}){
  const P = TR.prof, N = D.nodes, A2 = Math.PI*2;
  const lerp = (a, h) => { h = ((h - .5) % 24 + 24) % 24; const i = Math.floor(h), f = h - i; return a[i]*(1 - f) + a[(i + 1) % 24]*f; };      // hourly totals sit at mid-hour
  // shape of a road nobody counts: the mean of all detectors, normalised to a daily total of 1
  const mean = [0, 1].map(w => { const s = Array(24).fill(0); for(const k in P) P[k][w].forEach((v, i) => s[i] += v); const wd = Object.values(P).reduce((q, p) => q + p[0].reduce((a, b) => a + b, 0), 0); return s.map(v => v/wd); });
  // vehicles per lane and day assumed without a detector; the counted lanes range from 620 to 8,700
  const PERLANE = {motorway:6500, trunk:4500, primary:4000, secondary:2300, tertiary:1500, motorway_link:3500, trunk_link:2500, primary_link:2000, secondary_link:1500, tertiary_link:900, unclassified:500, residential:380, living_street:120, service:80};
  dEdges.forEach(e => { const f = TR.flow[e.r], fwd = D.roads[e.r].a === e.from, id = f ? (fwd ? f[0] : f[2]) : 0; e.prof = id ? P[id] : null; e.counted = !!f && !!(fwd ? f[1] : f[3]); e.gain = TR.gain ? TR.gain[e.i]/100 : 1; e.day = (PERLANE[e.k] || 300)*e.lanes; e.cnt = 0; });
  const flow = (e, h, we) => e.prof ? lerp(e.prof[we ? 1 : 0], h) : e.day*lerp(mean[we ? 1 : 0], h);

  /* ---------- junctions: one controller for all nodes of a junction ---------- */
  const at = new Map(), J = TR.sig.map(([nodes, cyc, grp, how]) => { const j = {nodes: new Set(nodes), cyc, grp, how, app: [], x: 0, z: 0}; nodes.forEach(n => { at.set(n, j); j.x += N[n][0]/nodes.length; j.z += N[n][1]/nodes.length; }); return j; });
  const headIn = e => { const p = e.path.pts, n = p.length; return Math.atan2(p[n-1][1]-p[n-2][1], p[n-1][0]-p[n-2][0]); }, headOut = e => { const p = e.path.pts; return Math.atan2(p[1][1]-p[0][1], p[1][0]-p[0][0]); };
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  for(const e of dEdges){ const j = at.get(e.to); if(j && !j.nodes.has(e.from)) { e.j = j; j.app.push(e); } else if(j) e.inside = true; }
  // every way through the junction from an approach: [edges to drive, turn (-1 left, 0 straight, 1 right)]
  for(const j of J) for(const e of j.app){
    const seen = new Map([[e.to, []]]), q = [e.to], out = [], h = headIn(e);
    while(q.length){ const n = q.shift(), way = seen.get(n); if(way.length > 5) continue;
      for(const o of outOf.get(n) || []){ if(o.r === e.r) continue;
        if(j.nodes.has(o.to)){ if(!seen.has(o.to)){ seen.set(o.to, [...way, o]); q.push(o.to); } }
        else { const a = wrap(headOut(o) - h); if(Math.abs(a) < 2.5) out.push({way: [...way, o], a, mv: a < -.6 ? -1 : a > .6 ? 1 : 0, ex: o}); } } }
    e.ways = out;
  }
  const PLANS = 3, Y = 3, AR = 1.5;
  for(const j of J){
    const main = j.app.slice().sort((a, b) => flow(b, 8, 0) - flow(a, 8, 0))[0]; if(!main) continue;
    j.dir = headIn(main);
    for(const e of j.app){ const a = wrap(headIn(e) - j.dir); e.ax = Math.abs(Math.cos(a)) > .707 ? 0 : 1; e.sg = e.ax ? (Math.sin(a) > 0 ? 1 : -1) : (Math.cos(a) > 0 ? 1 : -1); }
    const arm = (x, s) => j.app.filter(e => e.ax === x && e.sg === s), G = [[arm(0, 1), arm(0, -1)], [arm(1, 1), arm(1, -1)]], full = x => G[x][0].length && G[x][1].length, any = x => G[x][0].length || G[x][1].length;
    const wide = x => Math.max(6, ...j.app.filter(e => e.ax === x).map(e => roadW(D.roads[e.r])*(e.ow ? 2 : 1)));        // width a walker crosses on the legs of axis x
    const ph = [], add = (es, L, T, ped, lead) => { const ok = new Set(); es.forEach(e => { if(L) ok.add(e.i*2 + 1); if(T) ok.add(e.i*2); }); ph.push({ok, es, L, T, ped, lead, min: ped === null ? 8 : 7 + wide(1 - ped)}); };
    const both = x => [...G[x][0], ...G[x][1]];
    if(!any(1)){ add(both(0), 1, 1, null); ph.push({ok: new Set(), es: [], ped: 1, min: 7 + wide(0)}); }                 // crossing between junctions
    else if(full(0) && full(1)){ add(both(0), 1, 0, null); add(both(0), 0, 1, 0); add(both(1), 1, 0, null); add(both(1), 0, 1, 1); }
    else { for(const x of full(1) && !full(0) ? [1, 0] : [0, 1]){
        if(full(x)){ add(both(x), 0, 1, x); const l = both(x).filter(e => e.ways.some(w => w.mv < 0)); if(l.length) add(l, 1, 1, null, 1); } else add(both(x), 1, 1, x); } }
    j.ph = ph;
    // cycle from the police list, greens by the critical volume per lane on top of the minimum
    j.plan = [8.5, 13.5, 18.5].slice(0, PLANS).map((hr, k) => {
      const C = j.cyc[k], room = C - ph.length*(Y + AR), need = ph.map(p => Math.max(...p.es.map(e => { const q = flow(e, hr, 0); return p.L && p.T && !p.lead ? q/e.lanes : p.L ? q*.17 : q*.83/Math.max(1, e.lanes - (e.lanes > 2 ? 1 : 0)); }), 20));
      const lo = ph.map(p => p.min), sl = lo.reduce((a, b) => a + b, 0), sn = need.reduce((a, b) => a + b, 0); let g;
      if(sl >= room) g = lo.map(v => v*room/sl);
      else { // proportional split, lifted to the minimum where it falls short
        const fix = new Set(); g = need.map(v => v/sn*room);
        for(let t=0;t<4;t++){ g.forEach((v, i) => { if(v < lo[i]) fix.add(i); }); const left = room - [...fix].reduce((a, i) => a + lo[i], 0), nn = need.reduce((a, v, i) => fix.has(i) ? a : a + v, 0); g = g.map((v, i) => fix.has(i) ? lo[i] : need[i]/nn*left); } }
      return {C, g};
    });
    j.off = (j.x*Math.cos(j.dir) + j.z*Math.sin(j.dir))/12.5;            // green wave along the busier direction
  }
  const planAt = h => h >= 7 && h < 10 ? 0 : h >= 17 && h < 20 ? 2 : 1;
  function tick(T, h){
    const k = planAt(h);
    for(const j of J){ if(!j.ph) continue; const {C, g} = j.plan[k]; let t = ((T - j.off) % C + C) % C, i = 0; while(i < g.length - 1 && t >= g[i] + Y + AR){ t -= g[i] + Y + AR; i++; } j.i = i; j.t = t; j.g = g[i]; }
  }
  // e: approach, mv: turn
  function light(e, mv){
    const j = e.j; if(!j || !j.ph) return 'G';
    const key = e.i*2 + (mv < 0 ? 1 : 0), p = j.ph[j.i]; if(!p.ok.has(key)) return 'R';
    if(j.t < j.g) return 'G'; if(j.ph[(j.i + 1) % j.ph.length].ok.has(key)) return 'G';
    return j.t < j.g + Y ? 'Y' : 'R';
  }
  // walkers heading along axis x of junction j: G walk, B flashing (finish), R wait
  function walk(j, x){
    if(!j.ph || j.ph[j.i].ped !== x) return 'R'; const p = j.ph[j.i], fl = Math.max(4, p.min - 7); return j.t < j.g - fl ? 'G' : j.t < j.g ? 'B' : 'R';
  }
  const axisOf = (j, a) => Math.abs(Math.cos(a - j.dir)) > .707 ? 0 : 1;
  // vehicles expected on an edge = flow x time spent on it (driving + mean wait at the signal)
  function load(e, h, we){ let t = e.path.len/(e.vmax*.8); if(e.j && e.j.ph && e.stop !== null){ const p = e.j.plan[planAt(h)]; let g = 0; e.j.ph.forEach((q, i) => { if(q.ok.has(e.i*2)) g = Math.max(g, p.g[i]); }); t += .5*(p.C - g)*(p.C - g)/p.C + 4; } return flow(e, h, we)/3600*t; }
  return {flow, J, at, tick, light, walk, axisOf, load, planAt};
}
