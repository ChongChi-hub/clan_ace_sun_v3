import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';
import type { Expense, Profile } from '../types/database';

const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockSignUp = vi.fn();
const mockSignOut = vi.fn();

const mockInsert = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockStorageUpload = vi.fn();
const mockStorageRemove = vi.fn();
const mockStorageCreateSignedUrl = vi.fn();

let activeProfile: Profile | null = null;
let mockExpenses: Expense[] = [];
let mockInsertError: { message: string } | null = null;
let mockInsertThrow: Error | null = null;

function createQueryBuilder(table: string) {
  const filters: Array<{ col: string; val: unknown }> = [];
  let rangeBounds: [number, number] | null = null;

  const paginate = <T,>(rows: T[]): T[] => {
    if (!rangeBounds) {
      return rows.slice(0, 1000);
    }
    const [from, to] = rangeBounds;
    const cappedTo = Math.min(to, from + 999);
    return rows.slice(from, cappedTo + 1);
  };

  const resolveRows = () => {
    if (table === 'profiles') {
      const idFilter = filters.find((f) => f.col === 'id');
      if (idFilter && activeProfile && activeProfile.id === idFilter.val) {
        return { data: activeProfile, error: null };
      }
      return { data: null, error: null };
    }
    if (table === 'expenses') {
      const yearFilter = filters.find((f) => f.col === 'year');
      const rows = yearFilter
        ? mockExpenses.filter((e) => e.year === yearFilter.val)
        : mockExpenses;
      return { data: paginate(rows), error: null };
    }
    return { data: [], error: null };
  };

  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: (col: string, val: unknown) => {
      filters.push({ col, val });
      return builder;
    },
    order: () => builder,
    range: (from: number, to: number) => {
      rangeBounds = [from, to];
      return builder;
    },
    maybeSingle: () => Promise.resolve(resolveRows()),
    single: () => Promise.resolve(resolveRows()),
    then: (
      onFulfilled?: (value: { data: unknown; error: null }) => unknown,
      onRejected?: (reason: unknown) => unknown
    ) => Promise.resolve(resolveRows()).then(onFulfilled, onRejected),
  };

  return {
    select: () => builder,
    insert: (payload: Record<string, unknown>) => {
      mockInsert(table, payload);
      if (mockInsertThrow) {
        return {
          select: () => ({
            single: () => Promise.reject(mockInsertThrow),
          }),
        };
      }
      if (mockInsertError) {
        return {
          select: () => ({
            single: () => Promise.resolve({ data: null, error: mockInsertError }),
          }),
        };
      }
      const created: Expense = {
        id: `exp-new-${Date.now()}`,
        year: Number(payload.year),
        month: Number(payload.month),
        title: String(payload.title),
        category: payload.category as Expense['category'],
        amount: Number(payload.amount),
        spent_at: String(payload.spent_at),
        note: (payload.note as string | null) ?? null,
        bill_image_path: (payload.bill_image_path as string | null) ?? null,
        created_by: (payload.created_by as string | null) ?? null,
        created_at: '2026-04-12T00:00:00Z',
        updated_at: '2026-04-12T00:00:00Z',
      };
      if (table === 'expenses') {
        mockExpenses = [created, ...mockExpenses];
      }
      return {
        select: () => ({
          single: () => Promise.resolve({ data: created, error: null }),
        }),
      };
    },
    update: (payload: Record<string, unknown>) => ({
      eq: (col: string, val: unknown) => {
        mockUpdate(table, payload, { col, val });
        let updated: Expense | null = null;
        if (table === 'expenses' && col === 'id') {
          mockExpenses = mockExpenses.map((item) => {
            if (item.id === val) {
              updated = { ...item, ...payload } as Expense;
              return updated;
            }
            return item;
          });
        }
        return {
          select: () => ({
            single: () => Promise.resolve({ data: updated, error: null }),
          }),
        };
      },
    }),
    delete: () => ({
      eq: (col: string, val: unknown) => {
        mockDelete(table, { col, val });
        if (table === 'expenses' && col === 'id') {
          mockExpenses = mockExpenses.filter((item) => item.id !== val);
        }
        return Promise.resolve({ error: null });
      },
    }),
  };
}

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
      onAuthStateChange: (cb: unknown) => mockOnAuthStateChange(cb),
      signInWithPassword: (creds: unknown) => mockSignInWithPassword(creds),
      signUp: (payload: unknown) => mockSignUp(payload),
      signOut: () => mockSignOut(),
    },
    from: (table: string) => createQueryBuilder(table),
    storage: {
      from: (bucket: string) => ({
        upload: (path: string, fileBody: unknown, options?: unknown) =>
          mockStorageUpload(bucket, path, fileBody, options),
        remove: (paths: string[]) => mockStorageRemove(bucket, paths),
        createSignedUrl: (path: string, expiresIn: number) =>
          mockStorageCreateSignedUrl(bucket, path, expiresIn),
      }),
    },
  },
}));

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="recharts-responsive-container" style={{ width: 640, height: 260 }}>
        {children}
      </div>
    ),
  };
});

