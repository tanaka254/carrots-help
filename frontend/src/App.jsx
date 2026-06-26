import { useState, useRef, useEffect } from "react";
import { Send, LifeBuoy, Phone, RotateCcw, BookOpen, Lock } from "lucide-react";

// ─────────────────────────────────────────────────────────────────────────────
// 通信先は自前の Cloudflare Workers プロキシ。APIキーはフロントには一切持たない。
// ビルド時に VITE_PROXY_URL（例: https://carrots-help-proxy.<account>.workers.dev）を渡す。
// 知識ベース（system プロンプト）と model / max_tokens は Worker 側で固定している。
// ─────────────────────────────────────────────────────────────────────────────
const PROXY_URL = import.meta.env.VITE_PROXY_URL || "";

const C = {
  paper: "#FBF6F0",
  ink: "#1F3A5F",
  orange: "#E8731C",
  orangeDeep: "#C75B12",
  orangeSoft: "#FDEEE1",
  line: "#EFE0CE",
  muted: "#6F6A62",
  userBubble: "#1F3A5F",
};

const QUICK = [
  "新しい利用者を登録したい",
  "給付率（1割・2割）の入れ方は？",
  "サービス計画書の作り方を教えて",
  "レンタル品の注文と発注書の出し方",
  "月初の「前月分コピー」のやり方",
  "請求の「確定」はどうやる？",
  "国保連への伝送のやり方は？",
  "特定福祉用具を販売したときの書類は？",
  "モニタリング（点検表）の作り方",
  "バックアップの取り方を教えて",
];

function inline(text) {
  const parts = text.split(/(【[^】]*】|\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => {
    if (!p) return null;
    if (p.startsWith("【")) return <b key={i} style={{ color: C.ink }}>{p}</b>;
    if (p.startsWith("**")) return <b key={i} style={{ color: C.ink }}>{p.slice(2, -2)}</b>;
    return <span key={i}>{p}</span>;
  });
}

function Rich({ text }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5">
      {lines.map((raw, i) => {
        const line = raw.replace(/\s+$/, "");
        if (line.trim() === "") return <div key={i} className="h-1.5" />;
        const num = line.match(/^\s*(\d+)[.．、)]\s+(.*)$/);
        const bul = line.match(/^\s*[-•・]\s+(.*)$/);
        if (num) {
          return (
            <div key={i} className="flex gap-2">
              <span className="font-bold shrink-0 tabular-nums" style={{ color: C.orange }}>{num[1]}.</span>
              <span className="leading-relaxed">{inline(num[2])}</span>
            </div>
          );
        }
        if (bul) {
          return (
            <div key={i} className="flex gap-2">
              <span className="shrink-0" style={{ color: C.orange }}>•</span>
              <span className="leading-relaxed">{inline(bul[1])}</span>
            </div>
          );
        }
        return <p key={i} className="leading-relaxed">{inline(line)}</p>;
      })}
    </div>
  );
}

function Avatar() {
  return (
    <div className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center shadow-sm"
      style={{ background: C.orangeSoft, border: `1px solid ${C.line}` }}>
      <LifeBuoy size={17} style={{ color: C.orangeDeep }} />
    </div>
  );
}

