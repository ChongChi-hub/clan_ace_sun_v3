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

export type ChatConversationId = 'group' | string;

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
  activeConversationId: ChatConversationId;
  setActiveConversationId: (id: ChatConversationId) => void;
  unreadByRoom: Record<string, number>;
  unreadCount: number;
  loading: boolean;
  sending: boolean;
  sendMessage: (content: string, recipientId?: string | null) => Promise<SendChatMessageResult>;
  markAsRead: () => void;
}

const ChatContext = createContext<ChatContextValue | null>(null);

const INITIAL_MESSAGE_LIMIT = 200;
const LAST_SEEN_HEARTBEAT_MS = 30_000;
const FALLBACK_POLL_MS = 4_000;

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

export function getMessageRoomKey(msg: ChatMessage, selfId: string): string {
  if (!msg.recipient_id) return 'group';
  return msg.sender_id === selfId ? msg.recipient_id : msg.sender_id;
}

function appendUniqueMessage(prev: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  if (prev.some((msg) => msg.id === incoming.id)) {
    return prev;
  }
  return [...prev, incoming];
}

function mergeMessages(prev: ChatMessage[], fetched: ChatMessage[]): ChatMessage[] {
  const map = new Map<string, ChatMessage>();
  for (const msg of prev) map.set(msg.id, msg);
  for (const msg of fetched) map.set(msg.id, msg);
  return Array.from(map.values()).sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

/**
 * Provides real-time BQT chat messages (Group + 1-1 DMs) via Supabase Broadcast + Postgres Changes,
 * online presence tracking, per-room unread counts, and `last_seen_at` heartbeats.
 */
export function ChatProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<StaffPresenceProfile[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(() => new Set());
  const [activeConversationId, setActiveConversationIdState] = useState<ChatConversationId>('group');
  const [unreadByRoom, setUnreadByRoom] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const mountedRef = useRef(true);
  const activeConversationRef = useRef<ChatConversationId>('group');
  const messagesChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const realtimeSubscribedRef = useRef(false);

  const activeProfileId = isActiveStaff(profile) ? profile!.id : null;

  const setActiveConversationId = useCallback((id: ChatConversationId) => {
    activeConversationRef.current = id;
    setActiveConversationIdState(id);
    setUnreadByRoom((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const markAsRead = useCallback(() => {
    const currentRoom = activeConversationRef.current;
    setUnreadByRoom((prev) => {
      if (!prev[currentRoom]) return prev;
      const next = { ...prev };
      delete next[currentRoom];
      return next;
    });
  }, []);

  const updateLastSeen = useCallback(async (userId: string) => {
    try {
      const nowIso = new Date().toISOString();
      // Prefer dedicated staff_presence table (all active BQT can upsert without audit log spam)
      const { error } = await supabase
        .from('staff_presence')
        .upsert({ user_id: userId, last_seen_at: nowIso }, { onConflict: 'user_id' });
      if (error) {
        // Fallback if 0005_staff_presence.sql hasn't been run yet
        await supabase.from('profiles').update({ last_seen_at: nowIso }).eq('id', userId);
      }
      if (messagesChannelRef.current) {
        void messagesChannelRef.current.send({
          type: 'broadcast',
          event: 'presence_ping',
          payload: { user_id: userId, last_seen_at: nowIso },
        });
      }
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
      setUnreadByRoom({});
      setLoading(false);
      return;
    }

    let cancelled = false;
    realtimeSubscribedRef.current = false;
    setLoading(true);

    const handleIncomingMessage = (incoming: ChatMessage | undefined | null) => {
      if (cancelled || !mountedRef.current || !incoming?.id) return;
      // Ignore private DMs not involving current user
      if (
        incoming.recipient_id &&
        incoming.sender_id !== activeProfileId &&
        incoming.recipient_id !== activeProfileId
      ) {
        return;
      }

      let wasNew = false;
      setMessages((prev) => {
        if (prev.some((m) => m.id === incoming.id)) return prev;
        wasNew = true;
        return appendUniqueMessage(prev, incoming);
      });

      // Use a microtask check or compute directly since setMessages updater runs synchronously in React 18+ or queued
      if (incoming.sender_id !== activeProfileId) {
        const roomKey = getMessageRoomKey(incoming, activeProfileId);
        const viewingThisRoom = isCurrentlyOnChatRoute() && activeConversationRef.current === roomKey;
        if (!viewingThisRoom) {
          setUnreadByRoom((prev) => {
            // Only increment if we haven't already seen this message? Note: deduplication happens in setMessages,
            // so guard with a small seen-ids ref if needed.
            void wasNew;
            return {
              ...prev,
              [roomKey]: (prev[roomKey] ?? 0) + 1,
            };
          });
        }
      }
    };

    const seenIncomingIds = new Set<string>();
    const safeHandleIncoming = (incoming: ChatMessage | undefined | null) => {
      if (!incoming?.id || seenIncomingIds.has(incoming.id)) return;
      seenIncomingIds.add(incoming.id);
      if (seenIncomingIds.size > 500) {
        const first = seenIncomingIds.values().next().value;
        if (first) seenIncomingIds.delete(first);
      }
      handleIncomingMessage(incoming);
    };

    const fetchLatestMessages = async () => {
      try {
        const { data, error } = await supabase
          .from('chat_messages')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(INITIAL_MESSAGE_LIMIT);

        if (cancelled || !mountedRef.current || error || !Array.isArray(data)) return;
        const orderedAsc = ([...data] as ChatMessage[]).reverse();
        for (const msg of orderedAsc) {
          seenIncomingIds.add(msg.id);
        }
        setMessages((prev) => mergeMessages(prev, orderedAsc));
      } catch {
        // Ignore polling errors
      }
    };

    const loadInitialData = async () => {
      try {
        const fetchMembersSafe = async (): Promise<
          Array<{ ingame_name: string; clan_role: string; is_active: boolean }>
        > => {
          try {
            const res = await supabase.from('members').select('ingame_name, clan_role, is_active');
            if (res?.error || !Array.isArray(res?.data)) return [];
            return res.data as Array<{ ingame_name: string; clan_role: string; is_active: boolean }>;
          } catch {
            return [];
          }
        };

        const [messagesRes, staffRes, presenceRes, membersList] = await Promise.all([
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
          supabase.from('staff_presence').select('user_id, last_seen_at'),
          fetchMembersSafe(),
        ]);

        if (cancelled || !mountedRef.current) return;

        if (!messagesRes.error && Array.isArray(messagesRes.data)) {
          const orderedAsc = ([...messagesRes.data] as ChatMessage[]).reverse();
          for (const msg of orderedAsc) {
            seenIncomingIds.add(msg.id);
          }
          setMessages(orderedAsc);
        }

        if (!staffRes.error && Array.isArray(staffRes.data)) {
          const presenceMap = new Map<string, string>();
          if (!presenceRes.error && Array.isArray(presenceRes.data)) {
            for (const row of presenceRes.data as Array<{ user_id: string; last_seen_at: string }>) {
              if (row.user_id && row.last_seen_at) {
                presenceMap.set(row.user_id, row.last_seen_at);
              }
            }
          }

          const normalizeName = (s: string) => s.replace(/\s+/g, '').toLowerCase();
          const memberRoleMap = new Map<string, { clan_role: string; is_active: boolean }>();
          for (const m of membersList) {
            memberRoleMap.set(normalizeName(m.ingame_name), {
              clan_role: m.clan_role,
              is_active: m.is_active,
            });
          }

          const mergedStaff = (staffRes.data as StaffPresenceProfile[])
            .filter((item) => {
              if (item.role === 'leader' || item.id === activeProfileId) return true;
              if (memberRoleMap.size === 0) return true;
              const matched = memberRoleMap.get(normalizeName(item.display_name || item.username));
              if (!matched) return true;
              return (
                matched.is_active &&
                (matched.clan_role === 'Leader' ||
                  matched.clan_role === 'Co-Leader' ||
                  matched.clan_role === 'QTV')
              );
            })
            .map((item) => {
              const pSeen = presenceMap.get(item.id);
              if (!pSeen) return item;
              if (!item.last_seen_at) return { ...item, last_seen_at: pSeen };
              return new Date(pSeen).getTime() > new Date(item.last_seen_at).getTime()
                ? { ...item, last_seen_at: pSeen }
                : item;
            });
          setStaffProfiles(mergedStaff);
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

    // Fallback poll ONLY when WebSocket Realtime is not subscribed
    const fallbackPollTimer = setInterval(() => {
      if (!realtimeSubscribedRef.current) {
        void fetchLatestMessages();
      }
    }, FALLBACK_POLL_MS);

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined') {
        if (document.visibilityState === 'hidden') {
          void updateLastSeen(activeProfileId);
        } else if (document.visibilityState === 'visible') {
          void fetchLatestMessages();
        }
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

    const applyLastSeenUpdate = (userId: string, lastSeenIso: string) => {
      if (cancelled || !mountedRef.current || !userId || !lastSeenIso) return;
      setStaffProfiles((prev) =>
        prev.map((item) => {
          if (item.id !== userId) return item;
          if (!item.last_seen_at) return { ...item, last_seen_at: lastSeenIso };
          return new Date(lastSeenIso).getTime() >= new Date(item.last_seen_at).getTime()
            ? { ...item, last_seen_at: lastSeenIso }
            : item;
        })
      );
    };

    const messagesChannel = supabase
      .channel('bqt-chat-messages', {
        config: {
          broadcast: { self: false },
        },
      })
      .on('broadcast', { event: 'new_message' }, ({ payload }) => {
        safeHandleIncoming(payload as ChatMessage | undefined);
      })
      .on('broadcast', { event: 'presence_ping' }, ({ payload }) => {
        const ping = payload as { user_id?: string; last_seen_at?: string } | undefined;
        if (ping?.user_id && ping.last_seen_at) {
          applyLastSeenUpdate(ping.user_id, ping.last_seen_at);
        }
      })
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages' },
        (payload) => {
          safeHandleIncoming(payload.new as ChatMessage | undefined);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'staff_presence' },
        (payload) => {
          const row = payload.new as { user_id?: string; last_seen_at?: string } | undefined;
          if (row?.user_id && row.last_seen_at) {
            applyLastSeenUpdate(row.user_id, row.last_seen_at);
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
      .subscribe((status) => {
        realtimeSubscribedRef.current = status === 'SUBSCRIBED';
      });

    messagesChannelRef.current = messagesChannel;

    let prevOnlineSet = new Set<string>();

    const presenceChannel = supabase.channel('bqt-presence', {
      config: {
        presence: {
          key: activeProfileId,
        },
      },
    });

    presenceChannel
      .on('presence', { event: 'sync' }, () => {
        if (cancelled || !mountedRef.current) return;
        const state = presenceChannel.presenceState();
        const nextSet = new Set(Object.keys(state));
        const nowIso = new Date().toISOString();

        // Any user currently online or who just went offline gets a fresh last_seen_at
        for (const uid of nextSet) {
          applyLastSeenUpdate(uid, nowIso);
        }
        for (const prevUid of prevOnlineSet) {
          if (!nextSet.has(prevUid)) {
            applyLastSeenUpdate(prevUid, nowIso);
          }
        }

        prevOnlineSet = nextSet;
        setOnlineUserIds(nextSet);
      })
      .on('presence', { event: 'leave' }, ({ key }) => {
        if (cancelled || !mountedRef.current || !key) return;
        applyLastSeenUpdate(String(key), new Date().toISOString());
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED' && !cancelled) {
          await presenceChannel.track({
            user_id: activeProfileId,
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      cancelled = true;
      realtimeSubscribedRef.current = false;
      messagesChannelRef.current = null;
      clearInterval(heartbeatTimer);
      clearInterval(fallbackPollTimer);

      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handlePageExit);
        window.removeEventListener('beforeunload', handlePageExit);
      }

      if (typeof supabase.removeChannel === 'function') {
        void supabase.removeChannel(messagesChannel);
        void supabase.removeChannel(presenceChannel);
      }
    };
  }, [activeProfileId, updateLastSeen]);

  const sendMessage = useCallback(
    async (rawContent: string, recipientId?: string | null): Promise<SendChatMessageResult> => {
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

      const normalizedRecipient = recipientId && recipientId !== 'group' ? recipientId : null;

      setSending(true);
      try {
        const insertPayload: Record<string, unknown> = {
          sender_id: profile.id,
          sender_name: profile.display_name || profile.username,
          sender_role: profile.role,
          content: trimmed,
        };
        if (normalizedRecipient) {
          insertPayload.recipient_id = normalizedRecipient;
        }

        const { data, error } = await supabase
          .from('chat_messages')
          .insert(insertPayload)
          .select('*')
          .single();

        if (error) {
          if (normalizedRecipient && error.message?.includes('recipient_id')) {
            return {
              error:
                'Chức năng nhắn riêng cần chạy migration 0004_chat_direct_messages.sql trên Supabase.',
            };
          }
          return { error: error.message || 'Không thể gửi tin nhắn.' };
        }

        if (data && mountedRef.current) {
          const inserted = data as ChatMessage;
          setMessages((prev) => appendUniqueMessage(prev, inserted));

          if (messagesChannelRef.current) {
            void messagesChannelRef.current.send({
              type: 'broadcast',
              event: 'new_message',
              payload: inserted,
            });
          }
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

  const unreadCount = useMemo(
    () => Object.values(unreadByRoom).reduce((sum, n) => sum + n, 0),
    [unreadByRoom]
  );

  const value = useMemo<ChatContextValue>(
    () => ({
      messages,
      staffProfiles,
      onlineUserIds,
      activeConversationId,
      setActiveConversationId,
      unreadByRoom,
      unreadCount,
      loading,
      sending,
      sendMessage,
      markAsRead,
    }),
    [
      messages,
      staffProfiles,
      onlineUserIds,
      activeConversationId,
      setActiveConversationId,
      unreadByRoom,
      unreadCount,
      loading,
      sending,
      sendMessage,
      markAsRead,
    ]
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
