import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import type {
  ClinicSession,
  DepartmentInfo,
  DoctorInfo,
  IntranetDashboardData,
  IntranetTicketView,
  IsolationSummary,
  NotificationChannel,
  NotificationRecord,
  PublicRoomProgress,
  PublicTicketReceipt,
  RoomStatus,
  SecurityAuditEvent,
  SyncStatus,
  TicketStatus,
  VisitType,
} from './src/types/clinic.ts';

interface StoredTicket {
  id: string;
  bookingCode: string;
  roomCode: string;
  departmentId: string;
  doctorId: string;
  visitDate: string;
  session: ClinicSession;
  queueNumber: number;
  patientName: string;
  phone: string;
  nationalIdLast4: string;
  visitType: VisitType;
  notifyChannel: NotificationChannel;
  notifyEmail: string;
  symptomsNote: string;
  status: TicketStatus;
  syncStatus: SyncStatus;
  payloadHash: string;
  createdAt: string;
  syncedAt: string | null;
}

interface RoomRuntimeState {
  roomCode: string;
  doctorId: string;
  departmentId: string;
  activeSession: ClinicSession;
  roomStatus: RoomStatus;
  currentNumber: number;
  lastRegisteredNumber: number;
  updatedAt: string;
}

interface AdminCredential {
  salt: string;
  hash: string;
  claimedAt: string;
}

interface PersistedClinicState {
  rooms: Record<string, RoomRuntimeState>;
  tickets: StoredTicket[];
  notifications: NotificationRecord[];
  auditEvents: SecurityAuditEvent[];
  blockedRequestCount: number;
  autoRelayPullEnabled: boolean;
  lastRelaySyncAt: string | null;
  adminCredential: AdminCredential | null;
}

interface StaffSession {
  token: string;
  expiresAt: number;
}

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.resolve(DATA_DIR, 'clinic-state.json');

const SESSION_META: Record<ClinicSession, { label: string; hours: string }> = {
  morning: { label: '早診', hours: '08:30 – 12:00' },
  afternoon: { label: '午診', hours: '14:00 – 17:30' },
  evening: { label: '晚診', hours: '18:30 – 21:00' },
};

const DEPARTMENTS: DepartmentInfo[] = [
  {
    id: 'dept-im',
    name: '一般內科',
    englishName: 'Internal Medicine',
    description: '高血壓、糖尿病、血脂異常、感冒發燒、腸胃不適與慢性病連續處方追蹤。',
    floor: '1F 東側診區',
  },
  {
    id: 'dept-fm',
    name: '家醫與兒科',
    englishName: 'Family & Pediatrics',
    description: '全家健康管理、成人與幼兒預防接種、過敏性鼻炎、氣喘及健康檢查諮詢。',
    floor: '1F 西側診區',
  },
  {
    id: 'dept-ortho',
    name: '骨科與復健',
    englishName: 'Orthopedics & Rehab',
    description: '運動傷害、肩頸腰背痠痛、退化性關節炎、超音波導引注射與物理復健評估。',
    floor: '2F 復健醫療區',
  },
  {
    id: 'dept-derm',
    name: '皮膚專科',
    englishName: 'Dermatology',
    description: '濕疹、蕁麻疹、異位性皮膚炎、青春痘調理、黴菌感染與皮膚腫瘤篩檢。',
    floor: '2F 專科診區',
  },
  {
    id: 'dept-ent',
    name: '耳鼻喉科',
    englishName: 'Otolaryngology (ENT)',
    description: '急慢性鼻竇炎、中耳炎、眩暈耳鳴、咽喉不適與睡眠呼吸中止評估。',
    floor: '2F 專科診區',
  },
  {
    id: 'dept-obgyn',
    name: '婦女醫學科',
    englishName: 'Women’s Health',
    description: '經期調理、更年期照護、子宮頸抹片檢查、骨盆超音波與孕前健康諮詢。',
    floor: '3F 婦幼安心診區',
  },
];

const DOCTORS: DoctorInfo[] = [
  {
    id: 'doc-chang',
    name: '張明正',
    title: '院長・內科專科醫師',
    departmentId: 'dept-im',
    roomCode: '101 診',
    specialties: ['三高慢性病管理', '心血管風險評估', '消化道症狀診療'],
    experience: '前台大醫院內科主治醫師・臨床 18 年',
    education: '國立臺灣大學醫學系',
    avgMinutesPerPatient: 7,
    maxCapacityPerSession: 45,
    sessions: ['morning', 'afternoon'],
    monogram: '張',
  },
  {
    id: 'doc-chen',
    name: '陳美琳',
    title: '副院長・家醫暨兒科專科醫師',
    departmentId: 'dept-fm',
    roomCode: '102 診',
    specialties: ['小兒感冒與發燒', '成人及兒童疫苗', '過敏體質長期追蹤'],
    experience: '前馬偕醫院家醫科主治醫師・臨床 14 年',
    education: '陽明交通大學醫學系',
    avgMinutesPerPatient: 6,
    maxCapacityPerSession: 50,
    sessions: ['morning', 'afternoon', 'evening'],
    monogram: '陳',
  },
  {
    id: 'doc-hsu',
    name: '許智偉',
    title: '骨科與運動醫學主任',
    departmentId: 'dept-ortho',
    roomCode: '201 診',
    specialties: ['肩膝關節超音波', '運動傷害復健', '下背痛與椎間盤評估'],
    experience: '前台北榮總骨科部主治醫師・臨床 15 年',
    education: '國防醫學院醫學系',
    avgMinutesPerPatient: 8,
    maxCapacityPerSession: 40,
    sessions: ['morning', 'evening'],
    monogram: '許',
  },
  {
    id: 'doc-lin',
    name: '林雅婷',
    title: '皮膚科主治醫師',
    departmentId: 'dept-derm',
    roomCode: '202 診',
    specialties: ['異位性皮膚炎', '敏感肌與酒糟治療', '青春痘與毛囊炎'],
    experience: '前長庚醫院皮膚科主治醫師・臨床 11 年',
    education: '台北醫學大學醫學系',
    avgMinutesPerPatient: 5,
    maxCapacityPerSession: 50,
    sessions: ['afternoon', 'evening'],
    monogram: '林',
  },
  {
    id: 'doc-huang',
    name: '黃建文',
    title: '耳鼻喉科主治醫師',
    departmentId: 'dept-ent',
    roomCode: '203 診',
    specialties: ['鼻竇內視鏡檢查', '眩暈與聽力評估', '慢性咳嗽診斷'],
    experience: '前新光醫院耳鼻喉科主治醫師・臨床 12 年',
    education: '高雄醫學大學醫學系',
    avgMinutesPerPatient: 6,
    maxCapacityPerSession: 45,
    sessions: ['morning', 'afternoon', 'evening'],
    monogram: '黃',
  },
  {
    id: 'doc-chou',
    name: '周怡君',
    title: '婦女醫學科主治醫師',
    departmentId: 'dept-obgyn',
    roomCode: '301 診',
    specialties: ['婦科超音波檢查', '經期與荷爾蒙調理', '孕前諮詢與健檢'],
    experience: '前萬芳醫院婦產科主治醫師・臨床 13 年',
    education: '成功大學醫學系',
    avgMinutesPerPatient: 9,
    maxCapacityPerSession: 35,
    sessions: ['morning', 'afternoon'],
    monogram: '周',
  },
];

