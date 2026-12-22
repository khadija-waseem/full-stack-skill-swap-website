import React, { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ModalDialog } from '../components/ModalDialog';
import { SegmentedFilter } from '../components/SegmentedFilter';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';
import { apiRequest } from '../utils/api';

type AdminTab = 'users' | 'resets' | 'reports' | 'tickets';

interface PasswordResetRequest {
  id: number;
  userId: number;
  name: string;
  email: string;
  expiresAt: number;
  attempts: number;
  createdAt: number;
}

export const AdminPage: React.FC = () => {
  const {
    currentUser,
    adminUsers,
    adminReports,
    adminTickets,
    adminToggleUser,
    adminToggleVerified,
    adminResolveReport,
    adminRespondTicket,
    addToast,
  } = useSkillSwap();
  useDocumentTitle('Administrator Console');

  const [tab, setTab] = useState<AdminTab>('users');
  const [reportId, setReportId] = useState<number | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [deactivate, setDeactivate] = useState(false);

  const [ticketId, setTicketId] = useState<number | null>(null);
  const [ticketStatus, setTicketStatus] = useState('resolved');
  const [adminReply, setAdminReply] = useState('');

  const [resetRequests, setResetRequests] = useState<PasswordResetRequest[]>([]);
  const [issuedReset, setIssuedReset] = useState<{ code: string; email: string; name: string; expiresAt: number } | null>(null);

  const loadResetRequests = useCallback(async () => {
    try {
      const res = await apiRequest<{ requests: PasswordResetRequest[] }>('/api/admin/password-resets');
      setResetRequests(res.requests);
    } catch {
      // Ignore silent refresh error
    }
  }, []);

  useEffect(() => {
    if (currentUser?.role === 'admin' && tab === 'resets') {
      void loadResetRequests();
    }
  }, [currentUser?.role, tab, loadResetRequests]);

  if (currentUser?.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  const handleIssueCode = async (userId: number) => {
    try {
      const res = await apiRequest<{ code: string; email: string; name: string; expiresAt: number }>(
        `/api/admin/users/${userId}/issue-reset-code`,
        { method: 'POST' }
      );
      setIssuedReset(res);
      void loadResetRequests();
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Unable to generate reset code.', 'danger');
    }
  };

  const pendingReports = adminReports.filter((r) => r.status === 'pending').length;
  const openTickets = adminTickets.filter((t) => t.status !== 'resolved').length;

  return (
    <div className="py-2">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h1 className="h2 fw-bold mb-1">Administrator Console</h1>
          <p className="text-muted mb-0">
            Manage community members, password reset requests, safety reports, and support tickets.
          </p>
        </div>
        <SegmentedFilter<AdminTab>
          ariaLabel="Administrator console sections"
          value={tab}
          onChange={setTab}
          options={[
            { key: 'users', label: `Users (${adminUsers.length})` },
            { key: 'resets', label: `Resets (${resetRequests.length})` },
            { key: 'reports', label: `Reports (${pendingReports})` },
            { key: 'tickets', label: `Support (${openTickets})` },
          ]}
        />
      </div>

      {tab === 'users' && (
        <div className="ss-card table-responsive">
          <table className="table align-middle mb-0">
            <thead>
              <tr className="small text-muted">
                <th>Member</th>
                <th>Skills</th>
                <th>Verified</th>
                <th>Status</th>
                <th className="text-end">Action</th>
              </tr>
            </thead>
            <tbody>
              {adminUsers.length ? (
                adminUsers.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.name}</strong>
                      <div className="small text-muted">{u.email}</div>
                    </td>
                    <td className="small ss-mono">
                      {u.teach.length}T / {u.learn.length}L
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary"
                        onClick={() => void adminToggleVerified(u.id)}
                      >
                        {u.emailVerified ? 'Verified' : 'Verify'}
                      </button>
                    </td>
                    <td className={`small fw-semibold ${u.active ? 'text-success' : 'text-danger'}`}>
                      {u.active ? 'Active' : 'Deactivated'}
                    </td>
                    <td className="text-end">
                      <div className="d-inline-flex gap-2">
                        {u.active && (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => void handleIssueCode(u.id)}
                          >
                            Reset Code
                          </button>
                        )}
                        <button
                          type="button"
                          className={`btn btn-sm btn-outline-${u.active ? 'danger' : 'success'}`}
                          onClick={() => void adminToggleUser(u.id)}
                        >
                          {u.active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="small text-muted text-center py-4">
                    No other members have registered yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'resets' && (
        <div className="ss-card">
          <div className="d-flex justify-content-between align-items-center mb-3">
            <h2 className="h6 fw-bold mb-0">Active Password Reset Requests</h2>
            <button
              type="button"
              className="btn-ss-outline btn-sm"
              onClick={() => void loadResetRequests()}
            >
              Refresh
            </button>
          </div>
          {resetRequests.length ? (
            resetRequests.map((req) => (
              <div
                key={req.id}
                className="p-3 border rounded-3 mb-2 d-flex flex-wrap justify-content-between align-items-center gap-2"
              >
                <div>
                  <strong className="d-block">{req.name}</strong>
                  <div className="small text-muted">{req.email}</div>
                  <div className="small text-muted ss-mono">
                    Expires {new Date(req.expiresAt).toLocaleTimeString()} · Attempts: {req.attempts}/5
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-ss-primary btn-sm"
                  onClick={() => void handleIssueCode(req.userId)}
                >
                  Generate One-Time Code
                </button>
              </div>
            ))
          ) : (
            <p className="small text-muted mb-0">No active password reset requests right now.</p>
          )}
        </div>
      )}

      {tab === 'reports' && (
        <div className="ss-card">
          {adminReports.length ? (
            adminReports.map((r) => (
              <div key={r.id} className="p-3 border rounded-3 mb-2">
                <div className="d-flex justify-content-between">
                  <strong>
                    {r.reason} — {r.reportedUserName}
                  </strong>
                  <span className="small ss-mono">{r.status}</span>
                </div>
                <p className="small text-secondary mb-2">{r.details}</p>
                <button
                  type="button"
                  className="btn-ss-outline btn-sm"
                  onClick={() => {
                    setReportId(r.id);
                    setAdminNote(r.adminNote || '');
                    setDeactivate(false);
                  }}
                >
                  Resolve Case
                </button>
              </div>
            ))
          ) : (
            <p className="small text-muted mb-0">No reports.</p>
          )}
        </div>
      )}

      {tab === 'tickets' && (
        <div className="ss-card">
          {adminTickets.length ? (
            adminTickets.map((t) => (
              <div key={t.id} className="p-3 border rounded-3 mb-2">
                <div className="d-flex justify-content-between">
                  <strong>{t.subject}</strong>
                  <span className="small ss-mono">{t.status}</span>
                </div>
                <div className="small text-muted mb-1">
                  {t.userName} <span aria-hidden="true">·</span> {t.category}
                </div>
                <p className="small mb-2">{t.message}</p>
                <button
                  type="button"
                  className="btn-ss-primary btn-sm"
                  onClick={() => {
                    setTicketId(t.id);
                    setTicketStatus('resolved');
                    setAdminReply(t.adminReply || '');
                  }}
                >
                  Respond
                </button>
              </div>
            ))
          ) : (
            <p className="small text-muted mb-0">No tickets.</p>
          )}
        </div>
      )}

      <ModalDialog
        isOpen={Boolean(issuedReset)}
        title="One-Time Password Reset Code"
        onClose={() => setIssuedReset(null)}
        onConfirm={() => setIssuedReset(null)}
        confirmLabel="Done"
      >
        {issuedReset && (
          <div className="d-grid gap-2">
            <p className="small text-secondary mb-1">
              Share this one-time code privately with <strong>{issuedReset.name}</strong> ({issuedReset.email}):
            </p>
            <div className="p-3 bg-light border rounded text-center ss-mono h3 fw-bold mb-1">
              {issuedReset.code}
            </div>
            <p className="small text-muted mb-0">
              Expires at {new Date(issuedReset.expiresAt).toLocaleTimeString()} (15 minutes). Generating a new code invalidates the previous one.
            </p>
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        isOpen={reportId !== null}
        title="Resolve Report"
        onClose={() => setReportId(null)}
        onConfirm={() => {
          if (reportId !== null) void adminResolveReport(reportId, adminNote, deactivate);
          setReportId(null);
        }}
        confirmLabel="Take Action"
      >
        <div className="d-grid gap-3">
          <div>
            <label htmlFor="adminRepNote" className="form-label small fw-semibold">
              Moderation Note
            </label>
            <textarea
              id="adminRepNote"
              className="form-control"
              rows={3}
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
            />
          </div>
          <label className="small text-danger d-flex gap-2 align-items-center">
            <input
              type="checkbox"
              checked={deactivate}
              onChange={(e) => setDeactivate(e.target.checked)}
            />
            <span>Deactivate reported account</span>
          </label>
        </div>
      </ModalDialog>

      <ModalDialog
        isOpen={ticketId !== null}
        title="Respond to Support Ticket"
        onClose={() => setTicketId(null)}
        onConfirm={() => {
          if (ticketId !== null) void adminRespondTicket(ticketId, ticketStatus, adminReply);
          setTicketId(null);
        }}
        confirmLabel="Send Reply"
      >
        <div className="d-grid gap-3">
          <div>
            <label htmlFor="adminTStatus" className="form-label small fw-semibold">
              Status
            </label>
            <select
              id="adminTStatus"
              className="form-select"
              value={ticketStatus}
              onChange={(e) => setTicketStatus(e.target.value)}
            >
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>
          <div>
            <label htmlFor="adminTReply" className="form-label small fw-semibold">
              Reply to User
            </label>
            <textarea
              id="adminTReply"
              className="form-control"
              rows={3}
              value={adminReply}
              onChange={(e) => setAdminReply(e.target.value)}
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
