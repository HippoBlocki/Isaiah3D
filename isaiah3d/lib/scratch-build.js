'use strict';
/* Body-plan builders for the from-scratch model creator. Each builder places primitives for ONE description:
   y is up (ground = 0), +x is "forward", z is sideways.   part formats (same as the shape engine):
   ['s',x,y,z,rx,ry,rz] ellipsoid   ['b',x,y,z,w,h,d] box   ['c',x,y,z,r,h] cylinder (upright)   ['n',x,y,z,r,h] cone (tip up)
   ['k',ax,ay,az,bx,by,bz,r1,r2] tapered tube between two points   ['w',a(3),b(3),c(3),thickness] flat triangle plate */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

function makeCtx(boxy) {
  const P = [], C = [];
  const o = {
    P, C, boxy, A: {},
    s: (x, y, z, a, b = a, c = a) => P.push(boxy ? ['b', x, y, z, 2 * a, 2 * b, 2 * c] : ['s', x, y, z, a, b, c]),   /* body mass: round, or a block for robots / pixel looks */
    e: (x, y, z, a, b = a, c = a) => P.push(['s', x, y, z, a, b, c]),
    b: (x, y, z, w, h, d) => P.push(['b', x, y, z, w, h, d]),
    c: (x, y, z, r, h) => P.push(['c', x, y, z, r, h]),
    n: (x, y, z, r, h) => P.push(['n', x, y, z, r, h]),
    k: (a, b, r1, r2 = r1) => P.push(['k', a[0], a[1], a[2], b[0], b[1], b[2], r1, r2]),
    w: (a, b, c, t = 1.6) => P.push(['w', a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], t]),
    cut: (type, ...p) => C.push([type, ...p]),
    /* limb: a round tube (or a block when the look is blocky and the limb is upright) */
    limb: (a, b, r1, r2 = r1) => { if (boxy && Math.abs(a[0] - b[0]) < 0.5 && Math.abs(a[2] - b[2]) < 0.5) { const r = (r1 + r2) / 2; P.push(['b', a[0], (a[1] + b[1]) / 2, a[2], 2 * r, Math.abs(a[1] - b[1]) + r, 2 * r]); } else P.push(['k', a[0], a[1], a[2], b[0], b[1], b[2], r1, r2]); },
    chain: (pts) => { for (let i = 0; i + 1 < pts.length; i++) o.k(pts[i], pts[i + 1], pts[i][3], pts[i + 1][3]); },
    pair: (fn) => { fn(1); fn(-1); },
    ring: (x, y, z, R, r, n, plane = 'xz', ry = r) => { for (let i = 0; i < n; i++) { const a = (i / n) * TAU, ca = Math.cos(a) * R, sa = Math.sin(a) * R; if (plane === 'xz') o.e(x + ca, y, z + sa, r, ry, r); else if (plane === 'xy') o.e(x + ca, y + sa, z, r, r, ry); else o.e(x, y + ca, z + sa, ry, r, r); } },
    /* stack of discs following a profile [[y,r],...] (vases, cups, domes, towers): blended into one smooth round body */
    lathe: (x, z, prof, step = 2.2) => { const L = []; for (let i = 0; i + 1 < prof.length; i++) { const [y0, r0] = prof[i], [y1, r1] = prof[i + 1]; const n = Math.max(1, Math.ceil(Math.abs(y1 - y0) / step)); for (let j = 0; j < n; j++) { const t0 = j / n, t1 = (j + 1) / n; const ya = y0 + (y1 - y0) * t0, yb = y0 + (y1 - y0) * t1, r = r0 + (r1 - r0) * (t0 + t1) / 2; L.push([x, (ya + yb) / 2, z, Math.max(0.4, r), Math.abs(yb - ya) * 1.15 + .2]); } } for (const l of L) o.c(...l); return L; },
    foot: (r) => o.c(0, 1, 0, r, 2),
    wingPlate: (root, tips, th = 1.6) => { for (let i = 0; i + 1 < tips.length; i++) o.w(root, tips[i], tips[i + 1], th); },
  };
  return o;
}

/* ---------- shared pieces ---------- */
function wings(o, root, n, span, side = 1, sweepBack = 1, lift = 1) {
  const pairs = Math.max(1, Math.round(n / 2)); const L = [];
  for (let i = 0; i < pairs; i++) {
    const sc = span * (1 - i * 0.22), dx = -i * 9 * sc; const S = [root[0] + dx, root[1] - i * 3, root[2] * 1];
    for (const z of [1, -1]) {
      const zz = (v) => v * z; const sz = Math.abs(S[2]);
      const E = [S[0] - 3 * sweepBack, S[1] + 9 * sc * lift, zz(sz + 12 * sc)], W = [S[0] - 6 * sweepBack, E[1] + 6 * sc * lift, zz(sz + 27 * sc)];
      const t1 = [W[0] - 2, W[1] + 3 * sc * lift, zz(sz + 40 * sc)], t2 = [W[0] - 20 * sc * sweepBack, W[1] - 4, zz(sz + 34 * sc)], t3 = [S[0] - 26 * sc * sweepBack, S[1] + 2, zz(sz + 17 * sc)];
      o.k([S[0], S[1], S[2]], E, 2.6, 1.9); o.k(E, W, 1.9, 1.5); for (const t of [t1, t2, t3]) o.k(W, t, 1.2, .5);
      o.wingPlate(W, [t1, t2, t3, S, E], 1.5); o.w(S, E, W, 1.5);
    }
  }
}
function crownTop(o, x, y, z, r, nPts = 6, h = 8) { o.c(x, y + 2, z, r, 5); for (let i = 0; i < nPts; i++) { const a = (i / nPts) * TAU; o.n(x + Math.cos(a) * r * .9, y + 6 + h / 2, z + Math.sin(a) * r * .9, r * .28 + .6, h); } o.cut('c', x, y + 3, z, r - 1.6, 12); }

