import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Mail,
  MessageSquare,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type {
  ClinicSession,
  DepartmentInfo,
  DoctorInfo,
  NotificationChannel,
  PublicRoomProgress,
  PublicTicketReceipt,
  VisitType,
} from '../types/clinic';
import {
  CHANNEL_LABELS,
  ROOM_STATUS_META,
  SESSION_LABELS,
  formatClockTime,
  getUpcomingDates,
} from '../lib/clinicAssets';
import { DoctorAvatar } from './DoctorAvatar';

interface BookingWizardProps {
  departments: DepartmentInfo[];
  doctors: DoctorInfo[];
  rooms: PublicRoomProgress[];
  preselectedDepartmentId?: string | null;
  preselectedDoctorId?: string | null;
  onBookingCreated: (receipt: PublicTicketReceipt) => void;
  onGoToLookup: (bookingCode: string) => void;
}

export function BookingWizard({
  departments,
  doctors,
  rooms,
  preselectedDepartmentId,
  preselectedDoctorId,
  onBookingCreated,
  onGoToLookup,
}: BookingWizardProps) {
  const dates = useMemo(() => getUpcomingDates(7), []);

  const [selectedDeptId, setSelectedDeptId] = useState<string>(
    preselectedDepartmentId || departments[0]?.id || 'dept-im'
  );
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>(
    preselectedDoctorId || doctors[0]?.id || 'doc-chang'
  );
  const [visitDate, setVisitDate] = useState<string>(dates[0]?.iso || '');
  const [session, setSession] = useState<ClinicSession>('morning');

  // Patient fields
  const [patientName, setPatientName] = useState('');
  const [phone, setPhone] = useState('');
  const [nationalIdLast4, setNationalIdLast4] = useState('');
  const [visitType, setVisitType] = useState<VisitType>('return_visit');
  const [notifyChannel, setNotifyChannel] = useState<NotificationChannel>('line');
  const [notifyEmail, setNotifyEmail] = useState('');
  const [symptomsNote, setSymptomsNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PublicTicketReceipt | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Sync when preselected from Live Queue Board
  useEffect(() => {
    if (preselectedDepartmentId) {
      setSelectedDeptId(preselectedDepartmentId);
    }
    if (preselectedDoctorId) {
      setSelectedDoctorId(preselectedDoctorId);
      const doc = doctors.find((d) => d.id === preselectedDoctorId);
      if (doc && doc.sessions.length > 0) {
        setSession(doc.sessions[0]);
      }
      setReceipt(null);
      setErrorMsg(null);
    }
  }, [preselectedDepartmentId, preselectedDoctorId, doctors]);

  const doctorsInDept = useMemo(
    () => doctors.filter((d) => d.departmentId === selectedDeptId),
    [doctors, selectedDeptId]
  );

  // Ensure valid doctor when department changes
  useEffect(() => {
    if (!doctorsInDept.some((d) => d.id === selectedDoctorId) && doctorsInDept[0]) {
      setSelectedDoctorId(doctorsInDept[0].id);
      if (!doctorsInDept[0].sessions.includes(session)) {
        setSession(doctorsInDept[0].sessions[0]);
      }
    }
  }, [doctorsInDept, selectedDoctorId, session]);

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.id === selectedDoctorId) || doctorsInDept[0],
    [doctors, doctorsInDept, selectedDoctorId]
  );

  const selectedDept = useMemo(
    () => departments.find((d) => d.id === selectedDeptId),
    [departments, selectedDeptId]
  );

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.doctorId === selectedDoctor?.id),
    [rooms, selectedDoctor]
  );

  useEffect(() => {
    if (selectedDoctor && !selectedDoctor.sessions.includes(session)) {
      setSession(selectedDoctor.sessions[0]);
    }
  }, [selectedDoctor, session]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDoctor || !selectedDept) return;

    setErrorMsg(null);

    const cleanedPhone = phone.replace(/[\s-]/g, '');
    if (patientName.trim().length < 2) {
      setErrorMsg('請輸入完整的就診人姓名（至少 2 個字元）。');
      return;
    }
    if (!/^09\d{8}$/.test(cleanedPhone)) {
      setErrorMsg('請輸入正確的 10 碼台灣手機號碼（例：0912345678）。');
      return;
    }
    if (!/^[A-Za-z0-9]{4}$/.test(nationalIdLast4.trim())) {
      setErrorMsg('請輸入身分證或居留證後 4 碼供報到核對使用。');
      return;
    }
    if (notifyChannel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(notifyEmail.trim())) {
      setErrorMsg('請輸入有效的電子郵件信箱以接收預約通知。');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/dmz/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          departmentId: selectedDept.id,
          doctorId: selectedDoctor.id,
          visitDate,
          session,
          patientName: patientName.trim(),
          phone: cleanedPhone,
          nationalIdLast4: nationalIdLast4.trim().toUpperCase(),
          visitType,
          notifyChannel,
          notifyEmail: notifyChannel === 'email' ? notifyEmail.trim() : '',
          symptomsNote: symptomsNote.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMsg(data.error || '線上掛號失敗，請確認欄位資料後重試。');
        return;
      }

      setReceipt(data.receipt);
      onBookingCreated(data.receipt);
      setPatientName('');
      setPhone('');
      setNationalIdLast4('');
      setNotifyEmail('');
      setSymptomsNote('');
    } catch {
      setErrorMsg('無法連線至掛號閘道伺服器，請檢查網路後重試。');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  if (receipt) {
    const latestNotice = receipt.notifications[0];
    return (
      <section className="max-w-4xl mx-auto space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 md:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
            <div className="flex items-start gap-3.5">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-medium text-emerald-700">線上預約已完成</p>
                <h2 className="text-2xl font-bold text-slate-900 mt-0.5">
                  預約成功・系統已自動發送通知
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  您的掛號資料已通過 DMZ 外網邊界加密檢核並排入診間候診序列。
                </p>
              </div>
            </div>

            <div className="text-left sm:text-right">
              <p className="text-xs text-slate-500">您的看診號碼</p>
              <p className="text-4xl font-bold font-mono tabular-nums text-teal-700 mt-0.5">
                {String(receipt.queueNumber).padStart(2, '0')}
                <span className="text-sm font-sans font-medium text-slate-500 ml-1">號</span>
              </p>
            </div>
          </div>

          {/* Structured Ticket Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/80">
              <p className="text-xs text-slate-500">預約查詢代碼</p>
              <div className="flex items-center justify-between gap-2 mt-1.5">
                <span className="font-mono font-bold text-slate-900 tracking-wide">
                  {receipt.bookingCode}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyCode(receipt.bookingCode)}
                  className="text-xs text-teal-700 hover:text-teal-900 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCode ? '已複製' : '複製'}
                </button>
              </div>
            </div>

            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/80">
              <p className="text-xs text-slate-500">看診科別與診間</p>
              <p className="font-semibold text-slate-900 mt-1.5">
                {receipt.departmentName}・{receipt.roomCode}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{receipt.doctorName} 醫師</p>
            </div>

            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/80">
              <p className="text-xs text-slate-500">預約日期與時段</p>
              <p className="font-semibold font-mono tabular-nums text-slate-900 mt-1.5">
                {receipt.visitDate}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {receipt.sessionLabel}・{receipt.visitType === 'first_visit' ? '初診' : '複診'}
              </p>
            </div>

            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/80">
              <p className="text-xs text-slate-500">即時候診估算</p>
              <p className="font-semibold font-mono tabular-nums text-slate-900 mt-1.5">
                目前 {receipt.currentRoomNumber} 號（前方 {receipt.aheadCount} 位）
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                預估等候約 {receipt.estimatedWaitMinutes} 分鐘
              </p>
            </div>
          </div>

          {/* Automatic Notification Receipt */}
          {latestNotice && (
            <div className="border border-teal-200 bg-teal-50/40 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-teal-900">
                  <Bell className="w-4 h-4 text-teal-700" />
                  已自動發送預約成功通知
                </div>
                <div className="text-xs text-slate-600 flex items-center gap-2">
                  <span>{CHANNEL_LABELS[latestNotice.channel]}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{latestNotice.maskedRecipient}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatClockTime(latestNotice.sentAt)}</span>
                </div>
              </div>
              <p className="text-sm font-medium text-slate-900">{latestNotice.subject}</p>
              <p className="text-sm text-slate-700 leading-relaxed">{latestNotice.body}</p>
              <p className="text-xs text-teal-800 pt-1">
                當診間叫號距離您的號碼剩餘 3 位時，系統將再次透過相同管道自動發送「即將到號提醒」。
              </p>
            </div>
          )}

          {/* DMZ Isolation Integrity Footer */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
              <span>
                資料狀態：
                {receipt.syncStatus === 'synced_to_intranet'
                  ? '已通過雜湊檢核並單向同步至診所內網'
                  : '已暫存於外網 DMZ 隔離緩衝區，等待診所內網單向拉取'}
                （簽章 <code className="font-mono text-slate-700">{receipt.payloadHashPrefix}</code>）
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onGoToLookup(receipt.bookingCode)}
                className="px-4 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                前往查詢即時進度
              </button>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                預約下一位家屬
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-8">
      <div className="border-b border-slate-200 pb-6">
        <p className="text-xs font-medium text-teal-700">線上智慧預約掛號</p>
        <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 mt-1">
          選擇看診科別、醫師與預約時段
        </h2>
        <p className="text-sm text-slate-600 mt-1.5">
          填寫資料經外網 DMZ 安全閘道過濾淨化後自動配號，完成即透過 LINE、簡訊或 Email 發送確認通知。
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 7 Cols: Department, Doctor & Schedule Selector */}
        <div className="lg:col-span-7 space-y-8">
          {/* Step 1: Select Department */}
          <div className="space-y-3.5">
            <h3 className="text-base font-bold text-slate-900">
              01. 選擇門診科別
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {departments.map((dept) => {
                const active = dept.id === selectedDeptId;
                return (
                  <button
                    key={dept.id}
                    type="button"
                    onClick={() => setSelectedDeptId(dept.id)}
                    className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-teal-50/50 border-teal-700 ring-1 ring-teal-700/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{dept.name}</span>
                      <span className="text-xs text-slate-500">{dept.floor}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1.5 line-clamp-2 leading-relaxed">
                      {dept.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Select Doctor */}
          <div className="space-y-3.5">
            <h3 className="text-base font-bold text-slate-900">
              02. 選擇主治醫師與診間
            </h3>
            <div className="space-y-3">
              {doctorsInDept.map((doc) => {
                const active = doc.id === selectedDoctor?.id;
                const room = rooms.find((r) => r.doctorId === doc.id);
                const statusMeta = room ? ROOM_STATUS_META[room.roomStatus] : null;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedDoctorId(doc.id)}
                    className={`w-full text-left p-5 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-teal-50/50 border-teal-700 ring-1 ring-teal-700/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-4">
                        <DoctorAvatar
                          doctorId={doc.id}
                          name={doc.name}
                          monogram={doc.monogram}
                          size="lg"
                        />
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-semibold text-slate-700">
                              {doc.roomCode}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{doc.title}</span>
                            {statusMeta && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className={`font-semibold ${statusMeta.textClass}`}>
                                  {statusMeta.label}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-lg font-bold text-slate-900">{doc.name} 醫師</p>
                          <p className="text-xs text-slate-600">{doc.experience}</p>
                          <p className="text-xs text-slate-500">
                            專長：{doc.specialties.join(' · ')}
                          </p>
                        </div>
                      </div>

                      {room && (
                        <div className="sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100 shrink-0">
                          <p className="text-xs text-slate-500">目前進度 / 預估等候</p>
                          <p className="text-xl font-bold font-mono tabular-nums text-teal-700 mt-0.5">
                            {room.currentNumber} 號
                            <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">
                              約 {room.estimatedWaitMinutes} 分
                            </span>
                          </p>
                          <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                            下一可預約：第 {room.nextAvailableNumber} 號
                          </p>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Select Date & Session */}
          <div className="space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              03. 選擇看診日期與診別
            </h3>

            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
              {dates.map((d) => {
                const active = d.iso === visitDate;
                return (
                  <button
                    key={d.iso}
                    type="button"
                    onClick={() => setVisitDate(d.iso)}
                    className={`py-2.5 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className={`block text-[11px] ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                      {d.sublabel}
                    </span>
                    <span className="block text-sm font-mono font-semibold tabular-nums mt-0.5">
                      {d.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(['morning', 'afternoon', 'evening'] as ClinicSession[]).map((s) => {
                const supported = selectedDoctor?.sessions.includes(s) ?? false;
                const active = session === s;
                return (
                  <button
                    key={s}
                    type="button"
                    disabled={!supported}
                    onClick={() => setSession(s)}
                    className={`px-4 py-3 rounded-lg border text-sm font-medium text-left transition-colors ${
                      !supported
                        ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                        : active
                          ? 'bg-teal-700 border-teal-700 text-white cursor-pointer'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 cursor-pointer'
                    }`}
                  >
                    <span className="block font-semibold">
                      {s === 'morning' ? '早診' : s === 'afternoon' ? '午診' : '晚診'}
                    </span>
                    <span className={`block text-xs mt-0.5 font-mono ${active ? 'text-teal-100' : 'text-slate-500'}`}>
                      {supported
                        ? SESSION_LABELS[s].split(' ')[1].replace(/[()]/g, '')
                        : '該醫師休診'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right 5 Cols: Patient Intake Form & Auto-Notification Settings */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5 lg:sticky lg:top-24"
        >
          <div className="border-b border-slate-100 pb-4 space-y-1">
            <p className="text-xs font-medium text-teal-700">預約摘要與就診人資料</p>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-slate-900">
                {selectedDept?.name}・{selectedDoctor?.name} 醫師
              </h3>
              <span className="text-xs font-mono font-semibold text-slate-700">
                {selectedDoctor?.roomCode}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Calendar className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">{visitDate}</span>
              <span aria-hidden="true">·</span>
              <span>{SESSION_LABELS[session]}</span>
              {selectedRoom && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-teal-700 font-medium">
                    預計配號第 {selectedRoom.nextAvailableNumber} 號
                  </span>
                </>
              )}
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          {/* Visit Type */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">就診身分</label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setVisitType('return_visit')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  visitType === 'return_visit'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                複診（曾於本院看診）
              </button>
              <button
                type="button"
                onClick={() => setVisitType('first_visit')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  visitType === 'first_visit'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                初診（首次就診）
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="patientName" className="block text-xs font-semibold text-slate-700">
                就診人姓名
              </label>
              <input
                id="patientName"
                type="text"
                required
                maxLength={24}
                placeholder="例：林志明"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="nationalIdLast4" className="block text-xs font-semibold text-slate-700">
                身分證／居留證後 4 碼
              </label>
              <input
                id="nationalIdLast4"
                type="text"
                required
                maxLength={4}
                placeholder="例：4821"
                value={nationalIdLast4}
                onChange={(e) => setNationalIdLast4(e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4))}
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="patientPhone" className="block text-xs font-semibold text-slate-700">
              聯絡手機號碼（用於報到核對與通知）
            </label>
            <input
              id="patientPhone"
              type="tel"
              required
              maxLength={12}
              placeholder="0912345678"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[^\d-]/g, '').slice(0, 12))}
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          {/* Auto Notification Channel */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              預約成功與到號前提醒通知管道
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'line', label: 'LINE 推播', icon: MessageSquare },
                  { id: 'sms', label: '手機簡訊', icon: Smartphone },
                  { id: 'email', label: 'Email', icon: Mail },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = notifyChannel === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setNotifyChannel(item.id)}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-teal-50 border-teal-700 text-teal-800'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {notifyChannel === 'email' && (
            <div className="space-y-1.5">
              <label htmlFor="notifyEmail" className="block text-xs font-semibold text-slate-700">
                接收通知電子信箱
              </label>
              <input
                id="notifyEmail"
                type="email"
                required
                maxLength={80}
                placeholder="name@example.com"
                value={notifyEmail}
                onChange={(e) => setNotifyEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="symptomsNote" className="block text-xs font-semibold text-slate-700">
                主要症狀簡述（選填）
              </label>
              <span className="text-[11px] font-mono text-slate-400">
                {symptomsNote.length}/200
              </span>
            </div>
            <textarea
              id="symptomsNote"
              rows={2}
              maxLength={200}
              placeholder="例：近兩日喉嚨痛與輕微發燒、領取慢性病連續處方箋"
              value={symptomsNote}
              onChange={(e) => setSymptomsNote(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || selectedRoom?.roomStatus === 'closed'}
            className="w-full py-3 px-4 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            {submitting ? '正在加密傳送並配號...' : '確認預約掛號並自動發送通知'}
          </button>

          <p className="text-[11px] text-slate-500 leading-relaxed flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
            <span>
              本表單僅傳送至外網 DMZ 隔離緩衝區，不直接寫入診所內網病歷系統；完整身分證與病歷資料於現場插卡報到時核驗。
            </span>
          </p>
        </form>
      </div>
    </section>
  );
}
