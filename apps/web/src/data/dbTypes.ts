import {
  AdventureRopesStationQueueId,
  AdventureRopesSubId,
  AttractionId,
  QueueStationId,
  RopesTicketScope,
  SubCourseQueueState,
  VisitorTicket,
} from "./visitorData";

export type {
  AdventureRopesStationQueueId,
  AdventureRopesSubId,
  QueueStationId,
  RopesTicketScope,
  SubCourseQueueState,
};

export interface DbAccountPublic {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phone: string;
  isGuest: boolean;
  createdAt: string;
  updatedAt: string;
  activeTicketCount: number;
  historyTicketCount: number;
}

export interface DbAccountRecord extends DbAccountPublic {
  passwordHash: string;
}

export interface DbVisitorTicket extends VisitorTicket {
  accountId: string;
  claimCode?: string;
  createdAt: string;
}

export type WorkerQrAttractionId = Extract<
  AttractionId,
  "sqp-express" | "adventure-ropes"
>;

export type WorkerQrStatus = "AVAILABLE" | "CLAIMED" | "EXPIRED";

export type QrCreationSource =
  | "POS_OCR"
  | "POS_MANUAL"
  | "BUNDLING_MANUAL"
  | "ADMIN_MANUAL";

export interface WorkerQrTicketRecord {
  id: string;
  claimCode: string;
  posReceiptNumber: string;
  attractionId: WorkerQrAttractionId;
  attractionName: string;
  activityName: "SQP Express" | "Roll Glider" | "Adventure Ropes" | "Roll Glider Only";
  bundlingName?: string;
  creationSource?: QrCreationSource;
  adultCount: number;
  childCount: number;
  totalParticipants: number;
  status: WorkerQrStatus;
  qrImageUrl?: string;
  claimUrl?: string;
  issuedByWorker: string;
  claimedByAccountId?: string;
  claimedByUsername?: string;
  createdAt: string;
  claimedAt?: string;
  expiresAt?: string;
  visitorQueueStatus?: string;
}

export type RideOperationalStatus = "BUKA" | "JEDA" | "TUTUP";

export interface RideOperationalSummary {
  attractionId: AttractionId;
  displayName: string;
  operationalStatus: RideOperationalStatus;
  activeBatchCode: string;
  updatedAt: string;
  waitingCount?: number;
  calledCount?: number;
  activeBatchCapacity?: number;
  activeBatchDurationMin?: number;
  estimatedWaitMinutes?: number;
  effectiveVisitMode?: "OFF_PEAK" | "PEAK";
  weatherSuspended?: boolean;
  weatherNotice?: string;
}

export interface StaffProfilePublic {
  id: string;
  username: string;
  email: string;
  fullName: string;
  employeeCode: string;
  assignedAttractionId: AttractionId;
  avatarUrl: string;
  mustChangePassword?: boolean;
}

export interface WorkerConfigPayload {
  staff: StaffProfilePublic;
  rideDisplayName: string;
  rideBadgeLabel: string;
  canIssueQr: boolean;
  capMode: "per-ride" | "flat-group";
  maxParticipantsCap: number;
  operationalStatus: RideOperationalStatus;
  activeBatchCode: string;
  parkCloseTimeWib: string;
  expiresAtIso: string;
  isPastParkClose: boolean;
  clockPastParkClose: boolean;
  timeBasedTicketingEnabled: boolean;
  adventureRopesRainSuspended: boolean;
  geminiAvailable: boolean;
  effectiveVisitMode?: "OFF_PEAK" | "PEAK";
  globalVisitMode?: "PER_RIDE" | "PEAK" | "OFF_PEAK";
  activeBatchCapacity?: number;
  activeBatchDurationMin?: number;
  peakBatchCapacity?: number;
  peakBatchDurationMin?: number;
  offPeakBatchCapacity?: number;
  offPeakBatchDurationMin?: number;
  availableAttractions?: Array<{
    id: AttractionId;
    displayName: string;
    badgeLabel: string;
    canIssueQr: boolean;
  }>;
  shiftWarning?: {
    autoClockOutEnabled: boolean;
    secondsRemaining: number | null;
    reason: "IDLE" | "SHIFT_CUTOFF" | "PARK_CLOSE" | null;
    nextCutoffLabelWib?: string;
  };
}

export interface WorkerQueueEntryRecord {
  id: string;
  attractionId: AttractionId;
  batchCode: string;
  ticketNumber: string;
  participantName: string;
  partySize: number;
  status: "QUEUED" | "CALLED" | "COMPLETED" | "MISSED";
  createdAt: string;
  calledAt?: string;
  completedAt?: string;
}

export interface WorkerQueueSnapshotPayload {
  operationalStatus: RideOperationalStatus;
  activeBatchCode: string;
  nextBatchCode: string;
  waitingBatchCount: number;
  calledCount: number;
  entries: WorkerQueueEntryRecord[];
  issuedQrCount: number;
  availableQrCount: number;
  claimedQrCount: number;
  expiredQrCount: number;
  freePassCount: number;
  stationId?: QueueStationId;
  ropesStations?: Record<
    AdventureRopesSubId,
    {
      stationId: AdventureRopesStationQueueId;
      label: string;
      prefix: string;
      activeBatchCode: string;
      nextBatchCode: string;
      waitingBatchCount: number;
      calledCount: number;
    }
  >;
}

export interface WorkerActivityRecord {
  id: string;
  attractionId: AttractionId;
  category:
    | "QR_ISSUED"
    | "QR_CLAIMED"
    | "TICKET_EDITED"
    | "QUEUE_STATUS"
    | "BATCH_EVENT"
    | "INCIDENT"
    | "STAFF_SIGNOUT"
    | "STAFF_LOGIN"
    | "STAFF_RIDE_SWITCH"
    | "STAFF_AUTO_CLOCKOUT"
    | "PASSWORD_CHANGED";
  referenceCode: string;
  summary: string;
  statusBadge: string;
  metadataJson?: string;
  createdAt: string;
}

export interface WorkerOcrResponse {
  ok: boolean;
  engine: "gemini-vision" | "paddle-ocr" | "tesseract-local" | "unreadable";
  fallbackToLocalOcr?: boolean;
  errorReason?: string;
  errorCode?: "UNREADABLE" | "CROSS_RIDE" | "DUPLICATE_RECEIPT" | "PAST_CLOSE";
  detectedAttractionId: AttractionId | "unknown";
  kiosk?: string;
  orderNumber?: string;
  orderRef?: string;
  timestamp?: string;
  adultCount?: number;
  childCount?: number;
  totalQuantity?: number;
  rollGliderCount?: number;
  ropeCourseCount?: number;
  bundlingDetected?: boolean;
  ignoredItems?: string[];
  totalAmount?: string;
  confidence: number;
  rawText?: string;
}

export type WorkerSimulationMode = "qr-only" | "claim-only" | "full-queue";
export type WorkerSimulationConcurrency = "sequential" | "parallel";

export interface WorkerSimulationReport {
  attractionId: AttractionId;
  mode: WorkerSimulationMode;
  concurrency: WorkerSimulationConcurrency;
  requested: number;
  succeededCount: number;
  failedCount: number;
  createdQrCount: number;
  claimedCount: number;
  queuedCount: number;
  totalDurationMs: number;
  minLatencyMs: number;
  avgLatencyMs: number;
  maxLatencyMs: number;
  throughputPerSec: number;
  sampleReferences: string[];
  errors: string[];
  timestampIso: string;
}

export interface WorkerSimulationResponse extends WorkerQueueSnapshotPayload {
  report: WorkerSimulationReport;
  qrs?: WorkerQrTicketRecord[];
}

