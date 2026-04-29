import React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useRole } from "../lib/RoleContext";
import { ROLES } from "../lib/procurement";
import {
  House, Package, Storefront, ClipboardText, FileText, ChatsCircle,
  Receipt, ShoppingCart, ChartLine, SignOut, Sparkle, ListChecks,
  Wallet, FileMagnifyingGlass, ClockClockwise, EnvelopeSimple
} from "@phosphor-icons/react";

const navItems = [
  { to: "/dashboard", label: "Dashboard", icon: House, roles: ["admin","requester","approver","procurement","vendor"] },
  { to: "/items", label: "Items", icon: Package, roles: ["admin","procurement","requester"] },
  { to: "/vendors", label: "Vendors", icon: Storefront, roles: ["admin","procurement"] },
  { to: "/mr", label: "Material Requisitions", icon: ClipboardText, roles: ["admin","requester","approver","procurement"] },
  { to: "/pr", label: "Purchase Requisitions", icon: FileText, roles: ["admin","requester","approver","procurement"] },
  { to: "/rfq", label: "RFQs", icon: ChatsCircle, roles: ["admin","procurement","vendor"] },
  { to: "/po", label: "Purchase Orders", icon: ShoppingCart, roles: ["admin","procurement","vendor"] },
  { to: "/grn", label: "Goods Receipts", icon: Receipt, roles: ["admin","procurement"] },
  { to: "/invoices", label: "Invoices · 3-Way Match", icon: FileMagnifyingGlass, roles: ["admin","procurement","approver"] },
  { to: "/budgets", label: "Budgets", icon: Wallet, roles: ["admin","approver","procurement"] },
  { to: "/approval-matrix", label: "Approval Matrix", icon: ListChecks, roles: ["admin"] },
  { to: "/email-templates", label: "Email Templates", icon: EnvelopeSimple, roles: ["admin"] },
  { to: "/audit-log", label: "Audit Log", icon: ClockClockwise, roles: ["admin","approver"] },
  { to: "/reports", label: "Reports", icon: ChartLine, roles: ["admin","procurement","approver"] },
];

export default function Sidebar({ onAIToggle }) {
  const { role, userName, logout } = useRole();
  const navigate = useNavigate();
  const roleObj = ROLES.find((r) => r.id === role);

  const visible = navItems.filter((n) => n.roles.includes(role));

  return (
    <aside className="w-64 shrink-0 bg-white border-r border-slate-200 flex flex-col h-screen sticky top-0">
      <div className="px-6 py-5 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-[#002FA7] flex items-center justify-center">
            <span className="text-white text-sm font-black">P</span>
          </div>
          <div>
            <div className="font-display text-lg font-black text-slate-900 leading-none">PROCURIA</div>
            <div className="label-mini mt-0.5 text-[10px]">Procurement Suite</div>
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto py-4">
        {visible.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            data-testid={`nav-${it.to.slice(1)}`}
            className={({ isActive }) =>
              `flex items-center gap-3 px-6 py-2.5 text-sm transition-colors border-l-2 ${
                isActive
                  ? "border-[#002FA7] bg-slate-50 text-slate-900 font-semibold"
                  : "border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`
            }
          >
            <it.icon size={18} weight="bold" />
            <span>{it.label}</span>
          </NavLink>
        ))}
      </nav>

      <button
        onClick={onAIToggle}
        data-testid="ai-toggle-btn"
        className="mx-4 mb-3 flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
      >
        <Sparkle size={16} weight="fill" />
        AI Assistant
      </button>

      <div className="border-t border-slate-200 p-4">
        <div className="flex items-center gap-3">
          <div className={`w-9 h-9 ${roleObj?.color || "bg-slate-700"} flex items-center justify-center text-white font-bold text-sm`}>
            {userName?.[0] || "U"}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">{userName}</div>
            <div className="text-xs text-slate-500 truncate uppercase tracking-wider">{roleObj?.name}</div>
          </div>
          <button
            onClick={() => { logout(); navigate("/"); }}
            data-testid="logout-btn"
            className="p-2 text-slate-500 hover:text-red-600 transition-colors"
            title="Logout"
          >
            <SignOut size={18} weight="bold" />
          </button>
        </div>
      </div>
    </aside>
  );
}
