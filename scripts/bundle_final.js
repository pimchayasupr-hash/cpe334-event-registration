import fs from 'node:fs';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const repoRoot = path.resolve(process.cwd());
const finalDir = path.join(repoRoot, 'docs/final-delivery');
const screenshotsDir = path.join(finalDir, 'screenshots');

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
      const isQuoted = (rest.startsWith('"') && rest.endsWith('"')) || (rest.startsWith("'") && rest.endsWith("'"));
      const colonIdx = isQuoted ? -1 : rest.indexOf(':');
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

function sanitizeLog(txt) {
  return String(txt ?? '')
    .replace(/\x1b\[[0-9;]*m/g, '')
    .replace(/\[3[0-9]m|\[39m|\[0m/g, '')
    .replace(/(?:\/Users\/[^\s]+|[A-Za-z]:\/Users\/[^\s]+)\/server/g, '<repo>/server')
    .replace(/(?:\/Users\/[^\s]+|[A-Za-z]:\/Users\/[^\s]+)\/client/g, '<repo>/client')
    .replace(/\/Users\/[^\s]+/g, '<local-path>')
    .replace(/[A-Za-z]:\/Users\/[^\s]+/g, '<local-path>');
}

function readLines(relPath, startLine, endLine) {
  const txt = readRel(relPath);
  return txt.split('\n').slice(startLine - 1, endLine).join('\n');
}

function tailLines(relPath, count = 24) {
  const txt = sanitizeLog(readRel(relPath));
  const lines = txt.split('\n');
  return lines.slice(Math.max(0, lines.length - count)).join('\n').trim();
}

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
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
    if (/^\s*\|.*\|\s*$/.test(line)) {
      flushList();
      inTable = true;
      tableRows.push(line);
      continue;
    }
    flushTable();

    if (/^\s*---+\s*$/.test(line)) {
      flushList();
      out.push('<hr/>');
      continue;
    }
    const hMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      flushList();
      const lvl = hMatch[1].length;
      out.push(`<h${lvl}>${inlineMd(hMatch[2])}</h${lvl}>`);
      continue;
    }
    const ulMatch = line.match(/^\s*[-*]\s+(.*)$/);
    const olMatch = line.match(/^\s*\d+\.\s+(.*)$/);
    if (ulMatch || olMatch) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${inlineMd((ulMatch || olMatch)[1])}</li>`);
      continue;
    }
    flushList();
    if (!line.trim()) continue;
    out.push(`<p>${inlineMd(line)}</p>`);
  }
  flushList();
  flushTable();
  return out.join('\n');
}

function renderScreenshotBlock(shot) {
  const full = shot.file ? path.join(screenshotsDir, shot.file) : '';
  if (shot.file && fs.existsSync(full)) {
    const ext = path.extname(full).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
    const b64 = fs.readFileSync(full).toString('base64');
    return `<div class="shot-card">
      <div class="shot-title">${escHtml(shot.id)}: ${escHtml(shot.title)}</div>
      <div class="shot-meta"><strong>Feature/AC:</strong> ${escHtml(shot.feature_ac)} | <strong>Role:</strong> ${escHtml(shot.role)} | <strong>Version:</strong> ${escHtml(shot.version)}</div>
      <img src="data:${ext};base64,${b64}" alt="${escHtml(shot.id)}" />
      <div class="shot-caption">${escHtml(shot.caption)}</div>
    </div>`;
  }
  return `<div class="placeholder-box">
    <strong>${escHtml(shot.id)}: ${escHtml(shot.title)}</strong><br/>
    <span><strong>Feature/AC:</strong> ${escHtml(shot.feature_ac)} | <strong>Role:</strong> ${escHtml(shot.role)} | <strong>Version:</strong> ${escHtml(shot.version)}</span><br/>
    <span>${escHtml(shot.caption)}</span>
  </div>`;
}

function buildMarkdown(data, tocPages) {
  const p = (k) => (tocPages && tocPages[k] ? `p. ${tocPages[k]}` : 'p. ?');
  const r = data.release || {};
  const t = data.team || {};

  const headerHtml = `<div class="doc-header">
    <div class="course-tag">CPE 334 Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)</div>
    <h1>Final Project Delivery — Complete Integrated &amp; Verified Product Release</h1>
    <div class="meta-grid">
      <div><strong>Team:</strong> ${escHtml(t.name)}</div>
      <div><strong>Theme:</strong> Theme 3 — Event Registration and Attendance System (KMUTT Faculty Workshops &amp; Seminars)</div>
      <div><strong>Repository:</strong> ${escHtml(r.repo_url)}</div>
      <div><strong>Final Main Commit / Tag:</strong> <code>${escHtml(r.final_main_commit)}</code> | <code>${escHtml(r.final_tag)}</code></div>
      <div><strong>Current Staging Integration:</strong> <code>${escHtml(r.staging_commit)}</code></div>
      <div><strong>Deployed Cloud Run URL &amp; Revision:</strong> ${escHtml(r.deployed_url)} (<code>${escHtml(r.deployed_revision)}</code>, Deploy run <code>${escHtml(r.deploy_run_id)}</code>)</div>
    </div>
  </div>`;

  const featureRows = (data.part_a?.feature_completion || [])
    .map((f) => `| **${f.id}** | ${f.name} | ${f.sprint} | \`${f.reqs}\` | ${f.status} | ${f.verification} |`)
    .join('\n');

  const shotSlots = (data.part_a?.screenshots || [])
    .map((s) => `<!--SHOT:${s.id}-->`)
    .join('\n\n');

  const releaseRows = (data.part_b?.release_history || [])
    .map((x) => `| ${x.stage} | \`${x.commit_tag}\` | \`${x.branch}\` | ${x.pr} | ${x.date} | ${x.summary} |`)
    .join('\n');

  const chainBlocks = (data.part_b?.selected_chains || [])
    .map(
      (c) => `### ${c.label}
- **Issue:** ${c.issue}
- **Branch / Flow:** \`${c.branch}\`
- **PR(s):** ${c.prs}
- **Author:** ${c.author}
- **Reviewer:** ${c.reviewer}
- **TDD & Substantive Review Evidence:** ${c.tdd_and_review}`
    )
    .join('\n\n');

  const uatRows = (data.part_d?.uat_records || [])
    .map((u) => `| **${u.id}** | ${u.scope} | ${u.tester} | ${u.version} | ${u.result} |`)
    .join('\n');

  const defectRows = (data.part_d?.defect_register || [])
    .map((d) => `| **${d.id}** | ${d.severity} | ${d.affected} | ${d.status} | ${d.fix_retest} |`)
    .join('\n');

  const tsRows = (data.part_e?.timestamps || [])
    .map((ts) => `| **${ts.segment}** | ${ts.time} | ${ts.content} |`)
    .join('\n');

  const excerptDomain = readLines('server/tests/f05-cancellation.test.ts', 161, 182);
  const excerptAccess = readLines('server/tests/f08-attendance-checkin.test.ts', 202, 219);

  const f05RedHeader = sanitizeLog(readLines('docs/evidence/f-05-red.txt', 1, 19));
  const f05RedSummary = sanitizeLog(readLines('docs/evidence/f-05-red.txt', 135, 140));
  const tddF05Red = `${f05RedHeader}\n...\n${f05RedSummary}`;
  const tddF06RedSummary = sanitizeLog(tailLines('docs/evidence/f-06-red.txt', 6));
  const tddF05Green = sanitizeLog(readLines('docs/evidence/f-05-green.txt', 1, 29));
  const tddF08Red = tailLines('docs/evidence/f-08-red.txt', 14);
  const tddF08Green = tailLines('docs/evidence/f-08-green.txt', 10);
  const tddF09Red = tailLines('docs/evidence/f-09-red.txt', 12);
  const tddF09Green = tailLines('docs/evidence/f-09-green.txt', 10);

  const aiPimchayaBullets = (data.ai_use?.pimchaya_tools || [])
    .map((item) => `- **Pimchaya (\`@pimchayasupr-hash\`):** ${item}`)
    .join('\n');

  const srsMd = readRel('docs/srs.md');
  const featuresMd = readRel('docs/features.md');
  const sdsMd = readRel('docs/system-sds.md');
  const traceMd = readRel('docs/traceability.md');

  const contracts = [
    'docs/sprints/sprint-1/f-01-auth-session.md',
    'docs/sprints/sprint-1/f-02-event-management.md',
    'docs/sprints/sprint-1/f-03-registration-concurrency.md',
    'docs/sprints/sprint-1/f-04-organizer-roster.md',
    'docs/sprints/sprint-2/f-05-registration-cancellation.md',
    'docs/sprints/sprint-2/f-06-registration-deadline.md',
    'docs/sprints/sprint-2/f-07-event-edit-close-filter.md',
    'docs/sprints/sprint-3/f-08-attendance-checkin.md',
    'docs/sprints/sprint-3/f-09-attendance-summary.md',
  ]
    .map((fp) => readRel(fp))
    .join('\n\n---\n\n');

  const bodyMd = `## Team & Contents Table

- ${t.pimchaya_name} — Student ID: \`${t.pimchaya_id}\` — GitHub: \`${t.pimchaya_github}\`
- ${t.suphattra_name} — Student ID: \`${t.suphattra_id}\` — GitHub: \`${t.suphattra_github}\`

### Contents / Navigation Table (Auto-Generated Page Numbers)

| Rubric Part / Section | Title | Points | Page | Evidence / Reference IDs |
|---|---|---:|---|---|
| **Part A** | Final Working Product & Program Demonstrations | 35 | ${p('Part A')} | \`F-01\`–\`F-09\`, \`FINAL-EXEC-01\`–\`03\` |
| **Part B** | Engineering Process, Selected Issue/PR Chains & Team Contributions | 15 | ${p('Part B')} | PRs \`#2\`–\`#65\`, Chains 1–3, AI-Use |
| **Part C** | Final Requirements & Verification Traceability (Summary + Page Map) | 20 | ${p('Part C')} | \`FR-01\`–\`11\`, \`BR-01\`–\`07\`, \`NFR-01\`–\`05\` |
| **Part D** | Final QA, Automated Tests, UAT, Defect/Debt, DoD & Deployment | 20 | ${p('Part D')} | CI Output, Excerpts, TDD, UAT, GCP |
| **Part E** | Demonstration Video Index & YouTube Access | 10 | ${p('Part E')} | YouTube (\`youtu.be/sZdb0TmFxpg\`), Timestamps |
| **Appendix 1** | Final Software Requirements Specification (\`docs/srs.md\`) | — | ${p('App 1')} | \`FR-01\`–\`11\`, \`BR-01\`–\`07\`, \`NFR-01\`–\`05\` |
| **Appendix 2** | Complete Feature Inventory (\`docs/features.md\`) | — | ${p('App 2')} | \`F-01\`–\`F-09\` |
| **Appendix 3** | System-Level Software Design Specification (\`docs/system-sds.md\`) | — | ${p('App 3')} | ERD, Access Matrix, Locking, Cloud |
| **Appendix 4** | Requirements-to-Verification Traceability Matrix (\`docs/traceability.md\`) | — | ${p('App 4')} | Full Baseline Traceability |
| **Appendix 5** | All Feature Engineering Contracts with AC/STS (\`F-01\`–\`F-09\`) | — | ${p('App 5')} | \`docs/sprints/sprint-1..3/*.md\` |

<div class="page-break"></div>

# Part A — Final Working Product (35 Points)

## A.1 Complete Product Feature Completion Table (Sprints 1–3 + Lab 7 CR)

| Feature ID | Feature Name | Sprint | Linked Reqs | Current Verified Status | Verification Coverage |
|---|---|---|---|---|---|
${featureRows}

## A.2 Selected Final Program Demonstrations (Persistence, Rule Rejection & Backend Access Protection)

${shotSlots}

<div class="page-break"></div>

# Part B — Engineering Process & Team Evidence (15 Points)

## B.1 Three-Sprint Release & History Table

| Release / Stage | Commit / Tag | Branch | PR(s) | Date | Summary |
|---|---|---|---|---|---|
${releaseRows}

## B.2 Selected Issue-to-PR Chains Across Different Sprints

${chainBlocks}

## B.3 Team Contribution Table (Verified Against GitHub PRs, Issues & Reviews)

| Member | Authored Issues & PRs (Verified via \`gh\`) | Reviewed & Approved PRs (Verified via \`gh\`) | Primary Final Delivery Scope |
|---|---|---|---|
| **Pimchaya Suprateravanit** (\`@pimchayasupr-hash\`, \`67070505223\`) | **25 Issues** (\`#1\`–\`#50\`, \`#56\`, \`#62\`); **24 Merged PRs** (Sprint 1 \`#2,#4,#6,#8,#10,#12,#14\`, Lab 5 \`#24,#25,#26,#32,#36,#37,#40\`, Lab 6 \`#33\`, D2/Sprint 2 \`#43,#45,#49,#51,#53\`, Final \`#57,#60,#61,#63\`) + \`#34\` ruleset test | Approved teammate PRs \`#16\`, \`#17\`, \`#18\` (\`main\`), \`#38\` (\`main\`), \`#39\`, \`#47\` (Lab 7), \`#52\` (\`main\`), \`#54\` (Sprint 3 \`F-08\`/\`F-09\`), \`#55\` (README), \`#58\` (\`main\`), \`#64\`, \`#65\` (\`main\`) | Sprint 2 code (\`F-05\`–\`F-07\`), Issue \`#62\` UI/backend fix (\`#63\`), Lab 6 UAT, Part C docs sync, Final PDF bundler & Parts A–D, pair demo video, PR reviews |
| **Supattra Kongsiripat** (\`@supa-gif173\`, \`67070505228\`) | **Issue \`#41\`** (Lab 7); **12 Merged PRs** (\`#16\` System SDS, \`#17\` Sprint 1 full-stack, \`#18\` \`main\`, \`#38\` \`main\`, \`#39\` deploy fix, \`#47\` Lab 7 \`BR-05 v2.0\`, \`#52\` \`main\`, \`#54\` Sprint 3 \`F-08\`/\`F-09\`, \`#55\` README, \`#58\` \`main\`, \`#64\` UI fix, \`#65\` \`main\` Final Release) | Approved teammate PRs \`#2\`–\`#14\`, \`#24\`–\`#26\`, \`#32\`–\`#34\`, \`#36\`, \`#37\`, \`#40\`, \`#43\`, \`#45\`, \`#49\`, \`#51\`, \`#53\`, \`#57\`, \`#60\`, \`#61\`, \`#63\` | Sprint 1 & Sprint 3 (\`F-08\`/\`F-09\`) code, Lab 7 CR, README, GCP Cloud Run/SQL/WIF/Secret Manager deployment & live evidence (\`FINAL-EXEC-01\`–\`03\`), pair demo video & LEB2 upload |

*(Note: Commit \`ba718a4\` in Lab 5 \`docs/labs/lab05/\` appears under \`Tantiyawat Chansiri\` in raw \`git log\` and is intentionally left unmapped pending verification — no history rewriting performed.)*

## B.4 AI-Use Declaration

${aiPimchayaBullets}
- **Supattra (\`@supa-gif173\`):** ${data.ai_use?.suphattra_tools}
- **Verification Scope:** ${data.ai_use?.verified_by}

<div class="page-break"></div>

# Part C — Final Requirements & Verification Traceability (20 Points)

All baseline engineering specifications are embedded verbatim in the appendices of this PDF for self-contained grading without external files:

- **Final SRS (\`docs/srs.md\`, v3.0):** see **Appendix 1** (${p('App 1')}) — covers \`FR-01\`–\`FR-11\`, \`BR-01\`–\`BR-07\` (including Lab 7 \`BR-05 v2.0\`), \`NFR-01\`–\`NFR-05\`, \`AD-01\`–\`AD-06\`.
- **Feature Inventory (\`docs/features.md\`):** see **Appendix 2** (${p('App 2')}) — maps \`F-01\`–\`F-09\` dependencies, Sprint 1–2 released on \`main\` (\`ad95bdc\`), and Sprint 3 \`F-08\`/\`F-09\` implemented on \`staging\` (\`1eb3379\`, PR \`#54\` CI \`48276971398\` PASS).
- **System-Level SDS (\`docs/system-sds.md\`, v3.0):** see **Appendix 3** (${p('App 3')}) — updated with Sprint 3 \`AttendanceStatus\`, \`checkedInAt\`, \`checkedInBy\`, \`AD-05\` partial unique index, and full Role/Permission Matrix including \`F-08\` & \`F-09\`.
- **Requirements-to-Verification Traceability Matrix (\`docs/traceability.md\`):** see **Appendix 4** (${p('App 4')}) — synced to \`staging\` \`1eb3379\` / \`main\` \`ad95bdc\` (Sprint 3 \`FR-10\`/\`FR-11\` marked \`Implemented บน staging 1eb3379, CI ของ PR #54 (run 48276971398) PASS, การยืนยันบน main ดู PDF Part D\`).
- **All 9 Feature Contracts with AC & STS (\`F-01\`–\`F-09\`):** see **Appendix 5** (${p('App 5')}).

<div class="page-break"></div>

# Part D — Final QA, Tests, UAT, Defect Register, DoD & Deployment (20 Points)

## D.1 Final Automated Build, Regression & CI Output

- **Final \`main\` CI & Deploy Output:** ${data.part_d?.final_ci_summary}
- **Pre-Main Staging Reference:** ${data.part_d?.pre_main_reference}

## D.2 Selected Automated Test Excerpts (Domain/Concurrency & Access Restriction)

### Excerpt 1 — Domain Rule: Re-Registration After Cancellation & Duplicate Block (\`server/tests/f05-cancellation.test.ts\`, \`TEST-F05-04\`)

- **Setup (\`beforeEach\`):** Seeds \`organizer\` + \`participantA\` (\`participantASid\` 8h DB session) and \`PUBLISHED\` \`futureEventId\` (\`capacity: 2\`).
- **Observed Result:** **PASS** (\`tests/f05-cancellation.test.ts\`: \`6/6 passed\` on \`main\` \`ad95bdc\` and PR \`#54\` CI \`48276971398\`).

\`\`\`typescript
${excerptDomain}
\`\`\`

### Excerpt 2 — Access Control & Ownership Restriction (\`server/tests/f08-attendance-checkin.test.ts\`, \`TEST-F08-04\`)

- **Setup (\`beforeEach\`):** Seeds \`organizerA\` (owner of \`eventAId\`), \`organizerB\` (non-owner, \`organizerBSid\`), and \`participant1\` (\`participantSid\`) holding \`ACTIVE\` registration \`activeRegAId\`.
- **Observed Result:** **PASS** (\`tests/f08-attendance-checkin.test.ts\`: \`5/5 passed\` on \`staging\` \`1eb3379\`, PR \`#54\` CI \`48276971398\`; \`main\` confirmation in D.1).

\`\`\`typescript
${excerptAccess}
\`\`\`

## D.3 TDD RED -> GREEN Evidence Excerpts

- **หมายเหตุ:** ล็อกต้นฉบับอยู่ใน \`docs/evidence/\` ใน PDF ตัดรหัสสีและแทน path เครื่องด้วย \`<repo>\`

### Sprint 2 \`F-05\` & \`F-06\` RED (\`572ee1f\`: 6 failed \`F-05\` + 5 failed \`F-06\` = 11 failing tests, matching Chain 2) -> GREEN (\`8be2a89\`: 44/44 server tests passed)

- ผล \`44 passed\` ที่ \`8be2a89\` รวม \`f05-cancellation.test.ts\` (6 ข้อ) + \`f06-deadline.test.ts\` (5 ข้อ) ที่เป็น RED ที่ \`572ee1f\` (ร่วมกับชุด regression เดิมของ Sprint 1 จำนวน 33 ข้อ)

\`\`\`text
=== F-05 RED (572ee1f — server/tests/f05-cancellation.test.ts: 6 failed) ===
${tddF05Red}

=== F-06 RED Summary (572ee1f — server/tests/f06-deadline.test.ts: 5 failed; total 6 + 5 = 11 failed) ===
${tddF06RedSummary}

=== Server GREEN (8be2a89 — cd server && npm run build && npm test: 7 files, 44 passed) ===
${tddF05Green}
\`\`\`

### Sprint 3 \`F-08\` & \`F-09\` RED (\`b74052b\`) -> GREEN (\`5e55b23\` / \`682e1ade\`)

\`\`\`text
=== F-08 RED ===
${tddF08Red}
=== F-08 GREEN ===
${tddF08Green}
=== F-09 RED ===
${tddF09Red}
=== F-09 GREEN ===
${tddF09Green}
\`\`\`

## D.4 Independent UAT & Re-Test Records

| Record ID | Scope | Independent Tester(s) | Tested Version | Observed Result |
|---|---|---|---|---|
${uatRows}

## D.5 Final Defect Register, Technical Debt & Known Limitations

### Defect Register

| Defect ID | Severity | Affected Behavior | Status | Fix & Re-Test Evidence |
|---|---|---|---|---|
${defectRows}

### Technical Debt Register

| Debt Item | Impact | Priority | Next Action |
|---|---|---|---|
| No headless Playwright/Cypress E2E suite in CI for \`BR-05 v2.0\` and \`F-08\`/\`F-09\` UI | UI relies on Vitest API-client tests (\`10/10\`) + live browser verification | Medium | Add Playwright E2E if product continues post-course |
| In-memory \`scheduleConflict\` interval scan on \`GET /api/events\` | \`O(E * R)\` per participant fetch; fast for faculty scale (\`<= 500\` seats) | Low | Accepted for academic workshop scale |

### Known Limitations
1. Single-role accounts (\`ORGANIZER\` or \`PARTICIPANT\`), no self-registration/password reset, no paid ticketing, no external email/SMS, and no waitlist per SRS §1.3 exclusions.
2. \`LAB5-FIG-11-17\` Lab 5 resubmission confirmation remains open; non-UI banners remain excluded from Lab 6, D2, and Final Delivery PDF.
3. Post-Sprint 3 independent acceptance re-test (\`UAT-FINAL-RETEST\`) remains \`INCOMPLETE\` (developer self-verification on \`sdb3eb069-00005-mzd\` passed in \`FINAL-EXEC-01\`–\`03\`).

## D.6 Product Definition of Done (DoD) Review

| DoD Criterion | Status | Evidence |
|---|---|---|
| Required behavior (\`F-01\`–\`F-09\` + \`BR-05 v2.0\`) on \`main\` | **Done** | \`main\` \`v2.0.0-final\` (\`3e7d211\`, PRs \`#18\`, \`#40\`, \`#52\`, \`#58\`, \`#65\`) |
| Automated regression passing with 0 skipped/weakened tests on \`main\` | **Done (72/72 PASS)** | \`main\` \`3e7d211\` CI \`48817237319\` (job \`150096102501\`): \`62\` server + \`10\` client PASS, Docker build PASS |
| Independent acceptance (Lab 6 UAT + post-change re-test) | **Lab 6 Accepted / Final re-test INCOMPLETE** | Team พวกพี่ชอบบิด Accepted on \`e6aad26\` / \`00003-8mx\`; \`UAT-FINAL-RETEST\` disclosed as \`INCOMPLETE\` |
| GCP Cloud Run deployment & Cloud SQL persistence verified on \`main\` | **Done** | \`Deploy demo\` \`48817237319\` SUCCESS -> \`sdb3eb069-00005-mzd\` + smoke PASS; persistence before/after redeploy & reload verified (\`FINAL-EXEC-01\`) |
| Self-contained documentation, README & zero-secret configuration | **Done** | \`README.md\` on \`main\` (PR \`#55\` -> \`#65\`), \`docs/srs.md\` & \`system-sds.md\` \`v3.0\`, 0 secrets |

## D.7 GCP Deployment & Durable Persistence Verification

- **Pipeline & Migration Run:** ${data.part_d?.gcp_deployment?.pipeline_status}
- **Post-Deployment Smoke Output:** ${data.part_d?.gcp_deployment?.smoke_output}
- **Persistence Before Redeploy / Restart:** ${data.part_d?.gcp_deployment?.persistence_before}
- **Persistence After Redeploy / Restart:** ${data.part_d?.gcp_deployment?.persistence_after}

## D.8 Reproducible Setup Summary (Zero Secrets)

- **Dependencies:** Node.js 24 LTS, PostgreSQL 16, Prisma ORM v5, React 18 + Vite, Docker / Docker Compose.
- **Environment Variable Names (\`.env.example\`, placeholders only — never commit \`.env\`):** \`PORT\`, \`NODE_ENV\`, \`DATABASE_URL\`, \`POSTGRES_USER\`, \`POSTGRES_PASSWORD\`, \`POSTGRES_DB\`, \`SEED_ORGANIZER_EMAIL\`, \`SEED_ORGANIZER_PASSWORD\`, \`SEED_PARTICIPANT_EMAIL\`, \`SEED_PARTICIPANT_PASSWORD\`.
- **Docker Full Stack:** \`cp .env.example .env && docker compose up --build\`
- **Local Migrate, Seed, Build & Test:**
  - \`docker compose up -d db\`
  - \`cd server && npm ci && npx prisma generate && npx prisma migrate deploy && npm run prisma:seed && npm test && npm run build\`
  - \`cd ../client && npm ci && npm test && npm run build\`
- **CI & Cloud Deployment:** \`.github/workflows/ci-docker.yml\` (PRs to \`staging\`/\`main\`) and \`.github/workflows/deploy.yml\` (automatic on push/merge to \`main\` via Workload Identity Federation + Secret Manager + \`sdb3eb069-migrate\` + \`deploy/smoke_test.py\`).

<div class="page-break"></div>

# Part E — Demonstration Video (10 Points)

- **Video Title:** ${data.part_e?.video_title}
- **YouTube Link (Viewable by Anyone with Link):** ${data.part_e?.youtube_url}
- **Assessed Release (Commit / Tag / Revision):** ${data.part_e?.assessed_release}
- **Format & Duration Rule:** ${data.part_e?.duration_note}

| Segment | Timestamp | Demonstrated Content |
|---|---|---|
${tsRows}

<div class="page-break"></div>

# Appendix 1 — Software Requirements Specification (\`docs/srs.md\`)

${srsMd}

<div class="page-break"></div>

# Appendix 2 — Complete Feature Inventory (\`docs/features.md\`)

${featuresMd}

<div class="page-break"></div>

# Appendix 3 — System-Level Software Design Specification (\`docs/system-sds.md\`)

${sdsMd}

<div class="page-break"></div>

# Appendix 4 — Requirements-to-Verification Traceability Matrix (\`docs/traceability.md\`)

${traceMd}

<div class="page-break"></div>

# Appendix 5 — Feature Engineering Contracts with AC & STS (\`F-01\`–\`F-09\`)

${contracts}
`;

  return { headerHtml, bodyMd };
}

