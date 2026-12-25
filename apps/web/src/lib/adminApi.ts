export type AdminAttractionId = "sqp-express" | "adventure-ropes" | "wall-climbing";

export type QrCreationSource =
  | "POS_OCR"
  | "POS_MANUAL"
  | "BUNDLING_MANUAL"
  | "ADMIN_MANUAL";

export interface AdminProfile {
  id: string;
  username: string;
  email: string;
  fullName: string;
  employeeCode: string;
  role: "ADMIN";
  avatarUrl: string;
}

export interface AdminAttractionSummary {
  id: string;
  name: string;
  category: string;
  location: string;
  operationalStatus: "BUKA" | "JEDA" | "TUTUP";
  maxParticipantsCap: number;
  capacity?: number;
  occupancyPct?: number;
  sessionDurationMin?: number;
  openTime?: string;
  closeTime?: string;
  imageUrl?: string;
  isCore?: boolean;
  visitMode?: "OFF_PEAK" | "PEAK";
  globalVisitMode?: "PER_RIDE" | "PEAK" | "OFF_PEAK";
  effectiveVisitMode?: "OFF_PEAK" | "PEAK";
  activeBatchCapacity?: number;
  activeBatchDurationMin?: number;
  peakBatchCapacity?: number;
  peakBatchDurationMin?: number;
  offPeakBatchCapacity?: number;
  offPeakBatchDurationMin?: number;
  capMode: string;
  activeBatchCode: string;
  nextBatchCode: string;
  waitingCount: number;
  calledCount: number;
  activeStaffCount?: number;
  estimatedWaitMinutes?: number;
  conditionLabel?: string;
  totalServed?: number;
  totalCancelled?: number;
  totalQueuedAllTime?: number;
  issuedQrCount: number;
  availableQrCount: number;
  claimedQrCount: number;
  freePassCount: number;
}

export interface AdminActivityLogItem {
  id: string;
  attractionId?: string;
  attractionName?: string;
  category: string;
  referenceCode: string;
  summary: string;
  statusBadge: string;
  staffUsername: string;
  createdAt: string;
}

export interface AdminIncidentItem {
  id: string;
  attractionId: string;
  attractionName?: string;
  referenceNumber: string;
  incidentType: string;
  staffNotes: string;
  status: string;
  staffUsername: string;
  createdAt: string;
  resolvedAt: string | null;
}

export interface AdminTicketingPolicy {
  timeBasedTicketingEnabled: boolean;
  isPastParkClose: boolean;
  clockPastParkClose: boolean;
  parkCloseTimeWib: string;
  updatedAt: string;
}

export interface AdminWeatherPolicy {
  adventureRopesRainSuspended: boolean;
  rainWarningMessageId: string;
  rainWarningMessageEn: string;
  updatedAt: string;
}

export interface AdminHourlyTrendPoint {
  hour: string;
  sqpExpress: number;
  adventureRopes: number;
  wallClimbing: number;
  total: number;
}

export interface AdminVisitModePolicy {
  globalMode: "PER_RIDE" | "PEAK" | "OFF_PEAK";
  defaultPeakCapacity: number;
  defaultPeakDurationMin: number;
  updatedAt: string;
}

export interface AdminShiftPolicy {
  autoClockOutEnabled: boolean;
  idleTimeoutMinutes: number;
  shiftCutoffTimesWib: string[];
  enforceParkCloseCutoff: boolean;
  updatedAt: string;
  updatedByStaffId: string | null;
}

export interface AdminSignOutAlert {
  id: string;
  category?: string;
  staffName: string;
  staffUsername: string;
  attractionId: string;
  attractionName: string;
  summary: string;
  createdAt: string;
}

export interface AdminDashboardResponse {
  stats: {
    ticketsToday: number;
    activeQueueTotal: number;
    completedToday: number;
    cancelledToday?: number;
    pendingIncidents: number;
    activeGuestSessions: number;
    avgWaitMinutes?: number;
    activeAttractionsCount?: number;
    pausedAttractionsCount?: number;
  };
  hourlyTrend?: AdminHourlyTrendPoint[];
  hasLiveTrendData?: boolean;
  ticketingPolicy?: AdminTicketingPolicy;
  weatherPolicy?: AdminWeatherPolicy;
  visitModePolicy?: AdminVisitModePolicy;
  attractions: AdminAttractionSummary[];
  unreadSignOutAlerts?: AdminSignOutAlert[];
  recentActivities: AdminActivityLogItem[];
}

