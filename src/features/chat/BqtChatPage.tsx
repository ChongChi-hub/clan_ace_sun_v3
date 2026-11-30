import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ChevronDown, ChevronUp, MessageSquare, Send, Users } from 'lucide-react';
import { Badge, type BadgeVariant } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { cn } from '../../lib/cn';
import type { UserRole } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { useChat, type StaffPresenceProfile } from './ChatContext';
import { formatChatTimestamp, formatPresenceStatus } from './chat-utils';

const ROLE_LABELS: Record<string, string> = {
  leader: 'Leader',
  co_leader: 'Co-Leader',
  qtv: 'QTV',
};

const ROLE_BADGE_VARIANTS: Record<string, BadgeVariant> = {
  leader: 'warning',
  co_leader: 'cobalt',
  qtv: 'neutral',
};

const ROLE_SORT_ORDER: Record<UserRole, number> = {
  leader: 0,
  co_leader: 1,
  qtv: 2,
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getRoleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

function getRoleBadgeVariant(role: string): BadgeVariant {
  return ROLE_BADGE_VARIANTS[role] ?? 'neutral';
}

function MemberPresenceRow({
  member,
  isOnline,
  isSelf,
  now,
}: {
  member: StaffPresenceProfile;
  isOnline: boolean;
  isSelf: boolean;
  now: Date;
}) {
  const statusText = formatPresenceStatus(isOnline, member.last_seen_at, now);

  return (
    <div className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-[var(--bg-elevated)]/70">
      <div className="relative shrink-0">
        <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs font-semibold text-[var(--text-primary)]">
          {getInitials(member.display_name || member.username)}
        </div>
        <span
          aria-label={isOnline ? 'Đang hoạt động' : 'Offline'}
          className={cn(
            'absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--bg-surface)]',
            isOnline ? 'bg-[var(--status-paid)]' : 'bg-[var(--text-muted)]/50'
          )}
        />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium text-[var(--text-primary)]">
            {member.display_name || member.username}
          </span>
          {isSelf && (
            <span className="text-[11px] font-medium text-[var(--brand-amber)]">(Bạn)</span>
          )}
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          <Badge variant={getRoleBadgeVariant(member.role)} className="px-1.5 py-0 text-[10px]">
            {getRoleLabel(member.role)}
          </Badge>
          <span
            className={cn(
              'truncate text-xs',
              isOnline ? 'font-medium text-[var(--status-paid)]' : 'text-[var(--text-muted)]'
            )}
          >
            {statusText}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Real-time Messenger-style internal chat page for active BQT staff (`/chat`).
 */
export function BqtChatPage() {
  const { profile } = useAuth();
  const { messages, staffProfiles, onlineUserIds, loading, sending, sendMessage, markAsRead } =
    useChat();
  const { toast } = useToast();

  const [draft, setDraft] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [mobileRosterOpen, setMobileRosterOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const initialScrollDoneRef = useRef(false);

  // Refresh relative timestamps ("vài giây trước", "5 phút trước", etc.) every 15s
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 15_000);
    return () => clearInterval(timer);
  }, []);

  // Clear unread badge on mount and whenever new messages arrive while viewing /chat
  useEffect(() => {
    markAsRead();
  }, [markAsRead, messages.length]);

  // Auto-scroll to the latest message
  useEffect(() => {
    const el = messagesEndRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: initialScrollDoneRef.current ? 'smooth' : 'auto' });
      initialScrollDoneRef.current = true;
    }
  }, [messages.length]);

  const sortedStaff = useMemo(() => {
    return [...staffProfiles].sort((a, b) => {
      const aOnline = onlineUserIds.has(a.id) || a.id === profile?.id;
      const bOnline = onlineUserIds.has(b.id) || b.id === profile?.id;
      if (aOnline !== bOnline) return aOnline ? -1 : 1;
      const roleDiff = (ROLE_SORT_ORDER[a.role] ?? 9) - (ROLE_SORT_ORDER[b.role] ?? 9);
      if (roleDiff !== 0) return roleDiff;
      return (a.display_name || a.username).localeCompare(b.display_name || b.username, 'vi');
    });
  }, [staffProfiles, onlineUserIds, profile?.id]);

  const onlineCount = useMemo(() => {
    return sortedStaff.filter((m) => onlineUserIds.has(m.id) || m.id === profile?.id).length;
  }, [sortedStaff, onlineUserIds, profile?.id]);

  const handleSend = async () => {
    const trimmed = draft.trim();
    if (!trimmed || sending) return;

    const currentDraft = draft;
    setDraft('');
    const result = await sendMessage(trimmed);
    if (result.error) {
      setDraft(currentDraft);
      toast({
        title: 'Gửi tin nhắn thất bại',
        description: result.error,
        variant: 'error',
      });
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void handleSend();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[480px] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm">
      {/* Desktop Left Sidebar — BQT Member Presence */}
      <aside className="hidden w-72 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] md:flex lg:w-80">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3.5">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--brand-amber)]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Thành viên BQT</h2>
          </div>
          <Badge variant="success">
            {onlineCount}/{sortedStaff.length} online
          </Badge>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {sortedStaff.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
              Chưa có thành viên BQT nào.
            </p>
          ) : (
            sortedStaff.map((member) => {
              const isSelf = member.id === profile?.id;
              const isOnline = onlineUserIds.has(member.id) || isSelf;
              return (
                <MemberPresenceRow
                  key={member.id}
                  member={member}
                  isOnline={isOnline}
                  isSelf={isSelf}
                  now={now}
                />
              );
            })
          )}
        </div>
      </aside>

      {/* Main Chat Thread */}
      <section className="flex min-w-0 flex-1 flex-col bg-[var(--bg-canvas)]/40">
        {/* Chat Header */}
        <header className="flex flex-col border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--brand-amber)]/15 text-[var(--brand-amber)]">
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-sm font-semibold text-[var(--text-primary)] sm:text-base">
                  Chat nội bộ BQT
                </h1>
                <p className="text-xs text-[var(--text-muted)]">
                  {onlineCount} thành viên đang hoạt động
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="md:hidden"
              onClick={() => setMobileRosterOpen((prev) => !prev)}
              aria-expanded={mobileRosterOpen}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>BQT ({onlineCount})</span>
              {mobileRosterOpen ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </Button>
          </div>

          {/* Mobile Horizontal Presence Strip / Collapsible List */}
          <div className="border-t border-[var(--border-subtle)] px-3 py-2 md:hidden">
            {mobileRosterOpen ? (
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {sortedStaff.map((member) => {
                  const isSelf = member.id === profile?.id;
                  const isOnline = onlineUserIds.has(member.id) || isSelf;
                  return (
                    <MemberPresenceRow
                      key={member.id}
                      member={member}
                      isOnline={isOnline}
                      isSelf={isSelf}
                      now={now}
                    />
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                {sortedStaff.map((member) => {
                  const isSelf = member.id === profile?.id;
                  const isOnline = onlineUserIds.has(member.id) || isSelf;
                  return (
                    <div
                      key={member.id}
                      className="flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs"
                      title={formatPresenceStatus(isOnline, member.last_seen_at, now)}
                    >
                      <span
                        className={cn(
                          'h-2 w-2 rounded-full',
                          isOnline ? 'bg-[var(--status-paid)]' : 'bg-[var(--text-muted)]/50'
                        )}
                      />
                      <span className="max-w-[110px] truncate font-medium text-[var(--text-primary)]">
                        {member.display_name || member.username}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </header>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
          {loading && messages.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">
              Đang tải tin nhắn...
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <MessageSquare className="h-8 w-8 text-[var(--text-muted)]/60" aria-hidden="true" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Chưa có tin nhắn nào
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Hãy gửi tin nhắn đầu tiên để trao đổi cùng BQT CLAN ACE SUN.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isOwn = msg.sender_id === profile?.id;
              const formattedTime = formatChatTimestamp(msg.created_at, now);

              if (isOwn) {
                return (
                  <div key={msg.id} className="flex flex-col items-end">
                    <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-[var(--brand-amber)] px-3.5 py-2.5 text-sm text-[var(--on-accent)] shadow-sm sm:max-w-[70%]">
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    </div>
                    <span className="mt-1 px-1 text-[11px] text-[var(--text-muted)]">
                      {formattedTime}
                    </span>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex flex-col items-start">
                  <div className="mb-1 flex items-center gap-1.5 px-1">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {msg.sender_name}
                    </span>
                    <Badge
                      variant={getRoleBadgeVariant(msg.sender_role)}
                      className="px-1.5 py-0 text-[10px]"
                    >
                      {getRoleLabel(msg.sender_role)}
                    </Badge>
                  </div>
                  <div className="max-w-[80%] rounded-2xl rounded-bl-sm border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] shadow-sm sm:max-w-[70%]">
                    <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                  </div>
                  <span className="mt-1 px-1 text-[11px] text-[var(--text-muted)]">
                    {formattedTime}
                  </span>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Message Composer */}
        <form
          onSubmit={handleSubmit}
          className="flex items-end gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
        >
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Nhập tin nhắn cho BQT... (Enter để gửi)"
            aria-label="Nội dung tin nhắn"
            rows={1}
            disabled={sending}
            className="min-h-[42px] max-h-28 flex-1 resize-none rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--input-focus-border)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />
          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={sending}
            disabled={!draft.trim() || sending}
            aria-label="Gửi tin nhắn"
            className="h-[42px] shrink-0 rounded-xl px-4"
          >
            {!sending && <Send className="h-4 w-4" aria-hidden="true" />}
            <span className="hidden sm:inline">Gửi</span>
          </Button>
        </form>
      </section>
    </div>
  );
}
