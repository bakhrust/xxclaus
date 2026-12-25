import { Send } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CHAT_MAX_MESSAGES, validateChatMessage } from '../game/rules.ts';
import type { ChatMessage, CountryState } from '../game/types.ts';

interface CountryChatPanelProps {
  country: CountryState;
  messages: ChatMessage[];
  messageCount: number;
  currentPlayerId: string;
  isLoading: boolean;
  isSending: boolean;
  error: string | null;
  onSendMessage: (message: string) => Promise<void>;
}

function formatMessageTime(tsMs: number): string {
  try {
    return new Date(tsMs).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return '';
  }
}

export function CountryChatPanel({
  country,
  messages,
  messageCount,
  currentPlayerId,
  isLoading,
  isSending,
  error,
  onSendMessage,
}: CountryChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, country.code]);

  async function handleSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    const check = validateChatMessage(draft);
    if (!check.ok) {
      setLocalError(check.error);
      return;
    }
    setLocalError(null);
    const text = check.value;
    setDraft('');
    await onSendMessage(text);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Country Chat Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-300/15 px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="text-xl">
            {country.flag}
          </span>
          <span className="truncate font-display text-base font-bold text-white">
            {country.name} Chat
          </span>
        </div>
        <span
          data-testid="chat-counter"
          className="shrink-0 rounded-xl border border-amber-300/35 bg-amber-400/15 px-2.5 py-0.5 font-mono-tabular text-xs font-bold text-[#fde047]"
        >
          {messageCount} / {CHAT_MAX_MESSAGES}
        </span>
      </div>

      {/* Messages Feed */}
      <div className="santa-scroll flex-1 min-h-0 overflow-y-auto px-3.5 py-3">
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">
            Loading {country.name} messages...
          </div>
        ) : messages.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-300">
            No messages in {country.name} yet. Say hello and rally your team!
          </div>
        ) : (
          <ul className="space-y-2.5" aria-label={`${country.name} chat messages`}>
            {messages.map((msg) => {
              const isOwn = msg.playerId === currentPlayerId;
              return (
                <li
                  key={msg.id}
                  className={`rounded-2xl border-2 px-3.5 py-2.5 shadow-[0_3px_0_rgba(4,9,23,0.65)] ${
                    isOwn
                      ? 'border-[#2dd4bf]/50 bg-[#12383a]'
                      : 'border-slate-700/80 bg-[#0d1c3c]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`truncate text-xs font-bold ${
                        isOwn ? 'text-[#5eead4]' : 'text-[#fde047]'
                      }`}
                    >
                      {msg.playerName}
                    </span>
                    <span className="shrink-0 font-mono-tabular text-[11px] text-slate-400">
                      {formatMessageTime(msg.createdAtMs)}
                    </span>
                  </div>
                  <p className="mt-1 break-words text-sm leading-snug text-slate-100">
                    {msg.message}
                  </p>
                </li>
              );
            })}
            <div ref={feedEndRef} />
          </ul>
        )}
      </div>

      {/* Chat Composer */}
      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="shrink-0 border-t border-amber-300/15 bg-[#081227] p-3"
      >
        {(localError || error) && (
          <p className="mb-2 text-xs font-medium text-rose-400" role="alert">
            {localError || error}
          </p>
        )}
        <div className="flex items-center gap-2">
          <input
            type="text"
            maxLength={280}
            aria-label={`Message ${country.name} chat`}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (localError) setLocalError(null);
            }}
            placeholder={`Message ${country.name}...`}
            className="min-h-[46px] flex-1 rounded-2xl border-2 border-slate-600/80 bg-[#071128] px-3.5 py-2 text-sm text-white placeholder:text-slate-400 focus:border-[#fde047] focus:outline-none"
          />
          <button
            type="submit"
            disabled={isSending}
            aria-label="Send message"
            className="btn-3d-gold flex min-h-[46px] min-w-[48px] shrink-0 items-center justify-center rounded-2xl px-3.5 font-bold disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
