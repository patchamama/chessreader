import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WebBluetoothTransport } from './WebBluetoothTransport.js';

const UUIDS = { serviceUuid: 's', notifyCharacteristicUuid: 'n', writeCharacteristicUuid: 'w' };

function fakeDevice(properties: { write?: boolean; writeWithoutResponse?: boolean }) {
  const log: string[] = [];
  const releases: (() => void)[] = [];
  let busy = false;
  const op = (kind: string) => (bytes: Uint8Array) => {
    if (busy) return Promise.reject(new Error('GATT operation already in progress.'));
    busy = true;
    log.push(`${kind}:${bytes[0]}`);
    return new Promise<void>((resolve) => releases.push(() => { busy = false; resolve(); }));
  };
  const characteristic = Object.assign(new EventTarget(), {
    properties, value: undefined as DataView | undefined,
    startNotifications: async () => {}, stopNotifications: async () => {},
    writeValueWithResponse: op('response'), writeValueWithoutResponse: op('command'), writeValue: op('legacy'),
  });
  const device = Object.assign(new EventTarget(), { id: 'd', name: 'ChessUp', gatt: {} as unknown });
  device.gatt = {
    connect: async () => device.gatt, disconnect: () => {},
    getPrimaryService: async () => ({ getCharacteristic: async () => characteristic }),
  };
  return { device: device as unknown as BluetoothDevice, characteristic, log, releases };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
beforeEach(() => vi.stubGlobal('navigator', { bluetooth: {} }));
afterEach(() => vi.unstubAllGlobals());

it('runs overlapping writes one at a time, in order, and continues after a failure', async () => {
  const fake = fakeDevice({ writeWithoutResponse: true });
  const transport = new WebBluetoothTransport(UUIDS);
  await transport.connect({ device: fake.device });
  const all = [1, 2].map((b) => transport.write(Uint8Array.of(b)));
  await settle();
  expect(fake.log).toEqual(['command:1']);
  fake.characteristic.writeValueWithoutResponse = () => Promise.reject(new Error('boom'));
  fake.releases.shift()!();
  await expect(all[1]).rejects.toThrow('boom');
  await all[0];
  fake.characteristic.writeValueWithoutResponse = async (b: Uint8Array) => { fake.log.push(`command:${b[0]}`); };
  await transport.write(Uint8Array.of(3));
  expect(fake.log).toEqual(['command:1', 'command:3']);
});

it('uses acknowledged writes when requested and supported', async () => {
  for (const [properties, expected] of [
    [{ write: true, writeWithoutResponse: true }, 'response:7'],
    [{ writeWithoutResponse: true }, 'command:7'],
  ] as const) {
    const fake = fakeDevice(properties);
    const transport = new WebBluetoothTransport({ ...UUIDS, preferWriteWithResponse: true });
    await transport.connect({ device: fake.device });
    const write = transport.write(Uint8Array.of(7));
    await settle();
    fake.releases.shift()!();
    await write;
    expect(fake.log).toEqual([expected]);
  }
});

it('delivers each notification once after reconnecting the same device', async () => {
  const fake = fakeDevice({ write: true });
  const transport = new WebBluetoothTransport(UUIDS);
  const seen: number[] = [];
  transport.setDataHandler((d) => seen.push(d.getUint8(0)));
  await transport.connect({ device: fake.device });
  await transport.disconnect();
  await transport.connect({ device: fake.device });
  fake.characteristic.value = new DataView(Uint8Array.of(9).buffer);
  fake.characteristic.dispatchEvent(new Event('characteristicvaluechanged'));
  expect(seen).toEqual([9]);
});

it('drops writes still queued when the board disconnects', async () => {
  const fake = fakeDevice({ write: true, writeWithoutResponse: true });
  const transport = new WebBluetoothTransport(UUIDS);
  await transport.connect({ device: fake.device });
  const first = transport.write(Uint8Array.of(1));
  const second = transport.write(Uint8Array.of(2)).catch((e: Error) => e.message);
  await transport.disconnect();
  fake.releases.shift()!();
  await first;
  expect(await second).toBe('transport not connected');
  expect(fake.log).toEqual(['command:1']);
});
