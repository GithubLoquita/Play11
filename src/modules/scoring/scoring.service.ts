import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  battingScores,
  bowlingFigures,
  commentary,
  deliveries,
  fallOfWickets,
  grounds,
  matchEvents,
  matchInnings,
  matches,
  partnerships,
  playerStatistics,
  players,
  playingXI,
  teams,
  teamStatistics,
  tournaments,
  tournamentStandings,
  wickets,
} from '../../db/schema.ts';
import { applyDelivery, createInitialInningsState } from './scoring.engine.ts';
import { resolveRuleset } from './scoring.rules.ts';
import { calculateNetRunRate, evaluateMatchResult, formatOvers } from './innings.calculator.ts';
import type { DeliveryInput, InningsState, ScoringRuleset } from './scoring.types.ts';

export async function getMatchSnapshot(matchId: string) {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) return null;

  const [teamA] = await db.select().from(teams).where(eq(teams.id, match.teamAId)).limit(1);
  const [teamB] = await db.select().from(teams).where(eq(teams.id, match.teamBId)).limit(1);
  const ground = match.groundId
    ? (await db.select().from(grounds).where(eq(grounds.id, match.groundId)).limit(1))[0] ?? null
    : null;
  const tournament = match.tournamentId
    ? (await db.select().from(tournaments).where(eq(tournaments.id, match.tournamentId)).limit(1))[0] ?? null
    : null;

  const xiRows = await db
    .select({
      teamId: playingXI.teamId,
      playerId: playingXI.playerId,
      battingOrder: playingXI.battingOrder,
      isCaptain: playingXI.isCaptain,
      isWicketKeeper: playingXI.isWicketKeeper,
      isSubstitute: playingXI.isSubstitute,
      fullName: players.fullName,
      shortName: players.shortName,
      playingRole: players.playingRole,
      battingStyle: players.battingStyle,
      bowlingStyle: players.bowlingStyle,
    })
    .from(playingXI)
    .innerJoin(players, eq(playingXI.playerId, players.id))
    .where(eq(playingXI.matchId, matchId))
    .orderBy(asc(playingXI.battingOrder));

  const playerNames: Record<string, string> = {};
  for (const p of xiRows) {
    playerNames[p.playerId] = p.fullName;
  }

  const inningsRows = await db
    .select()
    .from(matchInnings)
    .where(eq(matchInnings.matchId, matchId))
    .orderBy(asc(matchInnings.inningsNumber));

  const ruleset = resolveRuleset(
    match.format,
    match.oversLimit,
    match.ruleset as Partial<ScoringRuleset>,
  );

  const enrichedInnings = await Promise.all(
    inningsRows.map(async (inn) => {
      const delRows = await db
        .select()
        .from(deliveries)
        .where(and(eq(deliveries.inningsId, inn.id), eq(deliveries.isReverted, false)))
        .orderBy(asc(deliveries.sequenceNumber));

      const firstDel = delRows[0];
      let state: InningsState = createInitialInningsState({
        inningsNumber: inn.inningsNumber,
        battingTeamId: inn.battingTeamId,
        bowlingTeamId: inn.bowlingTeamId,
        strikerId: firstDel?.strikerId ?? inn.strikerId,
        nonStrikerId: firstDel?.nonStrikerId ?? inn.nonStrikerId,
        currentBowlerId: firstDel?.bowlerId ?? inn.currentBowlerId,
        targetRuns: inn.targetRuns,
        ruleset,
      });

      for (const d of delRows) {
        const input: DeliveryInput = {
          idempotencyKey: d.idempotencyKey,
          strikerId: d.strikerId,
          nonStrikerId: d.nonStrikerId,
          bowlerId: d.bowlerId,
          batterRuns: d.batterRuns,
          extraRuns: d.extraType === 'WIDE' || d.extraType === 'NO_BALL'
            ? Math.max(0, d.extraRuns - (d.extraType === 'WIDE' ? ruleset.widePenaltyRuns : ruleset.noBallPenaltyRuns))
            : d.extraRuns,
          extraType: d.extraType as DeliveryInput['extraType'],
          wicket: d.wicketData ? (d.wicketData as unknown as DeliveryInput['wicket']) : null,
          commentaryNote: d.commentaryText ?? undefined,
        };
        const res = applyDelivery(state, input, ruleset, playerNames);
        state = res.nextState;
      }

      // Preserve explicitly chosen striker/non-striker/bowler if set in DB (e.g. between overs)
      if (inn.status === 'IN_PROGRESS') {
        state.status = 'IN_PROGRESS';
        if (inn.strikerId) state.strikerId = inn.strikerId;
        if (inn.nonStrikerId) state.nonStrikerId = inn.nonStrikerId;
        if (inn.currentBowlerId) state.currentBowlerId = inn.currentBowlerId;
      } else if (inn.status === 'COMPLETED') {
        state.status = 'COMPLETED';
      }

      return {
        id: inn.id,
        ...state,
        battingTeamName: inn.battingTeamId === teamA?.id ? teamA.name : teamB?.name ?? 'Team',
        battingTeamShort: inn.battingTeamId === teamA?.id ? teamA.shortName : teamB?.shortName ?? 'TM',
        bowlingTeamName: inn.bowlingTeamId === teamA?.id ? teamA.name : teamB?.name ?? 'Team',
      };
    }),
  );

  const first = enrichedInnings[0];
  const second = enrichedInnings[1] ?? null;
  const evaluation = first
    ? evaluateMatchResult({
        firstInnings: first,
        secondInnings: second,
        teamAId: match.teamAId,
        teamAName: teamA?.name ?? 'Team A',
        teamBName: teamB?.name ?? 'Team B',
        maxWickets: ruleset.maxWickets,
        maxLegalBalls: ruleset.oversPerInnings * ruleset.ballsPerOver,
      })
    : null;

  const commRows = await db
    .select()
    .from(commentary)
    .where(eq(commentary.matchId, matchId))
    .orderBy(sql`${commentary.createdAt} DESC`)
    .limit(60);

  return {
    match,
    ruleset,
    teamA,
    teamB,
    ground,
    tournament,
    playingXI: xiRows,
    playerNames,
    innings: enrichedInnings,
    evaluation,
    commentary: commRows,
  };
}

