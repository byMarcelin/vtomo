// VMD → VRMA converter core (pure ES module, no dependencies)
// Input : VMD (MMD motion, bone frames only)
// Output: VRMA (glTF + VRMC_vrm_animation), VRM 1.0 convention (+Z front, right-handed)
//
// Pipeline (see docs/vmd-to-vrma.md):
//   parse -> bake every frame @fps (bezier) -> MMD-space pose
//   -> hips/spine split, arm local-axis + A-stance fix, leg IK -> FK
//   -> mirror Z (MMD left-handed -> glTF right-handed) -> write VRMA

export const DEFAULTS = {
  aStanceDeg: 40,     // MMD standard model's arm droop (T-pose -> A-pose)
  fps: 30,
  unitMeters: 0.08,   // 1 MMD unit = 8cm (same as MMD_SCALE 12.5 in vrm-to-mmd)
  fingers: true,
  legIK: true,
  // How VMD arm rotations map onto the VRM T-pose bones (sign pattern of the local-axis basis).
  // 'auto' picks per side so that elbows do not bend backward; the others are fixed sets.
  armAxes: 'aframe',    // 'aframe' | 'auto' | 'cross-front' | 'cross-back' | 'world' | 'mirror'
  footMode: 'toeIK',  // 'toeIK' (minimal arc, like MMD) | 'orient' (follow foot-IK rotation) | 'fk'
};

// ---------------------------------------------------------------- math
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qinv = (a) => [-a[0], -a[1], -a[2], a[3]];
const qnorm = (a) => { const l = Math.hypot(a[0], a[1], a[2], a[3]) || 1; return [a[0] / l, a[1] / l, a[2] / l, a[3] / l]; };
const qaxis = (ax, ang) => { const s = Math.sin(ang / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)]; };
const qrot = (q, v) => {
  const [x, y, z, w] = q;
  const tx = y * v[2] - z * v[1] + w * v[0];
  const ty = z * v[0] - x * v[2] + w * v[1];
  const tz = x * v[1] - y * v[0] + w * v[2];
  return [v[0] + 2 * (y * tz - z * ty), v[1] + 2 * (z * tx - x * tz), v[2] + 2 * (x * ty - y * tx)];
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function qslerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  let bb = b;
  if (d < 0) { d = -d; bb = [-b[0], -b[1], -b[2], -b[3]]; }
  if (d > 0.9995) {
    return qnorm([a[0] + (bb[0] - a[0]) * t, a[1] + (bb[1] - a[1]) * t, a[2] + (bb[2] - a[2]) * t, a[3] + (bb[3] - a[3]) * t]);
  }
  const th = Math.acos(d), s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return [a[0] * wa + bb[0] * wb, a[1] * wa + bb[1] * wb, a[2] * wa + bb[2] * wb, a[3] * wa + bb[3] * wb];
}

// rotation matrix given by its column vectors (X, Y, Z) -> quaternion
export function qFromBasis(X, Y, Z) {
  const m00 = X[0], m10 = X[1], m20 = X[2], m01 = Y[0], m11 = Y[1], m21 = Y[2], m02 = Z[0], m12 = Z[1], m22 = Z[2];
  const tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); w = 0.25 / s; x = (m21 - m12) * s; y = (m02 - m20) * s; z = (m10 - m01) * s; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s; }
  return qnorm([x, y, z, w]);
}

// shortest-arc rotation a -> b (unit vectors)
function qFromTo(a, b) {
  const d = dot(a, b);
  if (d < -0.999999) {
    let ax = cross([1, 0, 0], a);
    if (len(ax) < 1e-6) ax = cross([0, 1, 0], a);
    return qaxis(nrm(ax), Math.PI);
  }
  const c = cross(a, b);
  return qnorm([c[0], c[1], c[2], 1 + d]);
}

// ---------------------------------------------------------------- VMD parser
function decodeName(u8, off, n, dec) {
  let end = off;
  while (end < off + n && u8[end] !== 0) end++;
  return dec.decode(u8.subarray(off, end)).normalize('NFKC');
}

