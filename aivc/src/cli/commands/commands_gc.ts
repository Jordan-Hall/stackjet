import { repoPaths, readRefs, collectIdsForCommit, collectIdsForTree } from '../../store';
import type { CLIContext } from '../cli_util';
import { promises as fsp } from 'node:fs';
import { join } from 'node:path';

export async function handleGC(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'gc') return false;
  const root = ctx.getCwd();
  const paths = repoPaths(root);
  const stats: any = { ok: true, objects: { total: 0, byType: {} as Record<string, number> }, bytes: 0, largest: [] as Array<{ id: string; type: string; size: number }> };
  const allObjects: Array<{ id: string; type: string; size: number; path: string }> = [];
  try {
    const dirs = await fsp.readdir(paths.objects, { withFileTypes: true });
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      const sub = join(paths.objects, d.name);
      const files = await fsp.readdir(sub);
      for (const f of files) {
        if (!f.endsWith('.json')) continue;
        try {
          const raw = await fsp.readFile(join(sub, f), 'utf8');
          const parsed = JSON.parse(raw);
          const { id, type, size } = parsed;
          stats.objects.total++;
          stats.bytes += size || raw.length;
          stats.objects.byType[type] = (stats.objects.byType[type] || 0) + 1;
          const objSize = size || raw.length;
          stats.largest.push({ id, type, size: objSize });
          allObjects.push({ id, type, size: objSize, path: join(sub, f) });
        } catch {}
      }
    }
  stats.largest.sort((a: { id: string; type: string; size: number }, b: { id: string; type: string; size: number })=>b.size - a.size);
    stats.largest = stats.largest.slice(0, 10);
  } catch (e:any) {
    stats.error = e?.message || String(e);
  }
  // Reachability (core types commit/tree/blob) from refs
  try {
    const refs = await readRefs(paths);
    const roots = new Set<string>();
    if (refs.headCommit) roots.add(refs.headCommit);
    if (refs.main) roots.add(refs.main);
    if (refs.branches) for (const v of Object.values(refs.branches)) roots.add(v);
    // legacy head (tree id)
    if (refs.head && !refs.headCommit) roots.add(refs.head);
    const reachable = new Set<string>();
    for (const r of roots) {
      try {
        if (r.startsWith('oj_')) {
          // Determine if commit or tree by scanning allObjects map (fallback to collect functions)
          const meta = allObjects.find(o=>o.id===r);
          if (meta?.type === 'commit') {
            const ids = await collectIdsForCommit(paths, r as any);
            for (const id of ids) reachable.add(id);
          } else if (meta?.type === 'tree') {
            const ids = await collectIdsForTree(paths, r as any);
            for (const id of ids) reachable.add(id);
          }
        }
      } catch { /* ignore */ }
    }
    const coreTypes = new Set(['commit','tree','blob']);
    const coreAll = allObjects.filter(o=>coreTypes.has(o.type));
    const unreachable = coreAll.filter(o=>!reachable.has(o.id));
    const bytesReclaimable = unreachable.reduce((a,b)=>a+b.size,0);
    stats.reachability = { reachable: reachable.size, unreachable: unreachable.length, bytesReclaimable };
    const prune = ctx.args.includes('--prune');
    const dryRun = ctx.args.includes('--dry-run');
    if (prune && !dryRun && unreachable.length) {
      let pruned = 0, prunedBytes = 0;
      for (const u of unreachable) {
        try { await fsp.unlink(u.path); pruned++; prunedBytes += u.size; } catch {}
      }
      stats.reachability.pruned = { count: pruned, bytes: prunedBytes };
    }
  } catch (e:any) {
    stats.reachability = { error: e?.message || String(e) };
  }

  const humanFlag = ctx.args.includes('--human');
  if (humanFlag && !ctx.jsonMode) {
    const fmtBytes = (n: number) => {
      const units = ['B','KB','MB','GB'];
      let v = n; let i = 0; while (v >= 1024 && i < units.length-1) { v /= 1024; i++; }
      return `${v.toFixed(v >= 10 || i===0 ? 0 : 1)} ${units[i]}`;
    };
    const lines: string[] = [];
    lines.push(`Objects: ${stats.objects.total}`);
    lines.push(`Size: ${fmtBytes(stats.bytes)}`);
  const byTypeEntries = Object.entries(stats.objects.byType as Record<string, number>) as [string, number][];
  const types = byTypeEntries.sort((a,b)=>b[1]-a[1]).map(([t,c])=>`${t}:${c}`).join(', ');
    if (types) lines.push(`By Type: ${types}`);
    if (stats.largest.length) {
      lines.push('Largest:');
      for (const l of stats.largest.slice(0,5)) {
        lines.push(`  ${l.type} ${l.id} ${fmtBytes(l.size)}`);
      }
    }
    if (stats.reachability && !stats.reachability.error) {
      lines.push(`Reachable: ${stats.reachability.reachable}`);
      lines.push(`Unreachable: ${stats.reachability.unreachable}`);
      if (stats.reachability.bytesReclaimable) lines.push(`Bytes Reclaimable: ${fmtBytes(stats.reachability.bytesReclaimable)}`);
      if (stats.reachability.pruned) lines.push(`Pruned: ${stats.reachability.pruned.count} (${fmtBytes(stats.reachability.pruned.bytes)})`);
    }
    console.log(lines.join('\n'));
  } else {
    ctx.print(stats);
  }
  return true;
}
