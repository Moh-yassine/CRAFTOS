import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  AtSign,
  Crosshair,
  Eye,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

const PRO_SUGGESTIONS = [
  'Place un grand titre cinéma derrière le sujet principal',
  'Ajoute des éclairs plasma bleus suivis sur le sujet',
  'Génère de la fumée volumétrique ambrée derrière lui avec Nano Banana 3',
  'Pose un callout télémétrie tracké à 60 fps',
];

function renderCleanText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="text-ac-ink font-medium">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return (
        <span key={idx} className="text-ac-ink/90 italic">
          {part.slice(1, -1)}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export const RightChatPanel: React.FC = () => {
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  const chatMessages = useEditorStore((s) => s.chatMessages);
  const vfxClips = useEditorStore((s) => s.vfxClips);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const pinnedChatLayerId = useEditorStore((s) => s.pinnedChatLayerId);
  const visionFeedbackEnabled = useEditorStore((s) => s.visionFeedbackEnabled);
  const sceneAnalysis = useEditorStore((s) => s.sceneAnalysis);
  const isChatLoading = useEditorStore((s) => s.isChatLoading);
  const isNanoGenerating = useEditorStore((s) => s.isNanoGenerating);
  const isTrackingLayer = useEditorStore((s) => s.isTrackingLayer);
  const isGeneratingMatte = useEditorStore((s) => s.isGeneratingMatte);
  const isGeneratingAiVideo = useEditorStore((s) => s.isGeneratingAiVideo);
  const aiVideoStatusLabel = useEditorStore((s) => s.aiVideoStatusLabel);

  const sendChatPrompt = useEditorStore((s) => s.sendChatPrompt);
  const setPinnedChatLayerId = useEditorStore((s) => s.setPinnedChatLayerId);
  const setVisionFeedbackEnabled = useEditorStore((s) => s.setVisionFeedbackEnabled);
  const clearAllVfx = useEditorStore((s) => s.clearAllVfx);

  const effectiveTargetId = pinnedChatLayerId || selectedClipId;
  const targetClip = vfxClips.find((c) => c.id === effectiveTargetId) || null;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chatMessages, isChatLoading, isNanoGenerating]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isChatLoading) return;
    void sendChatPrompt(input);
    setInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !isChatLoading) {
        void sendChatPrompt(input);
        setInput('');
      }
    }
  };

  return (
    <aside className="w-80 lg:w-[340px] h-full bg-ac-surface border-l border-ac-line flex flex-col shrink-0 select-none">
      {/* En-tête Co-Director IA */}
      <div className="h-9 px-3.5 bg-ac-topbar border-b border-ac-line flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-[#5E7CE2]" />
          <span className="text-xs font-semibold text-ac-ink">Co-Directeur VFX</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setVisionFeedbackEnabled(!visionFeedbackEnabled)}
            title="Envoie une capture du rendu WebGL2 actuel à gpt-6-3-astra pour qu'il voie et corrige visuellement les effets"
            className={`h-6 px-2 rounded-[2px] border text-[10px] flex items-center gap-1 transition ${
              visionFeedbackEnabled
                ? 'bg-[#3CC98E]/15 border-[#3CC98E] text-[#3CC98E]'
                : 'bg-ac-sunken border-ac-line text-ac-faint'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>Vision Live</span>
          </button>

          <button
            type="button"
            onClick={clearAllVfx}
            title="Réinitialiser les calques VFX"
            className="text-ac-faint hover:text-ac-ink p-1 rounded-[2px] hover:bg-ac-hover transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Fil de discussion */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3.5 select-text">
        {chatMessages.map((msg) => {
          const isUser = msg.role === 'user';
          const msgLayer = msg.targetLayerId
            ? vfxClips.find((c) => c.id === msg.targetLayerId)
            : null;

          return (
            <div key={msg.id} className="space-y-1.5">
              {isUser ? (
                <div className="ml-5 rounded-[2px] bg-ac-selected border border-ac-line-action px-3 py-2 text-xs text-ac-ink leading-relaxed space-y-1">
                  {msgLayer && (
                    <div className="text-[10px] font-mono text-[#5E7CE2]">
                      @{msgLayer.name}
                    </div>
                  )}
                  <div>{msg.content}</div>
                </div>
              ) : (
                <div className="text-xs text-ac-muted leading-relaxed space-y-2 bg-ac-bg/60 border border-ac-line/70 rounded-[2px] p-2.5">
                  <div className="whitespace-pre-line">{renderCleanText(msg.content)}</div>
                  {msg.appliedActions && msg.appliedActions.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {msg.appliedActions.map((badge, idx) => (
                        <span
                          key={idx}
                          className="px-1.5 py-0.5 rounded-[2px] bg-ac-sunken border border-ac-line text-[10px] text-ac-ink font-mono"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {(isChatLoading ||
          isNanoGenerating ||
          isTrackingLayer ||
          isGeneratingMatte ||
          isGeneratingAiVideo) && (
          <div className="p-2.5 bg-ac-bg border border-ac-line rounded-[2px] flex items-center gap-2 text-xs text-ac-ink">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#5E7CE2] shrink-0" />
            <span className="truncate">
              {isGeneratingAiVideo
                ? aiVideoStatusLabel || 'Rendu Vidéo IA Kie.ai en cours...'
                : isGeneratingMatte
                  ? 'Rotoscopie sujet (NB3 Segment + flux optique)...'
                  : isNanoGenerating
                    ? 'Génération image Nano Banana 3...'
                    : isTrackingLayer
                      ? 'Verrouillage optique OpenCV 60 fps...'
                      : visionFeedbackEnabled
                        ? 'Analyse visuelle du moniteur par Astra...'
                        : 'Orchestration VFX par gpt-6-3-astra...'}
            </span>
          </div>
        )}
      </div>

      {/* Zone de saisie + Ciblage @Calque & Entités */}
      <div className="p-3 space-y-2 border-t border-ac-line bg-ac-topbar/50">
        {/* Sujets détectés insérables en 1 clic */}
        {sceneAnalysis && sceneAnalysis.entities.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            {sceneAnalysis.entities.slice(0, 4).map((ent) => (
              <button
                key={ent.id}
                type="button"
                onClick={() =>
                  setInput((prev) =>
                    prev ? `${prev} sur ${ent.label.toLowerCase()}` : `Ajoute un effet suivi sur ${ent.label.toLowerCase()}`
                  )
                }
                className="shrink-0 px-1.5 py-0.5 bg-ac-bg hover:bg-ac-hover border border-ac-line rounded-[2px] text-[10px] text-ac-muted hover:text-ac-ink flex items-center gap-1 transition"
              >
                <Crosshair className="w-2.5 h-2.5 text-[#E5A93C]" />
                <span>{ent.label}</span>
              </button>
            ))}
          </div>
        )}

        {/* Suggestions rapides quand aucun calque n'est ciblé */}
        {!targetClip && vfxClips.length === 0 && (
          <div className="flex flex-wrap gap-1">
            {PRO_SUGGESTIONS.slice(0, 2).map((s) => (
              <button
                key={s}
                type="button"
                disabled={isChatLoading}
                onClick={() => void sendChatPrompt(s)}
                className="text-[10px] px-2 py-1 ac-btn text-ac-muted hover:text-ac-ink text-left line-clamp-1"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="rounded-[2px] bg-ac-sunken border border-ac-line-nav focus-within:border-[#5E7CE2] p-2.5 space-y-1.5 transition"
        >
          {/* Pilule de calque ciblé pour correction itérative */}
          {targetClip && (
            <div className="flex items-center justify-between px-2 py-1 bg-[#5E7CE2]/15 border border-[#5E7CE2]/40 rounded-[2px] text-[10px] text-ac-ink">
              <span className="flex items-center gap-1 truncate">
                <AtSign className="w-3 h-3 text-[#5E7CE2] shrink-0" />
                <span className="truncate font-medium">
                  Correction sur : {targetClip.name}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setPinnedChatLayerId(null);
                  useEditorStore.getState().setSelectedClipId(null);
                }}
                className="text-ac-muted hover:text-white ml-1"
                title="Ne plus cibler ce calque"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              targetClip
                ? `Corrigez "${targetClip.name}" (ex: passe-le derrière lui, réduis la taille...)`
                : 'Créez un VFX, un tracking 60fps ou un compositing Nano Banana 3...'
            }
            className="w-full bg-transparent text-xs text-ac-ink placeholder:text-ac-faint focus:outline-none resize-none leading-relaxed"
          />

          <div className="flex items-center justify-between pt-0.5">
            <span className="text-[10px] text-ac-faint font-mono flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-[1px] bg-[#5E7CE2]" />
              gpt-6-3-astra + nano-banana-3
            </span>
            <button
              type="submit"
              disabled={!input.trim() || isChatLoading}
              aria-label="Envoyer"
              className="w-7 h-7 ac-btn-primary disabled:opacity-40 flex items-center justify-center"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>
    </aside>
  );
};