import { AppRoot } from '../App';
import { compressBillImage } from '../lib/image-compress';

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 'user-1',
    username: 'qtv_minh',
    display_name: 'QTV Minh',
    role: 'qtv',
    status: 'active',
    can_manage_members: false,
    can_create_fund: false,
    can_edit_delete_fund: false,
    can_manage_expenses: true,
    can_manage_ttv: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeSession(userId = 'user-1'): Session {
  return {
    access_token: 'token',
    refresh_token: 'refresh',
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'qtv_minh@acesun.clan',
      app_metadata: {},
      user_metadata: {},
      created_at: '2026-01-01T00:00:00Z',
    },
  } as Session;
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function installCanvasImageMocks({
  naturalWidth = 2560,
  naturalHeight = 1280,
  webpSupported = true,
  webpMimeOverride,
}: {
  naturalWidth?: number;
  naturalHeight?: number;
  webpSupported?: boolean;
  webpMimeOverride?: string;
} = {}) {
  const drawImage = vi.fn();
  const canvasInstances: Array<{ width: number; height: number }> = [];

  const originalCreateElement = document.createElement.bind(document);
  const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
    if (tagName.toLowerCase() === 'canvas') {
      const mockCanvas = {
        width: 0,
        height: 0,
        getContext: vi.fn(() => ({ drawImage })),
        toBlob: vi.fn((cb: BlobCallback, type?: string) => {
          if (type === 'image/webp' && webpMimeOverride) {
            cb(new Blob(['fallback-bytes'], { type: webpMimeOverride }));
            return;
          }
          if (type === 'image/webp' && !webpSupported) {
            cb(null);
            return;
          }
          cb(new Blob(['compressed-bytes'], { type: type || 'image/webp' }));
        }),
      };
      canvasInstances.push(mockCanvas);
      return mockCanvas as unknown as HTMLCanvasElement;
    }
    return originalCreateElement(tagName);
  });

  class MockImage {
    naturalWidth = naturalWidth;
    naturalHeight = naturalHeight;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_val: string) {
      queueMicrotask(() => {
        this.onload?.();
      });
    }
  }

  const originalImage = globalThis.Image;
  vi.stubGlobal('Image', MockImage);

  const createObjectUrlSpy = vi.fn().mockReturnValue('blob:mock-image-url');
  const revokeObjectUrlSpy = vi.fn();
  Object.defineProperty(URL, 'createObjectURL', { value: createObjectUrlSpy, configurable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectUrlSpy, configurable: true });

  return {
    drawImage,
    canvasInstances,
    createObjectUrlSpy,
    revokeObjectUrlSpy,
    restore: () => {
      createElementSpy.mockRestore();
      vi.stubGlobal('Image', originalImage);
    },
  };
}

