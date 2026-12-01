import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchAllPages } from '../../lib/pagination';
import { supabase } from '../../lib/supabase';
import type { ClanSettings, EntryType, Expense, FundEntry, Member } from '../../types/database';

const DEFAULT_SETTINGS: ClanSettings = {
  id: 1,
  monthly_fund_amount: 50000,
  opening_balance: 0,
  updated_at: '',
};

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
  sharedYearIncome: number | null;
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

interface SharedTreasuryTotalsRow {
  year_income?: number | string | null;
  year_expense?: number | string | null;
  all_time_income?: number | string | null;
  all_time_expense?: number | string | null;
}

function parseFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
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
  const [sharedYearIncome, setSharedYearIncome] = useState<number | null>(null);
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
      const rpcPromise =
        typeof supabase.rpc === 'function'
          ? Promise.resolve(
              supabase.rpc('get_shared_treasury_totals', { p_year: selectedYear })
            ).catch(() => null)
          : Promise.resolve(null);

      const [
        membersData,
        yearEntriesData,
        yearExpensesData,
        settingsRes,
        allEntriesData,
        allExpensesData,
        rpcRes,
      ] = await Promise.all([
        fetchAllPages<Member>(
          (from, to) =>
            supabase
              .from('members')
              .select('*')
              .order('sort_order', { ascending: true })
              .order('ingame_name', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
          'Không thể tải dữ liệu quỹ.'
        ),
        fetchAllPages<FundEntry>(
          (from, to) =>
            supabase
              .from('fund_entries')
              .select('*')
              .eq('year', selectedYear)
              .order('id', { ascending: true })
              .range(from, to),
          'Không thể tải dữ liệu quỹ.'
        ),
        fetchAllPages<Expense>(
          (from, to) =>
            supabase
              .from('expenses')
              .select('*')
              .eq('year', selectedYear)
              .order('id', { ascending: true })
              .range(from, to),
          'Không thể tải dữ liệu quỹ.'
        ),
        supabase.from('clan_settings').select('*').eq('id', 1).maybeSingle(),
        fetchAllPages<{ amount: number }>(
          (from, to) =>
            supabase
              .from('fund_entries')
              .select('amount')
              .order('id', { ascending: true })
              .range(from, to),
          'Không thể tải dữ liệu quỹ.'
        ),
        fetchAllPages<{ amount: number }>(
          (from, to) =>
            supabase
              .from('expenses')
              .select('amount')
              .order('id', { ascending: true })
              .range(from, to),
          'Không thể tải dữ liệu quỹ.'
        ),
        rpcPromise,
      ]);

      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }

      if (settingsRes?.error) {
        setError(settingsRes.error.message || 'Không thể tải dữ liệu quỹ.');
        setLoading(false);
        return;
      }

      const rawRpcData = rpcRes && !rpcRes.error ? rpcRes.data : null;
      const rpcRow = (
        Array.isArray(rawRpcData) ? rawRpcData[0] : rawRpcData
      ) as SharedTreasuryTotalsRow | null;
      const rpcYearIncome = rpcRow ? parseFiniteNumber(rpcRow.year_income) : null;
      const rpcAllTimeIncome = rpcRow ? parseFiniteNumber(rpcRow.all_time_income) : null;
      const rpcAllTimeExpense = rpcRow ? parseFiniteNumber(rpcRow.all_time_expense) : null;

      setMembers(membersData);
      setYearEntries(yearEntriesData);
      setYearExpenses(yearExpensesData);
      setSettings((settingsRes?.data as ClanSettings | null) ?? DEFAULT_SETTINGS);
      setSharedYearIncome(rpcYearIncome);
      setAllTimeIncome(rpcAllTimeIncome ?? sumAmounts(allEntriesData));
      setAllTimeExpense(rpcAllTimeExpense ?? sumAmounts(allExpensesData));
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
      const roundedAmount = Math.round(payload.amount);
      if (!Number.isFinite(payload.amount) || roundedAmount <= 0) {
        throw new Error('Số tiền phải lớn hơn 0 đ.');
      }

      const { data, error: insertError } = await supabase
        .from('fund_entries')
        .insert({ ...payload, amount: roundedAmount })
        .select()
        .single();

      if (insertError) {
        throw new Error(insertError.message || 'Không thể lưu khoản thu quỹ.');
      }

      const created = data as FundEntry;
      setYearEntries((prev) => [...prev, created]);
      setAllTimeIncome((prev) => prev + created.amount);
      if (created.year === selectedYear) {
        setSharedYearIncome((prev) => (prev === null ? null : prev + created.amount));
      }
      return created;
    },
    [selectedYear]
  );

  const updateEntry = useCallback(async (input: UpdateFundInput): Promise<FundEntry> => {
    const roundedAmount = Math.round(input.amount);
    if (!Number.isFinite(input.amount) || roundedAmount <= 0) {
      throw new Error('Số tiền phải lớn hơn 0 đ. Hãy dùng Xoá ô quỹ nếu muốn xoá.');
    }

    const previous = yearEntriesRef.current.find((item) => item.id === input.entryId);
    const { data, error: updateError } = await supabase
      .from('fund_entries')
      .update({
        amount: roundedAmount,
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
    setSharedYearIncome((prev) =>
      prev === null ? null : prev + (updated.amount - oldAmount)
    );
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
      setSharedYearIncome((prev) =>
        prev === null ? null : Math.max(0, prev - previous.amount)
      );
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
    sharedYearIncome,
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
