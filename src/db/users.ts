import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { roles, userProfiles, userRoles, users } from './schema.ts';

const SUPER_ADMIN_EMAILS = new Set(['hembramsandip990@gmail.com']);

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string,
  avatarUrl?: string,
) {
  try {
    const safeEmail = (email || `${uid}@play11.local`).toLowerCase();
    const safeName = displayName?.trim() || safeEmail.split('@')[0] || 'Cricket Player';

    const [user] = await db
      .insert(users)
      .values({
        uid,
        email: safeEmail,
        displayName: safeName,
        avatarUrl: avatarUrl || null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: safeEmail,
          displayName: safeName,
          avatarUrl: avatarUrl || null,
          updatedAt: new Date(),
        },
      })
      .returning();

    const existingProfile = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, user.id))
      .limit(1);

    if (existingProfile.length === 0) {
      const baseUsername =
        safeEmail
          .split('@')[0]
          .replace(/[^a-z0-9_]/gi, '')
          .toLowerCase()
          .slice(0, 16) || 'player';
      const uniqueUsername = `${baseUsername}_${user.id.slice(0, 6)}`;
      await db
        .insert(userProfiles)
        .values({
          userId: user.id,
          fullName: safeName,
          username: uniqueUsername,
          city: 'Mumbai',
          district: 'Mumbai Suburban',
          state: 'Maharashtra',
        })
        .onConflictDoNothing();
    }

    const assignedRoles = await ensureUserRoles(user.id, safeEmail);
    return { user, roles: assignedRoles };
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function ensureUserRoles(userId: string, email: string): Promise<string[]> {
  const roleDefinitions = [
    { name: 'USER', description: 'Standard PLAY11 community player' },
    { name: 'SCORER', description: 'Authorized match scorer' },
    { name: 'ORGANIZER', description: 'Tournament organizer' },
    { name: 'ADMIN', description: 'Platform moderator' },
    { name: 'SUPER_ADMIN', description: 'Full platform administrator' },
  ];

  for (const r of roleDefinitions) {
    await db.insert(roles).values(r).onConflictDoNothing();
  }

  const allRoles = await db.select().from(roles);
  const roleByName = new Map(allRoles.map((r) => [r.name, r.id]));

  const desired = ['USER', 'SCORER', 'ORGANIZER'];
  if (SUPER_ADMIN_EMAILS.has(email.toLowerCase())) {
    desired.push('ADMIN', 'SUPER_ADMIN');
  }

  for (const roleName of desired) {
    const roleId = roleByName.get(roleName);
    if (roleId) {
      await db
        .insert(userRoles)
        .values({ userId, roleId })
        .onConflictDoNothing();
    }
  }

  const rows = await db
    .select({ name: roles.name })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId));

  return rows.map((r) => r.name);
}

export async function getUserRolesByUserId(userId: string): Promise<string[]> {
  const rows = await db
    .select({ name: roles.name })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId));
  return rows.map((r) => r.name);
}
