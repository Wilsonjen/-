import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Bell, Search, ShieldCheck, XCircle } from 'lucide-react';
import type { PublicRoomProgress, PublicTicketReceipt } from '../types/clinic';
import {
  CHANNEL_LABELS,
  TICKET_STATUS_META,
  formatClockTime,
} from '../lib/clinicAssets';

export interface RecentBookingHint {
  bookingCode: string;
  departmentName: string;
  doctorName: string;
  roomCode: string;
  queueNumber: number;
}

interface TicketLookupViewProps {
  initialBookingCode?: string;
  recentHints: RecentBookingHint[];
  rooms: PublicRoomProgress[];
}

export function TicketLookupView({
  initialBookingCode = '',
  recentHints,
  rooms,
}: TicketLookupViewProps) {
  const [bookingCode, setBookingCode] = useState(initialBookingCode);
  const [verifyDigits, setVerifyDigits] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PublicTicketReceipt | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (initialBookingCode) {
      setBookingCode(initialBookingCode);
    }
  }, [initialBookingCode]);

  // Reflect live SSE queue changes onto currently displayed ticket
  const liveRoom = receipt ? rooms.find((r) => r.roomCode === receipt.roomCode) : null;
  const liveCurrentNumber = liveRoom ? liveRoom.currentNumber : receipt?.currentRoomNumber ?? 0;
  const liveAheadCount =
    receipt && receipt.status === 'waiting'
      ? Math.max(0, receipt.queueNumber - liveCurrentNumber)
      : 0;
  const liveEstimatedMinutes =
    liveRoom && receipt?.status === 'waiting'
      ? liveAheadCount * liveRoom.avgMinutesPerPatient
      : receipt?.estimatedWaitMinutes ?? 0;

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setConfirmingCancel(false);

    if (!/^KJ-[A-Z0-9]{6}$/i.test(bookingCode.trim())) {
      setErrorMsg('請輸入完整的預約代碼（格式為 KJ-XXXXXX）。');
      return;
    }
    if (!/^[A-Z0-9]{4}$/i.test(verifyDigits.trim())) {
      setErrorMsg('請輸入 4 碼驗證碼（手機號碼後 4 碼或身分證後 4 碼）。');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/dmz/appointments/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingCode: bookingCode.trim().toUpperCase(),
          verifyDigits: verifyDigits.trim().toUpperCase(),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setReceipt(null);
        setErrorMsg(data.error || '查無預約紀錄。');
        return;
      }
      setReceipt(data.receipt);
    } catch {
      setErrorMsg('無法連線至查詢伺服器，請稍後再試。');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!receipt) return;
    setCancelling(true);
    setErrorMsg(null);
    try {
      const response = await fetch('/api/dmz/appointments/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingCode: receipt.bookingCode,
          verifyDigits: verifyDigits.trim().toUpperCase(),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMsg(data.error || '取消掛號失敗。');
        return;
      }
      setReceipt(data.receipt);
      setConfirmingCancel(false);
    } catch {
      setErrorMsg('無法完成取消請求，請稍後再試。');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <section className="max-w-4xl mx-auto space-y-8">
      <div className="border-b border-slate-200 pb-6">
        <p className="text-xs font-medium text-teal-700">雙因子安全查詢</p>
        <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 mt-1">
          查詢我的預約、看診候號與通知紀錄
        </h2>
        <p className="text-sm text-slate-600 mt-1.5">
          為防止他人冒用查詢病患資料，外網查詢需同時核對「預約代碼」與「手機或身分證後 4 碼」，且僅回傳遮罩後資訊。
        </p>
      </div>

      {/* Lookup Form */}
      <form
        onSubmit={handleLookup}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5 space-y-1.5">
            <label htmlFor="lookupCode" className="block text-xs font-semibold text-slate-700">
              預約查詢代碼
            </label>
            <input
              id="lookupCode"
              type="text"
              required
              maxLength={9}
              placeholder="例：KJ-8A3F2K"
              value={bookingCode}
              onChange={(e) => setBookingCode(e.target.value.toUpperCase())}
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          <div className="md:col-span-4 space-y-1.5">
            <label htmlFor="lookupDigits" className="block text-xs font-semibold text-slate-700">
              手機後 4 碼或身分證後 4 碼
            </label>
            <input
              id="lookupDigits"
              type="password"
              required
              maxLength={4}
              placeholder="4 碼驗證碼"
              value={verifyDigits}
              onChange={(e) =>
                setVerifyDigits(e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4))
              }
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:bg-slate-400 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Search className="w-4 h-4" />
              {loading ? '查詢中...' : '安全查詢'}
            </button>
          </div>
        </div>

        {recentHints.length > 0 && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="text-slate-500">本瀏覽器近期預約代碼：</span>
            {recentHints.map((hint) => (
              <button
                key={hint.bookingCode}
                type="button"
                onClick={() => setBookingCode(hint.bookingCode)}
                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md font-mono transition-colors cursor-pointer"
              >
                {hint.bookingCode}（{hint.roomCode} {hint.queueNumber} 號）
              </button>
            ))}
          </div>
        )}

        {errorMsg && (
          <div role="alert" className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {errorMsg}
          </div>
        )}
      </form>

      {/* Lookup Result */}
      {receipt && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 md:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-6">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-semibold text-slate-700">{receipt.bookingCode}</span>
                <span aria-hidden="true">·</span>
                <span>{receipt.maskedPatientName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{receipt.maskedPhone}</span>
              </div>
              <h3 className="text-xl font-bold text-slate-900">
                {receipt.departmentName}・{receipt.doctorName} 醫師（{receipt.roomCode}）
              </h3>
              <p className="text-xs text-slate-500">
                {receipt.visitDate} {receipt.sessionLabel}
                {' · '}
                <span className={`font-semibold ${TICKET_STATUS_META[receipt.status].textClass}`}>
                  {TICKET_STATUS_META[receipt.status].label}
                </span>
              </p>
            </div>

            {receipt.status === 'waiting' && (
              <div className="shrink-0">
                {!confirmingCancel ? (
                  <button
                    type="button"
                    onClick={() => setConfirmingCancel(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    取消本次預約
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={handleCancelBooking}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors cursor-pointer"
                    >
                      {cancelling ? '取消中...' : '確認取消'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingCancel(false)}
                      className="px-3 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
                    >
                      保留預約
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Distance Telemetry */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/80">
              <p className="text-xs text-slate-500">您的掛號號碼</p>
              <p className="text-3xl font-bold font-mono tabular-nums text-teal-700 mt-1">
                {String(receipt.queueNumber).padStart(2, '0')}
                <span className="text-xs font-sans font-normal text-slate-500 ml-1">號</span>
              </p>
            </div>

            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/80">
              <p className="text-xs text-slate-500">診間目前看診</p>
              <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {String(liveCurrentNumber).padStart(2, '0')}
                <span className="text-xs font-sans font-normal text-slate-500 ml-1">號</span>
              </p>
            </div>

            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/80">
              <p className="text-xs text-slate-500">前方尚有候診</p>
              <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {liveAheadCount}
                <span className="text-xs font-sans font-normal text-slate-500 ml-1">位</span>
              </p>
            </div>

            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/80">
              <p className="text-xs text-slate-500">預估候診時間</p>
              <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {liveEstimatedMinutes}
                <span className="text-xs font-sans font-normal text-slate-500 ml-1">分</span>
              </p>
            </div>
          </div>

          {/* Notification History */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Bell className="w-4 h-4 text-teal-700" />
              系統自動通知發送紀錄（{receipt.notifications.length} 則）
            </div>
            {receipt.notifications.length === 0 ? (
              <p className="text-xs text-slate-500">尚無通知紀錄。</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {receipt.notifications.map((notice) => (
                  <div key={notice.id} className="p-4 bg-white space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-slate-800">{notice.subject}</span>
                      <span className="font-mono tabular-nums">
                        {CHANNEL_LABELS[notice.channel]} · {formatClockTime(notice.sentAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{notice.body}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 pt-2 border-t border-slate-100">
            <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
            <span>
              隔離同步狀態：
              {receipt.syncStatus === 'synced_to_intranet'
                ? '已由診所內網單向拉取匯入診間佇列'
                : '安全暫存於外網 DMZ 隔離緩衝區'}
              （SHA-256 驗證碼 {receipt.payloadHashPrefix}）
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
