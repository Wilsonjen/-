import { useMemo, useState } from 'react';
import { ArrowRight, Clock, RefreshCw, ShieldCheck } from 'lucide-react';
import type { DepartmentInfo, DoctorInfo, PublicRoomProgress } from '../types/clinic';
import { ROOM_STATUS_META, formatClockTime } from '../lib/clinicAssets';
import { DoctorAvatar } from './DoctorAvatar';

interface LiveQueueBoardProps {
  departments: DepartmentInfo[];
  doctors: DoctorInfo[];
  rooms: PublicRoomProgress[];
  lastUpdatedAt: string | null;
  onRefresh: () => void;
  onQuickBook: (departmentId: string, doctorId: string) => void;
}

export function LiveQueueBoard({
  departments,
  doctors,
  rooms,
  lastUpdatedAt,
  onRefresh,
  onQuickBook,
}: LiveQueueBoardProps) {
  const [selectedDept, setSelectedDept] = useState<string>('all');
  const [refreshing, setRefreshing] = useState(false);

  const doctorMap = useMemo(() => new Map(doctors.map((d) => [d.id, d])), [doctors]);

  const filteredRooms = useMemo(() => {
    if (selectedDept === 'all') return rooms;
    return rooms.filter((r) => r.departmentId === selectedDept);
  }, [rooms, selectedDept]);

  const totalWaiting = useMemo(
    () => rooms.reduce((sum, r) => sum + r.waitingCount, 0),
    [rooms]
  );

  const openRoomCount = useMemo(
    () => rooms.filter((r) => r.roomStatus === 'open').length,
    [rooms]
  );

  const handleManualRefresh = () => {
    setRefreshing(true);
    onRefresh();
    window.setTimeout(() => setRefreshing(false), 350);
  };

  return (
    <section className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-2">
          <p className="text-xs font-medium text-teal-700">即時門診進度看板</p>
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900">
            各診間即時看診號碼進度
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl">
            號碼與診所內網叫號系統即時單向同步，僅公開去識別化診間進度，不含任何病患姓名或個資。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-sm">
          <div className="flex items-center gap-4 text-slate-600">
            <span>
              開診中 <strong className="font-mono tabular-nums text-slate-900">{openRoomCount}</strong> / {rooms.length} 診
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              全院候診 <strong className="font-mono tabular-nums text-slate-900">{totalWaiting}</strong> 位
            </span>
            {lastUpdatedAt && (
              <>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  同步 {formatClockTime(lastUpdatedAt)}
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleManualRefresh}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            立即更新
          </button>
        </div>
      </div>

      {/* Department Filter Controls */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedDept('all')}
          className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            selectedDept === 'all'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          全部科別 ({rooms.length})
        </button>
        {departments.map((dept) => (
          <button
            key={dept.id}
            type="button"
            onClick={() => setSelectedDept(dept.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedDept === dept.id
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            {dept.name}
          </button>
        ))}
      </div>

      {/* Room Progress Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filteredRooms.map((room) => {
          const doc = doctorMap.get(room.doctorId);
          const statusMeta = ROOM_STATUS_META[room.roomStatus];
          const capacityPercent = Math.min(
            100,
            Math.round((room.lastRegisteredNumber / room.maxCapacity) * 100)
          );
          const isFull = room.lastRegisteredNumber >= room.maxCapacity;
          const canBook = room.roomStatus !== 'closed' && !isFull;

          return (
            <article
              key={room.roomCode}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5 transition-colors hover:border-slate-300"
            >
              {/* Top Row: Doctor & Metadata */}
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <DoctorAvatar
                    doctorId={room.doctorId}
                    name={room.doctorName}
                    monogram={doc?.monogram || room.doctorName[0]}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-700">{room.roomCode}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{room.departmentName}</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5 truncate">
                      {room.doctorName} 醫師
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {room.sessionLabel} {room.sessionHours}
                    </p>
                  </div>
                </div>

                <span className={`text-xs font-semibold whitespace-nowrap shrink-0 ${statusMeta.textClass}`}>
                  {statusMeta.label}
                </span>
              </div>

              {/* Center Metric: Large Tabular Queue Number */}
              <div className="grid grid-cols-3 gap-3 border-y border-slate-100 py-4">
                <div>
                  <p className="text-xs text-slate-500">目前看診</p>
                  <p className="text-3xl font-bold font-mono tabular-nums text-teal-700 mt-1 leading-none">
                    {String(room.currentNumber).padStart(2, '0')}
                    <span className="text-xs font-sans font-medium text-slate-500 ml-1">號</span>
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">候診人數</p>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1.5 leading-none">
                    {room.waitingCount}
                    <span className="text-xs font-sans font-normal text-slate-500 ml-1">位</span>
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">預估等候</p>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1.5 leading-none">
                    {room.estimatedWaitMinutes}
                    <span className="text-xs font-sans font-normal text-slate-500 ml-1">分</span>
                  </p>
                </div>
              </div>

              {/* Bottom Row: Capacity + Action */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    平均 {room.avgMinutesPerPatient} 分／人
                  </span>
                  <span className="font-mono tabular-nums">
                    已掛號 {room.lastRegisteredNumber} / {room.maxCapacity}
                  </span>
                </div>

                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      capacityPercent >= 90 ? 'bg-red-500' : 'bg-teal-600'
                    }`}
                    style={{ width: `${capacityPercent}%` }}
                  />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    下一可掛號：第 {room.nextAvailableNumber} 號
                  </span>
                  <button
                    type="button"
                    disabled={!canBook}
                    onClick={() => onQuickBook(room.departmentId, room.doctorId)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      canBook
                        ? 'bg-teal-700 text-white hover:bg-teal-800 cursor-pointer'
                        : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    {isFull ? '本診額滿' : room.roomStatus === 'closed' ? '已結束掛號' : '預約此診'}
                    {canBook && <ArrowRight className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Zero-PII Mirror Notice */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 bg-slate-100/70 border border-slate-200 rounded-xl text-xs text-slate-600">
        <div className="flex items-start sm:items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5 sm:mt-0" />
          <span>
            看診進度資料透過外網 DMZ 單向鏡像通道傳輸，與診所內網病歷資料庫實體邏輯隔離，保護就診隱私。
          </span>
        </div>
        <span className="font-mono text-slate-500 whitespace-nowrap shrink-0">
          外網個資暴露欄位：0
        </span>
      </div>
    </section>
  );
}
