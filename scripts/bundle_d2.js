import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const repoRoot = path.resolve(process.cwd());
const d2Dir = path.join(repoRoot, 'docs/deliverable2');
const screenshotsDir = path.join(d2Dir, 'screenshots');

function parseScalar(raw) {
  const s = raw.trim();
  if (s === '' || s === '""' || s === "''") return '';
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === '[]') return [];
  if (s === '{}') return {};
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).replace(/\\"/g, '"').replace(/\\n/g, '\n');
  }
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

function parseYaml(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const root = {};
  const stack = [{ indent: -1, container: root }];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const indent = line.search(/\S/);
    const trimmed = line.trim();

    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }
    const parent = stack[stack.length - 1].container;

    if (trimmed.startsWith('- ')) {
      const rest = trimmed.slice(2).trim();
      const colonIdx = rest.indexOf(':');
      if (colonIdx !== -1) {
        const obj = {};
        const key = rest.slice(0, colonIdx).trim();
        const val = rest.slice(colonIdx + 1).trim();
        obj[key] = parseScalar(val);
        parent.push(obj);
        stack.push({ indent: indent + 1, container: obj });
      } else {
        parent.push(parseScalar(rest));
      }
      continue;
    }

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    const val = trimmed.slice(colonIdx + 1).trim();

    if (val === '') {
      let nextTrimmed = '';
      for (let j = i + 1; j < lines.length; j++) {
        const t = lines[j].trim();
        if (t && !t.startsWith('#')) {
          nextTrimmed = t;
          break;
        }
      }
      const nextContainer = nextTrimmed.startsWith('- ') ? [] : {};
      parent[key] = nextContainer;
      stack.push({ indent, container: nextContainer });
    } else {
      parent[key] = parseScalar(val);
    }
  }
  return root;
}

function readRel(relPath) {
  const full = path.join(repoRoot, relPath);
  if (!fs.existsSync(full)) return `[Missing file: ${relPath}]`;
  return fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
}

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function inlineMd(text) {
  const codes = [];
  let s = escHtml(text).replace(/`([^`]+)`/g, (_, code) => {
    codes.push(`<code>${code}</code>`);
    return `\u0000C${codes.length - 1}\u0000`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  return s.replace(/\u0000C(\d+)\u0000/g, (_, idx) => codes[Number(idx)]);
}

function mdToHtml(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inCode = false;
  let codeLines = [];
  let inList = false;
  let inTable = false;
  let tableRows = [];

  const flushList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };
  const flushTable = () => {
    if (!inTable) return;
    const rows = tableRows.filter((r) => !/^\|\s*[-: ]+\|/.test(r.trim()));
    if (rows.length > 0) {
      out.push('<table>');
      rows.forEach((row, idx) => {
        const cells = row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
        const tag = idx === 0 ? 'th' : 'td';
        if (idx === 0) out.push('<thead>');
        if (idx === 1) out.push('<tbody>');
        out.push(`<tr>${cells.map((c) => `<${tag}>${inlineMd(c)}</${tag}>`).join('')}</tr>`);
        if (idx === 0) out.push('</thead>');
      });
      if (rows.length > 1) out.push('</tbody>');
      out.push('</table>');
    }
    inTable = false;
    tableRows = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      flushList();
      flushTable();
      if (!inCode) {
        inCode = true;
        codeLines = [];
      } else {
        out.push(`<pre><code>${escHtml(codeLines.join('\n'))}</code></pre>`);
        inCode = false;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }
    if (line.trim().startsWith('|')) {
      flushList();
      inTable = true;
      tableRows.push(line);
      continue;
    }
    flushTable();

    const hMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      flushList();
      const lvl = Math.min(4, hMatch[1].length + 1);
      out.push(`<h${lvl}>${inlineMd(hMatch[2])}</h${lvl}>`);
      continue;
    }
    if (/^---+$/.test(line.trim())) {
      flushList();
      out.push('<hr/>');
      continue;
    }
    const liMatch = line.match(/^\s*([-*]|\d+\.)\s+(.*)$/);
    if (liMatch) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${inlineMd(liMatch[2])}</li>`);
      continue;
    }
    flushList();
    if (line.trim() === '') continue;
    out.push(`<p>${inlineMd(line)}</p>`);
  }
  flushList();
  flushTable();
  return out.join('\n');
}

