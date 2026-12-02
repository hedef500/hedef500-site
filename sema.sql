CREATE TABLE IF NOT EXISTS isaret (
  kod TEXT NOT NULL,
  gorev INTEGER NOT NULL,
  tarih TEXT NOT NULL,
  tamam INTEGER NOT NULL DEFAULT 0,
  onayli INTEGER NOT NULL DEFAULT 0,
  zaman TEXT,
  degisme TEXT NOT NULL,
  adet INTEGER,
  PRIMARY KEY (kod, gorev)
);

CREATE INDEX IF NOT EXISTS isaret_degisme ON isaret(degisme);

-- Kısa QR (3.53): şifreli haftalık program. i kayıt kimliği, yazma = SHA-256(yazma belgesi), veri şifreli (base64url).
CREATE TABLE IF NOT EXISTS program (
  i TEXT PRIMARY KEY,
  yazma TEXT NOT NULL,
  veri TEXT NOT NULL,
  degisme TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS program_degisme ON program(degisme);

CREATE TABLE IF NOT EXISTS koc (
  kod TEXT PRIMARY KEY,
  yetki TEXT NOT NULL,
  zaman TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notlar (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kod TEXT NOT NULL,
  n TEXT NOT NULL,
  hafta TEXT NOT NULL,
  tarih TEXT NOT NULL,
  c TEXT,
  zaman TEXT NOT NULL,
  okundu TEXT,
  iletildi INTEGER NOT NULL DEFAULT 0,
  UNIQUE(kod, n)
);

CREATE INDEX IF NOT EXISTS notlar_kod ON notlar(kod);
CREATE INDEX IF NOT EXISTS notlar_zaman ON notlar(zaman);
-- Kısmi dizinler: yalnız içeriği duran (iletilmemiş) notlar. 30 gün içerik silme (eskileriSil) ve koçun bekleyen
-- notları (cek.js notlariOku) iletilmiş satırları taramaz.
CREATE INDEX IF NOT EXISTS notlar_icerik_zaman ON notlar(zaman) WHERE c IS NOT NULL;
CREATE INDEX IF NOT EXISTS notlar_icerik_kod ON notlar(kod) WHERE c IS NOT NULL;
