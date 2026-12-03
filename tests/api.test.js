import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'attendance-test-'));
process.env.DB_FILE = path.join(tmpDir, 'db.json');

const { createApp } = await import('../server/app.js');

const server = createApp().listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

test.after(() => {
  server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const json = (url, options) =>
  fetch(base + url, {
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options
  });

async function createAppointment(overrides = {}) {
  const res = await json('/api/appointments', {
    method: 'POST',
    body: JSON.stringify({
      title: 'Design review',
      date: '2030-05-04T09:30:00.000Z',
      location: 'Room 4B',
      host: 'Ava Patel',
      ...overrides
    })
  });
  assert.equal(res.status, 201);
  return (await res.json()).appointment;
}

test('rejects an appointment without a title', async () => {
  const res = await json('/api/appointments', {
    method: 'POST',
    body: JSON.stringify({ title: '   ', date: '2030-05-04T09:30:00.000Z' })
  });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /title/i);
});

test('rejects an appointment with an invalid date', async () => {
  const res = await json('/api/appointments', {
    method: 'POST',
    body: JSON.stringify({ title: 'Sync', date: 'not-a-date' })
  });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /date/i);
});

test('creates an appointment that appears in the list with zero attendance', async () => {
  const appointment = await createAppointment({ title: 'Weekly sync' });
  assert.ok(appointment.id);
  assert.equal(appointment.code.length, 6);

  const list = await (await json('/api/appointments')).json();
  const found = list.appointments.find((a) => a.id === appointment.id);
  assert.equal(found.title, 'Weekly sync');
  assert.equal(found.checkedIn, 0);
});

test('records attendance and exposes it with a timestamp', async () => {
  const appointment = await createAppointment();

  const res = await json(`/api/appointments/${appointment.id}/attendees`, {
    method: 'POST',
    body: JSON.stringify({ name: 'Jordan Lee', email: 'jordan@example.com', note: 'Arrived late' })
  });
  assert.equal(res.status, 201);
  const { attendee, duplicate } = await res.json();
  assert.equal(duplicate, false);
  assert.equal(attendee.name, 'Jordan Lee');
  assert.ok(!Number.isNaN(Date.parse(attendee.checkedInAt)));

  const detail = await (await json(`/api/appointments/${appointment.id}`)).json();
  assert.equal(detail.attendees.length, 1);
  assert.equal(detail.attendees[0].email, 'jordan@example.com');
  assert.equal(detail.appointment.checkedIn, 1);

  const list = await (await json('/api/appointments')).json();
  assert.equal(list.appointments.find((a) => a.id === appointment.id).checkedIn, 1);
});

test('a repeat check-in does not duplicate the attendance record', async () => {
  const appointment = await createAppointment();
  const url = `/api/appointments/${appointment.id}/attendees`;

  await json(url, { method: 'POST', body: JSON.stringify({ name: 'Sam Rivera' }) });
  const again = await json(url, { method: 'POST', body: JSON.stringify({ name: '  sam rivera ' }) });
  assert.equal(again.status, 200);
  const payload = await again.json();
  assert.equal(payload.duplicate, true);

  const detail = await (await json(`/api/appointments/${appointment.id}`)).json();
  assert.equal(detail.attendees.length, 1);
});

test('requires a name to check in', async () => {
  const appointment = await createAppointment();
  const res = await json(`/api/appointments/${appointment.id}/attendees`, {
    method: 'POST',
    body: JSON.stringify({ name: '   ' })
  });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /name/i);
});

test('unknown appointment returns 404 for check-in and detail', async () => {
  const checkIn = await json('/api/appointments/does-not-exist/attendees', {
    method: 'POST',
    body: JSON.stringify({ name: 'Ghost' })
  });
  assert.equal(checkIn.status, 404);

  const detail = await json('/api/appointments/does-not-exist');
  assert.equal(detail.status, 404);
});

test('a check-in can be undone', async () => {
  const appointment = await createAppointment();
  const res = await json(`/api/appointments/${appointment.id}/attendees`, {
    method: 'POST',
    body: JSON.stringify({ name: 'Riley Chen' })
  });
  const { attendee } = await res.json();

  const removed = await json(`/api/appointments/${appointment.id}/attendees/${attendee.id}`, {
    method: 'DELETE'
  });
  assert.equal(removed.status, 200);

  const detail = await (await json(`/api/appointments/${appointment.id}`)).json();
  assert.equal(detail.attendees.length, 0);
});

test('deleting an appointment removes its attendance records', async () => {
  const appointment = await createAppointment();
  await json(`/api/appointments/${appointment.id}/attendees`, {
    method: 'POST',
    body: JSON.stringify({ name: 'Casey Kim' })
  });

  const removed = await json(`/api/appointments/${appointment.id}`, { method: 'DELETE' });
  assert.equal(removed.status, 200);

  const detail = await json(`/api/appointments/${appointment.id}`);
  assert.equal(detail.status, 404);
});