/* ---------- animals on four (or any number of) legs ---------- */
function speciesQuad(o, bp, M, species) {
  const { pr, cnt } = M, bulk = pr('bulk'), len = pr('len');
  const body = (x,y,z,a,b,d) => o.s(x,y,z,a,b,d), head=(x,y,z,a,b,d)=>o.e(x,y,z,a,b,d);
  const limb=(a,b,r1,r2)=>o.limb(a,b,r1,r2), tail=(pts)=>o.chain(pts);
  let A;
  if (species === 'elephant') {
    body(-2,22,0,25*bulk,20*bulk,18*bulk); head(22,34,0,13,14,12);
    for(const z of [-1,1]){head(17,35,z*14,10,13,2.2);o.k([29,29,z*7],[38,25,z*9],2.2,.4);}
    for(const x of [-18,16])for(const z of [-1,1])limb([x,20,z*11],[x+1,3,z*12],7,6);
    tail([[-26,23,0,3],[-32,18,0,2.2],[-35,13,0,1.2]]);o.chain([[31,27,0,5],[35,20,0,4],[38,11,0,3],[35,4,0,2.2]]);
    A={head:[22,34,0],hr:13,headTop:[22,48,0],mouth:[38,11,0],back:[-4,39,0],top:49,front:44,rx:29,rz:19,side:20,hand:[10,20,22],radius:34,backX:-28,backY:35};
  } else if (species === 'giraffe') {
    body(-3,19,0,24*len,13*bulk,10*bulk);
    for(const x of [-18,15])for(const z of [-1,1])limb([x,18,z*6],[x+1,2.5,z*7],3.2,2.5);
    o.k([13,24,0],[18,51,0],6,4.5);head(21,56,0,7,8,6);
    for(const z of [-1,1]){o.k([20,62,z*3],[19,69,z*3],1.3,1.2);head(19,70,z*3,1.7,1.7,1.7);}
    tail([[-25,23,0,2],[-29,18,0,1.5],[-30,14,0,2]]);
    A={head:[21,56,0],hr:7,headTop:[21,65,0],mouth:[29,55,0],back:[-3,30,0],top:72,front:30,rx:29,rz:12,side:14,hand:[10,22,16],radius:32,backX:-25,backY:25};
  } else if (species === 'rabbit') {
    body(-1,14,0,15,12,12);head(15,25,0,8,8,7);
    for(const z of [-1,1]){o.k([14,31,z*3],[11,52,z*4],2.8,1.8);head(11,52,z*4,2,2,1.4);}
    for(const z of [-1,1]){limb([-7,13,z*6],[-12,3,z*8],5,4);limb([7,13,z*6],[12,3,z*8],4,3);}
    head(-16,16,0,4,4,4);
    A={head:[15,25,0],hr:8,headTop:[15,34,0],mouth:[24,23,0],back:[-2,24,0],top:54,front:25,rx:20,rz:13,side:14,hand:[14,17,15],radius:26,backX:-16,backY:18};
  } else if (species === 'bear') {
    body(0,20,0,24*bulk,19*bulk,17*bulk);head(19,40,0,12,12,11);
    for(const z of [-1,1])head(14,51,z*8,4.2,4.2,3);
    head(28,36,0,6,5,7);
    for(const x of [-17,15])for(const z of [-1,1])limb([x,20,z*10],[x+1,3,z*11],7,6);
    A={head:[19,40,0],hr:12,headTop:[19,52,0],mouth:[35,35,0],back:[0,38,0],top:54,front:35,rx:27,rz:18,side:20,hand:[12,20,22],radius:32,backX:-26,backY:30};
  } else if (species === 'turtle') {
    body(0,16,0,22,10,17);head(25,19,0,8,7,7);o.e(0,27,0,21,14,17);o.e(0,17,0,22,3,18);
    for(const x of [-15,15])for(const z of [-1,1]){limb([x,14,z*10],[x+2,3,z*13],5,4);head(x+2,2.5,z*13,4,2,3);}
    tail([[-23,14,0,3],[-30,10,0,1]]);
    A={head:[25,19,0],hr:8,headTop:[25,27,0],mouth:[34,18,0],back:[0,36,0],top:42,front:34,rx:25,rz:19,side:20,hand:[10,15,22],radius:31,backX:-23,backY:23};
  } else if (species === 'pig') {
    body(0,17,0,22,15,15);head(20,25,0,10,9,10);head(29,22,0,6,5,8);
    for(const z of [-1,1]){o.e(31,23,z*3,1.2,1.5,1);head(15,34,z*7,2.8,3,2.4);}
    for(const x of [-15,15])for(const z of [-1,1])limb([x,15,z*9],[x,3,z*10],5,4);
    tail([[-23,20,0,2],[-28,24,0,1.5],[-25,28,0,1.2]]);
    A={head:[20,25,0],hr:10,headTop:[20,35,0],mouth:[35,22,0],back:[0,29,0],top:38,front:36,rx:25,rz:17,side:18,hand:[12,18,20],radius:30,backX:-25,backY:25};
  } else if (['horse','donkey','deer','fox','cat','lion','tiger','leopard','jaguar','panther','cougar','cheetah'].includes(species)) {
    const cats=['cat','lion','tiger','leopard','jaguar','panther','cougar','cheetah'];
    const feline=cats.includes(species)||species==='fox', deer=species==='deer';
    const neckTop=['horse','donkey'].includes(species)?50:deer?43:31;
    const bodyLength=species==='cat'?22:species==='cheetah'?28:species==='fox'?23:27;
    const bodyHeight=species==='cheetah'?10:species==='lion'||species==='tiger'||species==='jaguar'?13:12;
    const bodyDepth=species==='cheetah'?8.5:species==='lion'||species==='tiger'?11:10;
    body(-3,19,0,bodyLength*len,bodyHeight*bulk,bodyDepth*bulk);
    for(const x of [-19,15])for(const z of [-1,1])limb([x,18,z*6],[x+(x>0?2:-2),2.5,z*7],feline?(species==='cheetah'?3.2:3.6):3.1,2.3);
    o.k([13,23,0],[18,neckTop,0],feline?5.5:5,3.6);head(20,neckTop+4,0,8,8,6);
    if(feline){for(const z of [-1,1])o.n(15,neckTop+13,z*4,3,8);if(species==='lion')for(let i=0;i<12;i++){const a=i*Math.PI/6;head(20+Math.cos(a)*9,neckTop+4+Math.sin(a)*9,Math.sin(a)*8,3,3,3);}}
    else if(deer){for(const z of [-1,1]){o.k([19,neckTop+10,z*3],[16,neckTop+22,z*6],1.8,.5);o.k([16,neckTop+17,z*6],[11,neckTop+23,z*8],1.2,.4);}}
    else {for(const z of [-1,1])o.k([19,neckTop+7,z*3],[17,neckTop+21,z*4],1.7,1.3);}
    tail([[-28,24,0,2],[-34,18,0,1.5],[-36,14,0,1]]);
    if(species==='horse')for(const z of [-1,1])for(let i=0;i<5;i++)head(14-i*2,neckTop-3-i*3,z*2,1.4,2.5,1.4);
    if(species==='donkey')for(const z of [-1,1])o.k([18,neckTop+8,z*3],[15,neckTop+25,z*4],2,1.1);
    A={head:[20,neckTop+4,0],hr:8,headTop:[20,neckTop+13,0],mouth:[29,neckTop+1,0],back:[-3,30,0],top:neckTop+26,front:31,rx:30,rz:12,side:14,hand:[10,18,16],radius:35,backX:-28,backY:25};
  } else if (species === 'dragon') {
    /* A dragon gets a dedicated four-limbed body plan, not the generic animal
       silhouette. Honor the requested counts and proportions, then add
       printable surface detail so the wings, feet, tail and face read clearly. */
    const wingCount = clamp(Math.round(cnt('wings', 2)), 0, 4);
    const hornCount = clamp(Math.round(cnt('horns', 2)), 0, 8);
    const legCount = clamp(Math.round(cnt('legs', 4)), 0, 8);
    const wingScale = Math.max(.8, Math.min(2.1, pr('wing') || 1));
    const tailScale = Math.max(.8, Math.min(2.2, pr('tail') || 1));
    const hornScale = Math.max(.7, Math.min(1.8, pr('horn') || 1));
    body(-1,21,0,27,15,14); head(24,34,0,10,9,9); o.k([17,28,0],[23,32,0],7,5);
    /* Four separate legs with toes and tapered claws. */
    for(let i=0;i<legCount;i++) {
      const row=Math.floor(i/2), z=i%2===0?1:-1, x=row===0?-17:16;
      const foot=[x+1,3,z*10];
      limb([x,18,z*9],foot,5.2,4);
      for(let toe=-1;toe<=1;toe++) {
        const start=[foot[0]+1,foot[1]+.2,foot[2]+toe*2.1];
        const end=[foot[0]+4.8,1.25,foot[2]+toe*3.0];
        o.k(start,end,1.05,.28);
        o.e(end[0],end[1],end[2],.8,.65,.75);
      }
    }
    /* The tail length responds to modifiers such as "long tail". */
    tail([
      [-25,23,0,4],
      [-25-11*tailScale,19,0,3.5],
      [-25-21*tailScale,14,0,2.5],
      [-25-30*tailScale,10,0,1.5]
    ]);
    for(let i=0;i<6;i++) {
      const t=(i+1)/7, x=-25-27*tailScale*t, y=23-13*t;
      o.n(x,y+2,0,1.25*(1-t*.45),3.4*(1-t*.35));
    }
    /* Membranes and supporting ribs on each requested wing. */
    const wingSides=wingCount>=2?[-1,1]:wingCount===1?[1]:[];
    for(const z of wingSides) {
      const root=[3,31,z*8], upper=[0,56,z*25*wingScale], outer=[-18,28,z*15*wingScale], lower=[-10,22,z*8];
      o.k(root,upper,2.5,1.6);
      o.k(upper,outer,1.5,.7);
      o.k(outer,lower,1.4,.65);
      o.w(root,upper,outer,2);
      o.w(root,outer,lower,2);
      for(let rib=1;rib<=4;rib++) {
        const t=rib/5;
        const a=[root[0]-18*t,root[1]+25*t,z*(8+17*t)*wingScale];
        const b=[root[0]-16*t,root[1]-9*t,z*(8+7*t)*wingScale];
        o.k(a,b,1.0,.42);
        o.k(root,a,1.05,.48);
      }
    }
    /* Paired swept horns, with small bases and curved pointed ends. */
    for(let i=0;i<hornCount;i++) {
      const z=(i%2===0?1:-1)*Math.ceil((i+1)/2)*4;
      const base=[22,40,z], mid=[17,49*hornScale,z*1.25], tip=[13,54*hornScale,z*1.5];
      o.e(base[0],base[1],base[2],2.3,2.0,2.0);
      o.k(base,mid,2.0,.55);
      o.k(mid,tip,1.15,.18);
    }
    /* Raised dorsal spines, overlapping scales and plated belly. */
    for(let i=0;i<7;i++) o.n(10-i*7,35,0,2.3,7);
    for(const z of [-1,1]) {
      for(let row=0;row<2;row++) for(let col=0;col<5;col++) {
        const x=-14+col*7, y=17+row*7;
        o.e(x,y,z*13.2,2.45,1.8,.85);
      }
      for(let i=0;i<3;i++) {
        const x=17-i*4;
        o.e(x,25,z*10.7,2.0,2.1,1.0);
      }
      o.e(28,36,z*7,1.8,1.5,1.2);
    }
    for(let i=0;i<6;i++) {
      const x=-13+i*5.2;
      o.e(x,9.2,0,4.1,1.25,8.0);
    }
    /* Defined jaw, nostrils and small visible teeth complete the face. */
    o.e(31,27.2,0,6.0,3.2,7.0);
    for(const z of [-1,1]) {
      o.e(33,31,z*5.4,1.1,.9,.8);
      o.n(35,27.2,z*3.7,.75,2.3);
    }
    A={head:[24,34,0],hr:10,headTop:[24,44,0],mouth:[36,28,0],back:[0,35,0],top:57,front:39,rx:32,rz:27,side:28,hand:[12,20,28],radius:44,backX:-28,backY:27};
  } else if (species === 'dog' || species === 'wolf') {
    body(-2,19,0,25*len,13*bulk,12*bulk);head(21,31,0,9,9,8);head(30,27,0,7,4.5,5.5);
    for(const z of [-1,1]){head(16,35,z*6,4,6,2.3);if(species==='wolf')o.n(16,40,z*6,2.8,7);}
    for(const x of [-18,15])for(const z of [-1,1])limb([x,18,z*7],[x+1,3,z*8],4.4,3.5);
    tail([[-26,22,0,3],[-32,28,0,2.7],[-34,35,0,1.7]]);
    A={head:[21,31,0],hr:9,headTop:[21,40,0],mouth:[36,26,0],back:[-2,32,0],top:43,front:38,rx:29,rz:14,side:16,hand:[10,18,18],radius:33,backX:-28,backY:26};
  } else if (species === 'cow' || species === 'sheep' || species === 'goat') {
    const wool=species==='sheep';
    body(-2,20,0,27*len,16*bulk,14*bulk);head(23,34,0,9,10,8);head(31,29,0,6,5,7);
    for(const x of [-19,17])for(const z of [-1,1])limb([x,19,z*9],[x+1,3,z*9],wool?4.2:5,3.5);
    for(const z of [-1,1]){o.k([18,39,z*5],[13,47,z*8],2.2,.6);head(14,36,z*12,4,2,2);}
    if(species==='cow'){head(5,8,0,5,6,5);o.e(4,4,0,4,2,4);for(const z of [-1,1])o.n(21,44,z*4,2,7);}
    if(species==='goat'){for(const z of [-1,1])o.k([17,41,z*4],[15,53,z*7],2.3,.6);o.n(27,23,0,2.2,7);}
    if(wool) for(let i=0;i<13;i++){const an=i*TAU/13;o.e(-3+Math.cos(an)*20,31+Math.sin(an)*11,Math.sin(an)*12,6.0,5.4,5.2);}
    tail([[-28,24,0,2],[-32,18,0,1]]);
    A={head:[23,34,0],hr:9,headTop:[23,44,0],mouth:[36,29,0],back:[-2,36,0],top:55,front:38,rx:30,rz:16,side:17,hand:[10,18,18],radius:34,backX:-29,backY:28};
  } else if (species === 'camel') {
    body(-2,22,0,27*len,14*bulk,12*bulk);o.e(-7,37,0,9,10,8);if(bp.subject.word==='camel'||bp.subject.word==='dromedary')o.e(-12,38,0,8,9,7);
    for(const x of [-20,17])for(const z of [-1,1])limb([x,22,z*7],[x+2,3,z*7],3.2,2.5);
    o.k([16,26,0],[22,48,0],5,3.6);head(23,53,0,6.5,7,6);head(29,49,0,4,3,4);
    tail([[-29,25,0,2],[-34,20,0,1]]);
    A={head:[23,53,0],hr:6.5,headTop:[23,60,0],mouth:[34,48,0],back:[-2,42,0],top:62,front:36,rx:31,rz:14,side:15,hand:[12,22,16],radius:36,backX:-30,backY:31};
  } else if (species === 'crocodile') {
    body(-2,13,0,31*len,9*bulk,11*bulk);head(26,17,0,12,7,9);head(37,14,0,11,3.5,7);
    for(const x of [-18,13])for(const z of [-1,1]){limb([x,12,z*7],[x+3,3,z*12],3.4,2.3);for(let j=-1;j<=1;j++)o.k([x+4,3,z*12+j*1.5],[x+6,2,z*12+j*1.5],.7,.3);}
    tail([[-27,15,0,8],[-39,12,0,6],[-51,9,0,3.8],[-62,6,0,1.4]]);
    for(let i=0;i<9;i++){const x=18-i*6;o.n(x,22-i*.3,0,2.2,5);}
    for(const z of [-1,1])for(let i=0;i<5;i++)o.n(8-i*6,18,z*9,1.4,3.1);
    A={head:[26,17,0],hr:12,headTop:[26,24,0],mouth:[44,13,0],back:[-2,24,0],top:27,front:49,rx:34,rz:13,side:15,hand:[15,14,18],radius:38,backX:-32,backY:20};
  } else if (species === 'platypus') {
    body(-2,15,0,23,10,13);head(19,22,0,8,7,7);head(30,18,0,10,3,8);
    for(const x of [-14,14])for(const z of [-1,1]){limb([x,14,z*8],[x+1,3,z*9],3.8,2.8);o.w([x-1,3,z*8],[x+5,3,z*13],[x+5,3,z*6],1.8);}
    o.e(-29,12,0,14,3,10);o.k([25,18,0],[36,16,0],2,.8);
    for(const z of [-1,1])o.e(24,26,z*4.5,1.1,1.25,1.0);
    A={head:[19,22,0],hr:8,headTop:[19,29,0],mouth:[40,18,0],back:[-2,24,0],top:31,front:42,rx:27,rz:16,side:17,hand:[12,16,18],radius:34,backX:-29,backY:20};
  } else if (species === 'sloth') {
    body(-2,20,0,23,17,16);head(20,39,0,10,10,9);
    for(const z of [-1,1]){limb([-12,30,z*12],[-15,12,z*20],4.8,3.3);limb([12,27,z*12],[16,9,z*19],4.4,3.1);for(let c=0;c<3;c++)o.k([16,9,z*19+(c-1)*2],[21,5,z*19+(c-1)*2],1.15,.25);}
    for(const z of [-1,1]){o.e(25,41,z*5,1.2,1.3,1.0);o.e(22,46,z*6,4.0,3.0,2.5);}
    tail([[-25,22,0,2],[-31,18,0,1.2]]);
    A={head:[20,39,0],hr:10,headTop:[20,49,0],mouth:[31,35,0],back:[-2,38,0],top:50,front:34,rx:28,rz:18,side:19,hand:[16,16,21],radius:34,backX:-28,backY:28};
  } else if (species === 'raccoon') {
    body(-1,18,0,22,14,13);head(18,34,0,10,10,9);
    for(const z of [-1,1]){o.e(13,43,z*7,4,4,3);o.e(24,36,z*7,1.3,1.5,1.0);o.e(28,31,z*4.5,5,3,2.0);}
    for(const x of [-14,14])for(const z of [-1,1])limb([x,18,z*8],[x+2,3,z*9],4.3,3.1);
    tail([[-22,21,0,3],[-29,22,0,3],[-35,23,0,2.4],[-40,25,0,1.7]]);
    for(let i=0;i<5;i++)o.ring(-29-i*1.9,22+i*.6,0,2.6,.65,9,'yz',.65);
    A={head:[18,34,0],hr:10,headTop:[18,44,0],mouth:[33,30,0],back:[-1,32,0],top:46,front:38,rx:27,rz:15,side:16,hand:[11,18,18],radius:32,backX:-28,backY:24};
  } else if (species === 'otter' || species === 'beaver' || species === 'capybara') {
    body(-3,16,0,species==='otter'?28:species==='beaver'?27:25,species==='capybara'?17:11,species==='capybara'?16:12);
    head(22,23,0,8,7,7);
    for(const x of [-18,15])for(const z of [-1,1]){limb([x,15,z*8],[x+1,3,z*9],3.4,2.6);o.e(x+2,2.5,z*9,3.0,1.3,3.0);}
    if(species==='beaver') {o.e(-33,8,0,14,2.7,11);for(let i=0;i<5;i++)o.k([-41+i*4,7,-8],[-41+i*4,7,8],.55,.4);}
    else tail([[-27,18,0,3],[-35,13,0,2],[-40,8,0,1]]);
    for(const z of [-1,1]){o.e(26,25,z*4,1.1,1.4,.9);o.k([27,20,z*3],[34,19,z*4],.55,.3);}
    A={head:[22,23,0],hr:8,headTop:[22,31,0],mouth:[34,19,0],back:[-3,27,0],top:34,front:40,rx:31,rz:15,side:16,hand:[11,17,18],radius:36,backX:-34,backY:23};
  } else if (species === 'triceratops') {
    body(-1,19,0,27,15,15);head(22,29,0,12,10,12);o.e(10,36,0,13,12,14);
    for(const x of [-18,16])for(const z of [-1,1])limb([x,18,z*9],[x+2,3,z*11],5.3,4.0);
    for(const z of [-1,1])o.k([25,36,z*5],[35,46,z*8],2.8,.35);
    o.k([31,32,0],[39,36,0],3,.35);head(34,24,0,6,4,8);
    tail([[-27,21,0,4],[-35,16,0,2],[-40,12,0,.8]]);
    A={head:[22,29,0],hr:12,headTop:[22,41,0],mouth:[42,23,0],back:[0,35,0],top:47,front:44,rx:32,rz:17,side:18,hand:[12,20,22],radius:36,backX:-29,backY:25};
  }
  /* Small raised details make the silhouette read as an animal instead of a few fused blobs. */
  const [hx,hy,hz]=A.head, hr=A.hr || 7, faceX=hx+hr*.64;
  for(const z of [-1,1]) {
    o.e(faceX,hy+hr*.25,hz+z*hr*.72,1.65,1.9,1.1);
    o.e(faceX+1.2,hy+hr*.27,hz+z*hr*.8,.65,.75,.55);
  }
  o.e(hx+hr*.92,hy-hr*.22,hz,Math.max(1.5,hr*.2),Math.max(1.1,hr*.15),Math.max(1.5,hr*.24));
  o.k([hx+hr*.9,hy-hr*.55,hz-hr*.3],[hx+hr*1.12,hy-hr*.7,hz],.65,.4);
  o.k([hx+hr*1.12,hy-hr*.7,hz],[hx+hr*.9,hy-hr*.55,hz+hr*.3],.65,.4);
  if(['cat','fox','lion','rabbit'].includes(species)) for(const z of [-1,1]) {
    o.k([hx+hr*.82,hy-hr*.45,hz+z*hr*.25],[hx+hr*1.35,hy-hr*.42,hz+z*hr*.95],.42,.25);
    o.k([hx+hr*.8,hy-hr*.58,hz+z*hr*.25],[hx+hr*1.32,hy-hr*.7,hz+z*hr*1.0],.42,.25);
  }
  if(species==='rabbit') {
    o.e(hx+hr*.88,hy-hr*.62,hz,1.3,1.7,1.5);
    o.e(hx+hr*.9,hy-hr*.98,hz-1.25,1.15,2.0,1.05);
    o.e(hx+hr*.9,hy-hr*.98,hz+1.25,1.15,2.0,1.05);
  } else if(species==='elephant') {
    for(let j=0;j<3;j++) o.ring(31+j*2.1,25-j*4,0,4.0-j*.45,.55,10,'yz',.55);
    for(const z of [-1,1]) o.e(37,25,z*8,2.5,2.5,2);
  } else if(species==='giraffe') {
    for(const x of [-16,-7,2,11]) for(const z of [-1,1]) o.e(x,29+((x+16)%3)*1.5,z*8.3,2.4,2.8,1.25);
    o.e(23,57,0,1.5,1.3,1.4);
  } else if(species==='bear') {
    for(const z of [-1,1]) { o.e(29,35,z*4.2,4.4,3.6,3.2); o.n(34,32,z*6.4,1.35,2.1); }
    for(const x of [-17,15]) for(const z of [-1,1]) for(let j=0;j<3;j++) o.k([x+2,4,z*11+(j-1)*2],[x+5,1.8,z*11+(j-1)*2],.9,.25);
  } else if(species==='turtle') {
    for(let i=0;i<6;i++){const x=-12+(i%3)*12,z=(i<3?-1:1)*8;o.e(x,37,z,5,1.3,4.2);}
    for(const z of [-1,1]) for(let i=0;i<3;i++) o.k([22,18+i*2,z*5],[26,18+i*2,z*5],.6,.4);
  } else if(species==='pig') {
    for(const z of [-1,1]) o.e(34,22,z*2.5,1.05,1.35,.7);
    o.e(24,31,0,2.1,1.5,2.1);
  } else if(['horse','donkey','deer'].includes(species)) {
    for(const z of [-1,1]) o.e(26, A.head[1]-2,z*4.5,1.0,1.25,.8);
    if(species==='horse'||species==='donkey') for(let i=0;i<7;i++) o.k([15-i*2,47-i*2,0],[11-i*2,42-i*2,0],1.05,.65);
    for(const x of [-19,15]) for(const z of [-1,1]) o.e(x+1,3,z*7,3.7,1.5,3.4);
  } else if(['cat','fox','lion','tiger','leopard','jaguar','panther','cougar','cheetah'].includes(species)) {
    for(const z of [-1,1]) o.e(22, A.head[1]-4,z*5,1.1,1.4,.9);
    if(species==='lion') for(let i=0;i<8;i++){const ang=i*Math.PI/4;o.e(20+Math.cos(ang)*10,36+Math.sin(ang)*10,Math.sin(ang)*7,2.2,2.4,2.2);}
    if(species==='tiger') {
      for(const z of [-1,1]) for(const [x,y] of [[-15,27],[-7,28],[1,27],[9,25],[-12,18],[-2,17],[8,17]]) {
        o.k([x,y,z*6.9],[x-3.5,y-7,z*9.0],1.25,.55);
      }
    }
    if(species==='leopard'||species==='jaguar'||species==='cheetah') {
      const spots=species==='cheetah'
        ? [[-15,24],[-8,27],[0,25],[8,24],[14,20],[-12,17],[-3,16],[6,17],[13,15]]
        : [[-15,24],[-8,27],[0,25],[8,24],[14,20],[-12,17],[-3,16],[6,17],[13,15],[-5,21]];
      for(const z of [-1,1]) for(const [x,y] of spots) {
        const r=species==='jaguar'?1.55:species==='cheetah' ? 0.85 : 1.05;
        o.e(x,y,z*8.0,r,r*1.15,1.05);
      }
    }
    if(species==='cheetah') for(const z of [-1,1]) {
      o.k([25,A.head[1]+2,z*4.6],[29,A.head[1]-4,z*3.8],.8,.35);
    }
  } else if(species==='dragon') {
    for(let i=0;i<5;i++) o.e(17-i*7,31,0,3.0,5.5,9.5);
    for(const z of [-1,1]) { o.e(28,36,z*7,1.8,1.5,1.2); o.k([21,31,z*7],[18,27,z*8],.8,.5); }
  } else if(species==='platypus') {
    /* Bill texture, webbed-foot rays, fur ridges and tail markings. */
    for(const z of [-1,1]) {
      for(let i=0;i<4;i++) o.k([27,19,z*(2+i*1.2)],[34,18.8,z*(2+i*1.2)],.48,.32);
      for(let toe=0;toe<3;toe++) {
        const zz=z*(8+toe*1.8);
        o.k([14,3,zz],[18,2,zz+z*1.4],.72,.35);
      }
      o.e(25,25,z*4.5,1.25,1.5,1.0);
    }
    for(let i=0;i<5;i++) o.k([-36+i*3,10,-7],[-36+i*3,10,7],.65,.45);
    for(let i=0;i<4;i++) o.e(-7+i*4,22,0,1.1,1.0,1.1);
    o.e(35,17,0,1.2,1.0,1.2);
  } else if(['dog','wolf','cow','sheep','goat','camel','crocodile','triceratops'].includes(species)) {
    for(const z of [-1,1]) {
      o.e(hx+hr*.78,hy+hr*.2,hz+z*hr*.72,1.6,1.8,1.2);
      o.e(hx+hr*.92,hy-hr*.3,hz+z*hr*.3,1.3,1.2,1.0);
    }
    if(species==='dog'||species==='wolf') {
      o.e(hx+hr*1.3,hy-hr*.12,hz,3.5,2.8,4.2);
      for(const z of [-1,1]) o.e(hx+hr*1.52,hy-hr*.1,hz+z*2.4,.8,.8,.8);
      if(species==='wolf') for(let i=0;i<5;i++) o.n(-4-i*5,31,0,2.0,4.2);
    } else if(species==='cow') {
      o.e(hx+hr*.95,hy-hr*.45,hz,5.2,4.2,5.5);
      for(const z of [-1,1]) o.n(hx-hr*.15,hy+hr*1.2,hz+z*hr*.72,2.0,7.0);
      for(const x of [-13,2,15]) o.e(x,27,(x%2?1:-1)*8.8,4.0,3.2,1.4);
    } else if(species==='sheep') {
      for(let i=0;i<8;i++){const an=i*TAU/8;o.e(-5+Math.cos(an)*15,30+Math.sin(an)*8,Math.sin(an)*11,4.4,4.5,4.0);}
    } else if(species==='goat') {
      for(const z of [-1,1]) o.k([hx,hy+hr*.85,hz+z*hr*.38],[hx-2,hy+hr*1.75,hz+z*hr*.68],1.8,.4);
      o.n(hx+hr*.6,hy-hr*1.0,hz,1.6,6);
    } else if(species==='camel') {
      for(let i=0;i<5;i++) o.k([-12+i*4,35,0],[-12+i*4,39,0],.7,.45);
      o.e(-7,40,0,2.8,1.8,3.2);
    } else if(species==='crocodile') {
      for(let i=0;i<10;i++) {
        const x=30-i*5.8;
        o.n(x,20-i*.1,0,1.7,4.0);
        for(const z of [-1,1]) o.n(x-1,15,z*7.2,1.1,2.4);
      }
      for(const z of [-1,1]) for(let i=0;i<5;i++) o.n(39-i*2.2,12,z*(5+i*.25),.9,2.4);
    } else if(species==='triceratops') {
      for(let i=0;i<9;i++){const an=i*TAU/9;o.e(10+Math.cos(an)*10,36+Math.sin(an)*9,Math.sin(an)*12,2.1,2.2,1.8);}
      for(const z of [-1,1]) o.k([27,34,z*7],[34,44,z*10],1.0,.35);
    }
  }
  A.needsBase=true;o.A=A;return true;
}

