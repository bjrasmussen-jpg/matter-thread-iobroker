import { isIP } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
export async function ioConnect(config) {
  const w = new WebSocket(config.admin + '/?sid=' + Date.now());
  function frame(e) {
    try {
      const value = JSON.parse(e.data);
      if (Array.isArray(value)) return value;
    } catch {}
    return [];
  }
  let i = 0;
  w.addEventListener('message', (e) => {
    if (frame(e)[0] === 1) w.send('[2]');
  });
  try {
    const rpc = (name, ...args) =>
      new Promise((resolve, reject) => {
        const id = ++i,
          t = setTimeout(
            () => reject(Error('ioBroker ' + name + ' Zeitüberschreitung')),
            15000,
          );
        w.onmessage = (e) => {
          const [type, num, n, a] = frame(e);
          if (type === 1) {
            return;
          }
          if (type !== 3 || num !== id || !Array.isArray(a)) return;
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
        if (frame(e)[2] === '___ready___') {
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

export async function datasetFor(config) {
  const r = await fetch(config.otbr + '/node/dataset/active', {
    headers: { Accept: 'text/plain' },
    redirect: 'error',
    signal: AbortSignal.timeout(6000),
  });
  const dataset = (await r.text()).trim();
  if (!r.ok || !/^([a-f0-9]{2}){50,254}$/i.test(dataset))
    throw Error('MR1U liefert kein gültiges Dataset');

  return dataset;
}

function canonical(value) {
  const ip = String(value)
    .trim()
    .replace(/^\[([^\]]+)\](?::\d+)?$/, '$1');
  if (isIP(ip) !== 6) return;
  return new URL('http://[' + ip + ']/').hostname.slice(1, -1);
}

// Only use routable unicast addresses reported for this Windows node.
export function threadIPs(ips) {
  return [
    ...new Set(
      (Array.isArray(ips) ? ips : [])
        .map(canonical)
        .filter((ip) => ip && /^(f[cd]|[23])/.test(ip)),
    ),
  ];
}

export function commissioningArgs(node, addresses, window) {
  const vendorId = node.attributes?.['0/40/2'],
    productId = node.attributes?.['0/40/4'];
  const ip = threadIPs(addresses)[0];
  if (
    ip &&
    Number.isInteger(window.setup_pin_code) &&
    window.setup_pin_code > 0 &&
    Number.isInteger(vendorId) &&
    Number.isInteger(productId)
  ) {
    return {
      passcode: window.setup_pin_code,
      vendorId,
      productId,
      ip,
      port: 5540,
      pollResponse: true,
    };
  }
  if (!window.setup_manual_code) throw Error('Kein Freigabecode verfügbar.');
  return { manualCode: window.setup_manual_code, pollResponse: true };
}

export async function existingNode(rpc, instance, ips) {
  const valid = threadIPs(ips);
  if (!valid.length) return;
  const startkey = instance + '.controller.';
  const view = await rpc('getObjectView', 'system', 'state', {
    startkey,
    endkey: startkey + '\u9999',
  });
  for (const { id } of view.rows) {
    const suffix = id.slice(startkey.length);
    const match = suffix.match(/^(\d+)\.info\.connectedAddress$/);
    if (!match) continue;
    const cur = await rpc('getState', id);
    if (valid.includes(canonical(cur?.val))) return match[1];
  }
}

export async function share({
  id,
  call,
  config,
  notify,
  connect = ioConnect,
  pause = delay,
}) {
  let node = await call('get_node', { node_id: id });
  if (node.node_id !== id) throw Error('Geräte-ID stimmt nicht überein.');
  notify('share', 'Warte auf das Gerät im Thread-Netz …', {
    id,
    model: node.attributes?.['0/40/3'],
  });
  for (let k = 0; !node.available && k < 24; k++) {
    await pause(2500);
    node = await call('get_node', { node_id: id });
  }
  if (!node.available)
    throw Error(
      'Windows kennt das Gerät, es antwortet aber nicht. Gerät aufwecken und die Übergabe fortsetzen.',
    );
  const addresses = await call('get_node_ip_addresses', { node_id: id }).catch(
    () => [],
  );
  const { w, rpc } = await connect(config);
  try {
    const existing = await existingNode(rpc, config.instance, addresses);
    if (existing !== undefined) {
      const state = await rpc(
        'getState',
        config.instance + '.controller.' + existing + '.info.connection',
      );
      const online = state?.val === true;
      notify(
        'done',
        online
          ? 'Gerät ist bereits in ioBroker online.'
          : 'Gerät ist bereits in ioBroker eingetragen. Online-Status noch offen.',
        { id, brokerId: existing, existing: true, online },
      );
      return existing;
    }
    const window = await call(
      'open_commissioning_window',
      { node_id: id, timeout: 300 },
      75000,
    );
    const payload = commissioningArgs(node, addresses, window);
    notify(
      'share',
      payload.ip
        ? 'Direkte Übergabe an ioBroker über IPv6 …'
        : 'Übergabe über die Matter-Gerätesuche …',
      { id, expires: Date.now() + 300000 },
    );
    let response = await rpc(
      'sendTo',
      config.instance,
      'controllerCommissionDevice',
      payload,
    );
    const pollingId = response?.result?.pollingId;
    if (pollingId != null)
      for (let k = 0; k < 160; k++) {
        await pause(1800);
        response = await rpc(
          'sendTo',
          config.instance,
          'controllerCommissionDeviceStatus',
          { pollingId },
        );
        if (response?.result?.status !== 'inprogress') break;
      }
    let brokerId = response?.result === true ? response.nodeId : null;
    if (brokerId == null)
      brokerId = await existingNode(rpc, config.instance, addresses);
    if (brokerId == null)
      throw Error(
        'ioBroker hat die Übernahme noch nicht bestätigt. Nach Ablauf der Freigabe erneut versuchen.',
      );
    notify('verify', 'Prüfe die Verbindung in ioBroker …', { id, brokerId });
    for (let i = 0; i < 15; i++) {
      const state = await rpc(
        'getState',
        config.instance + '.controller.' + brokerId + '.info.connection',
      );
      if (state?.val === true) {
        notify('done', 'Gerät ist in ioBroker online.', {
          id,
          brokerId,
          online: true,
        });
        return brokerId;
      }
      await pause(1500);
    }
    notify('done', 'Gerät in ioBroker angelegt. Online-Status noch offen.', {
      id,
      brokerId,
    });
    return brokerId;
  } finally {
    w.close();
  }
}
