export type MatchFormat =
  | 'T20'
  | 'T10'
  | 'ODI'
  | 'TEST'
  | 'TENNIS_8'
  | 'TENNIS_10'
  | 'SUPER_OVER'
  | 'CUSTOM';

export type ExtraType = 'NONE' | 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE' | 'PENALTY';

export type DismissalType =
  | 'BOWLED'
  | 'CAUGHT'
  | 'LBW'
  | 'RUN_OUT'
  | 'STUMPED'
  | 'HIT_WICKET'
  | 'RETIRED_OUT'
  | 'RETIRED_HURT';

export interface ScoringRuleset {
  format: MatchFormat;
  oversPerInnings: number;
  ballsPerOver: number;
  maxWickets: number;
  maxOversPerBowler: number;
  widePenaltyRuns: number;
  noBallPenaltyRuns: number;
  rebowlWide: boolean;
  rebowlNoBall: boolean;
  freeHitOnNoBall: boolean;
  lastManStands: boolean;
  powerplayOvers: number;
  allowSuperOver: boolean;
}

export interface WicketInput {
  dismissalType: DismissalType;
  dismissedPlayerId: string;
  fielderId?: string | null;
  newBatterId?: string | null;
  crossedBeforeDismissal?: boolean;
}

export interface DeliveryInput {
  idempotencyKey: string;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batterRuns: number;
  extraRuns?: number;
  extraType: ExtraType;
  wicket?: WicketInput | null;
  commentaryNote?: string;
}

export interface StoredDelivery {
  sequenceNumber: number;
  overNumber: number;
  ballInOver: number;
  overLabel: string;
  idempotencyKey: string;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batterRuns: number;
  extraRuns: number;
  extraType: ExtraType;
  totalRuns: number;
  isLegalDelivery: boolean;
  isFour: boolean;
  isSix: boolean;
  isWicket: boolean;
  isFreeHit: boolean;
  wicket: WicketInput | null;
  commentaryText: string;
  badgeLabel: string;
}

export interface BatterInningsState {
  playerId: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  dismissalText: string;
  battingPosition: number;
  strikeRate: number;
}

export interface BowlerInningsState {
  playerId: string;
  legalBalls: number;
  oversLabel: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  wides: number;
  noBalls: number;
  dots: number;
  economy: number;
}

export interface PartnershipState {
  wicketNumber: number;
  batterOneId: string;
  batterTwoId: string;
  runs: number;
  balls: number;
}

export interface FallOfWicketState {
  wicketNumber: number;
  scoreAtFall: number;
  legalBallsAtFall: number;
  overLabel: string;
  dismissedPlayerId: string;
}

export interface InningsState {
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  oversLabel: string;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
    penalty: number;
  };
  targetRuns: number | null;
  currentRunRate: number;
  requiredRunRate: number | null;
  runsRequired: number | null;
  ballsRemaining: number;
  strikerId: string | null;
  nonStrikerId: string | null;
  currentBowlerId: string | null;
  lastBowlerId: string | null;
  isFreeHitNext: boolean;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  batting: Record<string, BatterInningsState>;
  bowling: Record<string, BowlerInningsState>;
  partnerships: PartnershipState[];
  currentPartnership: PartnershipState | null;
  fallOfWickets: FallOfWicketState[];
  deliveries: StoredDelivery[];
  recentSixBalls: StoredDelivery[];
  overBallRunsTracker: number[];
  currentOverRuns: number;
  currentOverWickets: number;
}

export interface MatchResultEvaluation {
  isComplete: boolean;
  isTie: boolean;
  winnerTeamId: string | null;
  marginText: string;
  summary: string;
}

export type ScoringEventType =
  | 'MATCH_STARTED'
  | 'DELIVERY_ADDED'
  | 'WICKET'
  | 'OVER_COMPLETED'
  | 'INNINGS_COMPLETED'
  | 'UNDO'
  | 'CORRECTION'
  | 'RESULT';

export interface ScoringEvent {
  eventType: ScoringEventType;
  payload: Record<string, unknown>;
}

export interface ApplyDeliveryResult {
  nextState: InningsState;
  delivery: StoredDelivery;
  events: ScoringEvent[];
  overCompleted: boolean;
  inningsCompleted: boolean;
  duplicate: boolean;
}
