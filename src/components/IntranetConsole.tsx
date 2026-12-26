import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowDownToLine,
  Bell,
  KeyRound,
  LogOut,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
} from 'lucide-react';
import type { IntranetDashboardData, RoomStatus } from '../types/clinic';
import {
  CHANNEL_LABELS,
  ROOM_STATUS_META,
  TICKET_STATUS_META,
  formatClockTime,
} from '../lib/clinicAssets';

type ConsoleTab = 'rooms' | 'dmz_buffer' | 'notifications' | 'audit';

interface IntranetConsoleProps {
  onQueueChanged: () => void;
}

export function IntranetConsole({ onQueueChanged }: IntranetConsoleProps) {
  // Security: Keep Bearer token strictly in React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'loading' | 'env' | 'claimed' | 'claim_required'>('loading');

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [dashboard, setDashboard] = useState<IntranetDashboardData | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [activeTab, setActiveTab] = useState<ConsoleTab>('rooms');
  const [actionMessage, setActionMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const fetchAuthStatus = useCallback(async (token: string | null) => {
    try {
      const res = await fetch('/api/intranet/auth/status', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      setAuthMode(data.authMode);
      if (!data.authenticated && token) {
        setAuthToken(null);
      }
    } catch {
      setAuthError('無法連線至內網認證服務。');
    }
  }, []);

  const fetchDashboard = useCallback(
    async (token: string) => {
      setLoadingDash(true);
      try {
        const res = await fetch('/api/intranet/dashboard', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          setAuthToken(null);
          setDashboard(null);
          setAuthError('內網工作階段已逾時，請重新登入。');
          return;
        }
        const data = await res.json();
        setDashboard(data);
      } catch {
        setActionMessage({ type: 'err', text: '載入內網控制台資料失敗。' });
      } finally {
        setLoadingDash(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchAuthStatus(authToken);
  }, [fetchAuthStatus, authToken]);

  useEffect(() => {
    if (authToken) {
      fetchDashboard(authToken);
    }
  }, [authToken, fetchDashboard]);

  const handleClaimPasscode = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passcode.trim().length < 8) {
      setAuthError('首次管理密碼長度至少需 8 個字元。');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('兩次輸入的密碼不一致，請重新確認。');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/intranet/auth/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || '設定失敗。');
        return;
      }
      setAuthToken(data.token);
      setAuthMode('claimed');
      setPasscode('');
      setConfirmPasscode('');
    } catch {
      setAuthError('無法連線至伺服器完成初始化。');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/intranet/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || '驗證失敗。');
        return;
      }
      setAuthToken(data.token);
      setPasscode('');
    } catch {
      setAuthError('無法連線至內網驗證伺服器。');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (authToken) {
      try {
        await fetch('/api/intranet/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      } catch {
        // Ignore network errors during logout
      }
    }
    setAuthToken(null);
    setDashboard(null);
    setActionMessage(null);
  };

  const runIntranetPost = async (
    key: string,
    url: string,
    payload: Record<string, unknown> | null,
    successText: string
  ) => {
    if (!authToken) return;
    setBusyKey(key);
    setActionMessage(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: payload ? JSON.stringify(payload) : undefined,
      });
      const data = await res.json();
      if (res.status === 401) {
        setAuthToken(null);
        setDashboard(null);
        setAuthError('內網工作階段已過期，請重新驗證。');
        return;
      }
      if (!res.ok) {
        setActionMessage({ type: 'err', text: data.error || '操作失敗。' });
        return;
      }
      if (data.dashboard) {
        setDashboard(data.dashboard);
      }
      setActionMessage({ type: 'ok', text: successText });
      onQueueChanged();
    } catch {
      setActionMessage({ type: 'err', text: '內網指令執行失敗，請重試。' });
    } finally {
      setBusyKey(null);
    }
  };

  // Unauthenticated Gate (First-Run Claim or Login)
  if (!authToken) {
    return (
      <section className="max-w-lg mx-auto py-8">
        <div className="bg-white border border-slate-200 rounded-xl p-6 md:p-8 space-y-6">
          <div className="space-y-2 border-b border-slate-100 pb-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-700">
              <KeyRound className="w-4 h-4" />
              診所內網受控區（Zone B）
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              {authMode === 'claim_required'
                ? '首次啟用：設定內網控制台管理密碼'
                : '診所醫護與櫃檯人員驗證登入'}
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {authMode === 'claim_required'
                ? '偵測到伺服器尚未設定環境變數 CLINIC_ADMIN_PASSCODE。請為診所內網工作站建立一組至少 8 碼的初始管理密碼（以 scrypt 加鹽雜湊儲存在伺服器端，設定後即鎖定初始化通道）。'
                : '此控制台負責從外網 DMZ 單向拉取掛號、操作診間叫號與檢視防禦稽核日誌。工作階段權杖僅存放於記憶體中，關閉分頁即自動失效。'}
            </p>
          </div>

          {authError && (
            <div role="alert" className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {authError}
            </div>
          )}

          {authMode === 'loading' ? (
            <div className="py-8 text-center text-sm text-slate-500">正在檢查內網安全狀態...</div>
          ) : authMode === 'claim_required' ? (
            <form onSubmit={handleClaimPasscode} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="claimPass" className="block text-xs font-semibold text-slate-700">
                  設定內網管理密碼（至少 8 碼）
                </label>
                <input
                  id="claimPass"
                  type="password"
                  required
                  minLength={8}
                  maxLength={64}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="輸入高強度管理密碼"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="claimPassConfirm" className="block text-xs font-semibold text-slate-700">
                  再次確認密碼
                </label>
                <input
                  id="claimPassConfirm"
                  type="password"
                  required
                  minLength={8}
                  maxLength={64}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="請再次輸入相同密碼"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:bg-slate-400 transition-colors cursor-pointer"
              >
                {authSubmitting ? '正在加密寫入憑證...' : '完成初始設定並進入內網控制台'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="loginPass" className="block text-xs font-semibold text-slate-700">
                  診所內網管理密碼
                </label>
                <input
                  id="loginPass"
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="請輸入內網管理密碼"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:bg-slate-400 transition-colors cursor-pointer"
              >
                {authSubmitting ? '驗證中...' : '安全登入內網控制台'}
              </button>
            </form>
          )}
        </div>
      </section>
    );
  }

  const summary = dashboard?.isolationSummary;

  return (
    <section className="space-y-6">
      {/* Console Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-teal-700">診所內網隔離控制台（已驗證）</p>
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900">
            診間叫號調度與 DMZ 單向拉取作業
          </h2>
          <p className="text-sm text-slate-600">
            執行「單向拉取同步」將外網掛號安全匯入內網佇列；按下「呼叫下一號」時系統將單向推送匿名進度至外網看板，並自動提醒第 +3 號病患。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busyKey === 'relay_sync'}
            onClick={() =>
              runIntranetPost(
                'relay_sync',
                '/api/intranet/relay/sync',
                null,
                '已完成 DMZ 緩衝區 SHA-256 驗簽並單向拉取至診所內網。'
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:bg-slate-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            {busyKey === 'relay_sync'
              ? '單向拉取中...'
              : `單向拉取 DMZ 掛號 (${summary?.dmzBufferedCount ?? 0})`}
          </button>

          <button
            type="button"
            onClick={() => authToken && fetchDashboard(authToken)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingDash ? 'animate-spin' : ''}`} />
            重新整理
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            安全登出
          </button>
        </div>
      </div>

      {actionMessage && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-center justify-between gap-4 ${
            actionMessage.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{actionMessage.text}</span>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-xs underline cursor-pointer shrink-0"
          >
            關閉
          </button>
        </div>
      )}

      {/* Key Operational Metrics */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">DMZ 外網緩衝待拉取</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
              {summary.dmzBufferedCount}
              <span className="text-xs font-sans font-normal text-slate-500 ml-1">筆</span>
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">內網已同步掛號總數</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {summary.intranetSyncedCount}
              <span className="text-xs font-sans font-normal text-slate-500 ml-1">筆</span>
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">已派發自動通知</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-teal-700 mt-1">
              {summary.totalNotificationsSent}
              <span className="text-xs font-sans font-normal text-slate-500 ml-1">則</span>
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs text-slate-500">內網單向拉取策略</p>
              <p className="text-sm font-semibold text-slate-900 mt-1">
                {summary.autoRelayPullEnabled ? '自動單向拉取' : '人工檢核拉取'}
              </p>
            </div>
            <button
              type="button"
              disabled={busyKey === 'auto_mode'}
              onClick={() =>
                runIntranetPost(
                  'auto_mode',
                  '/api/intranet/relay/auto-mode',
                  { enabled: !summary.autoRelayPullEnabled },
                  !summary.autoRelayPullEnabled
                    ? '已啟用內網自動單向拉取模式。'
                    : '已切換為人工檢核單向拉取模式。'
                )
              }
              className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              切換模式
            </button>
          </div>
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 pb-3">
        {(
          [
            { id: 'rooms', label: '診間叫號控制' },
            {
              id: 'dmz_buffer',
              label: `DMZ 隔離緩衝區 (${dashboard?.dmzBufferTickets.length ?? 0})`,
            },
            {
              id: 'notifications',
              label: `自動通知紀錄 (${dashboard?.notifications.length ?? 0})`,
            },
            {
              id: 'audit',
              label: `安全防禦稽核 (${dashboard?.auditEvents.length ?? 0})`,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Room Calling Controls */}
      {activeTab === 'rooms' && dashboard && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {dashboard.rooms.map((room) => {
            const roomTickets = dashboard.intranetTickets.filter(
              (t) => t.roomCode === room.roomCode && t.session === room.session
            );
            const currentTicket = roomTickets.find((t) => t.status === 'in_consultation');
            const nextWaiting = roomTickets.filter((t) => t.status === 'waiting');
            const skippedList = roomTickets.filter((t) => t.status === 'skipped');
            const statusMeta = ROOM_STATUS_META[room.roomStatus];

            return (
              <div
                key={room.roomCode}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-bold text-slate-800">{room.roomCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{room.departmentName}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${statusMeta.textClass}`}>
                        {statusMeta.label}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">
                      {room.doctorName} 醫師（{room.sessionLabel}）
                    </h3>
                  </div>

                  <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                    {(
                      [
                        { s: 'open', label: '看診' },
                        { s: 'paused', label: '暫停' },
                        { s: 'closed', label: '結束' },
                      ] as Array<{ s: RoomStatus; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.s}
                        type="button"
                        onClick={() =>
                          runIntranetPost(
                            `status_${room.roomCode}`,
                            `/api/intranet/rooms/${encodeURIComponent(room.roomCode)}/status`,
                            { status: opt.s },
                            `${room.roomCode} 狀態已更新並單向同步至外網看板。`
                          )
                        }
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                          room.roomStatus === opt.s
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Current Consultation Number + Calling Buttons */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500">目前看診中</p>
                    <div className="flex items-baseline gap-2.5 mt-0.5">
                      <span className="text-3xl font-bold font-mono tabular-nums text-teal-700">
                        {String(room.currentNumber).padStart(2, '0')} 號
                      </span>
                      <span className="text-sm font-medium text-slate-700">
                        {currentTicket ? currentTicket.patientName : '待機中'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyKey === `next_${room.roomCode}`}
                      onClick={() =>
                        runIntranetPost(
                          `next_${room.roomCode}`,
                          `/api/intranet/rooms/${encodeURIComponent(room.roomCode)}/next`,
                          null,
                          `${room.roomCode} 已呼叫下一號，並同步更新外網進度看板。`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:bg-slate-400 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      呼叫下一號
                    </button>

                    <button
                      type="button"
                      disabled={!currentTicket || busyKey === `skip_${room.roomCode}`}
                      onClick={() =>
                        runIntranetPost(
                          `skip_${room.roomCode}`,
                          `/api/intranet/rooms/${encodeURIComponent(room.roomCode)}/skip`,
                          null,
                          `${room.roomCode} 第 ${room.currentNumber} 號已標記過號。`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                      過號
                    </button>
                  </div>
                </div>

                {/* Waiting Queue Table */}
                <div className="border-t border-slate-100 pt-3 space-y-2">
                  <p className="text-xs font-semibold text-slate-700">
                    內網已同步候診名單（{nextWaiting.length} 位）
                  </p>
                  {nextWaiting.length === 0 ? (
                    <p className="text-xs text-slate-400 py-2">目前無已同步之候診病患。</p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {nextWaiting.slice(0, 5).map((ticket) => (
                        <div
                          key={ticket.id}
                          className="py-2 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono font-bold text-slate-900 tabular-nums w-10">
                              #{String(ticket.queueNumber).padStart(2, '0')}
                            </span>
                            <span className="font-medium text-slate-800">{ticket.patientName}</span>
                            <span className="text-slate-400 font-mono">{ticket.bookingCode}</span>
                            {ticket.symptomsNote && (
                              <span className="text-slate-500 truncate max-w-[160px]">
                                · {ticket.symptomsNote}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              runIntranetPost(
                                `resend_${ticket.id}`,
                                '/api/intranet/notifications/resend',
                                { ticketId: ticket.id },
                                `已向 ${ticket.patientName}（${ticket.bookingCode}）補發候診進度通知。`
                              )
                            }
                            className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Send className="w-3 h-3" />
                            發送提醒
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Skipped Patients Recall */}
                {skippedList.length > 0 && (
                  <div className="border-t border-slate-100 pt-3 space-y-2">
                    <p className="text-xs font-semibold text-amber-800">過號待補叫</p>
                    <div className="flex flex-wrap gap-2">
                      {skippedList.map((ticket) => (
                        <button
                          key={ticket.id}
                          type="button"
                          onClick={() =>
                            runIntranetPost(
                              `recall_${ticket.id}`,
                              `/api/intranet/rooms/${encodeURIComponent(room.roomCode)}/recall`,
                              { ticketId: ticket.id },
                              `已重叫過號病患 ${ticket.patientName}（第 ${ticket.queueNumber} 號）並發送重叫通知。`
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-amber-50 border border-amber-200 text-amber-900 rounded-lg hover:bg-amber-100 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          重叫 #{ticket.queueNumber} {ticket.patientName}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 2: DMZ Buffer Quarantine */}
      {activeTab === 'dmz_buffer' && dashboard && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                外網 DMZ 隔離暫存緩衝區（尚未進入診所內網）
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                所有線上掛號均先停駐於此隔離區，經內網主動檢核 SHA-256 完整性雜湊後才拉取入內網。
              </p>
            </div>
            <button
              type="button"
              disabled={dashboard.dmzBufferTickets.length === 0 || busyKey === 'relay_sync'}
              onClick={() =>
                runIntranetPost(
                  'relay_sync',
                  '/api/intranet/relay/sync',
                  null,
                  '已驗證並單向拉取全部 DMZ 暫存掛號至診所內網。'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:bg-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              驗證並全部拉取至內網
            </button>
          </div>

          {dashboard.dmzBufferTickets.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <ShieldCheck className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">DMZ 隔離緩衝區目前為空</p>
              <p className="text-xs text-slate-500">
                所有線上掛號封包皆已完成簽章核對並單向匯入診所內網。
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-3 px-4 font-semibold">預約代碼</th>
                    <th className="py-3 px-4 font-semibold">診間 / 號次</th>
                    <th className="py-3 px-4 font-semibold">就診人</th>
                    <th className="py-3 px-4 font-semibold">證件後 4 碼</th>
                    <th className="py-3 px-4 font-semibold">SHA-256 封包簽章</th>
                    <th className="py-3 px-4 font-semibold text-right">受理時間</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dashboard.dmzBufferTickets.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        {t.bookingCode}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                        {t.roomCode} · #{String(t.queueNumber).padStart(2, '0')}
                      </td>
                      <td className="py-3 px-4 text-slate-800">
                        {t.patientName}（{TICKET_STATUS_META[t.status].label}）
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">{t.nationalIdLast4}</td>
                      <td className="py-3 px-4 font-mono text-teal-700">
                        {t.payloadHash.slice(0, 16)}…
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-500 text-right">
                        {formatClockTime(t.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Notification Log */}
      {activeTab === 'notifications' && dashboard && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center gap-2">
            <Bell className="w-4 h-4 text-teal-700" />
            <h3 className="text-sm font-bold text-slate-900">系統自動通知派發紀錄</h3>
          </div>
          <div className="divide-y divide-slate-100">
            {dashboard.notifications.map((n) => (
              <div key={n.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-800">{n.bookingCode}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-teal-700 font-medium">{CHANNEL_LABELS[n.channel]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{n.maskedRecipient}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{n.subject}</p>
                  <p className="text-xs text-slate-600 leading-relaxed">{n.body}</p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                  {formatClockTime(n.sentAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 4: Real Security Audit Log */}
      {activeTab === 'audit' && dashboard && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-teal-700" />
            <h3 className="text-sm font-bold text-slate-900">DMZ 邊界與內網安全稽核日誌</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-3 px-4 font-semibold">時間</th>
                  <th className="py-3 px-4 font-semibold">安全分區</th>
                  <th className="py-3 px-4 font-semibold">層級</th>
                  <th className="py-3 px-4 font-semibold">事件動作</th>
                  <th className="py-3 px-4 font-semibold">詳細說明</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dashboard.auditEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatClockTime(ev.timestamp)}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {ev.zone}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-semibold">
                      <span
                        className={
                          ev.severity === 'blocked'
                            ? 'text-red-700'
                            : ev.severity === 'warning'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }
                      >
                        {ev.severity === 'blocked'
                          ? '已阻擋'
                          : ev.severity === 'warning'
                            ? '警示'
                            : '正常'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {ev.action}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{ev.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
