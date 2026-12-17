# Payments client demo

This Next.js app uses Better Auth and PostgreSQL for email and password
authentication. The invoice on `/` is public. Opening `/checkout` while signed
out takes you to sign-in. Registration also signs you in. The Pay button
simulates success in memory and makes no payment request.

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
