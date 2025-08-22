import React from 'react';

async function fetchRuns(owner: string, name: string, id: string) {
  try {
    const r = await fetch(`${process.env.NEXT_PUBLIC_STACKJET_HUB_URL || ''}/api/repos/${owner}/${name}/pipelines/${id}/runs`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    return j.runs || [];
  } catch {
    return [];
  }
}

export default async function PipelineRunsPage({ params }: { params: { owner: string; name: string; id: string } }) {
  const runs = await fetchRuns(params.owner, params.name, params.id);
  return (
    <div>
      <h1 className="text-xl font-semibold">Pipeline #{params.id} Runs</h1>
      <div className="text-sm text-gray-500 mb-4">Repository: {params.owner}/{params.name}</div>
      <a className="text-sm text-blue-600 hover:underline" href={`../`}>← Back to pipelines</a>
      <div className="mt-4 space-y-4">
        {(!runs || runs.length===0) && <div className="text-gray-500">No runs yet.</div>}
        {runs && runs.map((r:any) => (
          <details key={r.id} className="border rounded">
            <summary className="px-3 py-2 cursor-pointer flex items-center justify-between bg-white/60">
              <span>Run #{r.id} – <span className="font-medium">{r.status}</span> <span className="text-gray-500">({r.event})</span></span>
              <span className="text-xs text-gray-500">{r.created_at}</span>
            </summary>
            <div className="p-3 space-y-3 bg-gray-50 border-t">
              {r.steps.map((s:any,i:number)=>(
                <div key={i} className="border rounded bg-white">
                  <div className="px-3 py-2 flex items-center justify-between">
                    <div>
                      <div className="font-medium text-sm">{s.name}</div>
                      <div className="text-xs text-gray-500">{s.command}</div>
                    </div>
                    <div className="text-xs px-2 py-0.5 rounded bg-gray-100">{s.status}</div>
                  </div>
                  {s.output && (
                    <pre className="text-xs overflow-x-auto max-h-64 whitespace-pre-wrap bg-black text-green-200 p-2 rounded-b"><code>{s.output}</code></pre>
                  )}
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>
      <div className="mt-8 text-xs text-gray-400">Outputs truncated to 50KB per step.</div>
    </div>
  );
}
