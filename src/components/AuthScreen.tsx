import React, { useState } from 'react';
import { CalendarDays, Wallet, GraduationCap, Bot, ShieldCheck, ArrowRight, Loader2 } from 'lucide-react';

interface AuthScreenProps {
  onGoogleLogin: () => Promise<void>;
  onEnterDemoMode: () => void;
  authError: string | null;
}

export function AuthScreen({ onGoogleLogin, onEnterDemoMode, authError }: AuthScreenProps) {
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setLoading(true);
    try {
      await onGoogleLogin();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col lg:flex-row">
      {/* Left panel: Workspace overview */}
      <div className="lg:w-1/2 bg-slate-900 text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3 mb-10">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center font-bold text-base">
              PL
            </div>
            <span className="font-display text-lg font-bold tracking-tight">
              Personal Life Manager
            </span>
          </div>

          <h1 className="font-display text-3xl lg:text-4xl font-bold leading-tight text-balance max-w-xl mb-5">
            Hệ thống điều hành thời gian, tài chính và học tập tích hợp AI.
          </h1>
          <p className="text-slate-300 text-base leading-relaxed max-w-lg mb-10">
            Quản lý tập trung lịch trình cá nhân, ma trận công việc Eisenhower, dòng tiền VND, thời khóa biểu học tập và trợ lý lập kế hoạch thông minh trên một nền tảng duy nhất.
          </p>

          <div className="grid sm:grid-cols-2 gap-5 max-w-xl">
            <div className="p-4 rounded-xl bg-slate-800/70 border border-slate-700/70">
              <CalendarDays className="w-5 h-5 text-blue-400 mb-2.5" />
              <h3 className="font-semibold text-sm mb-1">Thời gian & Công việc</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Lịch ngày/tuần/tháng, Time Blocking, cảnh báo trùng lịch và ma trận ưu tiên.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-800/70 border border-slate-700/70">
              <Wallet className="w-5 h-5 text-emerald-400 mb-2.5" />
              <h3 className="font-semibold text-sm mb-1">Tài chính VND</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Theo dõi thu chi, hạn mức ngân sách 80%/100% và phân tích xu hướng chi tiêu.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-800/70 border border-slate-700/70">
              <GraduationCap className="w-5 h-5 text-purple-400 mb-2.5" />
              <h3 className="font-semibold text-sm mb-1">Quản lý học tập</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Thời khóa biểu môn học, tiến độ bài tập và nhắc nhở hạn nộp thông minh.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-800/70 border border-slate-700/70">
              <Bot className="w-5 h-5 text-sky-400 mb-2.5" />
              <h3 className="font-semibold text-sm mb-1">Trợ lý AI Gemini</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Phân tích dữ liệu thực tế, lập kế hoạch ngày và chỉ ghi dữ liệu khi bạn xác nhận.
              </p>
            </div>
          </div>
        </div>

        <div className="pt-8 mt-8 border-t border-slate-800 flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Dữ liệu cá nhân được phân tách riêng biệt theo từng tài khoản Firebase Firestore.</span>
        </div>
      </div>

      {/* Right panel: Authentication actions */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8">
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white mb-2">
            Bắt đầu làm việc
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
            Đăng nhập bằng tài khoản Google để đồng bộ dữ liệu lâu dài lên Firebase Firestore, hoặc trải nghiệm ngay với dữ liệu mẫu ở chế độ Demo cục bộ.
          </p>

          {authError && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
              {authError}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={loading}
              onClick={handleLogin}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
              )}
              <span>Đăng nhập với Google (Firebase Cloud)</span>
            </button>

            <div className="relative flex items-center py-2">
              <div className="grow border-t border-slate-200 dark:border-slate-800" />
              <span className="shrink mx-3 text-xs text-slate-400">hoặc</span>
              <div className="grow border-t border-slate-200 dark:border-slate-800" />
            </div>

            <button
              type="button"
              onClick={onEnterDemoMode}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 text-slate-800 dark:text-slate-100 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <span>Dùng thử Chế độ Demo (Lưu cục bộ)</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <p className="mt-6 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Lưu ý: Dữ liệu ở chế độ Demo chỉ lưu trên trình duyệt (`localStorage`) và không tự động đồng bộ lên máy chủ Firebase.
          </p>
        </div>
      </div>
    </div>
  );
}
