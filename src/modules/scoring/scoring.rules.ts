import type { MatchFormat, ScoringRuleset } from './scoring.types.ts';

export const FORMAT_RULESETS: Record<MatchFormat, ScoringRuleset> = {
  T20: {
    format: 'T20',
    oversPerInnings: 20,
    ballsPerOver: 6,
    maxWickets: 10,
    maxOversPerBowler: 4,
    widePenaltyRuns: 1,
    noBallPenaltyRuns: 1,
    rebowlWide: true,
    rebowlNoBall: true,
    freeHitOnNoBall: true,
    lastManStands: false,
    powerplayOvers: 6,
    allowSuperOver: true,
  },
  T10: {
    format: 'T10',
    oversPerInnings: 10,
    ballsPerOver: 6,
    maxWickets: 10,
    maxOversPerBowler: 2,
    widePenaltyRuns: 1,
    noBallPenaltyRuns: 1,
    rebowlWide: true,
    rebowlNoBall: true,
    freeHitOnNoBall: true,
    lastManStands: false,
    powerplayOvers: 3,
    allowSuperOver: true,
  },
  ODI: {
    format: 'ODI',
    oversPerInnings: 50,
    ballsPerOver: 6,
    maxWickets: 10,
    maxOversPerBowler: 10,
    widePenaltyRuns: 1,
    noBallPenaltyRuns: 1,
    rebowlWide: true,
    rebowlNoBall: true,
    freeHitOnNoBall: true,
    lastManStands: false,
    powerplayOvers: 10,
    allowSuperOver: true,
  },
  TEST: {
    format: 'TEST',
    oversPerInnings: 90,
    ballsPerOver: 6,
    maxWickets: 10,
    maxOversPerBowler: 90,
    widePenaltyRuns: 1,
    noBallPenaltyRuns: 1,
    rebowlWide: true,
    rebowlNoBall: true,
    freeHitOnNoBall: false,
    lastManStands: false,
    powerplayOvers: 0,
    allowSuperOver: false,
  },
  TENNIS_8: {
    format: 'TENNIS_8',
    oversPerInnings: 8,
    ballsPerOver: 6,
    maxWickets: 10,
    maxOversPerBowler: 2,
    widePenaltyRuns: 1,
    noBallPenaltyRuns: 1,
    rebowlWide: true,
    rebowlNoBall: true,
    freeHitOnNoBall: true,
    lastManStands: false,
    powerplayOvers: 2,
    allowSuperOver: true,
  },
  TENNIS_10: {
    format: 'TENNIS_10',
    oversPerInnings: 10,
    ballsPerOver: 6,
    maxWickets: 10,
    maxOversPerBowler: 2,
    widePenaltyRuns: 1,
    noBallPenaltyRuns: 1,
    rebowlWide: true,
    rebowlNoBall: true,
    freeHitOnNoBall: true,
    lastManStands: false,
    powerplayOvers: 3,
    allowSuperOver: true,
  },
  SUPER_OVER: {
    format: 'SUPER_OVER',
    oversPerInnings: 1,
    ballsPerOver: 6,
    maxWickets: 2,
    maxOversPerBowler: 1,
    widePenaltyRuns: 1,
    noBallPenaltyRuns: 1,
    rebowlWide: true,
    rebowlNoBall: true,
    freeHitOnNoBall: true,
    lastManStands: false,
    powerplayOvers: 0,
    allowSuperOver: true,
  },
  CUSTOM: {
    format: 'CUSTOM',
    oversPerInnings: 12,
    ballsPerOver: 6,
    maxWickets: 10,
    maxOversPerBowler: 3,
    widePenaltyRuns: 1,
    noBallPenaltyRuns: 1,
    rebowlWide: true,
    rebowlNoBall: true,
    freeHitOnNoBall: true,
    lastManStands: false,
    powerplayOvers: 3,
    allowSuperOver: true,
  },
};

export function resolveRuleset(
  format: string,
  oversOverride?: number,
  custom?: Partial<ScoringRuleset>,
): ScoringRuleset {
  const key = (format.toUpperCase() in FORMAT_RULESETS ? format.toUpperCase() : 'T20') as MatchFormat;
  const base = { ...FORMAT_RULESETS[key] };
  if (typeof oversOverride === 'number' && oversOverride >= 1 && oversOverride <= 90) {
    base.oversPerInnings = oversOverride;
    if (key === 'CUSTOM' || key === 'T20' || key === 'TENNIS_8' || key === 'TENNIS_10') {
      base.maxOversPerBowler = Math.max(1, Math.ceil(oversOverride / 5));
      base.powerplayOvers = Math.max(0, Math.floor(oversOverride * 0.3));
    }
  }
  if (custom) {
    return { ...base, ...custom };
  }
  return base;
}
