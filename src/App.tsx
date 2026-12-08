import { Suspense, useEffect, useState } from 'react';
import { HomeHub } from './pages/HomeHub.tsx';
import { getGameById } from './games/registry.ts';
import { PasswordGate } from './shared/components/PasswordGate.tsx';

function parseHashRoute(): string | null {
  const hash = window.location.hash || '#/';
  const match = hash.match(/^#\/game\/([a-z0-9_-]+)/i);
  return match ? match[1] : null;
}

function AppContent() {
  const [activeGameId, setActiveGameId] = useState<string | null>(() => parseHashRoute());

  useEffect(() => {
    const onHashChange = () => setActiveGameId(parseHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const openGame = (id: string) => {
    window.location.hash = `#/game/${id}`;
    setActiveGameId(id);
  };

  const backToHome = () => {
    window.location.hash = '#/';
    setActiveGameId(null);
  };

  if (activeGameId) {
    const meta = getGameById(activeGameId);
    if (meta && meta.status === 'ready' && meta.component) {
      const GameComponent = meta.component;
      return (
        <Suspense
          fallback={
            <div className="w-screen h-screen flex flex-col items-center justify-center gap-3 text-slate-200">
              <div className="text-6xl animate-bounce">{meta.emoji}</div>
              <div className="text-2xl font-black">正在进入 {meta.title}...</div>
            </div>
          }
        >
          <GameComponent onExit={backToHome} />
        </Suspense>
      );
    }
  }

  return <HomeHub onSelectGame={openGame} />;
}

export default function App() {
  return (
    <PasswordGate>
      <AppContent />
    </PasswordGate>
  );
}
