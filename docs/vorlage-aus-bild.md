# Vorlage aus Bild (Pro)

Idee: Ein Betrieb hat schon ein Plakat, eine Speisekarte, einen Flyer, eine alte Folie oder einen Screenshot. Statt die
Vorlage im Designer nachzubauen, lädt er das Bild hoch und bekommt eine Vorlage mit echten Ebenen: Texte als Text in einer
ähnlichen Schrift, Gerichte mit Preisen als Preisliste, Motive freigestellt, und ganz hinten ein leerer Hintergrund, der
sich austauschen lässt. Danach korrigiert er nur noch Kleinigkeiten.

Stand: **Prototyp, zweite Fassung (Januar 2027).** Im Designer fertig und getestet, die KI ist eingerichtet.

## Geht das ohne KI?

Zum Teil.

| Datei | Ohne KI | Mit KI |
| --- | --- | --- |
| **SVG** (Export aus Illustrator, Figma, Canva, Affinity) | Ja, zuverlässig. Die Datei hat schon Ebenen. Texte, Rechtecke, Kreise und eingebettete Bilder werden direkt gelesen, Lage und Größe im Browser gemessen. Was sich nicht abbilden lässt (Pfade, Verläufe, beschnittene Gruppen), wird ein freigestelltes Bild ganz hinten. | Geht auch, wird dann wie ein Bild gelesen. |
| **PNG, JPEG, WebP** (Foto, Screenshot, flaches Plakat) | Kaum. Texterkennung (OCR) fände die Wörter, aber nicht, was Überschrift, Preis oder Deko ist, und Fotos, Logos und Flächen lassen sich ohne Bildverständnis nicht sauber trennen. Ergebnis wäre eine Rohskizze. | Ja. Das ist der eigentliche Pro-Weg. |
| **PDF** | Noch nicht. Später: Textebene und Bilder auslesen (ähnlich wie SVG). | Erste Seite als Bild. |

Darum: SVG ohne KI für alle, Bilder mit KI im Pro-Plan.

## So läuft es

1. Designer → „Vorlagen“ → unter „Neue Vorlage anlegen“ **„Aus Bild erzeugen“** (mit Pro-Zeichen).
2. Bild oder SVG hineinziehen oder wählen. Links steht das Original.
3. SVG: **„Ebenen übernehmen (ohne KI)“**. Bild: **„Mit KI erkennen“** (dauert meist 30 bis 90 Sekunden). Darüber steht ein
   freies Feld **„Hinweis an die KI (optional)“**: „Nur die Karte „Health Kurse“ übernehmen“ oder „Ohne das Logo unten“. Will
   der Hinweis nur einen Teil des Bildes, zeigt das Fenster links diesen Ausschnitt, und nur er wird zur Vorlage. Bei einem
   Bildschirmfoto lässt die KI Statusleiste und Navigationsleiste auch ohne Hinweis weg.
4. ShowCube vergleicht das Ergebnis selbst mit dem Original und lässt die KI nachbessern, wenn etwas fehlt oder falsch
   sitzt (siehe „Selbstkontrolle“).
5. Rechts steht das Ergebnis, mit Animation. Darunter steht, was die KI verstanden hat („Erkannt: Gastronomie ·
   Speisekarte · Kreidetafel, Vintage“), wenn nötig ein Hinweis (z. B. auf ein Wasserzeichen), und die Optionen:
   - **Farben wie im Bild** (Farben, die fast gleich einer Markenfarbe sind, werden zu Markenfarben, der Rest bleibt
     eigene Farbe) oder **In Markenfarben** (alles wird zur nächstliegenden Markenfarbe, gut für Agenturen, die ein
     fremdes Muster ins CI holen).
   - **Schriften wie im Bild** (die ähnlichste der 13 mitgelieferten Schriften) oder **Schriften der Marke**.
   - **Platzhalter durch passende Beispiele ersetzen**: Steht im Bild nur „Dish Name“ oder „Lorem ipsum“, schlägt die KI
     passende Texte vor („Rumpsteak | 24,90 €“). Erscheint nur, wenn es Platzhalter gibt, und ist zuerst aus.
   - **Motive freistellen**: Teller, Tasse oder Banner ohne den alten Hintergrund. Aus = rechteckig ausschneiden.
   - **Preise, Überschriften und Fotos als Felder freigeben**: Die KI schlägt vor, was der Betrieb regelmäßig ändert.
   - **Animationen vorschlagen**: Elemente fliegen nacheinander ein (Überschrift von unten, Kreis ploppt auf, Foto zoomt).
   - **Texte und Formen aus ausgeschnittenen Bildern entfernen**: Liegt ein Text auf einem Foto oder Banner, werden dort
     die Buchstaben entfernt und aus der Umgebung aufgefüllt, weil der Text als eigene Ebene wiederkommt.
   Die Optionen wirken sofort, ohne neue Analyse.
