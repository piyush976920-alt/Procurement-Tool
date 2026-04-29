import React, { useEffect, useState } from "react";
import { api, fmtMoney } from "../lib/procurement";
import { PageHeader, Section, StatCard } from "../components/UI";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  PieChart, Pie, Cell, Legend, LineChart, Line
} from "recharts";

const COLORS = ["#002FA7", "#057A55", "#FACA15", "#E02424", "#6366F1", "#111827", "#F97316"];

export default function ReportsPage() {
  const [stats, setStats] = useState(null);
  const [vendors, setVendors] = useState([]);
  const [pos, setPOs] = useState([]);

  useEffect(() => {
    Promise.all([api.get("/dashboard/stats"), api.get("/vendors"), api.get("/pos")]).then(([s, v, p]) => {
      setStats(s.data); setVendors(v.data); setPOs(p.data);
    });
  }, []);

  if (!stats) return <Section><div>Loading…</div></Section>;

  // Spend by vendor + count
  const vendorSpend = {};
  pos.forEach(p => {
    vendorSpend[p.vendor_name] = vendorSpend[p.vendor_name] || { spend: 0, orders: 0 };
    vendorSpend[p.vendor_name].spend += p.total_amount || 0;
    vendorSpend[p.vendor_name].orders += 1;
  });
  const vendorBars = Object.entries(vendorSpend).map(([name, v]) => ({ name, spend: v.spend, orders: v.orders }));

  // PO by month (mock from created_at)
  const monthly = {};
  pos.forEach(p => {
    const d = new Date(p.created_at);
    const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
    monthly[key] = (monthly[key] || 0) + (p.total_amount || 0);
  });
  const monthlyArr = Object.entries(monthly).sort().map(([month, value]) => ({ month, value }));

  return (
    <Section>
      <PageHeader subtitle="Analytics" title="Reports & Insights"/>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard label="Total PO Spend" value={fmtMoney(stats.total_spend)} accent="text-[#002FA7]"/>
        <StatCard label="Active Vendors" value={vendors.filter(v => v.status === "ACTIVE").length}/>
        <StatCard label="Avg Vendor Rating" value={vendors.length ? (vendors.reduce((s, v) => s + (v.rating || 0), 0) / vendors.length).toFixed(2) : "0.00"}/>
        <StatCard label="Cycle: PR → PO" value="~3.4 days" hint="Avg approval-to-issue"/>
      </div>

      <div className="grid lg:grid-cols-2 gap-4 mb-8">
        <div className="bg-white border border-slate-200 p-6">
          <div className="label-mini mb-4">Spend by Category</div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={stats.spend_by_category}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB"/>
              <XAxis dataKey="name" tick={{ fontSize: 11 }}/>
              <YAxis tick={{ fontSize: 11 }}/>
              <Tooltip formatter={v => fmtMoney(v)}/>
              <Bar dataKey="value" fill="#002FA7"/>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white border border-slate-200 p-6">
          <div className="label-mini mb-4">Vendor Spend Distribution</div>
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie data={stats.top_vendors} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100}>
                {stats.top_vendors.map((e, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip formatter={v => fmtMoney(v)}/>
              <Legend wrapperStyle={{ fontSize: 11 }}/>
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white border border-slate-200 p-6">
          <div className="label-mini mb-4">PR Status Distribution</div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={stats.pr_status} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB"/>
              <XAxis type="number" tick={{ fontSize: 11 }}/>
              <YAxis dataKey="name" type="category" tick={{ fontSize: 11 }} width={120}/>
              <Tooltip/>
              <Bar dataKey="value" fill="#057A55"/>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white border border-slate-200 p-6">
          <div className="label-mini mb-4">Monthly PO Spend Trend</div>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={monthlyArr}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB"/>
              <XAxis dataKey="month" tick={{ fontSize: 11 }}/>
              <YAxis tick={{ fontSize: 11 }}/>
              <Tooltip formatter={v => fmtMoney(v)}/>
              <Line type="monotone" dataKey="value" stroke="#E02424" strokeWidth={2} dot={{ fill: "#E02424" }}/>
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white border border-slate-200">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 label-mini">Vendor Performance</div>
        <table className="w-full swiss-table">
          <thead><tr><th>Vendor</th><th>Category</th><th>Rating</th><th className="text-right">Spend</th><th>Orders</th></tr></thead>
          <tbody>
            {vendors.map(v => {
              const s = vendorSpend[v.name] || { spend: 0, orders: 0 };
              return (
                <tr key={v.id}>
                  <td className="font-semibold">{v.name}</td>
                  <td>{v.category}</td>
                  <td>★ {v.rating?.toFixed(1)}</td>
                  <td className="text-right tnum font-semibold">{fmtMoney(s.spend)}</td>
                  <td className="tnum">{s.orders}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
