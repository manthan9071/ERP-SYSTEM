"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, ShieldCheck, Factory, Layers } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button, Input, Label } from "@/components/ui";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);

    const supabase = createClient();

    if (mode === "signup") {
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName.trim() || email.split("@")[0] },
        },
      });
      setBusy(false);
      if (signUpErr) {
        setError(signUpErr.message);
        return;
      }
      if (data.session) {
        router.push("/");
        router.refresh();
      } else {
        setInfo("Account created! Please check your email inbox to confirm, then sign in.");
        setMode("signin");
      }
      return;
    }

    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    setBusy(false);
    if (signInErr) {
      setError(signInErr.message);
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#0F172A] text-white">
      {/* Left Brand / Capabilities Showcase */}
      <div className="hidden lg:flex flex-1 flex-col justify-between p-12 relative overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#0F172A] to-[#0F766E]/55">
        <div className="flex items-center gap-3">
          <img src="/icons/logo.svg" alt="Maruti Group ERP" className="h-10 w-10 rounded-xl shadow-lg" />
          <div>
            <div className="text-lg font-bold tracking-tight">Maruti Group ERP</div>
            <div className="text-xs text-teal-300 font-medium">
              Google Sheets Summary Hub
            </div>
          </div>
        </div>

        <div className="max-w-lg space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 text-xs font-semibold text-teal-300">
            <span className="h-2 w-2 rounded-full bg-teal-400 animate-pulse" />
            Live Google Sheets Sync · Supabase PostgreSQL
          </div>
          <h1 className="text-4xl font-bold tracking-tight leading-tight">
            One summary view for every Maruti Group company.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            No duplicate billing or production entry inside the ERP. Connect your year-wise Google
            Sheets for Maruti Fab (with Anjani Fab, Anjani Tex &amp; Shyam Polycoat), Maruti Royal
            Fabric, Maruti Tex Fab, and Maruti Creation — viewable on Windows, Mac, Android &amp; iOS.
          </p>

          <div className="grid grid-cols-1 gap-3 pt-2">
            {[
              { icon: Factory, title: "4 Main Companies + 4 Sub-Firms", desc: "Consolidated Maruti Group totals plus instant drill-down by firm & year" },
              { icon: Layers, title: "Year-Wise Google Sheets Sync", desc: "Pulls Sales, Purchase, Job Work & Production tabs into Supabase automatically" },
              { icon: ShieldCheck, title: "Protected by Supabase Auth & RLS", desc: "Role-based access across directors, accounts, and floor teams" },
            ].map((item) => (
              <div
                key={item.title}
                className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5"
              >
                <item.icon className="h-5 w-5 text-teal-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold">{item.title}</div>
                  <div className="text-xs text-slate-400">{item.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="text-xs text-slate-400">
          Secured with Supabase Auth · RLS Active · PWA Ready
        </div>
      </div>

      {/* Right Auth Card */}
      <div className="flex-1 lg:max-w-[500px] bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm space-y-6">
          <div className="lg:hidden flex items-center gap-2.5">
            <img src="/icons/logo.svg" alt="TexCore ERP" className="h-9 w-9 rounded-xl" />
            <div>
              <div className="text-base font-bold">TexCore ERP</div>
              <div className="text-[11px] text-teal-700 dark:text-teal-400 font-semibold">
                Textile Manufacturing Cloud
              </div>
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight">
              {mode === "signin" ? "Sign in to your plant" : "Create workspace account"}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {mode === "signin"
                ? "Enter your email and password to access live ERP operations."
                : "The first account registered automatically receives Plant Admin rights."}
            </p>
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                mode === "signin"
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-500"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                mode === "signup"
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-500"
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-900 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {info && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-900 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{info}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <Label>Full Name</Label>
                <Input
                  required
                  placeholder="e.g., Manthan Sharma"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
            )}
            <div>
              <Label>Work Email</Label>
              <Input
                type="email"
                required
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <Label>Password</Label>
              <Input
                type="password"
                required
                minLength={6}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <Button type="submit" className="w-full py-2.5" disabled={busy}>
              {busy
                ? "Please wait..."
                : mode === "signin"
                ? "Sign In"
                : "Create Account & Enter"}
              {!busy && <ArrowRight className="h-4 w-4" />}
            </Button>
          </form>

          <p className="text-[11px] text-center text-slate-400">
            Subsequent team signups default to <strong>Floor Supervisor</strong> and can be upgraded
            by an Admin inside <strong>Settings → Team & Roles</strong>.
          </p>
        </div>
      </div>
    </div>
  );
}
