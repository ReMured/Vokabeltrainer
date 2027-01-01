<div align="center">

<img src="./icon.svg" alt="VocabScan Logo" width="84" height="84" />

# VocabScan — Englisch-Vokabeltrainer

**Scanne deine Karteikarten per 2-Foto-Kamera-Scan, prüfe sie in Sekunden und lerne Englisch auf PC, Tablet und Smartphone — kostenlos, datenschutzfreundlich und ohne eigenen Server.**

[![Live Demo](https://img.shields.io/badge/Live%20App-%C3%96ffnen-4f46e5?style=for-the-badge)](https://remured.github.io/Vokabeltrainer/)
[![Platform](https://img.shields.io/badge/Plattform-Web%20%7C%20Windows%20%7C%20Android%20%7C%20iOS-059669?style=for-the-badge)](#schnellstart-in-10-sekunden)
[![Zero Build](https://img.shields.io/badge/Architektur-Zero--Build%20PWA-7c3aed?style=for-the-badge)](#f%C3%BCr-entwickler)
[![Privacy](https://img.shields.io/badge/Daten-100%25%20Privat%20bei%20dir-0f172a?style=for-the-badge)](#vokabeln-privat-zwischen-pc--handy-synchronisieren)

<br />

👉 **[VocabScan jetzt direkt im Browser starten](https://remured.github.io/Vokabeltrainer/)** 👈

</div>

---

## Inhaltsverzeichnis

- [Was kann VocabScan?](#was-kann-vocabscan)
- [Schnellstart in 10 Sekunden](#schnellstart-in-10-sekunden)
- [Als echte App installieren (Windows, Android & iPhone)](#als-echte-app-installieren-windows-android--iphone)
- [Kamera-Scan einrichten (Google Gemini API-Key)](#kamera-scan-einrichten-google-gemini-api-key)
- [Vokabeln privat zwischen PC & Handy synchronisieren](#vokabeln-privat-zwischen-pc--handy-synchronisieren)
- [Neuer PC, Handy-Übertragung & sicher Abmelden](#neuer-pc-handy-%C3%BCbertragung--sicher-abmelden)
- [Häufige Fragen (FAQ)](#h%C3%A4ufige-fragen-faq)
- [Für Entwickler](#f%C3%BCr-entwickler)

---

## Was kann VocabScan?

| Funktion | Beschreibung |
| :--- | :--- |
| **2-Foto-Kamera-Scan** | Geführter Ablauf (**Foto 1: Vorderseite** → **Foto 2: Rückseite**) per Webcam, Handykamera oder Datei-Upload. Erkennt vorgedruckte Karteikarten und handgeschriebene Sätze einheitlich inklusive optionaler **Zusatz-Beispielsätze**. |
| **Kamera nur beim Scannen aktiv** | Die Kamera bleibt standardmäßig aus und schaltet sich nach Foto 2, bei Abbruch oder beim Minimieren sofort wieder komplett ab. |
| **Schnelle Text-Kontrolle & Signaltöne** | Nach dem Scan erscheinen direkt nur die erkannten Wörter & Beispielsätze zur Rechtschreibkontrolle. Angenehme Signaltöne bestätigen Aufnahme, Erkennung und Speicherung (stummschaltbar). |
| **Intelligenter Duplikatschutz** | Duplikate werden anhand des englischen Wortes verhindert. Wird eine bereits gespeicherte Vokabel erneut gescannt, stuft die App sie automatisch **um 1 Stufe zurück** (z. B. *Sehr gut → Gut*, *Gut → Unsicher*). |
| **Karteikarten, Schreibmodus & Audio** | Übe mit umdrehbaren Karteikarten oder im strengen **Schreibmodus** (falsch geschriebene Wörter werden direkt als *Falsch* abgelegt). Englische **Sprachausgabe** für Wörter und Beispielsätze ist eingebaut. |
| **4-Stufen-Statistik & Übersicht** | Visuelle Fortschrittsanzeige für **Nicht gelernt**, **Unsicher**, **Gut** und **Sehr gut** – jede Stufe lässt sich mit einem Klick gezielt üben oder filtern. |
| **Vokabel-Verwaltung & Suche** | Gespeicherte Vokabeln bearbeiten, löschen (mit Rückgängig), nach **Teilwort** oder **Ganzwort** suchen sowie als JSON-Backup sichern. |
| **Hell-/Dunkel-Design** | Direkt umschaltbar über den Theme-Button in der Seitenleiste bzw. Kopfzeile. |

---

## Schnellstart in 10 Sekunden

Du brauchst **keinen Account** und **keine Installation**, um VocabScan sofort auszuprobieren:

1. Öffne **[https://remured.github.io/Vokabeltrainer/](https://remured.github.io/Vokabeltrainer/)**.
2. Starte direkt mit den 5 mitgelieferten Demo-Vokabeln (diese lassen sich später mit einem Klick in den Einstellungen entfernen).
3. Alle Vokabeln werden automatisch in deinem Browser gespeichert und funktionieren auch **offline**.

---

## Als echte App installieren (Windows, Android & iPhone)

Du kannst VocabScan auf jedem Gerät wie eine normale App mit eigenem Symbol installieren — **kostenlos, automatisch aktuell und ohne Windows-SmartScreen-Warnung**:

- **Windows (Edge oder Chrome):**
  1. Öffne **[https://remured.github.io/Vokabeltrainer/](https://remured.github.io/Vokabeltrainer/)**.
  2. Klicke links unten in der App auf **„Als App installieren“** *(oder oben rechts in der Adressleiste auf das Installieren-Symbol)*.
  3. Fertig — VocabScan erscheint als eigenes App-Fenster mit Desktop- und Startmenü-Symbol.
- **Android (Chrome):**
  1. Link öffnen → auf **„App“** (oben rechts) oder im Browser-Menü (`⋮`) auf **„App installieren“** tippen.
- **iPhone / iPad (Safari):**
  1. Link in Safari öffnen → unten auf **Teilen** tippen → **„Zum Home-Bildschirm“** auswählen.

<details>
<summary><strong>Alternative: Windows Desktop-Datei (<code>VocabScan.exe</code>) direkt nutzen</strong></summary>

Im Repository liegt zusätzlich die eigenständige Datei [`VocabScan.exe`](./VocabScan.exe) (~226 KB), die ohne Internetverbindung lokal gestartet werden kann.

> **Hinweis zu Windows SmartScreen:** Da `VocabScan.exe` ein kostenloses Open-Source-Projekt ohne kostenpflichtiges Code-Signing-Zertifikat ist, zeigt Windows nach dem Download aus dem Internet einmalig eine blaue Schutzmeldung (*„Unbekannter Herausgeber“*). Klicke dort einfach auf **„Weitere Informationen“ → „Trotzdem ausführen“** – oder nutze die oben beschriebene Browser-App-Installation, bei der diese Meldung gar nicht erscheint.

</details>

---

## Kamera-Scan einrichten (Google Gemini API-Key)

Damit VocabScan deine abfotografierten Karteikarten (gedruckt & handgeschrieben) automatisch auslesen kann, nutzt die App die kostenlose **Google Gemini Vision API**. Jeder Nutzer trägt einmalig seinen eigenen Schlüssel ein (er bleibt ausschließlich lokal auf deinem Gerät):

1. Öffne **[aistudio.google.com/apikey](https://aistudio.google.com/apikey)** und melde dich mit deinem Google-Konto an.
2. Klicke auf **„Create API key“** und kopiere den erzeugten Schlüssel (beginnt meist mit `AIza...`).
3. Öffne in VocabScan links **Einstellungen → Gemini Vision API**.
4. Füge den Schlüssel bei **Google Gemini API-Key** ein und klicke auf **„Gemini-Einstellungen speichern“**.

Fertig! Jetzt kannst du unter **2-Foto-Scan** Vorder- und Rückseite deiner Karteikarten abfotografieren.

---

## Vokabeln privat zwischen PC & Handy synchronisieren

VocabScan speichert **keine** Daten auf fremden Servern. Stattdessen verbindet jede Person einfach ihr **eigenes privates GitHub-Repository** — so kannst ausschließlich du deine Vokabeln lesen und verändern.

> **Gut zu wissen:** Du musst im Repository **keinen** Ordner manuell anlegen. VocabScan erstellt `private/vocab.json` beim ersten Sync vollautomatisch für dich.

### Schritt-für-Schritt-Anleitung (einmalig, ca. 2 Minuten)

1. **Privates Vokabel-Repo erstellen:**
   - Öffne **[github.com/new](https://github.com/new?name=meine-vokabeln&description=Privater+VocabScan+Vokabelspeicher)** (oder nutze den Button direkt in den VocabScan-Einstellungen).
   - Vergib einen Namen (z. B. `meine-vokabeln`).
   - Stelle die Sichtbarkeit unbedingt auf **Private**!
   - Aktiviere **„Add a README file“** und klicke auf **Create repository**.

2. **Zu deinen allgemeinen GitHub-Einstellungen wechseln:**
   - Gehe nach dem Erstellen zunächst wieder **zurück auf die Übersicht aller deiner Repositories / dein Profil**.
   - Klicke ganz **oben rechts auf dein Profilbild** und wähle **Settings** *(wichtig: die allgemeinen Account-Settings, nicht die Einstellungen des einzelnen Repositories)*.

3. **Zugriffsschlüssel (Token) erstellen:**
   - Scrolle in der linken Seitenleiste ganz nach unten und klicke auf **Developer settings**.
   - Wähle **Personal access tokens → Fine-grained tokens → Generate new token**.
   - Gib dem Token einen Namen (z. B. `VocabScan`).

4. **Ablaufdatum (Expiration) einstellen:**
   - Stelle unter **Expiration** idealerweise **No expiration (unbegrenzt)** ein – oder, falls dein GitHub-Konto ein Limit vorgibt, den längstmöglichen Zeitraum (z. B. *Custom / 1 Jahr*).

5. **Zugriff auf genau dein privates Repo beschränken:**
   - Wähle unter **Repository access**: **Only select repositories** → wähle genau dein privates Repo (`meine-vokabeln`) aus.
   - Öffne darunter **Repository permissions** und stelle **Contents** auf **Read and write** *(alle anderen Berechtigungen bleiben auf „No access“)*.

6. **Token erzeugen & in VocabScan eintragen:**
   - Klicke ganz unten auf **Generate token** und kopiere den angezeigten Token (beginnt mit `github_pat_...`).
   - Öffne in VocabScan **Einstellungen → Privater GitHub-Ordner**, trage deinen **GitHub-Benutzernamen**, den **Repo-Namen** (`meine-vokabeln`) und deinen **Token** ein.
   - Klicke auf **„Speichern & Privat-Sync testen“** — sobald das grüne Schloss-Symbol erscheint, werden deine Vokabeln und dein Lern-Streak automatisch synchronisiert!

---

## Neuer PC, Handy-Übertragung & sicher Abmelden

Du musst GitHub und deinen Gemini API-Key **nur ein einziges Mal** einrichten:

- **Auf dein Smartphone oder einen neuen PC übertragen:**
  1. Öffne am eingerichteten Gerät **Einstellungen → Auf eigenes Smartphone / Zweitgerät übertragen**.
  2. Zeige deinen **persönlichen Setup-QR-Code** an (fürs Handy) oder klicke auf **„Setup-Code kopieren“** und speichere ihn sicher (z. B. in deinem Passwort-Manager).
  3. Am neuen PC öffnest du VocabScan → **Einstellungen** → fügst ganz oben unter **„Schnellanmeldung per Setup-Code“** deinen Code ein → **„Anmelden & Vokabeln laden“**. Sofort sind GitHub-Sync, Gemini-Scan und alle Vokabeln wieder da.
  > **Wichtig:** Teile deinen Setup-Code oder QR-Code niemals mit fremden Personen, da er deine persönlichen Zugangsdaten enthält.

- **Sicher abmelden (z. B. an einem fremden oder geteilten PC):**
  - Klicke in den **Einstellungen** oben rechts auf **„Auf diesem Gerät abmelden“**.
  - Wähle **„Synchronisieren & abmelden“**: VocabScan sichert zuerst noch deine letzten Änderungen auf GitHub und löscht danach lokal alle Vokabeln, den GitHub-Token und den Gemini API-Key restlos von diesem PC.

---

## Häufige Fragen (FAQ)

<details>
<summary><strong>Warum kann der Ordner <code>private/</code> nicht einfach hier in diesem App-Repo liegen?</strong></summary>

Auf GitHub gilt die Sichtbarkeit (*Public* oder *Private*) immer für ein **gesamtes Repository** — einzelne Unterordner lassen sich nicht privat schalten. Da das App-Repository öffentlich ist (für kostenloses GitHub Pages), legt jeder Nutzer sein eigenes privates Daten-Repository an. So bleiben fremde und eigene Vokabeln zu 100 % voneinander getrennt.

</details>

<details>
<summary><strong>Was passiert, wenn ich eine bereits bekannte Vokabel versehentlich noch einmal scanne?</strong></summary>

VocabScan erkennt Duplikate automatisch am englischen Wort. Es wird kein doppelter Eintrag angelegt — stattdessen wird die vorhandene Vokabel automatisch **um eine Lernstufe zurückgestuft** (z. B. *Sehr gut → Gut* oder *Gut → Unsicher*) und wieder als fällig markiert. Neue Beispielsätze werden dabei ergänzt.

</details>

<details>
<summary><strong>Die Kamera startet nicht oder ich habe die Berechtigung aus Versehen blockiert — was tun?</strong></summary>

Klicke auf der Scan-Seite auf **„Berechtigung erneut anfragen“**. Falls dein Browser den Zugriff dauerhaft blockiert hat, klicke links neben der Adressleiste auf das Schloss-/Kamera-Symbol, stelle **Kamera** auf **Zulassen** — VocabScan erkennt die Änderung sofort und startet die Kamera automatisch. Alternativ kannst du jederzeit **„Fotos ohne Kamera auswählen“** nutzen.

</details>

<details>
<summary><strong>Funktioniert die App auch ohne Internet?</strong></summary>

Ja! Bereits geladene Vokabeln kannst du jederzeit offline üben, bearbeiten oder manuell hinzufügen. Sobald wieder eine Internetverbindung besteht, werden alle Änderungen beim nächsten Sync sauber mit deinem privaten GitHub-Repo zusammengeführt (ohne ältere Vokabeln zu überschreiben). Lediglich für die KI-Texterkennung beim Kamera-Scan wird Internet benötigt.

</details>

---

## Für Entwickler

VocabScan ist eine reine **Zero-Build-PWA** (Vanilla ES Modules + CSS, keine externen CDNs, kein `npm install` nötig).

### Lokal starten
```bash
git clone https://github.com/ReMured/Vokabeltrainer.git
cd Vokabeltrainer
python -m http.server 8080
```
Anschließend im Browser `http://localhost:8080` öffnen.

### Windows-EXE lokal neu kompilieren
Benötigt nur das in Windows integrierte .NET-Framework (`csc.exe`):
```powershell
powershell -ExecutionPolicy Bypass -File .\windows\build-exe.ps1
```

### Projektstruktur
```text
Vokabeltrainer/
├── index.html                  # Einstiegspunkt der PWA
├── manifest.webmanifest        # PWA-App-Manifest
├── sw.js                       # Service Worker (Offline-Cache)
├── icon.svg                    # App-Icon
├── VocabScan.exe               # Eigenständiger Windows-Launcher (optional)
├── css/
│   └── styles.css              # Design-System (Light & Dark Theme)
├── js/
│   ├── app.js                  # Router, State, Theme-Toggle, PWA-Install & Abmelden
│   ├── config.js               # Standardwerte, Lernstufen & Demo-Vokabeln
│   ├── srs.js                  # Spaced Repetition, strenge Rechtschreibprüfung & Rückstufung
│   ├── gemini.js               # Gemini Vision 2-Foto-Extraktion
│   ├── githubSync.js           # Privater GitHub-Sync (Privat-Prüfung & Merge)
│   ├── sound.js                # Web-Audio-Signaltöne
│   ├── speech.js               # Englische Sprachausgabe (Web Speech API)
│   ├── storage.js              # Lokaler Speicher & Setup-Code
│   ├── qrcode.js               # Offline-QR-Code-Generator (SVG)
│   ├── icons.js                # Inline-SVG-Icons
│   └── views/                  # UI-Ansichten (Dashboard, Scan, Abfrage, Vokabeln, Einstellungen)
└── windows/                    # C#-Quellcode, Icon-Generator & Build-Skript für VocabScan.exe
```
