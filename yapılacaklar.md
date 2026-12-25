# Mobil uygulama yapılacaklar — ArUco ile görsel takip

Amaç, kullanıcının ekranda robotun çevresine kutu çizmesine gerek kalmadan kamerada ilaç kutusunu otomatik bulmak ve hareketini izlemek. İlk doğrulama Android telefonda ve gerçek robotla yapılacak.

## 1. Korunacak kısımlar

- **ESP32 kodu, Bluetooth bağlantısı ve veri paketi değişmeyecek.** `src/radio.ts` ve `src/protocol.ts` mevcut haliyle kalacak.
- **Mesafe, net ilerleme, hız, eğim ve fiziksel dönüş açısı mevcut robot verilerinden aynı şekilde hesaplanacak.** `src/engine.ts` içindeki `Odom` hesabına dokunma. Görüntüdeki piksel hareketini metreye ekleme.
- Telefon robota komut göndermeyecek. Robotu eldivenle yöneteceğiz.

## 2. İşaretleri hazırla ve robota yerleştir

- [ ] Bir ArUco sözlüğü seç. İlaç kutusunun üstü ve kameradan görülebilecek yan yüzleri için farklı kimliklerde işaretler üret. Hangi kimliğin hangi yüze ait olduğunu kaydet.
- [ ] Yazdırılabilir dosyaları, baskı ölçülerini ve yerleşim şemasını depoya ekle. Uygulamada aynı sözlüğü ve kimlikleri kullan.
- [ ] İşaretleri beyaz kenar boşluğunu koruyarak, kare biçimi bozulmadan yazdır. Çıktıları kutuya düz ve kırışıksız yapıştır. Gerçek test mesafesinde okunabildiğini kontrol et.

**Önemli:** Kutudaki işaret yalnızca kutunun konumunu gösterir. Kutu düşerse kamera kutuyu izlemeye devam edebilir. Bütünleşik görevde kutunun robot üzerinde kaldığını doğrulamak için robot gövdesine ayrı kimlikli bir işaret eklemeyi ekiple kararlaştır. Bağımsız doğrulama yoksa taşıma sonucunu **Eksik veri** olarak bırak.

## 3. Görüntü işlemeyi değiştir

- [ ] Android'de `modules/robot/android/src/main/java/tr/robot/` altındaki `RobotModule.kt` ve `Track.kt` dosyalarını incele. Manuel seçime dayalı takibi ArUco algılamasıyla değiştir. Önce mevcut OpenCV paketinde ArUco desteğini doğrula.
- [ ] Kamera karelerini telefonda işle. Yalnızca tanımlı kimlikleri kabul et. Arayüze kimlik, dört köşe, merkez, görünürlük ve zaman bilgisi gönder.
- [ ] Birden fazla yüz görünürse aynı kutuyu tek nesne olarak göster. Görünen yüz değiştiğinde bunu ani hareket veya devrilme sayma.
- [ ] `src/Camera.tsx` ve `src/app/index.tsx` içinde robot ve kutu için elle çerçeve çizme zorunluluğunu kaldır. Hedef ve şarj istasyonu bölgelerini elle seçme özelliğini koru.
- [ ] Görüntüde işaretin çevresini çiz. Kullanıcıya **Kutu aranıyor**, **Kutu izleniyor** veya **Takip kayıp** göster. İşaret tekrar görünürse otomatik olarak takibe dön. Eski çerçeveyi ekranda bırakma.
- [ ] `src/engine.ts` içindeki görsel değerlendirmeyi yeni verilere uyarla. Görüntüdeki hareket yönünü kameradan hesapla. İşaretin kendi düzleminde dönmesini veya kaybolmasını tek başına devrilme sayma. ESP32 düşme korumasını görsel devrilmeden ayrı kaydet.
- [ ] iOS'ta `modules/robot/ios/` altındaki mevcut takip yolunu ayrıca değerlendir. ArUco desteği doğrulanmayan platformda kullanıcıya bu özelliği kullanılabilir gösterme.

## 4. Mobil testleri ve raporları kontrol et

- [ ] **Statik Denge:** 30 saniyelik testte robotun dik duruşunu, görsel hareketi ve takip kesintilerini kontrol et.
- [ ] **Robot Yönlendirmesi:** İleri, geri, sağa ve sola dönüş ile durmayı ayrı dene. 0,8–1,2 m mesafe aralığını ve 90° dönüş hedefini koru. Dönüş toleransı ve durma eşiklerini ekipten doğrula.
- [ ] **Şarj Etme:** İlk 5 saniyede gerçek şarj başlangıcını kontrol et. Şarj bilgisi yoksa istasyona yaklaşmayı başarı sayma.
- [ ] **Bütünleşik Görev:** Kutuyla hareket, hedefte 5 saniye bekleme, istasyona geçiş ve şarj sırasını doğrula. Kutu ayrılması ile işaretin geçici olarak örtülmesini ayırt et.
- [ ] Video kaydını, saniyelik ölçümleri, bağlantı ve takip kesintilerini, sonuç nedenlerini ve geçmişten rapor açmayı kontrol et. Gerekli veri eksikken test başarılı olmamalı.

## 5. Teslimden önce

- [ ] Sabit telefonla tepeden ve çapraz açıdan, farklı ışık ve mesafelerde dene. İşaretin kapanması, tekrar görünmesi, yanlış kimlik, normal dönüş, devrilme ve kutunun ayrılması için test yap.
- [ ] Aynı kayıtlı Bluetooth verisini değişiklikten önce ve sonra çalıştır. Mesafe, net ilerleme ve hız sonuçlarının aynı kaldığını doğrula.
- [ ] Otomatik testleri ekle. `npm test`, `npx tsc --noEmit` ve `npx expo lint` çalıştır.
- [ ] Yeni bağımsız Android APK oluştur. Gerçek telefonda Bluetooth, kamera ve video kaydını aynı anda dene. Expo Go bu doğrulama için yeterli değil.
- [ ] Kullanım kılavuzunu yeni takip akışına göre güncelle. Test edilen telefon, işaret boyutu, kamera mesafesi ve gözlenen sorunları yaz. Yeni APK'yı ve baskı dosyalarını ekiple paylaş.
