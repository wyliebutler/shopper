# Shopper 🛒

![Shopper Hero](assets/hero.png)

Shopper is a fast, minimal-click family shopping list PWA built with React, Node.js, SQLite, and Socket.IO.

## Highlights

- **Zero-Friction Item Entry**: Single-row add bar with 1-tap store chips, smart store memory (remembers which store you usually buy each item from), 1-tap frequent staple chips, and multi-line list paste support.
- **One-Handed Store Mode**: Large touch targets, full-row 1-tap checkoff, automatic sorting of remaining items above checked items, and quick mid-trip adding.
- **AI Photo & Barcode Input**: Snap a photo to identify items via Google Gemini (`gemini-2.5-flash`), dictate by voice, or scan product barcodes via OpenFoodFacts.
- **Real-Time Family Sync & Undo**: Authenticated Socket.IO sync across devices plus 1-tap Undo for deleted or cleared items.
- **Hashed Password Security**: Stores only a salted `scrypt` password hash (`SHOPPER_PASSWORD_HASH`) rather than plaintext credentials.

## Quick Start

### 1. Generate a Password Hash

Generate a salted `scrypt` hash so your password is never stored in plain text:

```bash
node server/hash-password.js "your_family_password"
# Or using the published container image:
docker run --rm ghcr.io/wyliebutler/shopper:latest node hash-password.js "your_family_password"
```

Create a `.env` file alongside `docker-compose.yml`:

```env
SHOPPER_PASSWORD_HASH=scrypt:<salt>:<hash>
JWT_SECRET=<random-64-hex-string>
GEMINI_API_KEY=<optional-gemini-api-key>
```

### 2. Run with Docker Compose

```bash
docker compose up -d
```

### Environment Variables

| Variable | Description |
| --- | --- |
| `SHOPPER_PASSWORD_HASH` | Recommended. Salted `scrypt:<salt>:<hash>` output from `hash-password.js`. |
| `JWT_SECRET` | Secret key used to sign auth tokens (auto-generated in `data/.jwt_secret` if omitted). |
| `GEMINI_API_KEY` | Optional. Google Gemini API key for AI photo item identification. |
| `GEMINI_MODEL` | Optional. Defaults to `gemini-2.5-flash`. |
| `SHOPPER_PASSWORD` | Optional fallback plaintext password (hashed in memory at startup if `SHOPPER_PASSWORD_HASH` is unset). |
| `PORT` | Optional. Server HTTP port (defaults to `9001`). |

## Local Development

1. Install dependencies in both `client/` and `server/`:
   ```bash
   cd client && npm install
   cd ../server && npm install
   ```
2. Run `npm run dev` in `server/` and `client/`.

## License

MIT
