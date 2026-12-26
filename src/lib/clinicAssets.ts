import type {
  ClinicSession,
  NotificationChannel,
  RoomStatus,
  TicketStatus,
} from '../types/clinic';

export const CLINIC_HERO_IMAGE = '/src/assets/images/shennong_derm_lobby_1798322824983.jpg';

export const DOCTOR_PORTRAITS: Record<string, string> = {
  'doc-chang': '/src/assets/images/doctor_lin_cheng_1798321815656.jpg',
  'doc-chen': '/src/assets/images/doctor_chen_yating_1798321816248.jpg',
  'doc-hsu': '/src/assets/images/doctor_wu_zhiwei_1798321815522.jpg',
  'doc-lin': '/src/assets/images/doctor_chang_shufen_1798321816648.jpg',
};

export const CHANNEL_LABELS: Record<NotificationChannel, string> = {
  line: 'LINE 官方帳號推播',
  sms: '手機簡訊 (SMS)',
  email: '電子郵件 (Email)',
};

export const SESSION_LABELS: Record<ClinicSession, string> = {
  morning: '早診 (08:30–12:00)',
  afternoon: '午診 (14:00–17:30)',
  evening: '晚診 (18:30–21:00)',
};

export const ROOM_STATUS_META: Record<
  RoomStatus,
  { label: string; textClass: string }
> = {
  open: { label: '看診中', textClass: 'text-emerald-700' },
  paused: { label: '暫停叫號', textClass: 'text-amber-700' },
  closed: { label: '已結束掛號', textClass: 'text-red-700' },
};

export const TICKET_STATUS_META: Record<
  TicketStatus,
  { label: string; textClass: string }
> = {
  waiting: { label: '候診中', textClass: 'text-teal-700' },
  in_consultation: { label: '看診中', textClass: 'text-emerald-700' },
  completed: { label: '已完成看診', textClass: 'text-slate-600' },
  skipped: { label: '已過號（請洽診間）', textClass: 'text-amber-700' },
  cancelled: { label: '已取消掛號', textClass: 'text-red-700' },
};

export function formatClockTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--';
  return date.toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function getUpcomingDates(days = 7): Array<{ iso: string; label: string; sublabel: string }> {
  const weekdays = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
  const list: Array<{ iso: string; label: string; sublabel: string }> = [];
  const base = new Date();
  for (let i = 0; i < days; i += 1) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${day}`;
    list.push({
      iso,
      label: `${Number(m)}/${Number(day)}`,
      sublabel: i === 0 ? '今日' : i === 1 ? '明日' : weekdays[d.getDay()],
    });
  }
  return list;
}
