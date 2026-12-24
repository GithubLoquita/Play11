import React, { useEffect, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { GroundRecord, PlayerRecord, TeamSummary } from '../lib/types.ts';
import { LoadingRows, SectionHeading, TeamCrest } from '../components/MatchComponents.tsx';

export const PlayersPage: React.FC<{ playerId?: string; navigate: (path: string) => void }> = ({
  playerId,
  navigate,
}) => {
  const [players, setPlayers] = useState<PlayerRecord[]>([]);
  const [detail, setDetail] = useState<{
    player: PlayerRecord;
    stats: PlayerRecord['stats'];
    teams: Array<{ team: TeamSummary; roleInTeam: string }>;
  } | null>(null);
  const [query, setQuery] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (playerId) {
      setLoading(true);
      api
        .getPlayer(playerId)
        .then(setDetail)
        .finally(() => setLoading(false));
    } else {
      setLoading(true);
      api
        .getPlayers({ q: query || undefined, state: stateFilter || undefined })
        .then((res) => setPlayers(res.players))
        .finally(() => setLoading(false));
    }
  }, [playerId, query, stateFilter]);

  if (playerId) {
    if (loading || !detail) {
      return (
        <div className="mx-auto max-w-[1000px] px-4 py-8">
          <LoadingRows count={3} />
        </div>
      );
    }
    const { player, stats, teams } = detail;
    const batAvg = stats && stats.inningsBatted - stats.notOuts > 0
      ? (stats.runs / (stats.inningsBatted - stats.notOuts)).toFixed(2)
      : '—';
    const batSR = stats && stats.ballsFaced > 0
      ? ((stats.runs / stats.ballsFaced) * 100).toFixed(2)
      : '—';
    const bowlEcon = stats && stats.ballsBowled > 0
      ? ((stats.runsConceded / stats.ballsBowled) * 6).toFixed(2)
      : '—';

    return (
      <div className="mx-auto max-w-[1000px] px-4 md:px-6 py-6 space-y-6">
        <button
          type="button"
          onClick={() => navigate('/players')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0B192C] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All players
        </button>

        <section className="rounded-md bg-[#0B192C] text-white p-6">
          <div className="text-xs text-slate-300">{player.playingRole} · {player.city}, {player.state}</div>
          <h1 className="font-display text-4xl font-bold mt-1">{player.fullName}</h1>
          <p className="text-xs text-slate-300 mt-2">
            {player.battingStyle} · {player.bowlingStyle}
            {player.jerseyNumber ? ` · #${player.jerseyNumber}` : ''}
          </p>
        </section>

        {stats && (
          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-[#0B192C]">
                Career Batting
              </div>
              <table className="w-full text-sm font-mono tabular-nums">
                <thead className="text-xs text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-2 text-right">Mat</th>
                    <th className="px-3 py-2 text-right">Inn</th>
                    <th className="px-3 py-2 text-right">Runs</th>
                    <th className="px-3 py-2 text-right">HS</th>
                    <th className="px-3 py-2 text-right">Avg</th>
                    <th className="px-3 py-2 text-right">SR</th>
                    <th className="px-3 py-2 text-right">4s</th>
                    <th className="px-3 py-2 text-right">6s</th>
                    <th className="px-3 py-2 text-right">50s</th>
                    <th className="px-4 py-2 text-right">100s</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="px-4 py-3 text-right">{stats.matches}</td>
                    <td className="px-3 py-3 text-right">{stats.inningsBatted}</td>
                    <td className="px-3 py-3 text-right font-bold">{stats.runs}</td>
                    <td className="px-3 py-3 text-right">{stats.highestScore}</td>
                    <td className="px-3 py-3 text-right">{batAvg}</td>
                    <td className="px-3 py-3 text-right">{batSR}</td>
                    <td className="px-3 py-3 text-right">{stats.fours}</td>
                    <td className="px-3 py-3 text-right">{stats.sixes}</td>
                    <td className="px-3 py-3 text-right">{stats.fifties}</td>
                    <td className="px-4 py-3 text-right">{stats.hundreds}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-[#0B192C]">
                Career Bowling & Fielding
              </div>
              <table className="w-full text-sm font-mono tabular-nums">
                <thead className="text-xs text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-2 text-right">Inn</th>
                    <th className="px-3 py-2 text-right">Wkts</th>
                    <th className="px-3 py-2 text-right">Runs</th>
                    <th className="px-3 py-2 text-right">Econ</th>
                    <th className="px-3 py-2 text-right">Best</th>
                    <th className="px-3 py-2 text-right">5W</th>
                    <th className="px-3 py-2 text-right">Catches</th>
                    <th className="px-3 py-2 text-right">RO</th>
                    <th className="px-4 py-2 text-right">St</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="px-4 py-3 text-right">{stats.inningsBowled}</td>
                    <td className="px-3 py-3 text-right font-bold text-[#15803D]">{stats.wickets}</td>
                    <td className="px-3 py-3 text-right">{stats.runsConceded}</td>
                    <td className="px-3 py-3 text-right">{bowlEcon}</td>
                    <td className="px-3 py-3 text-right">{stats.bestBowlingWickets}/{stats.bestBowlingRuns}</td>
                    <td className="px-3 py-3 text-right">{stats.fiveWicketHauls}</td>
                    <td className="px-3 py-3 text-right">{stats.catches}</td>
                    <td className="px-3 py-3 text-right">{stats.runOuts}</td>
                    <td className="px-4 py-3 text-right">{stats.stumpings}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <h3 className="font-display text-xl font-bold text-[#0B192C]">Teams</h3>
          <div className="flex flex-wrap gap-3">
            {teams.map((t) => (
              <button
                key={t.team.id}
                type="button"
                onClick={() => navigate(`/teams/${t.team.id}`)}
                className="flex items-center gap-2.5 bg-white border border-slate-200 rounded-md px-3.5 py-2 hover:border-[#0B192C]/40 cursor-pointer"
              >
                <TeamCrest shortName={t.team.shortName} color={t.team.accentColor} size="sm" />
                <span className="text-sm font-semibold text-[#0B192C]">{t.team.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1240px] px-4 md:px-6 py-6 space-y-6">
      <SectionHeading
        title="Players"
        subtitle="Discover club and district cricketers across Indian states"
        actionLabel="View rankings"
        onAction={() => navigate('/rankings')}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search player or city..."
            className="rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs w-60"
          />
        </div>
        <select
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
        >
          <option value="">All states</option>
          <option value="Maharashtra">Maharashtra</option>
          <option value="Karnataka">Karnataka</option>
          <option value="West Bengal">West Bengal</option>
          <option value="Tamil Nadu">Tamil Nadu</option>
          <option value="Gujarat">Gujarat</option>
        </select>
      </div>

      {loading ? (
        <LoadingRows count={5} />
      ) : (
        <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Player</th>
                <th className="px-3 py-2.5 text-left font-semibold">Location</th>
                <th className="px-3 py-2.5 text-left font-semibold">Role</th>
                <th className="px-3 py-2.5 text-right font-semibold">Mat</th>
                <th className="px-3 py-2.5 text-right font-semibold">Runs</th>
                <th className="px-4 py-2.5 text-right font-semibold">Wkts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {players.map((p) => (
                <tr key={p.id} onClick={() => navigate(`/players/${p.id}`)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="px-4 py-3 font-semibold text-[#0B192C]">{p.fullName}</td>
                  <td className="px-3 py-3 text-xs text-slate-500">{p.city}, {p.state}</td>
                  <td className="px-3 py-3 text-xs text-slate-600">{p.playingRole}</td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">{p.stats?.matches ?? 0}</td>
                  <td className="px-3 py-3 text-right font-mono font-bold tabular-nums">{p.stats?.runs ?? 0}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-[#15803D] tabular-nums">{p.stats?.wickets ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const RankingsPage: React.FC<{ navigate: (path: string) => void }> = ({ navigate }) => {
  const [data, setData] = useState<{ batting: PlayerRecord[]; bowling: PlayerRecord[]; teams: TeamSummary[] } | null>(null);
  const [tab, setTab] = useState<'batting' | 'bowling' | 'teams'>('batting');

  useEffect(() => {
    void api.getRankings().then(setData);
  }, []);

  return (
    <div className="mx-auto max-w-[1160px] px-4 md:px-6 py-6 space-y-6">
      <SectionHeading title="Rankings & Leaderboards" subtitle="Verified career statistics across PLAY11 India" />
      <div className="inline-flex gap-1 p-1 rounded-md bg-slate-200/70">
        {([
          ['batting', 'Top Batters'],
          ['bowling', 'Top Bowlers'],
          ['teams', 'Top Teams'],
        ] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-4 py-1.5 text-xs font-semibold rounded cursor-pointer ${tab === k ? 'bg-white text-[#0B192C]' : 'text-slate-600'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {!data ? (
        <LoadingRows count={4} />
      ) : tab === 'teams' ? (
        <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left">#</th>
                <th className="px-4 py-2.5 text-left">Team</th>
                <th className="px-3 py-2.5 text-right">Mat</th>
                <th className="px-3 py-2.5 text-right">Won</th>
                <th className="px-4 py-2.5 text-right">High Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {data.teams.map((t, i) => (
                <tr key={t.id} onClick={() => navigate(`/teams/${t.id}`)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="px-4 py-3 text-slate-400">{i + 1}</td>
                  <td className="px-4 py-3 font-sans font-semibold text-[#0B192C]">{t.name}</td>
                  <td className="px-3 py-3 text-right">{t.stats?.matchesPlayed ?? 0}</td>
                  <td className="px-3 py-3 text-right font-bold text-[#15803D]">{t.stats?.wins ?? 0}</td>
                  <td className="px-4 py-3 text-right">{t.stats?.highestTotal ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 text-left">#</th>
                <th className="px-4 py-2.5 text-left">Player</th>
                <th className="px-3 py-2.5 text-left">City</th>
                <th className="px-3 py-2.5 text-right">Mat</th>
                <th className="px-4 py-2.5 text-right">{tab === 'batting' ? 'Runs' : 'Wickets'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {(tab === 'batting' ? data.batting : data.bowling).map((p, i) => (
                <tr key={p.id} onClick={() => navigate(`/players/${p.id}`)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="px-4 py-3 text-slate-400">{i + 1}</td>
                  <td className="px-4 py-3 font-sans font-semibold text-[#0B192C]">{p.fullName}</td>
                  <td className="px-3 py-3 font-sans text-xs text-slate-500">{p.city}, {p.state}</td>
                  <td className="px-3 py-3 text-right">{p.stats?.matches ?? 0}</td>
                  <td className={`px-4 py-3 text-right font-bold ${tab === 'bowling' ? 'text-[#15803D]' : 'text-[#0B192C]'}`}>
                    {tab === 'batting' ? p.stats?.runs ?? 0 : p.stats?.wickets ?? 0}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const GroundsPage: React.FC = () => {
  const [grounds, setGrounds] = useState<GroundRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getGrounds()
      .then((res) => setGrounds(res.grounds))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-[1240px] px-4 md:px-6 py-6 space-y-6">
      <SectionHeading title="Cricket Grounds" subtitle="Turf, matting, and night tennis venues across India" />
      {loading ? (
        <LoadingRows count={3} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {grounds.map((g) => (
            <div key={g.id} className="bg-white border border-slate-200 rounded-md overflow-hidden">
              <div className="aspect-[16/10] bg-slate-100">
                <img
                  src={g.imageUrl || '/src/assets/images/ground_aerial_view_1798060869693.jpg'}
                  alt={g.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="p-4">
                <div className="text-[11px] text-slate-500">
                  {g.pitchType} pitch · {g.boundarySize} boundary{g.floodlights ? ' · Floodlights' : ''}
                </div>
                <h3 className="mt-1 font-display text-xl font-bold text-[#0B192C]">{g.name}</h3>
                <p className="text-xs text-slate-600 mt-0.5">{g.city}, {g.district}, {g.state}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
