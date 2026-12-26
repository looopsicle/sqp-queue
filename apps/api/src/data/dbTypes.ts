export type AttractionId = "sqp-express" | "wall-climbing" | "adventure-ropes";

export type AdventureRopesSubId = "kiddy-rope" | "rope-course" | "roll-glider";

export type AdventureRopesStationQueueId =
  | "adventure-ropes:kiddy-rope"
  | "adventure-ropes:rope-course"
  | "adventure-ropes:roll-glider";

export type QueueStationId = AttractionId | AdventureRopesStationQueueId;

export type RopesTicketScope = "all-three" | "roll-glider-only";

export type TicketQueueStatus = "not_joined" | "in_queue" | "used";

export interface SubCourseQueueState {
  subActivityId: AdventureRopesSubId;
  stationQueueId: AdventureRopesStationQueueId;
  eligible: boolean;
  ineligibleReason?: string | undefined;
  defaultPartySize: number;
  maxPartySize: number;
  partySize: number;
  completed: boolean;
  queueStatus: TicketQueueStatus;
  queuePosition: string;
  queueNodes: string[];
  queueCallStatus?: "QUEUED" | "CALLED" | "COMPLETED" | "MISSED" | undefined;
  calledAt?: string | undefined;
  calledTicketNumber?: string | undefined;
  peopleAheadCount?: number | undefined;
  estimatedWaitMinutes?: number | undefined;
  estimatedBoardingClock?: string | undefined;
}

export interface VisitorTicket {
  id: string;
  receiptId: string;
  orderRef?: string | undefined;
  attractionId: AttractionId;
  attractionName: string;
  cardThumbImage: string;
  myTicketsIllustration: string;
  myTicketsBg: string;
  guestSummaryHome: string;
  guestSummaryMyTickets: string;
  holderName: string;
  membersLabel: string;
  validDateLine1: string;
  validDateLine2: string;
  includes: string[];
  queueStatus: TicketQueueStatus;
  queuePosition: string;
  queueNodes: string[];
  estimatedBoardingTime: string;
  joinedQueueAt: string;
  usedDateText?: string | undefined;
  usedAt?: string | undefined;
  completedSubActivities?: string[] | undefined;
  bundlingName?: string | undefined;
  estimatedWaitMinutes?: number | undefined;
  peopleAheadCount?: number | undefined;
  expiresAt?: string | undefined;
  isExpired?: boolean | undefined;
  workerQrTicketId?: string | undefined;
  queueCallStatus?: "QUEUED" | "CALLED" | "COMPLETED" | "MISSED" | undefined;
  calledAt?: string | undefined;
  calledTicketNumber?: string | undefined;
  adultCount?: number | undefined;
  childCount?: number | undefined;
  totalParticipants?: number | undefined;
  rollGliderCount?: number | undefined;
  ropeCourseCount?: number | undefined;
  estimatedBoardingClock?: string | undefined;
  ropesScope?: RopesTicketScope | undefined;
  subQueues?: Record<AdventureRopesSubId, SubCourseQueueState> | undefined;
}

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
  claimCode?: string | undefined;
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
  bundlingName?: string | undefined;
  creationSource?: QrCreationSource | undefined;
  adultCount: number;
  childCount: number;
  totalParticipants: number;
  status: WorkerQrStatus;
  qrImageUrl?: string | undefined;
  claimUrl?: string | undefined;
  issuedByWorker: string;
  claimedByAccountId?: string | undefined;
  claimedByUsername?: string | undefined;
  createdAt: string;
  claimedAt?: string | undefined;
  expiresAt?: string | undefined;
  visitorQueueStatus?: TicketQueueStatus | undefined;
}

export type RideOperationalStatus = "BUKA" | "JEDA" | "TUTUP";

export interface RideOperationalSummary {
  attractionId: AttractionId;
  displayName: string;
  operationalStatus: RideOperationalStatus;
  activeBatchCode: string;
  updatedAt: string;
  waitingCount?: number | undefined;
  calledCount?: number | undefined;
  activeBatchCapacity?: number | undefined;
  activeBatchDurationMin?: number | undefined;
  estimatedWaitMinutes?: number | undefined;
  effectiveVisitMode?: "OFF_PEAK" | "PEAK" | undefined;
  weatherSuspended?: boolean | undefined;
  weatherNotice?: string | undefined;
}

