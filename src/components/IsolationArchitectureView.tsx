import {
  ArrowLeftRight,
  ArrowRight,
  Database,
  Globe,
  Lock,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import type { IsolationSummary } from '../types/clinic';
import { formatClockTime } from '../lib/clinicAssets';

interface IsolationArchitectureViewProps {
  summary: IsolationSummary | null;
  onOpenIntranet: () => void;
}

export function IsolationArchitectureView({
  summary,
  onOpenIntranet,
}: IsolationArchitectureViewProps) {
  return (
    <section className="space-y-10">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-2">
          <p className="text-xs font-medium text-teal-700">醫療資安隔離設計</p>
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900">
            外網 DMZ 與診所內網單向隔離架構
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl">
            防止駭客透過公開掛號網站橫向滲透至診所內部病歷系統（HIS / EMR）。公開掛號層與內網工作站以邊界閘道嚴格分離，所有資料流皆經最小權限過濾。
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenIntranet}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          進入診所內網控制台
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Real-time Structural Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">外網暴露病患個資欄位</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
            {summary?.publicPiiFieldsExposed ?? 0}
            <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">欄</span>
          </p>
          <p className="text-xs text-slate-500 mt-1">公開看板僅輸出匿名診間號次</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">DMZ 緩衝區待拉取</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {summary?.dmzBufferedCount ?? 0}
            <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">筆</span>
          </p>
          <p className="text-xs text-slate-500 mt-1">等待內網主動檢核與單向匯入</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">已驗證同步至內網</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-teal-700 mt-1.5">
            {summary?.intranetSyncedCount ?? 0}
            <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">筆</span>
          </p>
          <p className="text-xs text-slate-500 mt-1">
            最近同步 {summary?.lastRelaySyncAt ? formatClockTime(summary.lastRelaySyncAt) : '尚未執行'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">邊界防護攔截次數</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {summary?.blockedRequestCount ?? 0}
            <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">次</span>
          </p>
          <p className="text-xs text-slate-500 mt-1">惡意字串過濾與異常頻率阻擋</p>
        </div>
      </div>

      {/* Three-Zone Network Isolation Diagram */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 md:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <h3 className="text-base font-bold text-slate-900">雙層網路隔離與資料流拓樸</h3>
          <span className="text-xs text-slate-500">
            外網無法發起對內網之連線・所有入站封包皆於 DMZ 終止
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-11 gap-4 items-stretch">
          {/* Zone 1: Public DMZ */}
          <div className="lg:col-span-3 p-5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Globe className="w-4 h-4 text-teal-700" />
                Zone A：公開外網 DMZ 區
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                面向病患瀏覽器，負責受理線上掛號、顯示去識別化看診進度與自動寄發確認通知。
              </p>
            </div>
            <ul className="space-y-2 text-xs text-slate-700 border-t border-slate-200 pt-3">
              <li>• 嚴格白名單欄位與字元淨化</li>
              <li>• IP 滑動視窗頻率限制防 DDoS</li>
              <li>• 查詢強制「代碼＋後4碼」雙驗證</li>
              <li>• 僅存暫時性掛號緩衝封包</li>
            </ul>
          </div>

          {/* Boundary Firewall / Unidirectional Relay */}
          <div className="lg:col-span-5 p-5 rounded-xl border border-teal-200 bg-teal-50/30 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-teal-900">
                <Shield className="w-4 h-4 text-teal-700" />
                安全隔離邊界：單向拉取中繼閘道
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                診所內網防火牆關閉所有來自外網的入站埠（Inbound Deny All），僅允許內網代理定時或人工主動發起兩條受控資料流：
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3.5 bg-white border border-teal-200/80 rounded-lg space-y-1">
                <div className="flex items-center justify-between font-semibold text-slate-900">
                  <span>1. 內網主動單向拉取掛號（Pull-Only）</span>
                  <span className="font-mono text-teal-700">DMZ → 內網</span>
                </div>
                <p className="text-slate-600">
                  由內網工作站向 DMZ 緩衝區拉取新掛號，逐筆核對 SHA-256 簽章並剝離所有外網標頭後才匯入診間佇列。
                </p>
              </div>

              <div className="p-3.5 bg-white border border-teal-200/80 rounded-lg space-y-1">
                <div className="flex items-center justify-between font-semibold text-slate-900">
                  <span>2. 匿名進度單向鏡像發布（Push-Only）</span>
                  <span className="font-mono text-teal-700">內網 → DMZ</span>
                </div>
                <p className="text-slate-600">
                  診間叫號後僅向外網推送「診間編號、目前看診號碼、候診人數」純數值快照，杜絕病歷與個資外洩。
                </p>
              </div>
            </div>
          </div>

          {/* Zone 2: Clinic Intranet */}
          <div className="lg:col-span-3 p-5 rounded-xl border border-slate-200 bg-slate-900 text-slate-100 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Database className="w-4 h-4 text-teal-400" />
                Zone B：診所內網管控區
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                存放完整病歷主機（HIS）、醫師看診叫號工作站與櫃檯管理介面，不直接暴露於公網。
              </p>
            </div>
            <ul className="space-y-2 text-xs text-slate-300 border-t border-slate-700 pt-3">
              <li>• scrypt 加鹽雜湊密碼驗證</li>
              <li>• 記憶體持有 Bearer 短期權杖</li>
              <li>• 叫號自動觸發前 3 號到診提醒</li>
              <li>• 完整防禦與同步稽核日誌留存</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Four Engineering Safeguards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Lock className="w-4 h-4 text-teal-700" />
            防禦橫向移動與內網滲透
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            即使外網掛號入口遭遇高頻掃描或惡意封包攻擊，因 DMZ 層不具備任何診所內網資料庫連線金鑰與直連路由，攻擊者無法藉此接觸病歷主機或健保讀卡系統。
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ArrowLeftRight className="w-4 h-4 text-teal-700" />
            最小化資料暴露與雙因子驗證
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            線上預約僅收集必要聯絡資訊與證件後 4 碼，完整身分與健保卡核對留待現場櫃檯完成；外網查詢須同時通過預約代碼與後 4 碼時序安全比對，並以遮罩方式顯示姓名與手機。
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-teal-700" />
            預約成功與即時到號自動通知
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            通知派發引擎獨立運作，完成掛號立即依病患設定之 LINE、SMS 或 Email 發送預約憑證；當診間叫號推進至距離該號 3 位時自動觸發到診提醒，降低現場群聚與過號率。
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Database className="w-4 h-4 text-teal-700" />
            封包雜湊驗簽與安全稽核
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            每筆外網掛號於寫入 DMZ 緩衝區時均計算 SHA-256 摘要，內網單向拉取時再次重算核對以確保傳輸未遭竄改，並將所有阻擋事件、認證失敗與同步紀錄完整寫入內網稽核日誌。
          </p>
        </div>
      </div>
    </section>
  );
}
