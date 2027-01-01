'use strict';
/* Builders for things (vehicles, aircraft, boats, buildings, containers, furniture, plants, food, objects, shapes) and accessories. Same part formats as scratch-build.js. */
const { clamp, TAU, wings, crownTop } = require('./scratch-build');

const wheel = (o, x, y, z, r, w) => { o.e(x, y, z, r, r, w * .55); o.e(x, y, z + Math.sign(z || 1) * w * .3, r * .5, r * .5, w * .55); };

function vehicle(o, bp, M) {
  const { cnt, pr } = M; const kind = M.PRE.kind || 'car', len = pr('len'), hgt = pr('hgt'), wr = 6 * pr('wheel');
  const L = 30 * len; let top = 0;
  if (kind === 'car' || kind === 'jeep' || kind === 'van' || kind === 'bus' || kind === 'truck') {
    const big = kind === 'bus' ? 1.7 : kind === 'van' ? 1.2 : 1, H = (kind === 'bus' ? 17 : kind === 'van' ? 15 : 9) * hgt, W = (kind === 'bus' || kind === 'truck' ? 14 : 13), LL = L * (kind === 'bus' ? 1.5 : 1);
    o.b(0, wr + H / 2, 0, LL * 2, H, W * 2); top = wr + H;
    if (kind === 'car') { o.b(-LL * .1, top + 4, 0, LL * 1.05, 9 * hgt, W * 1.7); o.b(LL * .5, top - 1, 0, LL * .5, 4, W * 1.9); top += 9 * hgt; for (const z of [1, -1]) { o.cut('b', -LL * .1, top - 4, z * W * .87, LL * .9, 5, 1.6); } }
    if (kind === 'jeep') { o.b(-LL * .15, top + 5, 0, LL * 1.1, 10, W * 1.8); for (const z of [1, -1]) o.k([-LL * .65, top, z * W * .8], [-LL * .65, top + 14, z * W * .8], 1.3, 1.3); top += 10; }
    if (kind === 'van' || kind === 'bus') { for (let i = 0; i < (kind === 'bus' ? 6 : 3); i++) for (const z of [1, -1]) o.cut('b', -LL * .75 + i * LL * (kind === 'bus' ? .28 : .35), wr + H * .68, z * W, 6, 4.5, 3); }
    if (kind === 'truck') { o.b(LL * .45, top + 3, 0, LL * .8, 9, W * 1.8); o.b(-LL * .45, top - 2, 0, LL * .95, 3, W * 1.9); o.cut('b', -LL * .45, top + .8, 0, LL * .85, 3, W * 1.5); top += 9; }
    for (const z of [1, -1]) o.e(LL * .98, wr + H * .55, z * W * .55, 1.8, 1.8, 2.2);
    const nW = clamp(cnt('wheels', kind === 'bus' || kind === 'truck' ? 6 : 4), 2, 12), pairs = Math.max(1, Math.ceil(nW / 2));
    for (let i = 0; i < pairs; i++) { const x = pairs === 1 ? 0 : LL * (.62 - (1.24 * i) / (pairs - 1)); for (const z of [1, -1]) wheel(o, x, wr, z * (W + 1), wr, 5); }
    o.A = { head: [LL * .3, top - 2, 0], hr: 8, headTop: [0, top + 1, 0], back: [-LL * .4, top, 0], top, front: LL, rx: LL, rz: W, radius: LL * 1.15, hand: [0, top, W + 6], side: W + 2, backX: -LL, backY: top - 4 };
  } else if (kind === 'tractor') {
    o.b(8, 12 * hgt, 0, 36, 10, 14); o.b(12, 18, 0, 24, 10, 12); o.b(-12, 25, 0, 16, 14, 18); o.c(18, 30, 0, 2, 12); top = 34;
    for (const z of [1, -1]) { wheel(o, -12, 11, z * 14, 11, 7); wheel(o, 22, 6, z * 9, 6, 5); }
    o.A = { head: [-10, 28, 0], hr: 7, headTop: [-12, 33, 0], back: [-12, 33, 0], top: 36, front: 30, rx: 30, rz: 14, radius: 32, hand: [0, 20, 20], side: 14, backX: -26, backY: 20 };
  } else if (kind === 'digger') {
    o.b(0, 5, 0, 44, 8, 30); o.b(-6, 14, 0, 22, 12, 20); o.b(-6, 22, 0, 18, 6, 18); for (const z of [1, -1]) { o.b(0, 5, z * 14, 46, 9, 6); for (const x of [-18, 0, 18]) o.e(x, 5, z * 14, 5, 5, 4); }
    o.chain([[8, 14, 0, 3.6], [22, 26, 0, 3], [36, 18, 0, 2.6]]); o.k([36, 18, 0], [40, 6, 0], 2.4, 2.4); o.b(42, 5, 0, 9, 7, 16); top = 28;
    o.A = { head: [-6, 22, 0], hr: 7, headTop: [-6, 26, 0], back: [-14, 18, 0], top: 30, front: 40, rx: 24, rz: 15, radius: 34, hand: [0, 14, 20], side: 18, backX: -22, backY: 14 };
  } else if (kind === 'train') {
    o.k([-26, 15, 0], [26, 15, 0], 11, 11); o.b(-34, 20, 0, 18, 20, 20); o.c(16, 31, 0, 4, 12); o.e(16, 38, 0, 5.6, 3, 5.6); o.n(30, 6, 0, 10, 8); o.b(0, 5, 0, 76, 3, 18);
    for (const x of [-26, -6, 14]) for (const z of [1, -1]) wheel(o, x, 5, z * 10, 5, 3.4); top = 40;
    o.A = { head: [-34, 26, 0], hr: 6, headTop: [-34, 31, 0], back: [-10, 28, 0], top: 44, front: 36, rx: 36, rz: 11, radius: 40, hand: [10, 12, 13], side: 12, backX: -40, backY: 20 };
  } else if (kind === 'tank') {
    o.b(0, 8, 0, 54, 9, 26); o.e(-2, 17, 0, 16, 7, 12); o.k([4, 18, 0], [38, 20, 0], 2.8, 2.4); o.e(-6, 21, 0, 4, 3, 4);
    for (const z of [1, -1]) { o.b(0, 6, z * 14, 58, 10, 7); for (const x of [-22, -7, 8, 23]) o.e(x, 6, z * 14, 5, 5, 4); }
    o.A = { head: [-2, 20, 0], hr: 8, headTop: [-2, 24, 0], back: [-18, 20, 0], top: 25, front: 40, rx: 30, rz: 16, radius: 36, hand: [0, 14, 22], side: 18, backX: -30, backY: 14 };
  } else { /* bike / motorcycle */
    const R = kind === 'moto' ? 9 : 10, th = kind === 'moto' ? 3.6 : 1.5, a = [R * 2.1, R, 0], b = [-R * 2.1, R, 0];
    for (const c of [a, b]) o.ring(c[0], c[1], 0, R - th * .6, th, 18, 'xy', kind === 'moto' ? 3.6 : 1.8);
    for (const c of [a, b]) o.e(c[0], c[1], 0, 2.6, 2.6, 2.6);
    const seat = [-R * .7, R * 2.1, 0], bar = [R * 1.5, R * 2.3, 0], pedal = [0, R * .55, 0];
    o.k(b, seat, 1.5, 1.5); o.k(seat, bar, 1.6, 1.6); o.k(seat, pedal, 1.5, 1.5); o.k(pedal, b, 1.4, 1.4); o.k(bar, a, 1.5, 1.5); o.k([bar[0], bar[1], -6], [bar[0], bar[1], 6], 1, 1); o.e(seat[0] - 1, seat[1] + 1.5, 0, 4.6, 1.6, 2.4);
    if (kind === 'moto') { o.e(0, R * 1.2, 0, 7, 5, 4); o.e(-R * .6, R * 1.9, 0, 6, 3, 3.4); } top = R * 2.6;
    o.A = { head: [-R * .7, R * 3, 0], hr: 6, headTop: [-R * .7, R * 3.4, 0], back: [-R * 1.6, R * 2, 0], top: R * 2.6, front: R * 3.2, rx: R * 3, rz: 4, radius: R * 3.4, hand: [0, R, 8], side: 5, backX: -R * 3, backY: R * 2, needsBase: true };
  }
  o.A.needsBase = o.A.needsBase || false;
  /* Production details: lamp lenses, front grille, wheel hubs, tread ribs and mirrors. */
  const A=o.A, F=A.front||30, side=A.side||14;
  if(['car','jeep','van','bus','truck','tractor','digger','train','tank'].includes(kind)) {
    const lightY=kind==='train'?24:kind==='tank'?13:kind==='tractor'?18:10;
    for(const z of [-1,1]) {
      o.e(F*.91,lightY,z*side*.64,2.7,2.0,1.45);
      o.e(F*.91,lightY,z*side*.64,1.45,1.25,1.0);
      o.e(F*.55,lightY+4,z*side*.9,1.2,1.0,1.1);
    }
    for(let y=lightY-4;y<=lightY+2;y+=2.8) o.k([F*.93,y,-side*.28],[F*.93,y,side*.28],.55,.55);
    o.k([F*.86,lightY-6,-side*.43],[F*.86,lightY-6,side*.43],1.0,1.0);
    for(const z of [-1,1]) o.k([F*.38,A.top-2,z*side*.85],[F*.45,A.top+3,z*side*1.12],.85,.85);
    if(['car','jeep','van','bus','truck','tractor'].includes(kind)) {
      const pairs=kind==='bus'||kind==='truck'?3:2, wheelY=kind==='tractor'?11:wr;
      const radius=kind==='tractor'?6:kind==='truck'?6.5:kind==='bus'?6:wr;
      for(let i=0;i<pairs;i++) {
        const x=pairs===1?0:(i-(pairs-1)/2)*A.rx*.62;
        for(const z of [-1,1]) {
          o.ring(x,wheelY,z*(side-1),radius*.56,1.0,12,'xy',1.0);
          o.e(x,wheelY,z*(side-.5),radius*.2,radius*.2,1.1);
          for(let spoke=0;spoke<6;spoke++){const an=spoke*Math.PI/3;o.k([x+Math.cos(an)*radius*.2,wheelY+Math.sin(an)*radius*.2,z*(side+.1)],[x+Math.cos(an)*radius*.5,wheelY+Math.sin(an)*radius*.5,z*(side+2.1)],.62,.62);}
        }
      }
    }
  } else if(kind==='bike'||kind==='moto') {
    for(const x of [-A.rx*.7,A.rx*.7]) for(let spoke=0;spoke<8;spoke++){const an=spoke*Math.PI/4;o.k([x+Math.cos(an)*7,10+Math.sin(an)*7,-2],[x-Math.cos(an)*7,10-Math.sin(an)*7,2],.55,.55);}
    o.e(A.front*.48,A.top*.7,0,3.0,2.0,2.0);
  }
}

