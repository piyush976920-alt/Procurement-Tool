import React, { useEffect, useState } from "react";
import { api } from "../lib/procurement";
import { PageHeader, Section, Btn, Input, Select, Label, EmptyState } from "../components/UI";
import { StatusBadge } from "../components/StatusBadge";
import { Pencil, Trash, Plus, X, Star, EnvelopeSimple } from "@phosphor-icons/react";
import { toast, Toaster } from "sonner";

const BLANK = { code: "", name: "", email: "", phone: "", address: "", category: "General", rating: 4, status: "ACTIVE" };

export default function VendorsPage() {
  const [vendors, setVendors] = useState([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(null);
  const [form, setForm] = useState(BLANK);

  const load = async () => setVendors((await api.get("/vendors")).data);
  useEffect(() => { load(); }, []);

  const filtered = vendors.filter((v) =>
    [v.code, v.name, v.category, v.email].some((s) => s?.toLowerCase().includes(search.toLowerCase()))
  );

  const save = async () => {
    if (!form.code || !form.name) return toast.error("Code and name required");
    if (edit) { await api.put(`/vendors/${edit.id}`, form); toast.success("Vendor updated"); }
    else { await api.post("/vendors", form); toast.success("Vendor created"); }
    setOpen(false); setEdit(null); setForm(BLANK); load();
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this vendor?")) return;
    await api.delete(`/vendors/${id}`);
    toast.success("Deleted");
    load();
  };

  return (
    <Section>
      <Toaster position="top-right" richColors />
      <PageHeader
        subtitle="Master Data"
        title="Vendor Directory"
        actions={
          <>
            <Input placeholder="Search vendors…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-64" data-testid="vendors-search"/>
            <Btn data-testid="add-vendor-btn" onClick={() => { setEdit(null); setForm(BLANK); setOpen(true); }}>
              <Plus size={14} weight="bold" className="inline mr-1"/> New Vendor
            </Btn>
          </>
        }
      />

      <div className="bg-white border border-slate-200">
        {filtered.length === 0 ? (
          <EmptyState title="No vendors yet" />
        ) : (
          <table className="w-full swiss-table">
            <thead><tr>
              <th>Code</th><th>Name</th><th>Email</th><th>Category</th><th>Rating</th><th>Status</th><th className="text-right">Actions</th>
            </tr></thead>
            <tbody>
              {filtered.map((v) => (
                <tr key={v.id} data-testid={`vendor-row-${v.code}`}>
                  <td className="font-mono text-xs">{v.code}</td>
                  <td className="font-semibold">{v.name}</td>
                  <td className="text-xs">{v.email}</td>
                  <td>{v.category}</td>
                  <td>
                    <span className="inline-flex items-center gap-1 text-xs">
                      <Star size={12} weight="fill" className="text-amber-500"/>
                      {v.rating?.toFixed(1)}
                    </span>
                  </td>
                  <td><StatusBadge status={v.status}/></td>
                  <td className="text-right">
                    <button onClick={() => sendLink(v.id)} className="p-1.5 hover:bg-blue-50 text-blue-700" title="Send magic link" data-testid={`send-link-${v.code}`}><EnvelopeSimple size={14} weight="bold"/></button>
                    <button onClick={() => { setEdit(v); setForm(v); setOpen(true); }} className="p-1.5 hover:bg-slate-100"><Pencil size={14} weight="bold"/></button>
                    <button onClick={() => remove(v.id)} className="p-1.5 hover:bg-red-50 text-red-600"><Trash size={14} weight="bold"/></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 bg-slate-900/40 flex items-center justify-center z-50 p-4" onClick={() => setOpen(false)}>
          <div className="bg-white border border-slate-300 w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div className="font-display text-xl font-bold">{edit ? "Edit Vendor" : "New Vendor"}</div>
              <button onClick={() => setOpen(false)} className="p-1 hover:bg-slate-100"><X size={18}/></button>
            </div>
            <div className="p-6 grid grid-cols-2 gap-4">
              <div><Label>Code</Label><Input value={form.code} onChange={(e) => setForm({...form, code: e.target.value})} data-testid="vendor-code"/></div>
              <div><Label>Status</Label>
                <Select value={form.status} onChange={(e) => setForm({...form, status: e.target.value})}>
                  <option>ACTIVE</option><option>INACTIVE</option>
                </Select>
              </div>
              <div className="col-span-2"><Label>Name</Label><Input value={form.name} onChange={(e) => setForm({...form, name: e.target.value})} data-testid="vendor-name"/></div>
              <div><Label>Email</Label><Input value={form.email} onChange={(e) => setForm({...form, email: e.target.value})}/></div>
              <div><Label>Phone</Label><Input value={form.phone} onChange={(e) => setForm({...form, phone: e.target.value})}/></div>
              <div className="col-span-2"><Label>Address</Label><Input value={form.address} onChange={(e) => setForm({...form, address: e.target.value})}/></div>
              <div><Label>Category</Label>
                <Select value={form.category} onChange={(e) => setForm({...form, category: e.target.value})}>
                  {["General","Office","IT Hardware","Furniture","Safety","Services","Raw Materials"].map(c => <option key={c}>{c}</option>)}
                </Select>
              </div>
              <div><Label>Rating (0-5)</Label><Input type="number" min="0" max="5" step="0.1" value={form.rating} onChange={(e) => setForm({...form, rating: parseFloat(e.target.value) || 0})}/></div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
              <Btn variant="outline" onClick={() => setOpen(false)}>Cancel</Btn>
              <Btn onClick={save} data-testid="save-vendor-btn">Save</Btn>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}
