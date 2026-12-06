# Sunucu testleri

Node 24, `node:sqlite` üstünde sahte D1 kullanır (ağ yok, Cloudflare yok).

```
cd "<site deposu>"
node --no-warnings --test
```

- `--no-warnings`: `node:sqlite` ExperimentalWarning çıktısını bastırır.
- Node 24'te `--test testler/` biçimi klasörü dosya sanır; argümansız `--test` kullanın
  (`testler/` altındaki `*.test.mjs` dosyalarını kendisi bulur).

## Öğrenci sayfası — gerçek tarayıcıda (elle)

```
node --no-warnings testler/tarayici_isaret.mjs [ekran.png]
```

Yerel API (`sunucu/calistir.mjs`, geçici veritabanı) + durağan dosya sunucusu + görünmez Microsoft Edge ile `p/` sayfasını
`ornek_baglanti.txt` bağlantısıyla açar ve "Çözdüğün soru" kutusunu sınar (0 ile işaretlenmez, boş kutu uyarı verir,
12 ile kaydedilir, işaretliyken 0'a çekilen sayı gönderilmez). Canlı sunucuya dokunmaz. `node --test` bunu çalıştırmaz
(adı `*.test.mjs` değil); öğrenci sayfasında değişiklik yapınca yayından önce çalıştırın.
