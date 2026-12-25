/*
  CDTP denge robotu - 15_denge_eldiven
  -------------------------------------------------------------
  14b + ELDIVEN KUMANDASI (ESP-NOW). Eldiven kodu: 16_eldiven_kumanda
    ILERI / GERI : 0,20 m/s ile surer (surus ayari)
    SAG / SOL    : yerinde doner, el duzelince oldugu yonde durur
    DUR          : oldugu yerde dengede kalir
    Eldivenden 0,5 sn sinyal gelmezse robot DUR'a gecer.
    Robot her 0,1 sn durumunu eldivene yollar (eldivendeki LED icin).
    Haberlesme kanali, PACKET_MAGIC ve TEAM_ID eldivenle ayni olmali.
    Bu surumde otomatik hareket testi kapali (otohareket = 0).
  -------------------------------------------------------------
  14b ACIKLAMASI:
    - Hareket testi her denge baslangicindan 5 sn sonra kendiliginden yapilir.
    - Ayarlar yalnizca bu dosyadaki DEFAULT_SETTINGS'ten alinir
      (daha once 'kaydet' ile kaydedilenler kullanilmaz).
      Bir ayari degistirmek icin asagidaki listede degistirip tekrar yukle.
    - kp varsayilani 32.

  SIRA: Guc ver, dik ve sabit tut -> kalibrasyon -> 3 sn dik ve sabit
  -> denge (LED surekli) -> 5 sn sonra test:
  ileri 2 sn, dur, geri 2 sn, dur, saga 90, dur, sola 90, dur.
  Test bitince yerinde dengede kalir. BOOT: durdur / yeniden baslat.
  -------------------------------------------------------------
  13 numarali denge kodu + hareket testi eklentisi.
  Test calismiyorken denge davranisi 13 ile aynidir.

  HAREKET TESTI (robot dengedeyken)
    1 sn bekle -> 2 sn ileri -> dur -> 2 sn geri -> dur
    -> 90 derece saga don -> dur -> 90 derece sola don -> dur
    Ileri ve geri esit oldugu icin robot basladigi yere doner.
    Donus acisi MPU6050'nin Z jiroskobuyla olculur.

    USB ile    : 'hareket' gonder. Testi kesmek icin 'iptal'.
    USB'siz    : 'otohareket=1' ve 'kaydet' gonder. Sonra her denge
                 baslangicindan 5 sn sonra test bir kez kendiliginden yapilir.
    Ayarlar    : surus=0.20 (m/s ileri-geri hizi)
                 donus=90   (derece; fazla donerse kucult, ornek 84)

  -------------------------------------------------------------
  13 NUMARALI KODUN ACIKLAMASI
  Onceki surum (12) yalnizca aciya bakiyordu. Bu yuzden denge
  merkezi biraz kaydiginda robot o yone kacip dusuyordu.

  Bu surumde uc katman var:
    1) Aci dongusu (PD)       : Egilmeye aninda karsi koyar.
    2) Hiz + konum dongusu    : Enkoderlerle robotun kaymasini olcer,
                                hedef aciyi buna gore kaydirir.
    3) Denge merkezi ogrenme  : Robot hep ayni yone kayiyorsa gercek
                                denge acisini yavasca kendisi bulur.
  Ek olarak:
    - Sol/sag tekerlek farki ile yon tutma (robot donmesin)
    - Motor olu bolgesi telafisi (kucuk egimlerde de tepki)
    - PWM siniri 100 yerine 240 (dogrultma gucu yetsin)
    - 10 bit PWM cozunurlugu (ince ayarli motor komutu)
    - Dusunce tekrar dik ve sabit tutulursa kendiliginden yeniden baslar
    - USB'den canli ayar ve ayarlari kalici kaydetme
    - Kart uzerindeki mavi LED ile durum gosterimi

  KULLANIM
    Guc ver, robotu dik ve hareketsiz tut.
    Kalibrasyon biter. Robot 3 saniye dik ve sabit kalinca denge baslar.
    BOOT'a basip birakmak dengeyi durdurur, tekrar basmak yeniden baslatir.
    Acilista BOOT'u basili tutma, kart yukleme moduna gecer.

  LED
    Hizli yanip sonme : Dik ve sabit tutulmayi bekliyor
    Surekli yanik     : Dengede
    Yavas yanip sonme : Durduruldu, BOOT ile yeniden baslatilir
    Kisa cift yanma   : Kalibrasyon

  SERI MONITOR (115200 baud) KOMUTLARI
    0 veya dur      : Motorlari durdur
    1 veya basla    : Yeniden baslatmayi bekle (dik ve sabit tut)
    ?               : Ayarlari yazdir
    kp=30           : Ayar degistir (kp, kd, hiz, konum, ogren, yon,
                      olu, maxpwm, oto)
    kaydet          : Ayarlari kalici kaydet (guc kesilince kaybolmaz)
    varsayilan      : Ayarlari koddaki varsayilanlara dondur
    enk             : Enkoder sayimlarini yazdir
    olcum           : Motor olu bolgesini olc (TEKERLEKLER HAVADA)
    hareket         : Hareket testini baslat (robot dengedeyken)
    iptal           : Hareket testini kes, robot oldugu yerde dengede kalir
*/

#include <Arduino.h>
#include <Wire.h>
#include <Preferences.h>
#include <math.h>
#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>
// ================= MOBILE TELEMETRY BEGIN =================
// Isolate NimBLE 2.3.6 unscoped enum from the existing ESP-NOW address.
#define BROADCAST MOBILE_NIMBLE_BROADCAST
#include <NimBLEDevice.h>
#undef BROADCAST
// ================= MOBILE TELEMETRY END =================

// ================= PINLER (kayittaki baglanti) =================
constexpr uint8_t MPU_ADDRESS = 0x68;   // SDA 21, SCL 22

// Sol IBT-2
constexpr int LEFT_RPWM = 25;   // sol geri
constexpr int LEFT_LPWM = 26;   // sol ileri
constexpr int LEFT_REN  = 13;
constexpr int LEFT_LEN  = 18;

// Sag IBT-2
constexpr int RIGHT_RPWM = 27;  // sag ileri
constexpr int RIGHT_LPWM = 14;  // sag geri
constexpr int RIGHT_REN  = 23;
constexpr int RIGHT_LEN  = 19;

// Enkoderler (dahili pull-up yok)
constexpr int LEFT_C1  = 34;    // yesil
constexpr int LEFT_C2  = 35;    // sari
constexpr int RIGHT_C1 = 36;    // yesil, VP
constexpr int RIGHT_C2 = 39;    // sari, VN

constexpr int BOOT_BUTTON = 0;
constexpr int STATUS_LED  = 2;  // kart uzerindeki mavi LED

// ================= SABITLER =================
constexpr uint32_t I2C_CLOCK = 400000;  // IMU hatasi olursa 100000 yap

constexpr uint32_t PWM_FREQUENCY  = 10000;
constexpr uint8_t  PWM_RESOLUTION = 10;            // 0-1023
constexpr float    PWM_SCALE      = 1023.0f / 255.0f;
// Ayarlar 0-255 olceginde yazilir (onceki KP=28 ayni anlamda kalir).

constexpr uint32_t CONTROL_PERIOD_US = 5000;       // 200 Hz
constexpr uint32_t MAX_DELAY_US      = 20000;

constexpr float FILTER_TIME_CONSTANT = 0.50f;      // tamamlayici filtre, s
constexpr float VELOCITY_TIME_CONSTANT = 0.10f;    // hiz filtresi, s

// Tekerlek ve enkoder
constexpr float WHEEL_DIAMETER_M = 0.060f;
constexpr float COUNTS_PER_REV   = 1320.0f;  // 11 darbe x 30 redukter x 4
// 'enk' komutu ile tekerlek bir tur cevrilerek dogrulanabilir.
constexpr float METERS_PER_COUNT =
  (PI * WHEEL_DIAMETER_M) / COUNTS_PER_REV;
