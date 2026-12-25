import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { Decoder, stale } from "../src/protocol.ts";
import { Simulator } from "../src/simulator.ts";
import { Trial, defaults, Odom, metres, wrap } from "../src/engine.ts";
import { track, boxIds, robotIds, lean, upright } from "../src/markers.ts";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function encode(seq = 1, ms = 100, angle = -3.5) {
  const bytes = Buffer.alloc(48);
  bytes.writeUInt32LE(ms);
  bytes.writeFloatLE(angle, 4);
  bytes.writeInt32LE(-210, 36);
  bytes.set([1, 2, 3, 255, 2, 0, 1, 0], 40);
  return [0, 1, 2].map((i) =>
    Buffer.concat([
      Buffer.from([1, i, seq & 255, seq >> 8]),
      bytes.subarray(i * 16, i * 16 + 16),
    ]),
  );
}
const feed = (d, frames) => frames.map((f) => d.feed(f)).at(-1);
test("wire offsets and unavailable fields", () => {
  const d = new Decoder(),
    s = feed(d, encode());
  assert.equal(s.angle, -3.5);
  assert.equal(s.right, -210);
  assert.equal(s.charge, null);
  assert.equal(s.battery, null);
  assert.equal(s.trips, 2);
  assert.equal(feed(d, encode()), undefined);
  assert.equal(feed(d, encode(2, 200, NaN)), undefined);
  assert.equal(feed(d, encode(3, 300)).missed, 1);
  assert.ok(feed(d, encode(0, 3)).reset);
});
test("drop mixed fragments and respect rollover", () => {
  const d = new Decoder();
  assert.equal(feed(d, [encode()[0], encode(2)[1], encode()[2]]), undefined);
  feed(d, encode(65535, 0xfffffffe));
  const s = feed(d, encode(0, 98));
  assert.equal(s.missed, 0);
  assert.equal(s.reset, false);
  assert.ok(stale(2001) && !stale(2000));
});
const base = new Simulator().read(0);
// Pinhole camera, x right, y down, z forward. The robot carries a box and is
// posed in metres and degrees. Returns what the native detector would report.
const view = { aspect: 0.75, focal: 1.4 };
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const spin = (axis, degrees) => (v) => {
  const [i, j] = [
    [1, 2],
    [2, 0],
    [0, 1],
  ][axis];
  const a = (degrees * Math.PI) / 180,
    out = [...v];
  out[i] = v[i] * Math.cos(a) - v[j] * Math.sin(a);
  out[j] = v[i] * Math.sin(a) + v[j] * Math.cos(a);
  return out;
};
function look({
  x = 0,
  z = 1.5,
  yaw = 0,
  roll = 0,
  pitch = 0,
  down = 25,
  drop = 0,
  hide = [],
} = {}) {
  const body = [spin(1, yaw), spin(2, roll), spin(0, pitch)];
  const camera = spin(0, down);
  const place = (v, steps) => steps.reduce((p, f) => f(p), v);
  const sides = [0, 1, 2, 3].map((i) => spin(1, -90 * i)([0, 0, -1]));
  const faces = [
    [0, [0, -1, 0], [0, 0, 1], 0.08, -0.3],
    ...sides.map((n, i) => [1 + i, n, [0, -1, 0], 0.08, -0.3]),
    ...sides.map((n, i) => [10 + i, n, [0, -1, 0], 0.06, -0.12]),
  ];
  return faces.flatMap(([id, n, up, depth, height]) => {
    if (hide.includes(id)) return [];
    const right = cross(up, n);
    const world = (u, v) => {
      const p = place(
        [0, 1, 2]
          .map((k) => n[k] * depth + right[k] * u * 0.024 + up[k] * v * 0.024)
          .map((k, i) => k + (i === 1 ? height : 0)),
        body,
      );
      const fallen = drop && id < 10 ? [p[0] + drop, p[1] + 0.25, p[2]] : p;
      const q = camera([fallen[0] + x, fallen[1] + 0.2, fallen[2]]);
      return [q[0], q[1], q[2] + z];
    };
    const centre = world(0, 0),
      normal = camera(place(n, body));
    const facing =
      -(normal[0] * centre[0] + normal[1] * centre[1] + normal[2] * centre[2]) /
      Math.hypot(...centre);
    if (facing < 0.25) return [];
    return [
      [
        id,
        ...[
          [-1, 1],
          [1, 1],
          [1, -1],
          [-1, -1],
        ].flatMap(([u, v]) => {
          const p = world(u, v);
          return [
            0.5 + (view.focal * p[0]) / p[2],
            0.5 + (view.focal * view.aspect * p[1]) / p[2],
          ];
        }),
      ],
    ];
  });
}
const see = (pose, ids = robotIds, last) => track(look(pose), ids, view, last);
function run(mode = 0, action = 1, duration = 30000, change = () => ({})) {
  const r = new Trial(mode, action, defaults, [], false, 0);
  for (let t = 0; t <= duration; t += 100) {
    const s = { ...base, ms: t, ...change(t) };
    r.sample(s, t);
    const b = see({ x: 0.3 * s.pos });
    r.frame(b, undefined, t);
    r.tick(t, s, b);
  }
  return r;
}
test("tick direction, tilt corrected distance, noise and resets", () => {
  assert.equal(wrap(359), -1);
  assert.equal(wrap(-359), 1);
  const o = new Odom();
  for (const s of [
    base,
    { ...base, ms: 200, left: 1320, right: -1320, pos: 0.005 },
    { ...base, ms: 300, pos: 1, left: 1320, right: -1320 },
  ])
    o.add(s, defaults);
  assert.equal(o.left, metres(1320));
  assert.equal(o.right, o.left);
  assert.equal(o.distance, 1);
  o.add({ ...base, starts: 2 }, defaults);
  assert.equal(o.distance, 1);
});
test("balance needs 30 seconds, valid motion, tracking, no protection", () => {
  const r = run();
  assert.equal(r.finish().status, "Başarılı");
  assert.equal(r.rows.length, 31);
  assert.equal(run(0, 1, 29000).finish().status, "Eksik veri");
  assert.equal(
    run(0, 1, 30000, () => ({ motion: false })).finish().status,
    "Eksik veri",
  );
  r.frame(undefined, undefined, 30600);
  assert.equal(r.finish().status, "Eksik veri");
  assert.equal(
    run(0, 1, 100, (t) => ({ trips: t / 100 })).finish().status,
    "Başarısız",
  );
});
test("a turn on the spot shows every face but never a lean", () => {
  for (const down of [0, 25, 60]) {
    let robot, box, start, top;
    const seen = new Set();
    for (let yaw = 0; yaw <= 360; yaw += 5) {
      const pose = { yaw, down, x: 0.25 * Math.sin(yaw / 60) };
      robot = see(pose, robotIds, robot);
      box = see(pose, boxIds, box);
      start ??= upright(robot);
      top ??= upright(box);
      assert.ok(lean(robot, start) < 4, `robot ${down} ${yaw}`);
      assert.ok(lean(box, top) < 4, `box ${down} ${yaw}`);
      seen.add(robot.id);
    }
    assert.deepEqual([...seen].sort(), robotIds);
  }
});
test("lean is measured in degrees, whatever the robot faces", () => {
  for (const yaw of [0, 40, 90, 200])
    for (const roll of [-60, 20, 60]) {
      const start = upright(see({ yaw }));
      const now = see({ yaw, roll });
      assert.ok(Math.abs(lean(now, start) - Math.abs(roll)) < 6);
    }
});
test("a persistent fall is confirmed, a blink is not a loss", () => {
  const r = run(0, 1, 100);
  assert.equal(r.visual, "Dik");
  r.frame(see({ roll: 70 }), undefined, 200);
  assert.equal(r.visual, "Olası devrilme");
  r.frame(see({ roll: 70 }), undefined, 650);
  r.frame(see({ roll: 70 }), undefined, 1100);
  assert.equal(r.visual, "Robot devrildi");
  r.frame(undefined, undefined, 1300);
  assert.equal(r.visual, "Robot devrildi");
  r.frame(undefined, undefined, 1700);
  assert.equal(r.visual, "Takip kayıp");
});
test("navigation requires measured direction, not just command", () => {
  for (const sign of [-1, 1]) {
    const r = run(1, 1, 5000, (t) => ({ command: 1, pos: (sign * t) / 5000 }));
    assert.equal(r.finish().status, sign === 1 ? "Başarılı" : "Başarısız");
  }
});
test("charge requires transition and real measurements", () => {
  assert.equal(
    run(2, 0, 5000, () => ({ charge: null })).finish().status,
    "Eksik veri",
  );
  assert.equal(
    run(2, 0, 5000, (t) => ({ charge: t >= 4900 })).finish().status,
    "Başarılı",
  );
  assert.equal(
    run(2, 0, 5100, (t) => ({ charge: t >= 5100 })).finish().status,
    "Başarısız",
  );
  assert.equal(run(3).finish().status, "Eksik veri");
});
test("store survives a fresh directory read and ignores broken files", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "robot-"));
  class File {
    constructor(_, name) {
      this.name = name;
      this.path = path.join(root, name);
    }
    create() {
      fs.writeFileSync(this.path, "", { flag: "wx" });
    }
    write(s) {
      fs.writeFileSync(this.path, s);
    }
    textSync() {
      return fs.readFileSync(this.path, "utf8");
    }
    move(f) {
      fs.renameSync(this.path, f.path);
    }
  }
  mock.module("expo-file-system", {
    namedExports: {
      File,
      Paths: {
        document: {
          list: () => fs.readdirSync(root).map((n) => new File(null, n)),
        },
      },
    },
  });
  const { save, history } = await import("../src/storage.ts");
  const report = run().finish();
  save(report);
  new File(null, "run-9.json").write("{");
  assert.deepEqual(history(), [JSON.parse(JSON.stringify(report))]);
});
test("gyro sign, independent yaw reference, tolerance and stop evidence", () => {
  const r = new Trial(1, 3, { ...defaults, sign: 1, turn: 4 }, [], false, 0);
  for (let t = 0; t <= 2000; t += 100) {
    const s = { ...base, ms: t, z: -45, command: 3, yaw: t % 500 };
    r.sample(s, t);
    const b = see({ yaw: (-90 * t) / 2000 }, robotIds, r.previous);
    r.frame(b, undefined, t);
    r.tick(t, s, b);
  }
  assert.equal(r.finish().heading, -90);
  assert.equal(r.finish().status, "Başarılı");
  assert.equal(run(1, 0, 2500).finish().status, "Eksik veri");
});
test("mission needs a carried box, dwell and charge after arrival", () => {
  const cases = [
    [() => ({}), "Başarılı"],
    // The robot may turn, so the visible faces change on the way.
    [(t) => ({ yaw: Math.min(180, t / 20) }), "Başarılı"],
    // A hand in front of the box for a moment.
    [(t) => ({ hide: t > 3000 && t < 3400 ? boxIds : [] }), "Başarılı"],
    [(t) => ({ hide: t > 3000 ? boxIds : [] }), "Eksik veri"],
    [(t) => ({ drop: t > 1300 ? 0.15 : 0 }), "Başarısız"],
  ];
  for (const [change, status] of cases) {
    const zones = [null, null, [0.35, 0, 0.3, 1], [0.7, 0, 0.3, 1]];
    const r = new Trial(3, 0, defaults, zones, false, 0);
    let b, box;
    for (let t = 0; t <= 8000; t += 100) {
      const offset = t < 1000 ? 0 : t < 6700 ? 0.3 : 0.6;
      const pose = { x: offset - 0.3, ...change(t) };
      b = see(pose, robotIds, b);
      box = see(pose, boxIds, box);
      const s = { ...base, ms: t, pos: offset, charge: t >= 7000 };
      r.sample(s, t);
      r.frame(b, box, t);
      r.tick(t, s, b, box);
    }
    assert.equal(r.finish().status, status);
  }
});
test("clock reset is incomplete, not a wrapped fall counter", () => {
  const r = run(0, 0, 30000, (t) => ({
    trips: t < 20000 ? 2 : 0,
    reset: t === 20000,
  }));
  assert.equal(r.finish().status, "Eksik veri");
  assert.equal(r.trips, 0);
});
