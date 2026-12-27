import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Loader2, RotateCcw, Sparkles } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

const SUGGESTIONS = [
  'Ajoute des flashes sur le refrain',
  'Rends le montage plus nerveux',
  'Passe en format vertical 9:16',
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
        <span key={idx} className="text-ac-ink">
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
  const isChatLoading = useEditorStore((s) => s.isChatLoading);
  const sendChatPrompt = useEditorStore((s) => s.sendChatPrompt);
  const clearAllVfx = useEditorStore((s) => s.clearAllVfx);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chatMessages, isChatLoading]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    sendChatPrompt(input);
    setInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (input.trim()) {
        sendChatPrompt(input);
        setInput('');
      }
    }
  };

  return (
    <aside className="w-80 lg:w-[330px] h-full bg-ac-surface border-l border-ac-line flex flex-col shrink-0">
      <div className="h-10 px-3.5 bg-ac-topbar border-b border-ac-line flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-ac-accent-ink" />
          <span className="text-xs font-semibold text-ac-ink">
            Assistant IA
          </span>
        </div>
        <button
          type="button"
          onClick={clearAllVfx}
          title="Réinitialiser les effets de cette page"
          className="text-ac-faint hover:text-ac-ink p-1 rounded-[2px] hover:bg-ac-hover transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3.5 py-4 space-y-4">
        {chatMessages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div key={msg.id} className="space-y-1.5">
              {isUser ? (
                <div className="ml-6 rounded-[2px] bg-ac-selected border border-ac-line-action px-3 py-2 text-xs text-ac-ink leading-relaxed">
                  {msg.content}
                </div>
              ) : (
                <div className="text-xs text-ac-muted leading-relaxed space-y-2">
                  <div>{renderCleanText(msg.content)}</div>
                  {msg.appliedActions && msg.appliedActions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {msg.appliedActions.map((badge, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded-[2px] bg-ac-bg border border-ac-line text-[10px] text-ac-accent-ink font-mono"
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

        {isChatLoading && (
          <div className="flex items-center gap-2 text-xs text-ac-muted">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-ac-accent-ink" />
            <span>Application sur la page...</span>
          </div>
        )}
      </div>

      <div className="p-3 space-y-2 border-t border-ac-line bg-ac-topbar/40">
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={isChatLoading}
              onClick={() => sendChatPrompt(s)}
              className="text-[11px] px-2 py-1 ac-btn text-ac-muted hover:text-ac-ink"
            >
              {s}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-[2px] bg-ac-sunken border border-ac-line-nav focus-within:border-ac-accent-ink p-2.5 transition"
        >
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Décrivez une modification pour cette page..."
            className="w-full bg-transparent text-xs text-ac-ink placeholder:text-ac-faint focus:outline-none resize-none leading-relaxed"
          />
          <div className="flex items-center justify-between pt-1">
            <span className="text-[10px] text-ac-faint flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-[1px] bg-ac-accent" />
              ChatGPT 6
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
