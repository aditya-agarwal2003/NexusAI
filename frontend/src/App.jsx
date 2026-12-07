import React, { useEffect, lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "./store/useAuthStore";
import { useUIStore } from "./store/useUIStore";
const LoginPage = lazy(() => import("./pages/LoginPage").then(module => ({ default: module.LoginPage })));
const SignupPage = lazy(() => import("./pages/SignupPage").then(module => ({ default: module.SignupPage })));
const WorkspacePage = lazy(() => import("./pages/WorkspacePage").then(module => ({ default: module.WorkspacePage })));
const ComparePage = lazy(() => import("./pages/ComparePage").then(module => ({ default: module.ComparePage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then(module => ({ default: module.SettingsPage })));
import { useConsent } from "./lib/useConsent";
import { ConsentPage } from "./pages/ConsentPage";
const PrivacyPage = lazy(() => import("./pages/PolicyPages").then((module) => ({ default: module.PrivacyPage })));
const TermsPage = lazy(() => import("./pages/PolicyPages").then((module) => ({ default: module.TermsPage })));
import { ToastContainer } from "./components/ui/ToastContainer";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const FullScreenLoader = () => (
  <div className="flex h-screen items-center justify-center bg-white dark:bg-slate-950">
    <div className="flex flex-col items-center gap-3">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900 dark:border-slate-700 dark:border-t-slate-100" />
      <p className="text-xs text-slate-500">Loading NexusAI...</p>
    </div>
  </div>
);

const ProtectedRoute = ({ children, consentRequired = true }) => {
  const user = useAuthStore((s) => s.user);
  const isCheckingAuth = useAuthStore((s) => s.isCheckingAuth);

  const consent = useConsent();

  if (isCheckingAuth) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.deletionPending && consentRequired) return <Navigate to="/settings" replace />;
  if (consentRequired && !consent.data) {
    if (consent.isError) return <Navigate to="/consent" replace />;
    return <FullScreenLoader />;
  }
  if (consentRequired && !consent.data.coreAccepted) return <Navigate to="/consent" replace />;
  return children;
};

const PublicOnlyRoute = ({ children }) => {
  const user = useAuthStore((s) => s.user);
  const isCheckingAuth = useAuthStore((s) => s.isCheckingAuth);

  if (isCheckingAuth) return <FullScreenLoader />;
  if (user) return <Navigate to="/" replace />;
  return children;
};

export const AppRoutes = () => {
  const checkAuth = useAuthStore((s) => s.checkAuth);
  const cache = useQueryClient();

  useEffect(() => {
    const refresh = () => cache.invalidateQueries({ queryKey: ["consent"] });
    window.addEventListener("nexusai-consent-refresh", refresh);
    return () => window.removeEventListener("nexusai-consent-refresh", refresh);
  }, [cache]);

  useEffect(() => {
    const path = window.location.pathname;

    if (path === "/" || path.startsWith("/chat/")) {
      import("./pages/WorkspacePage").catch(() => {});
    } else if (path === "/login") {
      import("./pages/LoginPage").catch(() => {});
    } else if (path === "/signup") {
      import("./pages/SignupPage").catch(() => {});
    }

    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    const syncAppHeight = () => {
      const h = window.visualViewport?.height || window.innerHeight;
      document.documentElement.style.setProperty("--app-height", `${Math.round(h)}px`);
    };
    syncAppHeight();
    window.addEventListener("resize", syncAppHeight);
    window.visualViewport?.addEventListener("resize", syncAppHeight);
    window.visualViewport?.addEventListener("scroll", syncAppHeight);
    const syncSidebarBreakpoint = () => {
      const isDesktop = window.innerWidth >= 1024;
      useUIStore.getState().setSidebarOpen(isDesktop);
    };
    syncSidebarBreakpoint();
    const mql = window.matchMedia?.("(min-width: 1024px)");
    mql?.addEventListener?.("change", syncSidebarBreakpoint);

    return () => {
      window.removeEventListener("resize", syncAppHeight);
      window.visualViewport?.removeEventListener("resize", syncAppHeight);
      window.visualViewport?.removeEventListener("scroll", syncAppHeight);
      mql?.removeEventListener?.("change", syncSidebarBreakpoint);
    };
  }, []);

  return (
    <Suspense fallback={<FullScreenLoader />}>
    <Routes>
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/signup"
        element={
          <PublicOnlyRoute>
            <SignupPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <WorkspacePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/chat/:chatId"
        element={
          <ProtectedRoute>
            <WorkspacePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/compare"
        element={
          <ProtectedRoute>
            <ComparePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute consentRequired={false}>
            <SettingsPage />
          </ProtectedRoute>
        }
      />
      <Route path="/consent" element={<ProtectedRoute consentRequired={false}><ConsentPage /></ProtectedRoute>} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
};

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
        <ToastContainer />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
