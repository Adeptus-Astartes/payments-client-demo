# Payments client demo

This Next.js app uses Better Auth and PostgreSQL for email and password
authentication. Select the studio session on `/` and sign in to review its
price. **Create order** saves the order and displays its ID and status.
**Pay** submits a sandbox payment. No card is charged.

## Local development

Use Node.js 24 and Docker Compose. From the repository root, run:

```sh
npm ci
cp -n .env.example .env
openssl rand -hex 32
```

Set `BETTER_AUTH_SECRET` in the ignored `.env` file to the generated value.
Keep it stable across restarts. If upgrading an existing database setup,
also add `BETTER_AUTH_URL=http://localhost:3000`. Use the exact browser origin
without a trailing slash. Use HTTPS for a deployed app.

```sh
docker compose up -d --wait identity-db
npm run db:migrate
npm run dev
```

Open [localhost:3000](http://localhost:3000). Create an account with a name,
email and a 12–128 character password. Use `/account` to sign out.

## Sessions and request limits

Sessions expire after seven days. The server checks the session in PostgreSQL
before rendering account or checkout. Sign-out revokes the current session.
Authentication POST requests must come from the configured origin.

The demo has no trusted proxy. Better Auth uses one in-memory counter per
endpoint per server process, shared by all clients. Its missing-IP warning
is expected. Registration allows five attempts per minute and login allows
ten. Configure trusted client addresses and shared storage before scaling.

## Identity database

The local PostgreSQL 17 database listens on `127.0.0.1:5433`. Keep
`DATABASE_URL` pointed at this separate identity database. The example
credentials are for local use only. Run `docker compose stop identity-db`
to stop it and retain the data.

Prisma generates the server client during installation. After editing
`prisma/schema.prisma`, run `npm run db:dev -- --name <description>` against
your development database, then `npm run db:generate`. Commit the schema and
SQL migration together. The generated client is ignored by Git.

## Checks

```sh
npm run lint
npm run typecheck
npm run test:auth
```

The authentication suite builds the production app, starts it on
`127.0.0.1:3427` with a disposable PostgreSQL container, and removes the
test container on exit. It requires Docker, curl and OpenSSL.
For a production preview, run `npm run build` followed by `npm start`.

## Payments JWTs

The server helper `issuePaymentsToken(request.headers)` checks the Better Auth
session and returns `null` if it is missing, expired or revoked. The UUID of
the authenticated buyer is the subject. Tokens expire after five minutes or
at session expiry, whichever comes first. Sign-out prevents new issuance.
A token already issued can remain valid until expiry.

For local setup, generate a separate RSA signing key once. Put the result in
`PAYMENTS_JWT_PRIVATE_KEY` in the ignored Next.js `.env` file. Keep this key
private and stable across restarts. Only the public key is shared with Spring.

```sh
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 |
  openssl pkcs8 -topk8 -nocrypt -outform DER | openssl base64 -A
```

Set `PAYMENTS_JWT_AUDIENCE=payments` in both services. Set
`PAYMENTS_JWT_ISSUER_URI=http://localhost:3000` in Spring to match
`BETTER_AUTH_URL` in Next.js. Spring must be able to reach that origin.
It discovers the RS256 public key through `/.well-known/openid-configuration`
and `/.well-known/jwks.json`. The app publishes one active key. Replacing it
can invalidate outstanding tokens. There is no browser token endpoint.

## Checkout and orders

Start the Spring service with its PostgreSQL database and configured rate
limiter. Spring applies the catalog and reservation migrations at startup. The migration seeds one
hour of studio time at 4900 USD cents. Configure JWT signing as above.
The public product link has no embedded price. Checkout requires both servers.

| Next.js route | Spring route | Request or result |
| --- | --- | --- |
| `POST /api/checkouts` | `POST /v1/checkouts` | Send `{"productId":"studio-hour"}` for a 30-minute price quote. |
| `GET /api/checkouts/{id}` | `GET /v1/checkouts/{id}` | Resume the quote and find an existing order ID. |
| `POST /api/orders` | `POST /v1/orders` | Send only `{"checkoutId":"<uuid>"}`. Retries return the same order ID. |
| `GET /api/orders/{id}` | `GET /v1/orders/{id}` | Read the buyer's description, total in minor units, currency, expiry and order status. |

The tab stores the server-issued checkout ID in session storage per buyer
before order submission. Reloading recovers the order even if its first
response was lost. A new tab can start a separate checkout. Expired quotes
require a fresh price review. Payment idempotency keys are independent of
checkout IDs.

## Payments API

Next.js resolves the buyer from the session cookie and calls Spring with a
short-lived bearer token. Set `PAYMENTS_API_URL` to the server-side origin
(default `http://127.0.0.1:8081`). The upstream timeout defaults to 5000 ms
and can be set with `PAYMENTS_API_TIMEOUT_MS`. Use HTTPS outside local development.

- `POST /api/payments` requires the configured browser origin, a UUIDv4
  `Idempotency-Key`, and an application/json body containing only `orderId`
  (a UUID). On `202`, use the returned `statusUrl` to read the payment.
- `GET /api/payments/{id}` returns the payment ID and current status.
  Only `PAID` confirms success.
- A `504` timeout or lost response leaves the outcome unknown. Retry with
  the same buyer, order and key. Spring conflict codes and `Retry-After`
  are preserved. The server does not automatically retry submissions.

The Pay button stores a UUIDv4 per buyer and order in session storage before
sending the first request. A manual retry uses the same key. On reload, an
accepted order supplies its payment ID so the UI resumes status checks without
another submission. Checks back off from one to ten seconds, respect
`Retry-After`, and pause after 20 attempts. Refresh to resume. Paid, canceled
and review states stop automatic polling.

Spring rechecks the quote against the catalog and requires a fresh review
if pricing changed. It reserves one unit, saves a sandbox payment and queues
one CREATE operation in the same transaction. The sandbox account defaults
to `demo` and can be set with `PAYMENTS_SANDBOX_ACCOUNT`. A null
`products.available_units` means unlimited capacity. The provider worker
and reservation release are future steps. Payments remain pending until
a provider result is recorded.

### Client addresses for rate limiting

Leave `PAYMENTS_TRUST_PROXY=false` for direct access. Spring then uses the
Next.js connection address, so buyers share an IP bucket. Enable this setting
only when direct access to Next.js is blocked and a trusted proxy overwrites
`X-Real-IP` with the actual client address. In that mode Next.js requires
one valid IP and signs it as `client_ip`. Spring uses the signed claim and
ignores raw forwarding headers. This setting applies to checkout, order and payment requests.

### Spring integration test

Build the sibling payments service with JDK 27 and `mvn verify`. With that
JDK on PATH, run the following from the demo repository root.

```sh
PAYMENTS_TEST_JAR=../payments-system/target/payments-system-0.0.1-SNAPSHOT.jar npm run test:auth
```

This starts Spring on loopback port 3428 with its own disposable database and
a stub rate limiter. It verifies ownership, rejection of invalid tokens,
quote pricing, order recovery, signed IP forwarding, payment replay, conflicts, throttling
and fresh payment submission. The test drops an accepted response and drives
status changes only in its disposable database. Without the jar, the suite still checks JWTs
against the live Next.js JWKS and uses a mock payments service on port 3428
to test the routes, including timeout handling and response filtering.
