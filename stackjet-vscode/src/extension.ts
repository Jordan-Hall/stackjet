import * as vscode from 'vscode';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ignore from 'ignore';

const pExecFile = promisify(execFile);

interface StackJetChange {
  path: string;
  kind: 'add' | 'delete' | 'modify';
  category: string;
}

class StackJetSCMProvider implements vscode.Disposable {
  private scm: vscode.SourceControl;
  private groups: { modified: vscode.SourceControlResourceGroup; added: vscode.SourceControlResourceGroup; deleted: vscode.SourceControlResourceGroup; staged: vscode.SourceControlResourceGroup };
  private disposables: vscode.Disposable[] = [];
  private lastStatus: { timestamp: number; data: any } | null = null;

  constructor(private context: vscode.ExtensionContext, private workspaceRoot: string) {
    this.scm = vscode.scm.createSourceControl('stackjet', 'StackJet');
    this.groups = {
      modified: this.scm.createResourceGroup('modified', 'Modified'),
      added: this.scm.createResourceGroup('added', 'Added'),
      deleted: this.scm.createResourceGroup('deleted', 'Deleted'),
      staged: this.scm.createResourceGroup('staged', 'Staged')
    };
    this.disposables.push(this.scm);
  }

  async refresh(cliPath: string) {
    try {
      const status = await runStackJetStatus(cliPath, this.workspaceRoot);
      this.lastStatus = { timestamp: Date.now(), data: status };
  const filtered = filterIgnored(this.workspaceRoot, status.changes || []);
  this.populate(filtered, status.staged || []);
      this.scm.count = status.counts?.total ?? status.changes?.length ?? 0;
      if (status.empty) return; // silent empty repo state
    } catch (e: any) {
      vscode.window.showWarningMessage(`StackJet status failed: ${e?.message || e}`);
    }
  }

  getCachedStatus(maxAgeMs: number): any | null {
    if (!this.lastStatus) return null;
    if (Date.now() - this.lastStatus.timestamp > maxAgeMs) return null;
    return this.lastStatus.data;
  }

  private populate(changes: StackJetChange[], stagedPaths: string[]) {
    this.groups.modified.resourceStates = [];
    this.groups.added.resourceStates = [];
    this.groups.deleted.resourceStates = [];
    this.groups.staged.resourceStates = [];
    const stagedSet = new Set(stagedPaths);
    for (const ch of changes) {
      const uri = vscode.Uri.file(join(this.workspaceRoot, ch.path));
      const state: vscode.SourceControlResourceState = { resourceUri: uri, decorations: { tooltip: `[${ch.category}] ${ch.kind}` } };
      if (stagedSet.has(ch.path)) {
        this.groups.staged.resourceStates = [...this.groups.staged.resourceStates, state];
        continue;
      }
      if (ch.kind === 'add') this.groups.added.resourceStates = [...this.groups.added.resourceStates, state];
      else if (ch.kind === 'delete') this.groups.deleted.resourceStates = [...this.groups.deleted.resourceStates, state];
      else this.groups.modified.resourceStates = [...this.groups.modified.resourceStates, state];
    }
  }

  dispose() { this.disposables.forEach(d => d.dispose()); }
}

async function runStackJetStatus(cliPath: string, cwd: string): Promise<any> {
  try {
    const { stdout } = await pExecFile(cliPath, ['status', '--json'], { cwd });
    return JSON.parse(stdout);
  } catch (e:any) {
    const msg = e?.message || '';
  if (/NOT_A_REPO/i.test(msg) || /not a stackjet repo/i.test(msg)) {
      return { ok: false, empty: true, changes: [], counts: { total:0, adds:0, deletes:0, modifies:0 } };
    }
    throw e;
  }
}

async function runStackJetSave(cliPath: string, cwd: string, message?: string): Promise<any> {
  const args = ['save', '--json'];
  if (message && message.trim().length) {
    args.push('--message', message);
  }
  const { stdout } = await pExecFile(cliPath, args, { cwd });
  return JSON.parse(stdout);
}

async function runStackJetShow(cliPath: string, cwd: string, path: string, mode: 'base'|'current'): Promise<{ content: string }> {
  const { stdout } = await pExecFile(cliPath, ['show', '--path', path, '--mode', mode, '--json'], { cwd });
  const json = JSON.parse(stdout);
  if (!json.ok) throw new Error(json.error || 'show failed');
  return { content: json.content };
}

async function runStackJetRemote(cliPath: string, cwd: string, sub: 'push'|'pull'): Promise<any> {
  const { stdout } = await pExecFile(cliPath, ['remote', sub, '--json'], { cwd });
  return JSON.parse(stdout);
}

async function runStackJetAIReview(cliPath: string, cwd: string): Promise<string> {
  const { stdout } = await pExecFile(cliPath, ['ai', 'review', '--json'], { cwd });
  return stdout;
}

function readIgnorePatterns(root: string): string[] {
  try {
    const raw = readFileSync(join(root, '.stackjetignore'), 'utf8');
    return raw.split(/\r?\n/).map(l=>l.trim()).filter(l=>l && !l.startsWith('#'));
  } catch { return []; }
}

function filterIgnored(root: string, changes: StackJetChange[]): StackJetChange[] {
  const pats = readIgnorePatterns(root);
  if (!pats.length) return changes;
  const ig = ignore().add(pats).add(['.stackjet']);
  return changes.filter(c => !ig.ignores(c.path));
}

function findWorkspaceRoot(): string | undefined {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) return undefined;
  // pick first with .stackjet
  for (const f of folders) {
    if (existsSync(join(f.uri.fsPath, '.stackjet'))) return f.uri.fsPath;
  }
  return folders[0].uri.fsPath;
}

async function tryExec(name: string, args: string[], cwd: string, timeoutMs = 3000): Promise<boolean> {
  try { await pExecFile(name, args, { cwd, timeout: timeoutMs }); return true; } catch { return false; }
}

async function resolveCliBin(root: string, configured: string, auto: boolean, log: (m:string)=>void): Promise<string> {
  // We now ONLY support the 'stackjet' binary name (and uppercase variant). Legacy 'aivc' is removed.
  if (!auto) return configured || 'stackjet';
  const tried: string[] = [];
  const candidates = [configured, 'STACKJET', 'stackjet'];
  for (const c of candidates) {
    if (!c || tried.includes(c)) continue;
    tried.push(c);
    const ok = await tryExec(c, ['--help'], root);
    if (ok) {
      if (c !== configured) log(`[StackJet] Auto-detected CLI: ${c}`);
      return c;
    }
  }
  const msg = '[StackJet] Could not find a working stackjet CLI (tried configured, STACKJET, stackjet). Install it and/or adjust stackjet.cliPath.';
  log(msg);
  vscode.window.showErrorMessage(msg);
  return configured || 'stackjet';
}

