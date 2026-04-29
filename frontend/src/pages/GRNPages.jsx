import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, fmtMoney, fmtDate, API } from "../lib/procurement";
import { useRole } from "../lib/RoleContext";
import { PageHeader, Section, Btn, Input, Select, Label, Textarea, EmptyState } from "../components/UI";
import { StatusBadge } from "../components/StatusBadge";
import { Plus, ArrowLeft, FilePdf } from "@phosphor-icons/react";
import { toast, Toaster } from "sonner";

export function GRNListPage() {
  const [list, setList] = useState([]);
  useEffect(() => { api.get("/grns").then(r => setList(r.data)); }, []);
  return (
    <Section>
      <PageHeader
        subtitle="Inbound"
        title="Goods Receipt Notes"
        actions={<Link to="/grn/new"><Btn data-testid="new-grn-btn"><Plus size={14} weight="bold" className="inline mr-1"/>New GRN</Btn></Link>}
      />
      <div className="bg-white border border-slate-200">
        {list.length === 0 ? <EmptyState title="No receipts yet" hint="GRNs are recorded against open POs"/> : (
          <table className="w-full swiss-table">
            <thead><tr><th>GRN No.</th><th>PO No.</th><th>Vendor</th><th>Received By</th><th>Date</th><th>Condition</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {list.map((g) => (
                <tr key={g.id} data-testid={`grn-row-${g.grn_no}`}>
                  <td className="font-mono text-xs">{g.grn_no}</td>
                  <td className="font-mono text-xs">{g.po_no}</td>
                  <td className="font-semibold">{g.vendor_name}</td>
                  <td>{g.received_by}</td>
                  <td>{fmtDate(g.received_date)}</td>
                  <td>{g.overall_condition}</td>
                  <td><StatusBadge status={g.status}/></td>
                  <td className="text-right">
                    <a href={`${API}/grns/${g.id}/pdf`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-[#002FA7] hover:underline" data-testid={`grn-pdf-${g.grn_no}`}>
                      <FilePdf size={12} weight="bold"/>PDF
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Section>
  );
}

export function GRNFormPage() {
  const navigate = useNavigate();
  const { userName } = useRole();
  const [params] = useSearchParams();
  const initialPO = params.get("poRef");
  const [pos, setPOs] = useState([]);
  const [poId, setPoId] = useState(initialPO || "");
  const [po, setPO] = useState(null);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ received_by: userName || "", overall_condition: "GOOD", invoice_no: "", notes: "" });

  useEffect(() => {
    api.get("/pos").then(r => {
      const open = r.data.filter(p => ["APPROVED","SENT","PARTIALLY_RECEIVED"].includes(p.status));
      setPOs(open);
    });
  }, []);

  useEffect(() => {
    if (poId) {
      api.get(`/pos/${poId}`).then(r => {
        setPO(r.data);
        setItems(r.data.items.map(i => ({
          item_id: i.item_id, item_name: i.item_name, ordered_qty: i.quantity,
          received_qty: i.quantity, accepted_qty: i.quantity, rejected_qty: 0, remarks: ""
        })));
      });
    }
  }, [poId]);

  const updRow = (idx, patch) => {
    setItems(items.map((r, i) => i === idx ? { ...r, ...patch } : r));
  };

  const submit = async () => {
    if (!poId) return toast.error("Select PO");
    const res = await api.post("/grns", { po_ref: poId, ...form, items });
    toast.success(`GRN ${res.data.grn_no} recorded`);
    navigate("/grn");
  };

  return (
    <Section>
      <Toaster position="top-right" richColors/>
      <PageHeader
        subtitle="Record Goods Receipt"
        title="New GRN"
        actions={<><Btn variant="outline" onClick={() => navigate("/grn")}>Cancel</Btn><Btn onClick={submit} data-testid="submit-grn-btn">Record Receipt</Btn></>}
      />

      <div className="bg-white border border-slate-200 p-6 grid grid-cols-2 gap-4 mb-6">
        <div className="col-span-2"><Label>Purchase Order</Label>
          <Select value={poId} onChange={(e) => setPoId(e.target.value)} data-testid="grn-po">
            <option value="">— Select PO —</option>
            {pos.map(p => <option key={p.id} value={p.id}>{p.po_no} · {p.vendor_name} · {fmtMoney(p.total_amount)}</option>)}
          </Select>
        </div>
        <div><Label>Received By</Label><Input value={form.received_by} onChange={(e) => setForm({...form, received_by: e.target.value})}/></div>
        <div><Label>Overall Condition</Label>
          <Select value={form.overall_condition} onChange={(e) => setForm({...form, overall_condition: e.target.value})}>
            <option>GOOD</option><option>FAIR</option><option>DAMAGED</option>
          </Select>
        </div>
        <div><Label>Invoice No.</Label><Input value={form.invoice_no} onChange={(e) => setForm({...form, invoice_no: e.target.value})}/></div>
        <div><Label>Notes</Label><Input value={form.notes} onChange={(e) => setForm({...form, notes: e.target.value})}/></div>
      </div>

      {po && (
        <div className="bg-white border border-slate-200">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 label-mini">Receive Items</div>
          <table className="w-full swiss-table">
            <thead><tr><th>Item</th><th>Ordered</th><th>Received</th><th>Accepted</th><th>Rejected</th><th>Remarks</th></tr></thead>
            <tbody>
              {items.map((r, idx) => (
                <tr key={idx}>
                  <td className="font-semibold">{r.item_name}</td>
                  <td className="tnum">{r.ordered_qty}</td>
                  <td><Input type="number" value={r.received_qty} onChange={(e) => updRow(idx, { received_qty: parseFloat(e.target.value) || 0 })} data-testid={`grn-recv-${idx}`}/></td>
                  <td><Input type="number" value={r.accepted_qty} onChange={(e) => updRow(idx, { accepted_qty: parseFloat(e.target.value) || 0 })}/></td>
                  <td><Input type="number" value={r.rejected_qty} onChange={(e) => updRow(idx, { rejected_qty: parseFloat(e.target.value) || 0 })}/></td>
                  <td><Input value={r.remarks} onChange={(e) => updRow(idx, { remarks: e.target.value })}/></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}
