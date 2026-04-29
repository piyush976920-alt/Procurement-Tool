import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, fmtMoney, fmtMoneyDetailed, fmtDate, CURRENCIES } from "../lib/procurement";
import { useRole } from "../lib/RoleContext";
import { PageHeader, Section, Btn, Input, Select, Label, Textarea, EmptyState } from "../components/UI";
import { StatusBadge } from "../components/StatusBadge";
import LineItemsEditor from "../components/LineItemsEditor";
import { AuditTimeline } from "./AuditLogPage";
import { Plus, ArrowRight, ArrowLeft } from "@phosphor-icons/react";
import { toast, Toaster } from "sonner";

export function PRListPage() {
  const [list, setList] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  useEffect(() => { api.get("/prs").then(r => setList(r.data)); }, []);

  const filtered = list.filter((p) =>
    (statusFilter === "ALL" || p.status === statusFilter) &&
    [p.pr_no, p.title, p.requester].some((s) => s?.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <Section>
      <PageHeader
        subtitle="Procure to Pay"
        title="Purchase Requisitions"
        actions={
          <>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-40">
              {["ALL","DRAFT","SUBMITTED","APPROVED","REJECTED","RFQ_ISSUED"].map(s => <option key={s}>{s}</option>)}
            </Select>
            <Input placeholder="Search PRs…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-64" data-testid="pr-search"/>
            <Link to="/pr/new"><Btn data-testid="new-pr-btn"><Plus size={14} weight="bold" className="inline mr-1"/>New PR</Btn></Link>
          </>
        }
      />
      <div className="bg-white border border-slate-200">
        {filtered.length === 0 ? <EmptyState title="No PRs found"/> : (
          <table className="w-full swiss-table">
            <thead><tr>
              <th>PR No.</th><th>Title</th><th>Requester</th><th>Approver</th><th>Items</th><th className="text-right">Total</th><th>Status</th>
            </tr></thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="cursor-pointer" onClick={() => window.location.assign(`/pr/${p.id}`)} data-testid={`pr-row-${p.pr_no}`}>
                  <td className="font-mono text-xs">{p.pr_no}</td>
                  <td className="font-semibold">{p.title}</td>
                  <td>{p.requester}</td>
                  <td>{p.approver || "—"}</td>
                  <td className="tnum">{p.items?.length || 0}</td>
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

export function PRFormPage() {
  const navigate = useNavigate();
  const { userName } = useRole();
  const [params] = useSearchParams();
  const mrRef = params.get("mrRef");
  const [items, setItems] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [form, setForm] = useState({
    title: "", requester: userName || "", department: "Engineering", category: "IT Hardware",
    cost_center: "", currency: "USD", notes: "", mr_ref: mrRef || null
  });

  useEffect(() => {
    api.get("/items").then(r => setCatalog(r.data));
    if (mrRef) {
      api.get(`/mrs/${mrRef}`).then(r => {
        setForm((f) => ({ ...f, title: `PR for ${r.data.title}`, requester: r.data.requester, department: r.data.department, mr_ref: mrRef }));
        setItems(r.data.items);
      });
    }
  }, [mrRef]);

  const submit = async () => {
    if (!form.title) return toast.error("Title required");
    if (items.length === 0) return toast.error("Add at least one item");
    const res = await api.post("/prs", { ...form, items });
    toast.success(`PR ${res.data.pr_no} created`);
    navigate(`/pr/${res.data.id}`);
  };

  return (
    <Section>
      <Toaster position="top-right" richColors/>
      <PageHeader
        subtitle="Create Purchase Requisition"
        title="New PR"
        actions={<><Btn variant="outline" onClick={() => navigate("/pr")}>Cancel</Btn><Btn onClick={submit} data-testid="submit-pr-btn">Create PR</Btn></>}
      />

      <div className="bg-white border border-slate-200 p-6 grid grid-cols-2 gap-4 mb-6">
        <div className="col-span-2"><Label>Title</Label><Input value={form.title} onChange={(e) => setForm({...form, title: e.target.value})} data-testid="pr-title"/></div>
        <div><Label>Requester</Label><Input value={form.requester} onChange={(e) => setForm({...form, requester: e.target.value})}/></div>
        <div><Label>Department</Label><Input value={form.department} onChange={(e) => setForm({...form, department: e.target.value})}/></div>
        <div><Label>Category</Label>
          <Select value={form.category} onChange={(e) => setForm({...form, category: e.target.value})}>
            {["General","IT Hardware","Furniture","Stationery","Accessories","Safety","Services","Raw Materials"].map(c => <option key={c}>{c}</option>)}
          </Select>
        </div>
        <div><Label>Cost Center</Label><Input value={form.cost_center} onChange={(e) => setForm({...form, cost_center: e.target.value})} placeholder="(optional)"/></div>
        <div><Label>Currency</Label>
          <Select value={form.currency} onChange={(e) => setForm({...form, currency: e.target.value})} data-testid="pr-currency">
            {CURRENCIES.map(c => <option key={c}>{c}</option>)}
          </Select>
        </div>
        <div className="col-span-2"><Label>MR Reference</Label><Input value={form.mr_ref || ""} onChange={(e) => setForm({...form, mr_ref: e.target.value})} placeholder="(optional)"/></div>
        <div className="col-span-2"><Label>Notes</Label><Textarea rows="3" value={form.notes} onChange={(e) => setForm({...form, notes: e.target.value})}/></div>
      </div>

      <LineItemsEditor items={items} setItems={setItems} catalog={catalog} currency={form.currency}/>
    </Section>
  );
}

export function PRDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [pr, setPR] = useState(null);
  const [comment, setComment] = useState("");
  const { userName } = useRole();

  const load = async () => setPR((await api.get(`/prs/${id}`)).data);
  useEffect(() => { load(); }, [id]);

  if (!pr) return <Section><div>Loading…</div></Section>;

  const submitForApproval = async () => {
    await api.post(`/prs/${id}/submit`);
    toast.success("Submitted for approval");
    load();
  };

  const decide = async (decision) => {
    await api.post(`/prs/${id}/decide`, { decision, approver_name: userName, comment });
    toast.success(`${decision === "APPROVE" ? "Approved" : "Rejected"} stage`);
    setComment("");
    load();
  };

  const bc = pr.budget_check || {};

  return (
    <Section>
      <Toaster position="top-right" richColors/>
      <button onClick={() => navigate("/pr")} className="text-sm text-slate-500 hover:text-slate-900 mb-4 flex items-center gap-1"><ArrowLeft size={14} weight="bold"/>Back to PR list</button>
      <PageHeader
        subtitle={`PR · ${pr.pr_no}`}
        title={pr.title}
        actions={
          <>
            <StatusBadge status={pr.status}/>
            {pr.status === "DRAFT" && <Btn onClick={submitForApproval} data-testid="submit-pr">Submit for Approval</Btn>}
            {pr.status === "APPROVED" && <Btn onClick={() => navigate(`/rfq/new?prRef=${id}`)} data-testid="issue-rfq">Issue RFQ <ArrowRight size={14} weight="bold" className="inline ml-1"/></Btn>}
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Detail label="Requester" val={pr.requester}/>
        <Detail label="Department" val={pr.department}/>
        <Detail label="Category" val={pr.category}/>
        <Detail label={`Total (${pr.currency || "USD"})`} val={fmtMoneyDetailed(pr.total_amount, pr.currency)}/>
      </div>

      <AuditTimeline entityType="PR" entityId={id}/>

      {bc.applicable && (
        <div className={`border p-4 mb-6 ${bc.exceeds ? "bg-red-50 border-red-300" : "bg-emerald-50 border-emerald-300"}`}>
          <div className="label-mini mb-1">{bc.budget_name} · Budget Check</div>
          <div className="text-sm">
            {bc.exceeds ? <span className="text-red-700 font-semibold">EXCEEDS BUDGET</span> : <span className="text-emerald-700 font-semibold">WITHIN BUDGET</span>}
            {" — "}
            <span className="tnum">{fmtMoneyDetailed(bc.used_after, pr.currency)} of {fmtMoneyDetailed(bc.limit, pr.currency)}</span> after this PR ({fmtMoneyDetailed(bc.remaining_after, pr.currency)} {bc.exceeds ? "over" : "remaining"})
          </div>
        </div>
      )}

      {pr.approvals?.length > 0 && (
        <div className="bg-white border border-slate-200 mb-6">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 label-mini">Approval Pipeline</div>
          <div className="p-4 space-y-2">
            {pr.approvals.map((a, i) => (
              <div key={i} className={`flex items-center gap-3 p-3 border ${i === pr.current_stage && pr.status === "SUBMITTED" ? "border-amber-400 bg-amber-50" : "border-slate-200"}`} data-testid={`stage-${i}`}>
                <div className="font-mono text-xs text-slate-500 w-12">#{i + 1}</div>
                <div className="flex-1">
                  <div className="font-semibold">{a.role}</div>
                  <div className="text-xs text-slate-500">{a.approver_name || "—"}{a.comment ? ` · ${a.comment}` : ""}</div>
                </div>
                <StatusBadge status={a.status}/>
              </div>
            ))}
          </div>
        </div>
      )}

      {pr.status === "SUBMITTED" && pr.approvals?.[pr.current_stage] && (
        <div className="bg-amber-50 border border-amber-300 p-4 mb-6">
          <div className="label-mini text-amber-700 mb-2">Decision Required — Stage #{pr.current_stage + 1} · {pr.approvals[pr.current_stage].role}</div>
          <Textarea rows="2" placeholder="Comment (optional)…" value={comment} onChange={(e) => setComment(e.target.value)} className="mb-3"/>
          <div className="flex gap-2">
            <Btn variant="success" onClick={() => decide("APPROVE")} data-testid="approve-pr">Approve</Btn>
            <Btn variant="danger" onClick={() => decide("REJECT")} data-testid="reject-pr">Reject</Btn>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 label-mini">Items</div>
        <table className="w-full swiss-table">
          <thead><tr><th>Code</th><th>Item</th><th>Qty</th><th>UoM</th><th className="text-right">Unit Price</th><th className="text-right">Total</th></tr></thead>
          <tbody>
            {pr.items.map((it, i) => (
              <tr key={i}>
                <td className="font-mono text-xs">{it.item_code}</td>
                <td className="font-semibold">{it.item_name}</td>
                <td className="tnum">{it.quantity}</td>
                <td>{it.uom}</td>
                <td className="text-right tnum">{fmtMoneyDetailed(it.unit_price, pr.currency)}</td>
                <td className="text-right tnum font-semibold">{fmtMoneyDetailed(it.total, pr.currency)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50"><td colSpan="5" className="text-right label-mini">Subtotal</td><td className="text-right tnum">{fmtMoneyDetailed(pr.subtotal || 0, pr.currency)}</td></tr>
            <tr className="bg-slate-50"><td colSpan="5" className="text-right label-mini">Tax</td><td className="text-right tnum">{fmtMoneyDetailed(pr.tax_total || 0, pr.currency)}</td></tr>
            <tr className="bg-slate-900 text-white"><td colSpan="5" className="text-right label-mini text-amber-300">Grand Total</td><td className="text-right tnum font-display font-black">{fmtMoneyDetailed(pr.total_amount, pr.currency)}</td></tr>
          </tfoot>
        </table>
      </div>
    </Section>
  );
}

const Detail = ({ label, val }) => (
  <div className="bg-white border border-slate-200 p-4">
    <div className="label-mini">{label}</div>
    <div className="text-sm font-semibold text-slate-900 mt-1">{val || "—"}</div>
  </div>
);