// legacy wrapper (keep name to avoid dangling references if any)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const resolveCli: any = resolveCliBin;

function ensureString(val: any, def: string): string { return (typeof val === 'string' && val.length) ? val : def; }

export async function activate(context: vscode.ExtensionContext) {
  const root = findWorkspaceRoot();
  if (!root) return;
  const hasStackJet = existsSync(join(root, '.stackjet'));
  const hasGit = existsSync(join(root, '.git'));
  const rootPath: string = root; // definite assignment for nested closures
  const cfg = () => vscode.workspace.getConfiguration('stackjet');
  const output = vscode.window.createOutputChannel('StackJet');
  output.appendLine('[StackJet] Activating...');
  const initialCli: string = ensureString(cfg().get<string>('cliPath'), 'stackjet');
  const initialAuto: boolean = !!cfg().get<boolean>('autoDetectCli');
  let resolvedCli: string = await resolveCliBin(rootPath, initialCli, initialAuto, m=>output.appendLine(m));
  output.appendLine(`[StackJet] Using CLI: ${resolvedCli}`);
  const provider = new StackJetSCMProvider(context, rootPath);
  context.subscriptions.push(provider);

  // Initialization / Migration helper
  async function runCli(args: string[]): Promise<any> {
    const { stdout } = await pExecFile(resolvedCli, args, { cwd: rootPath });
    try { return JSON.parse(stdout); } catch { return stdout; }
  }

  // Centralized CLI runner
  async function runStackJet(args: string[], opts?: { allowPlain?: boolean }): Promise<any> {
    const useJson = !opts?.allowPlain;
  const full = useJson ? (args[0] === '--json' ? args : ['--json', ...args]) : args;
    const { stdout } = await pExecFile(resolvedCli, full, { cwd: rootPath });
    if (useJson) { try { return JSON.parse(stdout); } catch { throw new Error('Invalid JSON from stackjet'); } }
    return stdout;
  }

  async function initializeStackJet() {
    try {
      const res = await runCli(['init','--json']);
      vscode.window.showInformationMessage('StackJet repository initialized');
      await doRefresh();
    } catch (e:any) { vscode.window.showErrorMessage('Init failed: '+ (e?.message||e)); }
  }

  async function migrateGitHistory() {
    try {
      const res = await runCli(['migrate-git', rootPath, '--json']);
      vscode.window.showInformationMessage('Git history migrated to StackJet');
      await doRefresh();
    } catch (e:any) { vscode.window.showErrorMessage('Migrate failed: '+ (e?.message||e)); }
  }

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.init', initializeStackJet));
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.migrateGit', migrateGitHistory));

  // Status bar entry (dynamic)
  const sb = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 10);
  context.subscriptions.push(sb);
  function updateStatusBar() {
    if (!existsSync(join(rootPath,'.stackjet'))) {
      if (existsSync(join(rootPath,'.git'))) {
        sb.text = '$(repo) StackJet: Init / Migrate';
        sb.tooltip = 'Initialize a new StackJet repo or migrate existing Git history';
        sb.command = 'stackjet.pickInitOrMigrate';
        sb.show();
      } else {
        sb.text = '$(repo) StackJet: Init';
        sb.tooltip = 'Initialize StackJet repository';
        sb.command = 'stackjet.init';
        sb.show();
      }
    } else {
      // Show current branch in status bar
      pExecFile(resolvedCli, ['refs','--json'], { cwd: rootPath }).then(({ stdout }) => {
        try {
          const json = JSON.parse(stdout);
          const currentBranch = json.current_branch || 'unknown';
          sb.text = `$(git-branch) StackJet: ${currentBranch}`;
          sb.tooltip = `Current branch: ${currentBranch} (click to switch)\nClick to switch branches.`;
          sb.command = 'stackjet.statusBarSwitchBranch';
          sb.show();
        } catch {
          sb.text = 'StackJet';
          sb.tooltip = 'StackJet repository active';
          sb.command = 'stackjet.refresh';
          sb.show();
        }
      }).catch(() => {
        sb.text = 'StackJet';
        sb.tooltip = 'StackJet repository active';
        sb.command = 'stackjet.refresh';
        sb.show();
      });
    }
  // Status bar branch switch command
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.statusBarSwitchBranch', async () => {
    try {
      const { stdout } = await pExecFile(resolvedCli, ['refs','--json'], { cwd: rootPath });
      const json = JSON.parse(stdout);
      const current = json.current_branch;
      const branches = (json.branches || []).map((b:any) => ({ label: b.name, description: b.id, picked: b.name === current }));
      const pick = await vscode.window.showQuickPick(branches, { placeHolder: 'Switch to branch', canPickMany: false });
  if (!pick) return;
      let branchLabel: string;
      if (typeof pick === 'object' && pick !== null && 'label' in pick) {
        branchLabel = (pick as any).label;
      } else {
        branchLabel = String(pick);
      }
      await pExecFile(resolvedCli, ['branch','switch', branchLabel], { cwd: rootPath });
      vscode.window.showInformationMessage(`Switched to branch ${branchLabel}`);
      branchProvider.refresh();
      await doRefresh();
      updateStatusBar();
    } catch (e:any) {
      vscode.window.showErrorMessage('Branch switch failed: ' + (e?.message || e));
    }
  }));
  }
  updateStatusBar();
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.pickInitOrMigrate', async () => {
    if (existsSync(join(rootPath,'.stackjet'))) { vscode.window.showInformationMessage('Already a StackJet repo'); return; }
    const pick = await vscode.window.showQuickPick([
      { label: 'Initialize StackJet (empty)', action: 'init' },
      { label: 'Migrate existing Git history', action: 'migrate' }
    ], { placeHolder: 'Select StackJet action' });
    if (!pick) return;
    if (pick.action === 'init') { await initializeStackJet(); }
    else { await migrateGitHistory(); }
    updateStatusBar();
  }));

  // Branch & History Tree Views
  class BranchItem extends vscode.TreeItem {
    constructor(public readonly label: string, public readonly commit: string, public readonly current: boolean) {
      super(label, vscode.TreeItemCollapsibleState.None);
      this.description = commit.slice(0,7);
      this.tooltip = `Branch: ${label}\nCommit: ${commit.slice(0,7)}`;
      this.iconPath = new vscode.ThemeIcon(current ? 'git-branch' : 'circle-outline');
      if (current) this.label = `$(git-branch) ${label}`;
      this.contextValue = 'stackjetBranch';
    }
  }
  class BranchDataProvider implements vscode.TreeDataProvider<BranchItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<BranchItem|undefined|void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;
    refresh(){ this._onDidChangeTreeData.fire(); }
    async getTreeItem(e: BranchItem){ return e; }
    async getChildren(): Promise<BranchItem[]> {
      if (!existsSync(join(rootPath,'.stackjet'))) return [];
      try {
        const { stdout } = await pExecFile(resolvedCli, ['refs','--json'], { cwd: rootPath });
        const json = JSON.parse(stdout);
        const current = json.current_branch; const list = (json.branches||[]) as any[];
        return list.map(b=> new BranchItem(b.name, b.id, b.name===current));
      } catch { return []; }
    }
  }
  const branchProvider = new BranchDataProvider();
  context.subscriptions.push(vscode.window.registerTreeDataProvider('stackjetBranches', branchProvider));
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.refreshBranches', ()=> branchProvider.refresh()));
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.switchBranch', async (item?: BranchItem) => {
    try {
      if (!item) {
        const nodes = await branchProvider.getChildren();
        const pick = await vscode.window.showQuickPick(nodes.map(n=>({ label: n.label.replace(/^\* /,''), commit: n.commit })), { placeHolder: 'Select branch to switch' });
        if (!pick) return; await pExecFile(resolvedCli, ['branch','switch', pick.label], { cwd: rootPath });
      } else {
        await pExecFile(resolvedCli, ['branch','switch', item.label.replace(/^\* /,'')], { cwd: rootPath });
      }
      vscode.window.showInformationMessage('Switched branch');
      branchProvider.refresh(); await doRefresh();
    } catch (e:any) { vscode.window.showErrorMessage('Switch failed: '+ (e?.message||e)); }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.createBranch', async () => {
    try {
      const name = await vscode.window.showInputBox({ prompt: 'New branch name', validateInput: v=>!v? 'Required': undefined });
      if (!name) return;
      await pExecFile(resolvedCli, ['branch','create', name], { cwd: rootPath });
      vscode.window.showInformationMessage(`Created branch ${name}`);
      branchProvider.refresh(); await doRefresh();
    } catch (e:any) { vscode.window.showErrorMessage('Create branch failed: '+ (e?.message||e)); }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.deleteBranch', async (item?: BranchItem) => {
    try {
      let target = item?.label?.replace(/^\* /,'');
      if (!target) {
        const nodes = await branchProvider.getChildren();
        const pick = await vscode.window.showQuickPick(nodes.map(b=>({ label: b.label.replace(/^\* /,''), description: b.commit.slice(0,7) })), { placeHolder: 'Select branch to delete' });
        if (!pick) return; target = pick.label;
      }
      if (target === 'master') { const confirm = await vscode.window.showWarningMessage('Delete master branch? This is usually the primary branch.', 'Delete','Cancel'); if (confirm !== 'Delete') return; }
      const confirm2 = await vscode.window.showWarningMessage(`Delete branch ${target}?`, { modal: true }, 'Delete');
      if (confirm2 !== 'Delete') return;
      await pExecFile(resolvedCli, ['branch','delete', target], { cwd: rootPath });
      vscode.window.showInformationMessage(`Deleted branch ${target}`);
      branchProvider.refresh(); await doRefresh();
    } catch (e:any) { vscode.window.showErrorMessage('Delete branch failed: '+ (e?.message||e)); }
  }));

