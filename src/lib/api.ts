import { authFetch, getAuthHeaders } from './firebase.ts';
import type { DeliveryInput } from '../modules/scoring/scoring.types.ts';

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { error?: string }).error || `Request failed (${res.status})`) as Error & {
      status?: number;
      payload?: unknown;
    };
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data as T;
}

export const api = {
  // Public reads
  async getMatches(params: { status?: string; format?: string; q?: string } = {}) {
    const sp = new URLSearchParams();
    if (params.status) sp.set('status', params.status);
    if (params.format) sp.set('format', params.format);
    if (params.q) sp.set('q', params.q);
    return parseJson<{ matches: import('./types.ts').MatchCardData[] }>(
      await fetch(`/api/v1/matches?${sp.toString()}`),
    );
  },

  async getMatch(id: string) {
    const headers = await getAuthHeaders();
    return parseJson<import('./types.ts').MatchSnapshot>(
      await fetch(`/api/v1/matches/${id}`, { headers }),
    );
  },

  async getTeams(params: { q?: string; state?: string; ballType?: string } = {}) {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.state) sp.set('state', params.state);
    if (params.ballType) sp.set('ballType', params.ballType);
    return parseJson<{ teams: import('./types.ts').TeamSummary[] }>(
      await fetch(`/api/v1/teams?${sp.toString()}`),
    );
  },

  async getTeam(id: string) {
    return parseJson<{
      team: import('./types.ts').TeamSummary;
      stats: import('./types.ts').TeamSummary['stats'];
      squad: import('./types.ts').PlayerRecord[];
      matches: import('./types.ts').MatchCardData[];
    }>(await fetch(`/api/v1/teams/${id}`));
  },

  async getPlayers(params: { q?: string; state?: string; role?: string } = {}) {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.state) sp.set('state', params.state);
    if (params.role) sp.set('role', params.role);
    return parseJson<{ players: import('./types.ts').PlayerRecord[] }>(
      await fetch(`/api/v1/players?${sp.toString()}`),
    );
  },

  async getPlayer(id: string) {
    return parseJson<{
      player: import('./types.ts').PlayerRecord;
      stats: import('./types.ts').PlayerRecord['stats'];
      teams: Array<{ team: import('./types.ts').TeamSummary; roleInTeam: string }>;
    }>(await fetch(`/api/v1/players/${id}`));
  },

  async getTournaments(status?: string) {
    const sp = new URLSearchParams();
    if (status) sp.set('status', status);
    return parseJson<{ tournaments: import('./types.ts').TournamentRecord[] }>(
      await fetch(`/api/v1/tournaments?${sp.toString()}`),
    );
  },

  async getTournament(id: string) {
    return parseJson<{
      tournament: import('./types.ts').TournamentRecord;
      teams: import('./types.ts').TeamSummary[];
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
      fixtures: import('./types.ts').MatchCardData[];
    }>(await fetch(`/api/v1/tournaments/${id}`));
  },

  async getRankings() {
    return parseJson<{
      batting: import('./types.ts').PlayerRecord[];
      bowling: import('./types.ts').PlayerRecord[];
      teams: import('./types.ts').TeamSummary[];
    }>(await fetch('/api/v1/rankings'));
  },

  async getGrounds(params: { q?: string; state?: string } = {}) {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.state) sp.set('state', params.state);
    return parseJson<{ grounds: import('./types.ts').GroundRecord[] }>(
      await fetch(`/api/v1/grounds?${sp.toString()}`),
    );
  },

  // Authenticated mutations
  async getMe() {
    return parseJson<{
      user: { id: string; uid: string; email: string; displayName: string; avatarUrl: string | null; roles: string[] };
      profile: Record<string, string> | null;
      myTeams: import('./types.ts').TeamSummary[];
      myMatches: import('./types.ts').MatchCardData[];
      unreadNotifications: number;
    }>(await authFetch('/api/v1/users/me'));
  },

  async updateProfile(body: Record<string, string>) {
    return parseJson(
      await authFetch('/api/v1/users/me', { method: 'PATCH', body: JSON.stringify(body) }),
    );
  },

  async createTeam(body: Record<string, unknown>) {
    return parseJson<{ team: import('./types.ts').TeamSummary }>(
      await authFetch('/api/v1/teams', { method: 'POST', body: JSON.stringify(body) }),
    );
  },

  async addTeamMember(teamId: string, body: Record<string, unknown>) {
    return parseJson(
      await authFetch(`/api/v1/teams/${teamId}/members`, { method: 'POST', body: JSON.stringify(body) }),
    );
  },

  async createPlayer(body: Record<string, unknown>) {
    return parseJson<{ player: import('./types.ts').PlayerRecord }>(
      await authFetch('/api/v1/players', { method: 'POST', body: JSON.stringify(body) }),
    );
  },

  async createTournament(body: Record<string, unknown>) {
    return parseJson<{ tournament: import('./types.ts').TournamentRecord }>(
      await authFetch('/api/v1/tournaments', { method: 'POST', body: JSON.stringify(body) }),
    );
  },

  async registerTeamInTournament(tournamentId: string, teamId: string) {
    return parseJson(
      await authFetch(`/api/v1/tournaments/${tournamentId}/teams`, {
        method: 'POST',
        body: JSON.stringify({ teamId }),
      }),
    );
  },

  async generateFixtures(tournamentId: string) {
    return parseJson<{ fixturesCreated: number }>(
      await authFetch(`/api/v1/tournaments/${tournamentId}/generate-fixtures`, { method: 'POST' }),
    );
  },

  async createMatch(body: Record<string, unknown>) {
    return parseJson<{ match: { id: string } }>(
      await authFetch('/api/v1/matches', { method: 'POST', body: JSON.stringify(body) }),
    );
  },

  async startMatch(matchId: string, body: Record<string, unknown>) {
    return parseJson<{ snapshot: import('./types.ts').MatchSnapshot }>(
      await authFetch(`/api/v1/matches/${matchId}/start`, { method: 'POST', body: JSON.stringify(body) }),
    );
  },

  async setActivePlayers(matchId: string, body: { strikerId?: string; nonStrikerId?: string; bowlerId?: string }) {
    return parseJson<{ snapshot: import('./types.ts').MatchSnapshot }>(
      await authFetch(`/api/v1/matches/${matchId}/set-players`, { method: 'POST', body: JSON.stringify(body) }),
    );
  },

  async recordDelivery(matchId: string, payload: DeliveryInput & { expectedStateVersion?: number }) {
    return parseJson<{
      duplicate: boolean;
      snapshot: import('./types.ts').MatchSnapshot;
      overCompleted?: boolean;
      inningsCompleted?: boolean;
    }>(
      await authFetch(`/api/v1/matches/${matchId}/deliveries`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    );
  },

  async undoDelivery(matchId: string, reason?: string) {
    return parseJson<{ snapshot: import('./types.ts').MatchSnapshot }>(
      await authFetch(`/api/v1/matches/${matchId}/undo`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    );
  },

  async endInnings(matchId: string) {
    return parseJson<{ snapshot: import('./types.ts').MatchSnapshot }>(
      await authFetch(`/api/v1/matches/${matchId}/end-innings`, { method: 'POST' }),
    );
  },

  async toggleFollow(entityType: 'TEAM' | 'PLAYER' | 'TOURNAMENT', entityId: string) {
    return parseJson<{ following: boolean }>(
      await authFetch('/api/v1/follows/toggle', {
        method: 'POST',
        body: JSON.stringify({ entityType, entityId }),
      }),
    );
  },

  async getAdminDashboard() {
    return parseJson<{
      metrics: Record<string, number>;
      recentMatches: Array<{ id: string; title: string; format: string; status: string; isVerified: boolean; scheduledAt: string }>;
      recentTournaments: import('./types.ts').TournamentRecord[];
      recentLogs: Array<{ id: string; action: string; targetType: string; createdAt: string }>;
    }>(await authFetch('/api/v1/admin/dashboard'));
  },

  async getAdminUsers() {
    return parseJson<{
      users: Array<{ id: string; email: string; displayName: string; isActive: boolean; createdAt: string; roles: string[] }>;
    }>(await authFetch('/api/v1/admin/users'));
  },

  async toggleMatchVerification(matchId: string, isVerified: boolean) {
    return parseJson(
      await authFetch(`/api/v1/admin/matches/${matchId}/verification`, {
        method: 'PATCH',
        body: JSON.stringify({ isVerified }),
      }),
    );
  },
};
