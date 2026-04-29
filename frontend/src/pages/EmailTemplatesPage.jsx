import React, { useEffect, useState } from "react";
import { api, fmtDateTime } from "../lib/procurement";
import { PageHeader, Section, Btn, Input, Label, Textarea, EmptyState } from "../components/UI";
import { Code, Eye, FloppyDisk } from "@phosphor-icons/react";
import { toast, Toaster } from "sonner";

export default function EmailTemplatesPage() {
  const [templates, setTemplates] = useState([]);
  const [active, setActive] = useState(null);
  const [form, setForm] = useState({ name: "", subject: "", body_html: "" });
  const [preview, setPreview] = useState(false);

  const load = async () => {
    const r = await api.get("/email-templates");
    setTemplates(r.data);
    if (!active && r.data.length > 0) {
      setActive(r.data[0]);
      setForm({ name: r.data[0].name, subject: r.data[0].subject, body_html: r.data[0].body_html });
    }
  };
  useEffect(() => { load(); }, []);

  const select = (t) => {
    setActive(t);
    setForm({ name: t.name, subject: t.subject, body_html: t.body_html });
    setPreview(false);
  };

  const save = async () => {
    await api.put(`/email-templates/${active.code}`, form);
    toast.success("Template saved");
    load();
  };

  const renderPreview = () => {
    let html = form.body_html;
    let subj = form.subject;
    const sample = {
      vendor_name: "Acme Suppliers Inc.",
      rfq_no: "RFQ-0042",
      rfq_title: "Q1 Office Supplies",
      deadline: "2026-03-15",
      magic_link: "https://procuria.app/vendor-portal?token=demo",
      items_table: '<table style="width:100%;border-collapse:collapse;font-size:13px;margin:16px 0;"><tr><td style="padding:8px;border:1px solid #e5e7eb;">Sample Item</td><td style="padding:8px;border:1px solid #e5e7eb;text-align:right;">10 EA</td></tr></table>',
    };
    Object.entries(sample).forEach(([k, v]) => {
      const re = new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, "g");
      html = html.replace(re, v);
      subj = subj.replace(re, v);
    });
    return { html, subject: subj };
  };

  const previewData = preview ? renderPreview() : null;

  return (
    <Section>
      <Toaster position="top-right" richColors/>
      <PageHeader subtitle="Configuration" title="Email Templates"/>

      <div className="grid lg:grid-cols-[260px_1fr] gap-6">
        <div className="space-y-2">
          {templates.length === 0 && <EmptyState title="No templates"/>}
          {templates.map(t => (
            <button
              key={t.id}
              onClick={() => select(t)}
              data-testid={`template-${t.code}`}
              className={`w-full text-left p-4 border ${active?.code === t.code ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white hover:border-slate-400"}`}
            >
              <div className="font-mono text-xs text-slate-500">{t.code}</div>
              <div className="font-semibold text-slate-900 mt-1">{t.name}</div>
              <div className="text-xs text-slate-500 truncate mt-1">{t.subject}</div>
              <div className="text-[10px] text-slate-400 mt-2">Updated {fmtDateTime(t.updated_at)}</div>
            </button>
          ))}
        </div>

        {active && (
          <div className="bg-white border border-slate-200">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <div>
                <div className="label-mini">{active.code}</div>
                <div className="font-display text-lg font-bold">{active.name}</div>
              </div>
              <div className="flex gap-2">
                <Btn variant={preview ? "primary" : "outline"} onClick={() => setPreview(!preview)} data-testid="preview-btn">
                  <Eye size={14} weight="bold" className="inline mr-1"/>{preview ? "Edit" : "Preview"}
                </Btn>
                <Btn onClick={save} data-testid="save-template-btn"><FloppyDisk size={14} weight="bold" className="inline mr-1"/>Save</Btn>
              </div>
            </div>

            {!preview ? (
              <div className="p-5 space-y-4">
                <div><Label>Template Name</Label><Input value={form.name} onChange={(e) => setForm({...form, name: e.target.value})}/></div>
                <div><Label>Subject Line</Label><Input value={form.subject} onChange={(e) => setForm({...form, subject: e.target.value})} data-testid="template-subject"/></div>
                <div>
                  <Label>HTML Body</Label>
                  <Textarea rows="20" value={form.body_html} onChange={(e) => setForm({...form, body_html: e.target.value})} className="font-mono text-xs" data-testid="template-body"/>
                </div>
                <div className="bg-slate-50 border border-slate-200 p-3">
                  <div className="label-mini mb-2 flex items-center gap-1"><Code size={12} weight="bold"/>Available Variables</div>
                  <div className="flex flex-wrap gap-1">
                    {(active.variables || []).map(v => (
                      <code key={v} className="px-2 py-0.5 bg-white border border-slate-300 text-xs">{`{{${v}}}`}</code>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-5">
                <div className="bg-slate-50 border border-slate-200 p-4 mb-4">
                  <div className="label-mini">Subject</div>
                  <div className="font-semibold mt-1">{previewData.subject}</div>
                </div>
                <div className="border border-slate-200" data-testid="template-preview" dangerouslySetInnerHTML={{ __html: previewData.html }}/>
              </div>
            )}
          </div>
        )}
      </div>
    </Section>
  );
}
