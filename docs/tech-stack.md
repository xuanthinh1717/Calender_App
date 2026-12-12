# Technology Stack & Architecture

## 1. Runtime & Monorepo Setup

| Category | Technology | Version / Requirement | Notes |
| :--- | :--- | :--- | :--- |
| **Runtime** | Node.js | `>= 20.0.0` | Enforced via root `package.json` `engines` |
| **Language** | TypeScript | `^5.6.3` | `strict: true`, `noImplicitAny: true`, `strictNullChecks: true` across FE & BE |
| **Package Manager** | npm Workspaces | — | Workspaces: `backend`, `frontend` |
| **Process Runner** | `concurrently` | `^9.0.1` | Runs backend (`BE`) and frontend (`FE`) dev servers together |

### Root Workspace Scripts (`package.json`)

- `npm run dev` — Starts both backend (`:4000`) and frontend (`:5173`) concurrently.
- `npm run dev:backend` / `npm run dev:frontend` — Runs each workspace individually.
- `npm run build` — Compiles backend (`tsc`) and builds frontend (`tsc --noEmit && vite build`).
- `npm test` — Runs Vitest suites in both `backend` and `frontend`.
- `npm run test:backend` / `npm run test:frontend` — Runs workspace tests individually.
- `npm run typecheck` — Runs `tsc --noEmit` in both workspaces.

---

## 2. Frontend Stack (`/frontend`)

Configured as an ESM Vite + React application (`"type": "module"`), served on `http://localhost:5173`.

### Production Dependencies

| Package | Version | Role |
| :--- | :--- | :--- |
| `react` / `react-dom` | `^18.3.1` | UI rendering library (React 18 `createRoot`, `StrictMode`) |
| `react-router-dom` | `^6.26.2` | Client-side routing (`BrowserRouter`, `Routes`, `Route`, `Navigate`) |
| `@fullcalendar/core` | `^6.1.15` | Core calendar types & engine |
| `@fullcalendar/react` | `^6.1.15` | React wrapper for FullCalendar |
| `@fullcalendar/daygrid` | `^6.1.15` | Month grid view (`dayGridMonth`) |
| `@fullcalendar/timegrid` | `^6.1.15` | Week & Day hourly grid views (`timeGridWeek`, `timeGridDay`) |
| `@fullcalendar/interaction` | `^6.1.15` | Date selection, event click, drag/drop support |
| `date-fns` | `^3.6.0` | Date/time calculation utility library (installed for `dateUtils.ts`) |
| `lucide-react` | `^0.454.0` | SVG icon set |

### Development & Build Dependencies

| Package | Version | Role |
| :--- | :--- | :--- |
| `vite` | `^5.4.10` | Dev server & production bundler |
| `@vitejs/plugin-react` | `^4.3.3` | React Fast Refresh / JSX transform for Vite |
| `tailwindcss` | `^3.4.14` | Utility-first CSS framework |
| `postcss` | `^8.4.47` | CSS processor (`postcss.config.js`) |
| `autoprefixer` | `^10.4.20` | CSS vendor prefixing |
| `typescript` | `^5.6.3` | Static type checking (`target: ES2022`, `moduleResolution: bundler`, `jsx: react-jsx`) |
| `vitest` | `^2.1.4` | Unit testing framework (`environment: 'node'`, `globals: true`) |
| `@types/react` / `@types/react-dom` | `^18.3.12` / `^18.3.1` | TypeScript type definitions |

### Dev Server & API Communication

- **Vite Dev Server (`vite.config.ts`):** Listens on port `5173` and defines a proxy for `/api` -> `http://localhost:4000` (`changeOrigin: true`).
- **API Client (`src/api/calendarApi.ts`):** Currently calls `http://localhost:4000/api` directly using native `fetch` (enabled by backend CORS middleware).

---

## 3. Backend Stack (`/backend`)

Configured as a CommonJS Node.js + Express REST API (`target: ES2022`, `module: CommonJS`), served on `http://localhost:4000` (overridable via `process.env.PORT`).

### Production Dependencies

| Package | Version | Role |
| :--- | :--- | :--- |
| `express` | `^4.21.1` | HTTP server, routing, and JSON body parsing (`express.json()`) |
| `cors` | `^2.8.5` | Cross-Origin Resource Sharing middleware |

### Development & Testing Dependencies

| Package | Version | Role |
| :--- | :--- | :--- |
| `tsx` | `^4.19.2` | TypeScript execution & hot-reload watcher (`tsx watch src/server.ts`) |
| `typescript` | `^5.6.3` | Compiles `src/` & `tests/` (`outDir: ./dist`) |
| `vitest` | `^2.1.4` | Test runner (`environment: 'node'`, `fileParallelism: false`) |
| `supertest` | `^7.0.0` | HTTP assertion library for Express API integration testing |
| `@types/express`, `@types/cors`, `@types/node`, `@types/supertest` | Latest matching | TypeScript definitions |

### Storage Layer (`backend/src/data/storage.ts`)

- Uses Node.js built-in modules (`fs`, `path`, `crypto`).
- Reads and writes synchronously to `backend/src/data/db.json` (`readDb`, `writeDb`).
- Provides `setDbFilePath`, `getDbFilePath`, and `resetDbFilePath` hooks so test suites can run against a temporary copy of `db.json` without mutating seed data.
- Provides `generateId(prefix)` using `Date.now()` + 4 random hex bytes (`crypto.randomBytes(4).toString('hex')`).

---

## 4. Architecture & Project Rules (`AGENT.md`)

1. **Strict TypeScript Only:** No `.js`/`.jsx` logic source files (only `postcss.config.js` exists as config); avoid `any`.
2. **Prohibited Libraries:**
   - No external databases or ORMs (PostgreSQL, MySQL, MongoDB, SQLite, Prisma, TypeORM, Mongoose, etc.).
   - No WebSocket / realtime packages (`socket.io`, `ws`, etc.).
   - No auth libraries (JWT, Passport, Bcrypt, NextAuth, Clerk, Firebase Auth, etc.).
3. **Layered Structure:**
   - **Backend:** `server.ts` -> `app.ts` -> `routes/` -> `services/` -> `data/storage.ts` -> `data/db.json`.
   - **Frontend:** `main.tsx` -> `App.tsx` -> `pages/CalendarPage.tsx` -> `components/{layout,calendar}/` + `api/calendarApi.ts` + `utils/dateUtils.ts`.
