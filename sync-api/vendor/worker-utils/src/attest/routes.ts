import {
  ATTEST_ASSERTION_HEADER,
  ATTEST_KEY_ID_HEADER,
  PLAY_INSTALL_ID_HEADER,
  PLAY_INTEGRITY_HEADER,
} from '../http/attest';
import type { ApiRoute, SecurityScheme } from '../request/openapi/openapi';
import type { RouteTable } from '../request/router';
import { endpoint } from '../request/router';
import type { AttestHandshakeEnv, AttestStore } from './gate';
import { handleAttestChallenge, handleAttestRegister } from './gate';

export interface AttestRouteOptions<E> {
  store: (env: E) => AttestStore | null;
  registrationAllowed?: (env: E, clientKey: string) => Promise<boolean>;
}

export function attestRoutes<E extends AttestHandshakeEnv>({
  store,
  registrationAllowed,
}: AttestRouteOptions<E>): RouteTable<E> {
  return [
    endpoint('POST /attest/challenge', ({ request, env }) =>
      handleAttestChallenge(request, env, store(env)),
    ),
    endpoint('POST /attest/register', ({ request, env }) =>
      handleAttestRegister(
        request,
        env,
        store(env),
        registrationAllowed
          ? { registrationAllowed: key => registrationAllowed(env, key) }
          : {},
      ),
    ),
  ];
}

export const attestSecurityScheme: SecurityScheme = {
  type: 'apiKey',
  in: 'header',
  name: ATTEST_ASSERTION_HEADER,
  description: `App Attest (${ATTEST_KEY_ID_HEADER} and ${ATTEST_ASSERTION_HEADER}) or Play Integrity (${PLAY_INTEGRITY_HEADER} and ${PLAY_INSTALL_ID_HEADER}). Required in production on writes.`,
};

export const attestApiRoutes: readonly ApiRoute[] = [
  {
    method: 'POST',
    path: '/attest/challenge',
    summary: 'Get an App Attest challenge',
    auth: [],
  },
  {
    method: 'POST',
    path: '/attest/register',
    summary: 'Register an App Attest key',
    auth: [],
  },
];