function quad(o, bp, M) {
  const { cnt, str, pr } = M; const T = M.T;
  const len = pr('len'), hgt = pr('hgt'), bulk = pr('bulk'), legP = pr('leg'), headP = pr('head'), neckP = pr('neck'), earP = pr('ear'), tailP = pr('tail'), eyeP = pr('eye'), snoutP = pr('snout'), hornP = pr('horn');
  const species = bp.subject && bp.subject.species;
  if (species && speciesQuad(o, bp, M, species)) return;
  const RX = 24 * len, RY = 12.5 * hgt * Math.sqrt(bulk), RZ = 11.5 * bulk, nLegs = cnt('legs', 4), flying = !!bp.flags.flying;
  const legH = nLegs ? 15 * legP * Math.pow(hgt, .3) : 2, by = legH + RY * .85, thick = bulk > 1.2 ? 1.2 : 1;
  const shell = cnt('shell', 0);
  o.s(0, by, 0, RX, RY, RZ); o.s(RX * .45, by + RY * .12, 0, RX * .55, RY * 1.05, RZ * 1.04); o.s(-RX * .45, by, 0, RX * .55, RY * .98, RZ);
  /* legs */
  if (nLegs) {
    const pairs = Math.floor(nLegs / 2), odd = nLegs % 2; const xs = pairs === 1 ? [odd ? RX * .5 : RX * .1] : pairs === 0 ? [] : Array.from({ length: pairs }, (_, i) => RX * (.6 - (1.2 * i) / (pairs - 1)));
    const lr = RZ * .27 * thick * (pr('legT'));
    const mk = (x, zz) => {
      /* Put the leg root well inside the belly, then angle it outward toward
         the paw. A surface-touching root can look like a detached capsule. */
      const top = [x, by - RY * .34, zz * .55], bot = [x + (flying ? 5 : 1.4), flying ? by - RY * .52 : 2.6, zz * (flying ? .92 : 1)];
      o.e(top[0], top[1], top[2], lr * 1.1, lr * 1.15, lr * 1.1);
      o.limb(top, bot, lr * 1.1, lr * .78);
      o.e(x + (flying ? 6 : 2), flying ? by - RY * .52 : 2.3, zz * (flying ? .92 : 1), lr * 1.18, 2.2, lr * 1.05);
      for(let toe=-1;toe<=1;toe++) { o.e(x+4.2,2.0,zz+toe*lr*.42,Math.max(1.15,lr*.28),1.45,Math.max(1.0,lr*.23)); o.k([x+5.0,2.0,zz+toe*lr*.42],[x+6.2,1.5,zz+toe*lr*.42],.72,.3); }
    };
    for (const x of xs) for (const z of [1, -1]) mk(x, z * RZ * .62);
    if (odd) mk(-RX * .55, 0);
  }
  /* heads and necks */
  const nHeads = clamp(cnt('heads', 1), 1, 7); const head0 = [];
  const neckLen = 9 * neckP, hR = 7.5 * headP, up = clamp(.42 + .13 * neckP, .5, .92), noHead = cnt('heads', 1) === 0;
  for (let i = 0; i < (noHead ? 0 : nHeads); i++) {
    const zz = nHeads === 1 ? 0 : (i - (nHeads - 1) / 2) * Math.max(hR * 2.2, 9);
    const base = [RX * .7, by + RY * .45, zz * .45], end = [base[0] + neckLen * (1 - up) + 2, base[1] + neckLen * up + 2, zz * 1.5];
    o.k(base, end, RZ * .66, RZ * .5 * Math.max(.7, Math.min(1.1, headP)));
    const H = [end[0] + hR * .55, end[1] + hR * .35, end[2]]; head0.push(H);
    o.e(H[0], H[1], H[2], hR * 1.12, hR * .95, hR * .95);
    const sl = 2.2 + 5.2 * snoutP;
    if (snoutP > .05) { o.e(H[0] + hR * .8 + sl * .5, H[1] - hR * .2, H[2], sl, hR * .62, hR * .6); o.e(H[0] + hR * .8 + sl * 1.15, H[1] - hR * .08, H[2], hR * .2, hR * .18, hR * .24); }
    for (const z of [1, -1]) o.e(H[0] + hR * .62, H[1] + hR * .32, H[2] + z * hR * .66, 1.5 * eyeP + .2, 1.7 * eyeP + .2, 1.2 * eyeP + .2);
    const ears = str('ears', 'none'), eN = Math.max(0, cnt('earsN', 2)), eR = earP;
    if (ears !== 'none' && eN) for (const z of (eN === 1 ? [0] : [1, -1])) { const ez = z * hR * .55;
      if (ears === 'pointy') o.n(H[0] - hR * .15, H[1] + hR * .95 + 2.2 * eR, H[2] + ez, 3.3 * eR, 7.5 * eR);
      else if (ears === 'floppy') o.e(H[0] - hR * .1, H[1] + hR * .05, H[2] + z * (hR * .95), 3.2 * eR, 6.4 * eR, 1.6);
      else if (ears === 'round') o.e(H[0] - hR * .2, H[1] + hR * .9, H[2] + ez, 3.7 * eR, 3.7 * eR, 2);
      else if (ears === 'long') o.k([H[0] - hR * .2, H[1] + hR * .6, H[2] + z * hR * .35], [H[0] - 4, H[1] + hR * .6 + 17 * eR, H[2] + z * (hR * .45 + 1.2)], 2.8, 1.5);
      else if (ears === 'big') o.e(H[0] - hR * .3, H[1] + hR * .1, H[2] + z * (hR + 4.5 * eR), 5.5 * eR, 8 * eR, 1.5);
      else if (ears === 'tufts') { o.n(H[0] - 1, H[1] + hR + 2.5, H[2] + ez, 2.2, 5.5); }
    }
    const hornS = str('horns', 'none'), hN = cnt('hornsN', hornS === 'unicorn' ? 1 : 2);
    if (hornS !== 'none') {
      if (hornS === 'unicorn') o.k([H[0] + hR * .45, H[1] + hR * .75, H[2]], [H[0] + hR * .45 + 8 * hornP, H[1] + hR * .75 + 17 * hornP, H[2]], 2.6, .25);
      else for (const z of (hN === 1 ? [0] : [1, -1])) { const hz = z * hR * .5;
        if (hornS === 'small' || hornS === 'knobs') o.n(H[0] - hR * .1, H[1] + hR * .95 + 2 * hornP, H[2] + hz, 1.8 * hornP + .4, 5 * hornP);
        else if (hornS === 'antlers') { const b = [H[0] - hR * .2, H[1] + hR * .85, H[2] + z * hR * .4], m = [b[0] - 3, b[1] + 9 * hornP, b[2] + z * 5 * hornP], t = [m[0] - 2, m[1] + 9 * hornP, m[2] + z * 4 * hornP]; o.k(b, m, 1.5, 1.2); o.k(m, t, 1.2, .3); o.k([m[0], m[1] - 2, m[2]], [m[0] + 5 * hornP, m[1] + 5 * hornP, m[2] + z * 2], 1, .25); o.k([t[0], t[1] - 3, t[2]], [t[0] - 5 * hornP, t[1] + 3 * hornP, t[2] + z * 3], .9, .25); }
        else if (hornS === 'trike') { o.k([H[0] + hR * .8, H[1] + hR * .6, H[2] + z * hR * .5], [H[0] + hR * .8 + 11 * hornP, H[1] + hR * .6 + 3 * hornP, H[2] + z * hR * .7], 1.9, .25); }
        else { const b = [H[0] - hR * .1, H[1] + hR * .8, H[2] + z * hR * .5], m = [b[0] - 4 * hornP, b[1] + 6 * hornP, b[2] + z * 5 * hornP], t = [m[0] - 9 * hornP, m[1] + 6 * hornP, m[2] + z * 4 * hornP * (hornS === 'spiral' ? -.4 : 1)]; o.k(b, m, 2.2 * Math.min(hornP, 1.4), 1.6); o.k(m, t, 1.6, .25); }
      }
      if (hornS === 'trike') { o.k([H[0] + hR * 1.3, H[1] + hR * .15, H[2]], [H[0] + hR * 1.3 + 7, H[1] + hR * .15 + 6, H[2]], 2, .25); o.e(H[0] - hR * .7, H[1] + hR * .45, H[2], 1.8, hR * 1.5, hR * 1.7); }
    }
    if (cnt('mane', 0)) { const lion = (bp.subject && /lion/.test(bp.subject.word || '')) || neckP < 1.3; if (lion && i === 0) for (let m = 0; m < 9; m++) { const a = (m / 9) * TAU; o.e(H[0] - hR * .5, H[1] + Math.cos(a) * (hR * 1.05), H[2] + Math.sin(a) * (hR * 1.15), 4.6, 4.6, 4.6); } else for (let m = 0; m < 5; m++) { const t = m / 4; o.e(base[0] + (end[0] - base[0]) * t - 3.2, base[1] + (end[1] - base[1]) * t + RZ * .55, 0, 2.8, 3.6, 1.8); } }
    const tk = cnt('trunk', 0); if (tk && i === 0) { const S = [H[0] + hR * .9, H[1] - hR * .35, 0], tr = 3.6 * hR / 7.5; o.chain([[S[0], S[1], 0, tr], [S[0] + 4, S[1] - 5, 0, tr * .88], [S[0] + 5, S[1] - 12, 0, tr * .72], [S[0] + 2, S[1] - 19 * tk * pr('trunk'), 0, tr * .58]]); }
    if (cnt('tusks', 0) && i === 0) for (const z of [1, -1]) o.k([H[0] + hR * .45, H[1] - hR * .65, z * hR * .62], [H[0] + hR * 1.1 + 7, H[1] - hR * .8 - 1.5, z * hR * .95], 1.5, .3);
  }
  const top = head0.length ? Math.max(...head0.map((h) => h[1] + hR)) : by + RY;
  /* tail */
  const tl = str('tail', 'none'), T0 = [-RX * .95, by + RY * .12, 0];
  if (tl === 'long') {
    // A long animal tail should read as a soft curved tail, not a straight tapered spike.
    const tip = [T0[0] - 5 * tailP, T0[1] + 19 * tailP, 0];
    o.chain([
      [...T0, 2.8],
      [T0[0] - 6 * tailP, T0[1] + 2 * tailP, 0, 2.6],
      [T0[0] - 10 * tailP, T0[1] + 7 * tailP, 0, 2.3],
      [T0[0] - 11 * tailP, T0[1] + 13 * tailP, 0, 2.0],
      [T0[0] - 8 * tailP, T0[1] + 17 * tailP, 0, 1.7],
      [...tip, 1.45],
    ]);
    o.e(tip[0], tip[1], tip[2], 1.5, 1.5, 1.5);
  }
  else if (tl === 'short') o.e(T0[0] - 3, T0[1] + 1, 0, 3.2 * tailP, 3 * tailP, 3 * tailP);
  else if (tl === 'pom') o.e(T0[0] - 3, T0[1] + 2, 0, 4.6 * tailP, 4.6 * tailP, 4.6 * tailP);
  else if (tl === 'curl') { o.e(T0[0] - 3, T0[1] + 2, 0, 2.2, 2.2, 2.2); o.e(T0[0] - 5, T0[1] + 5, 1.6, 2, 2, 2); o.e(T0[0] - 3, T0[1] + 7, 1.2, 1.8, 1.8, 1.8); }
  else if (tl === 'fluffy') { for (let m = 0; m < 4; m++) o.e(T0[0] - 6 - m * 5 * tailP, T0[1] + 2 + m * 4 * tailP, 0, (3 + m * 1.6) * 1, (3.6 + m * 1.8) * 1, 3 + m * 1.6); }
  else if (tl === 'spade' || tl === 'forked') { const tp = [[...T0, 5], [T0[0] - 14 * tailP, T0[1] - 2, 0, 4.2], [T0[0] - 28 * tailP, T0[1] - 5, 0, 3], [T0[0] - 40 * tailP, T0[1] - 4, 0, 1.8]]; o.chain(tp); const e = tp[3]; if (tl === 'spade') { o.w([e[0] + 2, e[1], 0], [e[0] - 7, e[1], 7], [e[0] - 13, e[1], 0], 1.8); o.w([e[0] + 2, e[1], 0], [e[0] - 7, e[1], -7], [e[0] - 13, e[1], 0], 1.8); } else { o.k(e, [e[0] - 9, e[1] + 1, 7], 1.6, .4); o.k(e, [e[0] - 9, e[1] + 1, -7], 1.6, .4); } }
  /* wings, hump, shell, spikes, stripes of plates */
  const nW = cnt('wings', 0); if (nW) wings(o, [RX * .12, by + RY * .8, RZ * .45], nW, pr('wing'), 1, 1, 1);
  if (cnt('hump', 0)) o.e(-RX * .05, by + RY * 1.05, 0, RX * .32, RY * .85, RZ * .7);
  if (shell) { o.e(0, by + RY * .45, 0, RX * 1.05, RY * 1.55, RZ * 1.2); o.e(0, by - RY * .15, 0, RX * 1.12, RY * .5, RZ * 1.28); }
  const sp = cnt('spikes', 0); for (let i = 0; i < sp; i++) { const x = RX * .62 - (i / Math.max(1, sp - 1)) * RX * 1.5; const yy = by + RY * Math.sqrt(Math.max(.1, 1 - (x / RX) ** 2)); o.n(x, yy + 1.6, 0, 2.1, 6.2); }
  if (cnt('fins', 0) || cnt('dorsal', 0)) o.w([RX * .3, by + RY * .7, 0], [-RX * .3, by + RY * .9, 0], [-RX * .1, by + RY + 12, 0], 1.6);
  if(head0.length) {
    const H=head0[0];
    for(const z of [-1,1]) {
      o.e(H[0]+hR*.78,H[1]+hR*.2,z*hR*.7,1.55,1.8,1.25);
      o.e(H[0]+hR*.9,H[1]+hR*.2,z*hR*.79,.72,.9,.65);
      o.k([H[0]+hR*.5,H[1]+hR*.55,z*hR*.48],[H[0]+hR*.98,H[1]+hR*.58,z*hR*.58],.8,.6);
    }
    o.e(H[0]+hR*1.14,H[1]-hR*.18,0,1.7,1.4,1.9);
    o.k([H[0]+hR*.9,H[1]-hR*.62,-hR*.22],[H[0]+hR*1.18,H[1]-hR*.7,0],.7,.5);
    o.k([H[0]+hR*1.18,H[1]-hR*.7,0],[H[0]+hR*.9,H[1]-hR*.62,hR*.22],.7,.5);
  }
  o.A = { head: head0[0] || [RX * .9, by + RY, 0], hr: hR, headTop: head0[0] ? [head0[0][0] - hR * .2, head0[0][1] + hR * .9, 0] : [0, by + RY, 0], back: [0, by + RY, 0], side: RZ + 3, hand: [RX * 1.15, by, RZ * 1.6], top, front: RX * 1.1, backX: -RX, backY: by, rx: RX, rz: RZ, mouth: head0[0] ? [head0[0][0] + hR * 1.8, head0[0][1] - hR * .5, 0] : [RX, by, 0], radius: Math.max(RX * 1.1, 16), neck: head0[0] ? [(RX * .7 + head0[0][0]) / 2, (by + head0[0][1]) / 2, 0] : [0, by, 0], needsBase: nLegs < 3 };
}

