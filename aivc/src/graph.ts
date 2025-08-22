// Preliminary code graph scaffolding.
// Future: richer multi-language parsing, reference edges, symbol->file lineage, dependency inference.
import { buildIndex } from './indexer';

export interface GraphNode { id: string; kind: 'file' | 'symbol'; file?: string; name?: string; language?: string; size?: number; }
export interface GraphEdge { from: string; to: string; kind: 'contains' | 'imports' | 'references'; }
export interface CodeGraph { version: 1; builtAt: number; nodes: GraphNode[]; edges: GraphEdge[]; }

export async function buildCodeGraph(root: string): Promise<CodeGraph> {
  const idx = await buildIndex(root, {});
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  for (const f of idx.files) {
    const fileId = 'file:' + f.path;
    nodes.push({ id: fileId, kind: 'file', file: f.path, language: f.language, size: f.size });
    for (const s of f.symbols) {
      const symId = `sym:${f.path}:${s.name}:${s.line}`;
      nodes.push({ id: symId, kind: 'symbol', file: f.path, name: s.name });
      edges.push({ from: fileId, to: symId, kind: 'contains' });
    }
    // Naive import extraction (JS/TS only) for now
    if (f.language === 'typescript' || f.language === 'javascript') {
      // very loose pattern, to be replaced with proper AST-based resolution
      // matches import ... from 'path' or require('path')
      try {
        const fs = await import('node:fs/promises');
        const source = await fs.readFile(root + '/' + f.path, 'utf8');
        const re = /import\s+[^'"`]+['"`]([^'"`]+)['"`]|require\(['"`]([^'"`]+)['"`]\)/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(source))) {
          const target = m[1] || m[2];
            if (!target) continue;
          edges.push({ from: fileId, to: 'dep:' + target, kind: 'imports' });
        }
      } catch {}
    }
  }
  return { version: 1, builtAt: idx.builtAt, nodes, edges };
}
