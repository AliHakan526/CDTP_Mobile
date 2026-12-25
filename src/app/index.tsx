import { Camera as CameraAPI } from "expo-camera";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { VideoView, useVideoPlayer } from "expo-video";
import React, { Component } from "react";
import {
  AppState,
  BackHandler,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type NativeEventSubscription,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Camera, tracks as canTrack, zoneLabels } from "../Camera";
import {
  Odom,
  Trial,
  actions,
  defaults,
  names,
  type Box,
  type Config,
  type Report,
} from "../engine";
import { Icon, type IconName } from "../icons";
import {
  boxIds,
  robotIds,
  track,
  type Track,
  type View as Lens,
} from "../markers";
import { stale, type Sample } from "../protocol";
import type { Radio } from "../radio";
import { expoGo } from "../runtime";
import { Simulator, scenarios } from "../simulator";
import { Hero } from "../Hero";
import { Page } from "../Page";
import { Splash } from "../Splash";
import { history, movie, save, settings } from "../storage";
import { color, font } from "../theme";
import { Trace } from "../Trace";
import {
  Button,
  Draw,
  Line,
  Metric,
  Options,
  Press,
  Progress,
  Pulse,
  Rise,
  Tabs,
  Verdict,
  css,
} from "../ui";

const pages = [
  "Durum",
  "Testler",
  "Geçmiş",
  "Ayarlar",
  "Bağlantı",
  "Canlı test",
  "Test raporu",
];
const instructions = [
  "30 saniye boyunca denge",
  "0,8–1,2 m, 90° ve duruş",
  "İlk 5 saniyede şarj",
  "Kutu teslimi ve şarj",
];
const testIcons: IconName[] = ["balance", "drive", "charge", "mission"];
/** What each test looks like when it goes well. */
const curves = [
  "M4 28H22C28 28 28 6 35 6S44 44 52 44S60 20 68 20S76 32 84 32S92 28 108 28",
  "M4 44H30C46 44 44 12 60 12H108",
  "M4 46H26C44 46 46 13 108 12",
  "M4 44H22V30H50V44H72V12H108",
];
const fields = {
  track: "Tekerlek açıklığı (m)",
  turn: "Dönüş toleransı (°)",
  stop: "Durma hızı sınırı (m/sn)",
  hold: "Duruş süresi (sn)",
  fall: "Görsel devrilme açısı (°)",
  persist: "Devrilme süresi (ms)",
  noise: "Mesafe eşiği (m)",
};
const fmt = (n?: number | null, u = "", d = 2) =>
  n == null ? "—" : n.toFixed(d).replace(".", ",") + u;
const yes = (n?: boolean | null) =>
  n == null ? "Bilinmiyor" : n ? "Evet" : "Hayır";
const date = (n: number) => new Date(n).toLocaleString("tr-TR");
const title = (r: Report) =>
  (r.simulated ? "Simülasyon · " : "") +
  names[r.mode] +
  (r.mode === 1 ? " · " + actions[r.action] : "");
const tint = (status: string) =>
  status === "Başarılı" ? color.ok : color.warn;
/** The battery level is only meaningful while the robot charges. */
const power = (s?: Sample) =>
  !s
    ? { name: "Şarj", value: "—" }
    : s.charge == null
      ? { name: "Şarj", value: "Bilgi yok" }
      : s.charge
        ? {
            name: "Şarj oluyor",
            value: s.battery == null ? "Evet" : "%" + s.battery,
            on: true,
          }
        : { name: "Şarj", value: "Olmuyor" };
