# Security Posture — DevGraveyard (CEMETERY)

This document summarizes the security controls configured for the DevGraveyard (CEMETERY) web application.

## 1. HTTP Security Headers (`vercel.json`)

All routes served via Vercel include:
- `X-Content-Type-Options: nosniff` — prevents MIME-type sniffing.
- `X-Frame-Options: DENY` — blocks clickjacking by disallowing framing.
- `Referrer-Policy: strict-origin-when-cross-origin` — limits referrer leakage on cross-origin requests.
- `Permissions-Policy: camera=(), microphone=(), geolocation=()` — disables unused sensitive browser APIs.
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` — enforces HTTPS.
- `Content-Security-Policy` — restricts scripts, styles, fonts, images, frames, and network connections to self, Google Fonts, GitHub/Google avatar CDNs, and Firebase Auth/Firestore endpoints.

## 2. Firestore Security Rules (`firestore.rules`)

- **Default Deny**: Any unmatched collection/document is denied (`allow read, write: if false`).
- **Authenticated Writes**: All write operations (`graves`, `discussions`, `confessions`, `users`, `usernames`, `friend_requests`) require `request.auth != null`.
- **Identity Binding & Ownership**:
  - Grave creation requires `request.resource.data.user_id == request.auth.uid` and valid field types/lengths.
  - Grave deletion and core metadata updates are restricted to the grave owner (`resource.data.user_id == request.auth.uid`).
  - Community tribute updates (`respects`, `eulogies`, `rips`) are isolated so signed-in users cannot alter core grave fields.
  - Discussion comments enforce `authorId == request.auth.uid` on creation and author-only deletion.
- **Anonymous Memorials (`is_anonymous`)**:
  - When `is_anonymous` is `true`, `user_name` and `user_avatar` are forbidden by Firestore rules so public author display metadata is never persisted.
  - *Schema constraint*: `user_id` remains stored on the grave document to support owner-only deletion and resurrection; Firestore rules cannot redact individual fields on read. Full read-time `user_id` redaction would require routing reads through a backend/Cloud Function.

## 3. Input Sanitization, URL Validation & Rate Limiting (`src/utils/security.ts`)

- `sanitizeText(input, maxLength?)`: Strips ASCII control characters, neutralizes `<script>`/HTML tags and dangerous URI/event-handler patterns, trims, and enforces optional length limits.
- `sanitizeSafeUrl(url)`: Permits only `http://` and `https://` URLs and explicitly blocks `javascript:`, `data:`, and `vbscript:`.
- `checkClientRateLimit(actionKey, maxAttempts, windowMs)`: Sliding-window rate limiter using memory + `localStorage` to mitigate spam clicks and duplicate submissions. (Server-side enforcement remains governed by Firebase Auth, Firestore rules, and App Check if enabled.)

## 4. Secrets Management (`.gitignore` & `.env.example`)

- `.env`, `.env.*` (except `.env.example`), `.env.local`, `.env.*.local`, `*.pem`, `*.key`, and Firebase service-account JSONs are excluded from Git in `.gitignore`.
- `.env.example` contains placeholder keys only for `VITE_FIREBASE_*` client configuration. Never commit real credentials or admin SDK keys.
