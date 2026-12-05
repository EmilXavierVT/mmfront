# Morgendagens Maaltid Frontend

This is the frontend for my Morgendagens Maaltid project. The app is built with React and Vite and includes the home page, catering, cleaning, profile, and admin views.

The frontend talks to the backend for products, login, booking, and admin features.

## Stack

- React
- Vite
- React Router
- ESLint
- Docker

## Local development

I start the project like this:

```sh
npm install
npm run dev
```

Vite runs on `http://localhost:5173` by default.

The app uses `/api` as its base path. Vite proxies it to the API configured in `vite.config.js`. To run against a local backend, change that proxy target to `http://localhost:7030`.

### Local layout testing

```sh
npm run dev:demo
```

Open `http://127.0.0.1:5174` and sign in with `admin@local.test` and `LocalAdmin123!`.
This mode uses a local test API with sample requests, customers, cleaning visits,
products and bookings. It does not connect to the live API. Edits and test users
stay in memory and reset when the server restarts. Login works through the normal
form, and the test session survives page reloads while the server is running.

Email delivery and invoice creation are disabled in this mode. The test API is
enabled only by `dev:demo`; production builds and normal development use the
configured backend. `npm test` also checks the test login, session restoration,
logout, isolated edits and the mode boundary.

Keep `VITE_API_BASE_URL=/api` for production and route `/api/*` to the backend on the same HTTPS origin. Persistent login uses a SameSite cookie; a direct API on a different site can be blocked by browser third-party-cookie policies. The backend README covers cross-site configuration when it is necessary.

## Login sessions

Access tokens stay in memory and renew automatically before expiry or once after a `401`. An HttpOnly cookie restores the account after reloading or reopening the browser. The default session lasts 30 days between visits, with a fresh login required after 90 days. No password or refresh credential is stored in browser storage.

The app restores the session before resolving protected routes and checks it again when returning to the tab or reconnecting. Temporary network/server failures retain the cached account for recovery. Logout clears the visible account immediately and revokes the backend session; if offline, a local signed-out marker prevents automatic restoration and revocation is retried on reconnect. Password changes replace this browser's session and invalidate other sessions.

Parallel requests share a renewal. Web Locks serialize cookie changes across tabs, with a recoverable conflict retry for browsers without them. Account changes cancel pending writes rather than replaying them under another account. Booking on another customer's behalf requests an access-only token and keeps the operator's session.

Deploy the backend's refresh/logout endpoints before this frontend. Old stored JWTs remain usable until their original expiry; users then log in once to start a persistent session. New access tokens are never written to localStorage.

## Scripts

```sh
npm run dev
npm run build
npm run preview
npm run lint
npm test
```

- `npm run dev` starts the development server
- `npm run build` creates a production build
- `npm run preview` previews the build locally
- `npm run lint` checks the code with ESLint
- `npm test` checks session renewal/logout/reconnection, product search, serving dates, and the order-sheet data

The Ungdomsøen booking editor supports typed product searches, new serving rows at
the top, and date/time pickers with a separate calendar button. Its order preview
and PDF download use a two-column booking form with servings grouped by date.
PDF generation and its embedded Danish-capable font are loaded when downloading.

Booking history shows the person, date/time, and before/after values for each edit,
including serving additions and removals. Complete previous versions can also be
viewed. Older entries that contain only the person and time are labelled as such.
If another person has saved since a booking was opened, the editor keeps the typed
changes and offers to load the newest version before saving again.

## Docker

The project includes a `Dockerfile` and a `docker-compose.yml`, so I can run the frontend in a container.

GitHub Actions builds and pushes the image as:

```sh
DOCKERHUB_USERNAME/mmfront:latest
DOCKERHUB_USERNAME/mmfront:main
DOCKERHUB_USERNAME/mmfront:<git-sha>
```

To start the published container locally, I use:

```sh
DOCKER_IMAGE=your-dockerhub-username/mmfront:latest docker compose up -d
```

Then I can open the app at:

```sh
http://localhost:8080
```

If I want to use a different port:

```sh
APP_PORT=3000 DOCKER_IMAGE=your-dockerhub-username/mmfront:latest docker compose up -d
```

## Project structure

- `src/components` contains the UI components
- `src/api` contains the backend calls
- `src/lib` contains helpers and normalization
- `src/styles` contains styling files

## About the app

In this app I work with routing, auth, API calls, booking flow, and admin features. There is also a focus on SEO, reusable components, and a setup that can be deployed with Docker.
