import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, fmtMoney, fmtMoneyDetailed, fmtDate, API, CURRENCIES } from "../lib/procurement";
import { useRole } from "../lib/RoleContext";
import { PageHeader, Section, Btn, Input, Select, Label, Textarea, EmptyState } from "../components/UI";
import { StatusBadge } from "../components/StatusBadge";
import LineItemsEditor from "../components/LineItemsEditor";
import { AuditTimeline } from "./AuditLogPage";
import { Plus, ArrowRight, ArrowLeft, FilePdf, Receipt as ReceiptIcon } from "@phosphor-icons/react";
import { toast, Toaster } from "sonner";

export function POListPage() {
  const [list, setList] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  useEffect(() => { api.get("/pos").then(r => setList(r.data)); }, []);
  const filtered = list.filter((p) =>
    (statusFilter === "ALL" || p.status === statusFilter) &&
    [p.po_no, p.vendor_name, p.issued_by].some((s) => s?.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <Section>
      <PageHeader
        subtitle="Procure to Pay"
        title="Purchase Orders"
        actions={
          <>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-44">
              {["ALL","DRAFT","APPROVED","SENT","PARTIALLY_RECEIVED","RECEIVED","CLOSED","CANCELLED"].map(s => <option key={s}>{s}</option>)}
            </Select>
            <Input placeholder="Search POs…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-64" data-testid="po-search"/>
            <Link to="/po/new"><Btn data-testid="new-po-btn"><Plus size={14} weight="bold" className="inline mr-1"/>New PO</Btn></Link>
          </>
        }
      />
      <div className="bg-white border border-slate-200">
        {filtered.length === 0 ? <EmptyState title="No POs"/> : (
          <table className="w-full swiss-table">
            <thead><tr><th>PO No.</th><th>Vendor</th><th>Issued By</th><th>Items</th><th>Expected</th><th className="text-right">Total</th><th>Status</th></tr></thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="cursor-pointer" onClick={() => window.location.assign(`/po/${p.id}`)} data-testid={`po-row-${p.po_no}`}>
                  <td className="font-mono text-xs">{p.po_no}</td>
                  <td className="font-semibold">{p.vendor_name}</td>
                  <td>{p.issued_by}</td>
                  <td className="tnum">{p.items?.length || 0}</td>
                  <td>{fmtDate(p.expected_delivery)}</td>
                  <td className="text-right tnum font-semibold">{fmtMoney(p.total_amount)}</td>
                  <td><StatusBadge status={p.status}/></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Section>
  );
}

export function POFormPage() {
  const navigate = useNavigate();
  const { userName } = useRole();
  const [items, setItems] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [form, setForm] = useState({
    vendor_id: "", issued_by: userName || "", currency: "USD",
    delivery_address: "HQ Receiving Dock, 1 Corporate Plaza",
    expected_delivery: "", payment_terms: "NET 30", notes: ""
  });

  useEffect(() => {
    Promise.all([api.get("/items"), api.get("/vendors")]).then(([c, v]) => {
      setCatalog(c.data); setVendors(v.data);
    });
  }, []);

  const submit = async () => {
    if (!form.vendor_id) return toast.error("Select vendor");
    if (items.length === 0) return toast.error("Add line items");
    const v = vendors.find(x => x.id === form.vendor_id);
    const res = await api.post("/pos", { ...form, vendor_name: v?.name || "", items });
    toast.success(`PO ${res.data.po_no} created`);
    navigate(`/po/${res.data.id}`);
  };

  return (
    <Section>
      <Toaster position="top-right" richColors/>
      <PageHeader
        subtitle="Create Purchase Order"
        title="New PO"
        actions={<><Btn variant="outline" onClick={() => navigate("/po")}>Cancel</Btn><Btn onClick={submit} data-testid="submit-po-btn">Create PO</Btn></>}
      />
      <div className="bg-white border border-slate-200 p-6 grid grid-cols-2 gap-4 mb-6">
        <div><Label>Vendor</Label>
          <Select value={form.vendor_id} onChange={(e) => setForm({...form, vendor_id: e.target.value})} data-testid="po-vendor">
            <option value="">— Select Vendor —</option>
            {vendors.map(v => <option key={v.id} value={v.id}>{v.code} · {v.name}</option>)}
          </Select>
        </div>
        <div><Label>Issued By</Label><Input value={form.issued_by} onChange={(e) => setForm({...form, issued_by: e.target.value})}/></div>
        <div><Label>Currency</Label>
          <Select value={form.currency} onChange={(e) => setForm({...form, currency: e.target.value})}>
            {CURRENCIES.map(c => <option key={c}>{c}</option>)}
          </Select>
        </div>
        <div><Label>Expected Delivery</Label><Input type="date" value={form.expected_delivery} onChange={(e) => setForm({...form, expected_delivery: e.target.value})}/></div>
        <div><Label>Payment Terms</Label>
          <Select value={form.payment_terms} onChange={(e) => setForm({...form, payment_terms: e.target.value})}>
            <option>NET 15</option><option>NET 30</option><option>NET 45</option><option>NET 60</option><option>COD</option>
          </Select>
        </div>
        <div className="col-span-2"><Label>Delivery Address</Label><Input value={form.delivery_address} onChange={(e) => setForm({...form, delivery_address: e.target.value})}/></div>
        <div className="col-span-2"><Label>Notes</Label><Textarea rows="3" value={form.notes} onChange={(e) => setForm({...form, notes: e.target.value})}/></div>
      </div>
      <LineItemsEditor items={items} setItems={setItems} catalog={catalog} currency={form.currency}/>
    </Section>
  );
}

export function PODetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [po, setPO] = useState(null);
  const [suggestion, setSuggestion] = useState(null);
  const load = async () => {
    setPO((await api.get(`/pos/${id}`)).data);
    try {
      const s = (await api.get(`/pos/${id}/suggest-invoice`)).data;
      setSuggestion(s);
    } catch { /* ignore */ }
  };
  useEffect(() => { load(); }, [id]);
  if (!po) return <Section><div>Loading…</div></Section>;

  const setStatus = async (s) => { await api.patch(`/pos/${id}/status`, { status: s }); toast.success(`Status: ${s}`); load(); };

  const createInvoice = () => {
    navigate(`/invoices/new?poRef=${id}`);
  };

  return (
    <Section>
      <Toaster position="top-right" richColors/>
      <button onClick={() => navigate("/po")} className="text-sm text-slate-500 hover:text-slate-900 mb-4 flex items-center gap-1"><ArrowLeft size={14} weight="bold"/>Back to PO list</button>
      <PageHeader
        subtitle={`PO · ${po.po_no}`}
        title={po.vendor_name}
        actions={
          <>
            <StatusBadge status={po.status}/>
            <a href={`${API}/pos/${id}/pdf`} target="_blank" rel="noreferrer">
              <Btn variant="outline" data-testid="po-pdf-btn"><FilePdf size={14} weight="bold" className="inline mr-1"/>PDF</Btn>
            </a>
            {po.status === "DRAFT" && <Btn variant="success" onClick={() => setStatus("APPROVED")} data-testid="approve-po">Approve</Btn>}
            {po.status === "APPROVED" && <Btn onClick={() => setStatus("SENT")} data-testid="send-po">Mark as Sent</Btn>}
            {(po.status === "SENT" || po.status === "APPROVED" || po.status === "PARTIALLY_RECEIVED") && (
              <Btn onClick={() => navigate(`/grn/new?poRef=${id}`)} data-testid="receive-po">Record Receipt <ArrowRight size={14} weight="bold" className="inline ml-1"/></Btn>
            )}
            {suggestion?.can_invoice && (
              <Btn onClick={createInvoice} data-testid="create-invoice-from-po"><ReceiptIcon size={14} weight="bold" className="inline mr-1"/>Create Invoice</Btn>
            )}
          </>
        }
      />

      {suggestion?.can_invoice && (
        <div className="bg-blue-50 border border-blue-300 p-4 mb-6 flex items-center justify-between" data-testid="invoice-suggestion">
          <div>
            <div className="label-mini text-blue-700 mb-1">Invoice Ready</div>
            <div className="text-sm">Goods received from {suggestion.grn_count} GRN(s) — billable lines available. Click <strong>Create Invoice</strong> to auto-prefill from PO + GRN data and run three-way match.</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Detail label="Issued By" val={po.issued_by}/>
        <Detail label="Expected Delivery" val={fmtDate(po.expected_delivery)}/>
        <Detail label="Payment Terms" val={po.payment_terms}/>
        <Detail label={`Total (${po.currency || "USD"})`} val={fmtMoneyDetailed(po.total_amount, po.currency)}/>
      </div>

      <AuditTimeline entityType="PO" entityId={id}/>

      <div className="bg-white border border-slate-200 p-4 mb-6">
        <div className="label-mini mb-1">Delivery Address</div>
        <div className="text-sm">{po.delivery_address || "—"}</div>
      </div>

      <div className="bg-white border border-slate-200">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 label-mini">Line Items</div>
        <table className="w-full swiss-table">
          <thead><tr><th>Code</th><th>Item</th><th>Qty</th><th>UoM</th><th className="text-right">Unit Price</th><th className="text-right">Tax</th><th className="text-right">Total</th></tr></thead>
          <tbody>
            {po.items.map((it, i) => (
              <tr key={i}>
                <td className="font-mono text-xs">{it.item_code}</td>
                <td className="font-semibold">{it.item_name}</td>
                <td className="tnum">{it.quantity}</td>
                <td>{it.uom}</td>
                <td className="text-right tnum">{fmtMoneyDetailed(it.unit_price, po.currency)}</td>
                <td className="text-right tnum text-xs">{it.tax_rate || 0}%</td>
                <td className="text-right tnum font-semibold">{fmtMoneyDetailed(it.total, po.currency)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50"><td colSpan="6" className="text-right label-mini">Subtotal</td><td className="text-right tnum">{fmtMoneyDetailed(po.subtotal || 0, po.currency)}</td></tr>
            <tr className="bg-slate-50"><td colSpan="6" className="text-right label-mini">Tax</td><td className="text-right tnum">{fmtMoneyDetailed(po.tax_total || 0, po.currency)}</td></tr>
            <tr className="bg-slate-900 text-white"><td colSpan="6" className="text-right label-mini text-amber-300">Grand Total</td><td className="text-right tnum font-display font-black">{fmtMoneyDetailed(po.total_amount, po.currency)}</td></tr>
          </tfoot>
        </table>
      </div>
    </Section>
  );
}

const Detail = ({ label, val }) => (
  <div className="bg-white border border-slate-200 p-4">
    <div className="label-mini">{label}</div>
    <div className="text-sm font-semibold text-slate-900 mt-1">{val ?? "—"}</div>
  </div>
);
