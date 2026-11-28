import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { buildDemoData } from './demoData';
import { createValidId, truncateStr } from '../utils/formatters';
import type {
  AppDataState,
  DataMode,
  UserProfile,
  ScheduleEvent,
  TaskItem,
  FinancialTransaction,
  MonthlyBudget,
  StudySubject,
  StudyAssignment,
  PersonalGoal,
  AppNotification,
  AiConversationMessage,
  AiReport,
} from '../types';

const DEMO_STORAGE_KEY = 'plm_demo_data_v1';

export function loadDemoState(): AppDataState {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as AppDataState;
    }
  } catch {
    // ignore storage parse error
  }
  const initial = buildDemoData('demo_user');
  saveDemoState(initial);
  return initial;
}

export function saveDemoState(state: AppDataState): void {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Không thể lưu dữ liệu Demo vào localStorage:', err);
  }
}

export function resetDemoState(): AppDataState {
  const fresh = buildDemoData('demo_user');
  saveDemoState(fresh);
  return fresh;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  return result as T;
}

// Payload sanitizers enforcing firebase-blueprint.json boundaries
function sanitizeSchedule(userId: string, id: string, input: Partial<ScheduleEvent>) {
  return stripUndefined({
    id,
    userId,
    title: truncateStr(input.title || 'Sự kiện mới', 160),
    date: input.date || new Date().toISOString().slice(0, 10),
    startTime: input.startTime || '08:00',
    endTime: input.endTime && input.endTime > (input.startTime || '08:00') ? input.endTime : '09:00',
    category: input.category || 'Công việc',
    recurrence: input.recurrence || 'none',
    location: input.location !== undefined ? truncateStr(input.location, 200) : '',
    notes: input.notes !== undefined ? truncateStr(input.notes, 1000) : '',
    isTimeBlock: Boolean(input.isTimeBlock),
    reminderMinutes: Math.min(1440, Math.max(0, Math.round(Number(input.reminderMinutes ?? 15)))),
  });
}

function sanitizeTask(userId: string, id: string, input: Partial<TaskItem>) {
  return stripUndefined({
    id,
    userId,
    title: truncateStr(input.title || 'Công việc mới', 200),
    description: truncateStr(input.description || '', 1500),
    startDate: input.startDate || new Date().toISOString().slice(0, 10),
    deadline: input.deadline || new Date().toISOString().slice(0, 10),
    priority: input.priority || 'medium',
    status: input.status || 'todo',
    estimatedMinutes: Math.min(10080, Math.max(0, Math.round(Number(input.estimatedMinutes ?? 60)))),
    category: truncateStr(input.category || 'Công việc', 60),
    notes: truncateStr(input.notes || '', 1000),
    isImportant: Boolean(input.isImportant),
    isUrgent: Boolean(input.isUrgent),
    reminderMinutes: Math.min(1440, Math.max(0, Math.round(Number(input.reminderMinutes ?? 30)))),
  });
}

function sanitizeTransaction(userId: string, id: string, input: Partial<FinancialTransaction>) {
  const amt = Math.max(1, Math.min(1_000_000_000_000, Number(input.amount || 0)));
  return stripUndefined({
    id,
    userId,
    type: input.type || 'expense',
    date: input.date || new Date().toISOString().slice(0, 10),
    amount: amt,
    category: truncateStr(input.category || 'Khác', 80),
    paymentMethod: truncateStr(input.paymentMethod || 'Tiền mặt', 80),
    note: truncateStr(input.note || '', 500),
  });
}

function sanitizeBudget(userId: string, id: string, input: Partial<MonthlyBudget>) {
  const limit = Math.max(1, Math.min(1_000_000_000_000, Number(input.limitAmount || 1000000)));
  return stripUndefined({
    id,
    userId,
    month: input.month || new Date().toISOString().slice(0, 7),
    category: truncateStr(input.category || 'Tổng ngân sách', 80),
    limitAmount: limit,
  });
}