export function parseVMD(buf) {
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  const dec = new TextDecoder('shift_jis');
  const header = String(new TextDecoder('utf-8').decode(u8.subarray(0, 30)));
  if (!header.startsWith('Vocaloid Motion Data')) throw new Error('Not a VMD file');
  const nameLen = header.includes('0002') ? 20 : 10;
  let off = 30;
  const modelName = decodeName(u8, off, nameLen, dec);
  off += nameLen;
  const count = dv.getUint32(off, true); off += 4;
  const bones = new Map();
  let lastFrame = 0;
  for (let i = 0; i < count; i++) {
    if (off + 111 > buf.byteLength) break;
    const name = decodeName(u8, off, 15, dec); off += 15;
    const f = dv.getUint32(off, true); off += 4;
    const p = [dv.getFloat32(off, true), dv.getFloat32(off + 4, true), dv.getFloat32(off + 8, true)]; off += 12;
    const q = qnorm([dv.getFloat32(off, true), dv.getFloat32(off + 4, true), dv.getFloat32(off + 8, true), dv.getFloat32(off + 12, true)]); off += 16;
    const ip = u8.subarray(off, off + 64); off += 64;
    // channel c (0:X 1:Y 2:Z 3:Rot) -> [x1, y1, x2, y2]
    const curves = [0, 1, 2, 3].map((c) => [ip[c], ip[c + 4], ip[c + 8], ip[c + 12]]);
    if (!bones.has(name)) bones.set(name, []);
    bones.get(name).push({ f, p, q, curves });
    if (f > lastFrame) lastFrame = f;
  }
  for (const arr of bones.values()) arr.sort((a, b) => a.f - b.f);
  return { modelName, bones, lastFrame, keyCount: count };
}

const bez = (s, a, b) => 3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s;
function curveY(c, t) {
  if (c[0] === c[1] && c[2] === c[3]) return t; // linear
  const x1 = c[0] / 127, y1 = c[1] / 127, x2 = c[2] / 127, y2 = c[3] / 127;
  let lo = 0, hi = 1, s = t;
  for (let i = 0; i < 18; i++) { s = (lo + hi) / 2; if (bez(s, x1, x2) < t) lo = s; else hi = s; }
  return bez(s, y1, y2);
}

// sequential sampler (cheap when frames are asked in increasing order)
function makeSampler(frames) {
  let idx = 0;
  return (f) => {
    const last = frames.length - 1;
    if (f <= frames[0].f) return { p: frames[0].p, q: frames[0].q };
    if (f >= frames[last].f) return { p: frames[last].p, q: frames[last].q };
    if (frames[idx].f > f) idx = 0;
    while (idx < last - 1 && frames[idx + 1].f <= f) idx++;
    const a = frames[idx], b = frames[idx + 1];
    const t = (f - a.f) / (b.f - a.f);
    const cv = b.curves;
    return {
      p: [
        a.p[0] + (b.p[0] - a.p[0]) * curveY(cv[0], t),
        a.p[1] + (b.p[1] - a.p[1]) * curveY(cv[1], t),
        a.p[2] + (b.p[2] - a.p[2]) * curveY(cv[2], t),
      ],
      q: qslerp(a.q, b.q, curveY(cv[3], t)),
    };
  };
}

// ---------------------------------------------------------------- bone name tables
const NAME2ID = new Map(Object.entries({
  'センター': 'center', 'グルーブ': 'groove', '腰': 'waist', '全ての親': 'root',
  '下半身': 'lower', '上半身': 'spine', '上半身2': 'chest', '上半身3': 'upperChest',
  '首': 'neck', '頭': 'head',
}));
const FINGER_DEFS = [ // [ja, en, parts, digits]
  ['親指', 'Thumb', ['Metacarpal', 'Proximal', 'Distal'], ['0', '1', '2']],
  ['人指', 'Index', ['Proximal', 'Intermediate', 'Distal'], ['1', '2', '3']],
  ['中指', 'Middle', ['Proximal', 'Intermediate', 'Distal'], ['1', '2', '3']],
  ['薬指', 'Ring', ['Proximal', 'Intermediate', 'Distal'], ['1', '2', '3']],
  ['小指', 'Little', ['Proximal', 'Intermediate', 'Distal'], ['1', '2', '3']],
];
const SIDES = [['左', 'left', 1], ['右', 'right', -1]]; // sx: +1 = MMD +X (character's left)
const FINGER_IDS = []; // grouped per finger: { side, en, ids:[3] }
for (const [ja, en, sx] of SIDES) {
  NAME2ID.set(`${ja}肩`, `${en}Shoulder`);
  NAME2ID.set(`${ja}腕`, `${en}UpperArm`);
  NAME2ID.set(`${ja}ひじ`, `${en}LowerArm`);
  NAME2ID.set(`${ja}手首`, `${en}Hand`);
  NAME2ID.set(`${ja}足`, `${en}UpperLeg`);
  NAME2ID.set(`${ja}ひざ`, `${en}LowerLeg`);
  NAME2ID.set(`${ja}足首`, `${en}Foot`);
  NAME2ID.set(`${ja}足IK`, `${en}LegIK`);
  NAME2ID.set(`${ja}つま先IK`, `${en}ToeIK`);
  for (const [fja, fen, parts, digits] of FINGER_DEFS) {
    const ids = parts.map((p) => `${en}${fen}${p}`);
    digits.forEach((d, i) => NAME2ID.set(`${ja}${fja}${d}`, ids[i]));
    FINGER_IDS.push({ en, sx, finger: fen, ids });
  }
}

