// Ids printed by markers/generate.py and accepted by DengeMarkers.cpp.
export const boxIds = [0, 1, 2, 3, 4]; // üst, ön, sağ, arka, sol
export const robotIds = [10, 11, 12, 13]; // ön, sağ, arka, sol
const topId = 0;

export type Vec = [number, number, number];
/** One of the two orientations that explain a small square seen from afar. */
type Pose = { up: Vec; front: Vec };
export type View = {
  /** Preview width / height. */
  aspect: number;
  /** Focal length in preview widths, 0 when unknown. */
  focal: number;
};
/** A robot or box, described by its clearest visible marker. */
export type Track = {
  id: number;
  /** Centre in preview fractions. */
  at: [number, number];
  /** Centre and marker side in preview widths. */
  pos: [number, number];
  side: number;
  poses: Pose[];
  /** Left, top, width, height around every visible marker of the object. */
  box: [number, number, number, number];
};

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const angle = (a: Vec, b: Vec) =>
  (Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) * 180) / Math.PI;

/** Camera axes with the third one pointing at (x, y), so objects off centre are not read as tilted. */
function toward(x: number, y: number, focal: number): [Vec, Vec, Vec] {
  if (!focal)
    return [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
  const n = Math.hypot(x, y, focal);
  const z: Vec = [x / n, y / n, focal / n];
  const m = Math.hypot(z[2], z[0]);
  const right: Vec = [z[2] / m, 0, -z[0] / m];
  return [right, cross(z, right), z];
}

/** Camera frame: x right, y down, z away from the camera. */
function solve(corners: number[][], view: View) {
  const [cx, cy] = corners
    .reduce(([x, y], p) => [x + p[0], y + p[1]], [0, 0])
    .map((n) => n / 4);
  const mid = [cx - 0.5, cy - 0.5 / view.aspect];
  const axes = toward(mid[0], mid[1], view.focal);
  const local = corners.map(([x, y]) => {
    if (!view.focal) return [x - cx, y - cy];
    const ray: Vec = [x - 0.5, y - 0.5 / view.aspect, view.focal];
    const k = Math.hypot(...mid, view.focal) / dot(ray, axes[2]);
    return [dot(ray, axes[0]) * k, dot(ray, axes[1]) * k];
  });
  const [a, b, c, d] = local;
  // Marker right and marker up, averaged over opposite sides.
  const u = [0, 1].map((i) => (b[i] - a[i] + c[i] - d[i]) / 2);
  const v = [0, 1].map((i) => (a[i] - d[i] + b[i] - c[i]) / 2);
  // Both are equal, perpendicular sides in space. That fixes the true side
  // length and leaves only the sign of the depth open.
  const uu = u[0] ** 2 + u[1] ** 2,
    vv = v[0] ** 2 + v[1] ** 2,
    uv = u[0] * v[0] + u[1] * v[1];
  const square = (uu + vv + Math.hypot(uu - vv, 2 * uv)) / 2;
  const side = Math.sqrt(square);
  const depthU = Math.sqrt(Math.max(0, square - uu)),
    depthV = Math.sqrt(Math.max(0, square - vv)) * (uv > 0 ? -1 : 1);
  const turn = (p: Vec): Vec =>
    [0, 1, 2].map(
      (i) => p[0] * axes[0][i] + p[1] * axes[1][i] + p[2] * axes[2][i],
    ) as Vec;
  const poses = [1, -1].map((s) => {
    const right: Vec = scale([u[0], u[1], s * depthU], 1 / side),
      up: Vec = scale([v[0], v[1], s * depthV], 1 / side);
    // With y down this product leaves the printed face, toward the camera.
    return { up: turn(up), normal: turn(cross(right, up)) };
  });
  return { side, poses };
}

/**
 * @param markers rows of id, x0, y0 … x3, y3 in preview fractions, clockwise from
 * the printed top-left corner
 * @param last previous track, so two equally clear faces do not alternate
 */
export function track(
  markers: number[][],
  ids: number[],
  view: View,
  last?: Track,
): Track | undefined {
  const seen = markers
    .filter((m) => ids.includes(m[0]))
    .map((m) => {
      const flat = [0, 1, 2, 3].map((i) => [m[1 + 2 * i], m[2 + 2 * i]]);
      const corners = flat.map(([x, y]) => [x, y / view.aspect]);
      const [a, b, c, d] = corners;
      const area =
        Math.abs(
          (c[0] - a[0]) * (d[1] - b[1]) - (c[1] - a[1]) * (d[0] - b[0]),
        ) / 2;
      return { id: m[0], flat, corners, area };
    });
  if (!seen.length) return;
  const largest = seen.reduce((a, b) => (b.area > a.area ? b : a));
  const same = seen.find((m) => m.id === last?.id);
  const best = same && same.area > largest.area * 0.6 ? same : largest;
  const { side, poses } = solve(best.corners, view);
  const mean = (points: number[][], i: number) =>
    points.reduce((n, p) => n + p[i], 0) / 4;
  const xs = seen.flatMap((m) => m.flat.map((p) => p[0])),
    ys = seen.flatMap((m) => m.flat.map((p) => p[1]));
  const left = Math.min(...xs),
    top = Math.min(...ys);
  return {
    id: best.id,
    at: [mean(best.flat, 0), mean(best.flat, 1)],
    pos: [mean(best.corners, 0), mean(best.corners, 1)],
    side,
    poses: poses.map(({ up, normal }) =>
      best.id === topId ? { up: normal, front: up } : { up, front: normal },
    ),
    box: [left, top, Math.max(...xs) - left, Math.max(...ys) - top],
  };
}

/** Upright reference: the object stands and the camera is not below it. */
export const upright = (t: Track): Vec =>
  t.poses
    .map((p) => p.up)
    .reduce((a, b) => (b[1] + b[2] < a[1] + a[2] ? b : a));
/**
 * Smallest lean from the reference that still explains the picture. Turning on
 * the spot and showing another face both leave it at zero.
 */
export const lean = (t: Track, reference: Vec) =>
  Math.min(...t.poses.map((p) => angle(p.up, reference)));
/** Smallest turn between two views of the same face. */
export const turned = (t: Track, from: Track) =>
  Math.min(
    ...t.poses.flatMap((p) => from.poses.map((q) => angle(p.front, q.front))),
  );
