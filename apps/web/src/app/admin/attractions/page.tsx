"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { ModalDialog } from "../../../components/ModalDialog";
import { useAccessibleFormValidation } from "../../../components/admin/useAccessibleFormValidation";
import { useLivePolling } from "../../../components/admin/useLivePolling";
import {
  AdminAttractionSummary,
  adminFetch,
} from "../../../lib/adminApi";
import { isAttractionVisible } from "../../../lib/featureFlags";

const PRESET_RIDE_IMAGES = [
  { id: "sqp-express", label: "SQP Express", url: "/assets/visitor/sqp-express.png" },
  { id: "adventure-ropes", label: "Adventure Ropes", url: "/assets/visitor/adventure-ropes.png" },
  { id: "wall-climbing", label: "Wall Climbing", url: "/assets/visitor/wall-climbing.png" },
].filter((item) => isAttractionVisible(item.id));

const RIDE_TYPES = [
  "Mini Train",
  "Rope Course",
  "Climbing",
  "Water Ride",
  "Animal Encounter",
  "Wahana Umum",
];

interface AttractionFormState {
  name: string;
  category: string;
  capacity: string;
  sessionDurationMin: string;
  openTime: string;
  closeTime: string;
  operationalStatus: "BUKA" | "JEDA" | "TUTUP";
  imageUrl: string;
}

const EMPTY_FORM: AttractionFormState = {
  name: "",
  category: "",
  capacity: "100",
  sessionDurationMin: "10",
  openTime: "08:00",
  closeTime: "18:00",
  operationalStatus: "BUKA",
  imageUrl: "/assets/visitor/sqp-express.png",
};

