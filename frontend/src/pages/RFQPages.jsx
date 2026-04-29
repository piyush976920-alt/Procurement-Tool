import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, fmtMoney, fmtDate } from "../lib/procurement";
import { useRole } from "../lib/RoleContext";
import { PageHeader, Section, Btn, Input, Select, Label, Textarea, EmptyState } from "../components/UI";
import { StatusBadge } from "../components/StatusBadge";
import LineItemsEditor from "../components/LineItemsEditor";
import { Plus, ArrowRight, ArrowLeft, Trophy, CheckCircle } from "@phosphor-icons/react";
import { toast, Toaster } from "sonner";

export function RFQListPage() {
  const [list, setList] = useState([]);
  const [search, setSearch] = useState("");
  useEffect(() => { api.get("/rfqs").then(r => setList(r.data)); }, []);
  const filtered = list.filter((r) => [r.rfq_no, r.title, r.issued_by].some((s) => s?.toLowerCase().includes(search.toLowerCase())));

  return (
    <Section>
      <PageHeader
        subtitle="Sourcing"
        title="Request for Quotations"
        actions={
          <>
            <Input placeholder="Search RFQs…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-64" data-testid="rfq-search"/>
            <Link to="/rfq/new"><Btn data-testid="new-rfq-btn"><Plus size={14} weight="bold" className="inline mr-1"/>New RFQ</Btn></Link>
          </>
        }
      />
      <div className="bg-white border border-slate-200">
        {filtered.length === 0 ? <EmptyState title="No RFQs"/> : (
          <table className="w-full swiss-table">
            <thead><tr><th>RFQ No.</th><th>Title</th><th>Issued By</th><th>Vendors</th><th>Quotes</th><th>Deadline</th><th>Status</th></tr></thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="cursor-pointer" onClick={() => window.location.assign(`/rfq/${r.id}`)} data-testid={`rfq-row-${r.rfq_no}`}>
                  <td className="font-mono text-xs">{r.rfq_no}</td>
                  <td className="font-semibold">{r.title}</td>
                  <td>{r.issued_by}</td>
                  <td className="tnum">{r.vendor_ids?.length || 0}</td>
                  <td className="tnum">{r.quotes?.length || 0}</td>
                  <td>{fmtDate(r.deadline)}</td>
                  <td><StatusBadge status={r.status}/></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Section>
  );
}

export function RFQFormPage() {
  const navigate = useNavigate();
  const { userName } = useRole();
  const [params] = useSearchParams();
  const prRef = params.get("prRef");
  const [items, setItems] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [form, setForm] = useState({ title: "", issued_by: userName || "", deadline: "", vendor_ids: [], pr_ref: prRef || null });

  useEffect(() => {
    Promise.all([api.get("/items"), api.get("/vendors")]).then(([c, v]) => {
      setCatalog(c.data); setVendors(v.data);
    });
    if (prRef) {
      api.get(`/prs/${prRef}`).then(r => {
        setForm((f) => ({ ...f, title: `RFQ for ${r.data.title}`, pr_ref: prRef }));
        setItems(r.data.items);
      });
    }
  }, [prRef]);

  const toggleVendor = (id) => {
    setForm((f) => ({
      ...f,
      vendor_ids: f.vendor_ids.includes(id) ? f.vendor_ids.filter(x => x !== id) : [...f.vendor_ids, id],
    }));
  };

  const submit = async () => {
    if (!form.title) return toast.error("Title required");
    if (form.vendor_ids.length === 0) return toast.error("Select at least one vendor");
    if (items.length === 0) return toast.error("Add line items");
    const res = await api.post("/rfqs", { ...form, items });
    await api.patch(`/rfqs/${res.data.id}/status`, { status: "SENT" });
    toast.success(`RFQ ${res.data.rfq_no} sent to ${form.vendor_ids.length} vendor(s)`);
    navigate(`/rfq/${res.data.id}`);
  };

  return (
    <Section>
      <Toaster position="top-right" richColors/>
      <PageHeader
        subtitle="Request for Quotation"
        title="New RFQ"
        actions={<><Btn variant="outline" onClick={() => navigate("/rfq")}>Cancel</Btn><Btn onClick={submit} data-testid="submit-rfq-btn">Issue RFQ</Btn></>}
      />

      <div className="grid lg:grid-cols-3 gap-6 mb-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 p-6 grid grid-cols-2 gap-4">
          <div className="col-span-2"><Label>Title</Label><Input value={form.title} onChange={(e) => setForm({...form, title: e.target.value})} data-testid="rfq-title"/></div>
          <div><Label>Issued By</Label><Input value={form.issued_by} onChange={(e) => setForm({...form, issued_by: e.target.value})}/></div>
          <div><Label>Deadline</Label><Input type="date" value={form.deadline} onChange={(e) => setForm({...form, deadline: e.target.value})}/></div>
          <div className="col-span-2"><Label>PR Reference</Label><Input value={form.pr_ref || ""} onChange={(e) => setForm({...form, pr_ref: e.target.value})} placeholder="(optional)"/></div>
        </div>
        <div className="bg-white border border-slate-200 p-6">
          <Label>Invite Vendors</Label>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {vendors.map((v) => (
              <label key={v.id} className="flex items-center gap-2 p-2 border border-slate-200 hover:bg-slate-50 cursor-pointer">
                <input type="checkbox" checked={form.vendor_ids.includes(v.id)} onChange={() => toggleVendor(v.id)} data-testid={`vendor-cb-${v.code}`}/>
                <div className="flex-1">
                  <div className="text-sm font-semibold text-slate-900">{v.name}</div>
                  <div className="text-xs text-slate-500">{v.category} · ★ {v.rating?.toFixed(1)}</div>
                </div>
              </label>
            ))}
          </div>
        </div>
      </div>

      <LineItemsEditor items={items} setItems={setItems} catalog={catalog}/>
    </Section>
  );
}

export function RFQDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [rfq, setRFQ] = useState(null);
  const [vendors, setVendors] = useState([]);
  const [showSubmit, setShowSubmit] = useState(false);
  const [quote, setQuote] = useState({ vendor_id: "", quoted_items: [], lead_time_days: 7, payment_terms: "NET 30", notes: "" });

  const load = async () => setRFQ((await api.get(`/rfqs/${id}`)).data);
  useEffect(() => {
    load();
    api.get("/vendors").then(r => setVendors(r.data));
  }, [id]);

  if (!rfq) return <Section><div>Loading…</div></Section>;

  const invitedVendors = vendors.filter((v) => rfq.vendor_ids.includes(v.id));

  const openSubmit = (vendor) => {
    setQuote({
      vendor_id: vendor.id,
      quoted_items: rfq.items.map((it) => ({
        item_id: it.item_id, item_code: it.item_code, item_name: it.item_name, description: it.description,
        quantity: it.quantity, uom: it.uom, unit_price: it.unit_price, total: it.quantity * it.unit_price,
      })),
      lead_time_days: 7, payment_terms: "NET 30", notes: ""
    });
    setShowSubmit(true);
  };

  const updQuoteItem = (idx, patch) => {
    setQuote((q) => {
      const items = q.quoted_items.map((r, i) => {
        if (i !== idx) return r;
        const u = { ...r, ...patch };
        u.total = (parseFloat(u.quantity) || 0) * (parseFloat(u.unit_price) || 0);
        return u;
      });
      return { ...q, quoted_items: items };
    });
  };

  const submitQuote = async () => {
    await api.post(`/rfqs/${id}/quotes`, quote);
    toast.success("Quote submitted");
    setShowSubmit(false);
    load();
  };

  const award = async (vendorId) => {
    await api.post(`/rfqs/${id}/award?vendor_id=${vendorId}`, {});
    toast.success("Vendor awarded");
    load();
  };

  const createPO = async (vendorId) => {
    const winQuote = rfq.quotes.find((q) => q.vendor_id === vendorId);
    if (!winQuote) return toast.error("No quote to convert");
    const payload = {
      rfq_ref: id,
      pr_ref: rfq.pr_ref,
      vendor_id: vendorId,
      vendor_name: winQuote.vendor_name,
      issued_by: rfq.issued_by,
      items: winQuote.quoted_items,
      payment_terms: winQuote.payment_terms,
      delivery_address: "HQ Receiving Dock",
      expected_delivery: rfq.deadline,
      notes: ""
    };
    const res = await api.post("/pos", payload);
    toast.success(`PO ${res.data.po_no} created`);
    navigate(`/po/${res.data.id}`);
  };

  // Comparison rows
  const itemRows = rfq.items;
  const totalCol = (q) => q.total_amount;
  const lowestTotal = rfq.quotes.length ? Math.min(...rfq.quotes.map(totalCol)) : 0;

  return (
    <Section>
      <Toaster position="top-right" richColors/>
      <button onClick={() => navigate("/rfq")} className="text-sm text-slate-500 hover:text-slate-900 mb-4 flex items-center gap-1"><ArrowLeft size={14} weight="bold"/>Back to RFQ list</button>
      <PageHeader
        subtitle={`RFQ · ${rfq.rfq_no}`}
        title={rfq.title}
        actions={
          <>
            <StatusBadge status={rfq.status}/>
            <Btn variant="outline" onClick={async () => {
              const res = await api.post(`/rfqs/${id}/send-emails`);
              toast.success(`Emails sent to ${res.data.sent.length} vendor(s)`);
              load();
            }} data-testid="send-emails-btn">Send Email to Vendors</Btn>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Detail label="Issued By" val={rfq.issued_by}/>
        <Detail label="Deadline" val={fmtDate(rfq.deadline)}/>
        <Detail label="Vendors Invited" val={rfq.vendor_ids.length}/>
        <Detail label="Quotes Received" val={rfq.quotes.length}/>
      </div>

      {/* Vendor list & quote submit */}
      <div className="bg-white border border-slate-200 mb-6">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 label-mini">Invited Vendors</div>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-0">
          {invitedVendors.map((v) => {
            const submitted = rfq.quotes.find((q) => q.vendor_id === v.id);
            return (
              <div key={v.id} className="p-4 border-r border-b border-slate-100">
                <div className="font-semibold text-slate-900">{v.name}</div>
                <div className="text-xs text-slate-500">{v.category} · ★ {v.rating?.toFixed(1)}</div>
                <div className="mt-2 flex items-center gap-2">
                  {submitted ? (
                    <span className="status-badge status-approved">Quote Submitted</span>
                  ) : (
                    <Btn variant="outline" onClick={() => openSubmit(v)} data-testid={`submit-quote-${v.code}`}>Submit Quote</Btn>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Comparison */}
      {rfq.quotes.length > 0 && (
        <div className="bg-white border border-slate-200 mb-6">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <div className="label-mini">Quote Comparison</div>
            <div className="text-xs text-slate-500">Lowest total highlighted</div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full swiss-table">
              <thead>
                <tr>
                  <th className="w-[28%]">Item</th>
                  {rfq.quotes.map((q) => (
                    <th key={q.vendor_id} className="text-right">
                      <div>{q.vendor_name}</div>
                      <div className="text-[10px] normal-case tracking-normal text-slate-400 font-normal">Lead {q.lead_time_days}d · {q.payment_terms}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {itemRows.map((it, idx) => (
                  <tr key={idx}>
                    <td>
                      <div className="font-semibold">{it.item_name}</div>
                      <div className="text-xs text-slate-500">Qty {it.quantity} {it.uom}</div>
                    </td>
                    {rfq.quotes.map((q) => {
                      const qi = q.quoted_items.find((x) => x.item_id === it.item_id);
                      return (
                        <td key={q.vendor_id} className="text-right tnum">
                          {qi ? <>
                            <div className="font-semibold">{fmtMoney(qi.unit_price)}</div>
                            <div className="text-xs text-slate-500">= {fmtMoney(qi.total)}</div>
                          </> : "—"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="bg-slate-50">
                  <td className="label-mini">Quote Total</td>
                  {rfq.quotes.map((q) => (
                    <td key={q.vendor_id} className={`text-right tnum font-display font-black text-lg ${q.total_amount === lowestTotal ? "text-emerald-700" : "text-slate-900"}`}>
                      {fmtMoney(q.total_amount)}
                      {q.total_amount === lowestTotal && <span className="text-[10px] text-emerald-700 block tracking-widest uppercase">Best Price</span>}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="label-mini">Action</td>
                  {rfq.quotes.map((q) => (
                    <td key={q.vendor_id} className="text-right">
                      {rfq.selected_vendor_id === q.vendor_id ? (
                        <div className="flex flex-col items-end gap-1">
                          <span className="status-badge status-awarded inline-flex items-center gap-1"><Trophy size={12} weight="fill"/>Awarded</span>
                          <Btn onClick={() => createPO(q.vendor_id)} data-testid={`create-po-${q.vendor_id}`}>Create PO <ArrowRight size={12} weight="bold" className="inline ml-1"/></Btn>
                        </div>
                      ) : (
                        <Btn variant="outline" onClick={() => award(q.vendor_id)} data-testid={`award-${q.vendor_id}`}>
                          <CheckCircle size={12} weight="bold" className="inline mr-1"/>Award
                        </Btn>
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Quote submit modal */}
      {showSubmit && (
        <div className="fixed inset-0 bg-slate-900/40 flex items-center justify-center z-50 p-4" onClick={() => setShowSubmit(false)}>
          <div className="bg-white border border-slate-300 w-full max-w-3xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-slate-200">
              <div className="font-display text-xl font-bold">Submit Quote</div>
              <div className="text-xs text-slate-500">Vendor: {vendors.find(v => v.id === quote.vendor_id)?.name}</div>
            </div>
            <div className="p-6 space-y-4">
              <table className="w-full swiss-table">
                <thead><tr><th>Item</th><th>Qty</th><th className="text-right">Unit Price</th><th className="text-right">Total</th></tr></thead>
                <tbody>
                  {quote.quoted_items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold">{it.item_name}</td>
                      <td className="tnum">{it.quantity} {it.uom}</td>
                      <td><Input type="number" className="text-right" value={it.unit_price} onChange={(e) => updQuoteItem(idx, { unit_price: parseFloat(e.target.value) || 0 })}/></td>
                      <td className="text-right tnum font-semibold">{fmtMoney(it.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="grid grid-cols-2 gap-4">
                <div><Label>Lead Time (days)</Label><Input type="number" value={quote.lead_time_days} onChange={(e) => setQuote({...quote, lead_time_days: parseInt(e.target.value) || 0})}/></div>
                <div><Label>Payment Terms</Label>
                  <Select value={quote.payment_terms} onChange={(e) => setQuote({...quote, payment_terms: e.target.value})}>
                    <option>NET 15</option><option>NET 30</option><option>NET 45</option><option>NET 60</option><option>COD</option>
                  </Select>
                </div>
                <div className="col-span-2"><Label>Notes</Label><Textarea rows="2" value={quote.notes} onChange={(e) => setQuote({...quote, notes: e.target.value})}/></div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
              <Btn variant="outline" onClick={() => setShowSubmit(false)}>Cancel</Btn>
              <Btn onClick={submitQuote} data-testid="submit-quote-btn">Submit Quote</Btn>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}

const Detail = ({ label, val }) => (
  <div className="bg-white border border-slate-200 p-4">
    <div className="label-mini">{label}</div>
    <div className="text-sm font-semibold text-slate-900 mt-1">{val ?? "—"}</div>
  </div>
);