function Replay({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  return (
    <VideoView
      player={player}
      style={{ height: 320, borderRadius: 26, overflow: "hidden" }}
      nativeControls
    />
  );
}
function Details({ r }: { r: Report }) {
  const [expanded, toggle] = React.useState(false);
  const [ready, setReady] = React.useState(() => Date.now() - r.end > 2000);
  React.useEffect(() => {
    const timer = setTimeout(() => setReady(true), 2000);
    return () => clearTimeout(timer);
  }, []);
  const file = movie(r.start);
  return (
    <>
      <View style={{ paddingHorizontal: 8 }}>
        <Verdict status={r.status} />
        <Text style={css.text}>
          {title(r)}
          {"\n"}
          {date(r.start)}
        </Text>
      </View>
      {r.events.length > 0 && (
        <Rise order={3} style={css.card}>
          {r.events.map((s, i) => (
            <Text style={[css.text, { color: color.ink }]} key={i}>
              {s}
            </Text>
          ))}
        </Rise>
      )}
      <Rise order={4} style={css.card}>
        <Line name="Süre" value={fmt(r.duration / 1000, " sn", 1)} />
        <Line name="Mesafe" value={fmt(r.distance, " m")} />
        <Line name="Net ilerleme" value={fmt(r.signed, " m")} />
        <Line name="Dönüş" value={fmt(r.heading, "°", 1)} />
        <Line name="En büyük sapma" value={fmt(r.max, "°", 1)} />
        <Line name="Koruma sayısı" value={fmt(r.trips, "", 0)} />
        <Line name="Şarj" value={yes(r.charge)} />
        <Line name="Hareket yönü" value={r.travel} />
        <Line name="Son duruş" value={r.visual} />
        <Line name="Son görüntü yönü" value={r.direction} />
        {r.mode === 3 && <Line name="Kutu taşındı" value={yes(r.box)} />}
      </Rise>
      <Rise order={5}>
        {!ready ? (
          <Text style={css.text}>Kayıt hazırlanıyor…</Text>
        ) : file.exists && file.size > 0 ? (
          <Replay uri={file.uri} />
        ) : (
          <Text style={[css.text, { paddingHorizontal: 8 }]}>
            Video bulunamadı
          </Text>
        )}
      </Rise>
      <Button
        text={expanded ? "Ölçümleri gizle" : r.rows.length + " ölçümü göster"}
        tone="card"
        go={() => toggle(!expanded)}
      />
      {expanded && (
        <View style={css.card}>
          <Text style={css.value}>Süre · Eğim · Şarj</Text>
          {r.rows.map((row) => (
            <Line
              key={row.t}
              name={fmt(row.t / 1000, " sn", 1)}
              value={fmt(row.s?.angle, "°", 1) + "  ·  " + yes(row.s?.charge)}
            />
          ))}
        </View>
      )}
    </>
  );
}
function readConfig(): Config {
  try {
    return { ...defaults, ...JSON.parse(settings.textSync()) };
  } catch {
    return defaults;
  }
}
const initialState = () => ({
  status: "Bağlı değil",
  ids: [] as string[],
  config: readConfig(),
  mode: 0,
  action: 1,
  choice: 2,
  drawing: false,
  sim: -1,
  tall: false,
  camera: false,
  issue: "",
  reports: history(),
  report: null as Report | null,
});
type Props = {
  page: number;
  width: number;
  top: number;
  bottom: number;
  hero: number;
  /** False while the splash still covers everything. */
  ready: boolean;
};
class Monitor extends Component<Props, ReturnType<typeof initialState>> {
  state = initialState();
  radio?: Radio;
  timer?: ReturnType<typeof setInterval>;
  listener?: NativeEventSubscription;
  back?: NativeEventSubscription;
  trial?: Trial;
  sample?: Sample;
  last = -Infinity;
  visualAt = -Infinity;
  /** Robot, then box. Outside the mission either one stands for the pair. */
  tracks: (Track | undefined)[] = [];
  seenAt: number[] = [];
  zones: (Box | null)[] = [];
  odom = new Odom();
  simulator = new Simulator();
  scroll = React.createRef<React.ComponentRef<typeof ScrollView>>();
  componentDidMount() {
    if (!expoGo) {
      // Expo Go must never evaluate a module that requires the native BLE bridge.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { Radio } = require("../radio") as typeof import("../radio");
      this.radio = new Radio(
        (status) => {
          if (status !== "Bağlı") {
            this.sample = undefined;
            this.trial?.note("Bağlantı kesildi");
          }
          if (status !== this.state.status) this.setState({ status });
        },
        (id) =>
          this.setState((s) => ({ ids: Array.from(new Set([...s.ids, id])) })),
        (s) => {
          if (this.state.sim < 0) this.receive(s);
        },
      );
    }
    this.back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (this.trial) return true;
      if (!this.props.page) return false;
      this.go(this.props.page === 5 ? 1 : this.props.page === 6 ? 2 : 0);
      return true;
    });
    this.timer = setInterval(this.refresh, 100);
    this.listener = AppState.addEventListener("change", (s) => {
      if (s === "background") this.trial?.note("Uygulama arka plana geçti");
    });
  }
  componentWillUnmount() {
    clearInterval(this.timer);
    this.back?.remove();
    this.listener?.remove();
    this.radio?.stop();
    this.radio?.manager.destroy();
  }
  componentDidUpdate(prev: Props) {
    if (prev.page !== this.props.page)
      this.scroll.current?.scrollTo({ y: 0, animated: false });
  }
  go = (p: number) => {
    if (!this.trial) router.setParams({ page: String(p) });
  };
  receive = (s: Sample) => {
    const now = performance.now();
    if (
      !this.sample ||
      s.reset ||
      s.starts !== this.sample.starts ||
      stale(now - this.last)
    )
      this.odom = new Odom();
    this.sample = s;
    this.last = now;
    this.odom.add(s, this.state.config);
    if (this.trial) this.trial.sample(s, now - this.trial.origin);
  };
  refresh = () => {
    const now = performance.now(),
      r = this.trial;
    if (this.state.sim >= 0) {
      const s = this.simulator.read(this.state.sim, now);
      if (s) this.receive(s);
    }
    if (stale(now - this.last)) {
      this.sample = undefined;
      if (this.state.status === "Bağlı")
        this.setState({ status: "Bağlantı kesildi" });
    }
    if (now - this.visualAt > 600) this.tracks = [];
    if (r) {
      r.tick(now - r.origin, this.sample, this.tracks[0], this.tracks[1]);
      if (
        (r.mode === 0 && r.elapsed >= 30000) ||
        (r.mode === 2 && r.elapsed >= 5000) ||
        (r.trips > 0 && r.elapsed - r.firstTripAt > 1500) ||
        r.visual === "Robot devrildi"
      )
        return this.finish();
    }
    if (this.props.page === 5 || this.props.page === 0) this.forceUpdate();
  };
  start = () => {
    if (this.trial) return;
    const { mode, action, config, sim } = this.state,
      now = performance.now();
    if (now - this.visualAt > 600) this.tracks = [];
    const r = (this.trial = new Trial(
      mode,
      action,
      config,
      this.zones,
      sim >= 0,
      now,
    ));
    if (this.sample && now - this.last < 500) r.sample(this.sample, 0);
    else r.note("Başlangıç ölçümü yok");
    if (expoGo) r.note("Expo Go ile otomatik takip yapılamıyor");
    else if (!canTrack) r.note("Bu cihazda otomatik takip yok");
    else r.frame(this.tracks[0], this.tracks[1], 0);
    r.tick(0, this.sample, this.tracks[0], this.tracks[1]);
    this.forceUpdate();
  };
  finish = () => {
    const r = this.trial;
    if (!r) return;
    r.elapsed = performance.now() - r.origin;
    r.tick(r.elapsed, this.sample, this.tracks[0], this.tracks[1]);
    const report = r.finish();
    this.trial = undefined;
    let issue = "";
    try {
      save(report);
    } catch {
      issue = "Rapor kaydedilemedi";
    }
    this.setState({ report, reports: [report, ...this.state.reports], issue });
    this.go(6);
  };
  see = (markers: number[][], lens: Lens) => {
    const now = performance.now(),
      mission = this.state.mode === 3;
    const robot = track(markers, robotIds, lens, this.tracks[0]),
      box = track(markers, boxIds, lens, this.tracks[mission ? 1 : 0]);
    const found = mission ? [robot, box] : [robot ?? box, undefined];
    this.tracks = found.map((t, i) => {
      if (t) this.seenAt[i] = now;
      // Keep the frame through a blurred picture, never longer.
      return t ?? (now - this.seenAt[i] < 250 ? this.tracks[i] : undefined);
    });
    this.visualAt = now;
    if (this.trial)
      this.trial.frame(found[0], found[1], now - this.trial.origin);
  };
  /** Tracking in words, and whether something is still missing. */
  watch(): [string, boolean] {
    if (!canTrack) return ["Takip yok", false];
    const parts = this.state.mode === 3 ? ["Robot", "Kutu"] : ["İşaret"];
    const missing = parts.filter((_, i) => !this.tracks[i]);
    if (missing.length)
      return missing.some((part) => this.seenAt[parts.indexOf(part)])
        ? ["Takip kayıp", true]
        : [missing.join(" ve ").replace("ve K", "ve k") + " aranıyor", true];
    const name =
      this.state.mode === 3
        ? "Robot ve kutu"
        : robotIds.includes(this.tracks[0]!.id)
          ? "Robot"
          : "Kutu";
    return [name + " izleniyor", false];
  }
  /** Share of the test that is done, null when it has no fixed end. */
  progress(r?: Trial): [number | null, string] {
    const { mode, action } = this.state,
      t = r?.elapsed ?? 0;
    if (mode === 0) return [t / 30000, "30 sn"];
    if (mode === 2) return [t / 5000, "5 sn"];
    if (mode === 1)
      return !action
        ? [null, "Hareket et, dur"]
        : action < 3
          ? [Math.abs(r?.odo.signed ?? 0), "0,8–1,2 m"]
          : [Math.abs(r?.odo.heading ?? 0) / 90, "90°"];
    const steps = [r?.moved, r?.target, r?.station, r?.station && r.charge];
    const next = steps.findIndex((done) => !done);
    return [
      (next < 0 ? 4 : next) / 4,
      ["Kutuyu taşı", "Hedefte 5 sn bekle", "İstasyona git", "Şarja başla"][
        next
      ] ?? "Tamam",
    ];
  }
  showIssue = (issue: string) => this.setState({ issue });
  open = async (mode: number) => {
    this.tracks = [];
    this.seenAt = [];
    this.zones = [];
    const camera = await CameraAPI.requestCameraPermissionsAsync()
      .then((p) => p.granted)
      .catch(() => false);
    this.setState({
      mode,
      camera,
      choice: 2,
      drawing: false,
      issue: camera ? "" : "Kamera erişimi yok",
    });
    this.go(5);
  };
  render() {
    const { page: p, width, top, bottom, hero, ready } = this.props,
      {
        mode,
        action,
        choice,
        drawing,
        status,
        ids,
        sim,
        config,
        tall,
        camera,
        issue,
        reports,
        report,
      } = this.state;
    const s = this.sample,
      r = this.trial,
      o = r?.odo ?? this.odom;
    const move = !s?.motion
      ? "—"
      : Math.abs(s.v) > 0.025
        ? s.v > 0
          ? "İleri"
          : "Geri"
        : Math.abs(s.z) > 6
          ? config.sign
            ? config.sign * s.z > 0
              ? "Sola dönüyor"
              : "Sağa dönüyor"
            : "Dönüyor"
          : "Sabit";
    const posture = !s
      ? "Veri yok"
      : s.motion
        ? Math.abs(s.angle - s.point) < 5
          ? "Dengede"
          : "Eğiliyor"
        : ["Hazırlanıyor", "Denge aranıyor", "Ölçüm eksik", "Durdu"][s.mode];
    const state =
      posture + (move === "—" || move === "Sabit" ? "" : " · " + move);
    const degrees = fmt(
      s && (Math.abs(s.angle) < 0.05 ? 0 : s.angle),
      "°",
      1,
    ).replace("-", "−");
    const metrics = (
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Metric name="Hız" value={fmt(s?.motion ? s.v : null)} unit="m/sn" />
        <Metric
          name="Mesafe"
          value={fmt(s?.motion ? o.distance : null)}
          unit="m"
        />
        <Metric {...power(s)} />
      </View>
    );
    const link = (light: boolean) => (
      <Press
        accessibilityLabel="Bluetooth yönetimi"
        hitSlop={12}
        style={[css.row, { gap: 8, maxWidth: "58%" }]}
        onPress={() => this.go(4)}
      >
        <Pulse
          tint={
            s
              ? light
                ? color.lime
                : color.ok
              : light
                ? color.mint
                : color.muted
          }
          still={!s}
        />
        <Text
          numberOfLines={1}
          style={{
            flexShrink: 1,
            fontFamily: font.medium,
            fontSize: 15,
            color: light ? color.mint : color.muted,
          }}
        >
          {sim >= 0 ? "Simülasyon" : status}
        </Text>
      </Press>
    );
    const section = (text: string) => <Text style={css.name}>{text}</Text>;
    const warn = (text: string) => (
      <Text style={[css.text, { color: color.warn, paddingHorizontal: 8 }]}>
        {text}
      </Text>
    );
    const [tracking, searching] = this.watch();
    const [share, goal] = this.progress(r);
    const heading =
      p === 5
        ? names[mode] + (mode === 1 ? " · " + actions[action] : "")
        : pages[p];
    return (
      <View style={{ flex: 1, backgroundColor: color.ground }}>
        <StatusBar style={p === 0 || !ready ? "light" : "dark"} animated />
        <Page
          ref={this.scroll}
          id={p}
          top={top}
          title={ready && p ? heading : undefined}
          size={p <= 3 ? 32 : 23}
          side={p <= 3 && link(false)}
          onBack={
            p >= 4 && !r
              ? () => this.go(p === 5 ? 1 : p === 6 ? 2 : 0)
              : undefined
          }
          locked={drawing}
        >
          {p === 0 && (
            <Hero
              angle={s ? s.angle - s.point : null}
              width={width}
              height={hero}
            >
              {ready && (
                <View style={{ paddingHorizontal: 24, paddingTop: top + 6 }}>
                  <Rise
                    order={2}
                    style={[css.row, { justifyContent: "space-between" }]}
                  >
                    <Text style={[css.title, { color: "#FFFFFF" }]}>Durum</Text>
                    {link(true)}
                  </Rise>
                  <Rise order={3} style={{ marginTop: 18 }}>
                    {s ? (
                      <>
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          style={{
                            fontFamily: font.light,
                            fontSize: 104,
                            lineHeight: 118,
                            letterSpacing: -6,
                            color: "#FFFFFF",
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {degrees}
                        </Text>
                        <Text
                          style={[
                            css.name,
                            { fontSize: 24, color: color.lime },
                          ]}
                        >
                          {state}
                        </Text>
                      </>
                    ) : (
                      <Text
                        accessibilityLabel="Robot bekleniyor"
                        style={{
                          fontFamily: font.medium,
                          fontSize: 48,
                          lineHeight: 54,
                          letterSpacing: -2,
                          color: "#FFFFFF",
                        }}
                      >
                        {"Robot\nbekleniyor"}
                      </Text>
                    )}
                  </Rise>
                </View>
              )}
            </Hero>
          )}
          {ready && (
            <View
              key={p}
              style={{
                padding: 16,
                gap: 14,
                paddingTop: p ? 14 : 16,
              }}
            >
              {p === 0 && (
                <>
                  <Rise order={1}>{metrics}</Rise>
                  <Rise order={3} style={{ marginTop: 4 }}>
                    <Button
                      text={
                        s
                          ? "Test seç"
                          : expoGo
                            ? "Simülasyonu aç"
                            : "Robota bağlan"
                      }
                      go={() => this.go(s ? 1 : expoGo ? 3 : 4)}
                    />
                  </Rise>
                </>
              )}
              {p === 1 &&
                names.map((name, i) => {
                  const lead = i === 0;
                  return (
                    <Rise key={name} order={i + 1}>
                      <Press
                        accessibilityLabel={`${name}, ${instructions[i]}`}
                        onPress={() => this.open(i)}
                        style={{
                          paddingVertical: 17,
                          paddingHorizontal: 20,
                          gap: 8,
                          borderRadius: 28,
                          backgroundColor: lead ? color.forest : color.card,
                        }}
                      >
                        <View
                          style={[
                            css.row,
                            {
                              justifyContent: "space-between",
                              alignItems: "flex-start",
                            },
                          ]}
                        >
                          <Icon
                            name={testIcons[i]}
                            size={34}
                            tint={lead ? color.lime : color.ok}
                          />
                          <Draw
                            d={curves[i]}
                            width={112}
                            height={50}
                            length={220}
                            delay={200 + i * 90}
                            weight={3}
                            tint={lead ? color.lime : color.ok}
                          />
                        </View>
                        <View style={{ gap: 2 }}>
                          <Text
                            style={[css.name, lead && { color: "#FFFFFF" }]}
                          >
                            {name}
                          </Text>
                          <Text
                            style={[
                              css.text,
                              { fontSize: 14 },
                              lead && { color: color.mint },
                            ]}
                          >
                            {instructions[i]}
                          </Text>
                        </View>
                      </Press>
                    </Rise>
                  );
                })}
              {p === 2 &&
                (reports.length ? (
                  reports.map((item, i) => (
                    <Rise key={item.start} order={Math.min(i, 8) + 1}>
                      <Press
                        style={[css.card, { gap: 6 }]}
                        onPress={() => {
                          this.setState({ report: item, issue: "" });
                          this.go(6);
                        }}
                      >
                        <Text style={css.value}>{title(item)}</Text>
                        <Line
                          name={date(item.start)}
                          value={item.status}
                          tint={tint(item.status)}
                        />
                      </Press>
                    </Rise>
                  ))
                ) : (
                  <Rise order={1} style={[css.card, { gap: 20 }]}>
                    <Draw
                      d="M4 35H264"
                      width={280}
                      height={70}
                      length={262}
                      tint={color.soft}
                      weight={5}
                    />
                    {section("Henüz test kaydı yok")}
                    <Button text="Test seç" go={() => this.go(1)} />
                  </Rise>
                ))}
              {p === 3 && (
                <>
                  {__DEV__ && (
                    <Rise order={1} style={css.card}>
                      {section("Geliştirici simülasyonu")}
                      <Options
                        items={["Kapalı", ...scenarios]}
                        value={sim + 1}
                        set={(i) => {
                          this.radio?.stop();
                          this.sample = undefined;
                          this.odom = new Odom();
                          this.setState({
                            sim: i - 1,
                            status: "Bağlı değil",
                            ids: [],
                          });
                        }}
                      />
                    </Rise>
                  )}
                  <Rise order={2} style={css.card}>
                    {section("Kamera görünümü")}
                    <Options
                      items={["Standart", "Geniş"]}
                      value={+tall}
                      set={(i) => this.setState({ tall: !!i })}
                    />
                  </Rise>
                  <Rise order={3} style={css.card}>
                    {section("Ölçüm ayarları")}
                    <Text style={css.text}>
                      Boş değerler değerlendirmeye katılmaz.
                    </Text>
                    <Text style={css.value}>Pozitif dönüş yönü</Text>
                    <Options
                      items={["Belirsiz", "Sol", "Sağ"]}
                      value={[0, 1, -1].indexOf(config.sign)}
                      set={(i) =>
                        this.setState({
                          config: { ...config, sign: [0, 1, -1][i] },
                        })
                      }
                    />
                    {(Object.keys(fields) as (keyof typeof fields)[]).map(
                      (k) => (
                        <View key={k} style={css.row}>
                          <Text style={[css.text, { flex: 1 }]}>
                            {fields[k]}
                          </Text>
                          <TextInput
                            accessibilityLabel={fields[k]}
                            style={{
                              width: 92,
                              height: 46,
                              paddingHorizontal: 14,
                              borderRadius: 14,
                              backgroundColor: color.ground,
                              color: color.ink,
                              fontFamily: font.bold,
                              fontSize: 16,
                            }}
                            keyboardType="decimal-pad"
                            placeholder="—"
                            placeholderTextColor={color.muted}
                            defaultValue={
                              config[k]
                                ? String(config[k]).replace(".", ",")
                                : ""
                            }
                            onChangeText={(v) => {
                              const n = Number(v.replace(",", "."));
                              this.setState({
                                config: {
                                  ...config,
                                  [k]: Number.isFinite(n) && n > 0 ? n : 0,
                                },
                              });
                            }}
                          />
                        </View>
                      ),
                    )}
                    <Button
                      text="Ayarları kaydet"
                      go={() => {
                        try {
                          settings.write(JSON.stringify(config));
                          this.setState({ issue: "Ayarlar kaydedildi" });
                        } catch {
                          this.setState({ issue: "Kaydedilemedi" });
                        }
                      }}
                    />
                    {!!issue && <Text style={css.text}>{issue}</Text>}
                  </Rise>
                </>
              )}
              {p === 4 && (
                <>
                  <Rise
                    order={1}
                    style={[css.card, { backgroundColor: color.forest }]}
                  >
                    <Icon name="bluetooth" size={34} tint={color.lime} />
                    <Text style={[css.name, { color: "#FFFFFF" }]}>
                      {sim >= 0 ? "Simülasyon açık" : status}
                    </Text>
                    {(expoGo || sim >= 0) && (
                      <Text style={[css.text, { color: color.mint }]}>
                        {sim >= 0
                          ? "Gerçek robot için önce simülasyonu kapatın."
                          : "Expo Go robot bağlantısını desteklemiyor. Deneme verilerini ayarlardan açabilirsiniz."}
                      </Text>
                    )}
                  </Rise>
                  {expoGo || sim >= 0 ? (
                    <Rise order={2}>
                      <Button text="Ayarları aç" go={() => this.go(3)} />
                    </Rise>
                  ) : (
                    <>
                      {ids.map((id) => (
                        <Rise key={id} style={css.card}>
                          {section("BalanceRobot")}
                          <Text style={css.text}>{id}</Text>
                          <Button
                            tone="forest"
                            text="Bağlan"
                            go={() => this.radio?.connect(id)}
                          />
                        </Rise>
                      ))}
                      <Rise order={2}>
                        <Button
                          text="Robot ara"
                          go={() => {
                            this.setState({ ids: [] });
                            this.radio?.scan();
                          }}
                        />
                      </Rise>
                      <Rise order={3}>
                        <Button
                          tone="card"
                          text="Bağlantıyı kes"
                          go={() => {
                            this.radio?.stop();
                            this.sample = undefined;
                            this.setState({ status: "Bağlı değil" });
                          }}
                        />
                      </Rise>
                    </>
                  )}
                </>
              )}
              {p === 5 && (
                <>
                  {camera && (
                    <Rise order={1}>
                      <Camera
                        zones={this.zones}
                        found={this.tracks}
                        state={tracking}
                        searching={searching}
                        height={tall ? 440 : 330}
                        choice={canTrack && mode === 3 ? choice : 0}
                        record={r ? String(r.start) : ""}
                        onIssue={this.showIssue}
                        onSelect={(b) => {
                          this.zones[choice] = b;
                          this.setState({ choice: choice === 2 ? 3 : 2 });
                        }}
                        onDraw={(drawing) => this.setState({ drawing })}
                        onMarkers={this.see}
                      />
                    </Rise>
                  )}
                  {!!issue && warn(issue)}
                  {!r && mode === 1 && (
                    <Options
                      on="ground"
                      items={actions}
                      value={action}
                      set={(action) => this.setState({ action })}
                    />
                  )}
                  {!r && canTrack && mode === 3 && (
                    <View style={{ gap: 10 }}>
                      <Options
                        on="ground"
                        items={zoneLabels}
                        value={choice - 2}
                        set={(i) => this.setState({ choice: i + 2 })}
                      />
                      <Text style={[css.text, { paddingHorizontal: 8 }]}>
                        {zoneLabels[choice - 2]} bölgesini görüntüde
                        sürükleyerek çizin.
                      </Text>
                    </View>
                  )}
                  <Rise order={2} style={{ paddingHorizontal: 8 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "baseline",
                        justifyContent: "space-between",
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: font.light,
                          fontSize: 76,
                          lineHeight: 88,
                          letterSpacing: -4,
                          color: color.ink,
                          fontVariant: ["tabular-nums"],
                        }}
                      >
                        {fmt((r?.elapsed ?? 0) / 1000, "", 1)}
                      </Text>
                      <Text
                        style={[
                          css.value,
                          { fontSize: 18, color: color.muted },
                        ]}
                      >
                        {goal}
                      </Text>
                    </View>
                    {share !== null && <Progress value={share} />}
                    <View style={[css.row, { gap: 16, height: 56 }]}>
                      <Text style={css.name}>
                        {s ? `${posture} ${degrees}` : posture}
                      </Text>
                      <View style={{ flex: 1, alignItems: "flex-end" }}>
                        <Trace
                          bare
                          angle={s ? s.angle - s.point : null}
                          tint={s ? color.ok : color.soft}
                          weight={5}
                          width={width * 0.4}
                          height={48}
                        />
                      </View>
                    </View>
                  </Rise>
                  {!r &&
                    mode === 1 &&
                    action >= 3 &&
                    (!config.turn || (!config.track && !config.sign)) &&
                    warn("Ayarlar bölümünde dönüş ölçümünü tamamlayın.")}
                  {!r &&
                    mode === 1 &&
                    action === 0 &&
                    (!config.stop || !config.hold) &&
                    warn("Durma hızı ve süresi gerekli.")}
                  {!r &&
                    mode >= 2 &&
                    s?.charge == null &&
                    warn("Şarj bilgisi yok. Test eksik kalacak.")}
                  {!r &&
                    !canTrack &&
                    warn(
                      (expoGo
                        ? "Expo Go'da otomatik takip yok."
                        : "Bu cihazda otomatik takip yok.") +
                        " Test eksik kalacak.",
                    )}
                  {r?.gaps.size ? warn(Array.from(r.gaps).join(" · ")) : null}
                  {metrics}
                  {r && (
                    <View style={css.card}>
                      <Line
                        name="Görüntü"
                        value={r.visual + " · " + r.direction}
                      />
                      <Line
                        name="Dönüş"
                        value={fmt(
                          config.sign || config.track ? r.odo.heading : null,
                          "°",
                          1,
                        )}
                      />
                    </View>
                  )}
                  {__DEV__ && sim >= 0 && (
                    <Options
                      on="ground"
                      items={scenarios}
                      value={sim}
                      set={(sim) => this.setState({ sim })}
                    />
                  )}
                </>
              )}
              {p === 6 && report && <Details r={report} />}
              {p === 6 && !!issue && warn(issue)}
            </View>
          )}
        </Page>
        {ready &&
          (p === 5 ? (
            <View
              style={{
                paddingHorizontal: 16,
                paddingTop: 10,
                paddingBottom: Math.max(16, bottom),
              }}
            >
              <Button
                tone={r ? "card" : "forest"}
                text={r ? "Testi bitir" : "Testi başlat"}
                go={r ? this.finish : this.start}
              />
            </View>
          ) : (
            <Tabs
              value={p === 6 ? 2 : p === 4 ? 0 : p}
              width={width}
              bottom={bottom}
              go={this.go}
            />
          ))}
      </View>
    );
  }
}
export default function Home() {
  const { page } = useLocalSearchParams();
  const { width, height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const [stage, setStage] = React.useState(0);
  const reveal = React.useCallback(() => setStage((n) => Math.max(n, 1)), []);
  const end = React.useCallback(() => setStage(2), []);
  const p = Number(page) || 0,
    hero = Math.round(Math.max(350, height * 0.56));
  return (
    <View style={{ flex: 1 }}>
      <Monitor
        page={p}
        width={width}
        top={top}
        bottom={bottom}
        hero={hero}
        ready={stage > 0}
      />
      {stage < 2 && (
        <Splash
          width={width}
          height={height}
          rest={p ? 0 : hero}
          onReveal={reveal}
          onEnd={end}
        />
      )}
    </View>
  );
}
