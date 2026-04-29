import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, fmtDateTime } from "../lib/procurement";
import { PageHeader, Section, Input, Select, EmptyState } from "../components/UI";
import { StatusBadge } from "../components/StatusBadge";
import { ClockClockwise } from "@phosphor-icons/react";

const ENTITY_TYPES = ["", "PR", "PO", "RFQ", "GRN", "INVOICE"];

export default function AuditLogPage() {
  const [params, setParams] = useSearchParams();
  const [entries, setEntries] = useState([]);
  const [filter, setFilter] = useState({
    entity_type: params.get("entity_type") || "",
    search: "",
  });

  const load = async () => {
    const q = new URLSearchParams();
    if (filter.entity_type) q.set("entity_type", filter.entity_type);
    if (params.get("entity_id")) q.set("entity_id", params.get("entity_id"));
    q.set("limit", "300");
    const res = await api.get(`/audit-log?${q.toString()}`);
    setEntries(res.data);
  };
  useEffect(() => { load(); }, [filter.entity_type, params]);

  const filtered = entries.filter((e) => {
    if (!filter.search) return true;
    const s = filter.search.toLowerCase();
    return [e.entity_no, e.actor, e.action, e.comment].some(v => (v || "").toLowerCase().includes(s));
  });

  return (
    <Section>
      <PageHeader
        subtitle="Compliance"
        title="Audit Log"
        actions={
          <>
            <Select value={filter.entity_type} onChange={(e) => setFilter({...filter, entity_type: e.target.value})} className="w-40" data-testid="audit-type-filter">
              {ENTITY_TYPES.map(t => <option key={t} value={t}>{t || "All entities"}</option>)}
            </Select>
            <Input placeholder="Search entries…" value={filter.search} onChange={(e) => setFilter({...filter, search: e.target.value})} className="w-64" data-testid="audit-search"/>
          </>
        }
      />

      <div className="bg-white border border-slate-200">
        {filtered.length === 0 ? (
          <EmptyState title="No audit entries" hint="Decision events and status changes will appear here"/>
        ) : (
          <table className="w-full swiss-table">
            <thead><tr>
              <th className="w-44">Timestamp</th>
              <th className="w-20">Entity</th>
              <th className="w-32">Document</th>
              <th className="w-32">Action</th>
              <th className="w-40">Actor</th>
              <th>Transition</th>
              <th>Comment</th>
            </tr></thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.id} data-testid={`audit-row-${e.id}`}>
                  <td className="font-mono text-xs whitespace-nowrap">{fmtDateTime(e.timestamp)}</td>
                  <td><span className="px-2 py-0.5 text-xs font-semibold tracking-wide uppercase bg-slate-100 border border-slate-300">{e.entity_type}</span></td>
                  <td className="font-mono text-xs">{e.entity_no}</td>
                  <td><span className="font-semibold text-xs uppercase tracking-wider text-[#002FA7]">{e.action.replace(/_/g, " ")}</span></td>
                  <td className="text-sm">{e.actor || "—"}</td>
                  <td>
                    {(e.before_status || e.after_status) ? (
                      <div className="flex items-center gap-2 text-xs">
                        {e.before_status && <StatusBadge status={e.before_status}/>}
                        {e.before_status && e.after_status && <span className="text-slate-400">→</span>}
                        {e.after_status && <StatusBadge status={e.after_status}/>}
                      </div>
                    ) : "—"}
                  </td>
                  <td className="text-sm text-slate-600">{e.comment || (e.metadata && Object.keys(e.metadata).length ? <span className="text-xs text-slate-400 font-mono">{JSON.stringify(e.metadata)}</span> : "—")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Section>
  );
}

// Compact timeline component for embedding in detail pages
export function AuditTimeline({ entityType, entityId }) {
  const [entries, setEntries] = useState([]);
  useEffect(() => {
    api.get(`/audit-log?entity_type=${entityType}&entity_id=${entityId}&limit=50`)
      .then(r => setEntries(r.data));
  }, [entityType, entityId]);

  if (entries.length === 0) return null;

  return (
    <div className="bg-white border border-slate-200 mb-6">
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 label-mini flex items-center gap-1">
        <ClockClockwise size={12} weight="bold"/> Activity Trail
      </div>
      <div className="p-4 space-y-3">
        {entries.map(e => (
          <div key={e.id} className="flex gap-3 text-sm">
            <div className="font-mono text-xs text-slate-400 whitespace-nowrap w-32">{fmtDateTime(e.timestamp)}</div>
            <div className="flex-1">
              <div>
                <span className="font-semibold text-[#002FA7] uppercase tracking-wider text-xs">{e.action.replace(/_/g, " ")}</span>
                {e.actor && <span className="text-slate-500 text-xs ml-2">by {e.actor}</span>}
                {(e.before_status && e.after_status) && (
                  <span className="text-xs text-slate-500 ml-2">{e.before_status} → {e.after_status}</span>
                )}
              </div>
              {e.comment && <div className="text-xs text-slate-600 mt-0.5">{e.comment}</div>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
