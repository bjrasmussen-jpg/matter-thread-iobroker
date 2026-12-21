import { setTimeout as delay } from 'node:timers/promises';
import { createInterface } from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readConfig, parseCode, safe } from './config.mjs';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const write = console.log;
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
  'warn',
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
      stdio: 'ignore',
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
  if (!info) throw Error('Matter-Server antwortet nach 108 Sekunden noch nicht. Bitte erneut starten.');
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
  const r = await fetch(config.otbr + '/node/dataset/active', {
    headers: { Accept: 'text/plain' },
    redirect: 'error',
    signal: AbortSignal.timeout(6000),
  });
  const dataset = (await r.text()).trim();
  if (!r.ok || !/^([a-f0-9]{2}){50,254}$/i.test(dataset))
    throw Error('MR1U liefert kein gültiges Dataset');
  if (process.argv.includes('--check')) {
    const { w } = await ioConnect();
    w.close();
    write('OTBR-Dataset lesbar und ioBroker-Controller aktiv.');
    return;
  }
  await call('set_thread_dataset', { dataset });
  write('Thread-Netz vom MR1U übernommen.');
  const pre = await ioConnect();
  pre.w.close();
  write(
    'Für neue Geräte zuerst den Matter-Kopplungsmodus aktivieren. Kurzen Abstand zum MR1U und zum PC halten.',
  );
  const input = await ask();
  if (!input) throw Error('Kein Code');
  const code = parseCode(input);
  write('Suche per Bluetooth. Sensor in der Nähe lassen …');
  const device = await call(
    'commission_with_code',
    { code, network_only: false, discovery_timeout_s: 100 },
    420000,
  );
  const id = device?.node_id ?? device?.nodeId ?? device;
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
async function ioConnect() {
  const w = new WebSocket(config.admin + '/?sid=' + Date.now());
  let i = 0;
  try {
    const rpc = (name, ...args) =>
      new Promise((resolve, reject) => {
        const id = ++i,
          t = setTimeout(
            () => reject(Error('ioBroker ' + name + ' Zeitüberschreitung')),
            15000,
          );
        w.onmessage = (e) => {
          const [type, num, n, a] = JSON.parse(e.data);
          if (type === 1) {
            w.send('[2]');
            return;
          }
          if (type !== 3 || num !== id) return;
          clearTimeout(t);
          if (name === 'sendTo') resolve(a?.at(-1));
          else if (a[0]) reject(Error('ioBroker ' + name + ' verweigert'));
          else resolve(a[1]);
        };
        w.send(JSON.stringify([3, id, name, args]));
      });
    await new Promise((ok, fail) => {
      const t = setTimeout(
        () => fail(Error('ioBroker nicht erreichbar')),
        7000,
      );
      w.onmessage = (e) => {
        if (JSON.parse(e.data)[2] === '___ready___') {
          clearTimeout(t);
          ok();
        }
      };
      w.onerror = () => {
        clearTimeout(t);
        fail(Error('Admin nicht erreichbar'));
      };
    });
    const alive = await rpc(
        'getState',
        'system.adapter.' + config.instance + '.alive',
      ),
      ctrl = await rpc('getObject', config.instance + '.controller');
    if (!alive?.val || !ctrl?.native?.enabled)
      throw Error(config.instance + ' Controller inaktiv');
    return { w, rpc };
  } catch (err) {
    w.close();
    throw err;
  }
}
async function handoff(id) {
  const node = await call('get_node', { node_id: id });
  write(
    'Windows verbunden',
    node.available,
    'Modell',
    node.attributes?.['0/40/3'],
  );
  const { w, rpc } = await ioConnect();
  try {
    const c = await call(
      'open_commissioning_window',
      { node_id: id, timeout: 300 },
      45000,
    );
    if (!c.setup_manual_code) throw Error('Kein Freigabecode');
    write('Freigabefenster geöffnet. Übergabe an ' + config.instance + ' …');
    let r = await rpc('sendTo', config.instance, 'controllerCommissionDevice', {
      manualCode: c.setup_manual_code,
      pollResponse: true,
    });
    const pollingId = r?.result?.pollingId;
    if (pollingId)
      for (let k = 0; k < 110; k++) {
        await delay(1800);
        r = await rpc(
          'sendTo',
          config.instance,
          'controllerCommissionDeviceStatus',
          { pollingId },
        );
        if (r?.result?.status !== 'inprogress') break;
      }
    if (r?.result !== true)
      throw Error(
        safe(
          r?.error ??
            'Keine Erfolgsbestätigung. Rückgabe: ' + Object.keys(r ?? {}),
        ),
      );
    write('Erfolg: ioBroker hat das Gerät übernommen. Node-ID:', r.nodeId);
  } finally {
    w.close();
  }
}
try {
  config = await readConfig();
  const id = await prepare();
  if (id != null) {
    write('Windows-Node', id);
    try {
      await handoff(id);
    } catch (e) {
      write(
        'Für eine erneute Übergabe im Ordner dieses Tools: Anlernen.cmd --share ' +
          id,
      );
      throw e;
    }
  }
} catch (e) {
  write('Hinweis:', safe(e.message));
  process.exitCode = 1;
} finally {
  ws?.close();
  if (child) {
    await delay(1200);
    child.kill();
  }
  setTimeout(() => process.exit(process.exitCode ?? 0), 300).unref();
}
