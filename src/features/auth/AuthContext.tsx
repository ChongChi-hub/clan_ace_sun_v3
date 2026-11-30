import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { normalizeUsername, usernameToSyntheticEmail } from '../../lib/format';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import type { Profile } from '../../types/database';

export interface AuthActionResult {
  error: string | null;
  needsApproval?: boolean;
}

export interface SignUpInput {
  username: string;
  displayName: string;
  password: string;
}

export interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  isConfigured: boolean;
  signIn: (username: string, password: string) => Promise<AuthActionResult>;
  signUp: (input: SignUpInput) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<Profile | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapAuthErrorMessage(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Tên đăng nhập hoặc mật khẩu không đúng.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Tên đăng nhập này đã được đăng ký.';
  }
  if (lower.includes('password should be at least')) {
    return 'Mật khẩu phải có ít nhất 6 ký tự.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Tài khoản chưa được xác nhận. Vui lòng liên hệ Leader.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Không thể kết nối tới Supabase. Vui lòng kiểm tra cấu hình mạng hoặc biến môi trường.';
  }
  return rawMessage || 'Đã có lỗi xảy ra. Vui lòng thử lại.';
}

/** Provides Supabase authentication state, staff profile hydration, and username-based auth actions. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  const mountedRef = useRef(true);
  const seqRef = useRef(0);

  const fetchProfile = useCallback(async (userId: string): Promise<Profile | null> => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        return null;
      }
      return (data as Profile | null) ?? null;
    } catch {
      return null;
    }
  }, []);

  const hydrateSession = useCallback(
    async (nextSession: Session | null) => {
      const seq = ++seqRef.current;
      if (!mountedRef.current) return;

      if (!nextSession?.user) {
        setSession(nextSession);
        setProfile(null);
        setLoading(false);
        return;
      }

      const nextProfile = await fetchProfile(nextSession.user.id);
      if (!mountedRef.current || seq !== seqRef.current) return;

      setSession(nextSession);
      setProfile(nextProfile);
      setLoading(false);
    },
    [fetchProfile]
  );

  useEffect(() => {
    mountedRef.current = true;
    if (!isSupabaseConfigured) {
      setLoading(false);
      return () => {
        mountedRef.current = false;
      };
    }

    const init = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        await hydrateSession(data.session ?? null);
      } catch {
        if (mountedRef.current) {
          setSession(null);
          setProfile(null);
          setLoading(false);
        }
      }
    };

    void init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      void hydrateSession(nextSession ?? null);
    });

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, [hydrateSession]);

  const signIn = useCallback(
    async (rawUsername: string, password: string): Promise<AuthActionResult> => {
      const normalized = normalizeUsername(rawUsername);
      if (!normalized.valid) {
        return { error: normalized.error ?? 'Tên đăng nhập không hợp lệ.' };
      }
      if (!password) {
        return { error: 'Vui lòng nhập mật khẩu.' };
      }

      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: usernameToSyntheticEmail(normalized.value),
          password,
        });

        if (error) {
          return { error: mapAuthErrorMessage(error.message) };
        }

        await hydrateSession(data.session ?? null);
        return { error: null };
      } catch (err) {
        const message = err instanceof Error ? err.message : '';
        return { error: mapAuthErrorMessage(message) };
      }
    },
    [hydrateSession]
  );

  const signUp = useCallback(
    async ({ username, displayName, password }: SignUpInput): Promise<AuthActionResult> => {
      const normalized = normalizeUsername(username);
      if (!normalized.valid) {
        return { error: normalized.error ?? 'Tên đăng nhập không hợp lệ.' };
      }

      const trimmedDisplay = displayName.trim();
      if (trimmedDisplay.length < 2) {
        return { error: 'Tên hiển thị phải có ít nhất 2 ký tự.' };
      }

      if (password.length < 6) {
        return { error: 'Mật khẩu phải có ít nhất 6 ký tự.' };
      }

      try {
        const { data, error } = await supabase.auth.signUp({
          email: usernameToSyntheticEmail(normalized.value),
          password,
          options: {
            data: {
              username: normalized.value,
              display_name: trimmedDisplay,
            },
          },
        });

        if (error) {
          return { error: mapAuthErrorMessage(error.message) };
        }

        if (data.session) {
          await hydrateSession(data.session);
        }

        return { error: null, needsApproval: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : '';
        return { error: mapAuthErrorMessage(message) };
      }
    },
    [hydrateSession]
  );

  const signOut = useCallback(async () => {
    try {
      await supabase.auth.signOut();
    } finally {
      seqRef.current += 1;
      if (mountedRef.current) {
        setSession(null);
        setProfile(null);
        setLoading(false);
      }
    }
  }, []);

  const refreshProfile = useCallback(async (): Promise<Profile | null> => {
    if (!session?.user) {
      setProfile(null);
      return null;
    }
    const fresh = await fetchProfile(session.user.id);
    if (mountedRef.current) {
      setProfile(fresh);
    }
    return fresh;
  }, [fetchProfile, session]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      loading,
      isConfigured: isSupabaseConfigured,
      signIn,
      signUp,
      signOut,
      refreshProfile,
    }),
    [session, profile, loading, signIn, signUp, signOut, refreshProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
