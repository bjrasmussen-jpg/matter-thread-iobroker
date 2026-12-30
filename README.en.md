# Matter over Thread with Windows and ioBroker

[Deutsch](README.md) · **English**

Use Bluetooth LE on a Windows PC to pair a new Matter-over-Thread device, then share it with ioBroker through Matter Multi-Admin. Your ioBroker host can run without Bluetooth, even in a Proxmox LXC container. Once ioBroker has connected, you can turn off the Windows PC.

The pairing workflow was tested with two **IKEA MYGGSPRAY** motion sensors, a **SMLIGHT SLZB-MR1U** running its built-in OpenThread Border Router, and **ioBroker.matter 1.4.1** in a Proxmox LXC container. The graphical interface was tested with live connection checks and simulated pairing. Other hardware combinations are untested. The tool’s prompts are in German.

![Windows pairing interface](preview.png)

## Requirements

- 64-bit Windows with Bluetooth LE enabled and [Node.js 24 LTS](https://nodejs.org/) with npm
- A Thread Border Router with a readable OpenThread Border Router (OTBR) REST API that returns the active dataset as hex from `/node/dataset/active`
- An enabled [ioBroker Matter controller](https://github.com/ioBroker/ioBroker.matter) and an ioBroker Admin WebSocket that is already accessible on your trusted network without interactive sign-in. The tool cannot handle login prompts. Keep your existing access controls enabled.
- Working mDNS and an IPv6 route to the Thread network on both Windows and the ioBroker host

## Install and configure

1. [Download the ZIP](https://github.com/bjrasmussen-jpg/matter-thread-iobroker/archive/refs/heads/main.zip) and extract it to a local folder, or clone this repository.
2. Double-click **Setup.cmd**. This installs the npm packages listed in `package-lock.json` with package installation scripts disabled.
3. Open **Anlernen.cmd**. Under **Einstellungen** (settings), enter the two local addresses once and click **Prüfen und speichern** (test and save). The interface opens in a dedicated Edge window or your default browser.

| Field | Example | Default for a bare host name or IP |
| --- | --- | --- |
| Thread-Router · OTBR | `mr1u.local` | HTTP, port 8080 |
| ioBroker Admin | `iobroker.local` | HTTP, port 8081 |
| Matter-Instanz | `matter.0` | Default instance |

You can use private IPv4 addresses, localhost, or names under `.local` and `.home.arpa`. For custom ports, use the base URL, such as `http://mr1u.local:8080`. Check the REST port in the [OTBR interface](https://smlight.tech/support/manuals/books/slzb-os/page/thread-border-router). Omit interface paths and fragments such as `/otbr` and `/#tab-instances`.

## Pair several sensors in sequence

1. Place one new sensor close to both the Windows PC and the Thread router. On a new MYGGSPRAY, briefly press the system button. The white LED should pulse.
2. In **Anlernen.cmd**, enter the printed **Matter code** and press **Enter**. Hyphens are optional. You can also paste decoded QR text starting with `MT:`. There is no camera scanner.
3. Watch the progress indicator. The app displays the ioBroker object path and reports an online connection only after confirmation by ioBroker. Repeat for the next sensor.

The local [Matter.js server](https://github.com/matter-js/matterjs-server) pairs over Bluetooth and provides the Thread network credentials. The app checks the device's IPv6 address in ioBroker to distinguish sensors of the same model. It opens a commissioning window and shares a new device directly over IPv6. If the required address or metadata is unavailable, the app uses Matter discovery with the sharing code. Windows remains a second controller.

## Troubleshooting

- **Interrupted sharing** – If Windows has paired the sensor, select **An ioBroker übergeben** to finish sharing. Wait for the countdown if the previous window is still open. **Später fortsetzen** lets you pair another sensor first. You can resume without entering the original code again.
- **Bluetooth works but the Thread connection fails** – Move the device closer to the router. Verify that both Windows and ioBroker have an IPv6 route to the Thread network.
- **Online status pending** – In **Objects → matter.0 → controller**, check the displayed node ID and its `info.connection` state. Windows and ioBroker assign independent IDs.
- **Device already paired to another hub** – Use that hub to generate a new sharing code and enter it directly in the ioBroker Matter controller.

## Optional command line

After configuring the app, run these commands from PowerShell in its folder.

| Command | Purpose |
| --- | --- |
| `.\Anlernen.cmd --cli` | Pair interactively in the terminal |
| `.\Anlernen.cmd --check` | Check Matter server startup, BLE configuration, the Thread dataset and ioBroker |
| `.\Anlernen.cmd --list` | List local devices and Windows node IDs |
| `.\Anlernen.cmd --share 3` | Share Windows node 3 with ioBroker. Substitute your Windows node ID. |

## Local data

Use this tool only on a trusted network. The default connections to OTBR and ioBroker are unencrypted. The Thread dataset contains the network key. The temporary Matter server and the interface listen on `127.0.0.1` only (ports 15580 and 15581). The web server exits about two minutes after you close the window if no job is running.

Keep `controller/`, `config.json`, `gui-state.json` and pairing codes private. Back up these files and the controller directory before updating and preserve them during upgrades. The interface stores pending transfers and the last 20 successful mappings without pairing codes. The code is visible during entry.

## Development

```powershell
npm.cmd ci --ignore-scripts
npm.cmd test
node Anlernen.mjs --check
```

Tests cover configuration, code formatting, redaction, IPv6 handoff, duplicate detection and timeouts. The connection check requires a local `config.json`. This is an independent project.