6. **„Als Vorlage übernehmen“**: Die Vorlage steht in der Liste, alle Ebenen in der Zeitleiste. Ein Plakat im Hochformat
   bekommt gleich beide Fassungen: hochkant füllt es den Bildschirm, quer steht es im Ganzen in der Mitte.

Angemeldet wird mit dem ShowCube-Konto aus dem Panel: Wer im selben Browser im Panel angemeldet ist, ist es auch im
Designer. Ohne Anmeldung zeigt das Fenster einen Link zum Panel, ohne Pro einen Hinweis auf den Pro-Plan. SVG geht immer.

## Wie es gebaut ist

```
Designer (Browser)                          Supabase (Frankfurt)                                  Anthropic
─────────────────                           ────────────────────                                  ─────────
Bild anpassen (max. 2576 px, JPEG)     ──►  Edge Function vorlage-aus-bild
                                              1. Anmeldung prüfen (keine Box, kein anonymes Konto)
                                              2. ki_analyse_buchen(): Pro? Kontingent frei?
                                              3. Bild + Anleitung + Schema  ─────────────────────►  Claude (Bildverständnis)
                                              ◄──────────────── JSON genau im Schema (Structured Output)
                                              4. Modell und Tokens eintragen (ki_analysen)
Kanten messen, freistellen, leerer     ◄──  {erkennung, rest}
Hintergrund, Schriften → Vorlage
```

Die Arbeit ist geteilt: **Die KI versteht, der Browser misst.** Sprachmodelle erkennen gut, was etwas ist und wozu es
gehört, liegen bei Kanten aber oft ein paar Pixel daneben. Darum bestimmt die KI Inhalt, Zusammenhang und ungefähre Lage,
die genauen Kanten sucht danach der Browser im Bild. Das kostet keine weitere Anfrage.

- **Edge Function:** `supabase/functions/vorlage-aus-bild/index.ts`. Der KI-Schlüssel liegt nur dort als Secret,
  nie im Browser oder im Repository. Lehnt das Modell ab, springt ein anderes ein (Rückfall, `fallbacks: "default"`).
  Nach 140 Sekunden bricht die Funktion ab, weil Supabase nach 150 Sekunden ohnehin trennt.