function craft(o, bp, M) {
  const { cnt, pr } = M; const kind = M.PRE.kind || 'plane', len = pr('len'), span = pr('wing');
  if (kind === 'plane') {
    const y = 15, L = 36 * len; o.k([-L, y + 2, 0], [L * .9, y, 0], 3.4, 6.4); o.e(L * .95, y, 0, 6.4, 6.2, 6.2); o.e(L * .25, y + 4, 0, 9, 4.6, 4.6);
    const sw = 34 * span; for (const z of [1, -1]) { o.w([L * .35, y - 1, z * 4], [-L * .15, y - 1, z * 4], [-L * .5, y - 1, z * sw], 2.2); o.w([L * .35, y - 1, z * 4], [-L * .5, y - 1, z * sw], [-L * .35, y - 1, z * sw * .98], 2.2); o.w([-L * .85, y + 1, z * 2.4], [-L, y + 1, z * 2.4], [-L * 1.03, y + 1, z * 14], 1.8); }
    o.w([-L * .6, y + 2, 0], [-L * 1.05, y + 2, 0], [-L * 1.0, y + 18, 0], 2); o.w([-L * .6, y + 2, 0], [-L * .95, y + 18, 0], [-L * 1.05, y + 2, 0], 2);
    const ne = cnt('engines', 0); if (ne) for (let i = 0; i < Math.min(ne, 4); i++) { const z = (i % 2 ? -1 : 1) * (10 + Math.floor(i / 2) * 9); o.k([L * .2, y - 4, z], [-L * .12, y - 4, z], 2.8, 2.8); o.e(L * .2, y - 4, z, 3, 3, 3); o.k([L * .1, y - 3, z * .9], [L * .1, y - 2, z * .5], 1, 1); }
    if (cnt('props', 0)) for (let i = 0; i < 2; i++) { o.b(L * 1.02 + 2, y, 0, 1.8, 26, 3.6); o.e(L * 1.02, y, 0, 2.2, 2.2, 2.2); }
    for (const z of [1, -1]) { o.k([L * .3, y - 4, z * 7], [L * .3, 3, z * 7], 1.4, 1.2); o.e(L * .3, 3, z * 7, 3.2, 3, 1.6); } o.k([L * .75, y - 4, 0], [L * .75, 3, 0], 1.3, 1.1); o.e(L * .75, 3, 0, 3, 3, 1.6);
    o.A = { head: [L * .25, y + 6, 0], hr: 5, headTop: [L * .25, y + 9, 0], back: [-L * .2, y + 6, 0], top: y + 20, front: L * 1.1, rx: L, rz: sw, radius: L * 1.1, hand: [0, y, sw * .5], side: sw, backX: -L, backY: y, needsBase: true };
  } else if (kind === 'heli' || kind === 'drone') {
    if (kind === 'heli') { o.e(0, 18, 0, 16, 10, 9); o.chain([[-10, 20, 0, 4.4], [-30, 22, 0, 3], [-42, 24, 0, 2]]); o.w([-40, 22, 0], [-46, 36, 0], [-36, 24, 0], 1.8); o.k([0, 27, 0], [0, 33, 0], 1.4, 1.4); o.b(0, 34, 0, 56, 1.4, 4.6); o.b(0, 34, 0, 4.6, 1.4, 56); for (const z of [1, -1]) { o.k([-6, 9, z * 6], [-6, 3, z * 10], 1.2, 1.2); o.k([8, 9, z * 6], [8, 3, z * 10], 1.2, 1.2); o.k([-16, 3, z * 10], [18, 3, z * 10], 1.4, 1.4); } for (const z of [1, -1]) o.e(10, 20, z * 7, 4.4, 3.6, 1.4); o.A = { head: [8, 20, 0], hr: 6, headTop: [8, 28, 0], back: [-10, 26, 0], top: 36, front: 16, rx: 22, rz: 12, radius: 30, hand: [0, 12, 12], side: 10, backX: -40, backY: 20, needsBase: true }; }
    else { o.e(0, 12, 0, 8, 4, 8); for (const sx of [1, -1]) for (const sz of [1, -1]) { o.k([0, 12, 0], [sx * 17, 12, sz * 17], 1.8, 1.6); o.c(sx * 17, 14, sz * 17, 1.7, 3); o.c(sx * 17, 17, sz * 17, 8.4, .9); o.k([sx * 17, 12, sz * 17], [sx * 17, 2, sz * 17], 1, 1); o.e(sx * 17, 1.4, sz * 17, 2.2, 1.4, 2.2); } o.A = { head: [8, 12, 0], hr: 4, headTop: [0, 18, 0], back: [0, 16, 0], top: 18, front: 26, rx: 26, rz: 26, radius: 30, hand: [0, 12, 12], side: 10, backX: -20, backY: 12, needsBase: true }; }
  } else if (kind === 'rocket' || kind === 'ship') {
    if (kind === 'rocket') { const R = 7 * pr('bulk'), H = 44 * pr('hgt'); o.c(0, 8 + H / 2, 0, R, H); o.n(0, 8 + H + 10, 0, R, 22 * pr('hgt')); o.c(0, 5, 0, R * .55, 6); o.n(0, 3, 0, R * .5, 6); const nf = clamp(cnt('fins', 3), 2, 6); for (let i = 0; i < nf; i++) { const a = (i / nf) * TAU, ca = Math.cos(a), sa = Math.sin(a); o.w([ca * R, 8 + 18, sa * R], [ca * (R + 12), 8 + 2, sa * (R + 12)], [ca * R, 8 + 2, sa * R], 2); } o.e(R * .78, 8 + H * .72, 0, 2.8, 2.8, 2.2); for (const i of [0, 1]) o.cut('s', R * .96, 8 + H * .72, 0, 2.5, 2.5, 2.5); o.A = { head: [0, 8 + H + 6, 0], hr: R, headTop: [0, 8 + H + 24, 0], back: [-R, 8 + H * .5, 0], top: 8 + H + 32, front: R, rx: R, rz: R, radius: R + 14, hand: [R + 4, 20, 0], side: R, backX: -R, backY: 25 }; }
    else { o.k([-26, 14, 0], [24, 14, 0], 6, 3.4); o.e(26, 14, 0, 3.4, 3.2, 3.2); o.e(6, 18, 0, 7, 3.6, 3.6); for (const z of [1, -1]) { o.w([8, 13, z * 4], [-14, 13, z * 4], [-24, 13, z * 22], 2.4); o.k([-26, 14, z * 6], [-30, 14, z * 7], 3, 3); } o.w([-16, 15, 0], [-30, 15, 0], [-28, 28, 0], 2); o.k([-6, 9, 0], [-6, 2, 0], 1.6, 1.4); o.e(-6, 1.5, 0, 4, 1.5, 4); o.k([14, 9, 0], [14, 2, 0], 1.6, 1.4); o.e(14, 1.5, 0, 4, 1.5, 4); o.A = { head: [6, 18, 0], hr: 6, headTop: [6, 22, 0], back: [-10, 20, 0], top: 26, front: 28, rx: 28, rz: 22, radius: 30, hand: [0, 14, 14], side: 14, backX: -30, backY: 14, needsBase: true }; }
  } else if (kind === 'ufo') {
    o.e(0, 16, 0, 28, 6, 28); o.e(0, 21, 0, 12, 9, 12); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; o.e(Math.cos(a) * 22, 15, Math.sin(a) * 22, 2, 2, 2); } for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; o.k([Math.cos(a) * 16, 12, Math.sin(a) * 16], [Math.cos(a) * 20, 1.5, Math.sin(a) * 20], 1.6, 1.4); o.e(Math.cos(a) * 20, 1.2, Math.sin(a) * 20, 3, 1.2, 3); }
    o.A = { head: [0, 24, 0], hr: 8, headTop: [0, 30, 0], back: [0, 22, 0], top: 30, front: 28, rx: 28, rz: 28, radius: 30, hand: [28, 15, 0], side: 20, backX: -28, backY: 16 };
  } else { /* balloon / blimp */
    if (/blimp|airship|zeppelin/.test(bp.raw || '')) { o.e(0, 24, 0, 38, 13, 13); for (const z of [1, -1]) o.w([-30, 24, 0], [-42, 24, z * 14], [-34, 24, 0], 1.8); o.w([-30, 24, 0], [-42, 38, 0], [-34, 24, 0], 1.8); o.w([-30, 24, 0], [-42, 10, 0], [-34, 24, 0], 1.8); o.e(0, 10, 0, 10, 3.6, 4.6); o.k([-4, 12, 0], [-2, 4, 0], 1.2, 1.2); o.k([6, 12, 0], [4, 4, 0], 1.2, 1.2); o.e(0, 3, 0, 8, 2.6, 5); o.A = { head: [30, 24, 0], hr: 8, headTop: [0, 38, 0], back: [0, 37, 0], top: 38, front: 40, rx: 40, rz: 14, radius: 30, hand: [0, 10, 12], side: 14, backX: -40, backY: 24, needsBase: true }; }
    else { const R = 17 * pr('bulk'); o.e(0, 40, 0, R, R * 1.25, R); o.lathe(0, 0, [[32, R * .35], [24, R * .22]]); o.b(0, 7, 0, 12, 8, 12); for (const sx of [1, -1]) for (const sz of [1, -1]) o.k([sx * 5, 11, sz * 5], [sx * R * .52, 33, sz * R * .52], .9, .9); o.cut('b', 0, 8.5, 0, 9, 7, 9); o.c(0, 1.5, 0, 9, 3); o.A = { head: [0, 40, 0], hr: R, headTop: [0, 40 + R * 1.25, 0], back: [-R, 40, 0], top: 40 + R * 1.3, front: R, rx: R, rz: R, radius: R, hand: [0, 8, 10], side: 8, backX: -R, backY: 40, needsBase: true }; }
  }
  /* Passenger windows, cockpit glass, engine intakes and panel seams. */
  const A=o.A, L=A.rx||36, W=A.rz||12;
  if(kind==='plane') {
    o.e(L*.56,19,0,7.8,2.4,4.8);
    for(const z of [-1,1]) {
      for(let i=0;i<7;i++) o.e(-L*.45+i*L*.13,16.5,z*4.9,1.0,1.15,.75);
      o.k([-L*.35,12,z*5],[-L*.15,12,z*W*.8],.75,.55);
      o.k([L*.48,14,z*4],[L*.48,12,z*W*.86],.7,.5);
      for(let i=0;i<3;i++) o.k([-L*.28+i*L*.12,13,z*5],[-L*.32+i*L*.12,13,z*W*.9],.65,.5);
    }
    for(let i=0;i<5;i++) o.e(-L*.35+i*L*.15,14,0,1.0,.65,1.0);
  } else if(kind==='heli') {
    for(const z of [-1,1]) { o.e(8,25,z*8,5,6,2);o.k([8,25,z*10],[8,25,z*13],.7,.7); }
    o.ring(-4,39,0,20,.9,8,'xz',.9);
    for(let i=0;i<4;i++){const an=i*Math.PI/2;o.k([-4,39,0],[-4+Math.cos(an)*20,39+Math.sin(an)*20,0],1.1,.75);}
  } else if(kind==='rocket') {
    for(let y=8;y<40;y+=8) o.ring(0,y,0,8,.85,12,'xz',.85);
    for(const z of [-1,1]) o.e(3,32,z*5,1.2,1.4,1.0);
  } else if(kind==='ship'||kind==='ufo') {
    for(const z of [-1,1]) for(let i=0;i<5;i++) o.e(-L*.4+i*L*.18, A.top*.7,z*W*.72,1.3,1.4,1.0);
    o.ring(0,A.top*.55,0,W*.88,1.0,20,'xz',1.0);
  }

}

function vessel(o, bp, M) {
  const { cnt, pr } = M; const kind = M.PRE.kind || 'boat', len = pr('len'), L = 34 * len;
  if (kind === 'sub') { o.k([-L, 16, 0], [L, 16, 0], 10, 10); o.e(L, 16, 0, 10, 10, 10); o.e(-L, 16, 0, 10, 10, 10); o.c(4, 31, 0, 5.4, 12); o.k([4, 36, 0], [4, 42, 0], 1.1, 1.1); o.k([4, 42, 0], [9, 42, 0], 1.1, 1.1); o.w([-L, 16, 0], [-L - 8, 28, 0], [-L + 4, 16, 0], 1.8); for (const z of [1, -1]) { o.w([-L + 2, 16, 0], [-L - 6, 16, z * 12], [-L + 8, 16, 0], 1.8); o.e(L * .5, 16, z * 9.8, 2, 2, 1.4); } for (const x of [-12, 12]) { o.k([x, 8, 0], [x, 1, 0], 2, 2); } o.b(0, 1.2, 0, 56, 2.4, 10); o.A = { head: [4, 36, 0], hr: 5, headTop: [4, 42, 0], back: [-10, 26, 0], top: 44, front: L + 10, rx: L, rz: 10, radius: L + 8, hand: [0, 16, 12], side: 11, backX: -L, backY: 16 }; return; }
  const big = kind === 'ship' ? 1.5 : 1, W = 12 * big;
  o.e(0, 12, 0, L * big, 9 * big, W); o.b(0, 1.6, 0, L * 1.6 * big, 3.2, W * 1.3); o.b(0, 14, 0, L * 1.75 * big, 2, W * 1.65); o.n(L * big * .95, 13, 0, W * .6, 10);
  o.b(-L * .25 * big, 20, 0, L * .5 * big, 8 * big, W * 1.2); o.b(-L * .35 * big, 27 * big, 0, L * .3 * big, 7, W); for (const z of [1, -1]) { o.cut('b', -L * .25 * big, 21, z * W * .62, L * .35 * big, 3.2, 1.6); }
  const nf = clamp(cnt('funnels', kind === 'ship' ? 2 : 0), 0, 4); for (let i = 0; i < nf; i++) o.c(-L * .42 * big + i * 12, 36 * big, 0, 3.6, 12);
  const nm = clamp(cnt('masts', kind === 'ship' ? 2 : 1), 0, 4); if (nf === 0 || /sail/.test(bp.raw || '')) for (let i = 0; i < Math.max(1, nm); i++) { const x = L * big * (.35 - i * .5) * (nm > 1 ? 1 : .2); o.k([x, 14, 0], [x, 54 * big, 0], 1.3, .9); const sx = x - 1; o.w([sx, 50 * big, 1], [sx - 20, 20, 1], [sx + 12, 20, 1], 1.4); o.w([sx, 50 * big, -1], [sx - 20, 20, -1], [sx + 12, 20, -1], 1.4); }
  o.A = { head: [-L * .25, 30, 0], hr: 6, headTop: [-L * .3, 36 * big, 0], back: [-L * .6, 16, 0], top: 40 * big, front: L * big, rx: L * big, rz: W, radius: L * big * 1.1, hand: [0, 16, W + 6], side: W + 2, backX: -L * big, backY: 14 };
}

