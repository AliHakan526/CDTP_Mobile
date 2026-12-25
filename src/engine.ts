import type { Sample } from "./protocol";
import { lean, turned, upright, type Track, type Vec } from "./markers.ts";
export const names = [
  "Statik Denge",
  "Robot Yönlendirmesi",
  "Şarj Etme",
  "Bütünleşik Görev",
];
export const actions = ["Dur", "İleri", "Geri", "Sağa dön", "Sola dön"];
export const defaults = {
  track: 0,
  turn: 0,
  stop: 0,
  hold: 0,
  sign: 0,
  fall: 48,
  persist: 800,
  noise: 0.018,
};
export type Config = typeof defaults;
export type Box = number[];
export const metres = (ticks: number) => (ticks * Math.PI * 0.06) / 1320;
export const wrap = (a: number) => (((a % 360) + 540) % 360) - 180;
function inside({ at: [x, y] }: Track, r?: Box | null) {
  return !!r && x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3];
}
const clock = (t: number) => (t / 1000).toFixed(1).replace(".", ",") + " sn · ";
/** Motion blur hides a printed marker for a few frames. Shorter gaps are not a loss. */
const blink = 500;
/** How far the box may shift against the robot, in marker sides. */
const slip = 1.2,
  // Another face sits elsewhere on the body, so the first look at it gets more room.
  slipFace = 2,
  reach = 6;
