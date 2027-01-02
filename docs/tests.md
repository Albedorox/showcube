# Automatische Tests (Regressionstests)

Damit eine neue Funktion nichts kaputt macht, was vorher ging, prüfen automatische Tests die wichtigsten Abläufe
in einem echten Browser (Chromium, gesteuert von [Playwright](https://playwright.dev)). Sie laufen bei jedem
Pull Request auf GitHub. Ein roter Haken am PR heißt: Etwas Altes ist kaputt. Erst reparieren, dann mergen.

## Was geprüft wird

Getestet werden die fertigen Dateien in `release/` und die Startseite `index.html`, also genau das, was Kunden bekommen.

| Datei | Was die Tests prüfen |
| --- | --- |
| `tests/startseite.spec.ts` | Texte, die bleiben sollen (Hero, „Warum ShowCube“, Bisher/Mit ShowCube), alle Bereiche, häufige Fragen stimmen mit den Google-Daten (JSON-LD) überein, jeder Link auf eine Datei funktioniert, der Fernseher zeigt echte Folien und das Handy ändert den Preis, „Bewegung reduzieren“ hält die Folien nicht an, Handy-Ansicht ohne waagerechtes Scrollen, das Handy bei „Steuerung per Handy“ hat einen dünnen Rahmen und ein unverzerrtes Bild (Rechner und Handy), der Bildschirm liegt genau auf dem Fernseher im Foto, nichts zoomt, das Hero-Video läuft und ist oben Bild für Bild das Foto (nur der Dampf bewegt sich), bei „Bewegung reduzieren“ stehen Video und Licht still, die Bildvergleiche sperren das Video, Abschnitte blenden beim Scrollen ein, die vier Branchen zeigen Fotos mit echten Folien, der Panel-Screenshot steckt im Laptop-Rahmen, der 3D-Würfel: Schritte beim Scrollen (Rechner und Handy), Laden erst beim Scrollen, Drehen mit der Maus, vier Bilder ohne WebGL oder bei „Bewegung reduzieren“, Maße wie in der Gehäuse-Konstruktion. |
| `tests/player.spec.ts` | Start mit Beispiel-Folien, Einstellungen mit Taste E, Branche und Preise ändern, Tag/Abend/Aus, alles bleibt nach dem Neuladen, Folien wechseln von selbst. Light-Ablauf: Paket im Panel „Für USB-Stick“ exportieren und im Player laden. Video im Panel hochladen, Dauer einstellen, im Player läuft es stumm in der Schleife (Testfilm `tests/dateien/film-2s.webm`). |
| `tests/panel.spec.ts` | Anmeldung mit „Demo ansehen“, Demo mit Ausfall-Meldung, alle Bereiche, Befehlsleiste (Strg + K), Preis ändern, Entwurf, Veröffentlichen, Verlauf, Gericht ausblenden, Zeitplan mit Ruhetag, Sofort-Hinweis, Fernwartung. „Live öffnen“: der Player im zweiten Tab zeigt einen veröffentlichten Preis. Handy-Ansicht. Konto: Bestätigungsmail, Zwei-Faktor, „Passwort vergessen“ (Link anfordern, zu oft angefordert, neues Passwort aus dem Mail-Link, mit Zwei-Faktor erst der Code, abgelaufener Link), Benutzerverwaltung. |
| `tests/ausfall.spec.ts` | Ausfall-Meldung: Texte von E-Mail und Push (ein oder mehrere Bildschirme, wieder da, Test, kein HTML aus Namen), im Panel mit Konto wird nur als verschickt gezeigt, was der Server verschickt hat, Einstellungen landen auf dem Server, Push am Gerät ein- und ausschalten, Test schicken, Abmelden trennt Push, ein Admin im Betrieb eines Kunden sieht die Knöpfe auch, Handy-Ansicht, der Service Worker zeigt die Nachricht wirklich an und ersetzt die vorige. Datenbank, Edge Function und Versand prüft `scripts/ausfall-test.mjs` im Workflow „Backend“. |
| `tests/partner-slots.spec.ts` | Schalter in den Einstellungen, Bereich „Partner“ erscheint und verschwindet, Partner anlegen und pausieren, Bericht ansehen und Bericht-Link kopieren (öffnet ohne Login), mit Konto kommt der Link mit Siegel vom Server und der Bericht zeigt „Von ShowCube bestätigt“, veränderter Link zeigt „Nicht bestätigt“, ohne Server „nicht prüfbar“, kaputter Link, gefälschter Link mit Schadcode, der Live-Player mischt Partner-Folien ein. |
| `tests/sicherheit.spec.ts` | Sicherheitsregel (Content-Security-Policy): In jeder App und auf Startseite, Preisseite, Kontakt und Impressum läuft ein eingeschleustes Skript nicht, ein Ereignis-Attribut (`onerror`) auch nicht, und Skripte von fremden Seiten lädt keine App. |
| `tests/preise.spec.ts` | Preisseite: Weg von der Startseite, ShowCube-Preise wie auf der Startseite, Rechner mit allen Eingaben, gemischt aus Cloud und Light und mit unsinnigen Werten, die Summen unter „Wann ShowCube günstiger ist“, Vergleich rechnet und sortiert richtig (1, 3 und 10 Bildschirme), Stand und Quellen, dieselben Zahlen ohne JavaScript, Fragen gleich den Google-Daten, Links, Handy-Ansicht. |
| `tests/website.spec.ts` | Was auf showcube.de und stage.showcube.de hochgeladen wird (`scripts/website.mjs`): nur Startseite, Preisseite, `release/`, `assets/` und Favicon, kein Quellcode, keine Tests, keine Gehäuse-Dateien. Stage ist für Suchmaschinen gesperrt und zeigt das Stage-Schild, jeder Link der Startseite findet seine Datei im hochgeladenen Ordner, `version.txt` trägt den Commit. Vorschaltseite „Bald da“: Logo mittig, Teaser, Kontakt-Link, Schriften aus dem eigenen Ordner, keine Sitemap, Apps bleiben erreichbar, Handy ohne waagerechtes Scrollen, Bildvergleich. Jede hochgeladene Seite hat ihre Sicherheitsregel, die genau ihre eigenen Skripte erlaubt. |
| `tests/wachhalten.spec.ts` | Workflow „Supabase wachhalten“ (`scripts/supabase-wachhalten.mjs`) gegen nachgestelltes Supabase und GitHub: dreimal einen neuen Zufallswert schreiben und wieder lesen, pausiertes Projekt neu starten und ein Issue anlegen (Lauf wird rot), offenes Issue schließen, wenn wieder alles läuft, abgelaufener Supabase-Token gibt eine Warnung und genau ein Issue, Datenbank weg und Token ungültig ergibt den Hinweis aufs Dashboard. Der Workflow läuft jeden Tag mindestens zweimal. |
| `tests/kontakt.spec.ts` | Kontaktformular: Textbaustein wählen, eigener Text bleibt stehen, `?thema=` wählt vor, Absenden und Fehlermeldungen, Handy-Ansicht. `kontakt.php` echt mit dem PHP-Server: Versand über eine nachgestellte Hostinger-Mail-API (Postfach, Schlüssel, Empfänger, Betreff, Knopf „Antworten an …“, HTML aus der Anfrage wird nicht ausgeführt), Rückfall auf mail() wenn die API streikt oder kein Schlüssel da ist (Mail landet in einer Datei, mit Antwortadresse), verstecktes Feld, zu schnell, ungültige Adresse, keine eingeschmuggelten Kopfzeilen, höchstens 5 pro Stunde. Impressum und Datenschutz sind verlinkt und vollständig, „Testbox anfragen“ führt zum Formular. |
| `tests/designer.spec.ts` | Marke (Name, Farbset, eigene Farbe) wirkt auf die Vorlagen, Zeitleiste: Balken ziehen und mit Pfeiltasten verschieben, Ebenen am Griff umsortieren, neue Vorlage aus Startpunkt, Text in der Hauptfarbe hinterlegen (Bildpunkt auf der Bühne geprüft, nur Markenfarben, Schrift wird lesbar umgestellt), „Eigene Farbe“ als beschrifteter Knopf, X/Y/Breite/Höhe bei allen Elementarten beschriftet, Bild: neues und hochgeladenes Bild startet mit „Ganz zeigen“ (Bildpunkt geprüft), Knöpfe ohne Umbruch, freigestelltes PNG bleibt durchsichtig (Bildpunkt in der Ecke zeigt den Hintergrund), Fotos werden JPEG, Mehrfachauswahl (Umschalt + Klick, gemeinsam ziehen und mit Pfeiltasten schieben, Strg + Klick nimmt heraus, Rahmen aufziehen, Entf, Strg + A, Esc), „Für Agenturen“, „Ins Panel übernehmen“ öffnet das Panel mit der Marke. Vorlage aus Bild: SVG ohne KI wird zu Ebenen (Texte, Kreis, Grafik, Preis als Feld, kein KI-Aufruf), Bild mit KI mit nachgestellter Anmeldung und Antwort (`tests/dateien/ki-antwort.json` zu `plakat.jpg`): Bild geht in passender Größe und angemeldet raus, kein Schlüssel im Browser, Ergebnis mit Foto-Ausschnitt, Feldern, Animationen, „In Markenfarben“ ohne neue Analyse, Hinweise ohne Anmeldung und ohne Pro, Meldung bei aufgebrauchtem Kontingent und wenn die KI zu lange braucht, Kreidetafel (`speisetafel.jpg` mit `ki-antwort-tafel.json`, Kästen absichtlich ungenau): erkannter Kontext, ähnliche Schriften, schräger Text, Preislisten, leerer Hintergrund ohne Reste, freigestellter Teller mit durchsichtigen Ecken (Bildpunkte geprüft), neuer Hintergrund scheint durch, Beispieltexte und Schriften der Marke auf Wunsch, Schrift verschwindet aus einem Foto, Maklerplakat im Hochformat (Foto randlos, Überschrift im Balken, QR-Code auf seinem Rahmen, Plakatklemme und Reste aus dem Foto entfernt, Quer-Fassung im Ganzen), Zeilenabstand und eingerückte Aufzählungen, Selbstkontrolle (gutes Ergebnis ohne zweite Anfrage, fehlende Überschrift wird an der richtigen Stelle nachgebessert, nutzlose oder gescheiterte Runde ändert nichts, Kostengrenze, schlecht ergänztes Foto gibt einen Hinweis ohne weitere KI-Anfrage), aufgefüllte Stellen im Foto (Kante am Dachfirst bleibt scharf, ein Dach neben einer kurzen letzten Zeile bleibt stehen, hinter dem QR-Code keine Stücke vom Dach, Flecken und fremde Muster werden erkannt), Lesbarkeit (kleine Schrift kräftiger, größer und mit Kontrast, Hinweis mit Leseabstand, Vorschau so fein wie das Display), Hinweis an die KI (geht mit, auch beim Nachbessern, nur der gewünschte Ausschnitt wird zur Vorlage, kurz und gesäubert), gezeichnetes Plakat im Format 4:5 (Kopfbalken bis an den Rand, gleichartige Überschriften gleich groß auf einer Kante, weißer Haken auf rotem Feld in voller Stärke, Gebäck samt dunklem Tuch und ohne schwarze Kästchen freigestellt), Schriftenliste der KI-Anleitung passt zum Designer. Preisliste und schräger Text im Designer gestalten, im Panel den Preis ändern. Handy-Fenster ohne seitliches Herausragen. Video-Ebene: steht in der Zeitleiste, Testfilm, im Panel wählt der Kunde den Film, er kommt ins Paket und die Folie dauert so lange wie der Film. Handy-Ansicht. |
| `tests/marke.spec.ts` | CI-Mappe (`docs/brand/ci-mappe.html`): alle Abschnitte, jedes Logo lädt, Schriften aus dem Repo, jeder Download-Link findet seine Datei, die Farben der Mappe sind die CSS-Farben von Startseite, Panel und Vorschaltseite, das Logo-SVG hat die Proportionen des Würfels auf der Startseite, Klick auf einen Farbwert kopiert ihn, Handy ohne waagerechtes Scrollen. |

Dazu **Bildvergleiche**: Von Startseite (Rechner und Handy), Vorschaltseite „Bald da“, Player, Panel, Partner-Bereich und Designer liegt je ein
Referenzbild in `tests/bilder/`. Sieht die Seite später anders aus, schlägt der Test fehl und der Testbericht zeigt
Vorher, Nachher und den Unterschied. So fallen auch optische Fehler auf, die kein Ablauf-Test merkt.

Jeder Test scheitert außerdem, sobald auf der Seite ein JavaScript-Fehler auftritt.

## So bleiben die Tests verlässlich

`tests/hilfen.ts` gilt für jeden Test:

- **Kein Internet:** Alles außer dem lokalen Testserver ist gesperrt. Die Tests sprechen nie das echte Backend
  (Supabase) an und brauchen weder Wetter noch Schriften aus dem Netz. Das Panel läuft als Demo.
- **Feste Uhrzeit:** Mittwoch, 18. November 2026, 12 Uhr in Berlin. Tag/Abend, Zeitpläne und Datumsangaben sind
  dadurch bei jedem Lauf gleich. Für Bildvergleiche steht die Uhr ganz still und läuft nur in festen Schritten weiter.
- **Sicherheitsregel:** Jede Seite läuft mit ihrer Content-Security-Policy (siehe [sicherheit.md](sicherheit.md)).
  Blockiert die Regel etwas, scheitert der Test, genau wie bei einem JavaScript-Fehler. Ein neuer Dienst im Netz
  braucht darum seine Adresse in `scripts/csp.mjs`.
- **Konto nachstellen:** `nachgestellt(page)` beantwortet Anmeldung, Zwei-Faktor und die ersten Abfragen an Supabase
  ohne echten Server (Testperson pia@example.com, Code aus der App `246 810`). Eigene Antworten dazu mit
  `page.route(SUPA + '/rest/v1/…')`, die später angelegte Route gewinnt.
- **Folien lesen:** Folien werden auf eine Leinwand (canvas) gemalt, sind also Bilder. Die Tests schreiben mit,
  welcher Text gemalt wird, und prüfen so trotzdem, ob z. B. ein neuer Preis auf dem Bildschirm steht
  (`erwarteAufLeinwand(page, '7,90 €')`).

## Selbst laufen lassen

Einmalig: `npm install` und `npx playwright install chromium`.

```
npm run build        # Tests prüfen release/, also vorher bauen
npm test             # alle Tests, dauert etwa eine Minute
npm run test:ui      # Tests im Fenster ansehen, Schritt für Schritt
npx playwright test tests/panel.spec.ts   # nur eine Datei
npx playwright show-report                # Bericht des letzten Laufs mit Bildern
```

Bildvergleiche laufen nur unter Linux, weil Schriften auf Mac und Windows minimal anders aussehen. Dort werden sie übersprungen.

## Auf GitHub

Der Workflow „Tests“ (`.github/workflows/tests.yml`) läuft bei jedem Pull Request und auf `main`:

1. Typprüfung und Build. Danach muss `release/` genau dem eingecheckten Stand entsprechen. Wer vergessen hat,
   `npm run build` auszuführen und `release/` einzuchecken, bekommt hier einen Fehler.
2. Alle Playwright-Tests. Bei einem Fehler liegt der Bericht mit Bildern als Datei „testbericht“ am Lauf
   (Actions → der Lauf → unten „Artifacts“).

**Bildvergleiche erneuern:** Hat sich das Aussehen absichtlich geändert, unter Actions den Workflow
„Bildvergleiche erneuern“ für den Branch des PR starten. Er nimmt die Bilder auf derselben Art Maschine neu auf und
legt sie als Commit auf den Branch. Im PR sieht man dann die geänderten Bilder. Die Tests laufen danach beim
nächsten Push wieder (Commits des Workflows selbst starten keine neuen Läufe).

## Neue Funktion, neuer Test

Jede neue oder geänderte Funktion bringt im selben PR ihren Test mit (Regel in `CLAUDE.md`). So geht's:

1. Passende Datei wählen, z. B. `tests/panel.spec.ts`, oder für einen großen neuen Bereich eine neue `tests/<name>.spec.ts`.
2. `test` und `expect` aus `./hilfen` importieren, nicht direkt aus `@playwright/test`.
3. Den Ablauf so klicken, wie ein Kunde es tut: Elemente über ihre Beschriftung finden
   (`getByRole('button', { name: 'Veröffentlichen' })`, `getByLabel('Preis, Zeile 1')`), dann das Ergebnis prüfen.
4. Bei optischen Änderungen ein Bild aufnehmen: `npm run test:bilder` (Linux) oder den Workflow oben.
5. `npm test` muss grün sein, bevor der PR fertig ist.

Ein Bugfix bekommt einen Test, der den Fehler vorher gezeigt hätte. Tests werden nie gelöscht, übersprungen oder
gelockert, nur damit sie grün werden.
