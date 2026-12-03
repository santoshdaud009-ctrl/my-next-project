import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, randomBytes } from 'node:crypto';
import { readDb, writeDb } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, '..', 'dist');

const makeCode = () => randomBytes(3).toString('hex').toUpperCase();
const clean = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function withCounts(db) {
  return db.appointments
    .map((appointment) => ({
      ...appointment,
      checkedIn: db.attendees.filter((a) => a.appointmentId === appointment.id).length
    }))
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  // All appointments, soonest first, with their checked-in counts.
  app.get('/api/appointments', (_req, res) => {
    res.json({ appointments: withCounts(readDb()) });
  });

  // Create an appointment that people can check in to.
  app.post('/api/appointments', (req, res) => {
    const body = req.body ?? {};
    const title = clean(body.title, 120);
    const date = body.date;
    if (!title) return res.status(400).json({ error: 'An appointment title is required.' });
    if (!date || Number.isNaN(Date.parse(date))) {
      return res.status(400).json({ error: 'A valid date and time is required.' });
    }

    const db = readDb();
    const appointment = {
      id: randomUUID(),
      code: makeCode(),
      title,
      date: new Date(date).toISOString(),
      location: clean(body.location, 160),
      host: clean(body.host, 80),
      description: clean(body.description, 500),
      createdAt: new Date().toISOString()
    };
    db.appointments.push(appointment);
    writeDb(db);
    res.status(201).json({ appointment: { ...appointment, checkedIn: 0 } });
  });

  // One appointment plus everybody who has checked in.
  app.get('/api/appointments/:id', (req, res) => {
    const db = readDb();
    const appointment = db.appointments.find((a) => a.id === req.params.id);
    if (!appointment) return res.status(404).json({ error: 'Appointment not found.' });

    const attendees = db.attendees
      .filter((a) => a.appointmentId === appointment.id)
      .sort((a, b) => new Date(a.checkedInAt) - new Date(b.checkedInAt));

    res.json({ appointment: { ...appointment, checkedIn: attendees.length }, attendees });
  });

  // Someone arrives and records their attendance.
  app.post('/api/appointments/:id/attendees', (req, res) => {
    const db = readDb();
    const appointment = db.appointments.find((a) => a.id === req.params.id);
    if (!appointment) return res.status(404).json({ error: 'Appointment not found.' });

    const body = req.body ?? {};
    const name = clean(body.name, 80);
    if (!name) return res.status(400).json({ error: 'Please enter your name to check in.' });

    const existing = db.attendees.find(
      (a) => a.appointmentId === appointment.id && a.name.toLowerCase() === name.toLowerCase()
    );
    if (existing) return res.json({ attendee: existing, duplicate: true });

    const attendee = {
      id: randomUUID(),
      appointmentId: appointment.id,
      name,
      email: clean(body.email, 120),
      note: clean(body.note, 200),
      checkedInAt: new Date().toISOString()
    };
    db.attendees.push(attendee);
    writeDb(db);
    res.status(201).json({ attendee, duplicate: false });
  });

  // Undo a check-in.
  app.delete('/api/appointments/:id/attendees/:attendeeId', (req, res) => {
    const db = readDb();
    const before = db.attendees.length;
    db.attendees = db.attendees.filter(
      (a) => !(a.appointmentId === req.params.id && a.id === req.params.attendeeId)
    );
    if (db.attendees.length === before) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }
    writeDb(db);
    res.json({ ok: true });
  });

  app.delete('/api/appointments/:id', (req, res) => {
    const db = readDb();
    const before = db.appointments.length;
    db.appointments = db.appointments.filter((a) => a.id !== req.params.id);
    if (db.appointments.length === before) {
      return res.status(404).json({ error: 'Appointment not found.' });
    }
    db.attendees = db.attendees.filter((a) => a.appointmentId !== req.params.id);
    writeDb(db);
    res.json({ ok: true });
  });

  // Serve the built client and let client-side routes fall back to index.html.
  const indexFile = path.join(DIST_DIR, 'index.html');
  app.use(express.static(DIST_DIR));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
    if (!fs.existsSync(indexFile)) return next();
    res.sendFile(indexFile);
  });

  app.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });

  return app;
}
