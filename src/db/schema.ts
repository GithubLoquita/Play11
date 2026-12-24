import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  numeric,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

// 1. Auth & Users
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  phone: text('phone').unique(),
  phoneVerified: boolean('phone_verified').default(false).notNull(),
  displayName: text('display_name').notNull().default('Cricket Player'),
  avatarUrl: text('avatar_url'),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const userProfiles = pgTable('user_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  fullName: text('full_name').notNull(),
  username: text('username').notNull().unique(),
  bio: text('bio'),
  city: text('city').notNull().default('Mumbai'),
  district: text('district').notNull().default('Mumbai Suburban'),
  state: text('state').notNull().default('Maharashtra'),
  country: text('country').notNull().default('India'),
  preferredFormat: text('preferred_format').notNull().default('T20'),
  battingStyle: text('batting_style').notNull().default('Right-hand bat'),
  bowlingStyle: text('bowling_style').notNull().default('Right-arm medium'),
  playingRole: text('playing_role').notNull().default('All-rounder'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(), // USER, SCORER, ORGANIZER, UMPIRE, ADMIN, SUPER_ADMIN
  description: text('description'),
});

export const userRoles = pgTable(
  'user_roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    roleId: uuid('role_id')
      .references(() => roles.id, { onDelete: 'cascade' })
      .notNull(),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('user_roles_unique_idx').on(t.userId, t.roleId)],
);

export const sessions = pgTable('sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  deviceInfo: text('device_info'),
  ipAddress: text('ip_address'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const otpRequests = pgTable(
  'otp_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    phone: text('phone').notNull(),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').default(0).notNull(),
    verified: boolean('verified').default(false).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('otp_phone_idx').on(t.phone)],
);

// 2. Grounds
export const grounds = pgTable(
  'grounds',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    city: text('city').notNull(),
    district: text('district').notNull(),
    state: text('state').notNull(),
    address: text('address'),
    pitchType: text('pitch_type').notNull().default('Turf'), // Turf, Matting, Cement, Tennis-Clay
    boundarySize: text('boundary_size').notNull().default('65m'),
    floodlights: boolean('floodlights').default(false).notNull(),
    capacity: integer('capacity').default(500),
    imageUrl: text('image_url'),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('grounds_location_idx').on(t.state, t.city)],
);

// 3. Teams & Players
export const teams = pgTable(
  'teams',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    shortName: text('short_name').notNull(),
    logoUrl: text('logo_url'),
    accentColor: text('accent_color').notNull().default('#0B192C'),
    city: text('city').notNull(),
    district: text('district').notNull(),
    state: text('state').notNull(),
    ballType: text('ball_type').notNull().default('Leather'), // Leather, Tennis
    description: text('description'),
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'set null' }),
    captainPlayerId: uuid('captain_player_id'),
    viceCaptainPlayerId: uuid('vice_captain_player_id'),
    isVerified: boolean('is_verified').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('teams_location_idx').on(t.state, t.city)],
);

export const players = pgTable(
  'players',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    fullName: text('full_name').notNull(),
    shortName: text('short_name').notNull(),
    city: text('city').notNull(),
    district: text('district').notNull(),
    state: text('state').notNull(),
    battingStyle: text('batting_style').notNull().default('Right-hand bat'),
    bowlingStyle: text('bowling_style').notNull().default('Right-arm medium'),
    playingRole: text('playing_role').notNull().default('All-rounder'),
    preferredFormat: text('preferred_format').notNull().default('T20'),
    jerseyNumber: integer('jersey_number'),
    avatarUrl: text('avatar_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('players_location_idx').on(t.state, t.city)],
);

export const teamMembers = pgTable(
  'team_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    teamId: uuid('team_id')
      .references(() => teams.id, { onDelete: 'cascade' })
      .notNull(),
    playerId: uuid('player_id')
      .references(() => players.id, { onDelete: 'cascade' })
      .notNull(),
    roleInTeam: text('role_in_team').notNull().default('PLAYER'), // CAPTAIN, VICE_CAPTAIN, WICKET_KEEPER, PLAYER
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('team_members_unique_idx').on(t.teamId, t.playerId)],
);

