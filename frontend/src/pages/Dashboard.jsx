import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, fmtMoney } from "../lib/procurement";
import { useRole } from "../lib/RoleContext";
import { PageHeader, Section, StatCard, Btn } from "../components/UI";
import { StatusBadge } from "../components/StatusBadge";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from "recharts";

const COLORS = ["#002FA7", "#057A55", "#FACA15", "#E02424", "#111827", "#6366F1"];

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [recent, setRecent] = useState({ prs: [], pos: [], rfqs: [] });
  const { userName, role } = useRole();

  const load = async () => {
    const [s, prs, pos, rfqs] = await Promise.all([
      api.get("/dashboard/stats"),
      api.get("/prs"),
      api.get("/pos"),
      api.get("/rfqs"),
    ]);
    setStats(s.data);
    setRecent({ prs: prs.data.slice(0, 5), pos: pos.data.slice(0, 5), rfqs: rfqs.data.slice(0, 5) });
  };

  useEffect(() => { load(); }, []);

  const reseed = async () => {
    await api.post("/seed");
    await load();
  };

  if (!stats) {
    return <Section><div className="text-slate-500">Loading…</div></Section>;
  }

  return (
    <Section>
      <PageHeader
        subtitle={`Welcome, ${userName}`}
        title="Operations Overview"
        actions={
          <>
            <Btn variant="outline" onClick={reseed} data-testid="reseed-btn">Reseed Demo Data</Btn>
            <Link to="/pr/new"><Btn data-testid="quick-pr-btn">+ New PR</Btn></Link>
          </>
        }
      />

      {/* KPI grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard label="Total Spend (PO)" value={fmtMoney(stats.total_spend)} accent="text-[#002FA7]" hint={`Across ${stats.counts.pos} POs`} />
        <StatCard label="Pending Approvals" value={stats.pending_approvals} accent="text-amber-600" hint="PRs awaiting decision" />
        <StatCard label="Open RFQs" value={stats.open_rfqs} hint="Awaiting quotes/award" />
        <StatCard label="Pending Receipts" value={stats.pending_receipts} accent="text-rose-700" hint="Inbound goods" />
      </div>

      {/* Sub stats */}
      <div className="grid grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
        <StatCard label="MRs" value={stats.counts.mrs} />
        <StatCard label="PRs" value={stats.counts.prs} />
        <StatCard label="RFQs" value={stats.counts.rfqs} />
        <StatCard label="POs" value={stats.counts.pos} />
        <StatCard label="GRNs" value={stats.counts.grns} />
        <StatCard label="Vendors" value={stats.counts.vendors} />
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-4 mb-8">
        <div className="bg-white border border-slate-200 p-6">
          <div className="label-mini mb-4">Spend by Category</div>
          {stats.spend_by_category.length === 0 ? (
            <div className="text-sm text-slate-400 py-12 text-center">No spend recorded yet</div>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={stats.spend_by_category}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => fmtMoney(v)} />
                <Bar dataKey="value" fill="#002FA7" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white border border-slate-200 p-6">
          <div className="label-mini mb-4">Top Vendors by Spend</div>
          {stats.top_vendors.length === 0 ? (
            <div className="text-sm text-slate-400 py-12 text-center">No vendor spend yet</div>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={stats.top_vendors} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90}>
                  {stats.top_vendors.map((e, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v) => fmtMoney(v)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Recent activity tables */}
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <div className="label-mini">Recent PRs</div>
            <Link to="/pr" className="text-xs text-[#002FA7] hover:underline">View all</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {recent.prs.length === 0 && <div className="p-5 text-sm text-slate-400">No PRs yet</div>}
            {recent.prs.map((p) => (
              <Link key={p.id} to={`/pr/${p.id}`} className="block px-5 py-3 hover:bg-slate-50">
                <div className="flex items-center justify-between">
                  <div className="font-mono text-xs text-slate-500">{p.pr_no}</div>
                  <StatusBadge status={p.status} />
                </div>
                <div className="text-sm font-semibold text-slate-900 mt-1 truncate">{p.title}</div>
                <div className="text-xs text-slate-500">{fmtMoney(p.total_amount)}</div>
              </Link>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <div className="label-mini">Recent RFQs</div>
            <Link to="/rfq" className="text-xs text-[#002FA7] hover:underline">View all</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {recent.rfqs.length === 0 && <div className="p-5 text-sm text-slate-400">No RFQs yet</div>}
            {recent.rfqs.map((r) => (
              <Link key={r.id} to={`/rfq/${r.id}`} className="block px-5 py-3 hover:bg-slate-50">
                <div className="flex items-center justify-between">
                  <div className="font-mono text-xs text-slate-500">{r.rfq_no}</div>
                  <StatusBadge status={r.status} />
                </div>
                <div className="text-sm font-semibold text-slate-900 mt-1 truncate">{r.title}</div>
                <div className="text-xs text-slate-500">{r.quotes?.length || 0} quotes</div>
              </Link>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <div className="label-mini">Recent POs</div>
            <Link to="/po" className="text-xs text-[#002FA7] hover:underline">View all</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {recent.pos.length === 0 && <div className="p-5 text-sm text-slate-400">No POs yet</div>}
            {recent.pos.map((p) => (
              <Link key={p.id} to={`/po/${p.id}`} className="block px-5 py-3 hover:bg-slate-50">
                <div className="flex items-center justify-between">
                  <div className="font-mono text-xs text-slate-500">{p.po_no}</div>
                  <StatusBadge status={p.status} />
                </div>
                <div className="text-sm font-semibold text-slate-900 mt-1 truncate">{p.vendor_name}</div>
                <div className="text-xs text-slate-500">{fmtMoney(p.total_amount)}</div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}