function renderScreenshotBlock(item) {
  const file = String(item.file || '').trim();
  if (file) {
    const resolved = path.resolve(screenshotsDir, file);
    if (resolved.startsWith(screenshotsDir + path.sep) && fs.existsSync(resolved)) {
      const ext = path.extname(resolved).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
      const b64 = fs.readFileSync(resolved).toString('base64');
      return `<div class="shot-card">
        <div class="shot-title">${escHtml(item.id)}: ${escHtml(item.title)}</div>
        <img src="data:${mime};base64,${b64}" alt="${escHtml(item.id)}" />
        <div class="shot-caption">${escHtml(item.caption)}</div>
      </div>`;
    }
  }
  return `<div class="placeholder-box"><strong>${escHtml(item.id)} — ${escHtml(item.title)}:</strong> ${escHtml(item.caption || `[รอภาพจริงจากผู้ใช้: ${item.id}]`)}</div>`;
}

function extractEnvNames() {
  const raw = readRel('.env.example');
  return raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => l.split('=')[0].trim());
}

function buildMarkdown(data, tocPages) {
  const m = data.metadata || {};
  const toc = tocPages || {
    'Part A': '—',
    'Part B': '—',
    'Part C': '—',
    'Part D': '—',
    'Part E': '—',
    Version: '—',
    Contrib: '—',
    'AI-Use': '—',
    Limits: '—',
  };

  const studentsMd = (m.students || [])
    .map((s) => `- **${s.name}** — Student ID: \`${s.student_id}\` — GitHub: \`${s.github}\``)
    .join('\n');

  const regRows = (data.part_a?.defect_and_change_register || [])
    .map(
      (r) =>
        `| \`${r.id}\` | ${r.source} | ${r.requirement} | ${r.decision} | ${r.status} | ${r.fixed_release} | ${r.retest_result} |`
    )
    .join('\n');

  const compRows = (data.part_b?.feature_completion || [])
    .map(
      (r) =>
        `| **${r.id}** (${r.name}) | ${r.ac_range} | ${r.dev_status} | ${r.checks_run} | ${r.result} | ${r.accepted_release} |`
    )
    .join('\n');

  const chainMd = (data.part_b?.issue_pr_chains || [])
    .map((c) => `- **${c.chain}:** ${c.scope}\n  - **Reviewer Comment:** ${c.reviewer_comment}`)
    .join('\n');

  const s3Rows = (data.part_c?.sprint3_status_table || [])
    .map(
      (r) =>
        `| **${r.feature}** | ${r.planned} | ${r.in_progress} | ${r.implemented} | ${r.tested} | ${r.accepted} |`
    )
    .join('\n');

  const remRows = (data.part_c?.remaining_plan_before_dec13 || [])
    .map((r) => `| **${r.item}** | ${r.owner} | ${r.dependency} | ${r.next_action} | ${r.target_date} |`)
    .join('\n');

  const f05TestSnippet = readRel('server/tests/f05-cancellation.test.ts')
    .split('\n')
    .slice(174, 240)
    .join('\n');

  const envNames = extractEnvNames().map((e) => `\`${e}\``).join(', ');

  return {
    headerHtml: `
      <div class="doc-header">
        <div class="course-tag">${escHtml(m.course)}</div>
        <h1>Project Deliverable 2 — Sprint 2 Increment, Sprint 3 Progress & Baseline Report</h1>
        <div class="meta-grid">
          <div><strong>Team:</strong> ${escHtml(m.team_name)}</div>
          <div><strong>Theme:</strong> ${escHtml(m.theme)}</div>
          <div><strong>Repository:</strong> ${escHtml(m.repo_url)}</div>
          <div><strong>Submitted Staging Commit:</strong> <code>${escHtml(m.submitted_staging_commit)}</code></div>
          <div><strong>Deployed Main Commit / Tag:</strong> <code>${escHtml(m.deployed_main_commit)}</code> / <code>${escHtml(m.deployed_tag)}</code></div>
          <div><strong>Live Cloud Run URL & Revision:</strong> ${escHtml(m.deployed_url)} (<code>${escHtml(m.deployed_revision)}</code>, run <code>${escHtml(m.deploy_run_id)}</code>)</div>
        </div>
      </div>
    `,
    bodyMd: `
## Team & Contents Table

${studentsMd}

### Contents Table (Auto-Generated Page Numbers)

| Section | Title | Page | Evidence IDs |
|---|---|---:|---|
| **Part A** | Sprint 1 Verification & Defect/Change Register (Lab 5–7) | p. ${toc['Part A']} | \`LAB5-*\`, \`LAB6-*\`, \`LAB7-*\` |
| **Part B** | Sprint 2 Contracts, Completion, TDD Evidence & Screenshots | p. ${toc['Part B']} | \`F-05\`, \`F-06\`, \`F-07\`, \`D2-EXEC-*\` |
| **Part C** | Sprint 3 Contracts, Current Status & Remaining Plan (Before 13 Dec) | p. ${toc['Part C']} | \`F-08\`, \`F-09\` |
| **Part D** | Current SRS, Feature Inventory, System SDS & Traceability Matrix | p. ${toc['Part D']} | \`FR-01\`–\`11\`, \`BR-01\`–\`07\`, \`NFR-01\`–\`05\` |
| **Part E** | Build, Regression, Deployment Summary, Setup & Readiness Plan | p. ${toc['Part E']} | \`53 server + 7 client\` |
| **Version** | Version Traceability Table | p. ${toc.Version} | — |
| **Contrib** | Team Contribution Table (GitHub History) | p. ${toc.Contrib} | — |
| **AI-Use** | AI-Use Declaration | p. ${toc['AI-Use']} | — |
| **Limits** | Known Limitations & Unresolved Gaps | p. ${toc.Limits} | — |

<div class="page-break"></div>

# Part A — Sprint 1 Baseline & Defect / Change Register

- **Sprint 1 Baseline Tag / Deployed Release:** \`${m.deployed_tag}\` / \`${m.deployed_main_commit}\` (\`${m.deployed_revision}\` at ${m.deployed_url})
- **Sprint 1 Journey Verification on Submitted Build:** ${data.part_a?.sprint1_journey_on_submitted_build}

### Defect & Change Register (Lab 5 – Lab 7)

| ID | Source | Requirement | Decision | Status | Fixed Release | Retest Result |
|---|---|---|---|---|---|---|
${regRows}

---

# Part B — Sprint 2 Engineering Contracts, Completion & TDD Evidence

## B.1 Sprint 2 Feature Completion Matrix

| Feature | AC Coverage | Development Status | Checks Run | Result | Accepted Release |
|---|---|---|---|---|---|
${compRows}

## B.2 Issue-to-PR Chains & Teammate Reviews

${chainMd}

## B.3 Sample Automated Tests (Domain/Concurrency & Authorization)

\`\`\`typescript
// Excerpt from server/tests/f05-cancellation.test.ts (TEST-F05-05 & TEST-F05-06)
${f05TestSnippet}
\`\`\`

## B.4 Raw TDD Evidence Logs (RED -> GREEN)

### F-05 & F-06 RED Evidence (\`572ee1f\`)
\`\`\`text
${readRel('docs/evidence/f-05-red.txt').split('\n').slice(-22).join('\n')}
\`\`\`

### F-05 & F-06 GREEN Evidence (\`8be2a89\`)
\`\`\`text
${readRel('docs/evidence/f-05-green.txt').split('\n').slice(-20).join('\n')}
\`\`\`

### F-07 RED -> GREEN Evidence (\`f931d08\` -> \`148624c\`)
\`\`\`text
${readRel('docs/evidence/f-07-red.txt').split('\n').slice(-14).join('\n')}
---
${readRel('docs/evidence/f-07-green.txt').split('\n').slice(-22).join('\n')}
\`\`\`

## B.5 Program Screenshots & API Evidence

${(data.part_b?.screenshots || []).map((s) => `<!--SHOT:${s.id}-->`).join('\n')}

## B.6 Full Sprint 2 Feature Contracts (Verbatim)

${readRel('docs/sprints/sprint-2/f-05-registration-cancellation.md')}

---

${readRel('docs/sprints/sprint-2/f-06-registration-deadline.md')}

---

${readRel('docs/sprints/sprint-2/f-07-event-edit-close-filter.md')}

---

# Part C — Sprint 3 Progress & Remaining Plan (Before 13 Dec 2026)

## C.1 Sprint 3 Feature Status Breakdown

| Feature | Planned (Contract/STS) | In Progress | Implemented | Tested | Accepted |
|---|---|---|---|---|---|
${s3Rows}

## C.2 Remaining Work Plan Before 13 Dec 2026

| Item / Feature | Owner | Dependency | Next Action | Target Date |
|---|---|---|---|---|
${remRows}

## C.3 Full Sprint 3 Feature Contracts (Verbatim)

${readRel('docs/sprints/sprint-3/f-08-attendance-checkin.md')}

---

${readRel('docs/sprints/sprint-3/f-09-attendance-summary.md')}

---

# Part D — Current Baseline Documents (Verbatim)

${readRel('docs/srs.md')}

---

${readRel('docs/features.md')}

---

${readRel('docs/system-sds.md')}

---

${readRel('docs/traceability.md')}

---

# Part E — Build, Regression, Deployment & Setup Summary

## E.1 Build, Regression & Cross-Feature Verification (\`staging\` \`${m.submitted_staging_commit}\`)
- **Command:** \`cd server && npm run build && npm test && cd ../client && npm run build && npm test\`
- **Server Result:** \`8 passed (8)\`, \`53 passed (53)\`, \`0 failed\`, \`0 skipped\` (33 Sprint 1 regression tests + 4 Lab 7 \`BR-05 v2.0\` + 5 \`F-06\` + 6 \`F-05\` + 5 \`F-07\` tests)
- **Client Result:** \`2 passed (2)\`, \`7 passed (7)\`, \`0 failed\`, \`0 skipped\` + \`vite build\` succeeded
- **Cross-Feature Regression Checked:** Cancellation seat release under \`FOR UPDATE\` (\`TEST-F05-05\`), re-registration under \`AD-05\` partial index (\`TEST-F05-04\`), organizer roster exclusion of \`CANCELLED\` rows (\`TEST-F05-01\`), deadline enforcement across register & cancel (\`TEST-F06-03\`, \`TEST-F06-04\`), \`CLOSED\` event rejection on register/edit/re-close while preserving \`DRAFT\` invisibility (\`TEST-F07-03\`, \`TEST-F07-05\`), and \`BR-05 v2.0\` schedule-overlap serialization (\`TEST-F03-08..11\`).

## E.2 Cloud Run Deployment & Smoke Status
- **Production (\`main\`):** ${data.part_e?.live_smoke_on_main}
- **Staging (\`staging\`):** ${data.part_e?.staging_deploy_status}

## E.3 Reproducible Setup & Operations Summary
- **Dependencies:** Node.js 20+, PostgreSQL 16, Prisma ORM v5, React 18 + Vite, Docker.
- **Environment Variable Names (\`.env.example\`, placeholders only):** ${envNames}
- **Local Build/Run/Test Commands:** \`docker compose up -d db\`, \`cd server && npx prisma migrate deploy && npm run prisma:seed && npm test\`, \`cd client && npm run build && npm test\`.
- **Cloud Run Deploy:** \`.github/workflows/deploy.yml\` (Workload Identity Federation + Secret Manager + \`prisma migrate deploy\`).

---

## Version Traceability Table

| Version / Stage | Commit / Tag | Branch | Notes |
|---|---|---|---|
| Sprint 1 Baseline | \`v1.0.0-sprint1\` (\`2d36196\`) | \`main\` | Deliverable 1 baseline |
| Lab 5 Live Deploy | \`e6aad26\` (PR #40) | \`main\` | \`sdb3eb069-00002-mct\` (Deploy run \`45018492877\`) |
| D2 Contracts | \`4fc935e\` / \`7a2f85c\` (PR #43) | \`staging\` | Approved Sprint 2 & 3 contracts (\`F-05\`–\`F-09\`) |
| D2 Code Increment 1 | \`572ee1f\` (RED) -> \`8be2a89\` (GREEN) -> \`ae56db0\` (PR #45) | \`staging\` | \`F-06\` + \`F-05\` + \`AD-05\` partial unique index |
| D2 Code Increment 2 | \`f931d08\` (RED) -> \`148624c\` (GREEN) -> \`6eecb57\` (PR #51) | \`staging\` | \`F-07\` event edit, \`CLOSED\` status, search/filter (Sprint 2 100%) |
| Lab 7 CR (\`BR-05 v2.0\`) | \`9a4f282\` (PR #47) | \`staging\` | Schedule-overlap prevention (\`[startAt, endAt)\`, \`User->Event\` lock) |
| D2 Part D + Bundler | \`063d9e5\` (PR #49) | \`staging\` | Part D baseline docs + automated PDF generator |

## Team Contribution Table

| Member | Authored | Reviewed / Merged |
|---|---|---|
| Pimchaya Suprateravarnit (\`@pimchayasupr-hash\`) | PRs #2–#14, #24–#26, #32–#34, #36, #37, #40, #43, #45, #49, #51 | Approved PRs #16–#18, #38, #39, #47; Merged PR #49 |
| Suphattra Kongsiriphat (\`@supa-gif173\`) | PRs #16–#19, #38, #39, #47 (Lab 7) | Approved & Merged PRs #43, #45, #51; Approved PR #49 |

## AI-Use Declaration

- **User Confirmation:** ${data.ai_use?.declaration}
- **Verified By:** ${data.ai_use?.verified_by}

## Known Limitations

1. **Unimplemented Planned Features:** \`F-08\`–\`F-09\` (Sprint 3) have approved contracts (\`PR #43\`) but are **not yet implemented or tested** on \`staging\` (\`063d9e5\`); Sprint 2 (\`F-05\`–\`F-07\`) and Lab 7 (\`BR-05 v2.0\`) are complete on \`staging\`.
2. **Staging vs. Main Separation:** Sprint 2 (\`F-05\`, \`F-06\`, \`F-07\`) and Lab 7 (\`BR-05 v2.0\`) are merged on \`staging\` (\`063d9e5\`) and verified on local PostgreSQL 16 (\`53 server + 7 client tests\`), while \`main\` remains at \`e6aad26\` until Lab 6 UAT completes and a Release PR is approved.
3. **Runtime Scope of Live Evidence (\`D2-EXEC-01\`–\`03\`) & Open External Dependencies:** Screenshots \`d2-exec-01.png\`–\`d2-exec-03.png\` were captured against \`staging\` (\`063d9e5\`) running locally with PostgreSQL 16 (\`http://localhost:3080\`) because Cloud Run \`main\` (\`e6aad26\`) does not yet include Sprint 2. Lab 6 incoming partner UAT from Team "พวกพี่ชอบบิด" and Lab 5 resubmission confirmation remain open external items.
`,
  };
}

