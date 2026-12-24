# Backend validation and deployment

Use Node.js 24 LTS and install the locked dependencies with `npm ci`.

```sh
npm run check
npm test
npm audit --audit-level=moderate
```

The regression suite uses a temporary local HTTP server, in-memory model validation and an Excel workbook round trip. It does not connect to MongoDB, send WhatsApp messages or charge payments.

Deployment configuration:

- Set the exact frontend origins in `CORS_ORIGINS` or `FRONTEND_URL`. Production no longer allows arbitrary Vercel or tunnel domains.
- Set the health check to `/api/ready` for database readiness; `/api/health` reports process liveness.
- The HTTP server and scheduled workers start after database connection and bootstrap complete.
- Google sign-in is optional. When enabled, set `GOOGLE_CLIENT_ID` and send a Google ID token as `credential`. Plain email/Google ID payloads are rejected. Verification uses the [Google Auth Library](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).
- Mongoose 9 and Multer 2 are security updates. Validate login, contact import, uploads, broadcasts and webhook delivery against a staging database and configured Meta account before relying on production behavior.

Live MongoDB, Meta, Cloudinary and Razorpay end-to-end behavior is outside the local regression suite. Passing the suite is not a guarantee of zero production errors.
