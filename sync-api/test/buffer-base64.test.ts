import { describe, expect, test } from 'vitest';
import { isEscrowSecret } from '../src/escrow/cipher';
import { bufferBase64ToBytes } from '../src/escrow/buffer-base64';

const KEY = Buffer.from(
  Array.from({ length: 32 }, (_, index) => (index * 37 + 251) % 256),
);
const CLEAN = KEY.toString('base64');
const URL_SAFE = KEY.toString('base64url');

const INPUTS: Record<string, string> = {
  clean: CLEAN,
  newlineWrapped: `${CLEAN.slice(0, 20)}\n${CLEAN.slice(20)}\n`,
  crlfWrapped: `${CLEAN.slice(0, 20)}\r\n${CLEAN.slice(20)}`,
  trailingSpace: `${CLEAN} `,
  leadingTab: `\t${CLEAN}`,
  urlSafe: URL_SAFE,
  unpadded: CLEAN.replaceAll('=', ''),
  strayBang: `${CLEAN.slice(0, 10)}!${CLEAN.slice(10)}`,
  quoted: `"${CLEAN}"`,
  padInMiddle: 'QUJD=REVG',
  doublePad: 'YQ==YQ==',
  oneChar: 'Y',
  threeChars: 'YWJ',
  empty: '',
};

describe('bufferBase64ToBytes', () => {
  test.each(Object.entries(INPUTS))(
    '%s decodes to the bytes Buffer.from gives',
    (_name, input) => {
      expect(bufferBase64ToBytes(input)).toEqual(
        new Uint8Array(Buffer.from(input, 'base64')),
      );
    },
  );

  test('non-ASCII chars are skipped', () => {
    expect({
      accented: bufferBase64ToBytes('YWéJj'),
      wide: bufferBase64ToBytes('ŁŁŁŁ'),
    }).toEqual({
      accented: new Uint8Array(Buffer.from('YWJj', 'base64')),
      wide: new Uint8Array(),
    });
  });

  test('random strings over the base64 and junk alphabets match Buffer.from', () => {
    const chars =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/-_= \n\t!.~';
    let seed = 7;
    for (let run = 0; run < 2000; run += 1) {
      let input = '';
      const length = run % 60;
      for (let index = 0; index < length; index += 1) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        input += chars[seed % chars.length];
      }

      expect(bufferBase64ToBytes(input)).toEqual(
        new Uint8Array(Buffer.from(input, 'base64')),
      );
    }
  });

  test('a 32-byte key with whitespace, url-safe chars or no padding is an escrow secret', () => {
    for (const name of [
      'clean',
      'newlineWrapped',
      'trailingSpace',
      'urlSafe',
      'unpadded',
      'strayBang',
    ]) {
      expect(isEscrowSecret(INPUTS[name] ?? '')).toBe(true);
    }
  });
});