constexpr float WHEEL_RADIUS_M = WHEEL_DIAMETER_M / 2.0f;

// Baslatma
constexpr uint32_t CALIBRATION_WAIT_MS = 2000;
constexpr float    ARM_MAX_ANGLE  = 10.0f;   // mutlak aci, derece
constexpr float    ARM_MAX_RATE   = 6.0f;    // derece/s
constexpr uint32_t ARM_HOLD_MS    = 3000;    // bu kadar dik ve sabit kalinca baslar

// Guvenlik
constexpr float    FALL_ANGLE          = 25.0f;   // denge merkezinden sapma
constexpr float    MAX_TARGET_SHIFT    = 8.0f;    // hedef aci, merkezden en fazla
constexpr float    MAX_LEARN_SHIFT     = 6.0f;    // ogrenilen merkez, baslangictan en fazla
constexpr float    MAX_STEER_PWM       = 40.0f;
constexpr float    DEADBAND_RAMP_PWM   = 4.0f;
constexpr uint32_t SATURATION_LIMIT_MS = 1000;
constexpr float    RUNAWAY_SPEED       = 0.90f;   // m/s
constexpr uint32_t RUNAWAY_LIMIT_MS    = 500;
constexpr float    RUNAWAY_DISTANCE    = 1.0f;    // m, hedef konumdan sapma

// Eldiven haberlesmesi (eldiven kodundaki degerlerle AYNI olmali)
constexpr uint8_t  WIFI_CHANNEL      = 1;
constexpr uint32_t PACKET_MAGIC      = 0x43445450;   // "CDTP"
constexpr uint8_t  TEAM_ID           = 7;
constexpr uint8_t  TYPE_GLOVE        = 1;
constexpr uint8_t  TYPE_ROBOT        = 2;
constexpr uint32_t REMOTE_TIMEOUT_MS = 500;
constexpr uint32_t STATUS_PERIOD_MS  = 100;
constexpr float    MAX_YAW_LEAD      = 0.05f;        // m, donus hedefi en fazla bu kadar onde

// Hareket testi
constexpr uint32_t MOTION_PAUSE_MS      = 1000;
constexpr uint32_t DRIVE_TIME_MS        = 2000;
constexpr uint32_t SETTLE_MS            = 1500;
constexpr float    DRIVE_ACCEL          = 0.50f;   // m/s^2, yumusak hizlanma
constexpr float    TURN_DIFF_SPEED      = 0.16f;   // m/s, iki tekerlek hiz farki
constexpr uint32_t TURN_TIMEOUT_MS      = 4000;
constexpr float    MAX_TURN_DIFF        = 0.45f;   // m, jiroskop calismazsa sinir
constexpr float    MOTOR_PWM_PER_MPS    = 240.0f;  // donus icin ileri besleme tahmini
constexpr uint32_t AUTO_MOTION_DELAY_MS = 5000;

// ================= AYARLAR =================
constexpr uint32_t SETTINGS_VERSION = 14001;

// false: yalnizca bu dosyadaki ayarlar kullanilir, kayitli ayarlar yok sayilir.
// true : 'kaydet' ile kaydedilen ayarlar acilista yuklenir.
constexpr bool USE_SAVED_SETTINGS = false;

// 13 numarali kodun kaydettigi ayarlari aktarabilmek icin
struct SettingsV13 {
  uint32_t version;
  float kp, kd, speedGain, positionGain, learnRate;
  float yawGain, deadband, maxPwm, autoRestart;
};

struct Settings {
  uint32_t version;
  float kp;            // PWM / derece
  float kd;            // PWM / (derece/s)
  float speedGain;     // derece / (m/s)
  float positionGain;  // derece / m
  float learnRate;     // 1/s
  float yawGain;       // PWM / m
  float deadband;      // PWM
  float maxPwm;        // PWM (0-255)
  float autoRestart;   // 1 = dusunce kendiliginden yeniden basla
  float driveSpeed;    // m/s, hareket testi ileri-geri hizi
  float turnAngle;     // derece, hareket testi donus acisi
  float autoMotion;    // 1 = her denge baslangicinda testi yap
};

const Settings DEFAULT_SETTINGS = {
  SETTINGS_VERSION,
  32.0f,   // kp
  0.70f,   // kd
  20.0f,   // hiz
  30.0f,   // konum
  0.15f,   // ogren
  300.0f,  // yon
  6.0f,    // olu
  240.0f,  // maxpwm
  1.0f,    // oto
  0.20f,   // surus
  90.0f,   // donus
  0.0f     // otohareket (eldiven surumunde kapali)
};

Settings settings = DEFAULT_SETTINGS;
Preferences preferences;

struct Param {
  const char *name;
  float *value;
  float minValue;
  float maxValue;
  const char *unit;
};

Param params[] = {
  {"kp",     &settings.kp,           0.0f,  120.0f, "PWM/derece"},
  {"kd",     &settings.kd,           0.0f,    5.0f, "PWM/(derece/s)"},
  {"hiz",    &settings.speedGain,    0.0f,  100.0f, "derece/(m/s)"},
  {"konum",  &settings.positionGain, 0.0f,  150.0f, "derece/m"},
  {"ogren",  &settings.learnRate,    0.0f,    1.0f, "1/s"},
  {"yon",    &settings.yawGain,      0.0f, 2000.0f, "PWM/m"},
  {"olu",    &settings.deadband,     0.0f,   60.0f, "PWM"},
  {"maxpwm", &settings.maxPwm,      30.0f,  255.0f, "PWM"},
  {"oto",    &settings.autoRestart,  0.0f,    1.0f, "0/1"},
  {"surus",  &settings.driveSpeed,   0.05f,   0.40f, "m/s"},
  {"donus",  &settings.turnAngle,   30.0f,  180.0f, "derece"},
  {"otohareket", &settings.autoMotion, 0.0f,  1.0f, "0/1"},
};

// ================= DURUM =================
enum class State {
  CALIBRATING,
  ARMING,
  RUNNING,
  STOPPED
};

State state = State::CALIBRATING;

float angle = 0.0f;
float tiltRate = 0.0f;
float gyroOffset = 0.0f;
float accelerationMagnitude = 0.0f;

float balancePoint = 0.0f;       // ogrenilen denge merkezi
float startBalancePoint = 0.0f;
float targetAngle = 0.0f;
float velocity = 0.0f;           // m/s, ileri pozitif
float position = 0.0f;           // m, ileri pozitif
float previousPosition = 0.0f;
float leftOutput = 0.0f;
float rightOutput = 0.0f;
float balanceOutput = 0.0f;

int32_t leftZero = 0;
int32_t rightZero = 0;

uint32_t bootMs = 0;
uint32_t previousControlUs = 0;
uint32_t previousPrintMs = 0;
uint32_t runStartedMs = 0;
uint32_t saturatedSinceMs = 0;
uint32_t runawaySinceMs = 0;

uint32_t armStartedMs = 0;
float armAngleSum = 0.0f;
uint32_t armSamples = 0;
bool armMessagePrinted = false;

uint8_t imuFailures = 0;

// ---- Hareket testi ----
enum class MotionStep : uint8_t {
  NONE,
  START_PAUSE,
  FORWARD,
  SETTLE_FORWARD,
  BACKWARD,
  SETTLE_BACKWARD,
  TURN_RIGHT,
  SETTLE_RIGHT,
  TURN_LEFT,
  SETTLE_LEFT
};

MotionStep motionStep = MotionStep::NONE;
uint32_t stepStartedMs = 0;

float gyroZ = 0.0f;              // ham Z jiroskobu, derece/s
float gyroZOffset = 0.0f;
float yawAngle = 0.0f;           // donus sirasinda olculen aci, derece

float positionRef = 0.0f;        // m, robotun olmasi gereken konum
float velocityRef = 0.0f;        // m/s, robotun olmasi gereken hiz
float velocityTarget = 0.0f;     // m/s, rampali hedef
float yawRef = 0.0f;             // m, sol-sag tekerlek farki hedefi
float yawFeedforward = 0.0f;     // PWM
float turnStartRef = 0.0f;
bool turnReached = false;

