import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, fmtMoney, fmtDate } from "../lib/procurement";
import { useRole } from "../lib/RoleContext";
import { PageHeader, Section, Btn, Input, Select, Label, Textarea, EmptyState } from "../components/UI";
import { StatusBadge } from "../components/StatusBadge";
import LineItemsEditor from "../components/LineItemsEditor";
import { Plus, Trash, ArrowRight, ArrowLeft } from "@phosphor-icons/react";
import { toast, Toaster } from "sonner";

export function MRListPage() {
  const [list, setList] = useState([]);
  const [search, setSearch] = useState("");
  useEffect(() => { api.get("/mrs").then(r => setList(r.data)); }, []);

  const filtered = list.filter((m) =>
    [m.mr_no, m.title, m.requester, m.department].some((s) => s?.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <Section>
      <PageHeader
        subtitle="Procure to Pay"
        title="Material Requisitions"
        actions={
          <>
            <Input placeholder="Search MRs…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-64" data-testid="mr-search"/>
            <Link to="/mr/new"><Btn data-testid="new-mr-btn"><Plus size={14} weight="bold" className="inline mr-1"/>New MR</Btn></Link>
          </>
        }
      />
      <div className="bg-white border border-slate-200">
        {filtered.length === 0 ? <EmptyState title="No MRs found" hint="Material Requisitions are the start of the procurement journey." /> : (
          <table className="w-full swiss-table">
            <thead><tr>
              <th>MR No.</th><th>Title</th><th>Requester</th><th>Dept</th><th>Priority</th><th>Required By</th><th>Items</th><th>Status</th>
            </tr></thead>
            <tbody>
              {filtered.map((m) => (
                <tr key={m.id} className="cursor-pointer" onClick={() => window.location.assign(`/mr/${m.id}`)} data-testid={`mr-row-${m.mr_no}`}>
                  <td className="font-mono text-xs">{m.mr_no}</td>
                  <td className="font-semibold">{m.title}</td>
                  <td>{m.requester}</td>
                  <td>{m.department}</td>
                  <td><span className={`text-xs uppercase tracking-wider font-semibold ${m.priority === "HIGH" ? "text-red-600" : m.priority === "URGENT" ? "text-red-700" : "text-slate-600"}`}>{m.priority}</span></td>
                  <td>{fmtDate(m.required_by)}</td>
                  <td className="tnum">{m.items?.length || 0}</td>
                  <td><StatusBadge status={m.status}/></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Section>
  );
}

export function MRFormPage() {
  const navigate = useNavigate();
  const { userName } = useRole();
  const [items, setItems] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [form, setForm] = useState({
    title: "", requester: userName || "", department: "Engineering", priority: "NORMAL", required_by: "", notes: ""
  });

  useEffect(() => { api.get("/items").then(r => setCatalog(r.data)); }, []);

  const submit = async () => {
    if (!form.title) return toast.error("Title required");
    if (items.length === 0) return toast.error("Add at least one line item");
    const payload = { ...form, items };
    const res = await api.post("/mrs", payload);
    toast.success(`MR ${res.data.mr_no} created`);
    navigate(`/mr/${res.data.id}`);
  };

  return (
    <Section>
      <Toaster position="top-right" richColors />
      <PageHeader
        subtitle="Create Material Requisition"
        title="New MR"
        actions={<><Btn variant="outline" onClick={() => navigate("/mr")}>Cancel</Btn><Btn onClick={submit} data-testid="submit-mr-btn">Create MR</Btn></>}
      />

      <div className="grid lg:grid-cols-3 gap-6 mb-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 p-6 grid grid-cols-2 gap-4">
          <div className="col-span-2"><Label>Title</Label><Input value={form.title} onChange={(e) => setForm({...form, title: e.target.value})} data-testid="mr-title"/></div>
          <div><Label>Requester</Label><Input value={form.requester} onChange={(e) => setForm({...form, requester: e.target.value})}/></div>
          <div><Label>Department</Label><Input value={form.department} onChange={(e) => setForm({...form, department: e.target.value})}/></div>
          <div><Label>Priority</Label>
            <Select value={form.priority} onChange={(e) => setForm({...form, priority: e.target.value})}>
              <option>LOW</option><option>NORMAL</option><option>HIGH</option><option>URGENT</option>
            </Select>
          </div>
          <div><Label>Required By</Label><Input type="date" value={form.required_by} onChange={(e) => setForm({...form, required_by: e.target.value})}/></div>
          <div className="col-span-2"><Label>Notes</Label><Textarea rows="3" value={form.notes} onChange={(e) => setForm({...form, notes: e.target.value})}/></div>
        </div>
        <div className="bg-slate-900 text-white p-6">
          <div className="text-xs tracking-[0.2em] uppercase text-slate-400 mb-3">Workflow</div>
          <ol className="space-y-3 text-sm">
            <li className="flex gap-2"><span className="font-mono text-amber-400">01</span> Draft MR with required items</li>
            <li className="flex gap-2"><span className="font-mono text-slate-500">02</span> Submit for approval</li>
            <li className="flex gap-2"><span className="font-mono text-slate-500">03</span> Convert to PR</li>
            <li className="flex gap-2"><span className="font-mono text-slate-500">04</span> RFQ → PO → GRN</li>
          </ol>
        </div>
      </div>

      <LineItemsEditor items={items} setItems={setItems} catalog={catalog}/>
    </Section>
  );
}

export function MRDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [mr, setMR] = useState(null);
  const load = async () => setMR((await api.get(`/mrs/${id}`)).data);
  useEffect(() => { load(); }, [id]);

  if (!mr) return <Section><div className="text-slate-500">Loading…</div></Section>;

  const setStatus = async (status) => {
    await api.patch(`/mrs/${id}/status`, { status });
    toast.success(`Status: ${status}`);
    load();
  };

  const convertToPR = () => {
    navigate(`/pr/new?mrRef=${id}`);
  };

  return (
    <Section>
      <Toaster position="top-right" richColors/>
      <button onClick={() => navigate("/mr")} className="text-sm text-slate-500 hover:text-slate-900 mb-4 flex items-center gap-1"><ArrowLeft size={14} weight="bold"/>Back to MR list</button>
      <PageHeader
        subtitle={`MR · ${mr.mr_no}`}
        title={mr.title}
        actions={
          <>
            <StatusBadge status={mr.status}/>
            {mr.status === "DRAFT" && <Btn onClick={() => setStatus("SUBMITTED")} data-testid="submit-mr">Submit for Approval</Btn>}
            {mr.status === "SUBMITTED" && <>
              <Btn variant="success" onClick={() => setStatus("APPROVED")} data-testid="approve-mr">Approve</Btn>
              <Btn variant="danger" onClick={() => setStatus("REJECTED")} data-testid="reject-mr">Reject</Btn>
            </>}
            {mr.status === "APPROVED" && <Btn variant="primary" onClick={convertToPR} data-testid="convert-pr">Convert to PR <ArrowRight size={14} weight="bold" className="inline ml-1"/></Btn>}
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Detail label="Requester" val={mr.requester}/>
        <Detail label="Department" val={mr.department}/>
        <Detail label="Priority" val={mr.priority}/>
        <Detail label="Required By" val={fmtDate(mr.required_by)}/>
      </div>

      <div className="bg-white border border-slate-200">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 label-mini">Items</div>
        <table className="w-full swiss-table">
          <thead><tr><th>Code</th><th>Item</th><th>Qty</th><th>UoM</th><th className="text-right">Unit Price</th><th className="text-right">Total</th></tr></thead>
          <tbody>
            {mr.items.map((it, i) => (
              <tr key={i}>
                <td className="font-mono text-xs">{it.item_code}</td>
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

      {mr.notes && <div className="mt-6 bg-white border border-slate-200 p-4"><div className="label-mini mb-2">Notes</div><div className="text-sm text-slate-700">{mr.notes}</div></div>}
    </Section>
  );
}

const Detail = ({ label, val }) => (
  <div className="bg-white border border-slate-200 p-4">
    <div className="label-mini">{label}</div>
    <div className="text-sm font-semibold text-slate-900 mt-1">{val || "—"}</div>
  </div>
);
