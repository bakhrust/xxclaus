import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { validatePlayerName } from '../game/rules.ts';

interface RenameModalProps {
  currentName: string;
  isSaving: boolean;
  onSave: (newName: string) => void;
  onClose: () => void;
}

export function RenameModal({
  currentName,
  isSaving,
  onSave,
  onClose,
}: RenameModalProps) {
  const [name, setName] = useState(currentName);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: FormEvent): void {
    e.preventDefault();
    const check = validatePlayerName(name);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    onSave(check.value);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rename-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040917]/82 p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="card-cartoon w-full max-w-md rounded-3xl bg-[#0d1b3a] p-5 sm:p-6"
      >
        <div className="flex items-center justify-between">
          <h2 id="rename-modal-title" className="font-display text-2xl font-bold text-white">
            Rename Player
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rename modal"
            className="btn-3d-slate flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl text-slate-200 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-1 text-sm text-slate-200">
          Your total taps, best combo, and progress are preserved.
        </p>

        <div className="mt-4">
          <label htmlFor="rename-player-input" className="block text-sm font-semibold text-amber-100">
            New Display Name
          </label>
          <input
            id="rename-player-input"
            type="text"
            maxLength={24}
            autoFocus
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            className="mt-1.5 w-full rounded-2xl border-2 border-slate-600/80 bg-[#071128] px-4 py-3 text-base text-white focus:border-[#fde047] focus:outline-none"
          />
          {error && (
            <p className="mt-1.5 text-sm font-medium text-rose-400" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="btn-3d-slate min-h-[46px] rounded-2xl px-5 py-2 text-sm font-bold text-slate-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="btn-3d-gold min-h-[46px] rounded-2xl px-6 py-2 font-display text-base font-bold disabled:opacity-60"
          >
            {isSaving ? 'Saving...' : 'Save Name'}
          </button>
        </div>
      </form>
    </div>
  );
}
