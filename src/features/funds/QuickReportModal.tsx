import { useEffect, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { CheckCircle2, Copy, FileSpreadsheet, Image as ImageIcon, Shield } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/Dialog';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../components/ui/Toast';
import {
  buildUnpaidQuickReport,
  buildUnpaidReportCsv,
  formatMessengerUnpaidText,
} from '../../lib/clan-rules';
import { formatVnd } from '../../lib/format';
import type { FundEntry, Member } from '../../types/database';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export interface QuickReportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  year: number;
  defaultMonth: number;
  monthlyFee: number;
  members: Member[];
  yearEntries: FundEntry[];
}

function getLocalDateLabel(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function triggerFileDownload(href: string, filename: string) {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Quick Unpaid Report modal filtering billable unpaid/underpaid members for a selected month,
 * supporting Messenger/Zalo clipboard copy, branded PNG export via html-to-image, and UTF-8 CSV download.
 */
export function QuickReportModal({
  open,
  onOpenChange,
  year,
  defaultMonth,
  monthlyFee,
  members,
  yearEntries,
}: QuickReportModalProps) {
  const { toast } = useToast();
  const [selectedMonth, setSelectedMonth] = useState<number>(defaultMonth);
  const [exportingPng, setExportingPng] = useState(false);
  const exportCardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setSelectedMonth(defaultMonth);
      setExportingPng(false);
    }
  }, [open, defaultMonth, year]);

  const generatedDateLabel = getLocalDateLabel();
  const report = buildUnpaidQuickReport({
    members,
    yearEntries,
    year,
    month: selectedMonth,
    monthlyFee,
  });

  const handleCopyMessenger = async () => {
    const text = formatMessengerUnpaidText(report, generatedDateLabel);
    try {
      await navigator.clipboard.writeText(text);
      toast({
        variant: 'success',
        title: 'Đã sao chép báo cáo',
        description: `Sẵn sàng dán gửi Messenger/Zalo (Tháng ${selectedMonth}/${year}).`,
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Không thể sao chép tự động',
        description: 'Trình duyệt đã chặn quyền Clipboard. Vui lòng thử lại.',
      });
    }
  };

  const handleDownloadPng = async () => {
    if (!exportCardRef.current || exportingPng) return;
    setExportingPng(true);
    try {
      const dataUrl = await toPng(exportCardRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        width: exportCardRef.current.scrollWidth,
        height: exportCardRef.current.scrollHeight,
      });
      triggerFileDownload(dataUrl, `bao-cao-quy-T${selectedMonth}-${year}.png`);
      toast({
        variant: 'success',
        title: 'Đã tải ảnh PNG',
        description: `bao-cao-quy-T${selectedMonth}-${year}.png`,
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Xuất ảnh PNG thất bại',
        description: 'Vui lòng thử lại hoặc dùng Copy Messenger / Tải CSV.',
      });
    } finally {
      setExportingPng(false);
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildUnpaidReportCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    try {
      triggerFileDownload(url, `bao-cao-quy-T${selectedMonth}-${year}.csv`);
      toast({
        variant: 'success',
        title: 'Đã tải file CSV',
        description: `bao-cao-quy-T${selectedMonth}-${year}.csv`,
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Xuất báo cáo nhanh thu quỹ</DialogTitle>
          <DialogDescription>
            Tự động lọc thành viên phải đóng quỹ tháng {selectedMonth}/{year} (gia nhập trước tháng{' '}
            {selectedMonth}/{year}) nhưng chưa đóng đủ {formatVnd(monthlyFee)}.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full sm:w-48">
            <Select
              label="Tháng kiểm tra"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
            >
              {MONTHS.map((m) => (
                <option key={m} value={m}>
                  Tháng {m}/{year}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="primary" size="sm" onClick={() => void handleCopyMessenger()}>
              <Copy className="h-4 w-4" aria-hidden="true" />
              <span>Copy gửi Messenger</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={exportingPng}
              onClick={() => void handleDownloadPng()}
            >
              <ImageIcon className="h-4 w-4" aria-hidden="true" />
              <span>Tải ảnh PNG</span>
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={handleDownloadCsv}>
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>Tải CSV</span>
            </Button>
          </div>
        </div>

        {/* Scrollable viewport wrapper on narrow screens; exportCardRef keeps full card width so toPng never clips columns */}
        <div className="mt-4 overflow-x-auto rounded-xl">
          <div
            ref={exportCardRef}
            className="w-max min-w-[max(100%,640px)] rounded-xl border border-[#2a364b] bg-[#0b0f19] p-5 text-[#f8fafc]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#2a364b] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#f59e0b]/15 text-[#fbbf24]">
                  <Shield className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-mono text-sm font-bold tracking-wider text-[#fbbf24]">
                    CLAN ACE SUN
                  </p>
                  <p className="text-xs text-[#94a3b8]">
                    Báo cáo quỹ tháng {selectedMonth}/{year} • Chốt ngày {generatedDateLabel}
                  </p>
                </div>
              </div>

              <div className="text-right">
                <p className="text-[11px] uppercase tracking-wide text-[#94a3b8]">Mức chuẩn</p>
                <p className="font-mono-data text-sm font-bold text-[#f8fafc]">
                  {formatVnd(monthlyFee)}/tháng
                </p>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-4 gap-2.5">
              <div className="rounded-lg border border-[#2a364b] bg-[#111827] p-2.5">
                <p className="text-[11px] text-[#94a3b8]">Đã đóng đủ</p>
                <p className="mt-0.5 font-mono-data text-sm font-bold text-[#34d399]">
                  {report.paidCount}/{report.totalBillableCount} TV
                </p>
              </div>
              <div className="rounded-lg border border-[#2a364b] bg-[#111827] p-2.5">
                <p className="text-[11px] text-[#94a3b8]">Chưa hoàn thành</p>
                <p className="mt-0.5 font-mono-data text-sm font-bold text-[#fb7185]">
                  {report.unpaidCount} TV
                </p>
              </div>
              <div className="rounded-lg border border-[#2a364b] bg-[#111827] p-2.5">
                <p className="text-[11px] text-[#94a3b8]">Tổng thu tháng {selectedMonth}</p>
                <p className="mt-0.5 font-mono-data text-sm font-bold text-[#f8fafc]">
                  {formatVnd(report.collectedAmount)}
                </p>
              </div>
              <div className="rounded-lg border border-[#2a364b] bg-[#111827] p-2.5">
                <p className="text-[11px] text-[#94a3b8]">Tổng còn thiếu</p>
                <p className="mt-0.5 font-mono-data text-sm font-bold text-[#fbbf24]">
                  {formatVnd(report.totalMissingAmount)}
                </p>
              </div>
            </div>

            <div className="mt-4">
              {report.unpaidMembers.length === 0 ? (
                <div className="flex items-center justify-center gap-2 rounded-lg border border-[#10b981]/30 bg-[#10b981]/10 px-4 py-6 text-sm text-[#34d399]">
                  <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>
                    Tất cả thành viên đã hoàn thành quỹ tháng {selectedMonth}/{year}!
                  </span>
                </div>
              ) : (
                <div className="overflow-hidden rounded-lg border border-[#2a364b]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#2a364b] bg-[#1e293b] text-[#94a3b8]">
                        <th className="px-2.5 py-2 text-center font-semibold">STT</th>
                        <th className="px-2.5 py-2 font-semibold">Tên Ingame</th>
                        <th className="px-2.5 py-2 font-semibold">Facebook</th>
                        <th className="px-2.5 py-2 font-semibold">Chức vụ</th>
                        <th className="px-2.5 py-2 text-right font-semibold">Đã đóng</th>
                        <th className="px-2.5 py-2 text-right font-semibold">Còn thiếu</th>
                        <th className="px-2.5 py-2 text-center font-semibold">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2a364b] bg-[#111827]">
                      {report.unpaidMembers.map((item, idx) => (
                        <tr key={item.memberId}>
                          <td className="px-2.5 py-2 text-center font-mono-data text-[#94a3b8]">
                            {idx + 1}
                          </td>
                          <td className="px-2.5 py-2 font-medium text-[#f8fafc] whitespace-nowrap">
                            {item.ingameName}
                          </td>
                          <td className="px-2.5 py-2 text-[#cbd5e1] whitespace-nowrap">
                            {item.facebookName || '—'}
                          </td>
                          <td className="px-2.5 py-2 text-[#cbd5e1] whitespace-nowrap">
                            {item.clanRole}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono-data text-[#cbd5e1] whitespace-nowrap">
                            {formatVnd(item.paidAmount)}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono-data font-semibold text-[#fb7185] whitespace-nowrap">
                            {formatVnd(item.missingAmount)}
                          </td>
                          <td className="px-2.5 py-2 text-center whitespace-nowrap">
                            <Badge variant={item.status === 'unpaid' ? 'danger' : 'warning'}>
                              {item.status === 'unpaid' ? 'Chưa đóng' : 'Đóng thiếu'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