bool autoMotionPending = false;
uint32_t autoMotionAtMs = 0;

// ---- Eldiven kumandasi ----
enum RemoteCommand : uint8_t {
  REMOTE_STOP = 0,
  REMOTE_FORWARD,
  REMOTE_BACKWARD,
  REMOTE_RIGHT,
  REMOTE_LEFT
};

struct __attribute__((packed)) Packet {
  uint32_t magic;
  uint8_t team;
  uint8_t type;
  uint8_t value;
  uint8_t sequence;
  int8_t forwardTilt;
  int8_t rightTilt;
};

const uint8_t BROADCAST[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};

portMUX_TYPE remoteMux = portMUX_INITIALIZER_UNLOCKED;
volatile uint8_t receivedCommand = REMOTE_STOP;
volatile uint32_t receivedAtMs = 0;
volatile bool remoteEverSeen = false;

bool radioReady = false;
RemoteCommand appliedCommand = REMOTE_STOP;
bool remoteTurning = false;
bool remoteArmed = false;   // denge basladiktan sonra once DUR gorulmeli
uint32_t lastStatusSentMs = 0;
uint8_t statusSequence = 0;

// BOOT dugmesi
bool previousButtonReading = HIGH;
bool stableButtonState = HIGH;
uint32_t buttonChangedMs = 0;

// Seri komut tamponu
char lineBuffer[48];
uint8_t lineLength = 0;
uint32_t lastCharMs = 0;

// ================= ENKODER =================
volatile int32_t leftCount = 0;
volatile int32_t rightCount = 0;
volatile uint8_t leftPrevious = 0;
volatile uint8_t rightPrevious = 0;

portMUX_TYPE encoderMux = portMUX_INITIALIZER_UNLOCKED;

DRAM_ATTR const int8_t transitionTable[16] = {
   0, -1,  1,  0,
   1,  0,  0, -1,
  -1,  0,  0,  1,
   0,  1, -1,  0
};

void IRAM_ATTR readLeftEncoder() {
  uint8_t current = (digitalRead(LEFT_C1) << 1) | digitalRead(LEFT_C2);
  portENTER_CRITICAL_ISR(&encoderMux);
  leftCount += transitionTable[(leftPrevious << 2) | current];
  leftPrevious = current;
  portEXIT_CRITICAL_ISR(&encoderMux);
}

void IRAM_ATTR readRightEncoder() {
  uint8_t current = (digitalRead(RIGHT_C1) << 1) | digitalRead(RIGHT_C2);
  portENTER_CRITICAL_ISR(&encoderMux);
  rightCount += transitionTable[(rightPrevious << 2) | current];
  rightPrevious = current;
  portEXIT_CRITICAL_ISR(&encoderMux);
}

void readEncoders(int32_t &left, int32_t &right) {
  portENTER_CRITICAL(&encoderMux);
  left = leftCount;
  right = rightCount;
  portEXIT_CRITICAL(&encoderMux);
}

// ================= MOBILE TELEMETRY BEGIN =================
struct MobileSample {
  uint32_t ms;
  float body, point, rate, z, yaw, pos, speed;
  int32_t left, right;
  uint8_t command, mode, flags, battery;
  uint16_t trips, starts;
};
struct MobileFrame {
  uint8_t version, index;
  uint16_t sequence;
  uint8_t body[16];
};
static_assert(sizeof(MobileSample)==48 && sizeof(MobileFrame)==20, "BLE layout");
static QueueHandle_t mobileQueue = nullptr;
static uint16_t mobileTrips = 0, mobileStarts = 0;
// Pil yuzdesi (0-100). Olcum eklenene kadar 100 gonderilir.
static uint8_t battery = 100;

static void mobileCapture() {
  static uint32_t last = 0;
  static uint16_t sequence = 0;
  uint32_t now = millis();
  if (!mobileQueue || now-last < 100) return;
  last = now;
  MobileSample s = {now, angle, balancePoint, tiltRate, gyroZ-gyroZOffset,
    yawAngle, position, velocity, 0, 0, uint8_t(appliedCommand), uint8_t(state),
    uint8_t(state==State::RUNNING ? 3 : 1), battery, mobileTrips, mobileStarts};
  readEncoders(s.left, s.right);
  MobileFrame frames[3];
  for (uint8_t i=0; i<3; ++i) {
    frames[i] = {1,i,sequence,{}};
    memcpy(frames[i].body, reinterpret_cast<const uint8_t*>(&s)+16*i,16);
  }
  ++sequence;
  xQueueOverwrite(mobileQueue, frames);
}

static void mobileTask(void*) {
  if (!NimBLEDevice::init("BalanceRobot")) { vTaskDelete(nullptr); return; }
  auto server = NimBLEDevice::createServer();
  server->advertiseOnDisconnect(true);
  auto service = server->createService("73920001-a408-47be-b98e-c180df8a19cf");
  auto value = service->createCharacteristic("73920002-a408-47be-b98e-c180df8a19cf",
    NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY);
  service->start();
  auto adv = NimBLEDevice::getAdvertising();
  adv->addServiceUUID(service->getUUID());
  adv->enableScanResponse(true);
  adv->setName("BalanceRobot");
  adv->start();
  MobileFrame frames[3];
  for (;;) {
    if (xQueueReceive(mobileQueue,frames,portMAX_DELAY) && server->getConnectedCount()) {
      for (auto &frame : frames) {
        value->setValue(reinterpret_cast<uint8_t*>(&frame),sizeof(frame));
        if (!value->notify()) break;
      }
    }
  }
}

