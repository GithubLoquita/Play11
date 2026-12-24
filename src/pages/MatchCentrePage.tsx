import React, { useEffect, useState } from 'react';
import { ArrowLeft, ClipboardEdit } from 'lucide-react';
import { api } from '../lib/api.ts';
import { getSocket } from '../lib/socket.ts';
import type { MatchSnapshot } from '../lib/types.ts';
import { BallOutcomeChip, LoadingRows, TeamCrest } from '../components/MatchComponents.tsx';

interface MatchCentrePageProps {
  matchId: string;
  navigate: (path: string) => void;
}

export const MatchCentrePage: React.FC<MatchCentrePageProps> = ({ matchId, navigate }) => {
  const [snapshot, setSnapshot] = useState<MatchSnapshot | null>(null);
  const [tab, setTab] = useState<'summary' | 'scorecard' | 'commentary' | 'info'>('summary');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    api
      .getMatch(matchId)
      .then((snap) => {
        if (active) setSnapshot(snap);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load match.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    // Real-time Socket.IO room subscription
    const socket = getSocket();
    socket.emit('match:join', matchId);

    const onUpdate = (next: MatchSnapshot) => {
      if (next?.match?.id === matchId && active) {
        setSnapshot(next);
      }
    };

    socket.on('match:score_updated', onUpdate);
    socket.on('match:corrected', onUpdate);
    socket.on('match:started', onUpdate);

    return () => {
      active = false;
      socket.emit('match:leave', matchId);
      socket.off('match:score_updated', onUpdate);
      socket.off('match:corrected', onUpdate);
      socket.off('match:started', onUpdate);
    };
  }, [matchId]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1160px] px-4 md:px-6 py-8">
        <LoadingRows count={4} />
      </div>
    );
  }

  if (error || !snapshot) {
    return (
      <div className="mx-auto max-w-[1160px] px-4 md:px-6 py-12 text-center">
        <p className="text-base font-semibold text-[#0B192C]">{error || 'Match not found.'}</p>
        <button
          type="button"
          onClick={() => navigate('/matches')}
          className="mt-4 rounded-md bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          Back to Matches
        </button>
      </div>
    );
  }

  const { match, teamA, teamB, ground, tournament, innings, playerNames, commentary, ruleset, evaluation } = snapshot;
  const activeInnings =
    innings.find((i) => i.inningsNumber === match.currentInningsNumber) ?? innings[innings.length - 1];

  const striker = activeInnings?.strikerId ? activeInnings.batting[activeInnings.strikerId] : null;
  const nonStriker = activeInnings?.nonStrikerId ? activeInnings.batting[activeInnings.nonStrikerId] : null;
  const bowler = activeInnings?.currentBowlerId ? activeInnings.bowling[activeInnings.currentBowlerId] : null;

  return (
    <div>
      {/* Dark Navy Scoreboard Header */}
      <section className="bg-[#0B192C] text-white border-b border-[#1E3459]">
        <div className="mx-auto max-w-[1160px] px-4 md:px-6 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <button
              type="button"
              onClick={() => navigate('/matches')}
              className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All matches
            </button>
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-300">
                {match.format.replace('_', ' ')} · {match.ballType} Ball
                {tournament ? ` · ${tournament.name}` : ''}
              </span>
              {match.status !== 'COMPLETED' && (
                <button
                  type="button"
                  onClick={() => navigate(`/scorer/matches/${match.id}`)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#15803D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#14532D] cursor-pointer whitespace-nowrap"
                >
                  <ClipboardEdit className="h-3.5 w-3.5" />
                  Scorer Mode
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-7 space-y-3">
              {innings.length > 0 ? (
                innings.map((inn) => {
                  const t = inn.battingTeamId === teamA.id ? teamA : teamB;
                  const isCurr = inn.inningsNumber === activeInnings?.inningsNumber;
                  return (
                    <div key={inn.id} className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <TeamCrest shortName={t.shortName} color={t.accentColor} />
                        <div>
                          <div className={`text-base font-bold ${isCurr ? 'text-white' : 'text-slate-300'}`}>
                            {t.name}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Innings {inn.inningsNumber}
                            {inn.status === 'IN_PROGRESS' ? ' · Batting' : ' · Completed'}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className={`text-2xl md:text-3xl font-bold ${isCurr ? 'text-white' : 'text-slate-300'}`}>
                          {inn.totalRuns}/{inn.wickets}
                        </div>
                        <div className="text-xs text-slate-400">({inn.oversLabel} / {match.oversLimit} ov)</div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-lg font-bold">{match.title} — Not started yet</div>
              )}
            </div>

            <div className="md:col-span-5 md:border-l md:border-[#1E3459] md:pl-6 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#EA580C]">
                {match.status === 'LIVE' ? 'Live Status' : match.status === 'COMPLETED' ? 'Result' : 'Scheduled'}
              </div>
              <p className="text-base font-semibold text-white">
                {match.resultSummary ?? evaluation?.summary ?? 'Waiting for toss and opening players'}
              </p>
              {activeInnings && (
                <div className="pt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs font-mono text-slate-300 tabular-nums">
                  <span>CRR: <strong className="text-white">{activeInnings.currentRunRate.toFixed(2)}</strong></span>
                  {activeInnings.requiredRunRate !== null && (
                    <span>RRR: <strong className="text-white">{activeInnings.requiredRunRate.toFixed(2)}</strong></span>
                  )}
                  {activeInnings.targetRuns !== null && (
                    <span>Target: <strong className="text-white">{activeInnings.targetRuns}</strong></span>
                  )}
                </div>
              )}
              {ground && (
                <p className="text-xs text-slate-400 pt-1">
                  {ground.name}, {ground.city}, {ground.state}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="mx-auto max-w-[1160px] px-4 md:px-6 flex items-center gap-6 overflow-x-auto border-t border-[#1E3459]/70">
          {([
            ['summary', 'Summary'],
            ['scorecard', 'Scorecard'],
            ['commentary', 'Commentary'],
            ['info', 'Match Info'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === key ? 'border-[#16A34A] text-white' : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Body Content */}
      <div className="mx-auto max-w-[1160px] px-4 md:px-6 py-6">
        {tab === 'summary' && activeInnings && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-5">
              {/* At the Crease */}
              <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-[#0B192C]">
                  Batters at the Crease
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-xs text-slate-500 border-b border-slate-100">
                      <tr>
                        <th className="px-4 py-2 text-left font-medium">Batter</th>
                        <th className="px-3 py-2 text-right font-medium">R</th>
                        <th className="px-3 py-2 text-right font-medium">B</th>
                        <th className="px-3 py-2 text-right font-medium">4s</th>
                        <th className="px-3 py-2 text-right font-medium">6s</th>
                        <th className="px-4 py-2 text-right font-medium">SR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {[
                        { data: striker, isStriker: true },
                        { data: nonStriker, isStriker: false },
                      ]
                        .filter((x) => x.data)
                        .map((x, idx) => (
                          <tr key={idx}>
                            <td className="px-4 py-3 font-sans font-semibold text-[#0B192C]">
                              {playerNames[x.data!.playerId] ?? 'Batter'}
                              {x.isStriker && <span className="ml-1 text-[#15803D]">*</span>}
                            </td>
                            <td className="px-3 py-3 text-right font-bold">{x.data!.runs}</td>
                            <td className="px-3 py-3 text-right text-slate-600">{x.data!.ballsFaced}</td>
                            <td className="px-3 py-3 text-right text-slate-600">{x.data!.fours}</td>
                            <td className="px-3 py-3 text-right text-slate-600">{x.data!.sixes}</td>
                            <td className="px-4 py-3 text-right text-slate-600">{x.data!.strikeRate.toFixed(1)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Current Bowler */}
              <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-[#0B192C]">
                  Current Bowler
                </div>
                {bowler ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-xs text-slate-500 border-b border-slate-100">
                        <tr>
                          <th className="px-4 py-2 text-left font-medium">Bowler</th>
                          <th className="px-3 py-2 text-right font-medium">O</th>
                          <th className="px-3 py-2 text-right font-medium">M</th>
                          <th className="px-3 py-2 text-right font-medium">R</th>
                          <th className="px-3 py-2 text-right font-medium">W</th>
                          <th className="px-4 py-2 text-right font-medium">Econ</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono tabular-nums">
                        <tr>
                          <td className="px-4 py-3 font-sans font-semibold text-[#0B192C]">
                            {playerNames[bowler.playerId] ?? 'Bowler'}
                          </td>
                          <td className="px-3 py-3 text-right">{bowler.oversLabel}</td>
                          <td className="px-3 py-3 text-right text-slate-600">{bowler.maidens}</td>
                          <td className="px-3 py-3 text-right text-slate-600">{bowler.runsConceded}</td>
                          <td className="px-3 py-3 text-right font-bold text-[#15803D]">{bowler.wickets}</td>
                          <td className="px-4 py-3 text-right text-slate-600">{bowler.economy.toFixed(2)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="p-4 text-sm text-slate-500">Next bowler will be selected at the start of the over.</p>
                )}
              </div>

              {/* Recent Deliveries */}
              <div className="bg-white border border-slate-200 rounded-md p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold text-[#0B192C]">Recent Deliveries</h3>
                  {activeInnings.isFreeHitNext && (
                    <span className="text-xs font-bold text-[#C2410C]">FREE HIT NEXT</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {activeInnings.recentSixBalls.map((d) => (
                    <BallOutcomeChip
                      key={d.idempotencyKey}
                      label={d.badgeLabel}
                      isWicket={d.isWicket}
                      isFour={d.isFour}
                      isSix={d.isSix}
                    />
                  ))}
                  {activeInnings.recentSixBalls.length === 0 && (
                    <span className="text-xs text-slate-500">No deliveries bowled yet in this innings.</span>
                  )}
                </div>
              </div>
            </div>

            {/* Right Sidebar: Partnership + FOW + Latest Commentary */}
            <div className="lg:col-span-4 space-y-5">
              <div className="bg-white border border-slate-200 rounded-md p-4">
                <h3 className="text-xs font-semibold text-[#0B192C] mb-2">Current Partnership</h3>
                {activeInnings.currentPartnership ? (
                  <div className="flex items-baseline justify-between font-mono tabular-nums">
                    <span className="text-2xl font-bold text-[#0B192C]">
                      {activeInnings.currentPartnership.runs}
                      <span className="text-sm font-normal text-slate-500 ml-1">
                        ({activeInnings.currentPartnership.balls} balls)
                      </span>
                    </span>
                    <span className="text-xs font-sans text-slate-500">
                      Wicket #{activeInnings.currentPartnership.wicketNumber}
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">Innings between wickets or completed.</p>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-md p-4">
                <h3 className="text-xs font-semibold text-[#0B192C] mb-3">Latest Ball-by-Ball</h3>
                <div className="space-y-3">
                  {commentary.slice(0, 6).map((c) => (
                    <div key={c.id} className="flex gap-3 text-xs border-b border-slate-100 pb-2.5 last:border-0 last:pb-0">
                      <span className="font-mono font-semibold text-slate-500 w-9 shrink-0 tabular-nums">
                        {c.overLabel}
                      </span>
                      <p className={`leading-relaxed ${c.highlightType === 'WICKET' ? 'font-semibold text-[#C2410C]' : c.highlightType === 'SIX' || c.highlightType === 'FOUR' ? 'font-semibold text-[#15803D]' : 'text-slate-700'}`}>
                        {c.text}
                      </p>
                    </div>
                  ))}
                  {commentary.length === 0 && (
                    <p className="text-xs text-slate-500">Commentary updates appear as balls are scored.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'scorecard' && (
          <div className="space-y-8">
            {innings.map((inn) => {
              const batters = Object.values(inn.batting).sort((a, b) => a.battingPosition - b.battingPosition);
              const bowlers = Object.values(inn.bowling);
              return (
                <div key={inn.id} className="bg-white border border-slate-200 rounded-md overflow-hidden">
                  <div className="px-5 py-3.5 bg-[#0B192C] text-white flex items-center justify-between">
                    <span className="font-display text-xl font-bold">{inn.battingTeamName} Innings</span>
                    <span className="font-mono font-bold tabular-nums">
                      {inn.totalRuns}/{inn.wickets} ({inn.oversLabel} ov)
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">Batter</th>
                          <th className="px-3 py-2.5 text-left font-semibold">Dismissal</th>
                          <th className="px-3 py-2.5 text-right font-semibold">R</th>
                          <th className="px-3 py-2.5 text-right font-semibold">B</th>
                          <th className="px-3 py-2.5 text-right font-semibold">4s</th>
                          <th className="px-3 py-2.5 text-right font-semibold">6s</th>
                          <th className="px-4 py-2.5 text-right font-semibold">SR</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {batters.map((b) => (
                          <tr key={b.playerId} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-semibold text-[#0B192C] whitespace-nowrap">
                              {playerNames[b.playerId] ?? 'Batter'}
                            </td>
                            <td className="px-3 py-2.5 text-xs text-slate-500">{b.dismissalText}</td>
                            <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">{b.runs}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums">{b.ballsFaced}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums">{b.fours}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums">{b.sixes}</td>
                            <td className="px-4 py-2.5 text-right font-mono text-slate-600 tabular-nums">{b.strikeRate.toFixed(1)}</td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50/70 text-xs text-slate-600">
                          <td className="px-4 py-2 font-semibold" colSpan={2}>
                            Extras (wd {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes}, p {inn.extras.penalty})
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">{inn.extras.total}</td>
                          <td colSpan={4} />
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {inn.fallOfWickets.length > 0 && (
                    <div className="px-4 py-3 border-t border-slate-200 text-xs text-slate-600">
                      <span className="font-semibold text-[#0B192C] mr-2">Fall of wickets:</span>
                      {inn.fallOfWickets
                        .map((f) => `${f.wicketNumber}-${f.scoreAtFall} (${playerNames[f.dismissedPlayerId] ?? 'Batter'}, ${f.overLabel})`)
                        .join(' · ')}
                    </div>
                  )}

                  <div className="border-t border-slate-200 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">Bowler</th>
                          <th className="px-3 py-2.5 text-right font-semibold">O</th>
                          <th className="px-3 py-2.5 text-right font-semibold">M</th>
                          <th className="px-3 py-2.5 text-right font-semibold">R</th>
                          <th className="px-3 py-2.5 text-right font-semibold">W</th>
                          <th className="px-3 py-2.5 text-right font-semibold">WD</th>
                          <th className="px-3 py-2.5 text-right font-semibold">NB</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Econ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {bowlers.map((bw) => (
                          <tr key={bw.playerId}>
                            <td className="px-4 py-2.5 font-sans font-semibold text-[#0B192C]">
                              {playerNames[bw.playerId] ?? 'Bowler'}
                            </td>
                            <td className="px-3 py-2.5 text-right">{bw.oversLabel}</td>
                            <td className="px-3 py-2.5 text-right text-slate-600">{bw.maidens}</td>
                            <td className="px-3 py-2.5 text-right text-slate-600">{bw.runsConceded}</td>
                            <td className="px-3 py-2.5 text-right font-bold text-[#15803D]">{bw.wickets}</td>
                            <td className="px-3 py-2.5 text-right text-slate-600">{bw.wides}</td>
                            <td className="px-3 py-2.5 text-right text-slate-600">{bw.noBalls}</td>
                            <td className="px-4 py-2.5 text-right text-slate-600">{bw.economy.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
            {innings.length === 0 && (
              <p className="text-sm text-slate-500">Scorecards populate once the match begins.</p>
            )}
          </div>
        )}

        {tab === 'commentary' && (
          <div className="bg-white border border-slate-200 rounded-md divide-y divide-slate-100">
            {commentary.map((c) => (
              <div key={c.id} className="px-5 py-3.5 flex gap-4 text-sm">
                <span className="font-mono font-semibold text-slate-500 w-10 shrink-0 tabular-nums">
                  {c.overLabel}
                </span>
                <p
                  className={
                    c.highlightType === 'WICKET'
                      ? 'font-semibold text-[#C2410C]'
                      : c.highlightType === 'SIX' || c.highlightType === 'FOUR'
                        ? 'font-semibold text-[#15803D]'
                        : 'text-slate-700'
                  }
                >
                  {c.text}
                </p>
              </div>
            ))}
            {commentary.length === 0 && (
              <p className="p-8 text-center text-sm text-slate-500">No ball-by-ball commentary recorded yet.</p>
            )}
          </div>
        )}

        {tab === 'info' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3 text-sm">
              <h3 className="font-display text-xl font-bold text-[#0B192C]">Playing Conditions</h3>
              <dl className="divide-y divide-slate-100">
                <div className="py-2 flex justify-between"><dt className="text-slate-500">Format</dt><dd className="font-semibold">{ruleset.format}</dd></div>
                <div className="py-2 flex justify-between"><dt className="text-slate-500">Overs per innings</dt><dd className="font-mono font-semibold">{ruleset.oversPerInnings}</dd></div>
                <div className="py-2 flex justify-between"><dt className="text-slate-500">Max overs / bowler</dt><dd className="font-mono font-semibold">{ruleset.maxOversPerBowler}</dd></div>
                <div className="py-2 flex justify-between"><dt className="text-slate-500">Free hit on no-ball</dt><dd className="font-semibold">{ruleset.freeHitOnNoBall ? 'Yes' : 'No'}</dd></div>
                <div className="py-2 flex justify-between"><dt className="text-slate-500">Super over on tie</dt><dd className="font-semibold">{ruleset.allowSuperOver ? 'Enabled' : 'Disabled'}</dd></div>
                <div className="py-2 flex justify-between"><dt className="text-slate-500">Ball type</dt><dd className="font-semibold">{match.ballType}</dd></div>
                <div className="py-2 flex justify-between"><dt className="text-slate-500">Verification</dt><dd className="font-semibold">{match.isVerified ? 'Verified Match' : 'Pending Verification'}</dd></div>
              </dl>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3 text-sm">
              <h3 className="font-display text-xl font-bold text-[#0B192C]">Venue & Toss</h3>
              <p className="text-slate-700">
                {ground ? `${ground.name} — ${ground.city}, ${ground.district}, ${ground.state} (${ground.pitchType} pitch, ${ground.boundarySize} boundary)` : 'Ground not specified'}
              </p>
              {match.tossWinnerId && (
                <p className="text-slate-600">
                  Toss: <strong>{match.tossWinnerId === teamA.id ? teamA.name : teamB.name}</strong> won the toss and elected to <strong>{match.tossDecision}</strong>.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
