import type { DeliveryInput, InningsState, ScoringRuleset } from './scoring.types.ts';

export class ScoringValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScoringValidationError';
  }
}

export function validateDeliveryInput(
  state: InningsState,
  input: DeliveryInput,
  ruleset: ScoringRuleset,
): void {
  if (state.status !== 'IN_PROGRESS') {
    throw new ScoringValidationError('Cannot record delivery: innings is not in progress.');
  }

  if (!input.idempotencyKey || input.idempotencyKey.trim().length < 4) {
    throw new ScoringValidationError('A valid idempotencyKey is required for every delivery.');
  }

  if (!input.strikerId || !input.nonStrikerId || !input.bowlerId) {
    throw new ScoringValidationError('Striker, non-striker, and bowler must all be selected.');
  }

  if (input.strikerId === input.nonStrikerId && !ruleset.lastManStands) {
    throw new ScoringValidationError('Striker and non-striker must be different players.');
  }

  if (input.batterRuns < 0 || input.batterRuns > 7) {
    throw new ScoringValidationError('Batter runs must be between 0 and 7.');
  }

  const extraRuns = input.extraRuns ?? 0;
  if (extraRuns < 0 || extraRuns > 10) {
    throw new ScoringValidationError('Extra runs must be between 0 and 10.');
  }

  if (input.extraType === 'WIDE' && input.batterRuns > 0) {
    throw new ScoringValidationError('A wide cannot also award runs off the bat. Put extra runs in extraRuns.');
  }

  if ((input.extraType === 'BYE' || input.extraType === 'LEG_BYE') && input.batterRuns > 0) {
    throw new ScoringValidationError('Byes and leg-byes cannot include batter runs.');
  }

  if (input.wicket) {
    if (
      input.wicket.dismissedPlayerId !== input.strikerId &&
      input.wicket.dismissedPlayerId !== input.nonStrikerId
    ) {
      throw new ScoringValidationError('Dismissed player must be either the striker or non-striker.');
    }

    if (input.extraType === 'WIDE') {
      const allowedOnWide = ['STUMPED', 'RUN_OUT', 'HIT_WICKET'];
      if (!allowedOnWide.includes(input.wicket.dismissalType)) {
        throw new ScoringValidationError(`${input.wicket.dismissalType} cannot occur on a wide delivery.`);
      }
    }

    if (input.extraType === 'NO_BALL' || state.isFreeHitNext) {
      const allowedOnNoBallOrFreeHit = ['RUN_OUT', 'RETIRED_OUT', 'RETIRED_HURT'];
      if (!allowedOnNoBallOrFreeHit.includes(input.wicket.dismissalType)) {
        throw new ScoringValidationError(
          `${input.wicket.dismissalType} is not allowed on a ${state.isFreeHitNext ? 'free hit' : 'no-ball'}.`,
        );
      }
    }
  }

  const maxLegalBalls = ruleset.oversPerInnings * ruleset.ballsPerOver;
  if (state.legalBalls >= maxLegalBalls) {
    throw new ScoringValidationError('Maximum overs for this innings have already been bowled.');
  }
}