function sanitizeSubject(userId: string, id: string, input: Partial<StudySubject>) {
  return stripUndefined({
    id,
    userId,
    name: truncateStr(input.name || 'Môn học mới', 150),
    code: truncateStr(input.code || 'SUB101', 40),
    instructor: truncateStr(input.instructor || '', 120),
    classGroup: truncateStr(input.classGroup || '', 80),
    dayOfWeek: Math.min(6, Math.max(0, Math.round(Number(input.dayOfWeek ?? 1)))),
    startTime: input.startTime || '08:00',
    endTime: input.endTime && input.endTime > (input.startTime || '08:00') ? input.endTime : '10:00',
    room: truncateStr(input.room || '', 80),
    color: truncateStr(input.color || '#2563EB', 30),
    notes: truncateStr(input.notes || '', 1000),
  });
}

function sanitizeAssignment(userId: string, id: string, input: Partial<StudyAssignment>) {
  return stripUndefined({
    id,
    userId,
    subjectId: input.subjectId || '',
    subjectName: truncateStr(input.subjectName || 'Môn học', 150),
    title: truncateStr(input.title || 'Bài tập mới', 200),
    description: truncateStr(input.description || '', 1500),
    assignedDate: input.assignedDate || new Date().toISOString().slice(0, 10),
    dueDate: input.dueDate || new Date().toISOString().slice(0, 10),
    priority: input.priority || 'medium',
    status: input.status || 'pending',
    attachmentName: truncateStr(input.attachmentName || '', 200),
    attachmentUrl: truncateStr(input.attachmentUrl || '', 500),
  });
}

function sanitizeGoal(userId: string, id: string, input: Partial<PersonalGoal>) {
  const targetValue = Math.max(1, Math.min(1_000_000_000_000, Number(input.targetValue ?? 100)));
  const currentValue = Math.max(0, Math.min(1_000_000_000_000, Number(input.currentValue ?? 0)));
  const computedProgress = Math.min(100, Math.max(0, Math.round((currentValue / targetValue) * 100)));
  const progress = input.progress !== undefined ? Math.min(100, Math.max(0, Math.round(input.progress))) : computedProgress;
  return stripUndefined({
    id,
    userId,
    title: truncateStr(input.title || 'Mục tiêu mới', 200),
    description: truncateStr(input.description || '', 1000),
    category: input.category || 'Cá nhân',
    startDate: input.startDate || new Date().toISOString().slice(0, 10),
    targetDate: input.targetDate || new Date().toISOString().slice(0, 10),
    targetValue,
    currentValue,
    unit: truncateStr(input.unit || '%', 40),
    progress,
    status: input.status || (progress >= 100 ? 'completed' : 'active'),
    aiSteps: Array.isArray(input.aiSteps) ? input.aiSteps.slice(0, 12).map((s) => truncateStr(String(s), 300)) : [],
  });
}

export function subscribeFirebaseUserData(
  userId: string,
  onData: (partial: Partial<AppDataState>) => void,
  onError: (err: Error) => void
): () => void {
  const unsubs: Unsubscribe[] = [];

  const attachCollection = <T>(
    colName: string,
    key: keyof AppDataState
  ) => {
    const q = query(collection(db, colName), where('userId', '==', userId));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) => ({ ...d.data(), id: d.id }) as T);
        onData({ [key]: items } as Partial<AppDataState>);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, colName);
        } catch (wrapped) {
          onError(wrapped as Error);
        }
      }
    );
    unsubs.push(unsub);
  };

  // Profile document
  const profileRef = doc(db, 'users', userId);
  unsubs.push(
    onSnapshot(
      profileRef,
      (snap) => {
        if (snap.exists()) {
          onData({ profile: snap.data() as UserProfile });
        }
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, `users/${userId}`);
        } catch (wrapped) {
          onError(wrapped as Error);
        }
      }
    )
  );

  attachCollection<ScheduleEvent>('schedules', 'schedules');
  attachCollection<TaskItem>('tasks', 'tasks');
  attachCollection<FinancialTransaction>('transactions', 'transactions');
  attachCollection<MonthlyBudget>('budgets', 'budgets');
  attachCollection<StudySubject>('subjects', 'subjects');
  attachCollection<StudyAssignment>('assignments', 'assignments');
  attachCollection<PersonalGoal>('goals', 'goals');
  attachCollection<AppNotification>('notifications', 'notifications');
  attachCollection<AiConversationMessage>('ai_conversations', 'aiMessages');
  attachCollection<AiReport>('ai_reports', 'aiReports');

  return () => {
    unsubs.forEach((u) => u());
  };
}

