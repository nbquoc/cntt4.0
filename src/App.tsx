import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleProvider, testConnection } from './services/firebase';
import {
  DataRepository,
  loadDemoState,
  saveDemoState,
  resetDemoState,
  subscribeFirebaseUserData,
  ensureFirebaseUserProfile,
  seedSampleDataToFirestore,
} from './services/dataService';
import {
  getTodayStr,
  getCurrentMonthStr,
  occursOnDate,
  timeToMinutes,
  findScheduleConflicts,
  formatVND,
} from './utils/formatters';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider, useToast } from './components/ToastContext';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './views/DashboardView';
import { ScheduleView } from './views/ScheduleView';
import { TasksView } from './views/TasksView';
import { FinanceView } from './views/FinanceView';
import { StudyView } from './views/StudyView';
import { AiAssistantView } from './views/AiAssistantView';
import { ReportsView } from './views/ReportsView';
import { GoalsView } from './views/GoalsView';
import { SettingsView } from './views/SettingsView';
import type {
  AppDataState,
  AppTab,
  DataMode,
  AiPermissions,
  AiProposedAction,
  ScheduleCategory,
  RecurrenceType,
  TaskStatus,
  PriorityLevel,
  TransactionType,
  GoalCategory,
} from './types';

const EMPTY_STATE: AppDataState = {
  profile: null,
  schedules: [],
  tasks: [],
  transactions: [],
  budgets: [],
  subjects: [],
  assignments: [],
  goals: [],
  notifications: [],
  aiMessages: [],
  aiReports: [],
};

const DEMO_ACTIVE_KEY = 'plm_demo_active';
const THEME_KEY = 'plm_theme';