- **Anleitung und Schema:** `supabase/functions/vorlage-aus-bild/anleitung.ts`. Hier wird die Qualität gesteuert:
  - Die KI füllt zuerst den **Kontext** aus (Branche, Art, Stil, Aufbau) und zerlegt erst dann. Danach richten sich
    Feldnamen („Hauptgerichte“, „Kaufpreis“), Beispieltexte und die Frage, was eine Preisliste ist.
  - Lage in **Pixeln** des gesendeten Bildes, das misst das Modell genauer als Prozent. `umrechnen()` macht Prozent daraus.
  - Arten: Text, Preisliste, Bild (mit „freistellen“), Linien und Rahmen, Fläche, Kreis, Logo, QR-Code. Jede Art hat nur
    ihre eigenen Felder. Dazu kommt **entfernen** für alles, was nur mit auf der Aufnahme ist (Plakatklemmen, Klebeband,
    Nägel): Es wird keine Ebene und verschwindet aus dem Foto. Wasserzeichen und Bildnachweise gehören nie dazu.
  - **Ausschnitt:** Die KI nennt den Bereich, um den es geht, meist das ganze Bild. Ist er kleiner, schneidet der Designer das Bild
    darauf zu (`zuschneiden()` in `designer/aus-bild.ts`). Ab dann ist der Ausschnitt das Original, auch beim Vergleichen und
    Nachbessern.
  - **Gestaltete Schriftzüge** (ein „NEU“ mit abgeriebener Farbe, Pinselschrift, 3D-Buchstaben) sind ein Bild und kein Text, weil
    keine Schrift sie wiedergibt. Was der Betrieb regelmäßig ändert (Angebot, Produkt, Preis, Datum), bleibt Text, auch wenn die
    Buchstaben etwas Struktur haben.
  - **Der Hinweis des Nutzers** ist fremde Eingabe: höchstens 300 Zeichen, ohne Steuerzeichen und spitze Klammern (`wunschVon()`).
    Er steht als Wunsch im Auftrag, das Format der Antwort und die Regel zu Wasserzeichen ändert er nicht.
  - Die Schriften stehen mit kurzer Beschreibung in `SCHRIFT_HILFE`. Ein Test prüft, dass die Liste zu `shared/marke.ts` passt.
- **Datenbank:** Migration `20261121160000_ki_vorlage.sql`. Tabelle `abos` (Stufe `cloud` oder `pro` pro Betrieb,
  Kontingent `ki_grenze`, Standard 50 im Monat), Tabelle `ki_analysen` (wer, wann, Modell, Tokens). Betriebe können ihre
  Stufe nur lesen, nie selbst setzen. Admins dürfen immer und ohne Grenze. Schlägt eine Analyse fehl, zählt sie nicht.
- **Designer:** `designer/aus-bild.ts` (SVG lesen, KI aufrufen, Ergebnis in eine Vorlage übersetzen) und das Fenster
  in `designer/main.ts`. Die Schriftgröße wird so gewählt, dass der Text in der neuen Schrift so breit läuft wie im Original.
- **Anderes Seitenverhältnis:** Ein Plakat (etwa A-Format) ist breiter als ein hochkant gestellter Bildschirm. Den Unterschied
  gleichen die Lücken und randlose Fotos aus: Texte, Logos und Motive behalten Form und Abstand, ein Foto am Rand wird etwas
  beschnitten statt verkleinert, und Überschriften bleiben in ihrem Balken. Ist das Bild so voll, dass dafür kein Platz ist
  (Speisekarte), wird gleichmäßig verteilt. Den Zeilenabstand übernimmt der Text aus dem Original.
  Was im Original am Rand klebt (Kopfbalken, angeschnittenes Motiv), klebt auch auf dem Bildschirm am Rand. Was auf einem Balken
  oder Motiv liegt, wandert mit.
- **Gleichartige Texte:** Jeder Text wird einzeln gemessen. Weil die Ersatzschrift andere Buchstabenbreiten hat, kämen gleich große
  Überschriften sonst verschieden groß heraus. Texte mit gleicher Schrift, Rolle, Stärke und fast gleicher Zeilenhöhe bekommen
  darum dieselbe Größe, und linke Kanten, die fast übereinander liegen, kommen auf eine Linie (`angleichen()` in `designer/aufteilung.ts`).
