import React, { useState, useRef, useEffect } from 'react';
import {
  Bot,
  Send,
  CalendarPlus,
  Check,
  X,
  Trash2,
  Loader2,
  Shield,
  CalendarClock,
} from 'lucide-react';
import { getTodayStr, getCurrentMonthStr, formatVND } from '../utils/formatters';
import { useToast } from '../components/ToastContext';
import type {
  AppDataState,
  AiPermissions,
  AiConversationMessage,
  AiProposedAction,
  AiDailyPlan,
} from '../types';

interface AiAssistantViewProps {
  data: AppDataState;
  permissions: AiPermissions;
  onUpdatePermissions: (next: AiPermissions) => Promise<void>;
  onAddMessage: (
    msg: Omit<AiConversationMessage, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ) => Promise<AiConversationMessage>;
  onUpdateMessageStatus: (id: string, status: 'confirmed' | 'cancelled') => Promise<void>;
  onClearMessages: (ids: string[]) => Promise<void>;
  onExecuteActions: (actions: AiProposedAction[]) => Promise<string[]>;
}

const QUICK_PROMPTS = [
  'Tuần này tôi có những công việc nào và cần ưu tiên gì?',
  'Tôi còn bao nhiêu ngân sách tháng này? Phân tích chi tiêu giúp tôi.',
  'Hôm nay tôi đã chi 150.000 đồng tiền ăn.',
  'Thêm lịch họp lúc 14 giờ ngày mai.',
  'Nhắc tôi nộp bài tập vào thứ Sáu.',
  'Lập kế hoạch học tập và ôn thi cho các môn hiện tại.',
];

