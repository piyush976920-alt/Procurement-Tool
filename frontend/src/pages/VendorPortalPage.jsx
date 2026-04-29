import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, fmtMoney, fmtDate } from "../lib/procurement";
import { Section, Btn, Input, Select, Label } from "../components/UI";
import { StatusBadge } from "../components/StatusBadge";
import { CheckCircle, FileText, Sparkle } from "@phosphor-icons/react";
import { toast, Toaster } from "sonner";

export default function VendorPortalPage() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const [vendor, setVendor] = useState(null);
  const [rfqs, setRfqs] = useState([]);
  const [pos, setPOs] = useState([]);
  const [error, setError] = useState("");
  const [active, setActive] = useState(null);
  const [quote, setQuote] = useState(null);

  useEffect(() => {
    if (!token) { setError("No token provided. Use the link from your invitation email."); return; }
    api.get(`/vendor-portal/verify?token=${token}`)
      .then(r => setVendor(r.data.vendor))
      .catch((e) => setError(e?.response?.data?.detail || "Token invalid or expired."));
    api.get(`/vendor-portal/rfqs?token=${token}`).then(r => setRfqs(r.data.rfqs || [])).catch(() => {});
    api.get(`/vendor-portal/pos?token=${token}`).then(r => setPOs(r.data.pos || [])).catch(() => {});
  }, [token]);

  const openRFQ = (rfq) => {
    setActive(rfq);
    const existing = rfq.quotes.find(q => q.vendor_id === vendor.id);
    setQuote({
      vendor_id: vendor.id,
      quoted_items: rfq.items.map(it => {
        const e = existing?.quoted_items?.find(x => x.item_id === it.item_id);
        return {
          item_id: it.item_id, item_code: it.item_code, item_name: it.item_name, description: it.description,
          quantity: it.quantity, uom: it.uom,
          unit_price: e?.unit_price ?? it.unit_price,
          total: (e?.unit_price ?? it.unit_price) * it.quantity,
        };
      }),
      lead_time_days: existing?.lead_time_days || 7,
      payment_terms: existing?.payment_terms || "NET 30",
      notes: existing?.notes || "",
    });
  };

  const updRow = (idx, patch) => setQuote(q => {
    const items = q.quoted_items.map((r, i) => {
      if (i !== idx) return r;
      const u = { ...r, ...patch };
      u.total = (parseFloat(u.quantity) || 0) * (parseFloat(u.unit_price) || 0);
      return u;
    });
    return { ...q, quoted_items: items };
  });

  const submit = async () => {
    await api.post(`/rfqs/${active.id}/quotes`, quote);
    toast.success("Quote submitted");
    setActive(null); setQuote(null);
    api.get(`/vendor-portal/rfqs?token=${token}`).then(r => setRfqs(r.data.rfqs));
  };

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 p-8 max-w-md text-center">
          <div className="font-display text-2xl font-black mb-2">Access Issue</div>
          <p className="text-slate-600">{error}</p>
        </div>
      </div>
    );
  }

  if (!vendor) {
    return <div className="min-h-screen bg-slate-50 flex items-center justify-center"><div className="text-slate-500">Verifying access…</div></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Toaster position="top-right" richColors/>
      {/* Header */}
      <div className="bg-slate-900 text-white">
        <div className="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-[#002FA7] flex items-center justify-center font-black">P</div>
            <div>
              <div className="font-display text-lg font-black">PROCURIA</div>
              <div className="text-[10px] tracking-[0.3em] uppercase opacity-70">Vendor Portal</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-sm font-semibold">{vendor.name}</div>
            <div className="text-xs opacity-70">{vendor.email}</div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto p-6 space-y-6">
        {/* RFQs */}
        <div className="bg-white border border-slate-200">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <div className="label-mini">Open Requests</div>
              <div className="font-display text-xl font-bold">Request for Quotations</div>
            </div>
            <div className="text-xs text-slate-500">{rfqs.length} invitation(s)</div>
          </div>
          {rfqs.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-sm">No active RFQs at the moment.</div>
          ) : (
            <table className="w-full swiss-table">
              <thead><tr><th>RFQ</th><th>Title</th><th>Items</th><th>Deadline</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {rfqs.map(rfq => {
                  const submitted = rfq.quotes.find(q => q.vendor_id === vendor.id);
                  return (
                    <tr key={rfq.id} data-testid={`portal-rfq-${rfq.rfq_no}`}>
                      <td className="font-mono text-xs">{rfq.rfq_no}</td>
                      <td className="font-semibold">{rfq.title}</td>
                      <td className="tnum">{rfq.items.length}</td>
                      <td>{fmtDate(rfq.deadline)}</td>
                      <td>{submitted ? <span className="status-badge status-approved">QUOTED</span> : <StatusBadge status={rfq.status}/>}</td>
                      <td className="text-right">
                        <Btn variant={submitted ? "outline" : "primary"} onClick={() => openRFQ(rfq)} data-testid={`portal-quote-btn-${rfq.rfq_no}`}>
                          {submitted ? "Update Quote" : "Submit Quote"}
                        </Btn>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* POs */}
        <div className="bg-white border border-slate-200">
          <div className="px-5 py-4 border-b border-slate-200">
            <div className="label-mini">Awarded Orders</div>
            <div className="font-display text-xl font-bold">Purchase Orders</div>
          </div>
          {pos.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-sm">No purchase orders yet.</div>
          ) : (
            <table className="w-full swiss-table">
              <thead><tr><th>PO No.</th><th>Issued</th><th>Expected Delivery</th><th>Items</th><th className="text-right">Total</th><th>Status</th></tr></thead>
              <tbody>
                {pos.map(po => (
                  <tr key={po.id}>
                    <td className="font-mono text-xs">{po.po_no}</td>
                    <td>{fmtDate(po.created_at)}</td>
                    <td>{fmtDate(po.expected_delivery)}</td>
                    <td className="tnum">{po.items.length}</td>
                    <td className="text-right tnum font-semibold">{fmtMoney(po.total_amount)}</td>
                    <td><StatusBadge status={po.status}/></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Submit modal */}
      {active && quote && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4" onClick={() => setActive(null)}>
          <div className="bg-white border border-slate-300 w-full max-w-3xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-900 text-white">
              <div className="flex items-center gap-2"><Sparkle size={16} weight="fill"/><div className="font-display font-bold text-lg">{active.rfq_no} · {active.title}</div></div>
              <div className="text-xs opacity-70 mt-1">Deadline: {fmtDate(active.deadline)}</div>
            </div>
            <div className="p-6 space-y-4">
              <table className="w-full swiss-table">
                <thead><tr><th>Item</th><th>Qty</th><th>UoM</th><th className="text-right">Your Unit Price</th><th className="text-right">Line Total</th></tr></thead>
                <tbody>
                  {quote.quoted_items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold">{it.item_name}</td>
                      <td className="tnum">{it.quantity}</td>
                      <td>{it.uom}</td>
                      <td><Input type="number" className="text-right" value={it.unit_price} onChange={(e) => updRow(idx, { unit_price: parseFloat(e.target.value) || 0 })} data-testid={`portal-price-${idx}`}/></td>
                      <td className="text-right tnum font-semibold">{fmtMoney(it.total)}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50">
                    <td colSpan="4" className="text-right label-mini">Quote Total</td>
                    <td className="text-right tnum font-display font-black">{fmtMoney(quote.quoted_items.reduce((s, r) => s + r.total, 0))}</td>
                  </tr>
                </tbody>
              </table>
              <div className="grid grid-cols-2 gap-4">
                <div><Label>Lead Time (days)</Label><Input type="number" value={quote.lead_time_days} onChange={(e) => setQuote({...quote, lead_time_days: parseInt(e.target.value) || 0})}/></div>
                <div><Label>Payment Terms</Label>
                  <Select value={quote.payment_terms} onChange={(e) => setQuote({...quote, payment_terms: e.target.value})}>
                    <option>NET 15</option><option>NET 30</option><option>NET 45</option><option>NET 60</option><option>COD</option>
                  </Select>
                </div>
                <div className="col-span-2"><Label>Notes</Label><Input value={quote.notes} onChange={(e) => setQuote({...quote, notes: e.target.value})}/></div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
              <Btn variant="outline" onClick={() => setActive(null)}>Cancel</Btn>
              <Btn onClick={submit} data-testid="portal-submit-quote"><CheckCircle size={14} weight="bold" className="inline mr-1"/>Submit Quote</Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