/* a pitched roof made of narrowing slabs, blended into a smooth gable */
function gable(o, x, y, z, w, h, d, steps = 7) { for (let i = 0; i < steps; i++) { const t = i / steps; o.b(x, y + (h * (i + .5)) / steps, z, w, h / steps + .6, d * (1 - t) + 1.2); } }
function building(o, bp, M) {
  const { cnt, pr } = M; const kind = M.PRE.kind || 'house', fl = clamp(cnt('floors', 1), 1, 8), win = (x, y, z, face) => { if (face === 'z') o.cut('b', x, y, z, 5, 6, 2.6); else o.cut('b', x, y, z, 2.6, 6, 5); };
  const sc = pr('hgt'); const nTow = clamp(cnt('towers', kind === 'castle' ? 4 : 1), 0, 8);
  if (kind === 'house' || kind === 'shop' || kind === 'barn') {
    const W = (kind === 'barn' ? 44 : 36) * pr('len'), D = (kind === 'barn' ? 34 : 28) * pr('bulk'), H = (kind === 'barn' ? 26 : 16) * fl * sc * (kind === 'barn' ? .6 : 1);
    o.b(0, H / 2, 0, W, H, D); gable(o, 0, H, 0, W + 6, (kind === 'barn' ? 22 : 16) * sc, D + 6);
    if (cnt('chimney', kind === 'house' ? 1 : 0)) o.b(W * .25, H + 16 * sc, D * .18, 6, 14, 6);
    o.cut('b', 0, 7, D / 2, 8, 14, 2.6); for (let f = 0; f < fl; f++) for (const x of (kind === 'barn' ? [] : [-W * .28, W * .28])) { win(x, 8 + f * 16 * sc + (f ? 2 : 4), D / 2, 'z'); win(x, 8 + f * 16 * sc + (f ? 2 : 4), -D / 2, 'z'); }
    if (kind === 'shop') o.b(0, 16.5, D / 2 + 3.5, W * .9, 2.2, 8);
    o.A = { head: [0, H, 0], hr: 8, headTop: [0, H + (kind === 'barn' ? 22 : 16) * sc + 2, 0], back: [0, H + 6, 0], top: H + 18 * sc, front: W / 2, rx: W / 2, rz: D / 2, radius: Math.max(W, D) * .72, hand: [W / 2 + 4, 8, 0], side: D / 2 + 2, backX: -W / 2, backY: H };
  } else if (kind === 'castle') {
    const W = 46 * pr('len'), D = 36, H = 26 * sc; o.b(0, H / 2, 0, W, H, D);
    for (let i = 0; i < Math.max(2, nTow); i++) { const a = (i / Math.max(2, nTow)) * TAU + Math.PI / 4, tx = Math.cos(a) * (W / 2 + 1) * (nTow <= 4 ? 1 : .95), tz = Math.sin(a) * (D / 2 + 1) * (nTow <= 4 ? 1 : .95); o.c(tx, 19 * sc + 4, tz, 7.2, 38 * sc + 1.5); o.c(tx, 38 * sc + 3.6, tz, 8.4, 4); o.n(tx, 38 * sc + 11.5, tz, 9.4, 18); }
    for (let i = 0; i < 9; i++) { o.b(-W / 2 + 4 + i * ((W - 8) / 8), H + 2, D / 2 - 1.6, 3.6, 4, 3); o.b(-W / 2 + 4 + i * ((W - 8) / 8), H + 2, -D / 2 + 1.6, 3.6, 4, 3); }
    // The four corner towers already define this as a castle. Do not add
    // a second, oversized central spire that reads as an unrelated missile.
    o.cut('b', 0, 8, D / 2, 11, 16, 3); for (const x of [-14, 14]) win(x, 18, D / 2, 'z');
    o.A = { head: [0, H + 8, 0], hr: 9, headTop: [0, H + 30, 0], back: [0, H, 0], top: H + 32, front: W / 2, rx: W / 2, rz: D / 2, radius: W * .75, hand: [W / 2 + 4, 8, 0], side: D / 2 + 2, backX: -W / 2, backY: H };
  } else if (kind === 'tower' || kind === 'lighthouse' || kind === 'windmill') {
    const H = (kind === 'lighthouse' ? 56 : kind === 'windmill' ? 38 : 48 * fl * .8) * sc, r0 = kind === 'tower' ? 11 * pr('bulk') : 12 * pr('bulk'), r1 = kind === 'lighthouse' ? 6.5 : kind === 'windmill' ? 7 : 9;
    o.c(0, 2, 0, r0 + 3, 4); o.lathe(0, 0, [[3, r0], [H, r1]], 3);
    if (kind === 'tower') { o.c(0, H + 3, 0, r1 + 3, 5); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; o.b(Math.cos(a) * (r1 + 2.2), H + 7, Math.sin(a) * (r1 + 2.2), 3.2, 4.6, 3.2); } o.n(0, H + 16, 0, r1 + 2, 18); }
    if (kind === 'lighthouse') { o.c(0, H + 3, 0, r1 + 4.4, 3.4); o.c(0, H + 9, 0, 4.8, 9); o.e(0, H + 9, 0, 5.4, 4.8, 5.4); o.n(0, H + 20, 0, 7.4, 11); for (const y of [H * .3, H * .62]) o.cut('b', r1 + 3, y, 0, 3, 5, 3.4); }
    if (kind === 'windmill') { o.n(0, H + 8, 0, r1 + 3, 16); const hx = r1 + 3.5, hy = H + 4; o.k([0, hy, 0], [hx, hy, 0], 2.2, 2.2); o.e(hx, hy, 0, 3, 3, 3); o.b(hx + 1, hy, 0, 1.6, 2 * 24, 4.2); o.b(hx + 1, hy, 0, 1.6, 4.2, 2 * 24); o.cut('b', r0 - 1, 7, 0, 3, 10, 6); }
    if (kind === 'tower') for (let i = 1; i < 4; i++) o.cut('b', r0 - (r0 - r1) * (i * .25) + .6, H * (i * .22) + 4, 0, 3, 7, 3.6);
    o.A = { head: [0, H, 0], hr: r1, headTop: [0, H + 20, 0], back: [-r0, H * .6, 0], top: H + 22, front: r0, rx: r0, rz: r0, radius: r0 + 8, hand: [r0 + 4, 8, 0], side: r0, backX: -r0, backY: H * .6 };
  } else if (kind === 'pyramid') { const steps = 9; for (let i = 0; i < steps; i++) { const t = i / steps, w = 56 * (1 - t) + 4; o.b(0, i * 5 + 2.5, 0, w, 5.8, w); } o.cut('b', 28, 5, 0, 5, 7, 5); o.A = { head: [0, 46, 0], hr: 6, headTop: [0, 47, 0], back: [0, 40, 0], top: 47, front: 28, rx: 28, rz: 28, radius: 36, hand: [30, 6, 0], side: 28, backX: -28, backY: 6 }; }
  else if (kind === 'church') { o.b(0, 11, 0, 44, 22, 24); gable(o, 0, 22, 0, 48, 12, 28); o.b(-24, 26, 0, 14, 52, 14); o.n(-24, 62, 0, 10.4, 26); o.cut('b', 0, 7, 12, 8, 14, 2.6); o.cut('s', -24, 40, 7.2, 3, 5, 2); o.k([-24, 70, 0], [-24, 80, 0], .8, .8); o.k([-24, 77, 0], [-24, 77, 0], .8, .8); o.b(-24, 77, 0, 6, 1.4, 1.4); o.A = { head: [-24, 60, 0], hr: 6, headTop: [-24, 80, 0], back: [0, 34, 0], top: 82, front: 22, rx: 30, rz: 12, radius: 36, hand: [22, 8, 12], side: 14, backX: -30, backY: 22 }; }
  else if (kind === 'igloo') { o.lathe(0, 0, [[0, 26], [8, 24.8], [16, 21], [22, 15], [26, 8], [28, 2]], 2.4); o.b(26, 5, 0, 14, 10, 12); o.cut('b', 31, 4.5, 0, 12, 8, 7); o.A = { head: [0, 28, 0], hr: 6, headTop: [0, 30, 0], back: [-10, 22, 0], top: 30, front: 32, rx: 26, rz: 26, radius: 34, hand: [34, 6, 0], side: 26, backX: -26, backY: 14 }; }
  else { o.n(0, 17, 0, 24 * pr('bulk'), 34 * sc); o.cut('b', 22, 8, 0, 9, 14, 8); o.b(0, 1.2, 0, 52, 2.4, 52); o.A = { head: [0, 28, 0], hr: 6, headTop: [0, 36, 0], back: [-8, 20, 0], top: 36, front: 22, rx: 24, rz: 24, radius: 30, hand: [26, 6, 0], side: 24, backX: -24, backY: 12 }; }
  /* Trim around openings, masonry courses, roof seams and corner details. */
  const A=o.A, W=A.rx||24, D=A.rz||12, H=A.top||36;
  for(const z of [-1,1]) {
    const face=z*(D+1.1);
    for(const x of [-W*.34,W*.34]) {
      for(let level=0;level<Math.min(3,Math.max(1,Math.floor(H/22)));level++) {
        const y=12+level*18;
        o.k([x-3,y-4,face],[x+3,y-4,face],.65,.65);
        o.k([x+3,y-4,face],[x+3,y+4,face],.65,.65);
        o.k([x+3,y+4,face],[x-3,y+4,face],.65,.65);
        o.k([x-3,y+4,face],[x-3,y-4,face],.65,.65);
        o.k([x,y-4,face],[x,y+4,face],.45,.45);
      }
    }
    if(kind==='house'||kind==='shop'||kind==='barn'||kind==='church'||kind==='castle') {
      o.k([-4,1.5,face],[4,1.5,face],1.0,1.0);
      o.k([-4,1.5,face],[ -4,14,face],.9,.9);
      o.k([4,1.5,face],[4,14,face],.9,.9);
      o.k([-4,14,face],[4,14,face],.9,.9);
    }
  }
  if(kind==='house'||kind==='shop'||kind==='barn'||kind==='castle'||kind==='church') {
    o.k([-W*.68,H-4,0],[W*.68,H-4,0],1.05,1.05);
    for(let i=0;i<5;i++) o.k([-W*.48+i*W*.24,H-7,-D*.35],[-W*.48+i*W*.24,H-2,-D*.35],.7,.7);
    if(kind==='castle') {
      for(const x of [-W*.8,-W*.4,0,W*.4,W*.8]) o.b(x,H+2,0,4,5,4);
      for(const x of [-W*.72,W*.72]) o.k([x,8,D*.8],[x,25,D*.8],1.25,.8);
    }
  }

}

