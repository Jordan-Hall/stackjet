"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../../../../../components/ui/tabs";
import { api } from "@/lib/api";
import { CopyButton } from "@/components/ui/copy-button";

export default function RepoDetailPage() {
  const params = useParams();
  const owner = params?.owner as string;
  const name = params?.name as string;
  const [repo, setRepo] = useState<any>(null);
  const [role, setRole] = useState<string>("");
  const [collabs, setCollabs] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);
  const [refs, setRefs] = useState<any[] | null>(null);
  const [branch, setBranch] = useState<string>("master");
  const [actionMsg, setActionMsg] = useState<string>("");
  const [curPath, setCurPath] = useState<string>("/");
  const [entries, setEntries] = useState<Array<{ name: string; type: 'blob'|'tree'; path: string }>>([]);
  const [filePath, setFilePath] = useState<string>("");
  const [fileContent, setFileContent] = useState<string>("");
  const [saving, setSaving] = useState<boolean>(false);
  const [renameFrom, setRenameFrom] = useState<string>("");
  const [renameTo, setRenameTo] = useState<string>("");
  const [uploadPath, setUploadPath] = useState<string>("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [branches, setBranches] = useState<string[]>([]);
  const [branchFilter, setBranchFilter] = useState<string>("master");
  const [newBranch, setNewBranch] = useState<string>("");
  const [deleteBranch, setDeleteBranch] = useState<string>("");
  const [switching, setSwitching] = useState<boolean>(false);
  const [creatingBranch, setCreatingBranch] = useState<boolean>(false);
  const [deletingBranch, setDeletingBranch] = useState<boolean>(false);

  const load = async () => {
    try {
      const d = await api<{ repo: any; role: string }>(`/api/repos/${owner}/${name}`);
      setRepo(d.repo); setRole(d.role);
      const cs = await api<{ collaborators: any[] }>(`/api/repos/${owner}/${name}/collaborators`);
      setCollabs(cs.collaborators);
      const rs = await api<{ rules: any[] }>(`/api/repos/${owner}/${name}/branches/rules`);
      setRules(rs.rules);
      try {
        const r = await api<any>(`/api/stackjet/refs?owner=${owner}&name=${name}`);
        if (r?.ok !== false) setRefs(r?.refs || r);
      } catch {
        setRefs(null);
      }
    } catch (e:any) {
      setActionMsg(e.message || 'Failed to load repository');
    }
  };
  useEffect(() => { load(); }, [owner, name]);
  useEffect(() => { loadFiles(curPath); }, [owner, name, curPath]);
  useEffect(() => { (async () => { try { const d = await api<{ ok: boolean; branches: string[] }>(`/api/repos/${owner}/${name}/branches`); setBranches(d.branches || []); if (!branches.length && d.branches?.length) setBranchFilter(d.branches[0]!); } catch {} })(); }, [owner, name]);
  const refreshBranches = async () => {
    try { const d = await api<{ ok: boolean; branches: string[] }>(`/api/repos/${owner}/${name}/branches`); setBranches(d.branches || []); } catch {}
  };
  const doSwitchBranch = async () => {
    if (!branchFilter) return;
    setSwitching(true); setActionMsg("");
    try {
      await api(`/api/repos/${owner}/${name}/branches`, { method: 'PATCH', body: JSON.stringify({ name: branchFilter }) });
      setActionMsg(`Switched to ${branchFilter}`);
      await refreshBranches();
      await loadFiles(curPath);
    } catch (e:any) { setActionMsg(e.message); }
    finally { setSwitching(false); }
  };
  const doCreateBranch = async () => {
    if (!newBranch) return;
    setCreatingBranch(true); setActionMsg("");
    try {
      await api(`/api/repos/${owner}/${name}/branches`, { method: 'POST', body: JSON.stringify({ name: newBranch }) });
      setActionMsg(`Created branch ${newBranch}`);
      setNewBranch("");
      await refreshBranches();
    } catch (e:any) { setActionMsg(e.message); }
    finally { setCreatingBranch(false); }
  };
  const doDeleteBranch = async () => {
    if (!deleteBranch) return;
    setDeletingBranch(true); setActionMsg("");
    try {
      await api(`/api/repos/${owner}/${name}/branches`, { method: 'DELETE', body: JSON.stringify({ name: deleteBranch }) });
      setActionMsg(`Deleted branch ${deleteBranch}`);
      setDeleteBranch("");
      await refreshBranches();
    } catch (e:any) { setActionMsg(e.message); }
    finally { setDeletingBranch(false); }
  };

  const loadFiles = async (p: string) => {
    try {
      const res = await api<{ ok: boolean; entries: any[] }>(`/api/repos/${owner}/${name}/files?path=${encodeURIComponent(p)}`);
      setEntries(res.entries || []);
    } catch {
      setEntries([]);
    }
  };

  const openFile = async (p: string) => {
    try {
      const res = await api<{ ok: boolean; content: string }>(`/api/repos/${owner}/${name}/content?path=${encodeURIComponent(p)}`);
      setFilePath(p);
      setFileContent((res as any).content ?? "");
    } catch (e:any) {
      setFilePath(""); setFileContent(""); setActionMsg(e.message);
    }
  };

  const doRename = async () => {
    if (!renameFrom || !renameTo) return;
    try {
      await api(`/api/repos/${owner}/${name}/rename`, { method: 'POST', body: JSON.stringify({ from: renameFrom, to: renameTo }) });
      setActionMsg('Renamed');
      setRenameFrom(''); setRenameTo('');
      await load();
      await loadFiles(curPath);
    } catch (e:any) { setActionMsg(e.message); }
  };

  const doDelete = async (p: string) => {
    if (!p) return;
    try {
      await api(`/api/repos/${owner}/${name}/delete`, { method: 'POST', body: JSON.stringify({ path: p }) });
      setActionMsg('Deleted');
      if (filePath === p) { setFilePath(''); setFileContent(''); }
      await load();
      await loadFiles(curPath);
    } catch (e:any) { setActionMsg(e.message); }
  };

  const doUpload = async () => {
    if (!uploadPath || !uploadFile) return;
    try {
      const fd = new FormData();
      fd.set('path', uploadPath);
      fd.set('file', uploadFile);
      await fetch(`/api/repos/${owner}/${name}/upload`, { method: 'POST', body: fd });
      setActionMsg('Uploaded');
      setUploadPath('');
      setUploadFile(null);
      await load();
      await loadFiles(curPath);
    } catch (e:any) { setActionMsg(e.message); }
  };

  const saveFile = async () => {
    if (!filePath) return;
    setSaving(true);
    try {
      await api(`/api/repos/${owner}/${name}/content`, { method: 'POST', body: JSON.stringify({ path: filePath, content: fileContent, message: `Update ${filePath} via web` }) });
      setActionMsg('Saved');
      await load();
      await loadFiles(curPath);
    } catch (e:any) {
      setActionMsg(e.message);
    } finally { setSaving(false); }
  };

  const setCollaborator = async (username: string, role: string) => {
    await api(`/api/repos/${owner}/${name}/collaborators`, { method: "POST", body: JSON.stringify({ username, role }) });
    await load();
  };
  const addRule = async (pattern: string, allowed_roles: string) => {
    await api(`/api/repos/${owner}/${name}/branches/rules`, { method: "POST", body: JSON.stringify({ pattern, allowed_roles }) });
    await load();
  };
  const deleteRule = async (id: number) => {
    await api(`/api/repos/${owner}/${name}/branches/rules`, { method: "DELETE", body: JSON.stringify({ id }) });
    await load();
  };

  const doPull = async () => {
    setActionMsg("");
    try {
      const r = await api<any>(`/api/stackjet/remote/pull?owner=${owner}&name=${name}`, { method: "POST" });
      setActionMsg(JSON.stringify(r));
      await load();
    } catch (e:any) { setActionMsg(e.message); }
  };
  const doPush = async () => {
    setActionMsg("");
    try {
      const r = await api<any>(`/api/stackjet/remote/push?owner=${owner}&name=${name}&branch=${encodeURIComponent(branch)}`, { method: "POST" });
      setActionMsg(JSON.stringify(r));
      await load();
    } catch (e:any) { setActionMsg(e.message); }
  };
  const doSnapshot = async () => {
    setActionMsg("");
    try {
      const r = await api<any>(`/api/stackjet/snapshot?owner=${owner}&name=${name}`, { method: "POST" });
      setActionMsg(JSON.stringify(r));
      await load();
    } catch (e:any) { setActionMsg(e.message); }
  };

  // Dynamic base URL for CLI instructions
  const baseUrl = (typeof window !== 'undefined' ? window.location.origin : (process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000'));
  const fresh = `STACKJET clone ${baseUrl}/${owner}/${name} --token <PAT> --user <your-user>`;
  const existing = `# link existing directory to remote\nSTACKJET login --url ${baseUrl} --token <PAT> --user <your-user>\nSTACKJET snapshot\nSTACKJET remote push`;
  const workflow = `# after making changes\nSTACKJET snapshot\nSTACKJET remote push\n# update local with remote changes\nSTACKJET remote pull`;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">{owner}/{name}</h1>
          <p className="text-sm text-muted-foreground">Your role: {role}</p>
        </div>
      </div>
      <Tabs defaultValue="files" className="w-full">
        <TabsList className="flex flex-wrap gap-2 items-center">
          <TabsTrigger value="files">Files</TabsTrigger>
          <TabsTrigger value="collaborators">Collaborators</TabsTrigger>
          <TabsTrigger value="refs">Refs/Branches</TabsTrigger>
          <TabsTrigger value="remotes">Remote</TabsTrigger>
          <TabsTrigger value="protection">Branch Protection</TabsTrigger>
          <TabsTrigger value="pulls">Pull Requests</TabsTrigger>
          <TabsTrigger value="cli">CLI</TabsTrigger>
          <div className="flex items-center gap-2 ml-auto pr-1">
            {branches.length > 0 && (
              <select className="border rounded px-2 py-1 text-xs" value={branchFilter} onChange={(e)=> setBranchFilter(e.target.value)}>
                {branches.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            )}
            <CloneButton repoName={name} owner={owner} />
          </div>
        </TabsList>
        <TabsContent value="files" className="space-y-4">
          <FileBrowser
            curPath={curPath}
            setCurPath={setCurPath}
            entries={entries}
            openFile={openFile}
            setRenameFrom={setRenameFrom}
            setRenameTo={setRenameTo}
            doDelete={doDelete}
            renameFrom={renameFrom}
            renameTo={renameTo}
            doRename={doRename}
            uploadPath={uploadPath}
            setUploadPath={setUploadPath}
            uploadFile={uploadFile}
            setUploadFile={setUploadFile}
            doUpload={doUpload}
            filePath={filePath}
            setFilePath={setFilePath}
            fileContent={fileContent}
            setFileContent={setFileContent}
            saveFile={saveFile}
            saving={saving}
          />
        </TabsContent>
        <TabsContent value="collaborators">
          <Card>
            <CardHeader><CardTitle>Collaborators</CardTitle></CardHeader>
            <CardContent>
              <Collaborators collabs={collabs} onSet={setCollaborator} canEdit={role === "owner" || role === "admin"} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="refs">
          <Card>
            <CardHeader><CardTitle>Refs & Branches</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="font-medium text-sm mb-1">Branches</p>
                <div className="flex flex-wrap gap-2 items-center mb-2">
                  <select className="border rounded px-2 py-1 text-xs" value={branchFilter} onChange={(e)=> setBranchFilter(e.target.value)}>
                    {branches.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                  <Button size="sm" variant="secondary" onClick={doSwitchBranch} disabled={!branchFilter || switching}>{switching ? 'Switching...' : 'Switch'}</Button>
                  <Input placeholder="new-branch" value={newBranch} onChange={(e)=>setNewBranch(e.target.value)} className="h-8 w-40 text-xs" />
                  <Button size="sm" onClick={doCreateBranch} disabled={!newBranch || creatingBranch}>{creatingBranch ? 'Creating...' : 'Create'}</Button>
                  <Input placeholder="delete-branch" value={deleteBranch} onChange={(e)=>setDeleteBranch(e.target.value)} className="h-8 w-40 text-xs" />
                  <Button size="sm" variant="secondary" className="text-red-600" onClick={doDeleteBranch} disabled={!deleteBranch || deletingBranch}>{deletingBranch ? 'Deleting...' : 'Delete'}</Button>
                  <Button size="sm" variant="secondary" onClick={refreshBranches}>Refresh</Button>
                </div>
                <ul className="text-xs max-h-40 overflow-auto border rounded divide-y">
                  {branches.map(b => <li key={b} className="px-2 py-1 flex justify-between"><span>{b}</span>{b===branchFilter && <span className="text-muted-foreground">(selected)</span>}</li>)}
                  {branches.length===0 && <li className="px-2 py-2 text-muted-foreground">(none)</li>}
                </ul>
              </div>
              <div>
                <p className="font-medium text-sm mb-1">Raw refs</p>
                {refs ? (
                  Array.isArray(refs) ? (
                    <ul className="text-xs">
                      {refs.map((r:any,i:number)=>(<li key={i} className="border-b py-1">{typeof r === 'string'? r: JSON.stringify(r)}</li>))}
                    </ul>
                  ) : <pre className="text-[10px] bg-muted p-2 rounded overflow-auto">{JSON.stringify(refs,null,2)}</pre>
                ) : <p className="text-xs text-muted-foreground">No refs or not available.</p>}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="remotes">
          <Card>
            <CardHeader><CardTitle>Remote actions</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" onClick={doPull}>Pull</Button>
                <Button variant="secondary" onClick={doSnapshot}>Snapshot</Button>
                <span className="text-sm text-muted-foreground">Push branch:</span>
                <Input value={branch} onChange={(e) => setBranch(e.target.value)} className="w-40" />
                <Button onClick={doPush}>Push</Button>
              </div>
              {actionMsg && <pre className="text-xs bg-muted p-2 rounded whitespace-pre-wrap break-all">{actionMsg}</pre>}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="protection">
          <Card>
            <CardHeader><CardTitle>Branch protection</CardTitle></CardHeader>
            <CardContent>
              <Rules rules={rules} onAdd={addRule} onDelete={deleteRule} canEdit={role === "owner" || role === "admin"} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="pulls">
          <PullRequests owner={owner} name={name} canWrite={role === 'owner' || role === 'admin' || role === 'write'} />
        </TabsContent>
        <TabsContent value="cli">
          <Card>
            <CardHeader><CardTitle>CLI quick start</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-xs font-mono">
              <p className="text-sm text-muted-foreground">Use the StackJet CLI to initialize a working copy or link an existing directory.</p>
              <Snippet title="Fresh checkout (empty dir)" code={fresh} />
              <Snippet title="Push existing project" code={existing} />
              <Snippet title="Subsequent workflow" code={workflow} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Snippet({ title, code }: { title: string; code: string }) {
  return (
    <div>
      <p className="font-medium mb-1 flex items-center justify-between">
        <span>{title}</span>
        <CopyButton value={code} />
      </p>
      <pre className="bg-muted rounded p-2 overflow-auto whitespace-pre-wrap"><code>{code}</code></pre>
    </div>
  );
}

function Collaborators({ collabs, onSet, canEdit }: { collabs: any[]; onSet: (u: string, r: string) => void; canEdit: boolean }) {
  const [username, setUsername] = useState("");
  const [role, setRole] = useState("read");
  return (
    <div className="space-y-3">
      {canEdit && (
        <div className="flex gap-2">
          <Input placeholder="username" value={username} onChange={(e) => setUsername(e.target.value)} />
          <Input placeholder="role (read|write|admin)" value={role} onChange={(e) => setRole(e.target.value)} />
          <Button onClick={() => onSet(username, role)}>Set</Button>
        </div>
      )}
      <ul className="text-sm">
        {collabs.map((c) => (
          <li key={c.user_id} className="flex justify-between border-b py-2">
            <span>{c.username}</span>
            <span className="text-muted-foreground">{c.role}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Rules({ rules, onAdd, onDelete, canEdit }: { rules: any[]; onAdd: (p: string, r: string) => void; onDelete: (id: number) => void; canEdit: boolean }) {
  const [pattern, setPattern] = useState("master");
  const [allowed, setAllowed] = useState("admin,write");
  return (
    <div className="space-y-3">
      {canEdit && (
        <div className="flex gap-2">
          <Input placeholder="pattern (glob)" value={pattern} onChange={(e) => setPattern(e.target.value)} />
          <Input placeholder="allowed roles" value={allowed} onChange={(e) => setAllowed(e.target.value)} />
          <Button onClick={() => onAdd(pattern, allowed)}>Add</Button>
        </div>
      )}
      <ul className="text-sm">
        {rules.map((r) => (
          <li key={r.id} className="flex justify-between border-b py-2">
            <span>{r.pattern}</span>
            <span className="text-muted-foreground">{r.allowed_roles}</span>
            {canEdit && <Button variant="secondary" onClick={() => onDelete(r.id)}>Delete</Button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PullRequests({ owner, name, canWrite }: { owner: string; name: string; canWrite: boolean }) {
  const [pulls, setPulls] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("master");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string>("");
  const [openDiffPrId, setOpenDiffPrId] = useState<number|null>(null);
  const [diffData, setDiffData] = useState<Record<number, any>|null>(null);
  const [statusFilter, setStatusFilter] = useState<'open'|'merged'|'closed'|'all'>('open');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 20;
  const loadPulls = async () => {
    setLoading(true);
    try {
      const d = await api<{ ok: boolean; pulls: any[]; page: number; pages: number; total: number }>(`/api/repos/${owner}/${name}/pulls?status=${statusFilter}&page=${page}&pageSize=${pageSize}`);
      setPulls(d.pulls || []);
      setPages(d.pages || 1);
      setTotal(d.total || 0);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { loadPulls(); }, [owner, name, statusFilter, page]);
  const loadDiff = async (prId: number) => {
    try {
      const d = await api<{ ok: boolean; diff: { changes: any[] } }>(`/api/repos/${owner}/${name}/pulls/${prId}/diff`);
      setDiffData(prev => ({ ...(prev||{}), [prId]: d.diff }));
      setOpenDiffPrId(prId === openDiffPrId ? null : prId);
    } catch (e:any) { setError(e.message); }
  };
  const create = async () => {
    if (!source || !title) return;
    setCreating(true); setError("");
    try {
      await api(`/api/repos/${owner}/${name}/pulls`, { method: 'POST', body: JSON.stringify({ source_branch: source, target_branch: target, title, description }) });
      setSource(""); setTitle(""); setDescription("");
      await loadPulls();
    } catch (e:any) { setError(e.message); }
    finally { setCreating(false); }
  };
  const merge = async (id: number) => {
    try { await api(`/api/repos/${owner}/${name}/pulls/${id}`, { method: 'POST', body: JSON.stringify({ action: 'merge' }) }); await loadPulls(); } catch (e:any) { setError(e.message); }
  };
  const close = async (id: number) => {
    try { await api(`/api/repos/${owner}/${name}/pulls/${id}`, { method: 'POST', body: JSON.stringify({ action: 'close' }) }); await loadPulls(); } catch (e:any) { setError(e.message); }
  };
  return (
    <Card>
      <CardHeader><CardTitle>Pull Requests</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {canWrite && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Create pull request</p>
            <div className="flex flex-wrap gap-2 items-center">
              <Input placeholder="source branch" value={source} onChange={(e)=>setSource(e.target.value)} className="w-40" />
              <span className="text-muted-foreground">→</span>
              <Input placeholder="target" value={target} onChange={(e)=>setTarget(e.target.value)} className="w-32" />
              <Input placeholder="title" value={title} onChange={(e)=>setTitle(e.target.value)} className="w-64" />
            </div>
            <textarea className="w-full h-24 border rounded p-2 text-sm" placeholder="Description (optional)" value={description} onChange={(e)=>setDescription(e.target.value)} />
            <Button onClick={create} disabled={!source || !title || creating}>{creating ? 'Creating...' : 'Create PR'}</Button>
          </div>
        )}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-medium text-sm">Existing pull requests</h3>
            <div className="flex items-center gap-2">
              <select className="border rounded h-7 text-xs px-1" value={statusFilter} onChange={e=> { setPage(1); setStatusFilter(e.target.value as any); }}>
                <option value="open">Open</option>
                <option value="merged">Merged</option>
                <option value="closed">Closed</option>
                <option value="all">All</option>
              </select>
              <Button size="sm" variant="secondary" onClick={loadPulls} disabled={loading}>{loading ? 'Loading...' : 'Refresh'}</Button>
            </div>
          </div>
          <ul className="text-sm divide-y">
            {pulls.map(pr => (
              <li key={pr.id} className="py-2 flex flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">#{pr.id} {pr.title}</span>
                    <span className="text-xs rounded px-2 py-0.5 bg-muted">{pr.status}</span>
                    {pr.mergeable === false && <span className="text-xs text-red-600">conflicts</span>}
                    {pr.mergeable === true && pr.status === 'open' && <span className="text-xs text-green-600">mergeable</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    {pr.status === 'open' && canWrite && <Button size="sm" onClick={()=>merge(pr.id)}>Merge</Button>}
                    {pr.status === 'open' && canWrite && <Button size="sm" variant="secondary" onClick={()=>close(pr.id)}>Close</Button>}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">{pr.source_branch} → {pr.target_branch}</p>
                {pr.conflicts && pr.conflicts.length > 0 && (
                  <details className="text-xs">
                    <summary className="cursor-pointer">Conflicts ({pr.conflicts.length})</summary>
                    <ul className="list-disc ml-4 mt-1 space-y-0.5">
                      {pr.conflicts.slice(0,50).map((c:string)=> <li key={c}>{c}</li>)}
                      {pr.conflicts.length > 50 && <li>...and {pr.conflicts.length - 50} more</li>}
                    </ul>
                  </details>
                )}
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={()=>loadDiff(pr.id)}>{openDiffPrId===pr.id ? 'Hide Diff' : 'View Diff'}</Button>
                </div>
                {openDiffPrId===pr.id && diffData?.[pr.id] && (
                  <div className="border rounded bg-muted/50 p-2 max-h-96 overflow-auto text-[11px] font-mono space-y-2">
                    {diffData[pr.id].changes.length === 0 && <p className="text-muted-foreground">No changes</p>}
                    {diffData[pr.id].changes.map((ch:any)=> (
                      <details key={ch.path} open className="group">
                        <summary className="cursor-pointer flex items-center gap-2">
                          <span className="px-1 rounded bg-background border text-[10px]">{ch.kind}</span>
                          <span>{ch.path}</span>
                        </summary>
                        {ch.hunks && ch.hunks.length > 0 && (
                          <pre className="mt-1 p-2 bg-background border rounded overflow-auto max-h-48 whitespace-pre-wrap">
                            {ch.hunks[0].lines.slice(0,500).join('\n')}
                            {ch.hunks[0].lines.length > 500 && '\n...'}
                          </pre>
                        )}
                      </details>
                    ))}
                  </div>
                )}
                {pr.diff_summary && <pre className="max-h-60 overflow-auto bg-muted p-2 rounded text-[10px] whitespace-pre-wrap">{pr.diff_summary.slice(0,4000)}</pre>}
              </li>
            ))}
            {pulls.length === 0 && <li className="py-4 text-muted-foreground">No pull requests</li>}
          </ul>
          <div className="flex items-center justify-between mt-2 text-xs">
            <span>{total} total • Page {page} / {pages}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={page<=1} onClick={()=> setPage(p=> Math.max(1, p-1))}>Prev</Button>
              <Button size="sm" variant="secondary" disabled={page>=pages} onClick={()=> setPage(p=> Math.min(pages, p+1))}>Next</Button>
            </div>
          </div>
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </CardContent>
    </Card>
  );
}

function CloneButton({ owner, repoName }: { owner: string; repoName: string }) {
  const baseUrl = (typeof window !== 'undefined' ? window.location.origin : (process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000'));
  const code = `STACKJET clone ${baseUrl}/${owner}/${repoName} --token <PAT> --user <your-user>`;
  return <CopyButton value={code} label="Clone" />;
}

function FileBrowser(props: {
  curPath: string; setCurPath: (p: string | ((p:string)=>string)) => void; entries: any[]; openFile: (p:string)=>void;
  setRenameFrom: (v:string)=>void; setRenameTo:(v:string)=>void; doDelete:(p:string)=>void; renameFrom:string; renameTo:string; doRename:()=>void;
  uploadPath:string; setUploadPath:(v:string)=>void; uploadFile: File|null; setUploadFile:(f:File|null)=>void; doUpload:()=>void;
  filePath:string; setFilePath:(v:string)=>void; fileContent:string; setFileContent:(v:string)=>void; saveFile:()=>void; saving:boolean;
}) {
  const {
    curPath, setCurPath, entries, openFile, setRenameFrom, setRenameTo, doDelete, renameFrom, renameTo, doRename,
    uploadPath, setUploadPath, uploadFile, setUploadFile, doUpload, filePath, setFilePath, fileContent, setFileContent, saveFile, saving
  } = props;
  return (
    <div className="grid grid-cols-12 gap-4">
      <div className="col-span-12 md:col-span-4 lg:col-span-3 space-y-4">
        <Card>
          <CardHeader className="py-3"><CardTitle className="text-sm">Files</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => setCurPath(prev => prev === '/' ? '/' : prev.replace(/\/?[^/]+\/?$/, '') || '/')}>Up</Button>
              <Input value={curPath} onChange={(e)=>setCurPath(e.target.value)} className="h-8 text-xs" />
            </div>
            <div className="text-[10px] flex flex-wrap items-center gap-1">
              {['/', ...curPath.split('/').filter(Boolean)].map((seg, idx, arr) => {
                if (idx === 0) return (
                  <button key="root" className="underline" onClick={()=>setCurPath('/')}>/</button>
                );
                const p = '/' + arr.slice(1, idx+1).join('/');
                return (
                  <span key={p}>
                    <span className="px-0.5">/</span>
                    <button className="underline" onClick={()=>setCurPath(p)}>{seg}</button>
                  </span>
                );
              })}
            </div>
            <ul className="text-xs border rounded max-h-72 overflow-auto divide-y">
              {entries.map(e => (
                <li key={e.path} className="flex items-center justify-between gap-2 px-2 py-1 hover:bg-muted/50">
                  <button className="underline text-left truncate flex-1" onClick={() => e.type === 'tree' ? setCurPath(e.path) : openFile(e.path)}>{e.type === 'tree' ? '📁' : '📄'} {e.name}</button>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="secondary" className="h-6 px-2" onClick={()=>{ setRenameFrom(e.path); setRenameTo(e.path); }}>R</Button>
                    <Button size="sm" variant="secondary" className="h-6 px-2 text-red-600" onClick={()=>doDelete(e.path)}>×</Button>
                  </div>
                </li>
              ))}
              {entries.length === 0 && <li className="px-2 py-2 text-muted-foreground">(empty)</li>}
            </ul>
            <div className="space-y-2">
              <div className="flex items-center gap-1">
                <Input placeholder="from" value={renameFrom} onChange={(e)=>setRenameFrom(e.target.value)} className="h-8 text-xs" />
                <span className="text-[10px] text-muted-foreground">→</span>
                <Input placeholder="to" value={renameTo} onChange={(e)=>setRenameTo(e.target.value)} className="h-8 text-xs" />
                <Button size="sm" onClick={doRename} disabled={!renameFrom || !renameTo}>Go</Button>
              </div>
              <div className="flex items-center gap-1 text-[10px]">
                <Input placeholder="/path/file" value={uploadPath} onChange={(e)=>setUploadPath(e.target.value)} className="h-8 text-xs" />
                <input aria-label="file" type="file" className="text-[10px]" onChange={(e)=> setUploadFile(e.target.files?.[0] ?? null)} />
                <Button size="sm" onClick={doUpload} disabled={!uploadPath || !uploadFile}>Up</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      <div className="col-span-12 md:col-span-8 lg:col-span-9">
        <Card>
          <CardHeader className="py-3"><CardTitle className="text-sm">Editor</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-center gap-2">
              <Input placeholder="/path/to/file.txt" value={filePath} onChange={(e)=>setFilePath(e.target.value)} className="h-8 text-xs" />
              <Button size="sm" onClick={()=> openFile(filePath)} variant="secondary">Open</Button>
              <Button size="sm" onClick={saveFile} disabled={!filePath || saving}>{saving ? 'Saving...' : 'Save'}</Button>
            </div>
            <textarea className="w-full h-64 border rounded p-2 font-mono text-xs" value={fileContent} onChange={(e)=>setFileContent(e.target.value)} placeholder="Start typing..." />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
