import type { InningsState, MatchResultEvaluation, ScoringRuleset } from '../modules/scoring/scoring.types.ts';

export interface TeamSummary {
  id: string;
  name: string;
  shortName: string;
  accentColor: string;
  city: string;
  district?: string;
  state?: string;
  ballType?: string;
  description?: string | null;
  isVerified?: boolean;
  memberCount?: number;
  stats?: {
    matchesPlayed: number;
    wins: number;
    losses: number;
    ties: number;
    highestTotal: number;
  } | null;
}

export interface GroundRecord {
  id: string;
  name: string;
  city: string;
  district: string;
  state: string;
  address?: string | null;
  pitchType: string;
  boundarySize: string;
  floodlights: boolean;
  capacity?: number | null;
  imageUrl?: string | null;
}

export interface PlayerRecord {
  id: string;
  fullName: string;
  shortName: string;
  city: string;
  district: string;
  state: string;
  battingStyle: string;
  bowlingStyle: string;
  playingRole: string;
  preferredFormat: string;
  jerseyNumber?: number | null;
  roleInTeam?: string;
  stats?: {
    matches: number;
    inningsBatted: number;
    runs: number;
    ballsFaced: number;
    notOuts: number;
    highestScore: number;
    fours: number;
    sixes: number;
    fifties: number;
    hundreds: number;
    inningsBowled: number;
    ballsBowled: number;
    runsConceded: number;
    wickets: number;
    bestBowlingWickets: number;
    bestBowlingRuns: number;
    fiveWicketHauls: number;
    catches: number;
    runOuts: number;
    stumpings: number;
  } | null;
}

export interface InningsSummaryItem {
  inningsNumber: number;
  battingTeamId: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  oversLabel: string;
  targetRuns: number | null;
  status: string;
}

export interface MatchCardData {
  id: string;
  title: string;
  stage: string;
  format: string;
  ballType: string;
  oversLimit: number;
  status: 'UPCOMING' | 'LIVE' | 'COMPLETED' | 'ABANDONED';
  resultSummary: string | null;
  winnerTeamId: string | null;
  isVerified: boolean;
  scheduledAt: string;
  stateVersion: number;
  teamA: TeamSummary | null;
  teamB: TeamSummary | null;
  ground: GroundRecord | null;
  tournament: { id: string; name: string; shortName: string } | null;
  inningsSummary: InningsSummaryItem[];
}

export interface EnrichedInnings extends InningsState {
  id: string;
  battingTeamName: string;
  battingTeamShort: string;
  bowlingTeamName: string;
}

export interface PlayingXIItem {
  teamId: string;
  playerId: string;
  battingOrder: number;
  isCaptain: boolean;
  isWicketKeeper: boolean;
  isSubstitute: boolean;
  fullName: string;
  shortName: string;
  playingRole: string;
  battingStyle: string;
  bowlingStyle: string;
}

export interface MatchSnapshot {
  match: {
    id: string;
    title: string;
    tournamentId: string | null;
    stage: string;
    groundId: string | null;
    teamAId: string;
    teamBId: string;
    format: string;
    ballType: string;
    oversLimit: number;
    status: 'UPCOMING' | 'LIVE' | 'COMPLETED' | 'ABANDONED';
    tossWinnerId: string | null;
    tossDecision: string | null;
    winnerTeamId: string | null;
    resultSummary: string | null;
    currentInningsNumber: number;
    stateVersion: number;
    isVerified: boolean;
    scheduledAt: string;
    startedAt: string | null;
    completedAt: string | null;
  };
  ruleset: ScoringRuleset;
  teamA: TeamSummary;
  teamB: TeamSummary;
  ground: GroundRecord | null;
  tournament: { id: string; name: string; shortName: string } | null;
  playingXI: PlayingXIItem[];
  playerNames: Record<string, string>;
  innings: EnrichedInnings[];
  evaluation: MatchResultEvaluation | null;
  commentary: Array<{
    id: string;
    overLabel: string;
    text: string;
    highlightType: string;
    createdAt: string;
  }>;
  canScore?: boolean;
}

export interface TournamentRecord {
  id: string;
  name: string;
  shortName: string;
  city: string;
  district: string;
  state: string;
  format: string;
  ballType: string;
  stageType: string;
  oversPerInnings: number;
  status: string;
  startDate: string;
  endDate?: string | null;
  bannerUrl?: string | null;
  rulesSummary?: string | null;
  maxTeams: number;
  isVerified: boolean;
  teamCount?: number;
  matchCount?: number;
}
