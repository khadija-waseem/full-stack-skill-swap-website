import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const CalendarPage: React.FC = () => {
  const { sessions } = useSkillSwap();
  useDocumentTitle('Learning Calendar');

  const today = new Date();
  const [calMonth, setCalMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(today.toISOString().slice(0, 10));

  const year = calMonth.getFullYear();
  const month = calMonth.getMonth();
  const firstDow = new Date(year, month, 1).getDay();
  const offset = firstDow === 0 ? 6 : firstDow - 1;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: Array<{ ds: string; num: number; inMonth: boolean }> = [];
  for (let i = offset - 1; i >= 0; i -= 1) {
    const d = new Date(year, month, -i);
    cells.push({ ds: d.toISOString().slice(0, 10), num: d.getDate(), inMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const dt = new Date(year, month, d);
    cells.push({ ds: dt.toISOString().slice(0, 10), num: d, inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    const dt = new Date(year, month + 1, cells.length - (offset + daysInMonth) + 1);
    cells.push({ ds: dt.toISOString().slice(0, 10), num: dt.getDate(), inMonth: false });
  }

  const daySessions = sessions.filter((s) => s.date === selectedDate);

  return (
    <div className="py-2">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h1 className="h2 fw-bold mb-1">Learning Calendar</h1>
          <p className="text-muted mb-0">View upcoming sessions and inspect available weekdays.</p>
        </div>
        <div className="d-flex align-items-center gap-2">
          <button
            type="button"
            className="btn-ss-outline btn-sm"
            aria-label="Previous month"
            onClick={() => setCalMonth(new Date(year, month - 1, 1))}
          >
            <i className="bi bi-chevron-left" aria-hidden="true" />
          </button>
          <span className="fw-bold ss-mono px-2">
            {calMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </span>
          <button
            type="button"
            className="btn-ss-outline btn-sm"
            aria-label="Next month"
            onClick={() => setCalMonth(new Date(year, month + 1, 1))}
          >
            <i className="bi bi-chevron-right" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="row g-4">
        <div className="col-lg-8">
          <div className="ss-card p-3">
            <div className="ss-cal-grid" role="grid" aria-label="Monthly session schedule">
              {WEEKDAYS.map((day) => (
                <div key={day} className="ss-cal-head" role="columnheader">
                  {day}
                </div>
              ))}
              {cells.map((c) => {
                const evs = sessions.filter((s) => s.date === c.ds);
                return (
                  <button
                    key={c.ds}
                    type="button"
                    className={`ss-cal-cell ${c.inMonth ? '' : 'outside'} ${
                      selectedDate === c.ds ? 'selected' : ''
                    }`}
                    onClick={() => setSelectedDate(c.ds)}
                    aria-pressed={selectedDate === c.ds}
                  >
                    <span className="small fw-bold ss-mono">{c.num}</span>
                    {evs.slice(0, 2).map((ev) => (
                      <div key={ev.id} className={`ss-cal-event ${ev.status}`}>
                        {ev.time} {ev.skill}
                      </div>
                    ))}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="col-lg-4">
          <section className="ss-card h-100" aria-labelledby="cal-day-heading">
            <h2 id="cal-day-heading" className="h5 fw-bold ss-mono mb-3">
              {selectedDate}
            </h2>
            {daySessions.length ? (
              daySessions.map((s) => (
                <div key={s.id} className="p-3 border rounded-3 mb-2">
                  <strong>{s.skill}</strong>{' '}
                  <span className="small ss-mono text-muted">
                    {s.time} ({s.durationMins || 60}m)
                  </span>
                  <div className="small text-muted">
                    {s.role === 'teach' ? 'Teaching' : 'Learning from'} {s.partner.name}{' '}
                    <span aria-hidden="true">·</span> {s.status}
                  </div>
                </div>
              ))
            ) : (
              <p className="small text-muted">No sessions scheduled on this date.</p>
            )}
            <Link to="/matches" className="btn-ss-primary btn-sm mt-2">
              Schedule New Session
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
};