// ---------------------------------------------------------------- canonical MMD standard-model geometry (MMD units, numeric MMD space)
const G = {
  pivot: [0, 10.7, 0],      // 下半身 pivot
  hipX: 0.85, hipY: 10.4,   // 足 joint
  ankleY: 1.4,
  L1: 4.5, L2: 4.5,         // thigh / shin (legs stand vertical and straight at rest)
  toeOff: [0, -1.4, -1.4],  // つま先IK relative to ankle
};
const HIPS_Y = 0.856;       // VRMA rest hips height (m) = pivot * 0.08

// ---------------------------------------------------------------- two-bone IK (MMD space)
const Q_F0 = qFromBasis([1, 0, 0], [0, -1, 0], [0, 0, -1]); // rest thigh frame: X axis, down, forward-ish

function solveLeg(P0, T, Hrot) {
  const { L1, L2 } = G;
  const v = sub(T, P0);
  const d = len(v);
  const u = d > 1e-9 ? mul(v, 1 / d) : [0, -1, 0];
  const dc = clamp(d, Math.abs(L1 - L2) + 1e-4, (L1 + L2) * 0.99999);
  const alpha = Math.acos(clamp((L1 * L1 + dc * dc - L2 * L2) / (2 * L1 * dc), -1, 1));
  let pole = qrot(Hrot, [0, 0, -1]);
  let w = sub(pole, mul(u, dot(pole, u)));
  if (len(w) < 1e-4) { pole = qrot(Hrot, [0, 1, 0]); w = sub(pole, mul(u, dot(pole, u))); }
  w = nrm(w);
  const d1 = add(mul(u, Math.cos(alpha)), mul(w, Math.sin(alpha)));
  const K = add(P0, mul(d1, L1));
  const A = add(P0, mul(u, dc));
  const d2 = nrm(sub(A, K));
  const psi = Math.acos(clamp(dot(d1, d2), -1, 1));
  let a = cross(d1, pole);
  a = len(a) < 1e-5 ? qrot(Hrot, [1, 0, 0]) : nrm(a);
  const Rt = qmul(qFromBasis(a, d1, cross(a, d1)), qinv(Q_F0)); // thigh world rotation
  const Qknee = [-Math.sin(psi / 2), 0, 0, Math.cos(psi / 2)];  // knee bends about local X, negative
  return { Rt, Qknee, Rshin: qmul(Rt, Qknee), A };
}

// ---------------------------------------------------------------- skeleton (VRMA rest pose, meters, VRM space)
const FINGER_REST = { // from hand (left side; right mirrored in x)
  Thumb: { Metacarpal: [0.03, -0.01, 0.025], Proximal: [0.03, 0, 0.01], Distal: [0.025, 0, 0.005] },
  Index: { Proximal: [0.09, 0, 0.02], Intermediate: [0.035, 0, 0], Distal: [0.022, 0, 0] },
  Middle: { Proximal: [0.09, 0, 0.005], Intermediate: [0.04, 0, 0], Distal: [0.025, 0, 0] },
  Ring: { Proximal: [0.085, 0, -0.01], Intermediate: [0.037, 0, 0], Distal: [0.023, 0, 0] },
  Little: { Proximal: [0.08, 0, -0.025], Intermediate: [0.027, 0, 0], Distal: [0.018, 0, 0] },
};

