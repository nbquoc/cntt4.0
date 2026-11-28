import React, { useState, useMemo } from 'react';
import { format, startOfWeek, endOfWeek, parseISO } from 'date-fns';
import { Download, Printer, Bot, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  formatVND,
  getTodayStr,
  getCurrentMonthStr,
  occursOnDate,
  timeToMinutes,
  exportToCSV,
  getDaysUntil,
} from '../utils/formatters';
import { useToast } from '../components/ToastContext';
import type { AppDataState, AiReport } from '../types';

interface ReportsViewProps {
  data: AppDataState;
  onSaveAiReport: (report: Omit<AiReport, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
}

export function ReportsView({ data, onSaveAiReport }: ReportsViewProps) {
  const { showToast } = useToast();
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('week');
  const [generating, setGenerating] = useState(false);

  const todayStr = getTodayStr();
  const currentMonth = getCurrentMonthStr();

  const periodRange = useMemo(() => {
    const now = new Date();
    if (period === 'day') {
      return { start: todayStr, end: todayStr, label: `Ngày ${format(now, 'dd/MM/yyyy')}` };
    }
    if (period === 'week') {
      const s = format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');
      const e = format(endOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');
      return {
        start: s,
        end: e,
        label: `Tuần ${format(parseISO(s), 'dd/MM')} – ${format(parseISO(e), 'dd/MM/yyyy')}`,
      };
    }
    return {
      start: `${currentMonth}-01`,
      end: `${currentMonth}-31`,
      label: `Tháng ${currentMonth.split('-').reverse().join('/')}`,
    };
  }, [period, todayStr, currentMonth]);

  // Time report
  const timeMetrics = useMemo(() => {
    let workMins = 0;
    let studyMins = 0;
    let personalMins = 0;

    if (period === 'day') {
      data.schedules
        .filter((s) => occursOnDate(s, todayStr))
        .forEach((s) => {
          const mins = Math.max(0, timeToMinutes(s.endTime) - timeToMinutes(s.startTime));
          if (s.category === 'Công việc') workMins += mins;
          else if (s.category === 'Học tập') studyMins += mins;
          else personalMins += mins;
        });
      const dow = new Date().getDay();
      data.subjects
        .filter((sub) => sub.dayOfWeek === dow)
        .forEach((sub) => {
          studyMins += Math.max(0, timeToMinutes(sub.endTime) - timeToMinutes(sub.startTime));
        });
    } else {
      data.schedules
        .filter((s) => s.date >= periodRange.start && s.date <= periodRange.end)
        .forEach((s) => {
          const mins = Math.max(0, timeToMinutes(s.endTime) - timeToMinutes(s.startTime));
          if (s.category === 'Công việc') workMins += mins;
          else if (s.category === 'Học tập') studyMins += mins;
          else personalMins += mins;
        });
      const weekMultiplier = period === 'month' ? 4 : 1;
      data.subjects.forEach((sub) => {
        studyMins += Math.max(0, timeToMinutes(sub.endTime) - timeToMinutes(sub.startTime)) * weekMultiplier;
      });
    }

    const periodTasks = data.tasks.filter(
      (t) => t.deadline >= periodRange.start && t.deadline <= periodRange.end
    );
    const doneTasks = periodTasks.filter((t) => t.status === 'done').length;
    const pendingTasks = periodTasks.length - doneTasks;

    return {
      workHours: (workMins / 60).toFixed(1),
      studyHours: (studyMins / 60).toFixed(1),
      personalHours: (personalMins / 60).toFixed(1),
      doneTasks,
      pendingTasks,
      totalTasks: periodTasks.length,
    };
  }, [data.schedules, data.subjects, data.tasks, period, periodRange, todayStr]);

  // Finance report
  const financeMetrics = useMemo(() => {
    const txs = data.transactions.filter(
      (t) => t.date >= periodRange.start && t.date <= periodRange.end
    );
    const income = txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const expense = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const balance = income - expense;
    const catMap: Record<string, number> = {};
    txs
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        catMap[t.category] = (catMap[t.category] || 0) + t.amount;
      });
    const topCat = Object.entries(catMap).sort((a, b) => b[1] - a[1])[0];
    const savingRate = income > 0 ? Math.max(0, Math.round((balance / income) * 100)) : 0;

    return {
      income,
      expense,
      balance,
      topCategory: topCat ? `${topCat[0]} (${formatVND(topCat[1])})` : 'Chưa có chi tiêu',
      savingRate,
    };
  }, [data.transactions, periodRange]);

