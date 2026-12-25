# NOMADEN License Manager

This branch adds the first server-side license-management foundation to the existing NestJS + Prisma API.

## Admin dashboard

After the branch is deployed and the migration has run, open:

- `/admin/`

Sign in with an existing NOMADEN account whose database role is `admin`. The dashboard can create licenses, list their status, revoke a license, release its device binding, and inspect recent license events.

A newly created token is shown only once. The database stores a SHA-256 hash of the high-entropy random token, not the token itself.

## Admin API

All admin endpoints require the existing JWT bearer token and an account whose current database role is `admin`.

- `POST /admin/licenses` — body: `{ "label": "Customer label", "expiresAt": "2027-01-01T00:00:00.000Z" }`; omit or set `expiresAt: null` for no expiry. Returns the full token once.
- `GET /admin/licenses` — list licenses and device-binding summary.
- `POST /admin/licenses/:id/revoke` — revoke a license.
- `DELETE /admin/licenses/:id/device` — release its device binding so a replacement device can activate.
- `GET /admin/licenses/logs?limit=100` — recent audit events.

## Client API protocol

The device client must hold an Ed25519 key pair. The private key must never be sent to the server.

1. Generate an Ed25519 key pair on the device. Send the PEM-encoded public key and token to `POST /license/activate`:
   `{ "token": "...", "publicKey": "-----BEGIN PUBLIC KEY-----\\n...\\n-----END PUBLIC KEY-----", "deviceLabel": "Android device" }`
2. The first successful activation binds the license to that public key. The database enforces one device row per license.
3. For each license check, call `POST /license/challenge` with `{ "token": "..." }`. The response contains `challengeId`, a base64url `nonce`, and algorithm `Ed25519`.
4. Decode the nonce from base64url and sign its raw bytes with the device private key. Send `{ "token": "...", "challengeId": "...", "signature": "<base64url signature>" }` to `POST /license/verify`.
5. The challenge expires after 120 seconds and can be consumed only once. A successful response includes `valid: true`.

The client should repeat the challenge/verify flow periodically (for example every 3–5 minutes) and before enabling protected functionality. Revocation is enforced at the next server check; it cannot instantly stop code that is already running offline.

## Important device-key limitation

A GameGuardian Lua script alone does not provide Android Keystore access or a trustworthy private-key boundary. A key generated and stored only by Lua on a rooted device can be copied or extracted. For meaningful key-based device binding, use a small companion Android application (or a trusted native loader) to generate and retain the Ed25519 private key, ideally using Android Keystore where supported, and expose only signing operations to the client. If the private key is stored in ordinary app files on a rooted device, treat it as extractable.

The server validates proof of private-key possession; it does not prove that the device is unmodified or that the Lua source cannot be inspected. Obfuscation is a separate client-side hardening layer, not a substitute for server-side authorization.

## Deployment and verification

1. Deploy this branch to a staging Railway service first.
2. Confirm `DATABASE_URL` points to the intended PostgreSQL database.
3. Run the existing production start command, which runs `prisma migrate deploy` before starting Nest.
4. Sign in at `/admin/`, create a test token, activate one test device, and verify the challenge-response flow.
5. Confirm that a second public key cannot bind the same token, that revoke rejects the next challenge, and that unbind permits a new device to activate.

Do not merge into `main` or run migrations against production until the branch has passed build and staging checks.
