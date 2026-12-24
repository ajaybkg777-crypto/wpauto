# Frontend validation and deployment

Use Node.js 24 LTS and `npm ci`.

```sh
npm run lint
npm test
npm run build
```

`npm run lint` rejects errors and warnings. Tests cover API URL handling. The production build loads Vite production environment files, splits pages into lazy-loaded chunks, copies public assets and generates content-hashed asset names.

Set `VITE_API_URL` to your backend URL (with or without `/api`) or an explicit relative proxy path. Explicit URLs are preserved; an unset local URL uses the Vite `/api` proxy. The default deployed backend remains the existing Render endpoint.

React Router 7 and Vite 7 replace vulnerable dependency versions. The UI includes a crash recovery page, keyboard focus indicators, reduced-motion support and navigation state for nested routes.

The local checks do not prove full authenticated workflows or responsive visual behavior. Browser automation was blocked by browser access permissions in this session.
