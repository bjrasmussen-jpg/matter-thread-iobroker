import { createServer } from 'node:http';
import { fork, spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { configOf, parseCode } from './config.mjs';
import { datasetFor, ioConnect } from './handoff.mjs';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const host = '127.0.0.1:15581',
  origin = 'http://' + host;
const token = randomBytes(32).toString('hex');
const assets = new Map([
  [
    '/',
    ['text/html', readFileSync('gui.html', 'utf8').replace('__TOKEN__', token)],
  ],
  ['/ui.css', ['text/css', readFileSync('ui.css')]],
  ['/ui.js', ['text/javascript', readFileSync('ui.js')]],
]);
function loadFile(file, def) {
  if (!existsSync(file)) return def;
  return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}
function save(file, obj) {
  writeFileSync(file + '.tmp', JSON.stringify(obj, null, 2) + '\n', {
    mode: 0o600,
  });
  renameSync(file + '.tmp', file);
}
function inputConfig(o) {
  function asURL(input, port) {
    const text = String(input ?? '').trim();
    if (!text) return '';
    if (/^https?:\/\//i.test(text)) return text;
    return 'http://' + text + (/:\d+$/.test(text) ? '' : ':' + port);
  }
  const cfg = configOf({
    otbr: asURL(o.otbr, 8080),
    admin: asURL(o.admin, 8081),
    instance: o.instance || 'matter.0',
  });
  return { ...cfg, admin: cfg.admin.replace(/^ws/, 'http') };
}
let config = null,
  startupError = '';
try {
  if (existsSync('config.json'))
    config = inputConfig(loadFile('config.json', {}));
} catch {
  startupError = 'Lokale Einstellungen prüfen und neu speichern.';
}
const stateFile = 'gui-state.json';
let data = loadFile(stateFile, { pending: null, history: [] });
let last = Date.now(),
  worker = null,
  saving = false;
let job = { stage: 'idle', message: startupError },
  checks = { otbr: null, admin: null };
async function probe(cfg) {
  const value = configOf(cfg);
  const [a, b] = await Promise.allSettled([
    datasetFor(value),
    ioConnect(value).then(({ w }) => w.close()),
  ]);
  return { otbr: a.status === 'fulfilled', admin: b.status === 'fulfilled' };
}
async function refresh() {
  if (!config) return;
  const active = config;
  const result = await probe(active);
  if (config === active) checks = result;
}
function update(event) {
  job = { ...job, ...event };
  if (job.stage === 'share' && Number.isSafeInteger(job.id)) {
    data.pending = { id: job.id, model: job.model, expires: job.expires ?? 0 };
    save(stateFile, data);
  }
  if (job.stage === 'done') {
    data.history = [
      {
        id: job.id,
        model: job.model,
        brokerId: job.brokerId,
        online: job.online === true,
        at: Date.now(),
        instance: config.instance,
      },
      ...data.history.filter((x) => x.id !== job.id),
    ].slice(0, 20);
    data.pending = null;
    save(stateFile, data);
  }
}
function begin(code, id) {
  job = {
    stage: 'start',
    message: 'Verbindung wird vorbereitet …',
    id,
    model: id ? data.pending?.model : undefined,
  };
  const p = fork('./Anlernen.mjs', id ? ['--share', String(id)] : [], {
    execArgv: [],
    stdio: ['pipe', 'ignore', 'ignore', 'ipc'],
    windowsHide: true,
  });
  worker = p;
  p.stdin.on('error', () => {});
  p.stdin.end(code ? code + '\n' : '');
  p.on('message', (e) => {
    try {
      update(e);
    } catch {
      job.message =
        'Status konnte nicht lokal gespeichert werden. Bitte Schreibrechte prüfen.';
    }
  });
  p.on('error', () => {
    job.stage = 'error';
    job.message = 'Windows konnte die Kopplung nicht starten.';
  });
  p.on('close', () => {
    worker = null;
    last = Date.now();
    if (!['done', 'error'].includes(job.stage))
      job = {
        ...job,
        stage: 'error',
        message: 'Kopplung unterbrochen. Bitte Gerätestatus prüfen.',
      };
  });
}
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
  );
  res.setHeader('Referrer-Policy', 'no-referrer');
  const reply = (status, obj) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
    });
    res.end(JSON.stringify(obj));
  };
  const fail = (msg, status = 400) => reply(status, { error: msg });
  if (
    req.headers.host !== host ||
    req.headers['sec-fetch-site'] === 'cross-site'
  )
    return fail('Gesperrt', 403);
  if (req.method === 'GET' && assets.has(req.url)) {
    const [mime, body] = assets.get(req.url);
    res.writeHead(200, { 'Content-Type': mime + '; charset=utf-8' });
    return res.end(body);
  }
  if (req.headers['x-matter-session'] !== token)
    return fail('Bitte Fenster neu laden.', 403);
  if (req.method === 'GET' && req.url === '/status') {
    last = Date.now();
    return reply(200, {
      config,
      checks,
      job,
      busy: !!worker || saving,
      ...data,
    });
  }
  if (
    req.method !== 'POST' ||
    req.headers.origin !== origin ||
    req.headers['content-type'] !== 'application/json'
  )
    return fail('Ungültige Anfrage.', 403);
  if (worker || saving) return fail('Vorgang läuft bereits.', 409);
  saving = true;
  try {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 2048) return fail('Eingabe zu lang.');
    }
    const o = JSON.parse(body);
    if (req.url === '/config') {
      let next;
      try {
        next = inputConfig(o);
      } catch (e) {
        return fail(e.message);
      }
      const test = await probe(next);
      if (!test.otbr || !test.admin)
        return fail(
          !test.otbr
            ? 'Thread-API nicht erreichbar. Adresse und REST-Port prüfen.'
            : 'ioBroker-Controller nicht erreichbar. Admin-Port und Instanz prüfen.',
        );
      save('config.json', next);
      config = next;
      checks = test;
      job = { stage: 'idle', message: '' };
    } else if (req.url === '/check') {
      await refresh();
    } else if (req.url === '/pair' || req.url === '/resume') {
      if (!config) return fail('Bitte zuerst die Adressen speichern.');
      if (req.url === '/resume') {
        if (!data.pending) return fail('Keine offene Übergabe.');
        if (data.pending.expires > Date.now())
          return fail('Das letzte Freigabefenster ist noch offen.');
        begin(null, data.pending.id);
      } else {
        if (data.pending) return fail('Zuerst die offene Übergabe fortsetzen.');
        let code;
        try {
          code = parseCode(String(o.code ?? ''));
        } catch {
          return fail(
            'Bitte einen Matter-Code mit 11 oder 21 Ziffern oder einen MT:-Text eingeben.',
          );
        }
        begin(code);
      }
    } else if (req.url === '/defer') {
      if (data.pending) {
        data.deferred = [
          data.pending,
          ...(data.deferred || []).filter((x) => x.id !== data.pending.id),
        ];
        data.pending = null;
        save(stateFile, data);
      }
      job = { stage: 'idle', message: '' };
    } else if (req.url === '/select') {
      const entry = data.deferred?.find((x) => x.id === o.id);
      if (!entry || data.pending) return fail('Keine passende Übergabe.');
      data.pending = entry;
      data.deferred = data.deferred.filter((x) => x.id !== entry.id);
      save(stateFile, data);
      job = { stage: 'idle', message: '' };
    } else return fail('Unbekannter Befehl.', 404);
    reply(200, { ok: true });
  } catch {
    fail('Bitte Eingabe und Schreibrechte im Programmordner prüfen.', 400);
  } finally {
    saving = false;
  }
});
function openWindow() {
  const edge = [
    process.env['ProgramFiles(x86)'],
    process.env.ProgramFiles,
    process.env.LOCALAPPDATA,
  ]
    .map((p) => p + '/Microsoft/Edge/Application/msedge.exe')
    .find(existsSync);
  const browser = spawn(
    edge || 'rundll32.exe',
    edge
      ? ['--app=' + origin, '--window-size=980,820']
      : ['url.dll,FileProtocolHandler', origin],
    { detached: true, stdio: 'ignore', windowsHide: false },
  );
  browser.unref();
}
const launch = process.argv.includes('--open');
server.on('error', async (e) => {
  if (launch && e.code === 'EADDRINUSE') {
    try {
      const r = await fetch(origin, { redirect: 'error' });
      if ((await r.text()).includes('name="matter-session"')) {
        openWindow();
        return;
      }
    } catch {}
  }
  console.error('Port 15581 ist belegt.');
  process.exitCode = 1;
});
server.listen(15581, '127.0.0.1', () => {
  console.log(origin);
  if (launch) openWindow();
  refresh().catch(() => {});
  setInterval(() => {
    if (!worker && !saving && Date.now() - last > 120000)
      server.close(() => process.exit());
  }, 15000).unref();
});