/* ---------- people and upright creatures ---------- */
function upright(o, bp, M) {
  const { cnt, str, pr } = M; const T = M.T;
  const bulk = pr('bulk'), hgt = pr('hgt'), headP = pr('head'), legP = pr('leg'), armP = pr('arm'), eyeP = pr('eye');
  const dino = (M.PRE.snout || 0) >= 1.3 && str('tail', 'none') !== 'none', fishtail = cnt('fishtail', 0);
  const TW = 9.5 * bulk, TD = 7 * bulk, TY = 13.5 * hgt, legH = fishtail ? 6 : 17 * legP * Math.pow(hgt, .4);
  const ty = legH + TY * .95;
  const lean = dino ? 1 : 0;
  if (dino) { o.s(4, ty + 2, 0, TW * 1.5, TY * .95, TD * 1.25); o.s(-8, ty - 1, 0, TW * 1.3, TY * .9, TD * 1.2); } else { o.s(0, ty, 0, TW, TY, TD); o.s(0, ty - TY * .35, 0, TW * 1.06, TY * .72, TD * 1.06); }
  /* legs */
  if (fishtail) { const pts = [[0, ty - TY * .6, 0, TW * .95], [-5, ty - TY * 1.3, 0, TW * .75], [-13, 7, 0, TW * .5], [-21, 5, 0, TW * .38]]; o.chain(pts); o.w([-21, 5, 0], [-33, 14, 11], [-29, 5, 0], 1.7); o.w([-21, 5, 0], [-33, 14, -11], [-29, 5, 0], 1.7); o.w([-21, 5, 0], [-33, -0.5, 9], [-29, 5, 0], 1.7); }
  else if (bp.ridingRole) {
    /* Seated rider: bent thighs straddle the mount and the lower legs hang down its sides. */
    const seatY = ty - TY * .6, lw = TD * .58;
    for (const z of [1, -1]) {
      const hip = [0, seatY, z * lw * .45];
      const knee = [8, seatY - 5, z * (lw + 5.5)];
      const ankle = [5, seatY - 15, z * (lw + 8)];
      o.limb(hip, knee, TW * .34, TW * .3);
      o.limb(knee, ankle, TW * .29, TW * .23);
      o.e(ankle[0] + 1.4, ankle[1] - .8, ankle[2], TW * .35, 2, TW * .28);
    }
  } else for (const z of [1, -1]) { const hx = dino ? -3 : 0, lw = TD * .58 * (dino ? 1.25 : 1), footY = bp.flags.flying ? ty - TY * .95 : 2.6; o.limb([hx, ty - TY * .6, z * lw], [hx + (dino ? 1 : 0), footY, z * lw * (bp.flags.flying ? .72 : 1)], TW * .38 * (dino ? 1.5 : 1), TW * .3 * (dino ? 1.1 : 1)); o.e(hx + 3.4, footY - .2, z * lw * (bp.flags.flying ? .72 : 1), TW * .62 * (dino ? 1.1 : 1), 2.6, TW * .4); }
  /* head */
  const HR = 7.8 * headP; const neckTop = ty + TY * .9 + (dino ? 2 : 0);
  const hx = dino ? TW * 1.7 : 0, hy = neckTop + HR * (dino ? 1.1 : .75);
  if (dino) o.k([TW * 1.0, ty + TY * .5, 0], [hx - 2, hy - 2, 0], TW * .6, HR * .55);
  o.s(hx, hy, 0, HR * (dino ? 1.2 : 1), HR * (dino ? .95 : 1.04), HR);
  const sn = M.PRE.snout || str('snoutN', 0) || 0; if (sn > .05) { const sl = 3 + 6 * sn; o.e(hx + HR * .8 + sl * .5, hy - HR * .2, 0, sl, HR * .5, HR * .52); if (dino) for (let i = 0; i < 5; i++) for (const z of [1, -1]) o.n(hx + HR * .7 + i * 2.6, hy - HR * .52, z * HR * .38, .7, 2.2); }
  for (const z of [1, -1]) o.e(hx + HR * (dino ? .85 : .85), hy + HR * .22, z * HR * .46, 1.6 * eyeP + .1, 1.9 * eyeP + .1, 1.3 * eyeP + .1);
  const ears = str('ears', 'none'); if (ears !== 'none') for (const z of [1, -1]) { if (ears === 'round') o.e(hx - 1, hy + HR * .86, z * HR * .72, 3.4, 3.4, 2); else if (ears === 'pointy') o.n(hx - 1, hy + HR + 2, z * HR * .6, 3, 7); else if (ears === 'long') o.k([hx - 1, hy + HR * .7, z * HR * .4], [hx - 3, hy + HR + 14, z * HR * .5], 2.5, 1.4); else if (ears === 'floppy') o.e(hx - 1, hy, z * (HR + .8), 3, 6, 1.5); else if (ears === 'big') o.e(hx - 1, hy + HR * .2, z * (HR + 4), 5, 7, 1.5); }
  const hornS = str('horns', 'none'); if (hornS !== 'none') for (const z of [1, -1]) o.k([hx, hy + HR * .8, z * HR * .5], [hx - 3, hy + HR + 8, z * (HR * .9 + 4)], 1.9, .3);
  if (cnt('antenna', 0)) for (let i = 0; i < Math.min(2, cnt('antenna', 1)); i++) { const z = cnt('antenna', 1) === 1 ? 0 : i ? -1 : 1; o.k([hx - 1, hy + HR * .9, z * HR * .35], [hx - 1, hy + HR + 10, z * (HR * .35 + 2)], .9, .8); o.e(hx - 1, hy + HR + 11.5, z * (HR * .35 + 2), 1.9, 1.9, 1.9); }
  if (cnt('beard', 0)) { o.e(hx + HR * .55, hy - HR * .85, 0, HR * .55, HR * 1.05, HR * .75); o.k([hx + HR * .5, hy - HR * 1.4, 0], [hx + HR * .5, hy - HR * 2.6, 0], HR * .55, .6); }
  /* arms */
  const nArms = clamp(cnt('arms', 2), 0, 8), aLen = 14.5 * armP * (dino ? .45 : 1);
  const hands = [];
  for (let i = 0; i < nArms; i++) {
    const side = i % 2 ? -1 : 1, row = Math.floor(i / 2);
    const sy = ty + TY * .6 - row * 4, sx = dino ? TW * 1.2 : 0;
    /* Anchor the shoulder inside the upper torso, then let the upper and lower
       arm emerge gradually along the side. The elbow bend keeps the silhouette
       human while avoiding a straight, detached capsule on either side. */
    // Keep both arms nested into the torso. The earlier outward elbow/wrist
    // coordinates made the limbs look like detached tapered pods in the preview.
    const innerDepth = dino ? TW * .72 : TD * .42;
    /* Keep wrists outside the torso's actual side surface. The old TD*.96
       endpoint was still inside the torso ellipsoid, hiding hands and held items. */
    const outerDepth = dino ? TW * 1.02 : TD + 5.5;
    const armsOut = /\b(t-?pose|arms?\s+(?:stretched|extended|out|wide|straight)|hands?\s+(?:stretched|extended|out)|outstretched\s+arms?|reaching\s+out|spread\s+arms?)\b/.test(bp.raw || '');
    const shoulder = [sx + .2, sy, side * innerDepth];
    const elbow = bp.fightingRole
      ? [sx + (row ? 7 : 10), sy + (row ? 6 : -1), side * (innerDepth + (outerDepth - innerDepth) * .65)]
      : armsOut
        ? [sx + 1.2 + row * .6, sy - 1.2, side * (TD + 3.2)]
        : [sx + 1.2 + row * .6, sy - aLen * .4, side * (innerDepth + (outerDepth - innerDepth) * .65)];
    const wrist = bp.fightingRole
      ? [sx + (row ? 10 : 17), sy + (row ? 10 : -4), side * outerDepth]
      : armsOut
        ? [sx + 2.1 + row * .6, sy - .4, side * (TD + aLen + 3.5)]
        : [sx + 2.1 + row * .6, sy - aLen * .82, side * outerDepth];
    o.e(shoulder[0], shoulder[1], shoulder[2], 2.2, 2.5, 2.2);
    o.limb(shoulder, elbow, 2.0, 1.75);
    o.limb(elbow, wrist, 1.75, 1.45);
    o.e(wrist[0], wrist[1] - .4, wrist[2], 1.5, 1.65, 1.5);
    hands.push(wrist);
  }
  /* tail / wings / extras */
  const tl = str('tail', 'none'); if (tl !== 'none') { const base = [-TW * (dino ? 2.1 : .9), ty - TY * .5, 0]; const L = dino ? 3 : 1.1; o.chain([[...base, 4.2], [base[0] - 10 * L, base[1] - 1, 0, 3.4], [base[0] - 20 * L, base[1] + (dino ? -1 : 3), 0, 2.6], [base[0] - 29 * L, base[1] + (dino ? 1 : 8), 0, 1.6]]); }
  const nW = cnt('wings', 0); if (nW) wings(o, [-1, ty + TY * .6, TD * .5], nW, pr('wing') * .85, 1, 1, 1);
  if (cnt('hat', 0) || typeof M.PRE.hat === 'string') bp.acc.unshift({ kind: 'hat', style: typeof M.T.hat === 'string' ? M.T.hat : M.PRE.hat, cnt: 1, adj: [], at: 'top', name: 'hat', auto: true });
  if (cnt('helmet', 0)) bp.acc.unshift({ kind: 'helmet', style: M.PRE.helmet, cnt: 1, adj: [], at: 'top', auto: true });
  if (M.PRE.cape || cnt('cape', 0)) bp.acc.unshift({ kind: 'cape', cnt: 1, adj: [], at: 'back', auto: true });
  if (M.PRE.sword || T.sword) bp.acc.unshift({ kind: 'sword', cnt: 1, adj: [], at: 'hand', auto: true });
  if (M.PRE.shield || T.shield) bp.acc.unshift({ kind: 'shield', cnt: 1, adj: [], at: 'hand2', auto: true });
  if ((M.PRE.staff || T.staff) && !bp.acc.some((a) => a.kind === 'wand')) bp.acc.unshift({ kind: 'staff', cnt: 1, adj: [], at: 'hand', auto: true });
  if (M.PRE.pack) bp.acc.unshift({ kind: 'pack', cnt: 1, adj: [], at: 'back', auto: true });
  if (M.PRE.hood) bp.acc.unshift({ kind: 'hood', cnt: 1, adj: [], at: 'top', auto: true });
  /* Facial and hand details are deliberately raised, rounded and fused for reliable printing. */
  for(const z of [-1,1]) {
    o.e(hx+HR*.88,hy+HR*.2,z*HR*.5,1.35,1.55,1.15);
    o.e(hx+HR*.98,hy+HR*.22,z*HR*.56,.62,.82,.55);
    o.k([hx+HR*.58,hy+HR*.49,z*HR*.38],[hx+HR*1.0,hy+HR*.52,z*HR*.48],.75,.6);
  }
  o.e(hx+HR*1.05,hy-HR*.1,0,1.35,1.55,1.4);
  o.k([hx+HR*.94,hy-HR*.48,-HR*.24],[hx+HR*1.13,hy-HR*.56,0],.72,.55);
  o.k([hx+HR*1.13,hy-HR*.56,0],[hx+HR*.94,hy-HR*.48,HR*.24],.72,.55);
  for(const wrist of hands) {
    o.e(wrist[0]+.8,wrist[1]-.4,wrist[2],2.1,2.2,2.0);
    for(let j=-1;j<=1;j++) o.k([wrist[0]+1,wrist[1]-.8,wrist[2]+j*1.1],[wrist[0]+2.3,wrist[1]-2.6,wrist[2]+j*1.45],.72,.48);
  }
  const magical = M.PRE.hat === 'wizard' || !!M.PRE.staff || /wizard|mage|witch|sorcer|warlock|enchanter|conjurer|necromancer|spellcaster/.test((bp.subject && bp.subject.word) || '');
  if(magical) {
    /* Layered flared robe, hem piping, waist sash and robe clasp. */
    o.lathe(0,0,[[2,TW*1.58],[7,TW*1.5],[15,TW*1.28],[ty*.58,TW*.98]],5);
    o.ring(0,3.8,0,TW*1.53,1.2,20,'xz',1.2);
    o.ring(0,ty*.58,0,TW*.99,1.15,18,'xz',1.15);
    o.ring(0,neckTop+1,0,HR*.95,1.15,14,'xz',1.15);
    o.e(TW*.97,ty*.61,0,2.6,3.0,1.7);
    for(let i=0;i<4;i++) o.e(TW*.92,ty*.48+i*3.6,0,1.15,1.35,1.0);
    for(const z of [-1,1]) {
      o.ring(hands[z===1?0:1]?.[0]||0,(hands[z===1?0:1]?.[1]||ty-8),hands[z===1?0:1]?.[2]||z*TD,2.1,.7,8,'xz',.7);
      for(let i=0;i<3;i++) o.k([0,ty*.42+i*4,z*TD*.92],[0,ty*.42+i*4+2,z*(TD*1.02)],.55,.45);
    }
  }
  o.A = { head: [hx, hy, 0], hr: HR, mouth: [hx + HR * 1.05, hy - HR * .38, 0], seat: [0, ty - TY * .6, 0], headTop: [hx - 1, hy + HR * .95, 0], back: [-TW * .9, ty, 0], side: TW + 3, hand: hands[0] || [4, ty - 6, TW + 6], hand2: hands[1] || [4, ty - 6, -(TW + 6)], top: hy + HR, rx: TW, rz: TD, backX: -TD * 1.2, backY: ty, front: hx + HR * 1.4, radius: Math.max(TW * 2.4, 14), neck: [hx * .5, neckTop, 0], needsBase: true, torsoY: ty, torsoR: TW, torsoZ: TD, ground: 0 };
}

