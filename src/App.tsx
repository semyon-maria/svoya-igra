import { lazy, Suspense, useEffect } from 'react';
import { LoaderCircle } from './icons';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { InterfaceThemeProvider } from './components/InterfaceThemeToggle';
import { HomePage } from './pages/HomePage';

const PackEditorPage = lazy(() => import('./pages/PackEditorPage').then((module) => ({ default: module.PackEditorPage })));
const RoomPage = lazy(() => import('./pages/RoomPage').then((module) => ({ default: module.RoomPage })));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <InterfaceThemeProvider>
      <ScrollToTop />
      <Suspense fallback={<div className="page-loading"><LoaderCircle className="spin" /><p>Загружаем интерфейс…</p></div>}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/editor" element={<PackEditorPage />} />
          <Route path="/room/:code" element={<RoomPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </InterfaceThemeProvider>
  );
}
