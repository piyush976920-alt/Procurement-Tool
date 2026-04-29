import React from "react";
import { Plus, Trash } from "@phosphor-icons/react";
import { Input, Select, Btn } from "./UI";
import { fmtMoney } from "../lib/procurement";

export default function LineItemsEditor({ items, setItems, catalog }) {
  const addRow = () => {
    setItems([...items, { item_id: "", item_code: "", item_name: "", description: "", quantity: 1, uom: "EA", unit_price: 0, total: 0 }]);
  };

  const removeRow = (idx) => setItems(items.filter((_, i) => i !== idx));

  const updateRow = (idx, patch) => {
    const next = items.map((r, i) => {
      if (i !== idx) return r;
      const updated = { ...r, ...patch };
      updated.total = (parseFloat(updated.quantity) || 0) * (parseFloat(updated.unit_price) || 0);
      return updated;
    });
    setItems(next);
  };

  const pickCatalog = (idx, item_id) => {
    const found = catalog.find((c) => c.id === item_id);
    if (found) {
      updateRow(idx, {
        item_id: found.id,
        item_code: found.code,
        item_name: found.name,
        description: found.description,
        uom: found.uom,
        unit_price: found.unit_price,
      });
    }
  };

  const grand = items.reduce((s, r) => s + ((parseFloat(r.quantity) || 0) * (parseFloat(r.unit_price) || 0)), 0);

  return (
    <div className="border border-slate-200">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
        <div className="label-mini">Line Items</div>
        <Btn variant="outline" onClick={addRow} data-testid="add-line-btn"><Plus size={14} weight="bold" className="inline mr-1"/>Add Row</Btn>
      </div>
      <table className="w-full swiss-table">
        <thead>
          <tr>
            <th className="w-[26%]">Item</th>
            <th>Description</th>
            <th className="w-20">Qty</th>
            <th className="w-20">UoM</th>
            <th className="w-28 text-right">Unit Price</th>
            <th className="w-28 text-right">Total</th>
            <th className="w-12"></th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && (
            <tr><td colSpan="7" className="text-center text-slate-400 py-6">No line items. Click "Add Row" to begin.</td></tr>
          )}
          {items.map((row, idx) => (
            <tr key={idx}>
              <td>
                <Select value={row.item_id} onChange={(e) => pickCatalog(idx, e.target.value)} data-testid={`line-item-${idx}`}>
                  <option value="">— Select —</option>
                  {catalog.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
                </Select>
              </td>
              <td><Input value={row.description} onChange={(e) => updateRow(idx, { description: e.target.value })}/></td>
              <td><Input type="number" value={row.quantity} onChange={(e) => updateRow(idx, { quantity: parseFloat(e.target.value) || 0 })} data-testid={`line-qty-${idx}`}/></td>
              <td><Input value={row.uom} onChange={(e) => updateRow(idx, { uom: e.target.value })}/></td>
              <td><Input type="number" className="text-right" value={row.unit_price} onChange={(e) => updateRow(idx, { unit_price: parseFloat(e.target.value) || 0 })}/></td>
              <td className="text-right tnum font-semibold">{fmtMoney(row.total)}</td>
              <td>
                <button onClick={() => removeRow(idx)} className="p-1.5 hover:bg-red-50 text-red-600" data-testid={`remove-line-${idx}`}>
                  <Trash size={14} weight="bold"/>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-slate-50">
            <td colSpan="5" className="text-right label-mini">Grand Total</td>
            <td className="text-right tnum font-display font-black text-lg" data-testid="grand-total">{fmtMoney(grand)}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
