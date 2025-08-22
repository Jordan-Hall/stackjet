export interface CLIContext {
  argv: string[];
  args: string[];
  cmd: string | undefined;
  jsonMode: boolean;
  print: (obj: any) => void;
  getFlag: (name: string) => string | undefined;
  getCwd: () => string;
  setExit: (code: number) => void;
}

export function getProc(): any { return (globalThis as any).process ?? {}; }
export function getArgv(): string[] { const p = getProc(); return Array.isArray(p.argv) ? (p.argv as string[]) : []; }
export function getCwd(): string { try { const p = getProc(); return typeof p.cwd === 'function' ? p.cwd() : '.'; } catch { return '.'; } }
export function setExit(code: number) { try { getProc().exitCode = code; } catch {} }

export function getFlagArg(args: string[], name: string): string | undefined {
  const i = args.findIndex(a => a === `--${name}`);
  if (i >= 0) return args[i+1];
  const pref = `--${name}=`;
  const pair = args.find(a => a.startsWith(pref));
  if (pair) return pair.slice(pref.length);
  return undefined;
}

export function buildContext(): CLIContext {
  const argv = getArgv();
  const cmd = argv[2];
  const args = argv.slice(3);
  const jsonMode = args.includes('--json');
  const getFlag = (n: string) => getFlagArg(args, n);
  const print = (o: any) => { console.log(JSON.stringify(o, null, 2)); };
  return { argv, cmd, args, jsonMode, getFlag, print, getCwd, setExit };
}
