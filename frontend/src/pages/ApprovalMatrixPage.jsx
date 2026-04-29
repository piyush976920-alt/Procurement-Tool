import React, { useEffect, useState } from "react";
import { api, fmtMoney } from "../lib/procurement";
import { PageHeader, Section, Btn, Input, Select, Label, EmptyState } from "../components/UI";
import { Plus, Trash, Pencil, X, ArrowDown } from "@phosphor-icons/react";
import { toast, Toaster } from "sonner";

const BLANK_STAGE = { role: "Approver", approver_name: "" };
const BLANK = { name: "", scope: "ALL", scope_value: "", min_amount: 0, max_amount: 999999999, stages: [BLANK_STAGE], active: true, priority: 100 };

export default function ApprovalMatrixPage() {
  const [rules, setRules] = useState([]);
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(null);
  const [form, setForm] = useState(BLANK);

  const load = async () => setRules((await api.get("/approval-rules")).data);
  useEffect(() => { load(); }, []);

  const addStage = () => setForm({ ...form, stages: [...form.stages, { role: "Department Head", approver_name: "" }] });
  const removeStage = (i) => setForm({ ...form, stages: form.stages.filter((_, idx) => idx !== i) });
  const updStage = (i, patch) => setForm({ ...form, stages: form.stages.map((s, idx) => idx === i ? { ...s, ...patch } : s) });

  const save = async () => {
    if (!form.name) return toast.error("Name required");
    if (form.stages.length === 0) return toast.error("At least one stage required");
    const payload = { ...form, min_amount: parseFloat(form.min_amount) || 0, max_amount: parseFloat(form.max_amount) || 999999999, priority: parseInt(form.priority) || 100 };
    if (edit) { await api.put(`/approval-rules/${edit.id}`, payload); toast.success("Rule updated"); }
    else { await api.post("/approval-rules", payload); toast.success("Rule created"); }
    setOpen(false); setEdit(null); setForm(BLANK); load();
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this rule?")) return;
    await api.delete(`/approval-rules/${id}`);
    toast.success("Deleted");
    load();
  };

  return (
    <Section>
      <Toaster position="top-right" richColors/>
      <PageHeader
        subtitle="Configuration"
        title="Approval Matrix"
        actions={<Btn data-testid="add-rule-btn" onClick={() => { setEdit(null); setForm(BLANK); setOpen(true); }}><Plus size={14} weight="bold" className="inline mr-1"/>New Rule</Btn>}
      />

      <div className="bg-amber-50 border border-amber-300 p-4 mb-6 text-sm text-amber-900">
        Rules are evaluated in priority order (lower = higher priority). When a Purchase Requisition is submitted, the first matching rule generates the approval pipeline.
      </div>

      <div className="bg-white border border-slate-200">
        {rules.length === 0 ? <EmptyState title="No approval rules" hint="Create rules to control PR approval workflows"/> : (
          <table className="w-full swiss-table">
            <thead><tr>
              <th>Priority</th><th>Name</th><th>Scope</th><th>Amount Range</th><th>Stages</th><th>Status</th><th className="text-right">Actions</th>
            </tr></thead>
            <tbody>
              {rules.map(r => (
                <tr key={r.id} data-testid={`rule-row-${r.name}`}>
                  <td className="font-mono text-xs">{r.priority}</td>
                  <td className="font-semibold">{r.name}</td>
                  <td className="text-xs">{r.scope}{r.scope !== "ALL" && ` · ${r.scope_value}`}</td>
                  <td className="font-mono text-xs">{fmtMoney(r.min_amount)} – {r.max_amount >= 999999999 ? "∞" : fmtMoney(r.max_amount)}</td>
                  <td>
                    <div className="flex items-center gap-1 flex-wrap">
                      {r.stages.map((s, i) => (
                        <React.Fragment key={i}>
                          <span className="px-2 py-0.5 bg-slate-100 text-xs">{s.role}{s.approver_name ? ` · ${s.approver_name}` : ""}</span>
                          {i < r.stages.length - 1 && <span className="text-slate-400">→</span>}
                        </React.Fragment>
                      ))}
                    </div>
                  </td>
                  <td><span className={`status-badge ${r.active ? "status-approved" : "status-rejected"}`}>{r.active ? "ACTIVE" : "INACTIVE"}</span></td>
                  <td className="text-right">
                    <button onClick={() => { setEdit(r); setForm(r); setOpen(true); }} className="p-1.5 hover:bg-slate-100"><Pencil size={14} weight="bold"/></button>
                    <button onClick={() => remove(r.id)} className="p-1.5 hover:bg-red-50 text-red-600"><Trash size={14} weight="bold"/></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 bg-slate-900/40 flex items-center justify-center z-50 p-4" onClick={() => setOpen(false)}>
          <div className="bg-white border border-slate-300 w-full max-w-3xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="font-display text-xl font-bold">{edit ? "Edit Rule" : "New Approval Rule"}</div>
              <button onClick={() => setOpen(false)} className="p-1 hover:bg-slate-100"><X size={18}/></button>
            </div>
            <div className="p-6 grid grid-cols-2 gap-4">
              <div className="col-span-2"><Label>Rule Name</Label><Input value={form.name} onChange={(e) => setForm({...form, name: e.target.value})} data-testid="rule-name"/></div>
              <div><Label>Scope</Label>
                <Select value={form.scope} onChange={(e) => setForm({...form, scope: e.target.value})}>
                  <option value="ALL">All</option><option value="DEPARTMENT">Department</option><option value="CATEGORY">Category</option>
                </Select>
              </div>
              <div><Label>Scope Value</Label><Input placeholder="Engineering / IT Hardware …" value={form.scope_value} onChange={(e) => setForm({...form, scope_value: e.target.value})} disabled={form.scope === "ALL"}/></div>
              <div><Label>Min Amount</Label><Input type="number" value={form.min_amount} onChange={(e) => setForm({...form, min_amount: e.target.value})}/></div>
              <div><Label>Max Amount</Label><Input type="number" value={form.max_amount} onChange={(e) => setForm({...form, max_amount: e.target.value})}/></div>
              <div><Label>Priority (lower = higher)</Label><Input type="number" value={form.priority} onChange={(e) => setForm({...form, priority: e.target.value})}/></div>
              <div><Label>Active</Label>
                <Select value={form.active ? "yes" : "no"} onChange={(e) => setForm({...form, active: e.target.value === "yes"})}>
                  <option value="yes">Active</option><option value="no">Inactive</option>
                </Select>
              </div>

              <div className="col-span-2 mt-2">
                <div className="flex items-center justify-between mb-2">
                  <Label>Approval Stages</Label>
                  <Btn variant="outline" onClick={addStage} data-testid="add-stage-btn"><Plus size={12} weight="bold" className="inline mr-1"/>Add Stage</Btn>
                </div>
                <div className="space-y-2">
                  {form.stages.map((s, i) => (
                    <div key={i} className="grid grid-cols-[40px_1fr_1fr_40px] gap-2 items-center">
                      <div className="font-mono text-xs text-slate-500">#{i + 1}</div>
                      <Select value={s.role} onChange={(e) => updStage(i, { role: e.target.value })}>
                        {["Approver","Department Head","Finance","CFO","CEO","Procurement Officer"].map(r => <option key={r}>{r}</option>)}
                      </Select>
                      <Input placeholder="Approver name (optional)" value={s.approver_name} onChange={(e) => updStage(i, { approver_name: e.target.value })}/>
                      <button onClick={() => removeStage(i)} className="p-1.5 hover:bg-red-50 text-red-600 justify-self-end"><Trash size={14} weight="bold"/></button>
                    </div>
                  ))}
                  {form.stages.length > 1 && (
                    <div className="text-xs text-slate-500 flex items-center gap-1 mt-2">
                      <ArrowDown size={10}/> Stages run sequentially. Each stage must approve before the next.
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
              <Btn variant="outline" onClick={() => setOpen(false)}>Cancel</Btn>
              <Btn onClick={save} data-testid="save-rule-btn">Save Rule</Btn>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}
