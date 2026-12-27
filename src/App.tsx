import React, { useEffect } from 'react';
import { AdvancesDrawer } from './components/AdvancesDrawer';
import { ArtcraftWorkspace } from './components/ArtcraftWorkspace';
import { CraftAppViewport } from './components/CraftAppViewport';
import { ExportModal } from './components/ExportModal';
import { LeftSidebarMenu } from './components/LeftSidebarMenu';
import { QuickToolModal } from './components/QuickToolModal';
import { RightChatPanel } from './components/RightChatPanel';
import { TimelinePanel } from './components/TimelinePanel';
import { TopWorkspaceBar } from './components/TopWorkspaceBar';
import { VideoMonitor } from './components/VideoMonitor';
import { useEditorStore } from './store/useEditorStore';

export const App: React.FC = () => {
  const workspaceView = useEditorStore((s) => s.workspaceView);
  const pages = useEditorStore((s) => s.pages);
  const activePageId = useEditorStore((s) => s.activePageId);
  const installedCraftApps = useEditorStore((s) => s.installedCraftApps);
  const initWorkspace = useEditorStore((s) => s.initWorkspace);
  const openCraftApp = useEditorStore((s) => s.openCraftApp);
  const lastToast = useEditorStore((s) => s.lastToast);

  useEffect(() => {
    initWorkspace();
  }, [initWorkspace]);

  // Réception du clic "Ouvrir" depuis ArtCraft Launcher (WebAssembly -> CraftOS)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (
        data &&
        typeof data === 'object' &&
        data.type === 'CRAFT_OPEN_APP' &&
        typeof data.app === 'string'
      ) {
        openCraftApp(data.app);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [openCraftApp]);

  const activePage = pages.find((p) => p.id === activePageId);
  const craftPages = pages.filter((p) => p.kind === 'craft_app');
  const isEditorVisible = workspaceView === 'page' && activePage?.kind === 'editor';
  const isCraftAppVisible = workspaceView === 'page' && activePage?.kind === 'craft_app';

  return (
    <div className="h-screen w-screen overflow-hidden bg-ac-bg text-ac-ink flex flex-col font-sans">
      {/* Barre supérieure unifiée style ArtCraft (Catalogue, Pages de travail, Outils ⌘K, Avancées) */}
      <TopWorkspaceBar />

      {/* Corps principal */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Menu latéral gauche (outils Montage + raccourcis outils Craft) */}
        <LeftSidebarMenu />

        {/* Vue Catalogue officiel ArtCraft Launcher */}
        <ArtcraftWorkspace visible={workspaceView === 'catalog'} />

        {/* Pages d'outils Craft WebAssembly conservées actives en mémoire */}
        <CraftAppViewport
          craftPages={craftPages}
          installedApps={installedCraftApps}
          activePageId={activePageId}
          visible={isCraftAppVisible}
        />

        {/* Page Éditeur Vidéo + Discussion IA à droite */}
        <div
          className={
            isEditorVisible
              ? 'flex-1 flex min-w-0 h-full overflow-hidden'
              : 'hidden'
          }
        >
          <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
            <VideoMonitor />
            <TimelinePanel />
          </main>
          <RightChatPanel />
        </div>

        {/* Tiroir partagé d'Avancées (accessible depuis n'importe quelle page) */}
        <AdvancesDrawer />
      </div>

      {/* Modales */}
      <QuickToolModal />
      <ExportModal />

      {/* Notification discrète style ArtCraft */}
      {lastToast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-[2px] bg-ac-selected border border-ac-line-hover text-xs text-ac-ink shadow-xl pointer-events-none">
          {lastToast}
        </div>
      )}
    </div>
  );
};

export default App;
