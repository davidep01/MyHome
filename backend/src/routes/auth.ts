import { Hono } from 'hono'
import {
  authConfiguration,
  clearSessionCookie,
  createSession,
  requestIsSecure,
  roleForAccessToken,
  sessionCookie,
  verifySessionCookie,
} from '../lib/security.js'
import { readJsonBody } from '../lib/request-safety.js'
import { attemptSucceeded, peerKey, reserveAttempt } from '../lib/login-limiter.js'

export const authRouter = new Hono()

function secureCookie(request: Request): boolean {
  // Forwarded headers are not trusted in the LAN-only deployment. Operators
  // terminating TLS elsewhere can explicitly set MYHOME_COOKIE_SECURE=true.
  return requestIsSecure(request.url)
}

authRouter.get('/status', (c) => {
  const config = authConfiguration()
  const role = verifySessionCookie(c.req.raw)
  return c.json({
    mode: config.mode,
    authenticated: config.mode === 'disabled' || (config.mode === 'required' && Boolean(role)),
    role: config.mode === 'misconfigured' ? null : role ?? (config.mode === 'disabled' ? 'admin' : null),
    kioskEnabled: config.kioskEnabled,
    message: config.mode === 'misconfigured'
      ? config.error === 'duplicate_tokens'
        ? 'I codici amministratore e kiosk devono essere diversi.'
        : config.error === 'invalid_tokens'
          ? 'I codici di accesso devono contenere da 12 a 512 caratteri.'
        : 'Imposta MYHOME_ADMIN_TOKEN prima di esporre MyHome.'
      : undefined,
  })
})

authRouter.post('/login', async (c) => {
  const config = authConfiguration()
  if (config.mode === 'misconfigured') {
    return c.json({ error: 'Autenticazione non configurata sul server' }, 503)
  }
  if (config.mode === 'disabled') {
    return c.json({ ok: true, role: 'admin' as const })
  }

  const key = peerKey(c)
  // Reserve before the first await so parallel requests cannot all observe the
  // same counter value and cross the failure limit together.
  const attempt = reserveAttempt(key)
  if (!attempt.allowed) {
    c.header('Retry-After', String(attempt.retryAfter))
    return c.json({ error: 'Troppi tentativi. Riprova tra qualche minuto.' }, 429)
  }

  const parsed = await readJsonBody(c.req.raw, 1_024)
  if (!parsed.ok) return c.json({ error: parsed.error }, parsed.status)
  const body = parsed.value && typeof parsed.value === 'object' && !Array.isArray(parsed.value)
    ? parsed.value as { token?: unknown }
    : null
  const token = typeof body?.token === 'string' ? body.token.trim() : ''
  if (token.length < 12 || token.length > 512) {
    return c.json({ error: 'Codice di accesso non valido' }, 400)
  }

  const role = roleForAccessToken(token)
  if (!role) {
    return c.json({ error: 'Codice di accesso non corretto' }, 401)
  }

  attemptSucceeded(key)
  c.header('Set-Cookie', sessionCookie(createSession(role), secureCookie(c.req.raw), role))
  c.header('Cache-Control', 'no-store')
  return c.json({ ok: true, role })
})

authRouter.post('/logout', (c) => {
  c.header('Set-Cookie', clearSessionCookie(secureCookie(c.req.raw)))
  c.header('Cache-Control', 'no-store')
  return c.json({ ok: true })
})
