import React, { Component } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  StyleSheet,
  AppState,
  BackHandler,
  type NativeEventSubscription,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import {
  Bluetooth,
  Activity,
  History,
  SlidersHorizontal,
  ClipboardList,
  ChevronRight,
  Timer,
  MoveHorizontal,
  BatteryCharging,
  RotateCcw,
} from "lucide-react-native";
import { VideoView, useVideoPlayer } from "expo-video";
import {
  Trial,
  names,
  actions,
  defaults,
  Odom,
  type Report,
  type Box,
  type Config,
} from "../engine";
import type { Radio } from "../radio";
import { expoGo } from "../runtime";
import { Camera as CameraAPI } from "expo-camera";
import { type Sample, stale } from "../protocol";
import { Simulator, scenarios } from "../simulator";
import { Camera, labels } from "../Camera";
import { save, history, movie, settings } from "../storage";

const blue = "#124EC5",
  ink = "#10223D",
  muted = "#566981",
  green = "#057453",
  red = "#B83932";
const pages = [
  "Durum",
  "Testler",
  "Geçmiş",
  "Ayarlar",
  "Bağlantı",
  "Canlı test",
  "Test raporu",
];
const icons = [Activity, ClipboardList, History, SlidersHorizontal];
const instructions = [
  "30 saniye boyunca denge",
  "0,8–1,2 m • 90° • duruş",
  "İlk 5 saniyede şarj",
  "Kutu teslimi ve şarj",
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
const css = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F3F6FA" },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { fontWeight: "700", fontSize: 27, letterSpacing: -0.8, color: ink },
  sub: { fontSize: 14, lineHeight: 21, color: muted },
  strong: { fontWeight: "600", fontSize: 17, color: ink },
  panel: {
    padding: 17,
    backgroundColor: "white",
    borderColor: "#E1E7F0",
    borderWidth: 1,
    borderRadius: 14,
    gap: 13,
  },
  button: {
    borderRadius: 11,
    backgroundColor: blue,
    padding: 15,
    alignItems: "center",
  },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
});
function Button({
  text,
  go,
  light = false,
}: {
  text: string;
  go: () => void;
  light?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={go}
      style={({ pressed }) => [
        css.button,
        light && { backgroundColor: "#E4ECFC", padding: 11 },
        pressed && { opacity: 0.7 },
      ]}
    >
      <Text style={{ fontWeight: "600", color: light ? blue : "white" }}>
        {text}
      </Text>
    </Pressable>
  );
}
function Options({
  items,
  value,
  set,
}: {
  items: string[];
  value: number;
  set: (i: number) => void;
}) {
  return (
    <View style={css.wrap}>
      {items.map((t, i) => (
        <Button key={t} text={t} light={value !== i} go={() => set(i)} />
      ))}
    </View>
  );
}
function Line({ name, value }: { name: string; value: string }) {
  return (
    <View style={css.row}>
      <Text style={[css.sub, { flex: 1 }]}>{name}</Text>
      <Text style={css.strong}>{value}</Text>
    </View>
  );
}
const fmt = (n?: number | null, u = "", d = 2) =>
  n == null ? "—" : n.toFixed(d).replace(".", ",") + u;
const yes = (n?: boolean | null) =>
  n == null ? "Bilinmiyor" : n ? "Evet" : "Hayır";
const date = (n: number) => new Date(n).toLocaleString("tr-TR");
const title = (r: Report) =>
  (r.simulated ? "Simülasyon · " : "") +
  names[r.mode] +
  (r.mode === 1 ? " · " + actions[r.action] : "");
