import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Bell, CalendarCheck2, Clock, ShieldCheck } from 'lucide-react';
import type {
  DepartmentInfo,
  DoctorInfo,
  IsolationSummary,
  PublicRoomProgress,
  PublicTicketReceipt,
} from './types/clinic';
import { CLINIC_HERO_IMAGE } from './lib/clinicAssets';
import { LiveQueueBoard } from './components/LiveQueueBoard';
import { BookingWizard } from './components/BookingWizard';
import { TicketLookupView } from './components/TicketLookupView';
import type { RecentBookingHint } from './components/TicketLookupView';
import { IsolationArchitectureView } from './components/IsolationArchitectureView';
import { IntranetConsole } from './components/IntranetConsole';

type ActiveView = 'register' | 'queue' | 'lookup' | 'security' | 'intranet';

const RECENT_HINTS_STORAGE_KEY = 'kj_recent_booking_hints_v1';

function loadRecentHints(): RecentBookingHint[] {
  try {
    const raw = window.localStorage.getItem(RECENT_HINTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 5);
  } catch {
    return [];
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('register');
  const [departments, setDepartments] = useState<DepartmentInfo[]>([]);
  const [doctors, setDoctors] = useState<DoctorInfo[]>([]);
  const [rooms, setRooms] = useState<PublicRoomProgress[]>([]);
  const [isolationSummary, setIsolationSummary] = useState<IsolationSummary | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [preselectedDeptId, setPreselectedDeptId] = useState<string | null>(null);
  const [preselectedDoctorId, setPreselectedDoctorId] = useState<string | null>(null);
  const [lookupCodePrefill, setLookupCodePrefill] = useState<string>('');
  const [recentHints, setRecentHints] = useState<RecentBookingHint[]>(() => loadRecentHints());
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const fetchCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/dmz/catalog');
      if (!res.ok) throw new Error('Catalog fetch failed');
      const data = await res.json();
      setDepartments(data.departments || []);
      setDoctors(data.doctors || []);
      setRooms(data.rooms || []);
      setIsolationSummary(data.isolationSummary || null);
      setLastUpdatedAt(new Date().toISOString());
      setLoadError(null);
    } catch {
      setLoadError('無法載入門診科別與即時進度資料，請重新整理頁面。');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshQueueOnly = useCallback(async () => {
    try {
      const res = await fetch('/api/dmz/queue');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.rooms)) {
        setRooms(data.rooms);
      }
      if (data.isolationSummary) {
        setIsolationSummary(data.isolationSummary);
      }
      setLastUpdatedAt(data.serverTime || new Date().toISOString());
    } catch {
      // Keep last known queue snapshot
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  // Real-time Server-Sent Events stream from Public DMZ Mirror (strictly zero-PII numeric queue updates)
  useEffect(() => {
    const source = new EventSource('/api/dmz/queue/stream');
    source.addEventListener('queue', (event) => {
      try {
        const parsed = JSON.parse((event as MessageEvent).data);
        if (Array.isArray(parsed.rooms)) {
          setRooms(parsed.rooms);
        }
        if (parsed.isolationSummary) {
          setIsolationSummary(parsed.isolationSummary);
        }
        setLastUpdatedAt(parsed.serverTime || new Date().toISOString());
      } catch {
        // Ignore malformed SSE frames
      }
    });

    return () => {
      source.close();
    };
  }, []);

  const handleQuickBook = (departmentId: string, doctorId: string) => {
    setPreselectedDeptId(departmentId);
    setPreselectedDoctorId(doctorId);
    setActiveView('register');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBookingCreated = (receipt: PublicTicketReceipt) => {
    // Store ONLY non-sensitive booking reference hints locally (zero phone/ID/name PII)
    const nextHint: RecentBookingHint = {
      bookingCode: receipt.bookingCode,
      departmentName: receipt.departmentName,
      doctorName: receipt.doctorName,
      roomCode: receipt.roomCode,
      queueNumber: receipt.queueNumber,
    };
    setRecentHints((prev) => {
      const updated = [nextHint, ...prev.filter((h) => h.bookingCode !== nextHint.bookingCode)].slice(0, 5);
      try {
        window.localStorage.setItem(RECENT_HINTS_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage errors
      }
      return updated;
    });
    refreshQueueOnly();
  };

  const handleGoToLookup = (code: string) => {
    setLookupCodePrefill(code);
    setActiveView('lookup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navItems: Array<{ id: ActiveView; label: string }> = [
    { id: 'register', label: '線上掛號' },
    { id: 'queue', label: '看診進度' },
    { id: 'lookup', label: '預約查詢' },
    { id: 'security', label: '隔離架構' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveView('register')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            神農皮膚科診所
          </button>

          {/* Zone 2: 4 Clean Single-Line Nav Links */}
          <nav
            aria-label="主導覽列"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'text-teal-700 border-teal-700 font-semibold'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setActiveView('intranet')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'intranet'
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              診所內網控制台
            </button>
          </div>
        </div>

        {/* Mobile Nav Row */}
        <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-2 overflow-x-auto">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'bg-teal-50 text-teal-800 font-semibold' : 'text-slate-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-10 space-y-12">
        {/* Hero Banner on Patient Registration Landing View */}
        {activeView === 'register' && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-8">
              <div className="space-y-4">
                <p className="text-xs font-semibold text-teal-700">
                  神農皮膚科診所智慧門診服務 · DMZ 外網安全隔離架構
                </p>
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight">
                  線上預約看診，即時掌握每間診室叫號進度
                </h1>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                  自由選擇門診科別與主治醫師，完成預約立即自動發送 LINE、簡訊或 Email 通知，並於看診前 3 號再次提醒。全站採外網 DMZ 與診所內網單向隔離，嚴格守護病歷資料安全。
                </p>
              </div>

              <div className="space-y-6">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById('booking-section');
                      el?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    立即線上掛號
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('queue')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    查看即時看診號碼
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-slate-100 text-xs text-slate-600">
                  <div className="flex items-start gap-2">
                    <CalendarCheck2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-900">6 大門診專科</p>
                      <p className="text-slate-500 mt-0.5">早午晚三診線上配號</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Bell className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-900">自動雙重通知</p>
                      <p className="text-slate-500 mt-0.5">預約成功與前 3 號提醒</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-900">內外網實體邏輯隔離</p>
                      <p className="text-slate-500 mt-0.5">外網零病歷資料接觸</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl overflow-hidden border border-slate-200 bg-slate-200 min-h-[260px] relative">
              {!heroImgFailed ? (
                <img
                  src={CLINIC_HERO_IMAGE}
                  alt="神農皮膚科診所明亮現代化的接待大廳與植栽候診空間"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full lg:h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-slate-100 to-teal-50 flex flex-col items-center justify-center p-8 text-center">
                  <Clock className="w-10 h-10 text-teal-700 mb-3" />
                  <p className="text-base font-bold text-slate-900">神農皮膚科診所・現代化安心門診空間</p>
                  <p className="text-xs text-slate-600 mt-1">早診 08:30 · 午診 14:00 · 晚診 18:30</p>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/75 via-slate-950/35 to-transparent p-5 text-white">
                <p className="text-xs font-medium text-slate-200">門診時間</p>
                <p className="text-sm font-semibold mt-0.5 font-mono tabular-nums">
                  週一至週六 08:30 – 21:00
                </p>
              </div>
            </div>
          </section>
        )}

        {loadError && (
          <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
            {loadError}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-56 rounded-xl bg-white border border-slate-200 p-6 animate-pulse space-y-4"
              >
                <div className="h-5 bg-slate-200 rounded w-1/3" />
                <div className="h-10 bg-slate-100 rounded w-1/2" />
                <div className="h-4 bg-slate-100 rounded w-3/4" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {activeView === 'register' && (
              <div className="space-y-14">
                <div id="booking-section">
                  <BookingWizard
                    departments={departments}
                    doctors={doctors}
                    rooms={rooms}
                    preselectedDepartmentId={preselectedDeptId}
                    preselectedDoctorId={preselectedDoctorId}
                    onBookingCreated={handleBookingCreated}
                    onGoToLookup={handleGoToLookup}
                  />
                </div>

                {/* Below-the-fold Live Queue Snapshot */}
                <LiveQueueBoard
                  departments={departments}
                  doctors={doctors}
                  rooms={rooms}
                  lastUpdatedAt={lastUpdatedAt}
                  onRefresh={refreshQueueOnly}
                  onQuickBook={handleQuickBook}
                />
              </div>
            )}

            {activeView === 'queue' && (
              <LiveQueueBoard
                departments={departments}
                doctors={doctors}
                rooms={rooms}
                lastUpdatedAt={lastUpdatedAt}
                onRefresh={refreshQueueOnly}
                onQuickBook={handleQuickBook}
              />
            )}

            {activeView === 'lookup' && (
              <TicketLookupView
                initialBookingCode={lookupCodePrefill}
                recentHints={recentHints}
                rooms={rooms}
              />
            )}

            {activeView === 'security' && (
              <IsolationArchitectureView
                summary={isolationSummary}
                onOpenIntranet={() => setActiveView('intranet')}
              />
            )}

            {activeView === 'intranet' && (
              <IntranetConsole onQueueChanged={refreshQueueOnly} />
            )}
          </>
        )}
      </main>

      {/* Clean Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs text-slate-500">
          <div className="space-y-1">
            <p className="font-semibold text-slate-800">神農皮膚科診所 Shennong Dermatology Clinic</p>
            <p>台北市大安區信義路四段 188 號 1–3 樓 · 諮詢專線 (02) 2700-8816 · 請攜帶健保卡於到號前 10 分鐘報到</p>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveView('security')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              內外網隔離與隱私保護說明
            </button>
            <button
              type="button"
              onClick={() => setActiveView('lookup')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              預約進度與取消查詢
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