// 合言葉（パスコード）入力ゲート。正否は Worker 側で判定するため、ここでは保存して進むだけ。
function Gate({ onUnlock, error }) {
  const [v, setV] = useState("");
  const submit = () => {
    const p = v.trim();
    if (!p) return;
    sessionStorage.setItem("carrots_pass", p);
    onUnlock(p);
  };
  return (
    <div className="w-full flex flex-col items-center justify-center px-5"
      style={{ background: C.paper, minHeight: "100vh", fontFamily: '"Hiragino Kaku Gothic ProN","Hiragino Sans","Yu Gothic","Noto Sans JP",system-ui,sans-serif', color: C.ink }}>
      <div className="w-full max-w-sm rounded-3xl p-6" style={{ background: "#FFFFFF", border: `1px solid ${C.line}`, boxShadow: "0 2px 8px rgba(31,58,95,.06)" }}>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0" style={{ background: C.orange }}>
            <LifeBuoy size={22} color="#fff" />
          </div>
          <div>
            <div className="font-semibold tracking-wide" style={{ color: C.orangeDeep, fontSize: 11 }}>ケアサポートえん　事務サポート</div>
            <h1 className="text-lg font-bold leading-tight" style={{ color: C.ink }}>キャロッツ 操作ヘルプ</h1>
          </div>
        </div>
        <p className="text-sm mb-3" style={{ color: C.muted }}>
          社内用の合言葉を入力してください。
        </p>
        <div className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 px-3 py-2.5 rounded-2xl" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
            <Lock size={16} style={{ color: C.muted }} />
            <input
              type="password"
              value={v}
              autoFocus
              onChange={(e) => setV(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
              placeholder="合言葉"
              className="flex-1 bg-transparent text-sm focus:outline-none"
              style={{ color: C.ink }}
            />
          </div>
          <button onClick={submit} disabled={!v.trim()}
            className="shrink-0 px-4 h-11 rounded-2xl text-sm font-semibold text-white transition focus:outline-none focus:ring-2 disabled:opacity-40"
            style={{ background: C.orange }}>
            はじめる
          </button>
        </div>
        {error && (
          <div className="text-sm rounded-xl px-3.5 py-2.5 mt-3" style={{ background: "#FCEDEC", border: "1px solid #F0C9C6", color: "#A23A33" }}>
            {error}
          </div>
        )}
      </div>
      <p className="mt-4 text-xs" style={{ color: C.muted }}>合言葉がわからないときは管理者にお尋ねください。</p>
    </div>
  );
}

export default function App() {
  const [pass, setPass] = useState(() => sessionStorage.getItem("carrots_pass") || "");
  const [gateError, setGateError] = useState("");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  async function ask(text) {
    const q = (text ?? input).trim();
    if (!q || loading) return;
    if (!PROXY_URL) {
      setError("設定エラー：問い合わせ先（VITE_PROXY_URL）が未設定です。管理者にご連絡ください。");
      return;
    }
    setInput("");
    setError("");
    const next = [...messages, { role: "user", content: q }];
    setMessages(next);
    setLoading(true);
    try {
      const res = await fetch(PROXY_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-app-passcode": pass,
        },
        // 送るのは会話履歴のみ。model / max_tokens / system は Worker 側で付与する。
        body: JSON.stringify({
          messages: next.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (res.status === 401) {
        // 合言葉ちがい → ゲートへ戻す
        sessionStorage.removeItem("carrots_pass");
        setMessages((m) => m.slice(0, -1));
        setPass("");
        setGateError("合言葉が違うようです。もう一度お試しください。");
        return;
      }
      if (res.status === 429) {
        setMessages((m) => m.slice(0, -1));
        setError("ただいま混み合っています。少し待ってから、もう一度送信してください。");
        return;
      }
      if (!res.ok) throw new Error("status " + res.status);

      const data = await res.json();
      const reply = (data.content || [])
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      setMessages((m) => [...m, { role: "assistant", content: reply || "うまく回答を取得できませんでした。もう一度お試しください。" }]);
    } catch (e) {
      setError("通信に失敗しました。少し待ってから、もう一度送信してください。");
    } finally {
      setLoading(false);
    }
  }

  if (!pass) {
    return <Gate onUnlock={(p) => { setGateError(""); setPass(p); }} error={gateError} />;
  }

  const started = messages.length > 0;

  return (
    <div className="w-full flex flex-col items-center" style={{ background: C.paper, minHeight: "100vh", fontFamily: '"Hiragino Kaku Gothic ProN","Hiragino Sans","Yu Gothic","Noto Sans JP",system-ui,sans-serif', color: C.ink }}>
      <style>{`
        @media (prefers-reduced-motion: reduce){ *{ animation:none!important; transition:none!important; } }
        .ch-scroll::-webkit-scrollbar{ height:6px; }
        .ch-scroll::-webkit-scrollbar-thumb{ background:${C.line}; border-radius:99px; }
        @keyframes dot{ 0%,80%,100%{ transform:translateY(0); opacity:.4 } 40%{ transform:translateY(-4px); opacity:1 } }
      `}</style>

      <div className="w-full max-w-2xl flex flex-col" style={{ height: "100vh" }}>
        {/* Header */}
        <header className="px-5 pt-5 pb-4" style={{ background: "#FFFFFF", borderBottom: `1px solid ${C.line}` }}>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0" style={{ background: C.orange }}>
              <LifeBuoy size={22} color="#fff" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold tracking-wide" style={{ color: C.orangeDeep, fontSize: 11 }}>ケアサポートえん　事務サポート</div>
              <h1 className="text-lg font-bold leading-tight" style={{ color: C.ink }}>キャロッツ 操作ヘルプ</h1>
            </div>
            {started && (
              <button onClick={() => { setMessages([]); setError(""); }} aria-label="最初に戻る"
                className="ml-auto shrink-0 flex items-center gap-1 text-xs px-3 py-1.5 rounded-full focus:outline-none focus:ring-2"
                style={{ color: C.muted, background: C.paper, border: `1px solid ${C.line}` }}>
                <RotateCcw size={13} /> 最初に戻る
              </button>
            )}
          </div>
          {!started && (
            <p className="mt-2 text-sm" style={{ color: C.muted }}>
              わからない操作を、日本語でそのまま聞いてください。画面やボタンの場所つきで答えます。
            </p>
          )}
        </header>

        {/* Messages */}
        <main className="flex-1 overflow-y-auto px-4 py-4">
          {!started && (
            <div>
              <div className="rounded-2xl p-4 mb-4 flex gap-3" style={{ background: "#FFFFFF", border: `1px solid ${C.line}` }}>
                <Avatar />
                <p className="text-sm leading-relaxed pt-1" style={{ color: C.ink }}>
                  こんにちは！キャロッツの操作で困ったら、なんでも聞いてくださいね。下のボタンからもどうぞ。
                </p>
              </div>
              <p className="text-xs font-semibold mb-2 px-1" style={{ color: C.muted }}>よく聞かれること</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {QUICK.map((q, i) => (
                  <button key={i} onClick={() => ask(q)}
                    className="text-left text-sm px-3.5 py-3 rounded-xl transition focus:outline-none focus:ring-2 hover:-translate-y-0.5"
                    style={{ background: "#FFFFFF", border: `1px solid ${C.line}`, color: C.ink, boxShadow: "0 1px 2px rgba(31,58,95,.04)" }}>
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) =>
            m.role === "user" ? (
              <div key={i} className="flex justify-end mb-3">
                <div className="px-4 py-2.5 rounded-2xl rounded-br-md text-sm leading-relaxed shadow-sm"
                  style={{ maxWidth: "82%", background: C.userBubble, color: "#fff" }}>
                  {m.content}
                </div>
              </div>
            ) : (
              <div key={i} className="flex gap-2.5 mb-4">
                <Avatar />
                <div className="px-4 py-3 rounded-2xl rounded-tl-md text-sm shadow-sm"
                  style={{ maxWidth: "86%", background: "#FFFFFF", border: `1px solid ${C.line}`, color: C.ink }}>
                  <Rich text={m.content} />
                </div>
              </div>
            )
          )}

          {loading && (
            <div className="flex gap-2.5 mb-4">
              <Avatar />
              <div className="px-4 py-3.5 rounded-2xl rounded-tl-md flex items-center gap-1.5" style={{ background: "#FFFFFF", border: `1px solid ${C.line}` }}>
                {[0, 1, 2].map((d) => (
                  <span key={d} className="w-2 h-2 rounded-full" style={{ background: C.orange, animation: "dot 1.2s infinite", animationDelay: `${d * 0.16}s` }} />
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="text-sm rounded-xl px-3.5 py-2.5 mb-3" style={{ background: "#FCEDEC", border: "1px solid #F0C9C6", color: "#A23A33" }}>
              {error}
            </div>
          )}
          <div ref={endRef} />
        </main>

        {/* Quick strip when chatting */}
        {started && (
          <div className="ch-scroll flex gap-2 overflow-x-auto px-4 py-2.5" style={{ background: C.paper, borderTop: `1px solid ${C.line}` }}>
            {QUICK.map((q, i) => (
              <button key={i} onClick={() => ask(q)}
                className="whitespace-nowrap text-xs px-3 py-1.5 rounded-full transition focus:outline-none focus:ring-2"
                style={{ background: "#FFFFFF", border: `1px solid ${C.line}`, color: C.orangeDeep }}>
                {q}
              </button>
            ))}
          </div>
        )}

        {/* Input */}
        <div className="px-4 pt-2 pb-3" style={{ background: "#FFFFFF", borderTop: `1px solid ${C.line}` }}>
          <div className="flex items-end gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); ask(); } }}
              placeholder="操作の質問を入力（例：休止期間の入れ方は？）"
              className="flex-1 px-4 py-3 rounded-2xl text-sm focus:outline-none focus:ring-2"
              style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.ink }}
            />
            <button onClick={() => ask()} disabled={loading || !input.trim()} aria-label="送信"
              className="shrink-0 w-12 h-12 rounded-2xl flex items-center justify-center transition focus:outline-none focus:ring-2 disabled:opacity-40"
              style={{ background: C.orange }}>
              <Send size={20} color="#fff" />
            </button>
          </div>
          <div className="flex items-center gap-1.5 mt-2 px-1" style={{ color: C.muted, fontSize: 11 }}>
            <BookOpen size={12} />
            <span>手順書をもとにAIが回答します。最終確認は公式マニュアルで。</span>
          </div>
        </div>

        {/* Footer support */}
        <footer className="flex items-center justify-center gap-2 px-4 py-2.5 text-xs" style={{ background: C.ink, color: "#fff" }}>
          <Phone size={13} />
          <span>解決しないときは キャロッツサポート <b>03-5860-6874</b>（平日 10:00〜18:00）</span>
        </footer>
      </div>
    </div>
  );
}
