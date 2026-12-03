import fs from 'node:fs';
import path from 'node:path';

const EMPTY = { appointments: [], attendees: [] };

function dbFile() {
  return process.env.DB_FILE || path.join(process.cwd(), 'data', 'db.json');
}

export function readDb() {
  try {
    const raw = fs.readFileSync(dbFile(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      appointments: Array.isArray(parsed.appointments) ? parsed.appointments : [],
      attendees: Array.isArray(parsed.attendees) ? parsed.attendees : []
    };
  } catch {
    return { ...EMPTY, appointments: [], attendees: [] };
  }
}

export function writeDb(db) {
  const file = dbFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(db, null, 2));
}
