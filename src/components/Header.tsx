import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Menu,
  Search,
  Bell,
  Sun,
  Moon,
  LogOut,
  Check,
  Trash2,
  X,
  UserCheck,
} from 'lucide-react';
import { formatFullDateHeader, formatVND } from '../utils/formatters';
import type { AppDataState, AppTab, DataMode } from '../types';

const FALLBACK_AVATAR = '/src/assets/images/avatar_executive_user_1795052644095.jpg';

interface HeaderProps {
  onOpenMobileMenu: () => void;
  data: AppDataState;
  mode: DataMode;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onNavigate: (tab: AppTab) => void;
  onMarkNotificationRead: (id: string) => void;
  onDeleteNotification: (id: string) => void;
  onRequestBrowserNotifications: () => void;
  browserNotifPermission: NotificationPermission | 'unsupported';
  onSignOut: () => void;
  onSwitchToFirebaseLogin: () => void;
}

export function Header({
  onOpenMobileMenu,
  data,
  mode,
  darkMode,
  onToggleDarkMode,
  onNavigate,
  onMarkNotificationRead,
  onDeleteNotification,
  onRequestBrowserNotifications,
  browserNotifPermission,
  onSignOut,
  onSwitchToFirebaseLogin,
}: HeaderProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return [];
    const results: { id: string; title: string; subtitle: string; tab: AppTab }[] = [];

    data.tasks.forEach((t) => {
      if (t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q)) {
        results.push({ id: t.id, title: t.title, subtitle: `Công việc · Hạn ${t.deadline}`, tab: 'tasks' });
      }
    });
    data.schedules.forEach((s) => {
      if (s.title.toLowerCase().includes(q) || s.category.toLowerCase().includes(q)) {
        results.push({ id: s.id, title: s.title, subtitle: `Lịch trình · ${s.date} (${s.startTime})`, tab: 'schedule' });
      }
    });
    data.transactions.forEach((tx) => {
      if ((tx.note || '').toLowerCase().includes(q) || tx.category.toLowerCase().includes(q)) {
        results.push({
          id: tx.id,
          title: tx.note || tx.category,
          subtitle: `Tài chính · ${formatVND(tx.amount)} (${tx.date})`,
          tab: 'finance',
        });
      }
    });
    data.subjects.forEach((sub) => {
      if (sub.name.toLowerCase().includes(q) || sub.code.toLowerCase().includes(q)) {
        results.push({ id: sub.id, title: `${sub.code} - ${sub.name}`, subtitle: `Môn học · ${sub.room || ''}`, tab: 'study' });
      }
    });
    data.assignments.forEach((asg) => {
      if (asg.title.toLowerCase().includes(q) || asg.subjectName.toLowerCase().includes(q)) {
        results.push({ id: asg.id, title: asg.title, subtitle: `Bài tập · Hạn ${asg.dueDate}`, tab: 'study' });
      }
    });
    data.goals.forEach((g) => {
      if (g.title.toLowerCase().includes(q)) {
        results.push({ id: g.id, title: g.title, subtitle: `Mục tiêu · ${g.progress}%`, tab: 'goals' });
      }
    });
    return results.slice(0, 8);
  }, [searchTerm, data]);

  const unreadCount = data.notifications.filter((n) => !n.isRead).length;
  const displayName = data.profile?.displayName || 'Người dùng';
  const email = data.profile?.email || (mode === 'demo' ? 'Chế độ Demo cục bộ' : '');
  const avatarSrc = !avatarError && data.profile?.photoURL ? data.profile.photoURL : FALLBACK_AVATAR;

  return (
    <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          aria-label="Mở menu điều hướng"
        >
          <Menu className="w-5 h-5" />
        </button>

        <span className="lg:hidden font-display font-bold text-sm text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          Personal Life Manager
        </span>

        {/* Global live search */}
        <div ref={searchRef} className="relative flex-1 max-w-md hidden sm:block">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setSearchFocused(true);
            }}
            placeholder="Tìm kiếm công việc, lịch trình, chi tiêu, môn học..."
            className="w-full pl-9 pr-8 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              aria-label="Xóa tìm kiếm"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {searchFocused && searchTerm.trim() && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden z-40">
              {searchResults.length === 0 ? (
                <div className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                  Không tìm thấy kết quả phù hợp cho “{searchTerm}”.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                  {searchResults.map((item) => (
                    <button
                      key={`${item.tab}_${item.id}`}
                      type="button"
                      onClick={() => {
                        onNavigate(item.tab);
                        setSearchFocused(false);
                        setSearchTerm('');
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{item.subtitle}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right zone */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <span className="hidden xl:inline-block text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 mr-1">
          {formatFullDateHeader()}
        </span>

        {/* Notification Center */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((o) => !o)}
            className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Trung tâm thông báo"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-40 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Thông báo & Nhắc nhở ({unreadCount} chưa đọc)
                </h3>
                {browserNotifPermission === 'default' && (
                  <button
                    type="button"
                    onClick={onRequestBrowserNotifications}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    Bật thông báo trình duyệt
                  </button>
                )}
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {data.notifications.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    Chưa có thông báo mới.
                  </div>
                ) : (
                  data.notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`px-4 py-3 flex items-start justify-between gap-3 ${
                        n.isRead ? 'bg-transparent' : 'bg-blue-50/50 dark:bg-blue-950/20'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {n.title}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                          {n.message}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {!n.isRead && (
                          <button
                            type="button"
                            onClick={() => onMarkNotificationRead(n.id)}
                            className="p-1 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400"
                            title="Đánh dấu đã đọc"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteNotification(n.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                          title="Xóa thông báo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Light / Dark Toggle */}
        <button
          type="button"
          onClick={onToggleDarkMode}
          className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          aria-label={darkMode ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
          title={darkMode ? 'Chế độ sáng' : 'Chế độ tối'}
        >
          {darkMode ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5" />}
        </button>

        {/* User Avatar & Menu */}
        <div ref={accountRef} className="relative">
          <button
            type="button"
            onClick={() => setAccountOpen((o) => !o)}
            className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <img
              src={avatarSrc}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarError(true)}
              className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="hidden md:block text-left min-w-0 max-w-[140px]">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {displayName}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {mode === 'firebase' ? 'Đã đồng bộ Cloud' : 'Chế độ Demo'}
              </p>
            </div>
          </button>

          {accountOpen && (
            <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-40 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {displayName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{email}</p>
              </div>
              <div className="p-1.5 space-y-1">
                {mode === 'demo' && (
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      onSwitchToFirebaseLogin();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg transition-colors"
                  >
                    <UserCheck className="w-4 h-4" />
                    Đăng nhập Google (Firebase)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    onNavigate('settings');
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  Cài đặt tài khoản & AI
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    onSignOut();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  {mode === 'firebase' ? 'Đăng xuất Firebase' : 'Thoát chế độ Demo'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
