import React, { useEffect, useState } from 'react';

/**
 * Intégration directe et 100 % non modifiée d'ArtCraft Launcher
 * (https://github.com/storytold/craft-launcher.git — build officielle Rust/egui WebAssembly).
 *
 * Note : eframe/WebGL nécessite des dimensions > 0 lors de l'initialisation du canvas.
 * On monte l'iframe dès la première ouverture à taille réelle, puis on la conserve en
 * arrière-plan sans la réduire à 0x0 pour éviter toute perte de contexte WebGL.
 */
export const ArtcraftWorkspace: React.FC<{ visible: boolean }> = ({ visible }) => {
  const [hasMounted, setHasMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setHasMounted(true);
    }
  }, [visible]);

  if (!hasMounted) return null;

  return (
    <div
      className={
        visible
          ? 'flex-1 h-full min-w-0 bg-[#121316] relative z-10'
          : 'fixed inset-0 top-12 left-16 opacity-0 pointer-events-none -z-10'
      }
    >
      <iframe
        src="/artcraft-launcher/index.html"
        title="ArtCraft Launcher"
        className="w-full h-full border-0 block bg-[#121316]"
        allow="fullscreen; clipboard-read; clipboard-write"
      />
    </div>
  );
};
