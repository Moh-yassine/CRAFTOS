import React from 'react';
import { InstalledCraftApp, ProjectPage } from '../types/editor';

interface CraftAppViewportProps {
  craftPages: ProjectPage[];
  installedApps: Record<string, InstalledCraftApp>;
  activePageId: string;
  visible: boolean;
}

/**
 * Conserve chaque page d'outil Craft ouverte (PhotoCraft, EffectCraft, FilmCraft, VectorCraft...)
 * active en mémoire pour basculer d'une page à une autre sans jamais perdre les avancées en cours.
 */
export const CraftAppViewport: React.FC<CraftAppViewportProps> = ({
  craftPages,
  installedApps,
  activePageId,
  visible,
}) => {
  if (craftPages.length === 0) return null;

  return (
    <>
      {craftPages.map((page) => {
        const app = page.craftAppId ? installedApps[page.craftAppId] : undefined;
        if (!app?.entry) return null;
        const isShowing = visible && activePageId === page.id;

        return (
          <div
            key={page.id}
            className={
              isShowing
                ? 'flex-1 h-full min-w-0 bg-[#121316] relative z-10'
                : 'fixed inset-0 top-12 left-16 opacity-0 pointer-events-none -z-10'
            }
          >
            <iframe
              src={app.entry}
              title={page.title}
              className="w-full h-full border-0 block bg-[#121316]"
              allow="fullscreen; clipboard-read; clipboard-write"
            />
          </div>
        );
      })}
    </>
  );
};
