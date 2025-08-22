// Diff utilities (simplified) – tree diffing TBD

#[derive(Debug, serde::Serialize)]
pub struct FileChange { pub path: String, pub kind: String }

#[derive(Debug, serde::Serialize, Clone)]
pub struct TextHunk { pub a_start: usize, pub a_lines: usize, pub b_start: usize, pub b_lines: usize, pub lines: Vec<String> }

pub fn diff_text(a: &str, b: &str) -> Vec<TextHunk> { // Myers diff producing single raw hunk (full sequence)
    if a == b { return vec![]; }
    let a_lines: Vec<&str> = a.split('\n').collect();
    let b_lines: Vec<&str> = b.split('\n').collect();
    let n = a_lines.len();
    let m = b_lines.len();
    // Myers O(ND) algorithm
    let max = n + m;
    let mut v: Vec<isize> = vec![0; 2*max + 1];
    let offset = max as isize;
    #[derive(Clone)]
    struct Trace { v: Vec<isize> }
    let mut trace: Vec<Trace> = Vec::new();
    'outer: for d in 0..=max {
        let mut v_d = v.clone();
        for k in (-(d as isize)..=(d as isize)).step_by(2) {
            let (mut x, _y): (isize, isize); // _y placeholder to mirror previous tuple structure
            if k == -(d as isize) || (k != d as isize && v[(k - 1 + offset) as usize] < v[(k + 1 + offset) as usize]) {
                x = v[(k + 1 + offset) as usize];
            } else {
                x = v[(k - 1 + offset) as usize] + 1;
            }
            let mut y = x - k;
            while (x as usize) < n && (y as usize) < m && a_lines[x as usize] == b_lines[y as usize] { x += 1; y += 1; }
            v_d[(k + offset) as usize] = x;
            if (x as usize) >= n && (y as usize) >= m { trace.push(Trace{v:v_d}); break 'outer; }
        }
    trace.push(Trace { v: v_d.clone() });
    v = v_d;
    }
    // Backtrack to build edits
    enum Edit<'a> { Match(&'a str), Delete(&'a str), Insert(&'a str) }
    let mut edits: Vec<Edit> = Vec::new();
    let mut x = n as isize; let mut y = m as isize;
    for (d_rev, tr) in trace.iter().enumerate().rev() { // reverse order
        let d = d_rev; if d==0 { break; }
        let k = x - y;
        let prev_k = if k == -(d as isize) || (k != d as isize as isize && tr.v[(k - 1 + offset) as usize] < tr.v[(k + 1 + offset) as usize]) { k + 1 } else { k - 1 };
        let prev_x = tr.v[(prev_k + offset) as usize];
        let prev_y = prev_x - prev_k;
        while x > prev_x && y > prev_y { // diagonal (match)
            edits.push(Edit::Match(a_lines[(x-1) as usize]));
            x -= 1; y -= 1;
        }
        if x == prev_x { // insertion
            edits.push(Edit::Insert(b_lines[(y-1) as usize]));
            y -= 1;
        } else { // deletion
            edits.push(Edit::Delete(a_lines[(x-1) as usize]));
            x -= 1;
        }
    }
    while x>0 && y>0 { edits.push(Edit::Match(a_lines[(x-1) as usize])); x-=1; y-=1; }
    while x>0 { edits.push(Edit::Delete(a_lines[(x-1) as usize])); x-=1; }
    while y>0 { edits.push(Edit::Insert(b_lines[(y-1) as usize])); y-=1; }
    edits.reverse();
    // Convert to diff lines with prefixes. We produce space-prefixed lines for matches.
    let mut lines: Vec<String> = Vec::new();
    for e in edits { match e { Edit::Match(t)=> lines.push(format!(" {}", t)), Edit::Delete(t)=> lines.push(format!("-{}", t)), Edit::Insert(t)=> lines.push(format!("+{}", t)), } }
    vec![TextHunk { a_start:1, a_lines:n, b_start:1, b_lines:m, lines }]
}

