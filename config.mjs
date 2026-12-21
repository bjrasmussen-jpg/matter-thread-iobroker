import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';

function localURL(raw, name) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw Error(
      name + ' in config.json prüfen. Vollständige URL mit Port angeben.',
    );
  }
  const h = url.hostname;
  const ip =
    isIP(h) === 4 &&
    /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|127\.)/.test(h);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    !(
      ip ||
      h === 'localhost' ||
      h.endsWith('.local') ||
      h.endsWith('.home.arpa')
    )
  )
    throw Error(
      name +
        ' muss eine lokale HTTP(S)-Adresse ohne Pfad oder Anmeldedaten sein.',
    );
  return url.origin;
}
export function configOf(obj) {
  if (!/^matter\.\d+$/.test(obj?.instance))
    throw Error('Instanz in config.json prüfen, z. B. matter.0.');
  return {
    otbr: localURL(obj.otbr, 'OTBR'),
    admin: localURL(obj.admin, 'Admin').replace(/^http/, 'ws'),
    instance: obj.instance,
  };
}
export async function readConfig() {
  let obj;
  try {
    obj = JSON.parse(
      (
        await readFile(new URL('./config.json', import.meta.url), 'utf8')
      ).replace(/^\uFEFF/, ''),
    );
  } catch {
    throw Error(
      'config.example.json als config.json speichern und die Adressen eintragen. JSON-Format prüfen.',
    );
  }
  return configOf(obj);
}
export function parseCode(raw) {
  const text = raw.trim();
  const code = text.startsWith('MT:') ? text : text.replace(/[- ]/g, '');
  if (!/^(?:\d{11}|\d{21}|MT:[0-9A-Z .%*+\-\/:$]+)$/.test(code))
    throw Error('Codeformat prüfen');
  return code;
}
export function safe(s) {
  return String(s).replace(
    /MT:[^\r\n]+|[0-9a-f]{12,}|\d{4}[- ]\d{3}[- ]\d{4}|\d{7,}/gi,
    '***',
  );
}
