# Wo liegt’s? 🎄

Weltkarten-Quiz für die Familien-Weihnachtsfeier. Jeder setzt seine Stecknadel auf die Karte –
wer am nächsten dran ist, bekommt die meisten Punkte. Zwei Spielweisen:

- **Jeder am eigenen Handy:** Du öffnest als Spielleiter einen Raum auf deinem Handy und siehst dort
  privat Lösung und nächste Frage. Der Laptop am Fernseher zeigt das Spiel für alle, die anderen
  treten mit dem eigenen Handy per QR-Code bei und tippen gleichzeitig. Kein Konto nötig.
- **Ein Handy reihum:** Ein Handy geht von Hand zu Hand; optional zeigt ein Laptop am Fernseher
  Fragen, Auflösung und Endstand groß an.

## Auf Vercel veröffentlichen

1. **Projekt importieren:** Auf [vercel.com](https://vercel.com) „Add New… → Project“ wählen und
   dieses GitHub-Repo importieren. Vercel erkennt Vite automatisch – nichts weiter einstellen.
2. **Upstash Redis verbinden** (für „Jeder am eigenen Handy“ und den Fernseher-Modus): Im Projekt unter
   „Storage“ bzw. im **Marketplace** „Upstash → Redis“ hinzufügen und mit dem Projekt verbinden.
   Dabei werden die Umgebungsvariablen automatisch gesetzt
   (`UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` oder `KV_REST_API_URL`/`KV_REST_API_TOKEN` –
   beides funktioniert).
3. **Neu deployen:** Unter „Deployments“ beim letzten Deployment „Redeploy“ wählen, damit die neuen
   Umgebungsvariablen greifen.

Ohne Redis funktioniert „Ein Handy reihum“ ganz normal; das Spielen mit eigenen Handys und der
Fernseher-Modus werden dann mit einem Hinweis ausgeblendet.

## Spielen: jeder am eigenen Handy

1. **Dein Handy (Spielleiter):** Seite öffnen, „Jeder am eigenen Handy“ wählen, Kategorien und
   Fragenanzahl einstellen, „Raum öffnen“. Diese Ansicht ist nur für dich.
2. **Laptop am Fernseher:** Seite öffnen, oben den Raumcode eingeben und „Dieses Gerät ist der
   Fernseher“ tippen (direkt: `/?tv=CODE`). Der Fernseher zeigt groß QR-Code und Raumcode.
3. **Mitspieler-Handys:** QR-Code scannen – oder die Seite öffnen, Code eingeben, „Mitspielen“
   (direkt: `/?join=CODE`). Namen und Symbol wählen, „Beitreten“. Bis zu 8 Mitspieler.
4. **Spielleiter:** „Spiel starten“. Alle tippen auf dem eigenen Handy und drücken „Festlegen“
   (bis zur Auflösung lässt sich der Tipp noch ändern). Sobald alle getippt haben, kommt die
   Auflösung von selbst – oder vorher mit „Jetzt auflösen“.
5. **Weiter:** Nur der Spielleiter schaltet mit „Nächste Frage“ weiter. Er sieht schon vorher, welche
   Frage als Nächstes kommt (samt Lösung), und kann sie austauschen:
   - **„Frage aussuchen“** öffnet alle Fragen aus allen Kategorien – mit Suche und Kategorie-Auswahl.
     Die gewählte Frage ersetzt die geplante nächste; kommt sie später ohnehin dran, wird sie nur
     vorgezogen. Schon gestellte Fragen sind ausgegraut.
   - **„Zufällig andere“** nimmt eine zufällige, noch nicht gespielte Frage aus den gewählten Kategorien.
   - Bei der letzten Frage hängt **„Noch eine Frage anhängen“** eine weitere an.

Gut zu wissen:

- Die Spielleiter-Ansicht läuft auch auf einem Laptop mit zweitem Bildschirm: „Fernseher-Fenster
  öffnen“, das Fenster auf den Fernseher ziehen und dort „Vollbild“ wählen.
- Das Spielleiter-Gerät steuert das Spiel und muss geöffnet bleiben, damit Beitritte und Tipps
  ankommen. Nach Neuladen geht es an derselben Stelle weiter.
- Nachzügler können jederzeit mit dem Code dazukommen; Mitspieler-Handys sind nach Neuladen sofort
  wieder im Spiel.
- In der Lobby lassen sich Mitspieler mit × entfernen; „Ändern“ führt zu den Einstellungen,
  der Raum bleibt dabei offen. Mit „Erste Frage aussuchen“ legst du fest, womit das Spiel beginnt.
- Ein Raum verfällt 12 Stunden nach der letzten Aktivität; „×“ schließt ihn sofort.
- Verbrauch: Jedes Gerät fragt etwa einmal pro Sekunde nach dem Spielstand. Eine Stunde mit
  8 Handys und Fernseher braucht grob 45.000 Redis-Befehle; der Gratis-Tarif von Upstash hat
  500.000 pro Monat.

## Spielen: ein Handy reihum

- **Start:** 1–8 Mitspieler mit Namen und Symbol (Symbol antippen zum Wechseln), Kategorien,
  Fragenanzahl und Reihenfolge wählen.
- **Fernseher:** Auf dem Handy „Raumcode für den Fernseher erzeugen“. Am Laptop die Seite öffnen,
  „Dieses Gerät ist der Fernseher“ wählen und den Code eingeben – oder direkt `/?tv=CODE` öffnen.
- **Installieren:** Im Browser „Zum Home-Bildschirm“ – danach ist das Spiel auch offline spielbar.

## Wertung

Entfernung = Großkreis-Abstand (Erdradius 6371 km) vom Pin zum nächsten Punkt des Ziels,
minus Volltreffer-Radius, mindestens 0. Punkte = round(100 · e^(−Entfernung/1000)).

## Fragen

Der Standard-Fragenkatalog liegt in `src/data/questions.json` (573 Fragen, mindestens 50 je
Kategorie; die Kategorie „Weihnachtsfeier“ enthält die Familienfragen). Eigene Fragen lassen
sich im Fragen-Editor der App anlegen (gespeichert im Browser) und als JSON exportieren/importieren.

Kommen neue Standardfragen hinzu, ergänzt die App sie automatisch auch auf Geräten, die schon
gespeicherte Fragen haben – eigene Fragen bleiben erhalten, gelöschte Standardfragen kommen nicht
zurück. Neue Fragen deshalb immer **ans Ende** der Datei anhängen; die ersten 91 Einträge
(`LEGACY_DEFAULTS` in `src/lib/questions.ts`) bleiben in ihrer Reihenfolge stehen. Wird eine
Standardfrage gestrichen, kommt sie nach `src/data/retiredQuestions.json`; unveränderte Kopien
davon entfernt die App dann auch aus dem Gerätespeicher.

## Entwicklung

```bash
npm install
npm run dev      # Entwicklungsserver (ohne /api – Raum- und Fernseher-Modus sind dort ausgeblendet)
npm test         # Vitest
npm run build    # Typprüfung + Produktions-Build
```

Mit `vercel dev` laufen auch die Funktionen in `/api` lokal.

### Raum-API (`api/room/[code].ts`)

`GET` liefert den öffentlichen Spielstand. `POST` erwartet JSON mit `action`:

| Aktion | Wer | Zweck |
| --- | --- | --- |
| *(keine)* | Spielleiter (Schlüssel) | Spielstand anlegen (`create`, `multi`) oder speichern |
| `poll` | Spielleiter | Mitspieler und Tipps der Frage `k` holen |
| `kick` / `close` | Spielleiter | Mitspieler entfernen / Raum schließen |
| `join` | Handy | beitreten oder Name/Symbol ändern |
| `guess` | Handy | Tipp für Frage `k` abgeben oder ändern |
| `leave` | Handy | Raum verlassen |

Tipps sind bis zur Auflösung nur für den Spielleiter sichtbar; ausgewertet wird auf dem
Spielleiter-Gerät (`src/lib/multi.ts`).
