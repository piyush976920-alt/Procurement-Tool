import React, { useEffect, useState } from "react";
import { useNavigate, useParams, Link, useSearchParams } from "react-router-dom";
import { api, fmtMoney, fmtMoneyDetailed, fmtDate, CURRENCIES } from "../lib/procurement";
import { PageHeader, Section, Btn, Input, Select, Label, Textarea, EmptyState } from "../components/UI";
import { StatusBadge } from "../components/StatusBadge";
import { AuditTimeline } from "./AuditLogPage";
import { Plus, X, ArrowLeft, CheckCircle, XCircle, CurrencyDollar } from "@phosphor-icons/react";
import { toast, Toaster } from "sonner";

export function InvoiceListPage() {
  const [list, setList] = useState([]);
  const load = async () => setList((await api.get("/invoices")).data);
  useEffect(() => { load(); }, []);

  return (
    <Section>
      <PageHeader
        subtitle="Accounts Payable"
        title="Invoices & Three-Way Matching"
        actions={<Link to="/invoices/new"><Btn data-testid="new-invoice-btn"><Plus size={14} weight="bold" className="inline mr-1"/>New Invoice</Btn></Link>}
      />
      <div className="bg-amber-50 border border-amber-300 p-4 mb-6 text-sm text-amber-900">
        Three-way matching cross-references Invoice ↔ Purchase Order ↔ Goods Receipt Note. Submit an invoice and click "Match" to detect quantity or price variances.
      </div>
      <div className="bg-white border border-slate-200">
        {list.length === 0 ? <EmptyState title="No invoices yet"/> : (
          <table className="w-full swiss-table">
            <thead><tr><th>Invoice No.</th><th>PO No.</th><th>Vendor</th><th>Date</th><th>Due</th><th className="text-right">Amount</th><th>Status</th></tr></thead>
            <tbody>
              {list.map(inv => (
                <tr key={inv.id} className="cursor-pointer" onClick={() => window.location.assign(`/invoices/${inv.id}`)} data-testid={`invoice-row-${inv.invoice_no}`}>
                  <td className="font-mono text-xs">{inv.invoice_no}</td>
                  <td className="font-mono text-xs">{inv.po_no}</td>
                  <td className="font-semibold">{inv.vendor_name}</td>
                  <td>{fmtDate(inv.invoice_date)}</td>
                  <td>{fmtDate(inv.due_date)}</td>
                  <td className="text-right tnum font-semibold">{fmtMoney(inv.total_amount)}</td>
                  <td><StatusBadge status={inv.status}/></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Section>
  );
}

export function InvoiceFormPage() {
  const navigate = useNavigate();
  const [pos, setPOs] = useState([]);
  const [poId, setPoId] = useState("");
  const [po, setPO] = useState(null);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ invoice_no: "", invoice_date: new Date().toISOString().slice(0,10), due_date: "", notes: "" });

  useEffect(() => {
    api.get("/pos").then(r => setPOs(r.data));
  }, []);

  useEffect(() => {
    if (poId) {
      api.get(`/pos/${poId}`).then(r => {
        setPO(r.data);
        setItems(r.data.items.map(i => ({
          item_id: i.item_id, item_code: i.item_code, item_name: i.item_name, description: i.description,
          quantity: i.quantity, uom: i.uom, unit_price: i.unit_price, total: i.quantity * i.unit_price,
        })));
      });
    }
  }, [poId]);

  const updRow = (idx, patch) => setItems(items.map((r, i) => {
    if (i !== idx) return r;
    const u = { ...r, ...patch };
    u.total = (parseFloat(u.quantity) || 0) * (parseFloat(u.unit_price) || 0);
    return u;
  }));

  const submit = async () => {
    if (!poId) return toast.error("Select PO");
    if (!form.invoice_no) return toast.error("Invoice number required");
    const res = await api.post("/invoices", { po_ref: poId, ...form, items });
    toast.success(`Invoice created`);
    navigate(`/invoices/${res.data.id}`);
  };

  return (
    <Section>
      <Toaster position="top-right" richColors/>
      <PageHeader
        subtitle="Record Vendor Invoice"
        title="New Invoice"
        actions={<><Btn variant="outline" onClick={() => navigate("/invoices")}>Cancel</Btn><Btn onClick={submit} data-testid="submit-invoice-btn">Create Invoice</Btn></>}
      />

      <div className="bg-white border border-slate-200 p-6 grid grid-cols-2 gap-4 mb-6">
        <div className="col-span-2"><Label>Purchase Order</Label>
          <select value={poId} onChange={(e) => setPoId(e.target.value)} className="w-full border border-slate-300 bg-white px-3 py-2 text-sm" data-testid="invoice-po">
            <option value="">— Select PO —</option>
            {pos.map(p => <option key={p.id} value={p.id}>{p.po_no} · {p.vendor_name} · {fmtMoney(p.total_amount)}</option>)}
          </select>
        </div>
        <div><Label>Invoice Number</Label><Input value={form.invoice_no} onChange={(e) => setForm({...form, invoice_no: e.target.value})} data-testid="invoice-no"/></div>
        <div><Label>Invoice Date</Label><Input type="date" value={form.invoice_date} onChange={(e) => setForm({...form, invoice_date: e.target.value})}/></div>
        <div><Label>Due Date</Label><Input type="date" value={form.due_date} onChange={(e) => setForm({...form, due_date: e.target.value})}/></div>
        <div className="col-span-2"><Label>Notes</Label><Textarea rows="2" value={form.notes} onChange={(e) => setForm({...form, notes: e.target.value})}/></div>
      </div>

      {po && (
        <div className="bg-white border border-slate-200">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 label-mini">Invoice Items (vendor-claimed quantities and prices)</div>
          <table className="w-full swiss-table">
            <thead><tr><th>Item</th><th>Qty</th><th>UoM</th><th className="text-right">Unit Price</th><th className="text-right">Line Total</th></tr></thead>
            <tbody>
              {items.map((r, idx) => (
                <tr key={idx}>
                  <td className="font-semibold">{r.item_name}</td>
                  <td><Input type="number" value={r.quantity} onChange={(e) => updRow(idx, { quantity: parseFloat(e.target.value) || 0 })}/></td>
                  <td>{r.uom}</td>
                  <td><Input type="number" className="text-right" value={r.unit_price} onChange={(e) => updRow(idx, { unit_price: parseFloat(e.target.value) || 0 })}/></td>
                  <td className="text-right tnum font-semibold">{fmtMoney(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

export function InvoiceDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [inv, setInv] = useState(null);

  const load = async () => setInv((await api.get(`/invoices/${id}`)).data);
  useEffect(() => { load(); }, [id]);

  const match = async () => {
    await api.post(`/invoices/${id}/match`);
    toast.success("Match complete");
    load();
  };

  const pay = async () => {
    await api.patch(`/invoices/${id}/pay`);
    toast.success("Marked PAID");
    load();
  };

  if (!inv) return <Section>Loading…</Section>;

  const result = inv.match_result || {};

  return (
    <Section>
      <Toaster position="top-right" richColors/>
      <button onClick={() => navigate("/invoices")} className="text-sm text-slate-500 hover:text-slate-900 mb-4 flex items-center gap-1"><ArrowLeft size={14} weight="bold"/>Back</button>
      <PageHeader
        subtitle={`Invoice · ${inv.invoice_no}`}
        title={inv.vendor_name}
        actions={
          <>
            <StatusBadge status={inv.status}/>
            {inv.status === "PENDING" && <Btn onClick={match} data-testid="match-invoice"><CheckCircle size={14} weight="bold" className="inline mr-1"/>Run 3-Way Match</Btn>}
            {inv.status === "MATCHED" && <Btn variant="success" onClick={pay} data-testid="pay-invoice"><CurrencyDollar size={14} weight="bold" className="inline mr-1"/>Mark Paid</Btn>}
            {inv.status === "MISMATCH" && <Btn onClick={match} data-testid="rematch-invoice">Re-run Match</Btn>}
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Detail label="PO Reference" val={inv.po_no}/>
        <Detail label="Invoice Date" val={fmtDate(inv.invoice_date)}/>
        <Detail label="Due Date" val={fmtDate(inv.due_date)}/>
        <Detail label={`Total (${inv.currency || "USD"})`} val={fmtMoneyDetailed(inv.total_amount, inv.currency)}/>
      </div>

      <AuditTimeline entityType="INVOICE" entityId={id}/>

      {result.lines && (
        <div className="bg-white border border-slate-200 mb-6">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <div className="label-mini">Three-Way Match Result · Tolerance ±{result.tolerance_pct}%</div>
            <div className={`status-badge ${result.overall_match ? "status-approved" : "status-rejected"}`}>
              {result.overall_match ? "ALL MATCH" : "MISMATCH DETECTED"}
            </div>
          </div>
          <table className="w-full swiss-table">
            <thead><tr>
              <th>Item</th>
              <th className="text-right">PO Qty</th>
              <th className="text-right">GRN Qty</th>
              <th className="text-right">Invoice Qty</th>
              <th className="text-right">PO Price</th>
              <th className="text-right">Invoice Price</th>
              <th>Status</th>
            </tr></thead>
            <tbody>
              {result.lines.map((l, i) => (
                <tr key={i}>
                  <td className="font-semibold">{l.item_name}</td>
                  <td className="text-right tnum">{l.po_qty}</td>
                  <td className="text-right tnum">{l.grn_qty}</td>
                  <td className={`text-right tnum ${l.qty_match_po && l.qty_match_grn ? "" : "text-red-600 font-bold"}`}>{l.invoice_qty}</td>
                  <td className="text-right tnum">{fmtMoney(l.po_price)}</td>
                  <td className={`text-right tnum ${l.price_match ? "" : "text-red-600 font-bold"}`}>{fmtMoney(l.invoice_price)}</td>
                  <td>{l.match ? <CheckCircle size={16} weight="fill" className="text-emerald-600"/> : <XCircle size={16} weight="fill" className="text-red-600"/>}</td>
                </tr>
              ))}
              <tr className="bg-slate-50">
                <td colSpan="3" className="label-mini text-right">PO Total</td>
                <td className="text-right tnum font-bold">{fmtMoney(result.po_total)}</td>
                <td className="label-mini text-right">Invoice Total</td>
                <td className={`text-right tnum font-bold ${result.total_match ? "" : "text-red-600"}`}>{fmtMoney(result.invoice_total)}</td>
                <td>{result.total_match ? <CheckCircle size={16} weight="fill" className="text-emerald-600"/> : <XCircle size={16} weight="fill" className="text-red-600"/>}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <div className="bg-white border border-slate-200">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 label-mini">Invoice Lines</div>
        <table className="w-full swiss-table">
          <thead><tr><th>Item</th><th>Qty</th><th>UoM</th><th className="text-right">Unit Price</th><th className="text-right">Total</th></tr></thead>
          <tbody>
            {inv.items.map((it, i) => (
              <tr key={i}>
                <td className="font-semibold">{it.item_name}</td>
                <td className="tnum">{it.quantity}</td>
                <td>{it.uom}</td>
                <td className="text-right tnum">{fmtMoney(it.unit_price)}</td>
                <td className="text-right tnum font-semibold">{fmtMoney(it.total)}</td>
              </tr>
            ))}
          </tbody>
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
