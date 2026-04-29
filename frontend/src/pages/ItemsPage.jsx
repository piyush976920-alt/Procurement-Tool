import React, { useEffect, useState } from "react";
import { api, fmtMoney } from "../lib/procurement";
import { PageHeader, Section, Btn, Input, Select, Label, EmptyState } from "../components/UI";
import { Pencil, Trash, Plus, X } from "@phosphor-icons/react";
import { toast, Toaster } from "sonner";

const BLANK = { code: "", name: "", description: "", category: "General", uom: "EA", unit_price: 0, stock: 0 };

export default function ItemsPage() {
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(null);
  const [form, setForm] = useState(BLANK);

  const load = async () => {
    const r = await api.get("/items");
    setItems(r.data);
  };
  useEffect(() => { load(); }, []);

  const filtered = items.filter((i) =>
    [i.code, i.name, i.category].some((v) => v?.toLowerCase().includes(search.toLowerCase()))
  );

  const save = async () => {
    if (!form.code || !form.name) {
      toast.error("Code and name are required");
      return;
    }
    if (edit) {
      await api.put(`/items/${edit.id}`, form);
      toast.success("Item updated");
    } else {
      await api.post("/items", form);
      toast.success("Item created");
    }
    setOpen(false);
    setEdit(null);
    setForm(BLANK);
    load();
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this item?")) return;
    await api.delete(`/items/${id}`);
    toast.success("Deleted");
    load();
  };

  return (
    <Section>
      <Toaster position="top-right" richColors />
      <PageHeader
        subtitle="Master Data"
        title="Item Catalog"
        actions={
          <>
            <Input
              placeholder="Search items…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              data-testid="items-search"
              className="w-64"
            />
            <Btn data-testid="add-item-btn" onClick={() => { setEdit(null); setForm(BLANK); setOpen(true); }}>
              <Plus size={14} weight="bold" className="inline mr-1" /> New Item
            </Btn>
          </>
        }
      />

      <div className="bg-white border border-slate-200">
        {filtered.length === 0 ? (
          <EmptyState title="No items found" hint="Create your first item to get started" />
        ) : (
          <table className="w-full swiss-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Category</th>
                <th>UoM</th>
                <th className="text-right">Unit Price</th>
                <th className="text-right">Stock</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((i) => (
                <tr key={i.id} data-testid={`item-row-${i.code}`}>
                  <td className="font-mono text-xs">{i.code}</td>
                  <td className="font-semibold">{i.name}</td>
                  <td>{i.category}</td>
                  <td className="font-mono text-xs">{i.uom}</td>
                  <td className="text-right tnum">{fmtMoney(i.unit_price)}</td>
                  <td className="text-right tnum">{i.stock}</td>
                  <td className="text-right">
                    <button onClick={() => { setEdit(i); setForm(i); setOpen(true); }} className="p-1.5 hover:bg-slate-100" data-testid={`edit-item-${i.code}`}>
                      <Pencil size={14} weight="bold" />
                    </button>
                    <button onClick={() => remove(i.id)} className="p-1.5 hover:bg-red-50 text-red-600" data-testid={`delete-item-${i.code}`}>
                      <Trash size={14} weight="bold" />
                    </button>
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
              <div>
                <div className="label-mini">{edit ? "Edit" : "New"}</div>
                <div className="font-display text-xl font-bold">{edit ? edit.name : "Create Item"}</div>
              </div>
              <button onClick={() => setOpen(false)} className="p-1 hover:bg-slate-100"><X size={18}/></button>
            </div>
            <div className="p-6 grid grid-cols-2 gap-4">
              <div><Label>Item Code</Label><Input value={form.code} onChange={(e) => setForm({...form, code: e.target.value})} data-testid="item-code"/></div>
              <div><Label>UoM</Label><Input value={form.uom} onChange={(e) => setForm({...form, uom: e.target.value})}/></div>
              <div className="col-span-2"><Label>Name</Label><Input value={form.name} onChange={(e) => setForm({...form, name: e.target.value})} data-testid="item-name"/></div>
              <div className="col-span-2"><Label>Description</Label><Input value={form.description} onChange={(e) => setForm({...form, description: e.target.value})}/></div>
              <div>
                <Label>Category</Label>
                <Select value={form.category} onChange={(e) => setForm({...form, category: e.target.value})}>
                  {["General","IT Hardware","Furniture","Stationery","Accessories","Safety","Services","Raw Materials"].map(c => <option key={c}>{c}</option>)}
                </Select>
              </div>
              <div><Label>Unit Price</Label><Input type="number" value={form.unit_price} onChange={(e) => setForm({...form, unit_price: parseFloat(e.target.value) || 0})}/></div>
              <div><Label>Stock</Label><Input type="number" value={form.stock} onChange={(e) => setForm({...form, stock: parseFloat(e.target.value) || 0})}/></div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
              <Btn variant="outline" onClick={() => setOpen(false)}>Cancel</Btn>
              <Btn onClick={save} data-testid="save-item-btn">Save Item</Btn>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}