/* ---------- birds ---------- */
function bird(o, bp, M) {
  const { cnt, str, pr } = M; const birdKind=(bp.subject&&bp.subject.species)||((bp.subject&&bp.subject.word)||'');
  const owl = birdKind === 'owl', peacock = birdKind === 'peacock';
  const stand = cnt('upright', 0), bulk = pr('bulk'), headP = pr('head'), neckP = pr('neck'), legP = pr('leg'), beakP = pr('beak'), eyeP = pr('eye');
  const legH = 11 * legP; const RX = (stand ? 9.5 : owl ? 14 : 13) * pr('len') * bulk, RY = (stand ? 15 : owl ? 13.5 : 9.5) * bulk * pr('hgt'), RZ = (stand ? 9.5 : owl ? 10 : 8.5) * bulk; const by = legH + RY * .9;
  o.s(0, by, 0, RX, RY, RZ);
  const hr = 6.5 * headP, nl = stand ? 1.5 : 7 * neckP; let H;
  if (stand || owl) { H = [RX * (owl ? .28 : .35), by + RY * (owl ? .72 : .95) + hr * (owl ? .72 : .7), 0]; o.e(RX * .15, by + RY * (owl ? .42 : .65), 0, RX * (owl ? .78 : .85), RY * (owl ? .62 : .5), RZ * .9); } else { const base = [RX * .75, by + RY * .45, 0]; const pts = [[...base, RZ * .62]]; const n = Math.max(1, Math.round(neckP * 2)); for (let i = 1; i <= n; i++) { const t = i / n; pts.push([base[0] + 3 + Math.sin(t * Math.PI) * 4, base[1] + t * nl * 1.05, 0, RZ * (.62 - .2 * t)]); } o.chain(pts); const e = pts[pts.length - 1]; H = [e[0] + hr * .6, e[1] + hr * .5, 0]; }
  o.e(H[0], H[1], H[2], hr * 1.1, hr, hr);
  const bl = 5 * beakP * (M.PRE.beak || 1); o.k([H[0] + hr * .8, H[1] - hr * .1, 0], [H[0] + hr * .8 + bl, H[1] - hr * .35, 0], 2.3, .5); o.k([H[0] + hr * .8, H[1] - hr * .5, 0], [H[0] + hr * .8 + bl * .7, H[1] - hr * .5, 0], 1.5, .5);
  for (const z of [1, -1]) o.e(H[0] + hr * .6, H[1] + hr * .3, z * hr * .78, 1.3 * eyeP, 1.5 * eyeP, 1.1 * eyeP);
  if (cnt('crest', 0)) for (let i = 0; i < 3; i++) o.e(H[0] - 1 - i * 1.4, H[1] + hr * .9 + i * (i === 1 ? 1 : .3), 0, 1.5, 2.8 - i * .4, 1.2);
  if (str('ears', 'none') === 'tufts') for (const z of [1, -1]) o.n(H[0] - 1, H[1] + hr + 1.8, z * hr * .6, 1.8, 5);
  const nW = cnt('wings', 2), flying = bp.flags.wings || nW > 2 || /flying|soaring|flight/.test(bp.raw || '');
  if (flying) wings(o, [RX * .1, by + RY * .45, RZ * .7], Math.max(2, nW), pr('wing') * .8, 1, 1.2, .7);
  else for (const z of [1, -1]) {
    if(owl) {
      o.e(-RX*.12,by+RY*.05,z*RZ*.78,RX*.42,RY*.5,RZ*.22);
      for(let feather=0;feather<5;feather++) {
        const x=RX*.12-feather*RX*.13, y=by+RY*.22-feather*2;
        o.k([x,y,z*RZ*.82],[x-RX*.35,y-RY*.42-feather,z*(RZ+2.8)],1.35,.45);
      }
    } else o.e(-RX * .1, by + (stand ? -1 : RY * .1), z * (RZ * (stand ? .93 : .78)), RX * (stand ? .5 : .72), RY * (stand ? .62 : .6), stand ? 1.5 : RZ * .36);
  }
  const tl = owl ? 'short' : str('tail', 'fan');
  if (peacock) {
    /* The peacock fan is arranged in the visible side plane, not hidden along depth. */
    for (let i = -4; i <= 4; i++) {
      const a=i/4*1.12, x=-RX-8-Math.cos(a)*14, y=by+4+Math.sin(a)*17;
      o.k([-RX*.82,by-2,0],[x,y,0],1.7,.55);
      o.k([x,y,0],[x-2,y+2,0],.85,.3);
      o.e(x-1.2,y+1,0,2.0,2.8,1.15);
      o.e(x-1.65,y+1.2,0,1.2,1.8,.9);
      o.ring(x-1.9,y+1.2,0,1.7,.42,12,'xy',.42);
    }
  } else if (tl === 'fan') {
    for (let i = -2; i <= 2; i++) o.k([-RX * .85, by - RY * (stand ? .5 : 0), i * 1], [-RX - 12, by + (stand ? -RY * .6 : 2) + (2 - Math.abs(i)) * .6, i * 3.6], 2.1, .6);
  } else o.n(-RX - 1.5, by - RY * .3, 0, 2.6, 5);
  const nl2 = M.PRE.leg || 1; for (const z of [1, -1]) { o.limb([RX * .05, by - RY * .6, z * RZ * .4], [RX * .12, 1.6, z * RZ * .4], 1.6, 1.2); o.e(RX * .3, 1.2, z * RZ * .4, 4.2, 1.2, 2.3); }
  if(birdKind==='penguin') {
    o.e(RX*.56,by,0,RX*.42,RY*.75,RZ*.45);
    for(const z of [-1,1]) {
      o.w([RX*.1,by+RY*.42,z*RZ*.7],[-RX*.65,by-RY*.35,z*(RZ+7)],[RX*.2,by-RY*.28,z*RZ*.7],1.8);
      o.w([RX*.05,by-RY*.68,z*RZ*.32],[RX*.48,by-RY*.68,z*RZ*.7],[RX*.32,by-RY*.9,z*RZ*.65],1.6);
    }
  } else if(birdKind==='duck'||birdKind==='goose'||birdKind==='swan') {
    o.e(H[0]+hr*1.05,H[1]-hr*.25,0,hr*.65,2.0,hr*.32);
    o.k([H[0]+hr*.4,H[1]-hr*.55,0],[H[0]+hr*1.55,H[1]-hr*.55,0],.6,.45);
  } else if(birdKind==='eagle'||birdKind==='hawk'||birdKind==='falcon') {
    o.k([H[0]+hr*.72,H[1]-hr*.12,0],[H[0]+hr*1.22,H[1]-hr*.7,0],2.0,.55);
    for(const z of [-1,1]) o.k([H[0]+hr*.5,H[1]+hr*.58,z*hr*.72],[H[0]+hr*1.0,H[1]+hr*.7,z*hr*.76],1.0,.65);
    for(const z of [-1,1]) for(let j=0;j<3;j++) o.k([RX*.1,3,z*RZ*.4+j*1.2],[RX*.25,1.2,z*RZ*.4+j*1.2],.9,.3);
  } else if(birdKind==='parrot') {
    o.k([H[0]+hr*.72,H[1]-hr*.1,0],[H[0]+hr*1.25,H[1]-hr*.55,0],2.5,.5);
    o.n(H[0]-hr*.3,H[1]+hr*1.15,0,2.1,7);
  } else if(birdKind==='flamingo') {
    o.k([RX*.55,by+RY*.5,0],[RX*.72,by+RY+14,0],2.8,2.0);
    o.k([RX*.72,by+RY+14,0],[RX*.9,by+RY+25,0],2.0,1.5);
    for(const z of [-1,1]) o.k([RX*.05,by-RY*.55,z*RZ*.35],[RX*.05,2,z*RZ*.35],1.4,1.0);
  }
  /* Layer individual wing feathers and tail quills so the bird does not look like a smooth oval. */
  for(const z of [-1,1]) {
    for(let i=0;i<4;i++) {
      const x=RX*.34-i*RX*.28, y=by-RY*.15+(i%2)*2;
      if (owl) o.k([x,y,z*RZ*.72],[x-RX*.2,y-7-i*1.1,z*(RZ+3.5)],1.35,.42);
      else o.w([x,y,z*RZ*.78],[x-RX*.24,y-5,z*(RZ+8+i*1.2)],[x-RX*.05,y+5,z*RZ*.82],1.25);
    }
    for(let i=0;i<3;i++) o.k([H[0]-hr*.2-i*1.5,H[1]-hr*.8,z*hr*.4],[H[0]-hr*.8-i*2,H[1]-hr*.2,z*hr*.75],.95,.55);
    o.e(H[0]+hr*.92,H[1]+hr*.28,z*hr*.82,1.7,1.9,1.3);
  }
  if(owl) {
    o.k([H[0]+hr*.72,H[1]-hr*.18,0],[H[0]+hr*1.02,H[1]-hr*.88,0],1.8,.18);
    for(const z of [-1,1]) {
      const eyeZ=z*hr*.46, eyeX=H[0]+hr*.98;
      /* Forward-facing raised facial disks, eye rims, pupils and brow ridges. */
      o.e(H[0]+hr*.62,H[1],z*hr*.46,2.2,hr*.72,hr*.58);
      /* A shallow socket keeps the eye ring defined instead of blending into a round bump. */
      o.cut('s',eyeX-.45,H[1],eyeZ,2.0,2.15,1.8);
      o.ring(eyeX,H[1],eyeZ,hr*.31,.68,14,'yz',.68);
      o.e(eyeX-.35,H[1],eyeZ,1.05,1.15,.95);
      o.k([H[0]+hr*.65,H[1]+hr*.43,eyeZ-z*hr*.1],[H[0]+hr*1.12,H[1]+hr*.58,eyeZ],1.1,.6);
      o.n(H[0]-1,H[1]+hr+1.2,z*hr*.55,1.6,3.6);
      o.k([H[0]-1,H[1]+hr*.82,z*hr*.55],[H[0]-2,H[1]+hr*1.1,z*hr*.68],1.0,.35);
      /* Short cheek feather tufts and overlapping breast plumage. */
      for(let feather=0;feather<4;feather++) {
        o.k([H[0]+hr*.35,H[1]-hr*.18-feather*1.4,z*hr*.65],
            [H[0]+hr*.05-feather*.8,H[1]-hr*.48-feather*1.9,z*hr*1.0],.8,.32);
      }
    }
    for(let row=0;row<3;row++) for(let col=0;col<4;col++) {
      const x=RX*.38-col*RX*.16, y=by-RY*.1-row*2.2;
      o.e(x,y,(col%2?1:-1)*RZ*.74,1.5,1.25,.8);
    }
    for(const z of [-1,1]) {
      o.k([RX*.18,2,z*RZ*.4],[RX*.22,1,z*(RZ*.4+2)],.9,.45);
      o.k([RX*.22,1,z*(RZ*.4+2)],[RX*.32,1.4,z*(RZ*.4+4)],.7,.3);
    }
  }
  if(peacock) {
    for(let row=0;row<3;row++) for(let col=0;col<5;col++) {
      const x=-RX*.25-col*RX*.12, z=(col-2)*RZ*.2, y=by+RY*.35-row*2.1;
      o.e(x,y,z,1.25,1.55,1.0);
    }
  }
  o.A = { head: H, hr, headTop: [H[0] - 1, H[1] + hr * .9, 0], back: [-RX * .2, by + RY * .9, 0], side: RZ + 2, hand: [RX * .5, by - RY * .2, RZ + 8], top: H[1] + hr, front: H[0] + hr + bl, rx: RX, rz: RZ, backX: -RX, backY: by, radius: Math.max(RX * 1.25, 14), mouth: [H[0] + hr * .8 + bl, H[1] - hr * .35, 0], needsBase: true, torsoY: by, torsoR: RZ, neck: [H[0] - hr, H[1] - hr, 0] };
}

