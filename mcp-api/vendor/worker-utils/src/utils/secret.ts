import { timingSafeEqualBytes } from '@tightlog/app-attest/timing-safe-equal';
import { sha256 } from '@tightlog/app-attest/sha256';

export async function secretMatches(
  presented: string | null | undefined,
  expected: string | undefined,
): Promise<boolean> {
  if (!presented || !expected) {
    return false;
  }

  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    sha256(encoder.encode(presented)),
    sha256(encoder.encode(expected)),
  ]);
  return timingSafeEqualBytes(a, b);
}
