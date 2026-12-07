"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AdminProfile, adminFetch } from "../../../lib/adminApi";

export default function AdminLoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);

    const res = await adminFetch<{ authenticated: boolean; admin: AdminProfile }>(
      "/api/admin/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ identifier, password }),
      }
    );

    setIsSubmitting(false);
    if (!res.ok || !res.data?.authenticated) {
      setError(res.error || "Login admin gagal.");
      return;
    }

    router.replace("/admin");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#4D8B45] px-4 py-10">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
        <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-[#E8EFD9] font-black text-[#4D8B45]">
          SQP
        </div>
        <p className="text-center text-xs font-bold uppercase tracking-[.2em] text-[#4D8B45]">
          Scientia Square Park
        </p>
        <h1 className="mt-2 text-center text-2xl font-extrabold text-[#263B29]">
          Admin &amp; Supervisor Portal
        </h1>
        <p className="mt-2 text-center text-sm text-[#788275]">
          Masuk untuk mengelola operasional seluruh wahana.
        </p>

        <form onSubmit={submit} className="mt-7 space-y-4">
          <div>
            <label
              htmlFor="admin-login-identifier"
              className="block text-sm font-semibold text-[#344532]"
            >
              Username / Email Admin
            </label>
            <input
              id="admin-login-identifier"
              name="username"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              type="text"
              autoComplete="username"
              placeholder="admin.sqp atau admin@sqppark.local"
              className="mt-2 w-full rounded-xl border border-[#DCE4D8] px-4 py-3 outline-none focus:border-[#4D8B45] focus:ring-2 focus:ring-[#4D8B45]/15"
            />
          </div>

          <div>
            <label
              htmlFor="admin-login-password"
              className="block text-sm font-semibold text-[#344532]"
            >
              Password
            </label>
            <input
              id="admin-login-password"
              name="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              autoComplete="current-password"
              placeholder="Masukkan password admin"
              className="mt-2 w-full rounded-xl border border-[#DCE4D8] px-4 py-3 outline-none focus:border-[#4D8B45] focus:ring-2 focus:ring-[#4D8B45]/15"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg bg-red-50 p-3 text-xs leading-5 text-red-700"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full cursor-pointer rounded-xl bg-[#4D8B45] px-4 py-3 font-bold text-white hover:bg-[#3F783B] disabled:opacity-60"
          >
            {isSubmitting ? "Memverifikasi..." : "Masuk ke Admin Portal"}
          </button>
        </form>

        <div className="mt-6 rounded-2xl border border-[#E4EAE0] bg-[#F5F7F2] p-3.5 text-xs text-[#546350]">
          <p className="font-bold text-[#263B29]">Akun Demo Admin:</p>
          <p className="mt-1">
            Username: <span className="font-mono font-semibold">admin.sqp</span>{" "}
            · Password:{" "}
            <span className="font-mono font-semibold">sqpadmin123</span>
          </p>
        </div>

        <p className="mt-5 text-center text-xs text-[#788275]">
          Petugas satu wahana?{" "}
          <Link href="/worker" className="font-bold text-[#4D8B45] underline">
            Masuk di Portal Petugas (/worker)
          </Link>
        </p>
      </div>
    </main>
  );
}
