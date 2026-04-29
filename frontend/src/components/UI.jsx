import React from "react";

export const PageHeader = ({ title, subtitle, actions }) => (
  <div className="flex items-end justify-between mb-8 pb-4 border-b border-slate-200">
    <div>
      <div className="label-mini mb-1">{subtitle}</div>
      <h1 className="font-display text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">{title}</h1>
    </div>
    {actions && <div className="flex gap-2">{actions}</div>}
  </div>
);

export const Section = ({ children, className = "" }) => (
  <div className={`p-6 sm:p-8 ${className}`}>{children}</div>
);

export const StatCard = ({ label, value, accent, hint }) => (
  <div className="bg-white border border-slate-200 p-5">
    <div className="label-mini">{label}</div>
    <div className={`mt-2 font-display text-3xl font-black tnum ${accent || "text-slate-900"}`}>{value}</div>
    {hint && <div className="text-xs text-slate-500 mt-1">{hint}</div>}
  </div>
);

export const Btn = ({ variant = "primary", className = "", children, ...rest }) => {
  const styles = {
    primary: "bg-[#002FA7] hover:bg-[#002280] text-white",
    secondary: "bg-slate-900 hover:bg-slate-800 text-white",
    outline: "border border-slate-300 hover:bg-slate-50 text-slate-800 bg-white",
    danger: "bg-red-600 hover:bg-red-700 text-white",
    success: "bg-emerald-700 hover:bg-emerald-800 text-white",
    ghost: "text-slate-600 hover:bg-slate-100",
  };
  return (
    <button
      {...rest}
      className={`px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${styles[variant]} ${className}`}
    >
      {children}
    </button>
  );
};

export const Input = (props) => (
  <input
    {...props}
    className={`w-full border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-[#002FA7] focus:ring-1 focus:ring-[#002FA7] ${props.className || ""}`}
  />
);

export const Select = (props) => (
  <select
    {...props}
    className={`w-full border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#002FA7] ${props.className || ""}`}
  >
    {props.children}
  </select>
);

export const Textarea = (props) => (
  <textarea
    {...props}
    className={`w-full border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-[#002FA7] ${props.className || ""}`}
  />
);

export const Label = ({ children }) => (
  <label className="label-mini block mb-1.5">{children}</label>
);

export const EmptyState = ({ title, hint, action }) => (
  <div className="border border-dashed border-slate-300 py-16 text-center">
    <div className="font-display text-xl font-bold text-slate-900">{title}</div>
    {hint && <div className="text-sm text-slate-500 mt-1">{hint}</div>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);