function extractPdfPagesText(pdfPath) {
  try {
    const txt = execFileSync('pdftotext', [pdfPath, '-'], { encoding: 'utf8' });
    return txt.split('\f');
  } catch {
    const pyScript = `
import sys
p = sys.argv[1]
try:
  import fitz
  doc = fitz.open(p)
  print("\\f".join(page.get_text() for page in doc) + "\\f")
except Exception:
  from pypdf import PdfReader
  r = PdfReader(p)
  print("\\f".join((page.extract_text() or "") for page in r.pages) + "\\f")
`;
    const txt = execFileSync('python', ['-c', pyScript, pdfPath], {
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
    });
    return txt.split('\f');
  }
}

function detectPageNumbers(pdfPath) {
  const pages = extractPdfPagesText(pdfPath);
  const targets = {
    'Part A': /^Part A — Final Working Product/m,
    'Part B': /^Part B — Engineering Process/m,
    'Part C': /^Part C — Final Requirements/m,
    'Part D': /^Part D — Final QA/m,
    'Part E': /^Part E — Demonstration Video/m,
    'App 1': /^Appendix 1 — Software Requirements/m,
    'App 2': /^Appendix 2 — Complete Feature Inventory/m,
    'App 3': /^Appendix 3 — System-Level Software Design/m,
    'App 4': /^Appendix 4 — Requirements-to-Verification/m,
    'App 5': /^Appendix 5 — Feature Engineering Contracts/m,
  };
  const found = {};
  for (const [k, rx] of Object.entries(targets)) {
    found[k] = '—';
    for (let i = 1; i < pages.length; i++) {
      if (rx.test(pages[i])) {
        found[k] = String(i + 1);
        break;
      }
    }
  }
  return { found, totalPages: Math.max(1, pages.length - 1) };
}