- **Bildanalyse im Browser:** `designer/bild-ebenen.ts`, ohne KI, dauert ein bis drei Sekunden:
  1. Farbe des Hintergrunds an jeder Stelle schätzen (auch mit Verlauf und dunklen Rändern).
  2. Zusammenhängende Teile finden, die sich davon abheben, und dem passenden Element zuordnen. Daraus kommen die echten
     Kanten von Texten und Motiven. Auf einer Farbfläche zählt deren Farbe als Hintergrund: Ein weißer Haken auf einem roten
     Feld wird gegen das Rot gemessen, nicht gegen das weiße Papier daneben.
  3. Motive freistellen: Was außen Hintergrund ist, wird durchsichtig, was das Motiv einschließt, bleibt deckend.
     Eine Unterlage, die fast so dunkel ist wie der Grund (Tuch unter der Brezel auf der Tafel), erkennt der Browser an ihrer
     Struktur und lässt sie am Motiv. Dasselbe gilt für dunkle Seiten des Motivs.
  4. Leeren Hintergrund bauen: bei Tafel, Papier oder Holz mit derselben Struktur, bei einem Foto mit aufgefüllten Stellen,
     bei einer Farbe oder einem Verlauf reicht die Einstellung der Folie.
  5. Fotos säubern: Balken, Texte, QR-Codes, Logos und Klemmen, die auf einem Foto liegen, werden daraus entfernt. Kleine
     Stellen auf ruhigem Grund werden weich aufgefüllt. Große Stellen und solche über einer Kante (Dachfirst, Fensterrahmen)
     bekommen passende Stücke aus dem Foto, aber nur aus der nächsten Nähe: Hinter einem QR-Code an der Hauswand geht die
     Wand weiter, dort landen keine Dachziegel. Was mit Abstand hinter dem Zeilenende steht, ist keine Schrift: Ein Dach neben
     einer kurzen letzten Zeile bleibt stehen, auch wenn es so dunkel ist wie der Text.

## Lesbarkeit

Ein Plakat liest man aus der Nähe, einen Bildschirm aus ein paar Metern. Darum weicht die Vorlage bei kleiner Schrift bewusst
vom Original ab (`lesbar()` in `designer/aufteilung.ts`), ohne dass etwas verrutscht:

- **Stärke:** Dünne Schrift wird kräftiger, kleine Texte mindestens 500, Überschriften mindestens 400.
- **Größe:** Kleine Texte wachsen, soweit daneben Platz ist, höchstens auf das 1,4-Fache. Blöcke bleiben gleich hoch. Spalten mit
  fast gleicher Schrift werden gleich groß.
- **Kontrast:** Kleiner Text hebt sich mindestens 7:1 vom Grund ab, soweit das geht. Markenfarben bleiben unverändert.

Bleibt die Schrift trotzdem klein, steht unter dem Ergebnis, aus wie vielen Metern man sie auf einem 43-Zoll-Bildschirm noch gut
liest. Gedrehte und winzige Texte (Bildnachweis) bleiben, wie sie sind. Die Selbstkontrolle vergleicht ohne diesen Schritt.

Die Vorschau im Designer zeichnet so fein wie das Display, auch beim Hineinzoomen mit zwei Fingern (höchstens Full HD). Der Player
zeichnet in Full HD. Auf einem Full-HD-Bildschirm ist das Punkt für Punkt scharf, auf einem 4K-Bildschirm wird es hochgerechnet.

## Selbstkontrolle

Nach jeder Erkennung mit KI prüft ShowCube das Ergebnis, bevor du es siehst:

1. **Vergleich im Browser, kostenlos** (`designer/pruefung.ts`, unter zwei Sekunden): Die Erkennung wird in den Maßen des
   Originals nachgebaut und Feld für Feld damit verglichen (Farbe und wie viel darin los ist). Daraus entsteht eine Note von
   0 bis 100. Kleine Unterschiede der Schrift zählen kaum, ein großer Fehler an einem Stück zählt extra.
2. **Ab 89 ist Schluss.** Die Grenze (`GUT`) ist an sieben Bildern festgelegt: Gute Erkennungen liegen bei 90 bis 100.
   Fehlt die Überschrift, sitzt sie falsch oder stimmt eine Farbe nicht, liegen sie meist darunter.
3. **Sonst bessert die KI nach.** Sie sieht Original und Nachbau nebeneinander, dazu die auffälligen Stellen, und schickt nur
   die geänderten Elemente zurück. Danach misst der Browser neu. Ob es besser geworden ist, entscheidet die Messung, nicht
   die KI.
4. **Feste Grenzen:** höchstens zwei Runden. Bringt eine Runde nichts, ist Schluss, und die beste Fassung gewinnt. Alle
   Anfragen einer Generierung zusammen bleiben unter `KI_GRENZE_CENT` (Standard 50 US-Cent). Die Edge Function rechnet vor
   jeder Anfrage aus, wie lang die Antwort noch werden darf, und lehnt ab, wenn zu wenig übrig ist.
   Nachbesserungen zählen nicht extra fürs Kontingent.

