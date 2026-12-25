import type { Sample } from "./protocol";
export const scenarios = [
  "Dengede",
  "İleri",
  "Geri",
  "Sağ",
  "Sol",
  "Devrilme",
  "Toparlanma",
  "Şarj",
  "Kesinti",
  "Eksik",
];
export class Simulator {
  pos = 0;
  left = 0;
  right = 0;
  seq = 0;
  trips = 0;
  last = -1;
  at = 0;
  /** @param now milliseconds, so test durations follow the real clock */
  read(i: number, now = this.at + 100): Sample | undefined {
    const dt = Math.min(0.5, (now - this.at) / 1000);
    this.at = now;
    if (i === 8) return;
    if (i === 5 && this.last !== 5) this.trips++;
    this.last = i;
    const v = i === 1 ? 0.2 : i === 2 ? -0.2 : 0,
      z = i === 3 ? -45 : i === 4 ? 45 : 0;
    this.pos += v * dt;
    this.left += Math.round((v * 7000 - z * 12) * dt);
    this.right -= Math.round((v * 7000 + z * 12) * dt);
    return {
      seq: ++this.seq,
      ms: Math.round(now),
      angle: i === 5 ? 44 : i === 6 ? 12 : 0,
      point: 0,
      rate: 0,
      z,
      yaw: 0,
      pos: this.pos,
      v,
      left: this.left,
      right: this.right,
      command: i <= 4 ? i : 0,
      mode: i === 5 ? 3 : 2,
      motion: i !== 5 && i !== 9,
      battery: i === 9 ? null : 76,
      charge: i === 9 ? null : i === 7,
      trips: this.trips,
      starts: 1,
      missed: 0,
      reset: false,
    };
  }
}
