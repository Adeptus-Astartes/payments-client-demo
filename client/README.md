# Payments client demo

This Next.js App Router demo uses TypeScript and Tailwind CSS. The invoice on
`/` links to `/checkout`. The Pay button simulates success in memory. Refreshing
the page resets it. No payment API or credentials are required.

## Local development

Use Node.js 24 and run these commands from `client/`.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000).

## Checks and production preview

```sh
npm run lint
npm run typecheck
npm run build
npm start
```
