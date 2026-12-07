import { Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useAppStore } from "../store/useAppStore";

export function PasswordGate() {
  const login = useAppStore((s) => s.login);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true); setError("");
    const ok = await login(password);
    setSubmitting(false);
    if (!ok) setError("アクセスパスワードが正しくありません。再度お試しください");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--tv-bg)]">
      <form onSubmit={handleSubmit} className="w-full max-w-sm p-6 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl space-y-4">
        <div className="flex items-center gap-2 text-base font-semibold text-[var(--tv-text)]">
          <Lock className="w-5 h-5 text-[var(--tv-accent)]" /><span>OpenTradeView アクセス認証</span>
        </div>
        <p className="text-xs text-[var(--tv-text-muted)]">このインスタンスはアクセスパスワード保護が有効になっています。管理者が設定したパスワードを入力してロックを解除してください。</p>
        <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} placeholder="アクセスパスワードを入力" className="w-full px-3 py-2 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-sm text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]" />
        {error && <div className="text-xs text-[#ef5350]">{error}</div>}
        <button type="submit" disabled={submitting} className="w-full py-2 rounded bg-[var(--tv-accent)] text-white text-sm font-medium hover:opacity-90 cursor-pointer disabled:opacity-50">{submitting ? "認証中..." : "ロック解除してチャート端末を開く"}</button>
      </form>
    </div>
  );
}