export class Odom {
  distance = 0;
  signed = 0;
  heading = 0;
  left = 0;
  right = 0;
  anchor = 0;
  prev?: Sample;
  add(s: Sample, c: Config) {
    const p = this.prev;
    this.prev = s;
    if (!p || !p.motion || !s.motion || s.reset || p.starts !== s.starts)
      return;
    const dt = ((s.ms - p.ms) >>> 0) / 1000;
    if (dt > 2) return;
    const l = metres((s.left - p.left) | 0),
      r = -metres((s.right - p.right) | 0);
    this.left += l;
    this.right += r;
    const wheel = c.track ? (((r - l) / c.track) * 180) / Math.PI : null;
    const gyro = (Math.abs(s.z) > 1 ? s.z : 0) * dt * c.sign;
    this.heading += c.sign
      ? wheel !== null && Math.abs(wheel - gyro) < 5
        ? 0.8 * gyro + 0.2 * wheel
        : gyro
      : (wheel ?? 0);
    this.signed += s.pos - p.pos;
    if (Math.abs(this.signed - this.anchor) >= c.noise) {
      this.distance += Math.abs(this.signed - this.anchor);
      this.anchor = this.signed;
    }
  }
}
export class Trial {
  start = Date.now();
  elapsed = 0;
  odo = new Odom();
  max = 0;
  trips = 0;
  lostPackets = 0;
  firstTripAt = -1;
  lastFrameAt = -1;
  lastDirectionAt = -1;
  interrupted = false;
  lost = false;
  lastClock = 0;
  travelDirection = "Sabit";
  next = 0;
  charged: number | null = null;
  gaps = new Set<string>();
  failures = new Set<string>();
  events: string[] = [];
  rows: {
    t: number;
    s?: Sample;
    b?: Track;
    box?: Track;
    distance: number | null;
    heading: number | null;
    visual: string;
    direction: string;
    travel: string;
    ageMs: number;
    visualAgeMs: number;
  }[] = [];
  motionSamples = 0;
  sawBox = false;
  first?: Sample;
  lastAt = -1;
  lastVisual = -1;
  visual = "Bilinmiyor";
  direction = "—";
  previous?: Track;
  /** First sight of every face, so a face change is not read as movement. */
  faces = new Map<number, Track>();
  upright?: Vec;
  /** Box position against the robot for every pair of visible faces. */
  offsets = new Map<string, number[]>();
  offset?: number[];
  boxAt = 0;
  apartSince = -1;
  tiltSince = -1;
  targetSince = -1;
  target = false;
  station = false;
  carried = false;
  stopped = -1;
  observed = false;
  moved = false;
  turned = false;
  seenMoving = false;
  final?: Track;
  charge: boolean | null = null;
  constructor(
    public mode: number,
    public action: number,
    public config: Config,
    public zones: (Box | null)[],
    public simulated: boolean,
    public origin: number,
  ) {}
  note(text: string, fail = false) {
    const set = fail ? this.failures : this.gaps;
    if (!set.has(text)) this.events.push(clock(this.elapsed) + text);
    set.add(text);
  }
  sample(s: Sample, t: number) {
    const p = this.odo.prev;
    this.elapsed = t;
    const dt = p ? (s.ms - p.ms) >>> 0 : 0;
    if (t - this.lastAt > 2000 || (!s.reset && dt > 2000))
      this.note("Bağlantı kesildi");
    if (p && !s.reset) {
      this.lastClock += dt;
      this.lostPackets += s.missed;
      if (dt > 500) this.note("Ölçüm aralığı çok uzun");
    }
    if (this.interrupted) {
      this.events.push(clock(t) + "Bağlantı geri geldi");
      this.interrupted = false;
    }
    if (s.motion) this.motionSamples++;
    if (s.motion && Math.abs(s.v) > 0.025)
      this.travelDirection = s.v > 0 ? "İleri" : "Geri";
    else if (this.config.sign && Math.abs(s.z) > 6)
      this.travelDirection = s.z * this.config.sign > 0 ? "Sola" : "Sağa";

    this.lastAt = t;
    if (!s.motion || s.reset || (p && p.starts !== s.starts))
      this.note("Hareket referansı geçersiz");
    if (p && !s.reset && s.trips !== p.trips) {
      if (this.firstTripAt < 0) this.firstTripAt = t;
      this.trips += (s.trips - p.trips) & 65535;
      this.note("Düşme koruması devreye girdi", true);
    }
    this.first ??= s;
    this.odo.add(s, this.config);
    this.max = Math.max(this.max, Math.abs(s.angle - s.point));
    this.charge = s.charge;
    if (this.mode === 2 || this.mode === 3) {
      if (s.charge === null) this.note("Şarj bilgisi yok");
      if (this.first.charge === true) this.note("Başlangıçta şarj etkin");
      if (s.charge && this.charged === null) this.charged = t;
    }
    if (this.mode === 1) {
      this.observed ||= s.command === this.action;
      if (this.action === 0) {
        if (Math.abs(s.v) > this.config.stop) this.seenMoving = true;
        if (
          this.seenMoving &&
          s.command === 0 &&
          Math.abs(s.v) <= this.config.stop
        ) {
          if (this.stopped < 0) this.stopped = t;
        } else this.stopped = -1;
      }
    }
  }
  frame(b: Track | undefined, box: Track | undefined, t: number) {
    this.elapsed = t;
    if (this.lastFrameAt >= 0 && t - this.lastFrameAt > 600) {
      this.tiltSince = -1;
      this.note("Görüntü kesildi");
    }
    this.lastFrameAt = t;
    if (!b) {
      if (t - this.lastVisual <= blink) return;
      this.visual = "Takip kayıp";
      this.lost = true;
      this.previous = undefined;
      this.direction = "—";
      this.tiltSince = -1;
      this.targetSince = -1;
      this.note("Robot takip edilemiyor");
      return;
    }
    if (this.lost) {
      this.events.push(clock(t) + "Takip geri geldi");
      this.lost = false;
    }
    this.final = b;
    this.lastVisual = t;
    this.upright ??= upright(b);
    const a = lean(b, this.upright);
    const was = this.visual;
    if (a >= this.config.fall) {
      if (this.tiltSince < 0) this.tiltSince = t;
      this.visual =
        t - this.tiltSince >= this.config.persist
          ? "Robot devrildi"
          : "Olası devrilme";
      if (this.visual === "Robot devrildi") this.note(this.visual, true);
    } else {
      this.tiltSince = -1;
      this.visual =
        a > 16
          ? "Eğiliyor"
          : was === "Eğiliyor" || was === "Olası devrilme"
            ? "Toparlanıyor"
            : "Dik";
    }
    if (this.previous && this.previous.id !== b.id) this.previous = undefined;
    if (this.previous && t - this.lastDirectionAt >= 200) {
      const dx = b.at[0] - this.previous.at[0],
        dy = b.at[1] - this.previous.at[1];
      const motion = Math.hypot(dx, dy) > 0.006;
      this.direction = motion
        ? Math.abs(dx) > Math.abs(dy)
          ? dx > 0
            ? "Sağa"
            : "Sola"
          : dy > 0
            ? "Aşağı"
            : "Yukarı"
        : "Sabit";
    }
    if (!this.previous || t - this.lastDirectionAt >= 200) {
      this.previous = b;
      this.lastDirectionAt = t;
    }
    const first = this.faces.get(b.id) ?? b;
    this.turned ||= this.faces.size > 0 && first === b;
    this.faces.set(b.id, first);
    this.moved ||=
      Math.hypot(b.at[0] - first.at[0], b.at[1] - first.at[1]) > 0.025;
    this.turned ||= turned(b, first) > 20;
    if (this.mode !== 3) return;
    if (!box) {
      if (t - this.boxAt > blink) this.note("Kutu izlenemedi");
      return;
    }
    this.sawBox = true;
    this.boxAt = t;
    if (this.holds(b, box)) {
      this.carried = true;
      this.apartSince = -1;
    } else {
      if (this.apartSince < 0) this.apartSince = t;
      if (t - this.apartSince >= 300) {
        this.carried = false;
        this.note("Kutu robottan ayrıldı", true);
      }
    }
    if (!this.target) {
      if (!inside(b, this.zones[2])) this.targetSince = -1;
      else if (this.targetSince < 0) this.targetSince = t;
      else if (
        t - this.targetSince >= 5000 &&
        this.moved &&
        this.odo.distance > this.config.noise
      ) {
        this.target = true;
        this.events.push(clock(t) + "Hedefte 5 saniye tamamlandı");
      }
    } else if (
      !this.station &&
      !inside(b, this.zones[2]) &&
      inside(b, this.zones[3])
    ) {
      this.station = true;
      this.stationTime = t;
    }
  }
  /** Whether the box still sits where it was first seen on the robot. */
  holds(b: Track, box: Track) {
    const side = (b.side + box.side) / 2;
    const now = [0, 1].map((i) => (box.pos[i] - b.pos[i]) / side);
    const from = (o: number[]) => Math.hypot(now[0] - o[0], now[1] - o[1]);
    const key = b.id + ":" + box.id;
    const known = this.offsets.get(key);
    const fits = known
      ? from(known) < slip
      : this.offset
        ? from(this.offset) < slipFace
        : from([0, 0]) < reach;
    if (fits) {
      if (!known) this.offsets.set(key, now);
      this.offset = now;
    }
    return fits;
  }
  tick(t: number, s?: Sample, b?: Track, box?: Track) {
    this.elapsed = t;
    if (!s || t - this.lastAt > 2000) {
      this.note("Bağlantı kesildi");
      this.interrupted = true;
    }
    if (t - this.lastVisual > 600) {
      this.note("Görüntü kesildi");
      this.visual = "Takip kayıp";
      this.tiltSince = -1;
    }
    if (t >= this.next) {
      this.rows.push({
        t,
        s,
        b,
        box,
        distance: s?.motion ? this.odo.distance : null,
        heading:
          s?.motion && (this.config.track || this.config.sign)
            ? this.odo.heading
            : null,
        visual: this.visual,
        direction: this.direction,
        travel: this.motionSamples ? this.travelDirection : "—",
        ageMs: t - this.lastAt,
        visualAgeMs: t - this.lastVisual,
      });
      this.next = (Math.floor(t / 1000) + 1) * 1000;
    }
  }
  finish() {
    const { mode, action, elapsed: t, config: c, odo: o } = this;
    if (!this.first || t - this.lastAt > 500) this.note("Güncel ölçüm yok");
    if (!this.upright || t - this.lastVisual > 600) this.note("Görüntü yok");
    if (this.visual === "Olası devrilme") this.note("Duruş kesinleştirilemedi");
    if (this.first && Math.abs(this.first.angle - this.first.point) >= 25)
      this.note("Başlangıç dengesi doğrulanamadı");
    if (mode === 0 && this.max >= 25) this.note("Denge sınırı aşıldı", true);
    if (mode === 0 && this.lastClock < 29500)
      this.note("Denge kayıt süresi yetersiz");
    if (mode === 0 && t < 30000) this.note("30 saniye tamamlanmadı");
    if (mode === 1) {
      if (!this.observed) this.note("Beklenen komut görülmedi");
      if (action === 0) {
        if (!c.stop || !c.hold || !this.seenMoving)
          this.note("Durma ölçümü eksik");
        else if (this.stopped < 0 || this.lastAt - this.stopped < c.hold * 1000)
          this.note("Durma koşulu sağlanmadı", true);
      } else if (action <= 2) {
        const d = o.signed * (action === 1 ? 1 : -1);
        if (d < 0.8 || d > 1.2 || o.distance > 1.2)
          this.note("Mesafe veya yön hatalı", true);
        if (!this.moved) this.note("Hareket görüntüde doğrulanamadı");
      } else {
        if (!c.turn || (!c.sign && !c.track))
          this.note("Dönüş kalibrasyonu eksik");
        else if (Math.abs(o.heading - (action === 3 ? -90 : 90)) > c.turn)
          this.note("Dönüş hedef dışında", true);
        if (!this.turned && !this.moved)
          this.note("Dönüş görüntüde doğrulanamadı");
      }
    }
    if (mode === 2 && this.charged === null)
      this.note(
        t < 5000 ? "5 saniye tamamlanmadı" : "Şarj başlamadı",
        t >= 5000 && this.charge !== null,
      );
    if (mode === 2 && this.charged !== null && this.charged > 5000)
      this.note("Şarj gecikti", true);
    if (mode === 3) {
      if (!this.zones[2] || !this.zones[3]) this.note("Bölgeler eksik");
      if (
        !this.station ||
        !this.target ||
        !this.carried ||
        !this.charge ||
        this.charged === null ||
        this.charged < this.stationTime
      )
        this.note("Görev sırası tamamlanmadı", true);
    }
    const status =
      this.trips || this.failures.has("Robot devrildi")
        ? "Başarısız"
        : this.gaps.size
          ? "Eksik veri"
          : this.failures.size
            ? "Başarısız"
            : "Başarılı";
    return {
      start: this.start,
      end: Date.now(),
      mode,
      action,
      simulated: this.simulated,
      status,
      duration: t,
      travel: this.motionSamples ? this.travelDirection : "—",
      lostPackets: this.lostPackets,
      left: o.left,
      right: o.right,
      zones: this.zones,
      visual: this.visual,
      distance: this.motionSamples > 1 ? o.distance : null,
      signed: this.motionSamples > 1 ? o.signed : null,
      heading: this.motionSamples > 1 && (c.track || c.sign) ? o.heading : null,
      max: this.first ? this.max : null,
      trips: this.first ? this.trips : null,
      charge: this.charge,
      box:
        mode === 3 && this.sawBox && !this.gaps.has("Kutu izlenemedi")
          ? this.carried && !this.failures.has("Kutu robottan ayrıldı")
          : null,
      final: this.final,
      direction: this.direction,
      events: this.events,
      rows: this.rows,
      config: c,
    };
  }
  stationTime = Infinity;
}
export type Report = ReturnType<Trial["finish"]>;
