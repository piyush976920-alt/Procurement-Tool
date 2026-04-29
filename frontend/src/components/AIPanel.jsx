import React, { useState, useRef, useEffect } from "react";
import { api } from "../lib/procurement";
import { X, PaperPlaneRight, Sparkle, Robot } from "@phosphor-icons/react";

export default function AIPanel({ open, onClose }) {
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Hello — I'm your procurement co-pilot. Ask about vendors, RFQ analysis, spend, or best practices." },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open]);

  const send = async () => {
    if (!input.trim() || loading) return;
    const text = input.trim();
    setMessages((m) => [...m, { role: "user", text }]);
    setInput("");
    setLoading(true);
    try {
      const res = await api.post("/ai/chat", { message: text });
      setMessages((m) => [...m, { role: "assistant", text: res.data.reply }]);
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", text: "Sorry, I had trouble responding. Please try again." }]);
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed bottom-4 right-4 w-[380px] h-[600px] bg-white border border-slate-300 shadow-2xl flex flex-col z-50" data-testid="ai-panel">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-900 text-white">
        <div className="flex items-center gap-2">
          <Sparkle size={18} weight="fill" />
          <div>
            <div className="text-sm font-semibold">PROCURIA AI</div>
            <div className="text-[10px] tracking-widest uppercase opacity-70">Procurement Co-Pilot</div>
          </div>
        </div>
        <button onClick={onClose} data-testid="ai-close" className="p-1 hover:bg-slate-700">
          <X size={18} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((m, i) => (
          <div key={i} className={`flex gap-2 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            {m.role === "assistant" && (
              <div className="w-7 h-7 bg-[#002FA7] flex items-center justify-center shrink-0">
                <Robot size={14} weight="fill" color="white" />
              </div>
            )}
            <div className={`max-w-[80%] px-3 py-2 text-sm ${m.role === "user" ? "bg-[#002FA7] text-white" : "bg-slate-100 text-slate-800"} whitespace-pre-wrap`}>
              {m.text}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex gap-2">
            <div className="w-7 h-7 bg-[#002FA7] flex items-center justify-center shrink-0">
              <Robot size={14} weight="fill" color="white" />
            </div>
            <div className="bg-slate-100 px-3 py-2 text-sm text-slate-500">Thinking…</div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-slate-200 p-3 flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder="Ask about vendors, RFQs, spend…"
          data-testid="ai-input"
          className="flex-1 border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-[#002FA7]"
        />
        <button
          onClick={send}
          disabled={loading}
          data-testid="ai-send"
          className="bg-[#002FA7] hover:bg-[#002280] text-white px-3 disabled:opacity-50"
        >
          <PaperPlaneRight size={16} weight="bold" />
        </button>
      </div>
    </div>
  );
}
