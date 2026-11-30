import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import type { ClanSettings, EntryType, Expense, FundEntry, Member } from '../../types/database';

const DEFAULT_SETTINGS: ClanSettings = {
  id: 1,
  monthly_fund_amount: 50000,
  opening_balance: 0,
  updated_at: '',
};

const PAGE_SIZE = 1000;

/** Fetches all PostgREST pages using `.range()` so queries never silently truncate at 1,000 rows. */
async function fetchAllPages<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const res = await fetchPage(from, from + PAGE_SIZE - 1);
    if (res?.error) {
      throw new Error(res.error.message || 'Không thể tải dữ liệu quỹ.');
    }
    const page = Array.isArray(res?.data) ? (res.data as T[]) : [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) {
      break;
    }
  }
  return rows;
}

/** Returns a Date anchored at UTC midnight of the user's current local calendar date. */
export function getLocalCalendarUtcMidnight(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

function sumAmounts(rows: Array<{ amount: number }> | null | undefined): number {
  if (!Array.isArray(rows)) {
    return 0;
  }
  return rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
}

export interface MonthlyFundInput {
  memberId: string;
  year: number;
  month: number;
  amount: number;
  note: string | null;
  updatedBy: string | null;
}

export interface UpdateFundInput {
  entryId: string;
  amount: number;
  note: string | null;
  updatedBy: string | null;
}

export interface DonationFineInput {
  memberId: string;
  year: number;
  entryType: Extract<EntryType, 'donation' | 'fine'>;
  amount: number;
  note: string | null;
  updatedBy: string | null;
}

export interface UseFundDataResult {
  members: Member[];
  yearEntries: FundEntry[];
  yearExpenses: Expense[];
  settings: ClanSettings;
  allTimeIncome: number;
  allTimeExpense: number;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  insertMonthlyFundEntry: (input: MonthlyFundInput) => Promise<FundEntry>;
  updateMonthlyFundEntry: (input: UpdateFundInput) => Promise<FundEntry>;
  deleteMonthlyFundEntry: (entryId: string) => Promise<void>;
  insertDonationOrFine: (input: DonationFineInput) => Promise<FundEntry>;
  updateDonationOrFine: (input: UpdateFundInput) => Promise<FundEntry>;
  deleteDonationOrFine: (entryId: string) => Promise<void>;
}

/**
 * Loads members, year-scoped fund entries/expenses, all-time cash totals, and clan settings,
 * and exposes split-permission CRUD mutations for monthly cells, donations, and fines.
 */
export function useFundData(selectedYear: number): UseFundDataResult {
  const [members, setMembers] = useState<Member[]>([]);
  const [yearEntries, setYearEntries] = useState<FundEntry[]>([]);
  const [yearExpenses, setYearExpenses] = useState<Expense[]>([]);
  const [settings, setSettings] = useState<ClanSettings>(DEFAULT_SETTINGS);
  const [allTimeIncome, setAllTimeIncome] = useState(0);
  const [allTimeExpense, setAllTimeExpense] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const yearEntriesRef = useRef<FundEntry[]>([]);
  yearEntriesRef.current = yearEntries;

  const loadData = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const [
        membersData,
        yearEntriesData,
        yearExpensesData,
        settingsRes,
        allEntriesData,
        allExpensesData,
      ] = await Promise.all([
        fetchAllPages<Member>((from, to) =>
          supabase
            .from('members')
            .select('*')
            .order('sort_order', { ascending: true })
            .order('ingame_name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllPages<FundEntry>((from, to) =>
          supabase
            .from('fund_entries')
            .select('*')
            .eq('year', selectedYear)
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllPages<Expense>((from, to) =>
          supabase
            .from('expenses')
            .select('*')
            .eq('year', selectedYear)
            .order('id', { ascending: true })
            .range(from, to)
        ),
        supabase.from('clan_settings').select('*').eq('id', 1).maybeSingle(),
        fetchAllPages<{ amount: number }>((from, to) =>
          supabase
            .from('fund_entries')
            .select('amount')
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllPages<{ amount: number }>((from, to) =>
          supabase
            .from('expenses')
            .select('amount')
            .order('id', { ascending: true })
            .range(from, to)
        ),
      ]);

      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }

      if (settingsRes?.error) {
        setError(settingsRes.error.message || 'Không thể tải dữ liệu quỹ.');
        setLoading(false);
        return;
      }

      setMembers(membersData);
      setYearEntries(yearEntriesData);
      setYearExpenses(yearExpensesData);
      setSettings((settingsRes?.data as ClanSettings | null) ?? DEFAULT_SETTINGS);
      setAllTimeIncome(sumAmounts(allEntriesData));
      setAllTimeExpense(sumAmounts(allExpensesData));
      setLoading(false);
    } catch (err) {
      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu quỹ.');
      setLoading(false);
    }
  }, [selectedYear]);

  useEffect(() => {
    mountedRef.current = true;
    void loadData();
    return () => {
      mountedRef.current = false;
    };
  }, [loadData]);

  const insertEntry = useCallback(
    async (payload: {
      member_id: string;
      year: number;
      entry_type: EntryType;
      month: number | null;
      amount: number;
      note: string | null;
      updated_by: string | null;
    }): Promise<FundEntry> => {
      if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
        throw new Error('Số tiền phải lớn hơn 0 đ.');
      }

      const { data, error: insertError } = await supabase
        .from('fund_entries')
        .insert(payload)
        .select()
        .single();

      if (insertError) {
        throw new Error(insertError.message || 'Không thể lưu khoản thu quỹ.');
      }

      const created = data as FundEntry;
      setYearEntries((prev) => [...prev, created]);
      setAllTimeIncome((prev) => prev + created.amount);
      return created;
    },
    []
  );

  const updateEntry = useCallback(async (input: UpdateFundInput): Promise<FundEntry> => {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error('Số tiền phải lớn hơn 0 đ. Hãy dùng Xoá ô quỹ nếu muốn xoá.');
    }

    const previous = yearEntriesRef.current.find((item) => item.id === input.entryId);
    const { data, error: updateError } = await supabase
      .from('fund_entries')
      .update({
        amount: Math.round(input.amount),
        note: input.note,
        updated_by: input.updatedBy,
      })
      .eq('id', input.entryId)
      .select()
      .single();

    if (updateError) {
      throw new Error(updateError.message || 'Không thể cập nhật khoản thu quỹ.');
    }

    const updated = data as FundEntry;
    const oldAmount = previous?.amount ?? updated.amount;
    setYearEntries((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    setAllTimeIncome((prev) => prev + (updated.amount - oldAmount));
    return updated;
  }, []);

  const deleteEntry = useCallback(async (entryId: string): Promise<void> => {
    const previous = yearEntriesRef.current.find((item) => item.id === entryId);
    const { error: deleteError } = await supabase
      .from('fund_entries')
      .delete()
      .eq('id', entryId);

    if (deleteError) {
      throw new Error(deleteError.message || 'Không thể xoá khoản thu quỹ.');
    }

    setYearEntries((prev) => prev.filter((item) => item.id !== entryId));
    if (previous) {
      setAllTimeIncome((prev) => Math.max(0, prev - previous.amount));
    }
  }, []);

  const insertMonthlyFundEntry = useCallback(
    (input: MonthlyFundInput) =>
      insertEntry({
        member_id: input.memberId,
        year: input.year,
        entry_type: 'monthly',
        month: input.month,
        amount: Math.round(input.amount),
        note: input.note,
        updated_by: input.updatedBy,
      }),
    [insertEntry]
  );

  const insertDonationOrFine = useCallback(
    (input: DonationFineInput) =>
      insertEntry({
        member_id: input.memberId,
        year: input.year,
        entry_type: input.entryType,
        month: null,
        amount: Math.round(input.amount),
        note: input.note,
        updated_by: input.updatedBy,
      }),
    [insertEntry]
  );

  return {
    members,
    yearEntries,
    yearExpenses,
    settings,
    allTimeIncome,
    allTimeExpense,
    loading,
    error,
    reload: loadData,
    insertMonthlyFundEntry,
    updateMonthlyFundEntry: updateEntry,
    deleteMonthlyFundEntry: deleteEntry,
    insertDonationOrFine,
    updateDonationOrFine: updateEntry,
    deleteDonationOrFine: deleteEntry,
  };
}
