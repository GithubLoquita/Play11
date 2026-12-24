import { useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, logOut } from '../lib/firebase.ts';
import { api } from '../lib/api.ts';

export interface AppUser {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  roles: string[];
}

export function useAuth() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncUser = useCallback(async (user: User | null) => {
    setFirebaseUser(user);
    if (!user) {
      setAppUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api.getMe();
      setAppUser(me.user);
      setAuthError(null);
    } catch (err) {
      console.error('Failed to sync account profile:', err);
      setAuthError(err instanceof Error ? err.message : 'Unable to verify account.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      void syncUser(user);
    });
    return () => unsub();
  }, [syncUser]);

  const signIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled or failed.';
      setAuthError(msg);
    }
  };

  const signOutUser = async () => {
    await logOut();
    setAppUser(null);
  };

  return {
    firebaseUser,
    appUser,
    loading,
    authError,
    isAdmin: !!appUser && (appUser.roles.includes('ADMIN') || appUser.roles.includes('SUPER_ADMIN')),
    signIn,
    signOut: signOutUser,
    refreshUser: () => syncUser(auth.currentUser),
  };
}