export async function ensureFirebaseUserProfile(
  uid: string,
  displayName: string,
  email: string,
  photoURL: string
): Promise<UserProfile> {
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const newProfile: UserProfile = {
      id: uid,
      userId: uid,
      displayName: truncateStr(displayName || 'Người dùng', 120),
      email: truncateStr(email || '', 200),
      photoURL: truncateStr(photoURL || '', 500),
      currency: 'VND',
      monthlyBudgetDefault: 10000000,
      themePreference: 'light',
      reminderMinutes: 15,
      aiPermissions: {
        schedules: true,
        tasks: true,
        finance: true,
        study: true,
        goals: true,
      },
    };
    await setDoc(ref, {
      ...newProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export async function seedSampleDataToFirestore(userId: string): Promise<void> {
  const demo = buildDemoData(userId);
  const batch = writeBatch(db);

  const addDocs = <T extends { id: string }>(col: string, items: T[]) => {
    for (const item of items) {
      const ref = doc(db, col, item.id);
      batch.set(ref, {
        ...item,
        userId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  };

  addDocs('schedules', demo.schedules);
  addDocs('tasks', demo.tasks);
  addDocs('transactions', demo.transactions);
  addDocs('budgets', demo.budgets);
  addDocs('subjects', demo.subjects);
  addDocs('assignments', demo.assignments);
  addDocs('goals', demo.goals);
  addDocs('notifications', demo.notifications);
  addDocs('ai_conversations', demo.aiMessages);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'batch_seed');
  }
}

export class DataRepository {
  constructor(
    private mode: DataMode,
    private userId: string,
    private getDemoState: () => AppDataState,
    private setDemoState: (updater: (prev: AppDataState) => AppDataState) => void
  ) {}

  async updateProfile(patch: Partial<UserProfile>): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({
        ...prev,
        profile: prev.profile ? { ...prev.profile, ...patch } : null,
      }));
      return;
    }
    const path = `users/${this.userId}`;
    try {
      const clean = stripUndefined({
        displayName: patch.displayName !== undefined ? truncateStr(patch.displayName, 120) : undefined,
        photoURL: patch.photoURL !== undefined ? truncateStr(patch.photoURL, 500) : undefined,
        monthlyBudgetDefault: patch.monthlyBudgetDefault !== undefined ? Math.max(0, Number(patch.monthlyBudgetDefault)) : undefined,
        themePreference: patch.themePreference,
        reminderMinutes: patch.reminderMinutes !== undefined ? Math.min(1440, Math.max(0, Math.round(patch.reminderMinutes))) : undefined,
        aiPermissions: patch.aiPermissions,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', this.userId), clean);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  // Schedules CRUD
  async saveSchedule(input: Partial<ScheduleEvent>, existingId?: string): Promise<ScheduleEvent> {
    const id = existingId || createValidId('sch');
    const clean = sanitizeSchedule(this.userId, id, input);
    if (this.mode === 'demo') {
      const record: ScheduleEvent = { ...clean, updatedAt: new Date().toISOString(), createdAt: input.createdAt || new Date().toISOString() };
      this.setDemoState((prev) => ({
        ...prev,
        schedules: existingId
          ? prev.schedules.map((s) => (s.id === id ? record : s))
          : [record, ...prev.schedules],
      }));
      return record;
    }
    try {
      if (existingId) {
        const { id: _id, userId: _uid, ...updatable } = clean;
        await updateDoc(doc(db, 'schedules', id), { ...updatable, updatedAt: serverTimestamp() });
      } else {
        await setDoc(doc(db, 'schedules', id), { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      return clean;
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `schedules/${id}`);
    }
  }

  async deleteSchedule(id: string): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({ ...prev, schedules: prev.schedules.filter((s) => s.id !== id) }));
      return;
    }
    try {
      await deleteDoc(doc(db, 'schedules', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `schedules/${id}`);
    }
  }

  // Tasks CRUD
  async saveTask(input: Partial<TaskItem>, existingId?: string): Promise<TaskItem> {
    const id = existingId || createValidId('tsk');
    const clean = sanitizeTask(this.userId, id, input);
    if (this.mode === 'demo') {
      const record: TaskItem = { ...clean, updatedAt: new Date().toISOString(), createdAt: input.createdAt || new Date().toISOString() };
      this.setDemoState((prev) => ({
        ...prev,
        tasks: existingId ? prev.tasks.map((t) => (t.id === id ? record : t)) : [record, ...prev.tasks],
      }));
      return record;
    }
    try {
      if (existingId) {
        const { id: _id, userId: _uid, ...updatable } = clean;
        await updateDoc(doc(db, 'tasks', id), { ...updatable, updatedAt: serverTimestamp() });
      } else {
        await setDoc(doc(db, 'tasks', id), { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      return clean;
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `tasks/${id}`);
    }
  }

  async toggleTaskStatus(task: TaskItem, nextStatus: TaskItem['status']): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === task.id ? { ...t, status: nextStatus, updatedAt: new Date().toISOString() } : t)),
      }));
      return;
    }
    try {
      await updateDoc(doc(db, 'tasks', task.id), { status: nextStatus, updatedAt: serverTimestamp() });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
    }
  }

  async deleteTask(id: string): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
      return;
    }
    try {
      await deleteDoc(doc(db, 'tasks', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `tasks/${id}`);
    }
  }

  // Transactions CRUD
  async saveTransaction(input: Partial<FinancialTransaction>, existingId?: string): Promise<FinancialTransaction> {
    const id = existingId || createValidId('tx');
    const clean = sanitizeTransaction(this.userId, id, input);
    if (this.mode === 'demo') {
      const record: FinancialTransaction = { ...clean, updatedAt: new Date().toISOString(), createdAt: input.createdAt || new Date().toISOString() };
      this.setDemoState((prev) => ({
        ...prev,
        transactions: existingId ? prev.transactions.map((t) => (t.id === id ? record : t)) : [record, ...prev.transactions],
      }));
      return record;
    }
    try {
      if (existingId) {
        const { id: _id, userId: _uid, ...updatable } = clean;
        await updateDoc(doc(db, 'transactions', id), { ...updatable, updatedAt: serverTimestamp() });
      } else {
        await setDoc(doc(db, 'transactions', id), { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      return clean;
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `transactions/${id}`);
    }
  }

  async deleteTransaction(id: string): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({ ...prev, transactions: prev.transactions.filter((t) => t.id !== id) }));
      return;
    }
    try {
      await deleteDoc(doc(db, 'transactions', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `transactions/${id}`);
    }
  }

  // Budgets CRUD
  async saveBudget(input: Partial<MonthlyBudget>, existingId?: string): Promise<MonthlyBudget> {
    const id = existingId || createValidId('bdg');
    const clean = sanitizeBudget(this.userId, id, input);
    if (this.mode === 'demo') {
      const record: MonthlyBudget = { ...clean, updatedAt: new Date().toISOString(), createdAt: input.createdAt || new Date().toISOString() };
      this.setDemoState((prev) => ({
        ...prev,
        budgets: existingId ? prev.budgets.map((b) => (b.id === id ? record : b)) : [record, ...prev.budgets],
      }));
      return record;
    }
    try {
      if (existingId) {
        const { id: _id, userId: _uid, ...updatable } = clean;
        await updateDoc(doc(db, 'budgets', id), { ...updatable, updatedAt: serverTimestamp() });
      } else {
        await setDoc(doc(db, 'budgets', id), { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      return clean;
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `budgets/${id}`);
    }
  }

  async deleteBudget(id: string): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({ ...prev, budgets: prev.budgets.filter((b) => b.id !== id) }));
      return;
    }
    try {
      await deleteDoc(doc(db, 'budgets', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `budgets/${id}`);
    }
  }

  // Subjects CRUD
  async saveSubject(input: Partial<StudySubject>, existingId?: string): Promise<StudySubject> {
    const id = existingId || createValidId('sub');
    const clean = sanitizeSubject(this.userId, id, input);
    if (this.mode === 'demo') {
      const record: StudySubject = { ...clean, updatedAt: new Date().toISOString(), createdAt: input.createdAt || new Date().toISOString() };
      this.setDemoState((prev) => ({
        ...prev,
        subjects: existingId ? prev.subjects.map((s) => (s.id === id ? record : s)) : [record, ...prev.subjects],
      }));
      return record;
    }
    try {
      if (existingId) {
        const { id: _id, userId: _uid, ...updatable } = clean;
        await updateDoc(doc(db, 'subjects', id), { ...updatable, updatedAt: serverTimestamp() });
      } else {
        await setDoc(doc(db, 'subjects', id), { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      return clean;
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `subjects/${id}`);
    }
  }

  async deleteSubject(id: string): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({
        ...prev,
        subjects: prev.subjects.filter((s) => s.id !== id),
        assignments: prev.assignments.filter((a) => a.subjectId !== id),
      }));
      return;
    }
    try {
      await deleteDoc(doc(db, 'subjects', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `subjects/${id}`);
    }
  }

  // Assignments CRUD
  async saveAssignment(input: Partial<StudyAssignment>, existingId?: string): Promise<StudyAssignment> {
    const id = existingId || createValidId('asg');
    const clean = sanitizeAssignment(this.userId, id, input);
    if (this.mode === 'demo') {
      const record: StudyAssignment = { ...clean, updatedAt: new Date().toISOString(), createdAt: input.createdAt || new Date().toISOString() };
      this.setDemoState((prev) => ({
        ...prev,
        assignments: existingId ? prev.assignments.map((a) => (a.id === id ? record : a)) : [record, ...prev.assignments],
      }));
      return record;
    }
    try {
      if (existingId) {
        const { id: _id, userId: _uid, ...updatable } = clean;
        await updateDoc(doc(db, 'assignments', id), { ...updatable, updatedAt: serverTimestamp() });
      } else {
        await setDoc(doc(db, 'assignments', id), { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      return clean;
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `assignments/${id}`);
    }
  }

  async toggleAssignmentStatus(asg: StudyAssignment, nextStatus: StudyAssignment['status']): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({
        ...prev,
        assignments: prev.assignments.map((a) => (a.id === asg.id ? { ...a, status: nextStatus, updatedAt: new Date().toISOString() } : a)),
      }));
      return;
    }
    try {
      await updateDoc(doc(db, 'assignments', asg.id), { status: nextStatus, updatedAt: serverTimestamp() });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `assignments/${asg.id}`);
    }
  }

  async deleteAssignment(id: string): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({ ...prev, assignments: prev.assignments.filter((a) => a.id !== id) }));
      return;
    }
    try {
      await deleteDoc(doc(db, 'assignments', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `assignments/${id}`);
    }
  }

  // Goals CRUD
  async saveGoal(input: Partial<PersonalGoal>, existingId?: string): Promise<PersonalGoal> {
    const id = existingId || createValidId('goal');
    const clean = sanitizeGoal(this.userId, id, input);
    if (this.mode === 'demo') {
      const record: PersonalGoal = { ...clean, updatedAt: new Date().toISOString(), createdAt: input.createdAt || new Date().toISOString() };
      this.setDemoState((prev) => ({
        ...prev,
        goals: existingId ? prev.goals.map((g) => (g.id === id ? record : g)) : [record, ...prev.goals],
      }));
      return record;
    }
    try {
      if (existingId) {
        const { id: _id, userId: _uid, ...updatable } = clean;
        await updateDoc(doc(db, 'goals', id), { ...updatable, updatedAt: serverTimestamp() });
      } else {
        await setDoc(doc(db, 'goals', id), { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      return clean;
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `goals/${id}`);
    }
  }

  async deleteGoal(id: string): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== id) }));
      return;
    }
    try {
      await deleteDoc(doc(db, 'goals', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `goals/${id}`);
    }
  }

  // Notifications
  async createNotification(input: Omit<AppNotification, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<void> {
    const id = createValidId('notif');
    const clean = stripUndefined({
      id,
      userId: this.userId,
      title: truncateStr(input.title, 160),
      message: truncateStr(input.message, 500),
      type: input.type,
      isRead: Boolean(input.isRead),
      refId: input.refId ? truncateStr(input.refId, 128) : undefined,
    });
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({
        ...prev,
        notifications: [{ ...clean, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, ...prev.notifications],
      }));
      return;
    }
    try {
      await setDoc(doc(db, 'notifications', id), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
    }
  }

  async markNotificationRead(id: string): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
      }));
      return;
    }
    try {
      await updateDoc(doc(db, 'notifications', id), { isRead: true, updatedAt: serverTimestamp() });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
    }
  }

  async deleteNotification(id: string): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({ ...prev, notifications: prev.notifications.filter((n) => n.id !== id) }));
      return;
    }
    try {
      await deleteDoc(doc(db, 'notifications', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `notifications/${id}`);
    }
  }

  // AI Conversations
  async addAiMessage(
    msg: Omit<AiConversationMessage, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ): Promise<AiConversationMessage> {
    const id = createValidId('aimsg');
    const clean = stripUndefined({
      id,
      userId: this.userId,
      role: msg.role,
      content: truncateStr(msg.content, 8000),
      proposedActions: Array.isArray(msg.proposedActions) ? msg.proposedActions.slice(0, 10) : [],
      actionStatus: msg.actionStatus || 'none',
    });
    if (this.mode === 'demo') {
      const record: AiConversationMessage = { ...clean, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      this.setDemoState((prev) => ({ ...prev, aiMessages: [...prev.aiMessages, record] }));
      return record;
    }
    try {
      await setDoc(doc(db, 'ai_conversations', id), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return clean;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `ai_conversations/${id}`);
    }
  }

  async updateAiMessageActionStatus(id: string, status: 'confirmed' | 'cancelled'): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({
        ...prev,
        aiMessages: prev.aiMessages.map((m) => (m.id === id ? { ...m, actionStatus: status } : m)),
      }));
      return;
    }
    try {
      await updateDoc(doc(db, 'ai_conversations', id), { actionStatus: status, updatedAt: serverTimestamp() });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `ai_conversations/${id}`);
    }
  }

  async clearAiMessages(ids: string[]): Promise<void> {
    if (this.mode === 'demo') {
      this.setDemoState((prev) => ({ ...prev, aiMessages: [] }));
      return;
    }
    try {
      await Promise.all(ids.map((id) => deleteDoc(doc(db, 'ai_conversations', id))));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'ai_conversations');
    }
  }

  // AI Reports
  async saveAiReport(report: Omit<AiReport, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<AiReport> {
    const id = createValidId('rep');
    const clean = stripUndefined({
      id,
      userId: this.userId,
      period: report.period,
      periodLabel: truncateStr(report.periodLabel, 80),
      summary: truncateStr(report.summary, 4000),
      strengths: (report.strengths || []).slice(0, 10).map((s) => truncateStr(s, 300)),
      improvements: (report.improvements || []).slice(0, 10).map((s) => truncateStr(s, 300)),
      nextPlan: (report.nextPlan || []).slice(0, 10).map((s) => truncateStr(s, 300)),
    });
    if (this.mode === 'demo') {
      const record: AiReport = { ...clean, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      this.setDemoState((prev) => ({ ...prev, aiReports: [record, ...prev.aiReports] }));
      return record;
    }
    try {
      await setDoc(doc(db, 'ai_reports', id), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return clean;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `ai_reports/${id}`);
    }
  }
}