class HistoryItem extends vscode.TreeItem {
  constructor(public readonly label: string, public readonly commit: any) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.description = commit.id.slice(0,7);
    this.tooltip = `Commit: ${commit.id.slice(0,7)}\n${commit.message}`;
    this.iconPath = new vscode.ThemeIcon('git-commit');
    this.contextValue = 'stackjetCommit';
  }
}
  class HistoryDataProvider implements vscode.TreeDataProvider<HistoryItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<HistoryItem|undefined|void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;
    refresh(){ this._onDidChangeTreeData.fire(); }
    async getTreeItem(e: HistoryItem){ return e; }
    async getChildren(): Promise<HistoryItem[]> {
      if (!existsSync(join(rootPath,'.stackjet'))) return [];
      try { const { stdout } = await pExecFile(resolvedCli, ['log','--json','--limit','30'], { cwd: rootPath }); const json = JSON.parse(stdout); const commits = json.commits || []; return commits.map((c:any)=> new HistoryItem(c.message?.split(/\r?\n/)[0] || '(no message)', c)); } catch { return []; }
    }
  }
  const historyProvider = new HistoryDataProvider();
  context.subscriptions.push(vscode.window.registerTreeDataProvider('stackjetHistory', historyProvider));
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.refreshHistory', ()=> historyProvider.refresh()));
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.showCommitDiff', async (item?: HistoryItem) => {
    if (!item) return; const commit = item.commit; if (!commit.parents || !commit.parents.length) { vscode.window.showInformationMessage('Root commit'); return; }
    try { const parent = commit.parents[0]; const { stdout } = await pExecFile(resolvedCli, ['diff','--fromCommit', parent, '--toCommit', commit.id, '--json'], { cwd: rootPath }); const json = JSON.parse(stdout); const changes: any[] = json.changes||[]; const summary = [`Commit ${commit.id.slice(0,7)}`, commit.message||'', '', `Files changed: ${changes.length}`, ...changes.map(c=> '  '+c.path)].join('\n'); const doc = await vscode.workspace.openTextDocument({ content: summary, language:'markdown'}); await vscode.window.showTextDocument(doc, { preview:true }); } catch (e:any) { vscode.window.showErrorMessage('Show commit diff failed: '+ (e?.message||e)); }
  }));

  async function doRefresh() {
  const desired: string = ensureString(cfg().get<string>('cliPath'), 'stackjet');
    const auto: boolean = !!cfg().get<boolean>('autoDetectCli');
    if (desired !== resolvedCli) {
      resolvedCli = await resolveCliBin(rootPath, desired, auto, m=>output.appendLine(m));
      output.appendLine(`[StackJet] Re-resolved CLI: ${resolvedCli}`);
    }
    await provider.refresh(resolvedCli);
  }
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.refresh', doRefresh));
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.commit', async () => {
    const msg = await vscode.window.showInputBox({ prompt: 'Commit message (leave blank for auto)' });
    try {
      const res = await runStackJetSave(resolvedCli, rootPath, msg);
      const id = res.id || res.commit || res.save || 'unknown';
      vscode.window.showInformationMessage(`StackJet save ${id}`);
      await doRefresh();
    } catch (e:any) {
      vscode.window.showErrorMessage(`Save failed: ${e?.message || e}`);
    }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.stageFile', async (res?: vscode.SourceControlResourceState) => {
    try {
      let target: string | undefined;
      if (res?.resourceUri) target = res.resourceUri.fsPath.startsWith(rootPath) ? res.resourceUri.fsPath.slice(rootPath.length+1) : undefined;
      if (!target) {
        const status = provider.getCachedStatus(5000) || await runStackJetStatus(resolvedCli, rootPath);
        const filtered = filterIgnored(rootPath, (status as any).changes || []);
        const pick = await vscode.window.showQuickPick(filtered.map((c:any)=>({ label: c.path, description: c.kind, path: c.path })), { placeHolder: 'Select file to stage' });
        if (!pick) return; target = pick.path;
      }
      if (!target) return;
      await pExecFile(resolvedCli, ['stage','add', target], { cwd: rootPath });
      vscode.window.showInformationMessage(`Staged ${target}`);
      await doRefresh();
    } catch (e:any) {
      vscode.window.showErrorMessage('Stage failed: '+ (e?.message||e));
    }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.unstageFile', async (res?: vscode.SourceControlResourceState) => {
    try {
      let target: string | undefined;
      if (res?.resourceUri) target = res.resourceUri.fsPath.startsWith(rootPath) ? res.resourceUri.fsPath.slice(rootPath.length+1) : undefined;
      if (!target) {
        const status = provider.getCachedStatus(5000) || await runStackJetStatus(resolvedCli, rootPath);
        const staged: string[] = status.staged || [];
        if (!staged.length) { vscode.window.showInformationMessage('No staged files'); return; }
        const pick = await vscode.window.showQuickPick(staged.map(p=>({ label: p })), { placeHolder: 'Select staged file to unstage' });
        if (!pick) return; target = pick.label;
      }
      if (!target) return;
      await pExecFile(resolvedCli, ['stage','reset', target], { cwd: rootPath });
      vscode.window.showInformationMessage(`Unstaged ${target}`);
      await doRefresh();
    } catch (e:any) {
      vscode.window.showErrorMessage('Unstage failed: '+ (e?.message||e));
    }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.openInHub', async () => {
    const hub = cfg().get<string>('hubBaseUrl', 'http://localhost:3000');
    await vscode.env.openExternal(vscode.Uri.parse(hub));
  }));

  // Diff provider
  const diffScheme = 'stackjet-diff';
  const diffProvider: vscode.TextDocumentContentProvider = {
    onDidChange: new vscode.EventEmitter<vscode.Uri>().event,
    provideTextDocumentContent: async (uri) => {
      try {
        const mode = uri.authority as 'base'|'current';
        const rel = uri.path.replace(/^\//,'');
        const show = await runStackJetShow(resolvedCli, rootPath, rel, mode);
        return show.content;
      } catch (e:any) {
        return `Error loading diff content: ${e?.message || e}`;
      }
    }
  };
  context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(diffScheme, diffProvider));

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.diffFile', async (res?: vscode.SourceControlResourceState) => {
    try {
      let targetPath: string | undefined;
      if (res && res.resourceUri) {
        targetPath = res.resourceUri.fsPath.startsWith(rootPath) ? res.resourceUri.fsPath.slice(rootPath.length+1) : undefined;
      }
      if (!targetPath) {
        let status = provider.getCachedStatus(5000);
        if (!status) {
          status = await runStackJetStatus(resolvedCli, rootPath);
          (provider as any).lastStatus = { timestamp: Date.now(), data: status };
        }
        const filtered = filterIgnored(rootPath, (status as any).changes || []);
        const pick = await vscode.window.showQuickPick(filtered.map((c: any)=>({ label: c.path, description: c.kind, path: c.path })), { placeHolder: 'Select a file to diff' });
        if (!pick) return; targetPath = pick.path;
      }
      if (!targetPath) return;
      const left = vscode.Uri.parse(`${diffScheme}://base/${targetPath}`);
      const right = vscode.Uri.parse(`${diffScheme}://current/${targetPath}`);
      await vscode.commands.executeCommand('vscode.diff', left, right, `StackJet Diff: ${targetPath}`);
    } catch (e:any) {
      vscode.window.showErrorMessage(`Diff failed: ${e?.message || e}`);
    }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.diffFileRich', async (res?: vscode.SourceControlResourceState) => {
    try {
      let targetPath: string | undefined;
      if (res?.resourceUri) targetPath = res.resourceUri.fsPath.startsWith(rootPath) ? res.resourceUri.fsPath.slice(rootPath.length+1) : undefined;
      if (!targetPath) {
        let status = provider.getCachedStatus(5000);
        if (!status) { status = await runStackJetStatus(resolvedCli, rootPath); (provider as any).lastStatus = { timestamp: Date.now(), data: status }; }
        const filtered = filterIgnored(rootPath, (status as any).changes || []);
        const pick = await vscode.window.showQuickPick(filtered.map((c: any)=>({ label: c.path, description: c.kind, path: c.path })), { placeHolder: 'Select a file' });
        if (!pick) return; targetPath = pick.path;
      }
      if (!targetPath) return;
      let status = provider.getCachedStatus(5000);
      if (!status) { status = await runStackJetStatus(resolvedCli, rootPath); (provider as any).lastStatus = { timestamp: Date.now(), data: status }; }
      const baseTree = status?.baseTree; const currentTree = status?.currentTree;
      if (!baseTree || !currentTree) { vscode.window.showWarningMessage('No base/current tree available for rich diff'); return; }
      const contextSize = cfg().get<number>('diff.context', 3);
      const args = ['diff','--a', baseTree, '--b', currentTree, '--path', targetPath, '--json'];
      if (typeof contextSize === 'number' && contextSize >= 0) args.splice(args.length -1, 0, '--context', String(contextSize));
      const { stdout } = await pExecFile(resolvedCli, args, { cwd: rootPath });
      const json = JSON.parse(stdout);
      if (json.binary) { vscode.window.showInformationMessage('Binary file diff not shown'); return; }
      if (json.kind === 'equal') { vscode.window.showInformationMessage('No changes'); return; }
      const hunks = json.hunks || [];
      const bodyLines: string[] = [];
      for (const h of hunks) {
        bodyLines.push(`@@ -${h.aStart},${h.aLines} +${h.bStart},${h.bLines} @@`);
        for (const l of h.lines) bodyLines.push(l);
      }
      const content = bodyLines.join('\n');
      const virtual = await vscode.workspace.openTextDocument({ content, language: 'diff' });
      await vscode.window.showTextDocument(virtual, { preview: true });
    } catch (e:any) {
      vscode.window.showErrorMessage(`Rich diff failed: ${e?.message || e}`);
    }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.pickDiffContext', async () => {
    try {
      const options = [0,1,2,3,5,8,10];
      const pick = await vscode.window.showQuickPick(options.map(n=>({ label: `${n}`, description: n===0 ? 'Only changed lines' : `${n} context line${n===1?'':'s'}`, value: n })), { placeHolder: 'Select StackJet diff context size' });
      if (!pick) return;
      await cfg().update('diff.context', pick.value, vscode.ConfigurationTarget.Workspace);
      vscode.window.showInformationMessage(`StackJet diff context set to ${pick.value}`);
      await vscode.commands.executeCommand('stackjet.diffFileRich');
    } catch (e:any) {
      vscode.window.showErrorMessage(`Context selection failed: ${e?.message || e}`);
    }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.push', async () => {
    try {
      try {
        await runStackJetRemote(resolvedCli, rootPath, 'push');
        vscode.window.showInformationMessage('StackJet push OK');
      } catch (e:any) {
        const msg = e?.message||'';
        if (/no active origin/i.test(msg) || /origin_not_found/i.test(msg)) {
          // prompt selection then push
          const id = await pickRemoteId('Select remote to push to'); if (!id) return;
            const { stdout } = await pExecFile(resolvedCli, ['remote','push','--origin', id, '--json'], { cwd: rootPath });
            const json = JSON.parse(stdout); if (!json.ok) { vscode.window.showErrorMessage('Push failed: '+ (json.error||'unknown')); return; }
            vscode.window.showInformationMessage(`Pushed to ${id}`);
        } else { throw e; }
      }
      await doRefresh();
    } catch (e:any) { vscode.window.showErrorMessage(`Push failed: ${e?.message || e}`); }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.pull', async () => {
    try {
      try {
        await runStackJetRemote(resolvedCli, rootPath, 'pull');
        vscode.window.showInformationMessage('StackJet pull OK');
      } catch (e:any) {
        const msg = e?.message||'';
        if (/no active origin/i.test(msg) || /origin_not_found/i.test(msg)) {
          const id = await pickRemoteId('Select remote to pull from'); if (!id) return;
          const { stdout } = await pExecFile(resolvedCli, ['remote','pull','--origin', id, '--json'], { cwd: rootPath });
          const json = JSON.parse(stdout); if (!json.ok) { vscode.window.showErrorMessage('Pull failed: '+ (json.error||'unknown')); return; }
          vscode.window.showInformationMessage(`Pulled from ${id}`);
        } else { throw e; }
      }
      await doRefresh();
    } catch (e:any) { vscode.window.showErrorMessage(`Pull failed: ${e?.message || e}`); }
  }));

  async function listOrigins(): Promise<{ id:string; url:string; name?:string; active?:boolean }[]> {
    try {
      const { stdout } = await pExecFile(resolvedCli, ['remote','list','--json'], { cwd: rootPath });
      const json = JSON.parse(stdout);
      const origins = json.origins || [];
      const active = json.active;
      return origins.map((o:any)=>({ id:o.id, url:o.url, name:o.name, active: active === o.id }));
    } catch { return []; }
  }

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.addRemote', async () => {
    try {
      const id = await vscode.window.showInputBox({ prompt: 'Remote id', validateInput: v=>!v? 'Required': undefined }); if (!id) return;
      const url = await vscode.window.showInputBox({ prompt: 'Remote URL (file://...)', validateInput: v=>!v? 'Required': undefined }); if (!url) return;
      const name = await vscode.window.showInputBox({ prompt: 'Remote name (optional)' });
      const args = ['origin','add','--id', id, '--url', url]; if (name) args.push('--name', name);
      await pExecFile(resolvedCli, args, { cwd: rootPath });
      const use = await vscode.window.showQuickPick(['Yes','No'], { placeHolder: 'Set this remote active?' });
      if (use === 'Yes') { await pExecFile(resolvedCli, ['origin','use','--id', id], { cwd: rootPath }); }
      vscode.window.showInformationMessage(`Added remote ${id}`);
    } catch (e:any) { vscode.window.showErrorMessage('Add remote failed: '+ (e?.message||e)); }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.switchRemote', async () => {
    try {
      const list = await listOrigins();
      if (!list.length) { vscode.window.showInformationMessage('No remotes configured'); return; }
      const pick = await vscode.window.showQuickPick(list.map(o=>({ label: o.id + (o.active? ' (active)':''), description: o.url, id: o.id })), { placeHolder: 'Select remote to set active' });
      if (!pick) return;
      await pExecFile(resolvedCli, ['origin','use','--id', pick.id], { cwd: rootPath });
      vscode.window.showInformationMessage(`Active remote set to ${pick.id}`);
    } catch (e:any) { vscode.window.showErrorMessage('Switch remote failed: '+ (e?.message||e)); }
  }));

  async function pickRemoteId(placeHolder: string): Promise<string | undefined> {
    const list = await listOrigins();
    if (!list.length) { vscode.window.showInformationMessage('No remotes configured'); return undefined; }
    if (list.length === 1) return list[0].id; // auto-pick only remote
    const active = list.find(o=>o.active);
    const pick = await vscode.window.showQuickPick(list.map(o=>({ label: o.id + (o.active? ' (active)':''), description: o.url, id: o.id })), { placeHolder });
    if (!pick) return undefined;
    return pick.id;
  }

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.pushTo', async () => {
    try {
      const id = await pickRemoteId('Select remote to push to'); if (!id) return;
      const { stdout } = await pExecFile(resolvedCli, ['remote','push','--origin', id, '--json'], { cwd: rootPath });
      const json = JSON.parse(stdout); if (!json.ok) { vscode.window.showErrorMessage('Push failed: '+ (json.error||'unknown')); return; }
      vscode.window.showInformationMessage(`Pushed to ${id}`);
      await doRefresh();
    } catch (e:any) { vscode.window.showErrorMessage('Push to remote failed: '+ (e?.message||e)); }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.pullFrom', async () => {
    try {
      const id = await pickRemoteId('Select remote to pull from'); if (!id) return;
      const { stdout } = await pExecFile(resolvedCli, ['remote','pull','--origin', id, '--json'], { cwd: rootPath });
      const json = JSON.parse(stdout); if (!json.ok) { vscode.window.showErrorMessage('Pull failed: '+ (json.error||'unknown')); return; }
      vscode.window.showInformationMessage(`Pulled from ${id}`);
      await doRefresh();
    } catch (e:any) { vscode.window.showErrorMessage('Pull from remote failed: '+ (e?.message||e)); }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.aiReview', async () => {
    const channel = vscode.window.createOutputChannel('StackJet AI Review');
    channel.show(true);
    channel.appendLine('Running AI review...');
    try {
      const out = await runStackJetAIReview(resolvedCli, rootPath);
      channel.appendLine(out.trim());
    } catch (e:any) {
      channel.appendLine('Error: ' + (e?.message || e));
      vscode.window.showErrorMessage(`AI review failed: ${e?.message || e}`);
    }
  }));

  // ---------------- AI Search / Ask Integration ----------------
  interface AiResultHit { id: string; kind: string; text: string; score?: number }
