import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import type { Server as SocketIOServer } from 'socket.io';
import { db } from '../../src/db/index.ts';
import {
  adminLogs,
  commentary,
  follows,
  grounds,
  matchEvents,
  matchInnings,
  matches,
  notifications,
  playerStatistics,
  players,
  playingXI,
  reports,
  roles,
  teamMembers,
  teamStatistics,
  teams,
  tournamentGroups,
  tournamentStandings,
  tournamentTeams,
  tournaments,
  userProfiles,
  userRoles,
  users,
} from '../../src/db/schema.ts';
import { optionalAuth, requireAuth, requireRole, type AuthRequest } from '../../src/middleware/auth.ts';
import { resolveRuleset } from '../../src/modules/scoring/scoring.rules.ts';
import {
  getMatchSnapshot,
  recalculatePostMatchStats,
  recordDeliveryTransactional,
  undoLastDeliveryTransactional,
} from '../../src/modules/scoring/scoring.service.ts';
import { evaluateMatchResult } from '../../src/modules/scoring/innings.calculator.ts';

const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many OTP requests. Please wait before trying again.' },
});

const deliverySchema = z.object({
  idempotencyKey: z.string().min(4).max(128),
  strikerId: z.string().uuid(),
  nonStrikerId: z.string().uuid(),
  bowlerId: z.string().uuid(),
  batterRuns: z.number().int().min(0).max(7),
  extraRuns: z.number().int().min(0).max(10).optional().default(0),
  extraType: z.enum(['NONE', 'WIDE', 'NO_BALL', 'BYE', 'LEG_BYE', 'PENALTY']).default('NONE'),
  wicket: z
    .object({
      dismissalType: z.enum([
        'BOWLED',
        'CAUGHT',
        'LBW',
        'RUN_OUT',
        'STUMPED',
        'HIT_WICKET',
        'RETIRED_OUT',
        'RETIRED_HURT',
      ]),
      dismissedPlayerId: z.string().uuid(),
      fielderId: z.string().uuid().nullable().optional(),
      newBatterId: z.string().uuid().nullable().optional(),
      crossedBeforeDismissal: z.boolean().optional(),
    })
    .nullable()
    .optional(),
  commentaryNote: z.string().max(280).optional(),
  expectedStateVersion: z.number().int().optional(),
});

const createTeamSchema = z.object({
  name: z.string().min(2).max(80),
  shortName: z.string().min(2).max(5),
  city: z.string().min(2).max(60),
  district: z.string().min(2).max(60),
  state: z.string().min(2).max(60),
  ballType: z.enum(['Leather', 'Tennis']).default('Leather'),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#0B192C'),
  description: z.string().max(400).optional(),
});

const createPlayerSchema = z.object({
  fullName: z.string().min(2).max(80),
  city: z.string().min(2).max(60),
  district: z.string().min(2).max(60),
  state: z.string().min(2).max(60),
  battingStyle: z.string().max(40).default('Right-hand bat'),
  bowlingStyle: z.string().max(50).default('Right-arm medium'),
  playingRole: z.string().max(40).default('All-rounder'),
  preferredFormat: z.string().max(20).default('T20'),
  jerseyNumber: z.number().int().min(0).max(999).optional(),
});

const createMatchSchema = z.object({
  title: z.string().min(3).max(140).optional(),
  tournamentId: z.string().uuid().nullable().optional(),
  stage: z.enum(['LEAGUE', 'QUARTER_FINAL', 'SEMI_FINAL', 'FINAL', 'FRIENDLY']).default('FRIENDLY'),
  groundId: z.string().uuid().nullable().optional(),
  teamAId: z.string().uuid(),
  teamBId: z.string().uuid(),
  format: z.enum(['T20', 'T10', 'ODI', 'TEST', 'TENNIS_8', 'TENNIS_10', 'SUPER_OVER', 'CUSTOM']).default('T20'),
  ballType: z.enum(['Leather', 'Tennis']).default('Leather'),
  oversLimit: z.number().int().min(1).max(90).default(20),
  scheduledAt: z.string().datetime().optional(),
});

const createTournamentSchema = z.object({
  name: z.string().min(3).max(120),
  shortName: z.string().min(2).max(10),
  groundId: z.string().uuid().nullable().optional(),
  city: z.string().min(2).max(60),
  district: z.string().min(2).max(60),
  state: z.string().min(2).max(60),
  format: z.enum(['T20', 'T10', 'ODI', 'TENNIS_8', 'TENNIS_10', 'CUSTOM']).default('T20'),
  ballType: z.enum(['Leather', 'Tennis']).default('Leather'),
  stageType: z.enum(['LEAGUE', 'KNOCKOUT', 'GROUP_KNOCKOUT', 'LEAGUE_KNOCKOUT']).default('LEAGUE_KNOCKOUT'),
  oversPerInnings: z.number().int().min(1).max(50).default(20),
  maxTeams: z.number().int().min(2).max(32).default(8),
  rulesSummary: z.string().max(1000).optional(),
  startDate: z.string().optional(),
});

function isAdmin(dbUser?: AuthRequest['dbUser']): boolean {
  if (!dbUser) return false;
  return dbUser.roles.includes('ADMIN') || dbUser.roles.includes('SUPER_ADMIN');
}

function canScoreMatch(dbUser: AuthRequest['dbUser'], match: { createdById: string | null; scorerUserId: string | null }): boolean {
  if (!dbUser) return false;
  if (isAdmin(dbUser)) return true;
  if (match.scorerUserId === dbUser.id || match.createdById === dbUser.id) return true;
  return dbUser.roles.includes('SCORER');
}

