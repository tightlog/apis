export class ResponseError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number, options?: ErrorOptions) {
    super(code, options);
    this.code = code;
    this.status = status;
  }
}

export function errorFactory<Code extends string>(
  statuses: Readonly<Record<Code, number>>,
): (code: Code, status?: number) => ResponseError {
  return (code, status = statuses[code]) => new ResponseError(code, status);
}
