import React, { useState, useMemo } from 'react';
import { format, subDays, parseISO } from 'date-fns';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  AlertTriangle,
  Bot,
  Loader2,
  Wallet,
  TrendingUp,
  TrendingDown,
  X,
} from 'lucide-react';
import {
  formatVND,
  formatShortVND,
  getTodayStr,
  getCurrentMonthStr,
  formatDateVN,
} from '../utils/formatters';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/ToastContext';
import {
  EXPENSE_CATEGORIES,
  INCOME_SOURCES,
  PAYMENT_METHODS,
  type FinancialTransaction,
  type MonthlyBudget,
  type TransactionType,
  type AiFinanceAnalysis,
} from '../types';

interface FinanceViewProps {
  transactions: FinancialTransaction[];
  budgets: MonthlyBudget[];
  onSaveTransaction: (input: Partial<FinancialTransaction>, existingId?: string) => Promise<void>;
  onDeleteTransaction: (id: string) => Promise<void>;
  onSaveBudget: (input: Partial<MonthlyBudget>, existingId?: string) => Promise<void>;
  onDeleteBudget: (id: string) => Promise<void>;
}

const CHART_COLORS = [
  '#2563EB',
  '#059669',
  '#7C3AED',
  '#D97706',
  '#DC2626',
  '#0891B2',
  '#4F46E5',
  '#DB2777',
  '#65A30D',
  '#64748B',
];

const PAGE_SIZE = 8;

