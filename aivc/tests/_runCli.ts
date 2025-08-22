import { join } from 'node:path';
import { execFile } from 'node:child_process';

export function runCli(args: string[], cwd: string, env: Record<string,string> = {}): Promise<{ stdout: string; stderr: string; code: number } > {
  return new Promise((resolve) => {
    const script = join(process.cwd(), 'aivc', 'src', 'stackjet', 'cli.ts');
    execFile(process.execPath, [script, ...args], { cwd, env: { ...process.env, ...env } }, (err, stdout, stderr) => {
      resolve({ stdout: String(stdout), stderr: String(stderr), code: err ? 1 : 0 });
    });
  });
}
