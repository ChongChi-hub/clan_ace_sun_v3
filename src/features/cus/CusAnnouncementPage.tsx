import { useEffect, useState } from 'react';
import { Check, Copy, Megaphone, RotateCcw, Sparkles } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Switch } from '../../components/ui/Switch';
import { useToast } from '../../components/ui/Toast';
import { cn } from '../../lib/cn';
import {
  buildCusAnnouncementText,
  CUS_MAP_PRESETS,
  CUS_MATCH_RULE_PRESETS,
  getDefaultCusForm,
  type CusAnnouncementForm,
  type CusMode,
} from './cus-formatter';

const CUS_DRAFT_STORAGE_KEY = 'clan-ace-sun-cus-draft-v1';

function loadInitialForm(): CusAnnouncementForm {
  const defaults = getDefaultCusForm();
  if (typeof window === 'undefined' || typeof window.localStorage?.getItem !== 'function') {
    return defaults;
  }
  try {
    const raw = window.localStorage.getItem(CUS_DRAFT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<CusAnnouncementForm>;
    return {
      ...defaults,
      ...parsed,
      // Always keep a valid ISO eventDate if missing
      eventDate: parsed.eventDate || defaults.eventDate,
    };
  } catch {
    return defaults;
  }
}

/**
 * Custom Match Announcement Builder (`/cus`) accessible to all BQT (Leader, Co-Leader, QTV).
 * Pre-filled with CLAN ACE SUN's weekly Custom format for quick edits and 1-click box chat copy.
 */
export function CusAnnouncementPage() {
  const { toast } = useToast();
  const [form, setForm] = useState<CusAnnouncementForm>(loadInitialForm);
  const [customPreview, setCustomPreview] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage?.setItem === 'function') {
        window.localStorage.setItem(CUS_DRAFT_STORAGE_KEY, JSON.stringify(form));
      }
    } catch {
      // Ignore storage quota errors.
    }
  }, [form]);

  const generatedText = buildCusAnnouncementText(form);
  const previewText = customPreview ?? generatedText;

  const updateForm = <K extends keyof CusAnnouncementForm>(
    key: K,
    value: CusAnnouncementForm[K]
  ) => {
    setCustomPreview(null);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleResetDefault = () => {
    setCustomPreview(null);
    setForm(getDefaultCusForm());
    toast({
      variant: 'info',
      title: 'Đã khôi phục mẫu mặc định',
      description: 'Các trường đã được đặt lại theo mẫu Custom chuẩn của Clan.',
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(previewText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      toast({
        variant: 'success',
        title: 'Đã sao chép thông báo Custom',
        description: 'Bạn có thể dán (Ctrl+V / Cmd+V) gửi thẳng lên Box Thông Báo hoặc Messenger.',
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Không thể sao chép tự động',
        description: 'Trình duyệt đang chặn Clipboard — bạn có thể bôi đen khung xem trước để copy thủ công.',
      });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Tạo nhanh Thông báo CUS
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            Điền nhanh lịch đấu, map, chế độ và giải thưởng theo mẫu chuẩn 『ACE』 SUN để copy gửi lên box chat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={handleResetDefault}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Khôi phục mẫu gốc
          </Button>
          <Button type="button" variant="primary" size="sm" onClick={() => void handleCopy()}>
            {copied ? (
              <Check className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{copied ? 'Đã copy!' : 'Copy thông báo'}</span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Form Builder */}
        <div className="flex flex-col gap-5 lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Megaphone className="h-4 w-4 text-[var(--brand-amber)]" aria-hidden="true" />
                <span>Lịch đấu &amp; Phòng Custom</span>
              </CardTitle>
              <CardDescription>
                Để trống ID / Mật khẩu phòng nếu bạn muốn giữ câu nhắc vô Box Thông Báo lấy ID sau.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input
                id="cus-title"
                label="Tiêu đề thông báo"
                value={form.title}
                onChange={(e) => updateForm('title', e.target.value)}
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input
                  id="cus-date"
                  label="Ngày tổ chức"
                  type="date"
                  value={form.eventDate}
                  onChange={(e) => updateForm('eventDate', e.target.value)}
                  className="font-mono-data"
                />
                <Input
                  id="cus-open-time"
                  label="Giờ mở phòng"
                  value={form.openTime}
                  onChange={(e) => updateForm('openTime', e.target.value)}
                  placeholder="20h45"
                  className="font-mono-data"
                />
                <Input
                  id="cus-start-time"
                  label="Giờ cất cánh"
                  value={form.startTime}
                  onChange={(e) => updateForm('startTime', e.target.value)}
                  placeholder="21h00"
                  className="font-mono-data"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  id="cus-room-id"
                  label="ID Phòng (tuỳ chọn)"
                  value={form.roomId}
                  onChange={(e) => updateForm('roomId', e.target.value)}
                  placeholder="Để trống nếu lấy sau"
                  className="font-mono-data"
                />
                <Input
                  id="cus-room-password"
                  label="Mật khẩu phòng (tuỳ chọn)"
                  value={form.roomPassword}
                  onChange={(e) => updateForm('roomPassword', e.target.value)}
                  placeholder="Để trống nếu không đặt"
                  className="font-mono-data"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Map, Chế độ &amp; Thể lệ</CardTitle>
              <CardDescription>
                Chọn nhanh Map/Thể lệ bên dưới hoặc tự gõ tuỳ chỉnh.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Input
                    id="cus-map"
                    label="Bản đồ (Map)"
                    value={form.mapName}
                    onChange={(e) => updateForm('mapName', e.target.value)}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {CUS_MAP_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => updateForm('mapName', preset)}
                        className={cn(
                          'rounded-md border px-2 py-1 text-xs font-medium transition-colors cursor-pointer',
                          form.mapName === preset
                            ? 'border-[var(--brand-amber)]/60 bg-[var(--brand-amber)]/15 text-[var(--brand-amber)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <Select
                  id="cus-mode"
                  label="Chế độ chơi"
                  value={form.mode}
                  onChange={(e) => updateForm('mode', e.target.value as CusMode)}
                >
                  <option value="SOLO">SOLO (Cá nhân)</option>
                  <option value="DUO">DUO (Team 2 người)</option>
                  <option value="SQUAD">SQUAD (Team 4 người)</option>
                </Select>
              </div>

              <div className="space-y-2">
                <Input
                  id="cus-match-rule"
                  label="Thể lệ trận này"
                  value={form.matchRule}
                  onChange={(e) => updateForm('matchRule', e.target.value)}
                />
                <div className="flex flex-wrap gap-1.5">
                  {CUS_MATCH_RULE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateForm('matchRule', preset)}
                      className={cn(
                        'rounded-md border px-2 py-1 text-xs font-medium transition-colors cursor-pointer',
                        form.matchRule === preset
                          ? 'border-[var(--brand-amber)]/60 bg-[var(--brand-amber)]/15 text-[var(--brand-amber)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  id="cus-ban-rule"
                  label="Luật nghiêm cấm"
                  value={form.banRule}
                  onChange={(e) => updateForm('banRule', e.target.value)}
                />
                <Input
                  id="cus-penalty"
                  label="Mức phạt vi phạm"
                  value={form.penaltyText}
                  onChange={(e) => updateForm('penaltyText', e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Cơ cấu giải thưởng &amp; Treo đầu</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input
                  id="cus-prize-1"
                  label="Giải Nhất"
                  value={form.prize1}
                  onChange={(e) => updateForm('prize1', e.target.value)}
                  className="font-mono-data"
                />
                <Input
                  id="cus-prize-2"
                  label="Giải Nhì"
                  value={form.prize2}
                  onChange={(e) => updateForm('prize2', e.target.value)}
                  className="font-mono-data"
                />
                <Input
                  id="cus-prize-3"
                  label="Giải Ba"
                  value={form.prize3}
                  onChange={(e) => updateForm('prize3', e.target.value)}
                  className="font-mono-data"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  id="cus-prize-special"
                  label="Giải Đặc Biệt (tuỳ chọn)"
                  value={form.prizeSpecial}
                  onChange={(e) => updateForm('prizeSpecial', e.target.value)}
                />
                <Input
                  id="cus-reward-contact"
                  label="QTV liên hệ nhận thưởng"
                  value={form.rewardContact}
                  onChange={(e) => updateForm('rewardContact', e.target.value)}
                />
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Tiết mục &ldquo;Treo đầu&rdquo;
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Bật nếu tuần này có kèo treo đầu / mừng sinh nhật thành viên.
                    </p>
                  </div>
                  <Switch
                    aria-label="Tiết mục Treo đầu"
                    checked={form.enableBounty}
                    onCheckedChange={(checked) => updateForm('enableBounty', checked)}
                  />
                </div>

                {form.enableBounty && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-2 border-t border-[var(--border-subtle)]">
                    <Input
                      id="cus-bounty-target"
                      label="Nhân vật bị treo đầu"
                      value={form.bountyTarget}
                      onChange={(e) => updateForm('bountyTarget', e.target.value)}
                    />
                    <Input
                      id="cus-bounty-reason"
                      label="Lý do (vd: mừng sinh nhật)"
                      value={form.bountyReason}
                      onChange={(e) => updateForm('bountyReason', e.target.value)}
                    />
                    <Input
                      id="cus-bounty-contact"
                      label="Người nhận kèo inbox"
                      value={form.bountyContact}
                      onChange={(e) => updateForm('bountyContact', e.target.value)}
                    />
                    <Input
                      id="cus-bounty-reward"
                      label="Định giá / phần thưởng"
                      value={form.bountyRewardHint}
                      onChange={(e) => updateForm('bountyRewardHint', e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Đính kèm Quy định tham gia CUS
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Gộp luôn 6 điều quy định chuẩn ở cuối thông báo.
                    </p>
                  </div>
                  <Switch
                    aria-label="Đính kèm Quy định tham gia CUS"
                    checked={form.includeRules}
                    onCheckedChange={(checked) => updateForm('includeRules', checked)}
                  />
                </div>

                {form.includeRules && (
                  <div className="pt-2 border-t border-[var(--border-subtle)]">
                    <label
                      htmlFor="cus-rules-text"
                      className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]"
                    >
                      Nội dung quy định CUS
                    </label>
                    <textarea
                      id="cus-rules-text"
                      rows={6}
                      value={form.rulesText}
                      onChange={(e) => updateForm('rulesText', e.target.value)}
                      className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] p-3 text-xs leading-relaxed text-[var(--text-primary)] focus:border-[var(--input-focus-border)]"
                    />
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Live Preview & 1-Click Copy */}
        <Card className="lg:col-span-5 lg:sticky lg:top-20">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-[var(--brand-amber)]" aria-hidden="true" />
                <span>Xem trước tin nhắn</span>
              </CardTitle>
              {customPreview !== null && (
                <button
                  type="button"
                  onClick={() => setCustomPreview(null)}
                  className="text-xs font-medium text-[var(--brand-amber)] hover:underline cursor-pointer"
                >
                  Đồng bộ lại từ form
                </button>
              )}
            </div>
            <CardDescription>
              Bạn có thể sửa trực tiếp chữ trong khung dưới hoặc bấm nút Copy để gửi ngay lên Box Chat.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <label htmlFor="cus-preview-textarea" className="sr-only">
              Nội dung thông báo xem trước
            </label>
            <textarea
              id="cus-preview-textarea"
              aria-label="Nội dung thông báo xem trước"
              rows={22}
              value={previewText}
              onChange={(e) => setCustomPreview(e.target.value)}
              className="w-full rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] p-3.5 text-xs leading-relaxed text-[var(--text-primary)] focus:border-[var(--input-focus-border)]"
            />

            <Button type="button" className="w-full" onClick={() => void handleCopy()}>
              {copied ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{copied ? 'Đã copy vào Clipboard!' : 'Copy thông báo gửi Box Chat'}</span>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
