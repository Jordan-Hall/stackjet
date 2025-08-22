import { execFile } from 'node:child_process';
import { join } from 'node:path';
const script = join(process.cwd(), 'aivc','src','stackjet','cli.ts');
console.log('exec', process.execPath, script);
execFile(process.execPath, [script,'init'], (err, stdout, stderr)=>{
  console.log('err', err); console.log('stdout', stdout); console.log('stderr', stderr); process.exit(err?1:0);
});