describe('Expenses Management, Compression, Storage & Category Chart', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInsertError = null;
    mockInsertThrow = null;

    if (typeof globalThis.ResizeObserver === 'undefined') {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          observe() {}
          unobserve() {}
          disconnect() {}
        }
      );
    }

    const memoryStorage = createMemoryStorage();
    Object.defineProperty(window, 'localStorage', {
      value: memoryStorage,
      configurable: true,
      writable: true,
    });
    window.location.hash = '#/expenses';
    delete document.documentElement.dataset.theme;

    activeProfile = makeProfile({ can_manage_expenses: true });

    mockExpenses = [
      {
        id: 'exp-1',
        year: 2026,
        month: 3,
        title: 'Giải đấu nội bộ T3',
        category: 'Giải đấu',
        amount: 300000,
        spent_at: '2026-03-15',
        note: 'Thưởng top 1-3',
        bill_image_path: '2026/bill-1.webp',
        created_by: 'user-1',
        created_at: '2026-03-15T10:00:00Z',
        updated_at: '2026-03-15T10:00:00Z',
      },
      {
        id: 'exp-2',
        year: 2026,
        month: 3,
        title: 'Thẻ phòng sự kiện',
        category: 'Thẻ phòng / Sự kiện',
        amount: 120000,
        spent_at: '2026-03-20',
        note: null,
        bill_image_path: null,
        created_by: 'user-1',
        created_at: '2026-03-20T10:00:00Z',
        updated_at: '2026-03-20T10:00:00Z',
      },
    ];

    mockGetSession.mockResolvedValue({ data: { session: makeSession('user-1') }, error: null });
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mockStorageUpload.mockResolvedValue({ data: { path: '2026/mock-uuid.webp' }, error: null });
    mockStorageRemove.mockResolvedValue({ data: [], error: null });
    mockStorageCreateSignedUrl.mockResolvedValue({
      data: { signedUrl: 'https://cdn.example.com/signed-bill.webp' },
      error: null,
    });
  });

  it('compressBillImage rejects non-image files, resizes proportionally to maxWidth, and falls back to JPEG when WebP is unavailable', async () => {
    const pdfFile = new File(['%PDF'], 'receipt.pdf', { type: 'application/pdf' });
    await expect(compressBillImage(pdfFile)).rejects.toThrow(/hình ảnh/i);

    const webpMocks = installCanvasImageMocks({
      naturalWidth: 2560,
      naturalHeight: 1280,
      webpSupported: true,
    });
    try {
      const pngFile = new File(['png-bytes'], 'bill.png', { type: 'image/png' });
      const webpBlob = await compressBillImage(pngFile, { maxWidth: 1280, quality: 0.8 });
      expect(webpBlob.type).toBe('image/webp');
      expect(webpMocks.canvasInstances[0].width).toBe(1280);
      expect(webpMocks.canvasInstances[0].height).toBe(640);
      expect(webpMocks.revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-image-url');
    } finally {
      webpMocks.restore();
    }

    const fallbackMocks = installCanvasImageMocks({
      naturalWidth: 800,
      naturalHeight: 600,
      webpSupported: false,
    });
    try {
      const jpgFile = new File(['jpg-bytes'], 'bill.jpg', { type: 'image/jpeg' });
      const jpegBlob = await compressBillImage(jpgFile);
      expect(jpegBlob.type).toBe('image/jpeg');
      expect(fallbackMocks.canvasInstances[0].width).toBe(800);
      expect(fallbackMocks.canvasInstances[0].height).toBe(600);
    } finally {
      fallbackMocks.restore();
    }

    // Browsers without WebP encoding return image/png instead of null; must fall back to image/jpeg
    const silentPngMocks = installCanvasImageMocks({
      naturalWidth: 1000,
      naturalHeight: 500,
      webpMimeOverride: 'image/png',
    });
    try {
      const pngFile = new File(['png-bytes'], 'bill-safari.png', { type: 'image/png' });
      const jpegFallbackBlob = await compressBillImage(pngFile);
      expect(jpegFallbackBlob.type).toBe('image/jpeg');
    } finally {
      silentPngMocks.restore();
    }
  });

  it('validates required fields (title, amount > 0, category, spent_at) and rejects non-positive amount on submit', async () => {
    const user = userEvent.setup();
    render(<AppRoot />);

    expect(await screen.findByText('Giải đấu nội bộ T3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Thêm khoản chi/i }));
    const dialog = await screen.findByRole('dialog');

    const titleInput = within(dialog).getByLabelText(/Tên khoản chi/i);
    const amountInput = within(dialog).getByLabelText(/Số tiền/i);
    const categorySelect = within(dialog).getByLabelText(/Hạng mục/i);
    const spentAtInput = within(dialog).getByLabelText(/Ngày chi/i);

    // Clear fields and enter non-positive amount
    await user.clear(titleInput);
    await user.clear(amountInput);
    await user.type(amountInput, '0');
    await user.selectOptions(categorySelect, '');
    await user.clear(spentAtInput);

    await user.click(within(dialog).getByRole('button', { name: /Lưu khoản chi/i }));

    expect(await within(dialog).findByText(/Vui lòng nhập tên khoản chi/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Số tiền phải lớn hơn 0/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Vui lòng chọn hạng mục/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Vui lòng chọn ngày chi/i)).toBeInTheDocument();
    expect(mockInsert).not.toHaveBeenCalled();

    // Negative amount is also rejected
    await user.type(titleInput, 'Mua thẻ phòng');
    await user.clear(amountInput);
    await user.type(amountInput, '-50000');
    await user.selectOptions(categorySelect, 'Thẻ phòng / Sự kiện');
    await user.type(spentAtInput, '2026-04-10');
    await user.click(within(dialog).getByRole('button', { name: /Lưu khoản chi/i }));

    expect(await within(dialog).findByText(/Số tiền phải lớn hơn 0/i)).toBeInTheDocument();
    expect(mockInsert).not.toHaveBeenCalled();

    // Fractional amount rounding to 0 (e.g. "0.4") is rejected and never inserts amount: 0
    await user.clear(amountInput);
    await user.type(amountInput, '0.4');
    await user.click(within(dialog).getByRole('button', { name: /Lưu khoản chi/i }));

    expect(await within(dialog).findByText(/Số tiền phải lớn hơn 0/i)).toBeInTheDocument();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('rejects non-image files in bill upload input with clear inline error and still allows submitting without a bill', async () => {
    const user = userEvent.setup();
    render(<AppRoot />);

    expect(await screen.findByText('Giải đấu nội bộ T3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Thêm khoản chi/i }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText(/Tên khoản chi/i), 'Chi không cần bill');
    await user.clear(within(dialog).getByLabelText(/Số tiền/i));
    await user.type(within(dialog).getByLabelText(/Số tiền/i), '100000');

    const fileInput = within(dialog).getByLabelText(/Ảnh hoá đơn/i) as HTMLInputElement;
    const pdfFile = new File(['%PDF-1.4'], 'invoice.pdf', { type: 'application/pdf' });

    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/Chỉ hỗ trợ tệp hình ảnh/i);
    expect(mockStorageUpload).not.toHaveBeenCalled();

    // User decides to submit anyway without a bill -> must succeed cleanly
    await user.click(within(dialog).getByRole('button', { name: /Lưu khoản chi/i }));

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledWith(
        'expenses',
        expect.objectContaining({
          title: 'Chi không cần bill',
          amount: 100000,
          bill_image_path: null,
        })
      );
    });
    expect(mockStorageUpload).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('hides Thêm khoản chi / Sửa / Xoá when can_manage_expenses is false, while still allowing row viewing and bill lightbox preview', async () => {
    const user = userEvent.setup();
    activeProfile = makeProfile({ can_manage_expenses: false });

    render(<AppRoot />);

    expect(await screen.findByText('Giải đấu nội bộ T3')).toBeInTheDocument();
    expect(screen.getByText('Thẻ phòng sự kiện')).toBeInTheDocument();

    // Management buttons hidden
    expect(screen.queryByRole('button', { name: /Thêm khoản chi/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sửa/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xoá/i })).not.toBeInTheDocument();

    // Bill preview modal remains accessible
    const viewBillBtn = screen.getByRole('button', { name: /Xem bill/i });
    await user.click(viewBillBtn);

    await waitFor(() => {
      expect(mockStorageCreateSignedUrl).toHaveBeenCalledWith('expense-bills', '2026/bill-1.webp', 300);
    });

    const dialog = await screen.findByRole('dialog');
    const img = await within(dialog).findByRole('img', { name: /Giải đấu nội bộ T3/i });
    expect(img).toHaveAttribute('src', 'https://cdn.example.com/signed-bill.webp');
  });

  it('uploads compressed bill, inserts expense with derived month, cleans up storage on rollback/replace/delete, and renders sorted breakdown table', async () => {
    const user = userEvent.setup();
    const canvasMocks = installCanvasImageMocks({ naturalWidth: 2000, naturalHeight: 1000 });

    try {
      render(<AppRoot />);

      expect(await screen.findByText('Giải đấu nội bộ T3')).toBeInTheDocument();

      // Accessible category breakdown table sorted descending (300.000 đ before 120.000 đ)
      const breakdownTable = screen.getByRole('table', { name: /Phân bổ chi tiêu theo hạng mục/i });
      const rows = within(breakdownTable).getAllByRole('row');
      // rows[0] is header, rows[1] is top category
      expect(within(rows[1]).getByText('Giải đấu')).toBeInTheDocument();
      expect(within(rows[1]).getByText('300.000 đ')).toBeInTheDocument();
      expect(within(rows[2]).getByText('Thẻ phòng / Sự kiện')).toBeInTheDocument();
      expect(within(rows[2]).getByText('120.000 đ')).toBeInTheDocument();

      // Create new expense with bill image -> DB insert succeeds
      await user.click(screen.getByRole('button', { name: /Thêm khoản chi/i }));
      const createDialog = await screen.findByRole('dialog');

      await user.type(within(createDialog).getByLabelText(/Tên khoản chi/i), 'Thưởng TTV T4');
      await user.selectOptions(within(createDialog).getByLabelText(/Hạng mục/i), 'Thưởng Đua Top TTV');
      await user.clear(within(createDialog).getByLabelText(/Số tiền/i));
      await user.type(within(createDialog).getByLabelText(/Số tiền/i), '200000');
      await user.clear(within(createDialog).getByLabelText(/Ngày chi/i));
      await user.type(within(createDialog).getByLabelText(/Ngày chi/i), '2026-04-05');

      const imgFile = new File(['img-bytes'], 'bill-ttv.png', { type: 'image/png' });
      await user.upload(within(createDialog).getByLabelText(/Ảnh hoá đơn/i), imgFile);
      await user.click(within(createDialog).getByRole('button', { name: /Lưu khoản chi/i }));

      await waitFor(() => {
        expect(mockStorageUpload).toHaveBeenCalledTimes(1);
        expect(mockInsert).toHaveBeenCalledWith(
          'expenses',
          expect.objectContaining({
            year: 2026,
            month: 4,
            title: 'Thưởng TTV T4',
            category: 'Thưởng Đua Top TTV',
            amount: 200000,
            spent_at: '2026-04-05',
          })
        );
      });

      const uploadedPath = mockStorageUpload.mock.calls[0][1] as string;
      expect(uploadedPath).toMatch(/^2026\/.+\.webp$/);

      // Edit existing expense exp-1 with new bill -> cleans up old bill_image_path
      const editBtn = await screen.findByRole('button', { name: /Sửa Giải đấu nội bộ T3/i });
      await user.click(editBtn);
      const editDialog = await screen.findByRole('dialog');
      const replacementFile = new File(['img-2'], 'new-bill.jpg', { type: 'image/jpeg' });
      await user.upload(within(editDialog).getByLabelText(/Ảnh hoá đơn/i), replacementFile);
      await user.click(within(editDialog).getByRole('button', { name: /Lưu thay đổi/i }));

      await waitFor(() => {
        expect(mockUpdate).toHaveBeenCalledWith(
          'expenses',
          expect.objectContaining({
            bill_image_path: expect.stringMatching(/^2026\/.+\.webp$/),
          }),
          { col: 'id', val: 'exp-1' }
        );
        expect(mockStorageRemove).toHaveBeenCalledWith('expense-bills', ['2026/bill-1.webp']);
      });

      // Delete exp-1 -> removes DB row + removes current bill_image_path from Storage
      const deleteBtn = screen.getByRole('button', { name: /Xoá Giải đấu nội bộ T3/i });
      await user.click(deleteBtn);
      const confirmDialog = await screen.findByRole('dialog');
      await user.click(within(confirmDialog).getByRole('button', { name: /Xác nhận xoá/i }));

      await waitFor(() => {
        expect(mockDelete).toHaveBeenCalledWith('expenses', { col: 'id', val: 'exp-1' });
        expect(mockStorageRemove).toHaveBeenCalledTimes(2);
      });
    } finally {
      canvasMocks.restore();
    }
  });

  it('removes newly uploaded bill from Storage if DB insert fails or rejects unexpectedly', async () => {
    const user = userEvent.setup();
    const canvasMocks = installCanvasImageMocks({ naturalWidth: 1000, naturalHeight: 800 });
    mockInsertError = { message: 'Lỗi ghi cơ sở dữ liệu' };

    try {
      render(<AppRoot />);
      expect(await screen.findByText('Giải đấu nội bộ T3')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /Thêm khoản chi/i }));
      const dialog = await screen.findByRole('dialog');

      await user.type(within(dialog).getByLabelText(/Tên khoản chi/i), 'Chi bị lỗi DB');
      await user.clear(within(dialog).getByLabelText(/Số tiền/i));
      await user.type(within(dialog).getByLabelText(/Số tiền/i), '150000');

      const imgFile = new File(['img-bytes'], 'bill-fail.png', { type: 'image/png' });
      await user.upload(within(dialog).getByLabelText(/Ảnh hoá đơn/i), imgFile);
      await user.click(within(dialog).getByRole('button', { name: /Lưu khoản chi/i }));

      await waitFor(() => {
        expect(mockStorageUpload).toHaveBeenCalledTimes(1);
        expect(mockStorageRemove).toHaveBeenCalledTimes(1);
      });

      const uploadedPath = mockStorageUpload.mock.calls[0][1] as string;
      expect(mockStorageRemove).toHaveBeenCalledWith('expense-bills', [uploadedPath]);
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(/Lỗi ghi cơ sở dữ liệu/i);

      // Unexpected thrown rejection also rolls back uploaded bill
      mockInsertError = null;
      mockInsertThrow = new Error('Mất kết nối máy chủ');

      await user.upload(within(dialog).getByLabelText(/Ảnh hoá đơn/i), imgFile);
      await user.click(within(dialog).getByRole('button', { name: /Lưu khoản chi/i }));

      await waitFor(() => {
        expect(mockStorageUpload).toHaveBeenCalledTimes(2);
        expect(mockStorageRemove).toHaveBeenCalledTimes(2);
      });
      const secondUploadedPath = mockStorageUpload.mock.calls[1][1] as string;
      expect(mockStorageRemove).toHaveBeenLastCalledWith('expense-bills', [secondUploadedPath]);
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(/Mất kết nối máy chủ/i);
    } finally {
      canvasMocks.restore();
    }
  });
});
