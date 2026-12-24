import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { MatchCardData, PlayerRecord, TournamentRecord } from '../lib/types.ts';
import { MatchCard, SectionHeading, TeamCrest } from '../components/MatchComponents.tsx';

interface HomePageProps {
  navigate: (path: string) => void;
}

const HERO_IMG = '/src/assets/images/hero_stadium_dusk_1798060869276.jpg';
const TROPHY_IMG = '/src/assets/images/tournament_cup_trophy_1798060871039.jpg';
const GROUND_IMG = '/src/assets/images/ground_aerial_view_1798060869693.jpg';
const SCORER_IMG = '/src/assets/images/scorer_desk_notebook_1798060870226.jpg';

export const HomePage: React.FC<HomePageProps> = ({ navigate }) => {
  const [matches, setMatches] = useState<MatchCardData[]>([]);
  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);
  const [topBatters, setTopBatters] = useState<PlayerRecord[]>([]);
  const [topBowlers, setTopBowlers] = useState<PlayerRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([api.getMatches(), api.getTournaments(), api.getRankings()])
      .then(([mRes, tRes, rRes]) => {
        if (!active) return;
        setMatches(mRes.matches);
        setTournaments(tRes.tournaments);
        setTopBatters(rRes.batting.slice(0, 5));
        setTopBowlers(rRes.bowling.slice(0, 5));
      })
      .catch((err) => console.error('Home load failed:', err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const featured = matches.find((m) => m.status === 'LIVE') ?? matches[0];
  const featInnA = featured?.inningsSummary.find((i) => i.battingTeamId === featured.teamA?.id);
  const featInnB = featured?.inningsSummary.find((i) => i.battingTeamId === featured.teamB?.id);

  return (
    <div>
      {/* Horizontal Scoreboard Strip */}
      <section className="bg-white border-b border-slate-200">
        <div className="mx-auto max-w-[1240px] px-4 md:px-6 py-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-[#0B192C]">
              Featured Matches · India Community Circuit
            </span>
            <button
              type="button"
              onClick={() => navigate('/matches')}
              className="text-xs font-semibold text-[#15803D] hover:text-[#14532D] cursor-pointer"
            >
              View all matches
            </button>
          </div>
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-[132px] rounded-md border border-slate-200 bg-slate-50 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="flex overflow-x-auto gap-3 pb-1 snap-x">
              {matches.slice(0, 6).map((m) => (
                <div key={m.id} className="snap-start shrink-0 w-[290px]">
                  <MatchCard match={m} onSelect={(id) => navigate(`/matches/${id}`)} compact />
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Main Content Container */}
      <div className="mx-auto max-w-[1240px] px-4 md:px-6 py-6 md:py-8 space-y-10">
        {/* Dominant Hero Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-8 relative min-h-[340px] rounded-md overflow-hidden border border-[#1E3459] bg-[#0B192C]">
            <img
              src={HERO_IMG}
              alt="Indian club cricket match under warm dusk stadium lights"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07111F]/95 via-[#07111F]/55 to-[#07111F]/25" />
            <div className="relative z-10 flex h-full flex-col justify-end p-6 md:p-8 text-white">
              <div className="text-xs font-medium text-slate-200">
                India&apos;s Cricket Community Platform · Digital Scoring & Statistics
              </div>
              <h1 className="mt-2 font-display text-4xl md:text-5xl font-bold leading-[1.02] tracking-tight max-w-2xl [text-wrap:balance]">
                Every local match, scored ball by ball.
              </h1>
              <p className="mt-3 text-sm md:text-base text-slate-200 max-w-xl leading-relaxed">
                Track leather-ball clubs, village tournaments, and night tennis-ball leagues with
                real-time scorecards, accurate net run rates, and verified career records.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate(featured ? `/matches/${featured.id}` : '/live')}
                  className="inline-flex items-center gap-2 rounded-md bg-[#15803D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#14532D] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Open Live Match Centre
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/scorer')}
                  className="inline-flex items-center gap-2 rounded-md bg-white/10 border border-white/25 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Start Scoring
                </button>
              </div>
            </div>
          </div>

          {/* Right Featured Live Score Panel */}
          <aside className="lg:col-span-4 rounded-md border border-slate-200 bg-white p-5 flex flex-col justify-between">
            {featured ? (
              <>
                <div>
                  <div className="text-xs text-slate-500">
                    <span className="font-semibold text-[#C2410C]">
                      {featured.status === 'LIVE' ? 'Live Now' : featured.status}
                    </span>
                    <span className="mx-1.5">·</span>
                    <span>{featured.format.replace('_', ' ')}</span>
                    {featured.tournament && (
                      <>
                        <span className="mx-1.5">·</span>
                        <span>{featured.tournament.shortName}</span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-2 font-display text-2xl font-bold text-[#0B192C] leading-tight">
                    {featured.title}
                  </h2>
                  {featured.ground && (
                    <p className="mt-1 text-xs text-slate-500">
                      {featured.ground.name}, {featured.ground.city}
                    </p>
                  )}

                  <div className="mt-5 space-y-4 border-y border-slate-100 py-4">
                    {[
                      { team: featured.teamA, inn: featInnA },
                      { team: featured.teamB, inn: featInnB },
                    ].map((r, i) => (
                      <div key={i} className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <TeamCrest
                            shortName={r.team?.shortName ?? 'TM'}
                            color={r.team?.accentColor}
                          />
                          <span className="font-semibold text-sm text-[#0B192C] truncate">
                            {r.team?.name}
                          </span>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-lg font-bold text-[#0B192C]">
                            {r.inn ? `${r.inn.totalRuns}/${r.inn.wickets}` : 'Yet to bat'}
                          </div>
                          {r.inn && (
                            <div className="text-[11px] text-slate-500">{r.inn.oversLabel} ov</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <p className="mt-4 text-sm font-medium text-[#15803D]">
                    {featured.resultSummary ??
                      (featured.inningsSummary[1]?.targetRuns
                        ? `Target set at ${featured.inningsSummary[1].targetRuns} runs`
                        : `${featured.oversLimit}-over fixture in play`)}
                  </p>
                </div>

                <div className="mt-6 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => navigate(`/matches/${featured.id}`)}
                    className="rounded-md bg-[#0B192C] py-2.5 text-xs font-semibold text-white hover:bg-[#112240] cursor-pointer"
                  >
                    Full Scorecard
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/scorer/matches/${featured.id}`)}
                    className="rounded-md border border-slate-300 py-2.5 text-xs font-semibold text-[#0B192C] hover:bg-slate-50 cursor-pointer"
                  >
                    Score Match
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-center py-8">
                <p className="text-sm font-semibold text-[#0B192C]">No active matches yet</p>
                <p className="mt-1 text-xs text-slate-500">Create a fixture in the Scorer workspace to get started.</p>
                <button
                  type="button"
                  onClick={() => navigate('/scorer')}
                  className="mt-4 rounded-md bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Open Scorer
                </button>
              </div>
            )}
          </aside>
        </section>

        {/* Three Editorial Platform Pillars */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              img: SCORER_IMG,
              alt: 'Cricket scorer desk overlooking turf field',
              title: 'Scorer Workspace',
              desc: 'Ball-by-ball console with wides, no-balls, free hits, run-outs, undo history, and offline queueing.',
              cta: 'Open Scorer',
              path: '/scorer',
            },
            {
              img: TROPHY_IMG,
              alt: 'Cricket championship trophy and match balls',
              title: 'Tournaments & NRR',
              desc: 'Register squads, generate round-robin fixtures, and track automatic standings and net run rate.',
              cta: 'Browse Tournaments',
              path: '/tournaments',
            },
            {
              img: GROUND_IMG,
              alt: 'Elevated view of a regional cricket ground in India',
              title: 'Teams & Grounds',
              desc: 'Discover verified clubs, district players, and turf or matting grounds across Indian states.',
              cta: 'Explore Grounds',
              path: '/grounds',
            },
          ].map((card) => (
            <button
              key={card.path}
              type="button"
              onClick={() => navigate(card.path)}
              className="group text-left bg-white border border-slate-200 rounded-md overflow-hidden hover:border-[#0B192C]/40 transition-colors cursor-pointer flex flex-col"
            >
              <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                <img
                  src={card.img}
                  alt={card.alt}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-display text-xl font-bold text-[#0B192C]">{card.title}</h3>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{card.desc}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
                  {card.cta}
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </button>
          ))}
        </section>

        {/* Tournaments + Community Leaderboards Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 space-y-4">
            <SectionHeading
              title="Active Tournaments"
              subtitle="League and knockout competitions running now"
              actionLabel="All tournaments"
              onAction={() => navigate('/tournaments')}
            />
            <div className="bg-white border border-slate-200 rounded-md divide-y divide-slate-100">
              {tournaments.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => navigate(`/tournaments/${t.id}`)}
                  className="w-full text-left p-4 hover:bg-slate-50 transition-colors flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500">
                      <span className="font-semibold text-[#15803D]">{t.status}</span>
                      <span className="mx-1.5">·</span>
                      <span>{t.format.replace('_', ' ')}</span>
                      <span className="mx-1.5">·</span>
                      <span>{t.ballType} Ball</span>
                    </div>
                    <div className="mt-1 font-semibold text-sm text-[#0B192C] truncate">{t.name}</div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {t.city}, {t.state} · {t.teamCount ?? 0} teams · {t.matchCount ?? 0} matches
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                </button>
              ))}
              {tournaments.length === 0 && (
                <div className="p-6 text-sm text-slate-500 text-center">No active tournaments found.</div>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-4">
            <SectionHeading
              title="Top Performers"
              subtitle="Season runs and wickets across PLAY11"
              actionLabel="Full rankings"
              onAction={() => navigate('/rankings')}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-[#0B192C]">
                  Leading Run Scorers
                </div>
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-slate-100">
                    {topBatters.map((p, idx) => (
                      <tr
                        key={p.id}
                        onClick={() => navigate(`/players/${p.id}`)}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="px-3 py-2.5 font-mono text-slate-400 w-7 tabular-nums">{idx + 1}</td>
                        <td className="py-2.5 pr-2 font-semibold text-[#0B192C] truncate max-w-[120px]">{p.fullName}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-[#0B192C] tabular-nums">
                          {p.stats?.runs ?? 0}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-[#0B192C]">
                  Leading Wicket Takers
                </div>
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-slate-100">
                    {topBowlers.map((p, idx) => (
                      <tr
                        key={p.id}
                        onClick={() => navigate(`/players/${p.id}`)}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="px-3 py-2.5 font-mono text-slate-400 w-7 tabular-nums">{idx + 1}</td>
                        <td className="py-2.5 pr-2 font-semibold text-[#0B192C] truncate max-w-[120px]">{p.fullName}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-[#15803D] tabular-nums">
                          {p.stats?.wickets ?? 0}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
