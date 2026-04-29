import React, { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useRole } from "../lib/RoleContext";
import { ROLES, api } from "../lib/procurement";
import { ArrowRight, ShieldCheck, Database } from "@phosphor-icons/react";

export default function RoleSelect() {
  const { login } = useRole();
  const navigate = useNavigate();

  useEffect(() => {
    // Auto seed if no data
    api.get("/items").then((res) => {
      if (!res.data || res.data.length === 0) {
        api.post("/seed").catch(() => {});
      }
    }).catch(() => {});
  }, []);

  const pickRole = (id) => {
    login(id);
    navigate("/dashboard");
  };

  return (
    <div className="min-h-screen bg-white grid lg:grid-cols-[1.1fr_1fr]">
      {/* Left panel */}
      <div className="relative bg-slate-900 text-white p-10 lg:p-16 flex flex-col justify-between overflow-hidden">
        <div className="absolute inset-0 grid-bg opacity-20"></div>

        <div className="relative">
          <div className="flex items-center gap-3 mb-12">
            <div className="w-10 h-10 bg-[#002FA7] flex items-center justify-center">
              <span className="font-black text-lg">P</span>
            </div>
            <div>
              <div className="font-display text-xl font-black leading-none">PROCURIA</div>
              <div className="text-[10px] tracking-[0.3em] uppercase opacity-70 mt-1">Procurement Suite</div>
            </div>
          </div>

          <div className="max-w-md">
            <div className="text-xs tracking-[0.25em] uppercase text-amber-400 mb-4 font-semibold">[ ENTERPRISE EDITION ]</div>
            <h1 className="font-display text-4xl lg:text-6xl font-black tracking-tighter leading-[0.95] mb-6">
              Procurement.<br/>Engineered for clarity.
            </h1>
            <p className="text-slate-300 text-base leading-relaxed">
              An end-to-end source-to-pay platform — Material Requisitions, Purchase Requests, RFQs with side-by-side
              quote comparison, Purchase Orders, Goods Receipts, and an AI co-pilot.
            </p>
          </div>
        </div>

        <div className="relative grid grid-cols-3 gap-6 pt-8 border-t border-slate-700">
          <div>
            <div className="font-display text-3xl font-black text-white tnum">8</div>
            <div className="text-xs uppercase tracking-widest text-slate-400 mt-1">Modules</div>
          </div>
          <div>
            <div className="font-display text-3xl font-black text-white tnum">5</div>
            <div className="text-xs uppercase tracking-widest text-slate-400 mt-1">Roles</div>
          </div>
          <div>
            <div className="font-display text-3xl font-black text-white tnum">AI</div>
            <div className="text-xs uppercase tracking-widest text-slate-400 mt-1">Co-Pilot</div>
          </div>
        </div>
      </div>

      {/* Right panel */}
      <div className="p-10 lg:p-16 flex flex-col justify-center">
        <div className="max-w-md">
          <div className="label-mini mb-2">Step 01 — Select Workspace</div>
          <h2 className="font-display text-3xl lg:text-4xl font-black text-slate-900 mb-2 tracking-tight">
            Choose your role
          </h2>
          <p className="text-sm text-slate-500 mb-8">
            Direct access — no password required. Each role has tailored permissions and dashboards.
          </p>

          <div className="space-y-2">
            {ROLES.map((r) => (
              <button
                key={r.id}
                onClick={() => pickRole(r.id)}
                data-testid={`role-${r.id}`}
                className="group w-full flex items-center justify-between p-4 border border-slate-200 hover:border-slate-900 bg-white hover:bg-slate-50 transition-all"
              >
                <div className="flex items-center gap-4">
                  <div className={`w-11 h-11 ${r.color} flex items-center justify-center text-white font-bold`}>
                    {r.name[0]}
                  </div>
                  <div className="text-left">
                    <div className="font-semibold text-slate-900">{r.name}</div>
                    <div className="text-xs text-slate-500">{r.subtitle}</div>
                  </div>
                </div>
                <ArrowRight size={18} weight="bold" className="text-slate-400 group-hover:text-slate-900 group-hover:translate-x-1 transition-all" />
              </button>
            ))}
          </div>

          <div className="flex items-center gap-6 mt-8 text-xs text-slate-500">
            <div className="flex items-center gap-1.5"><ShieldCheck size={14} weight="bold"/>Audit-trail ready</div>
            <div className="flex items-center gap-1.5"><Database size={14} weight="bold"/>Pre-seeded demo data</div>
          </div>
        </div>
      </div>
    </div>
  );
}