function container(o, bp, M) {
  const { cnt, pr } = M; const kind = M.PRE.kind || 'vase', hl = bp.flags.hollow !== false, wall = 2.3, hh = pr('hgt'), bb = pr('bulk');
  const smooth = (pts) => pts.map(([y, r]) => [y * hh, r * bb]);
  const cutTop = (prof, depth, rin) => { const top = prof[prof.length - 1][0]; o.cut('c', 0, top - depth / 2 + .5, 0, rin, depth + 1); };
  let prof, handle = cnt('handle', 0), top;
  if (Array.isArray(M.T.profile)) { prof = smooth(M.T.profile); o.lathe(0, 0, prof); top = prof[prof.length - 1][0]; if (bp.flags.hollow) o.cut('c', 0, top - 20, 0, Math.max(1, prof[prof.length - 1][1] - wall), 42); const Rp = Math.max(...prof.map((q) => q[1])); o.A = { head: [0, top, 0], hr: Rp * .5, headTop: [0, top + 1, 0], back: [-Rp, top * .6, 0], top, front: Rp, rx: Rp, rz: Rp, radius: Rp + 4, hand: [Rp + 3, top * .4, 0], side: Rp, backX: -Rp, backY: top * .5, ground: 0 }; return; }
  if (kind === 'vase') { prof = smooth([[0, 10], [2, 13], [10, 18], [22, 22], [34, 19], [44, 11], [50, 8.4], [56, 9.4], [59, 11.5]]); o.lathe(0, 0, prof); if (hl) cutTop(prof, 46, 6.2); }
  else if (kind === 'mug') { prof = smooth([[0, 14], [2, 15.2], [30, 15.2], [32, 14.2]]); o.lathe(0, 0, prof); if (hl) cutTop(prof, 29, 12.6); if (cnt('handle', 1)) { o.chain([[14.6, 25, 0, 2.5], [23, 25, 0, 2.5], [25, 16, 0, 2.5], [14.6, 8, 0, 2.5]]); } }
  else if (kind === 'bowl') { prof = smooth([[0, 9], [1.5, 12], [6, 19], [12, 25], [16, 27]]); o.lathe(0, 0, prof); if (hl) { o.cut('c', 0, 12, 0, 22.5, 20); o.cut('c', 0, 8, 0, 16, 14); } }
  else if (kind === 'bottle') { prof = smooth([[0, 11], [2, 12.4], [24, 12.4], [32, 10], [38, 5.4], [52, 4.6], [54, 5.8], [56, 5.2]]); o.lathe(0, 0, prof); if (hl) cutTop(prof, 20, 2.6); }
  else if (kind === 'pot' || kind === 'bucket') { const bk = kind === 'bucket'; prof = smooth(bk ? [[0, 15], [26, 19], [28, 19.8]] : [[0, 12], [2, 13.5], [24, 19], [26, 20.4], [28, 19.6]]); o.lathe(0, 0, prof); if (hl) { o.cut('c', 0, 16.5, 0, bk ? 17 : 17.2, 22); } if (bk || handle) { const R = 18.8; const pts = []; for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; pts.push([Math.cos(a) * R, 27 + Math.sin(a) * 11, 0, 1.3]); } o.chain(pts); } }
  else if (kind === 'teapot') { o.e(0, 13, 0, 16, 12.5, 16); o.c(0, 2, 0, 10, 4); o.c(0, 24, 0, 7, 4); o.e(0, 26, 0, 7, 3, 7); o.e(0, 29, 0, 2.2, 2.2, 2.2); o.chain([[14, 9, 0, 3.4], [22, 14, 0, 2.6], [29, 24, 0, 1.8]]); o.chain([[-14, 20, 0, 2.2], [-24, 20, 0, 2.2], [-25, 10, 0, 2.2], [-14, 6, 0, 2.2]]); if (hl) o.cut('c', 31, 23.5, 0, 1.1, 2); top = 30; }
  else if (kind === 'lamp') { o.c(0, 2, 0, 12, 4); o.lathe(0, 0, [[3, 2.6], [30, 2.6]]); o.e(0, 12, 0, 7, 9, 7); prof = [[30, 8], [46, 17]]; o.lathe(0, 0, prof); o.cut('c', 0, 36, 0, 14.6, 22); }
  else { /* trophy */ o.c(0, 2.5, 0, 14, 5); o.c(0, 8, 0, 10, 6); o.lathe(0, 0, [[10, 3.4], [22, 3.4]]); prof = [[22, 5], [26, 9], [36, 16], [46, 19]]; o.lathe(0, 0, prof); o.cut('c', 0, 40, 0, 16.4, 14); for (const z of [1, -1]) o.chain([[0, 40, z * 17, 2], [0, 40, z * 25, 2], [0, 31, z * 23, 2], [0, 26, z * 12, 2]]); }
  top = top || (prof ? prof[prof.length - 1][0] : 40);
  if (cnt('lid', 0) && prof) { o.e(0, top + 3, 0, prof[prof.length - 1][1] * 1.02, 4.6, prof[prof.length - 1][1] * 1.02); o.e(0, top + 8, 0, 2.6, 2.6, 2.6); top += 10; }
  const R = prof ? Math.max(...prof.map((p) => p[1])) : 16; o.A = { head: [0, top, 0], hr: R * .5, headTop: [0, top + 1, 0], back: [-R, top * .6, 0], top, front: R, rx: R, rz: R, radius: R + 4, hand: [R + 3, top * .4, 0], side: R, backX: -R, backY: top * .5, ground: 0 };
}

function furniture(o, bp, M) {
  const { cnt, pr } = M; const kind = M.PRE.kind || 'chair', sc = pr('hgt'), W = 18 * pr('len');
  if (kind === 'chair') { const sh = 18 * sc; o.b(0, sh, 0, W * 2, 3, W * 2); o.b(-W + 1.5, sh + 14 * sc, 0, 3, 28 * sc, W * 2); for (const sx of [1, -1]) for (const sz of [1, -1]) o.b(sx * (W - 2), sh / 2 - 1, sz * (W - 2), 3.2, sh, 3.2); for (let i = 0; i < 3; i++) o.b(-W + 1.5, sh + 22 * sc + i * 0, (i - 1) * 9, 2, 2, 2); o.A = { head: [0, sh + 20, 0], hr: 6, headTop: [0, sh + 30 * sc, 0], back: [-W, sh + 14, 0], top: sh + 30 * sc, front: W, rx: W, rz: W, radius: W * 1.4, hand: [0, sh + 3, W + 3], side: W + 2, backX: -W, backY: sh + 10 }; }
  else if (kind === 'table') { const th = 22 * sc, L = 30 * pr('len'), n = cnt('legs', 4); o.b(0, th, 0, L * 2, 3.4, L * 1.4); if (n === 1) { o.c(0, th / 2, 0, 3.6, th); o.c(0, 1.5, 0, 12, 3); } else for (let i = 0; i < n; i++) { const a = n === 4 ? i * (TAU / 4) + Math.PI / 4 : (i / n) * TAU; o.b(Math.cos(a) * (L - 3) * (n === 4 ? .98 : .8), th / 2 - 1, Math.sin(a) * (L * .7 - 3) * (n === 4 ? .98 : .8), 3.4, th, 3.4); } o.A = { head: [0, th + 2, 0], hr: 6, headTop: [0, th + 3.4, 0], back: [0, th + 2, 0], top: th + 3.4, front: L, rx: L, rz: L * .7, radius: L * 1.1, hand: [0, th + 2, 0], side: L * .7, backX: -L, backY: th }; }
  else if (kind === 'bed') { o.b(0, 7, 0, 56, 7, 34); o.b(0, 12.4, 0, 52, 6, 30); o.e(-20, 17, 0, 8, 3.2, 11); o.b(-28, 14, 0, 3, 24, 34); o.b(28, 10, 0, 3, 14, 34); for (const sx of [1, -1]) for (const sz of [1, -1]) o.b(sx * 26, 2, sz * 15, 4, 4, 4); o.A = { head: [-20, 20, 0], hr: 6, headTop: [-20, 21, 0], back: [-28, 20, 0], top: 26, front: 28, rx: 28, rz: 17, radius: 34, hand: [0, 16, 18], side: 18, backX: -28, backY: 14 }; }
  else if (kind === 'sofa') { o.b(0, 8, 0, 56, 9, 24); o.b(-9, 18, 0, 38, 12, 8); o.b(-12, 18, 0, 3, 20, 54); for (const z of [1, -1]) o.b(0, 14, z * 25, 36, 14, 6); for (const z of [1, -1]) o.e(8, 18, z * 10, 11, 3.6, 8); o.A = { head: [0, 24, 0], hr: 6, headTop: [0, 28, 0], back: [-12, 24, 0], top: 28, front: 28, rx: 28, rz: 28, radius: 34, hand: [0, 14, 30], side: 28, backX: -28, backY: 14 }; }
  else if (kind === 'shelf') { const f = clamp(cnt('floors', 4), 2, 8), H = f * 14 * sc; for (const z of [1, -1]) o.b(0, H / 2, z * 16, 3, H, 3); o.b(-.5, H / 2, 0, 3, H + 3, 36); for (let i = 0; i <= f; i++) o.b(7, 1.5 + i * (H - 3) / f, 0, 30, 3, 36); o.A = { head: [0, H, 0], hr: 6, headTop: [0, H + 3, 0], back: [-2, H, 0], top: H + 3, front: 22, rx: 18, rz: 18, radius: 28, hand: [10, H * .5, 20], side: 20, backX: -3, backY: H * .5 }; }
  else { const sh = 20 * sc; o.c(0, sh, 0, 12, 3.4); for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; o.k([Math.cos(a) * 6, sh - 1, Math.sin(a) * 6], [Math.cos(a) * 13, 1.2, Math.sin(a) * 13], 1.8, 1.4); } o.A = { head: [0, sh, 0], hr: 6, headTop: [0, sh + 2, 0], back: [0, sh, 0], top: sh + 3, front: 12, rx: 12, rz: 12, radius: 16, hand: [12, sh, 0], side: 12, backX: -12, backY: sh }; }
  /* Wood grain, seams, padded panels and reinforced joints for furniture. */
  const A=o.A, WW=A.rx||18, D=A.rz||16, top=A.top||30;
  if(kind==='table'||kind==='desk') {
    for(let i=-2;i<=2;i++) o.k([-WW*.72,top-3,i*D*.23],[WW*.72,top-3,i*D*.23],.55,.55);
    for(const x of [-WW*.85,WW*.85]) for(const z of [-D*.7,D*.7]) o.e(x,top*.48,z,2.0,2.4,2.0);
  } else if(kind==='chair'||kind==='sofa'||kind==='bed') {
    for(const z of [-1,1]) {
      o.k([-WW*.72,top*.66,z*D*.72],[WW*.72,top*.66,z*D*.72],.7,.7);
      o.e(0,top*.66,z*D*.7,1.3,1.5,1.0);
    }
    if(kind==='sofa'||kind==='bed') for(let x=-1;x<=1;x++) o.e(x*WW*.36,top*.78,0,1.0,1.3,1.0);
  } else if(kind==='shelf') {
    for(let level=1;level<=4;level++) o.k([-WW*.7,level*top/5,-D],[WW*.7,level*top/5,-D],.7,.7);
  }

}

function plant(o, bp, M) {
  const { cnt, pr } = M; const kind = M.PRE.kind || 'tree', H = 40 * pr('hgt');
  if (kind === 'tree') { o.k([0, 0, 0], [0, H * .6, 0], 5.6, 3.4); o.c(0, 1.5, 0, 9, 3); const br = clamp(cnt('branches', 3), 0, 8); for (let i = 0; i < br; i++) { const a = (i / br) * TAU + .6; o.k([0, H * .42, 0], [Math.cos(a) * 12, H * .75, Math.sin(a) * 12], 2.2, 1.4); } const R = 16 * pr('bulk'); o.e(0, H * .82, 0, R, R * .85, R); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; o.e(Math.cos(a) * R * .8, H * .72 + (i % 2) * 3, Math.sin(a) * R * .8, R * .6, R * .55, R * .6); } o.A = { head: [0, H * .82, 0], hr: R, headTop: [0, H * .82 + R, 0], back: [-R, H * .6, 0], top: H * .82 + R, front: R, rx: R, rz: R, radius: R + 6, hand: [R, H * .3, 0], side: R, backX: -R, backY: H * .6 }; }
  else if (kind === 'pine') { const L = clamp(cnt('layers', 4), 2, 8); o.c(0, 5, 0, 3.6, 10); for (let i = 0; i < L; i++) { const t = i / L; o.n(0, 10 + i * (H / L) * .72 + (H / L) * .55, 0, 17 * (1 - t * .78) * pr('bulk'), (H / L) * 1.45); } o.e(0, 10 + H * .98, 0, 1.6, 1.6, 1.6); o.A = { head: [0, H, 0], hr: 6, headTop: [0, H + 12, 0], back: [-8, H * .4, 0], top: H + 12, front: 12, rx: 17, rz: 17, radius: 20, hand: [14, H * .3, 0], side: 14, backX: -14, backY: H * .4 }; }
  else if (kind === 'palm') { const pts = [[0, 0, 0, 4.6], [3, H * .3, 0, 3.8], [6, H * .65, 0, 3.2], [5, H, 0, 2.8]]; o.chain(pts); const T = pts[3]; for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; o.k([T[0], T[1], 0], [T[0] + Math.cos(a) * 18, T[1] - 7, Math.sin(a) * 18], 2.2, .5); o.k([T[0] + Math.cos(a) * 18, T[1] - 7, Math.sin(a) * 18], [T[0] + Math.cos(a) * 24, T[1] - 18, Math.sin(a) * 24], .8, .3); } o.e(T[0], T[1] - 2, 0, 3.6, 3.6, 3.6); o.c(0, 1.5, 0, 9, 3); o.A = { head: [T[0], T[1], 0], hr: 8, headTop: [T[0], T[1] + 4, 0], back: [-6, H * .5, 0], top: T[1] + 4, front: 20, rx: 22, rz: 22, radius: 26, hand: [10, H * .3, 0], side: 10, backX: -10, backY: H * .5 }; }
  else if (kind === 'flower') { const nP = clamp(cnt('petals', 8), 4, 16), Hs = 32 * pr('hgt'); o.k([0, 0, 0], [0, Hs, 0], 2.2, 1.7); o.c(0, 1.5, 0, 9, 3); o.e(0, Hs + 1, 0, 6, 3.6, 6); for (let i = 0; i < nP; i++) { const a = (i / nP) * TAU; o.e(Math.cos(a) * 9.5, Hs + .6, Math.sin(a) * 9.5, 6.6, 2.4, 3.6 * (8 / nP * .8 + .5)); } o.e(5, Hs * .4, 0, 7, 1.6, 3.6); o.A = { head: [0, Hs, 0], hr: 12, headTop: [0, Hs + 4, 0], back: [0, Hs * .5, 0], top: Hs + 4, front: 15, rx: 15, rz: 15, radius: 17, hand: [14, Hs * .3, 0], side: 14, backX: -14, backY: Hs * .5 }; }
  else if (kind === 'mushroom') { const sr = 6.4 * pr('bulk'); o.lathe(0, 0, [[0, sr * 1.25], [8, sr * 1.05], [18 * pr('hgt'), sr]]); const cy = 18 * pr('hgt'); o.e(0, cy + 6, 0, 20 * pr('bulk'), 11, 20 * pr('bulk')); o.c(0, cy + 1, 0, 12, 3); for (let i = 0; i < 5; i++) { const a = i * 1.4; o.e(Math.cos(a) * 12, cy + 14.4, Math.sin(a) * 12, 2.6, 1.4, 2.6); } o.A = { head: [0, cy + 6, 0], hr: 12, headTop: [0, cy + 17, 0], back: [-10, cy, 0], top: cy + 17, front: 14, rx: 20, rz: 20, radius: 22, hand: [8, 8, 8], side: 12, backX: -12, backY: cy }; }
  else { const H2 = 46 * pr('hgt'); o.c(0, H2 / 2, 0, 7.6, H2); o.e(0, H2, 0, 7.6, 5.4, 7.6); const nA = clamp(cnt('arms', 2), 0, 4); for (let i = 0; i < nA; i++) { const z = i % 2 ? -1 : 1, y = H2 * (.42 + .12 * (i >> 1)); o.chain([[0, y, z * 6, 3.4], [0, y, z * 14, 3.2], [0, y + 12, z * 15, 3]]); o.e(0, y + 13, z * 15, 3.2, 2.8, 3.2); } o.c(0, 3, 0, 12, 6); o.A = { head: [0, H2, 0], hr: 8, headTop: [0, H2 + 4, 0], back: [-7, H2 * .5, 0], top: H2 + 4, front: 8, rx: 8, rz: 16, radius: 18, hand: [8, H2 * .4, 18], side: 16, backX: -8, backY: H2 * .5 }; }
  /* More natural plant surfaces: bark grooves, leaf veins, petal ridges and mushroom gills. */
  const A=o.A, R=A.rz||12, top=A.top||40;
  if(kind==='tree') {
    for(const z of [-1,1]) for(let i=0;i<3;i++) o.k([-2+i*2,3,z*4],[-1+i*2,18+i*3,z*3.5],.65,.45);
    for(let i=0;i<7;i++){const an=i*TAU/7; o.k([0,H*.82,0],[Math.cos(an)*R*.88,H*.82+R*.2,Math.sin(an)*R*.88],.75,.5);}
  } else if(kind==='pine') {
    for(let layer=0;layer<5;layer++) { const y=14+layer*H*.15, rr=17*(1-layer*.13)*pr('bulk'); o.ring(0,y,0,rr*.75,.7,12,'xz',.7); }
  } else if(kind==='palm') {
    for(let i=0;i<10;i++){const an=i*TAU/10;o.k([0,top-8,0],[Math.cos(an)*R*1.5,top-2,Math.sin(an)*R*1.5],1.0,.55);}
  } else if(kind==='flower') {
    for(let i=0;i<8;i++){const an=i*TAU/8;const x=Math.cos(an)*11,z=Math.sin(an)*11;o.k([x*.45,22,z*.45],[x,23.2,z],.7,.35);}
    o.e(0,23,0,3.1,2.1,3.1);
  } else if(kind==='mushroom') {
    for(let i=0;i<12;i++){const an=i*TAU/12;o.k([Math.cos(an)*4,top-11,Math.sin(an)*4],[Math.cos(an)*15,top-4,Math.sin(an)*15],.65,.4);}
  } else if(kind==='cactus') {
    for(let y=12;y<top-4;y+=8) for(const z of [-1,1]) o.n(7,y,z*3,1.1,4);
  }

}

