export interface PipelineLogEntry {
  id: number;
  time: string;
  scope: 'INGEST' | 'CV' | 'KIE' | 'ROTO' | 'EXPORT';
  level: 'info' | 'ok' | 'warn' | 'error';
  message: string;
}

const MAX_LOGS = 80;
const logBuffer: PipelineLogEntry[] = [];
let seq = 1;

export function logPipeline(
  scope: PipelineLogEntry['scope'],
  level: PipelineLogEntry['level'],
  message: string
): void {
  const time = new Date().toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const entry: PipelineLogEntry = {
    id: seq++,
    time,
    scope,
    level,
    message,
  };
  logBuffer.push(entry);
  if (logBuffer.length > MAX_LOGS) {
    logBuffer.splice(0, logBuffer.length - MAX_LOGS);
  }
  const tag = level === 'error' ? '✖' : level === 'ok' ? '✓' : level === 'warn' ? '!' : '•';
  // eslint-disable-next-line no-console
  console.log(`[CraftOS ${time}] ${tag} [${scope}] ${message}`);
}

export function getPipelineLogs(): PipelineLogEntry[] {
  return [...logBuffer].reverse();
}