const DEPARTMENT_MAP = new Map(DEPARTMENTS.map((d) => [d.id, d]));
const DOCTOR_MAP = new Map(DOCTORS.map((d) => [d.id, d]));
const ROOM_BY_CODE = new Map(DOCTORS.map((d) => [d.roomCode, d]));

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDefaultSession(): ClinicSession {
  const hour = new Date().getHours();
  if (hour < 13) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

function computePayloadHash(input: {
  bookingCode: string;
  roomCode: string;
  visitDate: string;
  session: ClinicSession;
  queueNumber: number;
  nationalIdLast4: string;
}): string {
  return crypto
    .createHash('sha256')
    .update(
      `${input.bookingCode}|${input.roomCode}|${input.visitDate}|${input.session}|${input.queueNumber}|${input.nationalIdLast4}`
    )
    .digest('hex');
}

function maskName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= 1) return '*';
  if (trimmed.length === 2) return `${trimmed[0]}*`;
  return `${trimmed[0]}${'*'.repeat(trimmed.length - 2)}${trimmed[trimmed.length - 1]}`;
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return '***-****';
  return `${digits.slice(0, 4)}-***-${digits.slice(-3)}`;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***@***';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

function sanitizePlainText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>`"'\\]/g, '')
    .trim()
    .slice(0, maxLen);
}

function hasSuspiciousPayload(raw: string): boolean {
  const patterns = [
    /<script/i,
    /javascript:/i,
    /onerror\s*=/i,
    /onload\s*=/i,
    /\$gt|\$ne|\$where/i,
    /union\s+select/i,
    /drop\s+table/i,
    /--\s*$/i,
  ];
  return patterns.some((rx) => rx.test(raw));
}

function isSafeExternalWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    if (net.isIP(host)) {
      if (
        host.startsWith('10.') ||
        host.startsWith('127.') ||
        host.startsWith('192.168.') ||
        host.startsWith('169.254.') ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host)
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function generateBookingCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `KJ-${suffix}`;
}

function createSeedState(): PersistedClinicState {
  const today = todayIsoDate();
  const activeSession = getDefaultSession();
  const nowIso = new Date().toISOString();

  const roomSeeds: Array<{
    doctorId: string;
    currentNumber: number;
    waitingNames: Array<{ name: string; phone: string; id4: string; visitType: VisitType; channel: NotificationChannel; note: string }>;
  }> = [
    {
      doctorId: 'doc-chang',
      currentNumber: 12,
      waitingNames: [
        { name: '林志明', phone: '0912345678', id4: '4821', visitType: 'return_visit', channel: 'line', note: '高血壓定期領藥追蹤' },
        { name: '王淑芬', phone: '0928112233', id4: '7390', visitType: 'return_visit', channel: 'sms', note: '血糖檢測報告諮詢' },
        { name: '蔡承翰', phone: '0933456789', id4: '1049', visitType: 'first_visit', channel: 'line', note: '近三日偶有胸悶頭暈' },
        { name: '劉佳穎', phone: '0955678901', id4: '5512', visitType: 'return_visit', channel: 'email', note: '腸胃不適複診' },
      ],
    },
    {
      doctorId: 'doc-chen',
      currentNumber: 18,
      waitingNames: [
        { name: '吳宇軒', phone: '0918765432', id4: '2298', visitType: 'return_visit', channel: 'line', note: '流鼻水咳嗽三天' },
        { name: '鄭筱涵', phone: '0963223344', id4: '8901', visitType: 'first_visit', channel: 'sms', note: '流感疫苗接種評估' },
        { name: '楊承恩', phone: '0972556677', id4: '3340', visitType: 'return_visit', channel: 'line', note: '季節性過敏回診' },
      ],
    },
    {
      doctorId: 'doc-hsu',
      currentNumber: 7,
      waitingNames: [
        { name: '張家豪', phone: '0921998877', id4: '6123', visitType: 'first_visit', channel: 'sms', note: '慢跑後右膝外側疼痛' },
        { name: '洪佩珊', phone: '0939112299', id4: '7745', visitType: 'return_visit', channel: 'line', note: '肩頸痠痛復健進度評估' },
        { name: '謝明哲', phone: '0988334455', id4: '9087', visitType: 'return_visit', channel: 'email', note: '下背拉傷複診' },
      ],
    },
    {
      doctorId: 'doc-lin',
      currentNumber: 15,
      waitingNames: [
        { name: '郭怡婷', phone: '0910445566', id4: '4420', visitType: 'return_visit', channel: 'line', note: '換季皮膚泛紅乾癢' },
        { name: '賴柏宇', phone: '0922778899', id4: '1589', visitType: 'first_visit', channel: 'sms', note: '手臂局部濕疹' },
        { name: '黃詩涵', phone: '0966889900', id4: '6321', visitType: 'return_visit', channel: 'line', note: '青春痘用藥追蹤' },
        { name: '曾子豪', phone: '0975112200', id4: '2744', visitType: 'first_visit', channel: 'email', note: '頭皮搔癢問題' },
      ],
    },
    {
      doctorId: 'doc-huang',
      currentNumber: 9,
      waitingNames: [
        { name: '李宗憲', phone: '0911223399', id4: '5190', visitType: 'return_visit', channel: 'line', note: '過敏性鼻炎回診' },
        { name: '徐婉婷', phone: '0932667788', id4: '8422', visitType: 'first_visit', channel: 'sms', note: '右耳偶爾耳鳴' },
      ],
    },
    {
      doctorId: 'doc-chou',
      currentNumber: 5,
      waitingNames: [
        { name: '蘇雅惠', phone: '0926554433', id4: '3911', visitType: 'return_visit', channel: 'line', note: '定期抹片與超音波檢查' },
        { name: '潘若涵', phone: '0952331122', id4: '7024', visitType: 'first_visit', channel: 'email', note: '經期不規律諮詢' },
      ],
    },
  ];

  const rooms: Record<string, RoomRuntimeState> = {};
  const tickets: StoredTicket[] = [];
  const notifications: NotificationRecord[] = [];

  for (const seed of roomSeeds) {
    const doc = DOCTOR_MAP.get(seed.doctorId)!;
    const dept = DEPARTMENT_MAP.get(doc.departmentId)!;
    const lastNum = seed.currentNumber + seed.waitingNames.length;

    rooms[doc.roomCode] = {
      roomCode: doc.roomCode,
      doctorId: doc.id,
      departmentId: doc.departmentId,
      activeSession,
      roomStatus: 'open',
      currentNumber: seed.currentNumber,
      lastRegisteredNumber: lastNum,
      updatedAt: nowIso,
    };

    // Current in-consultation ticket
    const currentCode = generateBookingCode();
    const currentHash = computePayloadHash({
      bookingCode: currentCode,
      roomCode: doc.roomCode,
      visitDate: today,
      session: activeSession,
      queueNumber: seed.currentNumber,
      nationalIdLast4: '0000',
    });

    tickets.push({
      id: crypto.randomUUID(),
      bookingCode: currentCode,
      roomCode: doc.roomCode,
      departmentId: doc.departmentId,
      doctorId: doc.id,
      visitDate: today,
      session: activeSession,
      queueNumber: seed.currentNumber,
      patientName: '看診中病患',
      phone: '0900000000',
      nationalIdLast4: '0000',
      visitType: 'return_visit',
      notifyChannel: 'line',
      notifyEmail: '',
      symptomsNote: '看診進行中',
      status: 'in_consultation',
      syncStatus: 'synced_to_intranet',
      payloadHash: currentHash,
      createdAt: nowIso,
      syncedAt: nowIso,
    });

    seed.waitingNames.forEach((entry, index) => {
      const qNum = seed.currentNumber + 1 + index;
      const code = generateBookingCode();
      const hash = computePayloadHash({
        bookingCode: code,
        roomCode: doc.roomCode,
        visitDate: today,
        session: activeSession,
        queueNumber: qNum,
        nationalIdLast4: entry.id4,
      });

      // Keep one waiting ticket in DMZ buffer for 101 診 so clinic staff can immediately inspect & pull via relay
      const isBufferedSample = doc.roomCode === '101 診' && index === seed.waitingNames.length - 1;

      tickets.push({
        id: crypto.randomUUID(),
        bookingCode: code,
        roomCode: doc.roomCode,
        departmentId: doc.departmentId,
        doctorId: doc.id,
        visitDate: today,
        session: activeSession,
        queueNumber: qNum,
        patientName: entry.name,
        phone: entry.phone,
        nationalIdLast4: entry.id4,
        visitType: entry.visitType,
        notifyChannel: entry.channel,
        notifyEmail: entry.channel === 'email' ? `patient${qNum}@example.tw` : '',
        symptomsNote: entry.note,
        status: 'waiting',
        syncStatus: isBufferedSample ? 'buffered_in_dmz' : 'synced_to_intranet',
        payloadHash: hash,
        createdAt: nowIso,
        syncedAt: isBufferedSample ? null : nowIso,
      });

      notifications.push({
        id: crypto.randomUUID(),
        bookingCode: code,
        type: 'booking_confirmed',
        channel: entry.channel,
        maskedRecipient:
          entry.channel === 'email'
            ? maskEmail(`patient${qNum}@example.tw`)
            : maskPhone(entry.phone),
        subject: `神農皮膚科診所預約成功通知｜${dept.name} ${doc.name}醫師 (${qNum} 號)`,
        body: `${maskName(entry.name)} 您好，您已成功預約 ${today} ${SESSION_META[activeSession].label} ${doc.roomCode}（${doc.name}醫師），掛號號碼為第 ${qNum} 號，預約代碼 ${code}。請留意即時看診進度並提前 10 分鐘報到。`,
        sentAt: nowIso,
        deliveryStatus: 'delivered',
      });
    });
  }

  return {
    rooms,
    tickets,
    notifications,
    auditEvents: [
      {
        id: crypto.randomUUID(),
        timestamp: nowIso,
        zone: 'ONE_WAY_RELAY',
        severity: 'info',
        action: 'DMZ 單向同步通道初始化',
        detail: '外網公開 API 僅開放去識別化診間號碼鏡像，診所內網病歷主機禁止任何外網直連。',
      },
    ],
    blockedRequestCount: 0,
    autoRelayPullEnabled: false,
    lastRelaySyncAt: nowIso,
    adminCredential: null,
  };
}

function loadState(): PersistedClinicState {
  if (!STATE_FILE.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Unsafe storage path configuration.');
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedClinicState;
      if (parsed && parsed.rooms && Array.isArray(parsed.tickets)) {
        if (Array.isArray(parsed.notifications)) {
          let migrated = false;
          for (const n of parsed.notifications) {
            if (typeof n.subject === 'string' && n.subject.includes('康健診所')) {
              n.subject = n.subject.replaceAll('康健診所', '神農皮膚科診所');
              migrated = true;
            }
          }
          if (migrated) {
            saveState(parsed);
          }
        }
        return parsed;
      }
    }
  } catch {
    // Fall back to fresh seeded clinic state if file is unreadable
  }
  const fresh = createSeedState();
  saveState(fresh);
  return fresh;
}

function saveState(state: PersistedClinicState): void {
  if (!STATE_FILE.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Unsafe storage path configuration.');
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = path.resolve(DATA_DIR, `clinic-state.${process.pid}.tmp`);
  if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Unsafe temp file path.');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpFile, STATE_FILE);
}

const state: PersistedClinicState = loadState();
const staffSessions = new Map<string, StaffSession>();
const sseClients = new Set<Response>();
const rateLimitBuckets = new Map<string, number[]>();

function appendAudit(
  zone: SecurityAuditEvent['zone'],
  severity: SecurityAuditEvent['severity'],
  action: string,
  detail: string
): void {
  state.auditEvents.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    zone,
    severity,
    action,
    detail,
  });
  if (state.auditEvents.length > 60) {
    state.auditEvents.length = 60;
  }
  if (severity === 'blocked') {
    state.blockedRequestCount += 1;
  }
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function checkRateLimit(
  req: Request,
  bucketName: string,
  maxHits: number,
  windowMs: number
): boolean {
  const key = `${bucketName}:${getClientIp(req)}`;
  const now = Date.now();
  const hits = (rateLimitBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (hits.length >= maxHits) {
    rateLimitBuckets.set(key, hits);
    return false;
  }
  hits.push(now);
  rateLimitBuckets.set(key, hits);
  return true;
}

/**
 * Projects ONLY de-identified numeric queue state to the Public DMZ Zone.
 * Never includes patient names, phones, national IDs, or symptoms.
 */
function buildPublicRoomProgressList(): PublicRoomProgress[] {
  return DOCTORS.map((doc) => {
    const dept = DEPARTMENT_MAP.get(doc.departmentId)!;
    const runtime = state.rooms[doc.roomCode] || {
      roomCode: doc.roomCode,
      doctorId: doc.id,
      departmentId: doc.departmentId,
      activeSession: doc.sessions[0],
      roomStatus: 'open' as RoomStatus,
      currentNumber: 1,
      lastRegisteredNumber: 1,
      updatedAt: new Date().toISOString(),
    };

    const waitingTickets = state.tickets.filter(
      (t) =>
        t.roomCode === doc.roomCode &&
        t.session === runtime.activeSession &&
        t.status === 'waiting' &&
        t.queueNumber > runtime.currentNumber
    );

    const waitingCount = waitingTickets.length;
    const estimatedWaitMinutes = waitingCount * doc.avgMinutesPerPatient;

    return {
      roomCode: doc.roomCode,
      departmentId: doc.departmentId,
      departmentName: dept.name,
      doctorId: doc.id,
      doctorName: doc.name,
      doctorTitle: doc.title,
      session: runtime.activeSession,
      sessionLabel: SESSION_META[runtime.activeSession].label,
      sessionHours: SESSION_META[runtime.activeSession].hours,
      roomStatus: runtime.roomStatus,
      currentNumber: runtime.currentNumber,
      lastRegisteredNumber: runtime.lastRegisteredNumber,
      waitingCount,
      maxCapacity: doc.maxCapacityPerSession,
      estimatedWaitMinutes,
      avgMinutesPerPatient: doc.avgMinutesPerPatient,
      nextAvailableNumber: runtime.lastRegisteredNumber + 1,
      updatedAt: runtime.updatedAt,
    };
  });
}

function broadcastPublicQueueUpdate(): void {
  const payload = JSON.stringify({
    rooms: buildPublicRoomProgressList(),
    isolationSummary: buildPublicIsolationSummary(),
    serverTime: new Date().toISOString(),
  });
  for (const client of sseClients) {
    try {
      client.write(`event: queue\ndata: ${payload}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

