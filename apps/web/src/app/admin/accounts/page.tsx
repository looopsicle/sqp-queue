"use client";

import { useEffect, useState } from "react";
import { adminFetch, formatTimeWib } from "../../../lib/adminApi";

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
  staffAccounts: {
    id: string;
    username: string;
    fullName: string;
    email: string;
    employeeCode: string;
    assignedAttractionId: string;
    isActive: boolean;
  }[];
}

export default function AccountsPage() {
  const [tab, setTab] = useState<"registered" | "guest" | "staff">("registered");
  const [data, setData] = useState<AccountsResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      const res = await adminFetch<AccountsResponse>("/api/admin/accounts");
      if (!active) return;
      if (!res.ok || !res.data) {
        setError(res.error || "Gagal memuat data akun.");
        return;
      }
      setData(res.data);
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold">Akun Pengunjung, Tamu &amp; Staff</h2>
        <p className="mt-1 text-sm text-[#778274]">
          Akun terdaftar Google/pengunjung, sesi tamu persisten (berlaku 2 hari), dan daftar petugas.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("registered")}
          className={`cursor-pointer rounded-xl px-4 py-2.5 text-sm font-bold ${
            tab === "registered"
              ? "bg-[#4D8B45] text-white"
              : "bg-white text-[#263B29]"
          }`}
        >
          Akun Terdaftar ({data?.registeredAccounts.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab("guest")}
          className={`cursor-pointer rounded-xl px-4 py-2.5 text-sm font-bold ${
            tab === "guest" ? "bg-[#4D8B45] text-white" : "bg-white text-[#263B29]"
          }`}
        >
          Sesi Tamu 2 Hari ({data?.guestSessions.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab("staff")}
          className={`cursor-pointer rounded-xl px-4 py-2.5 text-sm font-bold ${
            tab === "staff" ? "bg-[#4D8B45] text-white" : "bg-white text-[#263B29]"
          }`}
        >
          Staff &amp; Admin ({data?.staffAccounts.length ?? 0})
        </button>
      </div>

      <div className="rounded-2xl border border-[#E4EAE0] bg-white p-5">
        <div className="overflow-x-auto">
          {tab === "registered" && (
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="bg-[#F5F7F2] text-xs uppercase text-[#778274]">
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
                {(data?.registeredAccounts ?? []).map((a) => (
                  <tr key={a.id} className="border-t border-[#EDF0EA]">
                    <td className="p-3 font-semibold">{a.fullName}</td>
                    <td className="p-3 font-mono text-xs">{a.username}</td>
                    <td className="p-3">{a.email}</td>
                    <td className="p-3 font-bold text-[#4D8B45]">
                      {a.activeTicketCount}
                    </td>
                    <td className="p-3">{a.historyTicketCount}</td>
                    <td className="p-3 text-xs text-[#778274]">
                      {formatTimeWib(a.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === "guest" && (
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-[#F5F7F2] text-xs uppercase text-[#778274]">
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
                {(data?.guestSessions ?? []).map((gs) => (
                  <tr key={gs.id} className="border-t border-[#EDF0EA]">
                    <td className="p-3 font-mono text-xs">{gs.id.slice(0, 12)}…</td>
                    <td className="p-3">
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
                    <td className="p-3 font-bold">{gs.activeTicketCount}</td>
                    <td className="p-3">{gs.remainingHours} jam</td>
                    <td className="p-3 text-xs text-[#778274]">
                      {formatTimeWib(gs.createdAt)}
                    </td>
                    <td className="p-3 text-xs text-[#778274]">
                      {formatTimeWib(gs.expiresAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === "staff" && (
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="bg-[#F5F7F2] text-xs uppercase text-[#778274]">
                <tr>
                  <th className="p-3">Kode</th>
                  <th className="p-3">Nama</th>
                  <th className="p-3">Username</th>
                  <th className="p-3">Cakupan Wahana</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {(data?.staffAccounts ?? []).map((s) => (
                  <tr key={s.id} className="border-t border-[#EDF0EA]">
                    <td className="p-3 font-mono text-xs font-bold">
                      {s.employeeCode}
                    </td>
                    <td className="p-3 font-semibold">{s.fullName}</td>
                    <td className="p-3">{s.username}</td>
                    <td className="p-3">
                      <span className="rounded-full bg-[#E8EFD9] px-2.5 py-0.5 text-xs font-bold text-[#3F783B]">
                        {s.assignedAttractionId === "all"
                          ? "Semua Wahana (Admin)"
                          : s.assignedAttractionId}
                      </span>
                    </td>
                    <td className="p-3">
                      {s.isActive ? "Aktif" : "Nonaktif"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
