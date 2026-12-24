import { describe, expect, it } from 'vitest';
import { applyDelivery, createInitialInningsState, replayInnings } from './scoring.engine.ts';
import { resolveRuleset } from './scoring.rules.ts';
import { calculateNetRunRate, evaluateMatchResult, formatOvers } from './innings.calculator.ts';

const basePlayers = {
  b1: 'Rohit Nair',
  b2: 'Karan Mehta',
  b3: 'Vikram Singh',
  bw1: 'Arjun Verma',
  bw2: 'Suresh Iyer',
  f1: 'Deepak Yadav',
};

describe('PLAY11 Cricket Scoring Engine', () => {
  it('counts legal balls, calculates fours, sixes, CRR, and rotates strike on odd runs', () => {
    const rules = resolveRuleset('T20');
    let state = createInitialInningsState({
      inningsNumber: 1,
      battingTeamId: 'teamA',
      bowlingTeamId: 'teamB',
      strikerId: 'b1',
      nonStrikerId: 'b2',
      currentBowlerId: 'bw1',
      ruleset: rules,
    });

    // Ball 1: 4 runs (b1 stays on strike)
    let res = applyDelivery(state, { idempotencyKey: 'k-001', strikerId: 'b1', nonStrikerId: 'b2', bowlerId: 'bw1', batterRuns: 4, extraType: 'NONE' }, rules, basePlayers);
    state = res.nextState;
    expect(state.totalRuns).toBe(4);
    expect(state.legalBalls).toBe(1);
    expect(state.oversLabel).toBe('0.1');
    expect(state.strikerId).toBe('b1');
    expect(state.batting.b1.fours).toBe(1);

    // Ball 2: 1 run (strike rotates to b2)
    res = applyDelivery(state, { idempotencyKey: 'k-002', strikerId: 'b1', nonStrikerId: 'b2', bowlerId: 'bw1', batterRuns: 1, extraType: 'NONE' }, rules, basePlayers);
    state = res.nextState;
    expect(state.totalRuns).toBe(5);
    expect(state.strikerId).toBe('b2');

    // Ball 3: 6 runs by b2
    res = applyDelivery(state, { idempotencyKey: 'k-003', strikerId: 'b2', nonStrikerId: 'b1', bowlerId: 'bw1', batterRuns: 6, extraType: 'NONE' }, rules, basePlayers);
    state = res.nextState;
    expect(state.totalRuns).toBe(11);
    expect(state.batting.b2.sixes).toBe(1);
    expect(state.oversLabel).toBe('0.3');
    expect(state.currentRunRate).toBe(22);
  });

  it('prevents duplicate delivery submissions via idempotencyKey', () => {
    const rules = resolveRuleset('T20');
    const init = createInitialInningsState({
      inningsNumber: 1,
      battingTeamId: 'teamA',
      bowlingTeamId: 'teamB',
      strikerId: 'b1',
      nonStrikerId: 'b2',
      currentBowlerId: 'bw1',
      ruleset: rules,
    });
    const first = applyDelivery(init, { idempotencyKey: 'dup-key-1', strikerId: 'b1', nonStrikerId: 'b2', bowlerId: 'bw1', batterRuns: 6, extraType: 'NONE' }, rules);
    const second = applyDelivery(first.nextState, { idempotencyKey: 'dup-key-1', strikerId: 'b1', nonStrikerId: 'b2', bowlerId: 'bw1', batterRuns: 6, extraType: 'NONE' }, rules);
    expect(second.duplicate).toBe(true);
    expect(second.nextState.totalRuns).toBe(6);
    expect(second.nextState.legalBalls).toBe(1);
  });

  it('handles wides, no-balls, free hits, byes, and leg-byes accurately', () => {
    const rules = resolveRuleset('T20');
    let state = createInitialInningsState({
      inningsNumber: 1,
      battingTeamId: 'teamA',
      bowlingTeamId: 'teamB',
      strikerId: 'b1',
      nonStrikerId: 'b2',
      currentBowlerId: 'bw1',
      ruleset: rules,
    });

    // Wide (+0 extra): 1 run, not legal
    let res = applyDelivery(state, { idempotencyKey: 'ex-1', strikerId: 'b1', nonStrikerId: 'b2', bowlerId: 'bw1', batterRuns: 0, extraRuns: 0, extraType: 'WIDE' }, rules);
    state = res.nextState;
    expect(state.totalRuns).toBe(1);
    expect(state.legalBalls).toBe(0);
    expect(state.extras.wides).toBe(1);
    expect(state.bowling.bw1.wides).toBe(1);

    // No-ball + 4 off bat: 5 runs, not legal, sets free hit
    res = applyDelivery(state, { idempotencyKey: 'ex-2', strikerId: 'b1', nonStrikerId: 'b2', bowlerId: 'bw1', batterRuns: 4, extraRuns: 0, extraType: 'NO_BALL' }, rules);
    state = res.nextState;
    expect(state.totalRuns).toBe(6);
    expect(state.legalBalls).toBe(0);
    expect(state.isFreeHitNext).toBe(true);
    expect(state.batting.b1.runs).toBe(4);
    expect(state.extras.noBalls).toBe(1);

    // Caught on free hit should throw validation error
    expect(() =>
      applyDelivery(state, {
        idempotencyKey: 'ex-bad',
        strikerId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'bw1',
        batterRuns: 0,
        extraType: 'NONE',
        wicket: { dismissalType: 'CAUGHT', dismissedPlayerId: 'b1', fielderId: 'f1' },
      }, rules),
    ).toThrow();

    // Leg bye 1 on free hit: legal ball, bowler charged 0 runs, strike rotates
    res = applyDelivery(state, { idempotencyKey: 'ex-3', strikerId: 'b1', nonStrikerId: 'b2', bowlerId: 'bw1', batterRuns: 0, extraRuns: 1, extraType: 'LEG_BYE' }, rules);
    state = res.nextState;
    expect(state.totalRuns).toBe(7);
    expect(state.legalBalls).toBe(1);
    expect(state.isFreeHitNext).toBe(false);
    expect(state.bowling.bw1.runsConceded).toBe(6); // only 1wd + 5nb
    expect(state.strikerId).toBe('b2');
  });

  it('completes overs, detects maiden overs, and swaps strike at end of over', () => {
    const rules = resolveRuleset('T10');
    const state = replayInnings({
      inningsNumber: 1,
      battingTeamId: 'teamA',
      bowlingTeamId: 'teamB',
      initialStrikerId: 'b1',
      initialNonStrikerId: 'b2',
      initialBowlerId: 'bw1',
      ruleset: rules,
      inputs: Array.from({ length: 6 }, (_, i) => ({
        idempotencyKey: `maiden-${i}`,
        strikerId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'bw1',
        batterRuns: 0,
        extraType: 'NONE' as const,
      })),
    });

    expect(state.legalBalls).toBe(6);
    expect(state.oversLabel).toBe('1.0');
    expect(state.bowling.bw1.maidens).toBe(1);
    expect(state.bowling.bw1.dots).toBe(6);
    expect(state.strikerId).toBe('b2'); // swapped at over end
    expect(state.lastBowlerId).toBe('bw1');
  });

  it('handles wickets, fall of wickets, partnerships, and Super Over completion', () => {
    const rules = resolveRuleset('SUPER_OVER');
    let state = createInitialInningsState({
      inningsNumber: 1,
      battingTeamId: 'teamA',
      bowlingTeamId: 'teamB',
      strikerId: 'b1',
      nonStrikerId: 'b2',
      currentBowlerId: 'bw1',
      ruleset: rules,
    });

    let res = applyDelivery(state, {
      idempotencyKey: 'so-1',
      strikerId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batterRuns: 0,
      extraType: 'NONE',
      wicket: { dismissalType: 'BOWLED', dismissedPlayerId: 'b1', newBatterId: 'b3' },
    }, rules, basePlayers);
    state = res.nextState;
    expect(state.wickets).toBe(1);
    expect(state.bowling.bw1.wickets).toBe(1);
    expect(state.strikerId).toBe('b3');
    expect(state.fallOfWickets).toHaveLength(1);

    res = applyDelivery(state, {
      idempotencyKey: 'so-2',
      strikerId: 'b3',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batterRuns: 0,
      extraType: 'NONE',
      wicket: { dismissalType: 'CAUGHT', dismissedPlayerId: 'b3', fielderId: 'f1' },
    }, rules, basePlayers);
    expect(res.inningsCompleted).toBe(true);
    expect(res.nextState.status).toBe('COMPLETED');
  });

  it('evaluates target chase, runs win, tie, and NRR accurately', () => {
    const winByRuns = evaluateMatchResult({
      firstInnings: { battingTeamId: 'A', totalRuns: 150, wickets: 6, status: 'COMPLETED' },
      secondInnings: { battingTeamId: 'B', totalRuns: 138, wickets: 10, legalBalls: 118, status: 'COMPLETED' },
      teamAId: 'A',
      teamAName: 'Mumbai Mavericks',
      teamBName: 'Pune Royals',
      maxWickets: 10,
      maxLegalBalls: 120,
    });
    expect(winByRuns.summary).toBe('Mumbai Mavericks won by 12 runs');

    const winByWickets = evaluateMatchResult({
      firstInnings: { battingTeamId: 'A', totalRuns: 150, wickets: 6, status: 'COMPLETED' },
      secondInnings: { battingTeamId: 'B', totalRuns: 151, wickets: 4, legalBalls: 112, status: 'COMPLETED' },
      teamAId: 'A',
      teamAName: 'Mumbai Mavericks',
      teamBName: 'Pune Royals',
      maxWickets: 10,
      maxLegalBalls: 120,
    });
    expect(winByWickets.summary).toBe('Pune Royals won by 6 wickets');

    const tie = evaluateMatchResult({
      firstInnings: { battingTeamId: 'A', totalRuns: 120, wickets: 8, status: 'COMPLETED' },
      secondInnings: { battingTeamId: 'B', totalRuns: 120, wickets: 7, legalBalls: 120, status: 'COMPLETED' },
      teamAId: 'A',
      teamAName: 'Mumbai Mavericks',
      teamBName: 'Pune Royals',
      maxWickets: 10,
      maxLegalBalls: 120,
    });
    expect(tie.isTie).toBe(true);
    expect(tie.summary).toBe('Match Tied');

    expect(formatOvers(115)).toBe('19.1');
    expect(
      calculateNetRunRate({ runsScored: 180, ballsFaced: 120, runsConceded: 150, ballsBowled: 120 }),
    ).toBe(1.5);
  });
});
