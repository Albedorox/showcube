# Sicherheit

Was ShowCube gegen Angriffe tut, wo es im Code steckt und was du selbst noch tun solltest.
Stand: 29.11.2026, nach dem zweiten Sicherheitscheck.

## Überblick

| Schutz | Wo | Seit |
| --- | --- | --- |
| Zugriffsregeln: Jeder Betrieb sieht nur seine eigenen Daten | `supabase/migrations` (RLS, `ist_mitglied()`) | 14.11.2026 |
| E-Mail-Bestätigung für neue Konten | `supabase/config.toml`, Block `[remotes.frankfurt]` | 22.11.2026 |
| Zwei-Faktor mit Authenticator-App, vom Server erzwungen | Panel → Konto, `aal_ok()` | 22.11.2026 |
| Sicherheits-Header (nicht einbetten, nur HTTPS, keine Kamera) | `.htaccess` aus `scripts/website.mjs` | 22.11.2026 |
| Bericht-Link ohne Schadcode, CSV ohne Formeln | `shared/werbung.ts` (`berichtLesen`), `bericht/main.ts` | 22.11.2026 |
| Passwort vergessen | Panel, Anmeldefenster | 29.11.2026 |
| Sperre gegen Durchprobieren der Koppel-Codes, die wirklich zählt | `bildschirm_koppeln()` | 22.11.2026, repariert 29.11.2026 |
| Siegel für Bericht-Links | `bericht_signieren()`, `bericht_pruefen()` | 29.11.2026 |
| Sicherheitsregel (Content-Security-Policy) mit Skript-Liste | `scripts/csp.mjs` | 29.11.2026 |

## Sicherheitsregel (Content-Security-Policy)

Jede Seite sagt dem Browser, was sie darf: Skripte nur von showcube.de selbst und genau die eingebetteten Skripte,
deren Prüfsumme (SHA-256) in der Regel steht. Daten nur vom eigenen Supabase-Server und vom Wetterdienst
open-meteo.com. Keine Plugins, Formulare nur an die eigene Seite. Gelingt es jemandem, über eine Lücke HTML oder ein
Skript in eine Seite zu schmuggeln, führt der Browser es nicht aus. Die Anmeldung im Panel liegt im Speicher des
Browsers. Ohne diese Regel könnte ein eingeschleustes Skript sie stehlen.

So kommt die Regel in die Seiten:

- `npm run build` setzt sie in jede App unter `release/` (Panel, Player, Designer, Bericht, Konfigurator).
  Die Prüfsumme des eingebetteten App-Skripts rechnet der Build jedes Mal neu.
- `scripts/website.mjs` setzt sie beim Zusammenstellen für Hostinger in alle übrigen Seiten (Startseite, Kontakt,
  Impressum, Datenschutz, „Bald da“). Wer das Skript unten in `index.html` oder `kontakt.html` ändert, muss nichts tun.
- Der Testserver (`scripts/test-server.mjs`) macht dasselbe. Darum laufen alle Tests mit der Regel, und
  `tests/hilfen.ts` lässt jeden Test scheitern, in dem die Regel etwas blockiert hat.

Braucht eine Seite einen neuen Dienst (zum Beispiel einen anderen Wetterdienst), kommt seine Adresse in
`scripts/csp.mjs`. Sonst blockiert der Browser ihn, und die Tests werden rot.

**Nach dem Hochladen** prüfen `stage.yml` und `live.yml` mit `scripts/csp-pruefen.mjs`, ob die Seiten online so
ankommen, wie sie gebaut wurden. Würde das Hostinger-CDN unterwegs Skripte oder HTML verkleinern, passten die
Prüfsummen nicht mehr und die Apps starteten nicht. Dann wird der Schritt rot. Abhilfe: in hPanel unter
**Website → Leistung → CDN** das Verkleinern (Minify) von HTML und JavaScript ausschalten, danach Stage neu starten
(Actions → Stage aktualisieren → Run workflow).

## Siegel für Bericht-Links