function MainAppContent() {
  const { showToast } = useToast();

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [demoActive, setDemoActive] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DEMO_ACTIVE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [firebaseData, setFirebaseData] = useState<AppDataState>(EMPTY_STATE);
  const [demoData, setDemoData] = useState<AppDataState>(() => loadDemoState());
  const [loadingFirebaseData, setLoadingFirebaseData] = useState(false);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);

  const [browserNotifPermission, setBrowserNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => (typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'));

  const notifiedRemindersRef = useRef<Set<string>>(new Set());

  // Surface Firestore errors to ErrorBoundary
  if (firestoreError) {
    throw firestoreError;
  }

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Persist demo state changes
  useEffect(() => {
    if (demoActive && !firebaseUser) {
      saveDemoState(demoData);
    }
  }, [demoData, demoActive, firebaseUser]);

  // Test Firestore connection + attach Firebase Auth listener
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        setDemoActive(false);
        try {
          localStorage.removeItem(DEMO_ACTIVE_KEY);
        } catch {
          // ignore
        }
        try {
          await ensureFirebaseUserProfile(
            user.uid,
            user.displayName || 'Người dùng',
            user.email || '',
            user.photoURL || ''
          );
        } catch (err) {
          console.error('Lỗi khởi tạo hồ sơ người dùng:', err);
        }
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to Firestore collections when authenticated
  useEffect(() => {
    if (!firebaseUser) {
      setFirebaseData(EMPTY_STATE);
      return;
    }
    setLoadingFirebaseData(true);
    let firstLoadDone = false;
    const unsub = subscribeFirebaseUserData(
      firebaseUser.uid,
      (partial) => {
        setFirebaseData((prev) => ({ ...prev, ...partial }));
        if (!firstLoadDone) {
          firstLoadDone = true;
          setLoadingFirebaseData(false);
        }
      },
      (err) => {
        setLoadingFirebaseData(false);
        setFirestoreError(err);
      }
    );
    const timer = setTimeout(() => setLoadingFirebaseData(false), 1800);
    return () => {
      clearTimeout(timer);
      unsub();
    };
  }, [firebaseUser]);

  const mode: DataMode = firebaseUser ? 'firebase' : 'demo';
  const activeData = firebaseUser ? firebaseData : demoData;
  const activeUserId = firebaseUser ? firebaseUser.uid : 'demo_user';

  const repo = useMemo(
    () =>
      new DataRepository(
        mode,
        activeUserId,
        () => demoData,
        (updater) => setDemoData(updater)
      ),
    [mode, activeUserId, demoData]
  );

  // Browser & In-app reminder engine
  useEffect(() => {
    if (!firebaseUser && !demoActive) return;

    const checkReminders = () => {
      const todayStr = getTodayStr();
      const now = new Date();
      const currentMins = now.getHours() * 60 + now.getMinutes();

      // Check upcoming schedule events today
      activeData.schedules.forEach((s) => {
        if (!occursOnDate(s, todayStr)) return;
        const startMins = timeToMinutes(s.startTime);
        const lead = s.reminderMinutes ?? activeData.profile?.reminderMinutes ?? 15;
        const diff = startMins - currentMins;
        const key = `sch_${s.id}_${todayStr}`;
        if (diff >= 0 && diff <= lead && !notifiedRemindersRef.current.has(key)) {
          notifiedRemindersRef.current.add(key);
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification(`Sắp đến lịch: ${s.title}`, {
              body: `Bắt đầu lúc ${s.startTime}${s.location ? ` tại ${s.location}` : ''}`,
            });
          }
          showToast(`Nhắc lịch: “${s.title}” bắt đầu lúc ${s.startTime}.`, 'info');
        }
      });

      // Check budget >= 80% / 100%
      const currMonth = getCurrentMonthStr();
      const monthExpenses = activeData.transactions.filter(
        (t) => t.type === 'expense' && t.date.startsWith(currMonth)
      );
      const totalMonthExp = monthExpenses.reduce((s, t) => s + t.amount, 0);
      activeData.budgets
        .filter((b) => b.month === currMonth)
        .forEach((b) => {
          const used =
            b.category === 'Tổng ngân sách'
              ? totalMonthExp
              : monthExpenses
                  .filter((t) => t.category === b.category)
                  .reduce((s, t) => s + t.amount, 0);
          const pct = Math.round((used / Math.max(1, b.limitAmount)) * 100);
          const key = `bdg_${b.id}_${pct >= 100 ? '100' : '80'}`;
          if (pct >= 80 && !notifiedRemindersRef.current.has(key)) {
            notifiedRemindersRef.current.add(key);
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              new Notification(`Cảnh báo ngân sách: ${b.category}`, {
                body: `Đã sử dụng ${pct}% (${formatVND(used)} / ${formatVND(b.limitAmount)})`,
              });
            }
          }
        });
    };

    checkReminders();
    const interval = setInterval(checkReminders, 60_000);
    return () => clearInterval(interval);
  }, [firebaseUser, demoActive, activeData.schedules, activeData.transactions, activeData.budgets, activeData.profile, showToast]);

  const handleGoogleLogin = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Đăng nhập Google thành công.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Đăng nhập thất bại.';
      setAuthError(
        msg.includes('popup-closed-by-user')
          ? 'Bạn đã đóng cửa sổ đăng nhập Google. Vui lòng thử lại hoặc chọn Chế độ Demo.'
          : `Không thể đăng nhập Firebase: ${msg}`
      );
    }
  };

  const handleEnterDemo = () => {
    setDemoActive(true);
    try {
      localStorage.setItem(DEMO_ACTIVE_KEY, '1');
    } catch {
      // ignore
    }
    setActiveTab('dashboard');
    showToast('Đã vào Chế độ Demo (dữ liệu lưu cục bộ trên trình duyệt).', 'info');
  };

  const handleSignOut = async () => {
    if (firebaseUser) {
      await signOut(auth);
      showToast('Đã đăng xuất khỏi Firebase.', 'info');
    } else {
      setDemoActive(false);
      try {
        localStorage.removeItem(DEMO_ACTIVE_KEY);
      } catch {
        // ignore
      }
      showToast('Đã thoát chế độ Demo.', 'info');
    }
  };

  const handleRequestBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') {
      showToast('Trình duyệt hiện tại không hỗ trợ Web Notification API.', 'warning');
      return;
    }
    const perm = await Notification.requestPermission();
    setBrowserNotifPermission(perm);
    if (perm === 'granted') {
      showToast('Đã bật thông báo nhắc lịch trên trình duyệt.', 'success');
    } else {
      showToast('Quyền thông báo trình duyệt chưa được cấp.', 'warning');
    }
  };

  const handleExecuteAiActions = useCallback(
    async (actions: AiProposedAction[]): Promise<string[]> => {
      const logs: string[] = [];
      for (const act of actions) {
        if (act.entity === 'schedule') {
          if (act.type === 'delete' && act.targetId) {
            await repo.deleteSchedule(act.targetId);
            logs.push(`Đã xóa lịch trình: ${act.summary}`);
          } else {
            const dateVal = act.date || getTodayStr();
            const startVal = act.startTime || '09:00';
            const endVal = act.endTime && act.endTime > startVal ? act.endTime : '10:00';
            const conflicts = findScheduleConflicts(
              { id: act.targetId, date: dateVal, startTime: startVal, endTime: endVal },
              activeData.schedules,
              activeData.subjects
            );
            await repo.saveSchedule(
              {
                title: act.title || act.summary,
                date: dateVal,
                startTime: startVal,
                endTime: endVal,
                category: (act.category as ScheduleCategory) || 'Công việc',
                recurrence: (act.recurrence as RecurrenceType) || 'none',
                location: act.location || '',
                notes: act.notes || '',
              },
              act.type === 'update' ? act.targetId : undefined
            );
            logs.push(
              conflicts.length > 0
                ? `${act.summary} (Lưu ý: có trùng giờ với ${conflicts[0].title})`
                : act.summary
            );
          }
        } else if (act.entity === 'task') {
          if (act.type === 'delete' && act.targetId) {
            await repo.deleteTask(act.targetId);
            logs.push(`Đã xóa công việc: ${act.summary}`);
          } else {
            const existing = act.targetId
              ? activeData.tasks.find((t) => t.id === act.targetId)
              : undefined;
            await repo.saveTask(
              {
                ...existing,
                title: act.title || existing?.title || act.summary,
                description: act.description ?? existing?.description ?? '',
                startDate: act.startDate || existing?.startDate || getTodayStr(),
                deadline: act.deadline || act.date || existing?.deadline || getTodayStr(),
                priority: (act.priority as PriorityLevel) || existing?.priority || 'medium',
                status: (act.status as TaskStatus) || existing?.status || 'todo',
                category: act.category || existing?.category || 'Công việc',
                notes: act.notes ?? existing?.notes ?? '',
                isImportant: act.isImportant ?? existing?.isImportant ?? true,
                isUrgent: act.isUrgent ?? existing?.isUrgent ?? false,
              },
              act.type === 'update' ? act.targetId : undefined
            );
            logs.push(act.summary);
          }
        } else if (act.entity === 'transaction') {
          if (act.type === 'delete' && act.targetId) {
            await repo.deleteTransaction(act.targetId);
            logs.push(`Đã xóa giao dịch: ${act.summary}`);
          } else {
            const existing = act.targetId
              ? activeData.transactions.find((t) => t.id === act.targetId)
              : undefined;
            await repo.saveTransaction(
              {
                ...existing,
                type: (act.txType as TransactionType) || existing?.type || 'expense',
                date: act.date || existing?.date || getTodayStr(),
                amount: act.amount || existing?.amount || 50000,
                category: act.category || existing?.category || 'Ăn uống',
                paymentMethod: act.paymentMethod || existing?.paymentMethod || 'Tiền mặt',
                note: act.notes || act.description || act.title || existing?.note || act.summary,
              },
              act.type === 'update' ? act.targetId : undefined
            );
            logs.push(act.summary);
          }
        } else if (act.entity === 'budget') {
          if (act.type === 'delete' && act.targetId) {
            await repo.deleteBudget(act.targetId);
            logs.push(`Đã xóa ngân sách: ${act.summary}`);
          } else {
            await repo.saveBudget(
              {
                month: act.month || getCurrentMonthStr(),
                category: act.category || 'Tổng ngân sách',
                limitAmount: act.limitAmount || act.amount || 5000000,
              },
              act.type === 'update' ? act.targetId : undefined
            );
            logs.push(act.summary);
          }
        } else if (act.entity === 'assignment') {
          if (act.type === 'delete' && act.targetId) {
            await repo.deleteAssignment(act.targetId);
            logs.push(`Đã xóa bài tập: ${act.summary}`);
          } else {
            const matchedSub =
              activeData.subjects.find(
                (s) =>
                  act.subjectName &&
                  (s.name.toLowerCase().includes(act.subjectName.toLowerCase()) ||
                    s.code.toLowerCase().includes(act.subjectName.toLowerCase()))
              ) || activeData.subjects[0];
            if (!matchedSub) {
              logs.push(`Bỏ qua bài tập “${act.summary}” vì chưa có môn học nào.`);
              continue;
            }
            const existing = act.targetId
              ? activeData.assignments.find((a) => a.id === act.targetId)
              : undefined;
            await repo.saveAssignment(
              {
                ...existing,
                subjectId: matchedSub.id,
                subjectName: matchedSub.name,
                title: act.title || existing?.title || act.summary,
                description: act.description ?? existing?.description ?? '',
                assignedDate: existing?.assignedDate || getTodayStr(),
                dueDate: act.dueDate || act.deadline || act.date || existing?.dueDate || getTodayStr(),
                priority: (act.priority as PriorityLevel) || existing?.priority || 'high',
                status:
                  (act.status as 'pending' | 'in_progress' | 'completed') ||
                  existing?.status ||
                  'pending',
              },
              act.type === 'update' ? act.targetId : undefined
            );
            logs.push(act.summary);
          }
        } else if (act.entity === 'goal') {
          if (act.type === 'delete' && act.targetId) {
            await repo.deleteGoal(act.targetId);
            logs.push(`Đã xóa mục tiêu: ${act.summary}`);
          } else {
            const existing = act.targetId
              ? activeData.goals.find((g) => g.id === act.targetId)
              : undefined;
            await repo.saveGoal(
              {
                ...existing,
                title: act.title || existing?.title || act.summary,
                description: act.description ?? existing?.description ?? '',
                category: (act.category as GoalCategory) || existing?.category || 'Cá nhân',
                startDate: act.startDate || existing?.startDate || getTodayStr(),
                targetDate: act.deadline || act.date || existing?.targetDate || getTodayStr(),
                targetValue: act.targetValue || existing?.targetValue || 100,
                currentValue: act.currentValue ?? existing?.currentValue ?? 0,
                unit: act.unit || existing?.unit || '%',
              },
              act.type === 'update' ? act.targetId : undefined
            );
            logs.push(act.summary);
          }
        }
      }
      return logs;
    },
    [repo, activeData]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-sm text-slate-500 dark:text-slate-400">
          Đang khởi tạo Personal Life Manager...
        </div>
      </div>
    );
  }

  if (!firebaseUser && !demoActive) {
    return (
      <AuthScreen
        onGoogleLogin={handleGoogleLogin}
        onEnterDemoMode={handleEnterDemo}
        authError={authError}
      />
    );
  }

  const aiPermissions: AiPermissions = activeData.profile?.aiPermissions || {
    schedules: true,
    tasks: true,
    finance: true,
    study: true,
    goals: true,
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        mode={mode}
        unreadCount={activeData.notifications.filter((n) => !n.isRead).length}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <Header
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          data={activeData}
          mode={mode}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onNavigate={setActiveTab}
          onMarkNotificationRead={(id) => repo.markNotificationRead(id)}
          onDeleteNotification={(id) => repo.deleteNotification(id)}
          onRequestBrowserNotifications={handleRequestBrowserNotifications}
          browserNotifPermission={browserNotifPermission}
          onSignOut={handleSignOut}
          onSwitchToFirebaseLogin={handleGoogleLogin}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              data={activeData}
              mode={mode}
              onNavigate={setActiveTab}
              onSeedFirebase={
                firebaseUser ? () => seedSampleDataToFirestore(firebaseUser.uid) : undefined
              }
              loadingData={loadingFirebaseData}
            />
          )}

          {activeTab === 'schedule' && (
            <ScheduleView
              schedules={activeData.schedules}
              subjects={activeData.subjects}
              onSaveSchedule={async (input, id) => {
                await repo.saveSchedule(input, id);
              }}
              onDeleteSchedule={(id) => repo.deleteSchedule(id)}
            />
          )}

          {activeTab === 'tasks' && (
            <TasksView
              tasks={activeData.tasks}
              onSaveTask={async (input, id) => {
                await repo.saveTask(input, id);
              }}
              onToggleStatus={(task, next) => repo.toggleTaskStatus(task, next)}
              onDeleteTask={(id) => repo.deleteTask(id)}
            />
          )}

          {activeTab === 'finance' && (
            <FinanceView
              transactions={activeData.transactions}
              budgets={activeData.budgets}
              onSaveTransaction={async (input, id) => {
                await repo.saveTransaction(input, id);
              }}
              onDeleteTransaction={(id) => repo.deleteTransaction(id)}
              onSaveBudget={async (input, id) => {
                await repo.saveBudget(input, id);
              }}
              onDeleteBudget={(id) => repo.deleteBudget(id)}
            />
          )}

          {activeTab === 'study' && (
            <StudyView
              subjects={activeData.subjects}
              assignments={activeData.assignments}
              schedules={activeData.schedules}
              onSaveSubject={async (input, id) => {
                await repo.saveSubject(input, id);
              }}
              onDeleteSubject={(id) => repo.deleteSubject(id)}
              onSaveAssignment={async (input, id) => {
                await repo.saveAssignment(input, id);
              }}
              onToggleAssignmentStatus={(asg, next) => repo.toggleAssignmentStatus(asg, next)}
              onDeleteAssignment={(id) => repo.deleteAssignment(id)}
            />
          )}

          {activeTab === 'ai' && (
            <AiAssistantView
              data={activeData}
              permissions={aiPermissions}
              onUpdatePermissions={(next) => repo.updateProfile({ aiPermissions: next })}
              onAddMessage={(msg) => repo.addAiMessage(msg)}
              onUpdateMessageStatus={(id, status) => repo.updateAiMessageActionStatus(id, status)}
              onClearMessages={(ids) => repo.clearAiMessages(ids)}
              onExecuteActions={handleExecuteAiActions}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              data={activeData}
              onSaveAiReport={async (rep) => {
                await repo.saveAiReport(rep);
              }}
            />
          )}

          {activeTab === 'goals' && (
            <GoalsView
              goals={activeData.goals}
              onSaveGoal={async (input, id) => {
                await repo.saveGoal(input, id);
              }}
              onDeleteGoal={(id) => repo.deleteGoal(id)}
              onCreateTaskFromStep={async (task) => {
                await repo.saveTask(task);
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              data={activeData}
              mode={mode}
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode((d) => !d)}
              onUpdateProfile={(patch) => repo.updateProfile(patch)}
              onResetDemo={
                mode === 'demo'
                  ? () => {
                      const fresh = resetDemoState();
                      setDemoData(fresh);
                    }
                  : undefined
              }
              onSeedFirebase={
                firebaseUser ? () => seedSampleDataToFirestore(firebaseUser.uid) : undefined
              }
              onRequestBrowserNotifications={handleRequestBrowserNotifications}
              browserNotifPermission={browserNotifPermission}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <MainAppContent />
      </ToastProvider>
    </ErrorBoundary>
  );
}
