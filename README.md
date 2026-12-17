# Payments client demo

This Next.js App Router demo uses TypeScript and Tailwind CSS. The invoice on
`/` links to `/checkout`. The Pay button simulates success in memory. Refreshing
the page resets it. No payment API or credentials are required.

## Local development

Use Node.js 24 and run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000).

## Local identity database

The demo uses a dedicated PostgreSQL 17 database on `127.0.0.1:5433`.
The simulated checkout still runs without it. To initialize the database
after installing dependencies, run the following from the repository root.

```sh
cp -n .env.example .env
docker compose up -d --wait identity-db
npm run db:migrate
```

The example credentials are for local use only. Keep `DATABASE_URL` pointed
at the identity database. Run `docker compose stop identity-db` to stop it
and retain the data.

Prisma generates the server client during installation. After editing
`prisma/schema.prisma`, run `npm run db:dev -- --name <description>` against
your development database, then `npm run db:generate`. Commit the schema and
SQL migration together. The generated client is ignored by Git.

The identity tables use UUIDs. Configure Better Auth to generate UUIDs when
adding authentication.

## Checks and production preview

```sh
npm run lint
npm run typecheck
npm run build
npm start
```
