import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw, RotateCcw, WifiOff } from 'lucide-react';
import { api } from '../lib/api.ts';
import { getSocket } from '../lib/socket.ts';
import {
  enqueueDelivery,
  getQueuedDeliveries,
  removeQueuedDelivery,
  type QueuedDelivery,
} from '../lib/offlineQueue.ts';
import { useOnlineStatus } from '../hooks/usePWAInstall.ts';
import type { GroundRecord, MatchCardData, MatchSnapshot, TeamSummary } from '../lib/types.ts';
import type { DeliveryInput, DismissalType, ExtraType } from '../modules/scoring/scoring.types.ts';
import { BallOutcomeChip, LoadingRows, MatchCard, SectionHeading } from '../components/MatchComponents.tsx';
import type { AppUser } from '../hooks/useAuth.ts';

interface ScorerPageProps {
  matchId?: string;
  navigate: (path: string) => void;
  appUser: AppUser | null;
  onSignIn: () => void;
}

const DISMISSALS: DismissalType[] = [
  'BOWLED',
  'CAUGHT',
  'LBW',
  'RUN_OUT',
  'STUMPED',
  'HIT_WICKET',
  'RETIRED_OUT',
  'RETIRED_HURT',
];

function makeKey() {
  return `p11-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const ScorerPage: React.FC<ScorerPageProps> = ({ matchId, navigate, appUser, onSignIn }) => {
  const isOnline = useOnlineStatus();

  // Lobby state (when no matchId)
  const [matches, setMatches] = useState<MatchCardData[]>([]);
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [grounds, setGrounds] = useState<GroundRecord[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    teamAId: '',
    teamBId: '',
    groundId: '',
    format: 'T20',
    ballType: 'Leather',
    oversLimit: 20,
    stage: 'FRIENDLY',
  });

  // Active scorer state
  const [snapshot, setSnapshot] = useState<MatchSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Offline queue state
  const [pendingQueue, setPendingQueue] = useState<QueuedDelivery[]>([]);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);

  // Setup state (toss & openers)
  const [tossWinnerId, setTossWinnerId] = useState('');
  const [tossDecision, setTossDecision] = useState<'BAT' | 'BOWL'>('BAT');
  const [openStriker, setOpenStriker] = useState('');
  const [openNonStriker, setOpenNonStriker] = useState('');
  const [openBowler, setOpenBowler] = useState('');

  // Active extra / wicket modal controls
  const [extraModal, setExtraModal] = useState<ExtraType | null>(null);
  const [extraRunsInput, setExtraRunsInput] = useState(0);
  const [batterRunsOnNb, setBatterRunsOnNb] = useState(0);

  const [wicketModal, setWicketModal] = useState(false);
  const [dismissalType, setDismissalType] = useState<DismissalType>('CAUGHT');
  const [dismissedId, setDismissedId] = useState('');
  const [fielderId, setFielderId] = useState('');
  const [newBatterId, setNewBatterId] = useState('');
  const [crossedRunOut, setCrossedRunOut] = useState(false);

  const loadQueue = useCallback(async () => {
    if (!matchId) return;
    try {
      const items = await getQueuedDeliveries(matchId);
      setPendingQueue(items);
    } catch {
      // IndexedDB unavailable in private sandbox
    }
  }, [matchId]);

  const loadMatch = useCallback(async () => {
    if (!matchId) return;
    setLoading(true);
    try {
      const snap = await api.getMatch(matchId);
      setSnapshot(snap);
      setTossWinnerId(snap.match.tossWinnerId || snap.teamA.id);
      const teamAXi = snap.playingXI.filter((p) => p.teamId === snap.teamA.id);
      const teamBXi = snap.playingXI.filter((p) => p.teamId === snap.teamB.id);
      setOpenStriker((prev) => prev || teamAXi[0]?.playerId || '');
      setOpenNonStriker((prev) => prev || teamAXi[1]?.playerId || '');
      setOpenBowler((prev) => prev || teamBXi[8]?.playerId || teamBXi[0]?.playerId || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load match.');
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    if (!matchId) {
      setLoading(true);
      Promise.all([api.getMatches(), api.getTeams(), api.getGrounds()])
        .then(([mRes, tRes, gRes]) => {
          setMatches(mRes.matches.filter((m) => m.status !== 'COMPLETED'));
          setTeams(tRes.teams);
          setGrounds(gRes.grounds);
          if (tRes.teams.length >= 2) {
            setCreateForm((f) => ({
              ...f,
              teamAId: f.teamAId || tRes.teams[0].id,
              teamBId: f.teamBId || tRes.teams[1].id,
              groundId: f.groundId || gRes.grounds[0]?.id || '',
            }));
          }
        })
        .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load lobby'))
        .finally(() => setLoading(false));
      return;
    }

    void loadMatch();
    void loadQueue();
    const socket = getSocket();
    socket.emit('match:join', matchId);
    const onUpdate = (next: MatchSnapshot) => {
      if (next?.match?.id === matchId) setSnapshot(next);
    };
    socket.on('match:score_updated', onUpdate);
    socket.on('match:corrected', onUpdate);
    return () => {
      socket.emit('match:leave', matchId);
      socket.off('match:score_updated', onUpdate);
      socket.off('match:corrected', onUpdate);
    };
  }, [matchId, loadMatch, loadQueue]);

  // Auto-sync queued offline deliveries when online returns
  const syncPendingQueue = useCallback(async () => {
    if (!matchId || !appUser || pendingQueue.length === 0) return;
    setBusy(true);
    setConflictMsg(null);
    let synced = 0;
    for (const item of pendingQueue) {
      try {
        const res = await api.recordDelivery(matchId, item.payload);
        await removeQueuedDelivery(item.id);
        setSnapshot(res.snapshot);
        synced += 1;
      } catch (err) {
        const e = err as Error & { status?: number };
        if (e.status === 409) {
          setConflictMsg('A newer score version exists on the server. Review the latest state before syncing queued balls.');
          await loadMatch();
          break;
        }
        setError(e.message);
        break;
      }
    }
    await loadQueue();
    if (synced > 0) setNotice(`Synced ${synced} offline ${synced === 1 ? 'delivery' : 'deliveries'}.`);
    setBusy(false);
  }, [matchId, appUser, pendingQueue, loadMatch, loadQueue]);

  useEffect(() => {
    if (isOnline && pendingQueue.length > 0 && appUser) {
      void syncPendingQueue();
    }
  }, [isOnline, pendingQueue.length, appUser, syncPendingQueue]);

  const handleCreateMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser) {
      onSignIn();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.createMatch({
        ...createForm,
        groundId: createForm.groundId || null,
        oversLimit: Number(createForm.oversLimit),
      });
      navigate(`/scorer/matches/${res.match.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create match.');
    } finally {
      setBusy(false);
    }
  };

  // --- LOBBY VIEW ---
  if (!matchId) {
    return (
      <div className="mx-auto max-w-[1160px] px-4 md:px-6 py-6 space-y-6">
        <SectionHeading
          title="Scorer Workspace"
          subtitle="Start a new match or continue ball-by-ball scoring"
          actionLabel={showCreate ? 'Hide form' : '+ Create New Match'}
          onAction={() => setShowCreate((v) => !v)}
        />

        {!appUser && (
          <div className="rounded-md border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#0B192C]">Sign in required to submit live scores</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Public viewers can browse live match centres freely. Sign in to create fixtures or score ball by ball.
              </p>
            </div>
            <button
              type="button"
              onClick={onSignIn}
              className="rounded-md bg-[#15803D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14532D] cursor-pointer whitespace-nowrap"
            >
              Sign In with Google
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-md border border-[#C2410C]/40 bg-[#C2410C]/5 px-4 py-3 text-sm text-[#9A3412]">
            {error}
          </div>
        )}

        {showCreate && (
          <form onSubmit={handleCreateMatch} className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
            <h3 className="font-display text-xl font-bold text-[#0B192C]">New Match Setup</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">Team A</span>
                <select
                  value={createForm.teamAId}
                  onChange={(e) => setCreateForm((f) => ({ ...f, teamAId: e.target.value }))}
                  required
                  className="w-full rounded-md border border-slate-300 px-3 py-2 bg-white"
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">Team B</span>
                <select
                  value={createForm.teamBId}
                  onChange={(e) => setCreateForm((f) => ({ ...f, teamBId: e.target.value }))}
                  required
                  className="w-full rounded-md border border-slate-300 px-3 py-2 bg-white"
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">Ground</span>
                <select
                  value={createForm.groundId}
                  onChange={(e) => setCreateForm((f) => ({ ...f, groundId: e.target.value }))}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="">Select ground</option>
                  {grounds.map((g) => (
                    <option key={g.id} value={g.id}>{g.name} ({g.city})</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">Format</span>
                <select
                  value={createForm.format}
                  onChange={(e) => {
                    const fmt = e.target.value;
                    const overs = fmt === 'T10' || fmt === 'TENNIS_10' ? 10 : fmt === 'TENNIS_8' ? 8 : fmt === 'ODI' ? 50 : fmt === 'SUPER_OVER' ? 1 : 20;
                    setCreateForm((f) => ({ ...f, format: fmt, oversLimit: overs }));
                  }}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="T20">T20</option>
                  <option value="T10">T10</option>
                  <option value="ODI">ODI</option>
                  <option value="TENNIS_8">Tennis 8 Overs</option>
                  <option value="TENNIS_10">Tennis 10 Overs</option>
                  <option value="SUPER_OVER">Super Over</option>
                  <option value="CUSTOM">Custom Overs</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">Overs per innings</span>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={createForm.oversLimit}
                  onChange={(e) => setCreateForm((f) => ({ ...f, oversLimit: Number(e.target.value) }))}
                  className="w-full rounded-md border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-600">Ball Type</span>
                <select
                  value={createForm.ballType}
                  onChange={(e) => setCreateForm((f) => ({ ...f, ballType: e.target.value }))}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="Leather">Leather</option>
                  <option value="Tennis">Tennis</option>
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-md border border-slate-300 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-[#15803D] px-5 py-2 text-xs font-semibold text-white hover:bg-[#14532D] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Creating...' : 'Create & Open Scorer'}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <LoadingRows count={3} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {matches.map((m) => (
              <MatchCard key={m.id} match={m} onSelect={(id) => navigate(`/scorer/matches/${id}`)} />
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- ACTIVE MATCH SCORING VIEW ---
  if (loading || !snapshot) {
    return (
      <div className="mx-auto max-w-[1000px] px-4 py-8">
        <LoadingRows count={4} />
      </div>
    );
  }

  const { match, teamA, teamB, playingXI, playerNames, innings } = snapshot;
  const activeInn =
    innings.find((i) => i.inningsNumber === match.currentInningsNumber) ?? innings[innings.length - 1];

  const battingXI = activeInn
    ? playingXI.filter((p) => p.teamId === activeInn.battingTeamId)
    : playingXI.filter((p) => p.teamId === teamA.id);
  const bowlingXI = activeInn
    ? playingXI.filter((p) => p.teamId === activeInn.bowlingTeamId)
    : playingXI.filter((p) => p.teamId === teamB.id);

  const availableBatters = battingXI.filter((p) => {
    const stat = activeInn?.batting[p.playerId];
    return !stat?.isOut && p.playerId !== activeInn?.strikerId && p.playerId !== activeInn?.nonStrikerId;
  });

  const submitDelivery = async (input: DeliveryInput) => {
    if (!appUser) {
      onSignIn();
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);

    const payload = {
      ...input,
      expectedStateVersion: match.stateVersion,
    };

    if (!isOnline) {
      await enqueueDelivery({
        id: input.idempotencyKey,
        matchId: match.id,
        payload,
        queuedAt: Date.now(),
        status: 'pending',
      });
      await loadQueue();
      setNotice('Offline: delivery saved to local queue and will sync automatically.');
      setBusy(false);
      return;
    }

    try {
      const res = await api.recordDelivery(match.id, payload);
      if (res.snapshot) setSnapshot(res.snapshot);
      if (res.overCompleted) setNotice('Over completed! Select the next bowler.');
      if (res.inningsCompleted) setNotice('Innings completed!');
    } catch (err) {
      const e = err as Error & { status?: number };
      if (e.status === 409) {
        setConflictMsg('Score changed in another session. Reloaded latest server state.');
        await loadMatch();
      } else {
        setError(e.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const quickScore = (runs: number) => {
    if (!activeInn?.strikerId || !activeInn?.nonStrikerId || !activeInn?.currentBowlerId) {
      setError('Select striker, non-striker, and current bowler first.');
      return;
    }
    void submitDelivery({
      idempotencyKey: makeKey(),
      strikerId: activeInn.strikerId,
      nonStrikerId: activeInn.nonStrikerId,
      bowlerId: activeInn.currentBowlerId,
      batterRuns: runs,
      extraType: 'NONE',
    });
  };

  const handleStartMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser) {
      onSignIn();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.startMatch(match.id, {
        tossWinnerId: tossWinnerId || teamA.id,
        tossDecision,
        strikerId: openStriker,
        nonStrikerId: openNonStriker,
        bowlerId: openBowler,
      });
      setSnapshot(res.snapshot);
      setNotice('Match started! Ready for ball-by-ball scoring.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start match.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetPlayer = async (update: { strikerId?: string; nonStrikerId?: string; bowlerId?: string }) => {
    if (!appUser) {
      onSignIn();
      return;
    }
    setBusy(true);
    try {
      const res = await api.setActivePlayers(match.id, update);
      setSnapshot(res.snapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update player.');
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    if (!appUser) {
      onSignIn();
      return;
    }
    if (!window.confirm('Undo the last recorded delivery? This action is logged in the audit trail.')) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.undoDelivery(match.id, 'Scorer correction');
      setSnapshot(res.snapshot);
      setNotice('Last delivery undone.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Undo failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEndInnings = async () => {
    if (!appUser) {
      onSignIn();
      return;
    }
    if (!window.confirm('End the current innings now?')) return;
    setBusy(true);
    try {
      const res = await api.endInnings(match.id);
      setSnapshot(res.snapshot);
      setNotice('Innings ended.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to end innings.');
    } finally {
      setBusy(false);
    }
  };

  const swapStrike = () => {
    if (!activeInn?.strikerId || !activeInn?.nonStrikerId) return;
    void handleSetPlayer({
      strikerId: activeInn.nonStrikerId,
      nonStrikerId: activeInn.strikerId,
    });
  };

  const needOpeningSetup =
    match.status === 'UPCOMING' ||
    !activeInn ||
    (!activeInn.strikerId && !activeInn.nonStrikerId && activeInn.legalBalls === 0);

  return (
    <div className="mx-auto max-w-[960px] px-4 py-5 space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/scorer')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0B192C] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Scorer Lobby
        </button>
        <div className="flex items-center gap-2">
          {pendingQueue.length > 0 && (
            <button
              type="button"
              onClick={() => void syncPendingQueue()}
              disabled={busy || !isOnline}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync ({pendingQueue.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate(`/matches/${match.id}`)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B192C] hover:bg-slate-50 cursor-pointer"
          >
            Match Centre
          </button>
        </div>
      </div>

      {/* Banners */}
      {!isOnline && (
        <div className="rounded-md bg-[#C2410C] text-white px-4 py-2.5 text-xs font-semibold flex items-center gap-2">
          <WifiOff className="h-4 w-4" />
          You are offline. Scored balls are queued safely in IndexedDB.
        </div>
      )}
      {conflictMsg && (
        <div className="rounded-md border border-[#C2410C] bg-[#C2410C]/10 px-4 py-2.5 text-xs font-semibold text-[#9A3412]">
          {conflictMsg}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-[#C2410C]/40 bg-[#C2410C]/5 px-4 py-2.5 text-xs font-medium text-[#9A3412]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-[#15803D]/40 bg-[#15803D]/10 px-4 py-2.5 text-xs font-medium text-[#14532D]">
          {notice}
        </div>
      )}

      {/* Match Setup Screen (Pre-Match Toss & Openers) */}
      {match.status === 'UPCOMING' && (
        <form onSubmit={handleStartMatch} className="bg-white border border-slate-200 rounded-md p-6 space-y-5">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#0B192C]">Start Match Setup</h1>
            <p className="text-sm text-slate-500 mt-1">{match.title} · {match.oversLimit} overs ({match.format})</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Toss Winner</span>
              <select
                value={tossWinnerId}
                onChange={(e) => setTossWinnerId(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 bg-white"
              >
                <option value={teamA.id}>{teamA.name}</option>
                <option value={teamB.id}>{teamB.name}</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Decision</span>
              <select
                value={tossDecision}
                onChange={(e) => setTossDecision(e.target.value as 'BAT' | 'BOWL')}
                className="w-full rounded-md border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="BAT">Bat first</option>
                <option value="BOWL">Bowl first</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Opening Striker</span>
              <select
                value={openStriker}
                onChange={(e) => setOpenStriker(e.target.value)}
                required
                className="w-full rounded-md border border-slate-300 px-3 py-2 bg-white"
              >
                {playingXI.map((p) => (
                  <option key={p.playerId} value={p.playerId}>{p.fullName}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Opening Non-Striker</span>
              <select
                value={openNonStriker}
                onChange={(e) => setOpenNonStriker(e.target.value)}
                required
                className="w-full rounded-md border border-slate-300 px-3 py-2 bg-white"
              >
                {playingXI.map((p) => (
                  <option key={p.playerId} value={p.playerId}>{p.fullName}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 md:col-span-2">
              <span className="text-xs font-semibold text-slate-600">Opening Bowler</span>
              <select
                value={openBowler}
                onChange={(e) => setOpenBowler(e.target.value)}
                required
                className="w-full rounded-md border border-slate-300 px-3 py-2 bg-white"
              >
                {playingXI.map((p) => (
                  <option key={p.playerId} value={p.playerId}>{p.fullName}</option>
                ))}
              </select>
            </label>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-[#15803D] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#14532D] cursor-pointer"
          >
            {busy ? 'Starting...' : 'Begin Innings'}
          </button>
        </form>
      )}

      {/* LIVE SCORECARD & KEYPAD */}
      {match.status !== 'UPCOMING' && activeInn && (
        <>
          <section className="rounded-md bg-[#0B192C] text-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-xs text-slate-300">
                  Innings {activeInn.inningsNumber} · {match.format.replace('_', ' ')}
                  {activeInn.targetRuns ? ` · Target ${activeInn.targetRuns}` : ''}
                </div>
                <h1 className="font-display text-3xl font-bold mt-0.5">{activeInn.battingTeamName}</h1>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-4xl font-bold">
                  {activeInn.totalRuns}/{activeInn.wickets}
                </div>
                <div className="text-xs text-slate-300">
                  {activeInn.oversLabel} / {match.oversLimit} overs · CRR {activeInn.currentRunRate.toFixed(2)}
                </div>
              </div>
            </div>

            {activeInn.isFreeHitNext && (
              <div className="mt-3 rounded bg-[#C2410C] px-3 py-1 text-xs font-bold inline-block">
                Free Hit Next Delivery
              </div>
            )}

            <div className="mt-4 pt-4 border-t border-[#1E3459] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-slate-400 mr-1">Last 6:</span>
                {activeInn.recentSixBalls.map((d) => (
                  <BallOutcomeChip
                    key={d.idempotencyKey}
                    label={d.badgeLabel}
                    isWicket={d.isWicket}
                    isFour={d.isFour}
                    isSix={d.isSix}
                  />
                ))}
              </div>
              <span className="text-xs text-slate-300 font-mono">
                Extras: {activeInn.extras.total}
              </span>
            </div>
          </section>

          {/* Player Selectors */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="bg-white border border-slate-200 rounded-md p-3">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Striker *</label>
              <select
                value={activeInn.strikerId ?? ''}
                onChange={(e) => void handleSetPlayer({ strikerId: e.target.value })}
                className="w-full rounded border border-slate-300 px-2.5 py-2 text-sm font-semibold text-[#0B192C] bg-white"
              >
                <option value="">Select striker</option>
                {battingXI.map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    {p.fullName}
                    {activeInn.batting[p.playerId] ? ` (${activeInn.batting[p.playerId].runs}/${activeInn.batting[p.playerId].ballsFaced})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-3">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Non-Striker</label>
              <select
                value={activeInn.nonStrikerId ?? ''}
                onChange={(e) => void handleSetPlayer({ nonStrikerId: e.target.value })}
                className="w-full rounded border border-slate-300 px-2.5 py-2 text-sm font-semibold text-[#0B192C] bg-white"
              >
                <option value="">Select non-striker</option>
                {battingXI.map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    {p.fullName}
                    {activeInn.batting[p.playerId] ? ` (${activeInn.batting[p.playerId].runs}/${activeInn.batting[p.playerId].ballsFaced})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-3">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Bowler</label>
              <select
                value={activeInn.currentBowlerId ?? ''}
                onChange={(e) => void handleSetPlayer({ bowlerId: e.target.value })}
                className="w-full rounded border border-slate-300 px-2.5 py-2 text-sm font-semibold text-[#0B192C] bg-white"
              >
                <option value="">Select bowler</option>
                {bowlingXI.map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    {p.fullName}
                    {activeInn.bowling[p.playerId] ? ` (${activeInn.bowling[p.playerId].wickets}/${activeInn.bowling[p.playerId].runsConceded})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* Ergonomic Scoring Pad */}
          {match.status === 'LIVE' && !needOpeningSetup && (
            <section className="bg-white border border-slate-200 rounded-md p-4 md:p-5 space-y-4">
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                {[0, 1, 2, 3, 4, 6].map((run) => (
                  <button
                    key={run}
                    type="button"
                    disabled={busy}
                    onClick={() => quickScore(run)}
                    className={`min-h-[60px] rounded-md font-display text-3xl font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-50 ${
                      run === 6
                        ? 'bg-[#15803D] text-white hover:bg-[#14532D]'
                        : run === 4
                          ? 'bg-[#0B192C] text-white hover:bg-[#1E3459]'
                          : 'bg-slate-100 text-[#0B192C] hover:bg-slate-200 border border-slate-200'
                    }`}
                  >
                    {run}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(['WIDE', 'NO_BALL', 'BYE', 'LEG_BYE', 'PENALTY'] as ExtraType[]).map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setExtraModal(ex);
                      setExtraRunsInput(ex === 'PENALTY' ? 5 : ex === 'BYE' || ex === 'LEG_BYE' ? 1 : 0);
                      setBatterRunsOnNb(0);
                    }}
                    className="min-h-[44px] rounded-md border border-slate-300 bg-white text-xs font-semibold text-[#0B192C] hover:bg-slate-50 cursor-pointer"
                  >
                    {ex.replace('_', ' ')}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDismissedId(activeInn.strikerId || '');
                    setNewBatterId(availableBatters[0]?.playerId || '');
                    setFielderId(bowlingXI[0]?.playerId || '');
                    setWicketModal(true);
                  }}
                  className="min-h-[48px] rounded-md bg-[#C2410C] text-sm font-bold text-white hover:bg-[#9A3412] cursor-pointer"
                >
                  Wicket
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={swapStrike}
                  className="min-h-[48px] rounded-md border border-slate-300 bg-white text-xs font-semibold text-[#0B192C] hover:bg-slate-50 cursor-pointer"
                >
                  Swap Strike
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleUndo()}
                  className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-[#0B192C] hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Undo Last
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleEndInnings()}
                  className="min-h-[48px] rounded-md border border-[#0B192C] text-xs font-semibold text-[#0B192C] hover:bg-slate-100 cursor-pointer"
                >
                  End Innings
                </button>
              </div>
            </section>
          )}

          {match.status === 'COMPLETED' && (
            <div className="bg-white border border-slate-200 rounded-md p-6 text-center space-y-2">
              <div className="text-xs font-semibold text-[#15803D]">Match Completed</div>
              <div className="font-display text-2xl font-bold text-[#0B192C]">{match.resultSummary}</div>
              <button
                type="button"
                onClick={() => navigate(`/matches/${match.id}`)}
                className="mt-2 rounded-md bg-[#0B192C] px-5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                View Full Scorecard
              </button>
            </div>
          )}
        </>
      )}

      {/* Extras Modal */}
      {extraModal && activeInn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-md bg-white p-5 space-y-4 border border-slate-200">
            <h3 className="font-display text-xl font-bold text-[#0B192C]">
              Record {extraModal.replace('_', ' ')}
            </h3>
            {extraModal === 'NO_BALL' && (
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-slate-600">Runs scored off the bat</span>
                <input
                  type="number"
                  min={0}
                  max={6}
                  value={batterRunsOnNb}
                  onChange={(e) => setBatterRunsOnNb(Number(e.target.value))}
                  className="w-full rounded border border-slate-300 px-3 py-2"
                />
              </label>
            )}
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-600">
                {extraModal === 'WIDE'
                  ? 'Additional running extras (on top of +1 wide)'
                  : extraModal === 'NO_BALL'
                    ? 'Additional bye/leg-bye extras (on top of +1 NB)'
                    : 'Extra runs'}
              </span>
              <input
                type="number"
                min={0}
                max={10}
                value={extraRunsInput}
                onChange={(e) => setExtraRunsInput(Number(e.target.value))}
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setExtraModal(null)}
                className="rounded-md border border-slate-300 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!activeInn.strikerId || !activeInn.nonStrikerId || !activeInn.currentBowlerId) return;
                  const ex = extraModal;
                  setExtraModal(null);
                  void submitDelivery({
                    idempotencyKey: makeKey(),
                    strikerId: activeInn.strikerId,
                    nonStrikerId: activeInn.nonStrikerId,
                    bowlerId: activeInn.currentBowlerId,
                    batterRuns: ex === 'NO_BALL' ? batterRunsOnNb : 0,
                    extraRuns: extraRunsInput,
                    extraType: ex,
                  });
                }}
                className="rounded-md bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Record Delivery
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Wicket Modal */}
      {wicketModal && activeInn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-md bg-white p-5 space-y-4 border border-slate-200">
            <h3 className="font-display text-xl font-bold text-[#C2410C]">Record Wicket</h3>
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-600">Dismissal Type</span>
                <select
                  value={dismissalType}
                  onChange={(e) => setDismissalType(e.target.value as DismissalType)}
                  className="w-full rounded border border-slate-300 px-3 py-2 bg-white text-sm"
                >
                  {DISMISSALS.map((d) => (
                    <option key={d} value={d}>{d.replace('_', ' ')}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-slate-600">Dismissed Batter</span>
                <select
                  value={dismissedId}
                  onChange={(e) => setDismissedId(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 bg-white text-sm"
                >
                  {activeInn.strikerId && (
                    <option value={activeInn.strikerId}>{playerNames[activeInn.strikerId] ?? 'Striker'}</option>
                  )}
                  {activeInn.nonStrikerId && (
                    <option value={activeInn.nonStrikerId}>{playerNames[activeInn.nonStrikerId] ?? 'Non-Striker'}</option>
                  )}
                </select>
              </label>
              {['CAUGHT', 'RUN_OUT', 'STUMPED'].includes(dismissalType) && (
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-600">Fielder</span>
                  <select
                    value={fielderId}
                    onChange={(e) => setFielderId(e.target.value)}
                    className="w-full rounded border border-slate-300 px-3 py-2 bg-white text-sm"
                  >
                    <option value="">Select fielder</option>
                    {bowlingXI.map((p) => (
                      <option key={p.playerId} value={p.playerId}>{p.fullName}</option>
                    ))}
                  </select>
                </label>
              )}
              {dismissalType === 'RUN_OUT' && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={crossedRunOut}
                    onChange={(e) => setCrossedRunOut(e.target.checked)}
                  />
                  Batters crossed before dismissal
                </label>
              )}
              <label className="block space-y-1">
                <span className="font-semibold text-slate-600">Incoming Batter</span>
                <select
                  value={newBatterId}
                  onChange={(e) => setNewBatterId(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 bg-white text-sm"
                >
                  <option value="">None (All out / Last wicket)</option>
                  {availableBatters.map((p) => (
                    <option key={p.playerId} value={p.playerId}>{p.fullName}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWicketModal(false)}
                className="rounded-md border border-slate-300 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!activeInn.strikerId || !activeInn.nonStrikerId || !activeInn.currentBowlerId || !dismissedId) return;
                  setWicketModal(false);
                  void submitDelivery({
                    idempotencyKey: makeKey(),
                    strikerId: activeInn.strikerId,
                    nonStrikerId: activeInn.nonStrikerId,
                    bowlerId: activeInn.currentBowlerId,
                    batterRuns: 0,
                    extraType: 'NONE',
                    wicket: {
                      dismissalType,
                      dismissedPlayerId: dismissedId,
                      fielderId: ['CAUGHT', 'RUN_OUT', 'STUMPED'].includes(dismissalType) ? fielderId || null : null,
                      newBatterId: newBatterId || null,
                      crossedBeforeDismissal: crossedRunOut,
                    },
                  });
                }}
                className="rounded-md bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Confirm Wicket
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
