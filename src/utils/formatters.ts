import { format, parseISO, isToday, isTomorrow, differenceInCalendarDays } from 'date-fns';
import { vi } from 'date-fns/locale';
import type { ScheduleEvent, StudySubject, PriorityLevel, TaskStatus, AssignmentStatus } from '../types';

export function formatVND(amount: number): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Math.round(amount || 0));
}

export function formatShortVND(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) {
    return `${(amount / 1_000_000_000).toFixed(1)} tỷ`;
  }
  if (abs >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(1)} tr`;
  }
  if (abs >= 1_000) {
    return `${Math.round(amount / 1_000)}k`;
  }
  return `${Math.round(amount)}`;
}

export function getTodayStr(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function getCurrentMonthStr(): string {
  return format(new Date(), 'yyyy-MM');
}

export function formatDateVN(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const parsed = parseISO(dateStr);
    if (isToday(parsed)) return `Hôm nay, ${format(parsed, 'dd/MM/yyyy')}`;
    if (isTomorrow(parsed)) return `Ngày mai, ${format(parsed, 'dd/MM/yyyy')}`;
    return format(parsed, 'dd/MM/yyyy', { locale: vi });
  } catch {
    return dateStr;
  }
}

export function formatFullDateHeader(): string {
  const now = new Date();
  const formatted = format(now, "EEEE, 'ngày' dd 'tháng' MM, yyyy", { locale: vi });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function getGreetingByHour(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Chào buổi sáng';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

export function createValidId(prefix = 'id'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'doc';
  const rand = Math.random().toString(36).slice(2, 9);
  const ts = Date.now().toString(36);
  return `${cleanPrefix}_${ts}_${rand}`;
}

export function truncateStr(val: string | undefined, max: number): string {
  if (!val) return '';
  return val.trim().slice(0, max);
}

export function timeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function hasTimeOverlap(startA: string, endA: string, startB: string, endB: string): boolean {
  const a1 = timeToMinutes(startA);
  const a2 = timeToMinutes(endA);
  const b1 = timeToMinutes(startB);
  const b2 = timeToMinutes(endB);
  return a1 < b2 && b1 < a2;
}

export function occursOnDate(event: ScheduleEvent, targetDateStr: string): boolean {
  if (event.date === targetDateStr) return true;
  if (event.recurrence === 'none') return false;
  if (targetDateStr < event.date) return false;
  try {
    const start = parseISO(event.date);
    const target = parseISO(targetDateStr);
    if (event.recurrence === 'daily') return true;
    if (event.recurrence === 'weekly') return start.getDay() === target.getDay();
    if (event.recurrence === 'monthly') return start.getDate() === target.getDate();
    return false;
  } catch {
    return false;
  }
}

export interface ConflictItem {
  type: 'schedule' | 'subject';
  id: string;
  title: string;
  startTime: string;
  endTime: string;
}

export function findScheduleConflicts(
  candidate: { id?: string; date: string; startTime: string; endTime: string },
  schedules: ScheduleEvent[],
  subjects: StudySubject[]
): ConflictItem[] {
  const conflicts: ConflictItem[] = [];
  for (const s of schedules) {
    if (candidate.id && s.id === candidate.id) continue;
    if (occursOnDate(s, candidate.date) && hasTimeOverlap(candidate.startTime, candidate.endTime, s.startTime, s.endTime)) {
      conflicts.push({
        type: 'schedule',
        id: s.id,
        title: s.title,
        startTime: s.startTime,
        endTime: s.endTime,
      });
    }
  }
  try {
    const dayOfWeek = parseISO(candidate.date).getDay();
    for (const sub of subjects) {
      if (sub.dayOfWeek === dayOfWeek && hasTimeOverlap(candidate.startTime, candidate.endTime, sub.startTime, sub.endTime)) {
        conflicts.push({
          type: 'subject',
          id: sub.id,
          title: `Lịch học: ${sub.name}`,
          startTime: sub.startTime,
          endTime: sub.endTime,
        });
      }
    }
  } catch {
    // ignore invalid date
  }
  return conflicts;
}

export function getDaysUntil(dateStr: string): number {
  try {
    return differenceInCalendarDays(parseISO(dateStr), new Date());
  } catch {
    return 999;
  }
}

export const PRIORITY_LABELS: Record<PriorityLevel, string> = {
  low: 'Thấp',
  medium: 'Trung bình',
  high: 'Cao',
  urgent: 'Khẩn cấp',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'Chưa thực hiện',
  in_progress: 'Đang thực hiện',
  done: 'Hoàn thành',
};

export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = {
  pending: 'Chưa làm',
  in_progress: 'Đang làm',
  completed: 'Đã hoàn thành',
};

export const DAY_OF_WEEK_LABELS = [
  'Chủ Nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
];

export function exportToCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
