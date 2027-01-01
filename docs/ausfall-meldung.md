# Ausfall-Meldung

Fällt ein Bildschirm aus, meldet sich ShowCube per E-Mail und als Push-Nachricht aufs Handy. Ist er wieder da, kommt noch
eine kurze Nachricht. Das gehört zur Cloud-Stufe und läuft auf dem Server, das Panel muss dafür nicht offen sein.

## So stellst du es ein

Im Panel unter **Bildschirme**, gleich unter der Überschrift:

- **„Melde dich, wenn ein Bildschirm ausfällt“** ist von Anfang an eingeschaltet.
- **Nach 5, 10, 30 oder 60 Minuten.** Standard sind 10. Kurze Aussetzer im WLAN melden wir so nicht.
- **E-Mail und Push, nur E-Mail oder nur Push.** Die E-Mail geht an alle Konten des Betriebs mit bestätigter Adresse.
- **„Push auf diesem Gerät einschalten“** einmal auf jedem Handy oder Rechner antippen, der die Nachricht bekommen soll.
  Auf dem iPhone geht Push nur, wenn ShowCube als App auf dem Home-Bildschirm liegt. Das Panel zeigt dann den Weg dorthin.
- **„Test schicken“** schickt sofort eine Probe an dein eigenes Konto, höchstens fünf pro Stunde.

Öffnet ein Admin den Betrieb eines Kunden, sieht er dieselben Knöpfe. Push und Test gelten dann für sein eigenes Konto.
Die echte Meldung geht weiter nur an die Konten des Kunden.

Beim ausgefallenen Bildschirm steht, wann die Meldung wirklich raus ging. In der Demo wird nichts verschickt.

## Wann eine Meldung kommt und wann nicht

- **Mehrere Bildschirme gleichzeitig** (WLAN im Laden weg) ergeben eine gemeinsame Meldung, nicht eine pro Bildschirm.
- **Nachts und am Ruhetag** bleibt es still, solange der Bildschirm laut Zeitplan seiner Slideshow aus ist. Viele Läden
  schalten nachts die Steckdosen ab. Ist die Box nach dem Aufwachen noch weg, kommt die Meldung nach der eingestellten Zeit.
  Es gilt die deutsche Uhrzeit.
- **„Nur Push“ ohne erreichbares Gerät:** Dann kommt die Nachricht als E-Mail, damit sie nicht verloren geht.
- **Pausiert oder wartet Supabase selbst,** beginnt die Wartezeit danach neu. So gibt es keinen Fehlalarm für alle Boxen.
  Solange Supabase steht, kann es auch keine Ausfälle melden.

## So funktioniert es

```
 Box ── box_stand() alle 10 s ──► bildschirme.zuletzt
                                        │
 pg_cron, jede Minute ──► ausfall_pruefen() ──► ausfaelle, meldungen
                                        │ pg_net, mit geheimem Schlüssel
                                        ▼
                         Edge Function „ausfall-meldung“ ──► E-Mail (info@showcube.de) und Web-Push
                                        │
                                        └──► Ergebnis in meldungen und ausfaelle ──► Panel
```

| Teil | Wo |
| --- | --- |
| Prüfung, Tabellen, Rechte | `supabase/migrations/20261231210000_ausfall_meldung.sql` |
| Versand | `supabase/functions/ausfall-meldung/index.ts`, die Texte in `nachricht.ts` |
| Adresse und Push-Schlüssel eintragen | `scripts/ausfall-einrichten.mjs` |
| Anzeige auf dem Handy | `pwa/sw.js` |

- Scheitert der Versand, probiert es der Server bis zu sechsmal in etwa einer Stunde.
- Die Push-Schlüssel entstehen beim ersten Ausrollen und bleiben danach gleich. Werden sie gelöscht, muss jeder Push neu einschalten.
- Kunden sehen über die Schnittstelle nur ihre eigenen Ausfälle. Meldungen, Push-Adressen und Schlüssel liest nur der Server.
- Erledigte Ausfälle und Meldungen löscht der Server nach 90 Tagen.

## Ausrollen

Nichts von Hand: Nach dem Merge legt der Workflow **Backend** die Tabellen an, gibt der Function das Postfach-Passwort
(Secret `SUPABASE_SMTP_PASSWORT`, dasselbe wie für die Bestätigungsmails), rollt sie aus und schaltet den Versand scharf.
Danach im Panel einmal **„Test schicken“** antippen.

## Wenn nichts ankommt

1. Spam-Ordner ansehen und im Panel „Test schicken“.
2. Im Supabase-Dashboard unter **Edge Functions → ausfall-meldung → Logs** steht der Grund, zum Beispiel ein falsches
   Postfach-Passwort. Im SQL Editor zeigt `select * from public.meldungen order by id desc limit 20;` die letzten Versuche.
3. Läuft die Prüfung? `select lauf from public.ausfall_wache;` darf höchstens eine Minute alt sein.

Wurde das Passwort von info@showcube.de geändert, das Secret auf GitHub ersetzen und den Workflow „Backend“ neu starten.

## Tests

`scripts/ausfall-test.mjs` (Workflow „Backend“, lokal `npm run backend:test`) spielt alles mit einem lokalen Supabase durch.
Nur Postfach und Push-Dienst sind nachgestellt. `tests/ausfall.spec.ts` prüft Texte, Panel und die Anzeige auf dem Gerät.
