import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as fbSignOut, type User } from 'firebase/auth';
import { ALLOWED_EMAILS, IS_ALLOWLIST_CONFIGURED } from '@/src/lib/constants';
import { auth, googleProvider } from '@/src/lib/firebase';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  isAllowed: boolean;
  authError: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const isAllowed = useMemo(() => {
    if (!user) return false;
    if (!IS_ALLOWLIST_CONFIGURED) return true;
    const email = (user.email || '').trim().toLowerCase();
    return Boolean(email) && user.emailVerified && ALLOWED_EMAILS.includes(email);
  }, [user]);

  const signIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in popup was closed before finishing.');
      } else if (msg.includes('popup-blocked')) {
        setAuthError('Popup was blocked by your browser. Please allow popups for this site.');
      } else {
        setAuthError(msg);
      }
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    await fbSignOut(auth);
  }, []);

  const value = useMemo(
    () => ({ user, authReady, isAllowed, authError, signIn, signOut }),
    [user, authReady, isAllowed, authError, signIn, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
