import { lazy, Suspense } from 'react';
import { LoaderCircle } from './icons';
import { Navigate, Route, Routes } from 'react-router';
import { InterfaceThemeToggle } from './components/InterfaceThemeToggle';

const HomePage = lazy(() => import('./pages/HomePage').then((module) => ({ default: module.HomePage })));
const PackEditorPage = lazy(() => import('./pages/PackEditorPage').then((module) => ({ default: module.PackEditorPage })));
const RoomPage = lazy(() => import('./pages/RoomPage').then((module) => ({ default: module.RoomPage })));

export default function App() {
  return (
    <>
      <InterfaceThemeToggle />
      <Suspense fallback={<div className="page-loading"><LoaderCircle className="spin" /><p>Загружаем интерфейс…</p></div>}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/editor" element={<PackEditorPage />} />
          <Route path="/room/:code" element={<RoomPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}
