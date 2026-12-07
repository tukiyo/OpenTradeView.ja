/**
 * TradingView 風の円形銘柄アイコン（FX デュアル国旗・貴金属・エネルギー・指数・暗号資産）。
 */

function MiniFlag({ code, className = "" }: { code: string; className?: string }) {
  switch (code) {
    case "JPY":
      return (
        <svg viewBox="0 0 18 18" className={className} aria-hidden="true">
          <circle cx="9" cy="9" r="9" fill="#f1f5f9" />
          <circle cx="9" cy="9" r="4.2" fill="#dc2626" />
        </svg>
      );
    case "USD":
      return (
        <svg viewBox="0 0 18 18" className={className} aria-hidden="true">
          <clipPath id="tv-us-c"><circle cx="9" cy="9" r="9" /></clipPath>
          <g clipPath="url(#tv-us-c)">
            <rect width="18" height="18" fill="#ffffff" />
            <rect y="0" width="18" height="2.4" fill="#d32f2f" />
            <rect y="4.8" width="18" height="2.4" fill="#d32f2f" />
            <rect y="9.6" width="18" height="2.4" fill="#d32f2f" />
            <rect y="14.4" width="18" height="2.4" fill="#d32f2f" />
            <rect width="9" height="9.6" fill="#1e3a8a" />
          </g>
        </svg>
      );
    case "EUR":
      return (
        <svg viewBox="0 0 18 18" className={className} aria-hidden="true">
          <circle cx="9" cy="9" r="9" fill="#1d4ed8" />
          <circle cx="9" cy="9" r="4.8" fill="none" stroke="#facc15" strokeWidth="1.4" strokeDasharray="1.5 2.3" />
        </svg>
      );
    case "GBP":
      return (
        <svg viewBox="0 0 18 18" className={className} aria-hidden="true">
          <clipPath id="tv-gb-c"><circle cx="9" cy="9" r="9" /></clipPath>
          <g clipPath="url(#tv-gb-c)">
            <rect width="18" height="18" fill="#1e3a8a" />
            <path d="M0 0 L18 18 M18 0 L0 18" stroke="#ffffff" strokeWidth="3.2" />
            <path d="M0 0 L18 18 M18 0 L0 18" stroke="#dc2626" strokeWidth="1.4" />
            <path d="M9 0 V18 M0 9 H18" stroke="#ffffff" strokeWidth="4.4" />
            <path d="M9 0 V18 M0 9 H18" stroke="#dc2626" strokeWidth="2.4" />
          </g>
        </svg>
      );
    case "CHF":
      return (
        <svg viewBox="0 0 18 18" className={className} aria-hidden="true">
          <circle cx="9" cy="9" r="9" fill="#dc2626" />
          <rect x="7.4" y="4" width="3.2" height="10" rx="0.5" fill="#ffffff" />
          <rect x="4" y="7.4" width="10" height="3.2" rx="0.5" fill="#ffffff" />
        </svg>
      );
    case "AUD":
      return (
        <svg viewBox="0 0 18 18" className={className} aria-hidden="true">
          <circle cx="9" cy="9" r="9" fill="#1e3a8a" />
          <path d="M2 5 H9 M5.5 2 V8" stroke="#ffffff" strokeWidth="2" />
          <path d="M2 5 H9 M5.5 2 V8" stroke="#dc2626" strokeWidth="1" />
          <circle cx="13" cy="12" r="1.4" fill="#ffffff" />
          <circle cx="13" cy="6.5" r="1" fill="#ffffff" />
          <circle cx="10.5" cy="13.5" r="0.9" fill="#ffffff" />
        </svg>
      );
    case "CAD":
      return (
        <svg viewBox="0 0 18 18" className={className} aria-hidden="true">
          <clipPath id="tv-ca-c"><circle cx="9" cy="9" r="9" /></clipPath>
          <g clipPath="url(#tv-ca-c)">
            <rect width="18" height="18" fill="#ffffff" />
            <rect x="0" width="4.5" height="18" fill="#dc2626" />
            <rect x="13.5" width="4.5" height="18" fill="#dc2626" />
            <path d="M9 5 L10.3 8.2 L12.2 7.8 L11 10.5 L9.7 10.5 L9.7 13 H8.3 V10.5 L7 10.5 L5.8 7.8 L7.7 8.2 Z" fill="#dc2626" />
          </g>
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 18 18" className={className} aria-hidden="true">
          <circle cx="9" cy="9" r="9" fill="#334155" />
          <text x="9" y="12" textAnchor="middle" fill="#e2e8f0" fontSize="7" fontWeight="700">{code.slice(0, 2)}</text>
        </svg>
      );
  }
}

