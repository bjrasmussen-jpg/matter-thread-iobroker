# Matter over Thread mit Windows und ioBroker

**Deutsch** · [English](README.en.md)

Dieses kleine Windows-Tool koppelt ein neues Matter-over-Thread-Gerät über Bluetooth LE und übergibt es anschließend per Matter Multi-Admin an ioBroker. Der ioBroker-Server braucht dafür kein Bluetooth. Nach der Übergabe kann der Windows-PC ausgeschaltet werden.

Der Ablauf wurde mit einem **IKEA MYGGSPRAY**, einem **SMLIGHT SLZB-MR1U** mit integriertem OpenThread Border Router und **ioBroker.matter 1.4.1** in einem Proxmox-LXC erprobt. Die veröffentlichte Fassung macht die lokalen Adressen konfigurierbar. Andere Gerätekombinationen sind ungetestet.

## Voraussetzungen

- Windows 64 Bit mit aktivem Bluetooth LE und [Node.js 24 LTS](https://nodejs.org/) inklusive npm
- Ein laufender Thread Border Router mit lesbarer OTBR-REST-API. Das Tool ruft `/node/dataset/active` im Hex-Format ab.
- Ein aktiver [ioBroker-Matter-Controller](https://github.com/ioBroker/ioBroker.matter). Der Admin-WebSocket muss im eigenen Netz bereits ohne interaktive Anmeldung erreichbar sein. Anmeldedialoge werden nicht unterstützt. Bestehende Schutzmaßnahmen bitte aktiviert lassen.
- IPv6-Konnektivität zum Thread-Netz und funktionierendes mDNS auf Windows und dem ioBroker-Host

## Installation

1. [ZIP herunterladen](https://github.com/bjrasmussen-jpg/matter-thread-iobroker/archive/refs/heads/main.zip) und vollständig in einen lokalen Ordner entpacken. Alternativ das Repository klonen.
2. **Setup.cmd** doppelt anklicken. Die Installation lädt die in `package-lock.json` festgelegten npm-Pakete und überspringt Installationsskripte.
3. **Anlernen.cmd** öffnen. Beim ersten Start wird aus der Vorlage eine lokale `config.json` erstellt und im Editor geöffnet.
4. Adressen und Instanz anpassen, speichern und den Editor schließen. Nur die Basisadressen inklusive Port verwenden. Die Seite `/otbr` und der ioBroker-Pfad hinter dem Rautezeichen gehören nicht dazu.

```json
{
  "otbr": "http://mr1u.local:8080",
  "admin": "http://iobroker.local:8081",
  "instance": "matter.0"
}
```

Die Namen sind Beispiele. Unterstützt werden private IPv4-Adressen, localhost, Namen unter `.local` und `.home.arpa`. Beim MR1U findest du den API-Port in der [OTBR-Oberfläche](https://smlight.tech/support/manuals/books/slzb-os/page/thread-border-router). Für ioBroker ist der Admin-Port gemeint.

## Gerät anlernen

1. Gerät in Bluetooth-Reichweite des PCs und in die Nähe des Thread Border Routers legen.
2. **Anlernen.cmd** noch einmal starten und auf die Aufforderung zur Codeeingabe warten.
3. Matter-Kopplungsmodus am Gerät aktivieren. Beim neuen MYGGSPRAY die Systemtaste einmal kurz drücken. Die weiße LED pulsiert.
4. Den aufgedruckten Matter-Code eingeben und Enter drücken. Bindestriche sind erlaubt. Auch ein bereits ausgelesener QR-Text mit `MT:` ist möglich. Das Tool hat keinen Kamerascanner.
5. Die Erfolgsmeldung mit der ioBroker-Node-ID abwarten. Unter **Objekte → matter.0 → controller** die Verbindung und die Datenpunkte prüfen.

Der lokale [Matter.js-Server](https://github.com/matter-js/matterjs-server) öffnet nach dem ersten Pairing ein Freigabefenster. Das Tool sendet den neu erzeugten Freigabecode direkt an den konfigurierten ioBroker-Adapter. Der lokale Server beendet sich anschließend. Die Windows-Kopplung bleibt als zweiter Controller erhalten.

## Prüfung und Fehlerbehebung

Im entpackten Ordner in PowerShell ausführen.

| Befehl | Funktion |
| --- | --- |
| `.\Anlernen.cmd --check` | Prüft Serverstart, BLE-Konfiguration, Lesbarkeit des Thread-Datasets und ioBroker-Controller, ohne ein Gerät zu koppeln. |
| `.\Anlernen.cmd --list` | Zeigt die lokal bekannten Geräte und ihre Windows-Node-IDs. |
| `.\Anlernen.cmd --share 3` | Wiederholt die Übergabe der Windows-Node 3. Die Zahl durch die eigene Windows-Node-ID ersetzen. |

**Bluetooth klappt, Thread-Verbindung schlägt fehl.** Den Sensor näher zum Border Router bringen. Prüfen, ob der Windows-PC und ioBroker die vom Border Router angekündigte IPv6-Route erhalten. Eine gute Bluetooth-Verbindung allein reicht nicht aus.

**Übergabe unterbrochen.** Zuerst in ioBroker prüfen, ob das Gerät schon vorhanden ist. Falls es nur in der Windows-Liste erscheint, nach Ablauf des vorherigen Freigabefensters (fünf Minuten) mit `--share` erneut versuchen. Windows und ioBroker vergeben unabhängige Node-IDs.

**Gerät ist bereits mit einer anderen Zentrale verbunden.** In der bisherigen Zentrale einen neuen Freigabecode erzeugen und diesen direkt im ioBroker-Matter-Controller eingeben.

## Vertrauliche Daten

Das Tool ist für ein vertrauenswürdiges lokales Netz gedacht. Die Beispielkonfiguration nutzt unverschlüsseltes HTTP und WebSocket. Das Thread-Dataset enthält den Netzwerkschlüssel. Der Steuerport des temporären Matter-Servers ist an `127.0.0.1:15580` gebunden.

Den Ordner `controller/`, die eigene `config.json` und Kopplungscodes vertraulich behandeln. Sie gehören weder ins Repository noch in Fehlerberichte. Der Code ist bei der Eingabe im Terminal sichtbar. Die Controller-Daten werden für spätere Freigaben lokal aufbewahrt.

## Entwicklung

```powershell
npm.cmd ci --ignore-scripts
npm.cmd test
node Anlernen.mjs --check
```

Die automatischen Tests prüfen Konfiguration, Codeformat und das Ausblenden sensibler Werte. Für den Verbindungstest wird eine lokale `config.json` benötigt. Das Projekt ist ein unabhängiges Hilfsprogramm.