function food(o, bp, M) {
  const { cnt, pr } = M; const kind = M.PRE.kind || 'apple', S = 1 * pr('bulk');
  if (kind === 'cupcake') { o.k([0, 0, 0], [0, 14, 0], 9, 12.4); o.cut('c', 0, 6, 0, 9, 11); o.e(0, 15, 0, 13, 6, 13); o.e(0, 21, 0, 9.6, 5.4, 9.6); o.e(0, 26, 0, 6, 4.6, 6); o.e(0, 31.5, 0, 2.8, 2.8, 2.8); o.A = { head: [0, 24, 0], hr: 8, headTop: [0, 33, 0], back: [-8, 14, 0], top: 34, front: 12, rx: 13, rz: 13, radius: 16, hand: [12, 10, 0], side: 12, backX: -12, backY: 14 }; }
  else if (kind === 'donut') { o.ring(0, 6.4 * S, 0, 14 * S, 6.4 * S, 18, 'xz', 6.4 * S); o.ring(0, 11, 0, 14 * S, 4.8 * S, 18, 'xz', 2.6); o.cut('c', 0, 6, 0, 5 * S, 20); o.A = { head: [0, 12, 0], hr: 8, headTop: [0, 14, 0], back: [-14, 8, 0], top: 14, front: 20, rx: 20, rz: 20, radius: 22, hand: [20, 6, 0], side: 20, backX: -20, backY: 8 }; }
  else if (kind === 'burger') { o.e(0, 4.4, 0, 17, 4.6, 17); o.c(0, 10.6, 0, 17.6, 3.6); o.b(0, 13.2, 0, 30, 1.4, 30); o.e(0, 15.2, 0, 18, 2.4, 18); o.c(0, 18, 0, 15, 2.6); o.e(0, 24, 0, 17.5, 8.6, 17.5); for (let i = 0; i < 6; i++) { const a = i * 1.05; o.e(Math.cos(a) * 7, 31, Math.sin(a) * 7, 1.5, .8, 1.1); } o.A = { head: [0, 24, 0], hr: 9, headTop: [0, 33, 0], back: [-12, 14, 0], top: 33, front: 18, rx: 18, rz: 18, radius: 20, hand: [18, 12, 0], side: 18, backX: -18, backY: 14 }; }
  else if (kind === 'icecream') { o.k([0, 1, 0], [0, 28, 0], .5, 10.6); const sc = clamp(cnt('layers', 2), 1, 4); for (let i = 0; i < sc; i++) o.e(0, 31 + i * 11, 0, 12 - i * 2, 7.4 - i * .6, 12 - i * 2); o.e(0, 31 + sc * 11 + 2, 0, 2.8, 2.8, 2.8); o.c(0, .8, 0, 5, 1.6); o.A = { head: [0, 38, 0], hr: 10, headTop: [0, 31 + sc * 11 + 4, 0], back: [-10, 30, 0], top: 31 + sc * 11 + 5, front: 12, rx: 12, rz: 12, radius: 14, hand: [12, 28, 0], side: 12, backX: -12, backY: 30 }; }
  else if (kind === 'apple' || kind === 'pumpkin' || kind === 'egg') { const R = (kind === 'egg' ? 11 : 15) * S, ry = kind === 'egg' ? 15 * pr('hgt') : R * .92; o.foot(R * .5); o.e(0, ry, 0, R, ry, R); if (kind === 'pumpkin') for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; o.e(Math.cos(a) * R * .62, ry, Math.sin(a) * R * .62, R * .46, ry * .98, R * .46); } if (kind !== 'egg') { o.k([0, ry * 1.8, 0], [kind === 'pumpkin' ? 2 : 1, ry * 2.4, 0], 1.6, 1.1); o.k([1, ry * 2.35, 0], [5, ry * 2.48, 0], 1.25, .9); o.e(6, ry * 2.48, 0, 3.5, 1.1, 2.2); } o.A = { head: [0, ry, 0], hr: R, headTop: [0, ry * 2, 0], back: [-R, ry, 0], top: ry * 2.3, front: R, rx: R, rz: R, radius: R + 2, hand: [R, ry, 0], side: R, backX: -R, backY: ry }; }
  else if (kind === 'banana') { o.chain([[-18, 5.6, 0, 1.8], [-14, 4.5, 0, 4.2], [-4, 3.6, 0, 4.8], [8, 3.6, 0, 4.6], [17, 7, 0, 3.8], [21, 12, 0, 2.2]]); o.e(-18, 5.4, 0, 2.2, 2, 2.2); o.A = { head: [0, 5, 0], hr: 5, headTop: [0, 9, 0], back: [0, 8, 0], top: 14, front: 22, rx: 22, rz: 6, radius: 24, hand: [20, 5, 8], side: 6, backX: -20, backY: 5 }; }
  else if (kind === 'cookie') { o.c(0, 2.2, 0, 19, 4.4); o.e(0, 4, 0, 18, 1.8, 18); for (let i = 0; i < 7; i++) { const a = i * 2.4, r = 3 + (i % 3) * 5.2; o.e(Math.cos(a) * r, 5.4, Math.sin(a) * r, 2.5, 1.7, 2.5); } o.A = { head: [0, 5, 0], hr: 8, headTop: [0, 6, 0], back: [0, 6, 0], top: 7, front: 19, rx: 19, rz: 19, radius: 21, hand: [19, 3, 0], side: 19, backX: -19, backY: 3 }; }
  else if (kind === 'pizza') { o.w([-22, 1.8, 0], [22, 1.8, -14], [22, 1.8, 14], 3.6); o.k([22, 2, -14], [22, 2, 14], 2.6, 2.6); for (const [x, z] of [[8, 0], [12, -7], [12, 7], [0, 0]]) o.e(x, 4.2, z, 3, 1, 3); o.A = { head: [0, 4, 0], hr: 6, headTop: [0, 5, 0], back: [0, 4, 0], top: 5, front: 24, rx: 22, rz: 14, radius: 26, hand: [20, 2, 14], side: 14, backX: -22, backY: 3 }; }
  else { const L = clamp(cnt('layers', 2), 1, 5); for (let i = 0; i < L; i++) { o.c(0, 6 + i * 13, 0, (22 - i * 4.5) * S, 12); o.e(0, 12 + i * 13, 0, (22 - i * 4.5) * S, 2.6, (22 - i * 4.5) * S); } const ty = 12 + (L - 1) * 13 + 3; for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; o.k([Math.cos(a) * 5, ty, Math.sin(a) * 5], [Math.cos(a) * 5, ty + 9, Math.sin(a) * 5], .8, .8); o.e(Math.cos(a) * 5, ty + 10.4, Math.sin(a) * 5, 1.1, 1.8, 1.1); } o.A = { head: [0, ty, 0], hr: 8, headTop: [0, ty + 3, 0], back: [-10, ty - 6, 0], top: ty + 12, front: 22, rx: 22, rz: 22, radius: 24, hand: [22, 8, 0], side: 22, backX: -22, backY: ty - 6 }; }
  /* Food accents: peel/stems, seeds, icing ridges and layered toppings. */
  if(kind==='apple'||kind==='pear'||kind==='peach'||kind==='orange'||kind==='lemon'||kind==='pumpkin'||kind==='banana') {
    o.k([0,18,0],[0,24,0],1.0,.75);
    o.k([0,22,0],[5,25,1],.75,.45);
    if(kind==='orange'||kind==='lemon') for(let i=0;i<8;i++){const an=i*TAU/8;o.e(Math.cos(an)*9,20,Math.sin(an)*9,1.05,1.35,1.05);}
    if(kind==='banana') for(let i=0;i<3;i++) o.k([-8+i*6,7,0],[-13+i*6,2,0],.85,.55);
  }
  if(kind==='burger') for(let i=0;i<10;i++){const an=i*TAU/10,x=Math.cos(an)*11,z=Math.sin(an)*11;o.e(x,29,z,1.0,.65,.75);}
  if(kind==='pizza') for(const [x,z] of [[-10,-5],[-8,5],[2,-8],[7,5],[15,0]]) {o.e(x,4.4,z,2.0,.8,2.0);}
  if(kind==='cake'||kind==='cupcake') {
    const rr=kind==='cupcake'?8:16, yy=kind==='cupcake'?27:30;
    for(let i=0;i<10;i++){const an=i*TAU/10;o.e(Math.cos(an)*rr,yy,Math.sin(an)*rr,1.0,1.25,1.0);}
    o.ring(0,yy-2,0,rr*.92,.9,16,'xz',.9);
  }
  if(kind==='strawberry') for(let i=0;i<9;i++){const x=-5+(i%3)*5,y=14+Math.floor(i/3)*4,z=(i%2?2:-2);o.e(x,y,z,1.0,1.35,1.0);}

}

