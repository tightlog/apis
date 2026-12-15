import { describe, expect, test } from 'vitest';
import {
  adoptPurchaseChallenge,
  digestOf,
  isOutdatedSchemaVersion,
  isRecoveryNoticeKind,
  isSyncIdentityId,
  isSyncKey,
  isSyncTableName,
  SYNC_KEY_BYTES,
  syncKeyFromBytes,
} from '../src/http';
import type { TableDigest } from '../src/http';

describe('isSyncIdentityId', () => {
  test('64 lowercase hex characters', () => {
    expect(isSyncIdentityId('a'.repeat(64))).toBe(true);
  });

  test('64 uppercase hex characters', () => {
    expect(isSyncIdentityId('A'.repeat(64))).toBe(false);
  });

  test('63 hex characters', () => {
    expect(isSyncIdentityId('a'.repeat(63))).toBe(false);
  });

  test('65 hex characters', () => {
    expect(isSyncIdentityId('a'.repeat(65))).toBe(false);
  });
});

describe('isSyncKey', () => {
  test('the prefix and 64 hex characters', () => {
    expect(isSyncKey(`logbook-key-${'a'.repeat(64)}`)).toBe(true);
  });

  test('the prefix and uppercase hex', () => {
    expect(isSyncKey(`logbook-key-${'A'.repeat(64)}`)).toBe(false);
  });

  test('the prefix and 63 hex characters', () => {
    expect(isSyncKey(`logbook-key-${'a'.repeat(63)}`)).toBe(false);
  });

  test('64 hex characters with no prefix', () => {
    expect(isSyncKey('a'.repeat(64))).toBe(false);
  });
});

describe('syncKeyFromBytes', () => {
  test('32 bytes', () => {
    expect(syncKeyFromBytes(new Uint8Array(SYNC_KEY_BYTES).fill(0xab))).toEqual(
      `logbook-key-${'ab'.repeat(32)}`,
    );
  });

  test('no bytes', () => {
    expect(syncKeyFromBytes(new Uint8Array())).toEqual('logbook-key-');
  });
});

describe('isSyncTableName', () => {
  test('a synced table', () => {
    expect(isSyncTableName('catch_media')).toBe(true);
  });

  test('a server-only table', () => {
    expect(isSyncTableName('users')).toBe(false);
  });

  test('an object prototype key', () => {
    expect(isSyncTableName('constructor')).toBe(false);
  });

  test('an empty name', () => {
    expect(isSyncTableName('')).toBe(false);
  });
});

describe('isOutdatedSchemaVersion', () => {
  test('no header', () => {
    expect(isOutdatedSchemaVersion(null)).toBe(false);
  });

  test('the current version', () => {
    expect(isOutdatedSchemaVersion('1')).toBe(false);
  });

  test('a newer version', () => {
    expect(isOutdatedSchemaVersion('2')).toBe(false);
  });

  test('an older version', () => {
    expect(isOutdatedSchemaVersion('0')).toBe(true);
  });

  test('a fraction', () => {
    expect(isOutdatedSchemaVersion('1.5')).toBe(true);
  });

  test('text', () => {
    expect(isOutdatedSchemaVersion('one')).toBe(true);
  });

  test('an empty header', () => {
    expect(isOutdatedSchemaVersion('')).toBe(true);
  });
});

describe('adoptPurchaseChallenge', () => {
  test('a customer and a key hash', () => {
    expect(
      adoptPurchaseChallenge('$RCAnonymousID:abc', 'k'.repeat(64)),
    ).toEqual(
      `POST\n/v1/sync/adopt-purchase\n$RCAnonymousID:abc\n${'k'.repeat(64)}`,
    );
  });
});

describe('isRecoveryNoticeKind', () => {
  test('an account relinked notice', () => {
    expect(isRecoveryNoticeKind('account_relinked')).toBe(true);
  });

  test('a kind this Worker does not know', () => {
    expect(isRecoveryNoticeKind('account_merged')).toBe(false);
  });
});

describe('digestOf', () => {
  test('no stamps', () => {
    expect(digestOf([])).toEqual<TableDigest>({ count: 0, hash: 0 });
  });

  test('stamps below the modulus', () => {
    expect(digestOf([1000, 2000])).toEqual<TableDigest>({
      count: 2,
      hash: 3000,
    });
  });

  test('a stamp exactly on the modulus', () => {
    expect(digestOf([1_000_000_007])).toEqual<TableDigest>({
      count: 1,
      hash: 0,
    });
  });

  test('a real-size stamp above the modulus', () => {
    expect(digestOf([1_765_000_000_000])).toEqual<TableDigest>({
      count: 1,
      hash: 999_987_652,
    });
  });
});
