import test from 'node:test';
import assert from 'node:assert/strict';
import { threadIPs, commissioningArgs, share } from './handoff.mjs';
const a = 'fd00:ab::5';
const node = {
  node_id: 9,
  available: true,
  attributes: { '0/40/2': 4476, '0/40/4': 12288, '0/40/3': 'Test' },
};
const window = { setup_pin_code: 123, setup_manual_code: 'sample' };
test('Nur routbare IPv6-Adressen des Geräts verwenden', () => {
  assert.deepEqual(
    threadIPs([
      '::1',
      'fe80::1',
      'ff02::1',
      'localhost',
      'fd00:00ab::5',
      a,
      '::',
    ]),
    [a],
  );
  assert.deepEqual(commissioningArgs(node, [a], window), {
    passcode: 123,
    vendorId: 4476,
    productId: 12288,
    ip: a,
    port: 5540,
    pollResponse: true,
  });
  assert.equal(commissioningArgs(node, [], window).manualCode, 'sample');
});
function fake({ existing = false, wait = false } = {}) {
  let sends = 0;
  let opened = 0;
  const events = [];
  const call = async (command, args) => {
    assert.equal(args.node_id, 9);
    if (command === 'get_node') return node;
    if (command === 'get_node_ip_addresses') return [a];
    if (command === 'open_commissioning_window') {
      opened++;
      return window;
    }
    throw Error(command);
  };
  const rpc = async (method, ...args) => {
    if (method === 'getObjectView')
      return {
        rows: existing
          ? [{ id: 'matter.1.controller.7.info.connectedAddress' }]
          : [],
      };
    if (method === 'getState')
      return {
        val: args[0].endsWith('connectedAddress') ? '[' + a + ']:5540' : true,
      };
    if (method === 'sendTo') {
      assert.equal(args[0], 'matter.1');
      if (args[1] === 'controllerCommissionDevice') {
        sends++;
        assert.equal(args[2].ip, a);
        return { result: { pollingId: 5 } };
      }
      return wait
        ? { result: { status: 'inprogress' } }
        : { result: true, nodeId: '7' };
    }
  };
  const run = () =>
    share({
      id: 9,
      call,
      config: { instance: 'matter.1' },
      notify: (...e) => events.push(e),
      connect: async () => ({ w: { close() {} }, rpc }),
      pause: async () => {},
    });
  return { run, events, stats: () => [sends, opened] };
}
test('Andere Sensoren gleichen Typs einzeln übergeben und bestätigen', async () => {
  const x = fake();
  assert.equal(await x.run(), '7');
  assert.deepEqual(x.stats(), [1, 1]);
  assert.equal(x.events.at(-1)[2].online, true);
});
test('Bestehende Verbindung nicht erneut anlernen', async () => {
  const x = fake({ existing: true });
  assert.equal(await x.run(), '7');
  assert.deepEqual(x.stats(), [0, 0]);
  assert.equal(x.events.at(-1)[2].online, true);
});
test('Zeitüberschreitung führt nicht zu einer doppelten Anfrage', async () => {
  const x = fake({ wait: true });
  await assert.rejects(x.run(), /bestätigt/);
  assert.deepEqual(x.stats(), [1, 1]);
});
