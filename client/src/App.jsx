import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { useAuth } from './lib/auth.jsx';
import Documents from './pages/Documents.jsx';
import Login from './pages/Login.jsx';

function RequireAuth({ children, reviewerOnly = false }) {
  const { user, loading, isReviewer } = useAuth();
  if (loading) {
    return <div className="grid h-screen place-items-center text-slate-400">Loading…</div>;
  }
  if (!user) return <Navigate to="/login" replace />;
  if (reviewerOnly && !isReviewer) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route element={<RequireAuth><Layout /></RequireAuth>}>
        <Route index element={<Documents view="directory" />} />
        <Route path="mine" element={<Documents view="mine" />} />
        <Route
          path="review"
          element={<RequireAuth reviewerOnly><Documents view="review" /></RequireAuth>}
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
