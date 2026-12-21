import test from 'node:test';
import assert from 'node:assert/strict';
import { configOf, parseCode, safe } from './config.mjs';
const normal = {
  otbr: 'http://mr.local:8080/',
  admin: 'http://server.local:8081',
  instance: 'matter.1',
};
test('Adressen normalisieren und Port erhalten', () => {
  assert.deepEqual(configOf(normal), {
    otbr: 'http://mr.local:8080',
    admin: 'ws://server.local:8081',
    instance: 'matter.1',
  });
  assert.equal(
    configOf({ ...normal, admin: 'https://localhost:9000' }).admin,
    'wss://localhost:9000',
  );
});
test('Externe Ziele, Anmeldedaten und ungültige Instanzen abweisen', () => {
  for (const admin of [
    'http://example.org',
    'https://user@example.local',
    'ftp://pc.local',
    'https://pc.local/?secret',
    'http://pc.local/admin',
  ])
    assert.throws(() => configOf({ ...normal, admin }));
  assert.throws(() => configOf({ ...normal, instance: 'javascript.0' }));
});
const dummy = ['0000', '000', '0000'].join('-');
test('Manuelle Codes und QR-Text', () => {
  assert.equal(parseCode(dummy), '0'.repeat(11));
  assert.equal(parseCode('MT:ABC%12'), 'MT:ABC%12');
  assert.throws(() => parseCode('1234'));
});
test('Sensible Werte aus Fehlermeldungen entfernen', () => {
  assert.equal(
    safe('Test ' + dummy + ' ' + 'ab'.repeat(64) + ' MT:ABC%12'),
    'Test *** *** ***',
  );
});
