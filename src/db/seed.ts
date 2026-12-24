import 'dotenv/config';
import { sql } from 'drizzle-orm';
import { db } from './index.ts';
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
  roles,
  teamMembers,
  teamStatistics,
  teams,
  tournamentGroups,
  tournamentStandings,
  tournamentTeams,
  tournaments,
  wickets,
} from './schema.ts';
import { applyDelivery, createInitialInningsState } from '../modules/scoring/scoring.engine.ts';
import { resolveRuleset } from '../modules/scoring/scoring.rules.ts';
import { calculateNetRunRate } from '../modules/scoring/innings.calculator.ts';
import type { DeliveryInput, InningsState } from '../modules/scoring/scoring.types.ts';

async function seedInningsDeliveries(params: {
  matchId: string;
  inningsId: string;
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  initialStrikerId: string;
  initialNonStrikerId: string;
  initialBowlerId: string;
  targetRuns: number | null;
  ruleset: ReturnType<typeof resolveRuleset>;
  inputs: DeliveryInput[];
  playerNames: Record<string, string>;
  markCompleted?: boolean;
}) {
  let state: InningsState = createInitialInningsState({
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
    const res = applyDelivery(state, input, params.ruleset, params.playerNames);
    state = res.nextState;
    const d = res.delivery;
    const [delRow] = await db
      .insert(deliveries)
      .values({
        matchId: params.matchId,
        inningsId: params.inningsId,
        sequenceNumber: d.sequenceNumber,
        overNumber: d.overNumber,
        ballInOver: d.ballInOver,
        idempotencyKey: d.idempotencyKey,
        strikerId: d.strikerId,
        nonStrikerId: d.nonStrikerId,
        bowlerId: d.bowlerId,
        batterRuns: d.batterRuns,
        extraRuns: d.extraRuns,
        extraType: d.extraType,
        totalRuns: d.totalRuns,
        isLegalDelivery: d.isLegalDelivery,
        isFour: d.isFour,
        isSix: d.isSix,
        isWicket: d.isWicket,
        wicketData: d.wicket ? (d.wicket as unknown as Record<string, unknown>) : null,
        commentaryText: d.commentaryText,
      })
      .returning();

    if (d.wicket) {
      await db.insert(wickets).values({
        deliveryId: delRow.id,
        inningsId: params.inningsId,
        dismissedPlayerId: d.wicket.dismissedPlayerId,
        bowlerId: d.bowlerId,
        fielderId: d.wicket.fielderId ?? null,
        dismissalType: d.wicket.dismissalType,
      });
    }

    await db.insert(commentary).values({
      matchId: params.matchId,
      inningsId: params.inningsId,
      deliveryId: delRow.id,
      overLabel: d.overLabel,
      text: d.commentaryText,
      highlightType: d.isWicket ? 'WICKET' : d.isSix ? 'SIX' : d.isFour ? 'FOUR' : 'NORMAL',
    });

    if (res.inningsCompleted) break;
  }

  const finalStatus = params.markCompleted ? 'COMPLETED' : state.status;
  await db
    .update(matchInnings)
    .set({
      totalRuns: state.totalRuns,
      wickets: state.wickets,
      legalBalls: state.legalBalls,
      extrasTotal: state.extras.total,
      extrasWides: state.extras.wides,
      extrasNoBalls: state.extras.noBalls,
      extrasByes: state.extras.byes,
      extrasLegByes: state.extras.legByes,
      extrasPenalty: state.extras.penalty,
      strikerId: state.strikerId,
      nonStrikerId: state.nonStrikerId,
      currentBowlerId: state.currentBowlerId,
      status: finalStatus,
    })
    .where(sql`${matchInnings.id} = ${params.inningsId}`);

  for (const bat of Object.values(state.batting)) {
    await db
      .insert(battingScores)
      .values({
        inningsId: params.inningsId,
        playerId: bat.playerId,
        runs: bat.runs,
        ballsFaced: bat.ballsFaced,
        fours: bat.fours,
        sixes: bat.sixes,
        isOut: bat.isOut,
        dismissalText: bat.dismissalText,
        battingPosition: bat.battingPosition,
      })
      .onConflictDoNothing();
  }
  for (const bowl of Object.values(state.bowling)) {
    await db
      .insert(bowlingFigures)
      .values({
        inningsId: params.inningsId,
        playerId: bowl.playerId,
        legalBalls: bowl.legalBalls,
        maidens: bowl.maidens,
        runsConceded: bowl.runsConceded,
        wickets: bowl.wickets,
        wides: bowl.wides,
        noBalls: bowl.noBalls,
        dots: bowl.dots,
      })
      .onConflictDoNothing();
  }
  for (const f of state.fallOfWickets) {
    await db.insert(fallOfWickets).values({
      inningsId: params.inningsId,
      wicketNumber: f.wicketNumber,
      scoreAtFall: f.scoreAtFall,
      legalBallsAtFall: f.legalBallsAtFall,
      dismissedPlayerId: f.dismissedPlayerId,
    });
  }
  for (const p of state.partnerships) {
    await db.insert(partnerships).values({
      inningsId: params.inningsId,
      wicketNumber: p.wicketNumber,
      batterOneId: p.batterOneId,
      batterTwoId: p.batterTwoId,
      runs: p.runs,
      balls: p.balls,
    });
  }
  return state;
}

export async function runSeed() {
  const existingTeams = await db.select({ count: sql<number>`count(*)::int` }).from(teams);
  if ((existingTeams[0]?.count ?? 0) > 0) {
    console.log('Seed skipped: database already contains PLAY11 data.');
    return;
  }

  console.log('Seeding PLAY11 database with development cricket data...');

  // Roles
  for (const r of [
    { name: 'USER', description: 'Standard community player' },
    { name: 'SCORER', description: 'Authorized match scorer' },
    { name: 'ORGANIZER', description: 'Tournament organizer' },
    { name: 'ADMIN', description: 'Platform moderator' },
    { name: 'SUPER_ADMIN', description: 'Full platform administrator' },
  ]) {
    await db.insert(roles).values(r).onConflictDoNothing();
  }

  // Grounds
  const insertedGrounds = await db
    .insert(grounds)
    .values([
      {
        name: 'Shivaji Park Gymkhana',
        city: 'Mumbai',
        district: 'Mumbai City',
        state: 'Maharashtra',
        address: 'Dadar West, Mumbai',
        pitchType: 'Turf',
        boundarySize: '68m',
        floodlights: true,
        capacity: 4500,
        imageUrl: '/src/assets/images/ground_aerial_view_1798060869693.jpg',
      },
      {
        name: 'Alur Cricket Ground No. 2',
        city: 'Bengaluru',
        district: 'Bengaluru Rural',
        state: 'Karnataka',
        address: 'Alur Road, Bengaluru',
        pitchType: 'Turf',
        boundarySize: '70m',
        floodlights: false,
        capacity: 2200,
        imageUrl: '/src/assets/images/hero_stadium_dusk_1798060869276.jpg',
      },
      {
        name: 'Salt Lake Cricket Pavilion',
        city: 'Kolkata',
        district: 'North 24 Parganas',
        state: 'West Bengal',
        address: 'Sector III, Bidhannagar',
        pitchType: 'Turf',
        boundarySize: '66m',
        floodlights: true,
        capacity: 3000,
        imageUrl: '/src/assets/images/pitch_leather_ball_1798060869721.jpg',
      },
      {
        name: 'Deccan Gymkhana Ground',
        city: 'Pune',
        district: 'Pune',
        state: 'Maharashtra',
        address: 'FC Road, Pune',
        pitchType: 'Turf',
        boundarySize: '64m',
        floodlights: true,
        capacity: 1800,
        imageUrl: '/src/assets/images/ground_aerial_view_1798060869693.jpg',
      },
      {
        name: 'Marina Beach Tennis Arena',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        address: 'Triplicane, Chennai',
        pitchType: 'Matting',
        boundarySize: '58m',
        floodlights: true,
        capacity: 1200,
        imageUrl: '/src/assets/images/scorer_desk_notebook_1798060870226.jpg',
      },
    ])
    .returning();

  // Teams
  const teamDefs = [
    { name: 'Dadar Strikers CC', shortName: 'DSC', accentColor: '#0B192C', city: 'Mumbai', district: 'Mumbai City', state: 'Maharashtra', ballType: 'Leather', description: 'Historic club side competing across Mumbai Premier T20 circuits.', isVerified: true },
    { name: 'Bengaluru Blasters XI', shortName: 'BBX', accentColor: '#15803D', city: 'Bengaluru', district: 'Bengaluru Urban', state: 'Karnataka', ballType: 'Leather', description: 'Fast-rising turf academy XI known for aggressive powerplay batting.', isVerified: true },
    { name: 'Howrah Hurricanes', shortName: 'HHU', accentColor: '#C2410C', city: 'Kolkata', district: 'Howrah', state: 'West Bengal', ballType: 'Leather', description: 'District league finalists built around disciplined seam bowling.', isVerified: true },
    { name: 'Deccan Panthers', shortName: 'DPN', accentColor: '#1E3A8A', city: 'Pune', district: 'Pune', state: 'Maharashtra', ballType: 'Leather', description: 'Balanced corporate and club squad featuring top Pune openers.', isVerified: true },
    { name: 'Adyar Royals Tennis XI', shortName: 'ART', accentColor: '#0F766E', city: 'Chennai', district: 'Chennai', state: 'Tamil Nadu', ballType: 'Tennis', description: 'Weekend floodlight tennis-ball champions of South Chennai.', isVerified: true },
    { name: 'Sabarmati Challengers', shortName: 'SBC', accentColor: '#7C2D12', city: 'Ahmedabad', district: 'Ahmedabad', state: 'Gujarat', ballType: 'Tennis', description: 'Hard-hitting 10-over night tournament specialists from Gujarat.', isVerified: false },
  ];
  const insertedTeams = await db.insert(teams).values(teamDefs).returning();

  // Generate 11 authentic players per team
  const squadNames: string[][] = [
    ['Rohan Kulkarni', 'Siddharth Sawant', 'Pranav Joshi', 'Aditya Deshmukh', 'Omkar Patil', 'Nikhil Rao', 'Tanmay Shinde', 'Sagar Parab', 'Harsh Mehta', 'Vikas Gaikwad', 'Kunal Bane'],
    ['Karthik Gowda', 'Devansh Hegde', 'Nitin Shetty', 'Raghavendra Pai', 'Chetan Nair', 'Abhinav Reddy', 'Pavan Kumar', 'Varun Acharya', 'Sujith Bhat', 'Manoj Gowda', 'Tarun Rao'],
    ['Sayan Mukherjee', 'Arnab Chatterjee', 'Ritwik Sen', 'Subham Roy', 'Debjit Das', 'Sourav Ghosh', 'Anirban Pal', 'Koushik Banerjee', 'Pritam Saha', 'Tanmoy Bose', 'Indrajit Mitra'],
    ['Tejas Kulkarni', 'Shubham Bhosale', 'Mayur Pawar', 'Akshay Chavan', 'Sanket Jadhav', 'Rishabh Shah', 'Aniket More', 'Yash Gokhale', 'Kiran Mane', 'Swapnil Kale', 'Parth Naik'],
    ['Aravind Krishnan', 'Vigneshwaran S', 'Deepak Subramanian', 'Senthil Murugan', 'Pradeep Raj', 'Naveen Balaji', 'Karthikeyan R', 'Harish Venkat', 'Ashok Kumar', 'Gokul Nathan', 'Murali Vijayakumar'],
    ['Dhruv Patel', 'Meet Parmar', 'Kishan Solanki', 'Rajesh Gohil', 'Nirav Shah', 'Smit Desai', 'Parth Trivedi', 'Hardik Jadeja', 'Vatsal Joshi', 'Chirag Rathod', 'Yuvraj Chauhan'],
  ];

  const rolesList = [
    'Top-order batter', 'Opening batter', 'All-rounder', 'Middle-order batter', 'Wicket-keeper batter',
    'All-rounder', 'All-rounder', 'Spinner', 'Fast bowler', 'Fast bowler', 'Leg-spinner',
  ];

  const teamPlayers: Array<Array<{ id: string; fullName: string; shortName: string }>> = [];
  const allPlayerNames: Record<string, string> = {};

  for (let ti = 0; ti < insertedTeams.length; ti++) {
    const team = insertedTeams[ti];
    const names = squadNames[ti];
    const rows = await db
      .insert(players)
      .values(
        names.map((full, pi) => {
          const parts = full.split(' ');
          const shortName = `${parts[0][0]} ${parts[1] ?? parts[0]}`;
          return {
            fullName: full,
            shortName,
            city: team.city,
            district: team.district,
            state: team.state,
            battingStyle: pi % 3 === 1 ? 'Left-hand bat' : 'Right-hand bat',
            bowlingStyle: pi >= 7 ? (pi % 2 === 0 ? 'Right-arm fast' : 'Slow left-arm orthodox') : 'Right-arm medium',
            playingRole: rolesList[pi],
            preferredFormat: team.ballType === 'Tennis' ? 'TENNIS_8' : 'T20',
            jerseyNumber: [7, 18, 45, 10, 99, 12, 33, 24, 11, 56, 88][pi],
          };
        }),
      )
      .returning();

    teamPlayers.push(rows);
    for (let pi = 0; pi < rows.length; pi++) {
      allPlayerNames[rows[pi].id] = rows[pi].fullName;
      await db.insert(teamMembers).values({
        teamId: team.id,
        playerId: rows[pi].id,
        roleInTeam: pi === 0 ? 'CAPTAIN' : pi === 1 ? 'VICE_CAPTAIN' : pi === 4 ? 'WICKET_KEEPER' : 'PLAYER',
      });
    }
    await db
      .update(teams)
      .set({ captainPlayerId: rows[0].id, viceCaptainPlayerId: rows[1].id })
      .where(sql`${teams.id} = ${team.id}`);
  }

  // Career stats (seeded baseline realistic community totals)
  for (let ti = 0; ti < teamPlayers.length; ti++) {
    const squad = teamPlayers[ti];
    for (let pi = 0; pi < squad.length; pi++) {
      const p = squad[pi];
      const matchesPlayed = 18 + ((ti * 7 + pi * 3) % 24);
      const isBatter = pi < 6;
      const runs = isBatter ? 480 + ((ti * 130 + pi * 97) % 690) : 95 + ((ti * 45 + pi * 31) % 180);
      const balls = Math.round(runs * (0.72 + ((pi * 5) % 18) / 100));
      const wkts = pi >= 5 ? 18 + ((ti * 9 + pi * 7) % 29) : (ti + pi) % 5;
      await db.insert(playerStatistics).values({
        playerId: p.id,
        format: 'ALL',
        matches: matchesPlayed,
        inningsBatted: matchesPlayed - (pi >= 8 ? 6 : 1),
        runs,
        ballsFaced: balls,
        notOuts: 2 + (pi % 5),
        highestScore: isBatter ? 64 + ((ti * 17 + pi * 13) % 54) : 22 + ((ti * 7 + pi * 5) % 28),
        fours: Math.round(runs * 0.1),
        sixes: Math.round(runs * 0.04),
        fifties: isBatter ? 3 + ((ti + pi) % 6) : 0,
        hundreds: isBatter && pi <= 1 ? (ti % 2) : 0,
        inningsBowled: wkts > 0 ? matchesPlayed - 2 : 3,
        ballsBowled: wkts > 0 ? matchesPlayed * 18 : 24,
        runsConceded: wkts > 0 ? Math.round((matchesPlayed * 18 * (6.8 + (pi % 4) * 0.45)) / 6) : 34,
        wickets: wkts,
        bestBowlingWickets: wkts >= 25 ? 4 : wkts >= 15 ? 3 : 1,
        bestBowlingRuns: 19 + ((ti + pi) % 16),
        fiveWicketHauls: wkts >= 40 ? 1 : 0,
        catches: 5 + ((ti * 3 + pi * 2) % 14),
        runOuts: pi % 4,
        stumpings: pi === 4 ? 7 + ti : 0,
      });
    }
  }

  // Team statistics baseline
  await db.insert(teamStatistics).values([
    { teamId: insertedTeams[0].id, matchesPlayed: 28, wins: 20, losses: 7, ties: 1, highestTotal: 214 },
    { teamId: insertedTeams[1].id, matchesPlayed: 25, wins: 17, losses: 8, ties: 0, highestTotal: 208 },
    { teamId: insertedTeams[2].id, matchesPlayed: 22, wins: 14, losses: 7, ties: 1, highestTotal: 196 },
    { teamId: insertedTeams[3].id, matchesPlayed: 24, wins: 15, losses: 9, ties: 0, highestTotal: 192 },
    { teamId: insertedTeams[4].id, matchesPlayed: 30, wins: 22, losses: 8, ties: 0, highestTotal: 124 },
    { teamId: insertedTeams[5].id, matchesPlayed: 19, wins: 11, losses: 8, ties: 0, highestTotal: 118 },
  ]);

  // Tournaments
  const now = new Date();
  const [t1, t2] = await db
    .insert(tournaments)
    .values([
      {
        name: 'All India Club Premier T20 Cup',
        shortName: 'AICPT20',
        groundId: insertedGrounds[0].id,
        city: 'Mumbai',
        district: 'Mumbai City',
        state: 'Maharashtra',
        format: 'T20',
        ballType: 'Leather',
        stageType: 'LEAGUE_KNOCKOUT',
        oversPerInnings: 20,
        status: 'ONGOING',
        startDate: new Date(now.getTime() - 4 * 86400000),
        endDate: new Date(now.getTime() + 10 * 86400000),
        bannerUrl: '/src/assets/images/tournament_cup_trophy_1798060871039.jpg',
        rulesSummary: '20 overs per side, white leather ball, 4 overs max per bowler, powerplay overs 1-6, free hit on all no-balls, Super Over for ties.',
        maxTeams: 4,
        isVerified: true,
      },
      {
        name: 'Coastal Night Tennis Trophy',
        shortName: 'CNTT',
        groundId: insertedGrounds[4].id,
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        format: 'TENNIS_8',
        ballType: 'Tennis',
        stageType: 'KNOCKOUT',
        oversPerInnings: 8,
        status: 'ONGOING',
        startDate: new Date(now.getTime() - 2 * 86400000),
        endDate: new Date(now.getTime() + 5 * 86400000),
        bannerUrl: '/src/assets/images/hero_stadium_dusk_1798060869276.jpg',
        rulesSummary: '8 overs per innings, hard tennis ball under lights, 2 overs max per bowler, 2-over powerplay.',
        maxTeams: 4,
        isVerified: true,
      },
    ])
    .returning();

  const [grpA] = await db.insert(tournamentGroups).values({ tournamentId: t1.id, name: 'League Table' }).returning();
  for (let i = 0; i < 4; i++) {
    await db.insert(tournamentTeams).values({
      tournamentId: t1.id,
      teamId: insertedTeams[i].id,
      groupId: grpA.id,
      status: 'APPROVED',
    });
  }

  // Standings for T1
  const standingSeeds = [
    { teamId: insertedTeams[0].id, played: 2, won: 2, lost: 0, pts: 4, rs: 368, bf: 230, rc: 312, bb: 240 },
    { teamId: insertedTeams[1].id, played: 2, won: 1, lost: 1, pts: 2, rs: 342, bf: 240, rc: 326, bb: 236 },
    { teamId: insertedTeams[3].id, played: 2, won: 1, lost: 1, pts: 2, rs: 318, bf: 240, rc: 334, bb: 240 },
    { teamId: insertedTeams[2].id, played: 2, won: 0, lost: 2, pts: 0, rs: 298, bf: 240, rc: 354, bb: 234 },
  ];
  for (const s of standingSeeds) {
    const nrr = calculateNetRunRate({
      runsScored: s.rs,
      ballsFaced: s.bf,
      runsConceded: s.rc,
      ballsBowled: s.bb,
    });
    await db.insert(tournamentStandings).values({
      tournamentId: t1.id,
      groupId: grpA.id,
      teamId: s.teamId,
      played: s.played,
      won: s.won,
      lost: s.lost,
      tied: 0,
      noResult: 0,
      points: s.pts,
      runsScored: s.rs,
      ballsFaced: s.bf,
      runsConceded: s.rc,
      ballsBowled: s.bb,
      netRunRate: nrr.toFixed(3),
    });
  }

  // Helper to register Playing XI
  async function attachXI(matchId: string, teamIdxA: number, teamIdxB: number) {
    const xiValues = [];
    for (let i = 0; i < 11; i++) {
      xiValues.push({
        matchId,
        teamId: insertedTeams[teamIdxA].id,
        playerId: teamPlayers[teamIdxA][i].id,
        battingOrder: i + 1,
        isCaptain: i === 0,
        isWicketKeeper: i === 4,
      });
      xiValues.push({
        matchId,
        teamId: insertedTeams[teamIdxB].id,
        playerId: teamPlayers[teamIdxB][i].id,
        battingOrder: i + 1,
        isCaptain: i === 0,
        isWicketKeeper: i === 4,
      });
    }
    await db.insert(playingXI).values(xiValues);
  }

  // MATCH 1: LIVE T20 (Dadar Strikers vs Bengaluru Blasters) — realistic mid-2nd innings chase!
  const t20Rules = resolveRuleset('T20', 20);
  const [liveMatch] = await db
    .insert(matches)
    .values({
      title: 'Dadar Strikers CC vs Bengaluru Blasters XI',
      tournamentId: t1.id,
      stage: 'SEMI_FINAL',
      groundId: insertedGrounds[0].id,
      teamAId: insertedTeams[0].id,
      teamBId: insertedTeams[1].id,
      format: 'T20',
      ballType: 'Leather',
      oversLimit: 20,
      ruleset: t20Rules as unknown as Record<string, unknown>,
      status: 'LIVE',
      tossWinnerId: insertedTeams[0].id,
      tossDecision: 'BAT',
      currentInningsNumber: 2,
      stateVersion: 48,
      isVerified: true,
      scheduledAt: new Date(now.getTime() - 2 * 3600 * 1000),
      startedAt: new Date(now.getTime() - 2 * 3600 * 1000),
    })
    .returning();

  await attachXI(liveMatch.id, 0, 1);

  const [m1Inn1] = await db
    .insert(matchInnings)
    .values({
      matchId: liveMatch.id,
      inningsNumber: 1,
      battingTeamId: insertedTeams[0].id,
      bowlingTeamId: insertedTeams[1].id,
      status: 'COMPLETED',
    })
    .returning();

  const dsc = teamPlayers[0];
  const bbx = teamPlayers[1];
  // 5 sample high-energy overs condensed into a vivid 30-ball realistic 1st innings for demo
  // Actually let's record 3 complete overs + realistic totals? Better: use real 24 balls with actual runs so replay totals are 100% EXACT and consistent!
  const m1Inn1Balls: DeliveryInput[] = [
    // Over 1 (bbx[8])
    { idempotencyKey: 's-m1-i1-1', strikerId: dsc[0].id, nonStrikerId: dsc[1].id, bowlerId: bbx[8].id, batterRuns: 4, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-2', strikerId: dsc[0].id, nonStrikerId: dsc[1].id, bowlerId: bbx[8].id, batterRuns: 0, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-3', strikerId: dsc[0].id, nonStrikerId: dsc[1].id, bowlerId: bbx[8].id, batterRuns: 1, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-4', strikerId: dsc[1].id, nonStrikerId: dsc[0].id, bowlerId: bbx[8].id, batterRuns: 6, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-5', strikerId: dsc[1].id, nonStrikerId: dsc[0].id, bowlerId: bbx[8].id, batterRuns: 0, extraRuns: 0, extraType: 'WIDE' },
    { idempotencyKey: 's-m1-i1-6', strikerId: dsc[1].id, nonStrikerId: dsc[0].id, bowlerId: bbx[8].id, batterRuns: 2, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-7', strikerId: dsc[1].id, nonStrikerId: dsc[0].id, bowlerId: bbx[8].id, batterRuns: 1, extraType: 'NONE' },
    // Over 2 (bbx[9])
    { idempotencyKey: 's-m1-i1-8', strikerId: dsc[1].id, nonStrikerId: dsc[0].id, bowlerId: bbx[9].id, batterRuns: 4, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-9', strikerId: dsc[1].id, nonStrikerId: dsc[0].id, bowlerId: bbx[9].id, batterRuns: 0, extraType: 'NONE', wicket: { dismissalType: 'CAUGHT', dismissedPlayerId: dsc[1].id, fielderId: bbx[2].id, newBatterId: dsc[2].id } },
    { idempotencyKey: 's-m1-i1-10', strikerId: dsc[2].id, nonStrikerId: dsc[0].id, bowlerId: bbx[9].id, batterRuns: 1, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-11', strikerId: dsc[0].id, nonStrikerId: dsc[2].id, bowlerId: bbx[9].id, batterRuns: 6, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-12', strikerId: dsc[0].id, nonStrikerId: dsc[2].id, bowlerId: bbx[9].id, batterRuns: 4, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-13', strikerId: dsc[0].id, nonStrikerId: dsc[2].id, bowlerId: bbx[9].id, batterRuns: 2, extraType: 'NONE' },
    // Over 3 (bbx[10])
    { idempotencyKey: 's-m1-i1-14', strikerId: dsc[2].id, nonStrikerId: dsc[0].id, bowlerId: bbx[10].id, batterRuns: 2, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-15', strikerId: dsc[2].id, nonStrikerId: dsc[0].id, bowlerId: bbx[10].id, batterRuns: 4, extraType: 'NO_BALL' },
    { idempotencyKey: 's-m1-i1-16', strikerId: dsc[2].id, nonStrikerId: dsc[0].id, bowlerId: bbx[10].id, batterRuns: 6, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-17', strikerId: dsc[2].id, nonStrikerId: dsc[0].id, bowlerId: bbx[10].id, batterRuns: 0, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-18', strikerId: dsc[2].id, nonStrikerId: dsc[0].id, bowlerId: bbx[10].id, batterRuns: 1, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-19', strikerId: dsc[0].id, nonStrikerId: dsc[2].id, bowlerId: bbx[10].id, batterRuns: 4, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i1-20', strikerId: dsc[0].id, nonStrikerId: dsc[2].id, bowlerId: bbx[10].id, batterRuns: 0, extraType: 'NONE', wicket: { dismissalType: 'BOWLED', dismissedPlayerId: dsc[0].id, newBatterId: dsc[3].id } },
  ];

  const m1Inn1State = await seedInningsDeliveries({
    matchId: liveMatch.id,
    inningsId: m1Inn1.id,
    inningsNumber: 1,
    battingTeamId: insertedTeams[0].id,
    bowlingTeamId: insertedTeams[1].id,
    initialStrikerId: dsc[0].id,
    initialNonStrikerId: dsc[1].id,
    initialBowlerId: bbx[8].id,
    targetRuns: null,
    ruleset: t20Rules,
    inputs: m1Inn1Balls,
    playerNames: allPlayerNames,
    markCompleted: true,
  });

  const [m1Inn2] = await db
    .insert(matchInnings)
    .values({
      matchId: liveMatch.id,
      inningsNumber: 2,
      battingTeamId: insertedTeams[1].id,
      bowlingTeamId: insertedTeams[0].id,
      targetRuns: m1Inn1State.totalRuns + 1,
      status: 'IN_PROGRESS',
    })
    .returning();

  const m1Inn2Balls: DeliveryInput[] = [
    // Over 1 (dsc[8])
    { idempotencyKey: 's-m1-i2-1', strikerId: bbx[0].id, nonStrikerId: bbx[1].id, bowlerId: dsc[8].id, batterRuns: 4, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i2-2', strikerId: bbx[0].id, nonStrikerId: bbx[1].id, bowlerId: dsc[8].id, batterRuns: 1, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i2-3', strikerId: bbx[1].id, nonStrikerId: bbx[0].id, bowlerId: dsc[8].id, batterRuns: 0, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i2-4', strikerId: bbx[1].id, nonStrikerId: bbx[0].id, bowlerId: dsc[8].id, batterRuns: 6, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i2-5', strikerId: bbx[1].id, nonStrikerId: bbx[0].id, bowlerId: dsc[8].id, batterRuns: 2, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i2-6', strikerId: bbx[1].id, nonStrikerId: bbx[0].id, bowlerId: dsc[8].id, batterRuns: 0, extraType: 'NONE', wicket: { dismissalType: 'LBW', dismissedPlayerId: bbx[1].id, newBatterId: bbx[2].id } },
    // Over 2 in progress (dsc[9])
    { idempotencyKey: 's-m1-i2-7', strikerId: bbx[0].id, nonStrikerId: bbx[2].id, bowlerId: dsc[9].id, batterRuns: 1, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i2-8', strikerId: bbx[2].id, nonStrikerId: bbx[0].id, bowlerId: dsc[9].id, batterRuns: 4, extraType: 'NONE' },
    { idempotencyKey: 's-m1-i2-9', strikerId: bbx[2].id, nonStrikerId: bbx[0].id, bowlerId: dsc[9].id, batterRuns: 0, extraRuns: 1, extraType: 'LEG_BYE' },
  ];

  await seedInningsDeliveries({
    matchId: liveMatch.id,
    inningsId: m1Inn2.id,
    inningsNumber: 2,
    battingTeamId: insertedTeams[1].id,
    bowlingTeamId: insertedTeams[0].id,
    initialStrikerId: bbx[0].id,
    initialNonStrikerId: bbx[1].id,
    initialBowlerId: dsc[8].id,
    targetRuns: m1Inn1State.totalRuns + 1,
    ruleset: t20Rules,
    inputs: m1Inn2Balls,
    playerNames: allPlayerNames,
  });

  await db.insert(matchEvents).values({
    matchId: liveMatch.id,
    sequenceNumber: 1,
    eventType: 'MATCH_STARTED',
    payload: { note: 'Toss won by Dadar Strikers CC, elected to bat first.' },
  });

  // MATCH 2: LIVE Tennis 8-Over (Adyar Royals vs Sabarmati Challengers)
  const tenRules = resolveRuleset('TENNIS_8', 8);
  const [liveTennis] = await db
    .insert(matches)
    .values({
      title: 'Adyar Royals Tennis XI vs Sabarmati Challengers',
      tournamentId: t2.id,
      stage: 'QUARTER_FINAL',
      groundId: insertedGrounds[4].id,
      teamAId: insertedTeams[4].id,
      teamBId: insertedTeams[5].id,
      format: 'TENNIS_8',
      ballType: 'Tennis',
      oversLimit: 8,
      ruleset: tenRules as unknown as Record<string, unknown>,
      status: 'LIVE',
      tossWinnerId: insertedTeams[4].id,
      tossDecision: 'BAT',
      currentInningsNumber: 1,
      stateVersion: 11,
      isVerified: true,
      scheduledAt: new Date(now.getTime() - 45 * 60 * 1000),
      startedAt: new Date(now.getTime() - 45 * 60 * 1000),
    })
    .returning();

  await attachXI(liveTennis.id, 4, 5);
  const [m2Inn1] = await db
    .insert(matchInnings)
    .values({
      matchId: liveTennis.id,
      inningsNumber: 1,
      battingTeamId: insertedTeams[4].id,
      bowlingTeamId: insertedTeams[5].id,
      status: 'IN_PROGRESS',
    })
    .returning();

  const art = teamPlayers[4];
  const sbc = teamPlayers[5];
  await seedInningsDeliveries({
    matchId: liveTennis.id,
    inningsId: m2Inn1.id,
    inningsNumber: 1,
    battingTeamId: insertedTeams[4].id,
    bowlingTeamId: insertedTeams[5].id,
    initialStrikerId: art[0].id,
    initialNonStrikerId: art[1].id,
    initialBowlerId: sbc[8].id,
    targetRuns: null,
    ruleset: tenRules,
    inputs: [
      { idempotencyKey: 's-m2-1', strikerId: art[0].id, nonStrikerId: art[1].id, bowlerId: sbc[8].id, batterRuns: 6, extraType: 'NONE' },
      { idempotencyKey: 's-m2-2', strikerId: art[0].id, nonStrikerId: art[1].id, bowlerId: sbc[8].id, batterRuns: 4, extraType: 'NONE' },
      { idempotencyKey: 's-m2-3', strikerId: art[0].id, nonStrikerId: art[1].id, bowlerId: sbc[8].id, batterRuns: 0, extraRuns: 0, extraType: 'WIDE' },
      { idempotencyKey: 's-m2-4', strikerId: art[0].id, nonStrikerId: art[1].id, bowlerId: sbc[8].id, batterRuns: 1, extraType: 'NONE' },
      { idempotencyKey: 's-m2-5', strikerId: art[1].id, nonStrikerId: art[0].id, bowlerId: sbc[8].id, batterRuns: 6, extraType: 'NONE' },
      { idempotencyKey: 's-m2-6', strikerId: art[1].id, nonStrikerId: art[0].id, bowlerId: sbc[8].id, batterRuns: 0, extraType: 'NONE', wicket: { dismissalType: 'BOWLED', dismissedPlayerId: art[1].id, newBatterId: art[2].id } },
      { idempotencyKey: 's-m2-7', strikerId: art[2].id, nonStrikerId: art[0].id, bowlerId: sbc[8].id, batterRuns: 2, extraType: 'NONE' },
    ],
    playerNames: allPlayerNames,
  });

  // MATCH 3: COMPLETED T20 (Howrah Hurricanes vs Deccan Panthers)
  const [doneMatch] = await db
    .insert(matches)
    .values({
      title: 'Howrah Hurricanes vs Deccan Panthers',
      tournamentId: t1.id,
      stage: 'LEAGUE',
      groundId: insertedGrounds[3].id,
      teamAId: insertedTeams[2].id,
      teamBId: insertedTeams[3].id,
      format: 'T10',
      ballType: 'Leather',
      oversLimit: 10,
      ruleset: resolveRuleset('T10', 10) as unknown as Record<string, unknown>,
      status: 'COMPLETED',
      tossWinnerId: insertedTeams[2].id,
      tossDecision: 'BAT',
      winnerTeamId: insertedTeams[3].id,
      resultSummary: 'Deccan Panthers won by 9 wickets',
      currentInningsNumber: 2,
      stateVersion: 24,
      isVerified: true,
      scheduledAt: new Date(now.getTime() - 28 * 3600 * 1000),
      startedAt: new Date(now.getTime() - 28 * 3600 * 1000),
      completedAt: new Date(now.getTime() - 25 * 3600 * 1000),
    })
    .returning();

  await attachXI(doneMatch.id, 2, 3);
  const t10Rules = resolveRuleset('T10', 10);
  const [m3Inn1] = await db
    .insert(matchInnings)
    .values({
      matchId: doneMatch.id,
      inningsNumber: 1,
      battingTeamId: insertedTeams[2].id,
      bowlingTeamId: insertedTeams[3].id,
      status: 'COMPLETED',
    })
    .returning();

  const hhu = teamPlayers[2];
  const dpn = teamPlayers[3];
  const m3Inn1State = await seedInningsDeliveries({
    matchId: doneMatch.id,
    inningsId: m3Inn1.id,
    inningsNumber: 1,
    battingTeamId: insertedTeams[2].id,
    bowlingTeamId: insertedTeams[3].id,
    initialStrikerId: hhu[0].id,
    initialNonStrikerId: hhu[1].id,
    initialBowlerId: dpn[8].id,
    targetRuns: null,
    ruleset: t10Rules,
    inputs: [
      { idempotencyKey: 's-m3-i1-1', strikerId: hhu[0].id, nonStrikerId: hhu[1].id, bowlerId: dpn[8].id, batterRuns: 2, extraType: 'NONE' },
      { idempotencyKey: 's-m3-i1-2', strikerId: hhu[0].id, nonStrikerId: hhu[1].id, bowlerId: dpn[8].id, batterRuns: 4, extraType: 'NONE' },
      { idempotencyKey: 's-m3-i1-3', strikerId: hhu[0].id, nonStrikerId: hhu[1].id, bowlerId: dpn[8].id, batterRuns: 0, extraType: 'NONE', wicket: { dismissalType: 'CAUGHT', dismissedPlayerId: hhu[0].id, fielderId: dpn[1].id, newBatterId: hhu[2].id } },
      { idempotencyKey: 's-m3-i1-4', strikerId: hhu[2].id, nonStrikerId: hhu[1].id, bowlerId: dpn[8].id, batterRuns: 1, extraType: 'NONE' },
      { idempotencyKey: 's-m3-i1-5', strikerId: hhu[1].id, nonStrikerId: hhu[2].id, bowlerId: dpn[8].id, batterRuns: 6, extraType: 'NONE' },
      { idempotencyKey: 's-m3-i1-6', strikerId: hhu[1].id, nonStrikerId: hhu[2].id, bowlerId: dpn[8].id, batterRuns: 4, extraType: 'NONE' },
    ],
    playerNames: allPlayerNames,
    markCompleted: true,
  });

  const [m3Inn2] = await db
    .insert(matchInnings)
    .values({
      matchId: doneMatch.id,
      inningsNumber: 2,
      battingTeamId: insertedTeams[3].id,
      bowlingTeamId: insertedTeams[2].id,
      targetRuns: m3Inn1State.totalRuns + 1,
      status: 'COMPLETED',
    })
    .returning();

  await seedInningsDeliveries({
    matchId: doneMatch.id,
    inningsId: m3Inn2.id,
    inningsNumber: 2,
    battingTeamId: insertedTeams[3].id,
    bowlingTeamId: insertedTeams[2].id,
    initialStrikerId: dpn[0].id,
    initialNonStrikerId: dpn[1].id,
    initialBowlerId: hhu[8].id,
    targetRuns: m3Inn1State.totalRuns + 1,
    ruleset: t10Rules,
    inputs: [
      { idempotencyKey: 's-m3-i2-1', strikerId: dpn[0].id, nonStrikerId: dpn[1].id, bowlerId: hhu[8].id, batterRuns: 6, extraType: 'NONE' },
      { idempotencyKey: 's-m3-i2-2', strikerId: dpn[0].id, nonStrikerId: dpn[1].id, bowlerId: hhu[8].id, batterRuns: 4, extraType: 'NONE' },
      { idempotencyKey: 's-m3-i2-3', strikerId: dpn[0].id, nonStrikerId: dpn[1].id, bowlerId: hhu[8].id, batterRuns: 0, extraType: 'NONE', wicket: { dismissalType: 'BOWLED', dismissedPlayerId: dpn[0].id, newBatterId: dpn[2].id } },
      { idempotencyKey: 's-m3-i2-4', strikerId: dpn[2].id, nonStrikerId: dpn[1].id, bowlerId: hhu[8].id, batterRuns: 4, extraType: 'NONE' },
      { idempotencyKey: 's-m3-i2-5', strikerId: dpn[2].id, nonStrikerId: dpn[1].id, bowlerId: hhu[8].id, batterRuns: 4, extraType: 'NONE' },
    ],
    playerNames: allPlayerNames,
    markCompleted: true,
  });

  // MATCH 4: UPCOMING T20 Final preview
  const [upMatch] = await db
    .insert(matches)
    .values({
      title: 'Dadar Strikers CC vs Deccan Panthers',
      tournamentId: t1.id,
      stage: 'FINAL',
      groundId: insertedGrounds[1].id,
      teamAId: insertedTeams[0].id,
      teamBId: insertedTeams[3].id,
      format: 'T20',
      ballType: 'Leather',
      oversLimit: 20,
      ruleset: t20Rules as unknown as Record<string, unknown>,
      status: 'UPCOMING',
      isVerified: true,
      scheduledAt: new Date(now.getTime() + 18 * 3600 * 1000),
    })
    .returning();
  await attachXI(upMatch.id, 0, 3);

  console.log('PLAY11 seed completed cleanly.');
}

// Run when invoked directly via tsx
if (process.argv[1]?.includes('seed')) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed error:', err);
      process.exit(1);
    });
}