function object(o, bp, M) {
  const { cnt, pr } = M; const kind = M.PRE.kind || 'gem', S = pr('bulk'), H = pr('hgt');
  const A = (top, rx, extra = {}) => { o.A = { head: [0, top, 0], hr: rx * .5, headTop: [0, top, 0], back: [-rx, top * .5, 0], top, front: rx, rx, rz: rx, radius: rx + 5, hand: [rx, top * .4, 0], side: rx, backX: -rx, backY: top * .5, ...extra }; };
  if (kind === 'bolt') {
    o.c(0, 22, 0, 3.4, 42);
    for (let y = 5; y <= 29; y += 3.2) o.ring(0, y, 0, 3.55, 0.7, 12, 'xz', 0.7);
    o.b(0, 43, 0, 11, 5, 11);
    o.ring(0, 45.5, 0, 5.2, 2.1, 6, 'xz', 2.1);
    A(50, 8, { needsBase: false });
  }
  else if (kind === 'gift') {
    const W = 28 * S, D = 24 * S, BH = 20 * H, bottom = 1.2, boxY = bottom + BH / 2, top = bottom + BH, band = Math.max(2.8, 3.8 * S);
    o.b(0, boxY, 0, W, BH, D);
    o.b(0, top - 1, 0, W + 1.4, 2, D + 1.4);
    /* Two continuous ribbon bands wrap the box instead of floating above it. */
    o.b(0, boxY, 0, band, BH + .5, D + .6);
    o.b(0, boxY, 0, W + .6, BH + .5, band);
    /* A simple bow sits on the lid. */
    o.e(-4.2 * S, top + 2.2, 0, 5 * S, 2.1 * S, 3 * S);
    o.e(4.2 * S, top + 2.2, 0, 5 * S, 2.1 * S, 3 * S);
    o.e(0, top + 2, 0, 2.8 * S, 2.5 * S, 2.8 * S);
    A(top + 5, Math.max(W, D) * .6, { needsBase: false });
  }
  else if (kind === 'sword') { const BL = 50 * H; o.b(0, 14 + BL / 2, 0, 6.4, BL, 1.9); o.w([-3.2, 14 + BL, 0], [3.2, 14 + BL, 0], [0, 14 + BL + 10, 0], 1.9); o.b(0, 13, 0, 22, 3.2, 4); o.c(0, 5.5, 0, 2.2, 14); o.e(0, -.5, 0, 3.6, 3.6, 3.6); o.c(0, 1.5, 0, 9, 3); A(14 + BL + 10, 11, { needsBase: false }); }
  else if (kind === 'key') { o.ring(-17, 2.6, 0, 7, 2.6, 12, 'xz', 2.6); o.b(5, 2.6, 0, 34, 5, 5); for (let i = 0; i < 3; i++) o.b(14 + i * 6, 2.6, -4.5, 3.4, 5, 6); A(6, 22); }
  else if (kind === 'heart') { o.e(0, 16, 0, 12 * S, 10, 5.6); o.e(0, 10, 0, 8.4 * S, 7.4, 5.2); o.e(0, 5, 0, 4, 4.4, 4.4); for (const z of [1, -1]) o.e(z * 6.4 * S, 24, 0, 8 * S, 7.6, 5.8); A(32, 14, { needsBase: true }); }
  else if (kind === 'star') { const n = clamp(cnt('points', 5), 3, 10); for (let i = 0; i < n; i++) { const a = (i / n) * TAU - Math.PI / 2; o.k([0, 4, 0], [Math.cos(a) * 25 * S, 4, Math.sin(a) * 25 * S], 5.4, 1); } o.e(0, 4, 0, 8, 4, 8); A(8, 24); }
  else if (kind === 'ring') { o.ring(0, 3, 0, 14 * S, 3, 20, 'xz', 3); o.e(15.5 * S, 7, 0, 4, 4, 4); A(10, 18); }
  else if (kind === 'crown') { o.c(0, 5, 0, 16 * S, 10); const n = clamp(cnt('points', 6), 3, 10); for (let i = 0; i < n; i++) { const a = (i / n) * TAU; o.n(Math.cos(a) * 14.6 * S, 16, Math.sin(a) * 14.6 * S, 3.2, 14 * H); o.e(Math.cos(a) * 14.6 * S, 24, Math.sin(a) * 14.6 * S, 1.8, 1.8, 1.8); } o.cut('c', 0, 6.2, 0, 13.8 * S, 14); A(26, 17); }
  else if (kind === 'hammer' || kind === 'axe') { o.c(0, 3 + 22 * H, 0, 2.4, 44 * H + 6); o.c(0, 1.5, 0, 8, 3); if (kind === 'hammer') o.b(0, 44 * H + 8, 0, 20, 10, 10); else { o.b(3, 44 * H + 4, 0, 12, 12, 4); o.w([6, 44 * H + 10, 0], [20, 44 * H + 16, 0], [20, 44 * H - 6, 0], 2.4); o.w([6, 44 * H - 2, 0], [6, 44 * H + 10, 0], [20, 44 * H - 6, 0], 2.4); } A(44 * H + 14, 14); }
  else if (kind === 'shield') { o.e(0, 24, 0, 2.6, 24 * H, 18 * S); o.e(0, 12, 0, 2.6, 15, 14); o.e(2.4, 26, 0, 4, 5, 5); o.c(0, 1.5, 0, 12, 3); A(48 * H, 18); }
  else if (kind === 'bone') { o.k([-18, 3.6, 0], [18, 3.6, 0], 3.2, 3.2); for (const x of [-1, 1]) for (const z of [1, -1]) o.e(x * 20, 3.8, z * 3.2, 4, 3.6, 3.6); A(8, 24); }
  else if (kind === 'arrow') { o.k([-28, 3, 0], [20, 3, 0], 1.4, 1.4); o.k([20, 3, 0], [32, 3, 0], 4.4, .3); for (const z of [1, -1]) o.w([-28, 3, 0], [-36, 3, z * 7], [-22, 3, 0], 1.2); A(8, 34); }
  else if (kind === 'skull') { o.e(0, 22, 0, 14, 13, 12); o.e(5, 11, 0, 9, 6, 9); for (const z of [1, -1]) { o.cut('s', 11, 23, z * 5.2, 3.4, 3.8, 3.4); } o.cut('s', 14, 16, 0, 2, 2.6, 1.4); for (let i = 0; i < 4; i++) o.cut('b', 13.5, 8, -3.6 + i * 2.4, 1, 3.4, .5); o.c(0, 1.5, 0, 12, 3); A(36, 14); }
  else if (kind === 'anchor') { o.ring(0, 52, 0, 4.6, 1.4, 10, 'xy', 1.4); o.c(0, 28, 0, 2.2, 44); o.b(0, 40, 0, 20, 3.2, 3.2); const pts = []; for (let i = 0; i <= 8; i++) { const a = Math.PI * (1 + i / 8); pts.push([Math.cos(a) * 18, 14 + Math.sin(a) * 12 + 4, 0, 2.2]); } o.chain(pts); for (const s of [-1, 1]) o.n(s * 18, 20, 0, 4, 9); o.c(0, 1.5, 0, 9, 3); A(58, 18); }
  else if (kind === 'cloud') { o.c(0, 2.5, 0, 20, 5); for (const [x, z, r] of [[0, 0, 12], [-12, 3, 9], [12, -2, 10], [4, 10, 8], [-5, -10, 9]]) o.e(x, 8 + r * .45, z, r, r * .75, r); A(22, 22); }
  else if (kind === 'moon') { o.e(0, 24, 0, 19, 19, 5.4); o.cut('s', 8, 26, 0, 16, 16, 9); o.c(0, 2, 0, 12, 4); o.k([0, 3, 0], [-3, 12, 0], 3, 5); A(44, 18); }
  else if (kind === 'sun') { o.e(0, 26, 0, 13, 13, 5.4); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; o.k([Math.cos(a) * 13, 26 + Math.sin(a) * 13, 0], [Math.cos(a) * 24, 26 + Math.sin(a) * 24, 0], 2.6, .4); } o.c(0, 2, 0, 12, 4); o.k([0, 3, 0], [0, 13, 0], 3, 4); A(52, 24); }
  else if(kind==='screwdriver') {
    o.c(0,24,0,1.8,44); o.n(0,1,0,2.2,4);
    o.c(0,52,0,5.4,16); o.e(0,60,0,5.1,4.2,5.1);
    for(let y=47;y<=58;y+=3) o.ring(0,y,0,5.1,.7,12,'xz',.7);
    o.e(0,43,0,3.3,2.2,3.3); A(64,10);
  }
  else if(kind==='wrench') {
    o.k([0,3,0],[0,46,0],3.2,2.7);
    o.e(0,4,0,5,4,5); o.e(0,46,0,5,5,5);
    o.k([0,45,0],[-7,53,0],3,2.7); o.k([-7,53,0],[-12,61,0],2.7,2.2);
    o.k([-12,61,0],[-5,66,0],2.2,1.7); o.k([-5,66,0],[4,65,0],1.8,1.4);
    o.k([4,65,0],[9,60,0],1.5,1.2); o.k([9,60,0],[3,53,0],1.2,.9);
    o.k([3,53,0],[0,46,0],.9,.7);
    o.cut('c',-1,60,0,4.0,12); A(67,13);
  }
  else if(kind==='pliers') {
    o.e(0,37,0,4.5,4.5,4.5);
    o.ring(0,37,0,4.5,.9,12,'xz',.9);
    for(const z of [-1,1]) {
      o.k([0,36,z*1.5],[z*7,18,z*2],2.5,2.0);
      o.k([z*7,18,z*2],[z*12,3,z*3],2.0,1.4);
      o.k([0,39,z*1.5],[z*4,52,z*2],2.4,1.8);
      o.k([z*4,52,z*2],[z*2.4,67,z*2.1],1.8,.7);
      o.k([z*2.4,67,z*2.1],[z*7,72,z*2.1],.8,.35);
      for(let y=13;y<=20;y+=2.4)o.k([z*5,y,z*3],[z*9,y+1,z*3],.65,.55);
    }
    A(73,15);
  }
  else if(kind==='drill') {
    o.e(0,42,0,13,16,9); o.b(-2,28,0,10,24,12); o.b(0,12,0,8,23,8);
    o.k([10,43,0],[28,43,0],5.0,3.2); o.c(0,59,0,3.0,5);
    o.k([28,43,0],[39,43,0],3.0,.65); o.e(0,25,0,6,2,5);
    for(let y=35;y<=49;y+=4)o.k([-8,y,0],[-12,y,0],.8,.55);
    A(64,17);
  }
  else if(kind==='scissors') {
    o.ring(-7,5,0,5.7,2.4,18,'xz',2.4); o.ring(7,5,0,5.7,2.4,18,'xz',2.4);
    o.k([-7,10,0],[0,31,0],2.0,1.3); o.k([7,10,0],[0,31,0],2.0,1.3);
    o.e(0,31,0,2.8,2.8,2.8);
    o.w([-1.3,31,0],[0,69,0],[1.6,31,0],1.8);
    o.w([1.3,31,0],[0,69,0],[-1.6,31,0],1.8);
    o.k([-7,10,0],[-3,22,0],1.4,.8); o.k([7,10,0],[3,22,0],1.4,.8);
    A(70,15);
  }
  else if(kind==='saw') {
    o.b(0,48,0,18,5,5); o.k([0,48,0],[0,67,0],4.4,3.6);
    o.e(0,69,0,5.4,4,4.2);
    o.b(0,22,0,45,5,2.4);
    for(let i=0;i<13;i++) o.n(-21+i*3.5,18,0,1.3,4.5);
    for(let z of [-1,1]) o.k([-16,24,z*1.5],[16,24,z*1.5],.65,.65);
    A(72,24);
  }
  else if(kind==='shovel') {
    o.k([0,9,0],[0,55,0],2.8,2.1);
    o.k([0,54,0],[-6,65,0],2.1,1.8); o.k([-6,65,0],[6,65,0],1.8,1.8);
    o.e(0,8,0,10,10,2.6); o.w([-9,15,-1],[9,15,-1],[-8,1,-1],2.2); o.w([9,15,-1],[8,1,-1],[-8,1,-1],2.2);
    o.w([-8,1,1],[8,1,1],[0,-5,1],2.2); A(67,13);
  }
  else if(kind==='rake') {
    o.k([0,4,0],[0,59,0],2.5,1.8); o.b(0,58,0,30,3.5,4.4);
    for(let i=0;i<9;i++) { const x=-13+i*3.25;o.k([x,57,0],[x,46,0],1.1,.65);o.e(x,45,0,1.0,1.6,1.0); }
    o.k([-7,65,0],[7,65,0],1.8,1.8); A(67,18);
  }
  else if(kind==='gear') {
    o.ring(0,10,0,13,3.5,24,'xz',3.5); o.c(0,8,0,5.4,5); o.cut('c',0,9,0,2.0,10);
    for(let i=0;i<12;i++){const an=i*TAU/12,x=Math.cos(an)*15.5,z=Math.sin(an)*15.5;o.b(x,10,z,5.0,4.0,4.0);}
    A(17,20);
  }
  else if(kind==='padlock') {
    o.b(0,19,0,25,27,7);
    o.k([-7,31,0],[-7,49,0],3.0,2.6); o.k([7,31,0],[7,49,0],3.0,2.6);
    o.k([-7,49,0],[0,55,0],2.6,2.4); o.k([0,55,0],[7,49,0],2.4,2.6);
    o.ring(0,18,4.2,4.0,.8,12,'xz',.8); o.cut('c',0,18,4.3,1.6,5);
    A(56,15);
  }
  else if(kind==='phone') {
    o.b(0,28,0,22,42,3.4); o.b(0,30,2.0,19,31,.9);
    o.e(0,7.7,2.0,1.5,1.5,.8); o.e(8,44,2.0,1.1,1.1,.7);
    o.k([-7,16,2.2],[7,16,2.2],.55,.55); A(51,14);
  }
  else if(kind==='laptop') {
    o.b(0,3,0,48,3.0,32); o.b(0,20,-14,48,34,3);
    o.b(0,21,-12,42,28,.85); o.b(0,4,0,44,1.2,28);
    for(let row=0;row<4;row++)for(let col=0;col<8;col++)o.b(-18+col*5.1,5,7-row*3.2,3.1,.75,2.0);
    o.b(0,5,12,13,1.0,5); A(38,25);
  }
  else if(kind==='camera') {
    o.b(0,25,0,38,26,18); o.e(0,26,10,10,10,5);
    o.ring(0,26,13.5,8,1.2,16,'yz',1.2); o.e(0,26,14,4.4,4.4,1.8);
    o.c(-13,40,0,3.2,4); o.e(12,37,8,2,2,1.5); o.b(-5,40,-4,8,5,7); A(45,20);
  }
  else if(kind==='binoculars') {
    for(const z of [-1,1]) {
      o.c(0,28,z*6,5.0,40); o.ring(0,47,z*6,5.0,1.0,12,'xz',1.0);
      o.ring(0,8,z*6,4.5,.9,12,'xz',.9); o.e(0,49,z*6,5.1,2.0,5.1);
    }
    o.b(0,29,0,7,24,6); o.k([0,38,-6],[0,38,6],2,2); A(51,15);
  }
  else if(kind==='compass') {
    o.c(0,4,0,17,7); o.ring(0,8,0,15,1.0,24,'xz',1.0); o.cut('c',0,8,0,12.5,5);
    o.n(0,9,0,3,15); o.w([0,16,0],[2,8,0],[-2,8,0],1.3);
    for(let i=0;i<8;i++){const an=i*TAU/8;o.k([Math.cos(an)*12,9,Math.sin(an)*12],[Math.cos(an)*14,9,Math.sin(an)*14],.7,.4);}
    A(16,18);
  }
  else if(kind==='flashlight') {
    o.k([0,4,0],[0,40,0],4.8,3.4); o.c(0,47,0,7.5,12); o.c(0,54,0,7.0,3);
    o.ring(0,53,0,6.5,.8,16,'xz',.8); o.e(0,55,0,5.8,1.6,5.8);
    for(let y=8;y<37;y+=4)o.ring(0,y,0,4.7,.55,12,'xz',.55);
    A(58,16);
  }
  else { o.k([0, .5, 0], [0, 12, 0], .5, 13); o.k([0, 12, 0], [0, 24, 0], 13, 6); o.e(0, 24.5, 0, 6.6, 1.2, 6.6); A(26, 14); }
}

