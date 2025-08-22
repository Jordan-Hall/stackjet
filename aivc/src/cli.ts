#!/usr/bin/env bun
import { buildContext } from './cli/cli_util';
import { usage } from './usage';
import { handleAI } from './cli/commands/commands_ai';
import { handleEmbeddings } from './cli/commands/commands_embeddings';
import { handleSave } from './cli/commands/commands_save';
import { handleGraphBuild } from './cli/commands/commands_graph_build';
import { handleGraph } from './cli/commands/commands_graph';
import { handleLoginClone } from './cli/commands/commands_login_clone';
import { handleOrigin } from './cli/commands/commands_origin';
import { handleAuth } from './cli/commands/commands_auth';
import { handleMCP } from './cli/commands/commands_mcp';
import { handleBranch } from './cli/commands/commands_branch';
import { handleMerge } from './cli/commands/commands_merge';
import { handleDiff } from './cli/commands/commands_diff';
import { handleRemote } from './cli/commands/commands_remote';
import { handleCommit } from './cli/commands/commands_commit';
import { handleSnapshot } from './cli/commands/commands_snapshot';
import { handlePrompt } from './cli/commands/commands_prompt';
import { handleRefs } from './cli/commands/commands_refs';
import { handlePropose } from './cli/commands/commands_propose';
import { handleStack } from './cli/commands/commands_stack';
import { handlePipeline } from './cli/commands/commands_pipeline';
import { handleInit } from './cli/commands/commands_init';
import { handleGC } from './cli/commands/commands_gc';
import { handleStatus } from './cli/commands/commands_status';
import { handleShow } from './cli/commands/commands_show';
import { handleGit } from './cli/commands/commands_git';
import { handleLog } from './cli/commands/commands_log';

const handlers = [handleAI,handleEmbeddings,handleSave,handleGraphBuild,handleGraph,handleLoginClone,handleOrigin,handleAuth,handleMCP,handleBranch,handleMerge,handleDiff,handleRemote,handleCommit,handleSnapshot,handlePrompt,handleRefs,handlePropose,handleStack,handlePipeline,handleInit,handleGC,handleStatus,handleShow,handleGit,handleLog];

async function main(){
  const ctx = buildContext();
  if(!ctx.cmd || ctx.argv.includes('--help') || ctx.argv.includes('-h')) { usage(ctx.jsonMode); return; }
  for (const h of handlers) { try { if (await h(ctx)) return; } catch (e:any) { const msg = e instanceof Error ? e.message : String(e); ctx.print({ error: msg }); ctx.setExit(1); return; } }
  usage(ctx.jsonMode);
}

main().catch(err=>{ const msg = err instanceof Error ? err.message : String(err); try { console.log(JSON.stringify({ error: msg })); } catch {}; console.error('Error:', msg); });
