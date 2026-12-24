import { validateDeliveryInput } from './delivery.validator.ts';
import {
  calculateEconomy,
  calculateRunRate,
  calculateStrikeRate,
  formatOvers,
} from './innings.calculator.ts';
import { calculateStrikeRotation } from './strike.calculator.ts';
import type {
  ApplyDeliveryResult,
  BatterInningsState,
  BowlerInningsState,
  DeliveryInput,
  DismissalType,
  InningsState,
  ScoringEvent,
  ScoringRuleset,
  StoredDelivery,
} from './scoring.types.ts';

export function createInitialInningsState(params: {
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  strikerId: string | null;
  nonStrikerId: string | null;
  currentBowlerId: string | null;
  targetRuns?: number | null;
  ruleset: ScoringRuleset;
}): InningsState {
  const maxLegalBalls = params.ruleset.oversPerInnings * params.ruleset.ballsPerOver;
  const target = params.targetRuns ?? null;
  const batting: Record<string, BatterInningsState> = {};

  if (params.strikerId) {
    batting[params.strikerId] = {
      playerId: params.strikerId,
      runs: 0,
      ballsFaced: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissalText: 'not out',
      battingPosition: 1,
      strikeRate: 0,
    };
  }
  if (params.nonStrikerId && params.nonStrikerId !== params.strikerId) {
    batting[params.nonStrikerId] = {
      playerId: params.nonStrikerId,
      runs: 0,
      ballsFaced: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissalText: 'not out',
      battingPosition: 2,
      strikeRate: 0,
    };
  }

  return {
    inningsNumber: params.inningsNumber,
    battingTeamId: params.battingTeamId,
    bowlingTeamId: params.bowlingTeamId,
    totalRuns: 0,
    wickets: 0,
    legalBalls: 0,
    oversLabel: '0.0',
    extras: { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
    targetRuns: target,
    currentRunRate: 0,
    requiredRunRate: target ? calculateRunRate(target, maxLegalBalls, params.ruleset.ballsPerOver) : null,
    runsRequired: target,
    ballsRemaining: maxLegalBalls,
    strikerId: params.strikerId,
    nonStrikerId: params.nonStrikerId,
    currentBowlerId: params.currentBowlerId,
    lastBowlerId: null,
    isFreeHitNext: false,
    status: 'IN_PROGRESS',
    batting,
    bowling: {},
    partnerships: [],
    currentPartnership:
      params.strikerId && params.nonStrikerId
        ? {
            wicketNumber: 1,
            batterOneId: params.strikerId,
            batterTwoId: params.nonStrikerId,
            runs: 0,
            balls: 0,
          }
        : null,
    fallOfWickets: [],
    deliveries: [],
    recentSixBalls: [],
    overBallRunsTracker: [],
    currentOverRuns: 0,
    currentOverWickets: 0,
  };
}

function formatDismissalText(type: DismissalType, bowlerName?: string, fielderName?: string): string {
  const b = bowlerName || 'bowler';
  const f = fielderName || 'fielder';
  switch (type) {
    case 'BOWLED':
      return `b ${b}`;
    case 'CAUGHT':
      return `c ${f} b ${b}`;
    case 'LBW':
      return `lbw b ${b}`;
    case 'STUMPED':
      return `st ${f} b ${b}`;
    case 'HIT_WICKET':
      return `hit wicket b ${b}`;
    case 'RUN_OUT':
      return `run out (${f})`;
    case 'RETIRED_OUT':
      return 'retired out';
    case 'RETIRED_HURT':
      return 'retired hurt';
  }
}

function cloneState(state: InningsState): InningsState {
  return structuredClone(state);
}

function ensureBatter(state: InningsState, playerId: string): BatterInningsState {
  if (!state.batting[playerId]) {
    const position = Object.keys(state.batting).length + 1;
    state.batting[playerId] = {
      playerId,
      runs: 0,
      ballsFaced: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissalText: 'not out',
      battingPosition: position,
      strikeRate: 0,
    };
  }
  return state.batting[playerId];
}

function ensureBowler(state: InningsState, playerId: string): BowlerInningsState {
  if (!state.bowling[playerId]) {
    state.bowling[playerId] = {
      playerId,
      legalBalls: 0,
      oversLabel: '0.0',
      maidens: 0,
      runsConceded: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
      dots: 0,
      economy: 0,
    };
  }
  return state.bowling[playerId];
}

export function applyDelivery(
  currentState: InningsState,
  input: DeliveryInput,
  ruleset: ScoringRuleset,
  playerNames?: Record<string, string>,
): ApplyDeliveryResult {
  // Idempotency check
  const existing = currentState.deliveries.find((d) => d.idempotencyKey === input.idempotencyKey);
  if (existing) {
    return {
      nextState: currentState,
      delivery: existing,
      events: [],
      overCompleted: false,
      inningsCompleted: currentState.status === 'COMPLETED',
      duplicate: true,
    };
  }

  validateDeliveryInput(currentState, input, ruleset);

  const state = cloneState(currentState);
  const bpo = ruleset.ballsPerOver;
  const maxLegalBalls = ruleset.oversPerInnings * bpo;
  const events: ScoringEvent[] = [];

  const wasFreeHit = state.isFreeHitNext;
  const extraType = input.extraType;
  const additionalExtras = input.extraRuns ?? 0;

  let isLegalDelivery = true;
  let totalRuns = 0;
  let chargedExtraRuns = 0;
  let batterRuns = input.batterRuns;
  let bowlerRuns = 0;
  let batterFacesBall = true;
  let nextFreeHit = false;
  let badgeLabel = String(batterRuns);

  switch (extraType) {
    case 'NONE':
      totalRuns = batterRuns;
      bowlerRuns = batterRuns;
      badgeLabel = batterRuns === 0 ? '0' : String(batterRuns);
      break;
    case 'WIDE':
      isLegalDelivery = !ruleset.rebowlWide;
      batterFacesBall = false;
      batterRuns = 0;
      chargedExtraRuns = ruleset.widePenaltyRuns + additionalExtras;
      totalRuns = chargedExtraRuns;
      bowlerRuns = chargedExtraRuns;
      state.extras.wides += chargedExtraRuns;
      nextFreeHit = wasFreeHit; // Free hit carries over on wide
      badgeLabel = additionalExtras > 0 ? `${chargedExtraRuns}wd` : 'Wd';
      break;
    case 'NO_BALL':
      isLegalDelivery = !ruleset.rebowlNoBall;
      chargedExtraRuns = ruleset.noBallPenaltyRuns + additionalExtras;
      totalRuns = batterRuns + chargedExtraRuns;
      bowlerRuns = batterRuns + ruleset.noBallPenaltyRuns;
      state.extras.noBalls += chargedExtraRuns;
      nextFreeHit = ruleset.freeHitOnNoBall;
      badgeLabel = batterRuns > 0 ? `${batterRuns}nb` : 'Nb';
      break;
    case 'BYE':
      batterRuns = 0;
      chargedExtraRuns = additionalExtras;
      totalRuns = chargedExtraRuns;
      bowlerRuns = 0;
      state.extras.byes += chargedExtraRuns;
      badgeLabel = `${chargedExtraRuns}b`;
      break;
    case 'LEG_BYE':
      batterRuns = 0;
      chargedExtraRuns = additionalExtras;
      totalRuns = chargedExtraRuns;
      bowlerRuns = 0;
      state.extras.legByes += chargedExtraRuns;
      badgeLabel = `${chargedExtraRuns}lb`;
      break;
    case 'PENALTY':
      isLegalDelivery = false;
      batterFacesBall = false;
      batterRuns = 0;
      chargedExtraRuns = additionalExtras || 5;
      totalRuns = chargedExtraRuns;
      bowlerRuns = 0;
      state.extras.penalty += chargedExtraRuns;
      nextFreeHit = wasFreeHit;
      badgeLabel = `${chargedExtraRuns}P`;
      break;
  }

  state.extras.total =
    state.extras.wides +
    state.extras.noBalls +
    state.extras.byes +
    state.extras.legByes +
    state.extras.penalty;

  // Update legal balls & over/ball numbering
  const overNumber = Math.floor(state.legalBalls / bpo);
  if (isLegalDelivery) {
    state.legalBalls += 1;
  }
  const ballInOver = isLegalDelivery
    ? ((state.legalBalls - 1) % bpo) + 1
    : (state.legalBalls % bpo) + 1;
  const overLabel = `${overNumber}.${isLegalDelivery ? ballInOver : Math.max(0, state.legalBalls % bpo)}`;

  // Score totals
  state.totalRuns += totalRuns;
  state.oversLabel = formatOvers(state.legalBalls, bpo);

  // Batter stats
  const striker = ensureBatter(state, input.strikerId);
  ensureBatter(state, input.nonStrikerId);
  const isFour = extraType !== 'BYE' && extraType !== 'LEG_BYE' && extraType !== 'WIDE' && batterRuns === 4;
  const isSix = extraType !== 'BYE' && extraType !== 'LEG_BYE' && extraType !== 'WIDE' && batterRuns === 6;

  if (batterFacesBall) {
    striker.ballsFaced += 1;
  }
  striker.runs += batterRuns;
  if (isFour) striker.fours += 1;
  if (isSix) striker.sixes += 1;
  striker.strikeRate = calculateStrikeRate(striker.runs, striker.ballsFaced);

  // Bowler stats
  const bowler = ensureBowler(state, input.bowlerId);
  if (isLegalDelivery) bowler.legalBalls += 1;
  if (extraType === 'WIDE') bowler.wides += 1;
  if (extraType === 'NO_BALL') bowler.noBalls += 1;
  bowler.runsConceded += bowlerRuns;
  if (isLegalDelivery && bowlerRuns === 0 && !input.wicket) {
    bowler.dots += 1;
  }
  bowler.oversLabel = formatOvers(bowler.legalBalls, bpo);

  // Partnership tracking
  if (state.currentPartnership) {
    state.currentPartnership.runs += totalRuns;
    if (isLegalDelivery) {
      state.currentPartnership.balls += 1;
    }
  }

  // Track runs conceded by bowler in current over for maiden calculation
  if (isLegalDelivery || extraType === 'WIDE' || extraType === 'NO_BALL') {
    state.currentOverRuns += bowlerRuns;
  }

  // Handle wicket
  const wicket = input.wicket ?? null;
  let isWicket = false;
  let bowlerCreditedWicket = false;
  if (wicket) {
    isWicket = wicket.dismissalType !== 'RETIRED_HURT';
    badgeLabel = isWicket ? (extraType === 'NONE' ? 'W' : `W+${badgeLabel}`) : 'RH';
    const dismissedBatter = ensureBatter(state, wicket.dismissedPlayerId);
    const bowlerName = playerNames?.[input.bowlerId];
    const fielderName = wicket.fielderId ? playerNames?.[wicket.fielderId] : undefined;
    dismissedBatter.isOut = isWicket;
    dismissedBatter.dismissalText = formatDismissalText(wicket.dismissalType, bowlerName, fielderName);

    if (isWicket) {
      state.wickets += 1;
      state.currentOverWickets += 1;

      bowlerCreditedWicket = ['BOWLED', 'CAUGHT', 'LBW', 'STUMPED', 'HIT_WICKET'].includes(
        wicket.dismissalType,
      );
      if (bowlerCreditedWicket) {
        bowler.wickets += 1;
      }

      state.fallOfWickets.push({
        wicketNumber: state.wickets,
        scoreAtFall: state.totalRuns,
        legalBallsAtFall: state.legalBalls,
        overLabel: formatOvers(state.legalBalls, bpo),
        dismissedPlayerId: wicket.dismissedPlayerId,
      });

      if (state.currentPartnership) {
        state.partnerships.push({ ...state.currentPartnership });
      }
      state.currentPartnership = null;
    }

    if (wicket.newBatterId) {
      ensureBatter(state, wicket.newBatterId);
    }
  }

  bowler.economy = calculateEconomy(bowler.runsConceded, bowler.legalBalls, bpo);

  // Over completion check
  const overCompleted = isLegalDelivery && state.legalBalls > 0 && state.legalBalls % bpo === 0;
  if (overCompleted) {
    if (state.currentOverRuns === 0) {
      bowler.maidens += 1;
    }
    state.lastBowlerId = input.bowlerId;
    state.currentOverRuns = 0;
    state.currentOverWickets = 0;
  }

  // Strike rotation
  const rotation = calculateStrikeRotation({
    strikerId: input.strikerId,
    nonStrikerId: input.nonStrikerId,
    input,
    wicket,
    overCompleted,
    lastManStands: ruleset.lastManStands,
  });

  state.strikerId = rotation.nextStrikerId;
  state.nonStrikerId = rotation.nextNonStrikerId;

  if (wicket && isWicket && state.strikerId && state.nonStrikerId && state.wickets < ruleset.maxWickets) {
    state.currentPartnership = {
      wicketNumber: state.wickets + 1,
      batterOneId: state.strikerId,
      batterTwoId: state.nonStrikerId,
      runs: 0,
      balls: 0,
    };
  }

  state.isFreeHitNext = nextFreeHit;

  // Rate and target updates
  state.currentRunRate = calculateRunRate(state.totalRuns, state.legalBalls, bpo);
  state.ballsRemaining = Math.max(0, maxLegalBalls - state.legalBalls);
  if (state.targetRuns !== null) {
    state.runsRequired = Math.max(0, state.targetRuns - state.totalRuns);
    state.requiredRunRate =
      state.runsRequired === 0
        ? 0
        : state.ballsRemaining > 0
          ? calculateRunRate(state.runsRequired, state.ballsRemaining, bpo)
          : null;
  }

  // Commentary line
  const bName = playerNames?.[input.bowlerId] ?? 'Bowler';
  const sName = playerNames?.[input.strikerId] ?? 'Batter';
  let commentaryText = input.commentaryNote?.trim() || '';
  if (!commentaryText) {
    if (wicket && isWicket) {
      const dismissedName = playerNames?.[wicket.dismissedPlayerId] ?? sName;
      commentaryText = `WICKET! ${dismissedName} ${formatDismissalText(
        wicket.dismissalType,
        bName,
        wicket.fielderId ? playerNames?.[wicket.fielderId] : undefined,
      )}.`;
    } else if (extraType === 'WIDE') {
      commentaryText = `${bName} to ${sName}, wide ball (${chargedExtraRuns} extra${chargedExtraRuns > 1 ? 's' : ''}).`;
    } else if (extraType === 'NO_BALL') {
      commentaryText = `${bName} to ${sName}, NO BALL! ${batterRuns > 0 ? `${batterRuns} run(s) off the bat.` : 'Free hit coming up.'}`;
    } else if (extraType === 'BYE' || extraType === 'LEG_BYE') {
      commentaryText = `${bName} to ${sName}, ${chargedExtraRuns} ${extraType === 'BYE' ? 'bye' : 'leg bye'}.`;
    } else if (extraType === 'PENALTY') {
      commentaryText = `${chargedExtraRuns} penalty runs awarded to the batting side.`;
    } else if (isSix) {
      commentaryText = `SIX! ${sName} launches ${bName} over the ropes!`;
    } else if (isFour) {
      commentaryText = `FOUR! ${sName} finds the boundary off ${bName}.`;
    } else if (batterRuns === 0) {
      commentaryText = `${bName} to ${sName}, no run. Good dot ball.`;
    } else {
      commentaryText = `${bName} to ${sName}, ${batterRuns} run${batterRuns === 1 ? '' : 's'}.`;
    }
  }

  const delivery: StoredDelivery = {
    sequenceNumber: state.deliveries.length + 1,
    overNumber,
    ballInOver,
    overLabel,
    idempotencyKey: input.idempotencyKey,
    strikerId: input.strikerId,
    nonStrikerId: input.nonStrikerId,
    bowlerId: input.bowlerId,
    batterRuns,
    extraRuns: chargedExtraRuns,
    extraType,
    totalRuns,
    isLegalDelivery,
    isFour,
    isSix,
    isWicket,
    isFreeHit: wasFreeHit,
    wicket,
    commentaryText,
    badgeLabel,
  };

  state.deliveries.push(delivery);
  state.recentSixBalls = state.deliveries.slice(-6);

  events.push({
    eventType: 'DELIVERY_ADDED',
    payload: { delivery, totalRuns: state.totalRuns, wickets: state.wickets, oversLabel: state.oversLabel },
  });

  if (isWicket) {
    events.push({
      eventType: 'WICKET',
      payload: { wicket, totalRuns: state.totalRuns, wickets: state.wickets },
    });
  }

  if (overCompleted) {
    events.push({
      eventType: 'OVER_COMPLETED',
      payload: { overNumber: overNumber + 1, bowlerId: input.bowlerId },
    });
  }

  // Check innings completion
  const targetAchieved = state.targetRuns !== null && state.totalRuns >= state.targetRuns;
  const allOut = state.wickets >= ruleset.maxWickets;
  const oversFinished = state.legalBalls >= maxLegalBalls;

  const inningsCompleted = targetAchieved || allOut || oversFinished;
  if (inningsCompleted) {
    state.status = 'COMPLETED';
    events.push({
      eventType: 'INNINGS_COMPLETED',
      payload: {
        reason: targetAchieved ? 'TARGET_REACHED' : allOut ? 'ALL_OUT' : 'OVERS_COMPLETE',
        totalRuns: state.totalRuns,
        wickets: state.wickets,
        oversLabel: state.oversLabel,
      },
    });
  }

  return {
    nextState: state,
    delivery,
    events,
    overCompleted,
    inningsCompleted,
    duplicate: false,
  };
}

export function replayInnings(params: {
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  initialStrikerId: string | null;
  initialNonStrikerId: string | null;
  initialBowlerId: string | null;
  targetRuns?: number | null;
  ruleset: ScoringRuleset;
  inputs: DeliveryInput[];
  playerNames?: Record<string, string>;
}): InningsState {
  let state = createInitialInningsState({
    inningsNumber: params.inningsNumber,
    battingTeamId: params.battingTeamId,
    bowlingTeamId: params.bowlingTeamId,
    strikerId: params.initialStrikerId,
    nonStrikerId: params.initialNonStrikerId,
    currentBowlerId: params.initialBowlerId,
    targetRuns: params.targetRuns,
    ruleset: params.ruleset,
  });

  for (const input of params.inputs) {
    const result = applyDelivery(state, input, params.ruleset, params.playerNames);
    state = result.nextState;
    if (result.inningsCompleted) break;
  }

  return state;
}