Ein Bericht-Link trägt die Zahlen selbst. Damit niemand einen Link mit erfundenen Zahlen bauen oder einen echten
Link nachträglich ändern kann, siegelt der Server ihn (HMAC-SHA256). Wie das für den Partner aussieht, steht in
[partner-slots.md](partner-slots.md#siegel-kommt-der-bericht-wirklich-von-showcube).

Der geheime Schlüssel entsteht beim ersten Ausrollen der Migration in der Datenbank und steht nirgends sonst,
auch nicht im Repo. Neu würfeln (macht alle bisherigen Bericht-Links ungültig, sie zeigen dann „Nicht bestätigt“):

```sql
update intern.schluessel set wert = extensions.gen_random_bytes(32), erstellt = now() where name = 'bericht';
```

Grenze: Die gezählten Einblendungen meldet die Box selbst. Wer eine Box technisch auseinandernimmt, könnte ihre
Meldungen fälschen. Das Siegel bestätigt, was die Boxen des Betriebs gemeldet haben.

## Koppeln: Sperre gegen Durchprobieren

Der Koppel-Code hat 6 Ziffern und gilt eine Stunde. Wer ihn errät, könnte eine fremde Box an sein Konto hängen
und eigene Inhalte auf einem fremden Fernseher zeigen. Darum:

- Pro Konto höchstens 10 falsche Codes pro Stunde.
- Kommen über alle Konten mehr als 100 falsche Codes in 10 Minuten, probiert jemand durch. Dann wartet jedes
  Konto, das in diesen 10 Minuten selbst falsch geraten hat. Kunden, die ihren Code richtig eintippen, koppeln weiter.
  Vorher hat diese Sperre alle Kunden getroffen, so hätte ein Angreifer das Koppeln für alle blockieren können.
- Neue Konten brauchen eine bestätigte E-Mail, und Supabase schickt höchstens 30 Mails pro Stunde. Viele Konten
  auf einmal anzulegen, geht also nicht.

Bis zum 29.11.2026 haben beide Sperren nie gegriffen: Bei einem falschen Code warf die Funktion einen Fehler, und
ein Fehler rollt die ganze Anfrage zurück, auch den gezählten Versuch. Jetzt wirft die Funktion keinen Fehler mehr,
sie setzt nur den Status 400 und schickt dieselbe Meldung wie bisher. Der Versuch bleibt gezählt, und auch ältere
Panels (zum Beispiel eine installierte App, die sich noch nicht aktualisiert hat) zeigen die Meldung wie gewohnt.
`scripts/backend-test.mjs` prüft das mit 10 echten Fehlversuchen.

## Passwort vergessen

Im Anmeldefenster „Passwort vergessen?“. Die Antwort verrät nicht, ob es zu einer E-Mail ein Konto gibt. Der Link in
der Mail gilt eine Stunde und führt zurück ins Panel, die Anmeldung aus dem Link verschwindet sofort aus der Adresse.
Hat das Konto Zwei-Faktor, fragt das Panel vor dem neuen Passwort nach dem Code aus der App. Ein gestohlenes
E-Mail-Postfach allein reicht dann nicht. Details in [backend.md](backend.md#sicherheit-beim-anmelden).

## Noch offen

- **Zwei-Faktor für das Admin-Konto einschalten.** Das Admin-Konto sieht alle Kunden und kann Konten löschen.
  Im Panel oben auf das Konto, „Zwei-Faktor-Schutz“ → „Einrichten“. Dauert zwei Minuten.
- **Repo privat stellen.** Solange es öffentlich ist, kann jeder die Datenbankregeln und Workflows mitlesen.
  Danach läuft die alte Seite auf GitHub Pages nicht mehr (im Gratis-Tarif), und die Tests zählen gegen die
  Gratis-Minuten von GitHub Actions.
- **Abgleich mit geleakten Passwörtern** (HaveIBeenPwned): erst ab Supabase Pro, dann unter Authentication → Passwords.
- **Captcha** für neue Konten und anonyme Box-Anmeldungen (Cloudflare Turnstile oder hCaptcha): braucht ein Konto
  beim Anbieter. Bis dahin begrenzt Supabase anonyme Anmeldungen auf 30 pro Stunde und IP.
