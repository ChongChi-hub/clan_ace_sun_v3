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
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import type { ChatMessage, Profile, UserRole } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { isActiveStaff } from '../auth/permissions';

export interface StaffPresenceProfile {
  id: string;
  username: string;
  display_name: string;
  role: UserRole;
  last_seen_at: string | null;
}

export interface SendChatMessageResult {
  error: string | null;
}

export interface ChatContextValue {
  messages: ChatMessage[];
  staffProfiles: StaffPresenceProfile[];
  onlineUserIds: Set<string>;
  unreadCount: number;
  loading: boolean;
  sending: boolean;
  sendMessage: (content: string) => Promise<SendChatMessageResult>;
  markAsRead: () => void;
}

const ChatContext = createContext<ChatContextValue | null>(null);

const INITIAL_MESSAGE_LIMIT = 150;
const LAST_SEEN_HEARTBEAT_MS = 30_000;

function isCurrentlyOnChatRoute(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const hash = window.location.hash ?? '';
  const pathname = window.location.pathname ?? '';
  return (
    hash === '#/chat' ||
    hash.startsWith('#/chat/') ||
    hash.startsWith('#/chat?') ||
    pathname === '/chat' ||
    pathname.startsWith('/chat/')
  );
}

function appendUniqueMessage(prev: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  if (prev.some((msg) => msg.id === incoming.id)) {
    return prev;
  }
  return [...prev, incoming];
}

/**
 * Provides real-time BQT chat messages, online presence tracking, unread count,
 * and automatic `last_seen_at` heartbeats for active staff.
 */
