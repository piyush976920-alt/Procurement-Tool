import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export const api = axios.create({ baseURL: API });

export const CURRENCIES = ["USD", "EUR", "GBP", "INR", "JPY", "CAD", "AUD", "AED", "SGD"];

export const fmtMoney = (n, currency = "USD") => {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency", currency, maximumFractionDigits: 0
    }).format(n || 0);
  } catch {
    return `${currency} ${(n || 0).toFixed(0)}`;
  }
};

export const fmtMoneyDetailed = (n, currency = "USD") => {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency", currency, maximumFractionDigits: 2
    }).format(n || 0);
  } catch {
    return `${currency} ${(n || 0).toFixed(2)}`;
  }
};

export const fmtDate = (s) => {
  if (!s) return "—";
  try {
    const d = new Date(s);
    return d.toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric" });
  } catch {
    return s;
  }
};

export const fmtDateTime = (s) => {
  if (!s) return "—";
  try {
    const d = new Date(s);
    return d.toLocaleString("en-US", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return s;
  }
};

export const ROLES = [
  { id: "admin", name: "Admin", subtitle: "Full system control", color: "bg-slate-900" },
  { id: "requester", name: "Requester", subtitle: "Raises MR & PR", color: "bg-blue-700" },
  { id: "approver", name: "Approver", subtitle: "Approves PRs", color: "bg-emerald-700" },
  { id: "procurement", name: "Procurement Officer", subtitle: "RFQ, POs & vendors", color: "bg-amber-600" },
  { id: "vendor", name: "Vendor", subtitle: "Submit quotes", color: "bg-rose-700" },
];
