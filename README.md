# Denge / iPhone

## Expo Go ile hızlı başlangıç

Bilgisayar ve iPhone aynı Wi-Fi ağında olmalı. Expo Go'nun SDK 58 destekleyen
sürümünü kullanın. Proje klasöründe bağımlılıklar zaten kuruluysa doğrudan
`npm start` çalıştırın. Yeni kopyada önce Node 24 ile `npm ci` çalıştırın.
Terminaldeki QR kodunu iPhone kamerasıyla okutun. Yerel ağ ve kamera izinlerini verin.
Bilgisayarda Metro açık kalmalı. Apple geliştirici hesabı ve Java gerekmez.

Ayarlar → Geliştirici simülasyonu → Dengede seçin. Testler bölümünde bir test açın.
Testi Başlat ve Testi Bitir düğmelerini kullanın. Geçmişten ölçümlere ve varsa
videoya ulaşın. Expo Go içinde gerçek Bluetooth bağlantısı ve otomatik takip yoktur.
Gerçek kamera önizlemesi ve sessiz kayıt expo-camera üzerinden çalışır. Görsel
doğrulama olmadığı için bu denemeler başarılı olarak değerlendirilmez.

## Özel iOS uygulaması

Gerçek BLE ve takip için iPhone'a kurulu bir yerel derleme gerekir. Apple
imzalama yetkisi ve Xcode olan bir Mac'te `npm ci`, `npx expo prebuild --platform ios`,
`npx expo run:ios --device` ve sonraki çalıştırmalarda
`npx expo start --dev-client` kullanın. Mac olmadan EAS alternatifi için yapılandırma
hazırdır. Bu proje EAS'a yüklenmedi. Telefonun bilgisayardan bağımsız çalışması
için gömülü JavaScript içeren imzalı Release sürümü gerekir.

modules/robot/ios altında AVFoundation, yerel H.264 kayıt ve C++ Lucas-Kanade
takibi bulunur. Dikey çekim, merkezden kırpma, iki elle seçilmiş alan, 3 ölçekli
ileri-geri izleme ve iz kaybı denetimi kullanılır. iPhone üzerinde derleme, kamera
hizalaması, performans, izinler, kayıt ve BLE henüz doğrulanmadı. Sentetik testi
çalıştırmak için

```bash
g++ -O2 -std=c++17 tests/flow.cpp modules/robot/ios/DengeFlow.cpp -o /tmp/testflow
/tmp/testflow
```

## Android için alternatif kurulum

Ubuntu üzerinde Node 24, JDK 21, Android SDK ve USB hata ayıklaması açık
Android 7+ (API 24+) fiziksel cihaz kullanın. Android Studio SDK dizini
farklıysa ANDROID_HOME değerini değiştirin. Android Studio SDK Manager'dan
Command-line Tools (latest) kurulu olmalı.

```bash
cd ~/cdtp_mobile/cdtp
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
sdkmanager --licenses
sdkmanager 'platform-tools' 'platforms;android-37.0' 'build-tools;37.0.0' 'ndk;27.1.12297006' 'cmake;3.22.1'
npm ci
npx expo prebuild --platform android --no-install
adb devices
adb reverse tcp:8081 tcp:8081
npx expo run:android --device
```

Telefondaki USB iznini onaylayın. Sonraki geliştirme oturumlarında
`npx expo start --dev-client` kullanın. Yerel modül değişince yeniden derleyin.
Bilgisayardan bağımsız çalıştırma için `npx expo run:android --variant release --device`
kullanın. Bu yerel deneme içindir. Dağıtım için kendi imzanız gerekir.
Android projesi app.json ve modules/robot üzerinden üretilir. Web desteklenmez.

```bash
npx tsc --noEmit
npx expo lint
npm test
npm run test:firmware # Üst dizindeki taslak, yedek ve g++ gerekir
npx expo export --platform android
(cd android && ./gradlew app:assembleDebug -PreactNativeArchitectures=arm64-v8a)
```

## Kullanım

1. Bağlantı → Robot Ara → izinler → BalanceRobot → Bağlan. Eski Android
   sürümlerinde konum hizmetini açın. Başka BLE tarayıcısının bağlantısını kapatın.
   İlk veri kalibrasyondan sonra gelir. Telefon bildirimlere abone olur.
2. Ayarlar → tekerlek açıklığı, pozitif dönüş yönü ve resmi kabul eşiklerini
   girin. Dönüşte sol pozitif kabul edilir. Dönüş için ölçülmüş açıklık veya
   doğrulanmış işaret gerekir. Bilinmeyen değerleri boş bırakın.
