import React, { useState, useMemo } from 'react';
import { format, subDays, parseISO } from 'date-fns';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Bot,
  CalendarClock,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Wallet,
  Target,
  ArrowRight,
  Loader2,
  Database,
} from 'lucide-react';
import {
  formatVND,
  formatShortVND,
  getTodayStr,
  getCurrentMonthStr,
  getGreetingByHour,
  formatFullDateHeader,
  occursOnDate,
  timeToMinutes,
  hasTimeOverlap,
  getDaysUntil,
} from '../utils/formatters';
import { useToast } from '../components/ToastContext';
import type { AppDataState, AppTab, AiDailyPlan, DataMode } from '../types';

interface DashboardViewProps {
  data: AppDataState;
  mode: DataMode;
  onNavigate: (tab: AppTab) => void;
  onSeedFirebase?: () => Promise<void>;
  loadingData: boolean;
}

const PIE_COLORS = ['#059669', '#2563EB', '#94A3B8'];

export function DashboardView({
  data,
  mode,
  onNavigate,
  onSeedFirebase,
  loadingData,
}: DashboardViewProps) {
  const { showToast } = useToast();
  const [aiPlan, setAiPlan] = useState<AiDailyPlan | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const todayStr = getTodayStr();
  const currentMonth = getCurrentMonthStr();
  const todayDow = new Date().getDay();

  // KPIs
  const todayTasks = useMemo(
    () => data.tasks.filter((t) => t.deadline === todayStr || t.startDate === todayStr),
    [data.tasks, todayStr]
  );
  const doneTasksCount = data.tasks.filter((t) => t.status === 'done').length;
  const pendingTasksCount = data.tasks.filter((t) => t.status !== 'done').length;

  const todaySchedules = useMemo(
    () => data.schedules.filter((s) => occursOnDate(s, todayStr)),
    [data.schedules, todayStr]
  );
  const todaySubjects = useMemo(
    () => data.subjects.filter((sub) => sub.dayOfWeek === todayDow),
    [data.subjects, todayDow]
  );

  // Combine timeline items for today and detect overlaps
  const timelineItems = useMemo(() => {
    const items = [
      ...todaySchedules.map((s) => ({
        id: s.id,
        title: s.title,
        startTime: s.startTime,
        endTime: s.endTime,
        category: s.category,
        location: s.location || '',
        kind: 'schedule' as const,
      })),
      ...todaySubjects.map((sub) => ({
        id: sub.id,
        title: `${sub.code} · ${sub.name}`,
        startTime: sub.startTime,
        endTime: sub.endTime,
        category: 'Lịch học',
        location: sub.room || '',
        kind: 'study' as const,
      })),
    ].sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

    return items.map((item, idx) => {
      const hasConflict = items.some(
        (other, oIdx) =>
          oIdx !== idx && hasTimeOverlap(item.startTime, item.endTime, other.startTime, other.endTime)
      );
      return { ...item, hasConflict };
    });
  }, [todaySchedules, todaySubjects]);

  // Finance KPIs
  const todayExpense = useMemo(
    () =>
      data.transactions
        .filter((t) => t.type === 'expense' && t.date === todayStr)
        .reduce((sum, t) => sum + t.amount, 0),
    [data.transactions, todayStr]
  );

  const monthExpense = useMemo(
    () =>
      data.transactions
        .filter((t) => t.type === 'expense' && t.date.startsWith(currentMonth))
        .reduce((sum, t) => sum + t.amount, 0),
    [data.transactions, currentMonth]
  );

  const totalBudgetLimit = useMemo(() => {
    const totalEntry = data.budgets.find(
      (b) => b.month === currentMonth && b.category === 'Tổng ngân sách'
    );
    if (totalEntry) return totalEntry.limitAmount;
    const sumCat = data.budgets
      .filter((b) => b.month === currentMonth)
      .reduce((s, b) => s + b.limitAmount, 0);
    return sumCat > 0 ? sumCat : data.profile?.monthlyBudgetDefault || 10000000;
  }, [data.budgets, currentMonth, data.profile]);

  const remainingBudget = totalBudgetLimit - monthExpense;

  // 7-day spending chart data
  const spending7Days = useMemo(() => {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = subDays(new Date(), i);
      const dStr = format(d, 'yyyy-MM-dd');
      const total = data.transactions
        .filter((t) => t.type === 'expense' && t.date === dStr)
        .reduce((s, t) => s + t.amount, 0);
      days.push({
        label: format(d, 'dd/MM'),
        amount: total,
      });
    }
    return days;
  }, [data.transactions]);

  // Task completion pie data
  const taskStatusData = useMemo(() => {
    const done = data.tasks.filter((t) => t.status === 'done').length;
    const inProgress = data.tasks.filter((t) => t.status === 'in_progress').length;
    const todo = data.tasks.filter((t) => t.status === 'todo').length;
    return [
      { name: 'Hoàn thành', value: done },
      { name: 'Đang làm', value: inProgress },
      { name: 'Chưa làm', value: todo },
    ];
  }, [data.tasks]);

  // Time utilization by category (hours)
  const timeAllocation = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of timelineItems) {
      const mins = Math.max(0, timeToMinutes(item.endTime) - timeToMinutes(item.startTime));
      map[item.category] = (map[item.category] || 0) + mins / 60;
    }
    return Object.entries(map).map(([name, hours]) => ({
      name,
      hours: Number(hours.toFixed(1)),
    }));
  }, [timelineItems]);

  // Upcoming / overdue tasks & assignments
  const urgentAlerts = useMemo(() => {
    const taskAlerts = data.tasks
      .filter((t) => t.status !== 'done' && getDaysUntil(t.deadline) <= 1)
      .map((t) => ({
        id: t.id,
        title: t.title,
        days: getDaysUntil(t.deadline),
        kind: 'Công việc',
        tab: 'tasks' as AppTab,
      }));
    const studyAlerts = data.assignments
      .filter((a) => a.status !== 'completed' && getDaysUntil(a.dueDate) <= 2)
      .map((a) => ({
        id: a.id,
        title: `${a.title} (${a.subjectName})`,
        days: getDaysUntil(a.dueDate),
        kind: 'Bài tập',
        tab: 'study' as AppTab,
      }));
    return [...taskAlerts, ...studyAlerts].slice(0, 5);
  }, [data.tasks, data.assignments]);

  const isEmptyAccount =
    data.tasks.length === 0 &&
    data.schedules.length === 0 &&
    data.transactions.length === 0 &&
    data.subjects.length === 0;

  const handleGenerateDailyPlan = async () => {
    setAiLoading(true);
    try {
      const res = await fetch('/api/ai/daily-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          todayStr,
          schedules: todaySchedules,
          tasks: data.tasks.filter((t) => t.status !== 'done'),
          subjects: todaySubjects,
          assignments: data.assignments.filter((a) => a.status !== 'completed'),
          transactions: data.transactions.filter((t) => t.date.startsWith(currentMonth)),
          budgets: data.budgets.filter((b) => b.month === currentMonth),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Không thể tạo kế hoạch ngày từ AI.');
      }
      setAiPlan(json as AiDailyPlan);
      showToast('AI đã phân tích xong dữ liệu và lập kế hoạch hôm nay.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi kết nối trợ lý AI.', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSeedClick = async () => {
    if (!onSeedFirebase) return;
    setSeeding(true);
    try {
      await onSeedFirebase();
      showToast('Đã khởi tạo dữ liệu mẫu vào tài khoản Firebase của bạn.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể khởi tạo dữ liệu mẫu.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  if (loadingData) {
    return (
      <div className="space-y-6">
        <div className="h-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Greeting & Primary CTA */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {getGreetingByHour()}, {data.profile?.displayName || 'Bạn'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {formatFullDateHeader()}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {mode === 'firebase' && isEmptyAccount && onSeedFirebase && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedClick}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {seeding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4 text-blue-600" />}
              Khởi tạo dữ liệu mẫu
            </button>
          )}
          <button
            type="button"
            disabled={aiLoading}
            onClick={handleGenerateDailyPlan}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bot className="w-4 h-4" />}
            AI LẬP KẾ HOẠCH HÔM NAY
          </button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Công việc hôm nay</span>
            <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-2 tabular-nums">
            {todayTasks.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Hạn hoặc bắt đầu trong ngày
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Công việc đã hoàn thành</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2 tabular-nums">
            {doneTasksCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Chưa hoàn thành: {pendingTasksCount} nhiệm vụ
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Lịch học & làm việc hôm nay</span>
            <CalendarClock className="w-4 h-4 text-purple-600 dark:text-purple-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-2 tabular-nums">
            {todaySchedules.length + todaySubjects.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {todaySchedules.length} lịch cá nhân · {todaySubjects.length} môn học
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Tổng chi tiêu trong ngày</span>
            <Wallet className="w-4 h-4 text-slate-600 dark:text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-2 tabular-nums">
            {formatVND(todayExpense)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Tổng chi tháng: {formatVND(monthExpense)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Ngân sách tháng còn lại</span>
            <Wallet className={`w-4 h-4 ${remainingBudget < 0 ? 'text-rose-600' : 'text-emerald-600'}`} />
          </div>
          <p
            className={`text-2xl font-bold mt-2 tabular-nums ${
              remainingBudget < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatVND(remainingBudget)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Hạn mức tháng: {formatVND(totalBudgetLimit)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Cảnh báo đến hạn</span>
            <AlertTriangle className={`w-4 h-4 ${urgentAlerts.length > 0 ? 'text-amber-600' : 'text-slate-400'}`} />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-2 tabular-nums">
            {urgentAlerts.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Công việc / bài tập cần xử lý sớm
          </p>
        </div>
      </div>

      {/* Main Split: Timeline + AI Daily Insight */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Today Timeline */}
        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Lịch trình hôm nay
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('schedule')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              Xem lịch đầy đủ
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {timelineItems.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <Clock className="w-8 h-8 text-slate-300 dark:text-slate-600 mb-2" />
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
                Hôm nay chưa có sự kiện hoặc lịch học nào.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('schedule')}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800"
              >
                Thêm lịch trình mới
              </button>
            </div>
          ) : (
            <div className="space-y-3 divide-y divide-slate-100 dark:divide-slate-800">
              {timelineItems.map((item) => (
                <div key={`${item.kind}_${item.id}`} className="pt-3 first:pt-0 flex items-start gap-3">
                  <div className="w-24 shrink-0 font-mono text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums pt-0.5">
                    {item.startTime} – {item.endTime}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {item.category}
                      {item.location ? ` · ${item.location}` : ''}
                    </p>
                    {item.hasConflict && (
                      <p className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        Phát hiện trùng khung giờ
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {urgentAlerts.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
                Nhiệm vụ sắp đến hạn / quá hạn
              </h3>
              <div className="space-y-2">
                {urgentAlerts.map((alert) => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => onNavigate(alert.tab)}
                    className="w-full text-left flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/80 dark:hover:bg-amber-950/50 transition-colors"
                  >
                    <span className="text-slate-800 dark:text-slate-200 truncate font-medium">
                      {alert.kind}: {alert.title}
                    </span>
                    <span
                      className={`shrink-0 font-semibold tabular-nums ${
                        alert.days < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {alert.days < 0
                        ? `Quá hạn ${Math.abs(alert.days)} ngày`
                        : alert.days === 0
                        ? 'Hôm nay'
                        : `Còn ${alert.days} ngày`}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* AI Daily Insight Panel */}
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  AI Daily Insight
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Phân tích ưu tiên, trùng lịch, hạn chót và ngân sách từ dữ liệu thực tế
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('ai')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Mở Trợ lý AI
            </button>
          </div>

          {!aiPlan ? (
            <div className="flex-1 flex flex-col justify-between bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-xl p-5">
              <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
                <p>
                  <span className="font-semibold text-slate-900 dark:text-white">Tình trạng tức thời: </span>
                  Bạn đang có <span className="font-semibold tabular-nums">{pendingTasksCount}</span> công việc chưa hoàn thành và{' '}
                  <span className="font-semibold tabular-nums">{timelineItems.length}</span> khung giờ đã xếp lịch hôm nay.
                </p>
                <p>
                  <span className="font-semibold text-slate-900 dark:text-white">Ngân sách tháng: </span>
                  Đã chi <span className="font-semibold tabular-nums">{formatVND(monthExpense)}</span> trên tổng hạn mức{' '}
                  <span className="font-semibold tabular-nums">{formatVND(totalBudgetLimit)}</span> (
                  {Math.round((monthExpense / Math.max(1, totalBudgetLimit)) * 100)}%).
                </p>
                {timelineItems.some((t) => t.hasConflict) && (
                  <p className="text-rose-600 dark:text-rose-400 font-medium">
                    Lưu ý: Đang có khung giờ trùng lặp trong lịch trình hôm nay. Hãy nhấn “AI LẬP KẾ HOẠCH HÔM NAY” để AI đề xuất sắp xếp lại.
                  </p>
                )}
              </div>
              <div className="mt-5">
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={handleGenerateDailyPlan}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors"
                >
                  {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
                  Phân tích & Đề xuất lịch trình tối ưu
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-sm">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                    Ưu tiên hàng đầu hôm nay
                  </p>
                  <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 list-disc list-inside">
                    {aiPlan.topPriorities.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                    Trùng lịch & Hạn chót
                  </p>
                  {aiPlan.conflicts.length === 0 && aiPlan.upcomingDeadlines.length === 0 ? (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400">
                      Không phát hiện xung đột lịch trình.
                    </p>
                  ) : (
                    <ul className="space-y-1 text-xs text-amber-700 dark:text-amber-400 list-disc list-inside">
                      {aiPlan.conflicts.map((c, i) => (
                        <li key={`c_${i}`}>{c}</li>
                      ))}
                      {aiPlan.upcomingDeadlines.map((d, i) => (
                        <li key={`d_${i}`}>{d}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900 text-xs text-slate-700 dark:text-slate-200 space-y-1">
                <p>
                  <span className="font-semibold">Tài chính: </span>
                  {aiPlan.budgetAssessment}
                </p>
                <p>
                  <span className="font-semibold">Cải thiện lịch trình: </span>
                  {aiPlan.improvementTip}
                </p>
              </div>

              {aiPlan.timeline.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                    Đề xuất timeline tối ưu cho hôm nay
                  </p>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                    {aiPlan.timeline.map((slot, idx) => (
                      <div key={idx} className="py-2 flex items-start gap-3 text-xs">
                        <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 w-24 shrink-0 tabular-nums">
                          {slot.time}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{slot.title}</p>
                          <p className="text-slate-500 dark:text-slate-400">
                            {slot.category} · {slot.reason}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 7-day Expense BarChart */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-4">
            Chi tiêu 7 ngày gần nhất (VND)
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={spending7Days}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={formatShortVND} tick={{ fontSize: 11 }} width={48} />
                <Tooltip
                  formatter={(value: unknown) => [formatVND(Number(value)), 'Chi tiêu']}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="amount" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Task Completion PieChart */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-4">
            Tỷ lệ hoàn thành công việc
          </h3>
          {data.tasks.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              Chưa có dữ liệu công việc.
            </div>
          ) : (
            <div className="h-56 w-full flex flex-col items-center">
              <ResponsiveContainer width="100%" height="82%">
                <PieChart>
                  <Pie
                    data={taskStatusData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={45}
                    outerRadius={70}
                    paddingAngle={3}
                  >
                    {taskStatusData.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                <span>Hoàn thành: {taskStatusData[0].value}</span>
                <span>Đang làm: {taskStatusData[1].value}</span>
                <span>Chưa làm: {taskStatusData[2].value}</span>
              </div>
            </div>
          )}
        </div>

        {/* Time Allocation + Personal Goals Progress */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Sử dụng thời gian & Mục tiêu
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('goals')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Chi tiết
              </button>
            </div>

            {timeAllocation.length > 0 && (
              <div className="mb-4 space-y-1.5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Phân bổ giờ hôm nay
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                  {timeAllocation.map((t) => (
                    <span key={t.name}>
                      {t.name}: <strong>{t.hours}h</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3">
            {data.goals.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                <Target className="w-6 h-6 mx-auto mb-1 opacity-50" />
                Chưa có mục tiêu cá nhân.
              </div>
            ) : (
              data.goals.slice(0, 3).map((g) => (
                <div key={g.id}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate pr-2">
                      {g.title}
                    </span>
                    <span className="font-semibold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
                      {g.progress}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 dark:bg-blue-500 rounded-full"
                      style={{ width: `${g.progress}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
