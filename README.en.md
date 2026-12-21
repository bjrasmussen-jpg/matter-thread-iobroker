# Matter over Thread with Windows and ioBroker

[Deutsch](README.md) · **English**

Use Bluetooth LE on a Windows PC to pair a new Matter-over-Thread device, then share it with ioBroker through Matter Multi-Admin. Your ioBroker host can run without Bluetooth, even in a Proxmox LXC container. Once ioBroker has connected, you can turn off the Windows PC.

The pairing workflow was tested with an **IKEA MYGGSPRAY** motion sensor, a **SMLIGHT SLZB-MR1U** running its built-in OpenThread Border Router, and **ioBroker.matter 1.4.1** in a Proxmox LXC container. The published version lets you configure both local addresses. Other hardware combinations are untested. The tool’s prompts are in German.

## Requirements

- 64-bit Windows with Bluetooth LE enabled and [Node.js 24 LTS](https://nodejs.org/) with npm
- A Thread Border Router with a readable OpenThread Border Router (OTBR) REST API that returns the active dataset as hex from `/node/dataset/active`
- An enabled [ioBroker Matter controller](https://github.com/ioBroker/ioBroker.matter) and an ioBroker Admin WebSocket that is already accessible on your trusted network without interactive sign-in. The tool cannot handle login prompts. Keep your existing access controls enabled.
- Working mDNS and an IPv6 route to the Thread network on both Windows and the ioBroker host

## Install and configure

1. [Download the ZIP](https://github.com/bjrasmussen-jpg/matter-thread-iobroker/archive/refs/heads/main.zip) and extract it to a local folder, or clone this repository.
2. Double-click **Setup.cmd**. This installs the npm packages listed in `package-lock.json` with package installation scripts disabled.
3. Double-click **Anlernen.cmd**. On the first run, it creates `config.json` from the example and opens it in Notepad.
4. Enter the two base URLs, including their ports, and the name of your Matter adapter instance. Omit the `/otbr` path and any ioBroker page fragment starting with `#`. Save the file and close Notepad.

```json
{
  "otbr": "http://mr1u.local:8080",
  "admin": "http://iobroker.local:8081",
  "instance": "matter.0"
}
```

Replace the example hostnames with your own. The tool accepts private IPv4 addresses, `localhost`, and names ending in `.local` or `.home.arpa`. On the MR1U, look up the REST API port on the [Thread Border Router page](https://smlight.tech/support/manuals/books/slzb-os/page/thread-border-router). For ioBroker, use the Admin port.

## Pair a device

1. Place the device near the Thread Border Router and within Bluetooth range of the PC.
2. Run **Anlernen.cmd** again. Wait for `Matter-Code eingeben und Enter drücken.` (Enter the Matter code and press Enter).
3. Put the device in Matter pairing mode. On a new MYGGSPRAY, briefly press the system button once. The white LED should pulse.
4. Type the printed Matter setup code and press Enter. Hyphens are optional. You can also paste the decoded QR text starting with `MT:`. The tool has no camera scanner.
5. Wait for `Erfolg` (success) and the ioBroker node ID. In ioBroker, open **Objects → matter.0 → controller** and check the connection and device states. If you configured another instance, use that instance instead of `matter.0`.

After the initial pairing, the local [Matter.js server](https://github.com/matter-js/matterjs-server) opens a five-minute sharing window. The tool sends the newly generated pairing code to the configured ioBroker adapter and then stops the local server. Windows remains paired as a second controller.

## Check the connection and troubleshoot

Open PowerShell in the extracted folder to run these commands.

| Command | What it does |
| --- | --- |
| `.\Anlernen.cmd --check` | Checks server startup, BLE configuration, access to the Thread dataset, and the ioBroker controller without pairing a device. |
| `.\Anlernen.cmd --list` | Lists devices known to the Windows controller and their Windows node IDs. |
| `.\Anlernen.cmd --share 3` | Retries sharing Windows node 3 with ioBroker. Replace 3 with the ID from `--list`. |

**Bluetooth works but the Thread connection fails.** Move the device closer to the border router. Check that Windows and the ioBroker host both receive the IPv6 route advertised by the border router. Bluetooth signal strength tells you little about Thread coverage.

**Sharing was interrupted.** Check whether the device already appears in ioBroker. If it only appears in the Windows list, wait for the previous five-minute sharing window to expire, then retry with `--share`. Windows and ioBroker assign their own node IDs.

**The device is already paired with another controller.** Generate a new sharing code on that controller and enter it directly in the ioBroker Matter controller.

## Protect your data

Use this tool on a trusted local network. The example uses unencrypted HTTP and WebSocket connections. The Thread dataset contains your network key. The temporary server listens for control connections on `127.0.0.1:15580`.

Keep `controller/`, your own `config.json`, and pairing codes private. Exclude them from commits, screenshots, and issue reports. The setup code is visible in the terminal as you enter it. The tool stores controller data locally so you can share devices again later.

## Development

```powershell
npm.cmd ci --ignore-scripts
npm.cmd test
node Anlernen.mjs --check
```

The automated tests cover configuration validation, setup code formats, and redaction of sensitive values. The connection check requires a local `config.json`. This is an independent community project.