function tag(o, bp, M) {
  const { cnt, pr } = M; const round = /coaster|badge|medallion|coin/.test((bp.subject && bp.subject.word) || ''), L = 25 * pr('len'), D = 14 * pr('bulk');
  if (round) { o.c(0, 2, 0, D * 1.6, 4); o.ring(0, 4.4, 0, D * 1.5, 1, 22, 'xz', 1.2); } else { o.b(2, 2, 0, L * 1.7, 4, D * 2); o.b(2, 4.6, 0, L * 1.7 - 5, 1.2, D * 2 - 5); }
  const hx = round ? -(D * 1.6 + 4) : -L * .85 - 3, n = clamp(cnt('holes', 1), 0, 3); if (n) { o.c(hx, 2, 0, 8, 4); o.cut('c', hx, 2, 0, 3.4, 12); }
  o.A = { head: [0, 5, 0], hr: 6, headTop: [0, 5, 0], back: [0, 5, 0], top: 5, front: L, rx: L, rz: D, radius: L + 8, hand: [0, 5, D], side: D, backX: -L, backY: 4, flat: true };
}

function shape(o, bp, M) {
  const { cnt, pr } = M; const kind = M.PRE.kind || 'sphere', S = 20 * pr('bulk'), H = 20 * pr('hgt');
  if (kind === 'sphere') { o.foot(S * .5); o.e(0, S, 0, S, S, S); } else if (kind === 'cube') o.b(0, H, 0, S * 2, H * 2, S * 2); else if (kind === 'cylinder') o.c(0, H, 0, S, H * 2); else if (kind === 'cone') o.n(0, H, 0, S, H * 2);
  else if (kind === 'torus') o.ring(0, S * .35, 0, S, S * .35, 24, 'xz', S * .35);
  else { const turns = 3, n = 26; for (let i = 0; i < n; i++) { const t = i / (n - 1), a = t * TAU * turns, R = S * (1 - t * .75) + 2; o.e(Math.cos(a) * R, 4 + t * H * 2.2, Math.sin(a) * R, 4.6 - t * 2, 4.6 - t * 2, 4.6 - t * 2); } }
  if (bp.flags.spiky) { const N = 14; for (let i = 0; i < N; i++) { const a = i * 2.399, y = 1 - (i / (N - 1)) * 2; const rr = Math.sqrt(Math.max(0, 1 - y * y)); const cx = Math.cos(a) * rr * S, cz = Math.sin(a) * rr * S, cy = (kind === 'sphere' ? S : H) + y * (kind === 'sphere' ? S : H); o.k([cx * .8, cy * .98, cz * .8], [cx * 1.35, (cy - (kind === 'sphere' ? S : H)) * 1.35 + (kind === 'sphere' ? S : H), cz * 1.35], 2.6, .3); } }
  const top = kind === 'cube' || kind === 'cylinder' || kind === 'cone' ? H * 2 : S * 2; o.A = { head: [0, top, 0], hr: S * .5, headTop: [0, top, 0], back: [-S, top * .5, 0], top, front: S, rx: S, rz: S, radius: S + 4, hand: [S, top * .4, 0], side: S, backX: -S, backY: top * .5 };
}

/* Neutral placeholder for a word the generator does not recognize.
   Deliberately not a person: no head, face, arms or legs are invented. Explicitly
   described extras can still be added, but the unknown subject starts as one
   simple printable form until the owner teaches the generator what it is. */
function generic(o, bp, M) {
  const R = 13 * M.pr('bulk'), H = 15 * M.pr('hgt');
  o.s(0, H + R, 0, R, H, R * .82);
  const spikes = clamp(M.cnt('spikes', 0), 0, 12);
  for (let i = 0; i < spikes; i++) {
    const a = (i / Math.max(1, spikes)) * TAU;
    const x = Math.cos(a) * R * .72, z = Math.sin(a) * R * .65;
    o.n(x, H + R * 1.55, z, Math.max(1.3, R * .16), Math.max(3, R * .48));
  }
  const top = H * 2 + R;
  o.A = { top, head: [0, top, 0], hr: R * .35, headTop: [0, top, 0], back: [-R, H, 0], backX: -R, backY: H, front: R, rx: R, rz: R * .82, radius: R * 1.4, side: R, hand: [R, H, 0], hand2: [-R, H, 0], needsBase: false, flat: false };
}

