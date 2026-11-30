import { useCallback, useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  History,
  LayoutTemplate,
  Megaphone,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Switch } from '../../components/ui/Switch';
import { useToast } from '../../components/ui/Toast';
import { cn } from '../../lib/cn';
import { supabase } from '../../lib/supabase';
import type { CusTemplate } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import {
  buildCusAnnouncementText,
  CUS_BUILT_IN_TEMPLATES,
  CUS_MAP_PRESETS,
  CUS_MATCH_RULE_PRESETS,
  getDefaultCusForm,
  type CusAnnouncementForm,
  type CusBuiltInTemplate,
  type CusMode,
} from './cus-formatter';
import { CusHistoryPanel } from './CusHistoryPanel';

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

type CusTab = 'builder' | 'history';

/**
 * Custom Match Announcement Builder (`/cus`) accessible to all BQT (Leader, Co-Leader, QTV).
 * Pre-filled with CLAN ACE SUN's weekly Custom format for quick edits, templates, and history settlement.
 */
export function CusAnnouncementPage() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<CusTab>('builder');
  const [form, setForm] = useState<CusAnnouncementForm>(loadInitialForm);
  const [customPreview, setCustomPreview] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Saved templates from Supabase
  const [savedTemplates, setSavedTemplates] = useState<CusTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [newTemplateName, setNewTemplateName] = useState('');
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [deletingTemplateId, setDeletingTemplateId] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('cus_templates')
        .select('*')
        .order('created_at', { ascending: false });
      if (!error && Array.isArray(data)) {
        setSavedTemplates(data as CusTemplate[]);
      }
    } catch {
      // Gracefully ignore if table isn't migrated yet or mocked in tests.
    }
  }, []);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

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

  const handleApplyBuiltInTemplate = (preset: CusBuiltInTemplate) => {
    setCustomPreview(null);
    setSelectedTemplateId('');
    setForm((prev) => ({
      ...prev,
      ...preset.values,
    }));
    toast({
      variant: 'info',
      title: `Đã áp dụng mẫu "${preset.label}"`,
      description: preset.description,
    });
  };

  const handleSelectSavedTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = savedTemplates.find((item) => item.id === templateId);
    if (!tpl) return;

    setCustomPreview(null);
    setForm((prev) => ({
      ...prev,
      title: tpl.title,
      openTime: tpl.open_time,
      startTime: tpl.start_time,
      mapName: tpl.map_name,
      mode: tpl.mode,
      matchRule: tpl.match_rule,
      banRule: tpl.ban_rule,
      penaltyText: tpl.penalty_text,
      prize1: tpl.prize1,
      prize2: tpl.prize2,
      prize3: tpl.prize3,
      prizeSpecial: tpl.prize_special,
      enableBounty: tpl.enable_bounty,
      bountyTarget: tpl.bounty_target,
      bountyReason: tpl.bounty_reason,
      bountyContact: tpl.bounty_contact,
      bountyRewardHint: tpl.bounty_reward_hint,
      rewardContact: tpl.reward_contact,
      includeRules: tpl.include_rules,
      rulesText: tpl.rules_text,
    }));

    toast({
      variant: 'info',
      title: `Đã tải mẫu "${tpl.name}"`,
    });
  };

  const handleSaveAsTemplate = async () => {
    const trimmedName = newTemplateName.trim();
    if (!trimmedName) {
      toast({
        variant: 'error',
        title: 'Chưa nhập tên mẫu',
        description: 'Vui lòng nhập tên gợi nhớ để lưu vào Thư viện mẫu.',
      });
      return;
    }

    setSavingTemplate(true);
    try {
      const payload = {
        name: trimmedName,
        title: form.title,
        open_time: form.openTime,
        start_time: form.startTime,
        map_name: form.mapName,
        mode: form.mode,
        match_rule: form.matchRule,
        ban_rule: form.banRule,
        penalty_text: form.penaltyText,
        prize1: form.prize1,
        prize2: form.prize2,
        prize3: form.prize3,
        prize_special: form.prizeSpecial,
        enable_bounty: form.enableBounty,
        bounty_target: form.bountyTarget,
        bounty_reason: form.bountyReason,
        bounty_contact: form.bountyContact,
        bounty_reward_hint: form.bountyRewardHint,
        reward_contact: form.rewardContact,
        include_rules: form.includeRules,
        rules_text: form.rulesText,
        created_by: profile?.id ?? null,
      };

      const { data, error } = await supabase
        .from('cus_templates')
        .insert(payload)
        .select('*')
        .single();

      if (error) {
        toast({
          variant: 'error',
          title: 'Không thể lưu mẫu',
          description: error.message,
        });
        return;
      }

      const created = data as CusTemplate;
      setSavedTemplates((prev) => [created, ...prev]);
      setSelectedTemplateId(created.id);
      setNewTemplateName('');
      toast({
        variant: 'success',
        title: `Đã lưu mẫu "${created.name}"`,
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Lỗi lưu mẫu thông báo',
      });
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (templateId: string) => {
    setDeletingTemplateId(templateId);
    try {
      const { error } = await supabase.from('cus_templates').delete().eq('id', templateId);
      if (error) {
        toast({
          variant: 'error',
          title: 'Không thể xoá mẫu',
          description: error.message,
        });
        return;
      }
      setSavedTemplates((prev) => prev.filter((item) => item.id !== templateId));
      if (selectedTemplateId === templateId) {
        setSelectedTemplateId('');
      }
      toast({
        variant: 'info',
        title: 'Đã xoá mẫu đã lưu',
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Lỗi xoá mẫu thông báo',
      });
    } finally {
      setDeletingTemplateId(null);
    }
  };

  const handleResetDefault = () => {
    setCustomPreview(null);
    setSelectedTemplateId('');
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

        {activeTab === 'builder' && (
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
        )}
      </div>

      {/* Tab switcher */}
      <div
        role="tablist"
        aria-label="Chế độ Custom"
        className="inline-flex w-fit flex-wrap gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'builder'}
          onClick={() => setActiveTab('builder')}
          className={cn(
            'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer',
            activeTab === 'builder'
              ? 'bg-[var(--brand-amber)]/15 text-[var(--brand-amber)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          )}
        >
          <LayoutTemplate className="h-4 w-4" aria-hidden="true" />
          <span>Tạo thông báo &amp; Mẫu</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
          className={cn(
            'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer',
            activeTab === 'history'
              ? 'bg-[var(--brand-amber)]/15 text-[var(--brand-amber)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          )}
        >
          <History className="h-4 w-4" aria-hidden="true" />
          <span>Lịch sử &amp; Chốt kết quả</span>
        </button>
      </div>

      {activeTab === 'history' ? (
        <CusHistoryPanel />
      ) : (
        <>
          {/* Template Library Bar */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <LayoutTemplate className="h-4 w-4 text-[var(--brand-amber)]" aria-hidden="true" />
                  <span>Thư viện mẫu thông báo</span>
                </CardTitle>
                <Badge variant="neutral">{savedTemplates.length} mẫu đã lưu</Badge>
              </div>
              <CardDescription>
                Chọn nhanh các mẫu có sẵn hoặc lưu cấu hình hiện tại thành mẫu riêng trên hệ thống.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {CUS_BUILT_IN_TEMPLATES.map((preset) => (
                  <Button
                    key={preset.id}
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleApplyBuiltInTemplate(preset)}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-subtle)] pt-3 lg:grid-cols-12 lg:items-end">
                <div className="flex items-end gap-2 lg:col-span-6">
                  <Select
                    id="cus-saved-template-select"
                    label="Mẫu đã lưu trên hệ thống"
                    containerClassName="flex-1"
                    value={selectedTemplateId}
                    onChange={(e) => handleSelectSavedTemplate(e.target.value)}
                  >
                    <option value="">-- Chọn mẫu đã lưu ({savedTemplates.length}) --</option>
                    {savedTemplates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name} ({tpl.mode} • {tpl.map_name})
                      </option>
                    ))}
                  </Select>
                  {selectedTemplateId && (
                    <Button
                      type="button"
                      variant="danger"
                      size="md"
                      loading={deletingTemplateId === selectedTemplateId}
                      onClick={() => void handleDeleteTemplate(selectedTemplateId)}
                      aria-label="Xoá mẫu đang chọn"
                      title="Xoá mẫu đang chọn"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-end lg:col-span-6">
                  <Input
                    id="cus-new-template-name"
                    label="Lưu form hiện tại thành mẫu mới"
                    containerClassName="flex-1"
                    value={newTemplateName}
                    onChange={(e) => setNewTemplateName(e.target.value)}
                    placeholder="vd: CUS cuối tuần Team Tỷ Tỷ"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    loading={savingTemplate}
                    onClick={() => void handleSaveAsTemplate()}
                  >
                    <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
                    <span>Lưu thành mẫu</span>
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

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
        </>
      )}
    </div>
  );
}
