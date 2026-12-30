import { setTimeout as delay } from 'node:timers/promises';
import { createInterface } from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readConfig, parseCode, safe } from './config.mjs';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
import { ioConnect, datasetFor, share } from './handoff.mjs';
function notify(stage, message, meta = {}) {
  if (process.send) process.send({ stage, message, ...meta });
  else
    console.log(
      message,
      meta.brokerId != null ? 'ioBroker Node-ID ' + meta.brokerId : '',
    );
}
const write = (...values) => {
  if (!process.send) console.log(...values);
};
let config;
import net from 'node:net';
const serverArgs = [
  'node_modules/matter-server/dist/esm/bin.js',
  '--listen-address',
  '127.0.0.1',
  '--port',
  '15580',
  '--storage-path',
  './controller',
  '--bluetooth-adapter',
  '--disable-thread-diagnostics',
  '--disable-dashboard',
  '--dcl-offline',
  '--log-level',
  'info',
];
const ask = async () => {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: false,
  });
  write('Matter-Code eingeben und Enter drücken.');
  try {
    for await (const s of rl) return s.trim();
  } finally {
    rl.close();
  }
};
let ws,
  child,
  seq = 0;
function connectMatter() {
  return new Promise((ok, fail) => {
    const s = new WebSocket('ws://127.0.0.1:15580/ws');
    const t = setTimeout(() => {
      s.close();
      fail(Error('Server-Timeout'));
    }, 5500);
    s.onerror = () => {
      clearTimeout(t);
      fail(Error('Server nicht erreichbar'));
    };
    s.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.schema_version) {
        clearTimeout(t);
        ws = s;
        ok(m);
      }
    };
  });
}
function call(command, args = {}, ms = 16000) {
  return new Promise((ok, fail) => {
    const message_id = String(++seq),
      t = setTimeout(() => fail(Error(command + ' Zeitüberschreitung')), ms);
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.message_id !== message_id) return;
      clearTimeout(t);
      if (m.error_code !== undefined)
        fail(
          Error(
            command +
              ' ' +
              m.error_code +
              ' ' +
              String(m.details ?? m.message ?? '').slice(0, 250),
          ),
        );
      else ok(m.result);
    };
    ws.send(JSON.stringify({ message_id, command, args }));
  });
}

process.on('exit', () => child?.kill());
process.on('SIGINT', () => process.exit(130));
async function prepare() {
  let info;
  notify('start', 'Lokaler Matter-Server startet …');
  {
    await new Promise((ok, fail) => {
      const probe = net.createServer();
      probe.on('error', () =>
        fail(
          Error('Der lokale Port ist bereits belegt. Zweiten Start vermeiden.'),
        ),
      );
      probe.listen(15580, '127.0.0.1', () => probe.close(ok));
    });
    child = spawn(process.execPath, serverArgs, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let reported = false;
    for (const stream of [child.stdout, child.stderr])
      createInterface({ input: stream }).on('line', (line) => {
        if (!reported && /Executing commissioning step (16|18)\./.test(line)) {
          reported = true;
          notify(
            'thread',
            'Prüfe die Verbindung über Thread. Gerät beim Border Router lassen …',
          );
        }
      });
    for (let n = 0; n < 180; n++) {
      await delay(600);
      if (child.exitCode !== null)
        throw Error('Serverstart fehlgeschlagen. Läuft das Tool bereits?');
      try {
        info = await connectMatter();
        break;
      } catch {}
    }
  }
  if (!info)
    throw Error(
      'Matter-Server antwortet nach 108 Sekunden noch nicht. Bitte erneut starten.',
    );
  if (!info.bluetooth_enabled) throw Error('Bluetooth nicht bereit');
  const list = await call('start_listening');
  write('Matter-Server bereit. Bluetooth aktiv. Geräte:', list.length);

  if (process.argv.includes('--list')) {
    for (const n of list)
      write(n.node_id, n.attributes?.['0/40/3'], n.available);
    return;
  }
  const ix = process.argv.indexOf('--share');
  if (ix >= 0) {
    const id = Number(process.argv[ix + 1]);
    if (!list.some((n) => n.node_id === id)) throw Error('Gerät fehlt');
    return id;
  }
  const dataset = await datasetFor(config);
  if (process.argv.includes('--check')) {
    const { w } = await ioConnect(config);
    w.close();
    write('OTBR-Dataset lesbar und ioBroker-Controller aktiv.');
    return;
  }
  await call('set_thread_dataset', { dataset });
  write('Thread-Netz vom MR1U übernommen.');
  const pre = await ioConnect(config);
  pre.w.close();
  write(
    'Für neue Geräte zuerst den Matter-Kopplungsmodus aktivieren. Kurzen Abstand zum MR1U und zum PC halten.',
  );
  const input = await ask();
  if (!input) throw Error('Kein Code');
  const code = parseCode(input);
  write('Suche per Bluetooth. Sensor in der Nähe lassen …');
  notify('ble', 'Bluetooth-Suche läuft. Die LED am Gerät sollte pulsieren.');
  const device = await call(
    'commission_with_code',
    { code, network_only: false, discovery_timeout_s: 100 },
    480000,
  );
  const id = device?.node_id ?? device?.nodeId ?? device;
  if (list.some((n) => n.node_id === id))
    throw Error('Gerät ist bereits beim Windows-Controller registriert.');
  if (!Number.isSafeInteger(id)) {
    const nodes = await call('get_nodes');
    const fresh = nodes.filter(
      (n) => !list.some((old) => old.node_id === n.node_id),
    );
    if (fresh.length === 1) return fresh[0].node_id;
    throw Error('Neue Node-ID unklar');
  }
  return id;
}
try {
  config = await readConfig();
  const id = await prepare();
  if (id != null) {
    write('Windows-Node', id);
    try {
      notify('share', 'Windows hat das Gerät gekoppelt.', { id });
      await share({ id, call, config, notify });
    } catch (e) {
      write(
        'Für eine erneute Übergabe im Ordner dieses Tools: Anlernen.cmd --share ' +
          id,
      );
      throw e;
    }
  }
} catch (e) {
  const reason = String(e.message);
  if (process.send) {
    const message = /operative reconnection|peer has been unreachable/i.test(
      reason,
    )
      ? 'Thread-Verbindung fehlgeschlagen. Gerät näher zum Border Router bringen und Kopplungsmodus erneut aktivieren.'
      : /operation aborted|channel is closed|not found|discovery timed/i.test(
            reason,
          )
        ? 'Verbindung abgebrochen. Kopplungsmodus und Bluetooth-Reichweite prüfen.'
        : /window|busy|already open/i.test(reason)
          ? 'Freigabefenster nicht verfügbar. Gerät aufwecken und nach fünf Minuten fortsetzen.'
          : /^(ioBroker|Gerät|MR1U|Windows kennt|Matter-Server|Bluetooth|Der lokale|Admin nicht|Codeformat|Kein |Neue Node)/.test(
                reason,
              )
            ? safe(reason)
            : 'Keine Antwort. Gerät aufwecken und Verbindung prüfen.';
    notify('error', message);
  } else write('Hinweis:', safe(reason));
  process.exitCode = 1;
} finally {
  ws?.close();
  if (child) {
    await delay(1200);
    child.kill();
  }
  setTimeout(() => process.exit(process.exitCode ?? 0), 300).unref();
}