Unter dem Ergebnis steht, was herauskam („Selbst geprüft: 96 % Übereinstimmung mit dem Original, 1-mal nachgebessert“).
Admins sehen dort auch die Kosten und warum ein Nachbessern nicht ging. Geht dabei etwas schief, bleibt das erste Ergebnis.

**Aufgefüllte Stellen im Foto** liegen beim Vergleich unter dem Text oder dem QR-Code und fallen dort nicht auf. Darum werden
sie eigens geprüft: Jedes kleine Feld muss in seiner Umgebung ein ähnliches finden. Findet es keins, ist es ein Fleck oder ein
fremdes Muster. Das kostet pro Stelle 5 Punkte (höchstens 15), und unter dem Ergebnis steht ein Hinweis. Eine KI-Runde löst
es nicht aus, denn die KI ändert nur Elemente und malt keine Fotos.

Dazu kommt eine Prüfung der Aufteilung, ebenfalls ohne KI: Rutscht beim Anpassen an den Bildschirm ein Text aus seiner Fläche
oder überdecken sich zwei Ebenen neu, kommt das Original im Ganzen in die Mitte, statt gestreckt zu werden (`designer/aufteilung.ts`).

Was die Messung nicht sieht: Tippfehler in der Erkennung und Text, den die KI übersehen hat und der darum noch im Foto steht.

## Einrichten (einmalig, etwa 5 Minuten)

Datenbank und Funktion kommen nach dem Merge von selbst auf den Server (Workflow „Backend“). Danach fehlt nur der Schlüssel:

