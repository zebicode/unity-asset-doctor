import type { AssetCategory, AuditReport } from '../types.js';
import { formatBytes } from '../utils/format.js';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const CATEGORY_LABELS: Record<AssetCategory, string> = {
  image: 'Images',
  audio: 'Audio',
  model: '3D Models',
  font: 'Fonts',
  video: 'Video',
  data: 'Data',
  shader: 'Shaders',
  other: 'Other',
};

export function renderHtmlReport(report: AuditReport): string {
  const score = report.summary.healthScore;
  const scoreColor = score >= 80 ? '#22c55e' : score >= 50 ? '#eab308' : '#ef4444';
  const circumference = 2 * Math.PI * 36;
  const dashOffset = circumference * (1 - score / 100);

  const savingsPct =
    report.totalSizeBytes > 0
      ? ((report.summary.estimatedSavingsBytes / report.totalSizeBytes) * 100).toFixed(1)
      : '0.0';

  const categories = (
    Object.entries(report.categoryBreakdown) as [
      AssetCategory,
      { count: number; sizeBytes: number },
    ][]
  )
    .filter(([, s]) => s.count > 0)
    .sort((a, b) => b[1].sizeBytes - a[1].sizeBytes);

  const categoryBarsHtml = categories
    .map(([cat, stats]) => {
      const pct =
        report.totalSizeBytes > 0
          ? Math.max(2, Math.round((stats.sizeBytes / report.totalSizeBytes) * 100))
          : 0;
      return `
        <div class="cat-row">
          <div class="cat-meta">
            <span>${escapeHtml(CATEGORY_LABELS[cat])}</span>
            <span class="muted">${stats.count} files · ${escapeHtml(formatBytes(stats.sizeBytes))}</span>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        </div>`;
    })
    .join('');

  const topAssets = [...report.assets]
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
    .slice(0, 15);

  const topAssetsHtml = topAssets
    .map(
      (a) => `
      <tr>
        <td class="mono">${escapeHtml(a.relativePath)}</td>
        <td><span class="pill cat-pill">${escapeHtml(a.category)}</span></td>
        <td class="right mono">${escapeHtml(formatBytes(a.sizeBytes))}</td>
        <td class="muted">${
          a.image
            ? `${a.image.width}×${a.image.height}${a.image.isPowerOfTwo ? ' POT' : ' NPOT'}`
            : a.audio?.sampleRate
              ? `${(a.audio.sampleRate / 1000).toFixed(1)} kHz${a.audio.durationSeconds ? ` · ${a.audio.durationSeconds.toFixed(1)}s` : ''}`
              : '—'
        }</td>
      </tr>`
    )
    .join('');

  // Embed issues as JSON for client-side filtering & search
  const issuesJson = JSON.stringify(
    report.issues.map((i) => ({
      ...i,
      savingsFormatted: i.estimatedSavingsBytes > 0 ? formatBytes(i.estimatedSavingsBytes) : '',
    }))
  ).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Unity Asset Doctor Report — ${escapeHtml(report.rootDir)}</title>
  <style>
    :root {
      --bg: #0b0f17;
      --surface: #131a26;
      --surface-2: #1a2333;
      --border: #253147;
      --text: #e2e8f0;
      --muted: #8b9bb4;
      --accent: #38bdf8;
      --green: #22c55e;
      --yellow: #eab308;
      --red: #ef4444;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .container { max-width: 1120px; margin: 0 auto; padding: 32px 20px 64px; }
    header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      margin-bottom: 28px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 20px;
    }
    h1 { margin: 0; font-size: 24px; letter-spacing: -0.02em; }
    h1 span { color: var(--accent); }
    h2 { margin: 0 0 14px; font-size: 16px; font-weight: 600; color: #f8fafc; }
    .subtitle { color: var(--muted); font-size: 13px; margin-top: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 18px 20px;
    }
    .kpi-label { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }
    .kpi-value { font-size: 28px; font-weight: 700; margin-top: 6px; }
    .kpi-sub { font-size: 13px; color: var(--muted); margin-top: 4px; }
    .score-card { display: flex; align-items: center; gap: 18px; }
    .ring { transform: rotate(-90deg); }
    .ring-text { font-size: 20px; font-weight: 700; fill: var(--text); }
    .two-col { display: grid; grid-template-columns: 1fr 1.6fr; gap: 16px; margin-bottom: 24px; }
    @media (max-width: 820px) { .two-col { grid-template-columns: 1fr; } }
    .cat-row { margin-bottom: 12px; }
    .cat-meta { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 4px; }
    .bar-track { height: 8px; background: var(--surface-2); border-radius: 99px; overflow: hidden; }
    .bar-fill { height: 100%; background: linear-gradient(90deg, #0ea5e9, #38bdf8); border-radius: 99px; }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      margin-bottom: 16px;
    }
    input[type="search"] {
      flex: 1;
      min-width: 220px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      color: var(--text);
      padding: 9px 12px;
      border-radius: 8px;
      font-size: 14px;
    }
    .filter-btn {
      background: var(--surface-2);
      border: 1px solid var(--border);
      color: var(--muted);
      padding: 7px 12px;
      border-radius: 8px;
      font-size: 13px;
      cursor: pointer;
    }
    .filter-btn.active {
      background: var(--accent);
      color: #082f49;
      border-color: var(--accent);
      font-weight: 600;
    }
    .issue {
      background: var(--surface);
      border: 1px solid var(--border);
      border-left: 4px solid var(--border);
      border-radius: 10px;
      padding: 14px 16px;
      margin-bottom: 10px;
    }
    .issue.error { border-left-color: var(--red); }
    .issue.warning { border-left-color: var(--yellow); }
    .issue.info { border-left-color: var(--accent); }
    .issue-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 6px; }
    .badge {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      padding: 2px 7px;
      border-radius: 5px;
    }
    .badge.error { background: rgba(239,68,68,.18); color: #fca5a5; }
    .badge.warning { background: rgba(234,179,8,.18); color: #fde047; }
    .badge.info { background: rgba(56,189,248,.18); color: #7dd3fc; }
    .savings-badge {
      margin-left: auto;
      font-size: 12px;
      font-weight: 600;
      background: rgba(34,197,94,.15);
      color: #4ade80;
      padding: 2px 8px;
      border-radius: 99px;
    }
    .issue-title { font-weight: 600; font-size: 15px; }
    .issue-msg { font-size: 14px; color: #cbd5e1; margin: 4px 0; }
    .issue-tip { font-size: 13px; color: var(--muted); margin-top: 6px; }
    .file-list {
      margin: 8px 0 4px;
      padding-left: 18px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      color: #94a3b8;
    }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); }
    th { color: var(--muted); font-weight: 600; font-size: 12px; text-transform: uppercase; }
    .right { text-align: right; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
    .muted { color: var(--muted); }
    .pill {
      display: inline-block;
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 99px;
      background: var(--surface-2);
      color: #cbd5e1;
    }
    .empty-state {
      text-align: center;
      padding: 36px;
      color: var(--muted);
      background: var(--surface);
      border: 1px dashed var(--border);
      border-radius: 12px;
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <h1><span>Unity Asset Doctor</span> Audit Report</h1>
        <div class="subtitle">${escapeHtml(report.rootDir)}</div>
      </div>
      <div class="subtitle">v${escapeHtml(report.toolVersion)} · ${escapeHtml(report.timestamp.replace('T', ' ').slice(0, 19))} UTC · ${report.durationMs}ms</div>
    </header>

    <section class="kpi-grid">
      <div class="card score-card">
        <svg width="86" height="86" viewBox="0 0 86 86">
          <circle cx="43" cy="43" r="36" fill="none" stroke="#1e293b" stroke-width="8" />
          <circle class="ring" cx="43" cy="43" r="36" fill="none" stroke="${scoreColor}" stroke-width="8"
            stroke-linecap="round"
            stroke-dasharray="${circumference.toFixed(1)}"
            stroke-dashoffset="${dashOffset.toFixed(1)}"
            transform="rotate(-90 43 43)" />
          <text x="43" y="49" text-anchor="middle" class="ring-text">${score}</text>
        </svg>
        <div>
          <div class="kpi-label">Health Score</div>
          <div class="kpi-sub">${score >= 80 ? 'Healthy pipeline' : score >= 50 ? 'Needs attention' : 'Optimization recommended'}</div>
        </div>
      </div>

      <div class="card">
        <div class="kpi-label">Total Assets</div>
        <div class="kpi-value">${report.totalFiles}</div>
        <div class="kpi-sub">${escapeHtml(formatBytes(report.totalSizeBytes))} scanned</div>
      </div>

      <div class="card">
        <div class="kpi-label">Estimated Savings</div>
        <div class="kpi-value" style="color: var(--green);">~${escapeHtml(formatBytes(report.summary.estimatedSavingsBytes))}</div>
        <div class="kpi-sub">${savingsPct}% potential build reduction</div>
      </div>

      <div class="card">
        <div class="kpi-label">Findings</div>
        <div class="kpi-value">${report.issues.length}</div>
        <div class="kpi-sub">
          <span style="color:var(--red)">${report.summary.errors} err</span> ·
          <span style="color:var(--yellow)">${report.summary.warnings} warn</span> ·
          <span style="color:var(--accent)">${report.summary.infos} info</span>
        </div>
      </div>
    </section>

    <section class="two-col">
      <div class="card">
        <h2>Breakdown by Category</h2>
        ${categoryBarsHtml || '<div class="muted">No assets found.</div>'}
      </div>

      <div class="card">
        <h2>Largest Assets</h2>
        ${
          topAssets.length > 0
            ? `<table>
                <thead><tr><th>Path</th><th>Type</th><th class="right">Size</th><th>Details</th></tr></thead>
                <tbody>${topAssetsHtml}</tbody>
              </table>`
            : '<div class="muted">No assets found.</div>'
        }
      </div>
    </section>

    <section>
      <h2>Audit Findings</h2>
      <div class="toolbar">
        <input id="search" type="search" placeholder="Search by file path, rule, or message..." />
        <button class="filter-btn active" data-sev="all">All</button>
        <button class="filter-btn" data-sev="error">Errors (${report.summary.errors})</button>
        <button class="filter-btn" data-sev="warning">Warnings (${report.summary.warnings})</button>
        <button class="filter-btn" data-sev="info">Info (${report.summary.infos})</button>
      </div>
      <div id="issues-root"></div>
    </section>
  </div>

  <script>
    const ISSUES = ${issuesJson};
    let activeSeverity = 'all';
    let query = '';

    const root = document.getElementById('issues-root');
    const searchInput = document.getElementById('search');
    const buttons = document.querySelectorAll('.filter-btn');

    function esc(s) {
      return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    function render() {
      const q = query.trim().toLowerCase();
      const filtered = ISSUES.filter(item => {
        if (activeSeverity !== 'all' && item.severity !== activeSeverity) return false;
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.message.toLowerCase().includes(q) ||
          item.ruleId.toLowerCase().includes(q) ||
          item.files.some(f => f.toLowerCase().includes(q))
        );
      });

      if (filtered.length === 0) {
        root.innerHTML = '<div class="empty-state">No matching findings.</div>';
        return;
      }

      root.innerHTML = filtered.map(item => {
        const filesHtml = item.files.length > 1
          ? '<ul class="file-list">' + item.files.map(f => '<li>' + esc(f) + '</li>').join('') + '</ul>'
          : '';
        const savingsHtml = item.savingsFormatted
          ? '<span class="savings-badge">Save ~' + esc(item.savingsFormatted) + '</span>'
          : '';
        return (
          '<div class="issue ' + esc(item.severity) + '">' +
            '<div class="issue-head">' +
              '<span class="badge ' + esc(item.severity) + '">' + esc(item.severity) + '</span>' +
              '<span class="issue-title">' + esc(item.title) + '</span>' +
              '<span class="pill">' + esc(item.ruleId) + '</span>' +
              savingsHtml +
            '</div>' +
            '<div class="issue-msg">' + esc(item.message) + '</div>' +
            filesHtml +
            '<div class="issue-tip"><strong>Tip:</strong> ' + esc(item.suggestion) + '</div>' +
          '</div>'
        );
      }).join('');
    }

    searchInput.addEventListener('input', (e) => {
      query = e.target.value;
      render();
    });

    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        buttons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeSeverity = btn.dataset.sev;
        render();
      });
    });

    render();
  </script>
</body>
</html>`;
}