export async function recordDeliveryTransactional(params: {
  matchId: string;
  actorUserId: string;
  input: DeliveryInput;
}) {
  const snapshot = await getMatchSnapshot(params.matchId);
  if (!snapshot) {
    throw new Error('Match not found.');
  }
  const { match, ruleset, playerNames } = snapshot;
  if (match.status !== 'LIVE') {
    throw new Error('Match is not currently live.');
  }

  const activeInningsRow = await db
    .select()
    .from(matchInnings)
    .where(
      and(
        eq(matchInnings.matchId, match.id),
        eq(matchInnings.inningsNumber, match.currentInningsNumber),
      ),
    )
    .limit(1);

  if (activeInningsRow.length === 0) {
    throw new Error('Active innings not found.');
  }
  const inningsRow = activeInningsRow[0];
  const currentInningsState = snapshot.innings.find((i) => i.id === inningsRow.id);
  if (!currentInningsState) {
    throw new Error('Failed to load innings state.');
  }

  // Run pure engine validation and computation
  const engineResult = applyDelivery(currentInningsState, params.input, ruleset, playerNames);
  if (engineResult.duplicate) {
    return {
      duplicate: true,
      snapshot,
      delivery: engineResult.delivery,
      events: [],
    };
  }

  const { nextState, delivery, events, overCompleted, inningsCompleted } = engineResult;

  await db.transaction(async (tx) => {
    const [insertedDelivery] = await tx
      .insert(deliveries)
      .values({
        matchId: match.id,
        inningsId: inningsRow.id,
        sequenceNumber: delivery.sequenceNumber,
        overNumber: delivery.overNumber,
        ballInOver: delivery.ballInOver,
        idempotencyKey: delivery.idempotencyKey,
        strikerId: delivery.strikerId,
        nonStrikerId: delivery.nonStrikerId,
        bowlerId: delivery.bowlerId,
        batterRuns: delivery.batterRuns,
        extraRuns: delivery.extraRuns,
        extraType: delivery.extraType,
        totalRuns: delivery.totalRuns,
        isLegalDelivery: delivery.isLegalDelivery,
        isFour: delivery.isFour,
        isSix: delivery.isSix,
        isWicket: delivery.isWicket,
        wicketData: delivery.wicket ? (delivery.wicket as unknown as Record<string, unknown>) : null,
        commentaryText: delivery.commentaryText,
        createdById: params.actorUserId,
      })
      .returning();

    if (delivery.wicket) {
      await tx.insert(wickets).values({
        deliveryId: insertedDelivery.id,
        inningsId: inningsRow.id,
        dismissedPlayerId: delivery.wicket.dismissedPlayerId,
        bowlerId: delivery.bowlerId,
        fielderId: delivery.wicket.fielderId ?? null,
        dismissalType: delivery.wicket.dismissalType,
      });
    }

    await tx
      .update(matchInnings)
      .set({
        totalRuns: nextState.totalRuns,
        wickets: nextState.wickets,
        legalBalls: nextState.legalBalls,
        extrasTotal: nextState.extras.total,
        extrasWides: nextState.extras.wides,
        extrasNoBalls: nextState.extras.noBalls,
        extrasByes: nextState.extras.byes,
        extrasLegByes: nextState.extras.legByes,
        extrasPenalty: nextState.extras.penalty,
        strikerId: nextState.strikerId,
        nonStrikerId: nextState.nonStrikerId,
        currentBowlerId: overCompleted ? null : delivery.bowlerId,
        status: inningsCompleted ? 'COMPLETED' : 'IN_PROGRESS',
        updatedAt: new Date(),
      })
      .where(eq(matchInnings.id, inningsRow.id));

    // Sync batting scores
    for (const bat of Object.values(nextState.batting)) {
      await tx
        .insert(battingScores)
        .values({
          inningsId: inningsRow.id,
          playerId: bat.playerId,
          runs: bat.runs,
          ballsFaced: bat.ballsFaced,
          fours: bat.fours,
          sixes: bat.sixes,
          isOut: bat.isOut,
          dismissalText: bat.dismissalText,
          battingPosition: bat.battingPosition,
        })
        .onConflictDoUpdate({
          target: [battingScores.inningsId, battingScores.playerId],
          set: {
            runs: bat.runs,
            ballsFaced: bat.ballsFaced,
            fours: bat.fours,
            sixes: bat.sixes,
            isOut: bat.isOut,
            dismissalText: bat.dismissalText,
          },
        });
    }

    // Sync bowling figures
    for (const bowl of Object.values(nextState.bowling)) {
      await tx
        .insert(bowlingFigures)
        .values({
          inningsId: inningsRow.id,
          playerId: bowl.playerId,
          legalBalls: bowl.legalBalls,
          maidens: bowl.maidens,
          runsConceded: bowl.runsConceded,
          wickets: bowl.wickets,
          wides: bowl.wides,
          noBalls: bowl.noBalls,
          dots: bowl.dots,
        })
        .onConflictDoUpdate({
          target: [bowlingFigures.inningsId, bowlingFigures.playerId],
          set: {
            legalBalls: bowl.legalBalls,
            maidens: bowl.maidens,
            runsConceded: bowl.runsConceded,
            wickets: bowl.wickets,
            wides: bowl.wides,
            noBalls: bowl.noBalls,
            dots: bowl.dots,
          },
        });
    }

    // Sync FOW & Partnerships snapshot
    await tx.delete(fallOfWickets).where(eq(fallOfWickets.inningsId, inningsRow.id));
    for (const f of nextState.fallOfWickets) {
      await tx.insert(fallOfWickets).values({
        inningsId: inningsRow.id,
        wicketNumber: f.wicketNumber,
        scoreAtFall: f.scoreAtFall,
        legalBallsAtFall: f.legalBallsAtFall,
        dismissedPlayerId: f.dismissedPlayerId,
      });
    }

    await tx.delete(partnerships).where(eq(partnerships.inningsId, inningsRow.id));
    for (const p of nextState.partnerships) {
      await tx.insert(partnerships).values({
        inningsId: inningsRow.id,
        wicketNumber: p.wicketNumber,
        batterOneId: p.batterOneId,
        batterTwoId: p.batterTwoId,
        runs: p.runs,
        balls: p.balls,
      });
    }

    // Commentary entry
    await tx.insert(commentary).values({
      matchId: match.id,
      inningsId: inningsRow.id,
      deliveryId: insertedDelivery.id,
      overLabel: delivery.overLabel,
      text: delivery.commentaryText,
      highlightType: delivery.isWicket
        ? 'WICKET'
        : delivery.isSix
          ? 'SIX'
          : delivery.isFour
            ? 'FOUR'
            : overCompleted
              ? 'OVER_END'
              : 'NORMAL',
    });

    // Audit events
    const [evCount] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(matchEvents)
      .where(eq(matchEvents.matchId, match.id));
    let nextSeq = (evCount?.count ?? 0) + 1;

    for (const ev of events) {
      await tx.insert(matchEvents).values({
        matchId: match.id,
        sequenceNumber: nextSeq++,
        eventType: ev.eventType,
        payload: ev.payload,
        actorUserId: params.actorUserId,
      });
    }

    let updatedStatus = match.status;
    let updatedWinner = match.winnerTeamId;
    let updatedResult = match.resultSummary;
    let updatedInningsNum = match.currentInningsNumber;
    let completedAt = match.completedAt;

    if (inningsCompleted && inningsRow.inningsNumber === 1) {
      // Automatically create 2nd innings awaiting opening batters/bowler
      await tx
        .insert(matchInnings)
        .values({
          matchId: match.id,
          inningsNumber: 2,
          battingTeamId: inningsRow.bowlingTeamId,
          bowlingTeamId: inningsRow.battingTeamId,
          targetRuns: nextState.totalRuns + 1,
          status: 'IN_PROGRESS',
        })
        .onConflictDoNothing();
      updatedInningsNum = 2;
    } else if (inningsCompleted && inningsRow.inningsNumber >= 2) {
      const firstInn = snapshot.innings[0];
      const evaluation = evaluateMatchResult({
        firstInnings: firstInn,
        secondInnings: nextState,
        teamAId: match.teamAId,
        teamAName: snapshot.teamA?.name ?? 'Team A',
        teamBName: snapshot.teamB?.name ?? 'Team B',
        maxWickets: ruleset.maxWickets,
        maxLegalBalls: ruleset.oversPerInnings * ruleset.ballsPerOver,
      });
      if (evaluation.isComplete) {
        updatedStatus = 'COMPLETED';
        updatedWinner = evaluation.winnerTeamId;
        updatedResult = evaluation.summary;
        completedAt = new Date();
      }
    }

    await tx
      .update(matches)
      .set({
        status: updatedStatus,
        winnerTeamId: updatedWinner,
        resultSummary: updatedResult,
        currentInningsNumber: updatedInningsNum,
        stateVersion: match.stateVersion + 1,
        completedAt,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, match.id));
  });

  // Update tournament standings & career stats if match just completed
  const refreshed = await getMatchSnapshot(params.matchId);
  if (refreshed && refreshed.match.status === 'COMPLETED') {
    await recalculatePostMatchStats(refreshed.match.id);
  }

  return {
    duplicate: false,
    snapshot: refreshed,
    delivery,
    events,
    overCompleted,
    inningsCompleted,
  };
}