function buildPublicIsolationSummary(): IsolationSummary {
  const dmzBufferedCount = state.tickets.filter(
    (t) => t.syncStatus === 'buffered_in_dmz' && t.status !== 'cancelled'
  ).length;
  const intranetSyncedCount = state.tickets.filter(
    (t) => t.syncStatus === 'synced_to_intranet'
  ).length;
  return {
    dmzBufferedCount,
    intranetSyncedCount,
    totalNotificationsSent: state.notifications.length,
    blockedRequestCount: state.blockedRequestCount,
    autoRelayPullEnabled: state.autoRelayPullEnabled,
    publicPiiFieldsExposed: 0,
    lastRelaySyncAt: state.lastRelaySyncAt,
  };
}

async function dispatchNotification(params: {
  ticket: StoredTicket;
  type: NotificationRecord['type'];
  subject: string;
  body: string;
}): Promise<NotificationRecord> {
  const { ticket, type, subject, body } = params;
  const maskedRecipient =
    ticket.notifyChannel === 'email' && ticket.notifyEmail
      ? maskEmail(ticket.notifyEmail)
      : maskPhone(ticket.phone);

  let deliveryStatus: NotificationRecord['deliveryStatus'] = 'delivered';

  const webhookUrl = (process.env.NOTIFICATION_WEBHOOK_URL || '').trim();
  if (webhookUrl && isSafeExternalWebhookUrl(webhookUrl)) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: ticket.notifyChannel,
          type,
          bookingCode: ticket.bookingCode,
          subject,
          body,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      deliveryStatus = 'webhook_dispatched';
    } catch {
      // Fallback to local delivery receipt without exposing webhook errors
      deliveryStatus = 'delivered';
    }
  }

  const record: NotificationRecord = {
    id: crypto.randomUUID(),
    bookingCode: ticket.bookingCode,
    type,
    channel: ticket.notifyChannel,
    maskedRecipient,
    subject,
    body,
    sentAt: new Date().toISOString(),
    deliveryStatus,
  };

  state.notifications.unshift(record);
  if (state.notifications.length > 120) {
    state.notifications.length = 120;
  }

  appendAudit(
    'NOTIFICATION_ENGINE',
    'info',
    `自動發送通知 (${ticket.notifyChannel.toUpperCase()})`,
    `已針對預約代碼 ${ticket.bookingCode} 透過 ${ticket.notifyChannel.toUpperCase()} 發送「${type === 'booking_confirmed' ? '預約成功通知' : type === 'approaching_turn' ? '即將到號提醒' : type === 'recall_notice' ? '過號重叫提醒' : '取消確認通知'}」至 ${maskedRecipient}。`
  );

  return record;
}

