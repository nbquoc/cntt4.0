import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Plus, Edit2, Trash2, Bot, Loader2, Target, CheckCircle2, X } from 'lucide-react';
import { formatDateVN, getTodayStr } from '../utils/formatters';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/ToastContext';
import type { PersonalGoal, GoalCategory, GoalStatus, TaskItem } from '../types';

interface GoalsViewProps {
  goals: PersonalGoal[];
  onSaveGoal: (input: Partial<PersonalGoal>, existingId?: string) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
  onCreateTaskFromStep: (task: Partial<TaskItem>) => Promise<void>;
}

const GOAL_CATEGORIES: GoalCategory[] = ['Học tập', 'Công việc', 'Tài chính', 'Sức khỏe', 'Cá nhân'];

export function GoalsView({
  goals,
  onSaveGoal,
  onDeleteGoal,
  onCreateTaskFromStep,
}: GoalsViewProps) {
  const { showToast } = useToast();
  const [catFilter, setCatFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PersonalGoal | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PersonalGoal | null>(null);
  const [aiLoadingId, setAiLoadingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<Partial<PersonalGoal>>({
    title: '',
    description: '',
    category: 'Học tập',
    startDate: getTodayStr(),
    targetDate: getTodayStr(),
    targetValue: 100,
    currentValue: 0,
    unit: '%',
    status: 'active',
    aiSteps: [],
  });

  const filtered = useMemo(() => {
    if (catFilter === 'all') return goals;
    return goals.filter((g) => g.category === catFilter);
  }, [goals, catFilter]);

  const stats = useMemo(() => {
    const total = goals.length;
    const completed = goals.filter((g) => g.status === 'completed' || g.progress >= 100).length;
    const avgProgress =
      total > 0 ? Math.round(goals.reduce((s, g) => s + g.progress, 0) / total) : 0;
    return { total, completed, avgProgress };
  }, [goals]);

  const chartData = useMemo(
    () =>
      goals.slice(0, 8).map((g) => ({
        name: g.title.length > 22 ? g.title.slice(0, 22) + '…' : g.title,
        progress: g.progress,
      })),
    [goals]
  );

  const openModal = (existing?: PersonalGoal) => {
    if (existing) {
      setEditing(existing);
      setForm({ ...existing });
    } else {
      setEditing(null);
      setForm({
        title: '',
        description: '',
        category: 'Học tập',
        startDate: getTodayStr(),
        targetDate: getTodayStr(),
        targetValue: 100,
        currentValue: 0,
        unit: '%',
        status: 'active',
        aiSteps: [],
      });
    }
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title?.trim()) {
      showToast('Vui lòng nhập tên mục tiêu.', 'warning');
      return;
    }
    const targetVal = Math.max(1, Number(form.targetValue || 100));
    const currentVal = Math.max(0, Number(form.currentValue || 0));
    const progress = Math.min(100, Math.round((currentVal / targetVal) * 100));
    const status: GoalStatus = progress >= 100 ? 'completed' : form.status || 'active';

    setSaving(true);
    try {
      await onSaveGoal({ ...form, targetValue: targetVal, currentValue: currentVal, progress, status }, editing?.id);
      showToast(editing ? 'Đã cập nhật mục tiêu.' : 'Đã tạo mục tiêu mới.', 'success');
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi khi lưu mục tiêu.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleIncrementProgress = async (g: PersonalGoal, deltaPercent: number) => {
    const stepVal = (g.targetValue * deltaPercent) / 100;
    const nextCurrent = Math.min(g.targetValue, Math.max(0, Math.round((g.currentValue + stepVal) * 100) / 100));
    const nextProgress = Math.min(100, Math.round((nextCurrent / Math.max(1, g.targetValue)) * 100));
    await onSaveGoal(
      {
        ...g,
        currentValue: nextCurrent,
        progress: nextProgress,
        status: nextProgress >= 100 ? 'completed' : 'active',
      },
      g.id
    );
    showToast(`Tiến độ “${g.title}”: ${nextProgress}%`, 'success');
  };

  const handleSuggestSteps = async (g: PersonalGoal) => {
    setAiLoadingId(g.id);
    try {
      const res = await fetch('/api/ai/goal-steps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal: g }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Không thể gợi ý các bước.');
      await onSaveGoal({ ...g, aiSteps: json.steps || [] }, g.id);
      showToast('AI đã tạo lộ trình các bước nhỏ cho mục tiêu.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi kết nối AI.', 'error');
    } finally {
      setAiLoadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Mục tiêu Cá nhân
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Thiết lập chỉ tiêu, theo dõi phần trăm hoàn thành và nhờ AI chia nhỏ thành kế hoạch hành động
          </p>
        </div>

        <button
          type="button"
          onClick={() => openModal()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Tạo mục tiêu mới
        </button>
      </div>

      {/* Stats + Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 grid grid-cols-3 lg:grid-cols-1 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Tổng mục tiêu</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
              {stats.total}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Đã hoàn thành</p>
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              {stats.completed}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Tiến độ trung bình</p>
            <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1 tabular-nums">
              {stats.avgProgress}%
            </p>
          </div>
        </div>

        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-4">
            Biểu đồ tiến độ các mục tiêu (%)
          </h2>
          {chartData.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-400">
              Chưa có mục tiêu nào.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: unknown) => [`${v}%`, 'Tiến độ']} />
                  <Bar dataKey="progress" fill="#2563EB" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setCatFilter('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
            catFilter === 'all'
              ? 'bg-slate-900 dark:bg-blue-600 text-white border-transparent'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          Tất cả
        </button>
        {GOAL_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCatFilter(c)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
              catFilter === c
                ? 'bg-slate-900 dark:bg-blue-600 text-white border-transparent'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {/* Goals Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
          <Target className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm text-slate-500">Chưa có mục tiêu nào trong nhóm này.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((g) => (
            <div
              key={g.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                      {g.category} · Hạn {formatDateVN(g.targetDate)}
                    </p>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mt-0.5">
                      {g.title}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openModal(g)}
                      className="p-1.5 text-slate-400 hover:text-blue-600"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(g)}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {g.description && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5">{g.description}</p>
                )}

                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs mb-1.5 tabular-nums">
                    <span className="text-slate-600 dark:text-slate-300">
                      Chỉ tiêu: <strong>{g.currentValue.toLocaleString('vi-VN')}</strong> /{' '}
                      {g.targetValue.toLocaleString('vi-VN')} {g.unit}
                    </span>
                    <span className="font-bold text-blue-600 dark:text-blue-400">{g.progress}%</span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        g.progress >= 100 ? 'bg-emerald-600' : 'bg-blue-600'
                      }`}
                      style={{ width: `${g.progress}%` }}
                    />
                  </div>
                </div>

                {g.aiSteps && g.aiSteps.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                      Các bước thực hiện đề xuất:
                    </p>
                    <ul className="space-y-1.5">
                      {g.aiSteps.map((step, idx) => (
                        <li key={idx} className="flex items-start justify-between gap-2 text-xs">
                          <span className="text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                            {step}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              await onCreateTaskFromStep({
                                title: step,
                                category: g.category === 'Học tập' ? 'Học tập' : 'Công việc',
                                startDate: getTodayStr(),
                                deadline: g.targetDate,
                                priority: 'medium',
                                status: 'todo',
                              });
                              showToast('Đã chuyển bước này thành Công việc.', 'success');
                            }}
                            className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                          >
                            + Giao việc
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleIncrementProgress(g, 10)}
                    className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    +10%
                  </button>
                  <button
                    type="button"
                    onClick={() => handleIncrementProgress(g, 25)}
                    className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    +25%
                  </button>
                </div>
                <button
                  type="button"
                  disabled={aiLoadingId === g.id}
                  onClick={() => handleSuggestSteps(g)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-purple-600 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60"
                >
                  {aiLoadingId === g.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Bot className="w-3.5 h-3.5" />
                  )}
                  AI đề xuất bước nhỏ
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                {editing ? 'Chỉnh sửa mục tiêu' : 'Tạo mục tiêu mới'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Tên mục tiêu *</label>
                <input
                  type="text"
                  required
                  value={form.title || ''}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Mô tả</label>
                <textarea
                  rows={2}
                  value={form.description || ''}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Nhóm mục tiêu</label>
                  <select
                    value={form.category || 'Học tập'}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as GoalCategory }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {GOAL_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Ngày bắt đầu</label>
                  <input
                    type="date"
                    value={form.startDate || ''}
                    onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Ngày hoàn thành</label>
                  <input
                    type="date"
                    value={form.targetDate || ''}
                    onChange={(e) => setForm((f) => ({ ...f, targetDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Giá trị hiện tại</label>
                  <input
                    type="number"
                    min={0}
                    value={form.currentValue ?? 0}
                    onChange={(e) => setForm((f) => ({ ...f, currentValue: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Chỉ tiêu đích *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={form.targetValue ?? 100}
                    onChange={(e) => setForm((f) => ({ ...f, targetValue: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Đơn vị</label>
                  <input
                    type="text"
                    value={form.unit || '%'}
                    onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                    placeholder="km, VND, bài..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white"
                >
                  {saving ? 'Đang lưu...' : 'Lưu mục tiêu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa mục tiêu"
        message={`Bạn có chắc muốn xóa mục tiêu “${deleteTarget?.title}”?`}
        confirmLabel="Xóa"
        onConfirm={async () => {
          if (!deleteTarget) return;
          await onDeleteGoal(deleteTarget.id);
          showToast('Đã xóa mục tiêu.', 'success');
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
