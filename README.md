# VocabScan — Englisch-Vokabeltrainer (PWA)

Eine plattformübergreifende **Progressive Web App (PWA)** zum Scannen, Verwalten und Üben von Englisch-Vokabeln — ohne eigenen Server, 100 % auf GitHub hostbar und so gebaut, dass **jede beliebige Person** sie mit ihrem **eigenen privaten GitHub-Ordner** nutzen kann.

## Funktionen

- **Fester 2-Foto-Kamera-Scan (Gemini Vision) + Duplikat-Rückstufung:**
  - Geführter Ablauf: **Foto 1 (Vorderseite)** → **Foto 2 (Rückseite)** über PC-Webcam, Handykamera oder Foto-Upload.
  - Erkennt vorgedruckte Karteikarten und handgeschriebene Sätze einheitlich (ohne Trennung) und übernimmt Beispielsätze als optionale Zusätze.
  - Direkt danach erscheint nur die aufgeräumte **Text-Übersicht zur Kontrolle von Wort, Rechtschreibung & Beispielsätzen** (ohne Foto-Anzeige).
  - **Automatische Duplikat-Prüfung:** Ist eine eingescannte Vokabel bereits vorhanden, wird sie nicht doppelt angelegt, sondern automatisch **um eine Lernstufe zurückgestuft** (z. B. *Sehr gut → Gut*, *Gut → Unsicher*) und wieder als fällig markiert.
- **Akustische Signaltöne, Sprachausgabe & Hell/Dunkel-Schalter:**
  - Auslöseton beim Fotografieren, Bestätigungston nach erfolgreichem Scan und Speicher-Signalton nach dem Sichern (in den Einstellungen stummschaltbar).
  - Direkter **Hell/Dunkel-Theme-Button** in der Seitenleiste und mobilen Kopfzeile.
- **Abfrage-Modi & Sprachausgabe:**
  - **Karteikarten** (Flip + Selbstbewertung) und **Schreibmodus** (**strenge Rechtschreibprüfung** — jedes falsch geschriebene Wort wird automatisch als *Falsch* abgelegt).
  - Richtung wählbar: Deutsch → Englisch, Englisch → Deutsch oder Gemischt.
  - Kostenlose englische **Sprachausgabe** (Web Speech API) für Vokabeln und Beispielsätze.
- **4-Stufen-Statistik & Übersicht:**
  - Klare Fortschrittsansicht mit Diagramm: **Nicht gelernt**, **Unsicher**, **Gut**, **Sehr gut** – jede Stufe direkt anklickbar zum Filtern oder gezielten Üben.
- **Vollständige Vokabel-Verwaltung:**
  - Gespeicherte Vokabeln suchen, filtern, **bearbeiten**, Beispielsätze pflegen, manuell hinzufügen, **löschen** (mit Sicherheitsabfrage & Rückgängig) sowie JSON-Backup exportieren/importieren.
- **Flexibel für jeden Nutzer & 100 % privat:**
  - Die App ist öffentlich über GitHub Pages nutzbar, speichert aber **keine** zentralen Nutzerdaten.
  - Jede Person verbindet ihr **eigenes privates GitHub-Repository** (`private/vocab.json`) inkl. automatischer Prüfung, dass das Repository auf **Private** steht, und nicht-destruktivem Sync-Merge (alte Vokabeln werden nie überschrieben).
  - **Setup-QR-Code / Setup-Code** zum einfachen Übertragen der eigenen Einstellungen aufs Smartphone.

## Windows Desktop-App (`VocabScan.exe`)

Im Projektordner liegt die fertige, eigenständige **`VocabScan.exe`** (~200 KB):
- Einfach per Doppelklick starten — öffnet VocabScan direkt als eigenes Windows-App-Fenster (ohne Browser-Tabs, ohne Python/Node.js-Installation, alle Web-Dateien sind direkt eingebettet).
- Nach eigenen Code-Änderungen lässt sich die EXE jederzeit neu bauen mit:

```powershell
powershell -ExecutionPolicy Bypass -File .\windows\build-exe.ps1
```

## Lokal im Browser starten (ohne Node.js)

Da die App eine Zero-Build-PWA aus reinem ES-Module-JavaScript ist, reicht ein einfacher lokaler Webserver (z. B. Python):

```bash
python -m http.server 8080
```

Danach im Browser öffnen: `http://localhost:8080`

## Live nutzen & installieren (GitHub Pages — ohne SmartScreen-Warnung)

Sobald **GitHub Pages** unter **Settings → Pages** (`Deploy from a branch`, Branch `main`, Ordner `/ (root)`) aktiviert ist, läuft VocabScan unter:

`https://remured.github.io/Vokabeltrainer/`

- **Als Windows- oder Handy-App installieren:** Link in Edge/Chrome öffnen und direkt auf **„Als App installieren“** klicken → eigenes App-Fenster + Desktop-Icon, komplett ohne SmartScreen-Warnung.
- **Privater Vokabelspeicher:** Über die 1-Klick-Buttons in den **Einstellungen** erstellt jeder Nutzer sein eigenes **privates** GitHub-Repo (z. B. `meine-vokabeln`). Den Ordner `private/vocab.json` legt VocabScan beim ersten Sync vollautomatisch an.
- **Schnell-Anmeldung & Abmelden:** Über den persönlichen **Setup-Code** (oder QR-Code) meldest du dich an neuen PCs mit 1 Klick an — und per **„Auf diesem Gerät abmelden“** entfernst du alle lokalen Vokabeln & Keys sauber wieder von fremden PCs.