function buildSkeleton(hasUC, fingerGroups) {
  const nodes = []; // { id, parent, t }
  const A = (id, parent, t) => nodes.push({ id, parent, t });
  const top = hasUC ? 'upperChest' : 'chest';
  A('hips', null, [0, HIPS_Y, 0]);
  A('spine', 'hips', [0, 0.08, 0]);
  A('chest', 'spine', [0, 0.12, 0]);
  if (hasUC) A('upperChest', 'chest', [0, 0.10, 0]);
  A('neck', top, [0, hasUC ? 0.08 : 0.18, 0]);
  A('head', 'neck', [0, 0.07, 0]);
  for (const [, en, sx] of SIDES) {
    A(`${en}Shoulder`, top, [sx * 0.03, 0.12, 0]);
    A(`${en}UpperArm`, `${en}Shoulder`, [sx * 0.07, 0, 0]);
    A(`${en}LowerArm`, `${en}UpperArm`, [sx * 0.28, 0, 0]);
    A(`${en}Hand`, `${en}LowerArm`, [sx * 0.26, 0, 0]);
    A(`${en}UpperLeg`, 'hips', [sx * 0.08, -0.05, 0]);
    A(`${en}LowerLeg`, `${en}UpperLeg`, [0, -0.38, 0]);
    A(`${en}Foot`, `${en}LowerLeg`, [0, -0.38, 0]);
  }
  for (const g of fingerGroups) {
    const parts = FINGER_REST[g.finger];
    let parent = `${g.en}Hand`;
    for (const id of g.ids) {
      const part = id.slice(g.en.length + g.finger.length);
      const t = parts[part];
      A(id, parent, [g.sx * t[0], t[1], t[2]]);
      parent = id;
    }
  }
  return nodes;
}

// ---------------------------------------------------------------- arm local-axis patterns
// conjugating by a diagonal local basis B0 only flips signs of the quaternion's vector part.
const PAT = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
const applyPat = (k, q) => [PAT[k][0] * q[0], PAT[k][1] * q[1], PAT[k][2] * q[2], q[3]];
const ARM_SETS = {
  'cross-front': { left: 1, right: 2 }, // local Z = front(-Z), local Y = Z x X  (vrm-to-mmd's axes)
  'cross-back': { left: 0, right: 3 },  // local Z = back(+Z)
  world: { left: 0, right: 0 },         // no local axes
  mirror: { left: 1, right: 0 },        // right = mirror image of left
};
const DEFAULT_PAT = { left: 1, right: 2 };

function scoreArm(en, sx, samplers, outN, step, RAq) {
  const low = samplers[`${en}LowerArm`], up = samplers[`${en}UpperArm`];
  const viol = [0, 0, 0, 0], upc = [0, 0, 0, 0];
  const def = DEFAULT_PAT[en];
  if (!low) return { k: def, viol, up: upc, samples: 0 };
  const stride = Math.max(1, Math.floor(outN / 600));
  let samples = 0;
  for (let i = 0; i < outN; i += stride) {
    samples++;
    const f = i * step;
    const ql = low(f).q;
    const qa = up ? up(f).q : [0, 0, 0, 1];
    for (let k = 0; k < 4; k++) {
      const a = applyPat(k, ql);
      if (qrot([-a[0], -a[1], a[2], a[3]], [sx, 0, 0])[2] < -0.1) viol[k]++; // forearm backward of the arm plane
      const b = qmul(RAq, applyPat(k, qa));
      if (qrot([-b[0], -b[1], b[2], b[3]], [sx, 0, 0])[1] > 0.7) upc[k]++;    // upper arm pointing far up
    }
  }
  const tol = Math.max(2, Math.floor(samples * 0.02));
  let best = def;
  for (const k of [0, 1, 2, 3]) {
    if (k === best) continue;
    if (viol[k] < viol[best] - tol || (Math.abs(viol[k] - viol[best]) <= tol && upc[k] < upc[best] - tol)) best = k;
  }
  return { k: best, viol, up: upc, samples };
}