// 4. Tournaments
export const tournaments = pgTable(
  'tournaments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    shortName: text('short_name').notNull(),
    organizerId: uuid('organizer_id').references(() => users.id, { onDelete: 'set null' }),
    groundId: uuid('ground_id').references(() => grounds.id, { onDelete: 'set null' }),
    city: text('city').notNull(),
    district: text('district').notNull(),
    state: text('state').notNull(),
    format: text('format').notNull().default('T20'), // T20, T10, ODI, TENNIS_8, CUSTOM
    ballType: text('ball_type').notNull().default('Leather'), // Leather, Tennis
    stageType: text('stage_type').notNull().default('LEAGUE_KNOCKOUT'), // LEAGUE, KNOCKOUT, GROUP_KNOCKOUT, LEAGUE_KNOCKOUT
    oversPerInnings: integer('overs_per_innings').notNull().default(20),
    ruleset: jsonb('ruleset').$type<Record<string, unknown>>().default({}).notNull(),
    status: text('status').notNull().default('UPCOMING'), // UPCOMING, ONGOING, COMPLETED, CANCELLED
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    endDate: timestamp('end_date', { withTimezone: true }),
    bannerUrl: text('banner_url'),
    rulesSummary: text('rules_summary'),
    maxTeams: integer('max_teams').default(8).notNull(),
    isVerified: boolean('is_verified').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('tournaments_status_idx').on(t.status, t.state)],
);

export const tournamentGroups = pgTable('tournament_groups', {
  id: uuid('id').defaultRandom().primaryKey(),
  tournamentId: uuid('tournament_id')
    .references(() => tournaments.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(), // Group A, Group B, League
});

export const tournamentTeams = pgTable(
  'tournament_teams',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tournamentId: uuid('tournament_id')
      .references(() => tournaments.id, { onDelete: 'cascade' })
      .notNull(),
    teamId: uuid('team_id')
      .references(() => teams.id, { onDelete: 'cascade' })
      .notNull(),
    groupId: uuid('group_id').references(() => tournamentGroups.id, { onDelete: 'set null' }),
    status: text('status').notNull().default('APPROVED'), // PENDING, APPROVED, REJECTED
    registeredAt: timestamp('registered_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('tournament_teams_unique_idx').on(t.tournamentId, t.teamId)],
);

export const tournamentStandings = pgTable(
  'tournament_standings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tournamentId: uuid('tournament_id')
      .references(() => tournaments.id, { onDelete: 'cascade' })
      .notNull(),
    groupId: uuid('group_id').references(() => tournamentGroups.id, { onDelete: 'set null' }),
    teamId: uuid('team_id')
      .references(() => teams.id, { onDelete: 'cascade' })
      .notNull(),
    played: integer('played').default(0).notNull(),
    won: integer('won').default(0).notNull(),
    lost: integer('lost').default(0).notNull(),
    tied: integer('tied').default(0).notNull(),
    noResult: integer('no_result').default(0).notNull(),
    points: integer('points').default(0).notNull(),
    runsScored: integer('runs_scored').default(0).notNull(),
    ballsFaced: integer('balls_faced').default(0).notNull(),
    runsConceded: integer('runs_conceded').default(0).notNull(),
    ballsBowled: integer('balls_bowled').default(0).notNull(),
    netRunRate: numeric('net_run_rate', { precision: 8, scale: 3 }).default('0.000').notNull(),
  },
  (t) => [uniqueIndex('tournament_standings_unique_idx').on(t.tournamentId, t.teamId)],
);

// 5. Matches & Scoring
export const matches = pgTable(
  'matches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: text('title').notNull(),
    tournamentId: uuid('tournament_id').references(() => tournaments.id, { onDelete: 'set null' }),
    stage: text('stage').notNull().default('LEAGUE'), // LEAGUE, QUARTER_FINAL, SEMI_FINAL, FINAL, FRIENDLY
    groundId: uuid('ground_id').references(() => grounds.id, { onDelete: 'set null' }),
    teamAId: uuid('team_a_id')
      .references(() => teams.id, { onDelete: 'restrict' })
      .notNull(),
    teamBId: uuid('team_b_id')
      .references(() => teams.id, { onDelete: 'restrict' })
      .notNull(),
    format: text('format').notNull().default('T20'), // T20, T10, ODI, TEST, TENNIS_8, TENNIS_10, SUPER_OVER, CUSTOM
    ballType: text('ball_type').notNull().default('Leather'),
    oversLimit: integer('overs_limit').notNull().default(20),
    ruleset: jsonb('ruleset').$type<Record<string, unknown>>().default({}).notNull(),
    status: text('status').notNull().default('UPCOMING'), // UPCOMING, LIVE, COMPLETED, ABANDONED
    tossWinnerId: uuid('toss_winner_id').references(() => teams.id, { onDelete: 'set null' }),
    tossDecision: text('toss_decision'), // BAT, BOWL
    winnerTeamId: uuid('winner_team_id').references(() => teams.id, { onDelete: 'set null' }),
    resultSummary: text('result_summary'),
    currentInningsNumber: integer('current_innings_number').default(1).notNull(),
    stateVersion: integer('state_version').default(1).notNull(),
    isVerified: boolean('is_verified').default(false).notNull(),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    scorerUserId: uuid('scorer_user_id').references(() => users.id, { onDelete: 'set null' }),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('matches_status_idx').on(t.status, t.scheduledAt),
    index('matches_tournament_idx').on(t.tournamentId),
  ],
);

