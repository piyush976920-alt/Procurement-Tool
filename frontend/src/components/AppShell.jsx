import React, { useState } from "react";
import { Outlet } from "react-router-dom";
import Sidebar from "./Sidebar";
import AIPanel from "./AIPanel";

export default function AppShell() {
  const [aiOpen, setAiOpen] = useState(false);
  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar onAIToggle={() => setAiOpen((v) => !v)} />
      <main className="flex-1 min-w-0">
        <Outlet />
      </main>
      <AIPanel open={aiOpen} onClose={() => setAiOpen(false)} />
    </div>
  );
}
