#!/usr/bin/env bun
import { buildContext } from './cli_util';
import { usage } from '../usage';
import { handleAI } from './commands/commands_ai';
import { handleEmbeddings } from './commands/commands_embeddings';
import { handleSave } from './commands/commands_save';
import { handleGraphBuild } from './commands/commands_graph_build';
import { handleGraph } from './commands/commands_graph';
import { handleLoginClone } from './commands/commands_login_clone';
import { handleOrigin } from './commands/commands_origin';
import { handleAuth } from './commands/commands_auth';
import { handleMCP } from './commands/commands_mcp';
import { handleBranch } from './commands/commands_branch';
import { handleMerge } from './commands/commands_merge';
import { handleDiff } from './commands/commands_diff';
import { handleRemote } from './commands/commands_remote';
import { handleCommit, handleRevert } from './commands/commands_commit';
import { handleSnapshot } from './commands/commands_snapshot';
import { handlePrompt } from './commands/commands_prompt';
import { handleRefs } from './commands/commands_refs';
import { handlePropose } from './commands/commands_propose';
import { handleStack } from './commands/commands_stack';
import { handlePipeline } from './commands/commands_pipeline';
import { handleInit } from './commands/commands_init';
import { handleGC } from './commands/commands_gc';
import { handleGit } from './commands/commands_git';
import { handleLog } from './commands/commands_log';
import { handleStage } from './commands/commands_stage';

const handlers = [handleAI,handleEmbeddings,handleSave,handleGraphBuild,handleGraph,handleLoginClone,handleOrigin,handleAuth,handleMCP,handleBranch,handleMerge,handleDiff,handleRemote,handleCommit,handleRevert,handleSnapshot,handlePrompt,handleRefs,handlePropose,handleStack,handlePipeline,handleInit,handleGC,handleGit,handleLog,handleStage];

async function main(){
  const ctx = buildContext();
  if(!ctx.cmd || ctx.argv.includes('--help') || ctx.argv.includes('-h')) { usage(ctx.jsonMode); return; }
  for (const h of handlers) { try { if (await h(ctx)) return; } catch (e:any) { const msg = e instanceof Error ? e.message : String(e); ctx.print({ error: msg }); ctx.setExit(1); return; } }
  usage(ctx.jsonMode);
}

main().catch(err=>{ const msg = err instanceof Error ? err.message : String(err); try { console.log(JSON.stringify({ error: msg })); } catch {}; console.error('Error:', msg); });
