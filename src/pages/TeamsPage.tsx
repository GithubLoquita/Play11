import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { MatchCardData, PlayerRecord, TeamSummary } from '../lib/types.ts';
import { LoadingRows, MatchCard, SectionHeading, TeamCrest } from '../components/MatchComponents.tsx';
import type { AppUser } from '../hooks/useAuth.ts';

interface TeamsPageProps {
  teamId?: string;
  navigate: (path: string) => void;
  appUser: AppUser | null;
  onSignIn: () => void;
}

export const TeamsPage: React.FC<TeamsPageProps> = ({ teamId, navigate, appUser, onSignIn }) => {
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [detail, setDetail] = useState<{
    team: TeamSummary;
    stats: TeamSummary['stats'];
    squad: PlayerRecord[];
    matches: MatchCardData[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerRole, setNewPlayerRole] = useState('All-rounder');
  const [followState, setFollowState] = useState<boolean | null>(null);
  const [form, setForm] = useState({
    name: '',
    shortName: '',
    city: 'Mumbai',
    district: 'Mumbai City',
    state: 'Maharashtra',
    ballType: 'Leather',
    accentColor: '#0B192C',
  });

  const loadDetail = async (id: string) => {
    setLoading(true);
    try {
      setDetail(await api.getTeam(id));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (teamId) {
      void loadDetail(teamId);
    } else {
      setLoading(true);
      api
        .getTeams()
        .then((res) => setTeams(res.teams))
        .finally(() => setLoading(false));
    }
  }, [teamId]);

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser) {
      onSignIn();
      return;
    }
    const res = await api.createTeam(form);
    navigate(`/teams/${res.team.id}`);
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser) {
      onSignIn();
      return;
    }
    if (!teamId || !newPlayerName.trim()) return;
    await api.addTeamMember(teamId, { fullName: newPlayerName.trim(), playingRole: newPlayerRole });
    setNewPlayerName('');
    await loadDetail(teamId);
  };

  const handleFollow = async () => {
    if (!appUser) {
      onSignIn();
      return;
    }
    if (!teamId) return;
    const res = await api.toggleFollow('TEAM', teamId);
    setFollowState(res.following);
  };

  if (teamId) {
    if (loading || !detail) {
      return (
        <div className="mx-auto max-w-[1160px] px-4 py-8">
          <LoadingRows count={4} />
        </div>
      );
    }
    const { team, stats, squad, matches } = detail;

    return (
      <div className="mx-auto max-w-[1160px] px-4 md:px-6 py-6 space-y-6">
        <button
          type="button"
          onClick={() => navigate('/teams')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0B192C] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All teams
        </button>

        <section className="rounded-md bg-[#0B192C] text-white p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <TeamCrest shortName={team.shortName} color={team.accentColor} size="lg" />
            <div>
              <h1 className="font-display text-3xl font-bold">{team.name}</h1>
              <p className="text-xs text-slate-300 mt-0.5">
                {team.city}, {team.state} · {team.ballType} Ball{team.isVerified ? ' · Verified Club' : ''}
              </p>
              {team.description && <p className="text-sm text-slate-300 mt-2 max-w-xl">{team.description}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleFollow()}
            className={`rounded-md px-4 py-2 text-xs font-semibold cursor-pointer ${
              followState ? 'bg-[#15803D] text-white' : 'bg-white/10 border border-white/25 text-white hover:bg-white/20'
            }`}
          >
            {followState ? 'Following' : 'Follow Team'}
          </button>
        </section>

        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              ['Matches', stats.matchesPlayed],
              ['Wins', stats.wins],
              ['Losses', stats.losses],
              ['Ties', stats.ties],
              ['Highest Total', stats.highestTotal],
            ].map(([label, val]) => (
              <div key={String(label)} className="bg-white border border-slate-200 rounded-md p-4">
                <div className="text-xs text-slate-500">{label}</div>
                <div className="mt-1 font-mono text-2xl font-bold text-[#0B192C] tabular-nums">{val}</div>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <SectionHeading title={`Squad (${squad.length})`} />
            <form onSubmit={handleAddMember} className="flex flex-wrap gap-2">
              <input
                value={newPlayerName}
                onChange={(e) => setNewPlayerName(e.target.value)}
                placeholder="Add player full name..."
                className="flex-1 min-w-[180px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <select
                value={newPlayerRole}
                onChange={(e) => setNewPlayerRole(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="Opening batter">Opening batter</option>
                <option value="All-rounder">All-rounder</option>
                <option value="Wicket-keeper batter">Wicket-keeper</option>
                <option value="Fast bowler">Fast bowler</option>
                <option value="Spinner">Spinner</option>
              </select>
              <button type="submit" className="rounded-md bg-[#15803D] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer">
                Add
              </button>
            </form>
            <div className="bg-white border border-slate-200 rounded-md overflow-hidden divide-y divide-slate-100">
              {squad.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => navigate(`/players/${p.id}`)}
                  className="w-full px-4 py-3 text-left flex items-center justify-between hover:bg-slate-50 cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#0B192C]">
                      {p.fullName}
                      {p.roleInTeam === 'CAPTAIN' && <span className="ml-2 text-[11px] font-semibold text-[#15803D]">(C)</span>}
                      {p.roleInTeam === 'WICKET_KEEPER' && <span className="ml-2 text-[11px] font-semibold text-slate-500">(WK)</span>}
                    </div>
                    <div className="text-xs text-slate-500">{p.playingRole} · {p.battingStyle}</div>
                  </div>
                  <div className="text-right font-mono text-xs text-slate-600 tabular-nums">
                    {p.stats?.runs ?? 0} R · {p.stats?.wickets ?? 0} W
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <SectionHeading title="Recent Matches" />
            <div className="space-y-3">
              {matches.map((m) => (
                <MatchCard key={m.id} match={m} onSelect={(id) => navigate(`/matches/${id}`)} />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1240px] px-4 md:px-6 py-6 space-y-6">
      <SectionHeading
        title="Teams"
        subtitle="Discover club, academy, village, and tennis-ball teams across India"
        actionLabel={showNew ? 'Cancel' : '+ Create Team'}
        onAction={() => setShowNew((v) => !v)}
      />

      {showNew && (
        <form onSubmit={handleCreateTeam} className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
          <h3 className="font-display text-xl font-bold text-[#0B192C]">Register New Team</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <input required placeholder="Team name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2" />
            <input required placeholder="Short code (e.g. MCC)" maxLength={5} value={form.shortName} onChange={(e) => setForm({ ...form, shortName: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2" />
            <select value={form.ballType} onChange={(e) => setForm({ ...form, ballType: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2 bg-white">
              <option value="Leather">Leather Ball</option>
              <option value="Tennis">Tennis Ball</option>
            </select>
            <input required placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2" />
            <input required placeholder="District" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2" />
            <input required placeholder="State" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2" />
          </div>
          <button type="submit" className="rounded-md bg-[#15803D] px-5 py-2 text-xs font-semibold text-white cursor-pointer">
            Create Team
          </button>
        </form>
      )}

      {loading ? (
        <LoadingRows count={4} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {teams.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => navigate(`/teams/${t.id}`)}
              className="text-left bg-white border border-slate-200 rounded-md p-4 hover:border-[#0B192C]/40 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <TeamCrest shortName={t.shortName} color={t.accentColor} />
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-[#0B192C] truncate">{t.name}</div>
                  <div className="text-xs text-slate-500">
                    {t.city}, {t.state} · {t.ballType}
                  </div>
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 font-mono tabular-nums">
                <span>{t.memberCount ?? 0} players</span>
                <span>{t.stats ? `${t.stats.wins}W / ${t.stats.losses}L` : 'New squad'}</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
