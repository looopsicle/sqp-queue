"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ModalDialog } from "../../components/ModalDialog";
import { useLivePolling } from "../../components/admin/useLivePolling";
import {
  AdminProfile,
  AdminSignOutAlert,
  adminFetch,
  formatTimeWib,
} from "../../lib/adminApi";

const monitoringLinks = [
  { href: "/admin", label: "Dashboard Antrean", icon: "home" },
  { href: "/admin/queues", label: "Monitoring Antrean", icon: "chart" },
  { href: "/admin/activities", label: "Aktivitas Petugas", icon: "activity" },
  { href: "/admin/reports", label: "Statistik Tiket", icon: "ticket" },
] as const;

const managementLinks = [
  { href: "/admin/attractions", label: "Data Wahana", icon: "flag" },
  { href: "/admin/accounts", label: "Akun Petugas", icon: "users" },
  { href: "/admin/tickets", label: "Tiket & QR", icon: "qr" },
] as const;

function NavIcon({ name }: { name: string }) {
  if (name === "home") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0">
        <path d="M10.707 2.293a1 1 0 0 0-1.414 0l-7 7a1 1 0 0 0 1.414 1.414L4 10.414V17a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-2a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-6.586l.293.293a1 1 0 0 0 1.414-1.414l-7-7Z" />
      </svg>
    );
  }
  if (name === "chart") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0">
        <path d="M2 11a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-5Zm6-4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V7Zm6-4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V3Z" />
      </svg>
    );
  }
  if (name === "activity") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-4 w-4 shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 10h3l2-5 4 10 2-5h4" />
      </svg>
    );
  }
  if (name === "ticket" || name === "qr") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0">
        <path d="M2 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 1 0 0 4v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-2a2 2 0 1 0 0-4V6Z" />
      </svg>
    );
  }
  if (name === "flag") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0">
        <path d="M3.5 2.75a.75.75 0 0 0-1.5 0v14.5a.75.75 0 0 0 1.5 0v-4.392l1.657-.348a6.449 6.449 0 0 1 4.271.572 7.948 7.948 0 0 0 5.965.524l2.078-.64A.75.75 0 0 0 18 12.25v-8.5a.75.75 0 0 0-.904-.734l-1.8.377a6.45 6.45 0 0 1-4.828-.566 7.95 7.95 0 0 0-5.26-.705L3.5 2.482v.268Z" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0">
      <path d="M7 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.5 1a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM1.615 16.428a1.224 1.224 0 0 1-.569-1.175 6.002 6.002 0 0 1 11.908 0c.058.467-.172.92-.57 1.174A9.953 9.953 0 0 1 7 18a9.953 9.953 0 0 1-5.385-1.572ZM14.5 16h-.106c.07-.297.088-.611.048-.933a7.47 7.47 0 0 0-1.588-3.755 4.502 4.502 0 0 1 5.874 2.636.818.818 0 0 1-.36.98A7.465 7.465 0 0 1 14.5 16Z" />
    </svg>
  );
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isLogin = pathname === "/admin/login";

  const [checkingAuth, setCheckingAuth] = useState(!isLogin);
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState("");
  const [signOutAlerts, setSignOutAlerts] = useState<AdminSignOutAlert[]>([]);
  const [acknowledgingId, setAcknowledgingId] = useState<string>("");

  useEffect(() => {
    if (isLogin) return;

    let active = true;
    const verify = async () => {
      const res = await adminFetch<{
        authenticated: boolean;
        admin: AdminProfile | null;
      }>("/api/admin/auth/me");
      if (!active) return;

      if (!res.ok || !res.data?.authenticated || !res.data.admin) {
        setAdmin(null);
        setCheckingAuth(false);
        router.replace("/admin/login");
        return;
      }

      setAdmin(res.data.admin);
      setCheckingAuth(false);
    };

    void verify();
    return () => {
      active = false;
    };
  }, [isLogin, pathname, router]);

  const loadSignOutAlerts = useCallback(async () => {
    if (isLogin || !admin) return;
    const res = await adminFetch<{ alerts: AdminSignOutAlert[] }>(
      "/api/admin/alerts/signouts"
    );
    if (res.ok && res.data) {
      setSignOutAlerts(res.data.alerts);
    }
  }, [isLogin, admin]);

  useLivePolling(loadSignOutAlerts, 2500, !isLogin && Boolean(admin));

  async function handleAckAlert(id: string) {
    setAcknowledgingId(id);
    const res = await adminFetch<{ ok: boolean }>(
      `/api/admin/alerts/signouts/${encodeURIComponent(id)}/ack`,
      { method: "PATCH" }
    );
    setAcknowledgingId("");
    if (res.ok) {
      setSignOutAlerts((prev) => prev.filter((a) => a.id !== id));
    }
  }

  async function handleAckAllAlerts() {
    setAcknowledgingId("ALL");
    const res = await adminFetch<{ ok: boolean }>(
      "/api/admin/alerts/signouts/ack-all",
      { method: "POST" }
    );
    setAcknowledgingId("");
    if (res.ok) {
      setSignOutAlerts([]);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    await adminFetch("/api/admin/auth/logout", { method: "POST" });
    setAdmin(null);
    setLoggingOut(false);
    setLogoutModalOpen(false);
    router.replace("/admin/login");
  }

  function handleQuickSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = quickSearch.trim();
    if (!q) return;
    if (
      q.toLowerCase().includes("sqp") ||
      q.toLowerCase().includes("rope") ||
      q.toLowerCase().includes("wall") ||
      q.toLowerCase().includes("climb")
    ) {
      router.push(`/admin/attractions?q=${encodeURIComponent(q)}`);
    } else {
      router.push(`/admin/accounts?q=${encodeURIComponent(q)}`);
    }
  }

  if (isLogin) return <>{children}</>;

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9] px-4 text-[#263B29]">
        <div className="rounded-2xl border border-[#E4E8EE] bg-white px-6 py-5 text-sm font-bold shadow-sm">
          Memeriksa sesi Superadmin SQP Park...
        </div>
      </div>
    );
  }

  if (!admin) return null;

  const initials =
    admin.fullName
      .split(/\s+/)
      .slice(0, 2)
      .map((p: string) => p[0]?.toUpperCase() ?? "")
      .join("") || "SA";

  const todayLabel = new Date().toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#111B31] md:flex">
      <aside className="flex w-full flex-col bg-[#4D8B45] px-4 py-6 text-white md:fixed md:inset-y-0 md:left-0 md:z-20 md:h-screen md:w-[228px]">
        <Link href="/admin" className="mb-7 flex flex-col items-start px-1">
          <Image
            src="/assets/worker/sqp-park-logo.png"
            alt="SQP Park"
            width={168}
            height={56}
            priority
            className="h-12 w-auto object-contain"
          />
          <span className="mt-1.5 text-[11px] font-bold tracking-[0.16em] text-[#D9F09A]">
            SUPERADMIN PORTAL
          </span>
        </Link>

        <div className="mb-2 px-2 text-[11px] font-bold tracking-[0.14em] text-white/75">
          MONITORING
        </div>
        <nav aria-label="Monitoring" className="grid grid-cols-2 gap-1.5 md:grid-cols-1">
          {monitoringLinks.map((link) => {
            const active =
              link.href === "/admin"
                ? pathname === link.href
                : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition ${
                  active
                    ? "bg-[#3B7134] font-bold text-white shadow-xs"
                    : "font-medium text-white/90 hover:bg-white/12"
                }`}
              >
                <NavIcon name={link.icon} />
                <span className="truncate">{link.label}</span>
                {link.href === "/admin/activities" && signOutAlerts.length > 0 && (
                  <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-[#111B31]">
                    {signOutAlerts.length}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-6 mb-2 px-2 text-[11px] font-bold tracking-[0.14em] text-white/75">
          PENGELOLAAN
        </div>
        <nav aria-label="Pengelolaan" className="grid grid-cols-2 gap-1.5 md:grid-cols-1">
          {managementLinks.map((link) => {
            const active = pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition ${
                  active
                    ? "bg-[#3B7134] font-bold text-white shadow-xs"
                    : "font-medium text-white/90 hover:bg-white/12"
                }`}
              >
                <NavIcon name={link.icon} />
                <span className="truncate">{link.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-6 border-t border-white/20 pt-4 md:mt-auto">
          <div className="mb-4 flex items-center gap-2.5 px-1">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/20 text-xs font-extrabold">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">
                {admin.fullName}
              </p>
              <p className="truncate text-[11px] text-[#D9F09A]">
                Superadmin · Akses penuh
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLogoutModalOpen(true)}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#183F2A] transition hover:bg-[#E8F0E3]"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
              <path
                fillRule="evenodd"
                d="M3 4.25A2.25 2.25 0 0 1 5.25 2h5.5A2.25 2.25 0 0 1 13 4.25v2a.75.75 0 0 1-1.5 0v-2a.75.75 0 0 0-.75-.75h-5.5a.75.75 0 0 0-.75.75v11.5c0 .414.336.75.75.75h5.5a.75.75 0 0 0 .75-.75v-2a.75.75 0 0 1 1.5 0v2A2.25 2.25 0 0 1 10.75 18h-5.5A2.25 2.25 0 0 1 3 15.75V4.25Z"
                clipRule="evenodd"
              />
              <path
                fillRule="evenodd"
                d="M19 10a.75.75 0 0 0-.75-.75H8.704l1.048-.943a.75.75 0 1 0-1.004-1.114l-2.5 2.25a.75.75 0 0 0 0 1.114l2.5 2.25a.75.75 0 1 0 1.004-1.114l-1.048-.943h9.546A.75.75 0 0 0 19 10Z"
                clipRule="evenodd"
              />
            </svg>
            Keluar
          </button>
        </div>
      </aside>

      <div className="min-h-screen w-full md:pl-[228px]">
        <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E8EE] bg-white px-4 py-3 md:px-8">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#5B6B82]">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E8EE] bg-[#F8FAFC] px-3 py-1.5 text-[#33445E]">
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5 text-[#4D8B45]">
                <path
                  fillRule="evenodd"
                  d="M5.75 2a.75.75 0 0 1 .75.75V4h7V2.75a.75.75 0 0 1 1.5 0V4h.25A2.75 2.75 0 0 1 18 6.75v8.5A2.75 2.75 0 0 1 15.25 18H4.75A2.75 2.75 0 0 1 2 15.25v-8.5A2.75 2.75 0 0 1 4.75 4H5V2.75A.75.75 0 0 1 5.75 2Zm-1 5.5c-.69 0-1.25.56-1.25 1.25v6.5c0 .69.56 1.25 1.25 1.25h10.5c.69 0 1.25-.56 1.25-1.25v-6.5c0-.69-.56-1.25-1.25-1.25H4.75Z"
                  clipRule="evenodd"
                />
              </svg>
              {todayLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <form onSubmit={handleQuickSearchSubmit} className="relative">
              <label htmlFor="admin-global-search" className="visually-hidden">
                Cari wahana atau petugas
              </label>
              <input
                id="admin-global-search"
                type="search"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Cari wahana atau petugas"
                className="w-52 rounded-lg border border-[#E1E8F0] bg-[#F8FAFC] py-1.5 pr-3 pl-8 text-xs text-[#111B31] placeholder:text-[#767676] focus:border-[#4D8B45] focus:bg-white focus:outline-none sm:w-64"
              />
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="pointer-events-none absolute top-2 left-2.5 h-4 w-4 text-[#767676]"
              >
                <path
                  fillRule="evenodd"
                  d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
                  clipRule="evenodd"
                />
              </svg>
            </form>

            <Link
              href="/worker"
              className="rounded-lg border border-[#DCE4D8] bg-white px-3 py-1.5 text-xs font-bold text-[#4D8B45] hover:bg-[#E8EFD9]"
            >
              Portal Petugas
            </Link>
            <Link
              href="/"
              className="rounded-lg border border-[#DCE4D8] bg-white px-3 py-1.5 text-xs font-bold text-[#263B29] hover:bg-[#E8EFD9]"
            >
              Portal Visitor
            </Link>
          </div>
        </header>

        <main className="px-4 py-6 md:px-8 md:py-7">
          {signOutAlerts.length > 0 && (
            <section
              role="status"
              aria-live="polite"
              className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-[#111B31] shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-2.5 w-2.5 rounded-full bg-amber-500 animate-pulse" />
                  <p className="text-sm font-extrabold text-amber-950">
                    Notifikasi Shift & Aktivitas Petugas ({signOutAlerts.length} belum dibaca)
                  </p>
                </div>
                <button
                  type="button"
                  disabled={acknowledgingId === "ALL"}
                  onClick={() => void handleAckAllAlerts()}
                  className="cursor-pointer rounded-lg border border-amber-400 bg-white px-3 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                >
                  {acknowledgingId === "ALL" ? "Menandai..." : "Tandai Semua Dibaca"}
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {signOutAlerts.slice(0, 4).map((alertItem) => (
                  <div
                    key={alertItem.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[#111B31] flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            alertItem.category === "STAFF_LOGIN"
                              ? "bg-[#DCFCE7] text-[#166534]"
                              : alertItem.category === "STAFF_RIDE_SWITCH"
                                ? "bg-[#DBEAFE] text-[#1E40AF]"
                                : alertItem.category === "STAFF_AUTO_CLOCKOUT"
                                  ? "bg-[#FEE2E2] text-[#991B1B]"
                                  : "bg-[#FEF3C7] text-[#92400E]"
                          }`}
                        >
                          {alertItem.category === "STAFF_LOGIN"
                            ? "SHIFT IN"
                            : alertItem.category === "STAFF_RIDE_SWITCH"
                              ? "PINDAH WAHANA"
                              : alertItem.category === "STAFF_AUTO_CLOCKOUT"
                                ? "AUTO SHIFT-OUT"
                                : "SHIFT OUT"}
                        </span>
                        <span>{alertItem.staffName}</span>{" "}
                        <span className="font-semibold text-[#5B6B82]">
                          ({alertItem.attractionName})
                        </span>
                      </p>
                      <p className="mt-0.5 text-[#33445E]">{alertItem.summary}</p>
                      <p className="mt-0.5 text-[11px] text-[#778274]">
                        {formatTimeWib(alertItem.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={acknowledgingId === alertItem.id}
                      onClick={() => void handleAckAlert(alertItem.id)}
                      className="cursor-pointer rounded-lg bg-[#4D8B45] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#3F783B] disabled:opacity-60"
                    >
                      {acknowledgingId === alertItem.id ? "..." : "Tandai Dibaca"}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
          {children}
        </main>
      </div>

      {/* Native <dialog> Logout Confirmation (Figma 461:7007) */}
      <ModalDialog
        open={logoutModalOpen}
        onClose={() => setLogoutModalOpen(false)}
        ariaLabelledBy="admin-logout-title"
        closedBy="any"
      >
        <div className="w-[440px] max-w-full rounded-2xl bg-white p-6 text-center shadow-2xl">
          <span className="inline-block rounded-full bg-[#E8EFD9] px-4 py-1 text-xs font-extrabold tracking-wide text-[#4D8B45]">
            KONFIRMASI
          </span>
          <h1 id="admin-logout-title" className="mt-4 text-xl font-extrabold text-[#111B31]">
            Keluar dari Admin Portal?
          </h1>
          <p className="mt-2 text-sm text-[#5B6B82]">
            Anda perlu masuk kembali untuk melanjutkan pengelolaan operasional taman.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              autoFocus
              onClick={() => setLogoutModalOpen(false)}
              className="cursor-pointer rounded-xl border border-[#DCE4D8] bg-white px-5 py-2.5 text-sm font-bold text-[#263B29] hover:bg-[#F4F6F9]"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => void handleLogout()}
              className="cursor-pointer rounded-xl bg-[#C94B3C] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#b03c2e] disabled:opacity-60"
            >
              {loggingOut ? "Keluar..." : "Ya, Keluar"}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
