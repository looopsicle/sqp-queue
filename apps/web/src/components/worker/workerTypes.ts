import { AttractionId } from "../../data/visitorData";

export type WorkerNavTab =
  | "beranda"
  | "buat-tiket"
  | "monitoring"
  | "pemeriksaan"
  | "riwayat";

export type WorkerBuatTiketSubView = "scan" | "manual" | "result" | "edit" | "daftar";

export type WorkerPemeriksaanSubView = "checklist" | "kendala";

export type WorkerReceiptMode = "pos" | "bundling";

export interface BundlingPreset {
  label: string;
  adults: number;
  children: number;
}

export const BUNDLING_OPTIONS: BundlingPreset[] = [
  { label: "Bundling Keluarga (2 Dewasa + 2 Anak)", adults: 2, children: 2 },
  { label: "Bundling Duo Seru (2 Dewasa + 0 Anak)", adults: 2, children: 0 },
  { label: "Bundling Sahabat Kecil (1 Dewasa + 2 Anak)", adults: 1, children: 2 },
];

export const EDIT_REASON_CATEGORIES: string[] = [
  "Salah input jumlah peserta",
  "Koreksi sesuai struk POS fisik",
  "Penambahan/pengurangan anggota rombongan",
  "Penyesuaian paket bundling",
];

export const INCIDENT_TYPE_OPTIONS: string[] = [
  "Jumlah peserta tidak sesuai",
  "Tiket sudah berstatus USED digunakan ulang",
  "Wahana / aktivitas pada tiket tidak sesuai",
  "Struk POS rusak atau tidak terbaca",
  "Pengunjung belum memiliki QR / tiket aktif",
];

export interface WorkerAttractionMeta {
  attractionLabel: string;
  headerBadgeLabel: string;
  formAttractionTitle: string;
  operationalSubtitle: string;
  workerAvatarSrc: string;
  canIssueQr: boolean;
}

/**
 * Maps the worker's role-locked ride ID to Figma 4:3 display strings & avatar.
 */
export function getWorkerAttractionMeta(
  attractionId: AttractionId
): WorkerAttractionMeta {
  if (attractionId === "sqp-express") {
    return {
      attractionLabel: "SQP Express",
      headerBadgeLabel: "SQP Express",
      formAttractionTitle: "SQP Express (Mini Train)",
      operationalSubtitle: "Operasional SQP Express · akses terkunci sesuai akun",
      workerAvatarSrc: "/assets/visitor/avatar-sqp-express.png",
      canIssueQr: true,
    };
  }
  if (attractionId === "adventure-ropes") {
    return {
      attractionLabel: "Adventure Rope",
      headerBadgeLabel: "Adventure Rope • Roll Glider",
      formAttractionTitle: "Roll Glider (Adventure Rope)",
      operationalSubtitle:
        "Operasional Roll Glider · akses terkunci sesuai akun",
      workerAvatarSrc: "/assets/visitor/avatar-adventure-ropes.png",
      canIssueQr: true,
    };
  }
  return {
    attractionLabel: "Wall Climbing",
    headerBadgeLabel: "Wall Climbing • Free Pass",
    formAttractionTitle: "Wall Climbing (Free Pass)",
    operationalSubtitle:
      "Operasional Wall Climbing Free Pass · akses terkunci sesuai akun",
    workerAvatarSrc: "/assets/visitor/ticket-wall-climbing.png",
    canIssueQr: false,
  };
}
