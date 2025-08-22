import { describe, it, expect } from "bun:test";
import { insertUser, createRepo, createPullRequest, listPullRequests, mergePullRequest, closePullRequest, load } from "../src/lib/store";

// Helper to reset in-memory (and file) DB between tests by clearing module cache if needed.
function resetDb() {
  // store.ts caches; we can't easily clear internal 'cached', so we isolate tests by unique repo ids.
}

describe("PR pagination & status filters", () => {
  it("lists and filters by status with page slicing", () => {
  const suffix = Math.random().toString(16).slice(2,10);
  const uid = insertUser(`user_${suffix}@example.com`, `userx_${suffix}`, null, "hash");
    const repoId = createRepo('user', uid, 'demo', 'private');
    // Create 30 open PRs
    for (let i=0;i<30;i++) {
      createPullRequest(repoId, uid, `feature-${i}`, 'master', `PR ${i}`, 'desc');
    }
    // Merge first 5 (latest ids are highest numbers; listPullRequests sorts desc)
    const openList = listPullRequests(repoId); // sorted desc by id
    const latestFive = openList.slice(0,5);
    for (const pr of latestFive) {
      mergePullRequest(repoId, pr.id, `merge_${pr.id}`);
    }
    // Close next 3
    const refreshed = listPullRequests(repoId).filter(p=>p.status==='open');
    const nextThree = refreshed.slice(0,3);
    for (const pr of nextThree) closePullRequest(repoId, pr.id);

    const all = listPullRequests(repoId);
    const merged = all.filter(p=>p.status==='merged');
    const closed = all.filter(p=>p.status==='closed');
    const open = all.filter(p=>p.status==='open');
    expect(merged.length).toBe(5);
    expect(closed.length).toBe(3);
    expect(open.length).toBe(30 - 5 - 3);

    // Emulate route pagination (pageSize 10)
    function paginate(list: any[], page: number, pageSize: number) {
      const total = list.length; const pages = Math.max(1, Math.ceil(total/pageSize));
      const slice = total === 0 ? [] : list.slice((page-1)*pageSize, (page-1)*pageSize + pageSize);
      return { slice, total, pages };
    }
    const { slice: page1 } = paginate(open, 1, 10);
    const { slice: page2 } = paginate(open, 2, 10);
    expect(page1.length).toBeLessThanOrEqual(10);
    expect(page2.length).toBeLessThanOrEqual(10);
    // Ensure no overlap of PR ids between page1 and page2
    const ids1 = new Set(page1.map(p=>p.id));
    for (const pr of page2) expect(ids1.has(pr.id)).toBe(false);
  });
});
