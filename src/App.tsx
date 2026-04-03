import React, { useState, useRef, useEffect } from "react";
import {
  Send,
  Upload,
  BookOpen,
  Cpu,
  Cloud,
  Search,
  Loader2,
  FileText,
  MessageSquare,
  Trash2,
  AlertCircle,
  CheckCircle,
  Sparkles,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import ReactMarkdown from "react-markdown";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  domain?: string;
  sources?: string[];
}

interface Toast {
  id: string;
  message: string;
  type: "error" | "success";
}

const DOMAIN_CONFIG: Record<string, { icon: React.ReactNode; color: string }> = {
  "Cloud Computing": {
    icon: <Cloud className="w-3 h-3" />,
    color: "bg-blue-50 text-blue-700 border-blue-200",
  },
  "Deep Learning": {
    icon: <Cpu className="w-3 h-3" />,
    color: "bg-purple-50 text-purple-700 border-purple-200",
  },
  "Information Retrieval": {
    icon: <Search className="w-3 h-3" />,
    color: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
};

const SUGGESTED_QUESTIONS = [
  "Explain CNNs in simple terms",
  "Cloud scalability patterns",
  "What is TF-IDF?",
  "Generate a RAG project idea",
];

export default function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [pendingFileNames, setPendingFileNames] = useState<string[]>([]);
  const [ingestedCount, setIngestedCount] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-scroll on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  // Auto-resize textarea
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 160) + "px";
  }, [input]);

  const addToast = (message: string, type: "error" | "success") => {
    const id = Date.now().toString();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    if (selectedFiles.length === 0) return;
    e.target.value = ""; // allow re-uploading the same file

    const names = selectedFiles.map((f) => f.name);
    setIsUploading(true);
    setPendingFileNames((prev) => [...prev, ...names]); // show immediately in sidebar

    const formData = new FormData();
    selectedFiles.forEach((file) => formData.append("files", file));

    try {
      const res = await fetch("/api/ingest", { method: "POST", body: formData });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Upload failed" }));
        throw new Error(err.error || "Upload failed");
      }
      const data = await res.json();
      setIngestedCount(data.count);
      setFileNames((prev) => [...prev, ...names]);
      addToast(`${selectedFiles.length} file(s) ingested successfully`, "success");
    } catch (error: any) {
      console.error("Upload failed", error);
      addToast(error.message || "Upload failed. Please try again.", "error");
    } finally {
      setPendingFileNames((prev) => prev.filter((n) => !names.includes(n)));
      setIsUploading(false);
    }
  };

  const handleSend = async () => {
    const currentInput = input.trim(); // capture before clearing
    if (!currentInput || isLoading) return;

    const userMsg: Message = {
      id: Date.now().toString(),
      role: "user",
      content: currentInput,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: currentInput }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: `Server error ${res.status}` }));
        throw new Error(err.error || `Server error ${res.status}`);
      }

      const data = await res.json();

      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: "assistant",
          content: data.answer || "No response received.",
          domain: data.domain,
          sources: data.sources,
        },
      ]);
    } catch (error: any) {
      console.error("Chat failed", error);
      addToast(error.message || "Failed to get a response. Please try again.", "error");
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 2).toString(),
          role: "assistant",
          content: "Sorry, something went wrong. Please try again.",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-screen bg-slate-50 font-sans text-slate-900 antialiased">
      {/* Toast Notifications */}
      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, x: 32, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 32, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className={cn(
                "flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border pointer-events-auto max-w-xs",
                toast.type === "error"
                  ? "bg-red-50 border-red-200 text-red-800"
                  : "bg-emerald-50 border-emerald-200 text-emerald-800"
              )}
            >
              {toast.type === "error" ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle className="w-4 h-4 shrink-0" />
              )}
              <span className="text-sm font-medium">{toast.message}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Header */}
      <header className="flex items-center justify-between px-5 py-3.5 bg-white border-b border-slate-200 shadow-sm z-10">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-gradient-to-br from-indigo-500 to-indigo-700 rounded-xl shadow-sm shadow-indigo-200">
            <BookOpen className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 leading-none">
              PBL Assistant
            </h1>
            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mt-0.5">
              Cloud · DL · IR
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {ingestedCount > 0 && (
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-emerald-50 rounded-full border border-emerald-200">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-xs font-semibold text-emerald-700">
                {ingestedCount} chunks indexed
              </span>
            </div>
          )}

          {messages.length > 0 && (
            <button
              onClick={() => setMessages([])}
              className="flex items-center gap-1.5 px-3 py-2 text-slate-500 hover:text-red-500 hover:bg-red-50 border border-slate-200 hover:border-red-200 rounded-lg text-sm font-medium transition-all"
              title="Clear chat"
            >
              <Trash2 className="w-4 h-4" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}

          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:opacity-60 text-white rounded-lg text-sm font-semibold transition-all shadow-sm active:scale-95"
          >
            {isUploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">Upload Docs</span>
          </button>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleUpload}
            multiple
            className="hidden"
            accept=".pdf,.txt"
          />
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Sidebar */}
        <aside className="hidden md:flex flex-col w-60 bg-white border-r border-slate-200 p-4 gap-5 overflow-y-auto shrink-0">
          {/* Knowledge Base */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                Knowledge Base
              </h2>
              {fileNames.length > 0 && (
                <span className="text-[10px] font-semibold text-indigo-500 bg-indigo-50 border border-indigo-100 rounded-full px-2 py-0.5">
                  {fileNames.length} file{fileNames.length !== 1 ? "s" : ""}
                </span>
              )}
            </div>

            {fileNames.length === 0 && pendingFileNames.length === 0 ? (
              /* Empty state — clickable drop zone */
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="w-full flex flex-col items-center justify-center gap-2 py-8 px-4 border-2 border-dashed border-slate-200 rounded-xl hover:border-indigo-300 hover:bg-indigo-50/40 disabled:opacity-50 transition-all group"
              >
                <Upload className="w-6 h-6 text-slate-300 group-hover:text-indigo-400 transition-colors" />
                <p className="text-xs text-slate-400 group-hover:text-indigo-500 transition-colors font-medium text-center">
                  Upload PDF or TXT files
                </p>
              </button>
            ) : (
              <div className="space-y-1.5">
                {/* Ingested files */}
                <AnimatePresence initial={false}>
                  {fileNames.map((name, i) => (
                    <motion.div
                      key={name + i}
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      className="flex items-center gap-2.5 p-2.5 bg-slate-50 rounded-lg border border-slate-100 hover:border-indigo-200 hover:bg-indigo-50/30 transition-all"
                    >
                      <div className="p-1 bg-indigo-100 rounded shrink-0">
                        <FileText className="w-3 h-3 text-indigo-600" />
                      </div>
                      <span className="text-xs font-medium text-slate-600 truncate flex-1">{name}</span>
                      <CheckCircle className="w-3 h-3 text-emerald-500 shrink-0" />
                    </motion.div>
                  ))}
                </AnimatePresence>

                {/* Pending / uploading files */}
                <AnimatePresence initial={false}>
                  {pendingFileNames.map((name, i) => (
                    <motion.div
                      key={"pending-" + name + i}
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      transition={{ duration: 0.2 }}
                      className="flex items-center gap-2.5 p-2.5 bg-indigo-50 rounded-lg border border-indigo-200"
                    >
                      <div className="p-1 bg-indigo-200 rounded shrink-0">
                        <FileText className="w-3 h-3 text-indigo-600" />
                      </div>
                      <span className="text-xs font-medium text-indigo-700 truncate flex-1">{name}</span>
                      <Loader2 className="w-3 h-3 text-indigo-500 animate-spin shrink-0" />
                    </motion.div>
                  ))}
                </AnimatePresence>

                {/* Processing banner */}
                {isUploading && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="flex items-center gap-2 px-2.5 py-2 bg-amber-50 border border-amber-200 rounded-lg"
                  >
                    <Loader2 className="w-3 h-3 text-amber-500 animate-spin shrink-0" />
                    <span className="text-[10px] font-semibold text-amber-700">Embedding & indexing…</span>
                  </motion.div>
                )}

                {/* Add more button */}
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="w-full flex items-center justify-center gap-2 py-2 mt-1 border border-dashed border-slate-200 rounded-lg text-xs font-medium text-slate-400 hover:text-indigo-500 hover:border-indigo-300 hover:bg-indigo-50/40 disabled:opacity-50 transition-all"
                >
                  <Upload className="w-3 h-3" />
                  Add more documents
                </button>
              </div>
            )}
          </div>

          {/* Topics */}
          <div>
            <h2 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3">
              Topics
            </h2>
            <div className="space-y-1.5">
              {[
                { label: "Cloud Computing", icon: <Cloud className="w-3 h-3" />, color: "text-blue-600 bg-blue-50 border-blue-100" },
                { label: "Deep Learning", icon: <Cpu className="w-3 h-3" />, color: "text-purple-600 bg-purple-50 border-purple-100" },
                { label: "Info Retrieval", icon: <Search className="w-3 h-3" />, color: "text-emerald-600 bg-emerald-50 border-emerald-100" },
              ].map(({ label, icon, color }) => (
                <div
                  key={label}
                  className={cn(
                    "flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs font-semibold",
                    color
                  )}
                >
                  {icon}
                  {label}
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* Chat Area */}
        <section className="flex-1 flex flex-col min-w-0 bg-slate-50">
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-4 py-6 md:px-8 space-y-5"
          >
            {/* Empty State */}
            {messages.length === 0 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col items-center justify-center h-full text-center max-w-lg mx-auto space-y-5 py-12"
              >
                <div className="relative">
                  <div className="w-16 h-16 bg-gradient-to-br from-indigo-400 to-indigo-700 rounded-2xl flex items-center justify-center shadow-lg shadow-indigo-200">
                    <Sparkles className="w-8 h-8 text-white" />
                  </div>
                  <div className="absolute -top-1 -right-1 w-4 h-4 bg-emerald-400 rounded-full border-2 border-white" />
                </div>
                <div>
                  <h3 className="text-2xl font-bold text-slate-800 mb-2">PBL Learning Assistant</h3>
                  <p className="text-slate-500 text-sm leading-relaxed">
                    Upload your lecture notes or textbooks, then ask questions about Cloud Computing,
                    Deep Learning, or Information Retrieval.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      onClick={() => setInput(q)}
                      className="p-3 text-sm font-medium text-indigo-700 bg-white border border-indigo-100 rounded-xl hover:bg-indigo-50 hover:border-indigo-300 transition-all text-left shadow-sm"
                    >
                      <span className="text-indigo-300 mr-1.5">→</span>
                      {q}
                    </button>
                  ))}
                </div>
              </motion.div>
            )}

            {/* Messages */}
            <AnimatePresence initial={false}>
              {messages.map((msg) => {
                const domainCfg = msg.domain ? DOMAIN_CONFIG[msg.domain] : null;
                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18 }}
                    className={cn(
                      "flex flex-col max-w-[88%] md:max-w-[78%]",
                      msg.role === "user" ? "ml-auto items-end" : "mr-auto items-start"
                    )}
                  >
                    <div
                      className={cn(
                        "px-4 py-3 rounded-2xl shadow-sm",
                        msg.role === "user"
                          ? "bg-indigo-600 text-white rounded-tr-sm"
                          : "bg-white text-slate-800 border border-slate-200/80 rounded-tl-sm"
                      )}
                    >
                      {msg.role === "assistant" && domainCfg && (
                        <div
                          className={cn(
                            "inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider mb-2",
                            domainCfg.color
                          )}
                        >
                          {domainCfg.icon}
                          {msg.domain}
                        </div>
                      )}
                      <div
                        className={cn(
                          "prose prose-sm max-w-none leading-relaxed",
                          msg.role === "user"
                            ? "prose-invert"
                            : "prose-slate prose-headings:text-indigo-700 prose-a:text-indigo-500 prose-code:bg-slate-100 prose-code:text-indigo-700 prose-code:px-1 prose-code:rounded prose-code:text-xs"
                        )}
                      >
                        <ReactMarkdown>{msg.content}</ReactMarkdown>
                      </div>
                    </div>

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-1.5 px-1">
                        {msg.sources.map((s, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold bg-indigo-50 text-indigo-600 border border-indigo-100 px-2 py-0.5 rounded-full"
                          >
                            <FileText className="w-2.5 h-2.5" />
                            {s}
                          </span>
                        ))}
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {/* Typing Indicator */}
            {isLoading && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center gap-3 mr-auto"
              >
                <div className="flex items-center gap-2 px-4 py-3 bg-white border border-slate-200/80 rounded-2xl rounded-tl-sm shadow-sm">
                  <div className="flex space-x-1">
                    {[0, 150, 300].map((delay) => (
                      <div
                        key={delay}
                        className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce"
                        style={{ animationDelay: `${delay}ms` }}
                      />
                    ))}
                  </div>
                  <span className="text-xs text-slate-400 font-medium ml-0.5">Thinking…</span>
                </div>
              </motion.div>
            )}
          </div>

          {/* Input Area */}
          <div className="p-4 md:p-5 bg-white border-t border-slate-200">
            <div className="max-w-4xl mx-auto">
              <div className="relative flex items-end gap-2 bg-slate-50 border border-slate-200 rounded-2xl focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-100 transition-all shadow-sm">
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder="Ask about Cloud Computing, Deep Learning, or Information Retrieval…"
                  className="flex-1 min-h-[48px] max-h-[160px] px-4 py-3 bg-transparent focus:outline-none resize-none text-sm text-slate-800 placeholder:text-slate-400"
                  rows={1}
                />
                <button
                  onClick={handleSend}
                  disabled={!input.trim() || isLoading}
                  className="shrink-0 m-2 p-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 transition-all shadow-sm active:scale-90"
                  title="Send (Enter)"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[10px] text-center text-slate-400 mt-2 font-medium tracking-wider">
                Powered by Gemini 2.5 Flash & RAG · Enter to send · Shift+Enter for new line
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
