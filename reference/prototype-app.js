
(function () {
  'use strict';
  var app = document.getElementById('app');
  var state = JSON.parse(document.getElementById('ledger-state').textContent);
  var SCRIPT_SRC = document.getElementById('app-script').textContent;
  var STYLE_SRC = document.getElementById('app-style').textContent;
  var EXAMPLE_Q = 'Does vitamin D supplementation prevent respiratory infections?';
  var MODEL_LABEL = 'Claude · default tier';
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var ui = {
    sel: latestId(), runs: 5, busy: false, progress: null, msg: null,
    sample: undefined, artifact: undefined, mcp: undefined, verify: null, tamper: null, saveMsg: null, allBlocks: false, unsaved: false,
    checking: false, checkMsg: null, mode: 'question', file: null, fileErr: null, pendingDoc: null, docFilter: 'all'
  };

  var TIER = { strong: 'Strong', moderate: 'Moderate', thin: 'Thin', contested: 'Contested' };
  var TYPE = { 'systematic-review': 'Systematic review', 'peer-reviewed': 'Peer-reviewed', government: 'Government',
    preprint: 'Preprint', book: 'Book', news: 'News', blog: 'Blog', other: 'Other' };

  function latestId() { var a = state.analyses; return a.length ? a[a.length - 1].id : null; }
  function allAnalyses() { return ui.pendingDoc ? state.analyses.concat([ui.pendingDoc]) : state.analyses; }
  function current() { return allAnalyses().filter(function (a) { return a.id === ui.sel; })[0] || null; }
  function isPending(an) { return !!(an && ui.pendingDoc && ui.pendingDoc.id === an.id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pct(x) { return Math.round(x * 100); }
  function short(h) { return h ? h.slice(0, 10) + '…' + h.slice(-4) : ''; }
  function fmtDate(iso) {
    try { return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return iso; }
  }
  function byId(id) { return document.getElementById(id); }

  /* ---------------- Shell ---------------- */
  function renderShell() {
    app.innerHTML =
      '<header class="mast">' +
        '<p class="kicker">Prototype · trust bands for AI research</p>' +
        '<h1>Trust <em>Ledger</em></h1>' +
        '<p class="dek">Ask a question. Claude answers it several times, each run starting fresh. The claims are matched up across runs, and each one gets a trust band from how often the runs agree and what they cite. Every run is sealed into a hash chain.</p>' +
        '<div class="chainline" id="chainline"></div>' +
      '</header>' +
      '<section class="ask" aria-label="Ask a question or check a document">' +
        '<div class="tabs" role="tablist" aria-label="What to check">' +
          '<button type="button" role="tab" id="tab-question" data-action="mode" data-mode="question" aria-selected="true" aria-controls="qwrap">Ask a question</button>' +
          '<button type="button" role="tab" id="tab-document" data-action="mode" data-mode="document" aria-selected="false" aria-controls="docwrap">Check a document</button>' +
        '</div>' +
        '<div id="qwrap" class="wrap" role="tabpanel" aria-labelledby="tab-question"><label class="lab" for="q">Question</label>' +
        '<textarea id="q" rows="3" placeholder="For example: Does vitamin D supplementation prevent respiratory infections?">' + esc(EXAMPLE_Q) + '</textarea></div>' +
        '<div id="docwrap" class="wrap" role="tabpanel" aria-labelledby="tab-document" hidden>' +
          '<label class="drop" id="drop" for="file"><input type="file" id="file" accept=".pdf,.docx,.txt,.md,.html,.htm,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain">' +
          '<span class="drop-main">Choose a file, or drop it here</span><span class="drop-sub">PDF, Word (.docx) or plain text, up to 15 MB</span></label>' +
          '<div id="fileinfo" class="fileinfo" aria-live="polite"></div>' +
        '</div>' +
        '<div id="controls"></div>' +
      '</section>' +
      '<section class="history" id="history" aria-label="Analyses"></section>' +
      '<div id="results"></div>' +
      '<section class="ledger" id="ledger" aria-label="Ledger"></section>' +
      methodsHtml() +
      '<footer>Trust Ledger prototype · scoring method ' + esc(TL.METHOD) + ' · SHA-256 hash chain · source checks use PubMed (US National Library of Medicine), with a DOI link for every paper found</footer>';
  }

  function renderMast() {
    var L = state.ledger, head = L[L.length - 1];
    var v = ui.verify, status = '';
    if (v) {
      var bad = v.filter(function (x) { return !x.ok; })[0];
      status = bad ? '<span class="bad">✗ broken at block #' + bad.i + '</span>' : '<span class="ok">✓ chain intact</span>';
    }
    byId('chainline').innerHTML =
      '<span>chain head <b>' + esc(short(head.hash)) + '</b></span>' +
      '<span><b>' + L.length + '</b> blocks</span>' +
      '<span><b>' + state.analyses.length + '</b> ' + (state.analyses.length === 1 ? 'analysis' : 'analyses') + '</span>' + status;
  }

  /* ---------------- Ask ---------------- */
  function renderAsk() {
    var docMode = ui.mode === 'document';
    var canRun = ui.sample && !ui.busy && (!docMode || ui.file);
    var html = '<div class="controls">' +
      '<div class="seg" role="radiogroup" aria-label="Number of independent runs">' +
      [3, 5, 7].map(function (n) {
        return '<button type="button" role="radio" id="runs-' + n + '" data-action="runs" data-n="' + n + '" aria-checked="' + (n === ui.runs) + '"' + (ui.busy ? ' disabled' : '') + '>' + n + ' runs</button>';
      }).join('') + '</div>' +
      '<button type="button" id="go" class="go" data-action="' + (docMode ? 'godoc' : 'go') + '"' + (canRun ? '' : ' disabled') + '>' +
        (ui.busy ? 'Working…' : docMode ? 'Check this document' : 'Ask Claude ' + ui.runs + ' times') + '</button>' +
      '</div><div class="askstate" aria-live="polite">';
    if (ui.progress && ui.progress.kind === 'doc') {
      html += docProgressHtml(ui.progress);
    } else if (ui.progress) {
      var p = ui.progress;
      html += '<ol class="dots">' + p.runs.map(function (s, i) {
        var mark = s === 'done' ? ' ✓' : s === 'fail' ? ' ✗' : '';
        return '<li class="s-' + s + '">Run ' + (i + 1) + mark + '</li>';
      }).join('') +
      '<li class="s-' + (p.stage === 'judge' ? 'busy' : (p.stage === 'check' || p.stage === 'seal') ? 'done' : 'wait') + '">Match</li>' +
      '<li class="s-' + (p.stage === 'check' ? 'busy' : p.stage === 'seal' ? 'done' : 'wait') + '">Check</li>' +
      '<li class="s-' + (p.stage === 'seal' ? 'busy' : 'wait') + '">Seal</li></ol>';
      html += '<p>' + ({ runs: 'Asking Claude ' + p.runs.length + ' separate times. Each run has no memory of the others.',
        judge: 'Matching claims that mean the same thing across runs…',
        check: 'Looking up the cited sources on PubMed…' + (p.checkDone != null ? ' ' + p.checkDone + ' of ' + p.checkTotal : ''),
        seal: 'Scoring and sealing into the ledger…' })[p.stage] + '</p>';
    } else if (ui.sample === undefined) {
      html += '<p>Connecting to Claude…</p>';
    } else if (ui.sample === null) {
      html += '<p class="warn">This view can’t reach Claude, so it can’t run new questions. Open the page on claude.ai to ask your own. The example below still works.</p>';
    }
    if (ui.msg) html += '<p class="warn">' + esc(ui.msg) + '</p>';
    if (docMode) html += '<p class="note">Claude reads the document, lists its factual claims and matches each citation to the reference list. Cited papers are looked up on PubMed, then Claude reviews every claim ' + ui.runs + ' separate times. The text is sent to Claude and reference details to PubMed. Nothing is added to this page until you press Save.' +
      (ui.mcp === null ? ' PubMed isn’t available in this view, so references won’t be looked up here.' : '') + '</p></div>';
    else html += '<p class="note">After the runs, every source that looks like a journal article is looked up on PubMed. A source that can’t be found counts for nothing.' +
      (ui.mcp === null ? ' PubMed isn’t available in this view, so sources won’t be checked here.' : '') + '</p></div>';
    byId('controls').innerHTML = html;
  }

  /* ---------------- History ---------------- */
  function renderHistory() {
    var list = allAnalyses().slice().reverse();
    byId('history').innerHTML = '<h2>Analyses</h2><ol class="hist">' + list.map(function (a) {
      var doc = a.kind === 'document';
      return '<li><button type="button" data-action="pick" data-id="' + esc(a.id) + '" aria-current="' + (a.id === ui.sel) + '">' +
        '<span class="hq">' + esc(doc ? a.doc.file.name : a.question) + (doc ? ' <span class="badge">Document</span>' : '') + (a.example ? ' <span class="badge">Example</span>' : '') +
        (isPending(a) ? ' <span class="badge warnb">Not saved</span>' : '') + '</span>' +
        '<span class="hm">' + esc(fmtDate(a.createdAt)) + ' · ' + (doc ? a.doc.extract.claims.length + ' claims · ' : '') + a.runs.length + ' runs' +
        (a.seal && !isPending(a) ? ' · root ' + esc(a.seal.merkleRoot.slice(0, 8)) : '') + '</span>' +
        '</button></li>';
    }).join('') + '</ol>';
  }

  /* ---------------- Results ---------------- */
  function previousOf(an) {
    var q = TL.normQ(an.question);
    var list = state.analyses.filter(function (a) { return a.id !== an.id && TL.normQ(a.question) === q && a.createdAt < an.createdAt; });
    return list.length ? list[list.length - 1] : null;
  }

  function renderResults() {
    var an = current();
    var el = byId('results');
    if (!an) { el.innerHTML = ''; return; }
    if (an.kind === 'document') { renderDocResults(an, el); return; }
    var sc = TL.scoreAnalysis(an), N = sc.N;
    var tiersHtml = ['strong', 'moderate', 'thin', 'contested'].map(function (t) {
      return '<span class="t-' + t + '">' + sc.counts[t] + ' ' + TIER[t].toLowerCase() + '</span>';
    }).join('');

    var html = '<article class="result">' +
      '<header><p class="eyebrow">' + (an.example ? 'Example analysis · ' : '') + esc(fmtDate(an.createdAt)) + ' · ' + N + ' runs · ' + esc(an.runs[0].model) + '</p>' +
      '<h2 class="q">' + esc(an.question) + '</h2>' +
      '<p class="summary">' + esc(an.consensus.summary) + '</p>' + identicalBanner(an) + checkLine(an, sc) + '</header>' +
      '<dl class="stats">' +
        '<div><dt>Run agreement</dt><dd>' + pct(sc.agreement) + '%</dd></div>' +
        '<div><dt>Distinct claims</dt><dd>' + sc.claims.length + '</dd></div>' +
        '<div><dt>By trust</dt><dd class="tiers">' + tiersHtml + '</dd></div>' +
        '<div><dt>Merkle root of runs</dt><dd class="small">' + esc(short(an.seal.merkleRoot)) + '</dd></div>' +
      '</dl>';

    // Forest plot
    html += '<section class="sec"><h3>Claims, ranked by trust</h3>' +
      '<p class="lede">Each row is one claim. The dot is the trust estimate and the bar is its 90% band; a bigger dot means more evidence went in. Tap a claim to see which runs made it, what they cited and the arithmetic.</p>' +
      '<div class="forest"><div class="forest-head"><div class="legend"><span><i class="lp"></i>trust estimate</span><span><i class="lb"></i>90% band</span>' +
      ['strong', 'moderate', 'thin', 'contested'].map(function (t) { return '<span class="t-' + t + '"><i class="lb" style="background:var(--tier)"></i>' + TIER[t] + '</span>'; }).join('') +
      '</div><div class="grid-row axis" aria-hidden="true"><span class="lbl">Trust</span><div class="ticks"><span style="left:0">0</span><span style="left:25%">25</span><span style="left:50%">50</span><span style="left:75%">75</span><span style="left:100%">100%</span></div><span></span></div></div>' +
      '<ol class="claims">' + sc.claims.map(function (c, idx) { return claimHtml(c, idx, an, N); }).join('') + '</ol></div></section>';

    // Drift
    var prev = previousOf(an);
    if (prev) html += driftHtml(TL.drift(prev, an));

    // Credit
    html += '<section class="sec"><h3>Credit</h3><div class="two">' +
      '<div class="sec"><h4>Sources</h4><p class="lede">Each claim’s trust is shared among the sources that supported it, in proportion to their weight.</p>' +
      (sc.sourceCredit.length ? '<ol class="credits">' + sc.sourceCredit.map(function (s) {
        return '<li><div class="cr-top"><span>' + esc(s.authors || s.title) + (s.year ? ' ' + esc(s.year) : '') + '</span><b>' + pct(s.share) + '%</b></div>' +
          '<div class="bar"><i style="width:' + (s.share * 100).toFixed(1) + '%"></i></div>' +
          '<div class="cr-sub">' + esc(s.venue) + (s.venue ? ' · ' : '') + esc(TYPE[s.type]) + ' · ' + s.claims + (s.claims === 1 ? ' claim' : ' claims') + '</div></li>';
      }).join('') + '</ol>' : '<p class="nosrc">No run cited a source.</p>') + '</div>' +
      '<div class="sec"><h4>Runs</h4><p class="lede">Reliability is the average trust of the claims a run made. Tap a run to read its answer.</p><ol class="runs">' +
      sc.runReliability.map(function (r) {
        var run = an.runs.filter(function (x) { return x.i === r.i; })[0];
        return '<li><button type="button" class="run-head" data-action="run" data-i="' + r.i + '" aria-expanded="false" aria-controls="run-' + r.i + '">' +
          '<div class="cr-top"><span>Run ' + r.i + '</span><b>' + pct(r.reliability) + '%</b></div>' +
          '<div class="bar"><i style="width:' + (r.reliability * 100).toFixed(1) + '%"></i></div>' +
          '<div class="cr-sub">' + r.n + ' claims · ' + r.unique + ' made by no other run</div></button>' +
          '<div class="run-body" id="run-' + r.i + '" hidden><p>' + esc(run.answer) + '</p><ul>' +
          run.claims.map(function (c) {
            var edited = ui.tamper && ui.tamper.anId === an.id && ui.tamper.claimId === c.id;
            return '<li' + (edited ? ' class="edited"' : '') + '>' + esc(c.text) + (edited ? ' (edited after sealing)' : '') + ' · ' + (c.sources.length || 'no') + (c.sources.length === 1 ? ' source' : ' sources') + '</li>';
          }).join('') + '</ul></div></li>';
      }).join('') + '</ol></div></div></section>';

    html += '</article>';
    el.innerHTML = html;
  }

  function claimHtml(c, idx, an, N) {
    var sz = Math.round(7 + Math.min(11, (c.alpha + c.beta) * 1.1));
    var dots = an.runs.map(function (r) {
      var on = c.inRuns.indexOf(r.i) >= 0, x = c.conflictRuns.indexOf(r.i) >= 0;
      return '<span class="rdot' + (on ? ' on' : x ? ' x' : '') + '" title="Run ' + r.i + (on ? ' made this claim' : x ? ' said something incompatible' : ' didn’t mention it') + '">' + r.i + '</span>';
    }).join('');
    var srcs = c.sources.length ? '<ul class="srcs">' + c.sources.map(sourceHtml).join('') + '</ul>' : '<p class="nosrc">No sources cited for this claim.</p>';
    var conflictNote = c.c ? '<p class="runrow" style="color:var(--contested)">' + c.c + (c.c === 1 ? ' run' : ' runs') + ' said something incompatible: “' + esc(conflictStatement(an, c)) + '”</p>' : '';
    return '<li class="t-' + c.tier + '">' +
      '<button type="button" class="claim-head grid-row" data-action="claim" data-id="' + esc(c.id) + '" aria-expanded="false" aria-controls="cb-' + esc(c.id) + '">' +
        '<span class="ctext"><span>' + esc(c.statement) + '</span><span class="pill">' + TIER[c.tier] + ' · ' + c.k + ' of ' + N + ' runs</span></span>' +
        '<span class="plot" aria-hidden="true"><span class="band" style="left:' + (c.lo * 100).toFixed(1) + '%;width:' + ((c.hi - c.lo) * 100).toFixed(1) + '%;--o:' + (((c.mean - c.lo) / Math.max(0.001, c.hi - c.lo)) * 100).toFixed(0) + '%;--d:' + (reduceMotion ? 0 : idx * 0.06).toFixed(2) + 's"></span>' +
        '<span class="pt" style="left:' + (c.mean * 100).toFixed(1) + '%;--sz:' + sz + 'px"></span></span>' +
        '<span class="num"><b>' + pct(c.mean) + '</b><small>' + pct(c.lo) + '–' + pct(c.hi) + '</small></span>' +
        '<span class="sr">Trust ' + pct(c.mean) + ' percent, 90 percent band ' + pct(c.lo) + ' to ' + pct(c.hi) + '.</span>' +
      '</button>' +
      '<div class="claim-body" id="cb-' + esc(c.id) + '" hidden>' +
        '<div class="runrow"><span>Runs:</span>' + dots + '</div>' + conflictNote + srcs +
        '<div class="maths">' +
          '<span><b>α</b> = 1 + ' + c.k + ' runs made it + ' + c.sup.toFixed(2) + ' from supporting sources = <b>' + c.alpha.toFixed(2) + '</b></span>' +
          '<span><b>β</b> = 1 + 0.5 × ' + c.silent + ' silent + ' + c.c + ' incompatible + ' + c.con.toFixed(2) + ' from opposing sources' + (c.pen ? ' + ' + c.pen.toFixed(2) + ' for sources not found' : '') + ' = <b>' + c.beta.toFixed(2) + '</b></span>' +
          '<span>trust = α/(α+β) = <b>' + pct(c.mean) + '%</b> · 90% band ' + pct(c.lo) + '–' + pct(c.hi) + '% (Beta 5th–95th percentile)</span>' +
        '</div>' +
      '</div></li>';
  }

  function sourceHtml(s) {
    var k = s.check, v;
    if (!k) v = '<span class="chip">not checked yet</span>';
    else if (k.status === 'verified') {
      v = '<a class="chip ok" href="https://pubmed.ncbi.nlm.nih.gov/' + esc(k.pmid) + '/" target="_blank" rel="noopener">✓ found on PubMed' + (k.match === 'close' ? ', title differs' : '') + '</a>' +
        (k.doi ? '<a class="chip" href="https://doi.org/' + esc(k.doi) + '" target="_blank" rel="noopener">DOI ' + esc(k.doi) + '</a>' : '');
    }
    else if (k.status === 'not_found') v = '<span class="chip con">✗ not found on PubMed</span>';
    else if (k.status === 'not_checked') v = '<span class="chip">can’t be checked on PubMed</span>';
    else v = '<span class="chip">check failed</span>';
    var real = k && k.status === 'verified' && k.match === 'close'
      ? '<span class="sm real">Real title on PubMed: ' + esc(k.title) + ' ' + esc(k.journal) + (k.year ? ', ' + esc(k.year) : '') + '</span>' : '';
    var typeNote = s.quotedType && s.quotedType !== s.type ? '<span class="chip">' + esc(TYPE[s.type]) + ' per PubMed (Claude said ' + esc(TYPE[s.quotedType].toLowerCase()) + ')</span>' : '<span class="chip">' + esc(TYPE[s.type]) + '</span>';
    return '<li><span class="st">' + esc(s.title) + '</span><span class="sm">' + esc(s.authors) + (s.year ? ' (' + esc(s.year) + ')' : '') + (s.venue ? ' · ' + esc(s.venue) : '') + '</span>' + real +
      '<span class="chips">' + v + typeNote + (s.doc ? '' : '<span class="chip ' + (s.stance === 'supports' ? 'sup' : s.stance === 'contradicts' ? 'con' : '') + '">' + esc(s.stance) + '</span>') +
      (s.doc ? (s.marker ? '<span class="chip">reference ' + esc(s.marker) + '</span>' : '') : '<span class="chip">cited in ' + s.recurrence + (s.recurrence === 1 ? ' run' : ' runs') + '</span>') +
      '<span class="chip">weight ' + s.weight.toFixed(2) + (s.penalty ? ', −' + s.penalty + ' vote' : '') + '</span></span></li>';
  }

  function identicalBanner(an) {
    if (!TL.identicalRuns(an)) return '';
    return '<div class="warnbox"><p><b>All ' + an.runs.length + ' runs came back word for word the same.</b> This analysis was made before a fix: the page was replaying a stored copy of the first answer instead of asking Claude again, so the agreement and trust scores here don’t mean anything.</p>' +
      '<button type="button" class="btn" data-action="reask">Ask this question again</button></div>';
  }

  function checkLine(an, sc) {
    var all = {};
    sc.claims.forEach(function (c) { c.sources.forEach(function (s) { all[s.key] = s; }); });
    var list = Object.keys(all).map(function (k) { return all[k]; });
    if (!list.length) return '<p class="checkline">No run cited a source, so there was nothing to check.</p>';
    if (!an.checks || !an.checks.length) {
      var btn = ui.checking ? '' : ui.mcp ? '<button type="button" class="btn" data-action="recheck">Check sources on PubMed</button>'
        : ui.mcp === null ? '<span>Open this page on claude.ai with the PubMed connector to check them.</span>' : '<span>Connecting to PubMed…</span>';
      return '<div class="checkline"><span>' + list.length + (list.length === 1 ? ' source, not checked yet.' : ' sources, not checked yet.') + '</span>' + btn +
        (ui.checkMsg ? '<span id="checkmsg" class="' + (ui.checking ? '' : 'warn') + '">' + esc(ui.checkMsg) + '</span>' : '') + '</div>';
    }
    var n = { exact: 0, close: 0, nf: 0, nc: 0 };
    list.forEach(function (s) {
      var k = s.check;
      if (k && k.status === 'verified') n[k.match === 'exact' ? 'exact' : 'close']++;
      else if (k && k.status === 'not_found') n.nf++;
      else n.nc++;
    });
    var rec = an.checks[an.checks.length - 1];
    return '<p class="checkline">Checked on PubMed ' + esc(fmtDate(rec.checkedAt)) + ': <b class="ok">' + (n.exact + n.close) + ' found</b>' +
      (n.close ? ' (' + n.close + ' under a different title)' : '') + ', <b class="' + (n.nf ? 'bad' : '') + '">' + n.nf + ' not found</b>' +
      (n.nc ? ', ' + n.nc + ' that PubMed doesn’t cover' : '') + '. Tap a claim to see each source.</p>';
  }

  function conflictStatement(an, c) {
    var id = c.conflictsWith[0];
    var cl = an.consensus.clusters.filter(function (x) { return x.id === id; })[0];
    return cl ? cl.statement : '';
  }

  function driftHtml(d) {
    var rows = [];
    d.matched.forEach(function (m) {
      var delta = pct(m.to) - pct(m.from);
      rows.push('<li><span>' + esc(m.statement) + '</span><span class="dv ' + (delta > 0 ? 'up' : delta < 0 ? 'down' : '') + '">' + pct(m.from) + ' → ' + pct(m.to) + (delta ? ' (' + (delta > 0 ? '+' : '') + delta + ')' : '') + '</span></li>');
    });
    d.added.forEach(function (m) { rows.push('<li><span>' + esc(m.statement) + '</span><span class="dv up">new · ' + pct(m.to) + '</span></li>'); });
    d.dropped.forEach(function (m) { rows.push('<li><span>' + esc(m.statement) + '</span><span class="dv down">gone · was ' + pct(m.from) + '</span></li>'); });
    return '<section class="sec drift"><h3>What changed since ' + esc(fmtDate(d.prevAt)) + '</h3>' +
      '<p class="lede">Compared with the earlier analysis of the same question. Claims are paired by wording, so treat close matches as approximate.</p>' +
      '<ul>' + rows.join('') + '</ul></section>';
  }

  /* ---------------- Ledger ---------------- */
  function blockLabel(b) {
    if (b.kind === 'genesis') return 'Genesis';
    if (b.kind === 'document') return 'Document fingerprint';
    if (b.kind === 'extract') return 'Claims and references';
    if (b.kind === 'run') {
      var owner = state.analyses.filter(function (a) { return a.id === b.analysisId; })[0];
      return (owner && owner.kind === 'document' ? 'Review run ' : 'Run ') + b.ref.split(':')[1];
    }
    if (b.kind === 'consensus') return 'Claim matching';
    if (b.kind === 'check') return 'Source check (PubMed)';
    return 'Seal';
  }
  function renderLedger() {
    var v = ui.verify, bad = v ? v.filter(function (x) { return !x.ok; })[0] : null;
    var an = current();
    var blocks = ui.allBlocks || !an ? state.ledger : state.ledger.filter(function (b) { return b.analysisId === an.id; });
    var vmap = {}; (v || []).forEach(function (x) { vmap[x.i] = x; });

    var verdict = '';
    if (v && !bad) verdict = '<p class="verdict ok">All ' + v.length + ' blocks check out. Each block’s contents match the fingerprint recorded when it was sealed, and every block points to the one before it.</p>';
    if (bad) {
      var bb = state.ledger.filter(function (b) { return b.i === bad.i; })[0];
      verdict = '<p class="verdict bad"><b>Block #' + bad.i + ' (' + esc(blockLabel(bb)) + ') doesn’t match.</b> ' +
        (bad.payloadOk ? 'Its header was altered.' : 'Its contents changed after they were sealed on ' + esc(fmtDate(bb.t)) + '.') +
        ' Hiding the edit would mean rewriting this block’s fingerprint and every block after it, and any copy of the chain head kept elsewhere, such as one anchored on a public blockchain, would no longer match.</p>';
    }

    var save;
    if (ui.saveMsg) save = ui.saveMsg;
    else if (ui.artifact === undefined) save = 'Checking whether this view can save…';
    else if (ui.artifact === null) save = 'This view can’t save, so analyses you run here last until you close the page.';
    else save = 'New analyses are saved into this page, so the ledger grows with each question.';
    if (ui.unsaved && !ui.saveMsg) save = 'Not saved: this view can’t save, so the newest analysis lasts until you close the page.';

    var pendingNote = isPending(an) ? '<p class="verdict">This document check isn’t in the ledger yet. Press Save to ledger above to seal it.</p>' : '';
    byId('ledger').innerHTML = '<h2>Ledger</h2>' +
      '<p class="lede">Every run, the claim matching and the final scores are written as blocks. Each block stores the SHA-256 fingerprint of its contents and of the block before it, so changing anything later breaks the chain from that point on.</p>' +
      '<div class="actions"><button type="button" class="btn" data-action="verify">Verify chain</button>' +
      (ui.tamper ? '<button type="button" class="btn" data-action="untamper">Undo the edit</button>'
                 : '<button type="button" class="btn danger" data-action="tamper"' + (an && !isPending(an) ? '' : ' disabled') + '>Simulate an edit to a sealed ' + (an && an.kind === 'document' ? 'claim' : 'run') + '</button>') +
      '<button type="button" class="btn" data-action="allblocks">' + (ui.allBlocks ? 'Show this analysis only' : 'Show all ' + state.ledger.length + ' blocks') + '</button></div>' +
      pendingNote + verdict + '<p class="savenote">' + esc(save) + '</p>' +
      '<div class="chainwrap" tabindex="0" aria-label="Ledger blocks"><ol class="chain">' + blocks.map(function (b) {
        var st = vmap[b.i];
        var stHtml = st ? (st.ok ? '<span class="bs ok">✓ checks out</span>' : '<span class="bs bad">✗ contents changed</span>') : '';
        var extra = b.kind === 'seal' && an ? (function () {
          var a = state.analyses.filter(function (x) { return x.id === b.analysisId; })[0];
          return a ? '<div class="h"><span>merkle</span><code>' + esc(short(a.seal.merkleRoot)) + '</code></div>' : '';
        })() : '';
        return '<li class="blk k-' + b.kind + (st && !st.ok ? ' bad' : '') + '">' +
          '<div class="blk-top"><span class="bi">#' + b.i + '</span><span>' + esc(blockLabel(b)) + '</span><span class="mono">' + esc(fmtDate(b.t)) + '</span>' + stHtml + '</div>' +
          '<div class="h"><span>hash</span><code>' + esc(short(b.hash)) + '</code></div>' +
          '<div class="h"><span>prev</span><code>' + esc(short(b.prev)) + '</code></div>' +
          '<div class="h"><span>content</span><code>' + esc(short(b.payloadHash)) + '</code></div>' + extra + '</li>';
      }).join('') + '</ol></div>';
  }

  /* ---------------- Methods ---------------- */
  function methodsHtml() {
    var W = TL.SOURCE_WEIGHT;
    return '<section class="methods" aria-label="How the score works"><h2>How the score works</h2>' +
      '<ol class="meth">' +
      '<li><h4>Ask the same question several times</h4><p><b>Why:</b> when a model is unsure, separate runs disagree, so disagreement is a direct reading of uncertainty. <b>How:</b> the page asks Claude 3, 5 or 7 times, each with no memory of the others, and records every answer with its claims and sources. <b>Result:</b> for each claim, how many runs made it.</p>' +
        '<p class="cite">Wang X. et al. (2023). Self-consistency improves chain of thought reasoning in language models. ICLR 2023, arXiv:2203.11171.</p></li>' +
      '<li><h4>Match claims by meaning</h4><p><b>Why:</b> runs word the same fact differently, so exact text matching would undercount agreement. <b>How:</b> a separate Claude call groups claims that state the same fact and flags pairs that can’t both be true. The paper uses two-way entailment checks; this prototype asks the model directly. <b>Result:</b> the claim rows above, and the conflicts that mark a claim Contested.</p>' +
        '<p class="cite">Farquhar S., Kossen J., Kuhn L. &amp; Gal Y. (2024). Detecting hallucinations in large language models using semantic entropy. Nature 630, 625–630.</p></li>' +
      '<li><h4>Check every source on PubMed</h4><p><b>Why:</b> language models can cite papers that don’t exist, or get a real paper’s title wrong. <b>How:</b> each source that looks like a journal article is searched on PubMed by first author, year (±1) and title words. The top results’ details are fetched and titles compared by the share of words they have in common. A match on at least 75% of the words, within a year, counts in full. A real paper by the same author on the same topic but under a different title counts at ' + pct(TL.CLOSE_MATCH) + '%. A source that can’t be found counts for nothing and adds ' + TL.NOT_FOUND_PENALTY + ' of a vote against the claim. Guidelines, books and web pages aren’t in PubMed, so they stay at half weight. Where PubMed labels a paper a systematic review or meta-analysis, that label replaces Claude’s. <b>Result:</b> the ✓ and ✗ marks on each source, with links to PubMed and the DOI.</p>' +
        '<p class="cite">PubMed, US National Library of Medicine (pubmed.ncbi.nlm.nih.gov), searched through the PubMed connector. Jaccard P. (1901). Étude comparative de la distribution florale dans une portion des Alpes et du Jura. Bulletin de la Société Vaudoise des Sciences Naturelles 37, 547–579.</p></li>' +
      '<li><h4>Weight sources by study design</h4><p><b>Why:</b> a systematic review is stronger evidence than a blog post. <b>How:</b> each cited source adds support (or opposition) worth: systematic review ' + W['systematic-review'] + ', peer-reviewed ' + W['peer-reviewed'] + ', government ' + W.government + ', book ' + W.book + ', preprint ' + W.preprint + ', news ' + W.news + ', other ' + W.other + ', blog ' + W.blog + '. That is multiplied by 1 + 0.25 for each extra run citing the same work (up to 2), then by the result of the PubMed check: 1 if found, ' + TL.CLOSE_MATCH + ' if found under a different title, 0 if not found, and ' + TL.UNVERIFIED + ' if it couldn’t be checked. <b>Result:</b> the “from sources” terms in each claim’s arithmetic.</p>' +
        '<p class="cite">Guyatt G.H. et al. (2008). GRADE: an emerging consensus on rating quality of evidence and strength of recommendations. BMJ 336, 924–926.</p></li>' +
      '<li><h4>Combine everything into a band</h4><p><b>Why:</b> a Beta distribution turns small counts into an honest range that narrows as evidence builds up. <b>How:</b> start from Beta(1, 1). α = 1 + runs that made the claim + source support. β = 1 + ' + TL.SILENT_WEIGHT + ' × runs that didn’t mention it + runs that said something incompatible + source opposition + ' + TL.NOT_FOUND_PENALTY + ' for each cited source that couldn’t be found. The dot is α/(α+β); the bar runs from the 5th to the 95th percentile. <b>Result:</b> Strong when the bar’s lower end is at least ' + pct(TL.TIERS.strong) + '%, Moderate at ' + pct(TL.TIERS.moderate) + '%, Thin below that, and Contested when a run disagreed and the estimate is under 60%. Thin means little evidence, not necessarily wrong.</p>' +
        '<p class="cite">Gelman A. et al. (2013). Bayesian Data Analysis, 3rd ed., chapter 2 (single-parameter models). CRC Press.</p></li>' +
      '<li><h4>Share the credit</h4><p><b>Why:</b> sources and models whose claims hold up should get credit for it. <b>How:</b> each claim’s trust is split among its supporting sources by weight; each run’s reliability is the average trust of its claims. <b>Result:</b> the Credit section.</p></li>' +
      '<li><h4>Seal it into a hash chain</h4><p><b>Why:</b> to prove what each run said and when, and that nothing was edited afterwards. <b>How:</b> each block stores the SHA-256 hash of its contents and of the previous block. Source checks get their own block, so checking an older analysis adds to the record instead of rewriting it. Every analysis ends with a seal holding the Merkle root of its runs. <b>Result:</b> Verify chain recomputes every hash. The Merkle root is the single value you would anchor on a public blockchain to make the record checkable by outsiders.</p>' +
        '<p class="cite">Haber S. &amp; Stornetta W.S. (1991). How to time-stamp a digital document. Journal of Cryptology 3, 99–111. Merkle R.C. (1987). A digital signature based on a conventional encryption function. CRYPTO ’87. Laurie B., Langley A. &amp; Kasper E. (2013). Certificate Transparency, RFC 6962. NIST (2015). FIPS 180-4 Secure Hash Standard.</p></li>' +
      '</ol>' +
      '<h3>Checking a document</h3><ol class="meth">' +
      '<li><h4>Read the file</h4><p><b>Why:</b> the claims have to come from the document’s own words. <b>How:</b> PDFs are read with PDF.js and Word files with mammoth.js, both in your browser; plain text is read directly. The main text is split from the reference list at its heading, and up to 45,000 characters of the main text are checked. <b>Result:</b> the text, plus a SHA-256 fingerprint so the exact file can be matched later.</p>' +
        '<p class="cite">Mozilla (2023). PDF.js, version 3.11.174. Williamson M. (2023). mammoth.js, version 1.6.0.</p></li>' +
      '<li><h4>Break it into claims</h4><p><b>Why:</b> trust is easier to judge one checkable statement at a time than for a whole document. <b>How:</b> Claude reads the text in parts and lists up to 40 factual claims, each with the exact quote and the citation markers attached to it, and matches each marker to an entry in the reference list. <b>Result:</b> the claim rows, each labelled cited or not.</p>' +
        '<p class="cite">Min S. et al. (2023). FActScore: fine-grained atomic evaluation of factual precision in long form text generation. EMNLP 2023.</p></li>' +
      '<li><h4>Check whether it’s properly cited</h4><p><b>Why:</b> a citation only helps if the source exists and actually says what the claim says. <b>How:</b> each cited reference is looked up on PubMed, by DOI when it has one, otherwise by author, year and title words. Every review run then reads the PubMed abstract and says whether the source backs the claim. If at least 60% of the votes say yes it’s Properly cited, 35–60% is Partly backed, and under 35% is Source doesn’t back it. A reference PubMed can’t find, or a marker that matches nothing in the reference list, is flagged. <b>Result:</b> the citation label on each claim.</p>' +
        '<p class="cite">Wadden D. et al. (2020). Fact or fiction: verifying scientific claims. EMNLP 2020.</p></li>' +
      '<li><h4>Score every claim, cited or not</h4><p><b>Why:</b> an uncited claim can still be right or wrong, so it gets a trust score from the reviews alone. <b>How:</b> Claude reviews every claim ' + 'several separate times. Each run votes supported (one vote for), partly (half for, half against), contradicted (one against) or unsure (a quarter each way). A cited source adds its study-design weight times the share of runs saying it backs the claim; a source that doesn’t back it adds half its weight against; a reference that can’t be traced adds ' + TL.NOT_FOUND_PENALTY + ' of a vote against. The same Beta band and tiers as above follow. <b>Result:</b> the trust band on each claim.</p></li>' +
      '</ol>' +
      '<div class="limits"><h3>What this prototype doesn’t do yet</h3><ul>' +
        '<li>For questions, a PubMed match shows the paper exists but not that it says what the claim says. Document checks do read the abstract, but an abstract isn’t the full paper.</li>' +
        '<li>Document checks look at up to 40 claims in the first 45,000 characters of the main text. Scanned PDFs need text recognition first.</li>' +
        '<li>Only biomedical and life-science journal articles can be checked, because that’s what PubMed covers. Guidelines, books and web pages stay unchecked at half weight.</li>' +
        '<li>The weights are set by hand. Calibrating them needs a set of questions with known answers, so that 80% trust means right about 80% of the time.</li>' +
        '<li>All runs use the same model. Adding other models would make agreement mean more.</li>' +
        '<li>The ledger lives inside this page. Anchoring each seal’s Merkle root on a public chain is what makes it tamper-evident to people who don’t trust you.</li>' +
      '</ul></div></section>';
  }

  /* ---------------- Running an analysis ---------------- */
  function runPrompt(q, i, n, nonce) {
    return 'You are run ' + i + ' of ' + n + ' independent research runs answering the same question (batch ' + nonce + '). Work only from your own knowledge, and answer in your own words.\n\n' +
      'Question: ' + q + '\n\n' +
      'Reply with JSON only, in exactly this shape:\n' +
      '{"answer":"3 to 6 sentences answering the question","claims":[{"text":"one self-contained factual claim from your answer, under 30 words","sources":[{"title":"exact title of the work","authors":"first author et al., or the organisation","year":2020,"venue":"journal, publisher or website","type":"systematic-review | peer-reviewed | government | preprint | book | news | blog | other","stance":"supports | contradicts | mentions"}]}]}\n\n' +
      'Rules:\n- List 3 to 7 claims that together cover your answer.\n' +
      '- Cite only works you are confident exist. If you are unsure, give that claim an empty sources list instead of guessing.\n' +
      '- stance says how the work bears on that specific claim.';
  }
  function judgePrompt(q, runs) {
    var lines = [];
    runs.forEach(function (r) { r.claims.forEach(function (c) { lines.push(c.id + ': ' + c.text); }); });
    return 'Below are factual claims taken from ' + runs.length + ' independent answers to the same question. Each claim has an id; the number after r is the run.\n\n' +
      'Question: ' + q + '\n\nClaims:\n' + lines.join('\n') + '\n\n' +
      'Group the claims into clusters. Every claim in a cluster must state the same fact, even if worded differently. A claim that only partly overlaps another goes in its own cluster. If two clusters make statements that cannot both be true, list each other\'s ids in conflictsWith.\n\n' +
      'Reply with JSON only, in exactly this shape:\n' +
      '{"summary":"2 to 4 sentences giving the answer most runs agree on, hedged where clusters conflict","clusters":[{"id":"k1","statement":"clear wording of the shared claim","members":["r1c2","r3c1"],"conflictsWith":["k4"]}]}\n\n' +
      'Every claim id must appear in exactly one cluster.';
  }
  function parseMaybe(out) {
    if (typeof out !== 'string') return out;
    var m = out.match(/\{[\s\S]*\}/);
    return JSON.parse(m ? m[0] : out);
  }
  function normaliseRun(out, i) {
    out = parseMaybe(out);
    if (!out || typeof out !== 'object') throw new Error('The run did not return JSON.');
    var claims = (Array.isArray(out.claims) ? out.claims : []).filter(function (c) { return c && (typeof c === 'string' || c.text); }).slice(0, 8);
    return {
      i: i, model: MODEL_LABEL, answer: String(out.answer || '').slice(0, 2000),
      claims: claims.map(function (c, j) {
        var text = typeof c === 'string' ? c : String(c.text);
        var sources = (Array.isArray(c.sources) ? c.sources : []).filter(function (s) { return s && s.title; }).slice(0, 4).map(function (s) {
          var y = parseInt(s.year, 10);
          return { title: String(s.title).slice(0, 300), authors: String(s.authors || '').slice(0, 120), year: isFinite(y) ? y : '',
            venue: String(s.venue || '').slice(0, 160), type: TL.normType(s.type), stance: TL.normStance(s.stance) };
        });
        return { id: 'r' + i + 'c' + (j + 1), text: text.slice(0, 400), sources: sources };
      })
    };
  }
  function normaliseConsensus(out, runs) {
    out = parseMaybe(out) || {};
    var known = {}, seen = {}, idMap = {}, clusters = [];
    runs.forEach(function (r) { r.claims.forEach(function (c) { known[c.id] = c; }); });
    (Array.isArray(out.clusters) ? out.clusters : []).forEach(function (cl) {
      if (!cl) return;
      var members = (Array.isArray(cl.members) ? cl.members : []).map(String).filter(function (m) { return known[m] && !seen[m]; });
      if (!members.length) return;
      members.forEach(function (m) { seen[m] = true; });
      var id = 'k' + (clusters.length + 1);
      if (cl.id != null && !idMap[String(cl.id)]) idMap[String(cl.id)] = id;
      clusters.push({ id: id, statement: String(cl.statement || known[members[0]].text).slice(0, 400), members: members,
        _c: Array.isArray(cl.conflictsWith) ? cl.conflictsWith.map(String) : [] });
    });
    Object.keys(known).forEach(function (m) {
      if (!seen[m]) clusters.push({ id: 'k' + (clusters.length + 1), statement: known[m].text, members: [m], _c: [] });
    });
    var conf = {};
    clusters.forEach(function (c) { conf[c.id] = {}; });
    clusters.forEach(function (c) {
      c._c.forEach(function (o) { var t = idMap[o]; if (t && t !== c.id) { conf[c.id][t] = 1; conf[t][c.id] = 1; } });
    });
    return {
      summary: String(out.summary || '').slice(0, 1500),
      clusters: clusters.map(function (c) { return { id: c.id, statement: c.statement, members: c.members, conflictsWith: Object.keys(conf[c.id]).sort() }; })
    };
  }

  function runAnalysis() {
    var q = byId('q').value.trim();
    var sample = ui.sample;
    if (!sample || ui.busy) return;
    if (q.length < 10) { ui.msg = 'Write a full question, at least a few words long.'; renderAsk(); return; }
    if (ui.tamper) untamper();
    var N = ui.runs, runs = [], stop = null, next = 2, nonce = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    ui.busy = true; ui.msg = null; ui.progress = { runs: new Array(N).fill('wait'), stage: 'runs' };
    renderAsk();

    function doRun(i) {
      ui.progress.runs[i - 1] = 'busy'; renderAsk();
      return Promise.resolve().then(function () { return sample.json(runPrompt(q, i, N, nonce), { modelTier: 'default', cache: false }); })
        .then(function (out) {
          var run = normaliseRun(out, i);
          if (!run.claims.length) throw new Error('no claims');
          runs.push(run); ui.progress.runs[i - 1] = 'done'; renderAsk();
        }, function (err) {
          ui.progress.runs[i - 1] = 'fail';
          if (err && (err.code === 'rate_limited' || err.code === 'not_granted')) stop = err.code;
          renderAsk();
        })
        .catch(function () { ui.progress.runs[i - 1] = 'fail'; renderAsk(); });
    }
    function worker() {
      if (stop || next > N) return Promise.resolve();
      var i = next++;
      return doRun(i).then(worker);
    }
    function fail(text) { ui.busy = false; ui.progress = null; ui.msg = text; renderAsk(); }

    doRun(1).then(function () {
      if (stop) return;
      return Promise.all([worker(), worker()]);
    }).then(function () {
      if (stop === 'not_granted') return fail('Claude access wasn’t allowed for this page, so nothing was run.');
      if (stop === 'rate_limited' && runs.length < 2) return fail('Claude is limiting how often this page can ask. Wait a minute, then try again.');
      if (runs.length < 2) return fail('Fewer than two runs came back with usable answers. Try again, or rephrase the question.');
      runs.sort(function (a, b) { return a.i - b.i; });
      ui.progress.stage = 'judge'; renderAsk();
      return Promise.resolve().then(function () { return sample.json(judgePrompt(q, runs), { modelTier: 'default', cache: false }); })
        .then(function (out) {
          var consensus = normaliseConsensus(out, runs);
          var an = { id: 'a' + Date.now().toString(36), question: q, createdAt: new Date().toISOString(), runs: runs, consensus: consensus };
          var hasSources = runs.some(function (r) { return r.claims.some(function (c) { return c.sources.length; }); });
          var checkMsg = null;
          var checking;
          if (!hasSources) checking = Promise.resolve();
          else if (!ui.mcp) { checkMsg = 'Sources weren’t checked: PubMed isn’t available in this view.'; checking = Promise.resolve(); }
          else {
            ui.progress.stage = 'check'; renderAsk();
            checking = checkSources(an, function (d, t) { ui.progress.checkDone = d; ui.progress.checkTotal = t; renderAsk(); })
              .then(function (checks) { TL.makeCheckRecord(an, checks, new Date().toISOString()); }, function (err) { checkMsg = checkErrMsg(err); });
          }
          return checking.then(function () { return { an: an, checkMsg: checkMsg }; });
        }, function (err) { throw { judge: err }; })
        .then(function (o) {
          var an = o.an;
          ui.progress.stage = 'seal'; renderAsk();
          an.seal = TL.makeSeal(an);
          TL.commitAnalysis(state, an, new Date().toISOString());
          ui.sel = an.id; ui.busy = false; ui.progress = null;
          if (stop === 'rate_limited') ui.msg = 'Some runs were skipped because Claude limited the request rate. The analysis uses the ' + runs.length + ' that finished.';
          if (o.checkMsg) ui.msg = (ui.msg ? ui.msg + ' ' : '') + o.checkMsg;
          ui.verify = TL.verifyChain(state);
          renderAll();
          var res = byId('results'); if (res) res.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
          save();
        }, function (e) {
          var err = e && e.judge;
          if (!err) { fail('Something went wrong while sealing this analysis. Try again.'); return; }
          fail(err.code === 'rate_limited' ? 'Claude is limiting how often this page can ask, so the claims couldn’t be matched. Wait a minute, then try again.'
            : 'The runs finished, but matching their claims failed. Try again.');
        });
    });
  }

  /* ---------------- Checking sources on PubMed ---------------- */
  var PUBMED = 'PubMed';
  var MCP_MSG = {
    server_not_connected: 'PubMed isn’t connected for you. Add it in claude.ai Settings → Connectors, then check again.',
    needs_reauth: 'PubMed needs reconnecting. Reconnect it in claude.ai Settings → Connectors, then check again.',
    selection_required: 'You have more than one PubMed connector. Choose one when claude.ai asks, then check again.',
    not_in_manifest: 'PubMed isn’t allowed for this page. Allow it when claude.ai asks, then check again.',
    approval_required: 'Checking sources needs your approval for PubMed. Open the page on claude.ai and allow it when asked.',
    blocked_by_policy: 'Your organisation’s settings block PubMed here, so sources weren’t checked.',
    not_granted: 'This view can’t use your connectors, so sources weren’t checked.',
    capability_disabled: 'This view can’t use your connectors, so sources weren’t checked.',
    capability_removed: 'This view can’t use your connectors, so sources weren’t checked.'
  };
  function checkErrMsg(err) {
    var code = err && err.code;
    return MCP_MSG[code] || ('PubMed didn’t answer' + (code ? ' (' + code + ')' : '') + ', so sources weren’t checked. You can try again from the analysis.');
  }
  function pubmed(tool, input) {
    return ui.mcp.callTool(PUBMED, tool, input).then(function (r) { return r && r.payload !== undefined ? r.payload : r; });
  }
  function pubmedRetry(tool, input) {
    return pubmed(tool, input).catch(function (err) {
      if (!err || !err.retryable) throw err;
      return new Promise(function (res) { setTimeout(res, (err.retryAfterMs || 1200) + Math.random() * 600); }).then(function () { return pubmed(tool, input); });
    });
  }
  function uniqueSources(an) {
    var out = {};
    an.runs.forEach(function (r) { r.claims.forEach(function (c) { (c.sources || []).forEach(function (s) { var k = TL.normTitle(s.title); if (k && !out[k]) out[k] = s; }); }); });
    return out;
  }
  function checkSources(an, onStep) {
    return checkItems(uniqueSources(an), onStep).then(function (r) { return r.checks; });
  }
  function checkItems(srcs, onStep) {
    var checks = {}, cand = {}, fatal = null, idx = 0, done = 0, arts = {};
    var toSearch = Object.keys(srcs).filter(function (k) {
      if (TL.shouldCheck(srcs[k])) return true;
      checks[k] = { status: 'not_checked', reason: 'PubMed only indexes biomedical and life-science journal articles.' };
      return false;
    });
    if (onStep) onStep(0, toSearch.length);
    function searchOne(k) {
      var qs = TL.pubmedQueries(srcs[k]);
      function next(qi) {
        if (fatal) return Promise.resolve();
        if (qi >= qs.length) { checks[k] = { status: 'not_found', candidates: 0 }; return Promise.resolve(); }
        return pubmedRetry('search_articles', { query: qs[qi], max_results: 5, sort: 'relevance' }).then(function (p) {
          var ids = (p && p.pmids) || [];
          if (ids.length) { cand[k] = ids.slice(0, 5).map(String); return; }
          return next(qi + 1);
        }, function (err) {
          if (err && MCP_MSG[err.code]) { fatal = err; return; }
          checks[k] = { status: 'error', reason: (err && err.code) || 'error' };
        });
      }
      return next(0).then(function () { done++; if (onStep) onStep(done, toSearch.length); });
    }
    function worker() { if (fatal || idx >= toSearch.length) return Promise.resolve(); var k = toSearch[idx++]; return searchOne(k).then(worker); }
    return Promise.all([worker(), worker(), worker()]).then(function () {
      if (fatal) throw fatal;
      var all = [];
      Object.keys(cand).forEach(function (k) { cand[k].forEach(function (p) { if (all.indexOf(p) < 0) all.push(p); }); });
      var chunks = [];
      for (var i = 0; i < all.length; i += 20) chunks.push(all.slice(i, i + 20));
      return chunks.reduce(function (pr, ch) {
        return pr.then(function () {
          return pubmedRetry('get_article_metadata', { pmids: ch }).then(function (p) {
            ((p && p.articles) || []).forEach(function (a) { var s = TL.slimArticle(a); if (s.pmid) arts[s.pmid] = s; });
          });
        });
      }, Promise.resolve()).then(function () {
        Object.keys(cand).forEach(function (k) {
          var list = cand[k].map(function (p) { return arts[p]; }).filter(Boolean);
          checks[k] = list.length ? TL.judgeCandidates(srcs[k], list) : { status: 'error', reason: 'no-metadata' };
        });
        return { checks: checks, arts: arts };
      });
    });
  }
  function recheck() {
    var an = current();
    if (!an || ui.checking || !ui.mcp) return;
    if (ui.tamper) untamper();
    ui.checking = true; ui.checkMsg = 'Looking up sources on PubMed…'; renderResults();
    checkSources(an, function (d, n) {
      ui.checkMsg = 'Looking up sources on PubMed… ' + d + ' of ' + n;
      var el = byId('checkmsg'); if (el) el.textContent = ui.checkMsg;
    }).then(function (checks) {
      var t = new Date().toISOString();
      TL.makeCheckRecord(an, checks, t);
      TL.appendCheckBlock(state, an, t);
      ui.checking = false; ui.checkMsg = null; ui.verify = TL.verifyChain(state);
      renderAll(); save();
    }, function (err) {
      ui.checking = false; ui.checkMsg = checkErrMsg(err); renderResults();
    });
  }

  /* ---------------- Checking a document ---------------- */
  var LIBS = {
    pdf: ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js'],
    docx: ['https://cdn.jsdelivr.net/npm/mammoth@1.6.0/mammoth.browser.min.js']
  };
  var CITE = { proper: 'Properly cited', partial: 'Cited, partly backed', miscited: 'Source doesn’t back it', unclear: 'Cited, support unclear',
    unchecked: 'Cited, can’t be checked', not_found: 'Reference not found', broken: 'Citation not in reference list', uncited: 'No citation' };
  var CITE_CLASS = { proper: 'good', partial: 'mid', miscited: 'bad', unclear: 'neutral', unchecked: 'neutral', not_found: 'bad', broken: 'bad', uncited: 'neutral' };
  var PROBLEM = { miscited: 1, not_found: 1, broken: 1 };

  function loadScript(src) {
    return new Promise(function (res, rej) {
      if (document.querySelector('script[data-lib="' + src + '"]')) return res();
      var s = document.createElement('script'); s.src = src; s.setAttribute('data-lib', src);
      s.onload = function () { res(); }; s.onerror = function () { s.remove(); rej(new Error('couldn’t load the file reader')); };
      document.head.appendChild(s);
    });
  }
  function loadLibs(list) { return list.reduce(function (p, src) { return p.then(function () { return loadScript(src); }); }, Promise.resolve()); }
  function fileKind(f) {
    var n = (f.name || '').toLowerCase();
    if (/\.pdf$/.test(n) || f.type === 'application/pdf') return 'pdf';
    if (/\.docx$/.test(n)) return 'docx';
    if (/\.(html?|xhtml)$/.test(n)) return 'html';
    if (/\.(txt|md|markdown|tex|csv)$/.test(n) || /^text\//.test(f.type || '')) return 'text';
    if (/\.doc$/.test(n)) return 'doc';
    return null;
  }
  function readFileText(f) {
    var kind = fileKind(f);
    if (kind === 'pdf') return loadLibs(LIBS.pdf).then(function () { return f.arrayBuffer(); }).then(function (buf) {
      return window.pdfjsLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true }).promise;
    }).then(function (pdf) {
      var n = Math.min(pdf.numPages, 80), pages = [], chain = Promise.resolve();
      for (var p = 1; p <= n; p++) (function (p) {
        chain = chain.then(function () { return pdf.getPage(p); }).then(function (pg) { return pg.getTextContent(); }).then(function (tc) {
          pages.push(tc.items.map(function (it) { return (it.str || '') + (it.hasEOL ? '\n' : ' '); }).join(''));
        });
      })(p);
      return chain.then(function () { return pages.join('\n\n'); });
    });
    if (kind === 'docx') return loadLibs(LIBS.docx).then(function () { return f.arrayBuffer(); }).then(function (buf) {
      return window.mammoth.extractRawText({ arrayBuffer: buf });
    }).then(function (r) { return r.value || ''; });
    if (kind === 'html') return f.text().then(function (t) { var d = new DOMParser().parseFromString(t, 'text/html'); return d.body ? d.body.innerText || d.body.textContent || '' : ''; });
    if (kind === 'text') return f.text();
    return Promise.reject({ user: kind === 'doc' ? 'Old Word files (.doc) can’t be read here. Save it as .docx or PDF and try again.' : 'This kind of file can’t be read here. Use a PDF, a Word .docx file or plain text.' });
  }
  function setFile(f) {
    ui.fileErr = null; ui.file = null;
    if (f) {
      if (!fileKind(f) || fileKind(f) === 'doc') ui.fileErr = fileKind(f) === 'doc' ? 'Old Word files (.doc) can’t be read here. Save it as .docx or PDF.' : 'Use a PDF, a Word .docx file or plain text.';
      else if (f.size > 15 * 1024 * 1024) ui.fileErr = 'That file is over 15 MB. Try a smaller file.';
      else ui.file = f;
    }
    renderFileInfo(); renderAsk();
  }
  function renderFileInfo() {
    var el = byId('fileinfo'); if (!el) return;
    if (ui.fileErr) { el.innerHTML = '<p class="warn">' + esc(ui.fileErr) + '</p>'; return; }
    if (!ui.file) { el.innerHTML = ''; return; }
    var kb = ui.file.size / 1024;
    el.innerHTML = '<p><b>' + esc(ui.file.name) + '</b> · ' + (kb > 1024 ? (kb / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(kb)) + ' KB') + ' · ' + esc(({ pdf: 'PDF', docx: 'Word', html: 'Web page', text: 'Text' })[fileKind(ui.file)]) + '</p>';
  }
  function renderMode() {
    var doc = ui.mode === 'document';
    byId('qwrap').hidden = doc; byId('docwrap').hidden = !doc;
    byId('tab-question').setAttribute('aria-selected', String(!doc)); byId('tab-document').setAttribute('aria-selected', String(doc));
  }
  function docProgressHtml(p) {
    var order = ['read', 'refs', 'claims', 'check', 'runs'], labels = { read: 'Read', refs: 'References', claims: 'Claims', check: 'PubMed', runs: 'Review' };
    var at = order.indexOf(p.step);
    var steps = order.map(function (s, i) { return '<li class="s-' + (i < at ? 'done' : i === at ? 'busy' : 'wait') + '">' + labels[s] + (i < at ? ' ✓' : '') + '</li>'; }).join('');
    var runs = p.step === 'runs' ? p.runs.map(function (s, i) { return '<li class="s-' + s + '">Run ' + (i + 1) + (s === 'done' ? ' ✓' : s === 'fail' ? ' ✗' : '') + '</li>'; }).join('') : '';
    return '<ol class="dots">' + steps + runs + '</ol><p>' + esc(p.text || '') + (p.total ? ' ' + p.done + ' of ' + p.total : '') + '</p>';
  }
  function mapLimit(items, limit, fn) {
    var out = new Array(items.length), i = 0;
    function worker() { if (i >= items.length) return Promise.resolve(); var k = i++; return Promise.resolve(fn(items[k], k)).then(function (v) { out[k] = v; return worker(); }); }
    var ws = []; for (var w = 0; w < Math.min(limit, items.length); w++) ws.push(worker());
    return Promise.all(ws).then(function () { return out; });
  }
  function askClaude(prompt) {
    return Promise.resolve().then(function () { return ui.sample.json(prompt, { modelTier: 'default', cache: false }); }).then(parseMaybe);
  }
  function refsPrompt(refText) {
    return 'Below is the reference list of a document. Split it into its entries, in order, and give each one a structured record.\n\n' +
      'Reply with JSON only, in exactly this shape:\n' +
      '{"references":[{"marker":"how the text cites it, such as [3] or 3. or Smith 2019","title":"title of the work","firstAuthor":"first author\'s surname only, or the organisation","year":2019,"venue":"journal, publisher or website","doi":"the DOI if one is written, otherwise empty","type":"systematic-review | peer-reviewed | government | preprint | book | news | blog | other"}]}\n\n' +
      'Keep the entries in the order they appear, at most 150. Copy titles as written.\n\nReference list:\n<<<\n' + refText + '\n>>>';
  }
  function normaliseRefs(out) {
    var list = Array.isArray(out && out.references) ? out.references : [];
    return list.filter(function (r) { return r && (r.title || r.firstAuthor); }).slice(0, 150).map(function (r, i) {
      var y = parseInt(r.year, 10);
      return { id: 'R' + (i + 1), marker: String(r.marker || '').slice(0, 30), title: String(r.title || '').slice(0, 300),
        authors: String(r.firstAuthor || r.authors || '').slice(0, 80), year: isFinite(y) ? y : '', venue: String(r.venue || '').slice(0, 160),
        doi: TL.cleanDoi(r.doi).slice(0, 120), type: TL.normType(r.type) };
    });
  }
  function claimsPrompt(name, chunk, ci, nChunks, k, refs, hasRefs) {
    var index = refs.length ? refs.map(function (r) { return r.id + ' ' + r.marker + ' ' + r.authors + ' ' + r.year + ' — ' + r.title.slice(0, 90); }).join('\n')
      : (hasRefs ? 'The reference list could not be read.' : 'This document has no reference list.');
    return 'You are reading part ' + (ci + 1) + ' of ' + nChunks + ' of a document called "' + name + '". Find the factual claims in this part: statements that assert something about the world that could be checked, such as findings, numbers, causes and effects, or facts presented as established. Skip opinions, aims, descriptions of what the authors did, and sentences that only signpost.\n\n' +
      'Keep the ' + k + ' most important claims in this part, in the order they appear. For each give:\n' +
      '- "text": the claim rewritten so it stands on its own, under 35 words\n' +
      '- "quote": the exact words in the document it comes from, under 30 words\n' +
      '- "markers": the citation markers attached to that sentence, exactly as written, such as "[12]" or "(Smith et al., 2019)". Empty list if none.\n' +
      '- "refs": the ids from the reference index below that those markers point to. Empty list if there are no markers or a marker matches nothing.\n\n' +
      'Reply with JSON only, in exactly this shape:\n{"claims":[{"text":"","quote":"","markers":[],"refs":[]}]}\n\n' +
      'Reference index:\n' + index + '\n\nDocument part:\n<<<\n' + chunk + '\n>>>';
  }
  function normaliseClaims(out, refs) {
    var known = {}; refs.forEach(function (r) { known[r.id] = true; });
    var list = Array.isArray(out && out.claims) ? out.claims : [];
    return list.filter(function (c) { return c && c.text; }).map(function (c) {
      return { id: '', text: String(c.text).slice(0, 400), quote: String(c.quote || '').slice(0, 300),
        markers: (Array.isArray(c.markers) ? c.markers : []).map(String).filter(Boolean).slice(0, 6).map(function (m) { return m.slice(0, 60); }),
        refs: (Array.isArray(c.refs) ? c.refs : []).map(String).filter(function (id, i, a) { return known[id] && a.indexOf(id) === i; }).slice(0, 6) };
    });
  }
  function reviewPrompt(an, group, i, n, nonce, arts) {
    var ex = an.doc.extract, refsById = {}, checks = (an.checks && an.checks.length) ? an.checks[an.checks.length - 1].checks : {};
    ex.refs.forEach(function (r) { refsById[r.id] = r; });
    var used = [];
    group.forEach(function (c) { c.refs.forEach(function (id) { if (used.indexOf(id) < 0) used.push(id); }); });
    var srcLines = used.map(function (id) {
      var r = refsById[id], k = checks[id], line = id + ': ' + r.authors + ' ' + r.year + '. "' + r.title + '". ' + r.venue + '.';
      if (k && k.status === 'verified') {
        var art = arts[k.pmid];
        line += ' Found on PubMed.' + (art && art.abstract ? ' Abstract: ' + art.abstract.slice(0, 800) : ' No abstract available.');
      } else if (k && k.status === 'not_found') line += ' NOT found on PubMed: it may not exist or may be cited wrongly.';
      else line += ' Not checked (outside PubMed): judge from the title and what you know.';
      return line;
    });
    var claimLines = group.map(function (c) {
      return c.id + ': ' + c.text + (c.refs.length ? ' [cites ' + c.refs.join(', ') + ']'
        : c.markers.length ? ' [cites "' + c.markers.join('", "') + '", which matches nothing in the reference list]' : ' [cites nothing]');
    });
    return 'You are reviewer ' + i + ' of ' + n + ', checking claims from a document on your own (batch ' + nonce + '). Use your own knowledge and the source details given, and judge each claim on its merits rather than on how confidently the document states it.\n\n' +
      'For each claim decide:\n' +
      '- "verdict": is the claim accurate, judged against the wider evidence you know? One of "supported", "partly", "contradicted", "unsure".\n' +
      '- "source": if the claim cites sources, do they back this specific claim? Use the abstracts where given. One of "yes", "partly", "no", "unclear". Use null when the claim cites nothing.\n\n' +
      'Sources cited by these claims:\n' + (srcLines.length ? srcLines.join('\n') : 'None.') + '\n\n' +
      'Claims:\n' + claimLines.join('\n') + '\n\n' +
      'Reply with JSON only, in exactly this shape:\n{"verdicts":[{"id":"d1","verdict":"supported","source":"yes"}]}\nInclude every claim id exactly once.';
  }
  function normaliseVerdicts(out, group) {
    var ids = {}; group.forEach(function (c) { ids[c.id] = true; });
    var seen = {}, list = Array.isArray(out && out.verdicts) ? out.verdicts : [];
    return list.filter(function (v) { return v && ids[v.id] && !seen[v.id] && (seen[v.id] = true); }).map(function (v) {
      return { id: String(v.id), verdict: TL.normVerdict(v.verdict), source: TL.normSupport(v.source) };
    });
  }
  function runDocument() {
    var file = ui.file;
    if (!file || !ui.sample || ui.busy) return;
    if (ui.tamper) untamper();
    var N = ui.runs, nonce = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var P = ui.progress = { kind: 'doc', step: 'read', text: 'Reading ' + file.name + '…', runs: new Array(N).fill('wait') };
    ui.busy = true; ui.msg = null; renderAsk();
    var text = '', split = null, refs = [], claims = [], checks = null, arts = {}, note = null, stop = null;
    readFileText(file).then(function (t) {
      text = String(t || '');
      if (text.replace(/\s+/g, '').length < 200) throw { user: 'This file has almost no readable text. If it’s a scanned PDF, it needs text recognition (OCR) first.' };
      split = TL.splitDocument(text);
      if (!split.chunks.length) throw { user: 'No body text was found in this file.' };
      P.step = 'refs'; P.text = split.hasRefs ? 'Reading the reference list…' : 'No reference list found, so citations can’t be traced.'; renderAsk();
      if (!split.hasRefs) return null;
      return askClaude(refsPrompt(split.refs)).then(function (out) { refs = normaliseRefs(out); });
    }).then(function () {
      P.step = 'claims'; P.text = 'Finding the claims and their citations…'; P.done = 0; P.total = split.chunks.length; renderAsk();
      var per = Math.max(4, Math.min(12, Math.ceil(40 / split.chunks.length)));
      return mapLimit(split.chunks, 2, function (chunk, ci) {
        return askClaude(claimsPrompt(file.name, chunk, ci, split.chunks.length, per, refs, split.hasRefs)).then(function (out) {
          P.done++; renderAsk(); return normaliseClaims(out, refs);
        });
      });
    }).then(function (lists) {
      claims = [].concat.apply([], lists).slice(0, 40);
      claims.forEach(function (c, i) { c.id = 'd' + (i + 1); });
      if (!claims.length) throw { user: 'Claude didn’t find any factual claims to check in this document.' };
      var cited = {}, items = {};
      claims.forEach(function (c) { c.refs.forEach(function (id) { cited[id] = true; }); });
      refs.forEach(function (r) { if (cited[r.id]) items[r.id] = r; });
      if (!Object.keys(items).length) return null;
      if (!ui.mcp) { note = 'PubMed isn’t available in this view, so references weren’t looked up.'; return null; }
      P.step = 'check'; P.text = 'Looking up the cited references on PubMed…'; P.done = 0; P.total = 0; renderAsk();
      return checkItems(items, function (d, t) { P.done = d; P.total = t; renderAsk(); })
        .then(function (res) { checks = res.checks; arts = res.arts; }, function (err) { note = checkErrMsg(err); });
    }).then(function () {
      var an = { id: 'doc' + Date.now().toString(36), kind: 'document', question: 'Document: ' + file.name, createdAt: new Date().toISOString(),
        doc: { file: { name: file.name, size: file.size, type: file.type || '', textHash: TL.sha256(text), chars: text.length,
                       bodyChars: split.bodyChars, analysedChars: split.analysedChars, truncated: split.truncated },
               extract: { hasRefs: split.hasRefs, refs: refs, claims: claims } },
        runs: [] };
      if (checks) TL.makeCheckRecord(an, checks, new Date().toISOString());
      P.step = 'runs'; P.text = 'Claude is reviewing every claim, ' + N + ' separate times…'; P.total = 0; renderAsk();
      var groups = [];
      for (var g = 0; g < claims.length; g += 20) groups.push(claims.slice(g, g + 20));
      var jobs = [], got = {}, left = {};
      for (var r = 1; r <= N; r++) { left[r] = groups.length; got[r] = { verdicts: [], failed: false }; groups.forEach(function (grp) { jobs.push({ r: r, g: grp }); }); }
      return mapLimit(jobs, 2, function (job) {
        if (stop) { got[job.r].failed = true; return null; }
        P.runs[job.r - 1] = 'busy'; renderAsk();
        return askClaude(reviewPrompt(an, job.g, job.r, N, nonce, arts)).then(function (out) {
          var v = normaliseVerdicts(out, job.g);
          if (!v.length) got[job.r].failed = true; else got[job.r].verdicts = got[job.r].verdicts.concat(v);
        }, function (err) {
          got[job.r].failed = true;
          if (err && (err.code === 'rate_limited' || err.code === 'not_granted')) stop = err.code;
        }).then(function () {
          if (--left[job.r] === 0) { P.runs[job.r - 1] = got[job.r].failed ? 'fail' : 'done'; renderAsk(); }
        });
      }).then(function () {
        for (var r = 1; r <= N; r++) if (!got[r].failed) an.runs.push({ i: r, model: MODEL_LABEL, verdicts: got[r].verdicts });
        return an;
      });
    }).then(function (an) {
      if (stop === 'not_granted') throw { user: 'Claude access wasn’t allowed for this page, so the document wasn’t reviewed.' };
      if (an.runs.length < 2) throw { user: stop === 'rate_limited' ? 'Claude is limiting how often this page can ask. Wait a minute, then try again.' : 'Fewer than two review runs came back. Try again.' };
      an.seal = TL.makeDocSeal(an);
      ui.pendingDoc = an; ui.sel = an.id; ui.docFilter = 'all';
      ui.busy = false; ui.progress = null; ui.msg = note;
      ui.verify = TL.verifyChain(state);
      renderAll();
      var res = byId('results'); if (res) res.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }).catch(function (e) {
      ui.busy = false; ui.progress = null;
      ui.msg = e && e.user ? e.user
        : e && e.code === 'rate_limited' ? 'Claude is limiting how often this page can ask. Wait a minute, then try again.'
        : e && e.code === 'not_granted' ? 'Claude access wasn’t allowed for this page, so the document wasn’t checked.'
        : 'Checking the document failed' + (e && e.message ? ' (' + e.message + ')' : '') + '. Try again.';
      renderAsk();
    });
  }
  function saveDoc() {
    var an = ui.pendingDoc; if (!an) return;
    if (!ui.artifact) { ui.saveMsg = 'This view can’t save, so this document check lasts until you close the page.'; renderLedger(); return; }
    if (ui.tamper) untamper();
    TL.commitDocument(state, an, new Date().toISOString());
    ui.pendingDoc = null; ui.verify = TL.verifyChain(state);
    renderAll(); save();
  }

  function renderDocResults(an, el) {
    var sc = TL.scoreDocument(an), N = sc.N, f = an.doc.file, ex = an.doc.extract, c = sc.cites;
    var cited = sc.claims.filter(function (x) { return x.cite !== 'uncited'; }).length;
    var problems = sc.claims.filter(function (x) { return PROBLEM[x.cite]; }).length;
    var low = sc.claims.filter(function (x) { return x.tier === 'thin' || x.tier === 'contested'; }).length;
    var parts = [];
    ['proper', 'partial', 'miscited', 'not_found', 'broken', 'unclear', 'unchecked'].forEach(function (k) {
      if (c[k]) parts.push(c[k] + ' ' + ({ proper: 'properly', partial: 'partly backed by their source', miscited: 'by a source that doesn’t back them',
        not_found: 'by a reference PubMed can’t find', broken: 'with a marker that matches nothing in the reference list',
        unclear: 'with support that’s unclear', unchecked: 'by sources outside PubMed' })[k]);
    });
    var summary = 'Claude found ' + sc.claims.length + ' factual claims. ' + (cited ? cited + (cited === 1 ? ' is cited: ' : ' are cited: ') + parts.join(', ') + '. ' : 'None are cited. ') +
      (c.uncited ? c.uncited + (c.uncited === 1 ? ' has no citation.' : ' have no citation.') : 'Every claim has a citation.');
    var notes = [];
    if (f.truncated) notes.push('Only the first ' + f.analysedChars.toLocaleString('en-GB') + ' characters of the main text (about ' + Math.round(100 * f.analysedChars / f.bodyChars) + '%) were checked.');
    if (!ex.hasRefs) notes.push('No reference list was found, so citations couldn’t be traced to their sources.');
    var checkTxt = '';
    if (an.checks && an.checks.length) {
      var ck = an.checks[an.checks.length - 1].checks, n = { f: 0, nf: 0, nc: 0 };
      Object.keys(ck).forEach(function (k) { var s = ck[k].status; if (s === 'verified') n.f++; else if (s === 'not_found') n.nf++; else n.nc++; });
      checkTxt = '<p class="checkline">Cited references checked on PubMed: <b class="ok">' + n.f + ' found</b>, <b class="' + (n.nf ? 'bad' : '') + '">' + n.nf + ' not found</b>' + (n.nc ? ', ' + n.nc + ' outside PubMed' : '') + '.</p>';
    } else if (ex.refs.length) checkTxt = '<p class="checkline">Cited references weren’t checked on PubMed.</p>';
    var saveBar = isPending(an) ? '<div class="savebar"><p><b>Not saved yet.</b> Saving adds the claims, short quotes and scores to this page’s ledger, where anyone you’ve shared the page with can read them. The document itself isn’t stored, only its fingerprint.</p>' +
      '<button type="button" class="go" data-action="savedoc"' + (ui.artifact ? '' : ' disabled') + '>Save to ledger</button>' + (ui.artifact === null ? '<span class="warn">This view can’t save.</span>' : '') + '</div>' : '';
    var filters = [['all', 'All', sc.claims.length], ['problems', 'Citation problems', problems], ['uncited', 'No citation', c.uncited || 0], ['low', 'Low trust', low], ['proper', 'Properly cited', c.proper || 0]];
    var shown = sc.claims.filter(function (x) {
      return ui.docFilter === 'all' || (ui.docFilter === 'problems' && PROBLEM[x.cite]) || (ui.docFilter === 'uncited' && x.cite === 'uncited') ||
        (ui.docFilter === 'low' && (x.tier === 'thin' || x.tier === 'contested')) || (ui.docFilter === 'proper' && x.cite === 'proper');
    });
    el.innerHTML = '<article class="result">' +
      '<header><p class="eyebrow">Document check · ' + esc(fmtDate(an.createdAt)) + ' · ' + N + ' review runs · ' + esc(MODEL_LABEL) + '</p>' +
      '<h2 class="q">' + esc(f.name) + '</h2><p class="summary">' + esc(summary) + '</p>' +
      notes.map(function (t) { return '<p class="checkline">' + esc(t) + '</p>'; }).join('') + checkTxt + saveBar + '</header>' +
      '<dl class="stats">' +
        '<div><dt>Claims checked</dt><dd>' + sc.claims.length + '</dd></div>' +
        '<div><dt>Properly cited</dt><dd>' + (c.proper || 0) + '</dd></div>' +
        '<div><dt>Citation problems</dt><dd>' + problems + '</dd></div>' +
        '<div><dt>No citation</dt><dd>' + (c.uncited || 0) + '</dd></div>' +
      '</dl>' +
      '<section class="sec"><h3>Claims in the document</h3>' +
      '<p class="lede">In the order they appear. The dot is the trust estimate and the bar its 90% band. Tap a claim to see the quote, its references and how each review run voted.</p>' +
      '<div class="filters" role="radiogroup" aria-label="Show">' + filters.map(function (fl) {
        return '<button type="button" role="radio" data-action="filter" data-f="' + fl[0] + '" aria-checked="' + (ui.docFilter === fl[0]) + '">' + fl[1] + ' <span>' + fl[2] + '</span></button>';
      }).join('') + '</div>' +
      '<div class="forest"><div class="forest-head"><div class="grid-row axis" aria-hidden="true"><span class="lbl">Trust</span><div class="ticks"><span style="left:0">0</span><span style="left:25%">25</span><span style="left:50%">50</span><span style="left:75%">75</span><span style="left:100%">100%</span></div><span></span></div></div>' +
      (shown.length ? '<ol class="claims">' + shown.map(function (x, idx) { return docClaimHtml(x, idx, an, N); }).join('') + '</ol>' : '<p class="nosrc" style="padding:12px 0">No claims in this group.</p>') +
      '</div></section></article>';
  }
  function docClaimHtml(c, idx, an, N) {
    var sz = Math.round(7 + Math.min(11, (c.alpha + c.beta) * 1.1));
    var V = { supported: 'S', partly: 'P', contradicted: 'C', unsure: '?' }, VL = { supported: 'supported', partly: 'partly supported', contradicted: 'contradicted', unsure: 'unsure' };
    var dots = c.votes.map(function (v) { return '<span class="rdot v-' + v.verdict + '" title="Run ' + v.i + ': ' + VL[v.verdict] + (v.source ? ', source ' + v.source : '') + '">' + V[v.verdict] + '</span>'; }).join('');
    var tally = {}; c.votes.forEach(function (v) { tally[v.verdict] = (tally[v.verdict] || 0) + 1; });
    var tallyTxt = ['supported', 'partly', 'contradicted', 'unsure'].filter(function (k) { return tally[k]; }).map(function (k) { return tally[k] + ' ' + VL[k]; }).join(', ');
    var st = {}; c.votes.forEach(function (v) { if (v.source) st[v.source] = (st[v.source] || 0) + 1; });
    var stTxt = ['yes', 'partly', 'no', 'unclear'].filter(function (k) { return st[k]; }).map(function (k) { return st[k] + ' ' + k; }).join(', ');
    var refs = c.refs.length ? '<ul class="srcs">' + c.refs.map(function (x) {
      return sourceHtml({ title: x.ref.title, authors: x.ref.authors, year: x.ref.year, venue: x.ref.venue, type: x.type, quotedType: x.quotedType,
        stance: c.share == null ? 'unclear' : c.share >= 0.6 ? 'supports' : c.share < 0.35 ? 'contradicts' : 'mentions', recurrence: 0, weight: x.weight, penalty: x.check && x.check.status === 'not_found' ? TL.NOT_FOUND_PENALTY : 0, check: x.check, doc: true, marker: x.ref.marker });
    }).join('') + '</ul>' : c.markers.length ? '<p class="nosrc">Cites ' + esc(c.markers.join(', ')) + ', which matches nothing in the reference list.</p>' : '<p class="nosrc">No citation in the document.</p>';
    return '<li class="t-' + c.tier + '">' +
      '<button type="button" class="claim-head grid-row" data-action="claim" aria-expanded="false" aria-controls="cb-' + esc(c.id) + '">' +
        '<span class="ctext"><span>' + esc(c.statement) + '</span><span class="tags"><span class="pill">' + TIER[c.tier] + '</span><span class="cite c-' + CITE_CLASS[c.cite] + '">' + esc(CITE[c.cite]) + '</span></span></span>' +
        '<span class="plot" aria-hidden="true"><span class="band" style="left:' + (c.lo * 100).toFixed(1) + '%;width:' + ((c.hi - c.lo) * 100).toFixed(1) + '%;--o:' + (((c.mean - c.lo) / Math.max(0.001, c.hi - c.lo)) * 100).toFixed(0) + '%;--d:' + (reduceMotion ? 0 : Math.min(idx, 12) * 0.05).toFixed(2) + 's"></span>' +
        '<span class="pt" style="left:' + (c.mean * 100).toFixed(1) + '%;--sz:' + sz + 'px"></span></span>' +
        '<span class="num"><b>' + pct(c.mean) + '</b><small>' + pct(c.lo) + '–' + pct(c.hi) + '</small></span>' +
        '<span class="sr">Trust ' + pct(c.mean) + ' percent, 90 percent band ' + pct(c.lo) + ' to ' + pct(c.hi) + '. ' + esc(CITE[c.cite]) + '.</span>' +
      '</button>' +
      '<div class="claim-body" id="cb-' + esc(c.id) + '" hidden>' +
        (c.quote ? '<blockquote class="quote">“' + esc(c.quote) + '”' + (c.markers.length ? ' <span class="mk">' + esc(c.markers.join(' ')) + '</span>' : '') + '</blockquote>' : '') +
        '<div class="runrow"><span>Review runs:</span>' + dots + '<span>' + esc(tallyTxt) + '</span></div>' +
        (stTxt ? '<p class="runrow">Does the cited source back it? ' + esc(stTxt) + '.</p>' : '') + refs +
        '<div class="maths">' +
          '<span><b>α</b> = 1 + ' + c.runFor.toFixed(2) + ' from review votes' + (c.refs.length ? ' + ' + c.sup.toFixed(2) + ' from the cited source' : '') + ' = <b>' + c.alpha.toFixed(2) + '</b></span>' +
          '<span><b>β</b> = 1 + ' + c.runAgainst.toFixed(2) + ' from review votes' + (c.refs.length ? ' + ' + c.con.toFixed(2) + ' because the source doesn’t fully back it' : '') + (c.pen ? ' + ' + c.pen.toFixed(2) + ' for a reference that can’t be traced' : '') + ' = <b>' + c.beta.toFixed(2) + '</b></span>' +
          '<span>trust = α/(α+β) = <b>' + pct(c.mean) + '%</b> · 90% band ' + pct(c.lo) + '–' + pct(c.hi) + '%</span>' +
        '</div>' +
      '</div></li>';
  }

  function save() {
    if (!ui.artifact) { ui.unsaved = true; renderLedger(); return; }
    ui.saveMsg = 'Saving into the ledger…'; renderLedger();
    Promise.resolve().then(function () { return ui.artifact.publish(TL.buildDocument(state, STYLE_SRC, SCRIPT_SRC)); })
      .then(function () { ui.saveMsg = null; ui.unsaved = false; renderLedger(); },
        function (err) {
          var code = err && err.code;
          ui.saveMsg = code === 'conflict' ? 'Another copy of this page saved at the same moment, so this analysis wasn’t kept. Run it again to add it.'
            : (code === 'not_granted' || code === 'not_writer') ? 'You can view this page but not save to it, so this analysis lasts until you close the page.'
            : 'Saving failed' + (err && err.message ? ' (' + err.message + ')' : '') + '. The analysis stays on screen until you close the page.';
          renderLedger();
        });
  }

  /* ---------------- Tamper demo ---------------- */
  function tamper() {
    var an = current(); if (!an || ui.tamper || isPending(an)) return;
    var c = an.kind === 'document' ? an.doc.extract.claims[0] : an.runs[Math.min(1, an.runs.length - 1)].claims[0];
    ui.tamper = { anId: an.id, claimId: c.id, original: c.text };
    c.text = 'It is certain that ' + c.text.charAt(0).toLowerCase() + c.text.slice(1);
    ui.verify = TL.verifyChain(state);
    renderMast(); renderResults(); renderLedger();
  }
  function untamper() {
    if (!ui.tamper) return;
    var an = state.analyses.filter(function (a) { return a.id === ui.tamper.anId; })[0];
    if (an && an.kind === 'document') an.doc.extract.claims.forEach(function (c) { if (c.id === ui.tamper.claimId) c.text = ui.tamper.original; });
    else if (an) an.runs.forEach(function (r) { r.claims.forEach(function (c) { if (c.id === ui.tamper.claimId) c.text = ui.tamper.original; }); });
    ui.tamper = null;
    ui.verify = TL.verifyChain(state);
    renderMast(); renderResults(); renderLedger();
  }

  /* ---------------- Events ---------------- */
  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-action]'); if (!t || t.disabled) return;
    var a = t.getAttribute('data-action');
    if (a === 'runs') { ui.runs = Number(t.getAttribute('data-n')); renderAsk(); }
    else if (a === 'go') runAnalysis();
    else if (a === 'pick') {
      if (ui.tamper) untamper();
      ui.sel = t.getAttribute('data-id'); renderHistory(); renderResults(); renderLedger();
      byId('results').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }
    else if (a === 'claim' || a === 'run') {
      var body = byId(t.getAttribute('aria-controls'));
      var open = t.getAttribute('aria-expanded') !== 'true';
      t.setAttribute('aria-expanded', String(open)); body.hidden = !open;
    }
    else if (a === 'verify') { ui.verify = TL.verifyChain(state); renderMast(); renderLedger(); }
    else if (a === 'tamper') tamper();
    else if (a === 'untamper') untamper();
    else if (a === 'allblocks') { ui.allBlocks = !ui.allBlocks; renderLedger(); }
    else if (a === 'recheck') recheck();
    else if (a === 'mode') { ui.mode = t.getAttribute('data-mode'); renderMode(); renderAsk(); }
    else if (a === 'godoc') runDocument();
    else if (a === 'savedoc') saveDoc();
    else if (a === 'filter') { ui.docFilter = t.getAttribute('data-f'); renderResults(); }
    else if (a === 'reask') {
      var cur = current(); if (!cur) return;
      byId('q').value = cur.question; ui.msg = null; renderAsk();
      byId('q').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' }); byId('q').focus();
    }
  });

  app.addEventListener('change', function (e) { if (e.target && e.target.id === 'file') setFile(e.target.files && e.target.files[0]); });
  app.addEventListener('dragover', function (e) { var d = e.target.closest && e.target.closest('#drop'); if (d) { e.preventDefault(); d.classList.add('over'); } });
  app.addEventListener('dragleave', function (e) { var d = e.target.closest && e.target.closest('#drop'); if (d) d.classList.remove('over'); });
  app.addEventListener('drop', function (e) {
    var d = e.target.closest && e.target.closest('#drop'); if (!d) return;
    e.preventDefault(); d.classList.remove('over');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
  });

  function renderAll() { renderMast(); renderAsk(); renderHistory(); renderResults(); renderLedger(); }

  function waitForClaude(ms) {
    return new Promise(function (res) {
      var t0 = Date.now();
      (function tick() {
        if (window.claude && typeof window.claude.use === 'function') return res(window.claude);
        if (Date.now() - t0 > ms) return res(null);
        setTimeout(tick, 100);
      })();
    });
  }
  function connect() {
    waitForClaude(4000).then(function (c) {
      if (!c) { ui.sample = null; ui.artifact = null; ui.mcp = null; renderAsk(); renderResults(); renderLedger(); return; }
      c.use('sample').then(function (s) { ui.sample = s || null; renderAsk(); }, function () { ui.sample = null; renderAsk(); });
      c.use('artifact').then(function (a) { ui.artifact = a || null; renderLedger(); }, function () { ui.artifact = null; renderLedger(); });
      c.use('mcp').then(function (m) { ui.mcp = m || null; renderAsk(); renderResults(); }, function () { ui.mcp = null; renderAsk(); renderResults(); });
    });
  }

  function boot(data) {
    data = data || {};
    if (data.sel && state.analyses.some(function (a) { return a.id === data.sel; })) ui.sel = data.sel;
    if (data.runs) ui.runs = data.runs;
    if (data.mode) ui.mode = data.mode;
    if (data.pendingDoc && data.pendingDoc.kind === 'document') { ui.pendingDoc = data.pendingDoc; if (data.sel === data.pendingDoc.id) ui.sel = data.sel; }
    renderShell();
    renderMode();
    if (data.q) byId('q').value = data.q;
    ui.verify = TL.verifyChain(state);
    renderAll();
    connect();
  }
  try {
    var hot = window.claude && window.claude.hot;
    if (hot && hot.snapshot) hot.snapshot(function () { var q = byId('q'); return { sel: ui.sel, runs: ui.runs, q: q ? q.value : '', mode: ui.mode, pendingDoc: ui.pendingDoc }; });
    if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
  } catch (e) { boot({}); }
})();
