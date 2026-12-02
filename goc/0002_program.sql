-- Kısa QR (3.53): canlı veritabanına bir kez uygulanır.
-- Kısa QR (3.53): şifreli haftalık program. i kayıt kimliği, yazma = SHA-256(yazma belgesi), veri şifreli (base64url).
CREATE TABLE IF NOT EXISTS program (
  i TEXT PRIMARY KEY,
  yazma TEXT NOT NULL,
  veri TEXT NOT NULL,
  degisme TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS program_degisme ON program(degisme);
