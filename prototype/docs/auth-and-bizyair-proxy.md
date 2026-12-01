# BizyAir Authentication and API Proxy

Unlimited Works uses a server-owned BizyAir session. The browser never reads the
BizyAir bearer token after login.

## Session flow

1. The login form calls the public same-origin BizyAir endpoints:
   - `POST /api/meta/v1/auth/email`
   - `POST /api/meta/v1/auth/token`
2. The token endpoint returns the BizyAir access token.
3. The browser sends that token once to `POST /api/auth/session`.
4. The server validates it against `https://meta.bizyair.ai/v1/user/info`.
5. The server writes `auth_token` as a secure, same-site, HttpOnly cookie.

OAuth starts at `/api/special/meta/v1/auth?provider=google|discord` and returns
through `/auth/[provider]/callback`. The callback also establishes the HttpOnly
session through `/api/auth/session`.

## API forwarding

`src/middleware.ts` maps same-origin BizyAir paths to service origins:

- `/api/meta/v1/*` -> `meta.bizyair.ai/v1/*`
- `/api/finance/v1/*` -> `finance.bizyair.ai/v1/*`
- `/api/pricing/v1/*` -> `pricing.bizyair.ai/v1/*`
- `/api/v1/*` -> `api.bizyair.ai/v1/*`
- `/comfy-api/*` -> `comfy.bizyair.ai/*`

The middleware reads the HttpOnly cookie and adds:

```http
Authorization: Bearer <auth_token>
X-Client-Type: website
x-bizyair-client-version: <configured version>
lang: zh|en
```

Only `/api/meta/v1/auth/email` and `/api/meta/v1/auth/token` are public BizyAir
API exceptions. All other proxy routes require a session.

## Workspace protection

All workspace pages and local API routes require `auth_token`. Anonymous page
requests are rewritten into `/login` while preserving the requested target in
the internal `next` parameter. The login page then normalizes the address bar to
`/login?next=...` with the History API. Anonymous API requests receive a JSON
`401`.

Public routes are limited to:

- `/login`
- `/auth/*`
- `/api/auth/session`
- `/api/special/*`

## Environment

See `.env.example`. `UW_BIZYAIR_COOKIE_DOMAIN` should remain empty unless the
deployment is explicitly authorized to share a parent-domain cookie. Empty means
the cookie is host-only for the Unlimited Works deployment.

Email login uses BizyAir's reCAPTCHA v2 Site Key. The public key is built into
`src/lib/bizyair-recaptcha.ts`, with
`NEXT_PUBLIC_BIZYAIR_RECAPTCHA_SITE_KEY` available as an override. The checkbox
token is forwarded as `x-recaptcha-token`; middleware rejects `/auth/email`
requests that omit it.

The BizyAir Site Key accepts `localhost` but rejects local `127.0.0.1`. The login
page canonicalizes local development to `http://localhost:4173`. A production
custom domain must be added to BizyAir's reCAPTCHA domain allowlist before email
login can work there.

## E2E behavior

Playwright seeds an HttpOnly `auth_token=uw-e2e-auth` cookie for normal business
regressions. `auth-middleware.spec.ts` deliberately clears cookies to verify
workspace redirects and API 401 responses. The E2E token is never sent to
BizyAir for profile enrichment.
