# Wo liegt’s? 🎄

Weltkarten-Quiz für die Familien-Weihnachtsfeier. Ein Handy geht reihum, jeder setzt seine
Stecknadel auf die Karte – wer am nächsten dran ist, bekommt die meisten Punkte.
Optional zeigt ein Laptop am Fernseher Fragen, Auflösung und Endstand groß an.

## Auf Vercel veröffentlichen

1. **Projekt importieren:** Auf [vercel.com](https://vercel.com) „Add New… → Project“ wählen und
   dieses GitHub-Repo importieren. Vercel erkennt Vite automatisch – nichts weiter einstellen.
2. **Upstash Redis verbinden** (nur für den Fernseher-Modus): Im Projekt unter
   „Storage“ bzw. im **Marketplace** „Upstash → Redis“ hinzufügen und mit dem Projekt verbinden.
   Dabei werden die Umgebungsvariablen automatisch gesetzt
   (`UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` oder `KV_REST_API_URL`/`KV_REST_API_TOKEN` –
   beides funktioniert).
3. **Neu deployen:** Unter „Deployments“ beim letzten Deployment „Redeploy“ wählen, damit die neuen
   Umgebungsvariablen greifen.

Ohne Redis funktioniert das Spiel auf einem Gerät ganz normal; der Fernseher-Modus wird dann mit
einem Hinweis ausgeblendet.

## Spielen

- **Start:** 1–8 Mitspieler mit Namen und Symbol (Symbol antippen zum Wechseln), Kategorien,
  Fragenanzahl und Reihenfolge wählen.
- **Fernseher:** Auf dem Handy „Raumcode für den Fernseher erzeugen“. Am Laptop die Seite öffnen,
  „Dieses Gerät ist der Fernseher“ wählen und den Code eingeben – oder direkt `/?tv=CODE` öffnen.
- **Installieren:** Im Browser „Zum Home-Bildschirm“ – danach ist das Spiel auch offline spielbar.

## Wertung

Entfernung = Großkreis-Abstand (Erdradius 6371 km) vom Pin zum nächsten Punkt des Ziels,
minus Volltreffer-Radius, mindestens 0. Punkte = round(100 · e^(−Entfernung/1000)).

## Fragen

Der Standard-Fragenkatalog liegt in `src/data/questions.json`. Eigene Fragen lassen sich im
Fragen-Editor der App anlegen (gespeichert im Browser) und als JSON exportieren/importieren.

## Entwicklung

```bash
npm install
npm run dev      # Entwicklungsserver (ohne /api – Fernseher-Modus ist dort ausgeblendet)
npm test         # Vitest
npm run build    # Typprüfung + Produktions-Build
```

Mit `vercel dev` laufen auch die Funktionen in `/api` lokal.
