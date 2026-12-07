"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AdminProfile, adminFetch } from "../../lib/adminApi";

const links = [
  { href: "/admin", label: "Beranda" },
  { href: "/admin/attractions", label: "Atraksi" },
  { href: "/admin/tickets", label: "Tiket & QR" },
  { href: "/admin/queues", label: "Monitoring" },
  { href: "/admin/accounts", label: "Akun Pengunjung" },
  { href: "/admin/reports", label: "Riwayat & Laporan" },
];

function getPageInfo(pathname: string) {
  if (pathname === "/admin") {
    return {
      title: "Beranda Admin",
      subtitle: "Ringkasan operasional seluruh atraksi Scientia Square Park",
    };
  }
  if (pathname.startsWith("/admin/attractions")) {
    return {
      title: "Manajemen Atraksi",
      subtitle: "Kontrol status, kapasitas, pemeriksaan tiket, dan kendala",
    };
  }
  if (pathname.startsWith("/admin/tickets")) {
    return {
      title: "Tiket & QR",
      subtitle: "Penerbitan manual dan daftar tiket seluruh atraksi",
    };
  }
  if (pathname.startsWith("/admin/queues")) {
    return {
      title: "Monitoring Antrean",
      subtitle: "Pantau dan kendalikan antrean aktif secara langsung",
    };
  }
  if (pathname.startsWith("/admin/accounts")) {
    return {
      title: "Akun Pengunjung & Tamu",
      subtitle: "Akun terdaftar, sesi tamu 2 hari, dan daftar petugas",
    };
  }
  if (pathname.startsWith("/admin/reports")) {
    return {
      title: "Riwayat & Laporan",
      subtitle: "Resolusi kendala supervisor, log aktivitas, dan ekspor CSV",
    };
  }
  return {
    title: "Admin Portal",
    subtitle: "Scientia Square Park",
  };
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isLogin = pathname === "/admin/login";
  const pageInfo = getPageInfo(pathname);

  const [checkingAuth, setCheckingAuth] = useState(!isLogin);
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (isLogin) {
      return;
    }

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

  async function handleLogout() {
    setLoggingOut(true);
    await adminFetch("/api/admin/auth/logout", { method: "POST" });
    setAdmin(null);
    setLoggingOut(false);
    router.replace("/admin/login");
  }

  if (isLogin) return <>{children}</>;

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7F2] px-4 text-[#263B29]">
        <div className="rounded-2xl border border-[#E4EAE0] bg-white px-6 py-5 text-sm font-bold shadow-sm">
          Memeriksa sesi Admin SQP Park...
        </div>
      </div>
    );
  }

  if (!admin) {
    return null;
  }

  const initials = admin.fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((p: string) => p[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div className="min-h-screen bg-[#F5F7F2] text-[#263B29] md:flex">
      <aside className="flex w-full flex-col bg-[#4D8B45] px-5 py-6 text-white md:fixed md:inset-y-0 md:left-0 md:h-screen md:w-64">
        <Link href="/admin" className="mb-8 flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/15 text-base font-extrabold">
            SQP
          </span>
          <span>
            <span className="block text-lg font-extrabold tracking-wide">
              SQP PARK
            </span>
            <span className="block text-xs font-bold text-[#D9F09A]">
              ADMIN PORTAL
            </span>
          </span>
        </Link>

        <div className="mb-3 border-t border-white/20 pt-4 text-[10px] font-bold uppercase tracking-[.18em] text-white/60">
          Menu utama
        </div>

        <nav className="grid grid-cols-2 gap-2 md:grid-cols-1">
          {links.map((link) => {
            const active =
              link.href === "/admin"
                ? pathname === link.href
                : pathname.startsWith(link.href);

            return (
              <Link
                key={link.href}
                href={link.href}
                className={`flex items-center rounded-xl px-3 py-3 text-sm font-semibold transition ${
                  active
                    ? "bg-[#A5C83F] text-[#183F2A] shadow-sm"
                    : "text-white/90 hover:bg-white/15"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-8 pt-4 md:mt-auto">
          <div className="mb-4 border-b border-white/25 pb-3" />

          <div className="mb-5 flex items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/20 text-sm font-extrabold">
              {initials || "AD"}
            </div>

            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">
                {admin.fullName}
              </p>
              <p className="truncate text-xs text-white/75">
                {admin.employeeCode} · Semua Wahana
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loggingOut}
            onClick={() => void handleLogout()}
            className="block w-full cursor-pointer rounded-xl bg-white px-4 py-3 text-center text-sm font-bold text-[#263B29] transition hover:bg-[#E8F0E3] disabled:opacity-60"
          >
            {loggingOut ? "Keluar..." : "Keluar Akun"}
          </button>
        </div>
      </aside>

      <main className="min-h-screen w-full px-4 py-6 md:ml-64 md:px-9 md:py-8">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E9DF] pb-5">
          <div>
            <h1 className="text-xl font-extrabold md:text-2xl">
              {pageInfo.title}
            </h1>
            <p className="mt-1 text-sm text-[#789071] md:text-base">
              {pageInfo.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/worker"
              className="rounded-xl border border-[#DCE4D8] bg-white px-3.5 py-2 text-xs font-bold text-[#4D8B45] hover:bg-[#E8EFD9]"
            >
              Buka Portal Petugas
            </Link>
            <Link
              href="/"
              className="rounded-xl border border-[#DCE4D8] bg-white px-3.5 py-2 text-xs font-bold text-[#263B29] hover:bg-[#E8EFD9]"
            >
              Portal Pengunjung
            </Link>
          </div>
        </header>

        {children}
      </main>
    </div>
  );
}