  // Study report
  const studyMetrics = useMemo(() => {
    const total = data.assignments.length;
    const done = data.assignments.filter((a) => a.status === 'completed').length;
    const overdue = data.assignments.filter(
      (a) => a.status !== 'completed' && getDaysUntil(a.dueDate) < 0
    ).length;
    const rate = total > 0 ? Math.round((done / total) * 100) : 0;
    const bySubject = data.subjects.map((sub) => {
      const items = data.assignments.filter((a) => a.subjectId === sub.id);
      const subDone = items.filter((a) => a.status === 'completed').length;
      return {
        name: `${sub.code} - ${sub.name}`,
        done: subDone,
        total: items.length,
        pct: items.length > 0 ? Math.round((subDone / items.length) * 100) : 0,
      };
    });
    return { total, done, overdue, rate, bySubject };
  }, [data.assignments, data.subjects]);

  const handleGenerateAiReport = async () => {
    setGenerating(true);
    try {
      const res = await fetch('/api/ai/performance-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          period,
          periodLabel: periodRange.label,
          metrics: {
            timeMetrics,
            financeMetrics,
            studyMetrics,
            goalsCount: data.goals.length,
            avgGoalProgress:
              data.goals.length > 0
                ? Math.round(data.goals.reduce((s, g) => s + g.progress, 0) / data.goals.length)
                : 0,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Không thể tạo báo cáo AI.');
      await onSaveAiReport({
        period,
        periodLabel: periodRange.label,
        summary: json.summary,
        strengths: json.strengths || [],
        improvements: json.improvements || [],
        nextPlan: json.nextPlan || [],
      });
      showToast('Đã tạo và lưu báo cáo đánh giá hiệu suất AI.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi tạo báo cáo AI.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleExportCSV = () => {
    exportToCSV(
      `Bao_cao_hieu_suat_${period}_${todayStr}.csv`,
      ['Nhóm chỉ số', 'Chỉ tiêu', 'Giá trị'],
      [
        ['Kỳ báo cáo', 'Khoảng thời gian', periodRange.label],
        ['Thời gian', 'Giờ làm việc', `${timeMetrics.workHours} giờ`],
        ['Thời gian', 'Giờ học tập', `${timeMetrics.studyHours} giờ`],
        ['Thời gian', 'Giờ cá nhân', `${timeMetrics.personalHours} giờ`],
        ['Công việc', 'Hoàn thành / Tổng số', `${timeMetrics.doneTasks}/${timeMetrics.totalTasks}`],
        ['Tài chính', 'Tổng thu nhập', formatVND(financeMetrics.income)],
        ['Tài chính', 'Tổng chi tiêu', formatVND(financeMetrics.expense)],
        ['Tài chính', 'Số dư', formatVND(financeMetrics.balance)],
        ['Tài chính', 'Nhóm chi lớn nhất', financeMetrics.topCategory],
        ['Tài chính', 'Tỷ lệ tiết kiệm', `${financeMetrics.savingRate}%`],
        ['Học tập', 'Tỷ lệ hoàn thành bài tập', `${studyMetrics.rate}%`],
        ['Học tập', 'Số bài tập trễ hạn', studyMetrics.overdue],
      ]
    );
    showToast('Đã xuất tệp báo cáo CSV.', 'success');
  };

  const latestReport = data.aiReports[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Báo cáo & Đánh giá Hiệu suất
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Tổng hợp số liệu thời gian, tài chính, học tập và đánh giá từ AI ({periodRange.label})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(
              [
                { id: 'day', label: 'Ngày' },
                { id: 'week', label: 'Tuần' },
                { id: 'month', label: 'Tháng' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  period === p.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-4 h-4" />
            Xuất CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Printer className="w-4 h-4" />
            In / Xuất PDF
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerateAiReport}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bot className="w-4 h-4" />}
            AI Đánh giá hiệu suất
          </button>
        </div>
      </div>

      {/* 3 Report Pillars */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Time Report */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Báo cáo Thời gian & Công việc
          </h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Thời gian làm việc</span>
              <span className="font-semibold tabular-nums">{timeMetrics.workHours} giờ</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Thời gian học tập</span>
              <span className="font-semibold tabular-nums">{timeMetrics.studyHours} giờ</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Thời gian cá nhân / gia đình</span>
              <span className="font-semibold tabular-nums">{timeMetrics.personalHours} giờ</span>
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-between">
              <span className="text-slate-500">Công việc hoàn thành</span>
              <span className="font-semibold text-emerald-600 tabular-nums">{timeMetrics.doneTasks}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Công việc chưa hoàn thành</span>
              <span className="font-semibold text-amber-600 tabular-nums">{timeMetrics.pendingTasks}</span>
            </div>
          </div>
        </div>

        {/* Finance Report */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Báo cáo Tài chính
          </h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Tổng thu nhập</span>
              <span className="font-semibold text-emerald-600 tabular-nums">
                {formatVND(financeMetrics.income)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Tổng chi tiêu</span>
              <span className="font-semibold text-rose-600 tabular-nums">
                {formatVND(financeMetrics.expense)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Số dư kỳ này</span>
              <span className="font-semibold tabular-nums">{formatVND(financeMetrics.balance)}</span>
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-between gap-2">
              <span className="text-slate-500 shrink-0">Nhóm chi lớn nhất</span>
              <span className="font-semibold text-right truncate">{financeMetrics.topCategory}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Tỷ lệ tiết kiệm</span>
              <span className="font-semibold text-blue-600 tabular-nums">{financeMetrics.savingRate}%</span>
            </div>
          </div>
        </div>

        {/* Study Report */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Báo cáo Học tập
          </h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Tổng số bài tập</span>
              <span className="font-semibold tabular-nums">{studyMetrics.total}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Tỷ lệ hoàn thành</span>
              <span className="font-semibold text-emerald-600 tabular-nums">{studyMetrics.rate}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Số bài tập trễ hạn</span>
              <span className="font-semibold text-rose-600 tabular-nums">{studyMetrics.overdue}</span>
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <p className="text-xs font-semibold text-slate-500">Tiến độ từng môn học:</p>
              {studyMetrics.bySubject.length === 0 ? (
                <p className="text-xs text-slate-400">Chưa có môn học.</p>
              ) : (
                studyMetrics.bySubject.map((s, idx) => (
                  <div key={idx} className="flex justify-between text-xs">
                    <span className="truncate pr-2">{s.name}</span>
                    <span className="font-semibold tabular-nums shrink-0">
                      {s.done}/{s.total} ({s.pct}%)
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* AI Performance Evaluation */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Bot className="w-5 h-5 text-blue-600" />
            Báo cáo Đánh giá Hiệu suất AI
          </h2>
          {latestReport && (
            <span className="text-xs text-slate-500 dark:text-slate-400">{latestReport.periodLabel}</span>
          )}
        </div>

        {!latestReport ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Nhấn “AI Đánh giá hiệu suất” để tổng hợp nhận xét chi tiết và kế hoạch tuần tiếp theo.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {latestReport.summary}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900">
                <p className="font-bold text-emerald-700 dark:text-emerald-400 mb-2 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Những điểm làm tốt
                </p>
                <ul className="space-y-1.5 text-slate-700 dark:text-slate-300 list-disc list-inside">
                  {(latestReport.strengths || []).map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900">
                <p className="font-bold text-amber-700 dark:text-amber-400 mb-2 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4" />
                  Vấn đề cần cải thiện
                </p>
                <ul className="space-y-1.5 text-slate-700 dark:text-slate-300 list-disc list-inside">
                  {(latestReport.improvements || []).map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900">
                <p className="font-bold text-blue-700 dark:text-blue-400 mb-2">
                  Kế hoạch kỳ tiếp theo
                </p>
                <ul className="space-y-1.5 text-slate-700 dark:text-slate-300 list-disc list-inside">
                  {(latestReport.nextPlan || []).map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
