import {
  Check,
  Copy,
  Edit3,
  Globe2,
  MessageSquare,
  Share2,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { santaAudio } from './audio/santaAudio.ts';
import { CountryChatPanel } from './components/CountryChatPanel.tsx';
import { CountryListPanel } from './components/CountryListPanel.tsx';
import { EntryModal } from './components/EntryModal.tsx';
import { LandingOverlay } from './components/LandingOverlay.tsx';
import { PlayersLeaderboardPanel } from './components/PlayersLeaderboardPanel.tsx';
import { RenameModal } from './components/RenameModal.tsx';
import { WorldMapCanvas } from './components/WorldMapCanvas.tsx';
import { COUNTRIES } from './data/countries.ts';
import {
  advanceComboState,
  buildChatReport,
  buildXShareIntentUrl,
  computeTakeoverTarget,
  computeTotalHoldSeconds,
  createInitialComboState,
  formatHoldDuration,
  getComboMultiplier,
  isTakeoverTriggered,
  sortCountriesLeaderboard,
} from './game/rules.ts';
import type {
  ChatMessage,
  ComboState,
  CountryState,
  FlightEvent,
  PlayerProfile,
  WorldSnapshot,
} from './game/types.ts';

const PLAYER_STORAGE_KEY = 'global_santa_player_id';
const SELECTED_COUNTRY_KEY = 'global_santa_selected_country';
const TAP_FLUSH_INTERVAL_MS = 1200;

interface FloatingPop {
  id: number;
  text: string;
  turbo: boolean;
}

function createInitialSnapshot(): WorldSnapshot {
  const now = Date.now();
  return {
    leaderCode: 'FI',
    leaderSinceMs: now,
    totalFlights: 0,
    serverTimeMs: now,
    onlinePlayers: 1,
    totalPlayers: 0,
    countries: COUNTRIES.map((c) => ({ ...c, votes: 0, holdSeconds: 0 })),
    recentFlights: [],
    topPlayers: [],
  };
}

export default function App() {
  const [snapshot, setSnapshot] = useState<WorldSnapshot>(createInitialSnapshot);
  const [player, setPlayer] = useState<PlayerProfile | null>(null);
  const [screen, setScreen] = useState<'landing' | 'entry' | 'playing'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        return 'entry';
      }
    }
    return 'landing';
  });
  const [selectedCode, setSelectedCode] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(SELECTED_COUNTRY_KEY);
      if (saved && COUNTRIES.some((c) => c.code === saved)) {
        return saved;
      }
    }
    return 'US';
  });

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeFlight, setActiveFlight] = useState<FlightEvent | null>(null);
  const [combo, setCombo] = useState<ComboState>(createInitialComboState);
  const [floatingPops, setFloatingPops] = useState<FloatingPop[]>([]);

  // Right sidebar / mobile bottom sheet state
  const [sidebarTab, setSidebarTab] = useState<'countries' | 'players' | 'chat'>('countries');
  const [mobileSheet, setMobileSheet] = useState<'countries' | 'players' | 'chat' | null>(null);

  // Country Chat state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatCount, setChatCount] = useState<number>(0);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [chatLoading, setChatLoading] = useState<boolean>(false);
  const [chatSending, setChatSending] = useState<boolean>(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Entry / Rename / Audio / Toast / Celebration state
  const [entrySubmitting, setEntrySubmitting] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameSaving, setRenameSaving] = useState(false);
  const [muted, setMuted] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [takeoverBanner, setTakeoverBanner] = useState<FlightEvent | null>(null);

  // Client-side tap buffer for batched DB writes (~1.2s, or immediate on takeover/country change/unload)
  const tapBufferRef = useRef<{
    countryCode: string;
    tapCount: number;
    deltaVotes: number;
    bestCombo: number;
  } | null>(null);
  const flushTimerRef = useRef<number | null>(null);
  const popIdRef = useRef(1);
  const toastTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const lastFlightIdRef = useRef<number>(0);
  const selectedCodeRef = useRef(selectedCode);
  const playerRef = useRef(player);
  const snapshotRef = useRef(snapshot);
  const sidebarTabRef = useRef(sidebarTab);
  const mobileSheetRef = useRef(mobileSheet);

  selectedCodeRef.current = selectedCode;
  playerRef.current = player;
  snapshotRef.current = snapshot;
  sidebarTabRef.current = sidebarTab;
  mobileSheetRef.current = mobileSheet;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2800);
  }, []);

  const triggerTakeoverCelebration = useCallback((flight: FlightEvent) => {
    setTakeoverBanner(flight);
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setTakeoverBanner(null);
      bannerTimerRef.current = null;
    }, 5200);
  }, []);

  // Mirror screen state onto document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = screen === 'playing' ? 'playing' : 'title';
  }, [screen]);

  // 1-second live timer tick for hold-time counters (faster during Turbo countdown)
  useEffect(() => {
    const intervalMs = combo.turboUntilMs > Date.now() ? 200 : 1000;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [combo.turboUntilMs]);

  // Persist selected country
  useEffect(() => {
    window.localStorage.setItem(SELECTED_COUNTRY_KEY, selectedCode);
  }, [selectedCode]);

  // Initial load: fetch world snapshot + restore saved player from localStorage
  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const stateRes = await fetch('/api/state');
        if (stateRes.ok && !cancelled) {
          const data = (await stateRes.json()) as WorldSnapshot;
          setSnapshot(data);
          if (data.recentFlights.length > 0) {
            lastFlightIdRef.current = data.recentFlights[0].id;
          }
        }
      } catch {
        // WebSocket will hydrate shortly
      }

      const savedId = window.localStorage.getItem(PLAYER_STORAGE_KEY);
      if (savedId) {
        try {
          const pRes = await fetch(`/api/player/${encodeURIComponent(savedId)}`);
          if (pRes.ok && !cancelled) {
            const { player: restored } = (await pRes.json()) as { player: PlayerProfile };
            setPlayer(restored);
            setSelectedCode(restored.countryCode);
            setScreen('playing');
          } else if (pRes.status === 404) {
            window.localStorage.removeItem(PLAYER_STORAGE_KEY);
          }
        } catch {
          // ignore
        }
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // Live WebSocket connection with automatic reconnect
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    function connect() {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as
            | { type: 'world:init'; snapshot: WorldSnapshot }
            | {
                type: 'world:update';
                snapshot: WorldSnapshot;
                flight: FlightEvent | null;
              }
            | { type: 'presence:update'; onlinePlayers: number }
            | {
                type: 'chat:update';
                countryCode: string;
                count: number;
                messages: ChatMessage[];
                created?: ChatMessage;
              };

          if (msg.type === 'world:init') {
            setSnapshot(() => {
              const pending = tapBufferRef.current;
              if (!pending) return msg.snapshot;
              return {
                ...msg.snapshot,
                countries: msg.snapshot.countries.map((c) =>
                  c.code === pending.countryCode
                    ? { ...c, votes: c.votes + pending.deltaVotes }
                    : c
                ),
              };
            });
            if (msg.snapshot.recentFlights.length > 0) {
              lastFlightIdRef.current = msg.snapshot.recentFlights[0].id;
            }
          } else if (msg.type === 'world:update') {
            setSnapshot(() => {
              const pending = tapBufferRef.current;
              if (!pending) return msg.snapshot;
              return {
                ...msg.snapshot,
                countries: msg.snapshot.countries.map((c) =>
                  c.code === pending.countryCode
                    ? { ...c, votes: c.votes + pending.deltaVotes }
                    : c
                ),
              };
            });

            if (msg.flight && msg.flight.id > lastFlightIdRef.current) {
              lastFlightIdRef.current = msg.flight.id;
              setActiveFlight(msg.flight);
              santaAudio.playTakeoverFanfare();
              triggerTakeoverCelebration(msg.flight);
            }
          } else if (msg.type === 'presence:update') {
            setSnapshot((prev) => ({ ...prev, onlinePlayers: msg.onlinePlayers }));
          } else if (msg.type === 'chat:update') {
            if (msg.countryCode === selectedCodeRef.current) {
              setChatMessages(msg.messages);
              setChatCount(msg.count);
              const isDesktop = window.innerWidth >= 1024;
              const isViewingChat = isDesktop
                ? sidebarTabRef.current === 'chat'
                : mobileSheetRef.current === 'chat';
              const isOwnMessage = msg.created?.playerId === playerRef.current?.id;
              if (!isViewingChat && !isOwnMessage) {
                setUnreadChatCount((prev) => prev + 1);
              }
            }
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 1800);
        }
      };
    }

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [triggerTakeoverCelebration]);

  // Reset unread chat counter when country changes or chat tab/sheet opens
  useEffect(() => {
    setUnreadChatCount(0);
  }, [selectedCode]);

  useEffect(() => {
    const isDesktop = window.innerWidth >= 1024;
    if ((isDesktop && sidebarTab === 'chat') || mobileSheet === 'chat') {
      setUnreadChatCount(0);
    }
  }, [sidebarTab, mobileSheet]);

  // Fetch country chat whenever selectedCode changes
  useEffect(() => {
    let cancelled = false;
    setChatLoading(true);
    setChatError(null);

    fetch(`/api/chat/${encodeURIComponent(selectedCode)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load chat.');
        return (await res.json()) as {
          countryCode: string;
          count: number;
          messages: ChatMessage[];
        };
      })
      .then((data) => {
        if (!cancelled && data.countryCode === selectedCodeRef.current) {
          setChatMessages(data.messages);
          setChatCount(data.count);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setChatError('Unable to load chat right now.');
        }
      })
      .finally(() => {
        if (!cancelled) setChatLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCode]);

  // Flush batched taps to server
  const flushTapBuffer = useCallback(async (useBeacon = false) => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }

    const batch = tapBufferRef.current;
    const currentPlayer = playerRef.current;
    if (!batch || !currentPlayer || batch.deltaVotes <= 0) return;

    tapBufferRef.current = null;
    const payload = {
      playerId: currentPlayer.id,
      countryCode: batch.countryCode,
      tapCount: batch.tapCount,
      deltaVotes: batch.deltaVotes,
      bestCombo: batch.bestCombo,
    };

    if (useBeacon && typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon(
        '/api/taps',
        new Blob([JSON.stringify(payload)], { type: 'text/plain' })
      );
      return;
    }

    try {
      const res = await fetch('/api/taps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          snapshot: WorldSnapshot;
          player: PlayerProfile;
          flight: FlightEvent | null;
        };
        setPlayer(data.player);
        // Merge server snapshot while preserving any taps added while request was in flight
        setSnapshot(() => {
          const inFlight = tapBufferRef.current;
          if (!inFlight) return data.snapshot;
          return {
            ...data.snapshot,
            countries: data.snapshot.countries.map((c) =>
              c.code === inFlight.countryCode
                ? { ...c, votes: c.votes + inFlight.deltaVotes }
                : c
            ),
          };
        });
        if (data.flight && data.flight.id > lastFlightIdRef.current) {
          lastFlightIdRef.current = data.flight.id;
          setActiveFlight(data.flight);
          santaAudio.playTakeoverFanfare();
          triggerTakeoverCelebration(data.flight);
        }
      } else if (res.status === 429) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(errData.error ?? 'Slow down! Too many taps too quickly.');
      }
    } catch {
      // Re-queue failed batch so no taps are lost on network hiccups
      const existing = tapBufferRef.current as typeof batch | null;
      if (existing && existing.countryCode === batch.countryCode) {
        existing.tapCount += batch.tapCount;
        existing.deltaVotes += batch.deltaVotes;
        existing.bestCombo = Math.max(existing.bestCombo, batch.bestCombo);
      } else if (!existing) {
        tapBufferRef.current = batch;
      }
    }
  }, [showToast, triggerTakeoverCelebration]);

  // Flush on tab close / hide
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void flushTapBuffer(true);
      }
    };
    const handlePageHide = () => {
      void flushTapBuffer(true);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [flushTapBuffer]);

  const handleSelectCountry = useCallback(
    (newCode: string) => {
      if (tapBufferRef.current && tapBufferRef.current.countryCode !== newCode) {
        void flushTapBuffer(false);
      }
      setSelectedCode(newCode);
    },
    [flushTapBuffer]
  );

  const handleTap = useCallback(() => {
    if (screen !== 'playing' || !playerRef.current) return;

    const now = Date.now();
    const { next, pointsAwarded, activatedTurbo } = advanceComboState(combo, now);
    setCombo(next);

    if (activatedTurbo) {
      santaAudio.playTurboActivated();
    } else {
      santaAudio.playTapBell(next.multiplier);
    }

    const popId = popIdRef.current++;
    setFloatingPops((prev) => [
      ...prev.slice(-8),
      {
        id: popId,
        text: next.multiplier === 5 ? `+${pointsAwarded} TURBO` : `+${pointsAwarded}`,
        turbo: next.multiplier === 5,
      },
    ]);
    window.setTimeout(() => {
      setFloatingPops((prev) => prev.filter((p) => p.id !== popId));
    }, 760);

    const targetCode = selectedCodeRef.current;

    // Optimistic local state update
    setPlayer((prev) =>
      prev
        ? {
            ...prev,
            totalTaps: prev.totalTaps + pointsAwarded,
            bestCombo: Math.max(prev.bestCombo, next.multiplier),
            countryCode: targetCode,
          }
        : prev
    );

    let projectedSelectedVotes = 0;
    let currentLeaderVotes = 0;
    const currentLeaderCode = snapshotRef.current.leaderCode;

    setSnapshot((prev) => ({
      ...prev,
      countries: prev.countries.map((c) => {
        if (c.code === currentLeaderCode) currentLeaderVotes = c.votes;
        if (c.code === targetCode) {
          projectedSelectedVotes = c.votes + pointsAwarded;
          return { ...c, votes: projectedSelectedVotes };
        }
        return c;
      }),
    }));

    // Accumulate in tap buffer
    const existing = tapBufferRef.current;
    if (existing && existing.countryCode === targetCode) {
      existing.tapCount += 1;
      existing.deltaVotes += pointsAwarded;
      existing.bestCombo = Math.max(existing.bestCombo, next.multiplier);
    } else {
      tapBufferRef.current = {
        countryCode: targetCode,
        tapCount: 1,
        deltaVotes: pointsAwarded,
        bestCombo: next.multiplier,
      };
    }

    // Flush immediately if this tap triggers a +10% takeover; otherwise batch at 1.2s
    const triggersTakeover = isTakeoverTriggered(
      projectedSelectedVotes,
      currentLeaderVotes,
      targetCode,
      currentLeaderCode
    );

    if (triggersTakeover) {
      void flushTapBuffer(false);
    } else if (flushTimerRef.current === null) {
      flushTimerRef.current = window.setTimeout(() => {
        void flushTapBuffer(false);
      }, TAP_FLUSH_INTERVAL_MS);
    }
  }, [combo, flushTapBuffer, screen]);

  // Keyboard shortcuts: Enter/Space on landing, Space to tap when playing (except inside inputs/buttons)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (screen === 'landing') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setScreen(playerRef.current ? 'playing' : 'entry');
        }
        return;
      }

      if (screen !== 'playing' || renameOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        handleTap();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTap, renameOpen, screen]);

  // Derived world metrics
  const leaderCountry = useMemo(
    () =>
      snapshot.countries.find((c) => c.code === snapshot.leaderCode) ??
      snapshot.countries[0],
    [snapshot.countries, snapshot.leaderCode]
  );

  const selectedCountry = useMemo(
    () =>
      snapshot.countries.find((c) => c.code === selectedCode) ?? leaderCountry,
    [snapshot.countries, selectedCode, leaderCountry]
  );

  const leaderboard = useMemo(
    () =>
      sortCountriesLeaderboard(
        snapshot.countries,
        snapshot.leaderCode,
        snapshot.leaderSinceMs,
        nowMs
      ),
    [snapshot.countries, snapshot.leaderCode, snapshot.leaderSinceMs, nowMs]
  );

  const top5 = useMemo(() => leaderboard.slice(0, 5), [leaderboard]);

  const leaderCurrentHoldElapsed = Math.max(
    0,
    Math.floor((nowMs - snapshot.leaderSinceMs) / 1000)
  );
  const leaderTotalHold = computeTotalHoldSeconds(
    leaderCountry.holdSeconds,
    true,
    snapshot.leaderSinceMs,
    nowMs
  );

  const selectedIsLeader = selectedCountry.code === snapshot.leaderCode;
  const takeoverTarget = computeTakeoverTarget(leaderCountry.votes);
  const takeoverProgressPct = selectedIsLeader
    ? 100
    : Math.min(100, Math.round((selectedCountry.votes / Math.max(1, takeoverTarget)) * 100));
  const votesNeeded = Math.max(0, takeoverTarget - selectedCountry.votes);

  const activeMultiplier = getComboMultiplier(combo, nowMs);
  const isTurboActive = combo.turboUntilMs > nowMs;
  const turboRemainingSec = isTurboActive
    ? ((combo.turboUntilMs - nowMs) / 1000).toFixed(1)
    : '0.0';

  async function handleEntrySubmit(name: string, countryCode: string): Promise<void> {
    setEntrySubmitting(true);
    setEntryError(null);
    try {
      const existingId = window.localStorage.getItem(PLAYER_STORAGE_KEY) ?? undefined;
      const res = await fetch('/api/player', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: existingId, name, countryCode }),
      });
      const data = (await res.json()) as { player?: PlayerProfile; error?: string };
      if (!res.ok || !data.player) {
        setEntryError(data.error ?? 'Could not join game.');
        return;
      }
      window.localStorage.setItem(PLAYER_STORAGE_KEY, data.player.id);
      setPlayer(data.player);
      setSelectedCode(data.player.countryCode);
      setScreen('playing');
    } catch {
      setEntryError('Network error while saving profile.');
    } finally {
      setEntrySubmitting(false);
    }
  }

  async function handleRenameSave(newName: string): Promise<void> {
    if (!player) return;
    setRenameSaving(true);
    try {
      const res = await fetch(`/api/player/${encodeURIComponent(player.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName }),
      });
      const data = (await res.json()) as { player?: PlayerProfile; error?: string };
      if (res.ok && data.player) {
        setPlayer(data.player);
        setRenameOpen(false);
        showToast(`Renamed to ${data.player.name}`);
      }
    } finally {
      setRenameSaving(false);
    }
  }

  async function handleSendChatMessage(message: string): Promise<void> {
    if (!player) return;
    setChatSending(true);
    setChatError(null);
    try {
      const res = await fetch(`/api/chat/${encodeURIComponent(selectedCode)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId: player.id, message }),
      });
      const data = (await res.json()) as {
        countryCode?: string;
        count?: number;
        messages?: ChatMessage[];
        error?: string;
      };
      if (!res.ok) {
        setChatError(data.error ?? 'Failed to send message.');
        return;
      }
      if (data.messages && data.countryCode === selectedCodeRef.current) {
        setChatMessages(data.messages);
        setChatCount(data.count ?? data.messages.length);
      }
    } catch {
      setChatError('Network error while sending message.');
    } finally {
      setChatSending(false);
    }
  }

  async function copyTextWithFallback(text: string): Promise<boolean> {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fall back to execCommand below
      }
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }

  async function handleCopyReport(): Promise<void> {
    const playerCountry =
      snapshot.countries.find((c) => c.code === (player?.countryCode ?? selectedCode)) ??
      selectedCountry;

    const report = buildChatReport({
      leader: leaderCountry,
      leaderHoldSeconds: leaderTotalHold,
      totalFlights: snapshot.totalFlights,
      top5: top5.map((c) => ({
        country: c,
        totalHoldSeconds: computeTotalHoldSeconds(
          c.holdSeconds,
          c.code === snapshot.leaderCode,
          snapshot.leaderSinceMs,
          nowMs
        ),
      })),
      playerName: player?.name ?? 'Guest',
      playerCountry,
      playerTotalTaps: player?.totalTaps ?? 0,
      playerBestCombo: player?.bestCombo ?? 1,
      recentFlights: snapshot.recentFlights,
    });

    const ok = await copyTextWithFallback(report);
    if (ok) {
      showToast('Live report copied to clipboard!');
    } else {
      showToast('Unable to copy report automatically.');
    }
  }

  function handleToggleSound(): void {
    const nextMuted = !muted;
    setMuted(nextMuted);
    santaAudio.setMuted(nextMuted);
  }

  const playerCountryObj = useMemo(
    () =>
      snapshot.countries.find((c) => c.code === (player?.countryCode ?? selectedCode)) ??
      selectedCountry,
    [snapshot.countries, player?.countryCode, selectedCode, selectedCountry]
  );

  const shareIntentUrl = useMemo(
    () =>
      buildXShareIntentUrl({
        leader: leaderCountry,
        leaderHoldSeconds: leaderTotalHold,
        playerCountry: playerCountryObj,
        playerTotalTaps: player?.totalTaps ?? 0,
        appUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
      }),
    [leaderCountry, leaderTotalHold, playerCountryObj, player?.totalTaps]
  );

  // Fullscreen Landing / Entry Mode
  if (screen !== 'playing') {
    return (
      <div className="relative h-dvh w-screen overflow-hidden bg-[#040917]">
        <WorldMapCanvas
          countries={snapshot.countries}
          leaderCode={snapshot.leaderCode}
          selectedCode={null}
          activeFlight={activeFlight}
          interactive={false}
          onSelectCountry={handleSelectCountry}
          onTapSelectedCountry={() => {}}
        />

        {screen === 'landing' && (
          <LandingOverlay
            leader={leaderCountry}
            leaderHoldSeconds={leaderTotalHold}
            totalFlights={snapshot.totalFlights}
            onlinePlayers={snapshot.onlinePlayers}
            totalPlayers={snapshot.totalPlayers}
            onEnterGame={() => setScreen(player ? 'playing' : 'entry')}
          />
        )}

        {screen === 'entry' && (
          <EntryModal
            countries={snapshot.countries}
            initialCountryCode={selectedCode}
            isSubmitting={entrySubmitting}
            serverError={entryError}
            onSubmit={(name, code) => {
              void handleEntrySubmit(name, code);
            }}
            onClose={() => setScreen('landing')}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-[#060d1e] text-slate-100">
      {/* Top HUD Header: Leader, Live Hold Timer & Clickable Top 5 */}
      <header className="shrink-0 border-b-2 border-amber-300/20 bg-[#091530] px-3 py-2 sm:px-5 sm:py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {/* Current Leader & Live Hold Timer */}
          <div className="flex min-w-0 items-center gap-3">
            <span className="hidden font-display text-xl font-bold tracking-wider text-amber-200 drop-shadow-[0_2px_0_#040917] sm:inline whitespace-nowrap">
              xClaus
            </span>
            <span aria-hidden="true" className="hidden text-amber-300/30 sm:inline">
              |
            </span>
            <button
              type="button"
              onClick={() => handleSelectCountry(leaderCountry.code)}
              className="btn-3d-active-gold flex min-h-[42px] min-w-0 items-center gap-2.5 rounded-2xl px-3.5 py-1.5 text-left"
              title="Jump to current leader"
            >
              <span aria-hidden="true" className="text-xl leading-none">
                {leaderCountry.flag}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-display text-xs font-bold text-white sm:text-sm">
                    {leaderCountry.name}
                  </span>
                  <span
                    data-testid="header-hold-timer"
                    className="font-mono-tabular text-xs font-bold text-[#fde047] sm:text-sm"
                  >
                    {formatHoldDuration(leaderCurrentHoldElapsed)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-200 font-mono-tabular">
                  {leaderCountry.votes.toLocaleString('en-US')} votes · {snapshot.totalFlights} flights
                </div>
              </div>
            </button>
          </div>

          {/* Clickable Top 5 Countries by Hold Time */}
          <nav
            aria-label="Top 5 countries by hold time"
            className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0.5"
          >
            {top5.map((c, idx) => {
              const totalSec = computeTotalHoldSeconds(
                c.holdSeconds,
                c.code === snapshot.leaderCode,
                snapshot.leaderSinceMs,
                nowMs
              );
              const isSelected = c.code === selectedCode;
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => handleSelectCountry(c.code)}
                  className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                    isSelected
                      ? 'btn-3d-active-teal text-white'
                      : 'btn-3d-slate text-slate-100'
                  }`}
                >
                  <span className="font-mono-tabular text-slate-400">#{idx + 1}</span>
                  <span aria-hidden="true">{c.flag}</span>
                  <span className="font-bold">{c.code}</span>
                  <span className="font-mono-tabular text-[#fde047]">
                    {formatHoldDuration(totalSec)}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Play Workspace */}
      <main className="flex flex-1 min-h-0 flex-col lg:flex-row">
        {/* Map Stage + Docked Country & Call Santa Bar */}
        <section className="relative flex flex-1 min-h-0 flex-col">
          <div className="relative flex-1 min-h-[210px]">
            <WorldMapCanvas
              countries={snapshot.countries}
              leaderCode={snapshot.leaderCode}
              selectedCode={selectedCode}
              activeFlight={activeFlight}
              interactive={true}
              onSelectCountry={handleSelectCountry}
              onTapSelectedCountry={() => handleTap()}
            />
            {/* Bottom-left corner: Total registered users & online counter */}
            <div
              data-testid="total-users-corner"
              className="pointer-events-none absolute bottom-2.5 left-3 flex items-center gap-1.5 rounded-xl border border-amber-300/25 bg-[#071128]/90 px-2.5 py-1 text-[11px] font-semibold text-amber-100 font-mono-tabular shadow-[0_2px_0_#040917]"
            >
              <Users className="h-3.5 w-3.5 text-[#5eead4]" aria-hidden="true" />
              <span>{snapshot.totalPlayers.toLocaleString('en-US')} users</span>
              <span aria-hidden="true" className="text-amber-300/40">·</span>
              <span className="text-slate-300">{snapshot.onlinePlayers.toLocaleString('en-US')} online</span>
            </div>
            {/* Mobile bottom-right corner: @BakhRustamov X link */}
            <a
              href="https://x.com/BakhRustamov"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="X account @BakhRustamov"
              className="sm:hidden absolute bottom-2.5 right-3 inline-flex items-center gap-1 rounded-xl border border-amber-300/25 bg-[#071128]/90 px-2.5 py-1 text-[11px] font-bold text-amber-100 shadow-[0_2px_0_#040917] hover:text-[#fde047]"
            >
              <svg viewBox="0 0 24 24" className="h-3 w-3 fill-current" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
              <span>@BakhRustamov</span>
            </a>
            <div className="pointer-events-none hidden lg:block absolute bottom-3 right-4 rounded-xl bg-[#071128]/85 px-3 py-1 text-xs font-medium text-amber-100/80 border border-amber-300/15">
              Click any dot to select · Click selected dot to tap
            </div>
          </div>

          {/* Docked Selected Country & Call Santa Bar (Desktop + Mobile, never covers map dots) */}
          <div className="shrink-0 border-t-2 border-amber-300/20 bg-[#0a1734] px-3 py-2.5 sm:px-5 sm:py-3">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
              {/* Left: Selected Country & +10% Takeover Progress */}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span aria-hidden="true" className="text-2xl sm:text-3xl leading-none drop-shadow-sm">
                      {selectedCountry.flag}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <h2
                          data-testid="selected-country-name"
                          className="truncate font-display text-lg font-bold text-white sm:text-xl"
                        >
                          {selectedCountry.name}
                        </h2>
                        <span className="shrink-0 rounded-md bg-slate-800/90 px-1.5 py-0.5 font-mono-tabular text-[11px] font-bold text-amber-200">
                          {selectedCountry.code}
                        </span>
                      </div>
                      <p className="text-[11px] sm:text-xs text-slate-200 font-mono-tabular">
                        {selectedCountry.votes.toLocaleString('en-US')} votes ·{' '}
                        {formatHoldDuration(
                          computeTotalHoldSeconds(
                            selectedCountry.holdSeconds,
                            selectedIsLeader,
                            snapshot.leaderSinceMs,
                            nowMs
                          )
                        )}{' '}
                        held ·{' '}
                        <span className="font-semibold text-[#fde047]">
                          {selectedIsLeader
                            ? 'Holding Santa!'
                            : `${votesNeeded.toLocaleString('en-US')} to takeover (+10%)`}
                        </span>
                      </p>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 rounded-xl px-2.5 py-1 font-mono-tabular text-xs font-bold border ${
                      isTurboActive
                        ? 'border-amber-300/60 bg-amber-500/20 text-[#fde047]'
                        : 'border-teal-400/40 bg-teal-500/15 text-[#5eead4]'
                    }`}
                  >
                    {isTurboActive
                      ? `TURBO x5 · ${turboRemainingSec}s`
                      : `Combo x${activeMultiplier}`}
                  </span>
                </div>

                {/* Glossy Candy Takeover Progress Bar */}
                <div className="mt-2 h-3 w-full overflow-hidden rounded-full border-2 border-slate-700/90 bg-[#050c1d] p-0.5">
                  <div
                    className={`h-full rounded-full transition-all duration-150 shadow-[inset_0_2px_0_rgba(255,255,255,0.45)] ${
                      selectedIsLeader
                        ? 'bg-gradient-to-r from-[#f59e0b] to-[#fde047]'
                        : 'bg-gradient-to-r from-[#14b8a6] to-[#5eead4]'
                    }`}
                    style={{ width: `${takeoverProgressPct}%` }}
                  />
                </div>
              </div>

              {/* Right: Call Santa Button + Turbo Gauge + Mobile Sheet Triggers */}
              <div className="relative flex shrink-0 items-center gap-2 sm:gap-3">
                <div className="pointer-events-none absolute -top-7 left-1/3 z-20">
                  {floatingPops.map((pop) => (
                    <span
                      key={pop.id}
                      className={`animate-float-score absolute left-0 top-0 whitespace-nowrap font-display text-base font-bold drop-shadow-[0_2px_0_#040917] ${
                        pop.turbo ? 'text-[#fde047]' : 'text-[#5eead4]'
                      }`}
                    >
                      {pop.text}
                    </span>
                  ))}
                </div>

                <button
                  type="button"
                  data-testid="call-santa-btn"
                  onClick={handleTap}
                  className={`flex min-h-[50px] flex-1 lg:flex-none lg:min-w-[220px] items-center justify-center gap-1.5 sm:gap-2 rounded-2xl px-3.5 sm:px-6 py-2.5 font-display text-base sm:text-lg font-bold tracking-wide text-white whitespace-nowrap ${
                    isTurboActive ? 'btn-3d-turbo' : 'btn-3d-red'
                  }`}
                >
                  <Sparkles className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" aria-hidden="true" />
                  <span>Call Santa</span>
                  <span className="hidden sm:inline font-mono-tabular text-xs font-bold opacity-90">
                    [Space]
                  </span>
                </button>

                <div className="hidden sm:block w-24 shrink-0">
                  <div className="flex justify-between text-[11px] font-bold text-amber-100">
                    <span>Turbo</span>
                    <span className="font-mono-tabular text-[#fde047]">
                      {isTurboActive ? 'MAX' : `${combo.gauge}%`}
                    </span>
                  </div>
                  <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full border border-slate-700 bg-[#050c1d] p-0.5">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#f59e0b] to-[#fde047] transition-all duration-150"
                      style={{ width: `${isTurboActive ? 100 : combo.gauge}%` }}
                    />
                  </div>
                </div>

                {/* Mobile Drawer Triggers */}
                <button
                  type="button"
                  onClick={() => setMobileSheet('countries')}
                  className="btn-3d-slate flex min-h-[50px] shrink-0 items-center gap-1.5 rounded-2xl px-2.5 text-xs font-bold text-slate-100 whitespace-nowrap lg:hidden"
                >
                  <Globe2 className="h-4 w-4 text-[#fde047]" aria-hidden="true" />
                  <span>Nations</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMobileSheet('players')}
                  aria-label="Open Top Players"
                  className="btn-3d-slate flex min-h-[50px] min-w-[44px] shrink-0 items-center justify-center rounded-2xl px-2.5 text-xs font-bold text-slate-100 lg:hidden"
                >
                  <Trophy className="h-4 w-4 text-[#fde047]" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setUnreadChatCount(0);
                    setMobileSheet('chat');
                  }}
                  aria-label="Open Country Chat"
                  className="btn-3d-slate relative flex min-h-[50px] min-w-[44px] shrink-0 items-center justify-center rounded-2xl px-2.5 text-xs font-bold text-slate-100 lg:hidden"
                >
                  <MessageSquare className="h-4 w-4 text-[#5eead4]" aria-hidden="true" />
                  {unreadChatCount > 0 && (
                    <span
                      data-testid="mobile-unread-badge"
                      className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full border border-[#040917] bg-[#ef4444] px-1 font-mono-tabular text-[10px] font-bold text-white"
                    >
                      {unreadChatCount > 99 ? '99+' : unreadChatCount}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Desktop Right Sidebar: Nations, Top Players, Country Chat */}
        <aside className="hidden w-[370px] shrink-0 flex-col border-l-2 border-amber-300/20 bg-[#091530] lg:flex xl:w-[400px]">
          <div className="grid shrink-0 grid-cols-3 gap-1.5 border-b border-amber-300/15 bg-[#081227] p-2.5">
            <button
              type="button"
              onClick={() => setSidebarTab('countries')}
              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl px-2 text-xs font-bold whitespace-nowrap ${
                sidebarTab === 'countries'
                  ? 'btn-3d-active-gold text-[#fde047]'
                  : 'btn-3d-slate text-slate-300 hover:text-white'
              }`}
            >
              <Globe2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Nations</span>
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('players')}
              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl px-2 text-xs font-bold whitespace-nowrap ${
                sidebarTab === 'players'
                  ? 'btn-3d-active-gold text-[#fde047]'
                  : 'btn-3d-slate text-slate-300 hover:text-white'
              }`}
            >
              <Trophy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Players</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUnreadChatCount(0);
                setSidebarTab('chat');
              }}
              className={`relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl px-2 text-xs font-bold whitespace-nowrap ${
                sidebarTab === 'chat'
                  ? 'btn-3d-active-teal text-[#5eead4]'
                  : 'btn-3d-slate text-slate-300 hover:text-white'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Chat</span>
              {unreadChatCount > 0 && (
                <span
                  data-testid="desktop-unread-badge"
                  className="rounded-full bg-[#ef4444] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold leading-none text-white"
                >
                  {unreadChatCount > 99 ? '99+' : unreadChatCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex-1 min-h-0">
            {sidebarTab === 'countries' ? (
              <CountryListPanel
                countries={snapshot.countries}
                leaderCode={snapshot.leaderCode}
                leaderSinceMs={snapshot.leaderSinceMs}
                selectedCode={selectedCode}
                nowMs={nowMs}
                recentFlights={snapshot.recentFlights}
                onSelectCountry={handleSelectCountry}
              />
            ) : sidebarTab === 'players' ? (
              <PlayersLeaderboardPanel
                topPlayers={snapshot.topPlayers}
                currentPlayerId={player?.id ?? ''}
                onSelectCountry={handleSelectCountry}
              />
            ) : (
              <CountryChatPanel
                country={selectedCountry}
                messages={chatMessages}
                messageCount={chatCount}
                currentPlayerId={player?.id ?? ''}
                isLoading={chatLoading}
                isSending={chatSending}
                error={chatError}
                onSendMessage={handleSendChatMessage}
              />
            )}
          </div>
        </aside>
      </main>

      {/* Bottom HUD Bar: Player Stats, Rename, Share, Copy Report, Sound Toggle */}
      <footer className="shrink-0 border-t-2 border-amber-300/20 bg-[#081227] px-2.5 py-2 sm:px-5">
        <div className="flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2 text-xs sm:text-sm">
            <span aria-hidden="true" className="shrink-0 text-base">
              {playerCountryObj.flag}
            </span>
            <span data-testid="player-display-name" className="truncate font-display font-bold text-white">
              {player?.name ?? 'Player'}
            </span>
            <button
              type="button"
              onClick={() => setRenameOpen(true)}
              aria-label="Rename player"
              className="btn-3d-slate inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center gap-1 rounded-xl px-2 py-1 text-xs font-semibold text-slate-100"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Rename</span>
            </button>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span
              data-testid="player-total-taps"
              className="shrink-0 font-mono-tabular font-bold text-[#fde047]"
            >
              {(player?.totalTaps ?? 0).toLocaleString('en-US')} taps
            </span>
            <span className="hidden text-slate-300 font-mono-tabular sm:inline">
              · Best x{player?.bestCombo ?? 1}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <a
              href="https://x.com/BakhRustamov"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="X account @BakhRustamov"
              className="btn-3d-slate hidden md:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-amber-100 hover:text-[#fde047]"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current shrink-0" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
              <span>@BakhRustamov</span>
            </a>

            <a
              href={shareIntentUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="share-on-x-link"
              aria-label="Share on X"
              className="btn-3d-gold inline-flex min-h-[36px] sm:min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-bold whitespace-nowrap"
            >
              <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Share on X</span>
              <span className="sm:hidden">Share</span>
            </a>

            <button
              type="button"
              onClick={() => {
                void handleCopyReport();
              }}
              aria-label="Copy Chat Report"
              title="Copy Chat Report"
              className="btn-3d-slate inline-flex min-h-[36px] min-w-[36px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-2 sm:px-3 py-1.5 text-xs font-bold text-slate-100 hover:text-[#fde047] whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Copy Chat Report</span>
            </button>

            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={muted ? 'Unmute sleigh bells' : 'Mute sleigh bells'}
              className="btn-3d-slate flex min-h-[36px] min-w-[36px] sm:min-h-[38px] sm:min-w-[38px] items-center justify-center rounded-xl text-slate-100"
            >
              {muted ? <VolumeX className="h-4 w-4 text-slate-400" /> : <Volume2 className="h-4 w-4 text-[#fde047]" />}
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Sheet for Nations, Top Players, or Country Chat */}
      {mobileSheet && (
        <div
          className="fixed inset-0 z-40 flex flex-col justify-end bg-black/65 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={
            mobileSheet === 'countries'
              ? 'Nations'
              : mobileSheet === 'players'
              ? 'Top Players'
              : 'Country Chat'
          }
        >
          <button
            type="button"
            aria-label="Close sheet backdrop"
            className="flex-1 w-full cursor-default"
            onClick={() => setMobileSheet(null)}
          />
          <div className="card-cartoon animate-sheet-up flex h-[78dvh] flex-col rounded-t-3xl bg-[#091530]">
            <div className="mx-auto my-2.5 h-1.5 w-12 rounded-full bg-amber-200/40" />
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-300/15 px-3 pb-3">
              <div className="grid flex-1 grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobileSheet('countries')}
                  className={`min-h-[42px] rounded-xl px-2 text-xs font-bold whitespace-nowrap ${
                    mobileSheet === 'countries'
                      ? 'btn-3d-active-gold text-[#fde047]'
                      : 'btn-3d-slate text-slate-300'
                  }`}
                >
                  Nations
                </button>
                <button
                  type="button"
                  onClick={() => setMobileSheet('players')}
                  className={`min-h-[42px] rounded-xl px-2 text-xs font-bold whitespace-nowrap ${
                    mobileSheet === 'players'
                      ? 'btn-3d-active-gold text-[#fde047]'
                      : 'btn-3d-slate text-slate-300'
                  }`}
                >
                  Players
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUnreadChatCount(0);
                    setMobileSheet('chat');
                  }}
                  className={`relative min-h-[42px] rounded-xl px-2 text-xs font-bold whitespace-nowrap ${
                    mobileSheet === 'chat'
                      ? 'btn-3d-active-teal text-[#5eead4]'
                      : 'btn-3d-slate text-slate-300'
                  }`}
                >
                  Chat
                  {unreadChatCount > 0 && (
                    <span className="ml-1 inline-flex rounded-full bg-[#ef4444] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold leading-none text-white">
                      {unreadChatCount > 99 ? '99+' : unreadChatCount}
                    </span>
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setMobileSheet(null)}
                aria-label="Close drawer"
                className="btn-3d-slate flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0">
              {mobileSheet === 'countries' ? (
                <CountryListPanel
                  countries={snapshot.countries}
                  leaderCode={snapshot.leaderCode}
                  leaderSinceMs={snapshot.leaderSinceMs}
                  selectedCode={selectedCode}
                  nowMs={nowMs}
                  recentFlights={snapshot.recentFlights}
                  onSelectCountry={(code) => {
                    handleSelectCountry(code);
                    setMobileSheet(null);
                  }}
                />
              ) : mobileSheet === 'players' ? (
                <PlayersLeaderboardPanel
                  topPlayers={snapshot.topPlayers}
                  currentPlayerId={player?.id ?? ''}
                  onSelectCountry={(code) => {
                    handleSelectCountry(code);
                    setMobileSheet(null);
                  }}
                />
              ) : (
                <CountryChatPanel
                  country={selectedCountry}
                  messages={chatMessages}
                  messageCount={chatCount}
                  currentPlayerId={player?.id ?? ''}
                  isLoading={chatLoading}
                  isSending={chatSending}
                  error={chatError}
                  onSendMessage={handleSendChatMessage}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renameOpen && player && (
        <RenameModal
          currentName={player.name}
          isSaving={renameSaving}
          onSave={(newName) => {
            void handleRenameSave(newName);
          }}
          onClose={() => setRenameOpen(false)}
        />
      )}

      {/* Celebratory Santa Takeover Banner with Share on X CTA */}
      {takeoverBanner && (
        <div
          role="status"
          aria-live="polite"
          data-testid="takeover-banner"
          className="card-cartoon fixed left-1/2 top-16 z-50 flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2.5 rounded-2xl bg-[#10234b] px-3.5 py-2 text-xs sm:text-sm font-semibold text-amber-100"
        >
          <Sparkles className="h-4 w-4 shrink-0 text-[#fde047]" aria-hidden="true" />
          <span className="truncate">
            Santa flew from {takeoverBanner.fromFlag} {takeoverBanner.fromName} to{' '}
            <strong className="text-[#fde047]">
              {takeoverBanner.toFlag} {takeoverBanner.toName}
            </strong>
            !
          </span>
          <a
            href={shareIntentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-3d-gold inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold whitespace-nowrap"
          >
            <Share2 className="h-3 w-3" aria-hidden="true" />
            <span>Share on X</span>
          </a>
          <button
            type="button"
            onClick={() => setTakeoverBanner(null)}
            aria-label="Dismiss announcement"
            className="rounded-lg p-1 text-slate-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Non-blocking Toast Notification */}
      {toastMessage && !takeoverBanner && (
        <div
          role="status"
          aria-live="polite"
          className="card-cartoon pointer-events-none fixed left-1/2 top-16 z-50 flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2 rounded-2xl bg-[#0e1e42] px-4 py-2 text-xs sm:text-sm font-semibold text-amber-100 whitespace-nowrap"
        >
          <Check className="h-4 w-4 shrink-0 text-[#fde047]" aria-hidden="true" />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
