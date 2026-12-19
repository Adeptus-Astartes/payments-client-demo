#!/bin/sh
set -eu

# Never run authentication tests against the developer's identity database.
container=$(docker run --rm -d -e POSTGRES_PASSWORD=auth_test -p 127.0.0.1::5432 postgres:17-alpine)
cleanup() {
  if [ -n "${server:-}" ]; then kill "$server" 2>/dev/null || true; fi
  docker stop "$container" >/dev/null
}
trap cleanup EXIT
trap 'exit 1' INT TERM

address=$(docker port "$container" 5432/tcp)
secret=$(openssl rand -hex 32)
export DATABASE_URL="postgresql://postgres:auth_test@$address/postgres"
export BETTER_AUTH_SECRET="$secret"
export BETTER_AUTH_URL=http://127.0.0.1:3427
export PAYMENTS_JWT_AUDIENCE=payments
export PAYMENTS_API_URL=http://127.0.0.1:3428
export PAYMENTS_API_TIMEOUT_MS=2000
export PAYMENTS_TRUST_PROXY=false
key=$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 2>/dev/null |
  openssl pkcs8 -topk8 -nocrypt -outform DER | openssl base64 -A)
test -n "$key"
export PAYMENTS_JWT_PRIVATE_KEY="$key"

for attempt in $(seq 1 30); do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
npm run db:migrate
node_modules/.bin/next start --hostname 127.0.0.1 --port 3427 &
server=$!
for attempt in $(seq 1 30); do
  kill -0 "$server"
  if curl -fs "$BETTER_AUTH_URL/" >/dev/null; then break; fi
  sleep 1
done
kill -0 "$server"
node --conditions=react-server --import tsx --test tests/auth.test.mjs tests/payment-polling.test.mjs