// ================= MOBILE TELEMETRY END =================
// ================= IMU =================
bool writeRegister(uint8_t address, uint8_t value) {
  Wire.beginTransmission(MPU_ADDRESS);
  Wire.write(address);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool readRegisters(uint8_t address, uint8_t *data, uint8_t count) {
  Wire.beginTransmission(MPU_ADDRESS);
  Wire.write(address);

  if (Wire.endTransmission(false) != 0) {
    return false;
  }

  if (Wire.requestFrom(MPU_ADDRESS, count) != count) {
    while (Wire.available()) {
      Wire.read();
    }
    return false;
  }

  for (uint8_t i = 0; i < count; i++) {
    data[i] = Wire.read();
  }

  return true;
}

int16_t signedValue(const uint8_t *data) {
  return static_cast<int16_t>(
    (static_cast<uint16_t>(data[0]) << 8) | data[1]
  );
}

bool readMotionOnce(float &accelAngle, float &gyroX) {
  uint8_t data[14];

  if (!readRegisters(0x3B, data, sizeof(data))) {
    return false;
  }

  float ax = signedValue(&data[0]) / 16384.0f;
  float ay = signedValue(&data[2]) / 16384.0f;
  float azRaw = signedValue(&data[4]) / 16384.0f;

  // Olculen Z ekseni kalibrasyonu
  float az = (azRaw - 0.18f) / 1.02f;

  gyroX = signedValue(&data[8]) / 131.0f;
  gyroZ = signedValue(&data[12]) / 131.0f;   // donus (yaw) hizi

  accelerationMagnitude = sqrtf(ax * ax + ay * ay + az * az);

  // IMU montaji: X saga, Y arkaya, Z asagi. One egim pozitif.
  accelAngle = atan2f(ay, -az) * 180.0f / PI;

  return isfinite(accelAngle) &&
         isfinite(gyroX) &&
         isfinite(accelerationMagnitude);
}

bool readMotion(float &accelAngle, float &gyroX) {
  // Tek seferlik I2C hatasinda bir kez daha dene.
  return readMotionOnce(accelAngle, gyroX) ||
         readMotionOnce(accelAngle, gyroX);
}

bool setupImu() {
  uint8_t identity = 0;

  if (!readRegisters(0x75, &identity, 1) || identity != 0x68) {
    Serial.println("MPU6050 baglanti veya kimlik hatasi.");
    return false;
  }

  if (!writeRegister(0x6B, 0x01) ||   // uyandir, PLL saat
      !writeRegister(0x1A, 0x03) ||   // dahili filtre ~44 Hz
      !writeRegister(0x1B, 0x00) ||   // +/-250 derece/s
      !writeRegister(0x1C, 0x00)) {   // +/-2 g
    Serial.println("MPU6050 ayar hatasi.");
    return false;
  }

  delay(100);
  return true;
}

// ================= MOTORLAR =================
void enableDrivers(bool enable) {
  uint8_t level = enable ? HIGH : LOW;
  digitalWrite(LEFT_REN, level);
  digitalWrite(LEFT_LEN, level);
  digitalWrite(RIGHT_REN, level);
  digitalWrite(RIGHT_LEN, level);
}

void writeBridge(int forwardPin, int backwardPin, float command) {
  uint32_t duty = (uint32_t)lroundf(fabsf(command) * PWM_SCALE);

  if (duty > 1023) {
    duty = 1023;
  }

  if (command > 0.0f) {
    ledcWrite(backwardPin, 0);
    ledcWrite(forwardPin, duty);
  } else if (command < 0.0f) {
    ledcWrite(forwardPin, 0);
    ledcWrite(backwardPin, duty);
  } else {
    ledcWrite(forwardPin, 0);
    ledcWrite(backwardPin, 0);
  }
}

// Pozitif komut = ileri, 0-255 olcegi
void writeLeft(float command)  { writeBridge(LEFT_LPWM, LEFT_RPWM, command); }
void writeRight(float command) { writeBridge(RIGHT_RPWM, RIGHT_LPWM, command); }

void stopMotors() {
  enableDrivers(false);
  ledcWrite(LEFT_RPWM, 0);
  ledcWrite(LEFT_LPWM, 0);
  ledcWrite(RIGHT_RPWM, 0);
  ledcWrite(RIGHT_LPWM, 0);
  leftOutput = 0.0f;
  rightOutput = 0.0f;
  balanceOutput = 0.0f;
}

// Motor dislisi kucuk PWM'de donmez. Kucuk komutlari bu esigin
// ustune tasir; sifir civarinda yumusak gecis yapar.
float compensateDeadband(float command) {
  if (settings.deadband <= 0.0f) {
    return command;
  }

  float ramp = constrain(command / DEADBAND_RAMP_PWM, -1.0f, 1.0f);
  return command + settings.deadband * ramp;
}

// ================= AYAR KAYDI =================
void loadSettings() {
  settings = DEFAULT_SETTINGS;

  if (!USE_SAVED_SETTINGS) {
    Serial.println("Dosyadaki ayarlar kullaniliyor (kayitli ayarlar yok sayildi).");
    return;
  }

  preferences.begin("denge", true);
  size_t length = preferences.getBytesLength("ayar");

  if (length == sizeof(Settings)) {
    Settings stored;
    preferences.getBytes("ayar", &stored, sizeof(stored));

    if (stored.version == SETTINGS_VERSION) {
      settings = stored;
      Serial.println("Kayitli ayarlar yuklendi.");
    }
  } else if (length == sizeof(SettingsV13)) {
    SettingsV13 old;
    preferences.getBytes("ayar", &old, sizeof(old));

    if (old.version == 13001) {
      settings.kp = old.kp;
      settings.kd = old.kd;
      settings.speedGain = old.speedGain;
      settings.positionGain = old.positionGain;
      settings.learnRate = old.learnRate;
      settings.yawGain = old.yawGain;
      settings.deadband = old.deadband;
      settings.maxPwm = old.maxPwm;
      settings.autoRestart = old.autoRestart;
      Serial.println("13 numarali kodun kayitli ayarlari aktarildi.");
    }
  } else {
    Serial.println("Varsayilan ayarlar kullaniliyor.");
  }

  preferences.end();
}

void saveSettings() {
  settings.version = SETTINGS_VERSION;
  preferences.begin("denge", false);
  preferences.putBytes("ayar", &settings, sizeof(settings));
  preferences.end();
  Serial.println("Ayarlar kalici kaydedildi.");
}

void printSettings() {
  Serial.println("---- Ayarlar ----");
  for (const Param &p : params) {
    Serial.printf("%-7s = %.3f  (%s)\n", p.name, *p.value, p.unit);
  }
  Serial.println("Degistirmek icin ornek: kp=30   Kaydetmek icin: kaydet");
}

// ================= DURUM GECISLERI =================
const char *stateName() {
  switch (state) {
    case State::CALIBRATING: return "KALIBRASYON";
    case State::ARMING:      return "BEKLIYOR";
    case State::RUNNING:     return "DENGEDE";
    case State::STOPPED:     return "DURDU";
  }
  return "?";
}

void resetArming() {
  armStartedMs = 0;
  armAngleSum = 0.0f;
  armSamples = 0;
  armMessagePrinted = false;
}

void beginArming() {
  stopMotors();
  resetArming();
  state = State::ARMING;
  Serial.println("Robotu dik ve sabit tut. 3 saniye sonra denge baslar.");
}

void resetMotion() {
  motionStep = MotionStep::NONE;
  positionRef = 0.0f;
  velocityRef = 0.0f;
  velocityTarget = 0.0f;
  yawRef = 0.0f;
  yawFeedforward = 0.0f;
  turnReached = false;
  autoMotionPending = false;
  remoteTurning = false;
  remoteArmed = false;
  appliedCommand = REMOTE_STOP;
}

void stopBalancing(const char *reason, bool allowAutoRestart) {
  bool wasRunning = (state == State::RUNNING);
  bool wasInMotionTest = (motionStep != MotionStep::NONE);
  stopMotors();
  resetMotion();

  if (wasInMotionTest) {
    Serial.println("Hareket testi yarida kaldi.");
  }

  Serial.println(reason);

  if (wasRunning) {
    Serial.printf(
      "Sure: %.1f s | Ogrenilen merkez: %.2f (baslangic %.2f) | Konum: %.1f cm\n",
      (millis() - runStartedMs) / 1000.0f,
      balancePoint,
      startBalancePoint,
      position * 100.0f
    );
  }

  if (allowAutoRestart && settings.autoRestart >= 0.5f) {
    beginArming();
  } else {
    state = State::STOPPED;
    Serial.println("BOOT'a basip birak veya '1' gonder: yeniden baslar.");
  }
}

void startBalancing(float initialAngle) {
// ================= MOBILE TELEMETRY BEGIN =================
  ++mobileStarts;
// ================= MOBILE TELEMETRY END =================
  readEncoders(leftZero, rightZero);

  balancePoint = initialAngle;
  startBalancePoint = initialAngle;
  targetAngle = initialAngle;

  velocity = 0.0f;
  position = 0.0f;
  previousPosition = 0.0f;

  saturatedSinceMs = 0;
  runawaySinceMs = 0;
  runStartedMs = millis();

  resetMotion();

  if (settings.autoMotion >= 0.5f) {
    autoMotionPending = true;
    autoMotionAtMs = millis() + AUTO_MOTION_DELAY_MS;
  }

  enableDrivers(true);
  state = State::RUNNING;

  Serial.printf("Denge basladi. Baslangic merkezi: %.2f derece\n", initialAngle);

  if (autoMotionPending) {
    Serial.println("Hareket testi 5 saniye sonra baslayacak.");
  }
}

// ================= HAREKET TESTI =================
// Sol ve sag tekerlegin baslangictan beri gittigi yol farki (m).
// Pozitif: sol daha ileri gitti, robot saga dondu.
float currentWheelDiff() {
  int32_t leftRaw, rightRaw;
  readEncoders(leftRaw, rightRaw);
  float leftPos = (leftRaw - leftZero) * METERS_PER_COUNT;
  float rightPos = -(rightRaw - rightZero) * METERS_PER_COUNT;
  return leftPos - rightPos;
}

void enterStep(MotionStep step, const char *message) {
  motionStep = step;
  stepStartedMs = millis();

  if (message) {
    Serial.println(message);
  }
}

void startMotionTest() {
  if (state != State::RUNNING) {
    Serial.println("Hareket testi icin robot dengede olmali.");
    return;
  }

  if (motionStep != MotionStep::NONE) {
    Serial.println("Hareket testi zaten calisiyor.");
    return;
  }

  autoMotionPending = false;
  velocityTarget = 0.0f;
  enterStep(MotionStep::START_PAUSE, "Hareket testi basladi.");
}

void abortMotionTest(const char *reason) {
  if (motionStep == MotionStep::NONE) {
    return;
  }

  // Robot oldugu yerde ve oldugu yonde dengede kalsin.
  motionStep = MotionStep::NONE;
  velocityTarget = 0.0f;
  yawRef = currentWheelDiff();
  yawFeedforward = 0.0f;
  turnReached = false;

  Serial.println(reason);
}

void startTurn(MotionStep step, const char *message) {
  yawAngle = 0.0f;
  turnStartRef = yawRef;
  turnReached = false;
  enterStep(step, message);
}

// direction: +1 saga, -1 sola
void updateTurn(float direction, float dt, float wheelDiff, MotionStep nextStep) {
  if (turnReached) {
    return;
  }

  // Tekerlek farki hedefini sabit hizla ilerlet.
  yawRef += direction * TURN_DIFF_SPEED * dt;
  yawFeedforward = direction * (TURN_DIFF_SPEED * 0.5f) * MOTOR_PWM_PER_MPS;

  bool reached = fabsf(yawAngle) >= settings.turnAngle;
  bool timeout = (millis() - stepStartedMs) > TURN_TIMEOUT_MS ||
                 fabsf(yawRef - turnStartRef) > MAX_TURN_DIFF;

  if (reached || timeout) {
    // Donusu oldugu yerde dondur.
    yawRef = wheelDiff;
    yawFeedforward = 0.0f;
    turnReached = true;

    if (timeout && !reached) {
      Serial.printf(
        "UYARI: Jiroskop %.0f derece olctu, sinira gelindi. GyroZ kontrol edilmeli.\n",
        fabsf(yawAngle));
    }

    float turnedDiff = fabsf(wheelDiff - turnStartRef);
    if (fabsf(yawAngle) > 5.0f) {
      float track = turnedDiff / (fabsf(yawAngle) * DEG_TO_RAD);
      Serial.printf("Donus durduruldu: %.0f derece | Tahmini teker arasi: %.1f cm\n",
                    fabsf(yawAngle), track * 100.0f);
    }

    enterStep(nextStep, nullptr);
  }
}

void finishSettle(MotionStep nextStep, const char *message, bool afterTurn) {
  if (millis() - stepStartedMs < SETTLE_MS) {
    return;
  }

  if (afterTurn) {
    Serial.printf("Durduktan sonraki toplam donus: %.1f derece (hedef %.0f)\n",
                  fabsf(yawAngle), settings.turnAngle);
  }

  if (nextStep == MotionStep::TURN_RIGHT || nextStep == MotionStep::TURN_LEFT) {
    startTurn(nextStep, message);
  } else {
    enterStep(nextStep, message);
  }
}

// ================= ELDIVEN KUMANDASI =================
const char *remoteName(RemoteCommand c) {
  switch (c) {
    case REMOTE_STOP:     return "DUR";
    case REMOTE_FORWARD:  return "ILERI";
    case REMOTE_BACKWARD: return "GERI";
    case REMOTE_RIGHT:    return "SAG";
    case REMOTE_LEFT:     return "SOL";
  }
  return "?";
}

// Telsiz gorevinde calisir: sadece komutu ve zamani kaydeder.
void onRemoteReceive(const esp_now_recv_info_t *info, const uint8_t *data, int length) {
  if (length != (int)sizeof(Packet)) return;

  Packet packet;
  memcpy(&packet, data, sizeof(packet));

  if (packet.magic != PACKET_MAGIC || packet.team != TEAM_ID ||
      packet.type != TYPE_GLOVE || packet.value > REMOTE_LEFT) {
    return;
  }

  portENTER_CRITICAL(&remoteMux);
  receivedCommand = packet.value;
  receivedAtMs = millis();
  remoteEverSeen = true;
  portEXIT_CRITICAL(&remoteMux);
}

bool setupRadio() {
  WiFi.mode(WIFI_STA);
  WiFi.disconnect();

  // GPIO36/39 (sag enkoder) icin: telsiz guc tasarrufu kapali olmali.
  esp_wifi_set_ps(WIFI_PS_NONE);

  esp_wifi_set_promiscuous(true);
  esp_wifi_set_channel(WIFI_CHANNEL, WIFI_SECOND_CHAN_NONE);
  esp_wifi_set_promiscuous(false);

  if (esp_now_init() != ESP_OK) {
    Serial.println("ESP-NOW baslatilamadi. Eldiven calismayacak.");
    return false;
  }

  esp_now_register_recv_cb(onRemoteReceive);

  esp_now_peer_info_t peer = {};
  memcpy(peer.peer_addr, BROADCAST, 6);
  peer.channel = WIFI_CHANNEL;
  peer.ifidx = WIFI_IF_STA;
  peer.encrypt = false;

  if (esp_now_add_peer(&peer) != ESP_OK) {
    Serial.println("ESP-NOW alici eklenemedi.");
    return false;
  }

  Serial.println("Eldiven alicisi hazir (ESP-NOW).");
  return true;
}

// Son gecerli komut; 0,5 sn sinyal yoksa DUR.
RemoteCommand currentRemoteCommand() {
  uint8_t command;
  uint32_t at;

  portENTER_CRITICAL(&remoteMux);
  command = receivedCommand;
  at = receivedAtMs;
  portEXIT_CRITICAL(&remoteMux);

  if (millis() - at > REMOTE_TIMEOUT_MS) {
    return REMOTE_STOP;
  }

  return (RemoteCommand)command;
}

void stopRemoteTurn(float wheelDiff) {
  if (remoteTurning) {
    yawRef = wheelDiff;      // oldugu yonde kal
    yawFeedforward = 0.0f;
    remoteTurning = false;
  }
}

void applyRemote(float dt, float wheelDiff, RemoteCommand command) {
  // Denge basladiginda el egik kalmissa robot hemen yola cikmasin.
  if (!remoteArmed) {
    if (command == REMOTE_STOP) {
      remoteArmed = true;
    } else {
      command = REMOTE_STOP;
    }
  }

  if (command != appliedCommand) {
    Serial.printf("Eldiven: %s\n", remoteName(command));
    appliedCommand = command;
  }

  switch (command) {
    case REMOTE_FORWARD:
      stopRemoteTurn(wheelDiff);
      velocityTarget = settings.driveSpeed;
      break;

    case REMOTE_BACKWARD:
      stopRemoteTurn(wheelDiff);
      velocityTarget = -settings.driveSpeed;
      break;

    case REMOTE_RIGHT:
    case REMOTE_LEFT: {
      float direction = (command == REMOTE_RIGHT) ? 1.0f : -1.0f;
      velocityTarget = 0.0f;
      remoteTurning = true;
      yawRef += direction * TURN_DIFF_SPEED * dt;
      // Robot yetisemezse hedef cok one kacmasin
      yawRef = constrain(yawRef, wheelDiff - MAX_YAW_LEAD, wheelDiff + MAX_YAW_LEAD);
      yawFeedforward = direction * (TURN_DIFF_SPEED * 0.5f) * MOTOR_PWM_PER_MPS;
      break;
    }

    case REMOTE_STOP:
    default:
      stopRemoteTurn(wheelDiff);
      velocityTarget = 0.0f;
      break;
  }
}

void sendRobotStatus() {
  if (!radioReady) return;

  uint32_t now = millis();
  if (now - lastStatusSentMs < STATUS_PERIOD_MS) return;
  lastStatusSentMs = now;

  Packet packet;
  packet.magic = PACKET_MAGIC;
  packet.team = TEAM_ID;
  packet.type = TYPE_ROBOT;
  packet.value = (state == State::RUNNING) ? 1 : 0;
  packet.sequence = statusSequence++;
  packet.forwardTilt = 0;
  packet.rightTilt = 0;

  esp_now_send(BROADCAST, (const uint8_t *)&packet, sizeof(packet));
}

void updateMotion(float dt, float wheelDiff) {
  // Donus acisini Z jiroskobundan topla. Isaret yerine buyukluk
  // kullanildigi icin sensorun yon isareti sonucu bozmaz.
  yawAngle += (gyroZ - gyroZOffset) * dt;

  if (autoMotionPending &&
      motionStep == MotionStep::NONE &&
      (int32_t)(millis() - autoMotionAtMs) >= 0) {
    startMotionTest();
  }

  uint32_t elapsed = millis() - stepStartedMs;

  // Eldivenden hareket komutu gelirse calisan test iptal edilir.
  RemoteCommand remote = currentRemoteCommand();
  if (remote != REMOTE_STOP && motionStep != MotionStep::NONE) {
    abortMotionTest("Eldiven komutu geldi, hareket testi iptal edildi.");
  }

  switch (motionStep) {
    case MotionStep::NONE:
      applyRemote(dt, wheelDiff, remote);
      break;

    case MotionStep::START_PAUSE:
      velocityTarget = 0.0f;
      if (elapsed >= MOTION_PAUSE_MS) {
        enterStep(MotionStep::FORWARD, "Test: 2 sn ileri");
      }
      break;

    case MotionStep::FORWARD:
      velocityTarget = settings.driveSpeed;
      if (elapsed >= DRIVE_TIME_MS) {
        enterStep(MotionStep::SETTLE_FORWARD, "Test: duruyor");
      }
      break;

    case MotionStep::SETTLE_FORWARD:
      velocityTarget = 0.0f;
      finishSettle(MotionStep::BACKWARD, "Test: 2 sn geri", false);
      break;

    case MotionStep::BACKWARD:
      velocityTarget = -settings.driveSpeed;
      if (elapsed >= DRIVE_TIME_MS) {
        enterStep(MotionStep::SETTLE_BACKWARD, "Test: duruyor");
      }
      break;

    case MotionStep::SETTLE_BACKWARD:
      velocityTarget = 0.0f;
      finishSettle(MotionStep::TURN_RIGHT, "Test: saga donuyor", false);
      break;

    case MotionStep::TURN_RIGHT:
      updateTurn(+1.0f, dt, wheelDiff, MotionStep::SETTLE_RIGHT);
      break;

    case MotionStep::SETTLE_RIGHT:
      finishSettle(MotionStep::TURN_LEFT, "Test: sola donuyor", true);
      break;

    case MotionStep::TURN_LEFT:
      updateTurn(-1.0f, dt, wheelDiff, MotionStep::SETTLE_LEFT);
      break;

    case MotionStep::SETTLE_LEFT:
      if (elapsed >= SETTLE_MS) {
        Serial.printf("Durduktan sonraki toplam donus: %.1f derece (hedef %.0f)\n",
                      fabsf(yawAngle), settings.turnAngle);
        Serial.printf("Hareket testi bitti. Baslangica uzaklik: %.1f cm\n",
                      position * 100.0f);
        motionStep = MotionStep::NONE;
      }
      break;
  }

  // Hiz hedefini yumusak rampala, konum hedefini ilerlet.
  float maxChange = DRIVE_ACCEL * dt;
  velocityRef += constrain(velocityTarget - velocityRef, -maxChange, maxChange);
  positionRef += velocityRef * dt;
}

// ================= KALIBRASYON =================
bool calibrateGyro() {
  Serial.println("Kalibrasyon basladi. Robotu dik ve hareketsiz tut.");

  constexpr int SAMPLE_COUNT = 400;
  float gyroSum = 0.0f;
  float gyroSquareSum = 0.0f;
  float gyroZSum = 0.0f;
  float angleSum = 0.0f;

  for (int i = 0; i < SAMPLE_COUNT; i++) {
    float accelAngle;
    float gyroX;

    digitalWrite(STATUS_LED, (i % 40) < 5 ? HIGH : LOW);

    if (!readMotion(accelAngle, gyroX)) {
      Serial.println("Kalibrasyonda IMU okuma hatasi.");
      return false;
    }

    if (fabsf(accelAngle) > ARM_MAX_ANGLE ||
        accelerationMagnitude < 0.7f ||
        accelerationMagnitude > 1.3f) {
      Serial.println("Robot dik degil. Dik tut, tekrar denenecek.");
      return false;
    }

    gyroSum += gyroX;
    gyroSquareSum += gyroX * gyroX;
    gyroZSum += gyroZ;
    angleSum += accelAngle;
    delay(5);
  }

  float mean = gyroSum / SAMPLE_COUNT;
  float variance = gyroSquareSum / SAMPLE_COUNT - mean * mean;

  if (variance > 1.0f) {
    Serial.println("Kalibrasyonda hareket algilandi. Tekrar denenecek.");
    return false;
  }

  gyroOffset = mean;
  gyroZOffset = gyroZSum / SAMPLE_COUNT;
  angle = angleSum / SAMPLE_COUNT;

  Serial.printf("Kalibrasyon tamam. GyroX ofseti: %.3f | GyroZ ofseti: %.3f | Aci: %.2f\n",
                gyroOffset, gyroZOffset, angle);
  return true;
}

// ================= MOTOR OLU BOLGE OLCUMU =================
bool abortRequested() {
  return Serial.available() > 0 || digitalRead(BOOT_BUTTON) == LOW;
}

void measureDeadband() {
  if (state == State::RUNNING) {
    Serial.println("Once dengeyi durdur (0).");
    return;
  }

  stopMotors();
  state = State::STOPPED;

  Serial.println("OLU BOLGE OLCUMU: Tekerlekler HAVADA olmali!");
  Serial.println("3 saniye sonra basliyor. Iptal: herhangi bir tus / BOOT.");
  delay(3000);

  while (Serial.available() > 0) {
    Serial.read();
  }

  const char *names[4] = {"Sol ileri", "Sol geri", "Sag ileri", "Sag geri"};
  float results[4] = {-1, -1, -1, -1};

  enableDrivers(true);

  for (int i = 0; i < 4; i++) {
    bool left = (i < 2);
    float direction = (i % 2 == 0) ? 1.0f : -1.0f;

    int32_t l0, r0;
    readEncoders(l0, r0);

    for (int pwm = 1; pwm <= 120; pwm++) {
      if (abortRequested()) {
        stopMotors();
        Serial.println("Olcum iptal edildi.");

        // BOOT birakilinca yanlislikla denge baslamasin.
        while (digitalRead(BOOT_BUTTON) == LOW) delay(10);
        previousButtonReading = HIGH;
        stableButtonState = HIGH;
        while (Serial.available() > 0) Serial.read();
        return;
      }

      if (left) {
        writeLeft(direction * pwm);
      } else {
        writeRight(direction * pwm);
      }

      delay(40);

      int32_t l1, r1;
      readEncoders(l1, r1);
      int32_t moved = left ? (l1 - l0) : (r1 - r0);

      if (abs(moved) >= 4) {
        results[i] = pwm;
        break;
      }
    }

    writeLeft(0);
    writeRight(0);
    delay(400);
  }

  stopMotors();

  float smallest = 1000.0f;
  for (int i = 0; i < 4; i++) {
    Serial.printf("%-9s : %s%.0f\n", names[i],
                  results[i] < 0 ? "donmedi > " : "", results[i] < 0 ? 120.0f : results[i]);
    if (results[i] > 0 && results[i] < smallest) {
      smallest = results[i];
    }
  }

  if (smallest < 1000.0f) {
    Serial.printf("Oneri: olu=%.0f  (en kucuk degerin yaklasik %%70'i)\n",
                  roundf(smallest * 0.7f));
  }
}

// ================= SERI KOMUTLAR =================
void handleCommand(char *line) {
  // Bosluklari temizle, kucuk harfe cevir
  char *start = line;
  while (*start == ' ') start++;
  for (char *c = start; *c; c++) *c = tolower(*c);
  size_t n = strlen(start);
  while (n > 0 && start[n - 1] == ' ') start[--n] = '\0';

  if (n == 0) return;

  if (!strcmp(start, "0") || !strcmp(start, "dur")) {
    if (state == State::RUNNING || state == State::ARMING) {
      stopBalancing("Kullanici durdurdu.", false);
    } else {
      stopMotors();
      state = (state == State::CALIBRATING) ? state : State::STOPPED;
    }
    return;
  }

  if (!strcmp(start, "1") || !strcmp(start, "basla")) {
    if (state == State::STOPPED) beginArming();
    return;
  }

  if (!strcmp(start, "?") || !strcmp(start, "ayar")) {
    printSettings();
    return;
  }

  if (!strcmp(start, "kaydet")) {
    saveSettings();
    return;
  }

  if (!strcmp(start, "varsayilan")) {
    settings = DEFAULT_SETTINGS;
    Serial.println("Varsayilanlar yuklendi (kalici olmasi icin: kaydet).");
    printSettings();
    return;
  }

  if (!strcmp(start, "enk")) {
    int32_t l, r;
    readEncoders(l, r);
    Serial.printf("Enkoder SOL: %ld (%.1f cm) | SAG: %ld (%.1f cm)\n",
                  (long)l, l * METERS_PER_COUNT * 100.0f,
                  (long)-r, -r * METERS_PER_COUNT * 100.0f);
    Serial.println("Ileri itince ikisi de artmali. Bir tam tur = 1320 olmali.");
    return;
  }

  if (!strcmp(start, "olcum")) {
    measureDeadband();
    return;
  }

  if (!strcmp(start, "hareket")) {
    startMotionTest();
    return;
  }

  if (!strcmp(start, "iptal")) {
    if (motionStep == MotionStep::NONE) {
      autoMotionPending = false;
      Serial.println("Calisan hareket testi yok.");
    } else {
      abortMotionTest("Hareket testi iptal edildi. Robot oldugu yerde dengede.");
    }
    return;
  }

  // ad=deger veya ad deger
  char *separator = strchr(start, '=');
  if (!separator) separator = strchr(start, ' ');

  if (separator) {
    *separator = '\0';
    const char *name = start;
    float value = atof(separator + 1);

    for (Param &p : params) {
      if (!strcmp(name, p.name)) {
        value = constrain(value, p.minValue, p.maxValue);
        *p.value = value;
        Serial.printf("%s = %.3f\n", p.name, value);
        return;
      }
    }
  }

  Serial.println("Bilinmeyen komut. Liste icin: ?");
}

void readSerial() {
  while (Serial.available() > 0) {
    char c = Serial.read();
    lastCharMs = millis();

    if (c == '\n' || c == '\r') {
      lineBuffer[lineLength] = '\0';
      handleCommand(lineBuffer);
      lineLength = 0;
    } else if (lineLength < sizeof(lineBuffer) - 1) {
      lineBuffer[lineLength++] = c;
    }
  }

  // Satir sonu gonderilmiyorsa kisa bekleyip komutu isle.
  if (lineLength > 0 && millis() - lastCharMs > 150) {
    lineBuffer[lineLength] = '\0';
    handleCommand(lineBuffer);
    lineLength = 0;
  }
}

void readButton() {
  bool reading = digitalRead(BOOT_BUTTON);

  if (reading != previousButtonReading) {
    buttonChangedMs = millis();
    previousButtonReading = reading;
  }

  if (millis() - buttonChangedMs >= 40 && reading != stableButtonState) {
    stableButtonState = reading;

    if (stableButtonState == HIGH) {   // birakildi
      if (state == State::RUNNING || state == State::ARMING) {
        stopBalancing("BOOT ile durduruldu.", false);
      } else if (state == State::STOPPED) {
        beginArming();
      }
    }
  }
}

// ================= LED =================
void updateLed() {
  uint32_t t = millis();
  bool on = false;

  switch (state) {
    case State::CALIBRATING: on = (t % 1000) < 100; break;
    case State::ARMING:      on = (t % 200) < 100;  break;
    case State::RUNNING:     on = true;             break;
    case State::STOPPED:     on = (t % 2000) < 1000; break;
  }

  digitalWrite(STATUS_LED, on ? HIGH : LOW);
}

// ================= KONTROL =================
void updateArming() {
  bool upright =
    fabsf(angle) <= ARM_MAX_ANGLE &&
    fabsf(tiltRate) <= ARM_MAX_RATE &&
    accelerationMagnitude >= 0.85f &&
    accelerationMagnitude <= 1.15f;

  if (!upright) {
    if (armSamples > 0 && armMessagePrinted) {
      Serial.println("Hareket algilandi, sayac sifirlandi.");
    }
    resetArming();
    return;
  }

  if (armSamples == 0) {
    armStartedMs = millis();
  }

  armAngleSum += angle;
  armSamples++;

  if (!armMessagePrinted && millis() - armStartedMs > 300) {
    Serial.println("Dik ve sabit algilandi, sayiliyor...");
    armMessagePrinted = true;
  }

  if (millis() - armStartedMs >= ARM_HOLD_MS) {
    startBalancing(armAngleSum / armSamples);
  }
}

void updateBalance(float dt) {
  // --- Enkoderden konum ve hiz ---
  int32_t leftRaw, rightRaw;
  readEncoders(leftRaw, rightRaw);

  float leftPos = (leftRaw - leftZero) * METERS_PER_COUNT;
  float rightPos = -(rightRaw - rightZero) * METERS_PER_COUNT;

  // Enkoder govdeye gore donusu olcer. Govde egilince tekerlek
  // yerinde dursa bile sayim degisir; bunu duzelt.
  float bodyTilt = (angle - startBalancePoint) * DEG_TO_RAD;
  position = 0.5f * (leftPos + rightPos) + WHEEL_RADIUS_M * bodyTilt;

  float rawVelocity = (position - previousPosition) / dt;
  previousPosition = position;
  velocity += (rawVelocity - velocity) *
              (dt / (VELOCITY_TIME_CONSTANT + dt));

  float wheelDiff = leftPos - rightPos;

  // --- Hareket testi: konum, hiz ve yon hedeflerini gunceller ---
  // Test calismiyorken hedefler sifirdir ve davranis 13 ile aynidir.
  updateMotion(dt, wheelDiff);

  float positionError = position - positionRef;
  float velocityError = velocity - velocityRef;

  // --- Denge merkezi ogrenme ---
  // Robot hep bir yone kayiyorsa merkez o yone yanlistir.
  // Hareket sirasinda ogrenme durur (sapma surusten kaynaklanir).
  if (motionStep == MotionStep::NONE && fabsf(velocityRef) < 0.001f &&
      appliedCommand == REMOTE_STOP) {
    balancePoint -= settings.learnRate * settings.positionGain * positionError * dt;
    balancePoint = constrain(balancePoint,
                             startBalancePoint - MAX_LEARN_SHIFT,
                             startBalancePoint + MAX_LEARN_SHIFT);
  }

  // --- Hiz + konum dongusu -> hedef aci ---
  // Ileri kayiyorsa hedef geriye egilir. Robot bunu yapmak icin
  // once tekerlegi ileri surer, sonra geri doner.
  targetAngle = balancePoint
              - settings.speedGain * velocityError
              - settings.positionGain * positionError;
  targetAngle = constrain(targetAngle,
                          balancePoint - MAX_TARGET_SHIFT,
                          balancePoint + MAX_TARGET_SHIFT);

  // --- Aci dongusu (PD) ---
  float output = settings.kp * (angle - targetAngle) +
                 settings.kd * tiltRate;
  balanceOutput = output;

  // --- Yon tutma ve donus ---
  float steer = settings.yawGain * (wheelDiff - yawRef) - yawFeedforward;
  steer = constrain(steer, -MAX_STEER_PWM, MAX_STEER_PWM);

  float maxPwm = settings.maxPwm;
  leftOutput = constrain(compensateDeadband(output - steer), -maxPwm, maxPwm);
  rightOutput = constrain(compensateDeadband(output + steer), -maxPwm, maxPwm);

  writeLeft(leftOutput);
  writeRight(rightOutput);

  // --- Guvenlik ---
  uint32_t now = millis();

  if (fabsf(angle - balancePoint) >= FALL_ANGLE) {
// ================= MOBILE TELEMETRY BEGIN =================
    ++mobileTrips;
// ================= MOBILE TELEMETRY END =================
    stopBalancing("Robot dustu. Motorlar kapatildi.", true);
    return;
  }

  if (fabsf(output) >= maxPwm) {
    if (saturatedSinceMs == 0) saturatedSinceMs = now;
    if (now - saturatedSinceMs > SATURATION_LIMIT_MS) {
      stopBalancing("Motor gucu 1 sn boyunca sinirda kaldi. Durduruldu.", false);
      return;
    }
  } else {
    saturatedSinceMs = 0;
  }

  if (fabsf(velocity) > RUNAWAY_SPEED) {
    if (runawaySinceMs == 0) runawaySinceMs = now;
    if (now - runawaySinceMs > RUNAWAY_LIMIT_MS) {
      stopBalancing("Tekerlekler kontrolsuz hizlandi (robot havada mi?).", false);
      return;
    }
  } else {
    runawaySinceMs = 0;
  }

  if (fabsf(position - positionRef) > RUNAWAY_DISTANCE) {
    stopBalancing("Robot hedef konumdan 1 m'den fazla sapti. Durduruldu.", false);
  }
}

void controlStep() {
  uint32_t nowUs = micros();
  uint32_t elapsedUs = nowUs - previousControlUs;

  if (elapsedUs < CONTROL_PERIOD_US) {
    return;
  }

  previousControlUs = nowUs;

  if (state == State::RUNNING && elapsedUs > MAX_DELAY_US) {
    stopBalancing("Kontrol gecikmesi. Motorlar kapatildi.", false);
    return;
  }

  float accelAngle;
  float gyroX;

  if (!readMotion(accelAngle, gyroX)) {
    imuFailures++;
    if (imuFailures >= 3) {
      if (state == State::RUNNING || state == State::ARMING) {
        stopBalancing("IMU okuma hatasi. Motorlar kapatildi.", false);
      }
      imuFailures = 0;
    }
    return;
  }
  imuFailures = 0;

  float dt = min(elapsedUs, MAX_DELAY_US) / 1000000.0f;

  // Bu montajda gyroX ters isaretli; one egim pozitif.
  tiltRate = -(gyroX - gyroOffset);

  // Dururken jiroskop sapmasini yavasca guncelle
  if (state != State::RUNNING &&
      fabsf(gyroX - gyroOffset) < 1.0f &&
      accelerationMagnitude > 0.9f &&
      accelerationMagnitude < 1.1f) {
    gyroOffset += 0.0005f * (gyroX - gyroOffset);

    if (fabsf(gyroZ - gyroZOffset) < 1.0f) {
      gyroZOffset += 0.0005f * (gyroZ - gyroZOffset);
    }
  }

  // Tamamlayici filtre
  if (elapsedUs > MAX_DELAY_US) {
    angle = accelAngle;
  } else {
    float alpha = FILTER_TIME_CONSTANT / (FILTER_TIME_CONSTANT + dt);
    angle = alpha * (angle + tiltRate * dt) + (1.0f - alpha) * accelAngle;
  }

  if (state == State::ARMING) {
    updateArming();
  } else if (state == State::RUNNING) {
    updateBalance(dt);
  }
// ================= MOBILE TELEMETRY BEGIN =================
  mobileCapture();
// ================= MOBILE TELEMETRY END =================
}

void printTelemetry() {
  uint32_t now = millis();

  if (state == State::RUNNING) {
    if (now - previousPrintMs < 100) return;
    previousPrintMs = now;

    // Seri Cizici (Serial Plotter) ile de okunabilir bicim
    Serial.printf(
      "aci:%.2f,merkez:%.2f,hedef:%.2f,hiz_cm_s:%.1f,konum_cm:%.1f,"
      "hedefkonum_cm:%.1f,pwm:%.0f,komut:%d\n",
      angle, balancePoint, targetAngle,
      velocity * 100.0f, position * 100.0f,
      positionRef * 100.0f, balanceOutput, (int)appliedCommand
    );
  } else if (state != State::CALIBRATING) {
    if (now - previousPrintMs < 1000) return;
    previousPrintMs = now;
    Serial.printf("Durum: %s | Aci: %.2f | Acisal hiz: %.1f\n",
                  stateName(), angle, tiltRate);
  }
}

// ================= SETUP / LOOP =================
void setup() {
  bootMs = millis();

  const int outputs[] = {
    LEFT_RPWM, LEFT_LPWM, LEFT_REN, LEFT_LEN,
    RIGHT_RPWM, RIGHT_LPWM, RIGHT_REN, RIGHT_LEN,
    STATUS_LED
  };

  for (int pin : outputs) {
    digitalWrite(pin, LOW);
    pinMode(pin, OUTPUT);
  }

  Serial.setTxBufferSize(1024);
  Serial.begin(115200);

  const int pwmPins[] = {LEFT_RPWM, LEFT_LPWM, RIGHT_RPWM, RIGHT_LPWM};
  for (int pin : pwmPins) {
    if (!ledcAttach(pin, PWM_FREQUENCY, PWM_RESOLUTION)) {
      Serial.println("PWM kurulum hatasi. Bataryayi kapat.");
      state = State::STOPPED;
      while (true) delay(1000);
    }
    ledcWrite(pin, 0);
  }

  stopMotors();

  pinMode(BOOT_BUTTON, INPUT_PULLUP);

  pinMode(LEFT_C1, INPUT);
  pinMode(LEFT_C2, INPUT);
  pinMode(RIGHT_C1, INPUT);
  pinMode(RIGHT_C2, INPUT);

  leftPrevious = (digitalRead(LEFT_C1) << 1) | digitalRead(LEFT_C2);
  rightPrevious = (digitalRead(RIGHT_C1) << 1) | digitalRead(RIGHT_C2);

  attachInterrupt(digitalPinToInterrupt(LEFT_C1), readLeftEncoder, CHANGE);
  attachInterrupt(digitalPinToInterrupt(LEFT_C2), readLeftEncoder, CHANGE);
  attachInterrupt(digitalPinToInterrupt(RIGHT_C1), readRightEncoder, CHANGE);
  attachInterrupt(digitalPinToInterrupt(RIGHT_C2), readRightEncoder, CHANGE);

  Wire.begin(21, 22);
  Wire.setClock(I2C_CLOCK);
  Wire.setTimeOut(5);

  Serial.println();
  Serial.println("CDTP denge robotu - surum 15 (eldiven kumandasi)");
  loadSettings();
  radioReady = setupRadio();
  printSettings();

  while (!setupImu()) {
    stopMotors();
    Serial.println("IMU tekrar deneniyor...");
    delay(1000);
  }

  state = State::CALIBRATING;
// ================= MOBILE TELEMETRY BEGIN =================
  mobileQueue = xQueueCreate(1, 3*sizeof(MobileFrame));
  if (mobileQueue) xTaskCreatePinnedToCore(mobileTask,"mobile",6144,nullptr,1,nullptr,0);
// ================= MOBILE TELEMETRY END =================
}

void loop() {
  sendRobotStatus();
  readSerial();
  readButton();
  updateLed();

  if (state == State::CALIBRATING) {
    stopMotors();

    if (millis() - bootMs < CALIBRATION_WAIT_MS) {
      return;
    }

    if (calibrateGyro()) {
      previousControlUs = micros();
      beginArming();
    } else {
      delay(500);
    }
    return;
  }

  controlStep();
  printTelemetry();
}
