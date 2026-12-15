interface ToolUnavailable {
  available: false;
  reason?: string;
}

export function unavailable(reason?: string): ToolUnavailable {
  return reason === undefined
    ? { available: false }
    : { available: false, reason };
}

export function isUnavailable<Result extends object>(
  result: Result,
): result is Result & ToolUnavailable {
  return 'available' in result && result.available === false;
}
