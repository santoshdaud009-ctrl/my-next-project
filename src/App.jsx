import { useCallback, useEffect, useState } from 'react';

async function request(url, options) {
  const res = await fetch(url, {
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) throw new Error(data?.error || 'Something went wrong. Please try again.');
  return data;
}

const api = {
  list: () => request('/api/appointments').then((d) => d.appointments),
  get: (id) => request(`/api/appointments/${id}`),
  create: (body) => request('/api/appointments', { method: 'POST', body: JSON.stringify(body) }),
  checkIn: (id, body) =>
    request(`/api/appointments/${id}/attendees`, { method: 'POST', body: JSON.stringify(body) }),
  removeAttendee: (id, attendeeId) =>
    request(`/api/appointments/${id}/attendees/${attendeeId}`, { method: 'DELETE' }),
  removeAppointment: (id) => request(`/api/appointments/${id}`, { method: 'DELETE' })
};

const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

const formatDateTime = (iso) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function dayTag(iso) {
  const date = new Date(iso);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
  if (date < new Date(today.toDateString())) return 'Past';
  return null;
}

function useRoute() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const match = hash.match(/^#\/a\/([A-Za-z0-9-]+)/);
  return { appointmentId: match ? match[1] : null };
}

export default function App() {
  const { appointmentId } = useRoute();
  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#/">
          <span className="brand-mark" aria-hidden="true">✓</span>
          <span>
            <strong>Rollcall</strong>
            <small>appointments &amp; attendance</small>
          </span>
        </a>
        <a className="ghost-link" href="#/">
          All appointments
        </a>
      </header>
      <main>{appointmentId ? <DetailPage id={appointmentId} /> : <ListPage />}</main>
      <footer className="foot">Everyone checks in from the same link — no accounts needed.</footer>
    </div>
  );
}