export const matchOfficials = pgTable('match_officials', {
  id: uuid('id').defaultRandom().primaryKey(),
  matchId: uuid('match_id')
    .references(() => matches.id, { onDelete: 'cascade' })
    .notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  role: text('role').notNull(), // SCORER, UMPIRE_1, UMPIRE_2, MATCH_REFEREE
});

export const playingXI = pgTable(
  'playing_xi',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id')
      .references(() => matches.id, { onDelete: 'cascade' })
      .notNull(),
    teamId: uuid('team_id')
      .references(() => teams.id, { onDelete: 'cascade' })
      .notNull(),
    playerId: uuid('player_id')
      .references(() => players.id, { onDelete: 'cascade' })
      .notNull(),
    battingOrder: integer('batting_order').notNull().default(1),
    isCaptain: boolean('is_captain').default(false).notNull(),
    isWicketKeeper: boolean('is_wicket_keeper').default(false).notNull(),
    isSubstitute: boolean('is_substitute').default(false).notNull(),
  },
  (t) => [uniqueIndex('playing_xi_unique_idx').on(t.matchId, t.teamId, t.playerId)],
);

export const matchInnings = pgTable(
  'match_innings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id')
      .references(() => matches.id, { onDelete: 'cascade' })
      .notNull(),
    inningsNumber: integer('innings_number').notNull(),
    battingTeamId: uuid('batting_team_id')
      .references(() => teams.id, { onDelete: 'restrict' })
      .notNull(),
    bowlingTeamId: uuid('bowling_team_id')
      .references(() => teams.id, { onDelete: 'restrict' })
      .notNull(),
    totalRuns: integer('total_runs').default(0).notNull(),
    wickets: integer('wickets').default(0).notNull(),
    legalBalls: integer('legal_balls').default(0).notNull(),
    extrasTotal: integer('extras_total').default(0).notNull(),
    extrasWides: integer('extras_wides').default(0).notNull(),
    extrasNoBalls: integer('extras_no_balls').default(0).notNull(),
    extrasByes: integer('extras_byes').default(0).notNull(),
    extrasLegByes: integer('extras_leg_byes').default(0).notNull(),
    extrasPenalty: integer('extras_penalty').default(0).notNull(),
    targetRuns: integer('target_runs'),
    strikerId: uuid('striker_id').references(() => players.id, { onDelete: 'set null' }),
    nonStrikerId: uuid('non_striker_id').references(() => players.id, { onDelete: 'set null' }),
    currentBowlerId: uuid('current_bowler_id').references(() => players.id, { onDelete: 'set null' }),
    isSuperOver: boolean('is_super_over').default(false).notNull(),
    status: text('status').notNull().default('IN_PROGRESS'), // NOT_STARTED, IN_PROGRESS, COMPLETED
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('match_innings_unique_idx').on(t.matchId, t.inningsNumber)],
);

