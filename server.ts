import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MODEL_ID = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY chưa được cấu hình trên máy chủ. Vui lòng thiết lập trong bảng Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function handleAiError(res: Response, error: unknown) {
  console.error('Gemini API Error:', error);
  const message = error instanceof Error ? error.message : 'Lỗi kết nối Gemini AI.';
  const lower = message.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403') || lower.includes('401')) {
    return res.status(403).json({
      error: 'Khóa API Gemini không hợp lệ hoặc thiếu quyền truy cập. Vui lòng kiểm tra trong Settings > Secrets.',
    });
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return res.status(429).json({
      error: 'Đã vượt giới hạn lượt gọi Gemini API (429). Vui lòng thử lại sau ít phút.',
    });
  }
  return res.status(500).json({ error: message });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      model: MODEL_ID,
    });
  });

  // 1. Conversational AI Assistant with Structured Proposed Actions (requiring confirmation before write/delete)
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    try {
      const { message, history = [], context = {}, todayStr } = req.body;
      if (!message || typeof message !== 'string') {
        return res.status(400).json({ error: 'Thiếu nội dung câu hỏi gửi đến trợ lý AI.' });
      }

      const ai = getAiClient();
      const systemInstruction = `Bạn là Trợ lý Quản lý Cuộc sống Cá nhân thông minh (Personal Life Manager AI) giao tiếp bằng tiếng Việt tự nhiên, chuyên nghiệp, súc tích và khoa học.
Ngày hôm nay là: ${todayStr || new Date().toISOString().slice(0, 10)}.

NGUYÊN TẮC BẮT BUỘC:
1. Chỉ phân tích và trả lời dựa trên DỮ LIỆU THỰC TẾ được người dùng cấp phép truy cập dưới đây. TUYỆT ĐỐI KHÔNG tự bịa ra dữ liệu, giao dịch, công việc, lịch học hay con số không có trong ngữ cảnh. Nếu dữ liệu của phân hệ nào không được cấp quyền hoặc đang trống, hãy nói rõ cho người dùng biết.
2. Tiền tệ luôn dùng đơn vị VND và định dạng rõ ràng (ví dụ: 150.000 ₫).
3. KHI NGƯỜI DÙNG YÊU CẦU TẠO, SỬA HOẶC XÓA DỮ LIỆU (ví dụ: "Thêm lịch họp...", "Nhắc tôi nộp bài tập...", "Hôm nay tôi đã chi 150.000 đồng tiền ăn", "Đánh dấu hoàn thành công việc...", "Xóa khoản chi..."):
   - Bạn PHẢI tạo ra các mục trong mảng \`proposedActions\` mô tả chính xác hành động cần thực hiện.
   - Trong \`reply\`, hãy trình bày rõ ràng nội dung dự kiến thực hiện và yêu cầu người dùng nhấn xác nhận trước khi lưu vào cơ sở dữ liệu.
   - Không khẳng định dữ liệu đã được ghi khi người dùng chưa xác nhận.
4. Khi sửa hoặc xóa một mục có sẵn, hãy tìm đúng \`id\` từ dữ liệu ngữ cảnh và điền vào \`targetId\`. Nếu không tìm thấy mục phù hợp, không bịa \`targetId\` mà hỏi lại người dùng.
5. Phát hiện trùng lịch nếu người dùng yêu cầu thêm sự kiện vào khung giờ đã có lịch trình hoặc lịch học.`;

      const promptContents = `=== DỮ LIỆU NGƯỜI DÙNG ĐƯỢC PHÉP TRUY CẬP ===
${JSON.stringify(context, null, 2)}

=== LỊCH SỬ HỘI THOẠI GẦN ĐÂY ===
${JSON.stringify(history.slice(-8), null, 2)}

=== YÊU CẦU HIỆN TẠI CỦA NGƯỜI DÙNG ===
${message}`;

      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: promptContents,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description: 'Câu trả lời tiếng Việt chi tiết, rõ ràng, dựa trên dữ liệu thực tế.',
              },
              proposedActions: {
                type: Type.ARRAY,
                description: 'Danh sách hành động tạo/sửa/xóa dữ liệu chờ người dùng xác nhận. Rỗng nếu chỉ hỏi đáp hoặc phân tích.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    actionId: { type: Type.STRING },
                    type: { type: Type.STRING, enum: ['create', 'update', 'delete'] },
                    entity: {
                      type: Type.STRING,
                      enum: ['schedule', 'task', 'transaction', 'budget', 'subject', 'assignment', 'goal'],
                    },
                    summary: {
                      type: Type.STRING,
                      description: 'Tóm tắt dễ hiểu bằng tiếng Việt về thay đổi sẽ thực hiện.',
                    },
                    targetId: {
                      type: Type.STRING,
                      description: 'ID bản ghi hiện có nếu là update hoặc delete.',
                    },
                    title: { type: Type.STRING },
                    description: { type: Type.STRING },
                    date: { type: Type.STRING, description: 'Định dạng YYYY-MM-DD' },
                    startDate: { type: Type.STRING, description: 'Định dạng YYYY-MM-DD' },
                    deadline: { type: Type.STRING, description: 'Định dạng YYYY-MM-DD' },
                    dueDate: { type: Type.STRING, description: 'Định dạng YYYY-MM-DD' },
                    startTime: { type: Type.STRING, description: 'Định dạng HH:mm' },
                    endTime: { type: Type.STRING, description: 'Định dạng HH:mm' },
                    category: { type: Type.STRING },
                    priority: { type: Type.STRING, enum: ['low', 'medium', 'high', 'urgent'] },
                    status: { type: Type.STRING },
                    recurrence: { type: Type.STRING, enum: ['none', 'daily', 'weekly', 'monthly'] },
                    location: { type: Type.STRING },
                    notes: { type: Type.STRING },
                    txType: { type: Type.STRING, enum: ['income', 'expense'] },
                    amount: { type: Type.NUMBER },
                    paymentMethod: { type: Type.STRING },
                    subjectName: { type: Type.STRING },
                    month: { type: Type.STRING, description: 'Định dạng YYYY-MM' },
                    limitAmount: { type: Type.NUMBER },
                    targetValue: { type: Type.NUMBER },
                    currentValue: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    isImportant: { type: Type.BOOLEAN },
                    isUrgent: { type: Type.BOOLEAN },
                  },
                  required: ['actionId', 'type', 'entity', 'summary'],
                },
              },
            },
            required: ['reply', 'proposedActions'],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      return res.json({
        reply: parsed.reply || 'Tôi đã xử lý yêu cầu của bạn.',
        proposedActions: Array.isArray(parsed.proposedActions) ? parsed.proposedActions : [],
      });
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  // 2. AI Daily Insight & Plan Generator
  app.post('/api/ai/daily-plan', async (req: Request, res: Response) => {
    try {
      const { todayStr, schedules = [], tasks = [], subjects = [], assignments = [], transactions = [], budgets = [] } = req.body;
      const ai = getAiClient();

      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Ngày hôm nay: ${todayStr}
Dữ liệu lịch trình: ${JSON.stringify(schedules)}
Dữ liệu công việc: ${JSON.stringify(tasks)}
Dữ liệu môn học: ${JSON.stringify(subjects)}
Dữ liệu bài tập: ${JSON.stringify(assignments)}
Dữ liệu giao dịch tháng này: ${JSON.stringify(transactions)}
Dữ liệu ngân sách: ${JSON.stringify(budgets)}`,
        config: {
          systemInstruction: `Bạn là chuyên gia hoạch định thời gian và tài chính cá nhân. Phân tích dữ liệu THỰC TẾ của ngày hôm nay (${todayStr}) để trả về Daily Insight chính xác, không bịa đặt dữ liệu. Nếu có lịch trình hoặc lịch học trùng giờ nhau, phải chỉ rõ trong \`conflicts\`.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              topPriorities: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2-4 công việc hoặc bài tập cần ưu tiên nhất hôm nay.',
              },
              conflicts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Các khung giờ bị trùng giữa lịch trình và lịch học (rỗng nếu không trùng).',
              },
              upcomingDeadlines: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Công việc hoặc bài tập sắp quá hạn hoặc đã quá hạn.',
              },
              budgetAssessment: {
                type: Type.STRING,
                description: 'Đánh giá ngắn gọn tình hình chi tiêu hôm nay và ngân sách tháng.',
              },
              improvementTip: {
                type: Type.STRING,
                description: 'Đề xuất cải thiện lịch trình hôm nay.',
              },
              timeline: {
                type: Type.ARRAY,
                description: 'Kế hoạch timeline khoa học cho hôm nay dựa trên khung giờ trống và ưu tiên.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    time: { type: Type.STRING, description: 'Ví dụ 08:00 - 09:30' },
                    title: { type: Type.STRING },
                    category: { type: Type.STRING },
                    priority: { type: Type.STRING },
                    reason: { type: Type.STRING },
                  },
                  required: ['time', 'title', 'category', 'priority', 'reason'],
                },
              },
            },
            required: ['topPriorities', 'conflicts', 'upcomingDeadlines', 'budgetAssessment', 'improvementTip', 'timeline'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json(parsed);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  // 3. AI Financial Advisor
  app.post('/api/ai/analyze-finance', async (req: Request, res: Response) => {
    try {
      const { month, transactions = [], budgets = [] } = req.body;
      const ai = getAiClient();

      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Tháng phân tích: ${month}
Giao dịch: ${JSON.stringify(transactions)}
Ngân sách thiết lập: ${JSON.stringify(budgets)}`,
        config: {
          systemInstruction: `Bạn là cố vấn tài chính cá nhân chuyên nghiệp tại Việt Nam (tiền tệ VND). Hãy phân tích chính xác dựa trên dữ liệu giao dịch và ngân sách thực tế đã cung cấp. Không tự bịa số liệu.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overview: { type: Type.STRING },
              topCategory: { type: Type.STRING },
              trendWarning: { type: Type.STRING },
              savingSuggestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              nextMonthPlan: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['overview', 'topCategory', 'trendWarning', 'savingSuggestions', 'nextMonthPlan'],
          },
        },
      });

      return res.json(JSON.parse((response.text ?? '{}').trim()));
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  // 4. AI Goal Steps Breakdown
  app.post('/api/ai/goal-steps', async (req: Request, res: Response) => {
    try {
      const { goal } = req.body;
      if (!goal) {
        return res.status(400).json({ error: 'Thiếu thông tin mục tiêu.' });
      }
      const ai = getAiClient();

      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Mục tiêu: ${JSON.stringify(goal)}`,
        config: {
          systemInstruction: 'Hãy chia nhỏ mục tiêu cá nhân thành 4 đến 6 bước hành động cụ thể, đo lường được bằng tiếng Việt.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              steps: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['steps'],
          },
        },
      });

      return res.json(JSON.parse((response.text ?? '{}').trim()));
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  // 5. AI Performance Report
  app.post('/api/ai/performance-report', async (req: Request, res: Response) => {
    try {
      const { period, periodLabel, metrics } = req.body;
      const ai = getAiClient();

      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Kỳ báo cáo: ${period} (${periodLabel})
Số liệu tổng hợp thực tế: ${JSON.stringify(metrics)}`,
        config: {
          systemInstruction: 'Bạn là chuyên gia đánh giá hiệu suất cá nhân. Dựa trên số liệu thực tế về thời gian, công việc, tài chính và học tập, hãy viết nhận xét khách quan, chỉ ra điểm mạnh, điểm cần cải thiện và kế hoạch kỳ tiếp theo.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
              nextPlan: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['summary', 'strengths', 'improvements', 'nextPlan'],
          },
        },
      });

      return res.json(JSON.parse((response.text ?? '{}').trim()));
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  // Vite middleware or production static serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Personal Life Manager server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
