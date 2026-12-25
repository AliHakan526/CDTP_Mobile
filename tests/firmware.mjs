import { test } from "node:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { Decoder } from "../src/protocol.ts";

const sketch = fs.readFileSync(
  new URL("../firmware/15_denge_eldiven/15_denge_eldiven.ino", import.meta.url),
  "utf8",
);
const backup = new URL("../../backup/15_denge_eldiven.ino", import.meta.url);
const skip = !fs.existsSync(backup) && "Telemetrisiz yedek bu depoda yok";
test("firmware only adds marked blocks", { skip }, () => {
  const original = fs.readFileSync(backup, "utf8");
  assert.equal(
    sketch.replace(
      /^\/\/ =+ MOBILE TELEMETRY BEGIN =+\n[\s\S]*?^\/\/ =+ MOBILE TELEMETRY END =+\n/gm,
      "",
    ),
    original,
  );
});
test("production snapshot routine and phone decoder agree", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "snapshot-"));
  const bin = path.join(dir, "sender");
  const source = sketch.slice(
    sketch.indexOf("struct MobileSample"),
    sketch.indexOf("static void mobileTask("),
  );
  const input = `
 #include <cstring>
 #include <cstdint>
 #include <cstdio>
 using QueueHandle_t=void*;
 enum class State{CALIBRATING, ARMING, RUNNING, STOPPED};
 State state=State::RUNNING;
 float angle=-7.25, balancePoint=2, tiltRate=3, gyroZ=21, gyroZOffset=1;
 float yawAngle=-78, position=-1.25, velocity=.25;
 int appliedCommand=2;
 uint32_t nowMs=0;
 uint32_t millis(){return nowMs;}
 void readEncoders(int32_t& l,int32_t& r){l=-4321;r=1234;}
 void xQueueOverwrite(void*,const void* p){fwrite(p,1,60,stdout);}
 ${source}
 int main(){
   mobileQueue=&nowMs; mobileStarts=55; mobileTrips=9;
   for(;nowMs<=200;nowMs+=5)mobileCapture();
 }`;
  fs.writeFileSync(bin + ".cpp", input);
  execFileSync("g++", ["-std=c++17", bin + ".cpp", "-o", bin], {
    timeout: 20000,
  });
  fs.unlinkSync(bin + ".cpp");
  const bytes = execFileSync(bin);
  fs.unlinkSync(bin);
  fs.rmdirSync(dir);
  assert.equal(bytes.length, 120);
  const decoder = new Decoder();
  for (let i = 0; i < 120; i += 20) {
    const s = decoder.feed(bytes.subarray(i, i + 20));
    if (i % 60 !== 40) {
      assert.equal(s, undefined);
      continue;
    }
    const seq = Math.floor(i / 60);
    assert.deepEqual(s, {
      seq,
      ms: 100 * (seq + 1),
      angle: -7.25,
      point: 2,
      rate: 3,
      z: 20,
      yaw: -78,
      pos: -1.25,
      v: 0.25,
      left: -4321,
      right: 1234,
      command: 2,
      mode: 2,
      motion: true,
      battery: 100,
      charge: null,
      trips: 9,
      starts: 55,
      missed: 0,
      reset: false,
    });
  }
});
