"use client";

import React, { useEffect, useState } from "react";
import { Building2, CheckCircle2, Database, Monitor, ShieldCheck, Smartphone } from "lucide-react";
import { useErp } from "@/components/ErpContext";
import { Badge, Card, PageHeader, Select } from "@/components/ui";
import type { UserProfile } from "@/lib/supabase/mappers";

export default function SettingsPage() {
  const { profile, companies, mainCompanies, toast } = useErp();
  const [team, setTeam] = useState<UserProfile[]>([]);

  useEffect(() => {
    fetch("/api/profiles", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((j) => setTeam(j.data ?? []))
      .catch(() => undefined);
  }, []);

  async function updateMemberRole(member: UserProfile, role: UserProfile["role"]) {
    const res = await fetch("/api/profiles", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: member.id,
        role,
        department: member.department,
        shift: member.shift,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      setTeam((prev) => prev.map((p) => (p.id === member.id ? json.data : p)));
      toast(`${member.fullName} updated to ${role.replace("_", " ")}`);
    } else {
      toast("Only Admins can modify user roles", "error");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Maruti Group Structure, Roles & Apps"
        description="Manage main companies, sub-companies, team access permissions (RLS), and device installation."
      />

      {/* Maruti Group Hierarchy */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-teal-600" />
          <div>
            <h2 className="text-base font-bold">Maruti Group Company Hierarchy</h2>
            <p className="text-xs text-slate-500">4 Main Companies · 4 Sub-Companies under Maruti Fab</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {mainCompanies.map((co) => {
            const subs = companies.filter((c) => !c.isMain && c.parentCompanyId === co.id);
            return (
              <div
                key={co.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 relative overflow-hidden"
              >
                <div className="absolute top-0 left-0 right-0 h-1" style={{ backgroundColor: co.accentColor }} />
                <div className="flex items-center justify-between">
                  <span className="font-mono-num text-[11px] font-bold text-slate-400">{co.shortCode}</span>
                  <Badge tone={subs.length > 0 ? "sky" : "slate"}>
                    {subs.length > 0 ? `${subs.length} Sub-Firms` : "Main Co."}
                  </Badge>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">{co.name}</div>
                {subs.length > 0 ? (
                  <ul className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                    {subs.map((s) => (
                      <li key={s.id} className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-teal-500" />
                        {s.name}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-slate-400 pt-1">
                    Year-wise Google Sheet connected directly.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Team & Role-Based Access Control (RBAC) */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-teal-600" />
            <div>
              <h2 className="text-base font-bold">Team & Access Permissions (Supabase RLS)</h2>
              <p className="text-xs text-slate-500">
                {profile?.role === "admin"
                  ? "Signed in as Admin — assign roles for directors, accounts, and supervisors."
                  : `Signed in as ${profile?.role?.replace("_", " ") ?? "member"}.`}
              </p>
            </div>
          </div>
          <Badge tone="teal">{team.length} account(s)</Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="pb-2.5 pr-4">User</th>
                <th className="pb-2.5 pr-4">Email</th>
                <th className="pb-2.5">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {team.map((m) => (
                <tr key={m.id}>
                  <td className="py-3 pr-4 font-semibold">
                    {m.fullName}
                    {m.id === profile?.id && (
                      <span className="ml-1.5 text-[10px] font-bold text-teal-600">(You)</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-500">{m.email}</td>
                  <td className="py-3 max-w-[200px]">
                    {profile?.role === "admin" ? (
                      <Select
                        value={m.role}
                        onChange={(e) => updateMemberRole(m, e.target.value as UserProfile["role"])}
                        className="py-1.5 text-xs font-semibold"
                      >
                        <option value="admin">Admin (Full Access)</option>
                        <option value="accounts">Accounts (Can Sync)</option>
                        <option value="floor_supervisor">Supervisor (Can Sync)</option>
                        <option value="qc_inspector">Viewer / QC (Read Only)</option>
                      </Select>
                    ) : (
                      <Badge tone="slate">{m.role.replace("_", " ")}</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Supabase Cloud Status */}
      <Card className="p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Database className="h-5 w-5 text-emerald-600" />
          <div>
            <h2 className="text-base font-bold">Supabase PostgreSQL Live</h2>
            <p className="text-xs text-slate-500">
              texcore-erp (ap-south-1 Mumbai) · Synced summaries stored securely with RLS
            </p>
          </div>
        </div>
        <Badge tone="emerald">
          <CheckCircle2 className="h-3.5 w-3.5" /> Connected
        </Badge>
      </Card>

      {/* Cross-Platform Install Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Monitor className="h-4 w-4 text-teal-600" /> Windows
          </div>
          <p className="text-xs text-slate-500">Chrome / Edge → Click Install icon in the address bar.</p>
        </Card>
        <Card className="p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Monitor className="h-4 w-4 text-teal-600" /> macOS
          </div>
          <p className="text-xs text-slate-500">Safari → File → Add to Dock (or Chrome Install icon).</p>
        </Card>
        <Card className="p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Smartphone className="h-4 w-4 text-teal-600" /> Android
          </div>
          <p className="text-xs text-slate-500">Chrome → ⋮ Menu → Install app / Add to Home screen.</p>
        </Card>
        <Card className="p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Smartphone className="h-4 w-4 text-teal-600" /> iOS / iPadOS
          </div>
          <p className="text-xs text-slate-500">Safari → Share icon → Add to Home Screen.</p>
        </Card>
      </div>
    </div>
  );
}