export async function undoLastDeliveryTransactional(params: {
  matchId: string;
  actorUserId: string;
  reason?: string;
}) {
  const [match] = await db.select().from(matches).where(eq(matches.id, params.matchId)).limit(1);
  if (!match) throw new Error('Match not found.');

  const lastRows = await db
    .select()
    .from(deliveries)
    .where(and(eq(deliveries.matchId, match.id), eq(deliveries.isReverted, false)))
    .orderBy(sql`${deliveries.createdAt} DESC, ${deliveries.sequenceNumber} DESC`)
    .limit(1);

  if (lastRows.length === 0) {
    throw new Error('No delivery available to undo.');
  }

  const targetDel = lastRows[0];

  await db.transaction(async (tx) => {
    await tx
      .update(deliveries)
      .set({ isReverted: true })
      .where(eq(deliveries.id, targetDel.id));

    await tx.delete(commentary).where(eq(commentary.deliveryId, targetDel.id));
    await tx.delete(wickets).where(eq(wickets.deliveryId, targetDel.id));

    const [inn] = await tx
      .select()
      .from(matchInnings)
      .where(eq(matchInnings.id, targetDel.inningsId))
      .limit(1);

    if (inn) {
      await tx
        .update(matchInnings)
        .set({
          status: 'IN_PROGRESS',
          strikerId: targetDel.strikerId,
          nonStrikerId: targetDel.nonStrikerId,
          currentBowlerId: targetDel.bowlerId,
          updatedAt: new Date(),
        })
        .where(eq(matchInnings.id, inn.id));

      await tx
        .update(matches)
        .set({
          status: 'LIVE',
          currentInningsNumber: inn.inningsNumber,
          winnerTeamId: null,
          resultSummary: null,
          completedAt: null,
          stateVersion: match.stateVersion + 1,
          updatedAt: new Date(),
        })
        .where(eq(matches.id, match.id));
    }

    const [evCount] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(matchEvents)
      .where(eq(matchEvents.matchId, match.id));

    await tx.insert(matchEvents).values({
      matchId: match.id,
      sequenceNumber: (evCount?.count ?? 0) + 1,
      eventType: 'UNDO',
      payload: {
        revertedDeliveryId: targetDel.id,
        overLabel: `${targetDel.overNumber}.${targetDel.ballInOver}`,
        reason: params.reason ?? 'Scorer undo',
      },
      actorUserId: params.actorUserId,
    });
  });

  // Sync innings totals from replay
  const snap = await getMatchSnapshot(match.id);
  if (snap) {
    const innState = snap.innings.find((i) => i.id === targetDel.inningsId);
    if (innState) {
      await db
        .update(matchInnings)
        .set({
          totalRuns: innState.totalRuns,
          wickets: innState.wickets,
          legalBalls: innState.legalBalls,
          extrasTotal: innState.extras.total,
          extrasWides: innState.extras.wides,
          extrasNoBalls: innState.extras.noBalls,
          extrasByes: innState.extras.byes,
          extrasLegByes: innState.extras.legByes,
          extrasPenalty: innState.extras.penalty,
        })
        .where(eq(matchInnings.id, targetDel.inningsId));
    }
  }

  return snap;
}