export function ChatProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<StaffPresenceProfile[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(() => new Set());
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const mountedRef = useRef(true);
  const activeProfileId = isActiveStaff(profile) ? profile!.id : null;

  const markAsRead = useCallback(() => {
    setUnreadCount(0);
  }, []);

  const updateLastSeen = useCallback(async (userId: string) => {
    try {
      const nowIso = new Date().toISOString();
      await supabase.from('profiles').update({ last_seen_at: nowIso }).eq('id', userId);
    } catch {
      // Best-effort heartbeat; ignore transient network errors.
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!activeProfileId || !isSupabaseConfigured || typeof supabase.channel !== 'function') {
      setMessages([]);
      setStaffProfiles([]);
      setOnlineUserIds(new Set());
      setUnreadCount(0);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const loadInitialData = async () => {
      try {
        const [messagesRes, staffRes] = await Promise.all([
          supabase
            .from('chat_messages')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(INITIAL_MESSAGE_LIMIT),
          supabase
            .from('profiles')
            .select('id, username, display_name, role, last_seen_at')
            .eq('status', 'active')
            .order('display_name', { ascending: true }),
        ]);

        if (cancelled || !mountedRef.current) return;

        if (!messagesRes.error && Array.isArray(messagesRes.data)) {
          const orderedAsc = ([...messagesRes.data] as ChatMessage[]).reverse();
          setMessages(orderedAsc);
        }

        if (!staffRes.error && Array.isArray(staffRes.data)) {
          setStaffProfiles(staffRes.data as StaffPresenceProfile[]);
        }
      } catch {
        // Ignore query errors when table is not migrated yet or mocked in tests.
      } finally {
        if (!cancelled && mountedRef.current) {
          setLoading(false);
        }
      }
    };

    void loadInitialData();
    void updateLastSeen(activeProfileId);

    const heartbeatTimer = setInterval(() => {
      void updateLastSeen(activeProfileId);
    }, LAST_SEEN_HEARTBEAT_MS);

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        void updateLastSeen(activeProfileId);
      }
    };

    const handlePageExit = () => {
      void updateLastSeen(activeProfileId);
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', handlePageExit);
      window.addEventListener('beforeunload', handlePageExit);
    }

    let messagesChannel: ReturnType<typeof supabase.channel> | null = null;
    let presenceChannel: ReturnType<typeof supabase.channel> | null = null;

    if (typeof supabase.channel === 'function') {
      messagesChannel = supabase
        .channel('bqt-chat-messages')
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'chat_messages' },
          (payload) => {
            if (cancelled || !mountedRef.current) return;
            const incoming = payload.new as ChatMessage | undefined;
            if (!incoming?.id) return;

            setMessages((prev) => appendUniqueMessage(prev, incoming));

            if (incoming.sender_id !== activeProfileId && !isCurrentlyOnChatRoute()) {
              setUnreadCount((prev) => prev + 1);
            }
          }
        )
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'profiles' },
          (payload) => {
            if (cancelled || !mountedRef.current) return;
            const updated = payload.new as Partial<Profile> | undefined;
            if (!updated?.id) return;

            setStaffProfiles((prev) => {
              const exists = prev.some((item) => item.id === updated.id);
              if (updated.status && updated.status !== 'active') {
                return prev.filter((item) => item.id !== updated.id);
              }
              if (!exists) {
                return prev;
              }
              return prev.map((item) =>
                item.id === updated.id
                  ? {
                      ...item,
                      username: updated.username ?? item.username,
                      display_name: updated.display_name ?? item.display_name,
                      role: updated.role ?? item.role,
                      last_seen_at:
                        updated.last_seen_at !== undefined ? updated.last_seen_at : item.last_seen_at,
                    }
                  : item
              );
            });
          }
        )
        .subscribe();

      presenceChannel = supabase.channel('bqt-presence', {
        config: {
          presence: {
            key: activeProfileId,
          },
        },
      });

      presenceChannel
        .on('presence', { event: 'sync' }, () => {
          if (cancelled || !mountedRef.current || !presenceChannel) return;
          const state = presenceChannel.presenceState();
          setOnlineUserIds(new Set(Object.keys(state)));
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED' && presenceChannel && !cancelled) {
            await presenceChannel.track({
              user_id: activeProfileId,
              online_at: new Date().toISOString(),
            });
          }
        });
    }

    return () => {
      cancelled = true;
      clearInterval(heartbeatTimer);

      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handlePageExit);
        window.removeEventListener('beforeunload', handlePageExit);
      }

      if (typeof supabase.removeChannel === 'function') {
        if (messagesChannel) {
          void supabase.removeChannel(messagesChannel);
        }
        if (presenceChannel) {
          void supabase.removeChannel(presenceChannel);
        }
      }
    };
  }, [activeProfileId, updateLastSeen]);

  const sendMessage = useCallback(
    async (rawContent: string): Promise<SendChatMessageResult> => {
      const trimmed = rawContent.trim();
      if (!trimmed) {
        return { error: 'Vui lòng nhập nội dung tin nhắn.' };
      }

      if (!profile || !isActiveStaff(profile)) {
        return { error: 'Bạn cần đăng nhập tài khoản BQT đang hoạt động để gửi tin nhắn.' };
      }

      if (!isSupabaseConfigured) {
        return { error: 'Supabase chưa được cấu hình.' };
      }

      setSending(true);
      try {
        const { data, error } = await supabase
          .from('chat_messages')
          .insert({
            sender_id: profile.id,
            sender_name: profile.display_name || profile.username,
            sender_role: profile.role,
            content: trimmed,
          })
          .select('*')
          .single();

        if (error) {
          return { error: error.message || 'Không thể gửi tin nhắn.' };
        }

        if (data && mountedRef.current) {
          setMessages((prev) => appendUniqueMessage(prev, data as ChatMessage));
        }

        return { error: null };
      } catch (err) {
        return { error: err instanceof Error ? err.message : 'Không thể gửi tin nhắn.' };
      } finally {
        if (mountedRef.current) {
          setSending(false);
        }
      }
    },
    [profile]
  );

  const value = useMemo<ChatContextValue>(
    () => ({
      messages,
      staffProfiles,
      onlineUserIds,
      unreadCount,
      loading,
      sending,
      sendMessage,
      markAsRead,
    }),
    [messages, staffProfiles, onlineUserIds, unreadCount, loading, sending, sendMessage, markAsRead]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) {
    throw new Error('useChat must be used within ChatProvider');
  }
  return ctx;
}