export function SymbolIcon({ symbol }: { symbol: string }) {
  const sym = symbol.trim().toUpperCase();

  // FX ペア（デュアル国旗オーバーラップ：TradingView の USDJPY 風）
  if (sym.endsWith("=X") && sym.length === 8) {
    const base = sym.slice(0, 3);
    const quote = sym.slice(3, 6);
    return (
      <span className="relative inline-flex items-center justify-center w-[18px] h-[18px] shrink-0">
        <MiniFlag code={quote} className="w-[12px] h-[12px] rounded-full absolute top-0 right-0 ring-1 ring-[var(--tv-panel)]" />
        <MiniFlag code={base} className="w-[12px] h-[12px] rounded-full absolute bottom-0 left-0 ring-1 ring-[var(--tv-panel)]" />
      </span>
    );
  }

  // 金（XAUUSD / GC=F）
  if (sym === "GC=F") {
    return (
      <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <circle cx="9" cy="9" r="9" fill="#c9982b" />
        <path d="M5 12.2 L6.2 9.4 H11.8 L13 12.2 Z" fill="#fef3c7" />
        <path d="M6.8 8.6 L7.8 6.2 H10.2 L11.2 8.6 Z" fill="#fde68a" />
      </svg>
    );
  }

  // 銀（XAGUSD / SI=F）
  if (sym === "SI=F") {
    return (
      <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <circle cx="9" cy="9" r="9" fill="#94a3b8" />
        <text x="9" y="12.2" textAnchor="middle" fill="#0f172a" fontSize="8" fontWeight="700">Ag</text>
      </svg>
    );
  }

  // 原油（USOIL / CL=F）
  if (sym === "CL=F") {
    return (
      <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <circle cx="9" cy="9" r="9" fill="#334155" />
        <path d="M9 4 C9 4 5.5 8.5 5.5 11 A3.5 3.5 0 0 0 12.5 11 C12.5 8.5 9 4 9 4 Z" fill="#f8fafc" />
      </svg>
    );
  }

  // 天然ガス（NATGAS / NG=F）
  if (sym === "NG=F") {
    return (
      <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <circle cx="9" cy="9" r="9" fill="#0284c7" />
        <path d="M9.3 3.8 C9.8 6.2 12.2 7.5 12.2 10.4 A3.2 3.2 0 1 1 5.8 10.4 C5.8 8.4 7.1 7.1 7.8 6 C7.8 7.4 8.5 7.7 8.5 7.7 C8.2 6.2 8.7 4.7 9.3 3.8 Z" fill="#e0f2fe" />
      </svg>
    );
  }

  // 日経225（^N225）
  if (sym === "^N225" || sym === "^TOPX" || sym.endsWith(".T")) {
    return <MiniFlag code="JPY" className="w-[18px] h-[18px] shrink-0" />;
  }

  // 米国株価指数（US500 / US100 / US30）
  if (sym === "ES=F" || sym === "^GSPC") {
    return (
      <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <circle cx="9" cy="9" r="9" fill="#b91c1c" />
        <text x="9" y="11.8" textAnchor="middle" fill="#ffffff" fontSize="6.8" fontWeight="700">500</text>
      </svg>
    );
  }
  if (sym === "NQ=F" || sym === "^NDX") {
    return (
      <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <circle cx="9" cy="9" r="9" fill="#1d4ed8" />
        <text x="9" y="11.8" textAnchor="middle" fill="#ffffff" fontSize="6.8" fontWeight="700">100</text>
      </svg>
    );
  }
  if (sym === "YM=F" || sym === "^DJI") {
    return (
      <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <circle cx="9" cy="9" r="9" fill="#1b7f9e" />
        <text x="9" y="12" textAnchor="middle" fill="#ffffff" fontSize="8" fontWeight="700">30</text>
      </svg>
    );
  }

  // 暗号資産
  if (sym.startsWith("BTC-")) {
    return (
      <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <circle cx="9" cy="9" r="9" fill="#f7931a" />
        <text x="9" y="12.6" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="700">₿</text>
      </svg>
    );
  }
  if (sym.startsWith("ETH-")) {
    return (
      <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <circle cx="9" cy="9" r="9" fill="#627eea" />
        <path d="M9 3.6 L12.4 9.2 L9 11.2 L5.6 9.2 Z" fill="#ffffff" />
        <path d="M9 12.1 L12.4 10.1 L9 14.6 L5.6 10.1 Z" fill="#dbeafe" />
      </svg>
    );
  }
  if (sym.startsWith("XRP-")) {
    return (
      <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <circle cx="9" cy="9" r="9" fill="#23292f" stroke="#475569" strokeWidth="0.8" />
        <path d="M5.5 5.6 L9 9 L12.5 5.6 M5.5 12.4 L9 9 L12.5 12.4" fill="none" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (sym.startsWith("BCH-")) {
    return (
      <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <circle cx="9" cy="9" r="9" fill="#0ac18e" />
        <text x="9" y="12.6" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="700">₿</text>
      </svg>
    );
  }
  if (sym.startsWith("LTC-")) {
    return (
      <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <circle cx="9" cy="9" r="9" fill="#345d9d" />
        <text x="9" y="12.5" textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="700">Ł</text>
      </svg>
    );
  }

  // その他（株式・ETF など）
  const palette = ["#2563eb", "#7c3aed", "#059669", "#d97706", "#db2777", "#0891b2"];
  let hash = 0;
  for (let i = 0; i < sym.length; i++) hash = (hash * 31 + sym.charCodeAt(i)) >>> 0;
  const bg = palette[hash % palette.length];
  return (
    <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
      <circle cx="9" cy="9" r="9" fill={bg} />
      <text x="9" y="12" textAnchor="middle" fill="#ffffff" fontSize="7.5" fontWeight="700">{sym.replace(/[^A-Z0-9]/g, "").slice(0, 2)}</text>
    </svg>
  );
}