export interface AdminOperationalActivityRow {
  id: string;
  createdAt: string;
  staffName: string;
  staffUsername: string;
  category: string;
  attractionId: string;
  attractionName: string;
  referenceCode: string;
  detail: string;
  statusBadge: string;
}

export interface AdminTicketInputActivityRow {
  id: string;
  createdAt: string;
  staffName: string;
  attractionId: string;
  attractionName: string;
  bundlingName?: string | null;
  creationSource?: QrCreationSource;
  activityLabel: string;
  detail: string;
  statusBadge: string;
}

export interface AdminActivitiesResponse {
  operationalLogs: AdminOperationalActivityRow[];
  ticketInputLogs: AdminTicketInputActivityRow[];
}

export interface AdminStaffMember {
  id: string;
  username: string;
  email: string;
  fullName: string;
  employeeCode: string;
  assignedAttractionId: string;
  assignedAttractionName: string;
  isActive: boolean;
  mustChangePassword?: boolean;
  createdAt: string;
}

export interface AdminQueueEntryItem {
  id: string;
  attractionId: AdminAttractionId;
  batchCode: string;
  ticketNumber: string;
  participantName: string;
  partySize: number;
  status: "QUEUED" | "CALLED" | "COMPLETED" | "MISSED";
  createdAt: string;
}

export interface AdminQrTicketItem {
  id: string;
  claimCode: string;
  posReceiptNumber: string;
  bundlingName?: string | null;
  creationSource?: QrCreationSource;
  attractionId: string;
  attractionName: string;
  adultCount: number;
  childCount: number;
  totalParticipants: number;
  status: string;
  issuedByWorker: string;
  createdAt: string;
  expiresAt: string | null;
}

export interface AdminVisitorTicketItem {
  id: string;
  receiptId: string;
  claimCode: string | null;
  bundlingName?: string | null;
  creationSource?: QrCreationSource;
  attractionId: string;
  attractionName: string;
  holderName: string;
  membersLabel: string;
  queueStatus: string;
  queuePosition: string;
  validDateLine1: string;
  createdAt: string;
}

export async function adminFetch<T>(
  path: string,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  try {
    const res = await fetch(path, {
      credentials: "include",
      cache: "no-store",
      ...init,
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
    });
    const json = (await res.json().catch(() => null)) as
      | (T & { error?: string })
      | null;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: json,
        error: json?.error || `Permintaan gagal (${res.status}).`,
      };
    }
    return { ok: true, status: res.status, data: json };
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: "Tidak dapat terhubung ke server API.",
    };
  }
}

export function formatRideStatusLabel(status: string): "Buka" | "Jeda" | "Tutup" {
  if (status === "JEDA") return "Jeda";
  if (status === "TUTUP") return "Tutup";
  return "Buka";
}

export function formatCreationSourceMeta(source?: string | null): {
  label: string;
  badgeClass: string;
} {
  if (source === "POS_OCR") {
    return {
      label: "Struk POS (OCR)",
      badgeClass: "bg-[#DCFCE7] text-[#166534]",
    };
  }
  if (source === "BUNDLING_MANUAL") {
    return {
      label: "Manual Bundling",
      badgeClass: "bg-purple-100 text-purple-900",
    };
  }
  if (source === "ADMIN_MANUAL") {
    return {
      label: "Manual Superadmin",
      badgeClass: "bg-slate-100 text-slate-700",
    };
  }
  return {
    label: "Input Manual POS",
    badgeClass: "bg-orange-100 text-orange-900",
  };
}

export function formatTimeWib(iso: string): string {
  try {
    return new Date(iso).toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): void {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  const csvContent = `\uFEFF${lines.join("\r\n")}`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
