import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import { ALLOWED_EMAILS, IS_ALLOWLIST_CONFIGURED } from '@/src/lib/constants';
import { auth, googleProvider } from '@/src/lib/firebase';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  isAllowed: boolean;
  authError: string | null;
  youtubeAccessToken: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  connectYouTubeAnalytics: () => Promise<string | null>;
  clearYouTubeAccessToken: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [youtubeAccessToken, setYoutubeAccessToken] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setYoutubeAccessToken(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const isAllowed = useMemo(() => {
    if (!user) return false;
    const email = (user.email || '').trim().toLowerCase();
    if (!email || !user.emailVerified) return false;
    if (!IS_ALLOWLIST_CONFIGURED) return true;
    return ALLOWED_EMAILS.includes(email);
  }, [user]);

  const signIn = useCallback(async () => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      if (cred?.accessToken) {
        setYoutubeAccessToken(cred.accessToken);
      }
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

  const connectYouTubeAnalytics = useCallback(async (): Promise<string | null> => {
    setAuthError(null);
    const result = await signInWithPopup(auth, googleProvider);
    const cred = GoogleAuthProvider.credentialFromResult(result);
    const token = cred?.accessToken || null;
    setYoutubeAccessToken(token);
    return token;
  }, []);

  const clearYouTubeAccessToken = useCallback(() => {
    setYoutubeAccessToken(null);
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    setYoutubeAccessToken(null);
    await fbSignOut(auth);
  }, []);

  const value = useMemo(
    () => ({
      user,
      authReady,
      isAllowed,
      authError,
      youtubeAccessToken,
      signIn,
      signOut,
      connectYouTubeAnalytics,
      clearYouTubeAccessToken,
    }),
    [
      user,
      authReady,
      isAllowed,
      authError,
      youtubeAccessToken,
      signIn,
      signOut,
      connectYouTubeAnalytics,
      clearYouTubeAccessToken,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
