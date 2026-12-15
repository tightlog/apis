const STORE_TRANSACTION_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

export function isStoreTransactionId(value: string): boolean {
  return STORE_TRANSACTION_ID_PATTERN.test(value);
}
