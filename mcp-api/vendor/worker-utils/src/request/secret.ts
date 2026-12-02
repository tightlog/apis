import { secretMatches } from '../utils/secret';
import { ResponseError } from './error';

export async function requireSecret(
  request: Request,
  header: string,
  secret: string | undefined,
): Promise<void> {
  if (!(await secretMatches(request.headers.get(header), secret))) {
    throw new ResponseError('unauthorized', 401);
  }
}