/* ---------- accessories attach to anchors ---------- */
function accessory(o, bp, a, i) {
  const A = o.A || {}, hr = A.hr || 7, S = Math.max(.7, Math.min(1.8, hr / 7.5));
  const itemIndex = Math.max(0, Number(i) || 0);
  const headSlot = Number.isFinite(a.headSlot) && a.headSlot >= 0 ? a.headSlot : itemIndex;
  const handSlot = Number.isFinite(a.handSlot) && a.handSlot >= 0 ? a.handSlot : itemIndex;
  const headLayer = headSlot * 2.2; const adj = (a.adj || []).join(' '); const big = /big|large|huge|giant|tall/.test(adj) ? 1.4 : /small|tiny|little|mini|short/.test(adj) ? .7 : 1;
  const hd = A.headTop || [0, (A.top || 30), 0], hx = hd[0], hy = hd[1] + (['hat', 'crown', 'helmet', 'hood'].includes(a.kind) ? headLayer : 0);
  if (a.kind === 'hat') { const st = a.style || 'top'; if (st === 'wizard' || st === 'pointed') { o.c(hx, hy + 1, 0, hr * 1.5, 2.4); o.ring(hx,hy+2.1,0,hr*1.43,1.05,16,'xz',1.05); o.n(hx, hy + 2 + hr * 1.5 * big, 0, hr * .98, hr * 3 * big); const topY=hy+2+hr*4.5*big; o.chain([[hx,hy+3,0,1.15],[hx-hr*.28,hy+hr*1.35,0,1.0],[hx+hr*.2,hy+hr*2.3,0,.8],[hx-hr*.12,hy+hr*3.1*big,0,.55]]); o.e(hx-hr*.2,topY-1,0,1.9,1.9,1.9); for(const z of [-1,1]) o.e(hx+hr*.62,hy+hr*.55,z*hr*.72,1.0,1.4,.8); } else if (st === 'pirate') { o.c(hx, hy + 1, 0, hr * 1.5, 2); o.e(hx, hy + hr * .8, 0, hr * 1.1, hr * .8, hr * 1.2); o.e(hx + hr * .6, hy + hr * .9, 0, hr * .3, hr * .4, hr * 1.1); } else if (st === 'cap') { o.e(hx, hy - hr * .1, 0, hr * 1.05, hr * .8, hr * 1.05); o.e(hx + hr * 1.1, hy - hr * .35, 0, hr * .7, 1.2, hr * .9); } else { o.c(hx, hy + 1, 0, hr * 1.4, 2); o.c(hx, hy + 1 + hr * .6 * big, 0, hr * .85, hr * 1.2 * big); } }
  else if (a.kind === 'crown') { crownTop(o, hx, hy - 1, 0, hr * .9, 6, hr * .9); }
  else if (a.kind === 'helmet') { const bub = a.style === 'bubble'; o.e(hx, hy - hr * .85, 0, hr * (bub ? 1.4 : 1.2), hr * (bub ? 1.4 : 1.1), hr * (bub ? 1.4 : 1.2)); if (!bub) { o.c(hx, hy - hr * .1, 0, hr * 1.3, 2); o.b(hx + hr * 1.1, hy - hr * .8, 0, 1.4, hr * .5, hr * 1.2); o.n(hx, hy + hr * .5, 0, 1.6, 6); } }
  else if (a.kind === 'hood') o.e(hx, hy - hr * .8, 0, hr * 1.18, hr * 1.18, hr * 1.18);
  else if (a.kind === 'glasses') { const f = (A.head ? A.head[0] : 0) + hr * .85, y = A.head ? A.head[1] + hr * .22 : hy - 3; for (const z of [1, -1]) o.ring(f, y, z * hr * .4, hr * .3, .5, 8, 'yz', 1.6); o.k([f + .5, y + .3, -hr * .12], [f + .5, y + .3, hr * .12], .6, .6); }
  else if (a.kind === 'bow') { for (const z of [1, -1]) o.e(hx, hy + .5, z * hr * .6, hr * .6, hr * .45, hr * .55); o.e(hx, hy + .5, 0, hr * .25, hr * .25, hr * .25); }
  else if (a.kind === 'cape') {
    if (bp.arch === 'quad') {
      // Quadrupeds run along +X (head) to -X (tail). Anchor the cape at
      // the upper shoulder/back and let it drape along the two body sides.
      // Do not use A.backX here: on many animals that value is the tail tip.
      const back = A.back || [0, A.backY || 24, 0];
      const rx = Math.max(18, Math.abs(A.rx || 26));
      const rz = Math.max(8, Math.abs(A.rz || 12));
      const frontX = back[0] + rx * .34;
      const rearX = back[0] - rx * .52;
      const shoulderY = back[1] - 1;
      const rearY = back[1] - rz * .46;
      const innerZ = rz * .62;
      const outerZ = rz * 1.22;
      const lowerBackY = Math.max(7, back[1] - rz * 1.28);
      const lowerFrontY = Math.max(lowerBackY + 2, back[1] - rz * .94);
      // Two connected panels lie over the dorsal back, then wrap down each side.
      o.w([frontX, shoulderY, -innerZ], [frontX, shoulderY, innerZ], [rearX, rearY, innerZ], 2);
      o.w([frontX, shoulderY, -innerZ], [rearX, rearY, innerZ], [rearX, rearY, -innerZ], 2);
      for (const side of [1, -1]) {
        const shoulder = [frontX, shoulderY, side * innerZ];
        const rear = [rearX, rearY, side * innerZ];
        const lowerRear = [rearX - 1, lowerBackY, side * outerZ];
        const lowerFront = [frontX - 2, lowerFrontY, side * outerZ];
        o.w(shoulder, rear, lowerRear, 2);
        o.w(shoulder, lowerRear, lowerFront, 2);
      }
      if (bp.features?.lightningBolt) {
        // A raised zig-zag follows the outside of each cape panel, not the dog's tail.
        const bolt = [
          [frontX - 2.5, shoulderY - rz * .19],
          [frontX - 7.2, shoulderY - rz * .47],
          [frontX - 4.0, shoulderY - rz * .47],
          [frontX - 10.0, shoulderY - rz * .91],
          [frontX - 2.0, shoulderY - rz * .65],
          [frontX - 5.3, shoulderY - rz * .65]
        ];
        for (const side of [1, -1]) {
          const zOnCape = (y) => side * (innerZ + (outerZ - innerZ) *
            clamp((shoulderY - y) / Math.max(1, shoulderY - lowerBackY), .08, .92) + .65);
          for (let j = 0; j + 1 < bolt.length; j++) {
            const a = bolt[j], b = bolt[j + 1];
            o.k([a[0], a[1], zOnCape(a[1])], [b[0], b[1], zOnCape(b[1])], 1.65, 1.35);
          }
        }
      }
    } else {
      // Upright figures keep a hanging cape, attached behind the shoulders.
      const bx = (A.backX || -8), by = (A.backY || 20), h = Math.max(14, (A.top || 40) * .5);
      const topY = by + h * .5, topZ = hr * .9, edgeZ = hr * 2.0;
      o.w([bx + 3, topY, topZ], [bx - 6, 3, edgeZ], [bx - 6, 3, -edgeZ], 1.8);
      o.w([bx + 3, topY, topZ], [bx + 3, topY, -topZ], [bx - 6, 3, -edgeZ], 1.8);
      if (bp.features?.lightningBolt) {
        const bolt = [
          [bx + 1.7, topY - 3],
          [bx - 1.8, topY - 7],
          [bx + 1.0, topY - 7],
          [bx - 3.5, topY - 13],
          [bx + 2.0, topY - 10],
          [bx - .5, topY - 10]
        ];
        const zOnCape = (y) => topZ + (edgeZ - topZ) *
          clamp((topY - y) / Math.max(1, topY - 3), .08, .92) + .65;
        for (let j = 0; j + 1 < bolt.length; j++) {
          const a = bolt[j], b = bolt[j + 1];
          o.k([a[0], a[1], zOnCape(a[1])], [b[0], b[1], zOnCape(b[1])], 1.45, 1.25);
        }
      }
    }
  }
  else if (a.kind === 'scarf') { const nk = A.neck || [0, hy - hr, 0]; o.ring(nk[0], nk[1], 0, hr * .8, 1.9, 10, 'xz', 1.9); o.k([nk[0] + 1, nk[1] - 1, hr * .8], [nk[0] + 2, nk[1] - 10, hr * .9], 1.9, 1.4); }
  else if (a.kind === 'pack') {
    if (bp.arch === 'quad') {
      // Quadrupeds' upper-back anchor is distinct from the tail-side backX coordinate.
      const back = A.back || [0, A.backY || 24, 0];
      const rz = Math.max(8, Math.abs(A.rz || 12));
      o.b(back[0] - 2, back[1] + 7, back[2] || 0, 14, 14 * S, Math.max(12, rz * 1.3));
    } else {
      const bx = A.backX || -8, by = A.backY || 20;
      o.b(bx - 4, by + 1, 0, 8, 16 * S, 14 * S);
    }
  }
  else if (a.kind === 'sword' || a.kind === 'staff' || a.kind === 'wand' || a.kind === 'book' || a.kind === 'axe' || a.kind === 'hammer' || a.kind === 'umbrella' || a.kind === 'flag' || a.kind === 'balloon' || a.kind === 'flower' || a.kind === 'heart' || a.kind === 'star' || a.kind === 'guitar' || a.kind === 'mug' || a.kind === 'shield' || a.kind === 'bone' || a.kind === 'badge' || a.kind === 'held') {
    const requestedHand = a.at === 'hand2' ? A.hand2 : A.hand;
    const hnd = requestedHand || (a.at === 'hand2' ? [A.hand?.[0] || 0, A.hand?.[1] || 10, -(A.hand?.[2] || A.side || 10)] : null) || [0, 10, 14];
    const gripSide = handSlot ? (handSlot % 2 ? 1 : -1) * Math.ceil(handSlot / 2) * 3.5 : 0;
    let hx2 = hnd[0] + gripSide, hy2 = hnd[1], hz = hnd[2] || (A.side || 10);
    // Explicit spatial phrases override the default hand anchor.
    if (a.position === 'front') {
      hx2 = (A.front || 24) * .72; hy2 = (A.head ? A.head[1] : 22) * .62; hz = 0;
    } else if (a.position === 'side') {
      hx2 = A.back ? A.back[0] * .25 : 0; hy2 = A.back ? A.back[1] : 20;
      hz = (A.side || A.rz || 12) * 1.02;
    } else if (a.position === 'leftside' || a.position === 'rightside') {
      hx2 = A.back ? A.back[0] * .25 : 0; hy2 = A.back ? A.back[1] : 20;
      hz = (a.position === 'leftside' ? -1 : 1) * (A.side || A.rz || 12) * 1.02;
    } else if (a.position === 'leg') {
      hx2 = (A.rx || 24) * .48; hy2 = 9; hz = (A.side || A.rz || 12) * .72;
    } else if (a.position === 'head') {
      const head = A.head || [0, 28, 0]; hx2 = head[0]; hy2 = head[1]; hz = head[2] || 0;
    } else if (a.position === 'back') {
      const back = A.back || [0, A.backY || 20, 0];
      hx2 = back[0] + (A.rx || 20) * .12;
      hy2 = back[1] - (A.rz || 10) * .28;
      hz = (A.rz || A.side || 12) * 1.28;
    } else if (a.position === 'neck') {
      const neck = A.neck || A.head || [0, 22, 0];
      hx2 = neck[0]; hy2 = neck[1]; hz = (A.rz || A.side || 10) * 1.1;
    } else if (a.position === 'mouth') {
      const mouth = A.mouth || A.head || [0, 20, 0]; hx2 = mouth[0]; hy2 = mouth[1]; hz = mouth[2] || 0;
    }
    if (a.kind === 'sword') { o.k([hx2, hy2 - 4, hz], [hx2, hy2 + 28 * S * big, hz], 1.6, .5); o.b(hx2, hy2 + 1, hz, 2, 2, 7); }
    else if (a.kind === 'staff') {
      const top=hy2+34*S*big;
      o.k([hx2,0,hz],[hx2,top,hz],1.65,1.35);
      for(let y=hy2+5;y<top-5;y+=9*S) o.ring(hx2,y,hz,1.95,.55,8,'xz',.55);
      o.e(hx2,top+3*S,hz,3.5*S,4.6*S,3.5*S);
      o.n(hx2,top+7*S,hz,2.4*S,6*S);
      o.ring(hx2,top+2*S,hz,4.1*S,.85,10,'xz',.85);
      o.c(hx2,1,hz,4,2);
    }
    else if (a.kind === 'wand') {
      /* Grip the wand at the palm, not from a point buried below the hand.
         Its shaft remains visibly exposed above the hand and away from the torso. */
      const top=hy2+25*S*big;
      o.k([hx2,hy2-1.5,hz],[hx2+1.2,top,hz],1.35,.72);
      o.ring(hx2,top-2,hz,1.35,.45,8,'xz',.45);
      o.e(hx2+1.2,top+2.1,hz,2.0,3.1,2.0);
      o.n(hx2+1.2,top+4.1,hz,1.6,3.5);
      for(const z of [-1,1]) o.e(hx2+1.2,top+1.2,hz+z*2.2,.7,.8,.7);
    }
    else if (a.kind === 'book') {
      const x=hx2+3,y=hy2+7,z=hz;
      o.b(x,y,z,13,16,3.2);
      o.b(x+1.2,y,z+1.85,10.5,13.4,1.0);
      o.b(x-5.9,y,z,1.8,16,3.8);
      o.k([x-4,y-5,z+2.5],[x+4,y-5,z+2.5],.65,.65);
      o.k([x-4,y+5,z+2.5],[x+4,y+5,z+2.5],.65,.65);
      o.e(x,y,z+2.6,2.2,2.2,.75);
      for(let i=0;i<5;i++) { const an=i*Math.PI*2/5-Math.PI/2; o.k([x,y,z+3.2],[x+Math.cos(an)*3.2,y+Math.sin(an)*3.2,z+3.2],.65,.35); }
    }
    else if (a.kind === 'axe' || a.kind === 'hammer') { o.k([hx2, hy2 - 8, hz], [hx2, hy2 + 20 * S, hz], 1.4, 1.4); o.b(hx2, hy2 + 20 * S, hz, a.kind === 'axe' ? 3 : 4, 6, 10); }
    else if (a.kind === 'shield') { o.e(hx2 + 1, hy2, hz, 1.8, 9 * S * big, 7 * S * big); o.e(hx2 + 2.6, hy2, hz, 1, 2.4, 2.4); }
    else if (a.kind === 'umbrella') { o.k([hx2, 0, hz], [hx2, hy2 + 24, hz], 1, 1); o.n(hx2, hy2 + 28, hz, 18 * S, 12); }
    else if (a.kind === 'flag') { o.k([hx2, 0, hz], [hx2, hy2 + 36, hz], 1.1, 1.1); o.w([hx2, hy2 + 36, hz], [hx2, hy2 + 22, hz], [hx2 + 20, hy2 + 29, hz + 2], 1.2); o.c(hx2, 1, hz, 4, 2); }
    else if (a.kind === 'balloon') { o.k([hx2, hy2, hz], [hx2, hy2 + 28, hz], .45, .45); o.e(hx2, hy2 + 40, hz, 11, 13, 11); }
    else if (a.kind === 'flower') { o.k([hx2, hy2 - 2, hz], [hx2, hy2 + 12, hz], .8, .8); o.ring(hx2, hy2 + 13, hz, 3, 2, 6, 'xz', 1); o.e(hx2, hy2 + 13, hz, 1.8, 1.8, 1.8); }
    else if (a.kind === 'heart') { o.e(hx2, hy2 + 7, hz + 2, 3, 3, 2); o.e(hx2, hy2 + 7, hz - 2, 3, 3, 2); o.e(hx2, hy2 + 4, hz, 2.2, 3.6, 2); }
    else if (a.kind === 'star') { for (let i = 0; i < 5; i++) { const an = (i / 5) * TAU - Math.PI / 2; o.k([hx2, hy2 + 8, hz], [hx2 + Math.cos(an) * 6, hy2 + 8 + Math.sin(an) * 6, hz], 1.5, .3); } }
    else if (a.kind === 'guitar') { o.e(hx2 + 2, hy2, hz, 6, 8, 2); o.e(hx2 + 2, hy2 + 9, hz, 4.4, 5, 2); o.k([hx2 + 2, hy2 + 13, hz], [hx2 + 2, hy2 + 28, hz], 1, 1); }
    else if (a.kind === 'mug') { o.c(hx2, hy2, hz, 3.6, 7); }
    else if (a.kind === 'held') {
      if (a.name === 'bolt') {
        o.c(hx2, hy2 + 8, hz, 1.9, 18);
        for (let y = -1; y <= 12; y += 3.2) o.ring(hx2, hy2 + y + 3, hz, 2.05, 0.45, 10, 'xz', 0.45);
        o.b(hx2, hy2 + 18, hz, 6.8, 3.4, 6.8);
      }
      else if (a.shape === 'ball') o.e(hx2, hy2 + 7, hz, 6.5 * big, 6.5 * big, 6.5 * big);
      else if (a.shape === 'flat') o.b(hx2, hy2 + 7, hz, 8 * big, 6 * big, 1.8);
      else if (a.shape === 'rod') o.k([hx2, hy2 - 5, hz], [hx2, hy2 + 20 * big, hz], 2.1, 1.6);
      else o.b(hx2, hy2 + 7, hz, 4.5 * big, 8 * big, 4.5 * big);
    }
    else if (a.kind === 'badge') {
      // Raised badge/emblem sits on the outer surface of the selected wearable layer.
      o.c(hx2, hy2 + 1, hz, 4.8 * big, 1.8);
      o.ring(hx2, hy2 + 1.2, hz + 1.7, 4.2 * big, .8, 12, 'xy', .8);
      o.e(hx2, hy2 + 1.7, hz + 2.1, 2.1 * big, 2.1 * big, 1.1);
    }
    else if (a.kind === 'bone') { const m = A.mouth || [hx2, hy2, hz]; o.k([m[0] - 3, m[1], -7], [m[0] - 3, m[1], 7], 1.4, 1.4); for (const z of [1, -1]) o.e(m[0] - 3, m[1], z * 8, 2.2, 2.2, 2.2); }
  }
}

module.exports = { vehicle, craft, vessel, building, container, furniture, plant, food, object, tag, shape, generic, accessory };