export interface StaffProfilePublic {
  id: string;
  username: string;
  email: string;
  fullName: string;
  employeeCode: string;
  assignedAttractionId: AttractionId;
  avatarUrl: string;
  mustChangePassword?: boolean | undefined;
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
  effectiveVisitMode?: "OFF_PEAK" | "PEAK" | undefined;
  globalVisitMode?: "PER_RIDE" | "PEAK" | "OFF_PEAK" | undefined;
  activeBatchCapacity?: number | undefined;
  activeBatchDurationMin?: number | undefined;
  peakBatchCapacity?: number | undefined;
  peakBatchDurationMin?: number | undefined;
  offPeakBatchCapacity?: number | undefined;
  offPeakBatchDurationMin?: number | undefined;
  availableAttractions?:
    | Array<{
        id: AttractionId;
        displayName: string;
        badgeLabel: string;
        canIssueQr: boolean;
      }>
    | undefined;
  shiftWarning?:
    | {
        autoClockOutEnabled: boolean;
        secondsRemaining: number | null;
        reason: "IDLE" | "SHIFT_CUTOFF" | "PARK_CLOSE" | null;
        nextCutoffLabelWib?: string | undefined;
      }
    | undefined;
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
  calledAt?: string | undefined;
  completedAt?: string | undefined;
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
  metadataJson?: string | undefined;
  createdAt: string;
}

export interface WorkerOcrResult {
  ok: boolean;
  engine: "gemini-vision" | "paddle-ocr" | "tesseract-local" | "unreadable";
  fallbackToLocalOcr?: boolean | undefined;
  errorReason?: string | undefined;
  errorCode?:
    | "UNREADABLE"
    | "CROSS_RIDE"
    | "DUPLICATE_RECEIPT"
    | "PAST_CLOSE"
    | undefined;
  detectedAttractionId: AttractionId | "unknown";
  kiosk?: string | undefined;
  orderNumber?: string | undefined;
  orderRef?: string | undefined;
  timestamp?: string | undefined;
  adultCount?: number | undefined;
  childCount?: number | undefined;
  totalQuantity?: number | undefined;
  rollGliderCount?: number | undefined;
  ropeCourseCount?: number | undefined;
  bundlingDetected?: boolean | undefined;
  ignoredItems?: string[] | undefined;
  totalAmount?: string | undefined;
  confidence: number;
  rawText?: string | undefined;
}

export const ATTRACTIONS_TICKET_META: Record<
  AttractionId,
  { ticketIllustration: string; ticketCardBg: string }
> = {
  "sqp-express": {
    ticketIllustration: "/assets/visitor/illus-train.png",
    ticketCardBg: "#FBE8A8",
  },
  "wall-climbing": {
    ticketIllustration: "/assets/visitor/illus-wall-climbing.png",
    ticketCardBg: "#E8EFD9",
  },
  "adventure-ropes": {
    ticketIllustration: "/assets/visitor/ropes-course-scene.png",
    ticketCardBg: "#DDE9A9",
  },
};

export const INITIAL_TICKETS: VisitorTicket[] = [
  {
    id: "tkt-wall-climbing",
    receiptId: "SQP261102103019",
    orderRef: "SQP-261102160236150UA",
    attractionId: "wall-climbing",
    attractionName: "Wall Climbing",
    cardThumbImage: "/assets/visitor/ticket-wall-climbing.png",
    myTicketsIllustration: "/assets/visitor/illus-wall-climbing.png",
    myTicketsBg: "#E8EFD9",
    guestSummaryHome: "1 Person",
    guestSummaryMyTickets: "1 Ticket • 1 Guest",
    holderName: "James",
    membersLabel: "1 Member",
    validDateLine1: "valid on 02 nov 2026",
    validDateLine2: "08.00 - 18.00",
    includes: [
      "1 climber admission",
      "Full safety harness & helmet rental",
      "1x Guided Wall Climbing Session",
      "Valid on Selected Date",
    ],
    queueStatus: "not_joined",
    queuePosition: "W1N05",
    queueNodes: ["W1N01", "W1N02", "W1N03", "W1N04", "YOU"],
    estimatedBoardingTime: "16:25",
    joinedQueueAt: "15.10",
  },
  {
    id: "tkt-adventure-ropes",
    receiptId: "SQP261101102913",
    orderRef: "SQP-261101161624942IF",
    attractionId: "adventure-ropes",
    attractionName: "Adventure Ropes",
    cardThumbImage: "/assets/visitor/adventure-ropes.png",
    myTicketsIllustration: "/assets/visitor/ropes-course-scene.png",
    myTicketsBg: "#DDE9A9",
    guestSummaryHome: "2 members",
    guestSummaryMyTickets: "1 Ticket • 2 Guest",
    holderName: "James",
    membersLabel: "2 Members",
    validDateLine1: "valid on 01 nov 2026",
    validDateLine2: "08.00 - 18.00",
    includes: [
      "2 guests admission",
      "Roll Glider Weekend Access",
      "Full protective gear included",
      "Valid on Selected Date",
    ],
    queueStatus: "not_joined",
    queuePosition: "R3N08",
    queueNodes: ["R3N04", "R3N05", "R3N06", "R3N07", "YOU"],
    estimatedBoardingTime: "16:40",
    joinedQueueAt: "15.20",
  },
  {
    id: "tkt-sqp-express",
    receiptId: "SQP261102103019",
    orderRef: "SQP-261102160236150UA",
    attractionId: "sqp-express",
    attractionName: "SQP Express",
    cardThumbImage: "/assets/visitor/ticket-sqp-express.png",
    myTicketsIllustration: "/assets/visitor/illus-train.png",
    myTicketsBg: "#FBE8A8",
    guestSummaryHome: "3 members",
    guestSummaryMyTickets: "1 Ticket • 3 Passengers",
    holderName: "James",
    membersLabel: "3 Members",
    validDateLine1: "valid on 02 nov 2026",
    validDateLine2: "08.00 - 18.00",
    includes: [
      "3 passengers (PROMO MINI TRAIN WEEKDAY)",
      "1x Train Ride per Passenger",
      "1 Round Trip on Designated Route",
      "Valid on Selected Date",
    ],
    queueStatus: "in_queue",
    queuePosition: "B2N10",
    queueNodes: ["B2N06", "B2N07", "B2N08", "B2N09", "YOU"],
    estimatedBoardingTime: "16:10",
    joinedQueueAt: "16.02",
  },
];