function toPublicTicketReceipt(ticket: StoredTicket): PublicTicketReceipt {
  const doc = DOCTOR_MAP.get(ticket.doctorId)!;
  const dept = DEPARTMENT_MAP.get(ticket.departmentId)!;
  const runtime = state.rooms[ticket.roomCode];
  const currentRoomNumber = runtime ? runtime.currentNumber : 0;
  const aheadCount =
    ticket.status === 'waiting' ? Math.max(0, ticket.queueNumber - currentRoomNumber) : 0;

  return {
    bookingCode: ticket.bookingCode,
    departmentName: dept.name,
    doctorName: doc.name,
    roomCode: ticket.roomCode,
    visitDate: ticket.visitDate,
    session: ticket.session,
    sessionLabel: SESSION_META[ticket.session].label,
    queueNumber: ticket.queueNumber,
    currentRoomNumber,
    aheadCount,
    estimatedWaitMinutes: aheadCount * doc.avgMinutesPerPatient,
    visitType: ticket.visitType,
    maskedPatientName: maskName(ticket.patientName),
    maskedPhone: maskPhone(ticket.phone),
    status: ticket.status,
    syncStatus: ticket.syncStatus,
    payloadHashPrefix: ticket.payloadHash.slice(0, 12),
    createdAt: ticket.createdAt,
    notifications: state.notifications.filter((n) => n.bookingCode === ticket.bookingCode),
  };
}

function toIntranetTicketView(ticket: StoredTicket): IntranetTicketView {
  const doc = DOCTOR_MAP.get(ticket.doctorId)!;
  const dept = DEPARTMENT_MAP.get(ticket.departmentId)!;
  return {
    id: ticket.id,
    bookingCode: ticket.bookingCode,
    roomCode: ticket.roomCode,
    departmentId: ticket.departmentId,
    departmentName: dept.name,
    doctorId: ticket.doctorId,
    doctorName: doc.name,
    visitDate: ticket.visitDate,
    session: ticket.session,
    queueNumber: ticket.queueNumber,
    patientName: ticket.patientName,
    maskedPhone: maskPhone(ticket.phone),
    nationalIdLast4: ticket.nationalIdLast4,
    visitType: ticket.visitType,
    notifyChannel: ticket.notifyChannel,
    symptomsNote: ticket.symptomsNote,
    status: ticket.status,
    syncStatus: ticket.syncStatus,
    payloadHash: ticket.payloadHash,
    createdAt: ticket.createdAt,
    syncedAt: ticket.syncedAt,
  };
}

function getAuthMode(): 'env' | 'claimed' | 'claim_required' {
  const envPass = (process.env.CLINIC_ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0) return 'env';
  if (state.adminCredential) return 'claimed';
  return 'claim_required';
}

