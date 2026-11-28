import React, { useState, useMemo } from 'react';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth } from 'date-fns';
import { vi } from 'date-fns/locale';
import {
  Plus,
  BookOpen,
  FileText,
  Calendar,
  Edit2,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Circle,
  Paperclip,
  X,
} from 'lucide-react';
import {
  DAY_OF_WEEK_LABELS,
  PRIORITY_LABELS,
  ASSIGNMENT_STATUS_LABELS,
  formatDateVN,
  getTodayStr,
  getDaysUntil,
  hasTimeOverlap,
  occursOnDate,
  timeToMinutes,
} from '../utils/formatters';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/ToastContext';
import type {
  StudySubject,
  StudyAssignment,
  ScheduleEvent,
  PriorityLevel,
  AssignmentStatus,
} from '../types';

interface StudyViewProps {
  subjects: StudySubject[];
  assignments: StudyAssignment[];
  schedules: ScheduleEvent[];
  onSaveSubject: (input: Partial<StudySubject>, existingId?: string) => Promise<void>;
  onDeleteSubject: (id: string) => Promise<void>;
  onSaveAssignment: (input: Partial<StudyAssignment>, existingId?: string) => Promise<void>;
  onToggleAssignmentStatus: (asg: StudyAssignment, nextStatus: AssignmentStatus) => Promise<void>;
  onDeleteAssignment: (id: string) => Promise<void>;
}

const SUBJECT_COLORS = ['#2563EB', '#7C3AED', '#059669', '#D97706', '#DC2626', '#0891B2'];

