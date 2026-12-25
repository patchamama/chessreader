/**
 * Thin wrapper over the Web Bluetooth GATT API. It knows nothing about chess —
 * it connects to a device, subscribes to a notify characteristic, and exposes
 * a `write` to a control characteristic. Adapters layer their protocol on top.
 *
 * Web Bluetooth requires a secure context (https/localhost) and a Chromium
 * browser. The `requestDevice` call must be triggered by a user gesture.
 */
export interface WebBluetoothTransportOptions {
  /** GATT primary service UUID (lowercase). */
  serviceUuid: string;
  /** Characteristic to subscribe to for inbound notifications. */
  notifyCharacteristicUuid: string;
  /** Characteristic used to send commands to the board. */
  writeCharacteristicUuid: string;
  /** Optional name prefixes used to pre-filter the device picker. */
  namePrefixes?: string[];
  /**
   * Use acknowledged GATT writes when the characteristic supports them. Needed
   * for payloads that may not fit in a single unacknowledged packet.
   */
  preferWriteWithResponse?: boolean;
}

export class WebBluetoothTransport {
  private device?: BluetoothDevice;
  private server?: BluetoothRemoteGATTServer;
  private notifyChar?: BluetoothRemoteGATTCharacteristic;
  private writeChar?: BluetoothRemoteGATTCharacteristic;

  private onData?: (data: DataView) => void;
  private onDisconnect?: () => void;
  /** Tail of the write queue: Web Bluetooth rejects overlapping GATT writes. */
  private writes: Promise<void> = Promise.resolve();

  // Stable references, so reconnecting to the same objects never double-subscribes.
  private readonly handleDisconnect = () => this.onDisconnect?.();
  private readonly handleValue = (event: Event) => {
    const { value } = event.target as BluetoothRemoteGATTCharacteristic;
    if (value) this.onData?.(value);
  };

  constructor(private readonly options: WebBluetoothTransportOptions) {}

  static isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  /**
   * Devices the user has already granted access to (Chrome only). Used to
   * reconnect after a page refresh without showing the picker again.
   */
  static async getKnownDevices(): Promise<BluetoothDevice[]> {
    if (!WebBluetoothTransport.isSupported()) return [];
    const bt = navigator.bluetooth as Bluetooth & {
      getDevices?: () => Promise<BluetoothDevice[]>;
    };
    if (typeof bt.getDevices !== 'function') return [];
    try {
      return await bt.getDevices();
    } catch {
      return [];
    }
  }

  /** Find a previously-granted device by id (for one-click reconnect). */
  static async findKnownDevice(
    deviceId: string,
  ): Promise<BluetoothDevice | undefined> {
    const devices = await WebBluetoothTransport.getKnownDevices();
    return devices.find((d) => d.id === deviceId);
  }

  /** The connected device's id (stable per origin), for persistence. */
  get deviceId(): string | undefined {
    return this.device?.id;
  }

  get deviceName(): string | undefined {
    return this.device?.name;
  }

  /** Register the inbound-data callback. Call before {@link connect}. */
  setDataHandler(handler: (data: DataView) => void): void {
    this.onData = handler;
  }

  setDisconnectHandler(handler: () => void): void {
    this.onDisconnect = handler;
  }

  /**
   * @param opts.device a previously-known device (from {@link getKnownDevices})
   *   to reconnect to without showing the picker.
   */
  async connect(opts: { device?: BluetoothDevice } = {}): Promise<void> {
    if (!WebBluetoothTransport.isSupported()) {
      throw new Error('Web Bluetooth is not available in this browser');
    }
    const { serviceUuid, notifyCharacteristicUuid, writeCharacteristicUuid, namePrefixes } =
      this.options;

    if (opts.device) {
      this.device = opts.device;
    } else {
      const filters: BluetoothLEScanFilter[] = [{ services: [serviceUuid] }];
      if (namePrefixes?.length) {
        for (const namePrefix of namePrefixes) filters.push({ namePrefix });
      }
      this.device = await navigator.bluetooth.requestDevice({
        filters,
        optionalServices: [serviceUuid],
      });
    }

    this.device.addEventListener('gattserverdisconnected', this.handleDisconnect);

    const server = await this.device.gatt!.connect();
    this.server = server;
    const service = await server.getPrimaryService(serviceUuid);
    this.notifyChar = await service.getCharacteristic(notifyCharacteristicUuid);
    this.writeChar = await service.getCharacteristic(writeCharacteristicUuid);

    this.notifyChar.addEventListener('characteristicvaluechanged', this.handleValue);
    await this.notifyChar.startNotifications();
  }

  /** Send a command buffer; overlapping calls are written one at a time, in order. */
  write(data: Uint8Array): Promise<void> {
    const result = this.writes.then(() => this.writeNow(data));
    this.writes = result.catch(() => {});
    return result;
  }

  private async writeNow(data: Uint8Array): Promise<void> {
    if (!this.writeChar) throw new Error('transport not connected');
    // Copy into a fresh ArrayBuffer-backed view: the typed lib marks generic
    // Uint8Array buffers as possibly SharedArrayBuffer, which is not a valid
    // BufferSource for GATT writes.
    const buf = new Uint8Array(data);
    // writeValueWithoutResponse keeps LED/poll commands snappy; fall back when
    // the characteristic only supports acknowledged writes.
    const { write, writeWithoutResponse } = this.writeChar.properties;
    if (this.options.preferWriteWithResponse && write) {
      await this.writeChar.writeValueWithResponse(buf);
    } else if (writeWithoutResponse) {
      await this.writeChar.writeValueWithoutResponse(buf);
    } else {
      await this.writeChar.writeValue(buf);
    }
  }

  async disconnect(): Promise<void> {
    try {
      await this.notifyChar?.stopNotifications();
    } catch {
      // Ignore — the device may already be gone.
    }
    this.server?.disconnect();
    this.device = undefined;
    this.server = undefined;
    this.notifyChar = undefined;
    this.writeChar = undefined;
  }
}
