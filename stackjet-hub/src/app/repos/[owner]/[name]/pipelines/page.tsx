import React from 'react';

async function fetchPipelines(owner: string, name: string) {
  try {
    const r = await fetch(`${process.env.NEXT_PUBLIC_STACKJET_HUB_URL || ''}/api/repos/${owner}/${name}/pipelines`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    return j.pipelines || [];
  } catch {
    return [];
  }
}

export default async function PipelinesPage({ params }: { params: { owner: string; name: string } }) {
  const list = await fetchPipelines(params.owner, params.name);
  return (
    <div>
      <h1 className="text-xl font-semibold">Pipelines</h1>
      <div className="text-sm text-gray-500 mb-4">Repository: {params.owner}/{params.name}</div>
      <div className="space-y-4">
        {(!list || list.length===0) && (
          <div className="text-gray-500">No pipelines defined yet.</div>
        )}
        {list && list.map((p:any) => (
          <div key={p.id} className="border rounded p-3 bg-white/50">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium">{p.name}</div>
                <div className="text-xs text-gray-500">Triggers: {p.triggers.join(', ')}</div>
              </div>
              <a className="text-sm text-blue-600 hover:underline" href={`./pipelines/${p.id}`}>Runs →</a>
            </div>
            {Array.isArray(p.config?.steps) && p.config.steps.length>0 && (
              <ol className="mt-2 text-xs list-decimal list-inside space-y-0.5">
                {p.config.steps.map((s:any,i:number)=> <li key={i}><code>{s.name || `step-${i+1}`}</code> – <span className="text-gray-600">{s.run || s.command}</span></li>)}
              </ol>
            )}
          </div>
        ))}
      </div>
      <div className="mt-8 text-xs text-gray-400">Pipelines are experimental. Steps execute directly on the Hub host.</div>
    </div>
  );
}