/* ---------- fish and sea creatures ---------- */
function fish(o, bp, M) {
  const { cnt, str, pr } = M; const fishKind=(bp.subject&&bp.subject.species)||((bp.subject&&bp.subject.word)||'');
  const RX = (fishKind==='opah' ? 17 : 21) * pr('len'), RY = (fishKind==='opah' ? 14.5 : 9.5) * pr('bulk') * pr('hgt'), RZ = (fishKind==='opah' ? 7.6 : 6.2) * pr('bulk'), by = 13 + RY;
  o.e(0, by, 0, RX, RY, RZ); o.e(RX * .5, by - .5, 0, RX * .6, RY * .88, RZ * .9); o.e(-RX * .55, by, 0, RX * .55, RY * .7, RZ * .7);
  const sn = pr('snout'); if (sn > 1) o.e(RX * 1.05, by - 1, 0, RX * .28 * sn, RY * .38, RZ * .45);
  for (const z of [1, -1]) { o.e(RX * .68, by + RY * .25, z * RZ * .78, 1.8, 2, 1.4); o.w([RX * .2, by - RY * .5, z * RZ * .6], [-RX * .1, by - RY * 1.2, z * (RZ + 9)], [-RX * .1, by - RY * .35, z * RZ * .7], 1.5); }
  const tf = str('tail', 'fin'); const tx = -RX * 1.0;
  if (fishKind==='opah') {
    o.k([tx+5,by,0],[tx-4,by,0],2.0,1.35);
    for(const z of [-1,1]) {
      o.w([tx-3,by,0],[tx-13,by+6,z*7],[tx-11,by,z*1.5],1.8);
      o.w([tx-3,by,0],[tx-13,by-6,z*7],[tx-11,by,z*1.5],1.8);
    }
  } else if (tf === 'fluke') { for (const z of [1, -1]) o.w([tx + 3, by, 0], [tx - 14, by + 3, z * 17], [tx - 6, by - 1, z * 2], 1.7); o.k([tx + RX * .4, by, 0], [tx - 6, by + 2, 0], RY * .45, 2.5); }
  else { o.w([tx + 4, by, 0], [tx - 16, by + 16, 0], [tx - 10, by, 0], 1.7); o.w([tx + 4, by, 0], [tx - 16, by - 16, 0], [tx - 10, by, 0], 1.7); o.k([tx + 8, by, 0], [tx - 6, by, 0], 2.5, 2); }
  const dr = pr('dorsal') || 1; o.w([RX * .35, by + RY * .8, 0], [-RX * .25, by + RY * .9, 0], [-RX * .05, by + RY + (fishKind==='opah' ? 5 : 13) * dr, 0], 1.7);
  o.k([0, 2, 0], [0, by - RY * .5, 0], 3.2, 2.4); /* support rod to the base so it can stand */
  if(fishKind==='opah') {
    /* Opah (moonfish): deep, laterally compressed disc with tall dorsal/anal fins,
       broad pectorals, a narrow caudal peduncle and a forked crescent tail. */
    o.e(-RX*.04,by,0,RX*.98,RY*1.03,RZ*1.32);
    o.e(RX*.12,by+RY*.08,0,RX*.82,RY*.92,RZ*1.18);
    o.k([RX*.72,by+RY*.02,0],[RX*1.02,by,0],1.8,1.1);
    o.e(RX*.98,by,0,2.6,2.1,2.4);
    o.w([RX*.18,by+RY*.68,0],[-RX*.28,by+RY*.82,0],[-RX*.02,by+RY*1.16,0],1.8);
    o.w([-RX*.2,by+RY*.66,0],[-RX*.55,by+RY*.84,0],[-RX*.42,by+RY*1.12,0],1.5);
    o.w([RX*.18,by-RY*.68,0],[-RX*.3,by-RY*.82,0],[-RX*.08,by-RY*1.16,0],1.6);
    o.w([-RX*.5,by-RY*.2,0],[-RX*.95,by-RY*.48,0],[-RX*.82,by+RY*.42,0],1.6);
    for(const z of [-1,1]) {
      o.w([RX*.05,by+RY*.05,z*RZ*.82],[RX*.5,by-RY*.08,z*RZ*2.25],[-RX*.4,by-RY*.45,z*RZ*2.0],2.2);
      for(let ray=1;ray<=5;ray++) {
        const t=ray/6;
        o.k([RX*.05+t*RX*.32,by+RY*.03-t*RY*.12,z*RZ*(.9+t*.08)],
            [RX*.5-t*RX*.18,by-RY*.08-t*RY*.28,z*RZ*(2.15-t*.12)],.7,.35);
      }
      o.e(RX*.69,by+RY*.28,z*RZ*.93,2.5,2.7,1.2);
      o.ring(RX*.69,by+RY*.28,z*RZ*.93,2.5,.65,10,'yz',.65);
      for(let g=0;g<4;g++) o.k([RX*.42-g*1.8,by-RY*.28,z*RZ*.9],[RX*.38-g*1.8,by-RY*.55,z*RZ*1.0],.65,.4);
    }
    for(let ray=0;ray<7;ray++) {
      const t=ray/6;
      o.k([-RX*.1-t*RX*.18,by+RY*(.86+t*.08),0],
          [-RX*.32-t*RX*.22,by+RY*(1.12+t*.08),0],.9,.55);
    }
    for(let i=0;i<5;i++) {
      const x=-RX*.35+i*RX*.13;
      o.e(x,by+RY*.82,0,1.15,1.5,RZ*.9);
    }
  } else if(fishKind==='stingray') {
    o.e(-RX*.08,by-RY*.2,0,RX*.92,RY*.45,RZ*1.15);
    for(const z of [-1,1]) {
      o.w([RX*.22,by+1,z*RZ*.6],[RX*.65,by-2,z*RZ*2.2],[-RX*.28,by-3,z*RZ*1.9],2.0);
      o.w([RX*.22,by+1,z*RZ*.6],[-RX*.28,by-3,z*RZ*1.9],[-RX*.5,by+2,z*RZ*.7],1.8);
      o.k([RX*.2,by-1,z*RZ*.8],[RX*.55,by-3,z*RZ*1.65],.9,.45);
      for(let j=0;j<3;j++) o.k([RX*.2,by-2,z*RZ*(.85+j*.18)],[RX*.38,by-2-j,z*RZ*(1.2+j*.22)],.65,.35);
    }
    o.chain([[-RX*.7,by-3,0,2.2],[-RX*1.1,by-6,0,1.4],[-RX*1.7,by-10,0,.75],[-RX*2.4,by-12,0,.3]]);
    o.e(RX*.74,by+RY*.35,0,1.8,1.4,RZ*.25);
  } else if(fishKind==='shark') {
    o.e(RX*1.05,by-1,0,RX*.32,RY*.28,RZ*.4);
    for(const z of [-1,1]) {
      for(let i=0;i<5;i++) o.k([RX*.48-i*1.2,by-2,z*RZ*.88],[RX*.35-i*1.2,by-6,z*RZ*.95],.8,.5);
      for(let i=0;i<7;i++) o.n(RX*.97-i*1.8,by-7,z*3,1.0,2.3);
    }
    o.w([0,by+RY*.4,0],[-RX*.2,by+RY+12,0],[-RX*.25,by+RY*.5,0],1.8);
  } else if(fishKind==='dolphin') {
    o.e(RX*1.15,by-1,0,RX*.32,RY*.24,RZ*.32);
    o.w([RX*.05,by+RY*.2,0],[-RX*.15,by+RY+8,0],[-RX*.25,by+RY*.3,0],1.6);
    for(const z of [-1,1]) o.e(RX*.72,by+RY*.18,z*RZ*.85,1.8,1.8,1.2);
  } else if(fishKind==='whale'||fishKind==='orca') {
    o.ring(-RX*.1,by+RY*.94,0,2.0,.8,10,'xz',.8);
    for(const z of [-1,1]) o.w([RX*.15,by-RY*.15,z*RZ*.65],[-RX*.18,by-RY*1.15,z*(RZ+12)],[-RX*.28,by-RY*.25,z*RZ*.65],1.8);
    for(let i=0;i<4;i++) o.k([-RX*.1+i*2,by+RY*.98,0],[-RX*.1+i*2,by+RY*1.12,0],.6,.45);
  } else if(fishKind==='octopus'||fishKind==='squid') {
    for(let i=0;i<8;i++) {
      const an=i*TAU/8, sx=Math.cos(an)*RZ*.35, sz=Math.sin(an)*RZ*.35;
      const pts=[[sx,by-RY*.55,sz,2.4],[sx+Math.cos(an)*8,by-RY-4,sz+Math.sin(an)*8,1.9],[sx+Math.cos(an)*15,by-RY-12,sz+Math.sin(an)*15,1.2],[sx+Math.cos(an)*17,by-RY-18,sz+Math.sin(an)*17,.65]];
      o.chain(pts);
      for(let j=1;j<=3;j++) o.e(sx+Math.cos(an)*j*4.5,by-RY-j*4.5,sz+Math.sin(an)*j*4.5,1.0,.75,1.0);
    }
    if(fishKind==='squid') o.n(0,by+RY+12,0,7,18);
  } else if(fishKind==='jellyfish') {
    o.e(0,by+RY*.8,0,RX*.55,RY*.9,RZ*.75);
    for(let i=0;i<8;i++){const an=i*TAU/8,x=Math.cos(an)*RX*.4,z=Math.sin(an)*RZ*.6;o.k([x,by, z],[x+Math.cos(an)*4,by-RY-14,z+Math.sin(an)*4],1.5,.5);}
  } else if(fishKind==='seahorse') {
    o.k([0,by+RY*.3,0],[RX*.2,by+RY+10,0],3.2,2.4);
    for(let i=0;i<5;i++) o.n(RX*.2,by+RY+2+i*3,0,1.6,3.4);
    o.ring(-RX*.45,by-RY*.7,0,RZ*.8,1.3,10,'xz',1.3);
  }
  /* Overlapping raised scales, cheek plates and gill arches create more lifelike fish surfaces. */
  for(const z of [-1,1]) {
    for(let row=0;row<3;row++) for(let col=0;col<5;col++) {
      const x=-RX*.48+col*RX*.27+(row%2)*2.1, y=by-2+row*RY*.42;
      const frac=Math.max(.18,1-(x/RX)**2-((y-by)/RY)**2);
      o.e(x,y,z*RZ*Math.sqrt(frac)*.91,2.0,1.55,1.0);
    }
    o.k([RX*.55,by+RY*.05,z*RZ*.7],[RX*.43,by+RY*.65,z*RZ*.92],1.0,.65);
    o.k([RX*.43,by+RY*.65,z*RZ*.92],[RX*.28,by+RY*.75,z*RZ*.8],.65,.45);
    o.ring(RX*.72,by+RY*.2,z*RZ*.68,2.0,.65,8,'yz',.65);
  }
  for(let i=0;i<4;i++) o.k([RX*.1-i*3,by+RY*.7,0],[-RX*.1-i*3,by+RY+4+i*1.6,0],.85,.55);
  o.A = { head: [RX * .8, by, 0], hr: RY, headTop: [RX * .5, by + RY, 0], back: [0, by + RY, 0], side: RZ + 1, hand: [RX * .4, by - RY, RZ + 6], top: by + RY + 13 * dr, front: RX * 1.1, rx: RX, rz: RZ, backX: tx, backY: by, radius: Math.max(RX * 1.2, 16), needsBase: true, mouth: [RX * 1.1, by - 2, 0], neck: [RX * .5, by, 0] };
}

