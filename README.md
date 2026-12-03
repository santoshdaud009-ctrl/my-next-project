# Rollcall — appointments & attendance

Create an appointment, share its link, and let people record their attendance when they arrive.

Live app: https://ybk8vrhuia.dev.onappjet.com

## What it does

- **Create an appointment** with a title, date & time, location, host and notes.
- **Share the check-in link** (`…/#/a/<appointment-id>`) with the people you expect.
- **People check in** by entering their name (email and a short note are optional). Each check-in is stored with a timestamp and shows up instantly in the attendee list.
- **Repeat check-ins are safe** — the same name at the same appointment is not recorded twice.
- **Attendance is visible live**: the counter shows how many people have arrived, and a check-in can be undone or the appointment deleted.

## Stack

| Layer | Choice |
| --- | --- |
| API | Express 5 (`server/app.js`), JSON file store (`server/db.js`) |
| UI | React 19 + Vite 8 (`src/`) |
| Serving | One Node process serves the built client and the API on `0.0.0.0:$PORT` |
| Container | `node:26-alpine`, non-root user, port 3000 |

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Health probe |
| `GET` | `/api/appointments` | All appointments with checked-in counts |
| `POST` | `/api/appointments` | Create an appointment (`title`, `date` required) |
| `GET` | `/api/appointments/:id` | One appointment plus its attendees |
| `POST` | `/api/appointments/:id/attendees` | Check in (`name` required) |
| `DELETE` | `/api/appointments/:id/attendees/:attendeeId` | Undo a check-in |
| `DELETE` | `/api/appointments/:id` | Delete an appointment and its attendance |

## Development

```bash
npm install
npm run dev      # Vite dev server on :5173, proxying /api to :3000
npm start        # after npm run build: server on :3000
npm test         # API tests (node:test)
npm run build    # production client build into dist/
```

## Data storage

Attendance is persisted to `data/db.json` (override with the `DB_FILE` environment variable, as the tests do).
On the current hosting plan the filesystem is ephemeral, so records are reset when the app is redeployed;
attach a persistent disk or swap in a database if the data must survive deployments.