function detectPageNumbers(pdfPath) {
  const txt = execFileSync('pdftotext', [pdfPath, '-'], { encoding: 'utf8' });
  const pages = txt.split('\f');
  const targets = {
    'Part A': /^Part A — Sprint 1 Baseline/m,
    'Part B': /^Part B — Sprint 2 Engineering Contracts/m,
    'Part C': /^Part C — Sprint 3 Progress/m,
    'Part D': /^Part D — Current Baseline Documents/m,
    'Part E': /^Part E — Build, Regression, Deployment/m,
    Version: /^Version Traceability Table$/m,
    Contrib: /^Team Contribution Table$/m,
    'AI-Use': /^AI-Use Declaration$/m,
    Limits: /^Known Limitations$/m,
  };
  const found = {};
  for (const [k, rx] of Object.entries(targets)) {
    found[k] = '—';
    const startPage = k === 'Limits' ? Math.max(1, Number(found['AI-Use'] || 2) - 1) : 1;
    for (let i = startPage; i < pages.length; i++) {
      if (rx.test(pages[i])) {
        found[k] = String(i + 1);
        break;
      }
    }
  }
  return found;
}

function findChrome() {
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ];
  return candidates.find((c) => fs.existsSync(c));
}

function renderHtml(data, tocPages, missingCount) {
  const { headerHtml, bodyMd } = buildMarkdown(data, tocPages);
  let bodyHtml = mdToHtml(bodyMd).replace('<p>&lt;div class="page-break"&gt;&lt;/div&gt;</p>', '<div style="page-break-before: always;"></div>');
  for (const shot of data.part_b?.screenshots || []) {
    bodyHtml = bodyHtml.replace(
      `<p>&lt;!--SHOT:${escHtml(shot.id)}--&gt;</p>`,
      renderScreenshotBlock(shot)
    );
    bodyHtml = bodyHtml.replace(`<!--SHOT:${shot.id}-->`, renderScreenshotBlock(shot));
  }

  const banner =
    missingCount > 0
      ? `<div class="draft-banner"><strong>Status: Draft — ยังไม่พร้อมส่ง</strong> (เหลือช่องรอข้อมูลจริง ${missingCount} ช่อง; แถบนี้จะหายไปอัตโนมัติเมื่อกรอกข้อมูลครบและผ่านการตรวจสอบ)</div>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Deliverable 2 Report</title>
<style>
  @page { size: A4; margin: 16mm 14mm 18mm 14mm; }
  body { font-family: "Sarabun", "TH Sarabun New", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 10.5pt; line-height: 1.45; color: #1f2937; }
  .draft-banner { background: #fef3c7; border: 1px solid #f59e0b; color: #92400e; padding: 8px 12px; border-radius: 6px; margin-bottom: 12px; font-size: 10pt; }
  .doc-header { border-left: 4px solid #ea580c; padding-left: 12px; margin-bottom: 14px; }
  .course-tag { color: #ea580c; font-weight: 700; font-size: 9.5pt; }
  h1 { font-size: 16pt; color: #111827; margin: 14px 0 8px; page-break-after: avoid; }
  h2 { font-size: 13pt; color: #1e293b; margin: 12px 0 6px; border-bottom: 1px solid #e5e7eb; padding-bottom: 2px; page-break-after: avoid; }
  h3 { font-size: 11pt; color: #334155; margin: 10px 0 4px; page-break-after: avoid; }
  .meta-grid { display: grid; grid-template-columns: 1fr; gap: 3px; font-size: 9.5pt; background: #f8fafc; padding: 8px 10px; border-radius: 6px; border: 1px solid #e2e8f0; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; font-size: 9pt; table-layout: fixed; word-wrap: break-word; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 700; }
  code { background: #f1f5f9; padding: 1px 4px; border-radius: 3px; font-size: 8.8pt; font-family: ui-monospace, Menlo, monospace; }
  pre { background: #0f172a; color: #f8fafc; padding: 8px 10px; border-radius: 6px; overflow-x: auto; font-size: 8.2pt; line-height: 1.35; white-space: pre-wrap; word-break: break-word; }
  pre code { background: transparent; padding: 0; color: inherit; }
  ul { margin: 4px 0 8px 18px; padding: 0; }
  .placeholder-box { border: 1.5px dashed #f59e0b; background: #fffbeb; padding: 10px 12px; border-radius: 6px; margin: 8px 0; color: #92400e; }
  .shot-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; margin: 10px 0; page-break-inside: avoid; }
  .shot-card img { max-width: 100%; height: auto; display: block; margin: 6px 0; border: 1px solid #e2e8f0; }
  .shot-title { font-weight: 700; font-size: 9.5pt; }
  .shot-caption { font-size: 8.8pt; color: #475569; }
</style>
</head>
<body>
${banner}
${headerHtml}
${bodyHtml}
</body>
</html>`;
}

