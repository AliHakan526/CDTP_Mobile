import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { Decoder, stale } from "../src/protocol.ts";
import { Simulator } from "../src/simulator.ts";
import { Trial, defaults, Odom, metres, wrap } from "../src/engine.ts";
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
const robot = [0.1, 0.2, 0.2, 0.4, 0, 0.9, 0, 1];
function run(mode = 0, action = 1, duration = 30000, change = () => ({})) {
  const r = new Trial(mode, action, defaults, [], false, 0);
  for (let t = 0; t <= duration; t += 100) {
    const s = { ...base, ms: t, ...change(t) };
    r.sample(s, t);
    const b = [0.1 + 0.3 * s.pos, ...robot.slice(1)];
    r.frame(b, null, t);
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
  r.frame([], null, 30000);
  assert.equal(r.finish().status, "Eksik veri");
  assert.equal(
    run(0, 1, 100, (t) => ({ trips: t / 100 })).finish().status,
    "Başarısız",
  );
});
test("persistent rotation plus shape, tracking loss clears posture", () => {
  const r = run(0, 1, 100),
    b = [0.1, 0.2, 0.2, 0.4, 55, 0.8, 0.3, 1.4];
  r.frame(b, null, 200);
  assert.equal(r.visual, "Olası devrilme");
  r.frame(b, null, 650);
  r.frame(b, null, 1100);
  assert.equal(r.visual, "Robot devrildi");
  r.frame([], null, 1200);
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
    const b = [...robot];
    b[4] = t / 100;
    r.frame(b, null, t);
    r.tick(t, s, b);
  }
  assert.equal(r.finish().heading, -90);
  assert.equal(r.finish().status, "Başarılı");
  assert.equal(run(1, 0, 2500).finish().status, "Eksik veri");
});
test("mission needs a transported second track, dwell and charge after arrival", () => {
  for (const drop of [true, false]) {
    const r = new Trial(
      3,
      0,
      defaults,
      [robot, null, [0.4, 0, 0.2, 1], [0.7, 0, 0.2, 1]],
      false,
      0,
    );
    for (let t = 0; t <= 8000; t += 100) {
      const offset = t < 1000 ? 0 : t < 6700 ? 0.3 : 0.6;
      const b = [0.1 + offset, ...robot.slice(1)];
      const box = [
        drop && t > 1300 ? 0.1 : 0.15 + offset,
        0.17,
        0.1,
        0.1,
        0,
        0.9,
        0,
        1,
      ];
      const s = { ...base, ms: t, pos: offset, charge: t >= 7000 };
      r.sample(s, t);
      r.frame(b, box, t);
      r.tick(t, s, b, box);
    }
    assert.equal(r.finish().status, drop ? "Başarısız" : "Başarılı");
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
