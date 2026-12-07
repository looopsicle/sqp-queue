"use client";

import { useCallback, useEffect, useState } from "react";
import { ADMIN_ATTRACTIONS } from "../../../data/adminData";
import {
  AdminQrTicketItem,
  AdminTicketingPolicy,
  AdminVisitorTicketItem,
  adminFetch,
  formatTimeWib,
} from "../../../lib/adminApi";

interface TicketsListResponse {
  ticketingPolicy?: AdminTicketingPolicy;
  qrTickets: AdminQrTicketItem[];
  visitorTickets: AdminVisitorTicketItem[];
}

export default function ManualTicketEntryPage() {
  const [holder, setHolder] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [orderRef, setOrderRef] = useState("");
  const [attraction, setAttraction] = useState(ADMIN_ATTRACTIONS[0].id);
  const [quantity, setQuantity] = useState("1");
  const [validDate, setValidDate] = useState("");
  const [notes, setNotes] = useState("");

  const [filterAttraction, setFilterAttraction] = useState("all");
  const [searchQ, setSearchQ] = useState("");
  const [qrTickets, setQrTickets] = useState<AdminQrTicketItem[]>([]);
  const [visitorTickets, setVisitorTickets] = useState<AdminVisitorTicketItem[]>([]);
  const [ticketingPolicy, setTicketingPolicy] =
    useState<AdminTicketingPolicy | null>(null);
  const [togglingPolicy, setTogglingPolicy] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadTickets = useCallback(async () => {
    const params = new URLSearchParams();
    if (filterAttraction !== "all") params.set("attractionId", filterAttraction);
    if (searchQ.trim()) params.set("q", searchQ.trim());

    const res = await adminFetch<TicketsListResponse>(
      `/api/admin/tickets?${params.toString()}`
    );
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal memuat daftar tiket.");
      return;
    }
    setQrTickets(res.data.qrTickets);
    setVisitorTickets(res.data.visitorTickets);
    if (res.data.ticketingPolicy) {
      setTicketingPolicy(res.data.ticketingPolicy);
    }
  }, [filterAttraction, searchQ]);

  async function toggleTimeBasedTicketing(enabled: boolean) {
    setTogglingPolicy(true);
    setError("");
    const res = await adminFetch<{ ticketingPolicy: AdminTicketingPolicy }>(
      "/api/admin/settings/time-based-ticketing",
      {
        method: "PATCH",
        body: JSON.stringify({ enabled }),
      }
    );
    setTogglingPolicy(false);
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal mengubah kebijakan jam penambahan tiket.");
      return;
    }
    setTicketingPolicy(res.data.ticketingPolicy);
    setMessage(
      res.data.ticketingPolicy.timeBasedTicketingEnabled
        ? "Mode Berbasis Jam Operasional diaktifkan."
        : "Mode Bebas Jam (24 Jam) diaktifkan — tiket dapat diterbitkan kapan saja."
    );
  }

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadTickets();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadTickets]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setIsSubmitting(true);

    const res = await adminFetch<{
      kind: "qr" | "visitor-ticket";
      qr?: { claimCode: string };
      ticket?: { receiptId: string };
    }>("/api/admin/tickets", {
      method: "POST",
      body: JSON.stringify({
        holderName: holder,
        orderNumber,
        orderRef,
        attractionId: attraction,
        quantity: Number(quantity),
        validDate,
        notes,
        targetOrigin: window.location.origin,
      }),
    });

    setIsSubmitting(false);
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal menyimpan tiket.");
      return;
    }

    setMessage(
      res.data.kind === "qr" && res.data.qr
        ? `Tiket QR berhasil diterbitkan: ${res.data.qr.claimCode}`
        : `Tiket manual berhasil disimpan: ${res.data.ticket?.receiptId ?? orderNumber}`
    );
    setHolder("");
    setOrderNumber("");
    setOrderRef("");
    setQuantity("1");
    setValidDate("");
    setNotes("");
    void loadTickets();
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold">Buat / Kelola Tiket</h2>
        <p className="mt-1 text-sm text-[#778274]">
          Terbitkan tiket QR atau Free Pass manual langsung ke database PostgreSQL.
        </p>
      </div>

      {ticketingPolicy && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4EAE0] bg-white px-5 py-3.5">
          <div>
            <p className="text-sm font-extrabold">
              Mode Jam Penambahan Tiket:{" "}
              <span
                className={
                  ticketingPolicy.timeBasedTicketingEnabled
                    ? "text-[#4D8B45]"
                    : "text-amber-700"
                }
              >
                {ticketingPolicy.timeBasedTicketingEnabled
                  ? `Berbasis Waktu (tutup ${ticketingPolicy.parkCloseTimeWib})`
                  : "Bebas Jam (24 Jam / Mode Prototipe)"}
              </span>
            </p>
            <p className="text-xs text-[#778274]">
              {ticketingPolicy.timeBasedTicketingEnabled
                ? "Penerbitan QR mengikuti jam tutup operasional harian."
                : "Batas jam tutup dinonaktifkan agar penerbitan tiket selalu tersedia."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={ticketingPolicy.timeBasedTicketingEnabled}
            disabled={togglingPolicy}
            onClick={() =>
              void toggleTimeBasedTicketing(
                !ticketingPolicy.timeBasedTicketingEnabled
              )
            }
            className={`cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-bold transition disabled:opacity-50 ${
              ticketingPolicy.timeBasedTicketingEnabled
                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                : "border-[#A8C943] bg-[#EDF6E8] text-[#183F2A] hover:bg-[#dceccf]"
            }`}
          >
            {togglingPolicy
              ? "Menyimpan..."
              : ticketingPolicy.timeBasedTicketingEnabled
                ? "Matikan Batas Waktu (24 Jam)"
                : "Aktifkan Batas Waktu"}
          </button>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[1.05fr_.95fr]">
        <form
          onSubmit={submit}
          className="space-y-4 rounded-2xl border border-[#E4EAE0] bg-white p-5"
        >
          <div>
            <h3 className="text-lg font-extrabold">Input Tiket Baru</h3>
            <p className="text-sm text-[#778274]">Kolom bertanda * wajib diisi.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="adm-tkt-holder" className="block text-sm font-semibold">
                Nama pengunjung *
              </label>
              <input
                id="adm-tkt-holder"
                name="holderName"
                required
                value={holder}
                onChange={(e) => setHolder(e.target.value)}
                placeholder="Nama sesuai tiket"
                className="mt-2 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5"
              />
            </div>

            <div>
              <label htmlFor="adm-tkt-order" className="block text-sm font-semibold">
                Nomor tiket / Order Number *
              </label>
              <input
                id="adm-tkt-order"
                name="orderNumber"
                required
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="Contoh: SQP-8841"
                className="mt-2 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5"
              />
            </div>

            <div>
              <label htmlFor="adm-tkt-ref" className="block text-sm font-semibold">
                Order Ref
              </label>
              <input
                id="adm-tkt-ref"
                name="orderRef"
                value={orderRef}
                onChange={(e) => setOrderRef(e.target.value)}
                placeholder="Opsional"
                className="mt-2 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5"
              />
            </div>

            <div>
              <label htmlFor="adm-tkt-attr" className="block text-sm font-semibold">
                Aktivitas *
              </label>
              <select
                id="adm-tkt-attr"
                name="attractionId"
                value={attraction}
                onChange={(e) =>
                  setAttraction(e.target.value as typeof attraction)
                }
                className="mt-2 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5"
              >
                {ADMIN_ATTRACTIONS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="adm-tkt-qty" className="block text-sm font-semibold">
                Jumlah peserta *
              </label>
              <input
                id="adm-tkt-qty"
                name="quantity"
                required
                min={1}
                type="number"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-2 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5"
              />
            </div>

            <div>
              <label htmlFor="adm-tkt-date" className="block text-sm font-semibold">
                Tanggal berlaku
              </label>
              <input
                id="adm-tkt-date"
                name="validDate"
                type="date"
                value={validDate}
                onChange={(e) => setValidDate(e.target.value)}
                className="mt-2 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="adm-tkt-notes" className="block text-sm font-semibold">
                Catatan
              </label>
              <textarea
                id="adm-tkt-notes"
                name="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Catatan tambahan (opsional)"
                className="mt-2 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5"
              />
            </div>
          </div>

          {message && (
            <p
              role="status"
              className="rounded-xl bg-[#E8EFD9] p-3 text-sm font-semibold text-[#3F783B]"
            >
              {message}
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full cursor-pointer rounded-xl bg-[#4D8B45] px-5 py-3 font-bold text-white hover:bg-[#3F783B] disabled:opacity-50"
          >
            {isSubmitting ? "Menyimpan..." : "Terbitkan & Simpan ke Database"}
          </button>
        </form>

        <section className="rounded-2xl border border-[#E4EAE0] bg-white p-5">
          <h3 className="text-lg font-extrabold">Filter Daftar Tiket</h3>
          <div className="mt-4 space-y-3">
            <div>
              <label htmlFor="adm-tkt-filter-attr" className="block text-xs font-bold text-[#778274]">
                Filter Atraksi
              </label>
              <select
                id="adm-tkt-filter-attr"
                name="filterAttraction"
                value={filterAttraction}
                onChange={(e) => setFilterAttraction(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D8] px-3 py-2.5 text-sm"
              >
                <option value="all">Semua Atraksi</option>
                {ADMIN_ATTRACTIONS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="adm-tkt-search" className="block text-xs font-bold text-[#778274]">
                Cari Nomor Struk / Klaim / Nama
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="adm-tkt-search"
                  name="searchQ"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="SQP-CLAIM-... atau SQP-..."
                  className="flex-1 rounded-xl border border-[#DCE4D8] px-3 py-2.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => void loadTickets()}
                  className="cursor-pointer rounded-xl bg-[#E8EFD9] px-4 py-2 text-sm font-bold text-[#3F783B]"
                >
                  Cari
                </button>
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 text-center">
            <div className="rounded-xl bg-[#F5F7F2] p-3">
              <p className="text-xs text-[#778274]">Tiket QR Tercatat</p>
              <p className="mt-1 text-2xl font-extrabold">{qrTickets.length}</p>
            </div>
            <div className="rounded-xl bg-[#F5F7F2] p-3">
              <p className="text-xs text-[#778274]">Tiket Pengunjung</p>
              <p className="mt-1 text-2xl font-extrabold">
                {visitorTickets.length}
              </p>
            </div>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-[#E4EAE0] bg-white p-5">
        <h3 className="text-lg font-extrabold">Tiket QR Terbaru ({qrTickets.length})</h3>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-[#F5F7F2] text-xs uppercase text-[#778274]">
              <tr>
                <th className="p-3">Kode Klaim QR</th>
                <th className="p-3">Struk POS</th>
                <th className="p-3">Aktivitas</th>
                <th className="p-3">Peserta</th>
                <th className="p-3">Penerbit</th>
                <th className="p-3">Status</th>
                <th className="p-3">Dibuat</th>
              </tr>
            </thead>
            <tbody>
              {qrTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-4 text-[#778274]">
                    Tidak ada tiket QR yang cocok.
                  </td>
                </tr>
              ) : (
                qrTickets.map((r) => (
                  <tr key={r.id} className="border-t border-[#EDF0EA]">
                    <td className="p-3 font-mono text-xs font-bold">{r.claimCode}</td>
                    <td className="p-3 font-semibold">{r.posReceiptNumber}</td>
                    <td className="p-3">{r.attractionName}</td>
                    <td className="p-3">{r.totalParticipants} org</td>
                    <td className="p-3 text-xs">{r.issuedByWorker}</td>
                    <td className="p-3">
                      <span className="rounded-full bg-[#E8EFD9] px-2.5 py-0.5 text-xs font-bold text-[#3F783B]">
                        {r.status}
                      </span>
                    </td>
                    <td className="p-3 text-xs text-[#778274]">
                      {formatTimeWib(r.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
