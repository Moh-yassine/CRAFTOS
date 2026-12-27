import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  BookmarkPlus,
  CopyPlus,
  Download,
  FileUp,
  Trash2,
  X,
} from 'lucide-react';
import { loadMediaBlob } from '../services/projectStorageService';
import { useEditorStore } from '../store/useEditorStore';

export const AdvancesDrawer: React.FC = () => {
  const isOpen = useEditorStore((s) => s.isAdvancesOpen);
  const pages = useEditorStore((s) => s.pages);
  const activePageId = useEditorStore((s) => s.activePageId);
  const advances = useEditorStore((s) => s.advances);
  const pageNotes = useEditorStore((s) => s.pageNotes);

  const setAdvancesOpen = useEditorStore((s) => s.setAdvancesOpen);
  const setPageNotes = useEditorStore((s) => s.setPageNotes);
  const saveCurrentPageAdvance = useEditorStore((s) => s.saveCurrentPageAdvance);
  const importExternalFileAsAdvance = useEditorStore((s) => s.importExternalFileAsAdvance);
  const applyAdvanceToPage = useEditorStore((s) => s.applyAdvanceToPage);
  const deleteAdvance = useEditorStore((s) => s.deleteAdvance);

  const [labelInput, setLabelInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const activePage = pages.find((p) => p.id === activePageId);

  const handleSaveSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveCurrentPageAdvance(labelInput);
    setLabelInput('');
  };

  const handleDownloadBlob = async (blobKey: string, fileName: string) => {
    const blob = await loadMediaBlob(blobKey);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <aside className="w-80 lg:w-[350px] h-full bg-ac-surface border-l border-ac-line flex flex-col shrink-0 z-20 select-none">
      {/* En-tête */}
      <div className="h-10 px-3.5 bg-ac-topbar border-b border-ac-line flex items-center justify-between shrink-0">
        <span className="text-xs font-semibold text-ac-ink">
          Avancées & Continuité entre pages
        </span>
        <button
          type="button"
          onClick={() => setAdvancesOpen(false)}
          className="p-1 text-ac-muted hover:text-ac-ink hover:bg-ac-hover rounded-[2px]"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* Bloc 1 : Notes & Sauvegarde de la page courante */}
        <div className="p-3 bg-ac-bg border border-ac-line rounded-[2px] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-ac-ink truncate">
              {activePage ? activePage.title : 'Page courante'}
            </span>
            <span className="text-[10px] text-ac-faint">Auto-sauvegardée</span>
          </div>

          <textarea
            rows={2}
            value={pageNotes}
            onChange={(e) => setPageNotes(e.target.value)}
            placeholder="Notes de travail de cette page (conservées automatiquement)..."
            className="w-full ac-input p-2 text-xs resize-none"
          />

          <form onSubmit={handleSaveSnapshot} className="space-y-2 pt-1">
            <input
              type="text"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder="Nom de l'étape (ex: Cut V1 validé, Intro VFX...)"
              className="w-full ac-input px-2.5 py-1.5 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="submit"
                className="h-8 px-2 ac-btn-primary text-[11px] font-medium flex items-center justify-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Enregistrer l’étape</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Ajouter un fichier exporté depuis PhotoCraft, EffectCraft, AniCraft..."
                className="h-8 px-2 ac-btn text-[11px] font-medium flex items-center justify-center gap-1.5"
              >
                <FileUp className="w-3.5 h-3.5 text-ac-accent-ink" />
                <span>Ajouter un export</span>
              </button>
            </div>
          </form>

          <input
            ref={fileInputRef}
            type="file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importExternalFileAsAdvance(f, labelInput || undefined);
              e.target.value = '';
            }}
            className="hidden"
          />
        </div>

        {/* Bloc 2 : Liste des avancées partagées entre toutes les pages */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-ac-muted">
              Avancées disponibles sur toutes les pages ({advances.length})
            </span>
          </div>

          {advances.length === 0 ? (
            <div className="p-5 bg-ac-bg border border-ac-line rounded-[2px] text-center space-y-1">
              <p className="text-xs text-ac-muted">Aucune avancée enregistrée</p>
              <p className="text-[11px] text-ac-faint leading-relaxed">
                Cliquez sur « Enregistrer l’étape » ou « Ajouter un export » pour transmettre votre travail d’une page ou d’un outil Craft à un autre.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {advances.map((adv) => (
                <div
                  key={adv.id}
                  className="p-3 bg-ac-bg border border-ac-line hover:border-ac-line-strong rounded-[2px] space-y-2.5 transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-ac-ink truncate">
                        {adv.label}
                      </div>
                      <div className="text-[10px] text-ac-faint mt-0.5">
                        Depuis {adv.sourcePageTitle} · {adv.toolName} · {adv.createdAt}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteAdvance(adv.id)}
                      title="Supprimer cette avancée"
                      className="text-ac-faint hover:text-[#F58F99] p-0.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {adv.thumbnailDataUrl && (
                    <div className="w-full h-24 bg-black border border-ac-line rounded-[2px] overflow-hidden">
                      <img
                        src={adv.thumbnailDataUrl}
                        alt={adv.label}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  {adv.notes && (
                    <p className="text-[11px] text-ac-muted line-clamp-2">
                      {adv.notes}
                    </p>
                  )}

                  {adv.vfxClips && adv.vfxClips.length > 0 && (
                    <div className="text-[10px] font-mono text-ac-accent-ink">
                      {adv.vfxClips.length} effet(s) · Format {adv.aspectRatio || '16:9'}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => applyAdvanceToPage(adv.id, 'current')}
                      className="flex-1 h-7 px-2 ac-btn text-[11px] font-medium flex items-center justify-center gap-1"
                      title="Appliquer cette avancée sur la page ouverte"
                    >
                      <ArrowRight className="w-3 h-3 text-ac-accent-ink" />
                      <span>Charger ici</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => applyAdvanceToPage(adv.id, 'new_page')}
                      className="flex-1 h-7 px-2 ac-btn text-[11px] font-medium flex items-center justify-center gap-1"
                      title="Continuer à partir de cette avancée sur une nouvelle page"
                    >
                      <CopyPlus className="w-3 h-3 text-ac-accent-ink" />
                      <span>Nouvelle page</span>
                    </button>

                    {adv.mediaBlobKey && adv.mediaFileName && (
                      <button
                        type="button"
                        onClick={() =>
                          handleDownloadBlob(adv.mediaBlobKey!, adv.mediaFileName!)
                        }
                        title={`Télécharger ${adv.mediaFileName} pour l'ouvrir dans un autre outil`}
                        className="h-7 w-7 ac-btn flex items-center justify-center shrink-0"
                      >
                        <Download className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