function verifyPasscode(candidate: string): boolean {
  const envPass = (process.env.CLINIC_ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0) {
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (!state.adminCredential) return false;
  const derived = crypto.scryptSync(candidate, state.adminCredential.salt, 64);
  const stored = Buffer.from(state.adminCredential.hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function createStaffToken(): string {
  const token = crypto.randomBytes(32).toString('hex');
  staffSessions.set(token, {
    token,
    expiresAt: Date.now() + 30 * 60 * 1000,
  });
  return token;
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function isTokenValid(token: string | null): boolean {
  if (!token) return false;
  const session = staffSessions.get(token);
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    staffSessions.delete(token);
    return false;
  }
  session.expiresAt = Date.now() + 30 * 60 * 1000;
  return true;
}

function requireIntranetAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isTokenValid(token)) {
    res.status(401).json({ error: '需要通過診所內網人員身分驗證才能存取此資源。' });
    return;
  }
  next();
}

function buildIntranetDashboard(): IntranetDashboardData {
  const dmzBufferTickets = state.tickets
    .filter((t) => t.syncStatus === 'buffered_in_dmz' && t.status !== 'cancelled')
    .sort((a, b) => a.queueNumber - b.queueNumber)
    .map(toIntranetTicketView);

  const intranetTickets = state.tickets
    .filter((t) => t.syncStatus === 'synced_to_intranet')
    .sort((a, b) => a.roomCode.localeCompare(b.roomCode) || a.queueNumber - b.queueNumber)
    .map(toIntranetTicketView);

  return {
    rooms: buildPublicRoomProgressList(),
    dmzBufferTickets,
    intranetTickets,
    notifications: state.notifications.slice(0, 40),
    auditEvents: state.auditEvents.slice(0, 30),
    isolationSummary: buildPublicIsolationSummary(),
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  // Hardened security headers (omitting X-Frame-Options to remain compatible with preview iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // =========================================================================
  // ZONE A: PUBLIC DMZ GATEWAY (/api/dmz/*)
  // Strictly isolated from clinic intranet; exposes zero patient PII.
  // =========================================================================

  app.get('/api/dmz/catalog', (_req, res) => {
    res.json({
      clinicName: '神農皮膚科診所',
      departments: DEPARTMENTS,
      doctors: DOCTORS,
      sessions: SESSION_META,
      today: todayIsoDate(),
      rooms: buildPublicRoomProgressList(),
      isolationSummary: buildPublicIsolationSummary(),
    });
  });

  app.get('/api/dmz/queue', (_req, res) => {
    res.json({
      rooms: buildPublicRoomProgressList(),
      isolationSummary: buildPublicIsolationSummary(),
      serverTime: new Date().toISOString(),
    });
  });

  app.get('/api/dmz/queue/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);

    const initialPayload = JSON.stringify({
      rooms: buildPublicRoomProgressList(),
      isolationSummary: buildPublicIsolationSummary(),
      serverTime: new Date().toISOString(),
    });
    res.write(`event: queue\ndata: ${initialPayload}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.post('/api/dmz/appointments', async (req, res) => {
    if (!checkRateLimit(req, 'dmz_booking', 12, 10 * 60 * 1000)) {
      appendAudit(
        'DMZ_GATEWAY',
        'blocked',
        '異常高頻掛號請求已阻擋',
        '單一來源 IP 觸發 DMZ 頻率限制防禦機制，已攔截該筆連線以保護系統資源。'
      );
      saveState(state);
      res.status(429).json({ error: '短時間內掛號次數過多，請稍後再試。' });
      return;
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      appendAudit('DMZ_GATEWAY', 'blocked', '拒絕異常封包格式', '收到非預期結構的外網掛號封包。');
      saveState(state);
      res.status(400).json({ error: '請求格式不正確。' });
      return;
    }

    // Check raw string values for XSS / NoSQL / SQL injection probes
    const rawValues = Object.values(body)
      .filter((v): v is string => typeof v === 'string')
      .join(' ');
    if (hasSuspiciousPayload(rawValues)) {
      appendAudit(
        'DMZ_GATEWAY',
        'blocked',
        'DMZ 邊界過濾器阻擋惡意字串',
        '於掛號表單偵測到疑似腳本或資料庫注入特徵，已在 DMZ 外網層直接丟棄，未進入診所內網。'
      );
      saveState(state);
      res.status(400).json({ error: '輸入內容包含不允許的特殊字元，請重新確認。' });
      return;
    }

    const departmentId = sanitizePlainText(body.departmentId, 32);
    const doctorId = sanitizePlainText(body.doctorId, 32);
    const visitDate = sanitizePlainText(body.visitDate, 10);
    const session = sanitizePlainText(body.session, 16) as ClinicSession;
    const patientName = sanitizePlainText(body.patientName, 24);
    const phone = sanitizePlainText(body.phone, 15).replace(/[\s-]/g, '');
    const nationalIdLast4 = sanitizePlainText(body.nationalIdLast4, 4).toUpperCase();
    const visitType = sanitizePlainText(body.visitType, 20) as VisitType;
    const notifyChannel = sanitizePlainText(body.notifyChannel, 16) as NotificationChannel;
    const notifyEmail = sanitizePlainText(body.notifyEmail, 80);
    const symptomsNote = sanitizePlainText(body.symptomsNote, 200);

    const dept = DEPARTMENT_MAP.get(departmentId);
    const doc = DOCTOR_MAP.get(doctorId);
    if (!dept || !doc || doc.departmentId !== dept.id) {
      res.status(400).json({ error: '請選擇有效的門診科別與醫師。' });
      return;
    }

    if (!['morning', 'afternoon', 'evening'].includes(session) || !doc.sessions.includes(session)) {
      res.status(400).json({ error: `${doc.name}醫師未於此時段開診，請選擇其他看診時段。` });
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) {
      res.status(400).json({ error: '看診日期格式錯誤。' });
      return;
    }

    if (patientName.length < 2) {
      res.status(400).json({ error: '請輸入正確的就診人姓名（至少 2 個字元）。' });
      return;
    }

    if (!/^09\d{8}$/.test(phone)) {
      res.status(400).json({ error: '請輸入有效的台灣手機號碼（格式如 0912345678）。' });
      return;
    }

    if (!/^[A-Z0-9]{4}$/.test(nationalIdLast4)) {
      res.status(400).json({ error: '請輸入身分證字號或居留證號後 4 碼供核對使用。' });
      return;
    }

    if (!['first_visit', 'return_visit'].includes(visitType)) {
      res.status(400).json({ error: '請選擇初診或複診。' });
      return;
    }

    if (!['line', 'sms', 'email'].includes(notifyChannel)) {
      res.status(400).json({ error: '請選擇有效的通知管道。' });
      return;
    }

    if (notifyChannel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(notifyEmail)) {
      res.status(400).json({ error: '選擇電子郵件通知時，請輸入有效的 Email 信箱。' });
      return;
    }

    const runtime = state.rooms[doc.roomCode];
    if (!runtime || runtime.roomStatus === 'closed') {
      res.status(409).json({ error: `${doc.roomCode} 目前已停診或結束掛號，請改選其他診間或日期。` });
      return;
    }

    if (runtime.lastRegisteredNumber >= doc.maxCapacityPerSession) {
      res.status(409).json({ error: `${doc.roomCode} 本診次預約已額滿。` });
      return;
    }

    // Prevent duplicate active booking for same phone + room + date + session
    const duplicate = state.tickets.find(
      (t) =>
        t.phone === phone &&
        t.roomCode === doc.roomCode &&
        t.visitDate === visitDate &&
        t.session === session &&
        (t.status === 'waiting' || t.status === 'in_consultation')
    );
    if (duplicate) {
      res.status(409).json({
        error: `您已預約此診次（第 ${duplicate.queueNumber} 號，代碼 ${duplicate.bookingCode}），請勿重複掛號。`,
      });
      return;
    }

    const nextNumber = runtime.lastRegisteredNumber + 1;
    runtime.lastRegisteredNumber = nextNumber;
    runtime.updatedAt = new Date().toISOString();

    const bookingCode = generateBookingCode();
    const payloadHash = computePayloadHash({
      bookingCode,
      roomCode: doc.roomCode,
      visitDate,
      session,
      queueNumber: nextNumber,
      nationalIdLast4,
    });

    const nowIso = new Date().toISOString();
    const syncStatus: SyncStatus = state.autoRelayPullEnabled
      ? 'synced_to_intranet'
      : 'buffered_in_dmz';

    const ticket: StoredTicket = {
      id: crypto.randomUUID(),
      bookingCode,
      roomCode: doc.roomCode,
      departmentId: dept.id,
      doctorId: doc.id,
      visitDate,
      session,
      queueNumber: nextNumber,
      patientName,
      phone,
      nationalIdLast4,
      visitType,
      notifyChannel,
      notifyEmail,
      symptomsNote,
      status: 'waiting',
      syncStatus,
      payloadHash,
      createdAt: nowIso,
      syncedAt: syncStatus === 'synced_to_intranet' ? nowIso : null,
    };

    state.tickets.push(ticket);

    appendAudit(
      'DMZ_GATEWAY',
      'info',
      `受理線上掛號 ${bookingCode}`,
      `已通過欄位淨化與雜湊簽章 (${payloadHash.slice(0, 12)})，暫存於${syncStatus === 'synced_to_intranet' ? '（已由內網自動單向拉取）' : '外網 DMZ 隔離緩衝區等待內網拉取'}。`
    );

    const estimatedWait = Math.max(0, nextNumber - runtime.currentNumber) * doc.avgMinutesPerPatient;
    await dispatchNotification({
      ticket,
      type: 'booking_confirmed',
      subject: `神農皮膚科診所預約成功通知｜${dept.name} ${doc.name}醫師（第 ${nextNumber} 號）`,
      body: `${maskName(patientName)} 您好，您已完成線上掛號：${visitDate} ${SESSION_META[session].label} ${doc.roomCode}（${doc.name}醫師），看診號碼為第 ${nextNumber} 號（目前看診至 ${runtime.currentNumber} 號，預估等候約 ${estimatedWait} 分鐘）。您的預約查詢代碼為 ${bookingCode}，到號前 3 號系統將自動再次提醒。`,
    });

    saveState(state);
    broadcastPublicQueueUpdate();

    res.status(201).json({
      receipt: toPublicTicketReceipt(ticket),
    });
  });

  app.post('/api/dmz/appointments/lookup', (req, res) => {
    if (!checkRateLimit(req, 'dmz_lookup', 20, 10 * 60 * 1000)) {
      appendAudit('DMZ_GATEWAY', 'blocked', '查詢頻率超限', '單一 IP 預約查詢過於頻繁，已觸發防護。');
      saveState(state);
      res.status(429).json({ error: '查詢次數過於頻繁，請稍後再試。' });
      return;
    }

    const bookingCode = sanitizePlainText(req.body?.bookingCode, 16).toUpperCase();
    const verifyDigits = sanitizePlainText(req.body?.verifyDigits, 4).toUpperCase();

    if (!/^KJ-[A-Z0-9]{6}$/.test(bookingCode) || !/^[A-Z0-9]{4}$/.test(verifyDigits)) {
      res.status(400).json({ error: '請輸入正確的預約代碼（如 KJ-XXXXXX）與手機／證件後 4 碼。' });
      return;
    }

    const ticket = state.tickets.find((t) => t.bookingCode === bookingCode);
    if (!ticket) {
      res.status(404).json({ error: '查無此預約紀錄，請確認預約代碼與驗證碼是否正確。' });
      return;
    }

    const phoneLast4 = ticket.phone.slice(-4).toUpperCase();
    const matchId =
      verifyDigits.length === ticket.nationalIdLast4.length &&
      crypto.timingSafeEqual(Buffer.from(verifyDigits), Buffer.from(ticket.nationalIdLast4));
    const matchPhone =
      verifyDigits.length === phoneLast4.length &&
      crypto.timingSafeEqual(Buffer.from(verifyDigits), Buffer.from(phoneLast4));

    if (!matchId && !matchPhone) {
      appendAudit(
        'DMZ_GATEWAY',
        'warning',
        '預約雙因子核對失敗',
        `代碼 ${bookingCode} 之雙因子驗證碼不符，已拒絕回傳任何資料。`
      );
      saveState(state);
      res.status(404).json({ error: '查無此預約紀錄，請確認預約代碼與驗證碼是否正確。' });
      return;
    }

    res.json({ receipt: toPublicTicketReceipt(ticket) });
  });

  app.post('/api/dmz/appointments/cancel', async (req, res) => {
    if (!checkRateLimit(req, 'dmz_cancel', 10, 10 * 60 * 1000)) {
      res.status(429).json({ error: '操作過於頻繁，請稍後再試。' });
      return;
    }

    const bookingCode = sanitizePlainText(req.body?.bookingCode, 16).toUpperCase();
    const verifyDigits = sanitizePlainText(req.body?.verifyDigits, 4).toUpperCase();

    const ticket = state.tickets.find((t) => t.bookingCode === bookingCode);
    if (!ticket) {
      res.status(404).json({ error: '查無此預約紀錄。' });
      return;
    }

    const phoneLast4 = ticket.phone.slice(-4).toUpperCase();
    const valid =
      (verifyDigits.length === ticket.nationalIdLast4.length &&
        crypto.timingSafeEqual(Buffer.from(verifyDigits), Buffer.from(ticket.nationalIdLast4))) ||
      (verifyDigits.length === phoneLast4.length &&
        crypto.timingSafeEqual(Buffer.from(verifyDigits), Buffer.from(phoneLast4)));

    if (!valid) {
      res.status(403).json({ error: '驗證碼不符，無法取消預約。' });
      return;
    }

    if (ticket.status !== 'waiting') {
      res.status(409).json({ error: '此筆掛號目前狀態無法線上取消，請洽詢診所櫃檯。' });
      return;
    }

    ticket.status = 'cancelled';
    const doc = DOCTOR_MAP.get(ticket.doctorId)!;
    const dept = DEPARTMENT_MAP.get(ticket.departmentId)!;

    await dispatchNotification({
      ticket,
      type: 'booking_cancelled',
      subject: `神農皮膚科診所取消預約確認｜${dept.name} ${doc.name}醫師`,
      body: `${maskName(ticket.patientName)} 您好，您的預約（代碼 ${ticket.bookingCode}，${doc.roomCode} 第 ${ticket.queueNumber} 號）已成功取消。如需重新預約歡迎隨時使用線上掛號服務。`,
    });

    appendAudit(
      'DMZ_GATEWAY',
      'info',
      `病患線上取消掛號 ${ticket.bookingCode}`,
      `已通過雙因子核對取消 ${ticket.roomCode} 第 ${ticket.queueNumber} 號，並同步更新診間候診統計。`
    );

    saveState(state);
    broadcastPublicQueueUpdate();

    res.json({ receipt: toPublicTicketReceipt(ticket) });
  });

  // =========================================================================
  // ZONE B: CLINIC INTRANET CONSOLE & ONE-WAY RELAY (/api/intranet/*)
  // Protected by scrypt passcode + in-memory Bearer token.
  // =========================================================================

  app.get('/api/intranet/auth/status', (req, res) => {
    const token = extractBearerToken(req);
    res.json({
      authMode: getAuthMode(),
      authenticated: isTokenValid(token),
    });
  });

  app.post('/api/intranet/auth/claim', (req, res) => {
    if (getAuthMode() !== 'claim_required') {
      res.status(409).json({ error: '診所內網管理金鑰已完成設定，請直接登入。' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 8 || passcode.length > 64) {
      res.status(400).json({ error: '管理密碼長度須介於 8 至 64 個字元之間。' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
    state.adminCredential = {
      salt,
      hash,
      claimedAt: new Date().toISOString(),
    };

    const token = createStaffToken();
    appendAudit(
      'INTRANET_AUTH',
      'info',
      '完成首次內網管理員憑證綁定',
      '已於伺服器端以隨機鹽值與 scrypt 演算法加密儲存內網驗證雜湊，初始化鎖定完成。'
    );
    saveState(state);

    res.status(201).json({
      token,
      authMode: 'claimed',
    });
  });

  app.post('/api/intranet/auth/login', (req, res) => {
    if (!checkRateLimit(req, 'intranet_login', 8, 10 * 60 * 1000)) {
      appendAudit(
        'INTRANET_AUTH',
        'blocked',
        '內網登入嘗試過多已鎖定',
        '偵測到連續多次內網驗證嘗試，已暫時鎖定該來源 IP 連線。'
      );
      saveState(state);
      res.status(429).json({ error: '登入嘗試次數過多，請 10 分鐘後再試。' });
      return;
    }

    if (getAuthMode() === 'claim_required') {
      res.status(400).json({ error: '尚未設定首次內網管理密碼，請先完成初始設定。' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode || !verifyPasscode(passcode)) {
      appendAudit(
        'INTRANET_AUTH',
        'warning',
        '內網管理員密碼驗證失敗',
        '收到無效的內網管理密碼嘗試，已拒絕核發存取權杖。'
      );
      saveState(state);
      res.status(401).json({ error: '內網管理密碼不正確。' });
      return;
    }

    const token = createStaffToken();
    appendAudit('INTRANET_AUTH', 'info', '內網工作站驗證成功', '診所工作人員已登入隔離內網控制台。');
    saveState(state);

    res.json({ token, authMode: getAuthMode() });
  });

  app.post('/api/intranet/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      staffSessions.delete(token);
    }
    res.json({ ok: true });
  });

  app.get('/api/intranet/dashboard', requireIntranetAuth, (_req, res) => {
    res.json(buildIntranetDashboard());
  });

  app.post('/api/intranet/relay/sync', requireIntranetAuth, (_req, res) => {
    const buffered = state.tickets.filter(
      (t) => t.syncStatus === 'buffered_in_dmz' && t.status !== 'cancelled'
    );
    const nowIso = new Date().toISOString();
    let verifiedCount = 0;

    for (const ticket of buffered) {
      const expectedHash = computePayloadHash({
        bookingCode: ticket.bookingCode,
        roomCode: ticket.roomCode,
        visitDate: ticket.visitDate,
        session: ticket.session,
        queueNumber: ticket.queueNumber,
        nationalIdLast4: ticket.nationalIdLast4,
      });
      if (expectedHash === ticket.payloadHash) {
        ticket.syncStatus = 'synced_to_intranet';
        ticket.syncedAt = nowIso;
        verifiedCount += 1;
      }
    }

    state.lastRelaySyncAt = nowIso;
    appendAudit(
      'ONE_WAY_RELAY',
      'info',
      `內網單向拉取同步完成 (${verifiedCount} 筆)`,
      verifiedCount > 0
        ? `由內網主動向 DMZ 緩衝區拉取 ${verifiedCount} 筆新掛號並通過 SHA-256 完整性驗證。`
        : '向 DMZ 緩衝區輪詢檢查完成，目前無待同步之新掛號封包。'
    );

    saveState(state);
    broadcastPublicQueueUpdate();
    res.json({
      syncedCount: verifiedCount,
      dashboard: buildIntranetDashboard(),
    });
  });

  app.post('/api/intranet/relay/auto-mode', requireIntranetAuth, (req, res) => {
    const enabled = Boolean(req.body?.enabled);
    state.autoRelayPullEnabled = enabled;
    appendAudit(
      'ONE_WAY_RELAY',
      'info',
      enabled ? '啟用內網定時自動單向拉取' : '切換為人工檢核單向拉取模式',
      enabled
        ? '新掛號通過 DMZ 淨化與簽章驗證後，將自動由內網代理單向拉取匯入。'
        : '新掛號將先滯留於 DMZ 外網隔離緩衝區，待櫃檯人員確認後再由內網拉取。'
    );
    saveState(state);
    broadcastPublicQueueUpdate();
    res.json({ dashboard: buildIntranetDashboard() });
  });

  app.post('/api/intranet/rooms/:roomCode/next', requireIntranetAuth, async (req, res) => {
    const roomCode = decodeURIComponent(req.params.roomCode);
    const runtime = state.rooms[roomCode];
    const doc = ROOM_BY_CODE.get(roomCode);
    if (!runtime || !doc) {
      res.status(404).json({ error: '找不到指定診間。' });
      return;
    }

    // Complete current in_consultation ticket
    for (const t of state.tickets) {
      if (
        t.roomCode === roomCode &&
        t.session === runtime.activeSession &&
        t.status === 'in_consultation'
      ) {
        t.status = 'completed';
      }
    }

    // Find next synced waiting ticket (or advance counter cleanly)
    const waiting = state.tickets
      .filter(
        (t) =>
          t.roomCode === roomCode &&
          t.session === runtime.activeSession &&
          t.status === 'waiting' &&
          t.syncStatus === 'synced_to_intranet'
      )
      .sort((a, b) => a.queueNumber - b.queueNumber);

    const nextTicket = waiting[0];
    if (nextTicket) {
      nextTicket.status = 'in_consultation';
      runtime.currentNumber = nextTicket.queueNumber;
    } else if (runtime.currentNumber < runtime.lastRegisteredNumber) {
      // Check if next ticket is still in DMZ buffer
      const bufferedNext = state.tickets.find(
        (t) =>
          t.roomCode === roomCode &&
          t.session === runtime.activeSession &&
          t.status === 'waiting' &&
          t.syncStatus === 'buffered_in_dmz'
      );
      if (bufferedNext) {
        res.status(409).json({
          error: `第 ${bufferedNext.queueNumber} 號尚在 DMZ 外網緩衝區，請先執行「單向拉取同步」再叫號。`,
        });
        return;
      }
      runtime.currentNumber += 1;
    } else {
      res.status(409).json({ error: `${roomCode} 目前已無候診號碼。` });
      return;
    }

    runtime.roomStatus = 'open';
    runtime.updatedAt = new Date().toISOString();

    // Automatically notify patient who is 3 numbers away
    const targetApproachingNum = runtime.currentNumber + 3;
    const approachingTicket = state.tickets.find(
      (t) =>
        t.roomCode === roomCode &&
        t.session === runtime.activeSession &&
        t.status === 'waiting' &&
        t.queueNumber === targetApproachingNum
    );

    if (approachingTicket) {
      const alreadyNotified = state.notifications.some(
        (n) => n.bookingCode === approachingTicket.bookingCode && n.type === 'approaching_turn'
      );
      if (!alreadyNotified) {
        const dept = DEPARTMENT_MAP.get(doc.departmentId)!;
        await dispatchNotification({
          ticket: approachingTicket,
          type: 'approaching_turn',
          subject: `神農皮膚科診所即將到號提醒｜${doc.roomCode} 目前看診第 ${runtime.currentNumber} 號`,
          body: `${maskName(approachingTicket.patientName)} 您好，${dept.name} ${doc.roomCode}（${doc.name}醫師）目前已看診至第 ${runtime.currentNumber} 號，距離您的第 ${approachingTicket.queueNumber} 號僅剩 3 位（約 ${3 * doc.avgMinutesPerPatient} 分鐘），請提前抵達候診區準備報到。`,
        });
      }
    }

    appendAudit(
      'ONE_WAY_RELAY',
      'info',
      `${roomCode} 叫號更新並單向推送至外網鏡像`,
      `目前看診號碼更新為第 ${runtime.currentNumber} 號（僅輸出匿名號碼，未傳遞任何病患個資）。`
    );

    saveState(state);
    broadcastPublicQueueUpdate();
    res.json({ dashboard: buildIntranetDashboard() });
  });

  app.post('/api/intranet/rooms/:roomCode/skip', requireIntranetAuth, (req, res) => {
    const roomCode = decodeURIComponent(req.params.roomCode);
    const runtime = state.rooms[roomCode];
    if (!runtime) {
      res.status(404).json({ error: '找不到指定診間。' });
      return;
    }

    const currentTicket = state.tickets.find(
      (t) =>
        t.roomCode === roomCode &&
        t.session === runtime.activeSession &&
        t.status === 'in_consultation'
    );
    if (!currentTicket) {
      res.status(409).json({ error: '目前沒有看診中號碼可標記過號。' });
      return;
    }

    currentTicket.status = 'skipped';
    runtime.updatedAt = new Date().toISOString();

    appendAudit(
      'ONE_WAY_RELAY',
      'info',
      `${roomCode} 第 ${currentTicket.queueNumber} 號標記過號`,
      `已於內網登記過號（代碼 ${currentTicket.bookingCode}），稍後可由診間重新叫號。`
    );

    saveState(state);
    broadcastPublicQueueUpdate();
    res.json({ dashboard: buildIntranetDashboard() });
  });

  app.post('/api/intranet/rooms/:roomCode/recall', requireIntranetAuth, async (req, res) => {
    const roomCode = decodeURIComponent(req.params.roomCode);
    const ticketId = sanitizePlainText(req.body?.ticketId, 64);
    const runtime = state.rooms[roomCode];
    const doc = ROOM_BY_CODE.get(roomCode);
    if (!runtime || !doc) {
      res.status(404).json({ error: '找不到指定診間。' });
      return;
    }

    const target = state.tickets.find(
      (t) => t.id === ticketId && t.roomCode === roomCode && t.status === 'skipped'
    );
    if (!target) {
      res.status(404).json({ error: '找不到可重新叫號的過號紀錄。' });
      return;
    }

    for (const t of state.tickets) {
      if (
        t.roomCode === roomCode &&
        t.session === runtime.activeSession &&
        t.status === 'in_consultation'
      ) {
        t.status = 'completed';
      }
    }

    target.status = 'in_consultation';
    runtime.currentNumber = target.queueNumber;
    runtime.updatedAt = new Date().toISOString();

    await dispatchNotification({
      ticket: target,
      type: 'recall_notice',
      subject: `神農皮膚科診所過號重叫通知｜請前往 ${doc.roomCode}`,
      body: `${maskName(target.patientName)} 您好，${doc.roomCode}（${doc.name}醫師）現已重新呼叫您的過號號碼（第 ${target.queueNumber} 號），請立即前往診間門口報到。`,
    });

    saveState(state);
    broadcastPublicQueueUpdate();
    res.json({ dashboard: buildIntranetDashboard() });
  });

  app.post('/api/intranet/rooms/:roomCode/status', requireIntranetAuth, (req, res) => {
    const roomCode = decodeURIComponent(req.params.roomCode);
    const nextStatus = sanitizePlainText(req.body?.status, 16) as RoomStatus;
    const runtime = state.rooms[roomCode];
    if (!runtime || !['open', 'paused', 'closed'].includes(nextStatus)) {
      res.status(400).json({ error: '無效的診間狀態。' });
      return;
    }

    runtime.roomStatus = nextStatus;
    runtime.updatedAt = new Date().toISOString();
    appendAudit(
      'ONE_WAY_RELAY',
      'info',
      `${roomCode} 狀態變更為 ${nextStatus === 'open' ? '看診中' : nextStatus === 'paused' ? '暫停叫號' : '已結束掛號'}`,
      '已單向更新外網 DMZ 診間燈號狀態。'
    );
    saveState(state);
    broadcastPublicQueueUpdate();
    res.json({ dashboard: buildIntranetDashboard() });
  });

  app.post('/api/intranet/notifications/resend', requireIntranetAuth, async (req, res) => {
    const ticketId = sanitizePlainText(req.body?.ticketId, 64);
    const ticket = state.tickets.find((t) => t.id === ticketId);
    if (!ticket) {
      res.status(404).json({ error: '找不到指定預約紀錄。' });
      return;
    }

    const doc = DOCTOR_MAP.get(ticket.doctorId)!;
    const dept = DEPARTMENT_MAP.get(ticket.departmentId)!;
    const runtime = state.rooms[ticket.roomCode];
    const currentNum = runtime ? runtime.currentNumber : 0;

    await dispatchNotification({
      ticket,
      type: 'approaching_turn',
      subject: `神農皮膚科診所候診進度提醒｜${dept.name} ${doc.roomCode}`,
      body: `${maskName(ticket.patientName)} 您好，提醒您 ${doc.roomCode}（${doc.name}醫師）目前看診至第 ${currentNum} 號，您的號碼為第 ${ticket.queueNumber} 號（代碼 ${ticket.bookingCode}），請留意報到時間。`,
    });

    saveState(state);
    res.json({ dashboard: buildIntranetDashboard() });
  });

  // =========================================================================
  // VITE / STATIC FRONTEND SERVING
  // =========================================================================

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Shennong Dermatology Clinic Smart Registration server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
