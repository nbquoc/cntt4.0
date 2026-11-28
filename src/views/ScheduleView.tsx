import React, { useState, useMemo } from 'react';
import {
  format,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  addDays,
  subDays,
  addWeeks,
  subWeeks,
  addMonths,
  subMonths,
  isSameMonth,
} from 'date-fns';
import { vi } from 'date-fns/locale';
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Edit2,
  Trash2,
  AlertTriangle,
  Repeat,
  X,
} from 'lucide-react';
import {
  occursOnDate,
  findScheduleConflicts,
  timeToMinutes,
  hasTimeOverlap,
  getTodayStr,
} from '../utils/formatters';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/ToastContext';
import type {
  ScheduleEvent,
  ScheduleCategory,
  RecurrenceType,
  StudySubject,
} from '../types';

interface ScheduleViewProps {
  schedules: ScheduleEvent[];
  subjects: StudySubject[];
  onSaveSchedule: (input: Partial<ScheduleEvent>, existingId?: string) => Promise<void>;
  onDeleteSchedule: (id: string) => Promise<void>;
}

const CATEGORIES: ScheduleCategory[] = ['Công việc', 'Học tập', 'Cá nhân', 'Gia đình', 'Khác'];
const RECURRENCES: { value: RecurrenceType; label: string }[] = [
  { value: 'none', label: 'Không lặp' },
  { value: 'daily', label: 'Hằng ngày' },
  { value: 'weekly', label: 'Hằng tuần' },
  { value: 'monthly', label: 'Hằng tháng' },
];

const TIME_BLOCK_TEMPLATES = [
  { title: 'Chuẩn bị công việc', startTime: '07:00', endTime: '08:00', category: 'Công việc' as ScheduleCategory },
  { title: 'Làm việc chuyên môn sâu', startTime: '08:30', endTime: '11:30', category: 'Công việc' as ScheduleCategory },
  { title: 'Hoàn thành việc cá nhân', startTime: '15:00', endTime: '16:00', category: 'Cá nhân' as ScheduleCategory },
  { title: 'Tự học & ôn tập', startTime: '20:00', endTime: '21:30', category: 'Học tập' as ScheduleCategory },
];

