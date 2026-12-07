import type { Bar } from "../types/market";
import { executePineCore, type PineExecutionResult, type RunPineOptions } from "./pineCore";

export {
  aggregateBarsByMinutes,
  extractPineInputs,
  formatPineError,
  mapOpenViewIntervalToPine,
  mapPineTimeframeToOpenView,
  preprocessPineCode,
  type PineErrorDetail,
  type PineExecutionResult,
  type RunPineOptions,
} from "./pineCore";

let workerInst: Worker | null = null;
let nextRunId = 1;
const pendingRuns = new Map<
  number,
  { resolve: (r: PineExecutionResult) => void; reject: (e: Error) => void; fetchBars?: (s: string, iv: string) => Promise<Bar[]> }
>();

function getPineWorker(): Worker | null {
  if (typeof Worker === "undefined") return null;
  if (workerInst) return workerInst;
  try {
    const w = new Worker(new URL("./pineWorker.ts", import.meta.url), { type: "module" });
    w.onmessage = async (ev: MessageEvent) => {
      const msg = ev.data;
      if (msg.type === "fetchBars") {
        const jobId = Number(String(msg.reqId).split(":")[0]);
        const job = pendingRuns.get(jobId);
        try {
          const bars = job?.fetchBars ? await job.fetchBars(msg.symbol, msg.interval) : [];
          w.postMessage({ type: "fetchBarsResult", reqId: msg.reqId, bars });
        } catch (err) {
          w.postMessage({ type: "fetchBarsResult", reqId: msg.reqId, error: err instanceof Error ? err.message : String(err) });
        }
        return;
      }
      const job = pendingRuns.get(msg.id);
      if (!job) return;
      pendingRuns.delete(msg.id);
      if (msg.type === "done") job.resolve(msg.result);
      else job.reject(new Error(msg.error || "Pine Worker の実行に失敗しました"));
    };
    w.onerror = () => {
      for (const [, j] of pendingRuns) j.reject(new Error("Pine Worker が異常終了しました"));
      pendingRuns.clear();
      workerInst = null;
    };
    workerInst = w;
    return w;
  } catch {
    return null;
  }
}

/**
 * ブラウザ環境では Web Worker 上で PineTS を非同期実行し（メインスレッドのUIブロックなし）、Node/Vitest など Worker 非対応環境ではメインスレッドにフォールバックします。
 */
export async function runPineScript(
  code: string,
  bars: Bar[],
  symbol = "AAPL",
  interval = "1d",
  options?: RunPineOptions
): Promise<PineExecutionResult> {
  const worker = getPineWorker();
  if (!worker) {
    return executePineCore(code, bars, symbol, interval, options);
  }
  const id = nextRunId++;
  return new Promise<PineExecutionResult>((resolve, reject) => {
    pendingRuns.set(id, { resolve, reject, fetchBars: options?.fetchBars });
    worker.postMessage({
      type: "run", id, code, bars, symbol, interval,
      inputs: options?.inputs, hasFetcher: Boolean(options?.fetchBars),
    });
  });
}
