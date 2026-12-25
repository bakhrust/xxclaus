import { Search, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { filterCountries, validatePlayerName } from '../game/rules.ts';
import type { CountryState } from '../game/types.ts';

interface EntryModalProps {
  countries: CountryState[];
  initialName?: string;
  initialCountryCode?: string;
  isSubmitting: boolean;
  serverError: string | null;
  onSubmit: (name: string, countryCode: string) => void;
  onClose?: () => void;
}

export function EntryModal({
  countries,
  initialName = '',
  initialCountryCode = 'US',
  isSubmitting,
  serverError,
  onSubmit,
  onClose,
}: EntryModalProps) {
  const [name, setName] = useState(initialName);
  const [search, setSearch] = useState('');
  const [selectedCode, setSelectedCode] = useState(initialCountryCode);
  const [validationError, setValidationError] = useState<string | null>(null);

  const filtered = useMemo(
    () => filterCountries(countries, search),
    [countries, search]
  );

  const selectedCountry = useMemo(
    () => countries.find((c) => c.code === selectedCode) ?? countries[0],
    [countries, selectedCode]
  );

  function handleSubmit(e: FormEvent): void {
    e.preventDefault();
    const check = validatePlayerName(name);
    if (!check.ok) {
      setValidationError(check.error);
      return;
    }
    setValidationError(null);
    onSubmit(check.value, selectedCode);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#040917]/82 p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="card-cartoon w-full max-w-lg rounded-3xl bg-[#0d1b3a] p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="entry-modal-title"
              className="font-display text-2xl font-bold text-white"
            >
              Join xClaus
            </h2>
            <p className="mt-1 text-sm text-slate-200">
              Pick your display name and starting nation. No email or password needed.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close entry dialog"
              className="btn-3d-slate flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl text-slate-200 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="mt-5">
          <label
            htmlFor="player-name-input"
            className="block text-sm font-semibold text-amber-100"
          >
            Your Name (1–24 characters)
          </label>
          <input
            id="player-name-input"
            type="text"
            maxLength={24}
            autoFocus
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (validationError) setValidationError(null);
            }}
            placeholder="e.g. Elena"
            className="mt-1.5 w-full rounded-2xl border-2 border-slate-600/80 bg-[#071128] px-4 py-3 text-base text-white placeholder:text-slate-400 focus:border-[#fde047] focus:outline-none"
          />
          {(validationError || serverError) && (
            <p className="mt-1.5 text-sm font-medium text-rose-400" role="alert">
              {validationError || serverError}
            </p>
          )}
        </div>

        <div className="mt-5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="entry-country-search"
              className="text-sm font-semibold text-amber-100"
            >
              Starting Country ({countries.length} available)
            </label>
            {selectedCountry && (
              <span className="text-xs font-semibold text-[#5eead4]">
                Selected: {selectedCountry.flag} {selectedCountry.name}
              </span>
            )}
          </div>

          <div className="relative mt-1.5">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            />
            <input
              id="entry-country-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search country name or ISO code (e.g. JP, Vatican)..."
              className="w-full rounded-2xl border-2 border-slate-600/80 bg-[#071128] py-2.5 pl-10 pr-10 text-sm text-white placeholder:text-slate-400 focus:border-[#fde047] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear starting country search"
                className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div
            role="listbox"
            aria-label="Choose starting country"
            className="santa-scroll mt-2.5 max-h-52 space-y-1.5 overflow-y-auto rounded-2xl border-2 border-slate-700/70 bg-[#071128] p-2"
          >
            {filtered.length === 0 ? (
              <div className="py-6 text-center text-sm text-slate-400">
                No countries match &ldquo;{search}&rdquo;
              </div>
            ) : (
              filtered.map((country) => {
                const isSelected = country.code === selectedCode;
                return (
                  <button
                    key={country.code}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => setSelectedCode(country.code)}
                    className={`flex min-h-[46px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm ${
                      isSelected
                        ? 'btn-3d-active-teal text-white'
                        : 'text-slate-200 hover:bg-slate-800/75'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <span aria-hidden="true" className="text-lg">
                        {country.flag}
                      </span>
                      <span className="truncate font-semibold">{country.name}</span>
                    </span>
                    <span className="ml-2 shrink-0 font-mono-tabular text-xs text-slate-300">
                      {country.code}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="mt-6">
          <button
            type="submit"
            disabled={isSubmitting}
            className="btn-3d-red inline-flex min-h-[50px] w-full items-center justify-center rounded-2xl px-6 py-3 font-display text-lg font-bold tracking-wide text-white disabled:opacity-60"
          >
            {isSubmitting ? 'Joining...' : "Let's Go!"}
          </button>
        </div>
      </form>
    </div>
  );
}
