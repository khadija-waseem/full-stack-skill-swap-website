import React, { useState } from 'react';
import { PasswordInput } from '../components/PasswordInput';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';

export const SettingsPage: React.FC = () => {
  const {
    currentUser,
    updatePrivacy,
    updateNotificationPrefs,
    updatePassword,
    blockedUsers,
    unblockUser,
    resetDemoData,
  } = useSkillSwap();
  useDocumentTitle('Privacy & Account Settings');

  const [privacy, setPrivacy] = useState(
    currentUser?.privacy || {
      showBio: true,
      showAvailability: true,
      showReviews: true,
      showOnlineStatus: true,
    }
  );
  const [prefs, setPrefs] = useState(
    currentUser?.notificationPrefs || {
      sessionRequests: true,
      sessionUpdates: true,
      messages: true,
      approachingReminders: true,
      credits: true,
      reviews: true,
    }
  );

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwError, setPwError] = useState('');

  if (!currentUser) return null;

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (!currentPassword) {
      setPwError('Current password is required.');
      return;
    }
    if (newPassword.length < 6) {
      setPwError('New password must be at least 6 characters.');
      return;
    }
    try {
      await updatePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Unable to update password.');
    }
  };

  return (
    <div className="py-2">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <h1 className="h2 fw-bold mb-0">Privacy &amp; Account Settings</h1>
        {currentUser.role === 'admin' && (
          <button type="button" className="btn-ss-outline btn-sm" onClick={() => void resetDemoData()}>
            Reset Seed Dataset
          </button>
        )}
      </div>

      <div className="row g-4">
        <div className="col-lg-6">
          <section className="ss-card mb-4" aria-labelledby="vis-heading">
            <h2 id="vis-heading" className="h5 fw-bold mb-3">
              Profile Visibility
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updatePrivacy(privacy);
              }}
              className="d-grid gap-2"
            >
              {(
                [
                  ['showBio', 'Show introduction bio'],
                  ['showAvailability', 'Show available days & times'],
                  ['showReviews', 'Show received reviews'],
                  ['showOnlineStatus', 'Show online/offline status'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="form-check form-switch">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    checked={privacy[key]}
                    onChange={(e) => setPrivacy((p) => ({ ...p, [key]: e.target.checked }))}
                  />
                  <span className="form-check-label small">{label}</span>
                </label>
              ))}
              <button type="submit" className="btn-ss-primary btn-sm mt-2" style={{ width: 'fit-content' }}>
                Save Visibility
              </button>
            </form>
          </section>

          <section className="ss-card" aria-labelledby="pw-heading">
            <h2 id="pw-heading" className="h5 fw-bold mb-3">
              Update Password
            </h2>
            {pwError && (
              <div className="alert alert-danger small" role="alert">
                {pwError}
              </div>
            )}
            <form onSubmit={handlePasswordSubmit} noValidate className="d-grid gap-2">
              <div>
                <label htmlFor="curPw" className="form-label small fw-semibold">
                  Current Password
                </label>
                <PasswordInput
                  id="curPw"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
              </div>
              <div>
                <label htmlFor="newPw" className="form-label small fw-semibold">
                  New Password
                </label>
                <PasswordInput
                  id="newPw"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  required
                  autoComplete="new-password"
                />
              </div>
              <button type="submit" className="btn-ss-primary btn-sm mt-1" style={{ width: 'fit-content' }}>
                Update Password
              </button>
            </form>
          </section>
        </div>

        <div className="col-lg-6">
          <section className="ss-card mb-4" aria-labelledby="notif-pref-heading">
            <h2 id="notif-pref-heading" className="h5 fw-bold mb-3">
              Notification Preferences
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateNotificationPrefs(prefs);
              }}
              className="d-grid gap-2"
            >
              {(
                [
                  ['sessionRequests', 'New session requests'],
                  ['sessionUpdates', 'Session status updates'],
                  ['messages', 'New messages'],
                  ['approachingReminders', 'Upcoming session reminders'],
                  ['credits', 'Credit earned/spent updates'],
                  ['reviews', 'New reviews received'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="form-check form-switch">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    checked={prefs[key]}
                    onChange={(e) => setPrefs((p) => ({ ...p, [key]: e.target.checked }))}
                  />
                  <span className="form-check-label small">{label}</span>
                </label>
              ))}
              <button type="submit" className="btn-ss-primary btn-sm mt-2" style={{ width: 'fit-content' }}>
                Save Preferences
              </button>
            </form>
          </section>

          <section className="ss-card" aria-labelledby="blocked-heading">
            <h2 id="blocked-heading" className="h5 fw-bold mb-3">
              Blocked Users
            </h2>
            {blockedUsers.length ? (
              blockedUsers.map((u) => (
                <div key={u.id} className="d-flex justify-content-between align-items-center py-2 border-top">
                  <span className="small fw-semibold">{u.name}</span>
                  <button
                    type="button"
                    className="btn-ss-outline btn-sm"
                    onClick={() => unblockUser(u.id)}
                  >
                    Unblock
                  </button>
                </div>
              ))
            ) : (
              <p className="small text-muted mb-0">No blocked accounts.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
