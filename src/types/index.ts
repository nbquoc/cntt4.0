export type AppTab =
  | 'dashboard'
  | 'schedule'
  | 'tasks'
  | 'finance'
  | 'study'
  | 'ai'
  | 'reports'
  | 'goals'
  | 'settings';

export type DataMode = 'firebase' | 'demo';

export interface AiPermissions {
  schedules: boolean;
  tasks: boolean;
  finance: boolean;
  study: boolean;
  goals: boolean;
}

export interface UserProfile {
  id: string;
  userId: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  currency: 'VND';
  monthlyBudgetDefault?: number;
  themePreference?: 'light' | 'dark';
  reminderMinutes?: number;
  aiPermissions?: AiPermissions;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ScheduleCategory = 'Công việc' | 'Học tập' | 'Cá nhân' | 'Gia đình' | 'Khác';
export type RecurrenceType = 'none' | 'daily' | 'weekly' | 'monthly';

export interface ScheduleEvent {
  id: string;
  userId: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  category: ScheduleCategory;
  recurrence: RecurrenceType;
  location?: string;
  notes?: string;
  isTimeBlock?: boolean;
  reminderMinutes?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PriorityLevel = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'in_progress' | 'done';

export interface TaskItem {
  id: string;
  userId: string;
  title: string;
  description?: string;
  startDate: string; // YYYY-MM-DD
  deadline: string; // YYYY-MM-DD
  priority: PriorityLevel;
  status: TaskStatus;
  estimatedMinutes?: number;
  category: string;
  notes?: string;
  isImportant?: boolean;
  isUrgent?: boolean;
  reminderMinutes?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TransactionType = 'income' | 'expense';

export const EXPENSE_CATEGORIES = [
  'Ăn uống',
  'Đi lại',
  'Mua sắm',
  'Nhà ở',
  'Học tập',
  'Giải trí',
  'Sức khỏe',
  'Hóa đơn',
  'Gia đình',
  'Khác',
] as const;

export const INCOME_SOURCES = [
  'Lương chính',
  'Freelance / Dự án',
  'Học bổng / Trợ cấp',
  'Đầu tư / Lãi suất',
  'Thưởng',
  'Thu nhập khác',
] as const;

export const PAYMENT_METHODS = [
  'Tiền mặt',
  'Chuyển khoản ngân hàng',
  'Ví điện tử (MoMo/ZaloPay)',
  'Thẻ tín dụng / Ghi nợ',
] as const;

export interface FinancialTransaction {
  id: string;
  userId: string;
  type: TransactionType;
  date: string; // YYYY-MM-DD
  amount: number;
  category: string;
  paymentMethod?: string;
  note?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MonthlyBudget {
  id: string;
  userId: string;
  month: string; // YYYY-MM
  category: string; // 'Tổng ngân sách' or category name
  limitAmount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudySubject {
  id: string;
  userId: string;
  name: string;
  code: string;
  instructor?: string;
  classGroup?: string;
  dayOfWeek: number; // 0 = Chủ Nhật, 1 = Thứ Hai ... 6 = Thứ Bảy
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  room?: string;
  color?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AssignmentStatus = 'pending' | 'in_progress' | 'completed';

export interface StudyAssignment {
  id: string;
  userId: string;
  subjectId: string;
  subjectName: string;
  title: string;
  description?: string;
  assignedDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  priority: PriorityLevel;
  status: AssignmentStatus;
  attachmentName?: string;
  attachmentUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type GoalCategory = 'Học tập' | 'Công việc' | 'Tài chính' | 'Sức khỏe' | 'Cá nhân';
export type GoalStatus = 'active' | 'completed' | 'paused';

export interface PersonalGoal {
  id: string;
  userId: string;
  title: string;
  description?: string;
  category: GoalCategory;
  startDate: string; // YYYY-MM-DD
  targetDate: string; // YYYY-MM-DD
  targetValue: number;
  currentValue: number;
  unit?: string;
  progress: number; // 0-100 integer
  status: GoalStatus;
  aiSteps?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NotificationType = 'schedule' | 'task' | 'budget' | 'study' | 'system';

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  isRead: boolean;
  refId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AiProposedAction {
  actionId: string;
  type: 'create' | 'update' | 'delete';
  entity: 'schedule' | 'task' | 'transaction' | 'budget' | 'subject' | 'assignment' | 'goal';
  summary: string;
  targetId?: string;
  title?: string;
  description?: string;
  date?: string;
  startDate?: string;
  deadline?: string;
  dueDate?: string;
  startTime?: string;
  endTime?: string;
  category?: string;
  priority?: PriorityLevel;
  status?: string;
  recurrence?: RecurrenceType;
  location?: string;
  notes?: string;
  txType?: TransactionType;
  amount?: number;
  paymentMethod?: string;
  subjectName?: string;
  month?: string;
  limitAmount?: number;
  targetValue?: number;
  currentValue?: number;
  unit?: string;
  isImportant?: boolean;
  isUrgent?: boolean;
}

export interface AiConversationMessage {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  proposedActions?: AiProposedAction[];
  actionStatus?: 'none' | 'pending' | 'confirmed' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AiReport {
  id: string;
  userId: string;
  period: 'day' | 'week' | 'month';
  periodLabel: string;
  summary: string;
  strengths?: string[];
  improvements?: string[];
  nextPlan?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AiDailyPlan {
  topPriorities: string[];
  conflicts: string[];
  upcomingDeadlines: string[];
  budgetAssessment: string;
  improvementTip: string;
  timeline: {
    time: string;
    title: string;
    category: string;
    priority: string;
    reason: string;
  }[];
}

export interface AiFinanceAnalysis {
  overview: string;
  topCategory: string;
  trendWarning: string;
  savingSuggestions: string[];
  nextMonthPlan: string[];
}

export interface AppDataState {
  profile: UserProfile | null;
  schedules: ScheduleEvent[];
  tasks: TaskItem[];
  transactions: FinancialTransaction[];
  budgets: MonthlyBudget[];
  subjects: StudySubject[];
  assignments: StudyAssignment[];
  goals: PersonalGoal[];
  notifications: AppNotification[];
  aiMessages: AiConversationMessage[];
  aiReports: AiReport[];
}
