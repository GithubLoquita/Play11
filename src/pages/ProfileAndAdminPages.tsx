import React, { useEffect, useState } from 'react';
import { api } from '../lib/api.ts';
import type { AppUser } from '../hooks/useAuth.ts';
import { LoadingRows, SectionHeading } from '../components/MatchComponents.tsx';
import { PWAInstallButton } from '../components/Layout.tsx';

export const ProfilePage: React.FC<{
  appUser: AppUser | null;
  onSignIn: () => void;
  navigate: (path: string) => void;
}> = ({ appUser, onSignIn, navigate }) => {
  const [profile, setProfile] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!appUser) return;
    api
      .getMe()
      .then((res) => {
        if (res.profile) setProfile(res.profile);
      })
      .catch(console.error);
  }, [appUser]);

  if (!appUser) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-3xl font-bold text-[#0B192C]">Sign in to PLAY11</h1>
        <p className="text-sm text-slate-600">
          Manage your cricket profile, teams, live match scoring, and tournaments.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="rounded-md bg-[#15803D] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#14532D] cursor-pointer"
        >
          Continue with Google
        </button>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    await api.updateProfile({
      fullName: profile.fullName || appUser.displayName,
      city: profile.city || 'Mumbai',
      district: profile.district || 'Mumbai Suburban',
      state: profile.state || 'Maharashtra',
      playingRole: profile.playingRole || 'All-rounder',
      battingStyle: profile.battingStyle || 'Right-hand bat',
      bowlingStyle: profile.bowlingStyle || 'Right-arm medium',
      preferredFormat: profile.preferredFormat || 'T20',
    });
    setSaved(true);
  };

  return (
    <div className="mx-auto max-w-[820px] px-4 md:px-6 py-6 space-y-6">
      <SectionHeading
        title="Profile & Dashboard"
        subtitle={`${appUser.email} · Roles: ${appUser.roles.join(', ')}`}
      />

      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => navigate('/scorer')} className="rounded-md bg-[#15803D] px-4 py-2 text-xs font-semibold text-white cursor-pointer">
          Open Scorer
        </button>
        <button type="button" onClick={() => navigate('/teams')} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold cursor-pointer">
          Manage Teams
        </button>
        <button type="button" onClick={() => navigate('/tournaments')} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold cursor-pointer">
          Tournaments
        </button>
        <PWAInstallButton variant="light" />
      </div>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-md p-6 space-y-4">
        <h2 className="font-display text-xl font-bold text-[#0B192C]">Player Details</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-600">Full Name</span>
            <input
              value={profile.fullName ?? appUser.displayName}
              onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-600">Playing Role</span>
            <select
              value={profile.playingRole ?? 'All-rounder'}
              onChange={(e) => setProfile({ ...profile, playingRole: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 bg-white"
            >
              <option value="Opening batter">Opening batter</option>
              <option value="Middle-order batter">Middle-order batter</option>
              <option value="All-rounder">All-rounder</option>
              <option value="Wicket-keeper batter">Wicket-keeper batter</option>
              <option value="Fast bowler">Fast bowler</option>
              <option value="Spinner">Spinner</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-600">City</span>
            <input value={profile.city ?? ''} onChange={(e) => setProfile({ ...profile, city: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2" />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-600">State</span>
            <input value={profile.state ?? ''} onChange={(e) => setProfile({ ...profile, state: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2" />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-600">Batting Style</span>
            <select value={profile.battingStyle ?? 'Right-hand bat'} onChange={(e) => setProfile({ ...profile, battingStyle: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 bg-white">
              <option value="Right-hand bat">Right-hand bat</option>
              <option value="Left-hand bat">Left-hand bat</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-600">Preferred Format</span>
            <select value={profile.preferredFormat ?? 'T20'} onChange={(e) => setProfile({ ...profile, preferredFormat: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 bg-white">
              <option value="T20">T20</option>
              <option value="T10">T10</option>
              <option value="ODI">ODI</option>
              <option value="TENNIS_8">Tennis 8 Overs</option>
            </select>
          </label>
        </div>
        <div className="flex items-center gap-3">
          <button type="submit" className="rounded-md bg-[#0B192C] px-5 py-2 text-xs font-semibold text-white cursor-pointer">
            Save Profile
          </button>
          {saved && <span className="text-xs font-semibold text-[#15803D]">Profile saved.</span>}
        </div>
      </form>
    </div>
  );
};

export const AdminPage: React.FC<{ isAdmin: boolean }> = ({ isAdmin }) => {
  const [dash, setDash] = useState<{
    metrics: Record<string, number>;
    recentMatches: Array<{ id: string; title: string; format: string; status: string; isVerified: boolean }>;
    recentLogs: Array<{ id: string; action: string; targetType: string; createdAt: string }>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    api
      .getAdminDashboard()
      .then(setDash)
      .catch((err) => setError(err instanceof Error ? err.message : 'Admin access denied.'));
  };

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#0B192C]">Admin Access Required</h1>
        <p className="text-sm text-slate-600 mt-1">Sign in with an administrator account to access moderation tools.</p>
      </div>
    );
  }

  if (error) {
    return <div className="mx-auto max-w-[1160px] px-4 py-8 text-sm text-[#C2410C]">{error}</div>;
  }

  if (!dash) {
    return (
      <div className="mx-auto max-w-[1160px] px-4 py-8">
        <LoadingRows count={4} />
      </div>
    );
  }

  const toggleVerify = async (matchId: string, nextVal: boolean) => {
    await api.toggleMatchVerification(matchId, nextVal);
    load();
  };

  return (
    <div className="mx-auto max-w-[1240px] px-4 md:px-6 py-6 space-y-6">
      <SectionHeading title="Admin Console" subtitle="Platform oversight, match verification, and immutable audit logs" />

      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        {Object.entries(dash.metrics).map(([k, v]) => (
          <div key={k} className="bg-white border border-slate-200 rounded-md p-4">
            <div className="text-[11px] text-slate-500 capitalize">{k.replace(/([A-Z])/g, ' $1')}</div>
            <div className="mt-1 font-mono text-2xl font-bold text-[#0B192C] tabular-nums">{v}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-md overflow-x-auto">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-[#0B192C]">
            Match Verification Queue
          </div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {dash.recentMatches.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#0B192C]">{m.title}</div>
                    <div className="text-xs text-slate-500">{m.format} · {m.status}</div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => void toggleVerify(m.id, !m.isVerified)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        m.isVerified
                          ? 'border border-slate-300 text-slate-700 hover:bg-slate-50'
                          : 'bg-[#15803D] text-white hover:bg-[#14532D]'
                      }`}
                    >
                      {m.isVerified ? 'Verified' : 'Verify Match'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-[#0B192C]">
            Recent Audit Logs
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {dash.recentLogs.map((l) => (
              <div key={l.id} className="px-4 py-2.5">
                <div className="font-semibold text-[#0B192C]">{l.action.replace(/_/g, ' ')}</div>
                <div className="text-slate-500">
                  {l.targetType} · {new Date(l.createdAt).toLocaleString('en-IN')}
                </div>
              </div>
            ))}
            {dash.recentLogs.length === 0 && (
              <p className="p-4 text-slate-500">No admin actions recorded yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
