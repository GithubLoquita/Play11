import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { MatchCardData, TeamSummary, TournamentRecord } from '../lib/types.ts';
import { EmptyState, LoadingRows, MatchCard, SectionHeading, TeamCrest } from '../components/MatchComponents.tsx';
import type { AppUser } from '../hooks/useAuth.ts';

interface TournamentsPageProps {
  tournamentId?: string;
  navigate: (path: string) => void;
  appUser: AppUser | null;
  onSignIn: () => void;
}

export const TournamentsPage: React.FC<TournamentsPageProps> = ({
  tournamentId,
  navigate,
  appUser,
  onSignIn,
}) => {
  const [list, setList] = useState<TournamentRecord[]>([]);
  const [detail, setDetail] = useState<{
    tournament: TournamentRecord;
    teams: TeamSummary[];
    standings: Array<{
      teamId: string;
      teamName: string;
      teamShort: string;
      played: number;
      won: number;
      lost: number;
      tied: number;
      noResult: number;
      points: number;
      netRunRate: string;
    }>;
    fixtures: MatchCardData[];
  } | null>(null);
  const [allTeams, setAllTeams] = useState<TeamSummary[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [form, setForm] = useState({
    name: '',
    shortName: '',
    city: 'Mumbai',
    district: 'Mumbai City',
    state: 'Maharashtra',
    format: 'T20',
    ballType: 'Leather',
    stageType: 'LEAGUE_KNOCKOUT',
    oversPerInnings: 20,
    maxTeams: 8,
    rulesSummary: '',
  });

  const loadDetail = async (id: string) => {
    setLoading(true);
    try {
      const [d, tRes] = await Promise.all([api.getTournament(id), api.getTeams()]);
      setDetail(d);
      setAllTeams(tRes.teams);
      if (tRes.teams[0]) setSelectedTeamId(tRes.teams[0].id);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tournamentId) {
      void loadDetail(tournamentId);
    } else {
      setLoading(true);
      api
        .getTournaments()
        .then((res) => setList(res.tournaments))
        .finally(() => setLoading(false));
    }
  }, [tournamentId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser) {
      onSignIn();
      return;
    }
    setBusy(true);
    try {
      const res = await api.createTournament({
        ...form,
        oversPerInnings: Number(form.oversPerInnings),
        maxTeams: Number(form.maxTeams),
      });
      navigate(`/tournaments/${res.tournament.id}`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to create tournament.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterTeam = async () => {
    if (!appUser) {
      onSignIn();
      return;
    }
    if (!tournamentId || !selectedTeamId) return;
    setBusy(true);
    try {
      await api.registerTeamInTournament(tournamentId, selectedTeamId);
      await loadDetail(tournamentId);
      setMsg('Team registered successfully.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to register team.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateFixtures = async () => {
    if (!appUser) {
      onSignIn();
      return;
    }
    if (!tournamentId) return;
    setBusy(true);
    try {
      const res = await api.generateFixtures(tournamentId);
      await loadDetail(tournamentId);
      setMsg(`Generated ${res.fixturesCreated} round-robin fixtures.`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not generate fixtures.');
    } finally {
      setBusy(false);
    }
  };

  if (tournamentId) {
    if (loading || !detail) {
      return (
        <div className="mx-auto max-w-[1160px] px-4 md:px-6 py-8">
          <LoadingRows count={4} />
        </div>
      );
    }
    const { tournament, standings, fixtures, teams } = detail;

    return (
      <div className="mx-auto max-w-[1160px] px-4 md:px-6 py-6 space-y-6">
        <button
          type="button"
          onClick={() => navigate('/tournaments')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0B192C] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All tournaments
        </button>

        <section className="rounded-md bg-[#0B192C] text-white p-6">
          <div className="text-xs text-slate-300">
            {tournament.status} · {tournament.format.replace('_', ' ')} · {tournament.ballType} Ball · {tournament.oversPerInnings} Overs
          </div>
          <h1 className="mt-1 font-display text-3xl md:text-4xl font-bold">{tournament.name}</h1>
          <p className="mt-1 text-sm text-slate-300">
            {tournament.city}, {tournament.district}, {tournament.state}
          </p>
          {tournament.rulesSummary && (
            <p className="mt-3 text-xs text-slate-300 max-w-2xl leading-relaxed">{tournament.rulesSummary}</p>
          )}
        </section>

        {msg && (
          <div className="rounded-md border border-[#15803D]/40 bg-[#15803D]/10 px-4 py-2.5 text-xs font-medium text-[#14532D]">
            {msg}
          </div>
        )}

        {/* Organizer actions */}
        <section className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedTeamId}
              onChange={(e) => setSelectedTeamId(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs bg-white"
            >
              {allTeams.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRegisterTeam()}
              className="rounded-md bg-[#0B192C] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              Register Team
            </button>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGenerateFixtures()}
            className="rounded-md bg-[#15803D] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            Auto-Generate Round-Robin Fixtures
          </button>
        </section>

        {/* Points Table */}
        <section className="space-y-3">
          <SectionHeading title="Points Table" subtitle="Ranked by points and Net Run Rate (NRR)" />
          <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Team</th>
                  <th className="px-3 py-2.5 text-right font-semibold">M</th>
                  <th className="px-3 py-2.5 text-right font-semibold">W</th>
                  <th className="px-3 py-2.5 text-right font-semibold">L</th>
                  <th className="px-3 py-2.5 text-right font-semibold">T</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Pts</th>
                  <th className="px-4 py-2.5 text-right font-semibold">NRR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {standings.map((row) => (
                  <tr key={row.teamId} className="hover:bg-slate-50 cursor-pointer" onClick={() => navigate(`/teams/${row.teamId}`)}>
                    <td className="px-4 py-3 font-sans font-semibold text-[#0B192C]">
                      <div className="flex items-center gap-2.5">
                        <TeamCrest shortName={row.teamShort} size="sm" />
                        <span>{row.teamName}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right">{row.played}</td>
                    <td className="px-3 py-3 text-right">{row.won}</td>
                    <td className="px-3 py-3 text-right">{row.lost}</td>
                    <td className="px-3 py-3 text-right">{row.tied}</td>
                    <td className="px-3 py-3 text-right font-bold text-[#0B192C]">{row.points}</td>
                    <td className={`px-4 py-3 text-right font-semibold ${Number(row.netRunRate) >= 0 ? 'text-[#15803D]' : 'text-[#C2410C]'}`}>
                      {Number(row.netRunRate) >= 0 ? `+${row.netRunRate}` : row.netRunRate}
                    </td>
                  </tr>
                ))}
                {standings.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center font-sans text-xs text-slate-500">
                      Standings populate as teams register and matches finish.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Fixtures */}
        <section className="space-y-3">
          <SectionHeading title={`Fixtures (${fixtures.length})`} subtitle={`${teams.length} registered teams`} />
          {fixtures.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {fixtures.map((f) => (
                <MatchCard key={f.id} match={f} onSelect={(id) => navigate(`/matches/${id}`)} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No fixtures generated yet"
              description="Register at least two teams and click Auto-Generate Round-Robin Fixtures."
            />
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1240px] px-4 md:px-6 py-6 space-y-6">
      <SectionHeading
        title="Tournaments"
        subtitle="League, group, and knockout competitions across India"
        actionLabel={showNew ? 'Cancel' : '+ Create Tournament'}
        onAction={() => setShowNew((v) => !v)}
      />

      {showNew && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
          <h3 className="font-display text-xl font-bold text-[#0B192C]">New Tournament</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <input required placeholder="Tournament name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2" />
            <input required placeholder="Short code (e.g. MPL)" maxLength={10} value={form.shortName} onChange={(e) => setForm({ ...form, shortName: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2" />
            <select value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2 bg-white">
              <option value="T20">T20</option>
              <option value="T10">T10</option>
              <option value="ODI">ODI</option>
              <option value="TENNIS_8">Tennis 8 Overs</option>
              <option value="TENNIS_10">Tennis 10 Overs</option>
            </select>
            <input required placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2" />
            <input required placeholder="State" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2" />
            <input type="number" min={1} max={50} placeholder="Overs" value={form.oversPerInnings} onChange={(e) => setForm({ ...form, oversPerInnings: Number(e.target.value) })} className="rounded-md border border-slate-300 px-3 py-2" />
            <textarea placeholder="Playing conditions and rules summary" value={form.rulesSummary} onChange={(e) => setForm({ ...form, rulesSummary: e.target.value })} className="md:col-span-3 rounded-md border border-slate-300 px-3 py-2" rows={2} />
          </div>
          <button type="submit" disabled={busy} className="rounded-md bg-[#15803D] px-5 py-2 text-xs font-semibold text-white cursor-pointer">
            {busy ? 'Creating...' : 'Create Tournament'}
          </button>
        </form>
      )}

      {loading ? (
        <LoadingRows count={3} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {list.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => navigate(`/tournaments/${t.id}`)}
              className="text-left bg-white border border-slate-200 rounded-md overflow-hidden hover:border-[#0B192C]/40 transition-colors cursor-pointer flex flex-col"
            >
              <div className="aspect-[16/9] bg-[#0B192C] overflow-hidden">
                <img
                  src={t.bannerUrl || '/src/assets/images/tournament_cup_trophy_1798060871039.jpg'}
                  alt={t.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <div className="text-[11px] text-slate-500">
                    <span className="font-semibold text-[#15803D]">{t.status}</span>
                    <span className="mx-1.5">·</span>
                    <span>{t.format.replace('_', ' ')}</span>
                    <span className="mx-1.5">·</span>
                    <span>{t.ballType}</span>
                  </div>
                  <h3 className="mt-1 font-display text-xl font-bold text-[#0B192C]">{t.name}</h3>
                  <p className="mt-1 text-xs text-slate-500">{t.city}, {t.state}</p>
                </div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs font-mono text-slate-600 tabular-nums">
                  {t.teamCount ?? 0} teams · {t.matchCount ?? 0} matches · {t.oversPerInnings} ov
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
