import { PermissionsAndroid as P, Platform } from "react-native";
import { BleManager, State, type Subscription } from "react-native-ble-plx";
import { toByteArray } from "base64-js";
import { service, characteristic, Decoder, type Sample } from "./protocol";
export class Radio {
  manager = new BleManager();
  version = 0;
  id = "";
  subs: Subscription[] = [];
  timer?: ReturnType<typeof setTimeout>;
  constructor(
    private status: (s: string) => void,
    private found: (id: string) => void,
    private receive: (s: Sample) => void,
  ) {}
  stop() {
    ++this.version;
    clearTimeout(this.timer);
    this.manager.stopDeviceScan().catch(() => {});
    this.subs.splice(0).forEach((s) => s.remove());
    if (this.id) this.manager.cancelDeviceConnection(this.id).catch(() => {});
    this.id = "";
  }
  async scan() {
    this.stop();
    const token = this.version,
      m = this.manager;
    try {
      if (Platform.OS === "android") {
        const p = P.PERMISSIONS;
        const res = await P.requestMultiple(
          Number(Platform.Version) >= 31
            ? [p.BLUETOOTH_CONNECT, p.BLUETOOTH_SCAN]
            : [p.ACCESS_FINE_LOCATION],
        );
        if (Object.values(res).some((x) => x !== "granted"))
          return this.status("Bluetooth izni gerekli");
      }
      const state = await m.state();
      if (token !== this.version) return;
      if (state !== State.PoweredOn)
        return this.status("Bluetooth kapalı veya kullanılamıyor");
      this.status("Robot aranıyor…");
      this.timer = setTimeout(() => {
        this.stop();
        this.status("Arama tamamlandı");
      }, 12000);
      await m.startDeviceScan([service], null, (err, d) => {
        if (token !== this.version) return;
        if (err) {
          this.stop();
          this.status("Arama başarısız");
        } else if (d) this.found(d.id);
      });
    } catch {
      if (token === this.version) this.status("Bluetooth kullanılamıyor");
    }
  }
  async connect(id: string) {
    this.stop();
    this.id = id;
    const token = this.version,
      m = this.manager;
    this.status("Bağlanıyor…");
    const retry = () => {
      if (token !== this.version) return;
      this.stop();
      this.status("Bağlantı kesildi · yeniden deneniyor");
      this.timer = setTimeout(() => this.connect(id), 3000);
    };
    this.timer = setTimeout(retry, 15000);
    try {
      const d = await m.connectToDevice(id, { timeout: 10000 });
      if (token !== this.version) return;
      this.subs.push(d.onDisconnected(retry));
      await d.discoverAllServicesAndCharacteristics();
      if (token !== this.version) return;
      const decoder = new Decoder();
      this.subs.push(
        d.monitorCharacteristicForService(service, characteristic, (err, c) => {
          if (token !== this.version) return;
          if (err) return retry();
          if (!c?.value) return;
          const s = decoder.feed(toByteArray(c.value));
          if (s) {
            clearTimeout(this.timer);
            this.timer = setTimeout(retry, 2400);
            this.status("Bağlı");
            this.receive(s);
          }
        }),
      );
    } catch {
      retry();
    }
  }
}