export default function AttractionsPage() {
  const [attractions, setAttractions] = useState<AdminAttractionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<AdminAttractionSummary | null>(null);
  const [detailTargetId, setDetailTargetId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminAttractionSummary | null>(null);
  const [form, setForm] = useState<AttractionFormState>(EMPTY_FORM);
  const detailTarget = attractions.find((a) => a.id === detailTargetId) ?? null;

  const addFormRef = useRef<HTMLFormElement | null>(null);
  const editFormRef = useRef<HTMLFormElement | null>(null);
  useAccessibleFormValidation(addFormRef, addOpen);
  useAccessibleFormValidation(editFormRef, editTarget?.id ?? null);

  const loadAttractions = useCallback(async () => {
    const res = await adminFetch<{ attractions: AdminAttractionSummary[] }>(
      "/api/admin/attractions"
    );
    setLoading(false);
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal memuat data wahana.");
      return;
    }
    setError("");
    setAttractions(res.data.attractions);
  }, []);

  useLivePolling(loadAttractions, 2500);

  function openAddModal() {
    setForm(EMPTY_FORM);
    setError("");
    setAddOpen(true);
  }

  function openEditModal(a: AdminAttractionSummary) {
    setDetailTargetId(null);
    setError("");
    setForm({
      name: a.name,
      category: a.category,
      capacity: String(a.capacity ?? 100),
      sessionDurationMin: String(a.sessionDurationMin ?? 10),
      openTime: a.openTime ?? "08:00",
      closeTime: a.closeTime ?? "18:00",
      operationalStatus: a.operationalStatus,
      imageUrl: a.imageUrl ?? "/assets/visitor/sqp-express.png",
    });
    setEditTarget(a);
  }

  async function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!addFormRef.current?.checkValidity()) {
      addFormRef.current?.reportValidity();
      return;
    }
    setSubmitting(true);
    const res = await adminFetch<{ attraction: AdminAttractionSummary }>(
      "/api/admin/attractions",
      {
        method: "POST",
        body: JSON.stringify({
          name: form.name.trim(),
          category: form.category.trim(),
          capacity: Number(form.capacity),
          sessionDurationMin: Number(form.sessionDurationMin),
          openTime: form.openTime,
          closeTime: form.closeTime,
          operationalStatus: form.operationalStatus,
          imageUrl: form.imageUrl,
        }),
      }
    );
    setSubmitting(false);
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal menambahkan wahana baru.");
      return;
    }
    setAddOpen(false);
    setFeedback(`Wahana "${res.data.attraction.name}" berhasil ditambahkan.`);
    void loadAttractions();
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    if (!editFormRef.current?.checkValidity()) {
      editFormRef.current?.reportValidity();
      return;
    }
    setSubmitting(true);
    const res = await adminFetch<{ attraction: AdminAttractionSummary }>(
      `/api/admin/attractions/${encodeURIComponent(editTarget.id)}/profile`,
      {
        method: "PATCH",
        body: JSON.stringify({
          name: form.name.trim(),
          category: form.category.trim(),
          capacity: Number(form.capacity),
          sessionDurationMin: Number(form.sessionDurationMin),
          openTime: form.openTime,
          closeTime: form.closeTime,
          operationalStatus: form.operationalStatus,
          imageUrl: form.imageUrl,
        }),
      }
    );
    setSubmitting(false);
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal menyimpan perubahan wahana.");
      return;
    }
    setEditTarget(null);
    setFeedback(`Perubahan pada wahana "${res.data.attraction.name}" telah disimpan.`);
    void loadAttractions();
  }

  async function handleDeleteAttraction() {
    if (!deleteTarget) return;
    setSubmitting(true);
    const res = await adminFetch<{ ok: boolean }>(
      `/api/admin/attractions/${encodeURIComponent(deleteTarget.id)}`,
      { method: "DELETE" }
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || "Gagal menghapus wahana.");
      setDeleteTarget(null);
      return;
    }
    const deletedName = deleteTarget.name;
    setDeleteTarget(null);
    setDetailTargetId(null);
    setFeedback(`Wahana "${deletedName}" telah dihapus.`);
    void loadAttractions();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-[#111B31]">Manajemen Wahana</h1>
          <p className="mt-1 text-sm text-[#5B6B82]">
            Kelola data wahana, kapasitas antrean, jam operasional, dan konfigurasi sesi.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="cursor-pointer rounded-xl bg-[#4D8B45] px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-[#3F783B]"
        >
          + Tambah Wahana
        </button>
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

      {loading ? (
        <div className="rounded-2xl border border-[#E4E8EE] bg-white p-6 text-sm text-[#5B6B82]">
          Memuat daftar wahana...
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {attractions.map((a) => {
            const statusPill =
              a.operationalStatus === "BUKA"
                ? { text: "● Aktif", cls: "bg-[#DCFCE7] text-[#166534]" }
                : a.operationalStatus === "JEDA"
                  ? { text: "● Dijeda", cls: "bg-[#FEF3C7] text-[#92400E]" }
                  : { text: "● Tutup", cls: "bg-[#FEE2E2] text-[#991B1B]" };

            return (
              <article
                key={a.id}
                className="overflow-hidden rounded-[14px] border border-[#E1E8F0] bg-white shadow-xs transition hover:shadow-md"
              >
                <div className="relative h-44 w-full bg-[#E8EFD9]">
                  <Image
                    src={a.imageUrl || "/assets/visitor/sqp-express.png"}
                    alt={a.name}
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover"
                  />
                  <span
                    className={`absolute top-3 right-3 rounded-full px-3 py-1 text-xs font-bold shadow-xs ${statusPill.cls}`}
                  >
                    {statusPill.text}
                  </span>
                </div>

                <div className="p-5">
                  <h2 className="text-xl font-extrabold text-[#111B31]">{a.name}</h2>

                  <dl className="mt-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <dt className="text-[#5B6B82]">Jenis Wahana</dt>
                      <dd className="font-bold text-[#111B31]">{a.category}</dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-[#5B6B82]">Kapasitas Antrean</dt>
                      <dd className="font-bold text-[#111B31]">
                        {a.capacity ?? 100} Orang
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-[#5B6B82]">Jam Operasional</dt>
                      <dd className="font-bold text-[#111B31]">
                        {a.openTime ?? "08:00"} – {a.closeTime ?? "18:00"}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-[#EDF1F7] pt-4">
                    <button
                      type="button"
                      onClick={() => openEditModal(a)}
                      className="cursor-pointer rounded-xl border border-[#DCE4D8] bg-white px-3 py-2 text-xs font-bold text-[#111B31] hover:bg-[#F4F6F9]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTargetId(a.id)}
                      className="cursor-pointer rounded-xl bg-[#4D8B45] px-3 py-2 text-xs font-bold text-white hover:bg-[#3F783B]"
                    >
                      Lihat Detail
                    </button>
                  </div>

                  {a.isCore ? (
                    <Link
                      href={`/admin/attractions/${a.id}`}
                      className="mt-2.5 block text-center text-xs font-bold text-[#0D8078] hover:underline"
                    >
                      Buka Konsol Operasional 5-Tab →
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(a)}
                      className="mt-2.5 w-full cursor-pointer rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-[#C94B3C] hover:bg-red-100"
                    >
                      Hapus Wahana
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal 1: Tambah Wahana (Figma 245:11372) */}
      <ModalDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        ariaLabelledBy="add-wahana-title"
        closedBy="any"
      >
        <div className="w-[490px] max-w-full rounded-2xl bg-white p-6 shadow-2xl">
          <div className="border-b border-[#E4E8EE] pb-4">
            <h1 id="add-wahana-title" className="text-xl font-extrabold text-[#111B31]">
              Tambah Wahana
            </h1>
            <p className="mt-1 text-xs text-[#5B6B82]">
              Tambahkan wahana baru ke dalam sistem antrean.
            </p>
          </div>

          <form ref={addFormRef} onSubmit={(e) => void handleAddSubmit(e)} className="mt-5 space-y-4">
            <div>
              <label htmlFor="add-w-name" className="block text-xs font-bold text-[#111B31]">
                Nama Wahana *
              </label>
              <span id="add-w-name-hint" className="mb-1 block text-[11px] text-[#5B6B82]">
                Contoh: Flying Fox atau Wall Climbing
              </span>
              <input
                id="add-w-name"
                type="text"
                required
                minLength={2}
                autoFocus
                aria-describedby="add-w-name-hint"
                data-error="add-w-name-err"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Contoh: Wall Climbing"
                className="sqp-field-input w-full rounded-xl border border-[#DCE4D8] px-3.5 py-2.5 text-sm"
              />
              <span id="add-w-name-err" className="sqp-field-error">
                Nama wahana wajib diisi minimal 2 karakter.
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="add-w-cat" className="block text-xs font-bold text-[#111B31]">
                  Jenis Wahana *
                </label>
                <select
                  id="add-w-cat"
                  required
                  data-error="add-w-cat-err"
                  value={form.category}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                  className="sqp-field-input mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5 text-sm"
                >
                  <option value="">Pilih Jenis Wahana</option>
                  {RIDE_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {rt}
                    </option>
                  ))}
                </select>
                <span id="add-w-cat-err" className="sqp-field-error">
                  Pilih jenis wahana terlebih dahulu.
                </span>
              </div>

              <div>
                <label htmlFor="add-w-status" className="block text-xs font-bold text-[#111B31]">
                  Status Wahana *
                </label>
                <select
                  id="add-w-status"
                  value={form.operationalStatus}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      operationalStatus: e.target.value as "BUKA" | "JEDA" | "TUTUP",
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5 text-sm"
                >
                  <option value="BUKA">Beroperasi (Aktif)</option>
                  <option value="JEDA">Dijeda</option>
                  <option value="TUTUP">Tutup</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="add-w-cap" className="block text-xs font-bold text-[#111B31]">
                  Kapasitas Antrean *
                </label>
                <input
                  id="add-w-cap"
                  type="number"
                  required
                  min={1}
                  max={5000}
                  data-error="add-w-cap-err"
                  value={form.capacity}
                  onChange={(e) => setForm((p) => ({ ...p, capacity: e.target.value }))}
                  className="sqp-field-input mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5 text-sm"
                />
                <span id="add-w-cap-err" className="sqp-field-error">
                  Kapasitas harus antara 1 – 5000.
                </span>
              </div>

              <div>
                <label htmlFor="add-w-dur" className="block text-xs font-bold text-[#111B31]">
                  Durasi per Sesi (Menit) *
                </label>
                <input
                  id="add-w-dur"
                  type="number"
                  required
                  min={1}
                  max={240}
                  data-error="add-w-dur-err"
                  value={form.sessionDurationMin}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, sessionDurationMin: e.target.value }))
                  }
                  className="sqp-field-input mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5 text-sm"
                />
                <span id="add-w-dur-err" className="sqp-field-error">
                  Durasi sesi minimal 1 menit.
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="add-w-open" className="block text-xs font-bold text-[#111B31]">
                  Jam Buka *
                </label>
                <input
                  id="add-w-open"
                  type="time"
                  required
                  value={form.openTime}
                  onChange={(e) => setForm((p) => ({ ...p, openTime: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="add-w-close" className="block text-xs font-bold text-[#111B31]">
                  Jam Tutup *
                </label>
                <input
                  id="add-w-close"
                  type="time"
                  required
                  value={form.closeTime}
                  onChange={(e) => setForm((p) => ({ ...p, closeTime: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="add-w-img" className="block text-xs font-bold text-[#111B31]">
                Gambar Wahana
              </label>
              <select
                id="add-w-img"
                value={form.imageUrl}
                onChange={(e) => setForm((p) => ({ ...p, imageUrl: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
              >
                {PRESET_RIDE_IMAGES.map((img) => (
                  <option key={img.url} value={img.url}>
                    {img.label}
                  </option>
                ))}
              </select>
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
                {submitting ? "Menyimpan..." : "Simpan Wahana"}
              </button>
            </div>
          </form>
        </div>
      </ModalDialog>

      {/* Modal 2: Edit Wahana (Figma 239:11188) */}
      <ModalDialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        ariaLabelledBy="edit-wahana-title"
        closedBy="any"
      >
        <div className="w-[490px] max-w-full rounded-2xl bg-white p-6 shadow-2xl">
          <div className="border-b border-[#E4E8EE] pb-4">
            <h1 id="edit-wahana-title" className="text-xl font-extrabold text-[#111B31]">
              Edit Wahana
            </h1>
            <p className="mt-1 text-xs text-[#5B6B82]">
              Ubah informasi dan konfigurasi wahana.
            </p>
          </div>

          <form ref={editFormRef} onSubmit={(e) => void handleEditSubmit(e)} className="mt-5 space-y-4">
            <div>
              <label htmlFor="edit-w-name" className="block text-xs font-bold text-[#111B31]">
                Nama Wahana *
              </label>
              <input
                id="edit-w-name"
                type="text"
                required
                minLength={2}
                autoFocus
                data-error="edit-w-name-err"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                className="sqp-field-input mt-1 w-full rounded-xl border border-[#DCE4D8] px-3.5 py-2.5 text-sm"
              />
              <span id="edit-w-name-err" className="sqp-field-error">
                Nama wahana wajib diisi.
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-w-cat" className="block text-xs font-bold text-[#111B31]">
                  Jenis Wahana *
                </label>
                <select
                  id="edit-w-cat"
                  required
                  value={form.category}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5 text-sm"
                >
                  {RIDE_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {rt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="edit-w-status" className="block text-xs font-bold text-[#111B31]">
                  Status Wahana *
                </label>
                <select
                  id="edit-w-status"
                  value={form.operationalStatus}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      operationalStatus: e.target.value as "BUKA" | "JEDA" | "TUTUP",
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5 text-sm"
                >
                  <option value="BUKA">Beroperasi (Aktif)</option>
                  <option value="JEDA">Dijeda</option>
                  <option value="TUTUP">Tutup</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-w-cap" className="block text-xs font-bold text-[#111B31]">
                  Kapasitas Antrean *
                </label>
                <input
                  id="edit-w-cap"
                  type="number"
                  required
                  min={1}
                  max={5000}
                  value={form.capacity}
                  onChange={(e) => setForm((p) => ({ ...p, capacity: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="edit-w-dur" className="block text-xs font-bold text-[#111B31]">
                  Durasi per Sesi (Menit) *
                </label>
                <input
                  id="edit-w-dur"
                  type="number"
                  required
                  min={1}
                  max={240}
                  value={form.sessionDurationMin}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, sessionDurationMin: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-w-open" className="block text-xs font-bold text-[#111B31]">
                  Jam Buka *
                </label>
                <input
                  id="edit-w-open"
                  type="time"
                  required
                  value={form.openTime}
                  onChange={(e) => setForm((p) => ({ ...p, openTime: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="edit-w-close" className="block text-xs font-bold text-[#111B31]">
                  Jam Tutup *
                </label>
                <input
                  id="edit-w-close"
                  type="time"
                  required
                  value={form.closeTime}
                  onChange={(e) => setForm((p) => ({ ...p, closeTime: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
                />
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

      {/* Modal 3: Detail Wahana (Figma 275:235) */}
      <ModalDialog
        open={Boolean(detailTarget)}
        onClose={() => setDetailTargetId(null)}
        ariaLabelledBy="detail-wahana-title"
        closedBy="any"
      >
        {detailTarget && (
          <div className="w-[520px] max-w-full rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#E4E8EE] pb-4">
              <div>
                <h1 id="detail-wahana-title" className="text-xl font-extrabold text-[#111B31]">
                  Detail Wahana — {detailTarget.name}
                </h1>
                <p className="mt-1 text-xs text-[#5B6B82]">
                  Informasi lengkap dan performa antrean wahana.
                </p>
              </div>
              <button
                type="button"
                autoFocus
                onClick={() => setDetailTargetId(null)}
                aria-label="Tutup detail wahana"
                className="cursor-pointer rounded-lg px-2 py-1 text-sm font-bold text-[#5B6B82] hover:bg-[#F4F6F9]"
              >
                ✕
              </button>
            </div>

            <dl className="mt-4 space-y-2 rounded-xl bg-[#F8FAFC] p-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-[#5B6B82]">Jenis Wahana</dt>
                <dd className="font-bold text-[#111B31]">: {detailTarget.category}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#5B6B82]">Kapasitas Antrean</dt>
                <dd className="font-bold text-[#111B31]">: {detailTarget.capacity ?? 100} Orang</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#5B6B82]">Durasi per Sesi</dt>
                <dd className="font-bold text-[#111B31]">
                  : {detailTarget.sessionDurationMin ?? 10} menit
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#5B6B82]">Jam Operasional</dt>
                <dd className="font-bold text-[#111B31]">
                  : {detailTarget.openTime ?? "08:00"} – {detailTarget.closeTime ?? "18:00"}
                </dd>
              </div>
            </dl>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-[#E4E8EE] p-3 text-center">
                <p className="text-[11px] font-semibold text-[#5B6B82]">Total Antrean</p>
                <p className="mt-1 text-xl font-extrabold text-[#111B31]">
                  {detailTarget.totalQueuedAllTime ?? detailTarget.waitingCount}
                </p>
              </div>
              <div className="rounded-xl border border-[#E4E8EE] p-3 text-center">
                <p className="text-[11px] font-semibold text-[#5B6B82]">Dilayani</p>
                <p className="mt-1 text-xl font-extrabold text-[#4D8B45]">
                  {detailTarget.totalServed ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-[#E4E8EE] p-3 text-center">
                <p className="text-[11px] font-semibold text-[#5B6B82]">Dibatalkan</p>
                <p className="mt-1 text-xl font-extrabold text-[#C94B3C]">
                  {detailTarget.totalCancelled ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-[#E4E8EE] p-3 text-center">
                <p className="text-[11px] font-semibold text-[#5B6B82]">Rata-rata Tunggu</p>
                <p className="mt-1 text-xl font-extrabold text-[#111B31]">
                  {detailTarget.estimatedWaitMinutes ?? 15} mnt
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-[#E4E8EE] pt-4">
              {!detailTarget.isCore && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailTarget;
                    setDetailTargetId(null);
                    setDeleteTarget(target);
                  }}
                  className="mr-auto cursor-pointer rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-[#C94B3C] hover:bg-red-100"
                >
                  Hapus Wahana
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailTargetId(null)}
                className="cursor-pointer rounded-xl border border-[#DCE4D8] bg-white px-4 py-2 text-sm font-bold text-[#5B6B82]"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => openEditModal(detailTarget)}
                className="cursor-pointer rounded-xl bg-[#4D8B45] px-4 py-2 text-sm font-bold text-white hover:bg-[#3F783B]"
              >
                Edit Wahana
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Modal 4: Hapus Wahana Confirmation */}
      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        ariaLabelledBy="delete-wahana-title"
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
                <h1 id="delete-wahana-title" className="text-xl font-extrabold text-[#111B31]">
                  Hapus Wahana
                </h1>
                <p className="text-xs text-[#5B6B82]">
                  Tindakan ini akan menghapus wahana dari daftar Super Admin.
                </p>
              </div>
            </div>

            <div className="py-6 text-center">
              <p className="text-lg font-extrabold text-[#111B31]">
                Yakin ingin menghapus wahana?
              </p>
              <p className="mt-2 text-sm text-[#5B6B82]">
                Wahana <strong>{deleteTarget.name}</strong> akan dihapus secara permanen dan tidak dapat dikembalikan.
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
                onClick={() => void handleDeleteAttraction()}
                className="cursor-pointer rounded-xl bg-[#C94B3C] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#b03c2e] disabled:opacity-60"
              >
                {submitting ? "Menghapus..." : "Hapus Wahana"}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
