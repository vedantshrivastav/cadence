import { createContext, use, useCallback, useEffect, useRef, useState, type PropsWithChildren } from 'react';

import { setAuthToken, setUnauthorizedHandler } from '@/lib/api';
import { googleSignOut } from '@/lib/googleAuth';
import { firebaseSignOut } from '@/lib/phoneAuth';
import { registerForPush, unregisterPush } from '@/lib/push';
import { tokenStorage } from '@/lib/storage';
import { authService } from '@/services/auth';
import type { AuthResponse, Subscription, User } from '@/types/api';

interface SessionValue {
  /** True while the saved token is being checked on app start (splash screen stays up). */
  isLoading: boolean;
  user: User | null;
  subscriptions: Subscription[];
  isSignedIn: boolean;
  needsPhoneVerification: boolean;
  isAdmin: boolean;
  /** Call with the backend's response after Google sign-in. */
  signIn: (res: AuthResponse) => Promise<void>;
  /** Call after phone OTP verification / profile edits / payments to refresh user + subscriptions. */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession() {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used inside <SessionProvider>');
  return value;
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [isLoading, setIsLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);

  // Guards against re-entry: a 401 while clearing the push token would call signOut again.
  const signingOut = useRef(false);
  const signOut = useCallback(async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    try {
      await unregisterPush();
      setAuthToken(null);
      setUser(null);
      setSubscriptions([]);
      await Promise.all([tokenStorage.clear(), googleSignOut(), firebaseSignOut()]);
    } finally {
      signingOut.current = false;
    }
  }, []);

  const refresh = useCallback(async () => {
    const me = await authService.me();
    setUser(me.user);
    setSubscriptions(me.subscriptions);
  }, []);

  // Restore session on app start.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      signOut();
    });
    (async () => {
      try {
        const token = await tokenStorage.get();
        if (token) {
          setAuthToken(token);
          await refresh();
        }
      } catch {
        await signOut();
      } finally {
        setIsLoading(false);
      }
    })();
    return () => setUnauthorizedHandler(null);
  }, [refresh, signOut]);

  // Class reminders: students with a verified phone (the ones who can have classes) register this device.
  const pushUserId = user?.role === 'student' && user.phoneVerified ? user.id : null;
  useEffect(() => {
    if (!pushUserId) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    registerForPush().then(stop => {
      if (cancelled) stop();
      else cleanup = stop;
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [pushUserId]);

  const signIn = useCallback(async (res: AuthResponse) => {
    setAuthToken(res.token);
    await tokenStorage.set(res.token);
    setUser(res.user);
    setSubscriptions(res.subscriptions);
  }, []);

  const value: SessionValue = {
    isLoading,
    user,
    subscriptions,
    isSignedIn: user !== null,
    needsPhoneVerification: user?.role === 'student' && !user.phoneVerified,
    isAdmin: user?.role === 'admin',
    signIn,
    refresh,
    signOut,
  };

  return <SessionContext value={value}>{children}</SessionContext>;
}