/* ---------- snakes ---------- */
function serpent(o, bp, M) {
  const { cnt, str, pr } = M; const coil = bp.flags.coil || /coil|curl/.test(bp.raw || ''); const n = 15, r0 = 4.4 * pr('bulk'), pts = [];
  for (let i = 0; i < n; i++) { const t = i / (n - 1); const rad = r0 * (1 - t * .82) + .8; if (coil) { const a = t * TAU * 2.1, R = 13 - t * 7; pts.push([Math.cos(a) * R, rad + t * 2.5 * r0 * (1 - t * .0) + (t < .1 ? 0 : 0), Math.sin(a) * R, rad]); } else pts.push([(t - .5) * 54 * pr('len'), rad, Math.sin(t * Math.PI * 2.2) * 10, rad]); }
  /* head end is the thick end: lift it */
  const hd = pts[0]; const hr = r0 * 1.25; const lift = coil ? 12 : 4;
  const tip = [hd[0] + (coil ? 0 : 3), hd[1] + lift, hd[2], r0 * .95]; pts.unshift(tip);
  o.chain(pts.map((p) => p.slice())); const H = [tip[0] + (coil ? 3 : 4), tip[1] + 1.4, tip[2]];
  o.e(H[0], H[1], H[2], hr * 1.6, hr * .85, hr * 1.05);
  for (const z of [1, -1]) o.e(H[0] + hr * .7, H[1] + hr * .45, H[2] + z * hr * .75, 1.2, 1.3, 1);
  o.k([H[0] + hr * 1.5, H[1] - .2, H[2]], [H[0] + hr * 1.5 + 5, H[1] - .4, H[2]], .5, .3);
  if (cnt('horns', 0)) for (const z of [1, -1]) o.n(H[0] - 1, H[1] + hr * .8 + 1.2, H[2] + z * hr * .5, 1.1, 4);
  if (cnt('wings', 0)) wings(o, [H[0] - 8, H[1] - 6, 0], cnt('wings', 2), pr('wing') * .7);
  if (bp.raw && /cobra|hood/.test(bp.raw)) o.e(H[0] - hr, H[1] - hr * 1.5, 0, 2.4, hr * 3.6, hr * 2.6);
  o.A = { head: H, hr, headTop: [H[0], H[1] + hr, H[2]], mouth: [H[0] - hr * 1.65, H[1] - hr * .12, H[2]], mouthDirection: -1, back: [0, 6, 0], side: 8, hand: [0, 4, 14], top: H[1] + hr, front: H[0] + hr * 2, rx: 24, rz: 10, backX: -20, backY: 4, radius: coil ? 22 : 34, needsBase: false };
}
function snail(o, bp, M) {
  const { pr } = M; const L = 20 * pr('len'); o.chain([[L * .9, 12, 0, 4], [L * .55, 5, 0, 5.6], [0, 3.6, 0, 6.5], [-L * .6, 3.2, 0, 6.2], [-L, 2.2, 0, 3.2]]); o.e(L * .55, 3.2, 0, L * 1.4, 3.6, 7); o.e(L * .9, 15, 0, 4, 4.2, 3.5);
  for (const z of [1, -1]) { o.k([L * .95, 17, z * 1.6], [L * .95 + 2, 26, z * 3.6], .9, .8); o.e(L * .95 + 2, 27.2, z * 3.6, 1.7, 1.7, 1.7); }
  o.e(-L * .15, 17, 0, 14, 14, 8.5); o.e(-L * .1, 17, 0, 9, 9, 10.5); o.e(-L * .05, 17, 0, 4.5, 4.5, 11.5);
  o.A = { head: [L * .9, 15, 0], hr: 4, headTop: [L * .9, 20, 0], back: [-L * .1, 31, 0], side: 9, hand: [L, 5, 9], top: 32, front: L * 1.1, rx: L, rz: 8, backX: -L, backY: 10, radius: L * 1.2, needsBase: true };
}