function ListPage() {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  const load = useCallback(async () => {
    try {
      setAppointments(await api.list());
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function copyLink(id) {
    const link = `${window.location.origin}${window.location.pathname}#/a/${id}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(id);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      window.prompt('Copy this check-in link:', link);
    }
  }

  async function remove(id) {
    if (!window.confirm('Delete this appointment and its attendance list?')) return;
    await api.removeAppointment(id);
    load();
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Appointments</h1>
        <p>Create a meeting, share the check-in link, and watch who arrives.</p>
      </div>

      <div className="columns">
        <CreateForm onCreated={load} />

        <section className="card list-card">
          <div className="card-head">
            <h2>Upcoming &amp; recent</h2>
            <span className="pill">{appointments.length}</span>
          </div>

          {error && <p className="alert error">{error}</p>}
          {loading && <p className="muted">Loading appointments…</p>}

          {!loading && appointments.length === 0 && (
            <div className="empty">
              <p>No appointments yet.</p>
              <p className="muted">Create the first one and people can start checking in.</p>
            </div>
          )}

          <ul className="appointment-list">
            {appointments.map((appointment) => {
              const tag = dayTag(appointment.date);
              return (
                <li key={appointment.id} className="appointment">
                  <div className="appointment-main">
                    <div className="appointment-title">
                      <h3>{appointment.title}</h3>
                      {tag && <span className={`tag ${tag === 'Past' ? 'tag-muted' : ''}`}>{tag}</span>}
                    </div>
                    <p className="meta">
                      {formatDateTime(appointment.date)}
                      {appointment.location ? ` · ${appointment.location}` : ''}
                    </p>
                    <p className="meta">
                      {appointment.host ? `Hosted by ${appointment.host} · ` : ''}
                      <strong>{appointment.checkedIn}</strong> checked in
                    </p>
                  </div>
                  <div className="appointment-actions">
                    <a className="button" href={`#/a/${appointment.id}`}>
                      Check in
                    </a>
                    <button type="button" className="button subtle" onClick={() => copyLink(appointment.id)}>
                      {copied === appointment.id ? 'Link copied' : 'Copy link'}
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      title="Delete appointment"
                      aria-label={`Delete ${appointment.title}`}
                      onClick={() => remove(appointment.id)}
                    >
                      ×
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

function CreateForm({ onCreated }) {
  const [form, setForm] = useState({
    title: '',
    date: defaultDate(),
    location: '',
    host: '',
    description: ''
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function update(key) {
    return (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.create({ ...form, date: new Date(form.date).toISOString() });
      setForm({ title: '', date: defaultDate(), location: '', host: '', description: '' });
      await onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card">
      <div className="card-head">
        <h2>New appointment</h2>
      </div>
      <form onSubmit={submit} className="stack">
        <label>
          <span>Title</span>
          <input
            value={form.title}
            onChange={update('title')}
            placeholder="Team stand-up"
            required
            maxLength={120}
          />
        </label>
        <label>
          <span>Date &amp; time</span>
          <input type="datetime-local" value={form.date} onChange={update('date')} required />
        </label>
        <label>
          <span>Location <em>(optional)</em></span>
          <input value={form.location} onChange={update('location')} placeholder="Room 4B" maxLength={160} />
        </label>
        <label>
          <span>Host <em>(optional)</em></span>
          <input value={form.host} onChange={update('host')} placeholder="Ava Patel" maxLength={80} />
        </label>
        <label>
          <span>Notes <em>(optional)</em></span>
          <textarea
            value={form.description}
            onChange={update('description')}
            rows={2}
            placeholder="Bring your laptop"
            maxLength={500}
          />
        </label>
        {error && <p className="alert error">{error}</p>}
        <button type="submit" className="button primary" disabled={saving}>
          {saving ? 'Creating…' : 'Create appointment'}
        </button>
      </form>
    </section>
  );
}

function DetailPage({ id }) {
  const [appointment, setAppointment] = useState(null);
  const [attendees, setAttendees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', note: '' });
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.get(id);
      setAppointment(data.appointment);
      setAttendees(data.attendees);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function checkIn(event) {
    event.preventDefault();
    setChecking(true);
    setError('');
    try {
      const data = await api.checkIn(id, form);
      setFlash({
        kind: data.duplicate ? 'info' : 'success',
        text: data.duplicate
          ? `${data.attendee.name}, you are already checked in at ${formatTime(data.attendee.checkedInAt)}.`
          : `Thanks ${data.attendee.name} — attendance recorded at ${formatTime(data.attendee.checkedInAt)}.`
      });
      setForm({ name: '', email: '', note: '' });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setChecking(false);
    }
  }

  async function removeAttendee(attendeeId) {
    await api.removeAttendee(id, attendeeId);
    load();
  }

  if (loading) {
    return (
      <div className="page">
        <p className="muted">Loading appointment…</p>
      </div>
    );
  }

  if (!appointment) {
    return (
      <div className="page">
        <p className="alert error">{error || 'Appointment not found.'}</p>
        <a className="button" href="#/">
          Back to appointments
        </a>
      </div>
    );
  }

  return (
    <div className="page">
      <a className="back" href="#/">
        ← All appointments
      </a>

      <section className="card hero">
        <div className="hero-top">
          <div>
            <div className="hero-title">
              <h1>{appointment.title}</h1>
              {dayTag(appointment.date) && <span className="tag">{dayTag(appointment.date)}</span>}
            </div>
            <p className="meta">{formatDateTime(appointment.date)}</p>
            {appointment.location && <p className="meta">📍 {appointment.location}</p>}
            {appointment.host && <p className="meta">Hosted by {appointment.host}</p>}
            {appointment.description && <p className="hero-note">{appointment.description}</p>}
          </div>
          <div className="counter">
            <strong>{attendees.length}</strong>
            <span>checked in</span>
            <small>code {appointment.code}</small>
          </div>
        </div>
      </section>

      <div className="columns">
        <section className="card">
          <div className="card-head">
            <h2>Make your attendance</h2>
          </div>
          <form onSubmit={checkIn} className="stack">
            <label>
              <span>Your name</span>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Jordan Lee"
                required
                maxLength={80}
              />
            </label>
            <label>
              <span>Email <em>(optional)</em></span>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="jordan@example.com"
                maxLength={120}
              />
            </label>
            <label>
              <span>Note <em>(optional)</em></span>
              <input
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                placeholder="Arrived late"
                maxLength={200}
              />
            </label>
            {error && <p className="alert error">{error}</p>}
            <button type="submit" className="button primary" disabled={checking}>
              {checking ? 'Checking in…' : 'I am here — check in'}
            </button>
          </form>
          {flash && <p className={`alert ${flash.kind}`}>{flash.text}</p>}
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Attendance</h2>
            <span className="pill">{attendees.length}</span>
          </div>

          {attendees.length === 0 ? (
            <div className="empty">
              <p>Nobody has checked in yet.</p>
              <p className="muted">Share this page’s link with the people you expect.</p>
            </div>
          ) : (
            <ul className="attendee-list">
              {attendees.map((attendee) => (
                <li key={attendee.id} className="attendee">
                  <span className="avatar" aria-hidden="true">{initials(attendee.name)}</span>
                  <div className="attendee-main">
                    <strong>{attendee.name}</strong>
                    <span className="meta">
                      {attendee.email ? `${attendee.email} · ` : ''}
                      {attendee.note || 'Checked in'} at {formatTime(attendee.checkedInAt)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    title="Undo check-in"
                    aria-label={`Remove ${attendee.name}`}
                    onClick={() => removeAttendee(attendee.id)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function defaultDate() {
  const now = new Date();
  now.setMinutes(now.getMinutes() + 30 - (now.getMinutes() % 15), 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}
