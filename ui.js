'use strict';
const el = (id) => document.getElementById(id);
const token = document.querySelector('meta[name="matter-session"]').content;
let current = null,
  lock = false,
  started = false,
  historyKey = '',
  deferKey = '',
  checking = false;
function message(text, kind = '') {
  const box = el('message');
  box.className = kind;
  box.hidden = !text;
  if (box.textContent !== text) box.textContent = text;
}
async function request(path, data) {
  const method = data ? 'POST' : 'GET';
  const response = await fetch(path, {
    method,
    headers: { 'X-Matter-Session': token, 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
  });
  const obj = await response.json();
  if (!response.ok) throw Error(obj.error || 'Bitte erneut versuchen.');
  return obj;
}
function status(id, v, name) {
  el(id).className = v === true ? 'up' : v === false ? 'down' : '';
  el(id).textContent =
    name + (v === false ? ' offline' : v == null ? ' …' : '');
  el(id).title =
    v === true
      ? 'Erreichbar'
      : v === false
        ? 'Nicht erreichbar'
        : 'Noch nicht geprüft';
}
function settings() {
  const cfg = current?.config || {};
  el('otbr').value = cfg.otbr || '';
  el('admin').value = cfg.admin || '';
  el('instance').value = cfg.instance || 'matter.0';
  el('setupError').textContent = '';
  el('dialog').showModal();
}
function render(s) {
  const finished = current?.busy && !s.busy && s.job.stage === 'done';
  current = s;
  const { job, busy, pending, history, checks, config } = s;
  const active = busy || lock;
  status('otbrStatus', checks.otbr, 'Thread-Router');
  status('ioStatus', checks.admin, 'ioBroker');
  for (const id of ['go', 'save', 'check', 'settings', 'later', 'code'])
    el(id).disabled = active;
  el('go').disabled = active || !config;
  const countdown = Math.max(
    0,
    Math.ceil(((pending?.expires || 0) - Date.now()) / 1000),
  );
  el('title').textContent = busy
    ? 'Gerät wird gekoppelt'
    : pending
      ? 'Übergabe fortsetzen'
      : job.stage === 'done'
        ? 'Nächstes Gerät anlernen'
        : 'Gerät anlernen';
  el('pair').hidden = !!pending || busy;
  el('resumeBox').hidden = !pending || busy;
  el('resume').disabled = active || countdown > 0;
  el('resume').textContent = countdown
    ? 'Erneut in ' +
      Math.floor(countdown / 60) +
      ':' +
      String(countdown % 60).padStart(2, '0')
    : 'An ioBroker übergeben';
  el('intro').textContent = busy
    ? 'Lass das Gerät in der Nähe des PCs und des Thread-Routers. Das Koppeln kann einige Minuten dauern.'
    : pending
      ? 'Windows kennt ' +
        (pending.model || 'das Gerät') +
        ' (Node ' +
        pending.id +
        '). Du brauchst den Matter-Code nicht erneut einzugeben.'
      : 'Aktiviere den Kopplungsmodus am Gerät und lege es in die Nähe von PC und Thread-Router.';
  el('tracking').hidden = !busy;
  const index = ['start', 'ble', 'thread', 'share', 'verify', 'done'].indexOf(
    job.stage,
  );
  document
    .querySelectorAll('li')
    .forEach(
      (li, i) =>
        (li.className = i < index ? 'complete' : i === index ? 'current' : ''),
    );
  if (!lock && !el('message').dataset.manual)
    message(
      (job.message || '') +
        (job.brokerId != null
          ? '  ' + config.instance + '.controller.' + job.brokerId
          : ''),
      job.stage,
    );
  if (historyKey !== JSON.stringify(history)) {
    historyKey = JSON.stringify(history);
    el('count').textContent = history.length ? 'Letzte ' + history.length : '';
    if (history.length)
      el('recent').replaceChildren(
        ...history.map((x) => {
          const row = document.createElement('div'),
            detail = document.createElement('div'),
            name = document.createElement('b'),
            date = document.createElement('span'),
            path = document.createElement('code');
          row.className = 'item';
          name.textContent = x.model || 'Matter-Gerät';
          date.textContent =
            new Date(x.at).toLocaleString('de-DE', {
              dateStyle: 'short',
              timeStyle: 'short',
            }) +
            ' · Windows-Node ' +
            x.id;
          path.textContent = x.instance + '.controller.' + x.brokerId;
          detail.append(name, date);
          row.append(detail, path);
          return row;
        }),
      );
  }
  if (deferKey !== JSON.stringify([s.deferred, !!pending, active])) {
    deferKey = JSON.stringify([s.deferred, !!pending, active]);
    el('deferred').replaceChildren();
    if (!pending && !active)
      for (const d of s.deferred || []) {
        const btn = document.createElement('button');
        btn.textContent =
          'Fortsetzen · ' + (d.model || 'Windows') + ' #' + d.id;
        btn.onclick = () => action('/select', { id: d.id });
        el('deferred').append(btn);
      }
  }
  if (finished && !pending && !lock) el('code').focus();
  if (!started) {
    started = true;
    if (!config) settings();
    else if (!busy && !pending) el('code').focus();
  }
}
async function refresh() {
  if (checking || lock) return;
  checking = true;
  try {
    const s = await request('/status');
    if (!lock) render(s);
  } catch {
    message(
      'Lokale Verbindung unterbrochen. Bitte Anlernen.cmd erneut starten und das Fenster neu laden.',
      'error',
    );
    el('go').disabled = true;
  } finally {
    checking = false;
  }
}
async function action(path, data = {}) {
  if (lock || current?.busy) return;
  lock = true;
  delete el('message').dataset.manual;
  el('setupError').textContent = '';
  render(current);
  try {
    await request(path, data);
    if (path === '/config') el('dialog').close();
    if (path === '/pair') {
      el('code').value = '';
      el('clear').hidden = true;
    }
  } catch (e) {
    if (path === '/config') el('setupError').textContent = e.message;
    else {
      el('message').dataset.manual = '1';
      message(e.message, 'error');
    }
  } finally {
    lock = false;
    await refresh();
  }
}
el('pair').onsubmit = (e) => {
  e.preventDefault();
  action('/pair', { code: el('code').value });
};
el('setup').onsubmit = (e) => {
  e.preventDefault();
  action('/config', {
    otbr: el('otbr').value,
    admin: el('admin').value,
    instance: el('instance').value.trim(),
  });
};
el('code').oninput = () => {
  el('clear').hidden = !el('code').value;
  delete el('message').dataset.manual;
  if (!current.busy) message('');
};
el('clear').onclick = () => {
  el('code').value = '';
  el('clear').hidden = true;
  el('code').focus();
};
el('settings').onclick = settings;
el('cancel').onclick = () => el('dialog').close();
el('later').onclick = () => action('/defer');
el('resume').onclick = () => action('/resume');
el('check').onclick = () => action('/check');
refresh();
setInterval(refresh, 1400);