export function AiAssistantView({
  data,
  permissions,
  onUpdatePermissions,
  onAddMessage,
  onUpdateMessageStatus,
  onClearMessages,
  onExecuteActions,
}: AiAssistantViewProps) {
  const { showToast } = useToast();
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [executingMsgId, setExecutingMsgId] = useState<string | null>(null);
  const [dailyPlanLoading, setDailyPlanLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [data.aiMessages.length]);

  const buildPermittedContext = () => {
    const ctx: Record<string, unknown> = {
      today: getTodayStr(),
      currentMonth: getCurrentMonthStr(),
      permittedModules: permissions,
    };
    if (permissions.schedules) ctx.schedules = data.schedules;
    if (permissions.tasks) ctx.tasks = data.tasks;
    if (permissions.finance) {
      ctx.transactions = data.transactions;
      ctx.budgets = data.budgets;
    }
    if (permissions.study) {
      ctx.subjects = data.subjects;
      ctx.assignments = data.assignments;
    }
    if (permissions.goals) ctx.goals = data.goals;
    return ctx;
  };

  const sendPrompt = async (promptText: string) => {
    const text = promptText.trim();
    if (!text || sending) return;
    setInput('');
    setSending(true);
    try {
      await onAddMessage({
        role: 'user',
        content: text,
        proposedActions: [],
        actionStatus: 'none',
      });

      const history = data.aiMessages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history,
          context: buildPermittedContext(),
          todayStr: getTodayStr(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Trợ lý AI không thể phản hồi lúc này.');
      }

      const actions: AiProposedAction[] = Array.isArray(json.proposedActions)
        ? json.proposedActions
        : [];
      await onAddMessage({
        role: 'assistant',
        content: json.reply || 'Tôi đã xử lý yêu cầu của bạn.',
        proposedActions: actions,
        actionStatus: actions.length > 0 ? 'pending' : 'none',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi kết nối Gemini AI.';
      showToast(msg, 'error');
      await onAddMessage({
        role: 'assistant',
        content: `Không thể xử lý yêu cầu: ${msg}`,
        proposedActions: [],
        actionStatus: 'none',
      });
    } finally {
      setSending(false);
    }
  };

  const handleDailyPlanButton = async () => {
    if (dailyPlanLoading) return;
    setDailyPlanLoading(true);
    try {
      const todayStr = getTodayStr();
      const currentMonth = getCurrentMonthStr();
      const todayDow = new Date().getDay();
      const res = await fetch('/api/ai/daily-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          todayStr,
          schedules: permissions.schedules ? data.schedules : [],
          tasks: permissions.tasks ? data.tasks.filter((t) => t.status !== 'done') : [],
          subjects: permissions.study ? data.subjects.filter((s) => s.dayOfWeek === todayDow) : [],
          assignments: permissions.study
            ? data.assignments.filter((a) => a.status !== 'completed')
            : [],
          transactions: permissions.finance
            ? data.transactions.filter((t) => t.date.startsWith(currentMonth))
            : [],
          budgets: permissions.finance
            ? data.budgets.filter((b) => b.month === currentMonth)
            : [],
        }),
      });
      const plan = (await res.json()) as AiDailyPlan & { error?: string };
      if (!res.ok) throw new Error(plan.error || 'Không thể lập kế hoạch ngày.');

      const formattedReply = [
        `KẾ HOẠCH NGÀY HÔM NAY (${todayStr})`,
        '',
        '1. Ưu tiên hàng đầu:',
        ...plan.topPriorities.map((p) => `• ${p}`),
        '',
        '2. Cảnh báo trùng lịch & hạn chót:',
        ...(plan.conflicts.length || plan.upcomingDeadlines.length
          ? [...plan.conflicts.map((c) => `• [Trùng lịch] ${c}`), ...plan.upcomingDeadlines.map((d) => `• [Hạn chót] ${d}`)]
          : ['• Không phát hiện trùng lịch hoặc quá hạn.']),
        '',
        `3. Tài chính: ${plan.budgetAssessment}`,
        `4. Đề xuất cải thiện: ${plan.improvementTip}`,
        '',
        '5. Timeline đề xuất:',
        ...plan.timeline.map((t) => `• ${t.time} — ${t.title} (${t.category}): ${t.reason}`),
      ].join('\n');

      await onAddMessage({
        role: 'assistant',
        content: formattedReply,
        proposedActions: [],
        actionStatus: 'none',
      });
      showToast('Đã lập kế hoạch ngày khoa học.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi lập kế hoạch ngày.', 'error');
    } finally {
      setDailyPlanLoading(false);
    }
  };

  const handleConfirmActions = async (msg: AiConversationMessage) => {
    if (!msg.proposedActions?.length) return;
    setExecutingMsgId(msg.id);
    try {
      const results = await onExecuteActions(msg.proposedActions);
      await onUpdateMessageStatus(msg.id, 'confirmed');
      await onAddMessage({
        role: 'assistant',
        content: `Đã thực hiện thành công:\n${results.map((r) => `• ${r}`).join('\n')}`,
        proposedActions: [],
        actionStatus: 'none',
      });
      showToast('Đã cập nhật dữ liệu theo xác nhận của bạn.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi khi thực thi hành động.', 'error');
    } finally {
      setExecutingMsgId(null);
    }
  };

  const handleCancelActions = async (msg: AiConversationMessage) => {
    await onUpdateMessageStatus(msg.id, 'cancelled');
    showToast('Đã hủy hành động đề xuất. Dữ liệu của bạn được giữ nguyên.', 'info');
  };

  const togglePerm = async (key: keyof AiPermissions) => {
    const next = { ...permissions, [key]: !permissions[key] };
    await onUpdatePermissions(next);
    showToast('Đã cập nhật quyền truy cập dữ liệu của Trợ lý AI.', 'success');
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 h-[calc(100vh-8.5rem)] min-h-[580px]">
      {/* Left Control Column */}
      <div className="xl:col-span-4 flex flex-col gap-4 overflow-y-auto">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Trợ lý AI Gemini
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Phân tích dữ liệu thực & xác nhận trước khi ghi
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={dailyPlanLoading}
            onClick={handleDailyPlanButton}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {dailyPlanLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CalendarClock className="w-4 h-4" />
            )}
            LẬP KẾ HOẠCH NGÀY
          </button>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2.5">
              <Shield className="w-3.5 h-3.5 text-emerald-600" />
              Dữ liệu được phép AI truy cập
            </div>
            <div className="space-y-2 text-xs">
              {(
                [
                  { key: 'schedules', label: 'Lịch trình & Khung giờ' },
                  { key: 'tasks', label: 'Danh sách Công việc' },
                  { key: 'finance', label: 'Thu chi & Ngân sách VND' },
                  { key: 'study', label: 'Môn học & Bài tập' },
                  { key: 'goals', label: 'Mục tiêu cá nhân' },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between py-1 cursor-pointer"
                >
                  <span className="text-slate-600 dark:text-slate-300">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={permissions[item.key]}
                    onChange={() => togglePerm(item.key)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-3">
            Câu lệnh gợi ý nhanh
          </p>
          <div className="space-y-2">
            {QUICK_PROMPTS.map((q, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => sendPrompt(q)}
                className="w-full text-left px-3 py-2 rounded-lg text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right Chat Workspace */}
      <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-900 dark:text-white">
            Hội thoại với Trợ lý Cá nhân
          </span>
          {data.aiMessages.length > 1 && (
            <button
              type="button"
              onClick={() => onClearMessages(data.aiMessages.map((m) => m.id))}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-600"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Xóa lịch sử chat
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {data.aiMessages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    isUser
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {msg.content}
                </div>

                {/* Mandatory Confirmation Card for Data Mutations */}
                {!isUser && msg.proposedActions && msg.proposedActions.length > 0 && (
                  <div className="mt-2.5 max-w-[85%] w-full bg-white dark:bg-slate-950 border border-blue-200 dark:border-blue-900 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                        <CalendarPlus className="w-4 h-4" />
                        Yêu cầu xác nhận thay đổi dữ liệu
                      </span>
                      <span className="text-[11px] font-medium text-slate-500">
                        {msg.actionStatus === 'confirmed'
                          ? 'Đã thực hiện'
                          : msg.actionStatus === 'cancelled'
                          ? 'Đã hủy'
                          : 'Chờ xác nhận'}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {msg.proposedActions.map((act) => (
                        <div
                          key={act.actionId}
                          className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                        >
                          <p className="font-semibold text-slate-900 dark:text-white">
                            [{act.type === 'create' ? 'Tạo mới' : act.type === 'update' ? 'Cập nhật' : 'Xóa'}]{' '}
                            {act.summary}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400">
                            {act.date && `Ngày: ${act.date} `}
                            {act.startTime && `· ${act.startTime}–${act.endTime || ''} `}
                            {act.amount ? `· Số tiền: ${formatVND(act.amount)} ` : ''}
                            {act.category ? `· Nhóm: ${act.category}` : ''}
                          </p>
                        </div>
                      ))}
                    </div>

                    {msg.actionStatus === 'pending' && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={executingMsgId === msg.id}
                          onClick={() => handleConfirmActions(msg)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
                        >
                          {executingMsgId === msg.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          Xác nhận thực hiện
                        </button>
                        <button
                          type="button"
                          disabled={executingMsgId === msg.id}
                          onClick={() => handleCancelActions(msg)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <X className="w-3.5 h-3.5" />
                          Hủy bỏ
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              Trợ lý AI đang phân tích dữ liệu...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(input);
          }}
          className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Nhập câu hỏi hoặc yêu cầu (ví dụ: Thêm lịch họp 14h ngày mai, Chi 80k ăn trưa...)"
            className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition-colors shrink-0"
            aria-label="Gửi"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
