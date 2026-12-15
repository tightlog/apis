const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const NOT_BASE64 = -1;

const SEXTET_BY_CHAR_CODE = new Int8Array(256).fill(NOT_BASE64);
for (let index = 0; index < ALPHABET.length; index += 1) {
  SEXTET_BY_CHAR_CODE[ALPHABET.charCodeAt(index)] = index;
}

SEXTET_BY_CHAR_CODE['-'.charCodeAt(0)] = 62;
SEXTET_BY_CHAR_CODE['_'.charCodeAt(0)] = 63;

const PAD = '='.charCodeAt(0);

// Matches Node Buffer.from(s, 'base64') on ASCII input: skips chars outside both alphabets and stops at the first '='. Node 22 patch releases disagree on non-ASCII input, so it is skipped.
export function bufferBase64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const bytes: number[] = [];
  let group = 0;
  let sextetsInGroup = 0;

  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === PAD) {
      break;
    }

    const sextet =
      code < 0x80 ? (SEXTET_BY_CHAR_CODE[code] ?? NOT_BASE64) : NOT_BASE64;
    if (sextet === NOT_BASE64) {
      continue;
    }

    group = (group << 6) | sextet;
    sextetsInGroup += 1;
    if (sextetsInGroup === 4) {
      bytes.push((group >> 16) & 0xff, (group >> 8) & 0xff, group & 0xff);
      group = 0;
      sextetsInGroup = 0;
    }
  }

  if (sextetsInGroup === 2) {
    bytes.push((group >> 4) & 0xff);
  } else if (sextetsInGroup === 3) {
    bytes.push((group >> 10) & 0xff, (group >> 2) & 0xff);
  }

  return new Uint8Array(bytes);
}