pub fn compress_hunks(hunks: &[TextHunk], context: usize) -> Vec<TextHunk> {
    if context >= usize::MAX / 2 { return hunks.to_vec(); }
    let mut out: Vec<TextHunk> = Vec::new();
    for h in hunks {
        if context == 0 { // Only include changed lines, collapsed into a single hunk
            let filtered: Vec<String> = h.lines.iter().filter(|l| l.starts_with('+') || l.starts_with('-')).cloned().collect();
            if filtered.is_empty() { continue; }
            out.push(TextHunk { a_start: h.a_start, a_lines: h.a_lines, b_start: h.b_start, b_lines: h.b_lines, lines: filtered });
            continue;
        }
        // Build mapping of diff line index -> (a_line_before, b_line_before)
        #[derive(Clone, Copy)] struct LineInfo { a_line: usize, b_line: usize } // 1-based line numbers before applying this diff line
        let mut infos: Vec<LineInfo> = Vec::with_capacity(h.lines.len());
        let mut a_line = h.a_start; // current line numbers (next untouched line number in original sequences)
        let mut b_line = h.b_start;
        for line in &h.lines {
            infos.push(LineInfo { a_line, b_line });
            match line.chars().next().unwrap_or(' ') {
                ' ' => { a_line += 1; b_line += 1; }
                '-' => { a_line += 1; }
                '+' => { b_line += 1; }
                _ => {}
            }
        }
        // Identify change indices
    let change_idxs: Vec<usize> = h.lines.iter().enumerate().filter(|(_, l)| l.starts_with('+') || l.starts_with('-')).map(|(i, _)| i).collect();
        if change_idxs.is_empty() { continue; }
        // Merge into hunks with given context
        let last_idx = h.lines.len() - 1;
        let mut i = 0;
        while i < change_idxs.len() {
            let first_change = change_idxs[i];
            let hunk_start = first_change.saturating_sub(context);
            let mut hunk_end = (first_change + context).min(last_idx);
            let mut j = i + 1;
            while j < change_idxs.len() {
                let next_change = change_idxs[j];
                if next_change <= hunk_end + context { // merge
                    hunk_end = (next_change + context).min(last_idx);
                    j += 1;
                } else { break; }
            }
            // Build sub-hunk lines slice
            let slice = &h.lines[hunk_start..=hunk_end];
            // Compute a_start/b_start from first line info
            let a_start_sub = infos[hunk_start].a_line;
            let b_start_sub = infos[hunk_start].b_line;
            // Count a_lines and b_lines inside slice by simulating
            let mut a_consumed = 0usize; let mut b_consumed = 0usize;
            for line in slice {
                match line.chars().next().unwrap_or(' ') {
                    ' ' => { a_consumed += 1; b_consumed += 1; }
                    '-' => { a_consumed += 1; }
                    '+' => { b_consumed += 1; }
                    _ => {}
                }
            }
            out.push(TextHunk { a_start: a_start_sub, a_lines: a_consumed, b_start: b_start_sub, b_lines: b_consumed, lines: slice.to_vec() });
            i = j;
        }
    }
    out
}

// Tree diff: given maps of path->(type,id) produce FileChange list (added/modified/deleted)
pub fn diff_flat_maps(
    a: &std::collections::HashMap<String,(String,String)>,
    b: &std::collections::HashMap<String,(String,String)>
) -> Vec<FileChange> {
    let mut changes = Vec::new();
    for (path, (_typ,id_a)) in a.iter() {
        match b.get(path) {
            None => changes.push(FileChange{ path: path.clone(), kind: "deleted".into()}),
            Some((_t2,id_b)) if id_b != id_a => changes.push(FileChange{ path: path.clone(), kind: "modified".into()}),
            _ => {}
        }
    }
    for (path, _) in b.iter() { if !a.contains_key(path) { changes.push(FileChange{ path: path.clone(), kind: "added".into() }); } }
    changes.sort_by(|x,y| x.path.cmp(&y.path));
    changes
}

#[cfg(test)]
mod tests {
    use super::*;

    // helper removed (unused)

    #[test]
    fn multi_block_context_zero() {
        let a = "a\nkeep\nX1\nX2\nmid\nY1\nY2\nend\n";
        let b = "a\nkeep\nX1_mod\nX2\nmid\nY1\nY2_mod\nend\n";
        let hunks = diff_text(a,b);
        assert_eq!(hunks.len(),1); // raw single hunk
        let comp = compress_hunks(&hunks,0);
        assert_eq!(comp.len(),1);
        // Only +/- lines present
        assert!(comp[0].lines.iter().all(|l| l.starts_with('+')||l.starts_with('-')));
    }

    #[test]
    fn multi_block_small_context_splits() {
        let a = "h1\nA1\nA2\nkeep1\nB1\nB2\nkeep2\nC1\nC2\n";
        let b = "h1\nA1x\nA2\nkeep1\nB1\nB2x\nkeep2\nC1\nC2x\n";
        let base = diff_text(a,b);
        let comp = compress_hunks(&base,1); // expect separate hunks for A,B,C changes
        assert!(comp.len() >= 2); // depending on spacing might be 3
        // Ensure each hunk contains at least one changed line
        for h in &comp { assert!(h.lines.iter().any(|l| l.starts_with('+')||l.starts_with('-'))); }
    }
}
