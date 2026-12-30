# Preisseite: Kostenrechner und Anbietervergleich

`preise.html` ist eine eigene Landingpage neben der Startseite. Sie beantwortet eine Frage: Was kostet ein Bildschirm
im Laden wirklich? Verlinkt ist sie im Preisbereich und im Footer der Startseite. Solange showcube.de nur „Bald da“ zeigt,
ist sie dort nicht online, auf Stage schon.

## Aufbau

1. **Rechner:** Anzahl, Cloud, Light oder gemischt (ein Teil Cloud, der Rest Light), Zahlweise, Fernseher vorhanden oder nicht, Strom, Zeitraum. Ergebnis: Summe netto
   und brutto, einmalig, im Monat, jeder Posten einzeln. Läuft nur im Browser, speichert nichts.
2. **Kostenblöcke:** Box, Software, Fernseher, Montage, Strom.
3. **Vergleich:** ShowCube Light und Cloud neben fünf Anbietern, mit derselben Anzahl und demselben Zeitraum wie im Rechner,
   günstigste Summe zuerst. Darunter „Wann ShowCube günstiger ist“ mit drei Fällen, deren Zahlen der Test gegen den Rechner prüft.
4. **Fünf Fragen an jedes Angebot** und häufige Fragen.

## ShowCube-Preise ändern

Sie stehen an drei Stellen und müssen gleich sein: im Bereich „Preise“ der Startseite, im HTML von `preise.html` (Texte,
Vorbelegung, FAQ samt JSON-LD) und oben im Skript von `preise.html` (`SC`). `tests/preise.spec.ts` prüft das.

**Annahme:** Bei 24 Monaten rechnet der Rechner 12 € im Monat und keine Boxkosten. Danach läuft es mit 12 € weiter.

## Preise der anderen Anbieter

Stand 30.12.2026, abgelesen auf den öffentlichen Preisseiten. Bitte alle drei Monate prüfen, spätestens vor dem Start von
showcube.de. Danach Tabelle, Skript (`ANBIETER`), Datum auf der Seite, diese Liste und den Test anpassen.

| Anbieter und Tarif | Software pro Bildschirm (netto) | Eigenes Gerät | Quelle |
| --- | --- | --- | --- |
| OOHLEMON Standard | 3,90 € im Monat, erster Bildschirm kostenlos, Pro-Paket 12 € je Konto (nur dort eigenes Branding ohne OOHLEMON-Logo) | 89 € | https://oohlemon.com/en/pricing |
| Yodeck Basic | 8 € im Monat, ein einzelner Bildschirm kostenlos | 85 €, bei Jahreszahlung kostenlos | https://www.yodeck.com/pricing/, https://www.yodeck.com/yodeck-player/ |
| OptiSigns Standard | 8,50 € im Monat, 7,50 € bei Jahreszahlung, bis 3 Bildschirme kostenlos mit Logo | in Europa kein Preis genannt (USA 99,99 $) | https://www.optisigns.com/pricing |
| Signaz Bildschirm-Lizenz | 10 € (11,90 € brutto), ab 10 Bildschirmen 9 €, ab 25 Bildschirmen 8 € | 239 € | https://www.signaz.de/preise/ |
| viewneo Professional | 18 € im Monat, 180 € im Jahr, ein Player kostenlos mit kleinerem Umfang | 250 € | https://docs.viewneo.com/en/getting-started/plans-and-subscriptions/, https://shop.viewneo.com/en |

Nicht dabei ist ScreenCloud: Die Preisseite zeigte nur Dollar (20 $ pro Bildschirm und Monat bei Jahreszahlung).
Yodeck und OptiSigns schreiben nichts zur Mehrwertsteuer, ihr Preis gilt hier als netto.

**Weitere Richtwerte:** 43-Zoll-Bildschirm ab 449 € netto (Signaz), heller 55-Zoll-Schaufenster-Bildschirm etwa 1.500 € netto
(Samsung OM55B, 1.779 € brutto im Handel), Strompreis 30 Cent als Annahme, im Rechner änderbar.

## Was wir (noch) nicht versprechen

Die Seite wirbt nicht mit einer Ausfall-Meldung: Das Panel zeigt den Online-Status, verschickt aber noch keine Meldung
(siehe [backend.md](backend.md), „Was bewusst noch fehlt“).

## Regeln für den Vergleich

Vergleichende Werbung ist erlaubt, wenn sie sachlich, nachprüfbar und aktuell ist. Deshalb: nur Zahlen mit Quelle und Datum,
gleiche Rechenregel für alle (kleinster bezahlter Tarif, günstigste Zahlweise, günstigstes eigenes Gerät), keine Wertung
über andere, und auch zeigen, wo andere günstiger sind. Das ist keine Rechtsberatung.