function main() {
  const checkOnly = process.argv.includes('--check-only');
  const yamlPath = path.join(d2Dir, 'results.yaml');
  const data = parseYaml(fs.readFileSync(yamlPath, 'utf8'));

  // Count [รอ...] placeholders across non-comment lines of results.yaml
  const rawYaml = fs
    .readFileSync(yamlPath, 'utf8')
    .split('\n')
    .filter((l) => !l.trim().startsWith('#'))
    .join('\n');
  const missingMatches = rawYaml.match(/\[รอ[^\]]*\]/g) || [];
  const missingCount = missingMatches.length;

  // Validate no premature "done" on unimplemented features
  const badDone = (data.part_c?.sprint3_status_table || []).some(
    (r) => String(r.implemented).toLowerCase() === 'done' && String(r.tested).startsWith('No')
  );
  if (badDone) {
    console.error('ERROR: Found "done" status without test evidence.');
    process.exit(1);
  }

  if (checkOnly) {
    console.log(`Check-only: Missing [รอ...] fields = ${missingCount}`);
    if (missingCount > 0) process.exit(1);
    console.log('READY');
    return;
  }

  const chrome = findChrome();
  if (!chrome) {
    console.error('Chrome/Chromium not found for headless PDF generation.');
    process.exit(1);
  }

  const htmlPath = path.join(d2Dir, 'deliverable_2_full_submission.html');
  const pdfPath = path.join(d2Dir, data.pdf_filename || 'deliverable_2_sec131_ยอดนักบิด.pdf');

  // Pass 1: render to detect real page numbers
  fs.writeFileSync(htmlPath, renderHtml(data, null, missingCount));
  execFileSync(chrome, [
    '--headless',
    '--disable-gpu',
    '--no-sandbox',
    `--print-to-pdf=${pdfPath}`,
    '--no-pdf-header-footer',
    `file://${htmlPath}`,
  ]);

  const tocPages = detectPageNumbers(pdfPath);

  // Pass 2: render final HTML + PDF with real TOC page numbers
  fs.writeFileSync(htmlPath, renderHtml(data, tocPages, missingCount));
  execFileSync(chrome, [
    '--headless',
    '--disable-gpu',
    '--no-sandbox',
    `--print-to-pdf=${pdfPath}`,
    '--no-pdf-header-footer',
    `file://${htmlPath}`,
  ]);

  console.log(`Generated HTML: ${htmlPath}`);
  console.log(`Generated PDF : ${pdfPath}`);
  console.log(`Detected TOC pages: ${JSON.stringify(tocPages)}`);
  console.log(`Readiness Check: ${missingCount === 0 ? 'READY (พร้อมส่ง)' : `NOT READY (เหลือ [รอ...] ${missingCount} ช่อง)`}`);
}

main();
