import { sha256 } from '@tightlog/app-attest/sha256';
import { bytesToHex } from '../http/hex';

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  return bytesToHex(await sha256(bytes));
}

export function sha256HexOfText(text: string): Promise<string> {
  return sha256Hex(new TextEncoder().encode(text));
}