export function FinanceView({
  transactions,
  budgets,
  onSaveTransaction,
  onDeleteTransaction,
  onSaveBudget,
  onDeleteBudget,
}: FinanceViewProps) {
  const { showToast } = useToast();
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthStr());
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<FinancialTransaction | null>(null);
  const [deleteTxTarget, setDeleteTxTarget] = useState<FinancialTransaction | null>(null);

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<MonthlyBudget | null>(null);
  const [deleteBudgetTarget, setDeleteBudgetTarget] = useState<MonthlyBudget | null>(null);

  const [aiAnalysis, setAiAnalysis] = useState<AiFinanceAnalysis | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [txForm, setTxForm] = useState<Partial<FinancialTransaction>>({
    type: 'expense',
    date: getTodayStr(),
    amount: 0,
    category: 'Ăn uống',
    paymentMethod: 'Tiền mặt',
    note: '',
  });

  const [budgetForm, setBudgetForm] = useState<Partial<MonthlyBudget>>({
    month: getCurrentMonthStr(),
    category: 'Tổng ngân sách',
    limitAmount: 10000000,
  });

  const monthTransactions = useMemo(
    () => transactions.filter((t) => t.date.startsWith(selectedMonth)),
    [transactions, selectedMonth]
  );

  const monthBudgets = useMemo(
    () => budgets.filter((b) => b.month === selectedMonth),
    [budgets, selectedMonth]
  );

  const totalIncome = useMemo(
    () => monthTransactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0),
    [monthTransactions]
  );
  const totalExpense = useMemo(
    () => monthTransactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0),
    [monthTransactions]
  );
  const balance = totalIncome - totalExpense;

  const todayExpense = useMemo(() => {
    const today = getTodayStr();
    return transactions
      .filter((t) => t.type === 'expense' && t.date === today)
      .reduce((s, t) => s + t.amount, 0);
  }, [transactions]);

  const weekExpense = useMemo(() => {
    const minDate = format(subDays(new Date(), 6), 'yyyy-MM-dd');
    return transactions
      .filter((t) => t.type === 'expense' && t.date >= minDate)
      .reduce((s, t) => s + t.amount, 0);
  }, [transactions]);

  // Budget status & 80% / 100% alerts
  const budgetStatusList = useMemo(() => {
    return monthBudgets.map((b) => {
      const used =
        b.category === 'Tổng ngân sách'
          ? totalExpense
          : monthTransactions
              .filter((t) => t.type === 'expense' && t.category === b.category)
              .reduce((s, t) => s + t.amount, 0);
      const pct = Math.round((used / Math.max(1, b.limitAmount)) * 100);
      return {
        ...b,
        used,
        remaining: b.limitAmount - used,
        pct,
        level: pct >= 100 ? ('exceeded' as const) : pct >= 80 ? ('warning' as const) : ('normal' as const),
      };
    });
  }, [monthBudgets, monthTransactions, totalExpense]);

  // Pie Chart data by expense category
  const expenseByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    monthTransactions
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        map[t.category] = (map[t.category] || 0) + t.amount;
      });
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [monthTransactions]);

  // Bar Chart daily expenses (last 10 active days or 7 days)
  const dailyBarData = useMemo(() => {
    const map: Record<string, number> = {};
    monthTransactions
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        map[t.date] = (map[t.date] || 0) + t.amount;
      });
    return Object.entries(map)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-10)
      .map(([d, amount]) => ({
        date: d.slice(5).split('-').reverse().join('/'),
        amount,
      }));
  }, [monthTransactions]);

  // Line Chart monthly trend
  const monthlyLineData = useMemo(() => {
    const map: Record<string, { income: number; expense: number }> = {};
    transactions.forEach((t) => {
      const m = t.date.slice(0, 7);
      if (!map[m]) map[m] = { income: 0, expense: 0 };
      if (t.type === 'income') map[m].income += t.amount;
      else map[m].expense += t.amount;
    });
    return Object.entries(map)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([month, v]) => ({
        month: month.split('-').reverse().join('/'),
        Thu: v.income,
        Chi: v.expense,
      }));
  }, [transactions]);

  // Filtered table
  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthTransactions
      .filter((t) => {
        if (typeFilter !== 'all' && t.type !== typeFilter) return false;
        if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
        if (q && !t.category.toLowerCase().includes(q) && !(t.note || '').toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [monthTransactions, typeFilter, categoryFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / PAGE_SIZE));
  const paginatedTx = filteredTransactions.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openTxModal = (type: TransactionType, existing?: FinancialTransaction) => {
    if (existing) {
      setEditingTx(existing);
      setTxForm({ ...existing });
    } else {
      setEditingTx(null);
      setTxForm({
        type,
        date: getTodayStr(),
        amount: 0,
        category: type === 'expense' ? 'Ăn uống' : 'Lương chính',
        paymentMethod: 'Chuyển khoản ngân hàng',
        note: '',
      });
    }
    setTxModalOpen(true);
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txForm.amount || Number(txForm.amount) <= 0) {
      showToast('Số tiền phải lớn hơn 0 VND.', 'warning');
      return;
    }
    if (!txForm.date || !txForm.category) {
      showToast('Vui lòng chọn ngày và danh mục.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await onSaveTransaction(txForm, editingTx?.id);
      showToast(editingTx ? 'Đã cập nhật giao dịch.' : 'Đã lưu giao dịch mới.', 'success');
      setTxModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi khi lưu giao dịch.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openBudgetModal = (existing?: MonthlyBudget) => {
    if (existing) {
      setEditingBudget(existing);
      setBudgetForm({ ...existing });
    } else {
      setEditingBudget(null);
      setBudgetForm({
        month: selectedMonth,
        category: 'Tổng ngân sách',
        limitAmount: 10000000,
      });
    }
    setBudgetModalOpen(true);
  };

  const handleSaveBudgetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!budgetForm.limitAmount || Number(budgetForm.limitAmount) <= 0) {
      showToast('Hạn mức ngân sách phải lớn hơn 0 VND.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await onSaveBudget(budgetForm, editingBudget?.id);
      showToast('Đã lưu hạn mức ngân sách.', 'success');
      setBudgetModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể lưu ngân sách.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunAiAdvisor = async () => {
    setAiLoading(true);
    try {
      const res = await fetch('/api/ai/analyze-finance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month: selectedMonth,
          transactions: monthTransactions,
          budgets: monthBudgets,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Lỗi phân tích tài chính.');
      setAiAnalysis(json as AiFinanceAnalysis);
      showToast('AI đã hoàn tất phân tích tài chính tháng này.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể phân tích tài chính.', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Quản lý Tài chính Cá nhân (VND)
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Theo dõi thu chi, hạn mức ngân sách 80% / 100% và cố vấn tài chính AI
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => {
              setSelectedMonth(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            aria-label="Chọn tháng"
          />
          <button
            type="button"
            onClick={() => openTxModal('income')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Thêm khoản thu
          </button>
          <button
            type="button"
            onClick={() => openTxModal('expense')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Thêm khoản chi
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tổng thu nhập tháng</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2 tabular-nums">
            {formatVND(totalIncome)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tổng chi tiêu tháng</span>
            <TrendingDown className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-2 tabular-nums">
            {formatVND(totalExpense)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Hôm nay: {formatVND(todayExpense)} · 7 ngày: {formatVND(weekExpense)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Số dư tháng</span>
            <Wallet className="w-4 h-4 text-blue-600" />
          </div>
          <p
            className={`text-2xl font-bold mt-2 tabular-nums ${
              balance >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatVND(balance)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Tỷ lệ tiết kiệm:{' '}
            {totalIncome > 0 ? `${Math.max(0, Math.round((balance / totalIncome) * 100))}%` : '0%'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Cố vấn tài chính AI</span>
            <Bot className="w-4 h-4 text-purple-600" />
          </div>
          <button
            type="button"
            disabled={aiLoading}
            onClick={handleRunAiAdvisor}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-900 dark:bg-purple-600 hover:bg-slate-800 dark:hover:bg-purple-500 text-white text-xs font-semibold transition-colors disabled:opacity-60"
          >
            {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
            Phân tích chi tiêu tháng
          </button>
        </div>
      </div>

      {/* AI Financial Advisor Output */}
      {aiAnalysis && (
        <div className="bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-900 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bot className="w-4 h-4 text-purple-600" />
              Nhận xét của AI Financial Advisor ({selectedMonth})
            </h2>
            <button
              type="button"
              onClick={() => setAiAnalysis(null)}
              className="text-xs text-slate-400 hover:text-slate-600"
            >
              Đóng
            </button>
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{aiAnalysis.overview}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 space-y-1.5">
              <p className="font-semibold text-slate-900 dark:text-white">
                Nhóm chi nhiều nhất & Xu hướng
              </p>
              <p className="text-slate-700 dark:text-slate-300">{aiAnalysis.topCategory}</p>
              <p className="text-amber-700 dark:text-amber-400">{aiAnalysis.trendWarning}</p>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 space-y-1.5">
              <p className="font-semibold text-slate-900 dark:text-white">
                Đề xuất tiết kiệm & Kế hoạch tháng tới
              </p>
              <ul className="list-disc list-inside text-slate-700 dark:text-slate-300 space-y-1">
                {aiAnalysis.savingSuggestions.map((s, i) => (
                  <li key={`s_${i}`}>{s}</li>
                ))}
                {aiAnalysis.nextMonthPlan.map((n, i) => (
                  <li key={`n_${i}`}>{n}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Budgets Section */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Ngân sách tháng {selectedMonth.split('-').reverse().join('/')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cảnh báo tự động khi sử dụng đạt 80% và vượt 100% hạn mức
            </p>
          </div>
          <button
            type="button"
            onClick={() => openBudgetModal()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Thiết lập ngân sách
          </button>
        </div>

        {budgetStatusList.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
            Chưa có ngân sách nào cho tháng này. Hãy thiết lập ngân sách tổng hoặc theo từng danh mục.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {budgetStatusList.map((b) => (
              <div
                key={b.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {b.category}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openBudgetModal(b)}
                      className="p-1 text-slate-400 hover:text-blue-600"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteBudgetTarget(b)}
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-600 dark:text-slate-300">
                    Đã dùng: <strong>{formatVND(b.used)}</strong> / {formatVND(b.limitAmount)}
                  </span>
                  <span
                    className={`font-bold ${
                      b.level === 'exceeded'
                        ? 'text-rose-600 dark:text-rose-400'
                        : b.level === 'warning'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {b.pct}%
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      b.level === 'exceeded'
                        ? 'bg-rose-600'
                        : b.level === 'warning'
                        ? 'bg-amber-500'
                        : 'bg-emerald-600'
                    }`}
                    style={{ width: `${Math.min(100, b.pct)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    Còn lại: {formatVND(b.remaining)}
                  </span>
                  {b.level === 'exceeded' && (
                    <span className="text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Vượt 100% ngân sách
                    </span>
                  )}
                  {b.level === 'warning' && (
                    <span className="text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Đạt ngưỡng cảnh báo 80%
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Charts Row: Pie + Bar + Line */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-4">
            Cơ cấu chi tiêu theo danh mục
          </h3>
          {expenseByCategory.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              Chưa có khoản chi trong tháng.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={expenseByCategory}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={45}
                    outerRadius={75}
                    paddingAngle={2}
                  >
                    {expenseByCategory.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: unknown) => formatVND(Number(v))} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-4">
            Chi tiêu theo ngày trong tháng
          </h3>
          {dailyBarData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              Chưa có dữ liệu chi tiêu.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyBarData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={formatShortVND} tick={{ fontSize: 11 }} width={48} />
                  <Tooltip formatter={(v: unknown) => [formatVND(Number(v)), 'Chi tiêu']} />
                  <Bar dataKey="amount" fill="#2563EB" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-4">
            Xu hướng Thu – Chi theo tháng
          </h3>
          {monthlyLineData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              Chưa có dữ liệu giao dịch.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthlyLineData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={formatShortVND} tick={{ fontSize: 11 }} width={48} />
                  <Tooltip formatter={(v: unknown) => formatVND(Number(v))} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line type="monotone" dataKey="Thu" stroke="#059669" strokeWidth={2} />
                  <Line type="monotone" dataKey="Chi" stroke="#DC2626" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Transactions Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo ghi chú, danh mục..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as 'all' | TransactionType);
              setPage(1);
            }}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="all">Tất cả Thu & Chi</option>
            <option value="income">Khoản thu</option>
            <option value="expense">Khoản chi</option>
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="all">Tất cả danh mục</option>
            {[...EXPENSE_CATEGORIES, ...INCOME_SOURCES].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {paginatedTx.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            Chưa có giao dịch nào trong tháng đã chọn.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="py-3 px-4">Ngày</th>
                  <th className="py-3 px-4">Loại</th>
                  <th className="py-3 px-4">Danh mục / Nguồn</th>
                  <th className="py-3 px-4">Phương thức</th>
                  <th className="py-3 px-4">Ghi chú</th>
                  <th className="py-3 px-4 text-right">Số tiền (VND)</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {paginatedTx.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-4 text-xs tabular-nums whitespace-nowrap">
                      {formatDateVN(tx.date)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          tx.type === 'income'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {tx.type === 'income' ? 'Thu nhập' : 'Chi tiêu'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {tx.category}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {tx.paymentMethod || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 max-w-xs truncate">
                      {tx.note || '—'}
                    </td>
                    <td
                      className={`py-3 px-4 text-sm font-bold text-right tabular-nums whitespace-nowrap ${
                        tx.type === 'income'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatVND(tx.amount)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openTxModal(tx.type, tx)}
                        className="p-1.5 text-slate-500 hover:text-blue-600"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTxTarget(tx)}
                        className="p-1.5 text-slate-500 hover:text-rose-600 ml-1"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span className="tabular-nums">
              Trang {page} / {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Trước
              </button>
              <button
                type="button"
                disabled={page === totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Sau
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Transaction Modal */}
      {txModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                {editingTx
                  ? 'Chỉnh sửa giao dịch'
                  : txForm.type === 'income'
                  ? 'Thêm khoản thu'
                  : 'Thêm khoản chi'}
              </h3>
              <button type="button" onClick={() => setTxModalOpen(false)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTx} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setTxForm((f) => ({ ...f, type: 'expense', category: 'Ăn uống' }))
                  }
                  className={`py-2 rounded-lg text-xs font-semibold border ${
                    txForm.type === 'expense'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Khoản chi
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTxForm((f) => ({ ...f, type: 'income', category: 'Lương chính' }))
                  }
                  className={`py-2 rounded-lg text-xs font-semibold border ${
                    txForm.type === 'income'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Khoản thu
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Ngày *</label>
                  <input
                    type="date"
                    required
                    value={txForm.date || ''}
                    onChange={(e) => setTxForm((f) => ({ ...f, date: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Số tiền (VND) *</label>
                  <input
                    type="number"
                    required
                    min={1000}
                    step={1000}
                    value={txForm.amount || ''}
                    onChange={(e) => setTxForm((f) => ({ ...f, amount: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  {txForm.type === 'income' ? 'Nguồn thu *' : 'Danh mục chi tiêu *'}
                </label>
                <select
                  value={txForm.category || ''}
                  onChange={(e) => setTxForm((f) => ({ ...f, category: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {(txForm.type === 'income' ? INCOME_SOURCES : EXPENSE_CATEGORIES).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Phương thức thanh toán</label>
                <select
                  value={txForm.paymentMethod || 'Tiền mặt'}
                  onChange={(e) => setTxForm((f) => ({ ...f, paymentMethod: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Ghi chú</label>
                <input
                  type="text"
                  value={txForm.note || ''}
                  onChange={(e) => setTxForm((f) => ({ ...f, note: e.target.value }))}
                  placeholder="Chi tiết khoản thu / chi..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTxModalOpen(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white"
                >
                  {saving ? 'Đang lưu...' : 'Lưu giao dịch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Budget Modal */}
      {budgetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Thiết lập hạn mức ngân sách</h3>
              <button type="button" onClick={() => setBudgetModalOpen(false)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveBudgetSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Tháng *</label>
                <input
                  type="month"
                  required
                  value={budgetForm.month || selectedMonth}
                  onChange={(e) => setBudgetForm((b) => ({ ...b, month: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Áp dụng cho *</label>
                <select
                  value={budgetForm.category || 'Tổng ngân sách'}
                  onChange={(e) => setBudgetForm((b) => ({ ...b, category: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="Tổng ngân sách">Tổng ngân sách tháng</option>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Hạn mức tối đa (VND) *</label>
                <input
                  type="number"
                  required
                  min={10000}
                  step={50000}
                  value={budgetForm.limitAmount || ''}
                  onChange={(e) => setBudgetForm((b) => ({ ...b, limitAmount: Number(e.target.value) }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBudgetModalOpen(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white"
                >
                  Lưu ngân sách
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTxTarget)}
        title="Xóa giao dịch tài chính"
        message={`Xác nhận xóa giao dịch ${deleteTxTarget?.category} (${formatVND(deleteTxTarget?.amount || 0)})?`}
        confirmLabel="Xóa giao dịch"
        onConfirm={async () => {
          if (!deleteTxTarget) return;
          await onDeleteTransaction(deleteTxTarget.id);
          showToast('Đã xóa giao dịch.', 'success');
          setDeleteTxTarget(null);
        }}
        onCancel={() => setDeleteTxTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteBudgetTarget)}
        title="Xóa hạn mức ngân sách"
        message={`Xác nhận xóa hạn mức ngân sách cho “${deleteBudgetTarget?.category}”?`}
        confirmLabel="Xóa"
        onConfirm={async () => {
          if (!deleteBudgetTarget) return;
          await onDeleteBudget(deleteBudgetTarget.id);
          showToast('Đã xóa ngân sách.', 'success');
          setDeleteBudgetTarget(null);
        }}
        onCancel={() => setDeleteBudgetTarget(null)}
      />
    </div>
  );
}