/* ---------- insects, spiders, crabs ---------- */
function insect(o, bp, M) {
  const { cnt, str, pr } = M; const nL = clamp(cnt('legs', 6), 2, 12), bulk = pr('bulk'), dome = cnt('dome', 0), claws = cnt('claws', 0), ab = pr('abdomen') || 1;
  const insectName=(bp.subject&&bp.subject.word)||'', promptText=String(bp.raw||'').toLowerCase();
  const lobster=insectName==='lobster'||/\blobster\b/.test(promptText);
  const crab=insectName==='crab'||lobster||/\bcrab\b/.test(promptText);
  const r = 6.5 * bulk, by = 11 + r * .7; const spider = nL >= 8 && !claws;
  if(crab) {
    o.e(0,by,0,r*1.55,r*.55,r*2.0);
    o.e(-r*.35,by-r*.35,0,r*1.25,r*.42,r*1.55);
  } else o.e(0, by, 0, r * (dome ? 1.4 : 1.1), r * (dome ? 1 : .85), r * (dome ? 1.25 : .95));
  const hx = r * 1.4 + 3; o.e(hx, by + 1, 0, r * .75, r * .7, r * .75);
  if(!crab) o.e(-r * (dome ? .2 : 2.2), by + (dome ? 2 : 1), 0, dome ? r * 1.3 : r * 1.55 * ab, dome ? r * 1.1 : r * 1.1 * ab, dome ? r * 1.35 : r * 1.2 * ab);
  for (const z of [1, -1]) o.e(hx + r * .45, by + 2.2, z * r * .45, 1.6, 1.7, 1.4);
  if (dome) for (let i = 0; i < 6; i++) { const a = i * 1.05; o.e(-r * .2 + Math.cos(a) * r * .8, by + r * .9 + 1.2, Math.sin(a) * r * .9, 1.5, 1.2, 1.5); }
  const pairs = Math.ceil(nL / 2);
  for (let i = 0; i < pairs; i++) for (const z of [1, -1]) {
    if(crab) {
      const spread=(i-(pairs-1)/2)*r*.72, x=(i-1.5)*r*.58;
      const S=[x,by-r*.12,z*r*.78], K=[x+spread*.35,by-r*.42,z*(r+11)], F=[x+spread,1,z*(r+25)];
      o.k(S,K,1.65,1.25); o.k(K,F,1.25,.72); o.e(F[0],1,F[2],1.25,.8,1.15);
      o.e(K[0],K[1],K[2],1.6,1.3,1.5);
    } else {
      const x = (spider ? 4 - (i * 8) / Math.max(1, pairs - 1) : 3 - (i * 6) / Math.max(1, pairs - 1)) * 1; const out = spider ? 1.2 : 1; const fan = spider ? (i - (pairs - 1) / 2) * 3 : (i - (pairs - 1) / 2) * 2.4;
      const S = [x, by - 1, z * r * .6], K = [x + fan, by + (spider ? 8 : 4), z * (r + 8 * out)], F = [x + fan * 1.8, 1, z * (r + 15 * out)]; o.k(S, K, 1.9, 1.5); o.k(K, F, 1.5, 1.1); o.e(F[0], 1, F[2], 1.4, 1, 1.4);
    }
  }
  if (claws && !crab) for (const z of [1, -1]) { const S = [hx, by, z * r * .7], E = [hx + 9, by + 1, z * (r + 11)], F = [hx + 18, by + 2, z * (r + 8)]; o.k(S, E, 2, 1.8); o.k(E, F, 2.4, 2); o.k(E, [F[0] - 1, F[1], F[2] + z * 6], 2, 1); }
  const wN = cnt('wings', 0); if (wN) { const big = pr('wing'); for (let i = 0; i < Math.max(1, wN / 2); i++) for (const z of [1, -1]) { const sx = 1 - i * 4; o.w([sx, by + r * .6, z * 1], [sx - 2 - i, by + r * .6 + 14 * big, z * (11 * big)], [sx - 15 * big, by + r * .6 + 7 * big, z * (8 * big)], 1.2); o.w([sx, by + r * .6, z * 1], [sx - 15 * big, by + r * .6 + 7 * big, z * (8 * big)], [sx - 12 * big, by + r * .5, z * 2], 1.2); } }
  if (cnt('antenna', 0)) for (const z of [1, -1]) { o.k([hx + r * .5, by + 3, z * 1.5], [hx + r * .5 + 7, by + 11, z * 5.5], .8, .6); o.e(hx + r * .5 + 7.4, by + 11.5, z * 5.7, 1.2, 1.2, 1.2); }
  if (str('tail', 'none') === 'curl') o.chain([[-r * 3, by + 1, 0, 2.6], [-r * 3.8, by + 6, 0, 2.3], [-r * 3.2, by + 12, 0, 2], [-r * 1.8, by + 15, 0, 1.6]]);
  if(crab) {
    /* Broad low carapace, raised shell rim, segmented underside and true paired
       chelae make a crab read as a crustacean rather than a generic bug. */
    const shellW=r*1.95, shellD=r*2.15, shellY=by+r*.42;
    o.e(-r*.12,shellY,0,shellW,r*.42,shellD);
    o.e(-r*.12,shellY+r*.22,0,shellW*.92,r*.3,shellD*.92);
    /* A raised segmented rim follows the broad oval carapace. */
    for(let i=0;i<24;i++) {
      const a=i*Math.PI*2/24, b=(i+1)*Math.PI*2/24;
      o.k([-r*.12+Math.cos(a)*shellW*.92,shellY+r*.18,Math.sin(a)*shellD*.92],
          [-r*.12+Math.cos(b)*shellW*.92,shellY+r*.18,Math.sin(b)*shellD*.92],.72,.72);
    }
    for(let plate=0;plate<5;plate++) {
      const x=-shellW*.68+plate*shellW*.34;
      o.k([x,shellY+r*.28,-shellD*.68],[x+1.2,shellY+r*.4,0],.78,.45);
      o.k([x+1.2,shellY+r*.4,0],[x,shellY+r*.28,shellD*.68],.78,.45);
    }
    for(const z of [-1,1]) {
      /* Tall eye stalks sit above the front edge of the shell. */
      o.k([hx-r*.35,by+r*.35,z*r*.35],[hx+r*.05,by+r*1.25,z*r*.55],1.0,.65);
      o.e(hx+r*.08,by+r*1.3,z*r*.55,1.9,1.8,1.65);
      o.e(hx+r*.72,by+r*.28,z*r*.52,1.1,1.0,.8);
      /* Each claw has a thick palm and two separated tapered fingers. */
      const base=[r*.85,by+r*.05,z*r*.95], elbow=[r*1.55,by+r*.38,z*(r+10)], palm=[r*1.95,by+r*.32,z*(r+17)];
      o.k(base,elbow,2.1,1.8); o.k(elbow,palm,2.5,2.1); o.e(palm[0],palm[1],palm[2],3.2,2.5,2.8);
      o.k(palm,[palm[0]+2,palm[1]+3,z*(r+14)],1.8,.3);
      o.k(palm,[palm[0]+2,palm[1]-3,z*(r+22)],1.8,.3);
      for(let joint=0;joint<3;joint++) {
        const x=-r*.5-joint*2.3;
        o.e(x,by-r*.15,z*(r+9),1.35,1.1,1.15);
      }
    }
    /* Small abdominal apron plates are visible beneath the carapace. */
    for(let segment=0;segment<4;segment++) {
      const x=-r*.55-segment*1.9;
      o.k([x,by-r*.45,-r*.4],[x-1.0,by-r*.72,0],.78,.5);
      o.k([x-1.0,by-r*.72,0],[x,by-r*.45,r*.4],.78,.5);
    }
    for(let segment=0;segment<4;segment++) {
      const x=-r*.7-segment*2.2;
      o.k([x,by-r*.55,-r*.45],[x-1.2,by-r*.8,0],.85,.6);
      o.k([x-1.2,by-r*.8,0],[x,by-r*.55,r*.45],.85,.6);
    }
    if(lobster) {
      for(let fan=0;fan<5;fan++) {
        const z=(fan-2)*r*.36;
        o.w([-r*2.4,by-r*.1,0],[-r*3.5,by-r*.9,z],[-r*3.2,by-r*.15,z],1.2);
      }
      for(let i=0;i<5;i++) o.k([-r*2.1,by-r*.1,i*r*.3],[-r*3.1,by-r*.5,i*r*.3],.8,.4);
    }
  }
  /* Raised head facets, segmented abdomen, wing veins and foot details. */
  for(const z of [-1,1]) {
    o.e(hx+r*.72,by+2.1,z*r*.62,2.3,2.4,1.65);
    for(let j=0;j<3;j++) o.e(hx+r*.82+j*.85,by+2.1,z*(r*.7+j*.08),.7,.85,.55);
    o.k([hx+r*.8,by-.8,z*r*.5],[hx+r*1.05,by-2.5,z*r*.72],.9,.55);
  }
  const abdomenX=-r*(dome?.2:2.2), abdomenLen=dome?r*1.3:r*1.55*ab, abdomenH=dome?r*1.1:r*1.1*ab, abdomenD=dome?r*1.35:r*1.2*ab;
  const bands=(insectName==='bee'||insectName==='wasp'||insectName==='hornet'||insectName==='bumblebee')?5:(insectName.includes('beetle')||insectName==='ladybug'||insectName==='ladybird')?3:2;
  for(let i=1;i<=bands;i++) {
    const xx=abdomenX-abdomenLen*.72+(i/(bands+1))*abdomenLen*1.44;
    o.ring(xx,by+1,0,Math.max(1.8,Math.min(abdomenH,abdomenD)*.86),.7,10,'yz',.7);
  }
  if(insectName==='ladybug'||insectName==='ladybird'||insectName==='beetle') {
    for(const side of [-1,1]) for(let j=0;j<3;j++) {
      const xx=abdomenX+(j-1)*abdomenLen*.27, zz=side*abdomenD*.78;
      o.e(xx,by+abdomenH*.35,zz,1.25,1.2,.75);
    }
    o.k([abdomenX+abdomenLen*.8,by+abdomenH*.8,0],[abdomenX+abdomenLen*.8,by+abdomenH*1.05,0],.85,.55);
  }
  if(wN) {
    for(const z of [-1,1]) for(let wing=0;wing<Math.max(1,Math.round(wN/2));wing++) {
      const root=[1-wing*4,by+r*.6,z*2], tip=[-14-wing*6,by+r*.6+14*pr('wing'),z*11*pr('wing')];
      o.k(root,[root[0]-4,root[1]+7,z*7],.85,.55);
      o.k([root[0]-4,root[1]+7,z*7],tip,.7,.4);
      o.k(root,[root[0]-8,root[1]+3,z*9],.8,.45);
      o.k([root[0]-8,root[1]+3,z*9],tip,.65,.35);
      for(let vein=1;vein<=3;vein++) o.k([root[0]-vein*2,root[1]+vein*1.4,z*(2+vein*1.8)],[tip[0]+vein*1.4,tip[1]-vein*1.5,z*(tip[2]-.8)],.55,.3);
    }
  }
  if(insectName==='bee'||insectName==='wasp'||insectName==='hornet'||insectName==='bumblebee') {
    for(const z of [-1,1]) {
      o.e(hx+r*.9,by+3,z*r*.55,1.15,1.25,.95);
      o.k([hx+r*.3,by+1,z*r*.6],[hx+r*.7,by-2,z*r*.85],.85,.5);
    }
    if(insectName==='bee'||insectName==='bumblebee') for(let i=0;i<5;i++) o.k([abdomenX-abdomenLen*.72+i*abdomenLen*.32,by+abdomenH*.8,0],[abdomenX-abdomenLen*.72+i*abdomenLen*.32,by-abdomenH*.8,0],.55,.4);
  }
  if(insectName==='spider'||insectName==='tarantula'||insectName==='blackwidow'||insectName==='scorpion') {
    for(const z of [-1,1]) for(let j=0;j<3;j++) o.e(-r*.2-j*2.1,by+2,z*r*.55,1.1,1.0,.85);
  }
  if(insectName==='butterfly'||insectName==='monarch'||insectName==='moth'||insectName==='dragonfly') {
    for(const z of [-1,1]) {
      o.e(-r*.1,by+r*.6,z*r*1.8,2.0,1.4,.75);
      for(let j=0;j<4;j++) o.k([-2-j*2,by+r*.6,z*r*1.5],[-8-j*2,by+r*.6+5,z*(r*2.4)],.55,.3);
    }
  }
  for(const z of [-1,1]) for(let j=0;j<pairs;j++) {
    const x=(spider?4-(j*8)/Math.max(1,pairs-1):3-(j*6)/Math.max(1,pairs-1));
    o.e(x+1,2,z*(r+15*(spider?1.2:1)),1.55,1.1,1.3);
  }
  o.A = { head: [hx, by, 0], hr: r * .8, headTop: [hx, by + r * .7, 0], back: [0, by + r, 0], side: crab ? r * 2.2 : r + 2, hand: [hx + 8, by, r + 8], top: by + r * 1.2, front: hx + r, rx: crab ? r * 2.2 : r * 2, rz: crab ? r * 2.2 : r, backX: -r * 3, backY: by, radius: Math.max(r * 4, 18), needsBase: !crab, mouth: [hx + r, by - 1, 0] };
}

/* ---------- ghost and snowman ---------- */
function ghost(o, bp, M) { const r = 12 * M.pr('bulk'); o.e(0, 28 * M.pr('hgt'), 0, r, r * 1.15, r * .95); o.lathe(0, 0, [[1, r * 1.12], [8, r * 1.0], [18, r * .98], [26, r * 1.0]]); for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; o.e(Math.cos(a) * r * .95, 3, Math.sin(a) * r * .95, 3.4, 3.4, 3.4); } for (const z of [1, -1]) { o.cut('s', r * .88, 31, z * 4.6, 2.2, 3, 2.2); o.k([2, 20, z * (r * .95)], [6, 13, z * (r + 8)], 2.6, 2); } o.cut('s', r * .98, 24, 0, 2, 2.6, 2.4); o.A = { head: [0, 30, 0], hr: r, headTop: [0, 28 * M.pr('hgt') + r * 1.1, 0], back: [-r, 22, 0], side: r + 2, hand: [6, 13, r + 8], top: 28 * M.pr('hgt') + r * 1.15, front: r, rx: r, rz: r, radius: r * 1.2, needsBase: false, backX: -r, backY: 20 }; }
function snowman(o, bp, M) { const k = M.pr('bulk'); o.e(0, 11 * k, 0, 11 * k, 11 * k, 11 * k); o.e(0, 28 * k, 0, 8.4 * k, 8.4 * k, 8.4 * k); o.e(0, 42 * k, 0, 6.2 * k, 6.2 * k, 6.2 * k); const hy = 42 * k, hr = 6.2 * k; o.k([hr * .8, hy - .5, 0], [hr * .8 + 8, hy - 1, 0], 1.3, .25); for (const z of [1, -1]) { o.e(hr * .7, hy + hr * .35, z * hr * .42, 1, 1, 1); o.k([0, 30 * k, z * 7.5 * k], [0, 36 * k, z * (16 * k)], .9, .5); } for (let i = 0; i < 3; i++) o.e(8.1 * k, 24 * k + i * 4.2 * k, 0, 1.1, 1.1, 1.1); o.A = { head: [0, hy, 0], hr, headTop: [0, hy + hr * .9, 0], back: [-7 * k, 28 * k, 0], side: 9 * k, hand: [0, 30 * k, 16 * k], top: hy + hr, front: 8 * k, rx: 9, rz: 9, radius: 13 * k, needsBase: false, neck: [0, 35 * k, 0], torsoY: 28 * k, torsoR: 8.4 * k, torsoZ: 8.4 * k, backX: -8 * k, backY: 28 * k }; }

module.exports = { makeCtx, wings, crownTop, quad, upright, bird, fish, serpent, snail, insect, ghost, snowman, clamp, TAU };