export const INITIAL_HISTORY_TICKETS: VisitorTicket[] = [
  {
    id: "hist-wall-climbing",
    receiptId: "SQP261025101102",
    attractionId: "wall-climbing",
    attractionName: "Wall Climbing",
    cardThumbImage: "/assets/visitor/ticket-wall-climbing.png",
    myTicketsIllustration: "/assets/visitor/ticket-wall-climbing.png",
    myTicketsBg: "#FFFFFF",
    guestSummaryHome: "1 Person",
    guestSummaryMyTickets: "1 Ticket • 1 Guest",
    holderName: "James",
    membersLabel: "1 Member",
    validDateLine1: "valid on 25 oct 2026",
    validDateLine2: "08.00 - 18.00",
    includes: ["1 climber admission", "Full safety harness & helmet rental"],
    queueStatus: "used",
    queuePosition: "W1N02",
    queueNodes: ["W1N01", "YOU"],
    estimatedBoardingTime: "10:30",
    joinedQueueAt: "10.10",
    usedDateText: "25 Oct 2026",
  },
  {
    id: "hist-adventure-ropes",
    receiptId: "SQP261025101102",
    attractionId: "adventure-ropes",
    attractionName: "Adventure Ropes",
    cardThumbImage: "/assets/visitor/adventure-ropes.png",
    myTicketsIllustration: "/assets/visitor/illus-ropes.svg",
    myTicketsBg: "#FFFFFF",
    guestSummaryHome: "3 Guests",
    guestSummaryMyTickets: "1 Ticket • 3 Guest",
    holderName: "James",
    membersLabel: "3 Members",
    validDateLine1: "valid on 25 oct 2026",
    validDateLine2: "08.00 - 18.00",
    includes: ["3 guests admission", "High Ropes & Roll Glider access"],
    queueStatus: "used",
    queuePosition: "R2N04",
    queueNodes: ["R2N03", "YOU"],
    estimatedBoardingTime: "13:15",
    joinedQueueAt: "12.50",
    usedDateText: "25 Oct 2026",
  },
  {
    id: "hist-sqp-express",
    receiptId: "SQP261025101102",
    attractionId: "sqp-express",
    attractionName: "SQP Express",
    cardThumbImage: "/assets/visitor/ticket-sqp-express.png",
    myTicketsIllustration: "/assets/visitor/illus-train.png",
    myTicketsBg: "#FFFFFF",
    guestSummaryHome: "5 Passengers",
    guestSummaryMyTickets: "1 Ticket • 5 Passengers",
    holderName: "James",
    membersLabel: "5 Members",
    validDateLine1: "valid on 25 oct 2026",
    validDateLine2: "08.00 - 18.00",
    includes: ["5 passengers", "1x Train Ride per Passenger"],
    queueStatus: "used",
    queuePosition: "B1N09",
    queueNodes: ["B1N08", "YOU"],
    estimatedBoardingTime: "15:40",
    joinedQueueAt: "15.15",
    usedDateText: "25 Oct 2026",
  },
];

export type WorkerSimulationMode = "qr-only" | "claim-only" | "full-queue";
export type WorkerSimulationConcurrency = "sequential" | "parallel";

export interface WorkerSimulationRequest {
  count?: number;
  mode?: WorkerSimulationMode;
  concurrency?: WorkerSimulationConcurrency;
}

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

