"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ModalDialog } from "../../../components/ModalDialog";
import { useAccessibleFormValidation } from "../../../components/admin/useAccessibleFormValidation";
import {
  AdminAttractionSummary,
  AdminShiftPolicy,
  AdminStaffMember,
  adminFetch,
  downloadCsvFile,
  formatTimeWib,
} from "../../../lib/adminApi";
import { isAttractionVisible } from "../../../lib/featureFlags";

interface AccountsResponse {
  registeredAccounts: {
    id: string;
    username: string;
    fullName: string;
    email: string;
    phone: string;
    activeTicketCount: number;
    historyTicketCount: number;
    createdAt: string;
  }[];
  guestSessions: {
    id: string;
    status: string;
    activeTicketCount: number;
    historyTicketCount: number;
    remainingHours: number;
    createdAt: string;
    lastActiveAt: string;
    expiresAt: string;
  }[];
}

interface StaffFormState {
  fullName: string;
  email: string;
  password: string;
  assignedAttractionId: string;
  isActive: boolean;
  mustChangePassword: boolean;
}

const EMPTY_STAFF_FORM: StaffFormState = {
  fullName: "",
  email: "",
  password: "",
  assignedAttractionId: "",
  isActive: true,
  mustChangePassword: true,
};

export default function AccountsPage() {
  const [tab, setTab] = useState<"staff" | "registered" | "guest">("staff");
  const [staffList, setStaffList] = useState<AdminStaffMember[]>([]);
  const [attractions, setAttractions] = useState<AdminAttractionSummary[]>([]);
  const [accountsData, setAccountsData] = useState<AccountsResponse | null>(null);

  const [searchQ, setSearchQ] = useState("");
  const [wahanaFilter, setWahanaFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [page, setPage] = useState(1);

  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<AdminStaffMember | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminStaffMember | null>(null);
  const [form, setForm] = useState<StaffFormState>(EMPTY_STAFF_FORM);

  // Shift Cutoff & Idle Auto-Clock-Out Policy
  const [shiftPolicy, setShiftPolicy] = useState<AdminShiftPolicy>({
    autoClockOutEnabled: true,
    idleTimeoutMinutes: 60,
    shiftCutoffTimesWib: [],
    enforceParkCloseCutoff: true,
    updatedAt: "",
    updatedByStaffId: null,
  });
  const [shiftCutoffsInput, setShiftCutoffsInput] = useState("");
  const [savingShiftPolicy, setSavingShiftPolicy] = useState(false);

  const addFormRef = useRef<HTMLFormElement | null>(null);
  const editFormRef = useRef<HTMLFormElement | null>(null);
  useAccessibleFormValidation(addFormRef, addOpen);
  useAccessibleFormValidation(editFormRef, editTarget?.id ?? null);

  const loadAll = useCallback(async () => {
    const staffParams = new URLSearchParams({
      attractionId: wahanaFilter,
      status: statusFilter,
    });
    if (searchQ.trim()) staffParams.set("q", searchQ.trim());

    const [staffRes, attrRes, accRes, policyRes] = await Promise.all([
      adminFetch<{ staff: AdminStaffMember[] }>(
        `/api/admin/staff?${staffParams.toString()}`
      ),
      adminFetch<{ attractions: AdminAttractionSummary[] }>("/api/admin/attractions"),
      adminFetch<AccountsResponse>("/api/admin/accounts"),
      adminFetch<AdminShiftPolicy>("/api/admin/settings/shift-policy"),
    ]);

    if (!staffRes.ok || !staffRes.data) {
      setError(staffRes.error || "Gagal memuat data petugas.");
    } else {
      setError("");
      setStaffList(staffRes.data.staff);
    }

    if (attrRes.ok && attrRes.data) {
      setAttractions(
        attrRes.data.attractions.filter((a) => isAttractionVisible(a.id))
      );
    }
    if (accRes.ok && accRes.data) {
      setAccountsData(accRes.data);
    }
    if (policyRes.ok && policyRes.data) {
      setShiftPolicy(policyRes.data);
      setShiftCutoffsInput(policyRes.data.shiftCutoffTimesWib.join(", "));
    }
  }, [wahanaFilter, statusFilter, searchQ]);

  async function handleSaveShiftPolicy(e: React.FormEvent) {
    e.preventDefault();
    setSavingShiftPolicy(true);
    setError("");
    const res = await adminFetch<AdminShiftPolicy>("/api/admin/settings/shift-policy", {
      method: "PATCH",
      body: JSON.stringify({
        autoClockOutEnabled: shiftPolicy.autoClockOutEnabled,
        idleTimeoutMinutes: shiftPolicy.idleTimeoutMinutes,
        shiftCutoffTimesWib: shiftCutoffsInput,
        enforceParkCloseCutoff: shiftPolicy.enforceParkCloseCutoff,
      }),
    });
    setSavingShiftPolicy(false);
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal menyimpan kebijakan shift petugas.");
      return;
    }
    setShiftPolicy(res.data);
    setShiftCutoffsInput(res.data.shiftCutoffTimesWib.join(", "));
    setFeedback("Kebijakan auto clock-out & batas shift petugas berhasil disimpan.");
  }

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadAll();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadAll]);

  function openAddStaff() {
    setForm({
      ...EMPTY_STAFF_FORM,
      assignedAttractionId: attractions[0]?.id ?? "sqp-express",
    });
    setError("");
    setAddOpen(true);
  }

  function openEditStaff(s: AdminStaffMember) {
    setError("");
    setForm({
      fullName: s.fullName,
      email: s.email,
      password: "",
      assignedAttractionId: s.assignedAttractionId,
      isActive: s.isActive,
      mustChangePassword: Boolean(s.mustChangePassword),
    });
    setEditTarget(s);
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!addFormRef.current?.checkValidity()) {
      addFormRef.current?.reportValidity();
      return;
    }
    setSubmitting(true);
    const res = await adminFetch<{ staff: AdminStaffMember }>("/api/admin/staff", {
      method: "POST",
      body: JSON.stringify(form),
    });
    setSubmitting(false);
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal menambahkan petugas baru.");
      return;
    }
    setAddOpen(false);
    setFeedback(`Akun petugas "${res.data.staff.fullName}" berhasil dibuat.`);
    void loadAll();
  }

  async function handleEditStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    if (!editFormRef.current?.checkValidity()) {
      editFormRef.current?.reportValidity();
      return;
    }
    setSubmitting(true);
    const res = await adminFetch<{ staff: AdminStaffMember }>(
      `/api/admin/staff/${encodeURIComponent(editTarget.id)}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          assignedAttractionId: form.assignedAttractionId,
          isActive: form.isActive,
          mustChangePassword: form.mustChangePassword,
          ...(form.password.trim() ? { password: form.password } : {}),
        }),
      }
    );
    setSubmitting(false);
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal menyimpan perubahan petugas.");
      return;
    }
    setEditTarget(null);
    setFeedback(`Data petugas "${res.data.staff.fullName}" berhasil diperbarui.`);
    void loadAll();
  }

  async function handleDeleteStaff() {
    if (!deleteTarget) return;
    setSubmitting(true);
    const res = await adminFetch<{ ok: boolean }>(
      `/api/admin/staff/${encodeURIComponent(deleteTarget.id)}`,
      { method: "DELETE" }
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || "Gagal menghapus akun petugas.");
      setDeleteTarget(null);
      return;
    }
    const deletedName = deleteTarget.fullName;
    setDeleteTarget(null);
    setFeedback(`Akun petugas "${deletedName}" telah dihapus.`);
    void loadAll();
  }

  const pageSize = 12;
  const totalPages = Math.max(1, Math.ceil(staffList.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedStaff = staffList.slice((safePage - 1) * pageSize, safePage * pageSize);

  function handleExportCsv() {
    const stamp = new Date().toISOString().slice(0, 10);
    if (tab === "staff") {
      downloadCsvFile(
        `sqp-akun-petugas-${stamp}.csv`,
        ["Kode", "Nama Lengkap", "Username", "Email", "Wahana", "Status", "Wajib Ganti Password"],
        staffList.map((s) => [
          s.employeeCode,
          s.fullName,
          s.username,
          s.email,
          s.assignedAttractionName,
          s.isActive ? "Aktif" : "Nonaktif",
          s.mustChangePassword ? "Ya" : "Tidak",
        ])
      );
      return;
    }
    if (tab === "registered") {
      downloadCsvFile(
        `sqp-akun-pengunjung-${stamp}.csv`,
        ["Nama", "Username", "Email", "Tiket Aktif", "Riwayat", "Terdaftar"],
        (accountsData?.registeredAccounts ?? []).map((a) => [
          a.fullName,
          a.username,
          a.email,
          a.activeTicketCount,
          a.historyTicketCount,
          formatTimeWib(a.createdAt),
        ])
      );
      return;
    }
    downloadCsvFile(
      `sqp-sesi-tamu-${stamp}.csv`,
      ["ID Sesi", "Status", "Tiket Aktif", "Sisa Jam", "Dibuat", "Kedaluwarsa"],
      (accountsData?.guestSessions ?? []).map((gs) => [
        gs.id,
        gs.status,
        gs.activeTicketCount,
        gs.remainingHours,
        formatTimeWib(gs.createdAt),
        formatTimeWib(gs.expiresAt),
      ])
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-[#111B31]">Manajemen Petugas</h1>
          <p className="mt-1 text-sm text-[#5B6B82]">
            Kelola akun dan akses petugas wahana, akun pengunjung terdaftar, serta sesi tamu 2 hari.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="cursor-pointer rounded-xl border border-[#DCE4D8] bg-white px-4 py-2.5 text-sm font-bold text-[#4D8B45] hover:bg-[#E8EFD9]"
          >
            Export CSV
          </button>
          {tab === "staff" && (
            <button
              type="button"
              onClick={openAddStaff}
              className="cursor-pointer rounded-xl bg-[#4D8B45] px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-[#3F783B]"
            >
              + Tambah Petugas
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <p role="status" className="rounded-xl bg-[#E8EFD9] p-3 text-sm font-semibold text-[#3F783B]">
          {feedback}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* Accessible Tabs */}
      <div className="border-b border-[#E4E8EE] bg-white px-4 pt-3 rounded-t-[14px]">
        <div role="tablist" aria-label="Kategori Akun" className="flex gap-6 overflow-x-auto">
          <button
            type="button"
            role="tab"
            id="tab-staff"
            aria-selected={tab === "staff"}
            onClick={() => setTab("staff")}
            className={`sqp-tab cursor-pointer pb-3 text-sm font-bold whitespace-nowrap ${
              tab === "staff" ? "text-[#4D8B45]" : "text-[#5B6B82]"
            }`}
          >
            Akun Petugas ({staffList.length})
          </button>
          <button
            type="button"
            role="tab"
            id="tab-registered"
            aria-selected={tab === "registered"}
            onClick={() => setTab("registered")}
            className={`sqp-tab cursor-pointer pb-3 text-sm font-bold whitespace-nowrap ${
              tab === "registered" ? "text-[#4D8B45]" : "text-[#5B6B82]"
            }`}
          >
            Akun Terdaftar ({accountsData?.registeredAccounts.length ?? 0})
          </button>
          <button
            type="button"
            role="tab"
            id="tab-guest"
            aria-selected={tab === "guest"}
            onClick={() => setTab("guest")}
            className={`sqp-tab cursor-pointer pb-3 text-sm font-bold whitespace-nowrap ${
              tab === "guest" ? "text-[#4D8B45]" : "text-[#5B6B82]"
            }`}
          >
            Sesi Tamu 2 Hari ({accountsData?.guestSessions.length ?? 0})
          </button>
        </div>
      </div>

      {tab === "staff" && (
        <form
          onSubmit={(e) => void handleSaveShiftPolicy(e)}
          className="rounded-[14px] border border-[#DCE6D5] bg-[#F6FAF3] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-[#183F2A]">
                Pengaturan Jam Shift & Auto Clock-Out Petugas
              </h2>
              <p className="text-xs text-[#5B6B82]">
                Otomatis mengeluarkan sesi petugas yang idle atau melewati jam akhir shift dan mengirim notifikasi ke Super Admin.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-[#183F2A] cursor-pointer">
              <input
                type="checkbox"
                checked={shiftPolicy.autoClockOutEnabled}
                onChange={(e) =>
                  setShiftPolicy((p) => ({
                    ...p,
                    autoClockOutEnabled: e.target.checked,
                  }))
                }
                className="accent-[#4D8B45] h-4 w-4"
              />
              Aktifkan Auto Clock-Out
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 items-end">
            <div>
              <label htmlFor="shift-idle-min" className="block text-xs font-bold text-[#5B6B82]">
                Batas Idle (menit)
              </label>
              <input
                id="shift-idle-min"
                type="number"
                min={5}
                max={480}
                value={shiftPolicy.idleTimeoutMinutes}
                onChange={(e) =>
                  setShiftPolicy((p) => ({
                    ...p,
                    idleTimeoutMinutes: Number(e.target.value) || 60,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-[#DCE4D8] bg-white px-3 py-2 text-sm font-semibold"
              />
            </div>
            <div>
              <label htmlFor="shift-cutoffs" className="block text-xs font-bold text-[#5B6B82]">
                Jam Akhir Shift WIB (pisah koma)
              </label>
              <input
                id="shift-cutoffs"
                type="text"
                value={shiftCutoffsInput}
                onChange={(e) => setShiftCutoffsInput(e.target.value)}
                placeholder="contoh: 13:00, 17:00"
                className="mt-1 w-full rounded-lg border border-[#DCE4D8] bg-white px-3 py-2 text-sm font-semibold"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#33445E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={shiftPolicy.enforceParkCloseCutoff}
                  onChange={(e) =>
                    setShiftPolicy((p) => ({
                      ...p,
                      enforceParkCloseCutoff: e.target.checked,
                    }))
                  }
                  className="accent-[#4D8B45]"
                />
                Ikuti jam tutup taman
              </label>
              <button
                type="submit"
                disabled={savingShiftPolicy}
                className="rounded-lg bg-[#4D8B45] hover:bg-[#3e7237] px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
              >
                {savingShiftPolicy ? "Menyimpan..." : "Simpan Kebijakan"}
              </button>
            </div>
          </div>
        </form>
      )}

      {tab === "staff" && (
        <div className="grid gap-3 rounded-[14px] border border-[#E4E8EE] bg-white p-4 sm:grid-cols-3">
          <div>
            <label htmlFor="stf-search" className="block text-xs font-bold text-[#5B6B82]">
              Cari Petugas / Email
            </label>
            <input
              id="stf-search"
              type="search"
              value={searchQ}
              onChange={(e) => {
                setSearchQ(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nama atau email..."
              className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="stf-wahana" className="block text-xs font-bold text-[#5B6B82]">
              Semua Wahana
            </label>
            <select
              id="stf-wahana"
              value={wahanaFilter}
              onChange={(e) => {
                setWahanaFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
            >
              <option value="all">Semua Wahana</option>
              {attractions.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="stf-status" className="block text-xs font-bold text-[#5B6B82]">
              Semua Status
            </label>
            <select
              id="stf-status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as "all" | "active" | "inactive");
                setPage(1);
              }}
              className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
            >
              <option value="all">Semua Status</option>
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
            </select>
          </div>
        </div>
      )}

      <div className="rounded-[14px] border border-[#E4E8EE] bg-white p-5 shadow-xs">
        {tab === "staff" && (
          <>
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="staff-table-caption"
              className="sqp-table-wrapper"
            >
              <table className="w-full text-left text-sm">
                <caption id="staff-table-caption" className="visually-hidden">
                  Daftar Akun Petugas Wahana SQP Park
                </caption>
                <thead className="bg-[#F8FAFC] text-xs font-bold uppercase text-[#5B6B82]">
                  <tr>
                    <th className="p-3">No</th>
                    <th className="p-3">Nama</th>
                    <th className="p-3">Email</th>
                    <th className="p-3">Wahana</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedStaff.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-sm text-[#5B6B82]">
                        Tidak ada petugas yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    pagedStaff.map((s, idx) => (
                      <tr key={s.id} className="border-t border-[#EDF1F7]">
                        <td data-label="No" className="p-3 font-semibold text-[#5B6B82]">
                          {(safePage - 1) * pageSize + idx + 1}
                        </td>
                        <td data-label="Nama" className="p-3 font-bold text-[#111B31]">
                          {s.fullName}
                          <span className="ml-2 font-mono text-[11px] font-normal text-[#5B6B82]">
                            ({s.username})
                          </span>
                        </td>
                        <td data-label="Email" className="p-3 text-[#33445E]">
                          {s.email}
                        </td>
                        <td data-label="Wahana" className="p-3 font-semibold text-[#111B31]">
                          {s.assignedAttractionName}
                        </td>
                        <td data-label="Status" className="p-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                s.isActive
                                  ? "bg-[#DCFCE7] text-[#166534]"
                                  : "bg-[#FEE2E2] text-[#991B1B]"
                              }`}
                            >
                              {s.isActive ? "Aktif" : "Nonaktif"}
                            </span>
                            {s.mustChangePassword && (
                              <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                                Wajib Ganti Password
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label="Aksi" className="p-3 text-right">
                          <div className="inline-flex gap-2">
                            <button
                              type="button"
                              onClick={() => openEditStaff(s)}
                              className="cursor-pointer rounded-lg border border-[#DCE4D8] bg-white px-3 py-1.5 text-xs font-bold text-[#111B31] hover:bg-[#F4F6F9]"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(s)}
                              className="cursor-pointer rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-[#C94B3C] hover:bg-red-100"
                            >
                              Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF1F7] pt-3 text-xs text-[#5B6B82]">
              <span>
                Menampilkan {pagedStaff.length === 0 ? 0 : (safePage - 1) * pageSize + 1} –{" "}
                {(safePage - 1) * pageSize + pagedStaff.length} dari {staffList.length} petugas
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="cursor-pointer rounded-lg border border-[#DCE4D8] px-3 py-1.5 font-bold disabled:opacity-40"
                >
                  Sebelumnya
                </button>
                <span className="px-2 font-bold text-[#111B31]">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="cursor-pointer rounded-lg border border-[#DCE4D8] px-3 py-1.5 font-bold disabled:opacity-40"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          </>
        )}

        {tab === "registered" && (
          <div
            tabIndex={0}
            role="region"
            aria-label="Akun Terdaftar Pengunjung"
            className="sqp-table-wrapper"
          >
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-bold uppercase text-[#5B6B82]">
                <tr>
                  <th className="p-3">Nama</th>
                  <th className="p-3">Username</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Tiket Aktif</th>
                  <th className="p-3">Riwayat</th>
                  <th className="p-3">Terdaftar</th>
                </tr>
              </thead>
              <tbody>
                {(accountsData?.registeredAccounts ?? []).map((a) => (
                  <tr key={a.id} className="border-t border-[#EDF1F7]">
                    <td data-label="Nama" className="p-3 font-semibold">{a.fullName}</td>
                    <td data-label="Username" className="p-3 font-mono text-xs">{a.username}</td>
                    <td data-label="Email" className="p-3">{a.email}</td>
                    <td data-label="Tiket Aktif" className="p-3 font-bold text-[#4D8B45]">
                      {a.activeTicketCount}
                    </td>
                    <td data-label="Riwayat" className="p-3">{a.historyTicketCount}</td>
                    <td data-label="Terdaftar" className="p-3 text-xs text-[#5B6B82]">
                      {formatTimeWib(a.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "guest" && (
          <div
            tabIndex={0}
            role="region"
            aria-label="Sesi Tamu 2 Hari"
            className="sqp-table-wrapper"
          >
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-bold uppercase text-[#5B6B82]">
                <tr>
                  <th className="p-3">ID Sesi</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Tiket Aktif</th>
                  <th className="p-3">Sisa Masa Berlaku</th>
                  <th className="p-3">Dibuat</th>
                  <th className="p-3">Kedaluwarsa (48j)</th>
                </tr>
              </thead>
              <tbody>
                {(accountsData?.guestSessions ?? []).map((gs) => (
                  <tr key={gs.id} className="border-t border-[#EDF1F7]">
                    <td data-label="ID Sesi" className="p-3 font-mono text-xs">
                      {gs.id.slice(0, 12)}…
                    </td>
                    <td data-label="Status" className="p-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          gs.status === "Aktif"
                            ? "bg-green-50 text-green-700"
                            : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {gs.status}
                      </span>
                    </td>
                    <td data-label="Tiket Aktif" className="p-3 font-bold">
                      {gs.activeTicketCount}
                    </td>
                    <td data-label="Sisa Masa Berlaku" className="p-3">
                      {gs.remainingHours} jam
                    </td>
                    <td data-label="Dibuat" className="p-3 text-xs text-[#5B6B82]">
                      {formatTimeWib(gs.createdAt)}
                    </td>
                    <td data-label="Kedaluwarsa" className="p-3 text-xs text-[#5B6B82]">
                      {formatTimeWib(gs.expiresAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal 1: Tambah Petugas (Figma 317:375) */}
      <ModalDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        ariaLabelledBy="add-staff-title"
        closedBy="any"
      >
        <div className="w-[468px] max-w-full rounded-2xl bg-white p-6 shadow-2xl">
          <div className="border-b border-[#E4E8EE] pb-4">
            <h1 id="add-staff-title" className="text-xl font-extrabold text-[#111B31]">
              Tambah Petugas
            </h1>
            <p className="mt-1 text-xs text-[#5B6B82]">
              Buat akun petugas baru dan atur aksesnya.
            </p>
          </div>

          <form ref={addFormRef} onSubmit={(e) => void handleAddStaff(e)} className="mt-5 space-y-4">
            <div>
              <label htmlFor="add-s-name" className="block text-xs font-bold text-[#111B31]">
                Nama Lengkap *
              </label>
              <input
                id="add-s-name"
                type="text"
                required
                minLength={2}
                autoFocus
                data-error="add-s-name-err"
                value={form.fullName}
                onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                placeholder="Masukkan nama lengkap"
                className="sqp-field-input mt-1 w-full rounded-xl border border-[#DCE4D8] px-3.5 py-2.5 text-sm"
              />
              <span id="add-s-name-err" className="sqp-field-error">
                Nama lengkap petugas wajib diisi.
              </span>
            </div>

            <div>
              <label htmlFor="add-s-email" className="block text-xs font-bold text-[#111B31]">
                Email *
              </label>
              <span id="add-s-email-hint" className="mb-1 block text-[11px] text-[#5B6B82]">
                Contoh: petugas@sqppark.local
              </span>
              <input
                id="add-s-email"
                type="email"
                required
                aria-describedby="add-s-email-hint"
                data-error="add-s-email-err"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="Contoh: petugas@gmail.com"
                className="sqp-field-input w-full rounded-xl border border-[#DCE4D8] px-3.5 py-2.5 text-sm"
              />
              <span id="add-s-email-err" className="sqp-field-error">
                Masukkan alamat email yang valid.
              </span>
            </div>

            <div>
              <label htmlFor="add-s-pass" className="block text-xs font-bold text-[#111B31]">
                Password *
              </label>
              <span id="add-s-pass-hint" className="mb-1 block text-[11px] text-[#5B6B82]">
                Minimal 6 karakter
              </span>
              <input
                id="add-s-pass"
                type="password"
                required
                minLength={6}
                aria-describedby="add-s-pass-hint"
                data-error="add-s-pass-err"
                value={form.password}
                onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                placeholder="••••••••"
                className="sqp-field-input w-full rounded-xl border border-[#DCE4D8] px-3.5 py-2.5 text-sm"
              />
              <span id="add-s-pass-err" className="sqp-field-error">
                Password minimal 6 karakter.
              </span>
            </div>

            <div>
              <label htmlFor="add-s-ride" className="block text-xs font-bold text-[#111B31]">
                Wahana Ditugaskan *
              </label>
              <select
                id="add-s-ride"
                required
                data-error="add-s-ride-err"
                value={form.assignedAttractionId}
                onChange={(e) =>
                  setForm((p) => ({ ...p, assignedAttractionId: e.target.value }))
                }
                className="sqp-field-input mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5 text-sm"
              >
                <option value="">Pilih Wahana</option>
                {attractions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <span id="add-s-ride-err" className="sqp-field-error">
                Pilih wahana penugasan petugas.
              </span>
            </div>

            <div>
              <span className="block text-xs font-bold text-[#111B31]">Status Akun *</span>
              <div className="mt-1.5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, isActive: true }))}
                  className={`cursor-pointer rounded-xl border px-3 py-2.5 text-sm font-bold ${
                    form.isActive
                      ? "border-[#4D8B45] bg-[#E8EFD9] text-[#183F2A]"
                      : "border-[#DCE4D8] bg-white text-[#5B6B82]"
                  }`}
                >
                  Aktif
                </button>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, isActive: false }))}
                  className={`cursor-pointer rounded-xl border px-3 py-2.5 text-sm font-bold ${
                    !form.isActive
                      ? "border-[#C94B3C] bg-red-50 text-[#C94B3C]"
                      : "border-[#DCE4D8] bg-white text-[#5B6B82]"
                  }`}
                >
                  Nonaktif
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-[#E4E8EE] pt-4">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="cursor-pointer rounded-xl border border-[#DCE4D8] bg-white px-4 py-2.5 text-sm font-bold text-[#5B6B82]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="cursor-pointer rounded-xl bg-[#4D8B45] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#3F783B] disabled:opacity-60"
              >
                {submitting ? "Menyimpan..." : "Simpan Petugas"}
              </button>
            </div>
          </form>
        </div>
      </ModalDialog>

      {/* Modal 2: Edit Petugas (Figma 324:435) */}
      <ModalDialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        ariaLabelledBy="edit-staff-title"
        closedBy="any"
      >
        <div className="w-[468px] max-w-full rounded-2xl bg-white p-6 shadow-2xl">
          <div className="border-b border-[#E4E8EE] pb-4">
            <h1 id="edit-staff-title" className="text-xl font-extrabold text-[#111B31]">
              Edit Petugas
            </h1>
            <p className="mt-1 text-xs text-[#5B6B82]">
              Ubah informasi, penugasan, dan status petugas.
            </p>
          </div>

          <form ref={editFormRef} onSubmit={(e) => void handleEditStaff(e)} className="mt-5 space-y-4">
            <div>
              <label htmlFor="edit-s-name" className="block text-xs font-bold text-[#111B31]">
                Nama Lengkap *
              </label>
              <input
                id="edit-s-name"
                type="text"
                required
                minLength={2}
                autoFocus
                data-error="edit-s-name-err"
                value={form.fullName}
                onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                className="sqp-field-input mt-1 w-full rounded-xl border border-[#DCE4D8] px-3.5 py-2.5 text-sm"
              />
              <span id="edit-s-name-err" className="sqp-field-error">
                Nama lengkap wajib diisi.
              </span>
            </div>

            <div>
              <label htmlFor="edit-s-email" className="block text-xs font-bold text-[#111B31]">
                Email *
              </label>
              <input
                id="edit-s-email"
                type="email"
                required
                data-error="edit-s-email-err"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                className="sqp-field-input mt-1 w-full rounded-xl border border-[#DCE4D8] px-3.5 py-2.5 text-sm"
              />
              <span id="edit-s-email-err" className="sqp-field-error">
                Masukkan email yang valid.
              </span>
            </div>

            <div>
              <label htmlFor="edit-s-pass" className="block text-xs font-bold text-[#111B31]">
                Password Baru (Opsional)
              </label>
              <span id="edit-s-pass-hint" className="mb-1 block text-[11px] text-[#5B6B82]">
                Kosongkan jika tidak ingin mengubah password
              </span>
              <input
                id="edit-s-pass"
                type="password"
                minLength={6}
                aria-describedby="edit-s-pass-hint"
                data-error="edit-s-pass-err"
                value={form.password}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((p) => ({
                    ...p,
                    password: val,
                    mustChangePassword: val.trim() ? true : p.mustChangePassword,
                  }));
                }}
                placeholder="Kosongkan jika tidak ingin mengubah"
                className="sqp-field-input w-full rounded-xl border border-[#DCE4D8] px-3.5 py-2.5 text-sm"
              />
              <span id="edit-s-pass-err" className="sqp-field-error">
                Password baru minimal 6 karakter.
              </span>
              <label className="mt-2.5 flex items-center gap-2 text-xs font-semibold text-[#33445E]">
                <input
                  type="checkbox"
                  checked={form.mustChangePassword}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, mustChangePassword: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-[#DCE4D8] accent-[#4D8B45]"
                />
                Wajibkan ganti password pada login berikutnya
              </label>
            </div>

            <div>
              <label htmlFor="edit-s-ride" className="block text-xs font-bold text-[#111B31]">
                Wahana Ditugaskan *
              </label>
              <select
                id="edit-s-ride"
                required
                value={form.assignedAttractionId}
                onChange={(e) =>
                  setForm((p) => ({ ...p, assignedAttractionId: e.target.value }))
                }
                className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5 text-sm"
              >
                {attractions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-bold text-[#111B31]">Status Akun *</span>
              <div className="mt-1.5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, isActive: true }))}
                  className={`cursor-pointer rounded-xl border px-3 py-2.5 text-sm font-bold ${
                    form.isActive
                      ? "border-[#4D8B45] bg-[#E8EFD9] text-[#183F2A]"
                      : "border-[#DCE4D8] bg-white text-[#5B6B82]"
                  }`}
                >
                  Aktif
                </button>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, isActive: false }))}
                  className={`cursor-pointer rounded-xl border px-3 py-2.5 text-sm font-bold ${
                    !form.isActive
                      ? "border-[#C94B3C] bg-red-50 text-[#C94B3C]"
                      : "border-[#DCE4D8] bg-white text-[#5B6B82]"
                  }`}
                >
                  Nonaktif
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-[#E4E8EE] pt-4">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="cursor-pointer rounded-xl border border-[#DCE4D8] bg-white px-4 py-2.5 text-sm font-bold text-[#5B6B82]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="cursor-pointer rounded-xl bg-[#4D8B45] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#3F783B] disabled:opacity-60"
              >
                {submitting ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        </div>
      </ModalDialog>

      {/* Modal 3: Hapus Petugas (Figma 346:153, autoFocus on Batal) */}
      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        ariaLabelledBy="delete-staff-title"
        closedBy="any"
      >
        {deleteTarget && (
          <div className="w-[468px] max-w-full rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-4 border-b border-[#E4E8EE] pb-4">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-red-50 text-[#C94B3C]">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-6 w-6">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0"
                  />
                </svg>
              </div>
              <div>
                <h1 id="delete-staff-title" className="text-xl font-extrabold text-[#111B31]">
                  Hapus Petugas
                </h1>
                <p className="text-xs text-[#5B6B82]">
                  Tindakan ini akan menghapus akun petugas secara permanen.
                </p>
              </div>
            </div>

            <div className="py-6 text-center">
              <p className="text-lg font-extrabold text-[#111B31]">
                Yakin ingin menghapus akun petugas?
              </p>
              <p className="mt-2 text-sm text-[#5B6B82]">
                Akun atas nama <strong>{deleteTarget.fullName}</strong> akan dihapus dan tidak dapat dikembalikan.
              </p>
            </div>

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                autoFocus
                onClick={() => setDeleteTarget(null)}
                className="cursor-pointer rounded-xl border border-[#DCE4D8] bg-white px-5 py-2.5 text-sm font-bold text-[#111B31] hover:bg-[#F4F6F9]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDeleteStaff()}
                className="cursor-pointer rounded-xl bg-[#C94B3C] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#b03c2e] disabled:opacity-60"
              >
                {submitting ? "Menghapus..." : "Hapus Akun"}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
