export interface AiTokenLogEntry {
  timestamp: string;
  rfq_id: string;
  quotation_count: number;
  top_k_sent: number;
  cache_hit: boolean;
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
}

export interface AiTokenUsageSummary {
  total_runs: number;
  cache_hits: number;
  ai_calls: number;
  avg_input_tokens: number;
  avg_output_tokens: number;
  entries: AiTokenLogEntry[];
}

const LOG_STORAGE_KEY = "bidsphere:ai-token-logs";
const memoryLogs: AiTokenLogEntry[] = [];

export function recordAiTokenUsage(entry: Omit<AiTokenLogEntry, "timestamp">): AiTokenLogEntry {
  const full: AiTokenLogEntry = {
    ...entry,
    timestamp: new Date().toISOString(),
  };
  memoryLogs.push(full);
  if (memoryLogs.length > 100) memoryLogs.shift();

  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(memoryLogs));
    } catch {
      /* ignore */
    }
  }

  // eslint-disable-next-line no-console
  if (typeof console !== "undefined") {
    console.info("[AI Token Usage]", {
      rfq_id: full.rfq_id,
      quotations: full.quotation_count,
      top_k_sent: full.top_k_sent,
      cache_hit: full.cache_hit,
      input_tokens: full.input_tokens,
      output_tokens: full.output_tokens,
      cache_read_input_tokens: full.cache_read_input_tokens,
      cache_creation_input_tokens: full.cache_creation_input_tokens,
    });
  }
  return full;
}

export function getAiTokenLogs(): AiTokenLogEntry[] {
  if (memoryLogs.length > 0) return [...memoryLogs];
  if (typeof localStorage !== "undefined") {
    try {
      const raw = localStorage.getItem(LOG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AiTokenLogEntry[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      /* ignore */
    }
  }
  return [];
}

export function getAiTokenUsageSummary(): AiTokenUsageSummary {
  const entries = getAiTokenLogs();
  const total_runs = entries.length;
  const cache_hits = entries.filter((e) => e.cache_hit).length;
  const ai_calls = total_runs - cache_hits;
  const totalIn = entries.reduce((sum, e) => sum + e.input_tokens, 0);
  const totalOut = entries.reduce((sum, e) => sum + e.output_tokens, 0);
  return {
    total_runs,
    cache_hits,
    ai_calls,
    avg_input_tokens: total_runs > 0 ? Math.round(totalIn / total_runs) : 0,
    avg_output_tokens: total_runs > 0 ? Math.round(totalOut / total_runs) : 0,
    entries,
  };
}

export function clearAiTokenLogs(): void {
  memoryLogs.length = 0;
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.removeItem(LOG_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
}
