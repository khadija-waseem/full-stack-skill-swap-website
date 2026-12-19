import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useEscapeKey } from '../hooks/useSkillSwapHooks';
import { AvatarBadge } from './AvatarBadge';
import { StatusIndicator } from './StatusIndicator';

export const Navbar: React.FC = () => {
  const {
    currentUser,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    updateAvailabilityStatus,
    logout,
  } = useSkillSwap();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const closeAllMenus = () => {
    setMobileOpen(false);
    setWorkspaceOpen(false);
    setNotifOpen(false);
    setAccountOpen(false);
  };

  useEscapeKey(closeAllMenus, mobileOpen || workspaceOpen || notifOpen || accountOpen);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleLogout = () => {
    closeAllMenus();
    logout();
    navigate('/');
  };

  return (
    <header className="ss-navbar">
      <div className="container">
        <div className="ss-header-inner">
          {/* Zone 1: Single-line Brand */}
          <Link to={currentUser ? '/dashboard' : '/'} className="ss-brand" onClick={closeAllMenus}>
            <span className="ss-brand-mark" aria-hidden="true">
              <i className="bi bi-arrow-left-right" />
            </span>
            <span>SkillSwap</span>
          </Link>

          {/* Zone 2: Desktop Navigation Links */}
          <nav className="d-none d-lg-flex align-items-center" aria-label="Main navigation">
            {!currentUser ? (
              <ul className="ss-nav-links">
                <li>
                  <NavLink to="/" end className={({ isActive }) => `ss-nav-link ${isActive ? 'active' : ''}`}>
                    How It Works
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/support" className={({ isActive }) => `ss-nav-link ${isActive ? 'active' : ''}`}>
                    Support
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/testing" className={({ isActive }) => `ss-nav-link ${isActive ? 'active' : ''}`}>
                    QA &amp; Docs
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/login" className={({ isActive }) => `ss-nav-link ${isActive ? 'active' : ''}`}>
                    Sign In
                  </NavLink>
                </li>
              </ul>
            ) : (
              <ul className="ss-nav-links">
                <li>
                  <NavLink to="/dashboard" className={({ isActive }) => `ss-nav-link ${isActive ? 'active' : ''}`}>
                    Dashboard
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/matches" className={({ isActive }) => `ss-nav-link ${isActive ? 'active' : ''}`}>
                    Matches
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/sessions" className={({ isActive }) => `ss-nav-link ${isActive ? 'active' : ''}`}>
                    Sessions
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/messages" className={({ isActive }) => `ss-nav-link ${isActive ? 'active' : ''}`}>
                    Messages
                  </NavLink>
                </li>
                <li className="position-relative">
                  <button
                    type="button"
                    className="ss-nav-link d-inline-flex align-items-center gap-1"
                    aria-expanded={workspaceOpen}
                    onClick={() => {
                      setWorkspaceOpen((v) => !v);
                      setNotifOpen(false);
                      setAccountOpen(false);
                    }}
                  >
                    <span>Workspace</span>
                    <i className="bi bi-chevron-down small" aria-hidden="true" />
                  </button>
                  {workspaceOpen && (
                    <div
                      className="position-absolute start-0 mt-2 bg-white border shadow-sm p-2"
                      style={{ borderRadius: '12px', minWidth: '220px', zIndex: 1060 }}
                    >
                      <Link to="/skills" className="dropdown-item rounded py-2" onClick={closeAllMenus}>
                        <i className="bi bi-mortarboard me-2 text-primary" aria-hidden="true" />
                        Skill Management
                      </Link>
                      <Link to="/calendar" className="dropdown-item rounded py-2" onClick={closeAllMenus}>
                        <i className="bi bi-calendar3 me-2 text-primary" aria-hidden="true" />
                        Calendar Schedule
                      </Link>
                      <Link to="/resources" className="dropdown-item rounded py-2" onClick={closeAllMenus}>
                        <i className="bi bi-folder2-open me-2 text-primary" aria-hidden="true" />
                        Learning Resources
                      </Link>
                      <Link to="/credits" className="dropdown-item rounded py-2" onClick={closeAllMenus}>
                        <i className="bi bi-coin me-2 text-warning" aria-hidden="true" />
                        Credit History
                      </Link>
                      <Link to="/progress" className="dropdown-item rounded py-2" onClick={closeAllMenus}>
                        <i className="bi bi-trophy me-2 text-success" aria-hidden="true" />
                        Learning Progress
                      </Link>
                      <Link to="/testing" className="dropdown-item rounded py-2" onClick={closeAllMenus}>
                        <i className="bi bi-clipboard2-check me-2 text-secondary" aria-hidden="true" />
                        QA &amp; Lighthouse
                      </Link>
                      <Link to="/support" className="dropdown-item rounded py-2" onClick={closeAllMenus}>
                        <i className="bi bi-life-preserver me-2 text-secondary" aria-hidden="true" />
                        Feedback &amp; Support
                      </Link>
                      {currentUser.role === 'admin' && (
                        <>
                          <hr className="dropdown-divider my-1" />
                          <Link
                            to="/admin"
                            className="dropdown-item rounded py-2 fw-semibold text-danger"
                            onClick={closeAllMenus}
                          >
                            <i className="bi bi-shield-check me-2" aria-hidden="true" />
                            Admin Console
                          </Link>
                        </>
                      )}
                    </div>
                  )}
                </li>
              </ul>
            )}
          </nav>

          {/* Zone 3: Primary Action / User Controls */}
          <div className="d-flex align-items-center gap-2 shrink-0">
            {!currentUser ? (
              <Link to="/register" className="btn-ss-primary d-none d-lg-inline-flex" onClick={closeAllMenus}>
                Get Started
              </Link>
            ) : (
              <div className="d-none d-lg-flex align-items-center gap-2">
                <Link
                  to="/credits"
                  className="btn-ss-outline btn-sm tabular-nums"
                  title="Credit Transaction History"
                >
                  <i className="bi bi-coin text-warning" aria-hidden="true" />
                  <span>
                    <b>{currentUser.credits}</b> Credits
                  </span>
                </Link>

                {/* Notifications */}
                <div className="position-relative">
                  <button
                    type="button"
                    className="btn-ss-outline btn-sm position-relative"
                    aria-label="Notifications"
                    aria-expanded={notifOpen}
                    onClick={() => {
                      setNotifOpen((v) => !v);
                      setAccountOpen(false);
                      setWorkspaceOpen(false);
                    }}
                  >
                    <i className="bi bi-bell" aria-hidden="true" />
                    {unreadCount > 0 && (
                      <span
                        className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger"
                        style={{ fontSize: '0.68rem' }}
                      >
                        {unreadCount}
                      </span>
                    )}
                  </button>
                  {notifOpen && (
                    <div className="position-absolute end-0 mt-2 ss-notif-menu shadow-sm">
                      <div className="d-flex justify-content-between align-items-center px-3 py-2 border-bottom">
                        <span className="fw-bold small">Notifications</span>
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 text-decoration-none"
                          onClick={markAllNotificationsRead}
                        >
                          Mark all read
                        </button>
                      </div>
                      {notifications.length ? (
                        notifications.slice(0, 8).map((n) => (
                          <Link
                            key={n.id}
                            to={n.linkView}
                            onClick={() => {
                              markNotificationRead(n.id);
                              setNotifOpen(false);
                            }}
                            className={`d-block text-decoration-none border-bottom px-3 py-2 ${
                              n.read ? 'opacity-75' : 'bg-light'
                            }`}
                          >
                            <div className="d-flex justify-content-between small">
                              <strong className="text-dark">{n.title}</strong>
                              <span className="text-muted ss-mono" style={{ fontSize: '0.7rem' }}>
                                {n.createdAt}
                              </span>
                            </div>
                            <div className="small text-secondary mt-1">{n.message}</div>
                          </Link>
                        ))
                      ) : (
                        <div className="p-4 text-center text-muted small">No notifications yet.</div>
                      )}
                    </div>
                  )}
                </div>

                {/* Account Menu */}
                <div className="position-relative">
                  <button
                    type="button"
                    className="btn btn-light border d-inline-flex align-items-center gap-2 py-1 px-2 rounded-3"
                    aria-expanded={accountOpen}
                    onClick={() => {
                      setAccountOpen((v) => !v);
                      setNotifOpen(false);
                      setWorkspaceOpen(false);
                    }}
                  >
                    <AvatarBadge name={currentUser.name} size="sm" />
                    <span className="d-none d-xl-inline small fw-semibold text-truncate" style={{ maxWidth: '110px' }}>
                      {currentUser.name}
                    </span>
                    <i className="bi bi-chevron-down small text-muted" aria-hidden="true" />
                  </button>
                  {accountOpen && (
                    <div
                      className="position-absolute end-0 mt-2 bg-white shadow-sm border p-2"
                      style={{ minWidth: '250px', borderRadius: '12px', zIndex: 1060 }}
                    >
                      <div className="px-2 py-2 border-bottom mb-2">
                        <div className="fw-bold small">{currentUser.name}</div>
                        <div className="text-muted small">{currentUser.email}</div>
                        <div className="mt-2">
                          <StatusIndicator status={currentUser.availabilityStatus} />
                        </div>
                      </div>
                      <div className="px-2 pb-2 mb-2 border-bottom">
                        <div className="text-muted mb-1" style={{ fontSize: '0.74rem', fontWeight: 600 }}>
                          Availability Status
                        </div>
                        <div className="btn-group btn-group-sm w-100" role="group" aria-label="Availability status">
                          {(['online', 'unavailable', 'offline'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              className={`btn ${
                                currentUser.availabilityStatus === st ? 'btn-primary' : 'btn-outline-secondary'
                              }`}
                              onClick={() => updateAvailabilityStatus(st)}
                            >
                              {st === 'unavailable' ? 'Busy' : st[0].toUpperCase() + st.slice(1)}
                            </button>
                          ))}
                        </div>
                      </div>
                      <Link to="/profile" className="dropdown-item rounded py-2" onClick={closeAllMenus}>
                        <i className="bi bi-person me-2" aria-hidden="true" />
                        My Profile &amp; Verification
                      </Link>
                      <Link to="/settings" className="dropdown-item rounded py-2" onClick={closeAllMenus}>
                        <i className="bi bi-gear me-2" aria-hidden="true" />
                        Privacy &amp; Settings
                      </Link>
                      {currentUser.role === 'admin' && (
                        <Link to="/admin" className="dropdown-item rounded py-2" onClick={closeAllMenus}>
                          <i className="bi bi-shield-lock me-2" aria-hidden="true" />
                          Admin Console
                        </Link>
                      )}
                      <hr className="dropdown-divider my-1" />
                      <button type="button" className="dropdown-item rounded py-2 text-danger" onClick={handleLogout}>
                        <i className="bi bi-box-arrow-right me-2" aria-hidden="true" />
                        Sign Out
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Mobile Menu Toggle */}
            <button
              type="button"
              className="btn btn-light border d-lg-none"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((v) => !v)}
            >
              <i className={`bi ${mobileOpen ? 'bi-x-lg' : 'bi-list'} fs-5`} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Navigation Drawer */}
        {mobileOpen && (
          <nav className="ss-mobile-menu d-lg-none" aria-label="Mobile navigation">
            {!currentUser ? (
              <div className="d-grid gap-2">
                <Link to="/" className="ss-nav-link" onClick={closeAllMenus}>
                  How It Works
                </Link>
                <Link to="/support" className="ss-nav-link" onClick={closeAllMenus}>
                  Support
                </Link>
                <Link to="/testing" className="ss-nav-link" onClick={closeAllMenus}>
                  QA &amp; Docs
                </Link>
                <Link to="/login" className="ss-nav-link" onClick={closeAllMenus}>
                  Sign In
                </Link>
                <Link to="/register" className="btn-ss-primary mt-1" onClick={closeAllMenus}>
                  Get Started
                </Link>
              </div>
            ) : (
              <div className="d-grid gap-1">
                <div className="d-flex justify-content-between align-items-center py-2 border-bottom mb-2">
                  <div className="d-flex align-items-center gap-2">
                    <AvatarBadge name={currentUser.name} size="sm" />
                    <div>
                      <div className="fw-bold small">{currentUser.name}</div>
                      <StatusIndicator status={currentUser.availabilityStatus} />
                    </div>
                  </div>
                  <Link to="/credits" className="small fw-bold ss-mono text-decoration-none" onClick={closeAllMenus}>
                    {currentUser.credits} Credits
                  </Link>
                </div>
                {[
                  ['/dashboard', 'Dashboard'],
                  ['/skills', 'Skill Management'],
                  ['/matches', 'Matches'],
                  ['/sessions', 'Sessions'],
                  ['/calendar', 'Calendar Schedule'],
                  ['/messages', 'Messages'],
                  ['/resources', 'Learning Resources'],
                  ['/progress', 'Learning Progress'],
                  ['/profile', 'Profile & Verification'],
                  ['/settings', 'Privacy & Settings'],
                  ['/testing', 'QA & Lighthouse Report'],
                  ['/support', 'Feedback & Support'],
                ].map(([path, label]) => (
                  <NavLink
                    key={path}
                    to={path}
                    className={({ isActive }) => `ss-nav-link ${isActive ? 'active' : ''}`}
                    onClick={closeAllMenus}
                  >
                    {label}
                  </NavLink>
                ))}
                {currentUser.role === 'admin' && (
                  <NavLink to="/admin" className="ss-nav-link text-danger" onClick={closeAllMenus}>
                    Admin Console
                  </NavLink>
                )}
                <button type="button" className="btn btn-outline-danger btn-sm mt-2" onClick={handleLogout}>
                  Sign Out
                </button>
              </div>
            )}
          </nav>
        )}
      </div>
    </header>
  );
};
