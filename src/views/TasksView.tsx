import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  CheckCircle2,
  Circle,
  Clock,
  Edit2,
  Trash2,
  X,
  Grid2X2,
  ListFilter,
} from 'lucide-react';
import {
  PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  formatDateVN,
  getTodayStr,
  getDaysUntil,
} from '../utils/formatters';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/ToastContext';
import type { TaskItem, PriorityLevel, TaskStatus } from '../types';

interface TasksViewProps {
  tasks: TaskItem[];
  onSaveTask: (input: Partial<TaskItem>, existingId?: string) => Promise<void>;
  onToggleStatus: (task: TaskItem, nextStatus: TaskStatus) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
}

const PAGE_SIZE = 8;
const TASK_CATEGORIES = ['Công việc', 'Học tập', 'Tài chính', 'Cá nhân', 'Gia đình', 'Sức khỏe'];

export function TasksView({ tasks, onSaveTask, onToggleStatus, onDeleteTask }: TasksViewProps) {
  const { showToast } = useToast();
  const [viewMode, setViewMode] = useState<'list' | 'eisenhower'>('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TaskItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<Partial<TaskItem>>({
    title: '',
    description: '',
    startDate: getTodayStr(),
    deadline: getTodayStr(),
    priority: 'medium',
    status: 'todo',
    estimatedMinutes: 60,
    category: 'Công việc',
    notes: '',
    isImportant: true,
    isUrgent: false,
    reminderMinutes: 30,
  });

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (q && !t.title.toLowerCase().includes(q) && !(t.description || '').toLowerCase().includes(q)) {
          return false;
        }
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
        return true;
      })
      .sort((a, b) => a.deadline.localeCompare(b.deadline));
  }, [tasks, search, statusFilter, priorityFilter, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / PAGE_SIZE));
  const paginatedTasks = filteredTasks.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Automatic Eisenhower classification fallback if flags are unset
  const eisenhowerBuckets = useMemo(() => {
    const q1: TaskItem[] = []; // Quan trọng & Khẩn cấp
    const q2: TaskItem[] = []; // Quan trọng & Chưa khẩn cấp
    const q3: TaskItem[] = []; // Không quan trọng & Khẩn cấp
    const q4: TaskItem[] = []; // Không quan trọng & Không khẩn cấp

    for (const t of filteredTasks) {
      const important =
        t.isImportant !== undefined ? t.isImportant : t.priority === 'urgent' || t.priority === 'high';
      const urgent =
        t.isUrgent !== undefined
          ? t.isUrgent
          : t.priority === 'urgent' || getDaysUntil(t.deadline) <= 1;

      if (important && urgent) q1.push(t);
      else if (important && !urgent) q2.push(t);
      else if (!important && urgent) q3.push(t);
      else q4.push(t);
    }
    return { q1, q2, q3, q4 };
  }, [filteredTasks]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      title: '',
      description: '',
      startDate: getTodayStr(),
      deadline: getTodayStr(),
      priority: 'medium',
      status: 'todo',
      estimatedMinutes: 60,
      category: 'Công việc',
      notes: '',
      isImportant: true,
      isUrgent: false,
      reminderMinutes: 30,
    });
    setModalOpen(true);
  };

  const openEdit = (t: TaskItem) => {
    setEditing(t);
    setForm({ ...t });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title?.trim()) {
      showToast('Vui lòng nhập tên công việc.', 'warning');
      return;
    }
    if (!form.startDate || !form.deadline) {
      showToast('Vui lòng nhập ngày bắt đầu và hạn chót.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await onSaveTask(form, editing?.id);
      showToast(editing ? 'Đã cập nhật công việc.' : 'Đã thêm công việc mới.', 'success');
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi khi lưu công việc.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const cycleStatus = async (t: TaskItem) => {
    const next: TaskStatus = t.status === 'todo' ? 'in_progress' : t.status === 'in_progress' ? 'done' : 'todo';
    try {
      await onToggleStatus(t, next);
      showToast(`Đã chuyển trạng thái sang “${TASK_STATUS_LABELS[next]}”.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể đổi trạng thái.', 'error');
    }
  };

  const renderPriorityText = (p: PriorityLevel) => {
    const cls =
      p === 'urgent'
        ? 'text-rose-600 dark:text-rose-400 font-semibold'
        : p === 'high'
        ? 'text-amber-600 dark:text-amber-400 font-semibold'
        : p === 'medium'
        ? 'text-blue-600 dark:text-blue-400 font-medium'
        : 'text-slate-500 dark:text-slate-400';
    return <span className={cls}>{PRIORITY_LABELS[p]}</span>;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Quản lý Công việc & Ma trận Eisenhower
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Theo dõi deadline, mức độ ưu tiên và phân loại tự động theo 4 góc phần tư
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5" />
              Danh sách
            </button>
            <button
              type="button"
              onClick={() => setViewMode('eisenhower')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'eisenhower'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Grid2X2 className="w-3.5 h-3.5" />
              Ma trận Eisenhower
            </button>
          </div>

          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Thêm công việc
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm tên công việc..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          aria-label="Lọc trạng thái"
        >
          <option value="all">Tất cả trạng thái</option>
          <option value="todo">Chưa thực hiện</option>
          <option value="in_progress">Đang thực hiện</option>
          <option value="done">Hoàn thành</option>
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => {
            setPriorityFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          aria-label="Lọc độ ưu tiên"
        >
          <option value="all">Tất cả mức ưu tiên</option>
          <option value="urgent">Khẩn cấp</option>
          <option value="high">Cao</option>
          <option value="medium">Trung bình</option>
          <option value="low">Thấp</option>
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          aria-label="Lọc danh mục"
        >
          <option value="all">Tất cả danh mục</option>
          {TASK_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* List View */}
      {viewMode === 'list' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {paginatedTasks.length === 0 ? (
            <div className="py-14 text-center px-4">
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
                Không có công việc nào khớp bộ lọc hiện tại.
              </p>
              <button
                type="button"
                onClick={openCreate}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white"
              >
                Tạo công việc mới
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/40">
                    <th className="py-3 px-4">Công việc</th>
                    <th className="py-3 px-4">Danh mục</th>
                    <th className="py-3 px-4">Deadline</th>
                    <th className="py-3 px-4">Ưu tiên</th>
                    <th className="py-3 px-4">Trạng thái</th>
                    <th className="py-3 px-4 text-right">Dự kiến</th>
                    <th className="py-3 px-4 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {paginatedTasks.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4 max-w-xs">
                        <button
                          type="button"
                          onClick={() => cycleStatus(t)}
                          className="flex items-start gap-2.5 text-left"
                        >
                          {t.status === 'done' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                          ) : t.status === 'in_progress' ? (
                            <Clock className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                          )}
                          <div>
                            <p
                              className={`font-medium ${
                                t.status === 'done'
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {t.title}
                            </p>
                            {t.description && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                                {t.description}
                              </p>
                            )}
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {t.category}
                      </td>
                      <td className="py-3 px-4 text-xs tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {formatDateVN(t.deadline)}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">{renderPriorityText(t.priority)}</td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => cycleStatus(t)}
                          className={`font-medium hover:underline ${
                            t.status === 'done'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : t.status === 'in_progress'
                              ? 'text-blue-600 dark:text-blue-400'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {TASK_STATUS_LABELS[t.status]}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-xs text-right tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {t.estimatedMinutes ? `${t.estimatedMinutes} phút` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(t)}
                          className="p-1.5 text-slate-500 hover:text-blue-600"
                          title="Chỉnh sửa"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(t)}
                          className="p-1.5 text-slate-500 hover:text-rose-600 ml-1"
                          title="Xóa"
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
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="tabular-nums">
                Trang {page} / {totalPages} ({filteredTasks.length} công việc)
              </span>
              <div className="flex items-center gap-2">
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
      )}

      {/* Eisenhower Matrix View */}
      {viewMode === 'eisenhower' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            {
              key: 'q1',
              title: '1. Quan trọng & Khẩn cấp (Làm ngay)',
              items: eisenhowerBuckets.q1,
              accent: 'text-rose-600 dark:text-rose-400',
            },
            {
              key: 'q2',
              title: '2. Quan trọng & Chưa khẩn cấp (Lên kế hoạch)',
              items: eisenhowerBuckets.q2,
              accent: 'text-blue-600 dark:text-blue-400',
            },
            {
              key: 'q3',
              title: '3. Không quan trọng & Khẩn cấp (Ủy thác / Xử lý nhanh)',
              items: eisenhowerBuckets.q3,
              accent: 'text-amber-600 dark:text-amber-400',
            },
            {
              key: 'q4',
              title: '4. Không quan trọng & Không khẩn cấp (Làm sau / Cắt giảm)',
              items: eisenhowerBuckets.q4,
              accent: 'text-slate-600 dark:text-slate-400',
            },
          ].map((quad) => (
            <div
              key={quad.key}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col min-h-[240px]"
            >
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                <h3 className={`text-sm font-bold ${quad.accent}`}>{quad.title}</h3>
                <span className="text-xs font-mono text-slate-500 tabular-nums">{quad.items.length}</span>
              </div>
              {quad.items.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">Không có công việc trong nhóm này.</p>
              ) : (
                <div className="space-y-2.5">
                  {quad.items.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50"
                    >
                      <button
                        type="button"
                        onClick={() => cycleStatus(t)}
                        className="flex items-start gap-2 text-left min-w-0"
                      >
                        {t.status === 'done' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p
                            className={`text-xs font-semibold truncate ${
                              t.status === 'done'
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {t.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            Hạn: {formatDateVN(t.deadline)} · {TASK_STATUS_LABELS[t.status]}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(t)}
                        className="p-1 text-slate-400 hover:text-blue-600 shrink-0"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {editing ? 'Cập nhật công việc' : 'Thêm công việc mới'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-medium mb-1">Tên công việc *</label>
                <input
                  type="text"
                  required
                  value={form.title || ''}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Mô tả chi tiết</label>
                <textarea
                  rows={2}
                  value={form.description || ''}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Ngày bắt đầu *</label>
                  <input
                    type="date"
                    required
                    value={form.startDate || ''}
                    onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Deadline *</label>
                  <input
                    type="date"
                    required
                    value={form.deadline || ''}
                    onChange={(e) => setForm((f) => ({ ...f, deadline: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Ưu tiên</label>
                  <select
                    value={form.priority || 'medium'}
                    onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as PriorityLevel }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="low">Thấp</option>
                    <option value="medium">Trung bình</option>
                    <option value="high">Cao</option>
                    <option value="urgent">Khẩn cấp</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Trạng thái</label>
                  <select
                    value={form.status || 'todo'}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as TaskStatus }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="todo">Chưa thực hiện</option>
                    <option value="in_progress">Đang thực hiện</option>
                    <option value="done">Hoàn thành</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Danh mục</label>
                  <select
                    value={form.category || 'Công việc'}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {TASK_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Thời gian dự kiến (phút)</label>
                  <input
                    type="number"
                    min={0}
                    max={10080}
                    value={form.estimatedMinutes ?? 60}
                    onChange={(e) => setForm((f) => ({ ...f, estimatedMinutes: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Nhắc trước hạn (phút)</label>
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    value={form.reminderMinutes ?? 30}
                    onChange={(e) => setForm((f) => ({ ...f, reminderMinutes: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="flex items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={Boolean(form.isImportant)}
                    onChange={(e) => setForm((f) => ({ ...f, isImportant: e.target.checked }))}
                    className="rounded border-slate-300"
                  />
                  Quan trọng (Eisenhower)
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={Boolean(form.isUrgent)}
                    onChange={(e) => setForm((f) => ({ ...f, isUrgent: e.target.checked }))}
                    className="rounded border-slate-300"
                  />
                  Khẩn cấp (Eisenhower)
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Ghi chú</label>
                <input
                  type="text"
                  value={form.notes || ''}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Tạo công việc'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa công việc"
        message={`Bạn có chắc muốn xóa công việc “${deleteTarget?.title}”?`}
        confirmLabel="Xóa"
        onConfirm={async () => {
          if (!deleteTarget) return;
          await onDeleteTask(deleteTarget.id);
          showToast('Đã xóa công việc.', 'success');
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
