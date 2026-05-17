import { useState, useRef, useEffect, useCallback } from "react";
import tick from "./assets/tick.png";
import notebook from "./assets/note-book.png";
import hero from "./assets/hero.png";
import uploadIcon from "./assets/upload-file.png";
import './App.css';

const PIPELINE_STEPS = [
  { id: "upload", label: "Ingestion", desc: "Load document file" },
  { id: "chunk", label: "Chunking", desc: "Sliding window 600/100" },
  { id: "embed", label: "TF-IDF", desc: "Build vector index" },
  { id: "ready", label: "Store ready", desc: "In-memory index live" },
];

const SUGGESTIONS = [
  "What is this document about?",
  "Summarize the main points",
  "What are the key findings?",
  "List the most important topics",
];

/* ── tiny icon components ── */
const IconUpload = () => (
  <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" />
  </svg>
);
const IconSend = () => (
  <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
    <line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" />
  </svg>
);
const IconDoc = () => (
  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
  </svg>
);
const IconTrash = () => (
  <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
    <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" />
  </svg>
);

/* ── Thinking dots ── */
function ThinkingDots() {
  return (
    <div className="flex items-center gap-1.5 px-4 py-3">
      {[0, 1, 2].map(i => (
        <span
          key={i}
          className="block w-1.5 h-1.5 rounded-full bg-[#22d3a0]"
          style={{ animation: `dotBounce 1.4s ${i * 0.2}s ease-in-out infinite` }}
        />
      ))}
      <span className="ml-2 text-xs font-mono text-white/30 tracking-widest">thinking</span>
    </div>
  );
}

