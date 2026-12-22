import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CallOverlay } from './components/CallOverlay';
import { Footer } from './components/Footer';
import { InteractionRatingModal } from './components/InteractionRatingModal';
import { Navbar } from './components/Navbar';
import { ToastStack } from './components/ToastStack';
import { SkillSwapProvider, useSkillSwap } from './context/SkillSwapContext';
import { AdminPage } from './pages/AdminPage';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AuthPages';
import { CalendarPage } from './pages/CalendarPage';
import { CreditsPage } from './pages/CreditsPage';
import { DashboardPage } from './pages/DashboardPage';
import { HomePage } from './pages/HomePage';
import { MatchesPage } from './pages/MatchesPage';
import { MessagesPage } from './pages/MessagesPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProfilePage } from './pages/ProfilePage';
import { ProgressPage } from './pages/ProgressPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { SessionsPage } from './pages/SessionsPage';
import { SettingsPage } from './pages/SettingsPage';
import { SkillsPage } from './pages/SkillsPage';
import { SupportPage } from './pages/SupportPage';
import { TestingReportPage } from './pages/TestingReportPage';

const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useSkillSwap();
  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const GuestOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useSkillSwap();
  if (currentUser) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

const AppShell: React.FC = () => {
  const {
    loading,
    loadError,
    retryLoad,
    toasts,
    dismissToast,
    activeCall,
    incomingCall,
    acceptIncomingCall,
    declineIncomingCall,
    endCall,
  } = useSkillSwap();

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <Navbar />

      <main id="main-content" className="container py-4 flex-grow-1">
        {loading ? (
          <div className="ss-card p-4" role="status" aria-live="polite">
            <div className="ss-skeleton mb-3" style={{ height: '28px', width: '40%' }} />
            <div className="ss-skeleton mb-2" style={{ height: '16px', width: '75%' }} />
            <div className="ss-skeleton" style={{ height: '16px', width: '60%' }} />
            <span className="visually-hidden">Loading SkillSwap workspace…</span>
          </div>
        ) : loadError ? (
          <div className="ss-card p-4 border-danger" role="alert">
            <h1 className="h4 fw-bold text-danger mb-2">Unable to load SkillSwap data</h1>
            <p className="small text-secondary mb-3">{loadError}</p>
            <button type="button" className="btn-ss-primary btn-sm" onClick={() => void retryLoad()}>
              Retry Fetch
            </button>
          </div>
        ) : (
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/support" element={<SupportPage />} />
            <Route path="/testing" element={<TestingReportPage />} />
            <Route
              path="/login"
              element={
                <GuestOnly>
                  <LoginPage />
                </GuestOnly>
              }
            />
            <Route
              path="/register"
              element={
                <GuestOnly>
                  <RegisterPage />
                </GuestOnly>
              }
            />
            <Route
              path="/forgot-password"
              element={
                <GuestOnly>
                  <ForgotPasswordPage />
                </GuestOnly>
              }
            />
            <Route
              path="/dashboard"
              element={
                <RequireAuth>
                  <DashboardPage />
                </RequireAuth>
              }
            />
            <Route
              path="/skills"
              element={
                <RequireAuth>
                  <SkillsPage />
                </RequireAuth>
              }
            />
            <Route
              path="/matches"
              element={
                <RequireAuth>
                  <MatchesPage />
                </RequireAuth>
              }
            />
            <Route
              path="/sessions"
              element={
                <RequireAuth>
                  <SessionsPage />
                </RequireAuth>
              }
            />
            <Route
              path="/calendar"
              element={
                <RequireAuth>
                  <CalendarPage />
                </RequireAuth>
              }
            />
            <Route
              path="/messages"
              element={
                <RequireAuth>
                  <MessagesPage />
                </RequireAuth>
              }
            />
            <Route
              path="/resources"
              element={
                <RequireAuth>
                  <ResourcesPage />
                </RequireAuth>
              }
            />
            <Route
              path="/credits"
              element={
                <RequireAuth>
                  <CreditsPage />
                </RequireAuth>
              }
            />
            <Route
              path="/progress"
              element={
                <RequireAuth>
                  <ProgressPage />
                </RequireAuth>
              }
            />
            <Route
              path="/profile"
              element={
                <RequireAuth>
                  <ProfilePage />
                </RequireAuth>
              }
            />
            <Route
              path="/settings"
              element={
                <RequireAuth>
                  <SettingsPage />
                </RequireAuth>
              }
            />
            <Route
              path="/admin"
              element={
                <RequireAuth>
                  <AdminPage />
                </RequireAuth>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        )}
      </main>

      <Footer />
      {incomingCall && (
        <section
          className="ss-call-panel p-3"
          role="alertdialog"
          aria-live="assertive"
          aria-label="Incoming call"
        >
          <div className="d-flex align-items-center justify-content-between gap-3">
            <div>
              <div className="fw-bold">
                <i
                  className={`bi ${incomingCall.callType === 'video' ? 'bi-camera-video-fill' : 'bi-telephone-fill'} me-2 text-success`}
                  aria-hidden="true"
                />
                Incoming {incomingCall.callType} call
              </div>
              <div className="small opacity-75">{incomingCall.fromName}</div>
            </div>
            <div className="d-flex gap-2">
              <button
                type="button"
                className="btn btn-sm btn-success"
                onClick={acceptIncomingCall}
              >
                Accept
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={declineIncomingCall}
              >
                Decline
              </button>
            </div>
          </div>
        </section>
      )}
      {activeCall && (
        <CallOverlay
          partnerId={activeCall.partnerId}
          partnerName={activeCall.partnerName}
          callType={activeCall.callType}
          isInitiator={activeCall.isInitiator}
          onEnd={endCall}
        />
      )}
      <InteractionRatingModal />
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
};

export default function App() {
  return (
    <BrowserRouter>
      <SkillSwapProvider>
        <AppShell />
      </SkillSwapProvider>
    </BrowserRouter>
  );
}
