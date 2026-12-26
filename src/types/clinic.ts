export type ClinicSession = 'morning' | 'afternoon' | 'evening';

export type RoomStatus = 'open' | 'paused' | 'closed';

export type VisitType = 'first_visit' | 'return_visit';

export type NotificationChannel = 'line' | 'sms' | 'email';

export type TicketStatus =
  | 'waiting'
  | 'in_consultation'
  | 'completed'
  | 'skipped'
  | 'cancelled';

export type SyncStatus = 'buffered_in_dmz' | 'synced_to_intranet';

export interface DepartmentInfo {
  id: string;
  name: string;
  englishName: string;
  description: string;
  floor: string;
}

export interface DoctorInfo {
  id: string;
  name: string;
  title: string;
  departmentId: string;
  roomCode: string;
  specialties: string[];
  experience: string;
  education: string;
  avgMinutesPerPatient: number;
  maxCapacityPerSession: number;
  sessions: ClinicSession[];
  monogram: string;
}

/**
 * De-identified public room progress exposed through the DMZ Gateway.
 * Contains strictly numeric queue progress and schedule metadata — zero patient PII.
 */
export interface PublicRoomProgress {
  roomCode: string;
  departmentId: string;
  departmentName: string;
  doctorId: string;
  doctorName: string;
  doctorTitle: string;
  session: ClinicSession;
  sessionLabel: string;
  sessionHours: string;
  roomStatus: RoomStatus;
  currentNumber: number;
  lastRegisteredNumber: number;
  waitingCount: number;
  maxCapacity: number;
  estimatedWaitMinutes: number;
  avgMinutesPerPatient: number;
  nextAvailableNumber: number;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  bookingCode: string;
  type: 'booking_confirmed' | 'approaching_turn' | 'booking_cancelled' | 'recall_notice';
  channel: NotificationChannel;
  maskedRecipient: string;
  subject: string;
  body: string;
  sentAt: string;
  deliveryStatus: 'delivered' | 'webhook_dispatched';
}

export interface PublicTicketReceipt {
  bookingCode: string;
  departmentName: string;
  doctorName: string;
  roomCode: string;
  visitDate: string;
  session: ClinicSession;
  sessionLabel: string;
  queueNumber: number;
  currentRoomNumber: number;
  aheadCount: number;
  estimatedWaitMinutes: number;
  visitType: VisitType;
  maskedPatientName: string;
  maskedPhone: string;
  status: TicketStatus;
  syncStatus: SyncStatus;
  payloadHashPrefix: string;
  createdAt: string;
  notifications: NotificationRecord[];
}

export interface BookingRequestPayload {
  departmentId: string;
  doctorId: string;
  visitDate: string;
  session: ClinicSession;
  patientName: string;
  phone: string;
  nationalIdLast4: string;
  visitType: VisitType;
  notifyChannel: NotificationChannel;
  notifyEmail?: string;
  symptomsNote?: string;
}

export interface IntranetTicketView {
  id: string;
  bookingCode: string;
  roomCode: string;
  departmentId: string;
  departmentName: string;
  doctorId: string;
  doctorName: string;
  visitDate: string;
  session: ClinicSession;
  queueNumber: number;
  patientName: string;
  maskedPhone: string;
  nationalIdLast4: string;
  visitType: VisitType;
  notifyChannel: NotificationChannel;
  symptomsNote: string;
  status: TicketStatus;
  syncStatus: SyncStatus;
  payloadHash: string;
  createdAt: string;
  syncedAt: string | null;
}

export interface SecurityAuditEvent {
  id: string;
  timestamp: string;
  zone: 'DMZ_GATEWAY' | 'ONE_WAY_RELAY' | 'INTRANET_AUTH' | 'NOTIFICATION_ENGINE';
  severity: 'info' | 'warning' | 'blocked';
  action: string;
  detail: string;
}

export interface IsolationSummary {
  dmzBufferedCount: number;
  intranetSyncedCount: number;
  totalNotificationsSent: number;
  blockedRequestCount: number;
  autoRelayPullEnabled: boolean;
  publicPiiFieldsExposed: 0;
  lastRelaySyncAt: string | null;
}

export interface IntranetDashboardData {
  rooms: PublicRoomProgress[];
  dmzBufferTickets: IntranetTicketView[];
  intranetTickets: IntranetTicketView[];
  notifications: NotificationRecord[];
  auditEvents: SecurityAuditEvent[];
  isolationSummary: IsolationSummary;
}