export function ScheduleView({
  schedules,
  subjects,
  onSaveSchedule,
  onDeleteSchedule,
}: ScheduleViewProps) {
  const { showToast } = useToast();
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('day');
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduleEvent | null>(null);
  const [form, setForm] = useState<Partial<ScheduleEvent>>({
    title: '',
    date: getTodayStr(),
    startTime: '08:00',
    endTime: '09:00',
    category: 'Công việc',
    recurrence: 'none',
    location: '',
    notes: '',
    isTimeBlock: true,
    reminderMinutes: 15,
  });

  const [conflictConfirm, setConflictConfirm] = useState<{ open: boolean; message: string }>({
    open: false,
    message: '',
  });
  const [deleteTarget, setDeleteTarget] = useState<ScheduleEvent | null>(null);
  const [saving, setSaving] = useState(false);

  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd');

  const filteredSchedules = useMemo(() => {
    if (categoryFilter === 'all') return schedules;
    return schedules.filter((s) => s.category === categoryFilter);
  }, [schedules, categoryFilter]);

  const dayEvents = useMemo(() => {
    const sch = filteredSchedules
      .filter((s) => occursOnDate(s, selectedDateStr))
      .map((s) => ({
        ...s,
        isStudy: false,
      }));
    const dow = selectedDate.getDay();
    const study =
      categoryFilter === 'all' || categoryFilter === 'Học tập'
        ? subjects
            .filter((sub) => sub.dayOfWeek === dow)
            .map((sub) => ({
              id: sub.id,
              userId: sub.userId,
              title: `[Lịch học] ${sub.code} - ${sub.name}`,
              date: selectedDateStr,
              startTime: sub.startTime,
              endTime: sub.endTime,
              category: 'Học tập' as ScheduleCategory,
              recurrence: 'weekly' as RecurrenceType,
              location: sub.room || '',
              notes: sub.instructor ? `GV: ${sub.instructor}` : '',
              isTimeBlock: false,
              isStudy: true,
            }))
        : [];
    return [...sch, ...study].sort(
      (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
    );
  }, [filteredSchedules, subjects, selectedDate, selectedDateStr, categoryFilter]);

  const weekDays = useMemo(() => {
    const start = startOfWeek(selectedDate, { weekStartsOn: 1 });
    const end = endOfWeek(selectedDate, { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [selectedDate]);

  const monthDays = useMemo(() => {
    const mStart = startOfMonth(selectedDate);
    const mEnd = endOfMonth(selectedDate);
    const start = startOfWeek(mStart, { weekStartsOn: 1 });
    const end = endOfWeek(mEnd, { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [selectedDate]);

  const openCreateModal = (preset?: Partial<ScheduleEvent>) => {
    setEditing(null);
    setForm({
      title: preset?.title || '',
      date: preset?.date || selectedDateStr,
      startTime: preset?.startTime || '08:00',
      endTime: preset?.endTime || '09:00',
      category: preset?.category || 'Công việc',
      recurrence: 'none',
      location: '',
      notes: '',
      isTimeBlock: true,
      reminderMinutes: 15,
    });
    setModalOpen(true);
  };

  const openEditModal = (ev: ScheduleEvent) => {
    setEditing(ev);
    setForm({ ...ev });
    setModalOpen(true);
  };

  const commitSave = async () => {
    setSaving(true);
    try {
      await onSaveSchedule(form, editing?.id);
      showToast(editing ? 'Đã cập nhật lịch trình.' : 'Đã thêm lịch trình mới.', 'success');
      setModalOpen(false);
      setConflictConfirm({ open: false, message: '' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể lưu lịch trình.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title?.trim()) {
      showToast('Vui lòng nhập tên sự kiện.', 'warning');
      return;
    }
    if (!form.date || !form.startTime || !form.endTime) {
      showToast('Vui lòng chọn ngày và giờ bắt đầu/kết thúc.', 'warning');
      return;
    }
    if (form.startTime >= form.endTime) {
      showToast('Giờ kết thúc phải lớn hơn giờ bắt đầu.', 'warning');
      return;
    }

    const conflicts = findScheduleConflicts(
      {
        id: editing?.id,
        date: form.date,
        startTime: form.startTime,
        endTime: form.endTime,
      },
      schedules,
      subjects
    );

    if (conflicts.length > 0) {
      const list = conflicts
        .map((c) => `• ${c.title} (${c.startTime} – ${c.endTime})`)
        .join('\n');
      setConflictConfirm({
        open: true,
        message: `Khung giờ ${form.startTime} – ${form.endTime} ngày ${form.date} đang bị trùng với:\n${list}\n\nBạn có chắc chắn muốn lưu sự kiện trùng giờ này không?`,
      });
      return;
    }

    await commitSave();
  };

  const navigatePeriod = (dir: -1 | 1) => {
    if (viewMode === 'day') {
      setSelectedDate((d) => (dir === 1 ? addDays(d, 1) : subDays(d, 1)));
    } else if (viewMode === 'week') {
      setSelectedDate((d) => (dir === 1 ? addWeeks(d, 1) : subWeeks(d, 1)));
    } else {
      setSelectedDate((d) => (dir === 1 ? addMonths(d, 1) : subMonths(d, 1)));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Lịch trình & Time Blocking
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Quản lý lịch theo ngày, tuần, tháng và tự động cảnh báo trùng khung giờ
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Tạo sự kiện mới
        </button>
      </div>

      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigatePeriod(-1)}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            aria-label="Kỳ trước"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(new Date())}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Hôm nay
          </button>
          <button
            type="button"
            onClick={() => navigatePeriod(1)}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            aria-label="Kỳ sau"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <span className="ml-2 text-sm font-semibold text-slate-900 dark:text-white">
            {viewMode === 'day'
              ? format(selectedDate, "EEEE, dd/MM/yyyy", { locale: vi })
              : viewMode === 'week'
              ? `Tuần ${format(weekDays[0], 'dd/MM')} – ${format(weekDays[6], 'dd/MM/yyyy')}`
              : format(selectedDate, "'Tháng' MM/yyyy", { locale: vi })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            aria-label="Lọc danh mục lịch"
          >
            <option value="all">Tất cả danh mục</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(
              [
                { id: 'day', label: 'Ngày' },
                { id: 'week', label: 'Tuần' },
                { id: 'month', label: 'Tháng' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === m.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Day View + Quick Time Blocking Templates */}
      {viewMode === 'day' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
              Timeline ngày {format(selectedDate, 'dd/MM/yyyy')}
            </h2>

            {dayEvents.length === 0 ? (
              <div className="py-12 text-center">
                <Clock className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
                  Ngày này chưa có sự kiện nào.
                </p>
                <button
                  type="button"
                  onClick={() => openCreateModal()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                >
                  Thêm khung giờ đầu tiên
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {dayEvents.map((ev, idx) => {
                  const conflict = dayEvents.some(
                    (o, oIdx) =>
                      oIdx !== idx &&
                      hasTimeOverlap(ev.startTime, ev.endTime, o.startTime, o.endTime)
                  );
                  return (
                    <div
                      key={`${ev.id}_${idx}`}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="w-28 shrink-0 font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums pt-0.5">
                          {ev.startTime} – {ev.endTime}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {ev.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1">
                            <span>{ev.category}</span>
                            {ev.location && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3 h-3" />
                                  {ev.location}
                                </span>
                              </>
                            )}
                            {ev.recurrence !== 'none' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <Repeat className="w-3 h-3" />
                                  {RECURRENCES.find((r) => r.value === ev.recurrence)?.label}
                                </span>
                              </>
                            )}
                          </div>
                          {ev.notes && (
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{ev.notes}</p>
                          )}
                          {conflict && (
                            <p className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1 flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Trùng khung giờ với sự kiện khác
                            </p>
                          )}
                        </div>
                      </div>

                      {!ev.isStudy && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(ev)}
                            className="p-2 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Sửa sự kiện"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(ev)}
                            className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Xóa sự kiện"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-2">
              Mẫu Time Blocking nhanh
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Chọn khung giờ mẫu để thêm nhanh vào ngày {format(selectedDate, 'dd/MM/yyyy')}.
            </p>
            <div className="space-y-2.5">
              {TIME_BLOCK_TEMPLATES.map((tpl, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => openCreateModal(tpl)}
                  className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 transition-colors"
                >
                  <div className="flex items-center justify-between text-xs font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    <span>
                      {tpl.startTime} – {tpl.endTime}
                    </span>
                    <span className="font-sans text-slate-500 dark:text-slate-400 font-normal">
                      {tpl.category}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-1">
                    {tpl.title}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Week View */}
      {viewMode === 'week' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekDays.map((day) => {
            const dStr = format(day, 'yyyy-MM-dd');
            const isCurr = dStr === getTodayStr();
            const items = [
              ...filteredSchedules.filter((s) => occursOnDate(s, dStr)).map((s) => ({ ...s, isStudy: false })),
              ...(categoryFilter === 'all' || categoryFilter === 'Học tập'
                ? subjects
                    .filter((sub) => sub.dayOfWeek === day.getDay())
                    .map((sub) => ({
                      id: sub.id,
                      title: `${sub.code} · ${sub.name}`,
                      startTime: sub.startTime,
                      endTime: sub.endTime,
                      category: 'Học tập',
                      isStudy: true,
                    }))
                : []),
            ].sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

            return (
              <div
                key={dStr}
                className={`bg-white dark:bg-slate-900 border rounded-xl p-3 flex flex-col min-h-[220px] ${
                  isCurr
                    ? 'border-blue-500 dark:border-blue-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(day);
                    setViewMode('day');
                  }}
                  className="text-left pb-2 mb-2 border-b border-slate-100 dark:border-slate-800"
                >
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {format(day, 'EEEE', { locale: vi })}
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                    {format(day, 'dd/MM')}
                  </p>
                </button>
                <div className="space-y-2 flex-1">
                  {items.length === 0 ? (
                    <p className="text-[11px] text-slate-400">Trống</p>
                  ) : (
                    items.map((item) => (
                      <div
                        key={item.id}
                        className={`p-2 rounded-lg text-xs ${
                          item.isStudy
                            ? 'bg-purple-50 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200'
                            : 'bg-blue-50 dark:bg-blue-950/40 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <p className="font-mono text-[11px] font-semibold tabular-nums">
                          {item.startTime}–{item.endTime}
                        </p>
                        <p className="font-medium truncate mt-0.5">{item.title}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Month View */}
      {viewMode === 'month' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 overflow-x-auto">
          <div className="min-w-[640px]">
            <div className="grid grid-cols-7 gap-2 pb-2 text-xs font-semibold text-slate-500 dark:text-slate-400 text-center">
              {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-2">
              {monthDays.map((day) => {
                const dStr = format(day, 'yyyy-MM-dd');
                const inMonth = isSameMonth(day, selectedDate);
                const count =
                  filteredSchedules.filter((s) => occursOnDate(s, dStr)).length +
                  subjects.filter((sub) => sub.dayOfWeek === day.getDay()).length;

                return (
                  <button
                    key={dStr}
                    type="button"
                    onClick={() => {
                      setSelectedDate(day);
                      setViewMode('day');
                    }}
                    className={`h-20 p-2 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                      dStr === getTodayStr()
                        ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30'
                        : 'border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    } ${!inMonth ? 'opacity-40' : ''}`}
                  >
                    <span className="text-xs font-semibold tabular-nums">{format(day, 'd')}</span>
                    {count > 0 && (
                      <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400 tabular-nums">
                        {count} lịch
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {editing ? 'Chỉnh sửa sự kiện' : 'Tạo sự kiện lịch trình'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tên sự kiện *
                </label>
                <input
                  type="text"
                  required
                  value={form.title || ''}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Ví dụ: Họp nhóm đồ án, Làm việc chuyên môn..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Ngày *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.date || ''}
                    onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Bắt đầu *
                  </label>
                  <input
                    type="time"
                    required
                    value={form.startTime || '08:00'}
                    onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kết thúc *
                  </label>
                  <input
                    type="time"
                    required
                    value={form.endTime || '09:00'}
                    onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Phân loại
                  </label>
                  <select
                    value={form.category || 'Công việc'}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as ScheduleCategory }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Lặp lại
                  </label>
                  <select
                    value={form.recurrence || 'none'}
                    onChange={(e) => setForm((f) => ({ ...f, recurrence: e.target.value as RecurrenceType }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {RECURRENCES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nhắc trước (phút)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    value={form.reminderMinutes ?? 15}
                    onChange={(e) => setForm((f) => ({ ...f, reminderMinutes: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Địa điểm
                </label>
                <input
                  type="text"
                  value={form.location || ''}
                  onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                  placeholder="Phòng họp, Google Meet, thư viện..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Ghi chú
                </label>
                <textarea
                  rows={2}
                  value={form.notes || ''}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60"
                >
                  {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Thêm sự kiện'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={conflictConfirm.open}
        title="Cảnh báo trùng lịch"
        message={conflictConfirm.message}
        confirmLabel="Vẫn lưu sự kiện"
        cancelLabel="Chọn giờ khác"
        variant="primary"
        onConfirm={commitSave}
        onCancel={() => setConflictConfirm({ open: false, message: '' })}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa sự kiện lịch trình"
        message={`Bạn có chắc chắn muốn xóa sự kiện “${deleteTarget?.title}”? Hành động này không thể hoàn tác.`}
        confirmLabel="Xóa sự kiện"
        onConfirm={async () => {
          if (!deleteTarget) return;
          await onDeleteSchedule(deleteTarget.id);
          showToast('Đã xóa sự kiện.', 'success');
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
