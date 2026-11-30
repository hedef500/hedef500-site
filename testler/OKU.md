# Sunucu testleri

Node 24, `node:sqlite` üstünde sahte D1 kullanır (ağ yok, Cloudflare yok).

```
cd "<site deposu>"
node --no-warnings --test
```

- `--no-warnings`: `node:sqlite` ExperimentalWarning çıktısını bastırır.
- Node 24'te `--test testler/` biçimi klasörü dosya sanır; argümansız `--test` kullanın
  (`testler/` altındaki `*.test.mjs` dosyalarını kendisi bulur).
