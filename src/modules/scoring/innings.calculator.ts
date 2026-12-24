import type { InningsState, MatchResultEvaluation } from './scoring.types.ts';

export function formatOvers(legalBalls: number, ballsPerOver = 6): string {
  const completed = Math.floor(legalBalls / ballsPerOver);
  const rem = legalBalls % ballsPerOver;
  return `${completed}.${rem}`;
}

export function calculateRunRate(runs: number, legalBalls: number, ballsPerOver = 6): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs / legalBalls) * ballsPerOver).toFixed(2));
}

export function calculateStrikeRate(runs: number, balls: number): number {
  if (balls <= 0) return 0;
  return Number(((runs / balls) * 100).toFixed(2));
}

export function calculateEconomy(runs: number, legalBalls: number, ballsPerOver = 6): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs / legalBalls) * ballsPerOver).toFixed(2));
}

export function evaluateMatchResult(params: {
  firstInnings: Pick<InningsState, 'battingTeamId' | 'totalRuns' | 'wickets' | 'status'>;
  secondInnings: Pick<InningsState, 'battingTeamId' | 'totalRuns' | 'wickets' | 'legalBalls' | 'status'> | null;
  teamAName: string;
  teamBName: string;
  teamAId: string;
  maxWickets: number;
  maxLegalBalls: number;
}): MatchResultEvaluation {
  const { firstInnings, secondInnings, teamAName, teamBName, teamAId, maxWickets, maxLegalBalls } = params;

  const teamName = (id: string) => (id === teamAId ? teamAName : teamBName);

  if (!secondInnings || firstInnings.status !== 'COMPLETED') {
    return {
      isComplete: false,
      isTie: false,
      winnerTeamId: null,
      marginText: '1st innings in progress',
      summary: `${teamName(firstInnings.battingTeamId)} batting first`,
    };
  }

  const target = firstInnings.totalRuns + 1;
  const chaseRuns = secondInnings.totalRuns;

  if (chaseRuns >= target) {
    const wicketsLeft = Math.max(0, maxWickets - secondInnings.wickets);
    const winnerName = teamName(secondInnings.battingTeamId);
    const margin = `${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    return {
      isComplete: true,
      isTie: false,
      winnerTeamId: secondInnings.battingTeamId,
      marginText: margin,
      summary: `${winnerName} won by ${margin}`,
    };
  }

  if (
    secondInnings.status === 'COMPLETED' ||
    secondInnings.wickets >= maxWickets ||
    secondInnings.legalBalls >= maxLegalBalls
  ) {
    if (chaseRuns === firstInnings.totalRuns) {
      return {
        isComplete: true,
        isTie: true,
        winnerTeamId: null,
        marginText: 'Scores level',
        summary: 'Match Tied',
      };
    }
    const runsMargin = firstInnings.totalRuns - chaseRuns;
    const winnerName = teamName(firstInnings.battingTeamId);
    const margin = `${runsMargin} run${runsMargin === 1 ? '' : 's'}`;
    return {
      isComplete: true,
      isTie: false,
      winnerTeamId: firstInnings.battingTeamId,
      marginText: margin,
      summary: `${winnerName} won by ${margin}`,
    };
  }

  const need = target - chaseRuns;
  const ballsLeft = Math.max(0, maxLegalBalls - secondInnings.legalBalls);
  const chasingName = teamName(secondInnings.battingTeamId);
  return {
    isComplete: false,
    isTie: false,
    winnerTeamId: null,
    marginText: `Target ${target}`,
    summary: `${chasingName} need ${need} run${need === 1 ? '' : 's'} in ${ballsLeft} ball${ballsLeft === 1 ? '' : 's'}`,
  };
}

export function calculateNetRunRate(params: {
  runsScored: number;
  ballsFaced: number;
  runsConceded: number;
  ballsBowled: number;
  ballsPerOver?: number;
}): number {
  const bpo = params.ballsPerOver ?? 6;
  const forRate = params.ballsFaced > 0 ? (params.runsScored / params.ballsFaced) * bpo : 0;
  const againstRate = params.ballsBowled > 0 ? (params.runsConceded / params.ballsBowled) * bpo : 0;
  return Number((forRate - againstRate).toFixed(3));
}