// ---------------------------------------------------------------- conversion
export function convertVmdToVrma(buffer, userOpts = {}) {
  const opts = { ...DEFAULTS, ...userOpts };
  const vmd = parseVMD(buffer);

  // map VMD bones -> ids
  const samplers = {};
  const matched = [], unmatched = [];
  for (const [name, frames] of vmd.bones) {
    const id = NAME2ID.get(name);
    if (id) { samplers[id] = makeSampler(frames); matched.push(name); }
    else unmatched.push(`${name} (${frames.length})`);
  }

  const hasUC = !!samplers.upperChest;
  const fingerGroups = opts.fingers ? FINGER_IDS.filter((g) => g.ids.some((id) => samplers[id])) : [];
  const nodes = buildSkeleton(hasUC, fingerGroups);
  const fingerIdSet = new Set(fingerGroups.flatMap((g) => g.ids));

  const step = 30 / opts.fps; // vmd frames per output frame (VMD is 30fps)
  const outN = Math.floor(vmd.lastFrame / step) + 1;
  const Q = {}; // id -> Float32Array(outN*4)
  for (const n of nodes) Q[n.id] = new Float32Array(outN * 4);
  const hipsT = new Float32Array(outN * 3);

  const th = opts.aStanceDeg * Math.PI / 180;
  const RA = { left: qaxis([0, 0, 1], -th), right: qaxis([0, 0, 1], th) };
  const step0 = 30 / opts.fps;
  const aframe = opts.armAxes === 'aframe';
  const choice = opts.armAxes === 'auto'
    ? { left: scoreArm('left', 1, samplers, outN, step0, RA.left), right: scoreArm('right', -1, samplers, outN, step0, RA.right) }
    : null;
  const armIdx = aframe ? { left: 'aframe', right: 'aframe' } : choice ? { left: choice.left.k, right: choice.right.k } : (ARM_SETS[opts.armAxes] || ARM_SETS['cross-front']);
  const cjSide = { left: (x) => applyPat(armIdx.left, x), right: (x) => applyPat(armIdx.right, x) };
  const I4 = [0, 0, 0, 1], Z3 = [0, 0, 0];
  const legIK = { left: opts.legIK && !!samplers.leftLegIK, right: opts.legIK && !!samplers.rightLegIK };

  const prev = {};
  const put = (id, q, i) => {
    if (!Q[id]) return;
    let o = [-q[0], -q[1], q[2], q[3]]; // mirror Z: MMD(left-handed) -> glTF(right-handed)
    const pq = prev[id];
    if (pq && pq[0] * o[0] + pq[1] * o[1] + pq[2] * o[2] + pq[3] * o[3] < 0) o = [-o[0], -o[1], -o[2], -o[3]];
    prev[id] = o;
    Q[id].set(o, i * 4);
  };

  for (let i = 0; i < outN; i++) {
    const f = i * step;
    const cache = {};
    const S = (id) => (samplers[id] ? (cache[id] ||= samplers[id](f)) : null);
    const q = (id) => (S(id) ? S(id).q : I4);
    const p = (id) => (S(id) ? S(id).p : Z3);

    // --- center chain -> hips
    const root = q('root'), c = q('center'), g = q('groove'), k = q('waist'), l = q('lower');
    const Wrot = qmul(qmul(qmul(root, c), g), k);
    const Hrot = qmul(Wrot, l);
    const inner = add(p('groove'), qrot(g, p('waist')));
    const mid = add(p('center'), qrot(c, inner));
    const Ttot = add(p('root'), qrot(root, mid));
    put('hips', Hrot, i);
    hipsT[i * 3] = Ttot[0] * opts.unitMeters;
    hipsT[i * 3 + 1] = Ttot[1] * opts.unitMeters + HIPS_Y;
    hipsT[i * 3 + 2] = -Ttot[2] * opts.unitMeters;

    // --- torso (上半身 is a child of 腰, not of 下半身)
    put('spine', qmul(qinv(l), q('spine')), i);
    put('chest', q('chest'), i);
    if (hasUC) put('upperChest', q('upperChest'), i);
    put('neck', q('neck'), i);
    put('head', q('head'), i);

    // --- arms / fingers
    for (const [, en] of SIDES) {
      // aframe: VMD rotations are parent-frame (world-aligned) deltas on top of the A-stance rest.
      // upper arm: q*RA ; shoulder: as is ; lower arm / hand / fingers: RA^-1 q RA
      const cj = aframe ? ((x) => qmul(qinv(RA[en]), qmul(x, RA[en]))) : cjSide[en];
      put(`${en}Shoulder`, aframe ? q(`${en}Shoulder`) : cj(q(`${en}Shoulder`)), i);
      put(`${en}UpperArm`, aframe ? qmul(q(`${en}UpperArm`), RA[en]) : qmul(RA[en], cj(q(`${en}UpperArm`))), i);
      put(`${en}LowerArm`, cj(q(`${en}LowerArm`)), i);
      put(`${en}Hand`, cj(q(`${en}Hand`)), i);
    }
    for (const id of fingerIdSet) { const sd = id.startsWith('left') ? 'left' : 'right'; put(id, aframe ? qmul(qinv(RA[sd]), qmul(q(id), RA[sd])) : cjSide[sd](q(id)), i); }

    // --- legs
    for (const [, en, sx] of SIDES) {
      if (legIK[en]) {
        const restHip = [sx * G.hipX, G.hipY, 0];
        const restAnkle = [sx * G.hipX, G.ankleY, 0];
        const P0 = add(add(Ttot, G.pivot), qrot(Hrot, sub(restHip, G.pivot)));
        const Tw = add(p('root'), qrot(root, add(restAnkle, p(`${en}LegIK`))));
        const r = solveLeg(P0, Tw, Hrot);
        put(`${en}UpperLeg`, qmul(qinv(Hrot), r.Rt), i);
        put(`${en}LowerLeg`, r.Qknee, i);
        // ankle: つま先IK (child of 足IK) pulls the foot so the toe follows the IK bone's orientation
        const Rik = qmul(root, q(`${en}LegIK`));
        const toeW = add(Tw, qrot(Rik, add(G.toeOff, p(`${en}ToeIK`))));
        const dirTgt = nrm(sub(toeW, r.A));
        const qFK = q(`${en}Foot`);
        let qFoot;
        if (opts.footMode === 'fk') {
          qFoot = qFK;
        } else if (opts.footMode === 'orient') {
          // foot world rotation follows the foot-IK bone (incl. roll), then the toe-IK offset
          const base = qmul(Rik, qFK);
          const Rm2 = qFromTo(qrot(base, nrm(G.toeOff)), dirTgt);
          qFoot = qmul(qinv(r.Rshin), qmul(Rm2, base));
        } else {
          const dirCur = qrot(qmul(r.Rshin, qFK), nrm(G.toeOff));
          const Rmin = qFromTo(dirCur, dirTgt);
          qFoot = qmul(qmul(qmul(qinv(r.Rshin), Rmin), r.Rshin), qFK);
        }
        put(`${en}Foot`, qFoot, i);
      } else {
        put(`${en}UpperLeg`, q(`${en}UpperLeg`), i);
        put(`${en}LowerLeg`, q(`${en}LowerLeg`), i);
        put(`${en}Foot`, q(`${en}Foot`), i);
      }
    }
  }

  // diagnostics on the final (VRM-space) result
  const diag = { elbowBack: { left: 0, right: 0 }, footTwist: { left: 0, right: 0 } };
  for (const [, en, sx] of SIDES) {
    const eq = Q[`${en}LowerArm`], fq = Q[`${en}Foot`];
    for (let i = 0; i < outN; i++) {
      const d = qrot([eq[i * 4], eq[i * 4 + 1], eq[i * 4 + 2], eq[i * 4 + 3]], [sx, 0, 0]);
      if (d[2] < -0.1) diag.elbowBack[en]++;
      if (Math.abs(fq[i * 4 + 3]) < 0.7071) diag.footTwist[en]++;
    }
  }

  const glb = writeVrma(nodes, Q, hipsT, outN, opts.fps, `${vmd.modelName || 'vmd'}`);
  return {
    glb,
    info: {
      modelName: vmd.modelName,
      keyCount: vmd.keyCount,
      lastFrame: vmd.lastFrame,
      duration: (outN - 1) / opts.fps,
      outFrames: outN,
      matched, unmatched,
      legIK, hasUpperChest: hasUC, fingerGroups: fingerGroups.length,
      armPattern: armIdx, armAuto: choice, diag,
    },
    // exposed for tests
    _debug: { Q, hipsT, nodes },
  };
}