1. Auf [console.anthropic.com](https://console.anthropic.com) anmelden (oder Konto anlegen), unter **Billing** etwas
   Guthaben aufladen (10 € reichen für einige hundert Analysen).
2. **API Keys** → **Create Key**, Name `showcube-vorlage-aus-bild`, den Schlüssel (`sk-ant-…`) kopieren.
   Er wird nur einmal angezeigt.
3. Im Supabase-Dashboard des Projekts `imrrbyeywegpmqxuinji`: **Edge Functions** → **Secrets** → **Add new secret**,
   Name `ANTHROPIC_API_KEY`, Wert = der Schlüssel, **Save**. Neu ausrollen ist nicht nötig.
4. Testen: Im Panel anmelden (als Admin), Designer öffnen, „Aus Bild erzeugen“, ein Plakat hochladen.

Klappt etwas nicht, steht der Grund im Ergebnisfeld des Fensters. Als Admin siehst du ihn genau:

| Meldung | Bedeutung |
| --- | --- |
| „Die KI ist auf dem Server noch nicht eingerichtet.“ | `ANTHROPIC_API_KEY` fehlt in den Secrets. |
| „Das Guthaben im Anthropic-Konto ist aufgebraucht.“ | Unter **Plans & Billing** in der Anthropic Console aufladen. |
| „Anthropic lehnt den Schlüssel ab.“ | Schlüssel falsch kopiert oder gelöscht: neuen anlegen und das Secret ersetzen. |
| „Die KI hat für dieses Bild zu lange gebraucht.“ | Sehr volles Bild. Noch einmal versuchen oder `KI_AUFWAND` auf `low` stellen. |
| „… data retention …“ in der Meldung | Claude Opus 5.6 verlangt, dass Anthropic Anfragen 30 Tage speichern darf (Standard). Ist im Anthropic-Konto „Zero Data Retention“ vereinbart, `KI_MODELL` auf `claude-opus-5-5` setzen. |

Kunden sehen in diesen Fällen nur „Die KI ist gerade nicht erreichbar“. Fehlgeschlagene Versuche kosten nichts und zählen
nicht fürs Kontingent. Den genauen Fehler gibt es auch in Supabase unter **Edge Functions** → `vorlage-aus-bild` → **Logs**.

Optional, ebenfalls als Secret:

| Name | Standard | Wofür |
| --- | --- | --- |
| `KI_MODELL` | `claude-opus-5-6` | Günstiger und schneller: `claude-sonnet-5-6` |
| `KI_AUFWAND` | `medium` | `low` schneller und billiger, `high` genauer bei vollen Plakaten |
| `KI_GRENZE_CENT` | `50` | Höchste KI-Kosten pro Generierung in US-Cent, samt Nachbesserungen. Unter etwa 30 wird bei vollen Plakaten kaum noch nachgebessert. |

Einen Kunden auf Pro stellen (SQL Editor):

```sql
insert into public.abos (betrieb_id, stufe) values ('<betrieb-id>', 'pro')
on conflict (betrieb_id) do update set stufe = 'pro';
-- Anderes Kontingent: update public.abos set ki_grenze = 100 where betrieb_id = '<betrieb-id>';
```

## Kosten

Eine Analyse mit Claude Opus 5.6 braucht grob 7.000 bis 10.000 Tokens Eingabe (Bild in hoher Auflösung und Anleitung) und
4.000 bis 10.000 Tokens Ausgabe (mit Nachdenken). Bei 4 $ pro Million Eingabe und 20 $ pro Million Ausgabe sind das etwa
**11 bis 24 Cent**, geschätzt. Der erste echte Wert liegt darunter: das Maklerplakat mit Selbstkontrolle und ohne
Nachbesserung brauchte 12.360 Tokens Eingabe und 2.470 Tokens Ausgabe, knapp **10 Cent**. Mit Claude Sonnet 5.6 etwa die Hälfte. Muss die KI
nachbessern, kommen pro Runde geschätzt 8 bis 15 Cent dazu, zusammen nie mehr als 50 Cent (`KI_GRENZE_CENT`). Wer was
verbraucht, steht in `ki_analysen` (Spalten `tokens_ein`, `tokens_aus`, `kosten_cent`, `runden`). 50 Analysen im Monat
kosten also meist höchstens etwa 12 €, im ungünstigsten Fall 25 €.

## Grenzen im Prototyp

- Schriften: Es gibt die ähnlichste aus 13 freien Schriften, nicht die Originalschrift. Die ist oft lizenzpflichtig. Wer sie
  hat, lädt sie in der Marke als eigene Datei hoch und wählt „Schriften der Marke“.
- Freistellen geht auf einfarbigem Grund, Verlauf, Tafel, Papier oder Holz. Liegt ein Motiv auf einem Foto, bleibt es
  rechteckig im Hintergrund oder wird rechteckig ausgeschnitten. Dafür bräuchte es einen eigenen Dienst zum Freistellen.
- Wo Texte und Formen auf einem Foto lagen, ist das Foto nachgebaut. Auf Himmel, Wand, Wiese oder
  an einem Dachfirst sieht man das kaum. Was hinter einer großen Fläche wirklich war (ein Fenster hinter dem QR-Code), kann der
  Browser nicht wissen, dort geht nur die Umgebung weiter. Wer den QR-Code löscht, sieht an der Stelle eine ruhige Wand.
  Echte Retusche bräuchte eine Bild-KI.
- Wasserzeichen von Bildagenturen werden erkannt und gemeldet, aber nicht entfernt: Das Bild braucht dann eine Lizenz.
- Logos: Hat die Marke ein Logo, wird das erkannte Logo zur Logo-Ebene (zeigt das Markenlogo), sonst wird es ausgeschnitten.
- Ein Schriftzug, der als Bild kommt, lässt sich verschieben und in der Größe ändern, aber nicht umschreiben. Wer das will, löscht
  ihn und setzt einen Text.
- Eine Unterlage ohne jede Struktur, die genauso dunkel ist wie der Hintergrund, kann der Browser nicht vom Grund unterscheiden.
- PDF fehlt noch.
- Echte KI-Antworten laufen in keinem automatischen Test. Die Tests stellen die Antwort nach (`tests/dateien/ki-antwort.json`
  zu `plakat.jpg`, `ki-antwort-tafel.json` zu `speisetafel.jpg`, beide Bilder selbst gezeichnet; das Maklerplakat im Hochformat zeichnet der Test selbst).
