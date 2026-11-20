/* Trust Ledger core: hashing, scoring and the ledger. Used by the page and by the build script. */
var TL = (function () {
  'use strict';

  /* ---------- SHA-256 (FIPS 180-4), synchronous so it works in any frame ---------- */
  var K = [], H0 = [];
  (function () {
    var n = 2;
    function isPrime(x) { for (var d = 2; d * d <= x; d++) if (x % d === 0) return false; return true; }
    while (K.length < 64) {
      if (isPrime(n)) {
        if (H0.length < 8) H0.push((Math.sqrt(n) % 1) * 4294967296 >>> 0);
        K.push((Math.cbrt(n) % 1) * 4294967296 >>> 0);
      }
      n++;
    }
  })();
  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
  function sha256(str) {
    var bytes = new TextEncoder().encode(String(str));
    var l = bytes.length;
    var r = (l + 1) % 64;
    var zeros = r <= 56 ? 56 - r : 120 - r;
    var total = l + 1 + zeros + 8;
    var m = new Uint8Array(total);
    m.set(bytes); m[l] = 0x80;
    var dv = new DataView(m.buffer);
    dv.setUint32(total - 8, Math.floor(l / 0x20000000));
    dv.setUint32(total - 4, (l * 8) >>> 0);
    var H = H0.slice();
    var w = new Uint32Array(64);
    for (var off = 0; off < total; off += 64) {
      for (var i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (i = 16; i < 64; i++) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H = [(H[0] + a) >>> 0, (H[1] + b) >>> 0, (H[2] + c) >>> 0, (H[3] + d) >>> 0,
           (H[4] + e) >>> 0, (H[5] + f) >>> 0, (H[6] + g) >>> 0, (H[7] + h) >>> 0];
    }
    return H.map(function (x) { return x.toString(16).padStart(8, '0'); }).join('');
  }

  /* Canonical JSON: sorted keys, so the same content always hashes the same. */
  function canon(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    return '{' + Object.keys(v).filter(function (k) { return v[k] !== undefined; }).sort()
      .map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
  }

  /* Merkle root over hex hashes (pairs hashed together; an odd one out is paired with itself). */
  function merkleRoot(hashes) {
    if (!hashes.length) return sha256('');
    var level = hashes.slice();
    while (level.length > 1) {
      var next = [];
      for (var i = 0; i < level.length; i += 2) next.push(sha256(level[i] + (level[i + 1] || level[i])));
      level = next;
    }
    return level[0];
  }

  /* ---------- Beta distribution ---------- */
  function lgamma(x) {
    var c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
      -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
    x -= 1;
    var a = c[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += c[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function betacf(a, b, x) {
    var FPMIN = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d; var h = d;
    for (var m = 1; m <= 300; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; var del = d * c; h *= del;
      if (Math.abs(del - 1) < 3e-14) break;
    }
    return h;
  }
  function betaCdf(x, a, b) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  function betaQuantile(p, a, b) {
    var lo = 0, hi = 1;
    for (var i = 0; i < 60; i++) { var mid = (lo + hi) / 2; if (betaCdf(mid, a, b) < p) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  /* ---------- Scoring ---------- */
  var METHOD = 'trust-v2';
  var SOURCE_WEIGHT = {
    'systematic-review': 0.95, 'peer-reviewed': 0.85, 'government': 0.8, 'book': 0.65,
    'preprint': 0.55, 'news': 0.4, 'other': 0.3, 'blog': 0.25
  };
  var UNVERIFIED = 0.5;      // a source nobody has checked counts at half weight
  var CLOSE_MATCH = 0.8;     // found on PubMed, but the title Claude quoted differs from the real one
  var NOT_FOUND_PENALTY = 0.25; // a citation that can't be found counts a quarter vote against the claim
  var SILENT_WEIGHT = 0.5;   // a run that simply doesn't mention a claim counts as half a vote against it
  var TIERS = { strong: 0.6, moderate: 0.35 };

  function normType(t) {
    t = String(t || '').toLowerCase();
    if (/system|meta-?anal/.test(t)) return 'systematic-review';
    if (/peer|journal|trial|rct|cohort|study|review/.test(t)) return 'peer-reviewed';
    if (/gov|guideline|agency|official|nhs|nice|who|cdc/.test(t)) return 'government';
    if (/preprint|arxiv|medrxiv|biorxiv/.test(t)) return 'preprint';
    if (/book/.test(t)) return 'book';
    if (/news|press/.test(t)) return 'news';
    if (/blog/.test(t)) return 'blog';
    return 'other';
  }
  function normStance(s) {
    s = String(s || '').toLowerCase();
    if (/contra|refut|against|oppos|disput/.test(s)) return 'contradicts';
    if (/support|confirm/.test(s)) return 'supports';
    return 'mentions';
  }
  function normTitle(t) { return String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 90); }
  function normQ(q) { return String(q || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  function r3(x) { return Math.round(x * 1000) / 1000; }

  function latestChecks(an) {
    return an.checks && an.checks.length ? (an.checks[an.checks.length - 1].checks || {}) : null;
  }
  function scoreAnalysis(an) {
    var runs = an.runs, N = runs.length;
    var checks = latestChecks(an);
    var claimById = {}, runOf = {}, srcRuns = {};
    runs.forEach(function (r) {
      r.claims.forEach(function (c) {
        claimById[c.id] = c; runOf[c.id] = r.i;
        (c.sources || []).forEach(function (s) {
          var k = normTitle(s.title); if (!k) return;
          (srcRuns[k] = srcRuns[k] || {})[r.i] = true;
        });
      });
    });
    var clusterRuns = {};
    an.consensus.clusters.forEach(function (cl) {
      var set = {};
      cl.members.forEach(function (m) { if (runOf[m] != null) set[runOf[m]] = true; });
      clusterRuns[cl.id] = set;
    });

    var claims = an.consensus.clusters.map(function (cl) {
      var inSet = clusterRuns[cl.id];
      var inRuns = Object.keys(inSet).map(Number).sort(function (a, b) { return a - b; });
      var k = inRuns.length;
      var conflictSet = {};
      (cl.conflictsWith || []).forEach(function (oid) {
        Object.keys(clusterRuns[oid] || {}).forEach(function (ri) { if (!inSet[ri]) conflictSet[ri] = true; });
      });
      var conflictRuns = Object.keys(conflictSet).map(Number).sort(function (a, b) { return a - b; });
      var c = conflictRuns.length;
      var silent = Math.max(0, N - k - c);

      var srcMap = {};
      cl.members.forEach(function (m) {
        var cc = claimById[m]; if (!cc) return;
        (cc.sources || []).forEach(function (s) {
          var key = normTitle(s.title); if (!key) return;
          var e = srcMap[key] || (srcMap[key] = {
            key: key, title: s.title, authors: s.authors || '', year: s.year || '', venue: s.venue || '',
            type: normType(s.type), votes: { supports: 0, contradicts: 0, mentions: 0 }
          });
          e.votes[normStance(s.stance)]++;
        });
      });
      var sources = Object.keys(srcMap).map(function (key) {
        var s = srcMap[key];
        var stance = s.votes.contradicts > s.votes.supports ? 'contradicts' : (s.votes.supports > 0 ? 'supports' : 'mentions');
        var recurrence = Object.keys(srcRuns[key] || {}).length || 1;
        var rec = Math.min(1 + 0.25 * (recurrence - 1), 2);
        var chk = checks ? checks[key] || null : null;
        var type = chk && chk.status === 'verified' && chk.type ? chk.type : s.type;
        var mult = !chk ? UNVERIFIED : chk.status === 'verified' ? (chk.match === 'exact' ? 1 : CLOSE_MATCH)
          : chk.status === 'not_found' ? 0 : UNVERIFIED;
        var weight = stance === 'mentions' ? 0 : (SOURCE_WEIGHT[type] || 0.3) * rec * mult;
        var penalty = chk && chk.status === 'not_found' ? NOT_FOUND_PENALTY : 0;
        return { key: key, title: s.title, authors: s.authors, year: s.year, venue: s.venue, type: type, quotedType: s.type,
          stance: stance, recurrence: recurrence, weight: weight, mult: mult, penalty: penalty, check: chk };
      }).sort(function (a, b) { return b.weight - a.weight; });

      var sup = sum(sources.filter(function (s) { return s.stance === 'supports'; }).map(function (s) { return s.weight; }));
      var con = sum(sources.filter(function (s) { return s.stance === 'contradicts'; }).map(function (s) { return s.weight; }));
      var alpha = 1 + k + sup;
      var pen = sum(sources.map(function (s) { return s.penalty; }));
      var beta = 1 + SILENT_WEIGHT * silent + c + con + pen;
      var mean = alpha / (alpha + beta);
      var lo = betaQuantile(0.05, alpha, beta), hi = betaQuantile(0.95, alpha, beta);
      var tier = (c > 0 && mean < 0.6) ? 'contested' : lo >= TIERS.strong ? 'strong' : lo >= TIERS.moderate ? 'moderate' : 'thin';
      return { id: cl.id, statement: cl.statement, members: cl.members, conflictsWith: cl.conflictsWith || [],
        inRuns: inRuns, conflictRuns: conflictRuns, k: k, c: c, silent: silent, sources: sources,
        sup: sup, con: con, pen: pen, alpha: alpha, beta: beta, mean: mean, lo: lo, hi: hi, tier: tier };
    });
    claims.sort(function (a, b) { return b.mean - a.mean; });

    var consensus = claims.filter(function (x) { return x.k * 2 >= N; }).map(function (x) { return x.id; });
    var agreement = N && consensus.length ? sum(runs.map(function (r) {
      var mine = claims.filter(function (x) { return x.inRuns.indexOf(r.i) >= 0; }).map(function (x) { return x.id; });
      var inter = mine.filter(function (id) { return consensus.indexOf(id) >= 0; }).length;
      var uni = mine.length + consensus.length - inter;
      return uni ? inter / uni : 0;
    })) / N : 0;

    var credit = {};
    claims.forEach(function (cl) {
      var supp = cl.sources.filter(function (s) { return s.stance === 'supports' && s.weight > 0; });
      var tot = sum(supp.map(function (s) { return s.weight; }));
      supp.forEach(function (s) {
        var e = credit[s.key] || (credit[s.key] = { key: s.key, title: s.title, authors: s.authors, year: s.year,
          venue: s.venue, type: s.type, credit: 0, claims: 0 });
        e.credit += cl.mean * s.weight / tot; e.claims++;
      });
    });
    var sourceCredit = Object.keys(credit).map(function (k) { return credit[k]; });
    var totalCredit = sum(sourceCredit.map(function (s) { return s.credit; }));
    sourceCredit.forEach(function (s) { s.share = totalCredit ? s.credit / totalCredit : 0; });
    sourceCredit.sort(function (a, b) { return b.credit - a.credit; });

    var runReliability = runs.map(function (r) {
      var mine = claims.filter(function (x) { return x.inRuns.indexOf(r.i) >= 0; });
      return { i: r.i, model: r.model, n: mine.length,
        reliability: mine.length ? sum(mine.map(function (x) { return x.mean; })) / mine.length : 0,
        unique: mine.filter(function (x) { return x.k === 1; }).length };
    });

    var counts = { strong: 0, moderate: 0, thin: 0, contested: 0 };
    claims.forEach(function (x) { counts[x.tier]++; });
    return { N: N, claims: claims, agreement: agreement, sourceCredit: sourceCredit, runReliability: runReliability, counts: counts };
  }

  /* ---------- Ledger ---------- */
  var ZERO = new Array(65).join('0');
  function runPayload(an, r) { return { question: an.question, run: r }; }
  function headOf(b) { return { i: b.i, t: b.t, kind: b.kind, analysisId: b.analysisId, ref: b.ref, prev: b.prev, payloadHash: b.payloadHash }; }
  function makeBlock(prevHash, i, kind, analysisId, ref, payloadHash, t) {
    var head = { i: i, t: t, kind: kind, analysisId: analysisId, ref: ref, prev: prevHash, payloadHash: payloadHash };
    var b = headOf(head); b.hash = sha256(canon(head)); return b;
  }
  function makeGenesis(state, t) {
    state.ledger = [makeBlock(ZERO, 0, 'genesis', null, 'genesis', sha256(canon(state.genesis)), t)];
  }
  function makeSeal(an) {
    var sc = scoreAnalysis(an), scores = {};
    sc.claims.forEach(function (c) { scores[c.id] = [r3(c.mean), r3(c.lo), r3(c.hi)]; });
    return {
      method: METHOD,
      merkleRoot: merkleRoot(an.runs.map(function (r) { return sha256(canon(runPayload(an, r))); })),
      agreement: r3(sc.agreement),
      scores: scores
    };
  }
  function commitAnalysis(state, an, t) {
    var prev = state.ledger[state.ledger.length - 1];
    function add(kind, ref, payload) {
      var b = makeBlock(prev.hash, prev.i + 1, kind, an.id, ref, sha256(canon(payload)), t);
      state.ledger.push(b); prev = b;
    }
    an.runs.forEach(function (r) { add('run', 'run:' + r.i, runPayload(an, r)); });
    add('consensus', 'consensus', an.consensus);
    (an.checks || []).forEach(function (c, i) { add('check', 'check:' + i, c); });
    add('seal', 'seal', an.seal);
    state.analyses.push(an);
  }
  /* A record of source checks, with the scores they produce. Added to an analysis and, if it is already sealed, to the end of the chain. */
  function makeCheckRecord(an, checks, t) {
    var rec = { method: 'pubmed-v1', source: 'PubMed', checkedAt: t, checks: checks };
    an.checks = (an.checks || []).concat([rec]);
    if (an.kind === 'document' && !(an.runs && an.runs.length)) return rec;
    var sc = an.kind === 'document' ? scoreDocument(an) : scoreAnalysis(an), scores = {};
    sc.claims.forEach(function (c) { scores[c.id] = [r3(c.mean), r3(c.lo), r3(c.hi)]; });
    rec.scores = scores;
    return rec;
  }
  function appendCheckBlock(state, an, t) {
    var prev = state.ledger[state.ledger.length - 1], i = an.checks.length - 1;
    var b = makeBlock(prev.hash, prev.i + 1, 'check', an.id, 'check:' + i, sha256(canon(an.checks[i])), t);
    state.ledger.push(b);
  }
  function payloadForBlock(state, b) {
    if (b.kind === 'genesis') return state.genesis;
    var an = state.analyses.filter(function (a) { return a.id === b.analysisId; })[0];
    if (!an) return null;
    if (b.kind === 'run') {
      var i = Number(b.ref.split(':')[1]);
      var r = an.runs.filter(function (x) { return x.i === i; })[0];
      return r ? runPayload(an, r) : null;
    }
    if (b.kind === 'consensus') return an.consensus;
    if (b.kind === 'check') return (an.checks || [])[Number(b.ref.split(':')[1])] || null;
    if (b.kind === 'document') return an.doc ? an.doc.file : null;
    if (b.kind === 'extract') return an.doc ? an.doc.extract : null;
    if (b.kind === 'seal') return an.seal;
    return null;
  }
  function verifyChain(state) {
    var prevHash = ZERO;
    return state.ledger.map(function (b) {
      var p = payloadForBlock(state, b);
      var payloadOk = p != null && sha256(canon(p)) === b.payloadHash;
      var hashOk = sha256(canon(headOf(b))) === b.hash;
      var linkOk = b.prev === prevHash;
      prevHash = b.hash;
      return { i: b.i, ok: payloadOk && hashOk && linkOk, payloadOk: payloadOk, hashOk: hashOk, linkOk: linkOk };
    });
  }

  /* ---------- Checking sources against PubMed ---------- */
  var TSTOP = { the: 1, and: 1, for: 1, with: 1, from: 1, into: 1, its: 1, their: 1, are: 1, was: 1, were: 1, vs: 1, versus: 1, between: 1, among: 1 };
  function titleTokens(t) {
    var out = {};
    String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').forEach(function (w) {
      if (w.length < 3 || TSTOP[w]) return;
      if (w.length > 4 && /s$/.test(w) && !/ss$/.test(w)) w = w.slice(0, -1);
      out[w] = 1;
    });
    return out;
  }
  function titleSim(a, b) {
    var A = titleTokens(a), B = titleTokens(b), ka = Object.keys(A), kb = Object.keys(B), inter = 0;
    ka.forEach(function (k) { if (B[k]) inter++; });
    var mn = Math.min(ka.length, kb.length), uni = ka.length + kb.length - inter;
    return { overlap: mn ? inter / mn : 0, jaccard: uni ? inter / uni : 0 };
  }
  function surnameOf(authors) {
    var s = String(authors || '').replace(/et al\.?/i, '').trim().split(/[\s,;]+/)[0] || '';
    return s.toLowerCase().replace(/[^a-z'-]/g, '');
  }
  var JOURNALISH = /journal|lancet|bmj|jama|nature|science|plos|annals|bulletin|review|proceedings|cortex|neuro|medicine|medical|psych|clinical|epidemiol|health|infect|cell|nutrient|pediatr|paediatr|cochrane/i;
  function shouldCheck(s) {
    var t = normType(s.type);
    return !!cleanDoi(s.doi) || t === 'systematic-review' || t === 'peer-reviewed' || (t !== 'government' && t !== 'book' && t !== 'news' && t !== 'blog' && JOURNALISH.test(String(s.venue || '')));
  }
  function pubmedQueries(s) {
    var toks = Object.keys(titleTokens(s.title)).filter(function (w) { return !/^\d+$/.test(w); })
      .sort(function (a, b) { return b.length - a.length; });
    var sn = surnameOf(s.authors), y = parseInt(s.year, 10), qs = [];
    if (sn && isFinite(y)) {
      var who = sn + '[Author] AND ' + (y - 1) + ':' + (y + 1) + '[dp]';
      if (toks.length) qs.push(who + ' AND ' + toks.slice(0, 4).join(' '));
      if (toks.length > 2) qs.push(who + ' AND ' + toks.slice(0, 2).join(' '));
    }
    if (toks.length) qs.push(toks.slice(0, 6).join(' '));
    var doi = cleanDoi(s.doi);
    if (doi) qs.unshift(doi + '[aid]');
    return qs;
  }
  function cleanDoi(d) { return String(d || '').trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').replace(/[.,;]+$/, ''); }
  /* Article as returned by the PubMed connector's get_article_metadata, reduced to what we keep. */
  function slimArticle(a) {
    var id = a.identifiers || {};
    return {
      pmid: String(id.pmid || a.pmid || ''), doi: a.doi || id.doi || '', title: a.title || '',
      journal: (a.journal && (a.journal.iso_abbreviation || a.journal.title)) || '',
      year: a.publication_date && a.publication_date.year ? parseInt(a.publication_date.year, 10) : '',
      authors: (a.authors || []).map(function (x) { return x.last_name || ''; }),
      types: a.article_types || [],
      abstract: String(a.abstract || '').slice(0, 1500)
    };
  }
  function matchArticle(s, art) {
    var sim = titleSim(s.title, art.title);
    var sn = surnameOf(s.authors);
    var authorOk = !!sn && art.authors.some(function (n) { return String(n).toLowerCase().replace(/[^a-z'-]/g, '') === sn; });
    var sy = parseInt(s.year, 10), ay = parseInt(art.year, 10);
    var yearOk = !isFinite(sy) || (isFinite(ay) && Math.abs(ay - sy) <= 1);
    var exact = sim.jaccard >= 0.75 && yearOk;
    var close = !exact && ((authorOk && sim.overlap >= 0.6) || (authorOk && yearOk && sim.overlap >= 0.35) || (!sn && yearOk && sim.overlap >= 0.75));
    return { exact: exact, close: close, score: sim.jaccard + sim.overlap + (authorOk ? 0.5 : 0) + (yearOk ? 0.25 : 0) };
  }
  function typeFromPubmed(types) {
    var t = (types || []).join('|');
    return /Systematic Review|Meta-Analysis/i.test(t) ? 'systematic-review' : 'peer-reviewed';
  }
  /* Pick the best candidate for a source; returns the check record for it. */
  function judgeCandidates(s, arts) {
    var best = null, bestM = null, doi = cleanDoi(s.doi).toLowerCase();
    var byDoi = doi ? arts.filter(function (a) { return cleanDoi(a.doi).toLowerCase() === doi; })[0] : null;
    if (byDoi) return { status: 'verified', match: 'exact', pmid: byDoi.pmid, doi: byDoi.doi, title: byDoi.title,
      journal: byDoi.journal, year: byDoi.year, type: typeFromPubmed(byDoi.types) };
    arts.forEach(function (a) { var m = matchArticle(s, a); if ((m.exact || m.close) && (!bestM || m.score > bestM.score)) { best = a; bestM = m; } });
    if (!best) return { status: 'not_found', candidates: arts.length };
    return { status: 'verified', match: bestM.exact ? 'exact' : 'close', pmid: best.pmid, doi: best.doi, title: best.title,
      journal: best.journal, year: best.year, type: typeFromPubmed(best.types) };
  }
  function identicalRuns(an) {
    if (an.kind === 'document' || !an.runs || an.runs.length < 2) return false;
    function sig(r) { return canon({ a: r.answer, c: r.claims.map(function (c) { return [c.text, (c.sources || []).map(function (s) { return s.title; })]; }) }); }
    var first = sig(an.runs[0]);
    return an.runs.every(function (r) { return sig(r) === first; });
  }

  /* ---------- Documents ---------- */
  var DOC_METHOD = 'doc-v1';
  var VERDICT = { supported: [1, 0], partly: [0.5, 0.5], contradicted: [0, 1], unsure: [0.25, 0.25] };
  var SUPPORT = { yes: 1, partly: 0.5, no: 0 };
  var CHUNK = 9000, MAX_BODY = 45000, MAX_REFS = 20000;
  function normVerdict(v) {
    v = String(v || '').toLowerCase();
    if (/contra|false|wrong|incorrect|refut|unsupported/.test(v)) return 'contradicted';
    if (/part|mixed/.test(v)) return 'partly';
    if (/support|true|correct|accurate/.test(v)) return 'supported';
    return 'unsure';
  }
  function normSupport(v) {
    if (v == null) return null;
    v = String(v).toLowerCase().trim();
    if (!v || v === 'null' || v === 'none' || v === 'n/a') return null;
    if (/part/.test(v)) return 'partly';
    if (/^(no|not|doesn|does not|contra)/.test(v)) return 'no';
    if (/^(yes|support|back)/.test(v)) return 'yes';
    return 'unclear';
  }
  /* Split extracted text into the body (in chunks) and the reference list. */
  function splitDocument(text) {
    text = String(text || '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n');
    var re = /^[ \t]*(?:\d+\.?\s*)?(references|reference list|bibliography|works cited|literature cited)[ \t]*:?[ \t]*$/gim, m, last = null;
    while ((m = re.exec(text))) last = m;
    var body = text, refs = '';
    if (last && last.index > text.length * 0.3) { body = text.slice(0, last.index); refs = text.slice(last.index + last[0].length).trim(); }
    var bodyChars = body.trim().length, truncated = body.length > MAX_BODY;
    body = body.slice(0, MAX_BODY);
    var chunks = [], cur = '';
    function push(p) {
      if (cur && (cur.length + p.length + 2) > CHUNK) { chunks.push(cur); cur = ''; }
      cur = cur ? cur + '\n\n' + p : p;
    }
    body.split(/\n\s*\n/).forEach(function (p) {
      p = p.trim(); if (!p) return;
      while (p.length > CHUNK) {
        var cut = p.lastIndexOf('. ', CHUNK); if (cut < CHUNK * 0.5) cut = CHUNK;
        push(p.slice(0, cut + 1)); p = p.slice(cut + 1).trim();
      }
      push(p);
    });
    if (cur.trim()) chunks.push(cur);
    return { chunks: chunks, refs: refs.slice(0, MAX_REFS), hasRefs: !!refs, bodyChars: bodyChars, analysedChars: Math.min(bodyChars, MAX_BODY), truncated: truncated };
  }
  function scoreDocument(an) {
    var ex = an.doc.extract, refsById = {}, checks = latestChecks(an) || {}, runs = an.runs || [], N = runs.length;
    ex.refs.forEach(function (r) { refsById[r.id] = r; });
    var claims = ex.claims.map(function (c) {
      var votes = runs.map(function (r) {
        var v = (r.verdicts || []).filter(function (x) { return x.id === c.id; })[0];
        return { i: r.i, verdict: v ? normVerdict(v.verdict) : 'unsure', missing: !v, source: v ? normSupport(v.source) : null };
      });
      var a = 1, b = 1;
      votes.forEach(function (v) { var w = VERDICT[v.verdict]; a += w[0]; b += w[1]; });
      var runFor = a - 1, runAgainst = b - 1;
      var markers = c.markers || [];
      var refs = (c.refs || []).map(function (id) { return refsById[id]; }).filter(Boolean);
      var sVotes = votes.filter(function (v) { return v.source && SUPPORT[v.source] != null; });
      var share = sVotes.length ? sum(sVotes.map(function (v) { return SUPPORT[v.source]; })) / sVotes.length : null;
      var pen = 0;
      var refInfo = refs.map(function (r) {
        var chk = checks[r.id] || null;
        var type = chk && chk.status === 'verified' && chk.type ? chk.type : normType(r.type);
        var mult = !chk ? UNVERIFIED : chk.status === 'verified' ? (chk.match === 'exact' ? 1 : CLOSE_MATCH) : chk.status === 'not_found' ? 0 : UNVERIFIED;
        if (chk && chk.status === 'not_found') pen += NOT_FOUND_PENALTY;
        return { ref: r, check: chk, type: type, quotedType: normType(r.type), weight: (SOURCE_WEIGHT[type] || 0.3) * mult };
      });
      var broken = markers.length > 0 && refs.length === 0;
      if (broken && ex.hasRefs) pen += NOT_FOUND_PENALTY;
      var bestW = refInfo.reduce(function (m, x) { return Math.max(m, x.weight); }, 0);
      var sup = share != null ? bestW * share : 0;
      var con = share != null ? bestW * (1 - share) * 0.5 : 0;
      var alpha = a + sup, beta = b + con + pen;
      var mean = alpha / (alpha + beta), lo = betaQuantile(0.05, alpha, beta), hi = betaQuantile(0.95, alpha, beta);
      var against = votes.filter(function (v) { return v.verdict === 'contradicted'; }).length;
      var tier = (against > 0 && mean < 0.6) ? 'contested' : lo >= TIERS.strong ? 'strong' : lo >= TIERS.moderate ? 'moderate' : 'thin';
      var anyVerified = refInfo.some(function (x) { return x.check && x.check.status === 'verified'; });
      var allNotFound = refInfo.length > 0 && refInfo.every(function (x) { return x.check && x.check.status === 'not_found'; });
      var cite = (!markers.length && !refs.length) ? 'uncited' : broken ? 'broken' : allNotFound ? 'not_found'
        : anyVerified ? (share == null ? 'unclear' : share >= 0.6 ? 'proper' : share >= 0.35 ? 'partial' : 'miscited')
        : (share != null && share < 0.35 ? 'miscited' : 'unchecked');
      return { id: c.id, statement: c.text, quote: c.quote || '', markers: markers, refs: refInfo, votes: votes, share: share,
        runFor: runFor, runAgainst: runAgainst, sup: sup, con: con, pen: pen, alpha: alpha, beta: beta, mean: mean, lo: lo, hi: hi,
        tier: tier, cite: cite, against: against, k: votes.filter(function (v) { return v.verdict === 'supported'; }).length };
    });
    var counts = { strong: 0, moderate: 0, thin: 0, contested: 0 }, cites = {};
    claims.forEach(function (x) { counts[x.tier]++; cites[x.cite] = (cites[x.cite] || 0) + 1; });
    var agreement = N && claims.length ? sum(claims.map(function (x) {
      var tally = {}; x.votes.forEach(function (v) { tally[v.verdict] = (tally[v.verdict] || 0) + 1; });
      return Math.max.apply(null, Object.keys(tally).map(function (k) { return tally[k]; })) / N;
    })) / claims.length : 0;
    return { N: N, claims: claims, counts: counts, cites: cites, agreement: agreement };
  }
  function makeDocSeal(an) {
    var sc = scoreDocument(an), scores = {};
    sc.claims.forEach(function (c) { scores[c.id] = [r3(c.mean), r3(c.lo), r3(c.hi), c.cite]; });
    return { method: DOC_METHOD, document: an.doc.file.textHash,
      merkleRoot: merkleRoot(an.runs.map(function (r) { return sha256(canon(runPayload(an, r))); })),
      agreement: r3(sc.agreement), scores: scores };
  }
  function commitDocument(state, an, t) {
    var prev = state.ledger[state.ledger.length - 1];
    function add(kind, ref, payload) {
      var b = makeBlock(prev.hash, prev.i + 1, kind, an.id, ref, sha256(canon(payload)), t);
      state.ledger.push(b); prev = b;
    }
    add('document', 'document', an.doc.file);
    add('extract', 'extract', an.doc.extract);
    (an.checks || []).forEach(function (c, i) { add('check', 'check:' + i, c); });
    an.runs.forEach(function (r) { add('run', 'run:' + r.i, runPayload(an, r)); });
    add('seal', 'seal', an.seal);
    state.analyses.push(an);
  }

  /* ---------- Drift between two analyses of the same question ---------- */
  var STOP = { this: 1, that: 1, with: 1, from: 1, have: 1, been: 1, were: 1, does: 1, into: 1, than: 1, their: 1, there: 1, which: 1, about: 1, more: 1, some: 1, when: 1, they: 1, also: 1, only: 1 };
  function tokens(s) {
    var out = {};
    String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').forEach(function (w) { if (w.length > 3 && !STOP[w]) out[w] = 1; });
    return out;
  }
  function jaccard(a, b) {
    var ka = Object.keys(a), kb = Object.keys(b), inter = 0;
    ka.forEach(function (k) { if (b[k]) inter++; });
    var uni = ka.length + kb.length - inter;
    return uni ? inter / uni : 0;
  }
  function drift(prevAn, an) {
    var A = scoreAnalysis(prevAn).claims, B = scoreAnalysis(an).claims, used = {}, matched = [], added = [];
    B.forEach(function (b) {
      var tb = tokens(b.statement), best = null, bestJ = 0;
      A.forEach(function (a) { if (used[a.id]) return; var j = jaccard(tokens(a.statement), tb); if (j > bestJ) { bestJ = j; best = a; } });
      if (best && bestJ >= 0.4) { used[best.id] = true; matched.push({ statement: b.statement, from: best.mean, to: b.mean, fromTier: best.tier, toTier: b.tier }); }
      else added.push({ statement: b.statement, to: b.mean, toTier: b.tier });
    });
    var dropped = A.filter(function (a) { return !used[a.id]; }).map(function (a) { return { statement: a.statement, from: a.mean, fromTier: a.tier }; });
    return { prevId: prevAn.id, prevAt: prevAn.createdAt, matched: matched, added: added, dropped: dropped };
  }

  /* ---------- The page regenerates itself from its state ---------- */
  var FONT_HREF = 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&family=JetBrains+Mono:wght@400;500&family=Newsreader:opsz,wght@6..72,400;6..72,500;6..72,600&display=swap';
  function buildDocument(state, styleSrc, scriptSrc) {
    var json = JSON.stringify(state).replace(/</g, '\\u003c');
    return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Trust Ledger</title>\n' +
      '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n' +
      '<link rel="stylesheet" href="' + FONT_HREF + '">\n' +
      '<style id="app-style">' + styleSrc + '</style>\n' +
      '<script type="application/json" id="ledger-state">' + json + '<\/script>\n' +
      '</head>\n<body>\n<div id="app"></div>\n<script id="app-script">' + scriptSrc + '<\/script>\n</body>\n</html>\n';
  }

  return {
    sha256: sha256, canon: canon, merkleRoot: merkleRoot, betaQuantile: betaQuantile, betaCdf: betaCdf,
    scoreAnalysis: scoreAnalysis, makeSeal: makeSeal, commitAnalysis: commitAnalysis, makeGenesis: makeGenesis,
    verifyChain: verifyChain, payloadForBlock: payloadForBlock, runPayload: runPayload, drift: drift,
    normQ: normQ, normType: normType, normStance: normStance, normTitle: normTitle, buildDocument: buildDocument,
    makeCheckRecord: makeCheckRecord, appendCheckBlock: appendCheckBlock, shouldCheck: shouldCheck, pubmedQueries: pubmedQueries,
    slimArticle: slimArticle, judgeCandidates: judgeCandidates, matchArticle: matchArticle, identicalRuns: identicalRuns,
    splitDocument: splitDocument, scoreDocument: scoreDocument, makeDocSeal: makeDocSeal, commitDocument: commitDocument,
    normVerdict: normVerdict, normSupport: normSupport, cleanDoi: cleanDoi, DOC_METHOD: DOC_METHOD,
    METHOD: METHOD, SOURCE_WEIGHT: SOURCE_WEIGHT, UNVERIFIED: UNVERIFIED, SILENT_WEIGHT: SILENT_WEIGHT, TIERS: TIERS,
    CLOSE_MATCH: CLOSE_MATCH, NOT_FOUND_PENALTY: NOT_FOUND_PENALTY
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = TL;
