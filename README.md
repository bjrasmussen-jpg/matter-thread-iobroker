# Matter over Thread mit Windows und ioBroker

**Deutsch** · [English](README.en.md)

Dieses kleine Windows-Tool koppelt ein neues Matter-over-Thread-Gerät über Bluetooth LE und übergibt es anschließend per Matter Multi-Admin an ioBroker. Der ioBroker-Server braucht dafür kein Bluetooth. Nach der Übergabe kann der Windows-PC ausgeschaltet werden.

Der Ablauf wurde mit zwei **IKEA MYGGSPRAY**, einem **SMLIGHT SLZB-MR1U** mit integriertem OpenThread Border Router und **ioBroker.matter 1.4.1** in einem Proxmox-LXC erprobt. Die Oberfläche wurde mit echten Verbindungen und einer simulierten Kopplung getestet. Andere Gerätekombinationen sind ungetestet.

![Windows-Oberfläche zum Anlernen](preview.png)

## Voraussetzungen

- Windows 64 Bit mit aktivem Bluetooth LE und [Node.js 24 LTS](https://nodejs.org/) inklusive npm
- Ein laufender Thread Border Router mit lesbarer OTBR-REST-API. Das Tool ruft `/node/dataset/active` im Hex-Format ab.
- Ein aktiver [ioBroker-Matter-Controller](https://github.com/ioBroker/ioBroker.matter). Der Admin-WebSocket muss im eigenen Netz bereits ohne interaktive Anmeldung erreichbar sein. Anmeldedialoge werden nicht unterstützt. Bestehende Schutzmaßnahmen bitte aktiviert lassen.
- IPv6-Konnektivität zum Thread-Netz und funktionierendes mDNS auf Windows und dem ioBroker-Host

## Installation

1. [ZIP herunterladen](https://github.com/bjrasmussen-jpg/matter-thread-iobroker/archive/refs/heads/main.zip) und vollständig in einen lokalen Ordner entpacken. Alternativ das Repository klonen.
2. **Setup.cmd** doppelt anklicken. Die Installation lädt die in `package-lock.json` festgelegten npm-Pakete und überspringt Installationsskripte.
3. **Anlernen.cmd** öffnen. Beim ersten Start unter **Einstellungen** einmal die Adressen von Thread-Router und ioBroker eintragen. **Prüfen und speichern** anklicken. Die Oberfläche öffnet sich in einem eigenen Edge-Fenster oder im Standardbrowser.

| Feld | Beispiel | Bei Eingabe ohne Port und Protokoll |
| --- | --- | --- |
| Thread-Router · OTBR | `mr1u.local` | HTTP, Port 8080 |
| ioBroker Admin | `iobroker.local` | HTTP, Port 8081 |
| Matter-Instanz | `matter.0` | Standardinstanz |

Private IPv4-Adressen, localhost, Namen unter `.local` und `.home.arpa` sind möglich. Bei anderen Ports die Basisadresse wie `http://mr1u.local:8080` angeben. Den REST-Port zeigt die [OTBR-Oberfläche](https://smlight.tech/support/manuals/books/slzb-os/page/thread-border-router). Die Pfade der Bedienoberflächen wie `/otbr` oder `/#tab-instances` weglassen.

## Sensoren nacheinander anlernen

1. Einen neuen Sensor in die Nähe von PC und Thread-Router legen. Beim MYGGSPRAY die Systemtaste kurz drücken. Die weiße LED sollte pulsieren.
2. In **Anlernen.cmd** den aufgedruckten **Matter-Code** eingeben und **Enter** drücken. Bindestriche sind erlaubt. Du kannst auch ausgelesenen QR-Text mit `MT:` einfügen. Es gibt keinen Kamerascanner.
3. Das Fenster zeigt den Fortschritt und anschließend den ioBroker-Objektpfad. Die Meldung „online“ erscheint erst nach Bestätigung durch ioBroker. Für das nächste Gerät denselben Ablauf wiederholen.

Der lokale [Matter.js-Server](https://github.com/matter-js/matterjs-server) koppelt über Bluetooth und überträgt das Thread-Netz. Das Tool prüft die IPv6-Adresse des Geräts in ioBroker, damit mehrere Sensoren desselben Modells unterscheidbar bleiben. Für neue Geräte öffnet es ein Freigabefenster und übergibt das Gerät direkt per IPv6 an ioBroker. Fehlen die dafür nötigen Daten, verwendet es die Matter-Gerätesuche mit dem Freigabecode. Die Windows-Kopplung bleibt als zweiter Controller erhalten.

## Falls etwas hängen bleibt

- **Übergabe unterbrochen** – Wenn Windows den Sensor schon gekoppelt hat, in der Oberfläche **An ioBroker übergeben** wählen. Bei offenem Freigabefenster den Countdown abwarten. **Später fortsetzen** stellt den Sensor zurück, sodass du andere Geräte koppeln kannst. Den ursprünglichen Matter-Code brauchst du für die Übergabe nicht mehr.
- **Bluetooth funktioniert, Thread-Verbindung schlägt fehl** – Sensor näher zum Border Router bringen. Prüfen, ob PC und ioBroker eine IPv6-Route ins Thread-Netz haben.
- **Online-Status noch offen** – Unter **Objekte → matter.0 → controller** die angezeigte Node-ID und `info.connection` prüfen. Windows und ioBroker vergeben unabhängige IDs.
- **Bereits mit einer anderen Zentrale verbunden** – Dort einen neuen Freigabecode erzeugen und direkt im ioBroker-Matter-Controller eingeben.

## Optionale Kommandozeile

Nach der Einrichtung in PowerShell im Programmordner ausführen.

| Befehl | Funktion |
| --- | --- |
| `.\Anlernen.cmd --cli` | Interaktive Kopplung im Terminal |
| `.\Anlernen.cmd --check` | Matter-Server, BLE-Konfiguration, Thread-Dataset und ioBroker prüfen |
| `.\Anlernen.cmd --list` | Lokale Geräte und Windows-Node-IDs anzeigen |
| `.\Anlernen.cmd --share 3` | Windows-Node 3 an ioBroker übergeben. Die Zahl durch die eigene Windows-ID ersetzen. |

## Lokale Daten

Nur im vertrauenswürdigen Netz verwenden. Die Standardverbindungen zu OTBR und ioBroker sind unverschlüsselt. Das Thread-Dataset enthält den Netzwerkschlüssel. Der temporäre Matter-Server und die Oberfläche lauschen nur auf `127.0.0.1` (Ports 15580 und 15581). Nach Schließen des Fensters beendet sich der Webserver nach etwa zwei Minuten ohne laufenden Vorgang.

`controller/`, `config.json`, `gui-state.json` und Kopplungscodes vertraulich behandeln. Vor einem Update die lokalen Dateien und den Controller-Ordner sichern und beim Aktualisieren beibehalten. Die Oberfläche speichert offene Übergaben und die letzten 20 erfolgreichen Zuordnungen ohne Kopplungscodes. Bei Eingabe ist der Code sichtbar.

## Entwicklung

```powershell
npm.cmd ci --ignore-scripts
npm.cmd test
node Anlernen.mjs --check
```

Die Tests prüfen Konfiguration, Codeformat, Maskierung, IPv6-Übergabe, Wiedererkennung und Zeitüberschreitungen. Der Verbindungstest benötigt eine lokale `config.json`. Dieses Projekt ist unabhängig.