// ---------------------------------------------------------------- VRMA (GLB) writer
function writeVrma(nodes, Q, hipsT, n, fps, name) {
  const chunks = [], bufferViews = [], accessors = [];
  let byteLen = 0;
  const addAcc = (arr, type, count, min, max) => {
    bufferViews.push({ buffer: 0, byteOffset: byteLen, byteLength: arr.byteLength });
    chunks.push(arr); byteLen += arr.byteLength;
    accessors.push({ bufferView: bufferViews.length - 1, componentType: 5126, count, type, ...(min ? { min, max } : {}) });
    return accessors.length - 1;
  };
  const tEnd = (n - 1) / fps;
  const fullTimes = new Float32Array(n);
  for (let i = 0; i < n; i++) fullTimes[i] = i / fps;
  const fullTimesAcc = addAcc(fullTimes, 'SCALAR', n, [0], [tEnd]);
  let constTimesAcc = -1;
  const getConstTimes = () => {
    if (constTimesAcc < 0) constTimesAcc = addAcc(new Float32Array(n > 1 ? [0, tEnd] : [0]), 'SCALAR', n > 1 ? 2 : 1, [0], [tEnd]);
    return constTimesAcc;
  };

  const isConst = (arr, stride) => {
    for (let i = stride; i < arr.length; i++) if (Math.abs(arr[i] - arr[i % stride]) > 1e-5) return false;
    return true;
  };

  const samplers = [], channels = [];
  const track = (nodeIndex, path, arr, stride, type) => {
    let input, output;
    if (isConst(arr, stride)) {
      const keys = n > 1 ? 2 : 1;
      const out = new Float32Array(keys * stride);
      for (let k = 0; k < keys; k++) for (let j = 0; j < stride; j++) out[k * stride + j] = arr[j];
      input = getConstTimes(); output = addAcc(out, type, keys);
    } else {
      input = fullTimesAcc; output = addAcc(arr, type, n);
    }
    samplers.push({ input, output, interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node: nodeIndex, path } });
  };

  const index = new Map(nodes.map((nd, i) => [nd.id, i]));
  const gltfNodes = nodes.map((nd) => ({ name: nd.id, translation: nd.t.slice() }));
  nodes.forEach((nd, i) => {
    if (nd.parent) { const pn = gltfNodes[index.get(nd.parent)]; (pn.children ||= []).push(i); }
  });
  for (const nd of nodes) {
    const ni = index.get(nd.id);
    track(ni, 'rotation', Q[nd.id], 4, 'VEC4');
    if (nd.id === 'hips') track(ni, 'translation', hipsT, 3, 'VEC3');
  }

  const humanBones = {};
  for (const nd of nodes) humanBones[nd.id] = { node: index.get(nd.id) };

  const json = {
    asset: { version: '2.0', generator: 'lain-lab vmd-to-vrma' },
    extensionsUsed: ['VRMC_vrm_animation'],
    extensions: { VRMC_vrm_animation: { specVersion: '1.0', humanoid: { humanBones } } },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: gltfNodes,
    animations: [{ name: name || 'vmd', samplers, channels }],
    buffers: [{ byteLength: byteLen }],
    bufferViews, accessors,
  };

  const enc = new TextEncoder();
  let jsonBytes = enc.encode(JSON.stringify(json));
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
  const jsonChunkLen = jsonBytes.length + jsonPad;
  const binPad = (4 - (byteLen % 4)) % 4;
  const binChunkLen = byteLen + binPad;
  const total = 12 + 8 + jsonChunkLen + 8 + binChunkLen;
  const out = new ArrayBuffer(total);
  const dv = new DataView(out);
  const u8 = new Uint8Array(out);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jsonChunkLen, true); dv.setUint32(16, 0x4E4F534A, true);
  u8.set(jsonBytes, 20);
  u8.fill(0x20, 20 + jsonBytes.length, 20 + jsonChunkLen);
  let off = 20 + jsonChunkLen;
  dv.setUint32(off, binChunkLen, true); dv.setUint32(off + 4, 0x004E4942, true);
  off += 8;
  for (const ch of chunks) { u8.set(new Uint8Array(ch.buffer, ch.byteOffset, ch.byteLength), off); off += ch.byteLength; }
  return out;
}