class AiResultItem extends vscode.TreeItem {
  constructor(public readonly hit: AiResultHit) {
    super(hit.text, vscode.TreeItemCollapsibleState.None);
    this.description = hit.score !== undefined ? `${hit.kind} (${hit.score.toFixed(3)})` : hit.kind;
    this.tooltip = `ID: ${hit.id}\nKind: ${hit.kind}\nScore: ${hit.score !== undefined ? hit.score.toFixed(3) : 'N/A'}`;
    this.iconPath = new vscode.ThemeIcon('search');
    this.contextValue = 'stackjetAiHit';
    this.command = { command: 'stackjet.openAiHit', title: 'Open', arguments: [hit.id] };
  }
}
  class AiResultsProvider implements vscode.TreeDataProvider<AiResultItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<AiResultItem|undefined|void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;
    private _hits: AiResultHit[] = [];
    setHits(h: AiResultHit[]) { this._hits = h; this._onDidChangeTreeData.fire(); }
    refresh(){ this._onDidChangeTreeData.fire(); }
    async getTreeItem(e: AiResultItem) { return e; }
    async getChildren(): Promise<AiResultItem[]> { return this._hits.map(h=> new AiResultItem(h)); }
  }
  const aiResultsProvider = new AiResultsProvider();
  context.subscriptions.push(vscode.window.registerTreeDataProvider('stackjetAiResults', aiResultsProvider));

  async function runAiSearch(query?: string) {
    if (!existsSync(join(rootPath,'.stackjet'))) { vscode.window.showWarningMessage('Not a StackJet repo'); return; }
    const q = query || await vscode.window.showInputBox({ prompt: 'AI Search query' }); if (!q) return;
    const strategy = await vscode.window.showQuickPick(['linear','bucket'], { placeHolder: 'Select search strategy', ignoreFocusOut: true }); if (!strategy) return;
    const kPick = await vscode.window.showInputBox({ prompt: 'Top K (default 8)', validateInput: v=> !v || /^[0-9]+$/.test(v) ? undefined : 'Enter integer' });
    const k = kPick && kPick.length ? parseInt(kPick,10) : 8;
    const args = ['ai','search', q, '--k', String(k), '--strategy', strategy, '--json'];
    if (strategy === 'bucket') args.push('--buckets','16');
    try {
      const { stdout } = await pExecFile(resolvedCli, args, { cwd: rootPath });
      const json = JSON.parse(stdout);
      if (!json.ok) { vscode.window.showErrorMessage('AI search failed'); return; }
  const hits = (json.hits||[]) as any[]; const scores = (json.scores||[]) as number[];
  aiResultsProvider.setHits(hits.map((h,i)=> ({ id: h.id, kind: h.kind, text: h.text, score: typeof scores[i]==='number'? scores[i]: undefined })) );
      vscode.window.showInformationMessage(`AI Search: ${hits.length} hits`);
    } catch (e:any) { vscode.window.showErrorMessage('AI search error: '+ (e?.message||e)); }
  }

  async function runAiAsk() {
    if (!existsSync(join(rootPath,'.stackjet'))) { vscode.window.showWarningMessage('Not a StackJet repo'); return; }
    const q = await vscode.window.showInputBox({ prompt: 'AI Ask question' }); if (!q) return;
    const kPick = await vscode.window.showInputBox({ prompt: 'Context K (default 5)', validateInput: v=> !v || /^[0-9]+$/.test(v) ? undefined : 'Enter integer' });
    const k = kPick && kPick.length ? parseInt(kPick,10) : 5;
    try {
      const { stdout } = await pExecFile(resolvedCli, ['ai','ask', q, '--k', String(k), '--json'], { cwd: rootPath });
      const json = JSON.parse(stdout);
      if (!json.ok) { vscode.window.showErrorMessage('AI ask failed'); return; }
      const contextPairs = (json.context || []) as any[]; // expecting array of [id,text]
      aiResultsProvider.setHits(contextPairs.map((p:any)=> ({ id: p[0], kind: 'context', text: p[1] })) );
      const doc = await vscode.workspace.openTextDocument({ content: json.answer || '(no answer)', language: 'markdown' });
      await vscode.window.showTextDocument(doc, { preview: true });
      vscode.window.showInformationMessage(`AI Ask: ${contextPairs.length} context entries`);
    } catch (e:any) { vscode.window.showErrorMessage('AI ask error: '+ (e?.message||e)); }
  }

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.aiSearch', ()=> runAiSearch()));
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.aiAsk', ()=> runAiAsk()));

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.openAiHit', async (id?: string) => {
    try {
      if (!id) return;
      let relPath: string | undefined; let line: number | undefined;
      if (id.startsWith('file:')) { relPath = id.slice('file:'.length); }
      else if (id.startsWith('sym:')) {
        // sym:<file>:<symbol>:<line>
        const parts = id.split(':'); if (parts.length >=4) { relPath = parts[1]; const maybe = parseInt(parts[3],10); if (!isNaN(maybe)) line = maybe -1; }
      }
      if (!relPath) { vscode.window.showWarningMessage('Cannot parse AI hit id'); return; }
      const abs = join(rootPath, relPath);
      const doc = await vscode.workspace.openTextDocument(abs);
      const editor = await vscode.window.showTextDocument(doc, { preview: true });
      if (line !== undefined && line >=0 && line < doc.lineCount) {
        const pos = new vscode.Position(line, 0);
        const sel = new vscode.Selection(pos, pos);
        editor.selection = sel; editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
      }
    } catch (e:any) { vscode.window.showErrorMessage('Open AI hit failed: '+ (e?.message||e)); }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.aiRebuild', async () => {
    try {
      const dimStr = await vscode.window.showInputBox({ prompt: 'Embedding dimension', value: '40', validateInput: v=> /^[0-9]+$/.test(v) ? undefined : 'Enter integer' }); if (!dimStr) return;
      const dim = parseInt(dimStr,10);
      const { stdout } = await pExecFile(resolvedCli, ['ai','rebuild','--dim', String(dim), '--json'], { cwd: rootPath });
      const json = JSON.parse(stdout); if (!json.ok) { vscode.window.showErrorMessage('AI rebuild failed'); return; }
      vscode.window.showInformationMessage(`AI assets rebuilt (dim=${json.dim}, buckets=${json.buckets})`);
    } catch (e:any) { vscode.window.showErrorMessage('AI rebuild error: '+ (e?.message||e)); }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.aiIntent', async () => {
    try {
      const text = await vscode.window.showInputBox({ prompt: 'Describe what you want to do' }); if (!text) return;
      const tokens = text.split(/\s+/).filter(Boolean);
      const { stdout } = await pExecFile(resolvedCli, ['ai','intent', ...tokens, '--json'], { cwd: rootPath });
      const json = JSON.parse(stdout); if (!json.ok) { vscode.window.showErrorMessage('AI intent failed'); return; }
      const intents = json.intents || [];
      if (!intents.length) { vscode.window.showInformationMessage('No intents parsed'); return; }
  const picks: { label: string; description: string; intent: any }[] = intents.map((i:any)=> ({ label: `${i.command} ${(i.args||[]).join(' ')}`.trim(), description: `${(i.confidence||0).toFixed(2)} ${i.source||''}`.trim(), intent: i }));
  const pick = await vscode.window.showQuickPick(picks, { placeHolder: 'Select intent to execute (ESC to cancel)' }); if (!pick) return;
  const i = (pick as any).intent; const args = [i.command, ...(i.args||[])];
      const { stdout: execOut } = await pExecFile(resolvedCli, [...args, '--json'], { cwd: rootPath });
      // Try parse output, else show raw
      let display = execOut.trim(); try { const parsed = JSON.parse(execOut); display = JSON.stringify(parsed, null, 2); } catch {}
      const doc = await vscode.workspace.openTextDocument({ content: display, language: 'json' }); await vscode.window.showTextDocument(doc, { preview: true });
      vscode.window.showInformationMessage(`Executed intent: ${i.command}`);
    } catch (e:any) { vscode.window.showErrorMessage('AI intent error: '+ (e?.message||e)); }
  }));

  // History view
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.history', async () => {
    try {
      const { stdout } = await pExecFile(resolvedCli, ['log','--json','--limit','200'], { cwd: rootPath });
      const json = JSON.parse(stdout);
      if (!json.ok) { vscode.window.showErrorMessage('History failed'); return; }
      const commits: any[] = json.commits || [];
      if (!commits.length) { vscode.window.showInformationMessage('No commits yet'); return; }
      // Build a simple ASCII graph
      const idToIdx: Record<string, number> = {};
      commits.forEach((c, i) => { idToIdx[c.id] = i; });
      const graphLines: string[] = [];
      for (let i = 0; i < commits.length; i++) {
        const c = commits[i];
        const parents = c.parents || [];
        let graph = '*';
        if (parents.length) {
          graph += ' <- ' + parents.map((p:string) => idToIdx[p] !== undefined ? commits[idToIdx[p]].id.slice(0,7) : p.slice(0,7)).join(', ');
        }
        graphLines.push(`${graph} ${c.id.slice(0,7)} ${c.message?.split(/\r?\n/)[0] || ''}`);
      }
      const summary = [
        '# StackJet Commit Graph',
        '',
        ...graphLines,
        '',
        '---',
        '',
        'Select one commit (vs parent) or two commits to diff.'
      ].join('\n');
      const doc = await vscode.workspace.openTextDocument({ content: summary, language: 'markdown' });
      await vscode.window.showTextDocument(doc, { preview: true });
      // Continue with QuickPick for diff
      const picks = commits.map(c=>({
        label: (c.id as string).slice(0,7) + ' ' + (c.message?.split(/\r?\n/)[0] || ''),
        description: new Date((c.timestamp||0)*1000).toLocaleString(),
        commit: c
      }));
      const multi = await vscode.window.showQuickPick(picks, { canPickMany: true, placeHolder: 'Select one commit (vs parent) or two commits to diff' });
      if (!multi || multi.length===0) return;
      if (multi.length === 1) {
        const commit = multi[0].commit;
        if (!commit.parents || !commit.parents.length) { vscode.window.showInformationMessage('Root commit (no parent)'); return; }
        const parent = commit.parents[0];
        await showCommitDiff(parent, commit.id, commit);
      } else if (multi.length === 2) {
        // Order: older (second pick chronologically earlier) vs newer (later timestamp)
        const [c1, c2] = multi.map(m=>m.commit);
        const olderFirst = c1.timestamp <= c2.timestamp ? [c1, c2] : [c2, c1];
        await showCommitDiff(olderFirst[0].id, olderFirst[1].id, olderFirst[1], olderFirst[0]);
      } else {
        vscode.window.showWarningMessage('Select at most two commits');
      }
    } catch (e:any) {
      vscode.window.showErrorMessage('History failed: ' + (e?.message||e));
    }
  }));

  async function showCommitDiff(fromId: string, toId: string, toCommit: any, fromCommit?: any) {
    try {
      const { stdout: dOut } = await pExecFile(resolvedCli, ['diff','--fromCommit', fromId, '--toCommit', toId, '--json'], { cwd: rootPath });
      const dJson = JSON.parse(dOut);
      const changes: any[] = dJson.changes || [];
      const files = changes.map(c=>c.path).filter(Boolean);
      const filePickItems = changes.map(c=>{
        const hunks = c.hunks || [];
        let summary = '';
        if (hunks.length) {
          let adds=0, dels=0; for (const h of hunks) for (const l of h.lines||[]) { if (l.startsWith('+')) adds++; else if (l.startsWith('-')) dels++; }
          summary = `+${adds} -${dels}`;
        }
        return { label: c.path, description: c.kind, detail: summary };
      });
      const summaryLines = [
        `Diff: ${fromId.slice(0,7)}..${toId.slice(0,7)}`,
        `To: ${toCommit.message || ''}`,
        fromCommit ? `From: ${fromCommit.message || ''}` : '',
        '',
        `Files changed: ${files.length}`,
        ...files.map(f=>'  '+f)
      ].filter(Boolean);
      const doc = await vscode.workspace.openTextDocument({ content: summaryLines.join('\n'), language: 'markdown' });
      await vscode.window.showTextDocument(doc, { preview: true });
      // Offer per-file diff quick pick
      if (files.length) {
        const pick = await vscode.window.showQuickPick(filePickItems, { placeHolder: 'Select a file to view detailed diff (ESC to skip)' });
        if (pick) {
          try {
            const { stdout: fOut } = await pExecFile(resolvedCli, ['diff','--fromCommit', fromId, '--toCommit', toId, '--path', pick.label, '--json'], { cwd: rootPath });
            const fJson = JSON.parse(fOut);
            if (fJson.binary) { vscode.window.showInformationMessage('Binary file diff not shown'); return; }
            if (fJson.kind === 'equal') { vscode.window.showInformationMessage('No changes'); return; }
            const hunks = fJson.hunks || [];
            const bodyLines: string[] = [];
            for (const h of hunks) { bodyLines.push(`@@ -${h.aStart},${h.aLines} +${h.bStart},${h.bLines} @@`); for (const l of h.lines) bodyLines.push(l); }
            const content = bodyLines.join('\n');
            const virtual = await vscode.workspace.openTextDocument({ content, language: 'diff' });
            await vscode.window.showTextDocument(virtual, { preview: true });
          } catch (e:any) {
            vscode.window.showErrorMessage('File diff failed: '+ (e?.message||e));
          }
        }
      }
    } catch (e:any) {
      vscode.window.showErrorMessage('Commit diff failed: ' + (e?.message||e));
    }
  }

  // Version check & initial refresh
  try {
    const verJson = await runStackJet(['version']);
    const cliVer: string = verJson.version || '0.0.0';
    const min = '0.1.0';
    const cmp = (a:string,b:string)=>{ const pa=a.split('.').map(n=>parseInt(n,10)); const pb=b.split('.').map(n=>parseInt(n,10)); for (let i=0;i<Math.max(pa.length,pb.length);i++){ const ai=pa[i]||0, bi=pb[i]||0; if (ai>bi) return 1; if (ai<bi) return -1; } return 0; };
    if (cmp(cliVer,min)<0) { vscode.window.showWarningMessage(`StackJet CLI version ${cliVer} < required ${min}. Some features may not work.`); }
    output.appendLine(`[StackJet] CLI version ${cliVer}`);
  } catch (e:any) {
    output.appendLine('[StackJet] Version check failed: '+ (e?.message||e));
  }
  await doRefresh();
  // Auto-refresh interval
  const interval = cfg().get<number>('statusRefreshIntervalMs', 10000);
  if (interval > 0) {
    const h = setInterval(doRefresh, interval);
    context.subscriptions.push({ dispose: () => clearInterval(h) });
  }

  // FS Watcher auto-refresh (debounced)
  if (vscode.workspace.workspaceFolders?.length) {
    let timer: NodeJS.Timeout | undefined;
    const trigger = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(()=> { doRefresh().catch(()=>{}); }, 750);
    };
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(rootPath, '**/*'));
    watcher.onDidChange(trigger, undefined, context.subscriptions);
    watcher.onDidCreate(trigger, undefined, context.subscriptions);
    watcher.onDidDelete(trigger, undefined, context.subscriptions);
    context.subscriptions.push(watcher);
  }

  context.subscriptions.push(vscode.commands.registerCommand('stackjet.mcpList', async () => {
    try {
      const { stdout } = await pExecFile(resolvedCli, ['mcp','--action','list','--json'], { cwd: rootPath });
      const json = JSON.parse(stdout);
      if (!json.ok) { vscode.window.showErrorMessage('MCP list failed'); return; }
      const providers = json.providers || [];
      const picks = providers.map((p:any)=> ({ label: p.id, description: (p.tools||[]).length + ' tools', provider: p }));
      const pick = await vscode.window.showQuickPick(picks, { placeHolder: 'Select MCP provider to inspect' });
      if (!pick) return;
  const providerObj = typeof pick === 'string' ? { label: pick, provider: { tools: [] } } : pick;
  const detailLines = [ `Provider: ${providerObj.label}`, '', 'Tools:', ...((providerObj as any).provider.tools||[]).map((t:any)=> '  '+t.name+' - '+(t.description||'')) ];
      const doc = await vscode.workspace.openTextDocument({ content: detailLines.join('\n'), language: 'markdown' });
      await vscode.window.showTextDocument(doc, { preview: true });
    } catch (e:any) { vscode.window.showErrorMessage('MCP list error: '+ (e?.message||e)); }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('stackjet.mcpRun', async () => {
    try {
      const { stdout } = await pExecFile(resolvedCli, ['mcp','--action','list','--json'], { cwd: rootPath });
      const json = JSON.parse(stdout);
      const providers = json.providers || [];
      if (!providers.length) { vscode.window.showInformationMessage('No MCP providers'); return; }
      const pPick = await vscode.window.showQuickPick(providers.map((p:any)=> ({ label: p.id, description: (p.tools||[]).length+' tools', provider: p })), { placeHolder: 'Select provider' });
      if (!pPick) return; const provider = (pPick as any).provider;
      const tools = provider.tools || [];
      if (!tools.length) { vscode.window.showInformationMessage('Provider has no tools'); return; }
  const tPick = await vscode.window.showQuickPick(tools.map((t:any)=> ({ label: t.name, description: t.description||'' })) as Array<{label: string, description: string}> , { placeHolder: 'Select tool' });
  if (!tPick) return;
  const toolLabel = (tPick as { label: string }).label;
  const input = await vscode.window.showInputBox({ prompt: 'Optional input (STACKJET_MCP_INPUT env)' });
  const env = { ...process.env } as any; if (input) env.STACKJET_MCP_INPUT = input;
  const { stdout: rOut } = await pExecFile(resolvedCli, ['mcp','--action','run','--provider', provider.id, '--tool', toolLabel, '--json'], { cwd: rootPath, env });
      let text = rOut.trim();
      try { const parsed = JSON.parse(rOut); text = JSON.stringify(parsed, null, 2); } catch {}
      const doc = await vscode.workspace.openTextDocument({ content: text, language: 'json' }); await vscode.window.showTextDocument(doc, { preview: true });
    } catch (e:any) { vscode.window.showErrorMessage('MCP run error: '+ (e?.message||e)); }
  }));
}

export function deactivate() {}
