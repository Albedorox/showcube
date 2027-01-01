-- Selbstkontrolle für „Vorlage aus Bild“: Der Designer vergleicht das Ergebnis mit dem Original und lässt die KI bei
-- Auffälligkeiten nachbessern. Jede Nachbesserung gehört zur selben Analyse (kein zusätzliches Kontingent), ist aber
-- begrenzt: höchstens zwei Runden und eine Kostengrenze pro Analyse. Beides prüft die Edge Function anhand dieser Spalten.
-- Schreiben kann weiterhin nur die Edge Function (Secret Key), Betriebe lesen nur ihre eigenen Zeilen.
alter table public.ki_analysen
  add column runden int not null default 0 check (runden >= 0),   -- begonnene Nachbesserungen
  add column kosten_cent numeric(8, 2);                           -- geschätzte KI-Kosten der Analyse samt Nachbesserungen (US-Cent)
