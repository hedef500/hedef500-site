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
