import React from 'react';
import {
  LayoutDashboard,
  CalendarDays,
  CheckSquare,
  Wallet,
  GraduationCap,
  Bot,
  BarChart3,
  Target,
  Settings,
  X,
  Cloud,
  HardDrive,
} from 'lucide-react';
import type { AppTab, DataMode } from '../types';

interface SidebarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  mode: DataMode;
  unreadCount: number;
}

const NAV_ITEMS: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'schedule', label: 'Lịch trình', icon: CalendarDays },
  { id: 'tasks', label: 'Công việc', icon: CheckSquare },
  { id: 'finance', label: 'Tài chính', icon: Wallet },
  { id: 'study', label: 'Học tập', icon: GraduationCap },
  { id: 'ai', label: 'Trợ lý AI', icon: Bot },
  { id: 'reports', label: 'Báo cáo thống kê', icon: BarChart3 },
  { id: 'goals', label: 'Mục tiêu cá nhân', icon: Target },
  { id: 'settings', label: 'Cài đặt', icon: Settings },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  mobileOpen,
  onCloseMobile,
  mode,
  unreadCount,
}: SidebarProps) {
  const handleSelect = (id: AppTab) => {
    onSelectTab(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 dark:bg-slate-950 text-slate-100 border-r border-slate-800">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-sm shrink-0">
            PL
          </div>
          <span className="font-display font-bold text-sm tracking-tight text-white truncate">
            Life Manager
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label="Đóng menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'dashboard' && unreadCount > 0 && (
                <span className="text-xs tabular-nums text-blue-200 font-mono">
                  {unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800/80 shrink-0">
        <div className="flex items-center gap-2.5 text-xs text-slate-300">
          {mode === 'firebase' ? (
            <Cloud className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <HardDrive className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <div className="min-w-0">
            <p className="font-medium text-slate-200 truncate">
              {mode === 'firebase' ? 'Firebase Cloud' : 'Chế độ Demo (Cục bộ)'}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              {mode === 'firebase' ? 'Dữ liệu đồng bộ thời gian thực' : 'Lưu trên trình duyệt (chưa đồng bộ)'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0 no-print">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