/* ── Pipeline step ── */
function PipelineStep({ step, state, isLast }) {
  const isActive = state === "active";
  const isDone = state === "done";
  return (
    <div className="flex gap-3 items-start">
      <div className="flex flex-col items-center">
        <div
          className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-mono font-bold flex-shrink-0 transition-all duration-500
            ${isDone ? "bg-[#22d3a0]/20 text-[#22d3a0] border border-[#22d3a0]/50 shadow-[0_0_10px_rgba(34,211,160,0.25)]" : ""}
            ${isActive ? "bg-[#f5a623]/15 text-[#f5a623] border border-[#f5a623]/50 animate-pipeline-pulse" : ""}
            ${state === "idle" ? "bg-white/5 text-white/30 border border-white/10" : ""}
          `}
        >
          {isDone ? "✓" : isActive ? "…" : step.id === "upload" ? "1" : step.id === "chunk" ? "2" : step.id === "embed" ? "3" : "4"}
        </div>
        {!isLast && <div className={`w-px h-8 mt-1 transition-colors duration-500 ${isDone ? "bg-[#22d3a0]/30" : "bg-white/8"}`} />}
      </div>
      <div className="pb-6">
        <p className={`text-xs font-semibold leading-none mb-0.5 transition-colors duration-300
          ${isDone ? "text-[#22d3a0]" : isActive ? "text-[#f5a623]" : "text-white/40"}`}>{step.label}</p>
        <p className="text-[10px] font-mono text-white/25 leading-tight">{step.desc}</p>
      </div>
    </div>
  );
}

/* ── Message bubble ── */
function Message({ msg }) {
  const isUser = msg.role === "user";
  return (
    <div className={`flex gap-3 animate-fade-in ${isUser ? "flex-row-reverse" : ""}`}>
      <div className={`w-7 h-7 rounded-lg flex-shrink-0 flex items-center justify-center text-xs font-bold
        ${isUser
          ? "bg-gradient-to-br from-[#f5a623] to-[#c4831a] text-[#080c0a]"
          : "bg-gradient-to-br from-[#22d3a0] to-[#15a87a] text-[#080c0a]"
        }`}>
        {isUser ? "U" : "AI"}
      </div>
      <div className={`max-w-[78%] ${isUser ? "items-end" : "items-start"} flex flex-col gap-1`}>
        <div className={`px-4 py-3 rounded-2xl text-sm leading-relaxed text-white/90
          ${isUser
            ? "bg-[#1a2820] border border-[#22d3a0]/20 rounded-tr-sm"
            : "bg-[#12181a] border border-white/8 rounded-tl-sm"
          }`}>
          {msg.content.split("\n").map((l, i, a) => (
            <span key={i}>{l}{i < a.length - 1 && <br />}</span>
          ))}
        </div>
        {msg.webSearchUsed && (
          <div className="flex items-center gap-1.5 px-1 mt-0.5">
            <span className="text-[10px] font-mono text-[#f5a623]/70 tracking-wide">&#128269; Web search used</span>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Main app ── */
export default function NotebookLM() {
  const [docState, setDocState] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [pipelineStep, setPipelineStep] = useState(-1);
  const [error, setError] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);

  const fileRef = useRef(null);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const processFile = useCallback(async (file) => {
    if (!file) return;
    const allowed = ["application/pdf", "text/plain", "text/markdown", "text/csv"];
    if (!allowed.includes(file.type) && !file.name.match(/\.(txt|md|csv|pdf)$/i)) {
      setError("Please upload a PDF or plain text file (.txt, .md, .csv, .pdf)");
      return;
    }
    setError(null); setMessages([]); setPipelineStep(0); setProgress(10);
    try {
      const formData = new FormData();
      formData.append("file", file);
      setProgress(30); setPipelineStep(1);
      const response = await fetch("/api/upload", { method: "POST", body: formData });
      if (!response.ok) { const e = await response.json(); throw new Error(e.error || "Upload failed"); }
      setProgress(60); setPipelineStep(2);
      const data = await response.json();
      setProgress(85); setPipelineStep(3);
      await new Promise(r => setTimeout(r, 300));
      setProgress(100);
      setDocState({ name: data.metadata.name, charCount: data.metadata.charCount, chunkCount: data.metadata.chunkCount });
    } catch (err) {
      setError(err.message || "Failed to process document.");
      setPipelineStep(-1);
    }
  }, []);

  const handleFileDrop = useCallback((e) => {
    e.preventDefault(); setDragging(false);
    const file = e.dataTransfer?.files[0] || e.target.files?.[0];
    if (file) processFile(file);
  }, [processFile]);

  const sendMessage = useCallback(async (text) => {
    const q = (text || input).trim();
    if (!q || !docState || loading) return;
    setInput(""); setError(null); setLoading(true);
    setMessages(prev => [...prev, { role: "user", content: q, id: Date.now() }]);
    try {
      const history = messages.slice(-6).map(m => ({ role: m.role, content: m.content }));
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, history }),
      });
      if (!response.ok) { const e = await response.json(); throw new Error(e.error || "Failed to answer"); }
      const data = await response.json();
      setMessages(prev => [...prev, {
        role: "assistant", content: data.answer,
        retrievedChunks: data.chunks.map(c => ({ chunk: c })),
        webSearchUsed: data.webSearchUsed,
        id: Date.now() + 1,
      }]);
    } catch (err) {
      setMessages(prev => [...prev, { role: "error", content: err.message || "Something went wrong.", id: Date.now() + 1 }]);
    } finally { setLoading(false); }
  }, [input, docState, loading, messages]);

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const getPipelineState = (i) => {
    if (docState) return "done";
    if (pipelineStep < 0) return "idle";
    if (i < pipelineStep) return "done";
    if (i === pipelineStep) return "active";
    return "idle";
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#080c0a] font-sans">

      {/* ── SIDEBAR ── */}
      <aside className="w-72 flex-shrink-0 flex flex-col border-r border-white/6 bg-[#0a0f0d]"
        style={{ background: "linear-gradient(180deg,#0d1411 0%,#080c0a 100%)" }}>

        {/* Logo */}
        <div className="px-5 pt-6 pb-5 border-b border-white/6">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#22d3a0] to-[#15a87a] flex items-center justify-center shadow-glow-green flex-shrink-0">
              <img src={notebook} alt="nb" className="w-4 h-4 object-contain brightness-0 invert" />
            </div>
            <div>
              <div className="text-sm font-bold text-white tracking-tight">NotebookRAG</div>
              <div className="text-[10px] font-mono text-white/30 tracking-widest uppercase">v1 · RAG pipeline</div>
            </div>
          </div>
        </div>

        {/* Upload */}
        <div className="px-4 pt-5">
          <div
            onClick={() => fileRef.current?.click()}
            onDragOver={e => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleFileDrop}
            className={`relative cursor-pointer rounded-xl border-2 border-dashed transition-all duration-300 p-5 text-center group
              ${dragging
                ? "border-[#22d3a0] bg-[#22d3a0]/8 shadow-glow-green"
                : "border-white/10 bg-white/3 hover:border-[#22d3a0]/50 hover:bg-[#22d3a0]/5"
              }`}
          >
            <input ref={fileRef} type="file" accept=".pdf,.txt,.md,.csv" onChange={handleFileDrop} className="hidden" />
            <div className={`w-10 h-10 mx-auto mb-3 rounded-xl flex items-center justify-center transition-all
              ${dragging ? "bg-[#22d3a0]/20 text-[#22d3a0]" : "bg-white/6 text-white/40 group-hover:bg-[#22d3a0]/15 group-hover:text-[#22d3a0]"}`}>
              <IconUpload />
            </div>
            <p className="text-xs font-semibold text-white/60 group-hover:text-white/80 transition-colors">Drop file or click to browse</p>
            <p className="text-[10px] text-white/25 mt-1 font-mono">PDF · TXT · MD · CSV</p>
          </div>
        </div>

        {/* Doc card */}
        {docState && (
          <div className="mx-4 mt-3 rounded-xl border border-[#22d3a0]/20 bg-[#22d3a0]/6 p-3.5 animate-fade-in">
            <div className="flex items-start gap-2 mb-3">
              <div className="w-6 h-6 rounded-lg bg-[#22d3a0]/15 text-[#22d3a0] flex items-center justify-center flex-shrink-0 mt-0.5">
                <IconDoc />
              </div>
              <p className="text-xs font-semibold text-[#22d3a0] leading-tight truncate">{docState.name}</p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: "chars", val: docState.charCount.toLocaleString() },
                { label: "chunks", val: docState.chunkCount },
                { label: "method", val: "sliding" },
              ].map(s => (
                <div key={s.label} className="bg-black/20 rounded-lg p-2 text-center">
                  <div className="text-[10px] font-mono font-bold text-[#f5a623]">{s.val}</div>
                  <div className="text-[9px] text-white/25 uppercase tracking-wider mt-0.5">{s.label}</div>
                </div>
              ))}
            </div>
            {progress > 0 && progress < 100 && (
              <div className="mt-3 h-1 bg-white/8 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-[#22d3a0] to-[#f5a623] rounded-full transition-all duration-500"
                  style={{ width: `${progress}%` }} />
              </div>
            )}
          </div>
        )}

        {/* Pipeline */}
        <div className="flex-1 overflow-y-auto scrollbar-thin px-4 pt-5 pb-4">
          <div className="text-[9px] font-mono tracking-[3px] uppercase text-white/20 mb-4">Pipeline stages</div>
          <div className="pl-1">
            {PIPELINE_STEPS.map((step, i) => (
              <PipelineStep key={step.id} step={step} state={getPipelineState(i)} isLast={i === PIPELINE_STEPS.length - 1} />
            ))}
          </div>
        </div>
      </aside>

      {/* ── MAIN ── */}
      <main className="flex-1 flex flex-col overflow-hidden bg-[#0a0e0c]"
        style={{ background: "radial-gradient(ellipse 70% 50% at 60% 0%, rgba(34,211,160,0.04) 0%, transparent 60%), #090d0b" }}>

        {/* Header */}
        <header className="flex items-center justify-between px-8 py-4 border-b border-white/6 flex-shrink-0">
          <div>
            <h1 className="text-sm font-semibold text-white/90 tracking-tight">
              {docState ? docState.name : "Workspace"}
            </h1>
            <p className="text-[11px] text-white/30 font-mono mt-0.5">
              {docState
                ? `${docState.chunkCount} chunks · grounded Q&A active`
                : "No document loaded · upload to begin"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {messages.length > 0 && (
              <button
                onClick={() => setMessages([])}
                className="flex items-center gap-1.5 text-[11px] font-mono text-white/30 hover:text-[#ff5a7e] border border-white/8 hover:border-[#ff5a7e]/30 rounded-lg px-3 py-1.5 transition-all"
              >
                <IconTrash /> Clear
              </button>
            )}
            <div className="text-[10px] font-mono px-3 py-1.5 rounded-full bg-[#22d3a0]/10 text-[#22d3a0] border border-[#22d3a0]/20 tracking-widest uppercase">
              RAG · live
            </div>
          </div>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto scrollbar-thin px-8 py-6 flex flex-col gap-5">

          {/* Empty state — no doc */}
          {!docState && messages.length === 0 && (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-16 animate-fade-in">
              <div className="relative mb-8">
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#22d3a0]/15 to-[#f5a623]/10 border border-[#22d3a0]/20 flex items-center justify-center mx-auto">
                  <img src={hero} alt="hero" className="w-10 h-10 object-contain opacity-70" style={{ filter: "hue-rotate(160deg) saturate(1.5)" }} />
                </div>
                <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#22d3a0] animate-pulse-slow" />
              </div>
              <h2 className="text-2xl font-bold text-white/90 tracking-tight mb-3">Your document, your questions</h2>
              <p className="text-sm text-white/35 max-w-sm leading-relaxed mb-10">
                Upload any document and have a grounded AI conversation. Every answer is sourced directly from your text.
              </p>
              <div className="grid grid-cols-2 gap-3 max-w-sm w-full">
                {[
                  { n: "01", t: "Upload a document" },
                  { n: "02", t: "System chunks & indexes" },
                  { n: "03", t: "Ask any question" },
                  { n: "04", t: "Get grounded answers" },
                ].map(s => (
                  <div key={s.n} className="glass rounded-xl p-3.5 flex items-center gap-3 text-left glass-hover transition-all">
                    <span className="text-[10px] font-mono font-bold text-[#f5a623]/70">{s.n}</span>
                    <span className="text-xs text-white/50">{s.t}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Doc ready state */}
          {docState && messages.length === 0 && (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-16 animate-fade-in">
              <div className="w-16 h-16 rounded-2xl bg-[#22d3a0]/15 border border-[#22d3a0]/30 flex items-center justify-center mx-auto mb-6 shadow-glow-green">
                <img src={tick} alt="ready" className="w-8 h-8 object-contain" style={{ filter: "hue-rotate(160deg) saturate(2)" }} />
              </div>
              <h2 className="text-xl font-bold text-white/90 tracking-tight mb-2">Document ready</h2>
              <p className="text-sm text-white/35 max-w-xs leading-relaxed">
                {docState.chunkCount} chunks indexed and ready. Start asking questions below.
              </p>
            </div>
          )}

          {/* Messages */}
          {messages.map(msg =>
            msg.role === "error" ? (
              <div key={msg.id} className="flex items-start gap-2 px-4 py-3 rounded-xl border border-[#ff5a7e]/25 bg-[#ff5a7e]/8 text-[#ff5a7e] text-sm animate-fade-in">
                <span className="font-bold">⚠</span> {msg.content}
              </div>
            ) : (
              <Message key={msg.id} msg={msg} />
            )
          )}

          {loading && (
            <div className="flex gap-3 animate-fade-in">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#22d3a0] to-[#15a87a] flex items-center justify-center text-[10px] font-bold text-[#080c0a] flex-shrink-0">AI</div>
              <div className="bg-[#12181a] border border-white/8 rounded-2xl rounded-tl-sm">
                <ThinkingDots />
              </div>
            </div>
          )}

          {error && !loading && (
            <div className="flex items-start gap-2 px-4 py-3 rounded-xl border border-[#ff5a7e]/25 bg-[#ff5a7e]/8 text-[#ff5a7e] text-sm animate-fade-in">
              <span className="font-bold">⚠</span> {error}
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input area */}
        <div className="px-8 pb-6 pt-3 flex-shrink-0">
          {/* Suggestions */}
          {docState && messages.length === 0 && (
            <div className="flex gap-2 flex-wrap mb-3">
              {SUGGESTIONS.map(s => (
                <button
                  key={s}
                  onClick={() => sendMessage(s)}
                  className="text-xs px-3 py-1.5 rounded-full glass glass-hover text-white/45 hover:text-white/80 transition-all border border-white/8 hover:border-[#22d3a0]/30"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {/* Floating input */}
          <div className={`flex items-end gap-3 rounded-2xl border transition-all duration-200 p-3
            ${docState && !loading
              ? "border-white/12 bg-[#111a16] hover:border-white/18 focus-within:border-[#22d3a0]/40 focus-within:shadow-[0_0_0_3px_rgba(34,211,160,0.08)]"
              : "border-white/6 bg-white/3"
            }`}>
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={!docState || loading}
              placeholder={docState ? "Ask anything about your document…" : "Upload a document to begin…"}
              className="flex-1 bg-transparent outline-none resize-none text-sm text-white/85 placeholder-white/20 leading-relaxed max-h-32 min-h-[22px] font-sans"
              style={{ scrollbarWidth: "none" }}
            />
            <button
              onClick={() => sendMessage()}
              disabled={!docState || loading || !input.trim()}
              className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-all duration-200
                ${!docState || loading || !input.trim()
                  ? "bg-white/6 text-white/20 cursor-not-allowed"
                  : "bg-gradient-to-br from-[#22d3a0] to-[#15a87a] text-[#080c0a] hover:shadow-glow-green hover:-translate-y-0.5 active:translate-y-0"
                }`}
            >
              <IconSend />
            </button>
          </div>
          <p className="text-[10px] text-white/18 font-mono mt-2 text-center">
            {docState ? `↵ send · shift+↵ newline · ${docState.chunkCount} chunks in context` : "drop a PDF or .txt file in the sidebar"}
          </p>
        </div>
      </main>
    </div>
  );
}