function findChrome() {
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/Chromium',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return candidates.find((c) => fs.existsSync(c));
}

function renderHtml(data, tocPages, missingCount, partnerCount) {
  const { headerHtml, bodyMd } = buildMarkdown(data, tocPages);
  let bodyHtml = mdToHtml(bodyMd).replaceAll(
    '<p>&lt;div class="page-break"&gt;&lt;/div&gt;</p>',
    '<div style="page-break-before: always;"></div>'
  );
  for (const shot of data.part_a?.screenshots || []) {
    bodyHtml = bodyHtml.replace(
      `<p>&lt;!--SHOT:${escHtml(shot.id)}--&gt;</p>`,
      renderScreenshotBlock(shot)
    );
    bodyHtml = bodyHtml.replace(`<!--SHOT:${shot.id}-->`, renderScreenshotBlock(shot));
  }

  const totalPending = missingCount + partnerCount;
  const banner =
    totalPending > 0
      ? `<div class="draft-banner"><strong>Status: Draft — ยังไม่พร้อมส่ง</strong> (เหลือช่อง <code>[เพื่อนเติม]</code> ${partnerCount} ช่อง และ <code>[รอ...]</code> ${missingCount} ช่อง; แถบนี้จะหายไปอัตโนมัติเมื่อกรอกข้อมูลจริงครบหลัง Final Release บน <code>main</code>)</div>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>CPE 334 Final Project Delivery Report</title>
<style>
  @page { size: A4; margin: 16mm 14mm 18mm 14mm; }
  body { font-family: "Sarabun", "TH Sarabun New", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 10pt; line-height: 1.45; color: #1f2937; }
  .draft-banner { background: #fef3c7; border: 1px solid #f59e0b; color: #92400e; padding: 8px 12px; border-radius: 6px; margin-bottom: 12px; font-size: 9.5pt; }
  .doc-header { border-left: 4px solid #ea580c; padding-left: 12px; margin-bottom: 14px; }
  .course-tag { color: #ea580c; font-weight: 700; font-size: 9.5pt; }
  h1 { font-size: 15.5pt; color: #111827; margin: 14px 0 8px; page-break-after: avoid; }
  h2 { font-size: 12.5pt; color: #1e293b; margin: 12px 0 6px; border-bottom: 1px solid #e5e7eb; padding-bottom: 2px; page-break-after: avoid; }
  h3 { font-size: 10.8pt; color: #334155; margin: 10px 0 4px; page-break-after: avoid; }
  .meta-grid { display: grid; grid-template-columns: 1fr; gap: 3px; font-size: 9.2pt; background: #f8fafc; padding: 8px 10px; border-radius: 6px; border: 1px solid #e2e8f0; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; font-size: 8.6pt; table-layout: fixed; word-wrap: break-word; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 700; }
  code { background: #f1f5f9; padding: 1px 4px; border-radius: 3px; font-size: 8.4pt; font-family: ui-monospace, Menlo, monospace; }
  pre { background: #0f172a; color: #f8fafc; padding: 8px 10px; border-radius: 6px; overflow-x: auto; font-size: 8pt; line-height: 1.35; white-space: pre-wrap; word-break: break-word; }
  pre code { background: transparent; padding: 0; color: inherit; }
  ul { margin: 4px 0 8px 18px; padding: 0; }
  .placeholder-box { border: 1.5px dashed #f59e0b; background: #fffbeb; padding: 10px 12px; border-radius: 6px; margin: 8px 0; color: #92400e; font-size: 9pt; }
  .shot-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; margin: 10px 0; page-break-inside: avoid; }
  .shot-card img { max-width: 100%; height: auto; display: block; margin: 6px 0; border: 1px solid #e2e8f0; }
  .shot-title { font-weight: 700; font-size: 9.5pt; }
  .shot-meta { font-size: 8.5pt; color: #334155; margin-top: 2px; }
  .shot-caption { font-size: 8.6pt; color: #475569; }
</style>
</head>
<body>
${banner}
${headerHtml}
${bodyHtml}
</body>
</html>`
    .replace(/Pimchaya Suprateravarnit/g, 'Pimchaya Suprateravanit')
    .replace(/Suphattra Kongsiriphat/g, 'Supattra Kongsiripat')
    .replace(/Suphattra/g, 'Supattra');
}