3. Testler → mod → kamera izni. Telefonu dik ve sabit tutun. Robot dengede ve
   dururken çerçeveyi sürükleyin. Kayıttan önce yeniden çizilebilir. Görevde
   robot, kutu, hedef ve istasyonu ayrı seçin. Kutu kutucuğu yalnızca yükü
   kapsamalı. Testi Başlat'a basın. Hareketi eldivenle verin.
4. Denge ve şarj süre sonunda biter. Yönlendirmede her eylemi ayrı deneyin.
   Dur testi için önce hareket edip sonra durun. Görevde hedefte 5 sn kalıp
   istasyona gidin. Testi Bitir ile raporu açın. Kesilen takibi düzeltmek için
   denemeyi bitirip yeniden çerçeveleyin. Geçmiş yerel olarak saklanır.
5. Geliştirme sürümünde Ayarlar → Geliştirici simülasyonu açıkça etkinleştirilir.
   Yalnızca telemetriyi değiştirir. Gerçek kamera gerekir. Simülasyon kayıtları
   etiketlidir. Gerçek test öncesi kapatıp yeniden bağlanın.

## Uygulama sınırları

- src/radio.ts ve protocol.ts bildirimleri çözer. src/engine.ts zaman damgalarını
  telefonun monoton saatiyle eşler. Tekerlek ve açısal hız integrali cihaz
  aralığını kullanır. Bluetooth gecikmesi ölçülmemiştir. Saatler donanımsal
  olarak senkron değildir. 500 ms üzeri örnek boşluğu sonucu eksik bırakır.
- Gövde düzeltmeli konumdan net ilerleme ve eşik aşan hareketlerin mutlak
  toplamı çıkarılır. Başlangıç gürültü eşiği 18 mm. İşareti bilinen jiroskop
  ve aynı eksendeki tekerlek dönüşleri yakınsa %80/%20 kullanılır.
  Görsel yön görüntü düzlemindedir. Ölçek ve kamera pozu bilinmediği için
  metre veya fiziksel yön açısına karıştırılmaz. Görüntü hareketi bağımsız
  doğrulama sağlar. Yanal dönüşü kamera her açıdan göremez.
- Android CameraX 1.5.1 önizleme, kayıt ve analizde ortak kırpma alanı kullanır.
  OpenCV 4.11.0 yerel gri görüntüde köşeler ve piramitli Lucas-Kanade akışıyla
  kullanıcı seçimini izler. En uzun kenar en çok 640 piksel, hedef üst sınır
  20 kare/sn. Otomatik nesne tanıma yoktur. Doku kaybı, örtülme, zemin
  özellikleri, yansıma, hareket bulanıklığı ve perspektif sapma yapabilir.
  Devrilme için görüntü dönüşü, kenar dağılımı, kutu oranı ve üst-alt kayma
  süreyle değerlendirilir. 48° ve 800 ms başlangıç değerleri sahada ayarlanmalıdır.
  Kutu ilişkisi iki seçim arasındaki göreli mesafeden tahmin edilir.
- Şarj ve pil bu firmware ile bilinmiyor. Şarj ve görev geçemez. Otomatik
  karar uygulamadan değiştirilemez. Dosyalar imzalı değildir.
- Telefonun uygulama dizininde run-<başlangıç>.json ve varsa <başlangıç>.mp4
  saklanır. Ses kaydedilmez. Eşzamanlı kayıt desteklenmezse ölçüm kaydı kullanılır.
  Rapor test sonunda yazılır. Uygulama zorla kapatılırsa yarım test kaybolabilir.
  Silme veya kaldırma öncesi kayıtları koruyun. Geliştirme paketinden örnek erişim
  `adb shell run-as tr.cdtp.denge ls files`.
- [Firmware ve kurulum](../README.md), [protokol](../BLE_PROTOCOL.md),
  [donanım doğrulaması](../HARDWARE_TESTING.md).

## Sınırlı bellekle Ubuntu derlemesi

Yukarıdaki SDK kurulumu, npm ci ve prebuild adımlarından sonra çalıştırın.
Bu betik ilk iki mantıksal işlemciyi ve tek Gradle çalışanını kullanır.
Android Studio ve diğer büyük derlemeleri aynı anda çalıştırmayın.
Cihaz mimarisini `adb shell getprop ro.product.cpu.abi` ile doğrulayın.
Aşağıdaki komutlar arm64-v8a içindir.

```bash
bash scripts/build-android.sh debug
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:8081 tcp:8081
npx expo start --dev-client --max-workers 1
```

Bağımsız sürüm için geliştirme sunucusunu durdurduktan sonra

```bash
bash scripts/build-android.sh release
adb install -r android/app/build/outputs/apk/release/app-release.apk
```
