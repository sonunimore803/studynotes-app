import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { SettingsProvider } from "./context/SettingsContext";
import { ToastProvider } from "./context/ToastContext";

import { LandingPage } from "./pages/public/LandingPage";
import { LoginPage } from "./pages/public/LoginPage";
import { RegisterPage } from "./pages/public/RegisterPage";
import { ForgotPasswordPage } from "./pages/public/ForgotPasswordPage";

import { PortalPage } from "./pages/student/PortalPage";
import { MyNotesPage } from "./pages/student/MyNotesPage";
import { MyTestsPage } from "./pages/student/MyTestsPage";
import { TakeTestPage } from "./pages/student/TakeTestPage";
import { MyResultsPage } from "./pages/student/MyResultsPage";
import { HelpSupportPage } from "./pages/student/HelpSupportPage";
import { AccountSecurityPage } from "./pages/student/AccountSecurityPage";

import { AdminOverviewPage } from "./pages/admin/AdminOverviewPage";
import { AdminPricingPage } from "./pages/admin/AdminPricingPage";
import { AdminContentPage } from "./pages/admin/AdminContentPage";
import { AdminTestsPage } from "./pages/admin/AdminTestsPage";
import { AdminStudentsPage } from "./pages/admin/AdminStudentsPage";
import { AdminSettingsPage } from "./pages/admin/AdminSettingsPage";

function ProtectedRoute({ children, allowRoles }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0A08] flex items-center justify-center text-[#E6C25A] text-sm font-semibold">
        Loading StudyNotes...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (allowRoles && !allowRoles.includes(user.role)) {
    return <Navigate to={user.role === "admin" ? "/admin" : "/portal"} replace />;
  }
  return children;
}

function AuthEntryRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0A08] flex items-center justify-center text-[#E6C25A] text-sm font-semibold">
        Loading StudyNotes...
      </div>
    );
  }
  if (user) {
    const dashboard = user.role === "admin" ? "/admin" : "/portal";
    return <Navigate to={dashboard} replace />;
  }
  return children;
}

export default function App() {
  return (
    <ToastProvider>
      <SettingsProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public */}
              <Route
                path="/"
                element={
                  <AuthEntryRoute>
                    <LandingPage />
                  </AuthEntryRoute>
                }
              />
              <Route
                path="/login"
                element={
                  <AuthEntryRoute>
                    <LoginPage />
                  </AuthEntryRoute>
                }
              />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />

              {/* Student Portal */}
              <Route
                path="/portal"
                element={
                  <ProtectedRoute allowRoles={["student"]}>
                    <PortalPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/my-notes"
                element={
                  <ProtectedRoute allowRoles={["student"]}>
                    <MyNotesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/my-tests"
                element={
                  <ProtectedRoute allowRoles={["student"]}>
                    <MyTestsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/my-tests/session/:sessionId"
                element={
                  <ProtectedRoute allowRoles={["student"]}>
                    <TakeTestPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/my-tests/:testId"
                element={
                  <ProtectedRoute allowRoles={["student"]}>
                    <TakeTestPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/my-results"
                element={
                  <ProtectedRoute allowRoles={["student"]}>
                    <MyResultsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/support"
                element={
                  <ProtectedRoute allowRoles={["student"]}>
                    <HelpSupportPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/account"
                element={
                  <ProtectedRoute allowRoles={["student"]}>
                    <AccountSecurityPage />
                  </ProtectedRoute>
                }
              />

              {/* Admin Panel */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowRoles={["admin"]}>
                    <AdminOverviewPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/pricing"
                element={
                  <ProtectedRoute allowRoles={["admin"]}>
                    <AdminPricingPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/content"
                element={
                  <ProtectedRoute allowRoles={["admin"]}>
                    <AdminContentPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/tests"
                element={
                  <ProtectedRoute allowRoles={["admin"]}>
                    <AdminTestsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/students"
                element={
                  <ProtectedRoute allowRoles={["admin"]}>
                    <AdminStudentsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/settings"
                element={
                  <ProtectedRoute allowRoles={["admin"]}>
                    <AdminSettingsPage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </SettingsProvider>
    </ToastProvider>
  );
}