function main() {
  const checkOnly = process.argv.includes('--check-only');
  const yamlPath = path.join(finalDir, 'results.yaml');
  const data = parseYaml(fs.readFileSync(yamlPath, 'utf8'));

  const rawYaml = fs
    .readFileSync(yamlPath, 'utf8')
    .split('\n')
    .filter((l) => !l.trim().startsWith('#'))
    .join('\n');
  const missingMatches = rawYaml.match(/\[รอ[^\]]*\]/g) || [];
  const partnerMatches = rawYaml.match(/\[เพื่อนเติม[^\]]*\]/g) || [];
  const missingCount = missingMatches.length;
  const partnerCount = partnerMatches.length;

  if (checkOnly) {
    console.log(`Check-only: [เพื่อนเติม] = ${partnerCount}, [รอ...] = ${missingCount}`);
    if (missingCount + partnerCount > 0) process.exit(1);
    console.log('READY');
    return;
  }

  const chrome = findChrome();
  if (!chrome) {
    console.error('Chrome/Chromium not found for headless PDF generation.');
    process.exit(1);
  }

  const htmlPath = path.join(finalDir, 'final_delivery_full_submission.html');
  const pdfPath = path.join(finalDir, data.pdf_filename || 'final_delivery_sec131_ยอดนักบิด.pdf');

  const htmlUrl = pathToFileURL(htmlPath).href;
  const chromeArgs = (outPdf) => {
    const args = [
      process.platform === 'win32' ? '--headless=new' : '--headless',
      '--disable-gpu',
      '--no-sandbox',
      `--print-to-pdf=${outPdf}`,
      '--no-pdf-header-footer',
    ];
    if (process.platform === 'win32') {
      args.push(`--user-data-dir=${path.join(os.tmpdir(), 'cpe334-final-pdf-profile')}`);
    }
    args.push(htmlUrl);
    return args;
  };

  // Pass 1: render to detect real TOC page numbers
  fs.writeFileSync(htmlPath, renderHtml(data, null, missingCount, partnerCount));
  execFileSync(chrome, chromeArgs(pdfPath));

  const { found: tocPages, totalPages } = detectPageNumbers(pdfPath);

  // Pass 2: render final HTML + PDF with exact TOC page numbers
  fs.writeFileSync(htmlPath, renderHtml(data, tocPages, missingCount, partnerCount));
  execFileSync(chrome, chromeArgs(pdfPath));

  console.log(`Generated HTML: ${htmlPath}`);
  console.log(`Generated PDF : ${pdfPath} (${totalPages} pages)`);
  console.log(`Detected TOC pages: ${JSON.stringify(tocPages)}`);
  console.log(
    `Readiness Check: ${
      missingCount + partnerCount === 0
        ? 'READY (พร้อมส่ง)'
        : `DRAFT (เหลือ [เพื่อนเติม] ${partnerCount} ช่อง, [รอ...] ${missingCount} ช่อง)`
    }`
  );
}

main();