export async function recalculatePostMatchStats(matchId: string) {
  const snap = await getMatchSnapshot(matchId);
  if (!snap || snap.match.status !== 'COMPLETED') return;

  const { match, innings } = snap;
  const inn1 = innings[0];
  const inn2 = innings[1];
  if (!inn1 || !inn2) return;

  // Update team statistics
  const teamsArr = [
    { id: match.teamAId, inn: inn1.battingTeamId === match.teamAId ? inn1 : inn2 },
    { id: match.teamBId, inn: inn1.battingTeamId === match.teamBId ? inn1 : inn2 },
  ];

  for (const t of teamsArr) {
    const isWin = match.winnerTeamId === t.id;
    const isTie = match.winnerTeamId === null;
    await db
      .insert(teamStatistics)
      .values({
        teamId: t.id,
        matchesPlayed: 1,
        wins: isWin ? 1 : 0,
        losses: !isWin && !isTie ? 1 : 0,
        ties: isTie ? 1 : 0,
        highestTotal: t.inn.totalRuns,
      })
      .onConflictDoUpdate({
        target: teamStatistics.teamId,
        set: {
          matchesPlayed: sql`${teamStatistics.matchesPlayed} + 1`,
          wins: sql`${teamStatistics.wins} + ${isWin ? 1 : 0}`,
          losses: sql`${teamStatistics.losses} + ${!isWin && !isTie ? 1 : 0}`,
          ties: sql`${teamStatistics.ties} + ${isTie ? 1 : 0}`,
          highestTotal: sql`GREATEST(${teamStatistics.highestTotal}, ${t.inn.totalRuns})`,
          updatedAt: new Date(),
        },
      });
  }

  // Update tournament standings if tournament match
  if (match.tournamentId) {
    const maxBalls = snap.ruleset.oversPerInnings * snap.ruleset.ballsPerOver;
    const pairs = [
      {
        teamId: inn1.battingTeamId,
        scored: inn1.totalRuns,
        faced: inn1.wickets >= snap.ruleset.maxWickets ? maxBalls : inn1.legalBalls,
        conceded: inn2.totalRuns,
        bowled: inn2.wickets >= snap.ruleset.maxWickets ? maxBalls : inn2.legalBalls,
      },
      {
        teamId: inn2.battingTeamId,
        scored: inn2.totalRuns,
        faced: inn2.wickets >= snap.ruleset.maxWickets ? maxBalls : inn2.legalBalls,
        conceded: inn1.totalRuns,
        bowled: inn1.wickets >= snap.ruleset.maxWickets ? maxBalls : inn1.legalBalls,
      },
    ];

    for (const p of pairs) {
      const won = match.winnerTeamId === p.teamId;
      const tied = match.winnerTeamId === null;
      const pts = won ? 2 : tied ? 1 : 0;

      const existing = await db
        .select()
        .from(tournamentStandings)
        .where(
          and(
            eq(tournamentStandings.tournamentId, match.tournamentId),
            eq(tournamentStandings.teamId, p.teamId),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        const row = existing[0];
        const runsScored = row.runsScored + p.scored;
        const ballsFaced = row.ballsFaced + p.faced;
        const runsConceded = row.runsConceded + p.conceded;
        const ballsBowled = row.ballsBowled + p.bowled;
        const nrr = calculateNetRunRate({ runsScored, ballsFaced, runsConceded, ballsBowled });
        await db
          .update(tournamentStandings)
          .set({
            played: row.played + 1,
            won: row.won + (won ? 1 : 0),
            lost: row.lost + (!won && !tied ? 1 : 0),
            tied: row.tied + (tied ? 1 : 0),
            points: row.points + pts,
            runsScored,
            ballsFaced,
            runsConceded,
            ballsBowled,
            netRunRate: nrr.toFixed(3),
          })
          .where(eq(tournamentStandings.id, row.id));
      } else {
        const nrr = calculateNetRunRate({
          runsScored: p.scored,
          ballsFaced: p.faced,
          runsConceded: p.conceded,
          ballsBowled: p.bowled,
        });
        await db.insert(tournamentStandings).values({
          tournamentId: match.tournamentId,
          teamId: p.teamId,
          played: 1,
          won: won ? 1 : 0,
          lost: !won && !tied ? 1 : 0,
          tied: tied ? 1 : 0,
          points: pts,
          runsScored: p.scored,
          ballsFaced: p.faced,
          runsConceded: p.conceded,
          ballsBowled: p.bowled,
          netRunRate: nrr.toFixed(3),
        });
      }
    }
  }

  // Roll up player statistics for ALL format
  for (const inn of innings) {
    for (const bat of Object.values(inn.batting)) {
      await db
        .insert(playerStatistics)
        .values({
          playerId: bat.playerId,
          format: 'ALL',
          matches: 1,
          inningsBatted: 1,
          runs: bat.runs,
          ballsFaced: bat.ballsFaced,
          notOuts: bat.isOut ? 0 : 1,
          highestScore: bat.runs,
          fours: bat.fours,
          sixes: bat.sixes,
          fifties: bat.runs >= 50 && bat.runs < 100 ? 1 : 0,
          hundreds: bat.runs >= 100 ? 1 : 0,
        })
        .onConflictDoUpdate({
          target: [playerStatistics.playerId, playerStatistics.format],
          set: {
            matches: sql`${playerStatistics.matches} + 1`,
            inningsBatted: sql`${playerStatistics.inningsBatted} + 1`,
            runs: sql`${playerStatistics.runs} + ${bat.runs}`,
            ballsFaced: sql`${playerStatistics.ballsFaced} + ${bat.ballsFaced}`,
            notOuts: sql`${playerStatistics.notOuts} + ${bat.isOut ? 0 : 1}`,
            highestScore: sql`GREATEST(${playerStatistics.highestScore}, ${bat.runs})`,
            fours: sql`${playerStatistics.fours} + ${bat.fours}`,
            sixes: sql`${playerStatistics.sixes} + ${bat.sixes}`,
            fifties: sql`${playerStatistics.fifties} + ${bat.runs >= 50 && bat.runs < 100 ? 1 : 0}`,
            hundreds: sql`${playerStatistics.hundreds} + ${bat.runs >= 100 ? 1 : 0}`,
            updatedAt: new Date(),
          },
        });
    }
    for (const bowl of Object.values(inn.bowling)) {
      await db
        .insert(playerStatistics)
        .values({
          playerId: bowl.playerId,
          format: 'ALL',
          inningsBowled: 1,
          ballsBowled: bowl.legalBalls,
          runsConceded: bowl.runsConceded,
          wickets: bowl.wickets,
          bestBowlingWickets: bowl.wickets,
          bestBowlingRuns: bowl.runsConceded,
          fiveWicketHauls: bowl.wickets >= 5 ? 1 : 0,
        })
        .onConflictDoUpdate({
          target: [playerStatistics.playerId, playerStatistics.format],
          set: {
            inningsBowled: sql`${playerStatistics.inningsBowled} + 1`,
            ballsBowled: sql`${playerStatistics.ballsBowled} + ${bowl.legalBalls}`,
            runsConceded: sql`${playerStatistics.runsConceded} + ${bowl.runsConceded}`,
            wickets: sql`${playerStatistics.wickets} + ${bowl.wickets}`,
            fiveWicketHauls: sql`${playerStatistics.fiveWicketHauls} + ${bowl.wickets >= 5 ? 1 : 0}`,
            updatedAt: new Date(),
          },
        });
    }
  }
}

export { formatOvers };
