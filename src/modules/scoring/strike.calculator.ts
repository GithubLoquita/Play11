import type { DeliveryInput, WicketInput } from './scoring.types.ts';

export interface StrikeRotationResult {
  nextStrikerId: string | null;
  nextNonStrikerId: string | null;
  rotatedMidOver: boolean;
  rotatedEndOfOver: boolean;
}

export function calculateStrikeRotation(params: {
  strikerId: string;
  nonStrikerId: string;
  input: DeliveryInput;
  wicket: WicketInput | null;
  overCompleted: boolean;
  lastManStands: boolean;
}): StrikeRotationResult {
  const { strikerId, nonStrikerId, input, wicket, overCompleted, lastManStands } = params;

  // Determine how many physical runs the batters ran between the wickets
  let runningRuns = 0;
  if (input.extraType === 'NONE' || input.extraType === 'NO_BALL') {
    runningRuns = input.batterRuns;
  } else if (input.extraType === 'BYE' || input.extraType === 'LEG_BYE') {
    runningRuns = input.extraRuns ?? 0;
  } else if (input.extraType === 'WIDE') {
    // Extra runs beyond the 1 wide penalty indicate batters crossed
    const totalWide = input.extraRuns ?? 0;
    runningRuns = totalWide > 0 ? totalWide : 0;
  }

  let nextStriker: string | null = strikerId;
  let nextNonStriker: string | null = nonStrikerId;
  let rotatedMidOver = false;

  if (runningRuns % 2 === 1) {
    nextStriker = nonStrikerId;
    nextNonStriker = strikerId;
    rotatedMidOver = true;
  }

  if (wicket && wicket.dismissalType !== 'RETIRED_HURT') {
    const incoming = wicket.newBatterId ?? null;
    if (wicket.dismissalType === 'RUN_OUT') {
      // Honor explicit crossed flag when batters run out mid-cross
      const crossed = wicket.crossedBeforeDismissal ?? runningRuns % 2 === 1;
      if (wicket.dismissedPlayerId === strikerId) {
        if (crossed) {
          nextStriker = nonStrikerId;
          nextNonStriker = incoming;
        } else {
          nextStriker = incoming;
          nextNonStriker = nonStrikerId;
        }
      } else {
        if (crossed) {
          nextStriker = incoming;
          nextNonStriker = strikerId;
        } else {
          nextStriker = strikerId;
          nextNonStriker = incoming;
        }
      }
    } else {
      // Standard dismissal: new batter replaces dismissed batter at striker's end
      if (wicket.dismissedPlayerId === nextStriker) {
        nextStriker = incoming;
      } else if (wicket.dismissedPlayerId === nextNonStriker) {
        nextNonStriker = incoming;
      } else {
        nextStriker = incoming;
      }
    }
  } else if (wicket && wicket.dismissalType === 'RETIRED_HURT') {
    const incoming = wicket.newBatterId ?? null;
    if (wicket.dismissedPlayerId === nextStriker) nextStriker = incoming;
    else nextNonStriker = incoming;
  }

  let rotatedEndOfOver = false;
  if (overCompleted && nextStriker && nextNonStriker) {
    const temp = nextStriker;
    nextStriker = nextNonStriker;
    nextNonStriker = temp;
    rotatedEndOfOver = true;
  }

  if (lastManStands && nextStriker && !nextNonStriker) {
    return {
      nextStrikerId: nextStriker,
      nextNonStrikerId: nextStriker,
      rotatedMidOver,
      rotatedEndOfOver,
    };
  }

  return {
    nextStrikerId: nextStriker,
    nextNonStrikerId: nextNonStriker,
    rotatedMidOver,
    rotatedEndOfOver,
  };
}
