import { beforeAll, describe, expect, test } from 'vitest';
import { sha256HexOfText } from '@tightlog/common/encoding';
import {
  decryptKeyEscrow,
  encryptKeyEscrow,
  EscrowMismatchError,
  EscrowSecretError,
  isEscrowSecret,
} from '../src/escrow/cipher';
import type { EscrowBinding } from '../src/escrow/cipher';

const SECRET = Buffer.from('a'.repeat(32)).toString('base64');
const OTHER_SECRET = Buffer.from('b'.repeat(32)).toString('base64');
const SHORT_SECRET = Buffer.from('a'.repeat(16)).toString('base64');
const SYNC_KEY = `logbook-key-${'c'.repeat(64)}`;
const FIXED_ESCROW =
  'v2.0TgNLEhZcM1oGKuL.S1eRQBftWw/mcrL2inFjUkCFHGP8QXGM2MX3Nf9Z4sVpatuQXk3DJNIuJUDRb5WvNHPWfJreDCnlAkZyNQcXJPUPjhFiyEGR14wBopvJE86inalPlf2Wk+CWS3M=';
const OTHER_KEY = `logbook-key-${'d'.repeat(64)}`;

let binding: EscrowBinding;
let otherBinding: EscrowBinding;

beforeAll(async () => {
  binding = { userId: 'user-1', keyHash: await sha256HexOfText(SYNC_KEY) };
  otherBinding = {
    userId: 'user-2',
    keyHash: await sha256HexOfText(OTHER_KEY),
  };
});

async function legacyEscrow(secret: string, syncKey: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    Buffer.from(secret, 'base64'),
    'AES-GCM',
    false,
    ['encrypt'],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(syncKey),
  );
  return `${Buffer.from(iv).toString('base64')}.${Buffer.from(ciphertext).toString('base64')}`;
}

describe('key escrow encryption', () => {
  test('round-trips the sync key under the same secret and binding', async () => {
    const escrowed = await encryptKeyEscrow(SECRET, SYNC_KEY, binding);
    expect(await decryptKeyEscrow(SECRET, escrowed, binding)).toBe(SYNC_KEY);
  });

  test('two encryptions of the same key produce different ciphertext', async () => {
    const first = await encryptKeyEscrow(SECRET, SYNC_KEY, binding);
    const second = await encryptKeyEscrow(SECRET, SYNC_KEY, binding);
    expect(first).not.toBe(second);
  });

  test('fails to decrypt under the wrong secret', async () => {
    const escrowed = await encryptKeyEscrow(SECRET, SYNC_KEY, binding);
    await expect(
      decryptKeyEscrow(OTHER_SECRET, escrowed, binding),
    ).rejects.toThrow();
  });

  test('rejects a malformed stored value', async () => {
    await expect(
      decryptKeyEscrow(SECRET, 'not-a-valid-value', binding),
    ).rejects.toThrow('malformed key escrow value');
  });

  test('refuses a ciphertext moved to another user row', async () => {
    const escrowed = await encryptKeyEscrow(SECRET, SYNC_KEY, binding);
    await expect(
      decryptKeyEscrow(SECRET, escrowed, { ...binding, userId: 'user-2' }),
    ).rejects.toThrow();
  });

  test('refuses a ciphertext left behind after the row was rekeyed', async () => {
    const escrowed = await encryptKeyEscrow(SECRET, SYNC_KEY, binding);
    await expect(
      decryptKeyEscrow(SECRET, escrowed, {
        ...binding,
        keyHash: otherBinding.keyHash,
      }),
    ).rejects.toThrow();
  });

  test('opens a ciphertext that the Buffer-based cipher wrote', async () => {
    expect(
      await decryptKeyEscrow(SECRET, FIXED_ESCROW, {
        userId: 'user-1',
        keyHash:
          'be600e5ef12e0d43f8575c303479d304ed94035535baa1bc967c6c3f05d13eeb',
      }),
    ).toBe(SYNC_KEY);
  });

  test('still opens an unbound ciphertext when the key matches the row hash', async () => {
    const escrowed = await legacyEscrow(SECRET, SYNC_KEY);
    expect(await decryptKeyEscrow(SECRET, escrowed, binding)).toBe(SYNC_KEY);
  });

  test('refuses an unbound ciphertext whose key does not match the row hash', async () => {
    const escrowed = await legacyEscrow(SECRET, OTHER_KEY);
    await expect(
      decryptKeyEscrow(SECRET, escrowed, binding),
    ).rejects.toBeInstanceOf(EscrowMismatchError);
  });
});

describe('escrow secret', () => {
  test('accepts only a base64-encoded 32-byte key', () => {
    expect(isEscrowSecret(SECRET)).toBe(true);

    expect(isEscrowSecret(SHORT_SECRET)).toBe(false);

    expect(isEscrowSecret('not base64 at all')).toBe(false);
  });

  test('accepts the secret without padding, with spaces or in the URL-safe alphabet', () => {
    expect(isEscrowSecret(SECRET.replaceAll('=', ''))).toBe(true);

    expect(isEscrowSecret(` ${SECRET}`)).toBe(true);

    expect(
      isEscrowSecret(
        Buffer.from('\xFB'.repeat(32), 'latin1').toString('base64url'),
      ),
    ).toBe(true);
  });

  test('a malformed secret fails encryption with the secret error', async () => {
    await expect(
      encryptKeyEscrow('not base64!!', SYNC_KEY, binding),
    ).rejects.toBeInstanceOf(EscrowSecretError);
  });

  test('encryption refuses a secret of the wrong length', async () => {
    await expect(
      encryptKeyEscrow(SHORT_SECRET, SYNC_KEY, binding),
    ).rejects.toBeInstanceOf(EscrowSecretError);
  });
});