export function StudyView({
  subjects,
  assignments,
  schedules,
  onSaveSubject,
  onDeleteSubject,
  onSaveAssignment,
  onToggleAssignmentStatus,
  onDeleteAssignment,
}: StudyViewProps) {
  const { showToast } = useToast();
  const [activeSubTab, setActiveSubTab] = useState<'timetable' | 'subjects' | 'assignments'>('timetable');
  const [timetableMode, setTimetableMode] = useState<'week' | 'month'>('week');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');

  const [subjectModal, setSubjectModal] = useState(false);
  const [editingSubject, setEditingSubject] = useState<StudySubject | null>(null);
  const [deleteSubjectTarget, setDeleteSubjectTarget] = useState<StudySubject | null>(null);

  const [asgModal, setAsgModal] = useState(false);
  const [editingAsg, setEditingAsg] = useState<StudyAssignment | null>(null);
  const [deleteAsgTarget, setDeleteAsgTarget] = useState<StudyAssignment | null>(null);
  const [saving, setSaving] = useState(false);

  const [subForm, setSubForm] = useState<Partial<StudySubject>>({
    name: '',
    code: '',
    instructor: '',
    classGroup: '',
    dayOfWeek: 1,
    startTime: '08:00',
    endTime: '10:30',
    room: '',
    color: '#2563EB',
    notes: '',
  });

  const [asgForm, setAsgForm] = useState<Partial<StudyAssignment>>({
    subjectId: '',
    subjectName: '',
    title: '',
    description: '',
    assignedDate: getTodayStr(),
    dueDate: getTodayStr(),
    priority: 'medium',
    status: 'pending',
    attachmentName: '',
    attachmentUrl: '',
  });

  // Progress metrics
  const progressStats = useMemo(() => {
    const total = assignments.length;
    const completed = assignments.filter((a) => a.status === 'completed').length;
    const overdue = assignments.filter((a) => a.status !== 'completed' && getDaysUntil(a.dueDate) < 0).length;
    const dueSoon = assignments.filter(
      (a) => a.status !== 'completed' && getDaysUntil(a.dueDate) >= 0 && getDaysUntil(a.dueDate) <= 3
    ).length;
    const pending = total - completed;
    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, pending, dueSoon, overdue, rate };
  }, [assignments]);

  // Subject completion breakdown
  const subjectProgressList = useMemo(() => {
    return subjects.map((sub) => {
      const list = assignments.filter((a) => a.subjectId === sub.id);
      const done = list.filter((a) => a.status === 'completed').length;
      const pct = list.length > 0 ? Math.round((done / list.length) * 100) : 0;
      return { subject: sub, total: list.length, done, pct };
    });
  }, [subjects, assignments]);

  // Detect conflicts between subjects and personal schedules in current week
  const weekDays = useMemo(() => {
    const start = startOfWeek(new Date(), { weekStartsOn: 1 });
    const end = endOfWeek(new Date(), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, []);

  const monthDays = useMemo(() => {
    const now = new Date();
    const start = startOfWeek(startOfMonth(now), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(now), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, []);

  const filteredAssignments = useMemo(() => {
    return assignments
      .filter((a) => {
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
        if (subjectFilter !== 'all' && a.subjectId !== subjectFilter) return false;
        return true;
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [assignments, statusFilter, subjectFilter]);

  const openSubjectModal = (existing?: StudySubject) => {
    if (existing) {
      setEditingSubject(existing);
      setSubForm({ ...existing });
    } else {
      setEditingSubject(null);
      setSubForm({
        name: '',
        code: '',
        instructor: '',
        classGroup: '',
        dayOfWeek: 1,
        startTime: '08:00',
        endTime: '10:30',
        room: '',
        color: '#2563EB',
        notes: '',
      });
    }
    setSubjectModal(true);
  };

  const handleSaveSubjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subForm.name?.trim() || !subForm.code?.trim()) {
      showToast('Vui lòng nhập tên môn học và mã môn học.', 'warning');
      return;
    }
    if ((subForm.startTime || '') >= (subForm.endTime || '')) {
      showToast('Giờ kết thúc phải lớn hơn giờ bắt đầu.', 'warning');
      return;
    }
    // Check overlap with other subjects
    const clash = subjects.find(
      (s) =>
        s.id !== editingSubject?.id &&
        s.dayOfWeek === Number(subForm.dayOfWeek) &&
        hasTimeOverlap(subForm.startTime || '', subForm.endTime || '', s.startTime, s.endTime)
    );
    if (clash) {
      showToast(`Cảnh báo: Khung giờ trùng với môn ${clash.code} - ${clash.name}.`, 'warning');
    }
    setSaving(true);
    try {
      await onSaveSubject(subForm, editingSubject?.id);
      showToast(editingSubject ? 'Đã cập nhật môn học.' : 'Đã thêm môn học mới.', 'success');
      setSubjectModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi khi lưu môn học.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openAsgModal = (existing?: StudyAssignment) => {
    if (subjects.length === 0) {
      showToast('Vui lòng thêm ít nhất 1 môn học trước khi tạo bài tập.', 'warning');
      openSubjectModal();
      return;
    }
    if (existing) {
      setEditingAsg(existing);
      setAsgForm({ ...existing });
    } else {
      setEditingAsg(null);
      setAsgForm({
        subjectId: subjects[0].id,
        subjectName: subjects[0].name,
        title: '',
        description: '',
        assignedDate: getTodayStr(),
        dueDate: getTodayStr(),
        priority: 'medium',
        status: 'pending',
        attachmentName: '',
        attachmentUrl: '',
      });
    }
    setAsgModal(true);
  };

  const handleSaveAsgSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asgForm.title?.trim() || !asgForm.subjectId) {
      showToast('Vui lòng nhập tên bài tập và chọn môn học.', 'warning');
      return;
    }
    const chosenSub = subjects.find((s) => s.id === asgForm.subjectId);
    setSaving(true);
    try {
      await onSaveAssignment(
        {
          ...asgForm,
          subjectName: chosenSub?.name || asgForm.subjectName || 'Môn học',
        },
        editingAsg?.id
      );
      showToast(editingAsg ? 'Đã cập nhật bài tập.' : 'Đã thêm bài tập mới.', 'success');
      setAsgModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi khi lưu bài tập.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const cycleAsgStatus = async (asg: StudyAssignment) => {
    const next: AssignmentStatus =
      asg.status === 'pending' ? 'in_progress' : asg.status === 'in_progress' ? 'completed' : 'pending';
    await onToggleAssignmentStatus(asg, next);
    showToast(`Đã cập nhật bài tập sang “${ASSIGNMENT_STATUS_LABELS[next]}”.`, 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Quản lý Học tập & Thời khóa biểu
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Theo dõi môn học, lịch học phân biệt màu với lịch cá nhân và tiến độ bài tập
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openSubjectModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Thêm môn học
          </button>
          <button
            type="button"
            onClick={() => openAsgModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Thêm bài tập
          </button>
        </div>
      </div>

      {/* Progress KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Tổng bài tập</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {progressStats.total}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Đã hoàn thành</p>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {progressStats.completed} ({progressStats.rate}%)
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Chưa hoàn thành</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {progressStats.pending}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Sắp đến hạn (3 ngày)</p>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
            {progressStats.dueSoon}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Quá hạn</p>
          <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
            {progressStats.overdue}
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveSubTab('timetable')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeSubTab === 'timetable'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            Thời khóa biểu
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('subjects')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeSubTab === 'subjects'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Môn học ({subjects.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('assignments')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeSubTab === 'assignments'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Bài tập ({assignments.length})
          </button>
        </div>

        {activeSubTab === 'timetable' && (
          <div className="flex items-center gap-3 text-xs">
            <span className="text-purple-600 dark:text-purple-400 font-semibold">■ Lịch học</span>
            <span className="text-blue-600 dark:text-blue-400 font-semibold">■ Lịch cá nhân</span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setTimetableMode('week')}
                className={`px-2.5 py-1 rounded ${
                  timetableMode === 'week' ? 'bg-white dark:bg-slate-700 font-semibold' : ''
                }`}
              >
                Tuần
              </button>
              <button
                type="button"
                onClick={() => setTimetableMode('month')}
                className={`px-2.5 py-1 rounded ${
                  timetableMode === 'month' ? 'bg-white dark:bg-slate-700 font-semibold' : ''
                }`}
              >
                Tháng
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Timetable View */}
      {activeSubTab === 'timetable' && timetableMode === 'week' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekDays.map((day) => {
            const dStr = format(day, 'yyyy-MM-dd');
            const dow = day.getDay();
            const daySubs = subjects
              .filter((s) => s.dayOfWeek === dow)
              .map((s) => ({
                id: s.id,
                title: `${s.code} · ${s.name}`,
                startTime: s.startTime,
                endTime: s.endTime,
                subtext: s.room || s.instructor || '',
                kind: 'study' as const,
              }));
            const dayPersonal = schedules
              .filter((s) => occursOnDate(s, dStr))
              .map((s) => ({
                id: s.id,
                title: s.title,
                startTime: s.startTime,
                endTime: s.endTime,
                subtext: s.category,
                kind: 'personal' as const,
              }));
            const merged = [...daySubs, ...dayPersonal].sort(
              (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
            );

            return (
              <div
                key={dStr}
                className={`bg-white dark:bg-slate-900 border rounded-xl p-3 min-h-[220px] ${
                  dStr === getTodayStr()
                    ? 'border-purple-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {format(day, 'EEEE', { locale: vi })}
                  </p>
                  <p className="text-sm font-bold tabular-nums">{format(day, 'dd/MM')}</p>
                </div>
                <div className="space-y-2">
                  {merged.length === 0 ? (
                    <p className="text-[11px] text-slate-400">Không có lịch</p>
                  ) : (
                    merged.map((m, idx) => {
                      const conflict = merged.some(
                        (o, oIdx) =>
                          oIdx !== idx &&
                          hasTimeOverlap(m.startTime, m.endTime, o.startTime, o.endTime)
                      );
                      return (
                        <div
                          key={`${m.kind}_${m.id}`}
                          className={`p-2 rounded-lg text-xs ${
                            m.kind === 'study'
                              ? 'bg-purple-50 dark:bg-purple-950/40 text-purple-950 dark:text-purple-200'
                              : 'bg-blue-50 dark:bg-blue-950/40 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <p className="font-mono text-[11px] font-semibold tabular-nums">
                            {m.startTime}–{m.endTime}
                          </p>
                          <p className="font-semibold truncate mt-0.5">{m.title}</p>
                          {m.subtext && <p className="text-[11px] opacity-75 truncate">{m.subtext}</p>}
                          {conflict && (
                            <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 mt-1 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              Trùng giờ
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeSubTab === 'timetable' && timetableMode === 'month' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 overflow-x-auto">
          <div className="min-w-[640px] grid grid-cols-7 gap-2">
            {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((h) => (
              <div key={h} className="text-center text-xs font-semibold text-slate-500 pb-1">
                {h}
              </div>
            ))}
            {monthDays.map((day) => {
              const dStr = format(day, 'yyyy-MM-dd');
              const studyCount = subjects.filter((s) => s.dayOfWeek === day.getDay()).length;
              const personalCount = schedules.filter((s) => occursOnDate(s, dStr)).length;
              const dueAsg = assignments.filter((a) => a.dueDate === dStr).length;
              return (
                <div
                  key={dStr}
                  className={`h-20 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800 flex flex-col justify-between ${
                    !isSameMonth(day, new Date()) ? 'opacity-40' : ''
                  }`}
                >
                  <span className="text-xs font-semibold tabular-nums">{format(day, 'd')}</span>
                  <div className="text-[10px] space-y-0.5 tabular-nums">
                    {studyCount > 0 && <p className="text-purple-600 dark:text-purple-400">{studyCount} môn học</p>}
                    {personalCount > 0 && <p className="text-blue-600 dark:text-blue-400">{personalCount} lịch khác</p>}
                    {dueAsg > 0 && <p className="text-rose-600 dark:text-rose-400">{dueAsg} hạn nộp</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Subjects List */}
      {activeSubTab === 'subjects' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {subjectProgressList.length === 0 ? (
            <div className="col-span-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
              <p className="text-sm text-slate-500 mb-3">Chưa có môn học nào được đăng ký.</p>
              <button
                type="button"
                onClick={() => openSubjectModal()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white"
              >
                Thêm môn học đầu tiên
              </button>
            </div>
          ) : (
            subjectProgressList.map(({ subject, total, done, pct }) => (
              <div
                key={subject.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-mono font-bold" style={{ color: subject.color || '#2563EB' }}>
                        {subject.code} {subject.classGroup ? `· ${subject.classGroup}` : ''}
                      </p>
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mt-0.5">
                        {subject.name}
                      </h3>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => openSubjectModal(subject)}
                        className="p-1.5 text-slate-400 hover:text-blue-600"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteSubjectTarget(subject)}
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <p>
                      Lịch học: {DAY_OF_WEEK_LABELS[subject.dayOfWeek]} ·{' '}
                      <span className="font-mono tabular-nums">
                        {subject.startTime}–{subject.endTime}
                      </span>
                    </p>
                    {subject.room && <p>Phòng học: {subject.room}</p>}
                    {subject.instructor && <p>Giảng viên: {subject.instructor}</p>}
                    {subject.notes && <p className="text-slate-500">{subject.notes}</p>}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex justify-between text-xs mb-1 tabular-nums">
                    <span className="text-slate-500">
                      Bài tập hoàn thành: {done}/{total}
                    </span>
                    <span className="font-semibold text-blue-600 dark:text-blue-400">{pct}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: subject.color || '#2563EB' }}
                    />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Assignments List */}
      {activeSubTab === 'assignments' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap gap-3">
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="all">Tất cả môn học</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} - {s.name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="pending">Chưa làm</option>
              <option value="in_progress">Đang làm</option>
              <option value="completed">Đã hoàn thành</option>
            </select>
          </div>

          {filteredAssignments.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Không có bài tập nào khớp bộ lọc.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAssignments.map((asg) => {
                const daysLeft = getDaysUntil(asg.dueDate);
                return (
                  <div
                    key={asg.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => cycleAsgStatus(asg)}
                        className="mt-0.5 shrink-0"
                        title="Đổi trạng thái bài tập"
                      >
                        {asg.status === 'completed' ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                        ) : asg.status === 'in_progress' ? (
                          <Clock className="w-5 h-5 text-blue-600" />
                        ) : (
                          <Circle className="w-5 h-5 text-slate-400" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-semibold ${
                            asg.status === 'completed'
                              ? 'line-through text-slate-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {asg.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {asg.subjectName} · Giao: {formatDateVN(asg.assignedDate)} · Hạn:{' '}
                          <span
                            className={`font-semibold ${
                              asg.status !== 'completed' && daysLeft < 0
                                ? 'text-rose-600'
                                : asg.status !== 'completed' && daysLeft <= 2
                                ? 'text-amber-600'
                                : ''
                            }`}
                          >
                            {formatDateVN(asg.dueDate)}
                          </span>{' '}
                          · Ưu tiên: {PRIORITY_LABELS[asg.priority]}
                        </p>
                        {asg.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{asg.description}</p>
                        )}
                        {asg.attachmentName && (
                          <p className="text-xs text-blue-600 dark:text-blue-400 mt-1 inline-flex items-center gap-1">
                            <Paperclip className="w-3 h-3" />
                            {asg.attachmentName}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => cycleAsgStatus(asg)}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline mr-2"
                      >
                        {ASSIGNMENT_STATUS_LABELS[asg.status]}
                      </button>
                      <button
                        type="button"
                        onClick={() => openAsgModal(asg)}
                        className="p-1.5 text-slate-500 hover:text-blue-600"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteAsgTarget(asg)}
                        className="p-1.5 text-slate-500 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Subject Modal */}
      {subjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                {editingSubject ? 'Chỉnh sửa môn học' : 'Thêm môn học mới'}
              </h3>
              <button type="button" onClick={() => setSubjectModal(false)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveSubjectSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Tên môn học *</label>
                  <input
                    type="text"
                    required
                    value={subForm.name || ''}
                    onChange={(e) => setSubForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Mã môn *</label>
                  <input
                    type="text"
                    required
                    value={subForm.code || ''}
                    onChange={(e) => setSubForm((f) => ({ ...f, code: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Giảng viên</label>
                  <input
                    type="text"
                    value={subForm.instructor || ''}
                    onChange={(e) => setSubForm((f) => ({ ...f, instructor: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Lớp học</label>
                  <input
                    type="text"
                    value={subForm.classGroup || ''}
                    onChange={(e) => setSubForm((f) => ({ ...f, classGroup: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Phòng học</label>
                  <input
                    type="text"
                    value={subForm.room || ''}
                    onChange={(e) => setSubForm((f) => ({ ...f, room: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Thứ trong tuần</label>
                  <select
                    value={subForm.dayOfWeek ?? 1}
                    onChange={(e) => setSubForm((f) => ({ ...f, dayOfWeek: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {DAY_OF_WEEK_LABELS.map((label, idx) => (
                      <option key={idx} value={idx}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Bắt đầu</label>
                  <input
                    type="time"
                    value={subForm.startTime || '08:00'}
                    onChange={(e) => setSubForm((f) => ({ ...f, startTime: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Kết thúc</label>
                  <input
                    type="time"
                    value={subForm.endTime || '10:30'}
                    onChange={(e) => setSubForm((f) => ({ ...f, endTime: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Màu hiển thị</label>
                <div className="flex gap-2">
                  {SUBJECT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSubForm((f) => ({ ...f, color: c }))}
                      className={`w-7 h-7 rounded-full border-2 ${
                        subForm.color === c ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Ghi chú</label>
                <input
                  type="text"
                  value={subForm.notes || ''}
                  onChange={(e) => setSubForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSubjectModal(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white"
                >
                  Lưu môn học
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assignment Modal */}
      {asgModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                {editingAsg ? 'Chỉnh sửa bài tập' : 'Thêm bài tập mới'}
              </h3>
              <button type="button" onClick={() => setAsgModal(false)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveAsgSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-medium mb-1">Môn học *</label>
                <select
                  value={asgForm.subjectId || ''}
                  onChange={(e) => setAsgForm((f) => ({ ...f, subjectId: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} - {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tên bài tập *</label>
                <input
                  type="text"
                  required
                  value={asgForm.title || ''}
                  onChange={(e) => setAsgForm((f) => ({ ...f, title: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Nội dung / Yêu cầu</label>
                <textarea
                  rows={2}
                  value={asgForm.description || ''}
                  onChange={(e) => setAsgForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Ngày giao</label>
                  <input
                    type="date"
                    value={asgForm.assignedDate || ''}
                    onChange={(e) => setAsgForm((f) => ({ ...f, assignedDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Ngày hết hạn *</label>
                  <input
                    type="date"
                    required
                    value={asgForm.dueDate || ''}
                    onChange={(e) => setAsgForm((f) => ({ ...f, dueDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Ưu tiên</label>
                  <select
                    value={asgForm.priority || 'medium'}
                    onChange={(e) => setAsgForm((f) => ({ ...f, priority: e.target.value as PriorityLevel }))}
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
                    value={asgForm.status || 'pending'}
                    onChange={(e) => setAsgForm((f) => ({ ...f, status: e.target.value as AssignmentStatus }))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="pending">Chưa làm</option>
                    <option value="in_progress">Đang làm</option>
                    <option value="completed">Đã hoàn thành</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tên tệp đính kèm / Link tài liệu</label>
                <input
                  type="text"
                  value={asgForm.attachmentName || ''}
                  onChange={(e) => setAsgForm((f) => ({ ...f, attachmentName: e.target.value }))}
                  placeholder="Ví dụ: Bai_tap_tuan_4.pdf"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAsgModal(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white"
                >
                  Lưu bài tập
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteSubjectTarget)}
        title="Xóa môn học"
        message={`Xóa môn học “${deleteSubjectTarget?.name}”?`}
        confirmLabel="Xóa"
        onConfirm={async () => {
          if (!deleteSubjectTarget) return;
          await onDeleteSubject(deleteSubjectTarget.id);
          showToast('Đã xóa môn học.', 'success');
          setDeleteSubjectTarget(null);
        }}
        onCancel={() => setDeleteSubjectTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteAsgTarget)}
        title="Xóa bài tập"
        message={`Xóa bài tập “${deleteAsgTarget?.title}”?`}
        confirmLabel="Xóa"
        onConfirm={async () => {
          if (!deleteAsgTarget) return;
          await onDeleteAssignment(deleteAsgTarget.id);
          showToast('Đã xóa bài tập.', 'success');
          setDeleteAsgTarget(null);
        }}
        onCancel={() => setDeleteAsgTarget(null)}
      />
    </div>
  );
}
