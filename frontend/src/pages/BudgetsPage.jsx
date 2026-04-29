import React, { useEffect, useState } from "react";
import { api, fmtMoney } from "../lib/procurement";
import { PageHeader, Section, Btn, Input, Select, Label, EmptyState } from "../components/UI";
import { Plus, Trash, Pencil, X } from "@phosphor-icons/react";
import { toast, Toaster } from "sonner";

const now = new Date();
const monthlyLabel = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
const BLANK = { name: "", scope: "DEPARTMENT", scope_value: "", period: "MONTHLY", period_label: monthlyLabel, amount: 0, notes: "" };

export default function BudgetsPage() {
  const [budgets, setBudgets] = useState([]);
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(null);
  const [form, setForm] = useState(BLANK);

  const load = async () => setBudgets((await api.get("/budgets-with-utilization")).data);
  useEffect(() => { load(); }, []);

  const save = async () => {
    if (!form.name) return toast.error("Name required");
    if (!form.scope_value) return toast.error("Scope value required");
    const payload = { ...form, amount: parseFloat(form.amount) || 0 };
    if (edit) { await api.put(`/budgets/${edit.id}`, payload); toast.success("Budget updated"); }
    else { await api.post("/budgets", payload); toast.success("Budget created"); }
    setOpen(false); setEdit(null); setForm(BLANK); load();
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this budget?")) return;
    await api.delete(`/budgets/${id}`);
    toast.success("Deleted");
    load();
  };

  return (
    <Section>
      <Toaster position="top-right" richColors/>
      <PageHeader
        subtitle="Configuration"
        title="Budget Controls"
        actions={<Btn data-testid="add-budget-btn" onClick={() => { setEdit(null); setForm({ ...BLANK, period_label: monthlyLabel }); setOpen(true); }}><Plus size={14} weight="bold" className="inline mr-1"/>New Budget</Btn>}
      />

      <div className="grid lg:grid-cols-3 gap-4 mb-6">
        {budgets.length === 0 ? <div className="lg:col-span-3"><EmptyState title="No budgets" hint="Create budgets by Department, Cost Center, or Category"/></div> : budgets.map(b => {
          const pct = Math.min(b.utilization_pct, 100);
          const overBudget = b.utilization_pct > 100;
          return (
            <div key={b.id} className="bg-white border border-slate-200 p-5" data-testid={`budget-card-${b.name}`}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="label-mini">{b.scope} · {b.period}</div>
                  <div className="font-display text-lg font-bold mt-1">{b.name}</div>
                  <div className="text-xs text-slate-500">{b.scope_value} · {b.period_label}</div>
                </div>
                <div className="flex gap-1">
                  <button onClick={() => { setEdit(b); setForm(b); setOpen(true); }} className="p-1.5 hover:bg-slate-100"><Pencil size={14} weight="bold"/></button>
                  <button onClick={() => remove(b.id)} className="p-1.5 hover:bg-red-50 text-red-600"><Trash size={14} weight="bold"/></button>
                </div>
              </div>

              <div className="mt-4">
                <div className="flex items-end justify-between">
                  <span className="font-display text-2xl font-black tnum">{fmtMoney(b.used)}</span>
                  <span className="text-xs text-slate-500">of {fmtMoney(b.limit)}</span>
                </div>
                <div className="h-2 bg-slate-100 mt-2 relative">
                  <div className={`h-full ${overBudget ? "bg-red-600" : pct > 80 ? "bg-amber-500" : "bg-emerald-600"}`} style={{ width: `${pct}%` }}/>
                </div>
                <div className="flex justify-between text-xs mt-1.5">
                  <span className={overBudget ? "text-red-600 font-semibold" : "text-slate-500"}>{b.utilization_pct.toFixed(1)}% utilized</span>
                  <span className={`tnum ${overBudget ? "text-red-600" : "text-slate-500"}`}>{fmtMoney(b.remaining)} {overBudget ? "over" : "left"}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {open && (
        <div className="fixed inset-0 bg-slate-900/40 flex items-center justify-center z-50 p-4" onClick={() => setOpen(false)}>
          <div className="bg-white border border-slate-300 w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="font-display text-xl font-bold">{edit ? "Edit Budget" : "New Budget"}</div>
              <button onClick={() => setOpen(false)} className="p-1 hover:bg-slate-100"><X size={18}/></button>
            </div>
            <div className="p-6 grid grid-cols-2 gap-4">
              <div className="col-span-2"><Label>Budget Name</Label><Input value={form.name} onChange={(e) => setForm({...form, name: e.target.value})} data-testid="budget-name"/></div>
              <div><Label>Scope</Label>
                <Select value={form.scope} onChange={(e) => setForm({...form, scope: e.target.value})}>
                  <option value="DEPARTMENT">Department</option>
                  <option value="COST_CENTER">Cost Center</option>
                  <option value="CATEGORY">Category</option>
                </Select>
              </div>
              <div><Label>Scope Value</Label><Input placeholder={form.scope === "CATEGORY" ? "IT Hardware" : "Engineering"} value={form.scope_value} onChange={(e) => setForm({...form, scope_value: e.target.value})}/></div>
              <div><Label>Period</Label>
                <Select value={form.period} onChange={(e) => setForm({...form, period: e.target.value})}>
                  <option value="MONTHLY">Monthly</option><option value="QUARTERLY">Quarterly</option><option value="YEARLY">Yearly</option>
                </Select>
              </div>
              <div><Label>Period Label</Label><Input placeholder="2026-02 / 2026-Q1 / 2026" value={form.period_label} onChange={(e) => setForm({...form, period_label: e.target.value})}/></div>
              <div className="col-span-2"><Label>Amount</Label><Input type="number" value={form.amount} onChange={(e) => setForm({...form, amount: e.target.value})}/></div>
              <div className="col-span-2"><Label>Notes</Label><Input value={form.notes} onChange={(e) => setForm({...form, notes: e.target.value})}/></div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
              <Btn variant="outline" onClick={() => setOpen(false)}>Cancel</Btn>
              <Btn onClick={save} data-testid="save-budget-btn">Save Budget</Btn>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}
