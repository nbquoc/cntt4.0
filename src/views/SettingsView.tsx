import React, { useState } from 'react';
import { Bell, Database, Shield, CheckCircle2, RotateCcw, Loader2, Server } from 'lucide-react';
import { useToast } from '../components/ToastContext';
import { firebaseConfig } from '../services/firebase';
import type { AppDataState, DataMode, UserProfile } from '../types';

interface SettingsViewProps {
  data: AppDataState;
  mode: DataMode;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  onResetDemo?: () => void;
  onSeedFirebase?: () => Promise<void>;
  onRequestBrowserNotifications: () => void;
  browserNotifPermission: NotificationPermission | 'unsupported';
}

export function SettingsView({
  data,
  mode,
  darkMode,
  onToggleDarkMode,
  onUpdateProfile,
  onResetDemo,
  onSeedFirebase,
  onRequestBrowserNotifications,
  browserNotifPermission,
}: SettingsViewProps) {
  const { showToast } = useToast();
  const [displayName, setDisplayName] = useState(data.profile?.displayName || '');
  const [budgetDefault, setBudgetDefault] = useState(
    data.profile?.monthlyBudgetDefault ?? 10000000
  );
  const [reminderMinutes, setReminderMinutes] = useState(data.profile?.reminderMinutes ?? 15);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      showToast('Vui lòng nhập tên hiển thị.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await onUpdateProfile({
        displayName: displayName.trim(),
        monthlyBudgetDefault: Number(budgetDefault),
        reminderMinutes: Number(reminderMinutes),
        themePreference: darkMode ? 'dark' : 'light',
      });
      showToast('Đã lưu cài đặt cá nhân.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi lưu cài đặt.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Cài đặt & Cấu hình Hệ thống
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Quản lý hồ sơ, nhắc nhở trình duyệt, giao diện và hướng dẫn kết nối Firebase / Gemini API
        </p>
      </div>

      {/* Personal Settings */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
      >
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Thông tin & Tùy chọn cá nhân
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Tên hiển thị</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Ngân sách tháng mặc định (VND)</label>
            <input
              type="number"
              min={0}
              step={100000}
              value={budgetDefault}
              onChange={(e) => setBudgetDefault(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Nhắc trước mặc định (phút)</label>
            <input
              type="number"
              min={0}
              max={1440}
              value={reminderMinutes}
              onChange={(e) => setReminderMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
            >
              Giao diện hiện tại: {darkMode ? 'Dark Mode' : 'Light Mode'} (Nhấn để đổi)
            </button>
            <button
              type="button"
              onClick={onRequestBrowserNotifications}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
            >
              <Bell className="w-3.5 h-3.5" />
              Thông báo trình duyệt:{' '}
              {browserNotifPermission === 'granted'
                ? 'Đã bật'
                : browserNotifPermission === 'denied'
                ? 'Bị chặn'
                : browserNotifPermission === 'unsupported'
                ? 'Không hỗ trợ'
                : 'Chưa cấp quyền'}
            </button>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
          >
            {saving ? 'Đang lưu...' : 'Lưu cài đặt'}
          </button>
        </div>
      </form>

      {/* Data Management */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="w-5 h-5 text-blue-600" />
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Quản lý dữ liệu lưu trữ
          </h2>
        </div>

        {mode === 'demo' ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm">
            <p className="text-slate-600 dark:text-slate-300">
              Bạn đang sử dụng <strong>Chế độ Demo (localStorage)</strong>. Dữ liệu chỉ lưu cục bộ trên trình duyệt này và chưa đồng bộ lên Firebase.
            </p>
            {onResetDemo && (
              <button
                type="button"
                onClick={() => {
                  onResetDemo();
                  showToast('Đã khôi phục dữ liệu mẫu Demo ban đầu.', 'success');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Khôi phục dữ liệu mẫu
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm">
            <p className="text-slate-600 dark:text-slate-300">
              Bạn đang đồng bộ trực tiếp với <strong>Firebase Firestore</strong> (Dự án:{' '}
              <code className="font-mono text-xs">{firebaseConfig.projectId}</code>).
            </p>
            {onSeedFirebase && (
              <button
                type="button"
                disabled={seeding}
                onClick={async () => {
                  setSeeding(true);
                  try {
                    await onSeedFirebase();
                    showToast('Đã nạp dữ liệu mẫu lên Firebase Firestore.', 'success');
                  } finally {
                    setSeeding(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
                Nạp bộ dữ liệu mẫu
              </button>
            )}
          </div>
        )}
      </div>

      {/* Firebase & Gemini API Setup Guide */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Server className="w-5 h-5 text-emerald-600" />
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Hướng dẫn cấu hình Firebase & Gemini API
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
            <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              1. Cấu hình Firebase Firestore & Authentication
            </p>
            <p>
              Dự án đã được liên kết với Firebase Project <code className="font-mono">{firebaseConfig.projectId}</code> và database{' '}
              <code className="font-mono">{firebaseConfig.firestoreDatabaseId}</code> thông qua tệp <code className="font-mono">firebase-applet-config.json</code>.
            </p>
            <p>
              Quy tắc bảo mật <code className="font-mono">firestore.rules</code> đã được triển khai để cô lập dữ liệu theo từng <code className="font-mono">userId</code> (chỉ chủ sở hữu đã xác thực Google mới được đọc/ghi).
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
            <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-blue-600" />
              2. Cấu hình Gemini API an toàn phía Server
            </p>
            <p>
              Toàn bộ yêu cầu tới <code className="font-mono">gemini-4-hydrogen</code> đều đi qua Express backend (<code className="font-mono">/api/ai/*</code>) sử dụng biến môi trường <code className="font-mono">GEMINI_API_KEY</code> trên máy chủ, không lộ khóa API ra trình duyệt.
            </p>
            <p>
              Để kiểm tra hoặc cập nhật khóa API khi triển khai riêng, mở mục <strong>Settings &gt; Secrets</strong> của nền tảng và thiết lập biến <code className="font-mono">GEMINI_API_KEY</code>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