export const deliveries = pgTable(
  'deliveries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id')
      .references(() => matches.id, { onDelete: 'cascade' })
      .notNull(),
    inningsId: uuid('innings_id')
      .references(() => matchInnings.id, { onDelete: 'cascade' })
      .notNull(),
    sequenceNumber: integer('sequence_number').notNull(),
    overNumber: integer('over_number').notNull(), // 0-indexed completed overs before ball
    ballInOver: integer('ball_in_over').notNull(), // legal ball count within over (1..6)
    idempotencyKey: text('idempotency_key').notNull().unique(),
    strikerId: uuid('striker_id')
      .references(() => players.id, { onDelete: 'restrict' })
      .notNull(),
    nonStrikerId: uuid('non_striker_id')
      .references(() => players.id, { onDelete: 'restrict' })
      .notNull(),
    bowlerId: uuid('bowler_id')
      .references(() => players.id, { onDelete: 'restrict' })
      .notNull(),
    batterRuns: integer('batter_runs').default(0).notNull(),
    extraRuns: integer('extra_runs').default(0).notNull(),
    extraType: text('extra_type').notNull().default('NONE'), // NONE, WIDE, NO_BALL, BYE, LEG_BYE, PENALTY
    totalRuns: integer('total_runs').default(0).notNull(),
    isLegalDelivery: boolean('is_legal_delivery').default(true).notNull(),
    isFour: boolean('is_four').default(false).notNull(),
    isSix: boolean('is_six').default(false).notNull(),
    isWicket: boolean('is_wicket').default(false).notNull(),
    isReverted: boolean('is_reverted').default(false).notNull(),
    wicketData: jsonb('wicket_data').$type<Record<string, unknown> | null>(),
    commentaryText: text('commentary_text'),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('deliveries_innings_seq_idx').on(t.inningsId, t.sequenceNumber),
    index('deliveries_match_idx').on(t.matchId),
  ],
);

export const wickets = pgTable('wickets', {
  id: uuid('id').defaultRandom().primaryKey(),
  deliveryId: uuid('delivery_id')
    .references(() => deliveries.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  inningsId: uuid('innings_id')
    .references(() => matchInnings.id, { onDelete: 'cascade' })
    .notNull(),
  dismissedPlayerId: uuid('dismissed_player_id')
    .references(() => players.id, { onDelete: 'restrict' })
    .notNull(),
  bowlerId: uuid('bowler_id').references(() => players.id, { onDelete: 'set null' }),
  fielderId: uuid('fielder_id').references(() => players.id, { onDelete: 'set null' }),
  dismissalType: text('dismissal_type').notNull(), // BOWLED, CAUGHT, LBW, RUN_OUT, STUMPED, HIT_WICKET, RETIRED_OUT, RETIRED_HURT
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const battingScores = pgTable(
  'batting_scores',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    inningsId: uuid('innings_id')
      .references(() => matchInnings.id, { onDelete: 'cascade' })
      .notNull(),
    playerId: uuid('player_id')
      .references(() => players.id, { onDelete: 'cascade' })
      .notNull(),
    runs: integer('runs').default(0).notNull(),
    ballsFaced: integer('balls_faced').default(0).notNull(),
    fours: integer('fours').default(0).notNull(),
    sixes: integer('sixes').default(0).notNull(),
    isOut: boolean('is_out').default(false).notNull(),
    dismissalText: text('dismissal_text').default('not out').notNull(),
    battingPosition: integer('batting_position').default(1).notNull(),
  },
  (t) => [uniqueIndex('batting_scores_unique_idx').on(t.inningsId, t.playerId)],
);

export const bowlingFigures = pgTable(
  'bowling_figures',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    inningsId: uuid('innings_id')
      .references(() => matchInnings.id, { onDelete: 'cascade' })
      .notNull(),
    playerId: uuid('player_id')
      .references(() => players.id, { onDelete: 'cascade' })
      .notNull(),
    legalBalls: integer('legal_balls').default(0).notNull(),
    maidens: integer('maidens').default(0).notNull(),
    runsConceded: integer('runs_conceded').default(0).notNull(),
    wickets: integer('wickets').default(0).notNull(),
    wides: integer('wides').default(0).notNull(),
    noBalls: integer('no_balls').default(0).notNull(),
    dots: integer('dots').default(0).notNull(),
  },
  (t) => [uniqueIndex('bowling_figures_unique_idx').on(t.inningsId, t.playerId)],
);

export const partnerships = pgTable('partnerships', {
  id: uuid('id').defaultRandom().primaryKey(),
  inningsId: uuid('innings_id')
    .references(() => matchInnings.id, { onDelete: 'cascade' })
    .notNull(),
  wicketNumber: integer('wicket_number').notNull(),
  batterOneId: uuid('batter_one_id').references(() => players.id, { onDelete: 'set null' }),
  batterTwoId: uuid('batter_two_id').references(() => players.id, { onDelete: 'set null' }),
  runs: integer('runs').default(0).notNull(),
  balls: integer('balls').default(0).notNull(),
});

export const fallOfWickets = pgTable('fall_of_wickets', {
  id: uuid('id').defaultRandom().primaryKey(),
  inningsId: uuid('innings_id')
    .references(() => matchInnings.id, { onDelete: 'cascade' })
    .notNull(),
  wicketNumber: integer('wicket_number').notNull(),
  scoreAtFall: integer('score_at_fall').notNull(),
  legalBallsAtFall: integer('legal_balls_at_fall').notNull(),
  dismissedPlayerId: uuid('dismissed_player_id').references(() => players.id, { onDelete: 'set null' }),
});

export const matchEvents = pgTable(
  'match_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id')
      .references(() => matches.id, { onDelete: 'cascade' })
      .notNull(),
    sequenceNumber: integer('sequence_number').notNull(),
    eventType: text('event_type').notNull(), // MATCH_STARTED, DELIVERY_ADDED, WICKET, OVER_COMPLETED, INNINGS_COMPLETED, UNDO, CORRECTION, RESULT
    payload: jsonb('payload').$type<Record<string, unknown>>().default({}).notNull(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('match_events_match_idx').on(t.matchId, t.sequenceNumber)],
);