function Replay({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  return <VideoView player={player} style={{ height: 300 }} nativeControls />;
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
      <Text style={css.strong}>{title(r)}</Text>
      <Text style={css.sub}>{date(r.start)}</Text>
      <Text
        style={[css.title, { color: r.status === "Başarılı" ? green : red }]}
      >
        {r.status}
      </Text>
      <View style={css.panel}>
        {r.events.map((s, i) => (
          <Text style={css.sub} key={i}>
            {s}
          </Text>
        ))}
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
      </View>
      {!ready ? (
        <Text style={css.sub}>Kayıt hazırlanıyor…</Text>
      ) : file.exists && file.size > 0 ? (
        <Replay uri={file.uri} />
      ) : (
        <Text style={css.sub}>Video bulunamadı</Text>
      )}
      <Button
        text={expanded ? "Ölçümleri gizle" : r.rows.length + " ölçümü göster"}
        light
        go={() => toggle(!expanded)}
      />
      {expanded && (
        <View style={css.panel}>
          <Text style={css.strong}>Süre · Eğim · Şarj</Text>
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
  choice: 0,
  sim: -1,
  tall: false,
  camera: false,
  issue: "",
  reports: history(),
  report: null as Report | null,
});
class Monitor extends Component<
  { page: number },
  ReturnType<typeof initialState>
> {
  state = initialState();
  radio?: Radio;
  timer?: ReturnType<typeof setInterval>;
  listener?: NativeEventSubscription;
  back?: NativeEventSubscription;
  trial?: Trial;
  sample?: Sample;
  last = -Infinity;
  visualAt = -Infinity;
  tracks: Box[] = [];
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
  componentDidUpdate(prev: { page: number }) {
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
      const s = this.simulator.read(this.state.sim);
      if (s) this.receive(s);
    }
    if (stale(now - this.last)) {
      this.sample = undefined;
      if (this.state.status === "Bağlı")
        this.setState({ status: "Bağlantı kesildi" });
    }
    if (now - this.visualAt > 600) this.tracks = [];
    if (r) {
      r.tick(now - r.origin, this.sample, ...this.tracks);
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
    else r.frame(this.tracks[0], this.tracks[1], 0);
    r.tick(0, this.sample, ...this.tracks);
    this.forceUpdate();
  };
  finish = () => {
    const r = this.trial;
    if (!r) return;
    r.elapsed = performance.now() - r.origin;
    r.tick(r.elapsed, this.sample, ...this.tracks);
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
  showIssue = (issue: string) => this.setState({ issue });
  open = async (mode: number) => {
    this.tracks = [];
    this.zones = [];
    const camera = await CameraAPI.requestCameraPermissionsAsync()
      .then((p) => p.granted)
      .catch(() => false);
    this.setState({
      mode,
      camera,
      choice: 0,
      issue: camera ? "" : "Kamera erişimi yok",
    });
    this.go(5);
  };
  render() {
    const { page: p } = this.props,
      {
        mode,
        action,
        choice,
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
    const metrics = (
      <View style={css.panel}>
        <View style={css.row}>
          {[
            ["Eğim", fmt(s?.angle, "°", 1)],
            ["Hız", fmt(s?.motion ? s.v : null, " m/sn")],
            ["Mesafe", fmt(s?.motion ? o.distance : null, " m")],
          ].map(([k, v]) => (
            <View key={k} style={{ flex: 1, gap: 5 }}>
              <Text style={css.sub}>{k}</Text>
              <Text
                adjustsFontSizeToFit
                numberOfLines={1}
                style={[
                  css.strong,
                  { fontSize: 19, fontVariant: ["tabular-nums"] },
                ]}
              >
                {v}
              </Text>
            </View>
          ))}
        </View>
        <Line name="Hareket" value={move} />
        <Line name="Şarj oluyor" value={yes(s?.charge)} />
      </View>
    );
    const connection = (
      <Button text="Bluetooth yönetimi" light go={() => this.go(4)} />
    );
    return (
      <SafeAreaView style={css.page}>
        <ScrollView
          ref={this.scroll}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 19, gap: 14, paddingBottom: 32 }}
        >
          <View style={css.row}>
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "700",
                  color: blue,
                  letterSpacing: 2,
                }}
              >
                DENGE
              </Text>
              <Text style={css.title}>{pages[p]}</Text>
            </View>
            <Pressable
              style={[css.row, { maxWidth: "46%" }]}
              onPress={() => this.go(4)}
            >
              <Bluetooth size={17} color={s ? green : muted} />
              <Text
                style={[css.sub, { flexShrink: 1, color: s ? green : muted }]}
              >
                {sim >= 0 ? "Simülasyon" : status}
              </Text>
            </Pressable>
          </View>
          {sim >= 0 && (
            <Text style={{ color: "#9B5200" }}>
              Simülasyon · {scenarios[sim]}
            </Text>
          )}
          {p === 0 && (
            <>
              <View
                style={[
                  css.panel,
                  { backgroundColor: blue, padding: 22, gap: 20 },
                ]}
              >
                <View style={css.row}>
                  <Activity color="white" />
                  <Text style={{ color: "white" }}>BalanceRobot</Text>
                </View>
                <Text style={[css.title, { color: "white" }]}>
                  {!s
                    ? "Veri bekleniyor"
                    : s.motion
                      ? Math.abs(s.angle - s.point) < 5
                        ? "Dengede"
                        : "Eğiliyor"
                      : [
                          "Hazırlanıyor",
                          "Denge aranıyor",
                          "Ölçüm eksik",
                          "Durdu",
                        ][s.mode]}
                </Text>
                <View style={css.row}>
                  <BatteryCharging color="white" size={19} />
                  <Text style={{ color: "white" }}>
                    Pil {fmt(s?.battery, "%", 0)}
                  </Text>
                </View>
              </View>
              {expoGo && (
                <Text style={css.sub}>
                  Expo Go ile kamera ve kayıt kullanılabilir. Robot bağlantısı
                  ve otomatik takip için özel uygulama gerekir.
                </Text>
              )}
              {metrics}
              <Button
                text={
                  s
                    ? "Test seç"
                    : expoGo
                      ? "Simülasyon ayarları"
                      : "Robota bağlan"
                }
                go={() => this.go(s ? 1 : expoGo ? 3 : 4)}
              />
              <Text style={css.sub}>— Ölçüm kullanılamıyor</Text>
            </>
          )}
          {p === 1 &&
            names.map((name, i) => {
              const Icon = [Timer, MoveHorizontal, BatteryCharging, RotateCcw][
                i
              ];
              return (
                <Pressable
                  key={name}
                  style={[css.panel, css.row]}
                  onPress={() => this.open(i)}
                >
                  <Icon color={blue} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={css.strong}>{name}</Text>
                    <Text style={css.sub}>{instructions[i]}</Text>
                  </View>
                  <ChevronRight color={muted} />
                </Pressable>
              );
            })}
          {p === 2 &&
            (reports.length ? (
              reports.map((item) => (
                <Pressable
                  key={item.start}
                  style={css.panel}
                  onPress={() => {
                    this.setState({ report: item, issue: "" });
                    this.go(6);
                  }}
                >
                  <Text style={css.strong}>{title(item)}</Text>
                  <Line name={date(item.start)} value={item.status} />
                </Pressable>
              ))
            ) : (
              <Text style={css.sub}>Henüz test kaydı yok.</Text>
            ))}
          {p === 3 && (
            <>
              {connection}
              <Text style={css.strong}>Kamera görünümü</Text>
              <Options
                items={["Standart", "Geniş"]}
                value={+tall}
                set={(i) => this.setState({ tall: !!i })}
              />
              <Text style={css.strong}>Ölçüm ayarları</Text>
              <Text style={css.sub}>
                Boş değerler değerlendirmeye katılmaz. Pozitif dönüş yönü
              </Text>
              <Options
                items={["Belirsiz", "Sol", "Sağ"]}
                value={[0, 1, -1].indexOf(config.sign)}
                set={(i) =>
                  this.setState({ config: { ...config, sign: [0, 1, -1][i] } })
                }
              />
              <View style={css.panel}>
                {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
                  <View key={k} style={css.row}>
                    <Text style={[css.sub, { flex: 1 }]}>{fields[k]}</Text>
                    <TextInput
                      accessibilityLabel={fields[k]}
                      style={{
                        width: 86,
                        padding: 10,
                        backgroundColor: "#EDF2FA",
                        color: ink,
                      }}
                      keyboardType="decimal-pad"
                      placeholder="—"
                      defaultValue={config[k] ? String(config[k]) : ""}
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
                ))}
              </View>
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
              {__DEV__ && (
                <>
                  <Text style={css.strong}>Geliştirici simülasyonu</Text>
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
                </>
              )}
            </>
          )}
          {p === 4 && (
            <>
              <Text style={css.sub}>{status}</Text>
              {expoGo ? (
                <>
                  <Text style={css.sub}>
                    Expo Go robot bağlantısını desteklemiyor. Deneme verilerini
                    ayarlardan açabilirsiniz.
                  </Text>
                  <Button text="Ayarlar" go={() => this.go(3)} />
                </>
              ) : sim >= 0 ? (
                <Text>Önce simülasyonu kapatın.</Text>
              ) : (
                <>
                  <Button
                    text="Robot Ara"
                    go={() => {
                      this.setState({ ids: [] });
                      this.radio?.scan();
                    }}
                  />
                  {ids.map((id) => (
                    <View key={id} style={css.panel}>
                      <Text style={css.strong}>BalanceRobot</Text>
                      <Text style={css.sub}>{id}</Text>
                      <Button
                        light
                        text="Bağlan"
                        go={() => this.radio?.connect(id)}
                      />
                    </View>
                  ))}
                  <Button
                    light
                    text="Bağlantıyı kes"
                    go={() => {
                      this.radio?.stop();
                      this.sample = undefined;
                      this.setState({ status: "Bağlı değil" });
                    }}
                  />
                </>
              )}
            </>
          )}
          {p === 5 && (
            <>
              <Line
                name={names[mode] + (mode === 1 ? " · " + actions[action] : "")}
                value={fmt((r?.elapsed ?? 0) / 1000, " sn", 1)}
              />
              {camera && (
                <Camera
                  zones={this.zones}
                  tracks={this.tracks}
                  tall={tall}
                  choice={choice}
                  record={r ? String(r.start) : ""}
                  onIssue={this.showIssue}
                  onSelect={(b) => {
                    this.zones[choice] = b;
                    this.tracks = [];
                    this.forceUpdate();
                  }}
                  onFrame={(tracks) => {
                    this.tracks = tracks;
                    this.visualAt = performance.now();
                    if (this.trial)
                      this.trial.frame(
                        tracks[0],
                        tracks[1],
                        this.visualAt - this.trial.origin,
                      );
                  }}
                />
              )}
              <Text style={css.sub}>
                {expoGo
                  ? "Expo Go · Video kaydı yapılabilir. Takip olmadan sonuç eksik kalır."
                  : this.tracks[0]?.length
                    ? r
                      ? r.visual + " · " + r.direction
                      : "Robot izleniyor"
                    : "Robot takip edilemiyor"}
              </Text>
              {!r &&
                mode === 1 &&
                action >= 3 &&
                (!config.turn || (!config.track && !config.sign)) && (
                  <Text style={{ color: red }}>
                    Ayarlar bölümünde dönüş ölçümünü tamamlayın.
                  </Text>
                )}
              {!r &&
                mode === 1 &&
                action === 0 &&
                (!config.stop || !config.hold) && (
                  <Text style={{ color: red }}>
                    Durma hızı ve süresi gerekli.
                  </Text>
                )}
              {!r && mode >= 2 && s?.charge == null && (
                <Text style={{ color: red }}>
                  Şarj bilgisi yok. Test eksik kalacak.
                </Text>
              )}
              {!r && (
                <>
                  {!expoGo && mode === 3 && (
                    <Options
                      items={labels}
                      value={choice}
                      set={(choice) => this.setState({ choice })}
                    />
                  )}
                  {!expoGo && (
                    <Text style={css.sub}>
                      Görüntüde {labels[choice].toLowerCase()} çevresine çerçeve
                      çizin.
                    </Text>
                  )}
                  {mode === 1 && (
                    <Options
                      items={actions}
                      value={action}
                      set={(action) => this.setState({ action })}
                    />
                  )}
                </>
              )}
              <Button
                text={r ? "Testi Bitir" : "Testi Başlat"}
                go={r ? this.finish : this.start}
              />
              {r && (
                <Line
                  name="Dönüş"
                  value={fmt(
                    config.sign || config.track ? r.odo.heading : null,
                    "°",
                    1,
                  )}
                />
              )}
              {r?.gaps.size ? (
                <Text style={{ color: red }}>
                  {Array.from(r.gaps).join(" · ")}
                </Text>
              ) : null}
              {metrics}
              {__DEV__ && sim >= 0 && (
                <Options
                  items={scenarios}
                  value={sim}
                  set={(sim) => this.setState({ sim })}
                />
              )}
            </>
          )}
          {p === 6 && report && <Details r={report} />}
          {[3, 5, 6].includes(p) && issue && (
            <Text style={css.sub}>{issue}</Text>
          )}
        </ScrollView>
        {!r && (
          <View
            style={[css.row, { backgroundColor: "white", paddingVertical: 14 }]}
          >
            {icons.map((Icon, i) => {
              const color =
                (p === 5 ? 1 : p === 6 ? 2 : p) === i ? blue : muted;
              return (
                <Pressable
                  key={i}
                  style={{ flex: 1, alignItems: "center", gap: 4 }}
                  onPress={() => this.go(i)}
                >
                  <Icon size={21} color={color} />
                  <Text style={{ color, fontSize: 12, fontWeight: "600" }}>
                    {pages[i]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </SafeAreaView>
    );
  }
}
export default function Home() {
  const { page } = useLocalSearchParams();
  return <Monitor page={Number(page) || 0} />;
}
