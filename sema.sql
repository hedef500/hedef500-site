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
