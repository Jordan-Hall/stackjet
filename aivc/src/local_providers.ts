export interface DetectedProvider { id: string; tools?: { name: string }[] }

export async function detectLocalProviders(): Promise<DetectedProvider[]> {
  if (process.env.BUN_TEST_ENV || process.env.CI) {
    return [{ id: 'builtin', tools: [{ name: 'echo' }] }];
  }
  const out: DetectedProvider[] = [];
  try {
    const ctrl = new AbortController();
    const t = setTimeout(()=>ctrl.abort(), 300);
    const r = await fetch("http://127.0.0.1:11434/api/tags", { signal: ctrl.signal });
    clearTimeout(t);
    if (r.ok) out.push({ id: 'ollama', tools: [{ name: 'echo' }] });
  } catch {}
  try {
    const ctrl = new AbortController();
    const t = setTimeout(()=>ctrl.abort(), 300);
    const r = await fetch("http://127.0.0.1:1234/", { method: 'HEAD', signal: ctrl.signal });
    clearTimeout(t);
    if (r.ok) out.push({ id: 'lmstudio', tools: [{ name: 'echo' }] });
  } catch {}
  if (process.env.CLAUDE_API_KEY) out.push({ id: 'claude-code', tools: [{ name: 'echo' }] });
  if (!out.some(p=>p.id==='builtin')) out.push({ id: 'builtin', tools: [{ name: 'echo' }] });
  return out;
}
