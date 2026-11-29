import { HttpError, keys, requireValue } from './validation.mjs';

const snoopEpoch = 0x00dcddb30f2f8000n;
// Match whole JSON strings before inspecting keys; never rewrite digits inside a value string.
const numericMemberOrString = /"(?:\\.|[^"\\])*"\s*:\s*-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|"(?:\\.|[^"\\])*"/g;
const numericMember = /^("(?:\\.|[^"\\])*")(\s*:\s*)(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/;

/** Only the evidenced filtered-array schema, not an arbitrary HCI/btsnoop decoder. */
export function filteredUART(bytes) {
  let frames;
  try {
    const precise = bytes.toString('utf8').replace(numericMemberOrString, token => {
      const member = numericMember.exec(token);
      return member && JSON.parse(member[1]) === 'snoop_timestamp'
        ? member[1] + member[2] + JSON.stringify(member[3]) : token;
    });
    frames = JSON.parse(precise);
  } catch { throw new HttpError(400, 'Invalid filtered UART log'); }
  requireValue(Array.isArray(frames) && frames.length > 0 && frames.length <= 10000, 'Invalid filtered UART log');
  let previousRecord = -1;
  return frames.map(frame => {
    keys(frame, ['handle', 'epoch', 'direction', 'snoop_timestamp', 'record_index', 'after_prior_file', 'ATT_opcode', 'attribute_handle', 'value']);
    requireValue(Number.isSafeInteger(frame.handle) && frame.handle >= 0 && frame.handle <= 4095 &&
      Number.isSafeInteger(frame.epoch) && frame.epoch > 0 &&
      Number.isSafeInteger(frame.record_index) && frame.record_index > previousRecord &&
      typeof frame.after_prior_file === 'boolean' &&
      Number.isSafeInteger(frame.attribute_handle) && frame.attribute_handle > 0 && frame.attribute_handle <= 65535 &&
      ((frame.direction === 'host_to_board' && [18, 82].includes(frame.ATT_opcode)) ||
        (frame.direction === 'board_to_host' && frame.ATT_opcode === 27)) &&
      typeof frame.value === 'string' && /^(?:[0-9a-f]{2}){1,512}$/i.test(frame.value), 'Invalid filtered UART frame');
    requireValue(typeof frame.snoop_timestamp === 'string' && /^\d{1,20}$/.test(frame.snoop_timestamp), 'Invalid filtered UART timestamp');
    const raw = BigInt(frame.snoop_timestamp);
    const unixMicroseconds = raw - snoopEpoch;
    requireValue(raw <= 0xffffffffffffffffn && unixMicroseconds >= 0n && unixMicroseconds <= 253402300799999999n, 'Invalid filtered UART timestamp');
    previousRecord = frame.record_index;
    return {
      frame,
      // Format epoch conversion only; the observed Samsung/OEM offset is NOT corrected.
      occurredAt: new Date(Number(unixMicroseconds / 1000n)).toISOString(),
      direction: frame.direction === 'host_to_board' ? 'sent' : 'received',
      bytes: [...Buffer.from(frame.value, 'hex')],
      unixMicroseconds: String(unixMicroseconds),
      clockCorrectionApplied: false,
      meaning: 'Owner-imported filtered UART value; unverified HCI clock, not firmware acceptance or a raw HCI decoder',
    };
  });
}
