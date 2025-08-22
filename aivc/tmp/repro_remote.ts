import { execFile } from "node:child_process";
import { promises as fsp } from "node:fs";
import { join } from "node:path";

function runCli(args: string[], cwd: string): Promise<{ stdout: string; stderr: string; code: number } > {
  return new Promise((resolve) => {
    execFile(process.execPath, [join(process.cwd(), "aivc", "src", "stackjet", "cli.ts"), ...args], { cwd }, (err, stdout, stderr) => {
      resolve({ stdout: String(stdout), stderr: String(stderr), code: err ? 1 : 0 });
    });
  });
}

(async () => {
  const local = await fsp.mkdtemp("stackjet-test-local-");
  const remoteDir = await fsp.mkdtemp("stackjet-remote-");
  console.log("local:", local); console.log("remote:", remoteDir);
  await runCli(["init"], local);
  await runCli(["origin", "add", "--id", "origin1", "--url", `file://${remoteDir.replaceAll('\\','/')}`], local);
  await runCli(["origin", "use", "--id", "origin1"], local);
  await runCli(["auth", "login", "--origin", "origin1", "--token", "tok_abc"], local);
  await fsp.writeFile(join(local, "a.txt"), "hi\n", "utf8");
  const snap = JSON.parse((await runCli(["snapshot"], local)).stdout).tree;
  await runCli(["commit", "--tree", snap, "--message", "init"], local);
  const push = JSON.parse((await runCli(["remote", "push"], local)).stdout);
  console.log("push:", push);
  const other = await fsp.mkdtemp("stackjet-test-other-");
  await runCli(["init"], other);
  await runCli(["origin", "add", "--id", "origin1", "--url", `file://${remoteDir.replaceAll('\\','/')}`], other);
  await runCli(["origin", "use", "--id", "origin1"], other);
  await runCli(["auth", "login", "--origin", "origin1", "--token", "tok_abc"], other);
  const pullOut = await runCli(["remote", "pull"], other);
  console.log("pull stdout:", pullOut.stdout);
  console.log("pull stderr:", pullOut.stderr);
  const pull = JSON.parse(pullOut.stdout);
  console.log("pull:", pull);
})();