export function createApiRouter(io: SocketIOServer): Router {
  const router = Router();

  // OpenAPI Docs summary
  router.get('/docs.json', (_req, res) => {
    res.json({
      openapi: '3.1.0',
      info: {
        title: 'PLAY11 Cricket Platform API',
        version: '1.0.0',
        description: 'REST API for PLAY11 live ball-by-ball scoring, matches, tournaments, teams, players, rankings, and administration.',
      },
      servers: [{ url: '/api/v1' }],
      paths: {
        '/matches': { get: { summary: 'List matches' }, post: { summary: 'Create match (auth)' } },
        '/matches/{id}': { get: { summary: 'Get authoritative match snapshot' } },
        '/matches/{id}/start': { post: { summary: 'Start match with toss & Playing XI (scorer)' } },
        '/matches/{id}/deliveries': { post: { summary: 'Record delivery transactionally with idempotency key (scorer)' } },
        '/matches/{id}/undo': { post: { summary: 'Undo last delivery with audit event (scorer)' } },
        '/matches/{id}/scorecard': { get: { summary: 'Get full batting and bowling scorecards' } },
        '/matches/{id}/commentary': { get: { summary: 'Get ball-by-ball commentary' } },
        '/tournaments': { get: { summary: 'List tournaments' }, post: { summary: 'Create tournament (auth)' } },
        '/tournaments/{id}/standings': { get: { summary: 'Get points table with NRR' } },
        '/tournaments/{id}/generate-fixtures': { post: { summary: 'Auto-generate round-robin fixtures' } },
        '/teams': { get: { summary: 'List teams' }, post: { summary: 'Create team (auth)' } },
        '/players': { get: { summary: 'Discover players' }, post: { summary: 'Add player (auth)' } },
        '/rankings': { get: { summary: 'India community leaderboards' } },
        '/admin/dashboard': { get: { summary: 'Platform overview analytics (admin)' } },
      },
    });
  });

  // Health
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'PLAY11' });
  });

  // --- AUTH ---
  router.post('/auth/send-otp', otpLimiter, (req, res) => {
    const parsed = z.object({ phone: z.string().regex(/^\+?[6-9]\d{9,11}$/, 'Enter a valid Indian mobile number') }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid mobile number' });
      return;
    }
    if (!process.env['SMS_PROVIDER_API_KEY']) {
      res.status(503).json({
        error: 'SMS OTP gateway is not configured in this environment. Please sign in with Google for instant verified access.',
        smsConfigured: false,
      });
      return;
    }
    res.json({ sent: true, message: 'OTP dispatched.' });
  });

  router.post('/auth/verify-otp', otpLimiter, (_req, res) => {
    res.status(503).json({
      error: 'SMS OTP verification requires an active SMS provider key. Please use Google Sign-In.',
    });
  });

  router.post('/auth/logout', (_req, res) => {
    res.json({ loggedOut: true });
  });

  // --- USERS & PROFILE ---
  router.get('/users/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [profile] = await db
        .select()
        .from(userProfiles)
        .where(eq(userProfiles.userId, req.dbUser!.id))
        .limit(1);

      const myTeams = await db
        .select()
        .from(teams)
        .where(eq(teams.ownerId, req.dbUser!.id));

      const myMatches = await db
        .select()
        .from(matches)
        .where(or(eq(matches.createdById, req.dbUser!.id), eq(matches.scorerUserId, req.dbUser!.id)))
        .orderBy(desc(matches.createdAt))
        .limit(20);

      const unreadCount = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications)
        .where(and(eq(notifications.userId, req.dbUser!.id), eq(notifications.isRead, false)));

      res.json({
        user: req.dbUser,
        profile: profile ?? null,
        myTeams,
        myMatches,
        unreadNotifications: unreadCount[0]?.count ?? 0,
      });
    } catch (error) {
      console.error('GET /users/me failed:', error);
      res.status(500).json({ error: 'Unable to load profile.' });
    }
  });

  router.patch('/users/me', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      fullName: z.string().min(2).max(80).optional(),
      bio: z.string().max(300).optional(),
      city: z.string().min(2).max(60).optional(),
      district: z.string().min(2).max(60).optional(),
      state: z.string().min(2).max(60).optional(),
      preferredFormat: z.string().max(20).optional(),
      battingStyle: z.string().max(40).optional(),
      bowlingStyle: z.string().max(50).optional(),
      playingRole: z.string().max(40).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile update.' });
      return;
    }
    try {
      const data = parsed.data;
      const [updated] = await db
        .update(userProfiles)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(userProfiles.userId, req.dbUser!.id))
        .returning();

      if (data.fullName) {
        await db
          .update(users)
          .set({ displayName: data.fullName, updatedAt: new Date() })
          .where(eq(users.id, req.dbUser!.id));
      }
      res.json({ profile: updated });
    } catch (error) {
      console.error('PATCH /users/me failed:', error);
      res.status(500).json({ error: 'Failed to update profile.' });
    }
  });

  router.delete('/users/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      await db.delete(users).where(eq(users.id, req.dbUser!.id));
      res.json({ deleted: true });
    } catch (error) {
      console.error('DELETE /users/me failed:', error);
      res.status(500).json({ error: 'Failed to delete account.' });
    }
  });

  router.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, req.dbUser!.id))
        .orderBy(desc(notifications.createdAt))
        .limit(40);
      res.json({ notifications: rows });
    } catch (error) {
      console.error('GET /notifications failed:', error);
      res.status(500).json({ error: 'Failed to load notifications.' });
    }
  });

  router.patch('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, String(req.params.id)), eq(notifications.userId, req.dbUser!.id)));
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to update notification.' });
    }
  });

  // --- FOLLOWS ---
  router.get('/follows/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db.select().from(follows).where(eq(follows.userId, req.dbUser!.id));
      res.json({ follows: rows });
    } catch {
      res.status(500).json({ error: 'Failed to fetch follows.' });
    }
  });

  router.post('/follows/toggle', requireAuth, async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        entityType: z.enum(['TEAM', 'PLAYER', 'TOURNAMENT']),
        entityId: z.string().uuid(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid follow request.' });
      return;
    }
    try {
      const existing = await db
        .select()
        .from(follows)
        .where(
          and(
            eq(follows.userId, req.dbUser!.id),
            eq(follows.entityType, parsed.data.entityType),
            eq(follows.entityId, parsed.data.entityId),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        await db.delete(follows).where(eq(follows.id, existing[0].id));
        res.json({ following: false });
      } else {
        await db.insert(follows).values({
          userId: req.dbUser!.id,
          entityType: parsed.data.entityType,
          entityId: parsed.data.entityId,
        });
        res.json({ following: true });
      }
    } catch (error) {
      console.error('POST /follows/toggle failed:', error);
      res.status(500).json({ error: 'Failed to update follow status.' });
    }
  });

  // --- GROUNDS ---
  router.get('/grounds', async (req, res) => {
    try {
      const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const rows = await db
        .select()
        .from(grounds)
        .where(
          and(
            state ? eq(grounds.state, state) : undefined,
            q ? or(ilike(grounds.name, `%${q}%`), ilike(grounds.city, `%${q}%`)) : undefined,
          ),
        )
        .orderBy(asc(grounds.name));
      res.json({ grounds: rows });
    } catch (error) {
      console.error('GET /grounds failed:', error);
      res.status(500).json({ error: 'Failed to load grounds.' });
    }
  });

  router.post('/grounds', requireAuth, async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        name: z.string().min(2).max(120),
        city: z.string().min(2).max(60),
        district: z.string().min(2).max(60),
        state: z.string().min(2).max(60),
        pitchType: z.enum(['Turf', 'Matting', 'Cement', 'Tennis-Clay']).default('Turf'),
        boundarySize: z.string().max(20).default('65m'),
        floodlights: z.boolean().default(false),
        capacity: z.number().int().min(50).max(150000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid ground details.' });
      return;
    }
    try {
      const [created] = await db
        .insert(grounds)
        .values({ ...parsed.data, createdById: req.dbUser!.id })
        .returning();
      res.status(201).json({ ground: created });
    } catch (error) {
      console.error('POST /grounds failed:', error);
      res.status(500).json({ error: 'Failed to create ground.' });
    }
  });

  // --- TEAMS ---
  router.get('/teams', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
      const ballType = typeof req.query.ballType === 'string' ? req.query.ballType.trim() : '';

      const rows = await db
        .select({
          team: teams,
          stats: teamStatistics,
          memberCount: sql<number>`(SELECT count(*)::int FROM team_members tm WHERE tm.team_id = ${teams.id})`,
        })
        .from(teams)
        .leftJoin(teamStatistics, eq(teamStatistics.teamId, teams.id))
        .where(
          and(
            eq(teams.isActive, true),
            state ? eq(teams.state, state) : undefined,
            ballType ? eq(teams.ballType, ballType) : undefined,
            q ? or(ilike(teams.name, `%${q}%`), ilike(teams.city, `%${q}%`)) : undefined,
          ),
        )
        .orderBy(desc(teams.isVerified), asc(teams.name));

      res.json({
        teams: rows.map((r) => ({ ...r.team, stats: r.stats, memberCount: r.memberCount })),
      });
    } catch (error) {
      console.error('GET /teams failed:', error);
      res.status(500).json({ error: 'Failed to load teams.' });
    }
  });

  router.get('/teams/:id', async (req, res) => {
    try {
      const teamId = String(req.params.id);
      const [team] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
      if (!team) {
        res.status(404).json({ error: 'Team not found.' });
        return;
      }
      const squad = await db
        .select({
          memberId: teamMembers.id,
          roleInTeam: teamMembers.roleInTeam,
          player: players,
          stats: playerStatistics,
        })
        .from(teamMembers)
        .innerJoin(players, eq(teamMembers.playerId, players.id))
        .leftJoin(
          playerStatistics,
          and(eq(playerStatistics.playerId, players.id), eq(playerStatistics.format, 'ALL')),
        )
        .where(eq(teamMembers.teamId, teamId))
        .orderBy(asc(players.fullName));

      const [stats] = await db.select().from(teamStatistics).where(eq(teamStatistics.teamId, teamId)).limit(1);

      const teamMatches = await db
        .select()
        .from(matches)
        .where(or(eq(matches.teamAId, teamId), eq(matches.teamBId, teamId)))
        .orderBy(desc(matches.scheduledAt))
        .limit(15);

      res.json({
        team,
        stats: stats ?? null,
        squad: squad.map((s) => ({ ...s.player, roleInTeam: s.roleInTeam, stats: s.stats })),
        matches: teamMatches,
      });
    } catch (error) {
      console.error('GET /teams/:id failed:', error);
      res.status(500).json({ error: 'Failed to load team details.' });
    }
  });

  router.post('/teams', requireAuth, async (req: AuthRequest, res) => {
    const parsed = createTeamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid team input.' });
      return;
    }
    try {
      const [created] = await db
        .insert(teams)
        .values({ ...parsed.data, shortName: parsed.data.shortName.toUpperCase(), ownerId: req.dbUser!.id })
        .returning();
      await db.insert(teamStatistics).values({ teamId: created.id }).onConflictDoNothing();
      res.status(201).json({ team: created });
    } catch (error) {
      console.error('POST /teams failed:', error);
      res.status(500).json({ error: 'Failed to create team.' });
    }
  });

  router.post('/teams/:id/members', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      playerId: z.string().uuid().optional(),
      fullName: z.string().min(2).max(80).optional(),
      playingRole: z.string().max(40).optional(),
      battingStyle: z.string().max(40).optional(),
      bowlingStyle: z.string().max(50).optional(),
      roleInTeam: z.enum(['CAPTAIN', 'VICE_CAPTAIN', 'WICKET_KEEPER', 'PLAYER']).default('PLAYER'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid player data.' });
      return;
    }
    try {
      const teamId = String(req.params.id);
      const [team] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
      if (!team) {
        res.status(404).json({ error: 'Team not found.' });
        return;
      }
      if (team.ownerId && team.ownerId !== req.dbUser!.id && !isAdmin(req.dbUser)) {
        res.status(403).json({ error: 'Only the team owner or admin can manage this squad.' });
        return;
      }

      let targetPlayerId = parsed.data.playerId;
      if (!targetPlayerId) {
        if (!parsed.data.fullName) {
          res.status(400).json({ error: 'Provide either an existing playerId or fullName.' });
          return;
        }
        const parts = parsed.data.fullName.trim().split(' ');
        const shortName = `${parts[0][0]} ${parts.slice(1).join(' ') || parts[0]}`.trim();
        const [newPlayer] = await db
          .insert(players)
          .values({
            fullName: parsed.data.fullName.trim(),
            shortName,
            city: team.city,
            district: team.district,
            state: team.state,
            playingRole: parsed.data.playingRole ?? 'All-rounder',
            battingStyle: parsed.data.battingStyle ?? 'Right-hand bat',
            bowlingStyle: parsed.data.bowlingStyle ?? 'Right-arm medium',
          })
          .returning();
        await db.insert(playerStatistics).values({ playerId: newPlayer.id, format: 'ALL' }).onConflictDoNothing();
        targetPlayerId = newPlayer.id;
      }

      await db
        .insert(teamMembers)
        .values({ teamId, playerId: targetPlayerId, roleInTeam: parsed.data.roleInTeam })
        .onConflictDoNothing();

      res.status(201).json({ ok: true, playerId: targetPlayerId });
    } catch (error) {
      console.error('POST /teams/:id/members failed:', error);
      res.status(500).json({ error: 'Failed to add squad member.' });
    }
  });

  // --- PLAYERS ---
  router.get('/players', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
      const role = typeof req.query.role === 'string' ? req.query.role.trim() : '';

      const rows = await db
        .select({ player: players, stats: playerStatistics })
        .from(players)
        .leftJoin(
          playerStatistics,
          and(eq(playerStatistics.playerId, players.id), eq(playerStatistics.format, 'ALL')),
        )
        .where(
          and(
            state ? eq(players.state, state) : undefined,
            role ? ilike(players.playingRole, `%${role}%`) : undefined,
            q ? or(ilike(players.fullName, `%${q}%`), ilike(players.city, `%${q}%`)) : undefined,
          ),
        )
        .orderBy(desc(sql`COALESCE(${playerStatistics.runs}, 0)`))
        .limit(80);

      res.json({
        players: rows.map((r) => ({ ...r.player, stats: r.stats })),
      });
    } catch (error) {
      console.error('GET /players failed:', error);
      res.status(500).json({ error: 'Failed to load players.' });
    }
  });

  router.get('/players/:id', async (req, res) => {
    try {
      const playerId = String(req.params.id);
      const [player] = await db.select().from(players).where(eq(players.id, playerId)).limit(1);
      if (!player) {
        res.status(404).json({ error: 'Player not found.' });
        return;
      }
      const [stats] = await db
        .select()
        .from(playerStatistics)
        .where(and(eq(playerStatistics.playerId, playerId), eq(playerStatistics.format, 'ALL')))
        .limit(1);

      const memberships = await db
        .select({ team: teams, roleInTeam: teamMembers.roleInTeam })
        .from(teamMembers)
        .innerJoin(teams, eq(teamMembers.teamId, teams.id))
        .where(eq(teamMembers.playerId, playerId));

      res.json({ player, stats: stats ?? null, teams: memberships });
    } catch (error) {
      console.error('GET /players/:id failed:', error);
      res.status(500).json({ error: 'Failed to load player.' });
    }
  });

  router.get('/players/:id/statistics', async (req, res) => {
    try {
      const rows = await db
        .select()
        .from(playerStatistics)
        .where(eq(playerStatistics.playerId, String(req.params.id)));
      res.json({ statistics: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load player statistics.' });
    }
  });

  router.post('/players', requireAuth, async (req: AuthRequest, res) => {
    const parsed = createPlayerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid player details.' });
      return;
    }
    try {
      const parts = parsed.data.fullName.trim().split(' ');
      const shortName = `${parts[0][0]} ${parts.slice(1).join(' ') || parts[0]}`.trim();
      const [created] = await db
        .insert(players)
        .values({ ...parsed.data, shortName, userId: req.dbUser!.id })
        .returning();
      await db.insert(playerStatistics).values({ playerId: created.id, format: 'ALL' }).onConflictDoNothing();
      res.status(201).json({ player: created });
    } catch (error) {
      console.error('POST /players failed:', error);
      res.status(500).json({ error: 'Failed to create player.' });
    }
  });

  // --- TOURNAMENTS ---
  router.get('/tournaments', async (req, res) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
      const rows = await db
        .select({
          tournament: tournaments,
          teamCount: sql<number>`(SELECT count(*)::int FROM tournament_teams tt WHERE tt.tournament_id = ${tournaments.id})`,
          matchCount: sql<number>`(SELECT count(*)::int FROM matches m WHERE m.tournament_id = ${tournaments.id})`,
        })
        .from(tournaments)
        .where(
          and(
            status ? eq(tournaments.status, status) : undefined,
            state ? eq(tournaments.state, state) : undefined,
          ),
        )
        .orderBy(desc(tournaments.startDate));

      res.json({
        tournaments: rows.map((r) => ({ ...r.tournament, teamCount: r.teamCount, matchCount: r.matchCount })),
      });
    } catch (error) {
      console.error('GET /tournaments failed:', error);
      res.status(500).json({ error: 'Failed to load tournaments.' });
    }
  });

  router.get('/tournaments/:id', async (req, res) => {
    try {
      const id = String(req.params.id);
      const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, id)).limit(1);
      if (!tournament) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      const registeredTeams = await db
        .select({ team: teams, status: tournamentTeams.status })
        .from(tournamentTeams)
        .innerJoin(teams, eq(tournamentTeams.teamId, teams.id))
        .where(eq(tournamentTeams.tournamentId, id));

      const standings = await db
        .select({ standing: tournamentStandings, team: teams })
        .from(tournamentStandings)
        .innerJoin(teams, eq(tournamentStandings.teamId, teams.id))
        .where(eq(tournamentStandings.tournamentId, id))
        .orderBy(desc(tournamentStandings.points), desc(tournamentStandings.netRunRate));

      const fixturesRaw = await db
        .select()
        .from(matches)
        .where(eq(matches.tournamentId, id))
        .orderBy(asc(matches.scheduledAt));

      const fixtures = await Promise.all(fixturesRaw.map((m) => buildMatchCard(m.id)));

      res.json({
        tournament,
        teams: registeredTeams.map((t) => ({ ...t.team, registrationStatus: t.status })),
        standings: standings.map((s) => ({ ...s.standing, teamName: s.team.name, teamShort: s.team.shortName })),
        fixtures: fixtures.filter(Boolean),
      });
    } catch (error) {
      console.error('GET /tournaments/:id failed:', error);
      res.status(500).json({ error: 'Failed to load tournament.' });
    }
  });

  router.post('/tournaments', requireAuth, async (req: AuthRequest, res) => {
    const parsed = createTournamentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid tournament data.' });
      return;
    }
    try {
      const ruleset = resolveRuleset(parsed.data.format, parsed.data.oversPerInnings);
      const [created] = await db
        .insert(tournaments)
        .values({
          name: parsed.data.name,
          shortName: parsed.data.shortName.toUpperCase(),
          groundId: parsed.data.groundId ?? null,
          city: parsed.data.city,
          district: parsed.data.district,
          state: parsed.data.state,
          format: parsed.data.format,
          ballType: parsed.data.ballType,
          stageType: parsed.data.stageType,
          oversPerInnings: parsed.data.oversPerInnings,
          maxTeams: parsed.data.maxTeams,
          rulesSummary: parsed.data.rulesSummary ?? null,
          ruleset: ruleset as unknown as Record<string, unknown>,
          organizerId: req.dbUser!.id,
          startDate: parsed.data.startDate ? new Date(parsed.data.startDate) : new Date(),
          bannerUrl: '/src/assets/images/tournament_cup_trophy_1798060871039.jpg',
        })
        .returning();

      await db.insert(tournamentGroups).values({ tournamentId: created.id, name: 'League Table' });
      res.status(201).json({ tournament: created });
    } catch (error) {
      console.error('POST /tournaments failed:', error);
      res.status(500).json({ error: 'Failed to create tournament.' });
    }
  });

  router.post('/tournaments/:id/teams', requireAuth, async (req: AuthRequest, res) => {
    const parsed = z.object({ teamId: z.string().uuid() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid teamId.' });
      return;
    }
    try {
      const tournamentId = String(req.params.id);
      const [grp] = await db
        .select()
        .from(tournamentGroups)
        .where(eq(tournamentGroups.tournamentId, tournamentId))
        .limit(1);

      await db
        .insert(tournamentTeams)
        .values({
          tournamentId,
          teamId: parsed.data.teamId,
          groupId: grp?.id ?? null,
          status: 'APPROVED',
        })
        .onConflictDoNothing();

      await db
        .insert(tournamentStandings)
        .values({
          tournamentId,
          teamId: parsed.data.teamId,
          groupId: grp?.id ?? null,
        })
        .onConflictDoNothing();

      res.status(201).json({ ok: true });
    } catch (error) {
      console.error('POST /tournaments/:id/teams failed:', error);
      res.status(500).json({ error: 'Failed to register team.' });
    }
  });

  router.post('/tournaments/:id/generate-fixtures', requireAuth, async (req: AuthRequest, res) => {
    try {
      const tournamentId = String(req.params.id);
      const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
      if (!tournament) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      if (tournament.organizerId && tournament.organizerId !== req.dbUser!.id && !isAdmin(req.dbUser)) {
        res.status(403).json({ error: 'Only the tournament organizer or admin can generate fixtures.' });
        return;
      }

      const regTeams = await db
        .select({ team: teams })
        .from(tournamentTeams)
        .innerJoin(teams, eq(tournamentTeams.teamId, teams.id))
        .where(eq(tournamentTeams.tournamentId, tournamentId));

      if (regTeams.length < 2) {
        res.status(400).json({ error: 'Register at least 2 teams before generating fixtures.' });
        return;
      }

      const createdMatches = [];
      let dayOffset = 1;
      for (let i = 0; i < regTeams.length; i++) {
        for (let j = i + 1; j < regTeams.length; j++) {
          const teamA = regTeams[i].team;
          const teamB = regTeams[j].team;
          const ruleset = resolveRuleset(tournament.format, tournament.oversPerInnings);
          const [m] = await db
            .insert(matches)
            .values({
              title: `${teamA.name} vs ${teamB.name}`,
              tournamentId,
              stage: 'LEAGUE',
              groundId: tournament.groundId,
              teamAId: teamA.id,
              teamBId: teamB.id,
              format: tournament.format,
              ballType: tournament.ballType,
              oversLimit: tournament.oversPerInnings,
              ruleset: ruleset as unknown as Record<string, unknown>,
              status: 'UPCOMING',
              createdById: req.dbUser!.id,
              scorerUserId: req.dbUser!.id,
              scheduledAt: new Date(Date.now() + dayOffset * 86400000),
            })
            .returning();
          createdMatches.push(m);
          dayOffset += 1;
        }
      }
      res.status(201).json({ fixturesCreated: createdMatches.length, fixtures: createdMatches });
    } catch (error) {
      console.error('POST /tournaments/:id/generate-fixtures failed:', error);
      res.status(500).json({ error: 'Failed to generate fixtures.' });
    }
  });

  // --- MATCHES & SCORING ---
  async function buildMatchCard(matchId: string) {
    const [m] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
    if (!m) return null;
    const [teamA] = await db.select().from(teams).where(eq(teams.id, m.teamAId)).limit(1);
    const [teamB] = await db.select().from(teams).where(eq(teams.id, m.teamBId)).limit(1);
    const ground = m.groundId
      ? (await db.select().from(grounds).where(eq(grounds.id, m.groundId)).limit(1))[0] ?? null
      : null;
    const tournament = m.tournamentId
      ? (await db.select({ id: tournaments.id, name: tournaments.name, shortName: tournaments.shortName }).from(tournaments).where(eq(tournaments.id, m.tournamentId)).limit(1))[0] ?? null
      : null;
    const innRows = await db
      .select()
      .from(matchInnings)
      .where(eq(matchInnings.matchId, m.id))
      .orderBy(asc(matchInnings.inningsNumber));

    return {
      ...m,
      teamA: teamA ? { id: teamA.id, name: teamA.name, shortName: teamA.shortName, accentColor: teamA.accentColor, city: teamA.city } : null,
      teamB: teamB ? { id: teamB.id, name: teamB.name, shortName: teamB.shortName, accentColor: teamB.accentColor, city: teamB.city } : null,
      ground: ground ? { id: ground.id, name: ground.name, city: ground.city, state: ground.state } : null,
      tournament,
      inningsSummary: innRows.map((i) => ({
        inningsNumber: i.inningsNumber,
        battingTeamId: i.battingTeamId,
        totalRuns: i.totalRuns,
        wickets: i.wickets,
        legalBalls: i.legalBalls,
        oversLabel: `${Math.floor(i.legalBalls / 6)}.${i.legalBalls % 6}`,
        targetRuns: i.targetRuns,
        status: i.status,
      })),
    };
  }

  router.get('/matches', async (req, res) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
      const format = typeof req.query.format === 'string' ? req.query.format.trim().toUpperCase() : '';
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

      const rows = await db
        .select()
        .from(matches)
        .where(
          and(
            status && status !== 'ALL' ? eq(matches.status, status) : undefined,
            format && format !== 'ALL' ? eq(matches.format, format) : undefined,
            q ? ilike(matches.title, `%${q}%`) : undefined,
          ),
        )
        .orderBy(
          sql`CASE ${matches.status} WHEN 'LIVE' THEN 0 WHEN 'UPCOMING' THEN 1 ELSE 2 END`,
          desc(matches.scheduledAt),
        )
        .limit(50);

      const cards = await Promise.all(rows.map((m) => buildMatchCard(m.id)));
      res.json({ matches: cards.filter(Boolean) });
    } catch (error) {
      console.error('GET /matches failed:', error);
      res.status(500).json({ error: 'Failed to load matches.' });
    }
  });

  router.get('/matches/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const snapshot = await getMatchSnapshot(String(req.params.id));
      if (!snapshot) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      res.json({
        ...snapshot,
        canScore: req.dbUser ? canScoreMatch(req.dbUser, snapshot.match) : false,
      });
    } catch (error) {
      console.error('GET /matches/:id failed:', error);
      res.status(500).json({ error: 'Failed to load match details.' });
    }
  });

  router.get('/matches/:id/scorecard', async (req, res) => {
    try {
      const snapshot = await getMatchSnapshot(String(req.params.id));
      if (!snapshot) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      res.json({ innings: snapshot.innings, evaluation: snapshot.evaluation, playerNames: snapshot.playerNames });
    } catch (error) {
      console.error('GET /matches/:id/scorecard failed:', error);
      res.status(500).json({ error: 'Failed to load scorecard.' });
    }
  });

  router.get('/matches/:id/commentary', async (req, res) => {
    try {
      const rows = await db
        .select()
        .from(commentary)
        .where(eq(commentary.matchId, String(req.params.id)))
        .orderBy(desc(commentary.createdAt))
        .limit(100);
      res.json({ commentary: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load commentary.' });
    }
  });

  router.post('/matches', requireAuth, async (req: AuthRequest, res) => {
    const parsed = createMatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid match data.' });
      return;
    }
    if (parsed.data.teamAId === parsed.data.teamBId) {
      res.status(400).json({ error: 'Team A and Team B must be different teams.' });
      return;
    }
    try {
      const [teamA] = await db.select().from(teams).where(eq(teams.id, parsed.data.teamAId)).limit(1);
      const [teamB] = await db.select().from(teams).where(eq(teams.id, parsed.data.teamBId)).limit(1);
      if (!teamA || !teamB) {
        res.status(404).json({ error: 'One or both teams were not found.' });
        return;
      }
      const ruleset = resolveRuleset(parsed.data.format, parsed.data.oversLimit);
      const title = parsed.data.title?.trim() || `${teamA.name} vs ${teamB.name}`;
      const [created] = await db
        .insert(matches)
        .values({
          title,
          tournamentId: parsed.data.tournamentId ?? null,
          stage: parsed.data.stage,
          groundId: parsed.data.groundId ?? null,
          teamAId: teamA.id,
          teamBId: teamB.id,
          format: parsed.data.format,
          ballType: parsed.data.ballType,
          oversLimit: parsed.data.oversLimit,
          ruleset: ruleset as unknown as Record<string, unknown>,
          status: 'UPCOMING',
          createdById: req.dbUser!.id,
          scorerUserId: req.dbUser!.id,
          scheduledAt: parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : new Date(),
        })
        .returning();

      // Pre-populate playing XI from each team's registered members
      for (const team of [teamA, teamB]) {
        const members = await db
          .select({ playerId: teamMembers.playerId, roleInTeam: teamMembers.roleInTeam })
          .from(teamMembers)
          .where(eq(teamMembers.teamId, team.id))
          .limit(11);
        for (let i = 0; i < members.length; i++) {
          await db
            .insert(playingXI)
            .values({
              matchId: created.id,
              teamId: team.id,
              playerId: members[i].playerId,
              battingOrder: i + 1,
              isCaptain: members[i].roleInTeam === 'CAPTAIN',
              isWicketKeeper: members[i].roleInTeam === 'WICKET_KEEPER',
            })
            .onConflictDoNothing();
        }
      }

      res.status(201).json({ match: created });
    } catch (error) {
      console.error('POST /matches failed:', error);
      res.status(500).json({ error: 'Failed to create match.' });
    }
  });

  router.post('/matches/:id/start', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      tossWinnerId: z.string().uuid(),
      tossDecision: z.enum(['BAT', 'BOWL']),
      strikerId: z.string().uuid(),
      nonStrikerId: z.string().uuid(),
      bowlerId: z.string().uuid(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid match start details.' });
      return;
    }
    try {
      const matchId = String(req.params.id);
      const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      if (!canScoreMatch(req.dbUser, match)) {
        res.status(403).json({ error: 'You are not authorized to score this match.' });
        return;
      }
      const { tossWinnerId, tossDecision, strikerId, nonStrikerId, bowlerId } = parsed.data;
      const battingTeamId =
        tossDecision === 'BAT'
          ? tossWinnerId
          : tossWinnerId === match.teamAId
            ? match.teamBId
            : match.teamAId;
      const bowlingTeamId = battingTeamId === match.teamAId ? match.teamBId : match.teamAId;

      await db.transaction(async (tx) => {
        await tx
          .update(matches)
          .set({
            status: 'LIVE',
            tossWinnerId,
            tossDecision,
            currentInningsNumber: 1,
            startedAt: new Date(),
            stateVersion: match.stateVersion + 1,
            updatedAt: new Date(),
          })
          .where(eq(matches.id, match.id));

        await tx
          .insert(matchInnings)
          .values({
            matchId: match.id,
            inningsNumber: 1,
            battingTeamId,
            bowlingTeamId,
            strikerId,
            nonStrikerId,
            currentBowlerId: bowlerId,
            status: 'IN_PROGRESS',
          })
          .onConflictDoUpdate({
            target: [matchInnings.matchId, matchInnings.inningsNumber],
            set: {
              battingTeamId,
              bowlingTeamId,
              strikerId,
              nonStrikerId,
              currentBowlerId: bowlerId,
              status: 'IN_PROGRESS',
              updatedAt: new Date(),
            },
          });

        await tx.insert(matchEvents).values({
          matchId: match.id,
          sequenceNumber: 1,
          eventType: 'MATCH_STARTED',
          payload: { tossWinnerId, tossDecision, battingTeamId },
          actorUserId: req.dbUser!.id,
        });
      });

      const snapshot = await getMatchSnapshot(matchId);
      io.to(`match:${matchId}`).emit('match:started', snapshot);
      io.to(`match:${matchId}`).emit('match:score_updated', snapshot);
      res.json({ snapshot });
    } catch (error) {
      console.error('POST /matches/:id/start failed:', error);
      res.status(500).json({ error: 'Failed to start match.' });
    }
  });

  router.post('/matches/:id/set-players', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      strikerId: z.string().uuid().optional(),
      nonStrikerId: z.string().uuid().optional(),
      bowlerId: z.string().uuid().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid player selection.' });
      return;
    }
    try {
      const matchId = String(req.params.id);
      const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      if (!canScoreMatch(req.dbUser, match)) {
        res.status(403).json({ error: 'Unauthorized scorer.' });
        return;
      }
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (parsed.data.strikerId) updates.strikerId = parsed.data.strikerId;
      if (parsed.data.nonStrikerId) updates.nonStrikerId = parsed.data.nonStrikerId;
      if (parsed.data.bowlerId) updates.currentBowlerId = parsed.data.bowlerId;

      await db
        .update(matchInnings)
        .set(updates)
        .where(
          and(
            eq(matchInnings.matchId, matchId),
            eq(matchInnings.inningsNumber, match.currentInningsNumber),
          ),
        );
      const snapshot = await getMatchSnapshot(matchId);
      io.to(`match:${matchId}`).emit('match:score_updated', snapshot);
      res.json({ snapshot });
    } catch (error) {
      console.error('POST /matches/:id/set-players failed:', error);
      res.status(500).json({ error: 'Failed to update active players.' });
    }
  });

  router.post('/matches/:id/deliveries', requireAuth, async (req: AuthRequest, res) => {
    const parsed = deliverySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid delivery payload.' });
      return;
    }
    try {
      const matchId = String(req.params.id);
      const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      if (!canScoreMatch(req.dbUser, match)) {
        res.status(403).json({ error: 'You are not authorized to score this match.' });
        return;
      }

      if (
        typeof parsed.data.expectedStateVersion === 'number' &&
        parsed.data.expectedStateVersion !== match.stateVersion
      ) {
        const latest = await getMatchSnapshot(matchId);
        res.status(409).json({
          error: 'Match state conflict detected. Please review the latest server state before syncing.',
          conflict: true,
          serverStateVersion: match.stateVersion,
          snapshot: latest,
        });
        return;
      }

      const result = await recordDeliveryTransactional({
        matchId,
        actorUserId: req.dbUser!.id,
        input: parsed.data,
      });

      if (!result.duplicate && result.snapshot) {
        const room = `match:${matchId}`;
        io.to(room).emit('match:delivery_added', { delivery: result.delivery, stateVersion: result.snapshot.match.stateVersion });
        io.to(room).emit('match:score_updated', result.snapshot);
        if (result.delivery.isWicket) {
          io.to(room).emit('match:wicket', { delivery: result.delivery, snapshot: result.snapshot });
        }
        if (result.overCompleted) {
          io.to(room).emit('match:over_completed', { snapshot: result.snapshot });
        }
        if (result.inningsCompleted) {
          io.to(room).emit('match:innings_completed', { snapshot: result.snapshot });
        }
        if (result.snapshot.match.status === 'COMPLETED') {
          io.to(room).emit('match:result', { resultSummary: result.snapshot.match.resultSummary, snapshot: result.snapshot });
        }
      }

      res.status(result.duplicate ? 200 : 201).json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to record delivery.';
      const status = msg.includes('not allowed') || msg.includes('cannot') || msg.includes('must') || msg.includes('required') ? 400 : 500;
      console.error('POST /matches/:id/deliveries failed:', error);
      res.status(status).json({ error: msg });
    }
  });

  router.post('/matches/:id/undo', requireAuth, async (req: AuthRequest, res) => {
    try {
      const matchId = String(req.params.id);
      const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      if (!canScoreMatch(req.dbUser, match)) {
        res.status(403).json({ error: 'Unauthorized scorer.' });
        return;
      }
      const snapshot = await undoLastDeliveryTransactional({
        matchId,
        actorUserId: req.dbUser!.id,
        reason: typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 200) : undefined,
      });
      io.to(`match:${matchId}`).emit('match:corrected', snapshot);
      io.to(`match:${matchId}`).emit('match:score_updated', snapshot);
      res.json({ snapshot });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Undo failed.';
      res.status(400).json({ error: msg });
    }
  });

  router.post('/matches/:id/end-innings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const matchId = String(req.params.id);
      const snap = await getMatchSnapshot(matchId);
      if (!snap) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      if (!canScoreMatch(req.dbUser, snap.match)) {
        res.status(403).json({ error: 'Unauthorized scorer.' });
        return;
      }
      const currInn = snap.innings.find((i) => i.inningsNumber === snap.match.currentInningsNumber);
      if (!currInn) {
        res.status(400).json({ error: 'No active innings.' });
        return;
      }

      if (currInn.inningsNumber === 1) {
        await db.transaction(async (tx) => {
          await tx
            .update(matchInnings)
            .set({ status: 'COMPLETED', updatedAt: new Date() })
            .where(eq(matchInnings.id, currInn.id));
          await tx
            .insert(matchInnings)
            .values({
              matchId,
              inningsNumber: 2,
              battingTeamId: currInn.bowlingTeamId,
              bowlingTeamId: currInn.battingTeamId,
              targetRuns: currInn.totalRuns + 1,
              status: 'IN_PROGRESS',
            })
            .onConflictDoNothing();
          await tx
            .update(matches)
            .set({ currentInningsNumber: 2, stateVersion: snap.match.stateVersion + 1, updatedAt: new Date() })
            .where(eq(matches.id, matchId));
        });
      } else {
        const evalRes = evaluateMatchResult({
          firstInnings: { ...snap.innings[0], status: 'COMPLETED' },
          secondInnings: { ...currInn, status: 'COMPLETED' },
          teamAId: snap.match.teamAId,
          teamAName: snap.teamA?.name ?? 'Team A',
          teamBName: snap.teamB?.name ?? 'Team B',
          maxWickets: snap.ruleset.maxWickets,
          maxLegalBalls: snap.ruleset.oversPerInnings * snap.ruleset.ballsPerOver,
        });
        await db.transaction(async (tx) => {
          await tx
            .update(matchInnings)
            .set({ status: 'COMPLETED', updatedAt: new Date() })
            .where(eq(matchInnings.id, currInn.id));
          await tx
            .update(matches)
            .set({
              status: 'COMPLETED',
              winnerTeamId: evalRes.winnerTeamId,
              resultSummary: evalRes.summary,
              completedAt: new Date(),
              stateVersion: snap.match.stateVersion + 1,
              updatedAt: new Date(),
            })
            .where(eq(matches.id, matchId));
        });
        await recalculatePostMatchStats(matchId);
      }

      const refreshed = await getMatchSnapshot(matchId);
      io.to(`match:${matchId}`).emit('match:innings_completed', { snapshot: refreshed });
      io.to(`match:${matchId}`).emit('match:score_updated', refreshed);
      if (refreshed?.match.status === 'COMPLETED') {
        io.to(`match:${matchId}`).emit('match:result', { resultSummary: refreshed.match.resultSummary, snapshot: refreshed });
      }
      res.json({ snapshot: refreshed });
    } catch (error) {
      console.error('POST /matches/:id/end-innings failed:', error);
      res.status(500).json({ error: 'Failed to end innings.' });
    }
  });

  // --- RANKINGS & LEADERBOARDS ---
  router.get('/rankings', async (_req, res) => {
    try {
      const topBatters = await db
        .select({ player: players, stats: playerStatistics })
        .from(playerStatistics)
        .innerJoin(players, eq(playerStatistics.playerId, players.id))
        .where(eq(playerStatistics.format, 'ALL'))
        .orderBy(desc(playerStatistics.runs))
        .limit(15);

      const topBowlers = await db
        .select({ player: players, stats: playerStatistics })
        .from(playerStatistics)
        .innerJoin(players, eq(playerStatistics.playerId, players.id))
        .where(eq(playerStatistics.format, 'ALL'))
        .orderBy(desc(playerStatistics.wickets))
        .limit(15);

      const topTeams = await db
        .select({ team: teams, stats: teamStatistics })
        .from(teamStatistics)
        .innerJoin(teams, eq(teamStatistics.teamId, teams.id))
        .orderBy(desc(teamStatistics.wins))
        .limit(10);

      res.json({
        batting: topBatters.map((r) => ({ ...r.player, stats: r.stats })),
        bowling: topBowlers.map((r) => ({ ...r.player, stats: r.stats })),
        teams: topTeams.map((r) => ({ ...r.team, stats: r.stats })),
      });
    } catch (error) {
      console.error('GET /rankings failed:', error);
      res.status(500).json({ error: 'Failed to load rankings.' });
    }
  });

  router.get('/leaderboards', async (_req, res) => {
    res.redirect(307, '/api/v1/rankings');
  });

  // --- REPORTS ---
  router.post('/reports', requireAuth, async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        entityType: z.enum(['MATCH', 'TEAM', 'TOURNAMENT', 'USER']),
        entityId: z.string().min(1).max(100),
        reason: z.string().min(3).max(120),
        details: z.string().max(600).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid report submission.' });
      return;
    }
    try {
      const [created] = await db
        .insert(reports)
        .values({ ...parsed.data, reporterUserId: req.dbUser!.id })
        .returning();
      res.status(201).json({ report: created });
    } catch {
      res.status(500).json({ error: 'Failed to submit report.' });
    }
  });

  // --- ADMIN ---
  router.get('/admin/dashboard', requireAuth, requireRole('ADMIN', 'SUPER_ADMIN'), async (_req, res) => {
    try {
      const [uCount] = await db.select({ count: sql<number>`count(*)::int` }).from(users);
      const [tCount] = await db.select({ count: sql<number>`count(*)::int` }).from(teams);
      const [pCount] = await db.select({ count: sql<number>`count(*)::int` }).from(players);
      const [mCount] = await db.select({ count: sql<number>`count(*)::int` }).from(matches);
      const [liveCount] = await db.select({ count: sql<number>`count(*)::int` }).from(matches).where(eq(matches.status, 'LIVE'));
      const [tourCount] = await db.select({ count: sql<number>`count(*)::int` }).from(tournaments);
      const [openReports] = await db.select({ count: sql<number>`count(*)::int` }).from(reports).where(eq(reports.status, 'OPEN'));

      const recentMatches = await db.select().from(matches).orderBy(desc(matches.updatedAt)).limit(12);
      const recentLogs = await db.select().from(adminLogs).orderBy(desc(adminLogs.createdAt)).limit(20);
      const allTournaments = await db.select().from(tournaments).orderBy(desc(tournaments.createdAt)).limit(12);

      res.json({
        metrics: {
          users: uCount?.count ?? 0,
          teams: tCount?.count ?? 0,
          players: pCount?.count ?? 0,
          matches: mCount?.count ?? 0,
          liveMatches: liveCount?.count ?? 0,
          tournaments: tourCount?.count ?? 0,
          openReports: openReports?.count ?? 0,
        },
        recentMatches,
        recentTournaments: allTournaments,
        recentLogs,
      });
    } catch (error) {
      console.error('GET /admin/dashboard failed:', error);
      res.status(500).json({ error: 'Failed to load admin dashboard.' });
    }
  });

  router.get('/admin/users', requireAuth, requireRole('ADMIN', 'SUPER_ADMIN'), async (_req, res) => {
    try {
      const userRows = await db.select().from(users).orderBy(desc(users.createdAt)).limit(100);
      const userIds = userRows.map((u) => u.id);
      const roleRows = userIds.length
        ? await db
            .select({ userId: userRoles.userId, roleName: roles.name })
            .from(userRoles)
            .innerJoin(roles, eq(userRoles.roleId, roles.id))
            .where(inArray(userRoles.userId, userIds))
        : [];
      const rolesByUser = new Map<string, string[]>();
      for (const rr of roleRows) {
        const list = rolesByUser.get(rr.userId) ?? [];
        list.push(rr.roleName);
        rolesByUser.set(rr.userId, list);
      }
      res.json({
        users: userRows.map((u) => ({
          id: u.id,
          email: u.email,
          displayName: u.displayName,
          isActive: u.isActive,
          createdAt: u.createdAt,
          roles: rolesByUser.get(u.id) ?? [],
        })),
      });
    } catch (error) {
      console.error('GET /admin/users failed:', error);
      res.status(500).json({ error: 'Failed to load users.' });
    }
  });

  router.get('/admin/reports', requireAuth, requireRole('ADMIN', 'SUPER_ADMIN'), async (_req, res) => {
    try {
      const rows = await db.select().from(reports).orderBy(desc(reports.createdAt)).limit(50);
      res.json({ reports: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load reports.' });
    }
  });

  router.patch('/admin/matches/:id/verification', requireAuth, requireRole('ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res) => {
    const parsed = z.object({ isVerified: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification payload.' });
      return;
    }
    try {
      const matchId = String(req.params.id);
      const [updated] = await db
        .update(matches)
        .set({ isVerified: parsed.data.isVerified, updatedAt: new Date() })
        .where(eq(matches.id, matchId))
        .returning();

      await db.insert(adminLogs).values({
        actorUserId: req.dbUser!.id,
        action: parsed.data.isVerified ? 'MATCH_VERIFIED' : 'MATCH_UNVERIFIED',
        targetType: 'MATCH',
        targetId: matchId,
        details: { title: updated?.title },
      });
      res.json({ match: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update match verification.' });
    }
  });

  return router;
}
