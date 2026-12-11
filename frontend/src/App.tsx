import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { NavBar } from './components/NavBar';
import { ProtectedRoute } from './components/ProtectedRoute';
import { RoleRoute } from './components/RoleRoute';
import { useAuth } from './context/AuthContext';
import { LoginPage } from './pages/LoginPage';

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((page) => ({ default: page.DashboardPage })));
const MapPage = lazy(() => import('./pages/MapPage').then((page) => ({ default: page.MapPage })));
const UploadPage = lazy(() => import('./pages/UploadPage').then((page) => ({ default: page.UploadPage })));
const RecordsPage = lazy(() => import('./pages/RecordsPage').then((page) => ({ default: page.RecordsPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((page) => ({ default: page.ReportsPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((page) => ({ default: page.AdminPage })));

function AppLayout() {
  const { isAuthenticated } = useAuth();
  return (
    <div className="flex flex-col h-full">
      {isAuthenticated && <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[2200] focus:rounded-lg focus:bg-white focus:p-3">Skip to main content</a>}
      {isAuthenticated && <NavBar />}
      <main id="main-content" tabIndex={-1} className="min-h-0 flex-1 overflow-auto">
        <Suspense fallback={<p role="status" className="p-6 text-sm text-slate-600">Loading page…</p>}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/map"
            element={
              <ProtectedRoute>
                <MapPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/records"
            element={
              <ProtectedRoute>
                <RecordsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/upload"
            element={
              <ProtectedRoute>
                <RoleRoute allowed={['pnp_personnel', 'admin']}>
                  <UploadPage />
                </RoleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute>
                <RoleRoute allowed={['admin']}>
                  <AdminPage />
                </RoleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports"
            element={
              <ProtectedRoute>
                <ReportsPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
        </Suspense>
      </main>
    </div>
  );
}

function App() {
  return <AppLayout />;
}

export default App;