export const commentary = pgTable('commentary', {
  id: uuid('id').defaultRandom().primaryKey(),
  matchId: uuid('match_id')
    .references(() => matches.id, { onDelete: 'cascade' })
    .notNull(),
  inningsId: uuid('innings_id')
    .references(() => matchInnings.id, { onDelete: 'cascade' })
    .notNull(),
  deliveryId: uuid('delivery_id').references(() => deliveries.id, { onDelete: 'cascade' }),
  overLabel: text('over_label').notNull(),
  text: text('text').notNull(),
  highlightType: text('highlight_type').default('NORMAL').notNull(), // NORMAL, FOUR, SIX, WICKET, OVER_END
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 6. Career Aggregates
export const playerStatistics = pgTable(
  'player_statistics',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    playerId: uuid('player_id')
      .references(() => players.id, { onDelete: 'cascade' })
      .notNull(),
    format: text('format').notNull().default('ALL'), // ALL, T20, T10, ODI, TENNIS
    matches: integer('matches').default(0).notNull(),
    inningsBatted: integer('innings_batted').default(0).notNull(),
    runs: integer('runs').default(0).notNull(),
    ballsFaced: integer('balls_faced').default(0).notNull(),
    notOuts: integer('not_outs').default(0).notNull(),
    highestScore: integer('highest_score').default(0).notNull(),
    fours: integer('fours').default(0).notNull(),
    sixes: integer('sixes').default(0).notNull(),
    fifties: integer('fifties').default(0).notNull(),
    hundreds: integer('hundreds').default(0).notNull(),
    inningsBowled: integer('innings_bowled').default(0).notNull(),
    ballsBowled: integer('balls_bowled').default(0).notNull(),
    runsConceded: integer('runs_conceded').default(0).notNull(),
    wickets: integer('wickets').default(0).notNull(),
    bestBowlingWickets: integer('best_bowling_wickets').default(0).notNull(),
    bestBowlingRuns: integer('best_bowling_runs').default(0).notNull(),
    fiveWicketHauls: integer('five_wicket_hauls').default(0).notNull(),
    catches: integer('catches').default(0).notNull(),
    runOuts: integer('run_outs').default(0).notNull(),
    stumpings: integer('stumpings').default(0).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('player_stats_unique_idx').on(t.playerId, t.format)],
);

export const teamStatistics = pgTable('team_statistics', {
  id: uuid('id').defaultRandom().primaryKey(),
  teamId: uuid('team_id')
    .references(() => teams.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  matchesPlayed: integer('matches_played').default(0).notNull(),
  wins: integer('wins').default(0).notNull(),
  losses: integer('losses').default(0).notNull(),
  ties: integer('ties').default(0).notNull(),
  highestTotal: integer('highest_total').default(0).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 7. Community & Governance
export const follows = pgTable(
  'follows',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    entityType: text('entity_type').notNull(), // TEAM, PLAYER, TOURNAMENT
    entityId: uuid('entity_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('follows_unique_idx').on(t.userId, t.entityType, t.entityId)],
);

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  linkUrl: text('link_url'),
  isRead: boolean('is_read').default(false).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const reports = pgTable('reports', {
  id: uuid('id').defaultRandom().primaryKey(),
  reporterUserId: uuid('reporter_user_id').references(() => users.id, { onDelete: 'set null' }),
  entityType: text('entity_type').notNull(), // MATCH, TEAM, TOURNAMENT, USER
  entityId: text('entity_id').notNull(),
  reason: text('reason').notNull(),
  details: text('details'),
  status: text('status').notNull().default('OPEN'), // OPEN, REVIEWING, RESOLVED, DISMISSED
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const adminLogs = pgTable('admin_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id'),
  details: jsonb('details').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
