// ==UserScript==
// @name         SXW2 TOM Hub
// @namespace    sxw2-tom-hub
// @version      1.4.0
// @description  One hub for SXW2 TOM reports (Safety / Customer / Cost). Contains the Daily OTD, Weekly OTD, TDM Daily Deep Dive and TDM Weekly Deep Dive builders, plus the DXW3 Near Miss Austin narrative builder.
// @match        https://trans-logistics-eu.amazon.com/*
// @match        https://outlook.office.com/*
// @match        https://outlook.office365.com/*
// @match        https://outlook.cloud.microsoft/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @run-at       document-idle
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  /* =====================================================================
     SETTINGS - EDIT ONCE FOR EVERYONE (grouped per report)
     ===================================================================== */
  const CONFIG = {
    hub: {
      SITE: 'SXW2',
      TITLE: 'SXW2 TOM Hub'
    },
    otd: {                                   // Daily OTD Report Builder
      SITE: 'SXW2',
      DEFAULT_TARGET: 97.17,
      FOCUS_LINE: 'We need to keep focusing on **closing trailers on time** and **making sure there is enough dock staffing to support early collections**.',
      OPS_LINE: '**Support is needed from Ops on FEDs and FENs to help drive this.**'
    },
    otdWeekly: {                             // Weekly OTD Report Builder
      SITE: 'SXW2',
      DEFAULT_TARGET: 97.17,
      FOCUS_LINE: 'We need to keep focusing on **closing trailers on time** and **making sure there is enough dock staffing to support early collections**.',
      OPS_LINE: '**Support is needed from Ops on FEDs and FENs to help drive this.**'
    },
    tdm: {                                   // TDM Daily Deep Dive Builder
      SITE: 'SXW2',
      DEFAULT_TARGET: 10,                    // % - used until a supervisor saves a different target
      DOCK_DOOR_CAP: 15,                     // OB dock doors at full capacity (per hour)
      GREETING: 'Hi all,',
      UNBRIDGED_TEXT: 'Ops to bridge',
      SOURCE_NOTE: 'Data from RTT raw export',
      PROFILE_SOURCE_NOTE: 'Dock door figures from the OB Dock Door Profile actuals.',
      NO_COMMENT_TEXT: 'Reason code logged, but no comment added. Ops to add detail.',
      NIGHT_END_HOUR: 7,                     // SDT before this hour counts as night shift
      PROFILE_DATE_ORDER: 'MD',              // dock door profile headers like 11/18 = month/day
      HEADING_STYLE: 'mustard'               // 'mustard' or 'light' (dark text either way)
    },
    nearMiss: {                              // Safety > Austin narratives > DXW3 Near Misses
      SITE: 'SXW2',
      CARRIER_DSP: 'DXW3',                   // delivery station whose drivers this narrative is for
      DEFAULT_PERSON: 'DXW3 Van Driver',
      ENTERED_BY: 'TOM',
      LOCATIONS: ['Outbound Yard', 'Inbound Yard', 'Gatehouse', 'Car Park', 'Trailer Park', 'Dock Area', 'Van Loading Area'],
      OBSERVERS: ['TOM Lead', 'TOM Associate', 'Yard Marshal', 'Security Officer', 'Area Manager', 'Shift Manager'],
      INFORMED: ['TAM', 'Area Manager', 'Shift Manager', 'Site Lead', 'WHS'],
      WEATHER: ['Fine', 'Rain', 'Heavy Rain', 'Snow', 'Ice', 'Fog', 'Strong Wind'],
      VISIBILITY: ['Good', 'Moderate', 'Poor'],
      RULES_LINE: "mandatory yard safety rules",
      ESCALATION_LINE: 'An escalation has been raised with {DSP} and will continue until a satisfactory resolution is found.'
    },
    tdmWeekly: {                             // TDM Weekly Deep Dive Builder
      SITE: 'SXW2',
      DEFAULT_TARGET: 10,
      DOCK_DOOR_CAP: 15,
      GREETING: 'Hi all,',
      UNBRIDGED_TEXT: 'Ops to bridge',
      SOURCE_NOTE: 'Data from RTT raw export',
      PROFILE_SOURCE_NOTE: 'Dock door figures from the OB Dock Door Profile actuals.',
      NO_COMMENT_TEXT: 'Reason code logged, but no comment added. Ops to add detail.',
      NIGHT_END_HOUR: 7,
      PROFILE_DATE_ORDER: 'MD',
      HEADING_STYLE: 'mustard',
      TREND_WEEKS: 5,                        // weeks shown in the weekly trend chart
      FLAG_SHARE: 40,                        // red flag a bridge reason at this % of TDMs or more
      WEEKLY_GREETING: 'Hi all,'
    }
  };

  /* =====================================================================
     SHARED: ONE Trusted Types policy + ONE setHTML() for the whole script
     ===================================================================== */
  let HUB_TT = null;
  try {
    if (window.trustedTypes && window.trustedTypes.createPolicy) {
      HUB_TT = window.trustedTypes.createPolicy('sxw2TomHub', { createHTML: s => s });
    }
  } catch (e) { console.warn('[TOM Hub] Trusted Types policy not created:', e); HUB_TT = null; }
  function setHTML(el, html) { el.innerHTML = HUB_TT ? HUB_TT.createHTML(html) : html; }

  // Namespaced settings store: hubStore('otd_').get('target') reads 'otd_target'
  function hubStore(prefix) {
    return {
      get: (k, d) => { try { return typeof GM_getValue === 'function' ? GM_getValue(prefix + k, d) : d; } catch (e) { return d; } },
      set: (k, v) => { try { if (typeof GM_setValue === 'function') GM_setValue(prefix + k, v); } catch (e) { /* ignore */ } }
    };
  }

  /* =====================================================================
     MODULE: Daily OTD  (from "SXW2 Daily OTD Report Builder" v1.0.7)
     ===================================================================== */
const OTD_MODULE = (function () {
  'use strict';

  /* ================= SETTINGS (edit if needed) ================= */
  const SITE = CONFIG.otd.SITE;                 // edit in CONFIG at the top
  const DEFAULT_TARGET = CONFIG.otd.DEFAULT_TARGET;
  const FOCUS_LINE = CONFIG.otd.FOCUS_LINE;
  const OPS_LINE = CONFIG.otd.OPS_LINE;
  const FMC = v => 'https://trans-logistics-eu.amazon.com/fmc/execution/search/' + v;
  const C = { navy: '#232f3e', orange: '#ff9900', red: '#b91c1c', green: '#15803d', grey: '#6b7280', line: '#e5e7eb' };
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /* ================= HELPERS ================= */
  // Outlook uses "Trusted Types", which strips HTML set by scripts. Register our own policy where allowed.
  // [HUB] uses the one shared Trusted Types policy created at the top of the script
  const TT = HUB_TT;
  const htmlOf = el => ({ set v(h) { otdSetHTML(el, h); } });
  const otdSetHTML = (el, html) => {
    try { setHTML(el, html); } catch (e) { el.textContent = 'This page blocks the report builder. Please open it on an FMC page (trans-logistics-eu.amazon.com) instead.'; }
  };
  // [HUB] same store, keys now prefixed 'otd_' (e.g. 'otd_target')
  const store = hubStore('otd_');
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const num = v => { if (v === null || v === undefined || v === '') return null; const n = parseFloat(String(v).replace('%', '')); return isNaN(n) ? null : n; };
  const fmt = v => v == null ? '–' : v.toFixed(2) + '%';
  const rich = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const rcCount = r => r.items.length || r.count || 0;

  /* ================= BRIDGE PARSER ================= */
  function cleanText(s) {
    return String(s)
      .replace(/\]\((https?:[^)]*)\)/g, '')       // drop markdown link URLs
      .replace(/[\[\]`]/g, '')
      .replace(/\(\s*(LLU\s*:\s*\d+)\s*\)/gi, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseAction(s) {
    const om = s.match(/\bOwner\s*:\s*(.+?)(?=\s*(?:[.|]\s*ETA\b|\|\||\bETA\b|$))/i);
    const em = s.match(/\bETA\s*:\s*([^|]+?)\s*\.?\s*$/i);
    let text = s.replace(/\|\|.*$/, '').replace(/\bOwner\s*:.*$/i, '').replace(/\bETA\s*:.*$/i, '');
    text = cleanText(text).replace(/[\s.|]+$/, '');
    let status = em ? cleanText(em[1]) : 'In progress';
    if (/complet/i.test(status)) status = 'Complete';
    return { raw: s, text: text || cleanText(s), owner: om ? cleanText(om[1]).replace(/[.\s]+$/, '') : '', status };
  }

  function parseBridge(raw) {
    let t = String(raw || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\\([\[\]\-_*()])/g, '$1')
      .replace(/\*{2,}/g, '');
    // put section headers and RC lines on their own line even when pasted glued together
    t = t.replace(/\s*((?:TOM|Site)\s+controllable\s*\(\s*\d+\s*x[^)]*\))/gi, '\n$1\n')
         .replace(/\s+((?:TOM|Site)\s+Actions\s*:)/gi, '\n$1\n')
         .replace(/\s+(RC\s*\d+\s*:)/g, '\n$1');

    const g = re => { const m = t.match(re); return m ? m[1] : null; };
    const d = { rcs: [], actions: [], warnings: [] };
    d.otd = num(g(/\bOTD\s*:\s*([\d.]+)\s*%/i));
    d.otdCE = num(g(/\(\s*TOM\s*\+\s*Site\s*\)\s*OTD\s*:?\s*([\d.]+)\s*%/i));
    d.tdm = num(g(/TDM\s*%?\s*:?\s*([\d.]+)\s*%/i));
    d.trucks = num(g(/Total\s*Trucks?\s*:?\s*(\d+)/i));
    d.delays = num(g(/Total\s*Delays\s*:?\s*(\d+)/i));
    const b = k => {
      const m = t.match(new RegExp(k + '\\s*Controllable\\s*:?\\s*-?([\\d.]+)\\s*%\\s*\\(\\s*(\\d+)\\s*\\)', 'i'));
      return m ? { pct: +m[1], n: +m[2] } : { pct: 0, n: 0 };
    };
    d.tom = b('TOM'); d.site = b('Site'); d.carrier = b('Carrier');
    const um = t.match(/Uncontrollable\s*:?\s*-?([\d.]+)\s*%\s*\(\s*(\d+)\s*\)/i);
    d.unc = um ? { pct: +um[1], n: +um[2] } : { pct: 0, n: 0, na: true };
    d.sc = { n: d.tom.n + d.site.n, pct: +(d.tom.pct + d.site.pct).toFixed(2) };
    if (d.trucks) {
      if (d.otdCE == null) { d.otdCE = +((d.trucks - d.sc.n) / d.trucks * 100).toFixed(2); d.warnings.push('OTD SC (Carrier Excluded) not in bridge – calculated from trucks and delays.'); }
      if (d.otd == null && d.delays != null) { d.otd = +((d.trucks - d.delays) / d.trucks * 100).toFixed(2); d.warnings.push('OTD SC not in bridge – calculated from trucks and delays.'); }
    }

    let section = null, inActions = false, rc = null;
    const addItem = (text, isLLU) => {
      const links = {};
      text.replace(/([0-9A-Z]{9})\]\((https?:[^)]+)\)/g, (m, v, u) => { links[v] = u; return m; });
      const plain = cleanText(text);
      const vr = plain.match(/\b11[0-9A-Z]{7}\b/g);
      if (!vr) { rc.pending = plain; return; }
      const v = vr[vr.length - 1];                       // the late VRID is the last one on the line
      const at = plain.lastIndexOf(v);
      let ctx = (plain.slice(0, at) + plain.slice(at + v.length))
        .replace(/\bVRID\s*:?\s*(?=$|LLU|\()/i, '')
        .replace(/\(\s*\)/g, '')
        .replace(/\s+/g, ' ')
        .replace(/[\s\-–:.,]+$/, '')
        .trim();
      if (isLLU && rc.pending) ctx = rc.pending.replace(/[\s.]+$/, '') + '. ' + ctx;
      rc.items.push({ ctx, vrid: v, url: links[v] || FMC(v) });
    };

    for (const rawLine of t.split(/\r?\n/)) {
      const L = rawLine.trim();
      if (!L) continue;
      if (/^(TOM|Site)\s+controllable\s*\(\s*\d+\s*x/i.test(L)) { section = /^TOM/i.test(L) ? 'TOM' : 'Site'; inActions = false; rc = null; continue; }
      if (/^(TOM|Site)?\s*Actions\s*:/i.test(L)) { inActions = true; rc = null; continue; }
      if (inActions) {
        if (/^CA/i.test(L)) d.actions.push(parseAction(L.replace(/^CA[^:\-]*[:\-]\s*/i, '')));
        else if (d.actions.length) { const a = d.actions[d.actions.length - 1]; Object.assign(a, parseAction(a.raw + ' ' + L)); }
        continue;
      }
      const m = L.match(/^RC\s*\d+\s*:\s*(?:x\s*(\d+)|(\d+)\s*x)?\s*(.*)$/i);
      if (m) {
        let name = m[3], detail = '';
        const sp = name.split(/\s+[-–]\s+/);
        if (sp.length > 1) { name = sp.shift(); detail = sp.join(' - '); }
        name = cleanText(name.replace(/🚩.*/, ''));
        rc = { cause: name, count: +(m[1] || m[2] || 0), section, site: section === 'Site', items: [] };
        d.rcs.push(rc);
        if (detail) addItem(detail);
        continue;
      }
      if (rc && /^[-–]/.test(L)) { addItem(L.replace(/^[-–\s]+/, '')); continue; }
      if (rc && /^LLU/i.test(L)) { addItem(L, true); continue; }
    }
    const found = d.rcs.reduce((a, r) => a + rcCount(r), 0);
    if (found !== d.sc.n) d.warnings.push(`Found ${found} root-cause VRIDs but the bridge says ${d.sc.n} TOM+Site misses – check the bridge.`);
    return d;
  }

  /* ================= HEADLINE ================= */
  function autoHeadline(d, o) {
    const T = o.target;
    const hit = d.otdCE != null && d.otdCE >= T;
    const bps = d.otdCE == null ? 0 : Math.round((d.otdCE - T) * 100);
    let s = `${SITE} ${hit ? 'hit' : 'missed'} target. OTD SC (Carrier Excluded) was **${fmt(d.otdCE)}** (${bps >= 0 ? '+' : ''}${bps} bps vs ${T}% target)`;
    if (d.otd != null) s += ` and OTD SC was **${fmt(d.otd)}**`;
    s += '.';
    if (o.mode === 'weekly') {
      const w = (o.weekly || []).map(x => num(x.v)).filter(v => v != null);
      if (w.length >= 2) { const wow = Math.round((w[w.length - 1] - w[w.length - 2]) * 100); s += ` WoW: **${wow >= 0 ? '+' : ''}${wow} bps** vs last week (${w[w.length - 2].toFixed(2)}%).`; }
    }
    if (d.delays != null && d.trucks != null) s += ` There were ${d.delays} delays from ${d.trucks} trucks.`;
    const siteN = d.rcs.reduce((a, r) => a + (r.site ? rcCount(r) : 0), 0);
    s += ` ${d.sc.n} ${d.sc.n === 1 ? 'was' : 'were'} SC (Carrier Excluded)`;
    if (siteN > 0) {
      const names = [...new Set(d.rcs.filter(r => r.site).map(r => r.cause.toLowerCase()))];
      s += `, and **${siteN} ${siteN === 1 ? 'was' : 'were'} within the site's control**: ${names.join(', ')}. ${FOCUS_LINE} ${OPS_LINE}`;
    } else {
      s += '. **No misses were within the site\'s control.**';
    }
    return s;
  }

  /* ================= OUTLOOK-SAFE BAR CHART (pure tables) ================= */
  function barChart(title, labels, vals, T) {
    const vs = vals.map(num);
    const present = vs.filter(v => v != null);
    if (!present.length) return '';
    const step = 0.5, hi = 100;
    const lo = Math.floor(Math.min(80, ...present, T) - 1);
    const rows = [];
    for (let lv = hi; lv > lo + 1e-9; lv -= step) rows.push(+lv.toFixed(2));
    const rowH = Math.max(2, Math.round(170 / rows.length));
    let tIdx = 0;
    rows.forEach((lv, i) => { if (Math.abs(lv - step - T) < Math.abs(rows[tIdx] - step - T)) tIdx = i; });
    let h = `<div style="font-family:Arial;font-size:12px;font-weight:bold;color:#1f2937;margin:4px 0;">${esc(title)}</div>`;
    h += `<div style="font-family:Arial;font-size:11px;color:${C.grey};margin-bottom:6px;">- - - Target ${T}% &nbsp;|&nbsp; <span style="color:${C.green};">■</span> at/above target &nbsp; <span style="color:${C.red};">■</span> below target</div>`;
    h += '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;table-layout:fixed;">';
    rows.forEach((lv, i) => {
      const base = `height:${rowH}px;font-size:0;line-height:0;${i === tIdx ? `border-bottom:2px dashed ${C.navy};` : ''}`;
      h += '<tr>';
      vs.forEach(v => {
        const fill = v != null && v >= lv - step / 2;
        const col = v != null && v >= T ? C.green : C.red;
        h += `<td width="12" style="${base}"></td><td style="${base}${fill ? 'background:' + col + ';' : ''}"></td>`;
      });
      h += `<td width="12" style="${base}"></td></tr>`;
    });
    h += '<tr>' + vs.map((v, j) => `<td style="border-top:1px solid #9ca3af;"></td><td align="center" style="border-top:1px solid #9ca3af;padding-top:4px;font-family:Arial;font-size:11px;color:#1f2937;"><b style="color:${v != null && v >= T ? C.green : C.red};">${v == null ? '–' : v.toFixed(2) + '%'}</b><br>${esc(labels[j])}</td>`).join('') + '<td style="border-top:1px solid #9ca3af;"></td></tr></table>';
    return h;
  }

  /* ================= REPORT HTML ================= */
  function buildReport(d, o) {
    const T = o.target;
    const sec = title => `<tr><td style="padding:14px 24px 0 24px;"><div style="background:#dbeafe;border-left:5px solid #2563eb;color:#1f2937;font-weight:bold;font-size:13px;padding:6px 10px;">${esc(title)}</div></td></tr>`;
    const tile = (label, val, sub, state) => {
      const col = state === 'bad' ? C.red : state === 'good' ? C.green : C.grey;
      const bg = state === 'bad' ? '#fee2e2' : state === 'good' ? '#dcfce7' : '#f3f4f6';
      return `<td style="background:${bg};border-top:4px solid ${col};padding:10px;"><div style="font-size:11px;color:${C.grey};">${esc(label)}</div><div style="font-size:22px;font-weight:bold;color:${state ? col : '#1f2937'};">${val}</div><div style="font-size:11px;">${sub || '&nbsp;'}</div></td>`;
    };
    const st = v => v == null ? null : (v >= T ? 'good' : 'bad');
    const bps = d.otdCE == null ? null : Math.round((d.otdCE - T) * 100);
    const yes = `<td align="center" bgcolor="#fee2e2" style="background:#fee2e2;color:${C.red};font-weight:bold;">Yes</td>`;
    const no = `<td align="center" bgcolor="#dcfce7" style="background:#dcfce7;color:${C.green};font-weight:bold;">No</td>`;
    const tr = `style="border-bottom:1px solid ${C.line};"`;

    const titleText = o.mode === 'weekly'
      ? `${SITE} Weekly OTD Report — ${o.week}`
      : `${SITE} Daily OTD Report — ${o.dateLabel} (D-1)`;
    const sub = o.mode === 'weekly' ? `Transport | Week commencing ${esc(o.dateLabel)}` : `Transport | ${esc(o.week)}`;

    let h = `<table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;font-family:Segoe UI,Arial,sans-serif;color:#1f2937;"><tr><td align="center" style="padding:20px 10px;">
<table width="760" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #d1d5db;">
<tr><td style="background:#bfdbfe;border-bottom:4px solid #2563eb;padding:18px 24px;color:#1f2937;"><div style="font-size:20px;font-weight:bold;color:#1f2937;">${esc(titleText)}</div><div style="font-size:13px;color:#1f2937;margin-top:4px;">${sub}</div></td></tr>
<tr><td style="padding:16px 24px 6px 24px;font-size:14px;line-height:1.5;"><b>Headline:</b> ${rich(o.headline)}</td></tr>
<tr><td style="padding:10px 24px;"><table width="100%" cellpadding="0" cellspacing="6" style="text-align:center;"><tr>`;
    h += tile('OTD SC', fmt(d.otd), '', st(d.otd));
    h += tile('OTD SC (Carrier Excl.)', fmt(d.otdCE), bps == null ? '' : `${bps >= 0 ? '+' : ''}${bps} bps vs target`, st(d.otdCE));
    if (d.tdm != null) h += tile('TDM %', d.tdm.toFixed(2) + '%', '', null);
    if (d.trucks != null) h += tile('Total Trucks', d.trucks, '', null);
    if (d.delays != null) h += tile('Total Delays', d.delays, '', null);
    h += '</tr></table></td></tr>';

    if (o.mode === 'weekly') {
      const wc = barChart(`Weekly OTD SC (Carrier Excluded) — ${o.weekly.map(x => x.l).filter(Boolean)[0] || ''} to ${o.weekly.map(x => x.l).filter(Boolean).slice(-1)[0] || ''}`, o.weekly.map(x => x.l), o.weekly.map(x => x.v), T);
      if (wc) h += sec('Weekly Trend — OTD SC (Carrier Excluded) vs ' + T + '% Target') + `<tr><td style="padding:8px 24px;">${wc}</td></tr>`;
      const dc = barChart(`${o.week} Daily OTD SC (Carrier Excluded)`, DAYS, o.daily, T);
      if (dc) h += sec('Daily Trend — OTD SC (Carrier Excluded) vs ' + T + '% Target') + `<tr><td style="padding:8px 24px;">${dc}</td></tr>`;
    }

    h += sec('Delay Summary') + `<tr><td style="padding:0 24px;"><table width="100%" cellpadding="6" cellspacing="0" style="font-size:13px;border-collapse:collapse;">
<tr style="background:${C.line};font-weight:bold;"><td>Bucket</td><td align="center">Misses</td><td align="center">OTD Impact</td></tr>
<tr ${tr}><td><b>SC (Carrier Excluded)</b></td><td align="center"><b>${d.sc.n}</b></td><td align="center"><b>-${d.sc.pct.toFixed(2)}%</b></td></tr>
<tr ${tr}><td>Carrier Controllable</td><td align="center">${d.carrier.n}</td><td align="center">-${d.carrier.pct.toFixed(2)}%</td></tr>
<tr><td>Uncontrollable</td><td align="center">${d.unc.n}</td><td align="center">${d.unc.na ? 'N/A' : '-' + d.unc.pct.toFixed(2) + '%'}</td></tr></table></td></tr>`;

    const total = d.rcs.reduce((a, r) => a + rcCount(r), 0) || d.sc.n;
    h += sec(`Root Causes (SC Carrier Excluded, ${d.sc.n} miss${d.sc.n === 1 ? '' : 'es'})`);
    h += `<tr><td style="padding:0 24px;"><table width="100%" cellpadding="6" cellspacing="0" style="font-size:12px;border-collapse:collapse;">`;
    if (o.mode === 'weekly') {
      const groups = {};
      d.rcs.forEach(r => {
        const k = r.cause.toLowerCase();
        groups[k] = groups[k] || { cause: r.cause, n: 0, items: [], site: false };
        groups[k].n += rcCount(r); groups[k].items.push(...r.items); groups[k].site = groups[k].site || r.site;
      });
      const list = Object.values(groups).sort((a, b) => b.n - a.n);
      h += `<tr style="background:${C.line};font-weight:bold;"><td width="24%">Root Cause</td><td align="center" width="8%">Misses</td><td align="center" width="10%">% of SC</td><td>VRIDs</td><td align="center" width="12%">Site Controllable?</td></tr>`;
      list.forEach(gp => {
        const p = total ? Math.round(gp.n / total * 100) : 0;
        h += `<tr ${tr}${p >= 40 ? ' bgcolor="#fef2f2"' : ''}><td><b>${esc(gp.cause)}</b></td><td align="center"><b>${gp.n}</b></td><td align="center">${p}%${p >= 40 ? ' 🚩' : ''}</td><td style="font-size:11px;">${gp.items.map(it => `<a href="${esc(it.url)}">${esc(it.vrid)}</a>`).join(', ')}</td>${gp.site ? yes : no}</tr>`;
      });
      h += '</table></td></tr>';
      h += sec('Late Departure Detail') + `<tr><td style="padding:0 24px;"><table width="100%" cellpadding="5" cellspacing="0" style="font-size:11px;border-collapse:collapse;"><tr style="background:${C.line};font-weight:bold;"><td width="22%">Root Cause</td><td>Context</td><td width="14%">VRID</td></tr>`;
      d.rcs.forEach(r => r.items.forEach(it => { h += `<tr ${tr}><td>${esc(r.cause)}</td><td>${esc(it.ctx)}</td><td><a href="${esc(it.url)}">${esc(it.vrid)}</a></td></tr>`; }));
      h += '</table></td></tr>';
    } else {
      h += `<tr style="background:${C.line};font-weight:bold;"><td width="22%">Root Cause</td><td>Context</td><td width="14%">VRID</td><td width="14%" align="center">Site Controllable?</td></tr>`;
      d.rcs.forEach(r => {
        if (!r.items.length) { h += `<tr ${tr}><td>${esc(r.cause)}</td><td>${esc(r.pending || '')}</td><td>–</td>${r.site ? yes : no}</tr>`; return; }
        r.items.forEach(it => { h += `<tr ${tr}><td>${esc(r.cause)}</td><td>${esc(it.ctx)}</td><td><a href="${esc(it.url)}">${esc(it.vrid)}</a></td>${r.site ? yes : no}</tr>`; });
      });
      h += '</table></td></tr>';
    }

    if (d.actions.length) {
      h += sec('Corrective Actions') + `<tr><td style="padding:0 24px 20px 24px;"><table width="100%" cellpadding="6" cellspacing="0" style="font-size:12px;border-collapse:collapse;"><tr style="background:${C.line};font-weight:bold;"><td>Action</td><td width="18%">Owner</td><td width="16%">ETA / Status</td></tr>`;
      d.actions.forEach(a => {
        const done = /complet/i.test(a.status);
        h += `<tr ${tr}><td>${esc(a.text)}</td><td>${esc(a.owner || '–')}</td><td${done ? ` style="color:${C.green};font-weight:bold;"` : ''}>${esc(a.status)}</td></tr>`;
      });
      h += '</table></td></tr>';
    }
    h += `<tr><td style="background:#f9fafb;padding:10px 24px;font-size:11px;color:${C.grey};border-top:1px solid ${C.line};">Source: ${o.mode === 'weekly' ? 'Weekly' : 'Daily'} OTD bridge. OTD SC (Carrier Excluded) target: ${T}%.</td></tr>`;
    h += '</table></td></tr></table>';
    return h;
  }

  /* ================= UI ================= */
  let D = null, headlineEdited = false, panel = null;

  function yesterdayLabel() {
    const x = new Date(Date.now() - 864e5);
    return `${DAYS[x.getDay()]} ${String(x.getDate()).padStart(2, '0')}-${x.toLocaleString('en-GB', { month: 'short' })}`;
  }

  function opts() {
    const q = s => panel.querySelector(s);
    return {
      mode: q('#otd-mode').value,
      dateLabel: q('#otd-date').value.trim(),
      week: q('#otd-week').value.trim(),
      target: num(q('#otd-target').value) || DEFAULT_TARGET,
      headline: q('#otd-headline').value,
      weekly: [...panel.querySelectorAll('.otd-wk')].map(r => ({ l: r.querySelector('.l').value.trim(), v: r.querySelector('.v').value.trim() })),
      daily: [...panel.querySelectorAll('.otd-day')].map(i => i.value.trim())
    };
  }

  function saveInputs() {
    const o = opts();
    store.set('target', o.target); store.set('weekly', o.weekly); store.set('daily', o.daily); store.set('week', o.week);
  }

  function msg(t, bad) { const m = panel.querySelector('#otd-msg'); m.style.color = bad ? C.red : C.green; htmlOf(m).v = t; }

  function refresh() {
    if (!D) return;
    const o = opts();
    if (!headlineEdited) { panel.querySelector('#otd-headline').value = autoHeadline(D, o); o.headline = panel.querySelector('#otd-headline').value; }
    htmlOf(panel.querySelector('#otd-preview')).v = buildReport(D, o);
    saveInputs();
  }

  function renderLists() {
    const rcBox = panel.querySelector('#otd-rcs');
    htmlOf(rcBox).v = D.rcs.length ? D.rcs.map((r, i) => `<label style="display:block;margin:2px 0;"><input type="checkbox" data-i="${i}" ${r.site ? 'checked' : ''}> ${esc(r.cause)} <span style="color:${C.grey}">(${rcCount(r)}, ${esc(r.section || '?')})</span></label>`).join('') : '<i>No root causes found.</i>';
    rcBox.querySelectorAll('input').forEach(cb => cb.onchange = () => { D.rcs[+cb.dataset.i].site = cb.checked; refresh(); });
    const aBox = panel.querySelector('#otd-actions');
    htmlOf(aBox).v = D.actions.length ? D.actions.map((a, i) => `<div style="border-top:1px solid ${C.line};padding:4px 0;"><div style="font-size:11px;">${esc(a.text)}</div>Owner <input data-i="${i}" data-k="owner" value="${esc(a.owner)}" style="width:110px"> Status <input data-i="${i}" data-k="status" value="${esc(a.status)}" style="width:110px"></div>`).join('') : '<i>No actions found.</i>';
    aBox.querySelectorAll('input').forEach(inp => inp.oninput = () => { D.actions[+inp.dataset.i][inp.dataset.k] = inp.value; refresh(); });
    msg(D.warnings.length ? '⚠ ' + D.warnings.map(esc).join('<br>⚠ ') : 'Bridge read OK.', !!D.warnings.length);
  }

  function setMode_unused() {
    const weekly = panel.querySelector('#otd-mode').value === 'weekly';
    panel.querySelector('#otd-weekly-box').style.display = weekly ? 'block' : 'none';
    panel.querySelector('#otd-date-lbl').textContent = weekly ? 'Week commencing (e.g. 15-Nov)' : 'Report date (e.g. Thu 19-Nov)';
    refresh();
  }


  /* Convert CSS colours into old-style attributes Outlook keeps when pasting */
  function outlookify(html) {
    let doc;
    try { doc = new DOMParser().parseFromString(TT ? TT.createHTML('<body>' + html + '</body>') : '<body>' + html + '</body>', 'text/html'); } catch (e) { return html; }
    const bgRe = /background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,6})/;
    const colRe = /(?:^|;)\s*color\s*:\s*(#[0-9a-fA-F]{3,6})/;
    // divs with a background become one-cell tables
    [...doc.body.querySelectorAll('div')].forEach(dv => {
      const m = (dv.getAttribute('style') || '').match(bgRe);
      if (!m) return;
      const t = doc.createElement('table'); t.setAttribute('width', '100%'); t.setAttribute('cellpadding', '0'); t.setAttribute('cellspacing', '0'); t.setAttribute('border', '0');
      const tr = doc.createElement('tr'), td = doc.createElement('td');
      td.setAttribute('bgcolor', m[1]); td.setAttribute('style', dv.getAttribute('style'));
      while (dv.firstChild) td.appendChild(dv.firstChild);
      tr.appendChild(td); t.appendChild(tr); dv.replaceWith(t);
    });
    [...doc.body.querySelectorAll('*')].forEach(el => {
      const st = el.getAttribute('style') || '';
      const bg = st.match(bgRe);
      if (bg && /^(TD|TABLE|TR)$/.test(el.tagName)) el.setAttribute('bgcolor', bg[1]);
      const c = st.match(colRe);
      if (c && el.tagName !== 'A' && el.childNodes.length) {
        const f = doc.createElement('font'); f.setAttribute('color', c[1]); f.setAttribute('style', 'color:' + c[1]);
        while (el.firstChild) f.appendChild(el.firstChild);
        el.appendChild(f);
      }
    });
    return doc.body.innerHTML;
  }

  function copyPreview() {
    if (!D) { msg('Read a bridge first.', true); return; }
    const html = outlookify(buildReport(D, opts()));
    const text = panel.querySelector('#otd-preview').innerText || '';
    const done = ok => msg(ok ? 'Copied ✔ – click in the body of a new Outlook email and press Ctrl+V.' : 'Copy failed – use ⬇ Download HTML, open the file, Ctrl+A, Ctrl+C, then paste into Outlook.', !ok);
    // 1) Tampermonkey clipboard (works even where the page blocks copying)
    try { if (typeof GM_setClipboard === 'function') { GM_setClipboard(html, { type: 'html', mimetype: 'text/html' }); done(true); return; } } catch (e) { /* fall through */ }
    // 2) Modern clipboard API with HTML
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]).then(() => done(true), () => legacy());
        return;
      }
    } catch (e) { /* fall through */ }
    legacy();
    // 3) Legacy copy event with HTML payload
    function legacy() {
      const h = ev => { ev.clipboardData.setData('text/html', html); ev.clipboardData.setData('text/plain', text); ev.preventDefault(); };
      document.addEventListener('copy', h, true);
      let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.removeEventListener('copy', h, true);
      done(ok);
    }
  }

  function download() {
    if (!D) { msg('Read a bridge first.', true); return; }
    const o = opts();
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${SITE} OTD Report</title></head><body style="margin:0;">${outlookify(buildReport(D, o))}</body></html>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    a.download = `${SITE}_${o.mode === 'weekly' ? 'Weekly' : 'Daily'}_OTD_${(o.mode === 'weekly' ? o.week : o.dateLabel).replace(/\W+/g, '_')}.html`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  function buildPanel(container) {
    panel = document.createElement('div');
    panel.id = 'otd-builder';
    panel.style.cssText = 'position:absolute;top:0;right:0;bottom:0;left:0;background:#fff;display:flex;font:13px Segoe UI,Arial,sans-serif;color:#1f2937;';
    const wk = store.get('weekly', [{ l: 'W43', v: '' }, { l: 'W44', v: '' }, { l: 'W45', v: '' }, { l: 'W46', v: '' }, { l: 'W47', v: '' }]);
    const dy = store.get('daily', ['', '', '', '', '', '', '']);
    const inp = 'width:100%;box-sizing:border-box;padding:4px;margin:2px 0 8px 0;border:1px solid #9ca3af;';
    const btn = (id, txt, bg) => `<button id="${id}" style="background:${bg};color:#fff;border:0;padding:7px 10px;margin:2px;cursor:pointer;font-weight:bold;">${txt}</button>`;
    htmlOf(panel).v = `
<div style="width:400px;padding:12px;overflow:auto;border-right:1px solid #d1d5db;background:#f9fafb;">
  <div style="display:flex;justify-content:space-between;align-items:center;background:${C.navy};color:#fff;padding:8px;margin:-12px -12px 10px -12px;">
    <b>${SITE} Daily OTD Report Builder</b></div>
  <input type="hidden" id="otd-mode" value="daily">
  <label id="otd-date-lbl">Report date (e.g. Thu 19-Nov)</label><input id="otd-date" style="${inp}" value="${esc(yesterdayLabel())}">
  <label>Week (e.g. WK47)</label><input id="otd-week" style="${inp}" value="${esc(store.get('week', 'WK47'))}">
  <label>OTD SC (Carrier Excluded) target %</label><input id="otd-target" style="${inp}" value="${esc(store.get('target', DEFAULT_TARGET))}">
  <label><b>1. Paste the OTD bridge</b></label><textarea id="otd-bridge" style="${inp}height:140px;font-size:11px;" placeholder="Paste the full bridge text here…"></textarea>
  ${btn('otd-read', 'Read bridge', C.navy)}
  <div id="otd-msg" style="font-size:12px;margin:6px 0;"></div>
  <label><b>2. Site controllable?</b> (tick = Yes)</label><div id="otd-rcs" style="font-size:12px;margin:4px 0 10px 0;"></div>
  <label><b>3. Actions</b></label><div id="otd-actions" style="font-size:12px;margin:4px 0 10px 0;"></div>
  <label><b>4. Headline</b> (edit freely, **text** = bold)</label><textarea id="otd-headline" style="${inp}height:120px;font-size:12px;"></textarea>
  ${btn('otd-regen', 'Reset headline', C.grey)}
  <div style="margin-top:10px;">${btn('otd-copy', '📋 Copy for Outlook', C.green)}${btn('otd-dl', '⬇ Download HTML', C.navy)}</div>
</div>
<div style="flex:1;overflow:auto;background:#f3f4f6;"><div id="otd-preview" style="background:#f3f4f6;"><div style="padding:40px;color:${C.grey};">Paste a bridge and click <b>Read bridge</b> to see the report here.</div></div></div>`;
    container.appendChild(panel);
    const q = s => panel.querySelector(s);
    q('#otd-read').onclick = () => {
      D = parseBridge(q('#otd-bridge').value);
      headlineEdited = false;
      if (D.otdCE == null && !D.rcs.length) { msg('Could not read that bridge – check it was pasted in full.', true); return; }
      renderLists(); refresh();
    };
    q('#otd-headline').oninput = () => { headlineEdited = true; if (D) htmlOf(q('#otd-preview')).v = buildReport(D, opts()); };
    q('#otd-regen').onclick = () => { headlineEdited = false; refresh(); };
    ['#otd-date', '#otd-week', '#otd-target'].forEach(s => q(s).oninput = refresh);
    q('#otd-copy').onclick = copyPreview;
    q('#otd-dl').onclick = download;
  }

  return { parseBridge, autoHeadline, buildReport, outlookify, mount: container => buildPanel(container) };
})();

  /* =====================================================================
     MODULE: Weekly OTD  (from "SXW2 Weekly OTD Report Builder" v1.0.0)
     ===================================================================== */
const OTDW_MODULE = (function () {
  'use strict';

  /* ================= SETTINGS (edit if needed) ================= */
  const SITE = CONFIG.otdWeekly.SITE;                 // edit in CONFIG at the top
  const DEFAULT_TARGET = CONFIG.otdWeekly.DEFAULT_TARGET;
  const FOCUS_LINE = CONFIG.otdWeekly.FOCUS_LINE;
  const OPS_LINE = CONFIG.otdWeekly.OPS_LINE;
  const FMC = v => 'https://trans-logistics-eu.amazon.com/fmc/execution/search/' + v;
  const C = { navy: '#232f3e', orange: '#ff9900', red: '#b91c1c', green: '#15803d', grey: '#6b7280', line: '#e5e7eb' };
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /* ================= HELPERS ================= */
  // Outlook uses "Trusted Types", which strips HTML set by scripts. Register our own policy where allowed.
  // [HUB] uses the one shared Trusted Types policy created at the top of the script
  const TT = HUB_TT;
  const htmlOf = el => ({ set v(h) { otdSetHTML(el, h); } });
  const otdSetHTML = (el, html) => {
    try { setHTML(el, html); } catch (e) { el.textContent = 'This page blocks the report builder. Please open it on an FMC page (trans-logistics-eu.amazon.com) instead.'; }
  };
  // [HUB] same store, keys now prefixed 'otdw_'
  const store = hubStore('otdw_');
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const num = v => { if (v === null || v === undefined || v === '') return null; const n = parseFloat(String(v).replace('%', '')); return isNaN(n) ? null : n; };
  const fmt = v => v == null ? '–' : v.toFixed(2) + '%';
  const rich = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const rcCount = r => r.items.length || r.count || 0;

  /* ================= BRIDGE PARSER ================= */
  function cleanText(s) {
    return String(s)
      .replace(/\]\((https?:[^)]*)\)/g, '')       // drop markdown link URLs
      .replace(/[\[\]`]/g, '')
      .replace(/\(\s*(LLU\s*:\s*\d+)\s*\)/gi, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseAction(s) {
    const om = s.match(/\bOwner\s*:\s*(.+?)(?=\s*(?:[.|]\s*ETA\b|\|\||\bETA\b|$))/i);
    const em = s.match(/\bETA\s*:\s*([^|]+?)\s*\.?\s*$/i);
    let text = s.replace(/\|\|.*$/, '').replace(/\bOwner\s*:.*$/i, '').replace(/\bETA\s*:.*$/i, '');
    text = cleanText(text).replace(/[\s.|]+$/, '');
    let status = em && /complet/i.test(em[1]) ? 'Complete' : 'Ongoing';
    return { raw: s, text: text || cleanText(s), owner: om ? cleanText(om[1]).replace(/[.\s]+$/, '') : '', status };
  }

  function parseBridge(raw) {
    let t = String(raw || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\\([\[\]\-_*()])/g, '$1')
      .replace(/\*{2,}/g, '');
    // put section headers and RC lines on their own line even when pasted glued together
    t = t.replace(/\s{2,}(?=[-–]\S)/g, '\n')                      // "   -Driver…" items
         .replace(/\s{2,}(?=x\s*\d+\s+[A-Z])/g, '\n')               // "   x2 Category" lines
         .replace(/\s{2,}(?=LLU\s*:)/g, '\n')
         .replace(/\s{2,}(?=(?:Dock|Yard|Entry Gate|Exit Gate)\s*\(\d+x\))/g, '\n');
    t = t.replace(/\s*((?:TOM|Site)\s+controllable\s*\(\s*\d+\s*x[^)]*\))/gi, '\n$1\n')
         .replace(/\s+((?:TOM|Site)\s+Actions\s*:)/gi, '\n$1\n')
         .replace(/\s+(RC\s*\d+\s*:)/g, '\n$1')
         .replace(/\s+(CA\s*[\w/ ]{0,12}?\s*[:\-]\s)/g, '\n$1')
         .replace(/\s+(OWNER\s*:)/g, ' $1');

    const g = re => { const m = t.match(re); return m ? m[1] : null; };
    const d = { rcs: [], actions: [], warnings: [] };
    d.otd = num(g(/\bOTD\s*:\s*([\d.]+)\s*%/i));
    d.otdCE = num(g(/\(\s*TOM\s*\+\s*Site\s*\)\s*OTD\s*:?\s*([\d.]+)\s*%/i));
    d.tdm = num(g(/TDM\s*%?\s*:?\s*([\d.]+)\s*%/i));
    d.trucks = num(g(/Total\s*Trucks?\s*:?\s*(\d+)/i));
    d.delays = num(g(/Total\s*Delays\s*:?\s*(\d+)/i));
    const b = k => {
      const m = t.match(new RegExp(k + '\\s*Controllable\\s*:?\\s*-?([\\d.]+)\\s*%\\s*\\(\\s*(\\d+)\\s*\\)', 'i'));
      return m ? { pct: +m[1], n: +m[2] } : { pct: 0, n: 0 };
    };
    d.tom = b('TOM'); d.site = b('Site'); d.carrier = b('Carrier');
    const um = t.match(/Uncontrollable\s*:?\s*-?([\d.]+)\s*%\s*\(\s*(\d+)\s*\)/i);
    d.unc = um ? { pct: +um[1], n: +um[2] } : { pct: 0, n: 0, na: true };
    d.sc = { n: d.tom.n + d.site.n, pct: +(d.tom.pct + d.site.pct).toFixed(2) };
    if (d.trucks) {
      if (d.otdCE == null) { d.otdCE = +((d.trucks - d.sc.n) / d.trucks * 100).toFixed(2); d.warnings.push('OTD SC (Carrier Excluded) not in bridge – calculated from trucks and delays.'); }
      if (d.otd == null && d.delays != null) { d.otd = +((d.trucks - d.delays) / d.trucks * 100).toFixed(2); d.warnings.push('OTD SC not in bridge – calculated from trucks and delays.'); }
    }

    let section = null, inActions = false, rc = null;
    const addItem = (text, isLLU) => {
      const links = {};
      text.replace(/([0-9A-Z]{9})\]\((https?:[^)]+)\)/g, (m, v, u) => { links[v] = u; return m; });
      const plain = cleanText(text);
      const vr = plain.match(/\b11[0-9A-Z]{7}\b/g);
      if (!vr) { rc.pending = plain; return; }
      const v = vr[vr.length - 1];                       // the late VRID is the last one on the line
      const at = plain.lastIndexOf(v);
      let ctx = (plain.slice(0, at) + plain.slice(at + v.length))
        .replace(/\bVRID\s*:?\s*(?=$|LLU|\()/i, '')
        .replace(/\(\s*\)/g, '')
        .replace(/\s+/g, ' ')
        .replace(/[\s\-–:.,]+$/, '')
        .trim();
      if (isLLU && rc.pending) ctx = rc.pending.replace(/[\s.]+$/, '') + '. ' + ctx;
      rc.items.push({ ctx, vrid: v, url: links[v] || FMC(v) });
    };

    for (const rawLine of t.split(/\r?\n/)) {
      const L = rawLine.trim();
      if (!L) continue;
      if (/^(TOM|Site)\s+controllable\s*\(\s*\d+\s*x/i.test(L)) { section = /^TOM/i.test(L) ? 'TOM' : 'Site'; inActions = false; rc = null; continue; }
      if (/^(TOM|Site)?\s*Actions\s*:/i.test(L)) { inActions = true; rc = null; continue; }
      if (inActions) {
        if (/^CA/i.test(L)) d.actions.push(parseAction(L.replace(/^CA[^:\-]*[:\-]\s*/i, '')));
        else if (d.actions.length) { const a = d.actions[d.actions.length - 1]; Object.assign(a, parseAction(a.raw + ' ' + L)); }
        continue;
      }
      const m = L.match(/^RC\s*\d+\s*:\s*(?:x\s*(\d+)|(\d+)\s*x)?\s*(.*)$/i);
      if (m) {
        let name = m[3], detail = '';
        const sp = name.split(/\s+[-–]\s+/);
        if (sp.length > 1) { name = sp.shift(); detail = sp.join(' - '); }
        name = cleanText(name.replace(/🚩.*/, ''));
        rc = { cause: name, count: +(m[1] || m[2] || 0), section, site: section === 'Site', items: [] };
        d.rcs.push(rc);
        if (detail) addItem(detail);
        continue;
      }
      if (rc && /^[-–]/.test(L)) { addItem(L.replace(/^[-–\s]+/, '')); continue; }
      if (rc && /^LLU/i.test(L)) { addItem(L, true); continue; }
    }
    const found = d.rcs.reduce((a, r) => a + rcCount(r), 0);
    if (found !== d.sc.n) d.warnings.push(`Found ${found} root-cause VRIDs but the bridge says ${d.sc.n} TOM+Site misses – check the bridge.`);
    return d;
  }

  /* ================= HEADLINE ================= */
  function autoHeadline(d, o) {
    const T = o.target;
    const hit = d.otdCE != null && d.otdCE >= T;
    const bps = d.otdCE == null ? 0 : Math.round((d.otdCE - T) * 100);
    let s = `${SITE} ${hit ? 'hit' : 'missed'} target. OTD SC (Carrier Excluded) was **${fmt(d.otdCE)}** (${bps >= 0 ? '+' : ''}${bps} bps vs ${T}% target)`;
    if (d.otd != null) s += ` and OTD SC was **${fmt(d.otd)}**`;
    s += '.';
    const w = (o.weekly || []).filter(x => num(x.v) != null);
    if (w.length >= 2) {
      const cur = num(w[w.length - 1].v), prev = num(w[w.length - 2].v);
      const wow = Math.round((cur - prev) * 100);
      s += ` WoW: **${wow >= 0 ? '+' : ''}${wow} bps** vs ${w[w.length - 2].l} (${prev.toFixed(2)}%)`;
      if (hit && w.slice(0, -1).every(x => num(x.v) < T)) s += `, and **the first week above target in the last ${w.length}**`;
      s += '.';
    }
    if (d.delays != null && d.trucks != null) s += ` There were ${d.delays} delays from ${d.trucks} trucks, and ${d.sc.n} ${d.sc.n === 1 ? 'was' : 'were'} SC (Carrier Excluded).`;
    const g = groupRcs(d).sort((a, b) => b.n - a.n);
    if (g.length) s += ` The biggest driver was **${g[0].cause.toLowerCase()} (${g[0].n} miss${g[0].n === 1 ? '' : 'es'})**.`;
    const below = (o.daily || []).map((v, i) => ({ v: num(v), l: DAYS[i] })).filter(x => x.v != null && x.v < T);
    if (below.length) s += ` ${below.map(x => `${x.l} (${x.v.toFixed(2)}%)`).join(', ')} ${below.length === 1 ? 'was the only day' : 'were the days'} below target.`;
    else if ((o.daily || []).some(v => num(v) != null)) s += ' **Every day was at or above target.**';
    return s;
  }

  function groupRcs(d) {
    const groups = {};
    d.rcs.forEach(r => {
      const k = r.cause.toLowerCase();
      groups[k] = groups[k] || { cause: r.cause, n: 0, items: [] };
      groups[k].n += rcCount(r); groups[k].items.push(...r.items);
    });
    return Object.values(groups);
  }

  /* ================= OUTLOOK-SAFE BAR CHART (pure tables) ================= */
  function barChart(title, labels, vals, T) {
    const vs = vals.map(num);
    const present = vs.filter(v => v != null);
    if (!present.length) return '';
    const step = 0.5, hi = 100;
    const lo = Math.floor(Math.min(80, ...present, T) - 1);
    const rows = [];
    for (let lv = hi; lv > lo + 1e-9; lv -= step) rows.push(+lv.toFixed(2));
    const rowH = Math.max(2, Math.round(170 / rows.length));
    let tIdx = 0;
    rows.forEach((lv, i) => { if (Math.abs(lv - step - T) < Math.abs(rows[tIdx] - step - T)) tIdx = i; });
    let h = `<div style="font-family:Arial;font-size:12px;font-weight:bold;color:#1f2937;margin:4px 0;">${esc(title)}</div>`;
    h += `<div style="font-family:Arial;font-size:11px;color:${C.grey};margin-bottom:6px;">- - - Target ${T}% &nbsp;|&nbsp; <span style="color:${C.green};">■</span> at/above target &nbsp; <span style="color:${C.red};">■</span> below target</div>`;
    h += '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;table-layout:fixed;">';
    rows.forEach((lv, i) => {
      const base = `height:${rowH}px;font-size:0;line-height:0;${i === tIdx ? `border-bottom:2px dashed ${C.navy};` : ''}`;
      h += '<tr>';
      vs.forEach(v => {
        const fill = v != null && v >= lv - step / 2;
        const col = v != null && v >= T ? C.green : C.red;
        h += `<td width="12" style="${base}"></td><td style="${base}${fill ? 'background:' + col + ';' : ''}"></td>`;
      });
      h += `<td width="12" style="${base}"></td></tr>`;
    });
    h += '<tr>' + vs.map((v, j) => `<td style="border-top:1px solid #9ca3af;"></td><td align="center" style="border-top:1px solid #9ca3af;padding-top:4px;font-family:Arial;font-size:11px;color:#1f2937;"><b style="color:${v != null && v >= T ? C.green : C.red};">${v == null ? '–' : v.toFixed(2) + '%'}</b><br>${esc(labels[j])}</td>`).join('') + '<td style="border-top:1px solid #9ca3af;"></td></tr></table>';
    return h;
  }

  /* ================= REPORT HTML ================= */
  function buildReport(d, o) {
    const T = o.target;
    const sec = title => `<tr><td style="padding:14px 24px 0 24px;"><div style="background:#dbeafe;border-left:5px solid #2563eb;color:#1f2937;font-weight:bold;font-size:13px;padding:6px 10px;">${esc(title)}</div></td></tr>`;
    const tile = (label, val, sub, state) => {
      const col = state === 'bad' ? C.red : state === 'good' ? C.green : C.grey;
      const bg = state === 'bad' ? '#fee2e2' : state === 'good' ? '#dcfce7' : '#f3f4f6';
      return `<td style="background:${bg};border-top:4px solid ${col};padding:10px;"><div style="font-size:11px;color:${C.grey};">${esc(label)}</div><div style="font-size:22px;font-weight:bold;color:${state ? col : '#1f2937'};">${val}</div><div style="font-size:11px;">${sub || '&nbsp;'}</div></td>`;
    };
    const st = v => v == null ? null : (v >= T ? 'good' : 'bad');
    const bps = d.otdCE == null ? null : Math.round((d.otdCE - T) * 100);
    const yes = `<td align="center" bgcolor="#fee2e2" style="background:#fee2e2;color:${C.red};font-weight:bold;">Yes</td>`;
    const no = `<td align="center" bgcolor="#dcfce7" style="background:#dcfce7;color:${C.green};font-weight:bold;">No</td>`;
    const tr = `style="border-bottom:1px solid ${C.line};"`;

    const titleText = o.mode === 'weekly'
      ? `${SITE} Weekly OTD Report — ${o.week}`
      : `${SITE} Daily OTD Report — ${o.dateLabel} (D-1)`;
    const sub = o.mode === 'weekly' ? `Transport | Week commencing ${esc(o.dateLabel)}` : `Transport | ${esc(o.week)}`;

    let h = `<table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;font-family:Segoe UI,Arial,sans-serif;color:#1f2937;"><tr><td align="center" style="padding:20px 10px;">
<table width="760" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #d1d5db;">
<tr><td style="background:#bfdbfe;border-bottom:4px solid #2563eb;padding:18px 24px;color:#1f2937;"><div style="font-size:20px;font-weight:bold;color:#1f2937;">${esc(titleText)}</div><div style="font-size:13px;color:#1f2937;margin-top:4px;">${sub}</div></td></tr>
<tr><td style="padding:16px 24px 6px 24px;font-size:14px;line-height:1.5;"><b>Headline:</b> ${rich(o.headline)}</td></tr>
<tr><td style="padding:10px 24px;"><table width="100%" cellpadding="0" cellspacing="6" style="text-align:center;"><tr>`;
    h += tile('OTD SC', fmt(d.otd), '', st(d.otd));
    h += tile('OTD SC (Carrier Excl.)', fmt(d.otdCE), bps == null ? '' : `${bps >= 0 ? '+' : ''}${bps} bps vs target`, st(d.otdCE));
    if (d.tdm != null) h += tile('TDM %', d.tdm.toFixed(2) + '%', '', null);
    if (d.trucks != null) h += tile('Total Trucks', d.trucks, '', null);
    if (d.delays != null) h += tile('Total Delays', d.delays, '', null);
    h += '</tr></table></td></tr>';

    if (o.mode === 'weekly') {
      const wc = barChart(`Weekly OTD SC (Carrier Excluded) — ${o.weekly.map(x => x.l).filter(Boolean)[0] || ''} to ${o.weekly.map(x => x.l).filter(Boolean).slice(-1)[0] || ''}`, o.weekly.map(x => x.l), o.weekly.map(x => x.v), T);
      if (wc) h += sec('Weekly Trend — OTD SC (Carrier Excluded) vs ' + T + '% Target') + `<tr><td style="padding:8px 24px;">${wc}</td></tr>`;
      const dc = barChart(`${o.week} Daily OTD SC (Carrier Excluded)`, DAYS, o.daily, T);
      if (dc) h += sec('Daily Trend — OTD SC (Carrier Excluded) vs ' + T + '% Target') + `<tr><td style="padding:8px 24px;">${dc}</td></tr>`;
    }

    h += sec('Delay Summary') + `<tr><td style="padding:0 24px;"><table width="100%" cellpadding="6" cellspacing="0" style="font-size:13px;border-collapse:collapse;">
<tr style="background:${C.line};font-weight:bold;"><td>Bucket</td><td align="center">Misses</td><td align="center">OTD Impact</td></tr>
<tr ${tr}><td><b>SC (Carrier Excluded)</b></td><td align="center"><b>${d.sc.n}</b></td><td align="center"><b>-${d.sc.pct.toFixed(2)}%</b></td></tr>
<tr ${tr}><td>Carrier Controllable</td><td align="center">${d.carrier.n}</td><td align="center">-${d.carrier.pct.toFixed(2)}%</td></tr>
<tr><td>Uncontrollable</td><td align="center">${d.unc.n}</td><td align="center">${d.unc.na ? 'N/A' : '-' + d.unc.pct.toFixed(2) + '%'}</td></tr></table></td></tr>`;

    const total = d.rcs.reduce((a, r) => a + rcCount(r), 0) || d.sc.n;
    h += sec(`Root Causes (SC Carrier Excluded, ${d.sc.n} miss${d.sc.n === 1 ? '' : 'es'})`);
    h += `<tr><td style="padding:0 24px;"><table width="100%" cellpadding="6" cellspacing="0" style="font-size:12px;border-collapse:collapse;">`;
    if (o.mode === 'weekly') {
      const list = groupRcs(d).sort((a, b) => b.n - a.n);
      h += `<tr style="background:${C.line};font-weight:bold;"><td width="6%">#</td><td>Root Cause</td><td align="center" width="12%">Misses</td><td align="center" width="16%">% of SC misses</td></tr>`;
      list.forEach((gp, i) => {
        const p = total ? Math.round(gp.n / total * 100) : 0;
        h += `<tr ${tr}${p >= 40 ? ' bgcolor="#fef2f2"' : ''}><td>${i + 1}</td><td>${esc(gp.cause)}</td><td align="center"><b>${gp.n}</b></td><td align="center">${p}%${p >= 40 ? ' 🚩' : ''}</td></tr>`;
      });
      h += '</table></td></tr>';
      h += sec('Late Departure Detail (VRIDs)') + `<tr><td style="padding:0 24px;"><table width="100%" cellpadding="5" cellspacing="0" style="font-size:11px;border-collapse:collapse;"><tr style="background:${C.line};font-weight:bold;"><td width="24%">Root Cause</td><td>Context</td><td width="14%">VRID</td></tr>`;
      d.rcs.forEach(r => r.items.forEach(it => { h += `<tr ${tr}><td>${esc(r.cause)}</td><td>${esc(it.ctx)}</td><td><a href="${esc(it.url)}">${esc(it.vrid)}</a></td></tr>`; }));
      h += '</table></td></tr>';
    } else {
      h += `<tr style="background:${C.line};font-weight:bold;"><td width="22%">Root Cause</td><td>Context</td><td width="14%">VRID</td><td width="14%" align="center">Site Controllable?</td></tr>`;
      d.rcs.forEach(r => {
        if (!r.items.length) { h += `<tr ${tr}><td>${esc(r.cause)}</td><td>${esc(r.pending || '')}</td><td>–</td>${r.site ? yes : no}</tr>`; return; }
        r.items.forEach(it => { h += `<tr ${tr}><td>${esc(r.cause)}</td><td>${esc(it.ctx)}</td><td><a href="${esc(it.url)}">${esc(it.vrid)}</a></td>${r.site ? yes : no}</tr>`; });
      });
      h += '</table></td></tr>';
    }

    if (d.actions.length) {
      h += sec('Corrective Actions') + `<tr><td style="padding:0 24px 20px 24px;"><table width="100%" cellpadding="6" cellspacing="0" style="font-size:12px;border-collapse:collapse;"><tr style="background:${C.line};font-weight:bold;"><td>Action</td><td width="18%">Owner</td><td width="16%">ETA / Status</td></tr>`;
      d.actions.forEach(a => {
        const done = /complet/i.test(a.status);
        const sc = done ? ['#dcfce7', C.green] : ['#fef3c7', '#b45309'];
        h += `<tr ${tr}><td>${esc(a.text)}</td><td>${esc(a.owner || '–')}</td><td bgcolor="${sc[0]}" style="background:${sc[0]};color:${sc[1]};font-weight:bold;">${esc(a.status)}</td></tr>`;
      });
      h += '</table></td></tr>';
    }
    h += `<tr><td style="background:#f9fafb;padding:10px 24px;font-size:11px;color:${C.grey};border-top:1px solid ${C.line};">Source: ${o.mode === 'weekly' ? 'Weekly' : 'Daily'} OTD bridge. OTD SC (Carrier Excluded) target: ${T}%.</td></tr>`;
    h += '</table></td></tr></table>';
    return h;
  }

  /* ================= UI ================= */
  let D = null, headlineEdited = false, panel = null;

  function lastSundayLabel() {
    const x = new Date(); x.setDate(x.getDate() - x.getDay() - 7);
    return `${String(x.getDate()).padStart(2, '0')}-${x.toLocaleString('en-GB', { month: 'short' })}`;
  }
  function yesterdayLabel() {
    const x = new Date(Date.now() - 864e5);
    return `${DAYS[x.getDay()]} ${String(x.getDate()).padStart(2, '0')}-${x.toLocaleString('en-GB', { month: 'short' })}`;
  }

  function opts() {
    const q = s => panel.querySelector(s);
    return {
      mode: q('#otd-mode').value,
      dateLabel: q('#otd-date').value.trim(),
      week: q('#otd-week').value.trim(),
      target: num(q('#otd-target').value) || DEFAULT_TARGET,
      headline: q('#otd-headline').value,
      weekly: [...panel.querySelectorAll('.otd-wk')].map(r => ({ l: r.querySelector('.l').value.trim(), v: r.querySelector('.v').value.trim() })),
      daily: [...panel.querySelectorAll('.otd-day')].map(i => i.value.trim())
    };
  }

  function saveInputs() {
    const o = opts();
    store.set('wk_target', o.target); store.set('wk_weekly', o.weekly); store.set('wk_daily', o.daily); store.set('wk_week', o.week);
  }

  function msg(t, bad) { const m = panel.querySelector('#otd-msg'); m.style.color = bad ? C.red : C.green; htmlOf(m).v = t; }

  function refresh() {
    if (!D) return;
    const o = opts();
    if (!headlineEdited) { panel.querySelector('#otd-headline').value = autoHeadline(D, o); o.headline = panel.querySelector('#otd-headline').value; }
    htmlOf(panel.querySelector('#otd-preview')).v = buildReport(D, o);
    saveInputs();
  }

  function renderLists() {
    const rcBox = panel.querySelector('#otd-rcs');
    htmlOf(rcBox).v = D.rcs.length ? D.rcs.map((r, i) => `<label style="display:block;margin:2px 0;"><input type="checkbox" data-i="${i}" ${r.site ? 'checked' : ''}> ${esc(r.cause)} <span style="color:${C.grey}">(${rcCount(r)}, ${esc(r.section || '?')})</span></label>`).join('') : '<i>No root causes found.</i>';
    rcBox.querySelectorAll('input').forEach(cb => cb.onchange = () => { D.rcs[+cb.dataset.i].site = cb.checked; refresh(); });
    const aBox = panel.querySelector('#otd-actions');
    htmlOf(aBox).v = D.actions.length ? D.actions.map((a, i) => `<div style="border-top:1px solid ${C.line};padding:4px 0;"><div style="font-size:11px;">${esc(a.text)}</div>Owner <input data-i="${i}" data-k="owner" value="${esc(a.owner)}" style="width:110px"> Status <select data-i="${i}" data-k="status">${[...new Set([a.status, "Complete", "Ongoing"])].map(v => `<option${v === a.status ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></div>`).join('') : '<i>No actions found.</i>';
    aBox.querySelectorAll('input,select').forEach(inp => inp.oninput = inp.onchange = () => { D.actions[+inp.dataset.i][inp.dataset.k] = inp.value; refresh(); });
    msg(D.warnings.length ? '⚠ ' + D.warnings.map(esc).join('<br>⚠ ') : 'Bridge read OK.', !!D.warnings.length);
  }

  function setMode() {
    const weekly = panel.querySelector('#otd-mode').value === 'weekly';
    panel.querySelector('#otd-weekly-box').style.display = weekly ? 'block' : 'none';
    panel.querySelector('#otd-date-lbl').textContent = weekly ? 'Week commencing (e.g. 15-Nov)' : 'Report date (e.g. Thu 19-Nov)';
    refresh();
  }


  /* Convert CSS colours into old-style attributes Outlook keeps when pasting */
  function outlookify(html) {
    let doc;
    try { doc = new DOMParser().parseFromString(TT ? TT.createHTML('<body>' + html + '</body>') : '<body>' + html + '</body>', 'text/html'); } catch (e) { return html; }
    const bgRe = /background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,6})/;
    const colRe = /(?:^|;)\s*color\s*:\s*(#[0-9a-fA-F]{3,6})/;
    // divs with a background become one-cell tables
    [...doc.body.querySelectorAll('div')].forEach(dv => {
      const m = (dv.getAttribute('style') || '').match(bgRe);
      if (!m) return;
      const t = doc.createElement('table'); t.setAttribute('width', '100%'); t.setAttribute('cellpadding', '0'); t.setAttribute('cellspacing', '0'); t.setAttribute('border', '0');
      const tr = doc.createElement('tr'), td = doc.createElement('td');
      td.setAttribute('bgcolor', m[1]); td.setAttribute('style', dv.getAttribute('style'));
      while (dv.firstChild) td.appendChild(dv.firstChild);
      tr.appendChild(td); t.appendChild(tr); dv.replaceWith(t);
    });
    [...doc.body.querySelectorAll('*')].forEach(el => {
      const st = el.getAttribute('style') || '';
      const bg = st.match(bgRe);
      if (bg && /^(TD|TABLE|TR)$/.test(el.tagName)) el.setAttribute('bgcolor', bg[1]);
      const c = st.match(colRe);
      if (c && el.tagName !== 'A' && el.childNodes.length) {
        const f = doc.createElement('font'); f.setAttribute('color', c[1]); f.setAttribute('style', 'color:' + c[1]);
        while (el.firstChild) f.appendChild(el.firstChild);
        el.appendChild(f);
      }
    });
    return doc.body.innerHTML;
  }

  function copyPreview() {
    if (!D) { msg('Read a bridge first.', true); return; }
    const html = outlookify(buildReport(D, opts()));
    const text = panel.querySelector('#otd-preview').innerText || '';
    const done = ok => msg(ok ? 'Copied ✔ – click in the body of a new Outlook email and press Ctrl+V.' : 'Copy failed – use ⬇ Download HTML, open the file, Ctrl+A, Ctrl+C, then paste into Outlook.', !ok);
    // 1) Tampermonkey clipboard (works even where the page blocks copying)
    try { if (typeof GM_setClipboard === 'function') { GM_setClipboard(html, { type: 'html', mimetype: 'text/html' }); done(true); return; } } catch (e) { /* fall through */ }
    // 2) Modern clipboard API with HTML
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]).then(() => done(true), () => legacy());
        return;
      }
    } catch (e) { /* fall through */ }
    legacy();
    // 3) Legacy copy event with HTML payload
    function legacy() {
      const h = ev => { ev.clipboardData.setData('text/html', html); ev.clipboardData.setData('text/plain', text); ev.preventDefault(); };
      document.addEventListener('copy', h, true);
      let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.removeEventListener('copy', h, true);
      done(ok);
    }
  }

  function download() {
    if (!D) { msg('Read a bridge first.', true); return; }
    const o = opts();
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${SITE} OTD Report</title></head><body style="margin:0;">${outlookify(buildReport(D, o))}</body></html>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    a.download = `${SITE}_${o.mode === 'weekly' ? 'Weekly' : 'Daily'}_OTD_${(o.mode === 'weekly' ? o.week : o.dateLabel).replace(/\W+/g, '_')}.html`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  function buildPanel(container) {
    panel = document.createElement('div');
    panel.id = 'otd-builder';
    panel.style.cssText = 'position:absolute;top:0;right:0;bottom:0;left:0;background:#fff;display:flex;font:13px Segoe UI,Arial,sans-serif;color:#1f2937;';
    const wk = store.get('wk_weekly', [{ l: 'W43', v: '93.45' }, { l: 'W44', v: '85.29' }, { l: 'W45', v: '92.14' }, { l: 'W46', v: '93.56' }, { l: 'W47', v: '97.91' }]);
    const dy = store.get('wk_daily', ['', '', '', '', '', '', '']);
    const inp = 'width:100%;box-sizing:border-box;padding:4px;margin:2px 0 8px 0;border:1px solid #9ca3af;';
    const btn = (id, txt, bg) => `<button id="${id}" style="background:${bg};color:#fff;border:0;padding:7px 10px;margin:2px;cursor:pointer;font-weight:bold;">${txt}</button>`;
    htmlOf(panel).v = `
<div style="width:400px;padding:12px;overflow:auto;border-right:1px solid #d1d5db;background:#f9fafb;">
  <div style="display:flex;justify-content:space-between;align-items:center;background:${C.navy};color:#fff;padding:8px;margin:-12px -12px 10px -12px;">
    <b>${SITE} Weekly OTD Report Builder</b></div>
  <input type="hidden" id="otd-mode" value="weekly">
  <label id="otd-date-lbl">Week commencing (e.g. 15-Nov)</label><input id="otd-date" style="${inp}" value="${esc(lastSundayLabel())}">
  <label>Week (e.g. WK47)</label><input id="otd-week" style="${inp}" value="${esc(store.get('wk_week', 'WK48'))}">
  <label>OTD SC (Carrier Excluded) target %</label><input id="otd-target" style="${inp}" value="${esc(store.get('wk_target', DEFAULT_TARGET))}">
  <label><b>1. Paste the weekly OTD bridge</b></label><textarea id="otd-bridge" style="${inp}height:140px;font-size:11px;" placeholder="Paste the full bridge text here…"></textarea>
  ${btn('otd-read', 'Read bridge', C.navy)}
  <div id="otd-msg" style="font-size:12px;margin:6px 0;"></div>
  <div id="otd-weekly-box" style="display:block;border:1px solid #d1d5db;padding:6px;margin:6px 0;background:#fff;">
    <b>Weekly trend</b> – OTD Carrier Excluded (SC) %, oldest → newest <button id="otd-roll" title="Drop the oldest week and add a new one" style="float:right;font-size:11px;cursor:pointer;">➕ New week</button>
    ${wk.map(x => `<div class="otd-wk" style="display:flex;gap:4px;margin:2px 0;"><input class="l" value="${esc(x.l)}" style="width:60px"><input class="v" value="${esc(x.v)}" placeholder="%" style="flex:1"></div>`).join('')}
    <b>Daily trend</b> – OTD Carrier Excluded (SC) %, Sun → Sat
    ${DAYS.map((n, i) => `<div style="display:flex;gap:4px;margin:2px 0;"><span style="width:60px">${n}</span><input class="otd-day" value="${esc(dy[i] || '')}" placeholder="%" style="flex:1"></div>`).join('')}
  </div>
  <div id="otd-rcs" style="display:none;"></div>
  <label><b>2. Actions</b> (status: Complete / Ongoing)</label><div id="otd-actions" style="font-size:12px;margin:4px 0 10px 0;"></div>
  <label><b>3. Headline</b> (edit freely, **text** = bold)</label><textarea id="otd-headline" style="${inp}height:120px;font-size:12px;"></textarea>
  ${btn('otd-regen', 'Reset headline', C.grey)}
  <div style="margin-top:10px;">${btn('otd-copy', '📋 Copy for Outlook', C.green)}${btn('otd-dl', '⬇ Download HTML', C.navy)}</div>
</div>
<div style="flex:1;overflow:auto;background:#f3f4f6;"><div id="otd-preview" style="background:#f3f4f6;"><div style="padding:40px;color:${C.grey};">Paste a bridge and click <b>Read bridge</b> to see the report here.</div></div></div>`;
    container.appendChild(panel);
    const q = s => panel.querySelector(s);
    q('#otd-read').onclick = () => {
      D = parseBridge(q('#otd-bridge').value);
      headlineEdited = false;
      if (D.otdCE == null && !D.rcs.length) { msg('Could not read that bridge – check it was pasted in full.', true); return; }
      const last = [...panel.querySelectorAll('.otd-wk .v')].pop();
      if (last && !last.value.trim() && D.otdCE != null) last.value = D.otdCE.toFixed(2);
      renderLists(); refresh();
    };
    q('#otd-headline').oninput = () => { headlineEdited = true; if (D) htmlOf(q('#otd-preview')).v = buildReport(D, opts()); };
    q('#otd-regen').onclick = () => { headlineEdited = false; refresh(); };
    q('#otd-mode').onchange = setMode;
    ['#otd-date', '#otd-week', '#otd-target'].forEach(s => q(s).oninput = refresh);
    panel.querySelectorAll('.otd-wk input, .otd-day').forEach(i => i.oninput = refresh);
    q('#otd-roll').onclick = ev => {
      ev.preventDefault();
      const rows = [...panel.querySelectorAll('.otd-wk')];
      for (let i = 0; i < rows.length - 1; i++) {
        rows[i].querySelector('.l').value = rows[i + 1].querySelector('.l').value;
        rows[i].querySelector('.v').value = rows[i + 1].querySelector('.v').value;
      }
      const lastL = rows[rows.length - 1].querySelector('.l');
      const m = lastL.value.match(/(\D*)(\d+)/);
      lastL.value = m ? m[1] + (+m[2] + 1) : '';
      rows[rows.length - 1].querySelector('.v').value = D && D.otdCE != null ? D.otdCE.toFixed(2) : '';
      panel.querySelectorAll('.otd-day').forEach(i => { i.value = ''; });
      const wk = q('#otd-week'); const wm = wk.value.match(/(\D*)(\d+)/); if (wm) wk.value = wm[1] + (+wm[2] + 1);
      refresh();
    };
    q('#otd-copy').onclick = copyPreview;
    q('#otd-dl').onclick = download;
  }

  return { parseBridge, autoHeadline, buildReport, outlookify, mount: container => buildPanel(container) };
})();

  /* =====================================================================
     MODULE: TDM Daily Deep Dive  (from "SXW2 TDM Daily Deep Dive Builder" v1.0.8)
     ===================================================================== */
const TDM_MODULE = (function () {
  'use strict';

  // ==CORE START==
  // =====================================================================
  //  EDIT THESE ONCE FOR EVERYONE
  // =====================================================================
  // [HUB] values now live in CONFIG.tdm at the top of the script
  const SITE = CONFIG.tdm.SITE;
  const DEFAULT_TARGET = CONFIG.tdm.DEFAULT_TARGET;
  const DOCK_DOOR_CAP = CONFIG.tdm.DOCK_DOOR_CAP;
  const GREETING = CONFIG.tdm.GREETING;
  const UNBRIDGED_TEXT = CONFIG.tdm.UNBRIDGED_TEXT;
  const SOURCE_NOTE = CONFIG.tdm.SOURCE_NOTE;
  const PROFILE_SOURCE_NOTE = CONFIG.tdm.PROFILE_SOURCE_NOTE;
  const NO_COMMENT_TEXT = CONFIG.tdm.NO_COMMENT_TEXT;
  const NIGHT_END_HOUR = CONFIG.tdm.NIGHT_END_HOUR;
  const PROFILE_DATE_ORDER = CONFIG.tdm.PROFILE_DATE_ORDER;

  const REASON_LABELS = {
    MISSING: 'Ops to bridge (no reason logged)',
    CARRY: 'Dock Door Congestion \u2013 carry-over',
    DOCK_DOOR_CONGESTION: 'Dock Door Congestion',
    GUARD_SHACK_QUEUING: 'Gatehouse / Guard-shack Queuing',
    SCHEDULE_ERROR: 'Schedule Error (carrier tour clash / IB-OB same time)',
    LATE_ARRIVAL: 'Late Arrival',
    UPSTREAM_PROCESSING_DELAY: 'Upstream Processing / Sort Delay',
    CONTAINER_PREPARATION_DELAY: 'Container Preparation Delay',
    INCORRECT_PRIORITIZATION_FOR_LOAD: 'Incorrect Prioritisation for Load',
    INSUFFICIENT_RESOURCES: 'Insufficient Resources',
    TECHNICAL_PROBLEM_TRUCK_TRAILER_SWAP_BODY: 'Technical Problem \u2013 Truck / Trailer',
    SWAP_BODY_DELAY_YARD_DRIVER: 'Swap Body Delay',
    DRIVER_NOT_MEETING_PICKUP_SLA: 'Driver Not Meeting Pickup SLA',
    YARD_CONGESTION: 'Yard Congestion',
    OTHER_ISSUE: 'Other Issue',
    MANUAL: 'Other (bridge added by Ops)'
  };

  // Column names in the RTT raw export
  const COL = {
    week: 'Week',
    repDate: 'Reporting Date',
    vrid: 'VRID',
    route: 'Route',
    code: 'OTD Status',            // holds the reason code, e.g. DOCK_DOOR_CONGESTION
    comment: 'OTD Comment',        // holds the bridge text
    sdt: 'Scheduled Departure Time',
    adt: 'Actual Departure Time',
    asl: 'Actual Start Loading Time',
    psl: 'Planned Start Loading Time',
    afl: 'Actual Finish Loading Time',
    pfl: 'Planned Finish Loading Time',
    tdm: 'True Dock Miss'
  };

  // Heading style: 'mustard' = dark mustard with dark text, 'light' = light blue with dark text.
  // Dark text is kept on purpose - Outlook drops white text when pasting.
  const HEADING_STYLE = CONFIG.tdm.HEADING_STYLE;

  // Colours
  const INK = '#1f2937';
  const FONT = 'font-family:Segoe UI,Arial,Helvetica,sans-serif;';
  const C = {
    title: HEADING_STYLE === 'mustard' ? '#cc9a1e' : '#93c5fd', titleLine: HEADING_STYLE === 'mustard' ? '#7a5c00' : '#1d4ed8',
    section: HEADING_STYLE === 'mustard' ? '#cc9a1e' : '#bfdbfe', sectionLine: HEADING_STYLE === 'mustard' ? '#7a5c00' : '#1d4ed8',
    head: HEADING_STYLE === 'mustard' ? '#e0b84a' : '#bfdbfe', headText: INK, grid: '#d1d5db', soft: '#f3f4f6', hilite: '#fff6a8',
    redBg: '#fee2e2', red: '#b91c1c', greenBg: '#dcfce7', green: '#15803d',
    amberBg: '#fef3c7', amber: '#92400e', blueBg: '#dbeafe', link: '#1d4ed8', muted: '#4b5563'
  };

  // =====================================================================
  //  CORE LOGIC (no browser APIs - this part is tested)
  // =====================================================================
  const TDM = (function () {
    const D = '\u2014';

    function parseCSV(text) {
      text = String(text || '').replace(/^\uFEFF/, '');
      const out = []; let row = []; let f = ''; let q = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) {
          if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else { q = false; } } else { f += c; }
        } else if (c === '"') { q = true; }
        else if (c === ',') { row.push(f); f = ''; }
        else if (c === '\n' || c === '\r') {
          if (c === '\r' && text[i + 1] === '\n') i++;
          row.push(f); f = ''; out.push(row); row = [];
        } else { f += c; }
      }
      if (f !== '' || row.length) { row.push(f); out.push(row); }
      const rows = out.filter(r => r.some(x => String(x).trim() !== ''));
      if (!rows.length) return [];
      const h = rows[0].map(x => String(x).trim());
      return rows.slice(1).map(r => { const o = {}; h.forEach((k, j) => { o[k] = String(r[j] == null ? '' : r[j]).trim(); }); return o; });
    }

    function pad2(n) { return String(n).padStart(2, '0'); }
    function ts(s) {
      const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(s || '').trim());
      return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : null;
    }
    function diffMin(a, b) { const x = ts(a), y = ts(b); return (x == null || y == null) ? null : Math.floor((x - y) / 60000); }
    function addDays(d, n) { const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + n * 86400000); return t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate()); }
    function ddmmyy(d) { return d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(2, 4); }
    function weekday(d) { return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay()]; }
    function laneOf(route) { return String(route || '').replace(new RegExp('^' + SITE + '\\s*->\\s*', 'i'), ''); }

    function cleanComment(c) {
      return String(c || '')
        .replace(/Dock Door capacity breach\s*-\s*Dock Door Capacity Breach/gi, 'Dock Door Capacity Breach')
        .replace(/Dock Door Capacity Breach\s*-\s*Dock Door Capacity Breach/gi, 'Dock Door Capacity Breach')
        .replace(/\.{2,}/g, '.')
        .replace(/\s{2,}/g, ' ')
        .trim();
    }
    function windowStartHour(c) { const m = /(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/.exec(c || ''); return m ? pad2(+m[1]) : null; }
    // A bridge can be shared with other TDMs only if it describes a capacity breach for a time window,
    // not something specific to one driver or trailer.
    function isInheritable(code, comment) {
      if (!comment) return false;
      if (code === 'DOCK_DOOR_CONGESTION') return true;
      if (code === 'GUARD_SHACK_QUEUING') return /capacity breach/i.test(comment) && !/no capacity breach/i.test(comment) && windowStartHour(comment) != null;
      return false;
    }

    // Dock door profile: paste the table (tab separated) with a header like "Hour  11/16  11/17  11/18  Total",
    // or a simple two-column "hour  departures" list for the report day.
    function parseProfile(text, year) {
      const res = { byDate: {}, single: null, warnings: [] };
      const lines = String(text || '').split(/\r?\n/).filter(l => l.trim() !== '');
      if (!lines.length) return res;
      let dateCols = null; let headerLen = 0;
      lines.forEach(line => {
        const toks = line.indexOf('\t') >= 0 ? line.split('\t').map(t => t.trim()) : line.trim().split(/\s+/);
        const dates = [];
        toks.forEach((t, j) => { const m = /^(\d{1,2})\/(\d{1,2})$/.exec(t); if (m) dates.push({ j, a: +m[1], b: +m[2] }); });
        if (dates.length) {
          dateCols = dates.map(x => { const mo = PROFILE_DATE_ORDER === 'MD' ? x.a : x.b; const da = PROFILE_DATE_ORDER === 'MD' ? x.b : x.a; return { j: x.j, date: year + '-' + pad2(mo) + '-' + pad2(da) }; });
          headerLen = toks.length; return;
        }
        if (!/^\d{1,2}$/.test(toks[0]) || +toks[0] > 23) return;
        const h = +toks[0];
        if (dateCols) {
          if (line.indexOf('\t') < 0 && toks.length < headerLen) res.warnings.push('Row for hour ' + h + ' has blank cells. Copy the table straight from the profile (tab separated) so blank cells line up.');
          dateCols.forEach(dc => { const v = toks[dc.j]; if (v !== undefined && v !== '' && !isNaN(+v)) { (res.byDate[dc.date] = res.byDate[dc.date] || {})[h] = +v; } });
        } else {
          const v = toks[1]; if (v !== undefined && v !== '' && !isNaN(+v)) { (res.single = res.single || {})[h] = +v; }
        }
      });
      return res;
    }

    function buildModel(rows, opts) {
      opts = opts || {};
      if (!rows.length) throw new Error('No rows found in the CSV.');
      const missingCols = Object.values(COL).filter(c => !(c in rows[0]));
      if (missingCols.length) throw new Error('The CSV is missing these columns: ' + missingCols.join(', '));
      const dateCount = {};
      rows.forEach(r => { const d = (r[COL.repDate] || '').slice(0, 10); if (d) dateCount[d] = (dateCount[d] || 0) + 1; });
      const dateList = Object.keys(dateCount).sort();
      const repDate = (opts.date && dateCount[opts.date]) ? opts.date : dateList[dateList.length - 1];
      const dayRows = rows.filter(r => (r[COL.repDate] || '').slice(0, 10) === repDate);
      const byStr = (a, b) => (a[COL.sdt] < b[COL.sdt] ? -1 : a[COL.sdt] > b[COL.sdt] ? 1 : 0);
      const tdmRows = dayRows.filter(r => String(r[COL.tdm]).trim() === '1').sort(byStr);

      const toRec = r => {
        const sdt = r[COL.sdt] || ''; const over = diffMin(r[COL.adt], sdt);
        return {
          vrid: r[COL.vrid], lane: laneOf(r[COL.route]), sdt, time: sdt.slice(11, 16), hourKey: sdt.slice(0, 13),
          hourLabel: sdt.slice(11, 13) + ':00', over, status: over == null ? 'nodep' : (over > 0 ? 'after' : 'ontime'),
          code: (r[COL.code] || '').trim(), comment: cleanComment(r[COL.comment]), startDelay: diffMin(r[COL.asl], r[COL.psl]), closedLate: diffMin(r[COL.afl], r[COL.pfl])
        };
      };
      const recs = tdmRows.map(toRec);

      // Same-hour bridges: an OTD capacity-breach bridge applies to every TDM in the same SDT hour,
      // or in the hour its breach window starts. Dock door bridges win over gatehouse ones.
      const cand = {};
      const offer = (key, pri, x) => { const c = cand[key]; if (!c || pri < c.pri || (pri === c.pri && x.sdt < c.rec.sdt)) cand[key] = { pri, rec: x }; };
      dayRows.slice().sort(byStr).map(toRec).forEach(x => {
        if (!isInheritable(x.code, x.comment)) return;
        const base = x.code === 'DOCK_DOOR_CONGESTION' ? 0 : 2;
        const ws = windowStartHour(x.comment);
        if (ws != null) offer(x.sdt.slice(0, 10) + ' ' + ws, base + 1, x);
        offer(x.hourKey, base + 2, x);
      });

      // Carry-over: backlog from dock door actuals vs available doors, hour by hour.
      let dock = null;
      const prof = opts.profile;
      if (prof && (Object.keys(prof.byDate || {}).length || prof.single)) {
        const down = Math.max(0, +opts.doorsDown || 0);
        const avail = DOCK_DOOR_CAP - down;
        const byDate = Object.assign({}, prof.byDate || {});
        if (prof.single && !Object.keys(byDate).length) byDate[repDate] = prof.single;
        const ds = Object.keys(byDate).sort();
        const info = {}; let carry = 0; let origin = null;
        for (let d = ds[0]; d <= ds[ds.length - 1]; d = addDays(d, 1)) {
          for (let h = 0; h < 24; h++) {
            const key = d + ' ' + pad2(h); const v = (byDate[d] || {})[h]; const n = v == null ? 0 : v;
            const carryIn = carry; const demand = n + carryIn;
            info[key] = { date: d, hour: h, n, has: v != null, carryIn, demand, breach: n > avail, origin: carryIn > 0 ? origin : null };
            if (n > avail) origin = { label: pad2(h) + ':00', demand, n };
            carry = Math.max(0, demand - avail);
          }
        }
        const hours = Object.keys(info).filter(k => info[k].date === repDate && info[k].has).sort().map(k => Object.assign({ key: k, label: k.slice(11, 13) + ':00' }, info[k]));
        dock = { cap: DOCK_DOOR_CAP, down, avail, info, hours };
      }

      recs.forEach(x => {
        const c = cand[x.hourKey];
        if (x.comment) { x.kind = 'direct'; x.bridge = x.code ? (x.code + ' ' + D + ' ' + x.comment) : x.comment; return; }
        if (x.code && !(c && c.rec.code === x.code)) { x.kind = 'direct'; x.bridge = x.code + ' ' + D + ' ' + NO_COMMENT_TEXT; return; }
        if (c) { x.kind = 'inherited'; x.bridge = c.rec.code + ' ' + D + ' ' + c.rec.comment; x.from = c.rec.vrid; return; }
        const di = dock && dock.info[x.hourKey];
        if (di && di.carryIn > 0 && di.origin) {
          x.kind = 'carry';
          const downTxt = dock.down ? ' (' + dock.cap + '-door cap with ' + dock.down + ' door' + (dock.down > 1 ? 's' : '') + ' down)' : '';
          x.bridge = 'DOCK_DOOR_CONGESTION (carry-over) ' + D + ' Knock-on from the prior-hour dock door capacity breach. ' +
            x.hourLabel + ' had ' + di.n + ' departures vs ' + dock.avail + ' dock doors' + downTxt +
            ', but the dock was still clearing the ' + di.carryIn + '-trailer backlog carried over from the ' + di.origin.label +
            ' breach (' + di.origin.demand + ' vs ' + dock.avail + '). Late dock start' + (x.status === 'after' ? '' : ', recovered to depart on time') + '. TOMVAL.';
          return;
        }
        x.kind = 'none'; x.bridge = '';
      });

      return { site: SITE, repDate, dateList, dateCount, week: (dayRows[0] && dayRows[0][COL.week]) || '', weekday: weekday(repDate), label: ddmmyy(repDate), recs, dock, profileWarnings: (prof && prof.warnings) || [] };
    }

    function reasonOf(x) {
      const t = (x.bridge || '').trim();
      if (!t) return 'MISSING';
      if (/\(carry-over\)/i.test(t)) return 'CARRY';
      const m = /^([A-Z][A-Z_]{3,})\b/.exec(t);
      return m ? m[1] : 'MANUAL';
    }
    // Apply supervisor edits to bridge text
    function effective(m, edits) {
      const be = (edits && edits.bridge) || {};
      return m.recs.map((x, i) => {
        const y = Object.assign({}, x);
        if (be[i] != null) { const t = String(be[i]).trim(); if (t !== x.bridge) { y.bridge = t; y.kind = t ? 'edited' : 'none'; } }
        y.reason = reasonOf(y);
        return y;
      });
    }
    function stats(m, eff) {
      const s = { tot: eff.length, after: 0, ontime: 0, nodep: 0, missing: 0, direct: 0, inherited: 0, carry: 0, edited: 0, reasons: {}, hours: [] };
      const hourMap = {};
      eff.forEach(x => {
        s[x.status === 'after' ? 'after' : x.status === 'nodep' ? 'nodep' : 'ontime']++;
        if (x.reason === 'MISSING') s.missing++; else s[x.kind] = (s[x.kind] || 0) + 1;
        s.reasons[x.reason] = (s.reasons[x.reason] || 0) + 1;
        if (!(x.hourKey in hourMap)) { hourMap[x.hourKey] = { label: x.hourLabel, n: 0 }; s.hours.push(hourMap[x.hourKey]); }
        hourMap[x.hourKey].n++;
      });
      s.bridged = s.tot - s.missing;
      s.unbridged = eff.filter(x => x.reason === 'MISSING');
      s.unbridgedLate = s.unbridged.filter(x => x.status === 'after');
      s.night = eff.filter(x => +x.sdt.slice(11, 13) < NIGHT_END_HOUR).length;
      s.inheritedDD = eff.some(x => x.kind === 'inherited' && x.reason === 'DOCK_DOOR_CONGESTION');
      return s;
    }
    function reasonLabel(k, s) {
      if (k === 'DOCK_DOOR_CONGESTION' && s.inheritedDD) return REASON_LABELS[k] + ' (incl. same-hour)';
      return REASON_LABELS[k] || k.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    }
    function dockSentence(m) {
      if (!m.dock || !m.dock.hours.length) return '';
      const dk = m.dock; const capTxt = dk.down ? dk.avail + ' available doors (' + dk.cap + '-door cap with ' + dk.down + ' door' + (dk.down > 1 ? 's' : '') + ' down)' : dk.cap + '-door cap';
      const br = dk.hours.filter(h => h.breach);
      if (!br.length) { const top = dk.hours.reduce((a, b) => (b.n > a.n ? b : a)); return ' No dock door capacity breach was recorded: per the OB Dock Door Profile actuals, the busiest hour was ' + top.label + ' with ' + top.n + ' departures against the ' + capTxt + '.'; }
      return ' Per the OB Dock Door Profile actuals, ' + br.map(h => h.label + ' (' + h.n + ' vs ' + dk.avail + ')').join(', ') + ' ran over the ' + capTxt + '.';
    }
    function defaultNote(m, s) {
      let t = s.tot + ' True Dock Misses (TDM) in scope. ' + s.direct + ' ' + (s.direct === 1 ? 'has' : 'have') + ' a bridge logged in OTD';
      if (s.inherited) t += ', ' + s.inherited + ' took the bridge from an OTD capacity breach in the same hour';
      if (s.carry) t += (s.inherited ? ', and ' : ' and ') + s.carry + ' ' + (s.carry === 1 ? 'is' : 'are') + ' bridged as carry-over from the hour before';
      t += '.';
      if (s.after && !s.unbridgedLate.length) t += ' All ' + s.after + ' TDMs that left after SDT are covered.';
      t += dockSentence(m);
      t += ' That gives **' + s.bridged + ' bridged and ' + s.missing + ' with ' + UNBRIDGED_TEXT + '**.';
      if (s.nodep) t += ' ' + s.nodep + ' run' + (s.nodep > 1 ? 's have' : ' has') + ' no departure time recorded.';
      return t;
    }
    function defaultHighlight(m, s) {
      if (!s.missing) return 'All ' + s.tot + ' TDMs have a bridge.';
      if (s.unbridgedLate.length) return s.unbridgedLate.length + ' TDM' + (s.unbridgedLate.length > 1 ? 's' : '') + ' left after SDT with no reason logged (' + s.unbridgedLate.map(x => x.vrid).join(', ') + '). ' + (s.unbridgedLate.length > 1 ? 'These are' : 'This is') + ' the priority to bridge.';
      return (s.tot - s.after - s.nodep) + ' of ' + s.tot + ' TDMs still departed on time. ' + s.missing + ' TDM' + (s.missing > 1 ? 's are' : ' is') + ' with ' + UNBRIDGED_TEXT + '.';
    }
    function defaultTrends(m, s) {
      const L = [];
      const top = Object.keys(s.reasons).filter(k => k !== 'MISSING').sort((a, b) => s.reasons[b] - s.reasons[a])[0];
      if (top) L.push(reasonLabel(top, s) + ' was the main logged reason ' + D + ' ' + s.reasons[top] + ' of ' + s.tot + ' TDMs.');
      else L.push('No reason logged in OTD ' + D + ' all ' + s.tot + ' TDMs are with ' + UNBRIDGED_TEXT + '.');
      if (m.dock && m.dock.hours.length) {
        const br = m.dock.hours.filter(h => h.breach);
        if (br.length) L.push('Dock door capacity breach ' + D + ' ' + br.map(h => h.label + ' ran ' + h.n + ' vs ' + m.dock.avail).join('; ') + '.');
        else { const top2 = m.dock.hours.reduce((a, b) => (b.n > a.n ? b : a)); L.push('No dock door capacity breach ' + D + ' every hour stayed under the ' + m.dock.avail + '-door cap (busiest ' + top2.label + ' at ' + top2.n + ').'); }
      }
      if (s.night * 2 >= s.tot) L.push('Most TDMs were on the night shift ' + D + ' ' + s.night + ' of ' + s.tot + ' had an SDT before ' + pad2(NIGHT_END_HOUR) + ':00.');
      else L.push('TDMs were spread across the day ' + D + ' ' + s.night + ' of ' + s.tot + ' had an SDT before ' + pad2(NIGHT_END_HOUR) + ':00.');
      return L.join('\n');
    }

    // ---------- email-safe HTML ----------
    function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function linkify(e) { return e.replace(/(https?:\/\/[^\s<,)]+)/g, u => { const t = u.replace(/[.;]+$/, ''); const rest = u.slice(t.length); const name = t.split('/').filter(Boolean).pop(); return '<a href="' + t + '" style="color:' + C.link + ';"><font color="' + C.link + '">' + name + '</font></a>' + rest; }); }
    function rich(text) {
      let h = linkify(esc(text));
      h = h.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      return h;
    }
    function td(content, o) {
      o = o || {};
      const tag = o.th ? 'th' : 'td';
      const bg = o.bg || (o.th ? C.head : '');
      const fg = o.color || (o.th ? C.headText : INK);
      let st = 'border:1px solid ' + C.grid + ';padding:6px 8px;vertical-align:top;text-align:left;' + FONT + 'font-size:12px;color:' + fg + ';';
      if (bg) st += 'background:' + bg + ';';
      if (o.bold || o.th) st += 'font-weight:700;';
      if (o.italic) st += 'font-style:italic;';
      if (o.nowrap) st += 'white-space:nowrap;';
      let inner = content;
      if (o.italic) inner = '<i>' + inner + '</i>';
      if (o.bold || o.th) inner = '<b>' + inner + '</b>';
      inner = '<font color="' + fg + '">' + inner + '</font>';
      return '<' + tag + (bg ? ' bgcolor="' + bg + '"' : '') + (o.width ? ' width="' + o.width + '"' : '') + ' style="' + st + '">' + inner + '</' + tag + '>';
    }
    const TBL = '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;">';
    function spacer(px) { return '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="height:' + px + 'px;line-height:' + px + 'px;font-size:1px;">&nbsp;</td></tr></table>'; }
    function section(title) {
      return spacer(14) + '<table width="100%" cellpadding="0" cellspacing="0" bgcolor="' + C.section + '" style="border-collapse:collapse;background:' + C.section + ';"><tr><td bgcolor="' + C.section + '" style="background:' + C.section + ';border-left:5px solid ' + C.sectionLine + ';padding:7px 10px;' + FONT + 'font-size:14px;font-weight:700;color:' + C.headText + ';"><font color="' + C.headText + '"><b>' + title + '</b></font></td></tr></table>' + spacer(6);
    }
    function para(html, size) { return '<p style="margin:8px 0;' + FONT + 'font-size:' + (size || 12) + 'px;color:' + INK + ';"><font color="' + INK + '">' + html + '</font></p>'; }
    function tile(n, label, bg, fg) {
      return '<td width="25%" bgcolor="' + bg + '" style="background:' + bg + ';border:3px solid #ffffff;text-align:center;padding:12px 6px;' + FONT + '">' +
        '<font color="' + fg + '"><span style="font-size:28px;font-weight:700;color:' + fg + ';line-height:1;"><b>' + n + '</b></span></font><br>' +
        '<font color="' + INK + '"><span style="font-size:11px;color:' + INK + ';">' + label + '</span></font></td>';
    }
    function statusCell(x) {
      const cl = x.closedLate == null ? td('&ndash;') : td((x.closedLate > 0 ? '+' : '') + x.closedLate + ' min', { bg: C.redBg, color: C.red, bold: true });
      if (x.status === 'after') return cl + td('+' + x.over + ' min (late)', { bg: C.redBg, color: C.red, bold: true });
      if (x.status === 'nodep') return cl + td('No departure recorded', { bg: C.soft, color: C.muted, bold: true });
      return cl + td(x.over + ' min (on time)', { bg: C.greenBg, color: C.green });
    }
    function bridgeCell(x) {
      if (x.reason === 'MISSING') return td(esc(UNBRIDGED_TEXT), { bg: C.redBg, color: C.red, italic: true });
      const tag = { inherited: ' <i>(same-hour)</i>', carry: ' <i>(carry-over)</i>' }[x.kind] || '';
      return td(rich(x.bridge) + tag);
    }

    function renderReport(m, eff, t) {
      t = t || {};
      const s = stats(m, eff);
      const actual = String(t.actual || '').trim().replace(/%$/, '');
      const target = String(t.target == null ? DEFAULT_TARGET : t.target).trim().replace(/%$/, '');
      const actualHtml = actual ? esc(actual) + '%' : '<span style="background:' + C.amberBg + ';color:' + INK + ';"><font color="' + INK + '">[X.XX]%</font></span>';
      let n = 0; const next = () => (++n) + '. ';
      let h = '<div style="max-width:960px;' + FONT + 'color:' + INK + ';font-size:13px;line-height:1.45;">';
      h += para(esc(t.greeting == null ? GREETING : t.greeting), 13);
      h += '<table width="100%" cellpadding="0" cellspacing="0" bgcolor="' + C.title + '" style="border-collapse:collapse;background:' + C.title + ';border-bottom:3px solid ' + C.titleLine + ';"><tr><td bgcolor="' + C.title + '" style="background:' + C.title + ';border-bottom:3px solid ' + C.titleLine + ';padding:10px 14px;' + FONT + 'font-size:15px;font-weight:700;color:' + C.headText + ';"><font color="' + C.headText + '"><b>TDM Deep Dive ' + m.label + ' ' + D + ' Site Target ' + esc(target) + '% actual ' + actualHtml + '</b></font></td></tr></table>';
      h += spacer(6);
      h += TBL + '<tr>' + tile(s.tot, 'Total TDM runs', C.blueBg, INK) + tile(s.after, 'Loaded after SDT', C.redBg, C.red) + tile(s.tot - s.after - s.nodep, 'Loaded on time', C.greenBg, C.green) + tile(s.missing, 'Missing bridges', C.amberBg, C.amber) + '</tr></table>';
      if (t.note) h += para('<b>Note:</b> ' + rich(t.note));
      if (t.highlight) h += '<table width="100%" cellpadding="0" cellspacing="0" bgcolor="' + C.hilite + '" style="border-collapse:collapse;background:' + C.hilite + ';margin:6px 0;"><tr><td bgcolor="' + C.hilite + '" style="background:' + C.hilite + ';padding:6px 8px;' + FONT + 'font-size:12px;color:' + INK + ';"><font color="' + INK + '">' + rich(t.highlight) + '</font></td></tr></table>';

      // 1. details
      h += section(next() + 'TDM details');
      h += TBL + '<tr>' + td('Node / lane', { th: true }) + td('VRID', { th: true }) + td('SDT', { th: true }) + td('Closed late by (vs planned finish)', { th: true }) + td('Departed vs SDT', { th: true }) + td('Bridge', { th: true }) + '</tr>';
      eff.forEach(x => { h += '<tr>' + td(esc(m.site) + '&rarr;' + esc(x.lane), { nowrap: true, bold: true }) + td(esc(x.vrid)) + td(esc(x.time)) + statusCell(x) + bridgeCell(x) + '</tr>'; });
      h += '</table>';
      h += para('<span style="font-size:11px;color:' + C.muted + ';"><font color="' + C.muted + '">' + esc(SOURCE_NOTE) + ', reporting date ' + m.label + ' (' + m.weekday + ')' + (m.week ? ', W' + esc(m.week) : '') + '.' + (m.dock ? ' ' + esc(PROFILE_SOURCE_NOTE) : '') + '<br><b>Closed late by</b> = actual finish loading minus planned finish loading (SDT &minus; 30 min). <b>Departed vs SDT</b> = actual departure minus SDT; positive means it left late.</font></span>', 11);

      // 2. when & reasons
      h += section(next() + 'When the TDMs happened &amp; reasons');
      let left = TBL + '<tr>' + td('SDT hour', { th: true }) + td('TDMs', { th: true }) + '</tr>';
      s.hours.forEach(x => { left += '<tr>' + td(x.label) + td(x.n) + '</tr>'; });
      left += '</table>';
      const keys = Object.keys(s.reasons).sort((a, b) => (a === 'MISSING' ? -1 : b === 'MISSING' ? 1 : s.reasons[b] - s.reasons[a]));
      let right = TBL + '<tr>' + td('Reason / bridge code', { th: true }) + td('Count', { th: true }) + '</tr>';
      keys.forEach(k => { right += '<tr>' + (k === 'MISSING' ? td(esc(reasonLabel(k, s)), { bg: C.redBg, color: C.red }) : td(esc(reasonLabel(k, s)))) + td(s.reasons[k]) + '</tr>'; });
      right += '<tr>' + td('Total TDMs', { bg: C.soft, bold: true }) + td(s.tot, { bg: C.soft, bold: true }) + '</tr></table>';
      if (m.dock && m.dock.hours.length) {
        right += spacer(10) + para('<b>Dock door actuals vs cap</b>');
        right += TBL + '<tr>' + td('Hour', { th: true }) + td('Departures', { th: true }) + td('Cap', { th: true }) + td('Status', { th: true }) + '</tr>';
        m.dock.hours.forEach(x => {
          let st;
          if (x.n > m.dock.avail) st = td('Over cap (+' + (x.n - m.dock.avail) + ')', { bg: C.redBg, color: C.red, bold: true });
          else if (x.n === m.dock.avail) st = td('At cap', { bg: C.amberBg, color: C.amber, bold: true });
          else st = td('Under cap', { bg: C.greenBg, color: C.green });
          right += '<tr>' + td(x.label) + td(x.n) + td(m.dock.avail) + st + '</tr>';
        });
        right += '</table>';
      }
      h += '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;"><tr><td width="40%" valign="top" style="vertical-align:top;padding-right:12px;">' + left + '</td><td width="60%" valign="top" style="vertical-align:top;">' + right + '</td></tr></table>';

      // 3. key trends
      const lines = String(t.trends || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
      if (lines.length) {
        h += section(next() + 'Key trends');
        h += '<ul style="margin:6px 0 0;padding-left:18px;' + FONT + 'font-size:12px;color:' + INK + ';">';
        lines.forEach(l => {
          let li = rich(l.replace(/^[-*\u2022]\s*/, ''));
          if (li.indexOf('<b>') < 0) { const k = li.indexOf(' ' + D + ' '); if (k > 0) li = '<b>' + li.slice(0, k) + '</b>' + li.slice(k); }
          h += '<li style="margin-bottom:6px;"><font color="' + INK + '">' + li + '</font></li>';
        });
        h += '</ul>';
      }

      // 4. Ops to bridge
      if (s.unbridged.length) {
        h += section(next() + esc(UNBRIDGED_TEXT));
        h += TBL + '<tr>' + td('Node / lane', { th: true }) + td('VRID', { th: true }) + td('SDT', { th: true }) + '</tr>';
        s.unbridged.forEach(x => {
          h += '<tr>' + td(esc(m.site) + '&rarr;' + esc(x.lane), { nowrap: true, bold: true }) + td(esc(x.vrid)) + td(esc(x.time)) + '</tr>';
        });
        h += '</table>';
      }

      // optional actions
      const acts = String(t.actions || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
      if (acts.length) {
        h += section(next() + 'Actions');
        h += TBL + '<tr>' + td('#', { th: true, width: '5%' }) + td('Action', { th: true }) + td('Owner', { th: true, width: '20%' }) + '</tr>';
        acts.forEach((a, i) => { const p = a.split('|'); h += '<tr>' + td(i + 1) + td(rich(p[0].trim())) + td(rich((p[1] || '').trim()), { nowrap: true }) + '</tr>'; });
        h += '</table>';
      }
      h += '</div>';
      return h;
    }

    return { parseCSV, parseProfile, buildModel, effective, stats, defaultNote, defaultHighlight, defaultTrends, renderReport, reasonLabel, ddmmyy };
  })();
  // ==CORE END==

  // =====================================================================
  //  BROWSER UI
  // =====================================================================
  // Outlook enforces Trusted Types: every innerHTML write goes through this helper.
  // [HUB] uses the shared setHTML() / Trusted Types policy created at the top of the script.

  const S = {
    rows: null, model: null, date: null,
    profileText: '', doorsDown: 0,
    target: GM_getValue('tdm_target', DEFAULT_TARGET), actual: '',
    edits: { bridge: {} }, chase: {}, note: '', highlight: '', trends: '', actions: '', touched: {}
  };
  let panel = null; let previewTimer = null;

  const css = `
#tdm-panel{position:absolute;top:0;right:0;bottom:0;left:0;background:#fff;font:13px Segoe UI,Arial,sans-serif;color:#1f2937;display:flex;flex-direction:column}
#tdm-panel *{box-sizing:border-box}
#tdm-panel .tdm-top{display:flex;align-items:center;gap:8px;padding:10px 14px;background:#cc9a1e;color:#1f2937;border-bottom:3px solid #7a5c00}
#tdm-panel .tdm-top b{font-size:15px;flex:1;color:#1f2937}
#tdm-panel button{font:13px Segoe UI,Arial,sans-serif;padding:6px 12px;border:1px solid #2563eb;background:#fff;color:#1f2937;border-radius:4px;cursor:pointer}
#tdm-panel button.tdm-primary{background:#2563eb;color:#fff}
#tdm-panel .tdm-body{flex:1;display:flex;min-height:0}
#tdm-panel .tdm-left{width:48%;overflow:auto;padding:12px 14px;border-right:1px solid #d1d5db}
#tdm-panel .tdm-right{width:52%;overflow:auto;padding:12px 14px;background:#f9fafb}
#tdm-panel h4{margin:14px 0 6px;padding:5px 8px;background:#cc9a1e;color:#1f2937;border-left:5px solid #7a5c00;font-size:13px}
#tdm-panel label{display:block;margin:6px 0 2px;font-weight:600;font-size:12px}
#tdm-panel input[type=text],#tdm-panel input[type=number],#tdm-panel textarea,#tdm-panel select{width:100%;font:12px Segoe UI,Arial,sans-serif;padding:5px;border:1px solid #9ca3af;border-radius:3px;color:#1f2937;background:#fff}
#tdm-panel textarea{resize:vertical}
#tdm-panel .tdm-row{display:flex;gap:8px}
#tdm-panel .tdm-row>div{flex:1}
#tdm-panel .tdm-msg{margin:8px 0;padding:6px 8px;border-radius:3px;font-size:12px}
#tdm-panel .tdm-msg.err{background:#fee2e2;color:#991b1b}
#tdm-panel .tdm-msg.warn{background:#fef3c7;color:#92400e}
#tdm-panel .tdm-msg.ok{background:#dcfce7;color:#166534}
#tdm-panel table.tdm-edit{border-collapse:collapse;width:100%;font-size:11px}
#tdm-panel table.tdm-edit td,#tdm-panel table.tdm-edit th{border:1px solid #d1d5db;padding:3px 4px;vertical-align:top;text-align:left}
#tdm-panel table.tdm-edit th{background:#e0b84a;color:#1f2937}
#tdm-panel table.tdm-edit textarea{min-height:44px;font-size:11px}
#tdm-panel .tdm-hint{font-size:11px;color:#4b5563;margin:2px 0}`;

  function addStyle() {
    if (document.getElementById('tdm-style')) return;
    const st = document.createElement('style'); st.id = 'tdm-style'; st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }

  const $ = id => panel.querySelector('#' + id);
  function msg(text, kind) { const el = $('tdm-msg'); if (!text) { setHTML(el, ''); return; } setHTML(el, '<div class="tdm-msg ' + (kind || 'ok') + '"></div>'); el.firstChild.textContent = text; }

  function openPanel(container) {
    addStyle();
    if (panel) { panel.style.display = 'flex'; return; }
    panel = document.createElement('div'); panel.id = 'tdm-panel';
    setHTML(panel, `
<div class="tdm-top"><b>\uD83D\uDCCA ${SITE} TDM Daily Deep Dive</b>
  <button type="button" id="tdm-copy" class="tdm-primary">\uD83D\uDCCB Copy for Outlook</button>
  <button type="button" id="tdm-dl">\u2B07 Download HTML</button></div>
<div class="tdm-body">
 <div class="tdm-left">
  <h4>1. Inputs</h4>
  <label>RTT raw export (.csv)</label>
  <input type="file" id="tdm-file" accept=".csv,text/csv">
  <div class="tdm-hint">Or paste the CSV text below.</div>
  <textarea id="tdm-csv" rows="3" placeholder="Paste the raw CSV here"></textarea>
  <div id="tdm-datewrap" style="display:none"><label>Reporting date</label><select id="tdm-date"></select></div>
  <label>OB Dock Door Profile - Actuals (optional, paste the table)</label>
  <textarea id="tdm-profile" rows="4" placeholder="Hour&#9;11/16&#9;11/17&#9;11/18&#9;Total&#10;0&#9;11&#9;10&#9;9&#9;30&#10;..."></textarea>
  <div class="tdm-hint">Used for the dock door table and carry-over bridges. The CSV's "Scheduled Trucks per SDT Hour" column is not used.</div>
  <div class="tdm-row">
   <div><label>Dock doors down</label><input type="number" id="tdm-down" min="0" value="0"></div>
   <div><label>Site target %</label><input type="text" id="tdm-target"></div>
   <div><label>Actual %</label><input type="text" id="tdm-actual" placeholder="e.g. 14.81"></div>
  </div>
  <div style="margin-top:8px"><button type="button" id="tdm-build" class="tdm-primary">Build report</button></div>
  <div id="tdm-msg"></div>
  <div id="tdm-edit"></div>
 </div>
 <div class="tdm-right"><div class="tdm-hint">Live preview - this is exactly what gets copied.</div><div id="tdm-preview"></div></div>
</div>`);
    container.appendChild(panel);
    $('tdm-target').value = S.target;
    $('tdm-file').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      const rd = new FileReader(); rd.onload = () => { $('tdm-csv').value = rd.result; S.date = null; build(); }; rd.readAsText(f);
    });
    $('tdm-build').addEventListener('click', () => { build(); });
    $('tdm-date').addEventListener('change', e => { S.date = e.target.value; build(); });
    $('tdm-profile').addEventListener('change', () => { if (S.rows) build(true); });
    $('tdm-down').addEventListener('change', () => { if (S.rows) build(true); });
    $('tdm-target').addEventListener('input', e => { S.target = e.target.value.trim().replace(/%$/, ''); GM_setValue('tdm_target', S.target); schedulePreview(); });
    $('tdm-actual').addEventListener('input', e => { S.actual = e.target.value; schedulePreview(); });
    $('tdm-copy').addEventListener('click', copyReport);
    $('tdm-dl').addEventListener('click', downloadReport);
    setHTML($('tdm-preview'), '<p style="color:#4b5563">Upload or paste the raw export, then click <b>Build report</b>.</p>');
  }

  function build(keepEdits) {
    try {
      const text = $('tdm-csv').value;
      if (!text.trim()) { msg('Upload or paste the raw CSV first.', 'err'); return; }
      S.rows = TDM.parseCSV(text);
      const firstDate = (S.rows.find(r => r[COL.repDate]) || {})[COL.repDate] || '';
      const year = firstDate.slice(0, 4) || String(new Date().getFullYear());
      const prof = TDM.parseProfile($('tdm-profile').value, year);
      S.doorsDown = +$('tdm-down').value || 0;
      const m = TDM.buildModel(S.rows, { date: S.date, profile: prof, doorsDown: S.doorsDown });
      S.model = m; S.date = m.repDate;
      const dw = $('tdm-datewrap'); const sel = $('tdm-date');
      if (m.dateList.length > 1) {
        dw.style.display = 'block';
        setHTML(sel, m.dateList.map(d => '<option value="' + d + '"' + (d === m.repDate ? ' selected' : '') + '>' + TDM.ddmmyy(d) + ' (' + m.dateCount[d] + ' rows)</option>').join(''));
      } else { dw.style.display = 'none'; }
      if (!keepEdits) { S.edits = { bridge: {} }; S.chase = {}; S.touched = {}; }
      regenText();
      renderEditor();
      const warn = [];
      if (m.dateList.length > 1) warn.push('This file has ' + m.dateList.length + ' reporting dates (' + m.dateList.map(TDM.ddmmyy).join(', ') + '). Showing ' + m.label + '. Check you exported the right day.');
      if (!m.recs.length) warn.push('No rows with True Dock Miss = 1 for ' + m.label + '.');
      if ($('tdm-profile').value.trim() && !m.dock) warn.push('Could not read the dock door profile. Paste it with the Hour column and date headers (e.g. 11/18).');
      if (m.dock && !m.dock.hours.length) warn.push('The dock door profile has no column for ' + m.label + '.');
      m.profileWarnings.forEach(w => warn.push(w));
      const st = TDM.stats(m, TDM.effective(m, S.edits));
      msg((warn.length ? warn.join(' ') + ' ' : '') + 'Built ' + m.label + ': ' + st.tot + ' TDMs, ' + st.after + ' after SDT, ' + st.missing + ' missing bridges.', warn.length ? 'warn' : 'ok');
      schedulePreview(true);
    } catch (e) { console.error(e); msg(e.message || String(e), 'err'); }
  }

  function regenText() {
    const m = S.model; const st = TDM.stats(m, TDM.effective(m, S.edits));
    if (!S.touched.note) S.note = TDM.defaultNote(m, st);
    if (!S.touched.highlight) S.highlight = TDM.defaultHighlight(m, st);
    if (!S.touched.trends) S.trends = TDM.defaultTrends(m, st);
  }

  function renderEditor() {
    const m = S.model; const eff = TDM.effective(m, S.edits);
    const src = { direct: 'OTD', inherited: 'Same hour', carry: 'Carry-over', none: '-', edited: 'Edited' };
    let h = '<h4>2. Bridges (edit any text - clear it to send back to ' + UNBRIDGED_TEXT + ')</h4><table class="tdm-edit"><tr><th>VRID / lane</th><th>SDT</th><th>Status</th><th>Source</th><th style="width:60%">Bridge</th></tr>';
    eff.forEach((x, i) => {
      const stt = x.status === 'after' ? 'After SDT +' + x.over : x.status === 'nodep' ? 'No departure' : 'On time ' + x.over;
      h += '<tr><td><b>' + esc(x.vrid) + '</b><br>' + esc(x.lane) + '</td><td>' + esc(x.time) + '</td><td>' + esc(stt) + '</td><td data-src="' + i + '">' + src[x.kind] + '</td><td><textarea data-bridge="' + i + '"></textarea></td></tr>';
    });
    h += '</table>';
    h += '<h4>3. Commentary</h4><label>Note (use **text** for bold)</label><textarea id="tdm-note" rows="5"></textarea>' +
      '<label>Yellow highlight line</label><textarea id="tdm-hi" rows="2"></textarea>' +
      '<label>Key trends (one bullet per line; text before " \u2014 " is bold)</label><textarea id="tdm-trends" rows="6"></textarea>' +
      '<div style="margin-top:6px"><button type="button" id="tdm-regen">Reset commentary to auto text</button></div>' +
      '<h4>4. Actions / owners (optional)</h4><div class="tdm-hint">One per line as: action | owner. Leave empty to leave the section out (current format).</div><textarea id="tdm-actions" rows="3"></textarea>';
    setHTML($('tdm-edit'), h);
    panel.querySelectorAll('textarea[data-bridge]').forEach(ta => {
      const i = +ta.getAttribute('data-bridge'); ta.value = eff[i].bridge || '';
      ta.addEventListener('input', () => { S.edits.bridge[i] = ta.value; regenText(); syncText(); updateSources(); schedulePreview(); });
    });
    syncText();
    $('tdm-note').addEventListener('input', e => { S.note = e.target.value; S.touched.note = true; schedulePreview(); });
    $('tdm-hi').addEventListener('input', e => { S.highlight = e.target.value; S.touched.highlight = true; schedulePreview(); });
    $('tdm-trends').addEventListener('input', e => { S.trends = e.target.value; S.touched.trends = true; schedulePreview(); });
    $('tdm-actions').value = S.actions;
    $('tdm-actions').addEventListener('input', e => { S.actions = e.target.value; schedulePreview(); });
    $('tdm-regen').addEventListener('click', () => { S.touched = {}; regenText(); syncText(); schedulePreview(); });
  }
  function updateSources() {
    const eff = TDM.effective(S.model, S.edits); const src = { direct: 'OTD', inherited: 'Same hour', carry: 'Carry-over', none: '-', edited: 'Edited' };
    panel.querySelectorAll('td[data-src]').forEach(td => { const x = eff[+td.getAttribute('data-src')]; td.textContent = x.reason === 'MISSING' ? '-' : src[x.kind]; });
  }
  function syncText() { $('tdm-note').value = S.note; $('tdm-hi').value = S.highlight; $('tdm-trends').value = S.trends; }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function reportHTML() {
    if (!S.model) return '';
    return TDM.renderReport(S.model, TDM.effective(S.model, S.edits), {
      target: S.target, actual: S.actual, note: S.note, highlight: S.highlight, trends: S.trends, actions: S.actions
    });
  }
  function schedulePreview(now) {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => { if (S.model) setHTML($('tdm-preview'), reportHTML()); }, now ? 0 : 250);
  }

  async function copyReport() {
    if (!S.model) { msg('Build the report first.', 'err'); return; }
    const html = reportHTML();
    const plain = $('tdm-preview').innerText || '';
    try {
      if (typeof GM_setClipboard === 'function') {
        GM_setClipboard(html, { type: 'html', mimetype: 'text/html' });
        msg('Copied. Click into the Outlook message body and press Ctrl+V.', 'ok'); return;
      }
    } catch (e) { console.warn('[TDM] GM_setClipboard failed', e); }
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
        msg('Copied. Click into the Outlook message body and press Ctrl+V.', 'ok'); return;
      }
    } catch (e) { console.warn('[TDM] navigator.clipboard failed', e); }
    try {
      const onCopy = ev => { ev.clipboardData.setData('text/html', html); ev.clipboardData.setData('text/plain', plain); ev.preventDefault(); };
      document.addEventListener('copy', onCopy, { once: true });
      const ok = document.execCommand('copy');
      msg(ok ? 'Copied. Click into the Outlook message body and press Ctrl+V.' : 'Copy was blocked by the browser. Use Download HTML instead.', ok ? 'ok' : 'err');
    } catch (e) { msg('Copy failed: ' + e.message + '. Use Download HTML instead.', 'err'); }
  }

  function downloadReport() {
    if (!S.model) { msg('Build the report first.', 'err'); return; }
    const doc = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>TDM Deep Dive ' + SITE + ' ' + S.model.label + '</title></head><body style="margin:0;padding:16px;background:#ffffff;">' + reportHTML() + '</body></html>';
    const url = URL.createObjectURL(new Blob([doc], { type: 'text/html;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'TDM_Deep_Dive_' + SITE + '_' + S.model.label + '.html';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  return { core: TDM, mount: container => openPanel(container) };
})();

  /* =====================================================================
     MODULE: TDM Weekly Deep Dive  (from "SXW2 TDM Weekly Deep Dive Builder" v1.0.6)
     ===================================================================== */
const TDMW_MODULE = (function () {
  'use strict';

  // ==CORE START==
  // =====================================================================
  //  WEEKLY SETTINGS (edit once for everyone)
  // =====================================================================
  // [HUB] values now live in CONFIG.tdmWeekly at the top of the script
  const TREND_WEEKS = CONFIG.tdmWeekly.TREND_WEEKS;
  const FLAG_SHARE = CONFIG.tdmWeekly.FLAG_SHARE;
  const STORE_PREFIX = 'tdmw_';         // [HUB] was 'wk_' - namespaced per report inside the hub
  const WEEKLY_GREETING = CONFIG.tdmWeekly.WEEKLY_GREETING;

  // =====================================================================
  //  DAILY SCRIPT LOGIC (copied unchanged from SXW2 TDM Daily Deep Dive Builder v1.0.8)
  // =====================================================================
  // =====================================================================
  //  EDIT THESE ONCE FOR EVERYONE
  // =====================================================================
  // [HUB] values now live in CONFIG.tdmWeekly at the top of the script
  const SITE = CONFIG.tdmWeekly.SITE;
  const DEFAULT_TARGET = CONFIG.tdmWeekly.DEFAULT_TARGET;
  const DOCK_DOOR_CAP = CONFIG.tdmWeekly.DOCK_DOOR_CAP;
  const GREETING = CONFIG.tdmWeekly.GREETING;
  const UNBRIDGED_TEXT = CONFIG.tdmWeekly.UNBRIDGED_TEXT;
  const SOURCE_NOTE = CONFIG.tdmWeekly.SOURCE_NOTE;
  const PROFILE_SOURCE_NOTE = CONFIG.tdmWeekly.PROFILE_SOURCE_NOTE;
  const NO_COMMENT_TEXT = CONFIG.tdmWeekly.NO_COMMENT_TEXT;
  const NIGHT_END_HOUR = CONFIG.tdmWeekly.NIGHT_END_HOUR;
  const PROFILE_DATE_ORDER = CONFIG.tdmWeekly.PROFILE_DATE_ORDER;

  const REASON_LABELS = {
    MISSING: 'Ops to bridge (no reason logged)',
    CARRY: 'Dock Door Congestion \u2013 carry-over',
    DOCK_DOOR_CONGESTION: 'Dock Door Congestion',
    GUARD_SHACK_QUEUING: 'Gatehouse / Guard-shack Queuing',
    SCHEDULE_ERROR: 'Schedule Error (carrier tour clash / IB-OB same time)',
    LATE_ARRIVAL: 'Late Arrival',
    UPSTREAM_PROCESSING_DELAY: 'Upstream Processing / Sort Delay',
    CONTAINER_PREPARATION_DELAY: 'Container Preparation Delay',
    INCORRECT_PRIORITIZATION_FOR_LOAD: 'Incorrect Prioritisation for Load',
    INSUFFICIENT_RESOURCES: 'Insufficient Resources',
    TECHNICAL_PROBLEM_TRUCK_TRAILER_SWAP_BODY: 'Technical Problem \u2013 Truck / Trailer',
    SWAP_BODY_DELAY_YARD_DRIVER: 'Swap Body Delay',
    DRIVER_NOT_MEETING_PICKUP_SLA: 'Driver Not Meeting Pickup SLA',
    YARD_CONGESTION: 'Yard Congestion',
    OTHER_ISSUE: 'Other Issue',
    MANUAL: 'Other (bridge added by Ops)'
  };

  // Column names in the RTT raw export
  const COL = {
    week: 'Week',
    repDate: 'Reporting Date',
    vrid: 'VRID',
    route: 'Route',
    code: 'OTD Status',            // holds the reason code, e.g. DOCK_DOOR_CONGESTION
    comment: 'OTD Comment',        // holds the bridge text
    sdt: 'Scheduled Departure Time',
    adt: 'Actual Departure Time',
    asl: 'Actual Start Loading Time',
    psl: 'Planned Start Loading Time',
    afl: 'Actual Finish Loading Time',
    pfl: 'Planned Finish Loading Time',
    tdm: 'True Dock Miss'
  };

  // Heading style: 'mustard' = dark mustard with dark text, 'light' = light blue with dark text.
  // Dark text is kept on purpose - Outlook drops white text when pasting.
  const HEADING_STYLE = CONFIG.tdmWeekly.HEADING_STYLE;

  // Colours
  const INK = '#1f2937';
  const FONT = 'font-family:Segoe UI,Arial,Helvetica,sans-serif;';
  const C = {
    title: HEADING_STYLE === 'mustard' ? '#cc9a1e' : '#93c5fd', titleLine: HEADING_STYLE === 'mustard' ? '#7a5c00' : '#1d4ed8',
    section: HEADING_STYLE === 'mustard' ? '#cc9a1e' : '#bfdbfe', sectionLine: HEADING_STYLE === 'mustard' ? '#7a5c00' : '#1d4ed8',
    head: HEADING_STYLE === 'mustard' ? '#e0b84a' : '#bfdbfe', headText: INK, grid: '#d1d5db', soft: '#f3f4f6', hilite: '#fff6a8',
    redBg: '#fee2e2', red: '#b91c1c', greenBg: '#dcfce7', green: '#15803d',
    amberBg: '#fef3c7', amber: '#92400e', blueBg: '#dbeafe', link: '#1d4ed8', muted: '#4b5563'
  };

  // =====================================================================
  //  CORE LOGIC (no browser APIs - this part is tested)
  // =====================================================================
  const TDM = (function () {
    const D = '\u2014';

    function parseCSV(text) {
      text = String(text || '').replace(/^\uFEFF/, '');
      const out = []; let row = []; let f = ''; let q = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) {
          if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else { q = false; } } else { f += c; }
        } else if (c === '"') { q = true; }
        else if (c === ',') { row.push(f); f = ''; }
        else if (c === '\n' || c === '\r') {
          if (c === '\r' && text[i + 1] === '\n') i++;
          row.push(f); f = ''; out.push(row); row = [];
        } else { f += c; }
      }
      if (f !== '' || row.length) { row.push(f); out.push(row); }
      const rows = out.filter(r => r.some(x => String(x).trim() !== ''));
      if (!rows.length) return [];
      const h = rows[0].map(x => String(x).trim());
      return rows.slice(1).map(r => { const o = {}; h.forEach((k, j) => { o[k] = String(r[j] == null ? '' : r[j]).trim(); }); return o; });
    }

    function pad2(n) { return String(n).padStart(2, '0'); }
    function ts(s) {
      const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(s || '').trim());
      return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : null;
    }
    function diffMin(a, b) { const x = ts(a), y = ts(b); return (x == null || y == null) ? null : Math.floor((x - y) / 60000); }
    function addDays(d, n) { const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + n * 86400000); return t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate()); }
    function ddmmyy(d) { return d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(2, 4); }
    function weekday(d) { return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay()]; }
    function laneOf(route) { return String(route || '').replace(new RegExp('^' + SITE + '\\s*->\\s*', 'i'), ''); }

    function cleanComment(c) {
      return String(c || '')
        .replace(/Dock Door capacity breach\s*-\s*Dock Door Capacity Breach/gi, 'Dock Door Capacity Breach')
        .replace(/Dock Door Capacity Breach\s*-\s*Dock Door Capacity Breach/gi, 'Dock Door Capacity Breach')
        .replace(/\.{2,}/g, '.')
        .replace(/\s{2,}/g, ' ')
        .trim();
    }
    function windowStartHour(c) { const m = /(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/.exec(c || ''); return m ? pad2(+m[1]) : null; }
    // A bridge can be shared with other TDMs only if it describes a capacity breach for a time window,
    // not something specific to one driver or trailer.
    function isInheritable(code, comment) {
      if (!comment) return false;
      if (code === 'DOCK_DOOR_CONGESTION') return true;
      if (code === 'GUARD_SHACK_QUEUING') return /capacity breach/i.test(comment) && !/no capacity breach/i.test(comment) && windowStartHour(comment) != null;
      return false;
    }

    // Dock door profile: paste the table (tab separated) with a header like "Hour  11/16  11/17  11/18  Total",
    // or a simple two-column "hour  departures" list for the report day.
    function parseProfile(text, year) {
      const res = { byDate: {}, single: null, warnings: [] };
      const lines = String(text || '').split(/\r?\n/).filter(l => l.trim() !== '');
      if (!lines.length) return res;
      let dateCols = null; let headerLen = 0;
      lines.forEach(line => {
        const toks = line.indexOf('\t') >= 0 ? line.split('\t').map(t => t.trim()) : line.trim().split(/\s+/);
        const dates = [];
        toks.forEach((t, j) => { const m = /^(\d{1,2})\/(\d{1,2})$/.exec(t); if (m) dates.push({ j, a: +m[1], b: +m[2] }); });
        if (dates.length) {
          dateCols = dates.map(x => { const mo = PROFILE_DATE_ORDER === 'MD' ? x.a : x.b; const da = PROFILE_DATE_ORDER === 'MD' ? x.b : x.a; return { j: x.j, date: year + '-' + pad2(mo) + '-' + pad2(da) }; });
          headerLen = toks.length; return;
        }
        if (!/^\d{1,2}$/.test(toks[0]) || +toks[0] > 23) return;
        const h = +toks[0];
        if (dateCols) {
          if (line.indexOf('\t') < 0 && toks.length < headerLen) res.warnings.push('Row for hour ' + h + ' has blank cells. Copy the table straight from the profile (tab separated) so blank cells line up.');
          dateCols.forEach(dc => { const v = toks[dc.j]; if (v !== undefined && v !== '' && !isNaN(+v)) { (res.byDate[dc.date] = res.byDate[dc.date] || {})[h] = +v; } });
        } else {
          const v = toks[1]; if (v !== undefined && v !== '' && !isNaN(+v)) { (res.single = res.single || {})[h] = +v; }
        }
      });
      return res;
    }

    function buildModel(rows, opts) {
      opts = opts || {};
      if (!rows.length) throw new Error('No rows found in the CSV.');
      const missingCols = Object.values(COL).filter(c => !(c in rows[0]));
      if (missingCols.length) throw new Error('The CSV is missing these columns: ' + missingCols.join(', '));
      const dateCount = {};
      rows.forEach(r => { const d = (r[COL.repDate] || '').slice(0, 10); if (d) dateCount[d] = (dateCount[d] || 0) + 1; });
      const dateList = Object.keys(dateCount).sort();
      const repDate = (opts.date && dateCount[opts.date]) ? opts.date : dateList[dateList.length - 1];
      const dayRows = rows.filter(r => (r[COL.repDate] || '').slice(0, 10) === repDate);
      const byStr = (a, b) => (a[COL.sdt] < b[COL.sdt] ? -1 : a[COL.sdt] > b[COL.sdt] ? 1 : 0);
      const tdmRows = dayRows.filter(r => String(r[COL.tdm]).trim() === '1').sort(byStr);

      const toRec = r => {
        const sdt = r[COL.sdt] || ''; const over = diffMin(r[COL.adt], sdt);
        return {
          vrid: r[COL.vrid], lane: laneOf(r[COL.route]), sdt, time: sdt.slice(11, 16), hourKey: sdt.slice(0, 13),
          hourLabel: sdt.slice(11, 13) + ':00', over, status: over == null ? 'nodep' : (over > 0 ? 'after' : 'ontime'),
          code: (r[COL.code] || '').trim(), comment: cleanComment(r[COL.comment]), startDelay: diffMin(r[COL.asl], r[COL.psl]), closedLate: diffMin(r[COL.afl], r[COL.pfl])
        };
      };
      const recs = tdmRows.map(toRec);

      // Same-hour bridges: an OTD capacity-breach bridge applies to every TDM in the same SDT hour,
      // or in the hour its breach window starts. Dock door bridges win over gatehouse ones.
      const cand = {};
      const offer = (key, pri, x) => { const c = cand[key]; if (!c || pri < c.pri || (pri === c.pri && x.sdt < c.rec.sdt)) cand[key] = { pri, rec: x }; };
      dayRows.slice().sort(byStr).map(toRec).forEach(x => {
        if (!isInheritable(x.code, x.comment)) return;
        const base = x.code === 'DOCK_DOOR_CONGESTION' ? 0 : 2;
        const ws = windowStartHour(x.comment);
        if (ws != null) offer(x.sdt.slice(0, 10) + ' ' + ws, base + 1, x);
        offer(x.hourKey, base + 2, x);
      });

      // Carry-over: backlog from dock door actuals vs available doors, hour by hour.
      let dock = null;
      const prof = opts.profile;
      if (prof && (Object.keys(prof.byDate || {}).length || prof.single)) {
        const down = Math.max(0, +opts.doorsDown || 0);
        const avail = DOCK_DOOR_CAP - down;
        const byDate = Object.assign({}, prof.byDate || {});
        if (prof.single && !Object.keys(byDate).length) byDate[repDate] = prof.single;
        const ds = Object.keys(byDate).sort();
        const info = {}; let carry = 0; let origin = null;
        for (let d = ds[0]; d <= ds[ds.length - 1]; d = addDays(d, 1)) {
          for (let h = 0; h < 24; h++) {
            const key = d + ' ' + pad2(h); const v = (byDate[d] || {})[h]; const n = v == null ? 0 : v;
            const carryIn = carry; const demand = n + carryIn;
            info[key] = { date: d, hour: h, n, has: v != null, carryIn, demand, breach: n > avail, origin: carryIn > 0 ? origin : null };
            if (n > avail) origin = { label: pad2(h) + ':00', demand, n };
            carry = Math.max(0, demand - avail);
          }
        }
        const hours = Object.keys(info).filter(k => info[k].date === repDate && info[k].has).sort().map(k => Object.assign({ key: k, label: k.slice(11, 13) + ':00' }, info[k]));
        dock = { cap: DOCK_DOOR_CAP, down, avail, info, hours };
      }

      recs.forEach(x => {
        const c = cand[x.hourKey];
        if (x.comment) { x.kind = 'direct'; x.bridge = x.code ? (x.code + ' ' + D + ' ' + x.comment) : x.comment; return; }
        if (x.code && !(c && c.rec.code === x.code)) { x.kind = 'direct'; x.bridge = x.code + ' ' + D + ' ' + NO_COMMENT_TEXT; return; }
        if (c) { x.kind = 'inherited'; x.bridge = c.rec.code + ' ' + D + ' ' + c.rec.comment; x.from = c.rec.vrid; return; }
        const di = dock && dock.info[x.hourKey];
        if (di && di.carryIn > 0 && di.origin) {
          x.kind = 'carry';
          const downTxt = dock.down ? ' (' + dock.cap + '-door cap with ' + dock.down + ' door' + (dock.down > 1 ? 's' : '') + ' down)' : '';
          x.bridge = 'DOCK_DOOR_CONGESTION (carry-over) ' + D + ' Knock-on from the prior-hour dock door capacity breach. ' +
            x.hourLabel + ' had ' + di.n + ' departures vs ' + dock.avail + ' dock doors' + downTxt +
            ', but the dock was still clearing the ' + di.carryIn + '-trailer backlog carried over from the ' + di.origin.label +
            ' breach (' + di.origin.demand + ' vs ' + dock.avail + '). Late dock start' + (x.status === 'after' ? '' : ', recovered to depart on time') + '. TOMVAL.';
          return;
        }
        x.kind = 'none'; x.bridge = '';
      });

      return { site: SITE, repDate, dateList, dateCount, week: (dayRows[0] && dayRows[0][COL.week]) || '', weekday: weekday(repDate), label: ddmmyy(repDate), recs, dock, profileWarnings: (prof && prof.warnings) || [] };
    }

    function reasonOf(x) {
      const t = (x.bridge || '').trim();
      if (!t) return 'MISSING';
      if (/\(carry-over\)/i.test(t)) return 'CARRY';
      const m = /^([A-Z][A-Z_]{3,})\b/.exec(t);
      return m ? m[1] : 'MANUAL';
    }
    // Apply supervisor edits to bridge text
    function effective(m, edits) {
      const be = (edits && edits.bridge) || {};
      return m.recs.map((x, i) => {
        const y = Object.assign({}, x);
        if (be[i] != null) { const t = String(be[i]).trim(); if (t !== x.bridge) { y.bridge = t; y.kind = t ? 'edited' : 'none'; } }
        y.reason = reasonOf(y);
        return y;
      });
    }
    function stats(m, eff) {
      const s = { tot: eff.length, after: 0, ontime: 0, nodep: 0, missing: 0, direct: 0, inherited: 0, carry: 0, edited: 0, reasons: {}, hours: [] };
      const hourMap = {};
      eff.forEach(x => {
        s[x.status === 'after' ? 'after' : x.status === 'nodep' ? 'nodep' : 'ontime']++;
        if (x.reason === 'MISSING') s.missing++; else s[x.kind] = (s[x.kind] || 0) + 1;
        s.reasons[x.reason] = (s.reasons[x.reason] || 0) + 1;
        if (!(x.hourKey in hourMap)) { hourMap[x.hourKey] = { label: x.hourLabel, n: 0 }; s.hours.push(hourMap[x.hourKey]); }
        hourMap[x.hourKey].n++;
      });
      s.bridged = s.tot - s.missing;
      s.unbridged = eff.filter(x => x.reason === 'MISSING');
      s.unbridgedLate = s.unbridged.filter(x => x.status === 'after');
      s.night = eff.filter(x => +x.sdt.slice(11, 13) < NIGHT_END_HOUR).length;
      s.inheritedDD = eff.some(x => x.kind === 'inherited' && x.reason === 'DOCK_DOOR_CONGESTION');
      return s;
    }
    function reasonLabel(k, s) {
      if (k === 'DOCK_DOOR_CONGESTION' && s.inheritedDD) return REASON_LABELS[k] + ' (incl. same-hour)';
      return REASON_LABELS[k] || k.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    }
    function dockSentence(m) {
      if (!m.dock || !m.dock.hours.length) return '';
      const dk = m.dock; const capTxt = dk.down ? dk.avail + ' available doors (' + dk.cap + '-door cap with ' + dk.down + ' door' + (dk.down > 1 ? 's' : '') + ' down)' : dk.cap + '-door cap';
      const br = dk.hours.filter(h => h.breach);
      if (!br.length) { const top = dk.hours.reduce((a, b) => (b.n > a.n ? b : a)); return ' No dock door capacity breach was recorded: per the OB Dock Door Profile actuals, the busiest hour was ' + top.label + ' with ' + top.n + ' departures against the ' + capTxt + '.'; }
      return ' Per the OB Dock Door Profile actuals, ' + br.map(h => h.label + ' (' + h.n + ' vs ' + dk.avail + ')').join(', ') + ' ran over the ' + capTxt + '.';
    }
    function defaultNote(m, s) {
      let t = s.tot + ' True Dock Misses (TDM) in scope. ' + s.direct + ' ' + (s.direct === 1 ? 'has' : 'have') + ' a bridge logged in OTD';
      if (s.inherited) t += ', ' + s.inherited + ' took the bridge from an OTD capacity breach in the same hour';
      if (s.carry) t += (s.inherited ? ', and ' : ' and ') + s.carry + ' ' + (s.carry === 1 ? 'is' : 'are') + ' bridged as carry-over from the hour before';
      t += '.';
      if (s.after && !s.unbridgedLate.length) t += ' All ' + s.after + ' TDMs that left after SDT are covered.';
      t += dockSentence(m);
      t += ' That gives **' + s.bridged + ' bridged and ' + s.missing + ' with ' + UNBRIDGED_TEXT + '**.';
      if (s.nodep) t += ' ' + s.nodep + ' run' + (s.nodep > 1 ? 's have' : ' has') + ' no departure time recorded.';
      return t;
    }
    function defaultHighlight(m, s) {
      if (!s.missing) return 'All ' + s.tot + ' TDMs have a bridge.';
      if (s.unbridgedLate.length) return s.unbridgedLate.length + ' TDM' + (s.unbridgedLate.length > 1 ? 's' : '') + ' left after SDT with no reason logged (' + s.unbridgedLate.map(x => x.vrid).join(', ') + '). ' + (s.unbridgedLate.length > 1 ? 'These are' : 'This is') + ' the priority to bridge.';
      return (s.tot - s.after - s.nodep) + ' of ' + s.tot + ' TDMs still departed on time. ' + s.missing + ' TDM' + (s.missing > 1 ? 's are' : ' is') + ' with ' + UNBRIDGED_TEXT + '.';
    }
    function defaultTrends(m, s) {
      const L = [];
      const top = Object.keys(s.reasons).filter(k => k !== 'MISSING').sort((a, b) => s.reasons[b] - s.reasons[a])[0];
      if (top) L.push(reasonLabel(top, s) + ' was the main logged reason ' + D + ' ' + s.reasons[top] + ' of ' + s.tot + ' TDMs.');
      else L.push('No reason logged in OTD ' + D + ' all ' + s.tot + ' TDMs are with ' + UNBRIDGED_TEXT + '.');
      if (m.dock && m.dock.hours.length) {
        const br = m.dock.hours.filter(h => h.breach);
        if (br.length) L.push('Dock door capacity breach ' + D + ' ' + br.map(h => h.label + ' ran ' + h.n + ' vs ' + m.dock.avail).join('; ') + '.');
        else { const top2 = m.dock.hours.reduce((a, b) => (b.n > a.n ? b : a)); L.push('No dock door capacity breach ' + D + ' every hour stayed under the ' + m.dock.avail + '-door cap (busiest ' + top2.label + ' at ' + top2.n + ').'); }
      }
      if (s.night * 2 >= s.tot) L.push('Most TDMs were on the night shift ' + D + ' ' + s.night + ' of ' + s.tot + ' had an SDT before ' + pad2(NIGHT_END_HOUR) + ':00.');
      else L.push('TDMs were spread across the day ' + D + ' ' + s.night + ' of ' + s.tot + ' had an SDT before ' + pad2(NIGHT_END_HOUR) + ':00.');
      return L.join('\n');
    }

    // ---------- email-safe HTML ----------
    function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function linkify(e) { return e.replace(/(https?:\/\/[^\s<,)]+)/g, u => { const t = u.replace(/[.;]+$/, ''); const rest = u.slice(t.length); const name = t.split('/').filter(Boolean).pop(); return '<a href="' + t + '" style="color:' + C.link + ';"><font color="' + C.link + '">' + name + '</font></a>' + rest; }); }
    function rich(text) {
      let h = linkify(esc(text));
      h = h.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      return h;
    }
    function td(content, o) {
      o = o || {};
      const tag = o.th ? 'th' : 'td';
      const bg = o.bg || (o.th ? C.head : '');
      const fg = o.color || (o.th ? C.headText : INK);
      let st = 'border:1px solid ' + C.grid + ';padding:6px 8px;vertical-align:top;text-align:left;' + FONT + 'font-size:12px;color:' + fg + ';';
      if (bg) st += 'background:' + bg + ';';
      if (o.bold || o.th) st += 'font-weight:700;';
      if (o.italic) st += 'font-style:italic;';
      if (o.nowrap) st += 'white-space:nowrap;';
      let inner = content;
      if (o.italic) inner = '<i>' + inner + '</i>';
      if (o.bold || o.th) inner = '<b>' + inner + '</b>';
      inner = '<font color="' + fg + '">' + inner + '</font>';
      return '<' + tag + (bg ? ' bgcolor="' + bg + '"' : '') + (o.width ? ' width="' + o.width + '"' : '') + ' style="' + st + '">' + inner + '</' + tag + '>';
    }
    const TBL = '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;">';
    function spacer(px) { return '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="height:' + px + 'px;line-height:' + px + 'px;font-size:1px;">&nbsp;</td></tr></table>'; }
    function section(title) {
      return spacer(14) + '<table width="100%" cellpadding="0" cellspacing="0" bgcolor="' + C.section + '" style="border-collapse:collapse;background:' + C.section + ';"><tr><td bgcolor="' + C.section + '" style="background:' + C.section + ';border-left:5px solid ' + C.sectionLine + ';padding:7px 10px;' + FONT + 'font-size:14px;font-weight:700;color:' + C.headText + ';"><font color="' + C.headText + '"><b>' + title + '</b></font></td></tr></table>' + spacer(6);
    }
    function para(html, size) { return '<p style="margin:8px 0;' + FONT + 'font-size:' + (size || 12) + 'px;color:' + INK + ';"><font color="' + INK + '">' + html + '</font></p>'; }
    function tile(n, label, bg, fg) {
      return '<td width="25%" bgcolor="' + bg + '" style="background:' + bg + ';border:3px solid #ffffff;text-align:center;padding:12px 6px;' + FONT + '">' +
        '<font color="' + fg + '"><span style="font-size:28px;font-weight:700;color:' + fg + ';line-height:1;"><b>' + n + '</b></span></font><br>' +
        '<font color="' + INK + '"><span style="font-size:11px;color:' + INK + ';">' + label + '</span></font></td>';
    }
    function statusCell(x) {
      const cl = x.closedLate == null ? td('&ndash;') : td((x.closedLate > 0 ? '+' : '') + x.closedLate + ' min', { bg: C.redBg, color: C.red, bold: true });
      if (x.status === 'after') return cl + td('+' + x.over + ' min (late)', { bg: C.redBg, color: C.red, bold: true });
      if (x.status === 'nodep') return cl + td('No departure recorded', { bg: C.soft, color: C.muted, bold: true });
      return cl + td(x.over + ' min (on time)', { bg: C.greenBg, color: C.green });
    }
    function bridgeCell(x) {
      if (x.reason === 'MISSING') return td(esc(UNBRIDGED_TEXT), { bg: C.redBg, color: C.red, italic: true });
      const tag = { inherited: ' <i>(same-hour)</i>', carry: ' <i>(carry-over)</i>' }[x.kind] || '';
      return td(rich(x.bridge) + tag);
    }

    function renderReport(m, eff, t) {
      t = t || {};
      const s = stats(m, eff);
      const actual = String(t.actual || '').trim().replace(/%$/, '');
      const target = String(t.target == null ? DEFAULT_TARGET : t.target).trim().replace(/%$/, '');
      const actualHtml = actual ? esc(actual) + '%' : '<span style="background:' + C.amberBg + ';color:' + INK + ';"><font color="' + INK + '">[X.XX]%</font></span>';
      let n = 0; const next = () => (++n) + '. ';
      let h = '<div style="max-width:960px;' + FONT + 'color:' + INK + ';font-size:13px;line-height:1.45;">';
      h += para(esc(t.greeting == null ? GREETING : t.greeting), 13);
      h += '<table width="100%" cellpadding="0" cellspacing="0" bgcolor="' + C.title + '" style="border-collapse:collapse;background:' + C.title + ';border-bottom:3px solid ' + C.titleLine + ';"><tr><td bgcolor="' + C.title + '" style="background:' + C.title + ';border-bottom:3px solid ' + C.titleLine + ';padding:10px 14px;' + FONT + 'font-size:15px;font-weight:700;color:' + C.headText + ';"><font color="' + C.headText + '"><b>TDM Deep Dive ' + m.label + ' ' + D + ' Site Target ' + esc(target) + '% actual ' + actualHtml + '</b></font></td></tr></table>';
      h += spacer(6);
      h += TBL + '<tr>' + tile(s.tot, 'Total TDM runs', C.blueBg, INK) + tile(s.after, 'Loaded after SDT', C.redBg, C.red) + tile(s.tot - s.after - s.nodep, 'Loaded on time', C.greenBg, C.green) + tile(s.missing, 'Missing bridges', C.amberBg, C.amber) + '</tr></table>';
      if (t.note) h += para('<b>Note:</b> ' + rich(t.note));
      if (t.highlight) h += '<table width="100%" cellpadding="0" cellspacing="0" bgcolor="' + C.hilite + '" style="border-collapse:collapse;background:' + C.hilite + ';margin:6px 0;"><tr><td bgcolor="' + C.hilite + '" style="background:' + C.hilite + ';padding:6px 8px;' + FONT + 'font-size:12px;color:' + INK + ';"><font color="' + INK + '">' + rich(t.highlight) + '</font></td></tr></table>';

      // 1. details
      h += section(next() + 'TDM details');
      h += TBL + '<tr>' + td('Node / lane', { th: true }) + td('VRID', { th: true }) + td('SDT', { th: true }) + td('Closed late by (vs planned finish)', { th: true }) + td('Departed vs SDT', { th: true }) + td('Bridge', { th: true }) + '</tr>';
      eff.forEach(x => { h += '<tr>' + td(esc(m.site) + '&rarr;' + esc(x.lane), { nowrap: true, bold: true }) + td(esc(x.vrid)) + td(esc(x.time)) + statusCell(x) + bridgeCell(x) + '</tr>'; });
      h += '</table>';
      h += para('<span style="font-size:11px;color:' + C.muted + ';"><font color="' + C.muted + '">' + esc(SOURCE_NOTE) + ', reporting date ' + m.label + ' (' + m.weekday + ')' + (m.week ? ', W' + esc(m.week) : '') + '.' + (m.dock ? ' ' + esc(PROFILE_SOURCE_NOTE) : '') + '<br><b>Closed late by</b> = actual finish loading minus planned finish loading (SDT &minus; 30 min). <b>Departed vs SDT</b> = actual departure minus SDT; positive means it left late.</font></span>', 11);

      // 2. when & reasons
      h += section(next() + 'When the TDMs happened &amp; reasons');
      let left = TBL + '<tr>' + td('SDT hour', { th: true }) + td('TDMs', { th: true }) + '</tr>';
      s.hours.forEach(x => { left += '<tr>' + td(x.label) + td(x.n) + '</tr>'; });
      left += '</table>';
      const keys = Object.keys(s.reasons).sort((a, b) => (a === 'MISSING' ? -1 : b === 'MISSING' ? 1 : s.reasons[b] - s.reasons[a]));
      let right = TBL + '<tr>' + td('Reason / bridge code', { th: true }) + td('Count', { th: true }) + '</tr>';
      keys.forEach(k => { right += '<tr>' + (k === 'MISSING' ? td(esc(reasonLabel(k, s)), { bg: C.redBg, color: C.red }) : td(esc(reasonLabel(k, s)))) + td(s.reasons[k]) + '</tr>'; });
      right += '<tr>' + td('Total TDMs', { bg: C.soft, bold: true }) + td(s.tot, { bg: C.soft, bold: true }) + '</tr></table>';
      if (m.dock && m.dock.hours.length) {
        right += spacer(10) + para('<b>Dock door actuals vs cap</b>');
        right += TBL + '<tr>' + td('Hour', { th: true }) + td('Departures', { th: true }) + td('Cap', { th: true }) + td('Status', { th: true }) + '</tr>';
        m.dock.hours.forEach(x => {
          let st;
          if (x.n > m.dock.avail) st = td('Over cap (+' + (x.n - m.dock.avail) + ')', { bg: C.redBg, color: C.red, bold: true });
          else if (x.n === m.dock.avail) st = td('At cap', { bg: C.amberBg, color: C.amber, bold: true });
          else st = td('Under cap', { bg: C.greenBg, color: C.green });
          right += '<tr>' + td(x.label) + td(x.n) + td(m.dock.avail) + st + '</tr>';
        });
        right += '</table>';
      }
      h += '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;"><tr><td width="40%" valign="top" style="vertical-align:top;padding-right:12px;">' + left + '</td><td width="60%" valign="top" style="vertical-align:top;">' + right + '</td></tr></table>';

      // 3. key trends
      const lines = String(t.trends || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
      if (lines.length) {
        h += section(next() + 'Key trends');
        h += '<ul style="margin:6px 0 0;padding-left:18px;' + FONT + 'font-size:12px;color:' + INK + ';">';
        lines.forEach(l => {
          let li = rich(l.replace(/^[-*\u2022]\s*/, ''));
          if (li.indexOf('<b>') < 0) { const k = li.indexOf(' ' + D + ' '); if (k > 0) li = '<b>' + li.slice(0, k) + '</b>' + li.slice(k); }
          h += '<li style="margin-bottom:6px;"><font color="' + INK + '">' + li + '</font></li>';
        });
        h += '</ul>';
      }

      // 4. Ops to bridge
      if (s.unbridged.length) {
        h += section(next() + esc(UNBRIDGED_TEXT));
        h += TBL + '<tr>' + td('Node / lane', { th: true }) + td('VRID', { th: true }) + td('SDT', { th: true }) + '</tr>';
        s.unbridged.forEach(x => {
          h += '<tr>' + td(esc(m.site) + '&rarr;' + esc(x.lane), { nowrap: true, bold: true }) + td(esc(x.vrid)) + td(esc(x.time)) + '</tr>';
        });
        h += '</table>';
      }

      // optional actions
      const acts = String(t.actions || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
      if (acts.length) {
        h += section(next() + 'Actions');
        h += TBL + '<tr>' + td('#', { th: true, width: '5%' }) + td('Action', { th: true }) + td('Owner', { th: true, width: '20%' }) + '</tr>';
        acts.forEach((a, i) => { const p = a.split('|'); h += '<tr>' + td(i + 1) + td(rich(p[0].trim())) + td(rich((p[1] || '').trim()), { nowrap: true }) + '</tr>'; });
        h += '</table>';
      }
      h += '</div>';
      return h;
    }

    return { parseCSV, parseProfile, buildModel, effective, stats, defaultNote, defaultHighlight, defaultTrends, renderReport, reasonLabel, ddmmyy };
  })();

  // =====================================================================
  //  WEEKLY LOGIC - runs the unchanged daily logic once per Reporting Date
  // =====================================================================
  const WK = (function () {
    const D = '\u2014';
    const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    function pad2(n) { return String(n).padStart(2, '0'); }
    function addDays(d, n) { const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + n * 86400000); return t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate()); }
    function dow(d) { return new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay(); }
    function sundayOf(d) { return addDays(d, -dow(d)); }
    function ddMMM(d) { return d.slice(8, 10) + '-' + MON[+d.slice(5, 7) - 1]; }
    function dayLabel(d) { return DAYS[dow(d)] + ' ' + d.slice(8, 10) + '.' + d.slice(5, 7); }
    function nextLabel(l) { const m = /^(.*?)(\d+)\s*$/.exec(String(l || '')); return m ? m[1] + (+m[2] + 1) : String(l || ''); }
    function num(v) { const t = String(v == null ? '' : v).trim().replace(/%$/, ''); return t === '' || isNaN(+t) ? null : +t; }
    function fmt(v) { return v == null ? '&ndash;' : (Math.round(v * 100) / 100).toFixed(2) + '%'; }

    function build(rows, opts) {
      opts = opts || {};
      if (!rows.length) throw new Error('No rows found in the CSV.');
      const counts = {}; const tdmCounts = {};
      rows.forEach(r => { const d = (r[COL.repDate] || '').slice(0, 10); if (!d) return; counts[d] = (counts[d] || 0) + 1; if (String(r[COL.tdm]).trim() === '1') tdmCounts[d] = (tdmCounts[d] || 0) + 1; });
      // The RTT TDM export usually holds ONLY True Dock Miss rows, so its row count is not the truck count.
      const tdmOnly = Object.keys(counts).every(d => (tdmCounts[d] || 0) === counts[d]);
      const found = Object.keys(counts).sort();
      if (!found.length) throw new Error('No Reporting Date values found in the CSV.');
      const wc = opts.weekStart || sundayOf(found[0]);
      const week = []; for (let i = 0; i < 7; i++) week.push(addDays(wc, i));
      const outside = found.filter(d => week.indexOf(d) < 0);
      const days = week.map(d => {
        const rowsN = counts[d] || 0;
        const trucks = tdmOnly ? null : rowsN;
        if (!rowsN) return { date: d, label: dayLabel(d), trucks: tdmOnly ? null : 0, rows: 0, tdm: 0, recs: [], m: null };
        // the daily script's own model for this one day - bridging and carry-over are identical
        const m = TDM.buildModel(rows, { date: d, profile: opts.profile, doorsDown: opts.doorsDown });
        const eff = TDM.effective(m, { bridge: {} });
        eff.forEach(x => { x.day = d; x.dayLabel = dayLabel(d); });
        return { date: d, label: dayLabel(d), trucks, rows: rowsN, tdm: eff.length, recs: eff, m };
      });
      return { weekStart: wc, week, days, found, outside, counts, tdmOnly, profileWarnings: (opts.profile && opts.profile.warnings) || [] };
    }

    // Apply supervisor bridge edits (keyed by VRID) and recount
    function effective(w, edits) {
      const be = (edits && edits.bridge) || {};
      const all = [];
      w.days.forEach(d => d.recs.forEach(x => {
        const y = Object.assign({}, x);
        if (be[x.vrid] != null) { const t = String(be[x.vrid]).trim(); if (t !== x.bridge) { y.bridge = t; y.kind = t ? 'edited' : 'none'; } }
        all.push(y);
      }));
      // reuse the daily script's reason classification and counts
      const fake = { recs: all };
      const eff = TDM.effective(fake, { bridge: {} }).map((y, i) => Object.assign(all[i], { reason: y.reason }));
      return eff;
    }

    function stats(w, eff, inputs) {
      inputs = inputs || {};
      const s = TDM.stats({ recs: eff }, eff);
      const dv = inputs.daily || {};
      s.days = w.days.map(d => {
        const tdm = eff.filter(x => x.day === d.date).length;
        const trucks = d.trucks;   // only known when the export includes every truck
        const calc = trucks ? tdm / trucks * 100 : null;
        const typed = num(dv[d.date]);
        return { date: d.date, label: d.label, trucks, tdm, calc, pct: typed != null ? typed : calc, typed: typed != null, active: !!(d.rows || trucks || typed != null) };
      });
      const known = s.days.filter(d => d.active);
      const typedWeek = num(inputs.weekTrucks);
      const fromCsv = known.length > 0 && known.every(d => d.trucks != null) ? known.reduce((a, d) => a + d.trucks, 0) : null;
      s.trucks = typedWeek != null ? typedWeek : fromCsv;
      s.trucksKnown = s.trucks != null;
      s.calcPct = s.trucks ? s.tot / s.trucks * 100 : null;
      const tr = (inputs.trend || []).map(t => ({ label: t.label, value: num(t.value) }));
      const last = tr.length - 1;
      if (last >= 0 && tr[last].value == null && s.calcPct != null) tr[last] = { label: tr[last].label, value: Math.round(s.calcPct * 100) / 100, auto: true };
      s.trend = tr;
      const wf = num(inputs.weekPct);
      s.pct = wf != null ? wf : (last >= 0 && tr[last].value != null ? tr[last].value : s.calcPct);
      if (wf != null && last >= 0 && tr[last].value == null) tr[last] = { label: tr[last].label, value: Math.round(wf * 100) / 100 };
      // No total trucks typed: work it out from the week's TDMs and the weekly file's TDM % (trucks = TDMs / TDM %)
      if (s.trucks == null && wf != null && wf > 0 && s.tot > 0) { s.trucks = Math.round(s.tot / (wf / 100)); s.trucksKnown = true; s.trucksDerived = true; }
      s.prev = last >= 1 ? tr[last - 1].value : null;
      s.target = num(inputs.target) == null ? DEFAULT_TARGET : num(inputs.target);
      s.keys = Object.keys(s.reasons).sort((a, b) => s.reasons[b] - s.reasons[a] || (a === 'MISSING' ? -1 : 1));
      s.priority = s.unbridged.filter(x => x.status === 'after');
      return s;
    }

    function defaultHeadline(w, s, label) {
      const hit = s.pct != null && s.pct <= s.target;
      const gap = s.pct == null ? null : Math.round((s.pct - s.target) * 100);
      let t = '**' + (label || 'This week') + ' TDM was ' + fmt(s.pct).replace('&ndash;', '-') + ' against the ' + s.target + '% target';
      if (gap != null) t += ' (' + (gap > 0 ? '+' : '') + gap + ' bps, ' + (hit ? 'target hit' : 'target missed') + ')';
      t += '.**';
      if (s.prev != null && s.pct != null) {
        const ch = Math.round((s.pct - s.prev) * 100);
        t += ' ' + (ch < 0 ? 'Down ' + (-ch) + ' bps' : ch > 0 ? 'Up ' + ch + ' bps' : 'Flat') + ' week on week (' + fmt(s.prev) + ' last week).';
      }
      t += ' There were ' + s.tot + ' TDMs' + (s.trucks != null ? ' across ' + s.trucks + ' trucks' : '') + '.';
      const top = s.keys.filter(k => k !== 'MISSING')[0];
      if (top) t += ' The biggest bridge reason was ' + TDM.reasonLabel(top, s) + ' (' + s.reasons[top] + ' of ' + s.tot + ').';
      t += ' **' + s.missing + ' TDM' + (s.missing === 1 ? '' : 's') + ' still need Ops to bridge**';
      t += s.priority.length ? ', including ' + s.priority.length + ' that left after SDT with no reason logged (' + s.priority.map(x => x.vrid).join(', ') + ').' : '.';
      const above = s.days.filter(d => d.active && d.pct != null && d.pct > s.target);
      t += above.length ? ' Days above target: ' + above.map(d => d.label.slice(0, 3)).join(', ') + '.' : ' Every day was at or below target.';
      return t;
    }


    // ---------- Dashboard Excel ("OTD and TDM by Region, Country and Site (Daily)") ----------
    // An .xlsx file is a zip of XML files. This reads it with no libraries: `inflate` unzips one entry
    // (the browser passes DecompressionStream, so it works offline and on Outlook).
    function u16(b, o) { return b[o] | (b[o + 1] << 8); }
    function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
    async function unzip(bytes, inflate, wanted) {
      let e = -1;
      for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) { if (u32(bytes, i) === 0x06054b50) { e = i; break; } }
      if (e < 0) throw new Error('This file is not a valid .xlsx (no zip directory found).');
      const n = u16(bytes, e + 10); let p = u32(bytes, e + 16);
      const dec = new TextDecoder('utf-8'); const out = {};
      for (let k = 0; k < n; k++) {
        if (u32(bytes, p) !== 0x02014b50) break;
        const method = u16(bytes, p + 10); const csize = u32(bytes, p + 20);
        const nl = u16(bytes, p + 28), xl = u16(bytes, p + 30), cl = u16(bytes, p + 32); const lo = u32(bytes, p + 42);
        const name = dec.decode(bytes.subarray(p + 46, p + 46 + nl));
        p += 46 + nl + xl + cl;
        if (!wanted(name)) continue;
        const start = lo + 30 + u16(bytes, lo + 26) + u16(bytes, lo + 28);
        const raw = bytes.subarray(start, start + csize);
        const data = method === 0 ? raw : method === 8 ? await inflate(raw) : null;
        if (data) out[name] = dec.decode(data);
      }
      return out;
    }
    function xmlText(s) { return String(s).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'); }
    function colNum(ref) { let n = 0; const m = /^([A-Z]+)/.exec(ref); for (const ch of (m ? m[1] : '')) n = n * 26 + ch.charCodeAt(0) - 64; return n; }
    function sheetRows(xml, shared) {
      const rows = {};
      const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let m;
      while ((m = cellRe.exec(xml))) {
        const attrs = m[1]; const body = m[2] || '';
        const r = /\br="([A-Z]+)(\d+)"/.exec(attrs); if (!r) continue;
        const t = (/\bt="([^"]+)"/.exec(attrs) || [])[1];
        let v = null;
        if (t === 'inlineStr') v = xmlText((/<is>([\s\S]*?)<\/is>/.exec(body) || [])[1] || '');
        else { const vv = (/<v>([\s\S]*?)<\/v>/.exec(body) || [])[1]; if (vv != null) v = t === 's' ? shared[+vv] : t === 'str' || t === 'b' ? xmlText(vv) : +vv; }
        if (v === null || v === undefined || v === '') continue;
        (rows[+r[2]] = rows[+r[2]] || {})[colNum(r[1])] = v;
      }
      return rows;
    }
    const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    function toDate(v) {
      if (typeof v === 'number' && v > 30000 && v < 80000) { const t = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000); return t.toISOString().slice(0, 10); }
      const s = String(v).trim();
      let m = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s); if (m && MONTHS[m[1].toLowerCase()]) return m[3] + '-' + pad2(MONTHS[m[1].toLowerCase()]) + '-' + pad2(+m[2]);
      m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return m[1] + '-' + m[2] + '-' + m[3];
      m = /^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})$/.exec(s); if (m) return m[3] + '-' + pad2(+m[2]) + '-' + pad2(+m[1]);
      return null;
    }
    async function readDashboard(buffer, inflate, site) {
      const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
      const files = await unzip(bytes, inflate, nm => nm === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(nm));
      const shared = []; const ss = files['xl/sharedStrings.xml'] || '';
      ss.replace(/<si>([\s\S]*?)<\/si>/g, (_, si) => { shared.push(xmlText((si.match(/<t\b[^>]*>[\s\S]*?<\/t>/g) || []).join(''))); return ''; });
      const sheets = Object.keys(files).filter(k => k.indexOf('worksheets') > 0).sort();
      for (const sh of sheets) {
        const rows = sheetRows(files[sh], shared);
        const rn = Object.keys(rows).map(Number).sort((a, b) => a - b);
        const hdr = rn.find(r => Object.values(rows[r]).some(v => /%\s*TDM/i.test(String(v))));
        if (hdr == null) continue;
        const siteRow = rn.find(r => r > hdr && Object.values(rows[r]).some(v => String(v).trim().toUpperCase() === String(site).toUpperCase()));
        if (siteRow == null) return { error: 'Found the TDM table but no row for ' + site + '.' };
        const dateRow = rows[hdr - 1] || {};
        const maxC = Math.max(...Object.keys(rows[hdr]).map(Number));
        const daily = {}; let total = null; let cur = null;
        for (let c = 1; c <= maxC; c++) {
          if (dateRow[c] != null) { const s = String(dateRow[c]).trim(); cur = /^total$/i.test(s) ? 'TOTAL' : (toDate(dateRow[c]) || cur); }
          if (!/%\s*TDM/i.test(String(rows[hdr][c] || ''))) continue;
          const raw = rows[siteRow][c]; if (raw == null || raw === '' || isNaN(+raw)) continue;
          const pct = +raw <= 1 ? +raw * 100 : +raw;
          if (cur === 'TOTAL') total = pct; else if (cur) daily[cur] = pct;
        }
        return { daily, total, dates: Object.keys(daily).sort() };
      }
      return { error: 'Could not find a "% TDM" column in this Excel.' };
    }

    // ---------- Weekly trend file (one row per week: site, reporting_date, % TDM) - CSV or .xlsx ----------
    function weeklyFromObjects(objs, site) {
      if (!objs.length) return { error: 'The file is empty.' };
      const keys = Object.keys(objs[0]);
      const kDate = keys.find(k => /reporting[_ ]?date|week/i.test(k)) || keys.find(k => /date/i.test(k));
      const kTdm = keys.find(k => /%\s*TDM/i.test(k)) || keys.find(k => /TDM/i.test(k));
      const kSite = keys.find(k => /^site$/i.test(String(k).trim()));
      if (!kDate || !kTdm) return { error: 'Could not find the date and "% TDM" columns in this file.' };
      const out = {};
      objs.forEach(o => {
        if (kSite && String(o[kSite]).trim().toUpperCase() !== String(site).toUpperCase()) return;
        const d = toDate(o[kDate]); const v = o[kTdm];
        if (!d || v === '' || v == null || isNaN(+v)) return;
        out[d] = +v <= 1 ? +v * 100 : +v;
      });
      const dates = Object.keys(out).sort();
      if (!dates.length) return { error: 'No ' + site + ' weeks with a % TDM value were found in this file.' };
      return { weeks: out, dates };
    }
    async function readWeeklyFile(name, data, inflate, site) {
      if (/\.csv$/i.test(name) || typeof data === 'string') return weeklyFromObjects(TDM.parseCSV(typeof data === 'string' ? data : new TextDecoder('utf-8').decode(data)), site);
      const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      const files = await unzip(bytes, inflate, nm => nm === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(nm));
      const shared = []; const ss = files['xl/sharedStrings.xml'] || '';
      ss.replace(/<si>([\s\S]*?)<\/si>/g, (_, si) => { shared.push(xmlText((si.match(/<t\b[^>]*>[\s\S]*?<\/t>/g) || []).join(''))); return ''; });
      for (const sh of Object.keys(files).filter(k => k.indexOf('worksheets') > 0).sort()) {
        const rows = sheetRows(files[sh], shared);
        const rn = Object.keys(rows).map(Number).sort((a, b) => a - b);
        const hdr = rn.find(r => Object.values(rows[r]).some(v => /%\s*TDM/i.test(String(v))));
        if (hdr == null) continue;
        const head = rows[hdr];
        const objs = rn.filter(r => r > hdr).map(r => { const o = {}; Object.keys(head).forEach(c => { o[head[c]] = rows[r][c]; }); return o; });
        return weeklyFromObjects(objs, site);
      }
      return { error: 'Could not find a "% TDM" column in this file.' };
    }

    // ---------- email-safe HTML (same helpers and colours as the daily report) ----------
    function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function rich(text) { return esc(text).replace(/(https?:\/\/[^\s<,)]+)/g, u => '<a href="' + u + '" style="color:' + C.link + ';"><font color="' + C.link + '">' + u.split('/').filter(Boolean).pop() + '</font></a>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); }
    function td(content, o) {
      o = o || {};
      const tag = o.th ? 'th' : 'td';
      const bg = o.bg || (o.th ? C.head : '');
      const fg = o.color || (o.th ? C.headText : INK);
      let st = 'border:1px solid ' + C.grid + ';padding:6px 8px;vertical-align:top;text-align:' + (o.align || 'left') + ';' + FONT + 'font-size:12px;color:' + fg + ';';
      if (bg) st += 'background:' + bg + ';';
      if (o.bold || o.th) st += 'font-weight:700;';
      if (o.nowrap) st += 'white-space:nowrap;';
      let inner = content;
      if (o.italic) inner = '<i>' + inner + '</i>';
      if (o.bold || o.th) inner = '<b>' + inner + '</b>';
      return '<' + tag + (bg ? ' bgcolor="' + bg + '"' : '') + (o.width ? ' width="' + o.width + '"' : '') + ' style="' + st + '"><font color="' + fg + '">' + inner + '</font></' + tag + '>';
    }
    const TBL = '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;">';
    function spacer(px) { return '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="height:' + px + 'px;line-height:' + px + 'px;font-size:1px;">&nbsp;</td></tr></table>'; }
    function section(title) { return spacer(14) + '<table width="100%" cellpadding="0" cellspacing="0" bgcolor="' + C.section + '" style="border-collapse:collapse;background:' + C.section + ';"><tr><td bgcolor="' + C.section + '" style="background:' + C.section + ';border-left:5px solid ' + C.sectionLine + ';padding:7px 10px;' + FONT + 'font-size:14px;font-weight:700;color:' + C.headText + ';"><font color="' + C.headText + '"><b>' + title + '</b></font></td></tr></table>' + spacer(6); }
    function para(html, size) { return '<p style="margin:8px 0;' + FONT + 'font-size:' + (size || 12) + 'px;color:' + INK + ';"><font color="' + INK + '">' + html + '</font></p>'; }
    function tile(n, label, bg, fg) { return '<td width="25%" bgcolor="' + bg + '" style="background:' + bg + ';border:3px solid #ffffff;text-align:center;padding:12px 6px;' + FONT + '"><font color="' + fg + '"><span style="font-size:28px;font-weight:700;color:' + fg + ';line-height:1;"><b>' + n + '</b></span></font><br><font color="' + INK + '"><span style="font-size:11px;color:' + INK + ';">' + label + '</span></font></td>'; }

    // Bar chart from table cells: each bar is a coloured cell stack, with a dashed target line
    function barChart(items, target) {
      const H = 120;
      const vals = items.map(i => i.value).filter(v => v != null);
      const max = Math.max(target * 1.5, ...(vals.length ? vals : [0])) || 1;
      const tPx = Math.round(target / max * H);
      const colW = Math.floor(100 / Math.max(1, items.length));
      let h = '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;"><tr>';
      items.forEach(it => {
        const v = it.value;
        const bPx = v == null ? 0 : Math.max(2, Math.round(v / max * H));
        const hit = v != null && v <= target;
        const col = v == null ? C.soft : hit ? '#16a34a' : '#dc2626';
        const lbl = v == null ? '&ndash;' : fmt(v);
        // build the column top-down in 1 table: label, empty space, (target line), bar
        let cells = '';
        const top = H - Math.max(bPx, tPx);
        cells += '<tr><td style="height:18px;text-align:center;vertical-align:bottom;' + FONT + 'font-size:11px;font-weight:700;color:' + INK + ';"><font color="' + INK + '"><b>' + lbl + '</b></font></td></tr>';
        const segs = [];
        // segments from top to bottom, heights in px
        if (bPx >= tPx) {
          if (top > 0) segs.push({ h: top, bg: '' });
          segs.push({ h: bPx - tPx, bg: col, line: false });
          segs.push({ h: tPx, bg: col, line: true });
        } else {
          segs.push({ h: H - tPx, bg: '' });
          segs.push({ h: tPx - bPx, bg: '', line: true });
          segs.push({ h: bPx, bg: col });
        }
        segs.forEach(sg => {
          if (sg.h <= 0) return;
          const bgA = sg.bg ? ' bgcolor="' + sg.bg + '"' : '';
          const bgS = sg.bg ? 'background:' + sg.bg + ';' : '';
          const line = sg.line ? 'border-top:2px dashed ' + INK + ';' : '';
          cells += '<tr><td' + bgA + ' style="' + bgS + line + 'height:' + sg.h + 'px;line-height:' + sg.h + 'px;font-size:1px;">&nbsp;</td></tr>';
        });
        cells += '<tr><td style="border-top:1px solid ' + INK + ';padding-top:4px;text-align:center;' + FONT + 'font-size:11px;color:' + INK + ';"><font color="' + INK + '">' + esc(it.label) + '</font></td></tr>';
        h += '<td width="' + colW + '%" valign="bottom" style="vertical-align:bottom;padding:0 6px;"><table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;">' + cells + '</table></td>';
      });
      h += '</tr></table>';
      h += para('<span style="font-size:11px;color:' + C.muted + ';"><font color="' + C.muted + '">Dashed line = ' + target + '% target. Green = at or below target, red = above target (lower is better).</font></span>', 11);
      return h;
    }

    function statusCells(x) {
      const cl = x.closedLate == null ? td('&ndash;') : td((x.closedLate > 0 ? '+' : '') + x.closedLate + ' min', { bg: C.redBg, color: C.red, bold: true });
      if (x.status === 'after') return cl + td('+' + x.over + ' min (late)', { bg: C.redBg, color: C.red, bold: true });
      if (x.status === 'nodep') return cl + td('No departure recorded', { bg: C.soft, color: C.muted, bold: true });
      return cl + td(x.over + ' min (on time)', { bg: C.greenBg, color: C.green });
    }
    function bridgeCell(x) {
      if (x.reason === 'MISSING') return td(esc(UNBRIDGED_TEXT), { bg: C.redBg, color: C.red, italic: true });
      const tag = { inherited: ' <i>(same-hour)</i>', carry: ' <i>(carry-over)</i>' }[x.kind] || '';
      return td(rich(x.bridge) + tag);
    }

    function render(w, eff, t) {
      t = t || {};
      const s = stats(w, eff, t);
      const lab = t.weekLabel || 'WK';
      const pctBg = s.pct == null ? C.soft : s.pct <= s.target ? C.greenBg : C.redBg;
      const pctFg = s.pct == null ? INK : s.pct <= s.target ? C.green : C.red;
      let n = 0; const next = () => (++n) + '. ';
      let h = '<div style="max-width:960px;' + FONT + 'color:' + INK + ';font-size:13px;line-height:1.45;">';
      h += para(esc(t.greeting == null ? WEEKLY_GREETING : t.greeting), 13);
      h += '<table width="100%" cellpadding="0" cellspacing="0" bgcolor="' + C.title + '" style="border-collapse:collapse;background:' + C.title + ';"><tr><td bgcolor="' + C.title + '" style="background:' + C.title + ';border-bottom:3px solid ' + C.titleLine + ';padding:10px 14px;' + FONT + 'color:' + C.headText + ';"><font color="' + C.headText + '"><span style="font-size:16px;font-weight:700;"><b>' + esc(SITE) + ' Weekly TDM Deep Dive ' + D + ' ' + esc(lab) + '</b></span><br><span style="font-size:12px;">Week commencing ' + ddMMM(w.weekStart) + '</span></font></td></tr></table>';
      if (t.headline) h += para(rich(t.headline), 13);
      h += TBL + '<tr>' + tile(fmt(s.pct), 'TDM % (target ' + s.target + '%)', pctBg, pctFg) + tile(s.tot, 'Total TDMs', C.blueBg, INK) + tile(s.trucks == null ? '&ndash;' : s.trucks, 'Total trucks', C.blueBg, INK) + tile(s.missing, esc(UNBRIDGED_TEXT), C.amberBg, C.amber) + '</tr></table>';

      h += section(next() + 'Weekly trend (TDM %)');
      h += barChart(s.trend.map(x => ({ label: x.label, value: x.value })), s.target);
      h += section(next() + 'Daily trend (TDM %)');
      h += barChart(s.days.map(d => ({ label: d.label.slice(0, 3), value: d.active ? d.pct : null })), s.target);
      h += TBL + '<tr>' + td('Day', { th: true }) + td('TDMs', { th: true }) + td('TDM %', { th: true }) + '</tr>';
      s.days.forEach(d => {
        const ok = d.pct != null && d.pct <= s.target;
        h += '<tr>' + td(esc(d.label), { bold: true }) + td(d.tdm) + (d.active && d.pct != null ? td(fmt(d.pct), { bg: ok ? C.greenBg : C.redBg, color: ok ? C.green : C.red, bold: true }) : td(d.active ? 'Enter TDM %' : 'No TDMs', { color: C.muted, italic: true })) + '</tr>';
      });
      h += '<tr>' + td('Week', { bg: C.soft, bold: true }) + td(s.tot, { bg: C.soft, bold: true }) + td(fmt(s.pct), { bg: C.soft, bold: true }) + '</tr></table>';

      h += section(next() + 'Bridge reason summary');
      h += TBL + '<tr>' + td('Reason / bridge code', { th: true }) + td('Count', { th: true }) + td('% of TDMs', { th: true }) + '</tr>';
      s.keys.forEach(k => {
        const share = s.tot ? s.reasons[k] / s.tot * 100 : 0;
        const flag = share >= FLAG_SHARE ? ' \uD83D\uDEA9' : '';
        const lbl = esc(TDM.reasonLabel(k, s)) + flag;
        h += '<tr>' + (k === 'MISSING' ? td(lbl, { bg: C.redBg, color: C.red }) : td(lbl)) + td(s.reasons[k]) + td(Math.round(share) + '%', share >= FLAG_SHARE ? { bg: C.redBg, color: C.red, bold: true } : {}) + '</tr>';
      });
      h += '<tr>' + td('Total TDMs', { bg: C.soft, bold: true }) + td(s.tot, { bg: C.soft, bold: true }) + td('100%', { bg: C.soft, bold: true }) + '</tr></table>';
      h += para('<span style="font-size:11px;color:' + C.muted + ';"><font color="' + C.muted + '">\uD83D\uDEA9 = reason makes up ' + FLAG_SHARE + '% or more of the week\'s TDMs.</font></span>', 11);

      // dock door capacity - same line and table as the daily report, every day of the week
      const withDock = w.days.filter(d => d.m && d.m.dock && d.m.dock.hours.length);
      if (withDock.length) {
        h += section(next() + 'Dock door capacity');
        const dk = withDock[0].m.dock;
        const capTxt = dk.down ? dk.avail + ' available doors (' + dk.cap + '-door cap with ' + dk.down + ' door' + (dk.down > 1 ? 's' : '') + ' down)' : dk.cap + '-door cap';
        const breaches = [];
        withDock.forEach(d => d.m.dock.hours.filter(x => x.breach).forEach(x => breaches.push(d.label.slice(0, 3) + ' ' + x.label + ' (' + x.n + ' vs ' + dk.avail + ')')));
        let line;
        if (breaches.length) line = 'Per the OB Dock Door Profile actuals, ' + breaches.join(', ') + ' ran over the ' + capTxt + '.';
        else { let top = null; withDock.forEach(d => d.m.dock.hours.forEach(x => { if (!top || x.n > top.n) top = { n: x.n, l: d.label.slice(0, 3) + ' ' + x.label }; })); line = 'No dock door capacity breach was recorded: per the OB Dock Door Profile actuals, the busiest hour was ' + top.l + ' with ' + top.n + ' departures against the ' + capTxt + '.'; }
        h += para(esc(line));
        const hours = []; withDock.forEach(d => d.m.dock.hours.forEach(x => { if (hours.indexOf(x.label) < 0) hours.push(x.label); })); hours.sort();
        h += TBL + '<tr>' + td('Hour', { th: true }) + withDock.map(d => td(esc(d.label.slice(0, 3)) + '<br>' + d.date.slice(8, 10) + '.' + d.date.slice(5, 7), { th: true, align: 'center' })).join('') + '</tr>';
        hours.forEach(hl => {
          h += '<tr>' + td(hl, { bold: true });
          withDock.forEach(d => {
            const x = d.m.dock.hours.find(y => y.label === hl);
            if (!x) { h += td('', { align: 'center' }); return; }
            if (x.n > dk.avail) h += td(x.n + ' (+' + (x.n - dk.avail) + ')', { bg: C.redBg, color: C.red, bold: true, align: 'center' });
            else if (x.n === dk.avail) h += td(x.n, { bg: C.amberBg, color: C.amber, bold: true, align: 'center' });
            else h += td(x.n, { align: 'center' });
          });
          h += '</tr>';
        });
        h += '</table>';
        h += para('<span style="font-size:11px;color:' + C.muted + ';"><font color="' + C.muted + '">Cap ' + dk.avail + ' per hour. Red = over cap, amber = at cap.</font></span>', 11);
      }

      // Ops to bridge - no reason logged first (left after SDT), then the rest
      if (s.unbridged.length) {
        h += section(next() + esc(UNBRIDGED_TEXT));
        const list = s.unbridged.slice().sort((a, b) => (a.status === 'after' ? 0 : 1) - (b.status === 'after' ? 0 : 1) || (a.sdt < b.sdt ? -1 : 1));
        h += TBL + '<tr>' + td('Day', { th: true }) + td('Node / lane', { th: true }) + td('VRID', { th: true }) + td('SDT', { th: true }) + '</tr>';
        list.forEach(x => {
          const o = x.status === 'after' ? { bg: C.redBg, color: C.red, bold: true } : {};
          h += '<tr>' + td(esc(x.dayLabel), o) + td(esc(SITE) + '&rarr;' + esc(x.lane), Object.assign({ nowrap: true, bold: true }, o)) + td(esc(x.vrid), o) + td(esc(x.time), o) + '</tr>';
        });
        h += '</table>';
        if (s.priority.length) h += para('<span style="font-size:11px;color:' + C.muted + ';"><font color="' + C.muted + '">Highlighted rows left after SDT with no reason logged - these are the priority to bridge.</font></span>', 11);
      }

      // full details
      h += section(next() + 'TDM details');
      h += TBL + '<tr>' + td('Day', { th: true }) + td('Node / lane', { th: true }) + td('VRID', { th: true }) + td('SDT', { th: true }) + td('Closed late by (vs planned finish)', { th: true }) + td('Departed vs SDT', { th: true }) + td('Bridge', { th: true }) + '</tr>';
      eff.slice().sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.sdt < b.sdt ? -1 : 1)).forEach(x => {
        h += '<tr>' + td(esc(x.dayLabel), { nowrap: true }) + td(esc(SITE) + '&rarr;' + esc(x.lane), { nowrap: true, bold: true }) + td(esc(x.vrid)) + td(esc(x.time)) + statusCells(x) + bridgeCell(x) + '</tr>';
      });
      h += '</table>';
      h += para('<span style="font-size:11px;color:' + C.muted + ';"><font color="' + C.muted + '">' + esc(SOURCE_NOTE) + ', ' + esc(lab) + ' (week commencing ' + ddMMM(w.weekStart) + '). ' + (withDock.length ? esc(PROFILE_SOURCE_NOTE) + ' ' : '') + 'Site target ' + s.target + '%. Runs with an SDT after midnight are counted on the shift\'s reporting date.<br><b>Closed late by</b> = actual finish loading minus planned finish loading (SDT &minus; 30 min). <b>Departed vs SDT</b> = actual departure minus SDT; positive means it left late.</font></span>', 11);
      h += '</div>';
      return h;
    }

    return { build, effective, stats, defaultHeadline, render, sundayOf, addDays, nextLabel, ddMMM, num, readDashboard, readWeeklyFile };
  })();
  // ==CORE END==

  // =====================================================================
  //  BROWSER UI
  // =====================================================================
  // Outlook enforces Trusted Types: every innerHTML write goes through this helper.
  // [HUB] uses the shared setHTML() / Trusted Types policy created at the top of the script.

  const K = k => STORE_PREFIX + k;
  function load(k, d) { try { const v = GM_getValue(K(k)); return v === undefined ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { GM_setValue(K(k), v); } catch (e) { /* ignore */ } }

  function defaultTrend() { const out = []; for (let i = TREND_WEEKS - 1; i >= 0; i--) out.push({ label: 'WK' + (48 - i), value: '' }); return out; }
  const S = {
    rows: null, w: null,
    target: load('target', DEFAULT_TARGET),
    weekStart: load('weekStart', WK.sundayOf(new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10))),
    weekLabel: load('weekLabel', 'WK48'),
    trend: load('trend', null) || defaultTrend(),
    daily: load('daily', {}), weekTrucks: load('weekTrucks', ''), weekPct: load('weekPct', ''),
    profileText: load('profile', ''), doorsDown: load('doorsDown', 0),
    edits: { bridge: {} }, headline: '', headTouched: false
  };
  let panel = null; let previewTimer = null;

  const css = `
#wktdm-panel{position:absolute;top:0;right:0;bottom:0;left:0;background:#fff;font:13px Segoe UI,Arial,sans-serif;color:#1f2937;display:flex;flex-direction:column}
#wktdm-panel *{box-sizing:border-box}
#wktdm-panel .wk-top{display:flex;align-items:center;gap:8px;padding:10px 14px;background:${C.title};color:#1f2937;border-bottom:3px solid ${C.titleLine}}
#wktdm-panel .wk-top b{font-size:15px;flex:1;color:#1f2937}
#wktdm-panel button{font:13px Segoe UI,Arial,sans-serif;padding:6px 12px;border:1px solid ${C.titleLine};background:#fff;color:#1f2937;border-radius:4px;cursor:pointer}
#wktdm-panel button.wk-primary{background:${C.section};color:#1f2937;font-weight:600}
#wktdm-panel .wk-body{flex:1;display:flex;min-height:0}
#wktdm-panel .wk-left{width:46%;overflow:auto;padding:12px 14px;border-right:1px solid #d1d5db}
#wktdm-panel .wk-right{width:54%;overflow:auto;padding:12px 14px;background:#f9fafb}
#wktdm-panel h4{margin:14px 0 6px;padding:5px 8px;background:${C.section};color:#1f2937;border-left:5px solid ${C.sectionLine};font-size:13px}
#wktdm-panel label{display:block;margin:6px 0 2px;font-weight:600;font-size:12px}
#wktdm-panel input[type=text],#wktdm-panel input[type=number],#wktdm-panel input[type=date],#wktdm-panel textarea{width:100%;font:12px Segoe UI,Arial,sans-serif;padding:5px;border:1px solid #9ca3af;border-radius:3px;color:#1f2937;background:#fff}
#wktdm-panel textarea{resize:vertical}
#wktdm-panel .wk-row{display:flex;gap:8px}
#wktdm-panel .wk-row>div{flex:1;min-width:0}
#wktdm-panel .wk-msg{margin:8px 0;padding:6px 8px;border-radius:3px;font-size:12px}
#wktdm-panel .wk-msg.err{background:#fee2e2;color:#991b1b}
#wktdm-panel .wk-msg.warn{background:#fef3c7;color:#92400e}
#wktdm-panel .wk-msg.ok{background:#dcfce7;color:#166534}
#wktdm-panel table.wk-edit{border-collapse:collapse;width:100%;font-size:11px}
#wktdm-panel table.wk-edit td,#wktdm-panel table.wk-edit th{border:1px solid #d1d5db;padding:3px 4px;vertical-align:top;text-align:left}
#wktdm-panel table.wk-edit th{background:${C.head};color:#1f2937}
#wktdm-panel table.wk-edit textarea{min-height:40px;font-size:11px}
#wktdm-panel .wk-hint{font-size:11px;color:#4b5563;margin:2px 0}`;

  function addStyle() {
    if (document.getElementById('wktdm-style')) return;
    const st = document.createElement('style'); st.id = 'wktdm-style'; st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }
  const $ = id => panel.querySelector('#' + id);
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function msg(text, kind) { const el = $('wk-msg'); if (!text) { setHTML(el, ''); return; } setHTML(el, '<div class="wk-msg ' + (kind || 'ok') + '"></div>'); el.firstChild.textContent = text; }

  function openPanel(container) {
    addStyle();
    if (panel) { panel.style.display = 'flex'; return; }
    panel = document.createElement('div'); panel.id = 'wktdm-panel';
    setHTML(panel, `
<div class="wk-top"><b>\uD83D\uDCCA ${SITE} Weekly TDM Deep Dive</b>
  <button type="button" id="wk-copy" class="wk-primary">\uD83D\uDCCB Copy for Outlook</button>
  <button type="button" id="wk-dl">\u2B07 Download HTML</button></div>
<div class="wk-body">
 <div class="wk-left">
  <h4>1. Inputs</h4>
  <label>RTT raw export for the whole week (.csv)</label>
  <input type="file" id="wk-file" accept=".csv,text/csv">
  <div class="wk-hint">Or paste the CSV text below. Every Reporting Date in the week is used.</div>
  <textarea id="wk-csv" rows="3" placeholder="Paste the raw CSV here"></textarea>
  <label>OB Dock Door Profile - Actuals for the week (paste the table)</label>
  <textarea id="wk-profile" rows="4" placeholder="Hour&#9;11/23&#9;11/24&#9;...&#9;Total&#10;0&#9;11&#9;10&#9;...&#10;..."></textarea>
  <div class="wk-hint">Used for the dock door table and carry-over bridges. The CSV's "Scheduled Trucks per SDT Hour" column is not used.</div>
  <div class="wk-row">
   <div><label>Week commencing (Sun)</label><input type="date" id="wk-start"></div>
   <div><label>Week label</label><input type="text" id="wk-label"></div>
   <div><label>Doors down</label><input type="number" id="wk-down" min="0"></div>
   <div><label>Target %</label><input type="text" id="wk-target"></div>
   <div><label>Total trucks (week)</label><input type="text" id="wk-trucks" placeholder="auto from weekly file"></div>
  </div>
  <div style="margin-top:8px"><button type="button" id="wk-build" class="wk-primary">Build report</button></div>
  <div id="wk-msg"></div>
  <h4>2. Weekly trend (TDM %, oldest \u2192 newest)</h4>
  <div class="wk-hint">If the newest week is left empty, it is worked out as TDMs \u00F7 total trucks. Overwrite with the dashboard figure if needed.</div>
  <label>Upload the weekly trend file (CSV or Excel with reporting_date and % TDM)</label>
  <input type="file" id="wk-trendfile" accept=".csv,.xlsx">
  <div id="wk-tmsg"></div>
  <div id="wk-trend"></div>
  <div style="margin-top:6px"><button type="button" id="wk-newweek">\u2795 New week</button></div>
  <div id="wk-after"></div>
 </div>
 <div class="wk-right"><div class="wk-hint">Live preview - this is exactly what gets copied.</div><div id="wk-preview"></div></div>
</div>`);
    container.appendChild(panel);
    $('wk-start').value = S.weekStart; $('wk-label').value = S.weekLabel; $('wk-down').value = S.doorsDown; $('wk-target').value = S.target; $('wk-trucks').value = S.weekTrucks; $('wk-profile').value = S.profileText;
    $('wk-file').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      const rd = new FileReader(); rd.onload = () => { $('wk-csv').value = rd.result; build(); }; rd.readAsText(f);
    });
    $('wk-build').addEventListener('click', () => build());
    $('wk-start').addEventListener('change', e => { S.weekStart = e.target.value; save('weekStart', S.weekStart); if (S.rows) build(true); });
    $('wk-label').addEventListener('input', e => { S.weekLabel = e.target.value.trim(); save('weekLabel', S.weekLabel); S.trend[S.trend.length - 1].label = S.weekLabel; save('trend', S.trend); renderTrend(); refreshHeadline(); schedulePreview(); });
    $('wk-down').addEventListener('change', e => { S.doorsDown = +e.target.value || 0; save('doorsDown', S.doorsDown); if (S.rows) build(true); });
    $('wk-target').addEventListener('input', e => { S.target = e.target.value.trim().replace(/%$/, ''); save('target', S.target); refreshHeadline(); schedulePreview(); });
    $('wk-trucks').addEventListener('input', e => { S.weekTrucks = e.target.value.trim(); save('weekTrucks', S.weekTrucks); refreshHeadline(); schedulePreview(); });
    $('wk-profile').addEventListener('change', e => { S.profileText = e.target.value; save('profile', S.profileText); if (S.rows) build(true); });
    $('wk-copy').addEventListener('click', copyReport);
    $('wk-dl').addEventListener('click', downloadReport);
    $('wk-newweek').addEventListener('click', newWeek);
    $('wk-trendfile').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (f) loadTrendFile(f); e.target.value = ''; });
    if (S.trend[S.trend.length - 1].label !== S.weekLabel && S.weekLabel) S.trend[S.trend.length - 1].label = S.weekLabel;
    renderTrend();
    setHTML($('wk-preview'), '<p style="color:#4b5563">Upload or paste the week\'s raw export, then click <b>Build report</b>.</p>');
  }

  function renderTrend() {
    let h = '<table class="wk-edit"><tr><th>Week</th><th>TDM %</th></tr>';
    S.trend.forEach((t, i) => { h += '<tr><td><input type="text" data-tl="' + i + '"></td><td><input type="text" data-tv="' + i + '" placeholder="' + (i === S.trend.length - 1 ? 'auto from total trucks' : 'e.g. 10.71') + '"></td></tr>'; });
    h += '</table>';
    setHTML($('wk-trend'), h);
    panel.querySelectorAll('input[data-tl]').forEach(inp => { const i = +inp.getAttribute('data-tl'); inp.value = S.trend[i].label; inp.addEventListener('input', () => { S.trend[i].label = inp.value; if (i === S.trend.length - 1) { S.weekLabel = inp.value; $('wk-label').value = inp.value; save('weekLabel', S.weekLabel); } save('trend', S.trend); refreshHeadline(); schedulePreview(); }); });
    panel.querySelectorAll('input[data-tv]').forEach(inp => { const i = +inp.getAttribute('data-tv'); inp.value = S.trend[i].value; inp.addEventListener('input', () => { S.trend[i].value = inp.value; save('trend', S.trend); refreshHeadline(); schedulePreview(); }); });
  }

  function newWeek() {
    // keep last week's auto-filled value before moving on
    if (S.w) { const st = WK.stats(S.w, WK.effective(S.w, S.edits), inputs()); const last = S.trend[S.trend.length - 1]; if (String(last.value).trim() === '' && st.pct != null) last.value = String(Math.round(st.pct * 100) / 100); }
    const nl = WK.nextLabel(S.trend[S.trend.length - 1].label || S.weekLabel);
    S.trend = S.trend.slice(1).concat([{ label: nl, value: '' }]);
    while (S.trend.length < TREND_WEEKS) S.trend.unshift({ label: '', value: '' });
    S.weekLabel = nl; S.daily = {}; S.weekTrucks = ''; S.weekPct = ''; save('weekPct', '');
    S.weekStart = WK.addDays(S.weekStart, 7);
    save('trend', S.trend); save('weekLabel', S.weekLabel); save('daily', S.daily); save('weekTrucks', S.weekTrucks); save('weekStart', S.weekStart);
    $('wk-label').value = S.weekLabel; $('wk-start').value = S.weekStart; $('wk-trucks').value = '';
    S.rows = null; S.w = null; $('wk-csv').value = ''; setHTML($('wk-after'), '');
    renderTrend();
    setHTML($('wk-preview'), '<p style="color:#4b5563">New week ready (' + esc(nl) + '). Upload the week\'s raw export and click <b>Build report</b>.</p>');
    msg('Moved on to ' + nl + '. The oldest week was dropped and the daily values cleared.', 'ok');
  }

  function xmsg(text, kind) { const el = $('wk-xmsg'); setHTML(el, text ? '<div class="wk-msg ' + (kind || 'ok') + '"></div>' : ''); if (text) el.firstChild.textContent = text; }
  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser can\'t open .xlsx files. Use Chrome or Edge, or type the % in.');
    const ds = new DecompressionStream('deflate-raw');
    const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
    return new Uint8Array(buf);
  }
  async function loadDashboard(file) {
    try {
      const res = await WK.readDashboard(await file.arrayBuffer(), inflateRaw, SITE);
      if (res.error) { xmsg(res.error, 'err'); return; }
      const inWeek = res.dates.filter(d => S.w.week.indexOf(d) >= 0);
      const outWeek = res.dates.filter(d => S.w.week.indexOf(d) < 0);
      if (!inWeek.length) { xmsg('None of the dates in the Excel (' + res.dates.map(WK.ddMMM).join(', ') + ') are in the week commencing ' + WK.ddMMM(S.w.weekStart) + '. Check the week commencing date.', 'err'); return; }
      inWeek.forEach(d => { S.daily[d] = String(Math.round(res.daily[d] * 100) / 100); });
      save('daily', S.daily);
      panel.querySelectorAll('input[data-dp]').forEach(inp => { const d = inp.getAttribute('data-dp'); inp.value = S.daily[d] || ''; });
      let t = 'Filled ' + inWeek.length + ' day' + (inWeek.length > 1 ? 's' : '') + ' from the Excel.';
      if (res.total != null) t += ' The Excel total for the week is ' + (Math.round(res.total * 100) / 100) + '%.';
      if (outWeek.length) t += ' Skipped ' + outWeek.map(WK.ddMMM).join(', ') + ' (outside this week).';
      xmsg(t, outWeek.length ? 'warn' : 'ok');
      refreshHeadline(); schedulePreview(true);
    } catch (e) { console.error(e); xmsg('Could not read the Excel: ' + (e.message || e), 'err'); }
  }
  function tmsg(text, kind) { const el = $('wk-tmsg'); setHTML(el, text ? '<div class="wk-msg ' + (kind || 'ok') + '"></div>' : ''); if (text) el.firstChild.textContent = text; }
  function labelBack(label, n) { const m = /^(.*?)(\d+)\s*$/.exec(String(label || '')); return m ? m[1] + (+m[2] - n) : ''; }
  async function loadTrendFile(file) {
    try {
      const isCsv = /\.csv$/i.test(file.name);
      const res = await WK.readWeeklyFile(file.name, isCsv ? await file.text() : await file.arrayBuffer(), inflateRaw, SITE);
      if (res.error) { tmsg(res.error, 'err'); return; }
      S.weekStart = $('wk-start').value || S.weekStart;
      const n = S.trend.length; const filled = []; const missing = [];
      for (let i = 0; i < n; i++) {
        const back = n - 1 - i; const d = WK.addDays(S.weekStart, -7 * back);
        const lbl = labelBack(S.weekLabel, back) || S.trend[i].label;
        const v = res.weeks[d];
        S.trend[i] = { label: lbl, value: v == null ? S.trend[i].value : String(Math.round(v * 100) / 100) };
        (v == null ? missing : filled).push(lbl + ' (' + WK.ddMMM(d) + ')');
      }
      const cur = res.weeks[S.weekStart];
      S.weekPct = cur == null ? '' : String(cur); save('weekPct', S.weekPct);
      save('trend', S.trend); renderTrend(); refreshHeadline(); schedulePreview(true);
      let t = (cur == null ? 'This week (' + WK.ddMMM(S.weekStart) + ') is not in the file, so the Week total is left blank. ' : 'Week total ' + (Math.round(cur * 100) / 100) + '%. ') + 'Filled ' + filled.length + ' of ' + n + ' weeks from the file: ' + filled.join(', ') + '.';
      if (missing.length) t += ' Not in the file: ' + missing.join(', ') + '.';
      tmsg(t, missing.length ? 'warn' : 'ok');
    } catch (e) { console.error(e); tmsg('Could not read the file: ' + (e.message || e), 'err'); }
  }
  function inputs() { return { target: S.target, trend: S.trend, daily: S.daily, weekTrucks: S.weekTrucks, weekPct: S.weekPct, weekLabel: S.weekLabel }; }

  function build(keepEdits) {
    try {
      const text = $('wk-csv').value;
      if (!text.trim()) { msg('Upload or paste the raw CSV first.', 'err'); return; }
      S.rows = TDM.parseCSV(text);
      const firstDate = (S.rows.find(r => r[COL.repDate]) || {})[COL.repDate] || '';
      const year = firstDate.slice(0, 4) || String(new Date().getFullYear());
      const prof = TDM.parseProfile($('wk-profile').value, year);
      S.doorsDown = +$('wk-down').value || 0;
      S.weekStart = $('wk-start').value || S.weekStart;
      S.w = WK.build(S.rows, { weekStart: S.weekStart, profile: prof, doorsDown: S.doorsDown });
      if (!keepEdits) { S.edits = { bridge: {} }; S.headTouched = false; }
      renderAfter();
      refreshHeadline();
      const warn = [];
      if (S.w.outside.length) warn.push('The CSV has dates outside the week commencing ' + WK.ddMMM(S.w.weekStart) + ' (' + S.w.outside.join(', ') + '). They are left out - check the week commencing date.');
      if (S.w.tdmOnly) { if (!String(S.weekTrucks).trim()) warn.push('This export only contains TDM rows, so it can\'t count the trucks. Enter the week\'s total trucks in Inputs to work out the weekly TDM %, and the daily TDM % in section 3.'); }
      if ($('wk-profile').value.trim() && !S.w.days.some(d => d.m && d.m.dock)) warn.push('Could not read the dock door profile. Paste it with the Hour column and date headers (e.g. 11/23).');
      S.w.profileWarnings.forEach(x => warn.push(x));
      const st = WK.stats(S.w, WK.effective(S.w, S.edits), inputs());
      msg((warn.length ? warn.join(' ') + ' ' : '') + 'Built ' + (S.weekLabel || 'week') + ': ' + st.tot + ' TDMs over ' + S.w.days.filter(d => d.rows).length + ' days, ' + st.missing + ' with ' + UNBRIDGED_TEXT + '.', warn.length ? 'warn' : 'ok');
      schedulePreview(true);
    } catch (e) { console.error(e); msg(e.message || String(e), 'err'); }
  }

  function renderAfter() {
    const w = S.w; const eff = WK.effective(w, S.edits); const st = WK.stats(w, eff, inputs());
    let h = '<h4>3. Daily TDM %</h4><label>Upload the dashboard Excel ("OTD and TDM by Region, Country and Site (Daily)")</label><input type="file" id="wk-xlsx" accept=".xlsx"><div id="wk-xmsg"></div><div class="wk-hint">This fills the TDM % for each day. You can still type over any figure.' + (w.tdmOnly ? '' : ' Left empty, it is worked out from the CSV.') + '</div>';
    h += '<table class="wk-edit"><tr><th>Day</th><th>TDMs</th><th>TDM %</th></tr>';
    st.days.forEach(d => { h += '<tr><td><b>' + esc(d.label) + '</b></td><td>' + d.tdm + '</td><td><input type="text" data-dp="' + d.date + '" placeholder="' + (d.calc == null ? 'enter' : (Math.round(d.calc * 100) / 100)) + '"></td></tr>'; });
    h += '</table>';
    h += '<h4>4. Headline (use **text** for bold)</h4><textarea id="wk-head" rows="6"></textarea><div style="margin-top:6px"><button type="button" id="wk-regen">Reset headline to auto text</button></div>';
    h += '<h4>5. Bridges (edit any text - clear it to send back to ' + UNBRIDGED_TEXT + ')</h4><table class="wk-edit"><tr><th>Day</th><th>VRID / lane</th><th>SDT</th><th>Source</th><th style="width:55%">Bridge</th></tr>';
    const src = { direct: 'OTD', inherited: 'Same hour', carry: 'Carry-over', none: '-', edited: 'Edited' };
    eff.forEach(x => { h += '<tr><td>' + esc(x.dayLabel) + '</td><td><b>' + esc(x.vrid) + '</b><br>' + esc(x.lane) + '</td><td>' + esc(x.time) + '</td><td data-src="' + esc(x.vrid) + '">' + (x.reason === 'MISSING' ? '-' : src[x.kind]) + '</td><td><textarea data-bridge="' + esc(x.vrid) + '"></textarea></td></tr>'; });
    h += '</table>';
    setHTML($('wk-after'), h);
    $('wk-xlsx').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (f) loadDashboard(f); });
    panel.querySelectorAll('input[data-dp]').forEach(inp => { const d = inp.getAttribute('data-dp'); inp.value = S.daily[d] || ''; inp.addEventListener('input', () => { S.daily[d] = inp.value; save('daily', S.daily); refreshHeadline(); schedulePreview(); }); });
    panel.querySelectorAll('textarea[data-bridge]').forEach(ta => {
      const v = ta.getAttribute('data-bridge'); const x = eff.find(y => y.vrid === v); ta.value = S.edits.bridge[v] != null ? S.edits.bridge[v] : (x.bridge || '');
      ta.addEventListener('input', () => { S.edits.bridge[v] = ta.value; updateSources(); refreshHeadline(); schedulePreview(); });
    });
    $('wk-head').addEventListener('input', e => { S.headline = e.target.value; S.headTouched = true; schedulePreview(); });
    $('wk-regen').addEventListener('click', () => { S.headTouched = false; refreshHeadline(); schedulePreview(); });
  }
  function updateSources() {
    const eff = WK.effective(S.w, S.edits); const src = { direct: 'OTD', inherited: 'Same hour', carry: 'Carry-over', none: '-', edited: 'Edited' };
    panel.querySelectorAll('td[data-src]').forEach(c => { const x = eff.find(y => y.vrid === c.getAttribute('data-src')); if (x) c.textContent = x.reason === 'MISSING' ? '-' : src[x.kind]; });
  }
  function refreshHeadline() {
    if (!S.w || S.headTouched) return;
    S.headline = WK.defaultHeadline(S.w, WK.stats(S.w, WK.effective(S.w, S.edits), inputs()), S.weekLabel);
    const el = panel && panel.querySelector('#wk-head'); if (el) el.value = S.headline;
  }

  function reportHTML() {
    if (!S.w) return '';
    return WK.render(S.w, WK.effective(S.w, S.edits), Object.assign(inputs(), { headline: S.headline }));
  }
  function schedulePreview(now) {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => { if (S.w) setHTML($('wk-preview'), reportHTML()); }, now ? 0 : 250);
  }

  async function copyReport() {
    if (!S.w) { msg('Build the report first.', 'err'); return; }
    const html = reportHTML();
    const plain = $('wk-preview').innerText || '';
    try {
      if (typeof GM_setClipboard === 'function') { GM_setClipboard(html, { type: 'html', mimetype: 'text/html' }); msg('Copied. Click into the Outlook message body and press Ctrl+V.', 'ok'); return; }
    } catch (e) { console.warn('[WK TDM] GM_setClipboard failed', e); }
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
        msg('Copied. Click into the Outlook message body and press Ctrl+V.', 'ok'); return;
      }
    } catch (e) { console.warn('[WK TDM] navigator.clipboard failed', e); }
    try {
      const onCopy = ev => { ev.clipboardData.setData('text/html', html); ev.clipboardData.setData('text/plain', plain); ev.preventDefault(); };
      document.addEventListener('copy', onCopy, { once: true });
      const ok = document.execCommand('copy');
      msg(ok ? 'Copied. Click into the Outlook message body and press Ctrl+V.' : 'Copy was blocked by the browser. Use Download HTML instead.', ok ? 'ok' : 'err');
    } catch (e) { msg('Copy failed: ' + e.message + '. Use Download HTML instead.', 'err'); }
  }
  function downloadReport() {
    if (!S.w) { msg('Build the report first.', 'err'); return; }
    const name = SITE + ' Weekly TDM Deep Dive ' + (S.weekLabel || '');
    const doc = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(name) + '</title></head><body style="margin:0;padding:16px;background:#ffffff;">' + reportHTML() + '</body></html>';
    const url = URL.createObjectURL(new Blob([doc], { type: 'text/html;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'TDM_Weekly_Deep_Dive_' + SITE + '_' + (S.weekLabel || 'week') + '.html';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  return { core: TDM, wk: WK, mount: container => openPanel(container) };
})();


  /* =====================================================================
     MODULE: DXW3 Near Misses (Safety > Austin narratives) - new in v1.4.0
     Builds the Austin title + narrative as plain text. Nothing is emailed,
     so it copies plain text (Austin text boxes don't take formatting).
     ===================================================================== */
  const NEARMISS_MODULE = (function () {
    'use strict';
    const N = CONFIG.nearMiss;
    const store = hubStore('nm_');

    // Each issue: title wording, how the breach is described, root-cause wording, what the driver was spoken to about.
    // Edit wording here once for everyone.
    const ISSUES = [
      { id: 'hazard',   label: 'Not using hazard lights',
        title: 'Hazard Lights Not In Use',
        breach: 'failing to have their hazard lights activated whilst in the yard',
        root: 'failed to activate hazard lights whilst operating in the yard',
        talk: 'hazard light requirements' },
      { id: 'seatbelt', label: 'No seatbelt',
        title: 'No Seatbelt Worn',
        breach: 'not wearing a seatbelt whilst driving in the yard',
        root: 'failed to wear a seatbelt whilst driving in the yard',
        talk: 'seatbelt requirements' },
      { id: 'speed',    label: 'Speeding',
        title: 'Speeding',
        breach: 'driving above the site\'s yard speed limit',
        root: 'drove above the site\'s yard speed limit',
        talk: 'the yard speed limit' },
      { id: 'hivis',    label: 'No Hi-Vis',
        title: 'No Hi-Vis Worn',
        breach: 'not wearing a hi-vis vest whilst out of their vehicle in the yard',
        root: 'failed to wear a hi-vis vest whilst out of their vehicle in the yard',
        talk: 'hi-vis PPE requirements' },
      { id: 'shoes',    label: 'No Safety Shoes',
        title: 'No Safety Footwear Worn',
        breach: 'not wearing safety footwear whilst out of their vehicle in the yard',
        root: 'failed to wear safety footwear whilst out of their vehicle in the yard',
        talk: 'safety footwear PPE requirements' },
      { id: 'language', label: 'Aggressive language',
        title: 'Aggressive Language Towards Site Staff',
        breach: 'using aggressive language towards site staff',
        root: 'used aggressive language towards site staff',
        talk: 'the site\'s expected standards of behaviour' },
      { id: 'ignore',   label: 'Ignoring safety instructions',
        title: 'Ignoring Safety Instructions',
        breach: 'ignoring safety instructions given by site staff',
        root: 'ignored safety instructions given by site staff',
        talk: 'following safety instructions given by site staff' },
      { id: '5s',       label: 'Not parked in 5S',
        title: 'Vehicle Not Parked in Designated Parking Space',
        breach: 'not parking their vehicle in the designated parking spaces',
        root: 'failed to park in the designated parking spaces',
        talk: 'the designated parking requirements' },
      { id: 'reverse',  label: 'Not reverse parked',
        title: 'Vehicle Not Reverse Parked',
        breach: 'not reverse parking their vehicle into the parking space',
        root: 'failed to reverse park their vehicle',
        talk: 'reverse parking requirements' },
      { id: 'overtake', label: 'Overtaking',
        title: 'Overtaking in the Yard',
        breach: 'overtaking another vehicle in the yard',
        root: 'overtook another vehicle in the yard',
        talk: 'the no-overtaking rule' }
    ];
    const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
    const ORDER = ['firstly', 'secondly', 'thirdly', 'fourthly', 'fifthly', 'sixthly', 'seventhly', 'eighthly', 'ninthly', 'tenthly'];

    function ukDate(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(iso || ''); }
    function todayIso() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
    function listAnd(a) { return a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
    function or(v, d) { v = String(v == null ? '' : v).trim(); return v || d; }

    // Pure function: inputs -> { title, narrative }. Order of issues = order they were ticked.
    function narrative(o) {
      const iss = (o.issues || []).map(id => ISSUES.find(x => x.id === id)).filter(Boolean);
      const site = N.SITE, loc = or(o.location, 'Outbound Yard'), who = or(o.person, N.DEFAULT_PERSON);
      const title = site + ' - ' + loc + ' - Near Miss (' + (iss.length ? iss.map(x => x.title).join(' / ') : '[select an issue]') + ')';
      let breach;
      if (!iss.length) breach = 'failed to comply with the site\'s ' + N.RULES_LINE + '.';
      else if (iss.length === 1) breach = 'failed to comply with the site\'s ' + N.RULES_LINE + ' by ' + iss[0].breach + '.';
      else {
        const parts = iss.map((x, i) => (i === iss.length - 1 ? 'and ' + (iss.length > 2 ? 'finally' : ORDER[i]) : ORDER[i]) + ' by ' + x.breach);
        breach = 'failed to comply with the site\'s ' + N.RULES_LINE + ' in ' + (WORDS[iss.length] || iss.length) + ' ways; ' +
          (iss.length === 2 ? parts[0] + ', ' + parts[1] : parts.slice(0, -1).join(', ') + ', ' + parts[parts.length - 1]) + '.';
      }
      const observer = or(o.observer, 'TOM Lead');
      const an = /^[aeiou]/i.test(observer) ? 'An' : 'A';
      const informed = or(o.informed, 'TAM');
      const s = [];
      s.push('On ' + or(ukDate(o.date), '[date]') + ' at ' + or(o.time, '[time]') + ' a ' + who + ' was operating in ' + site + '\'s ' + loc + '.');
      s.push('Upon arriving in the ' + (/yard/i.test(loc) ? 'yard' : loc.toLowerCase()) + ', the driver ' + breach);
      s.push(an + ' ' + observer + ' in the area observed the breach and immediately challenged the driver, informing the relevant manager.');
      if (o.extra && String(o.extra).trim()) s.push(String(o.extra).trim().replace(/([^.!?])$/, '$1.'));
      s.push('The weather conditions at the time were: ' + or(o.weather, 'Fine') + ' and visibility was ' + or(o.visibility, 'Good') + '.');
      s.push('VRID: ' + or(o.vrid, 'N/A') + ' - CARRIER: ' + or(o.carrier, 'N/A') + ' - VEHICLE TYPE: ' + or(o.vehicle, 'Van') + ' - REG: ' + or(o.reg, 'N/A').toUpperCase() + '.');
      s.push('Resulting damage: ' + or(o.damage, 'NONE') + '.');
      s.push('Root cause: ' + who + ' ' + (iss.length ? listAnd(iss.map(x => x.root)) : 'failed to comply with site rules') + ', failing to adhere to ' + site + '\'s ' + N.RULES_LINE + '.');
      const talk = iss.map(x => x.talk).concat(['yard safety rules']);
      let act = 'Immediate Actions Taken: Driver was challenged and spoken to regarding ' + listAnd(talk) + '. ' + N.ESCALATION_LINE.replace('{DSP}', N.CARRIER_DSP);
      if (o.actions && String(o.actions).trim()) act += ' ' + String(o.actions).trim().replace(/([^.!?])$/, '$1.');
      act += ' ' + observer + ' informed the ' + informed + ' of the incident.';
      s.push(act);
      s.push('Case entered into Austin by ' + or(o.enteredBy, N.ENTERED_BY) + ' on ' + or(ukDate(o.entered), '[date]') + '.');
      return { title, narrative: s.join(' ') };
    }

    let panel = null; let picked = [];
    const css = `
#nm-panel{position:absolute;top:0;right:0;bottom:0;left:0;background:#fff;display:flex;flex-direction:column;font:13px Segoe UI,Arial,sans-serif;color:#1f2937}
#nm-panel *{box-sizing:border-box}
#nm-panel .nm-top{display:flex;align-items:center;gap:8px;padding:10px 14px;background:#fde68a;border-bottom:3px solid #b45309}
#nm-panel .nm-top b{flex:1;font-size:15px}
#nm-panel button{font:13px Segoe UI,Arial,sans-serif;padding:6px 12px;border:1px solid #b45309;background:#fff;color:#1f2937;border-radius:4px;cursor:pointer}
#nm-panel button.nm-primary{background:#fde68a;font-weight:600}
#nm-panel .nm-body{flex:1;display:flex;min-height:0}
#nm-panel .nm-left{width:46%;overflow:auto;padding:12px 14px;border-right:1px solid #d1d5db}
#nm-panel .nm-right{width:54%;overflow:auto;padding:12px 14px;background:#f9fafb}
#nm-panel h4{margin:14px 0 6px;padding:5px 8px;background:#fef3c7;border-left:5px solid #b45309;font-size:13px}
#nm-panel label{display:block;margin:6px 0 2px;font-weight:600;font-size:12px}
#nm-panel input[type=text],#nm-panel input[type=date],#nm-panel input[type=time],#nm-panel select,#nm-panel textarea{width:100%;font:12px Segoe UI,Arial,sans-serif;padding:5px;border:1px solid #9ca3af;border-radius:3px;color:#1f2937;background:#fff}
#nm-panel .nm-row{display:flex;gap:8px}
#nm-panel .nm-row>div{flex:1;min-width:0}
#nm-panel .nm-issues{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px}
#nm-panel .nm-issues label{font-weight:400;margin:0;display:flex;align-items:center;gap:6px;padding:4px 6px;border:1px solid #e5e7eb;border-radius:4px;cursor:pointer}
#nm-panel .nm-issues label.on{background:#fee2e2;border-color:#b91c1c}
#nm-panel .nm-out{background:#fff;border:1px solid #d1d5db;border-radius:4px;padding:10px;white-space:pre-wrap;line-height:1.5}
#nm-panel .nm-hint{font-size:11px;color:#4b5563;margin:2px 0}
#nm-panel .nm-msg{margin:8px 0;padding:6px 8px;border-radius:3px;font-size:12px}`;

    function addStyle() {
      if (document.getElementById('nm-style')) return;
      const st = document.createElement('style'); st.id = 'nm-style'; st.textContent = css;
      (document.head || document.documentElement).appendChild(st);
    }
    const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const opts = (list, sel) => list.map(v => '<option' + (v === sel ? ' selected' : '') + '>' + esc(v) + '</option>').join('');

    function read() {
      const q = id => panel.querySelector('#' + id).value;
      return { date: q('nm-date'), time: q('nm-time'), location: q('nm-loc'), person: q('nm-person'), issues: picked.slice(),
        observer: q('nm-obs'), informed: q('nm-inf'), weather: q('nm-weather'), visibility: q('nm-vis'),
        vrid: q('nm-vrid'), carrier: q('nm-carrier'), vehicle: q('nm-vehicle'), reg: q('nm-reg'), damage: q('nm-damage'),
        extra: q('nm-extra'), actions: q('nm-actions'), enteredBy: q('nm-by'), entered: q('nm-entered') };
    }
    function msg(t, bad) {
      const el = panel.querySelector('#nm-msg');
      if (!t) { setHTML(el, ''); return; }
      setHTML(el, '<div class="nm-msg" style="background:' + (bad ? '#fee2e2;color:#991b1b' : '#dcfce7;color:#166534') + ';"></div>');
      el.firstChild.textContent = t;
    }
    function refresh() {
      const o = read();
      const r = narrative(o);
      panel.querySelector('#nm-title-out').textContent = r.title;
      panel.querySelector('#nm-text-out').textContent = r.narrative;
      const miss = [];
      if (!o.date) miss.push('date'); if (!o.time) miss.push('time'); if (!picked.length) miss.push('at least one issue');
      msg(miss.length ? 'Still needed: ' + miss.join(', ') + '.' : '', true);
      ['loc', 'person', 'obs', 'inf', 'by'].forEach(k => store.set(k, panel.querySelector('#nm-' + k).value));
    }
    function copyText(text, what) {
      const done = ok => msg(ok ? what + ' copied - paste it into Austin with Ctrl+V.' : 'Copy failed - select the text in the preview and press Ctrl+C.', !ok);
      try { if (typeof GM_setClipboard === 'function') { GM_setClipboard(text, { type: 'text', mimetype: 'text/plain' }); done(true); return; } } catch (e) { /* fall through */ }
      try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); return; } } catch (e) { /* fall through */ }
      done(false);
    }

    function mount(container) {
      addStyle();
      panel = document.createElement('div'); panel.id = 'nm-panel';
      const inp = (id, label, val, ph, type) => '<div><label>' + label + '</label><input type="' + (type || 'text') + '" id="' + id + '" value="' + esc(val || '') + '" placeholder="' + esc(ph || '') + '"></div>';
      const sel = (id, label, list, val) => '<div><label>' + label + '</label><select id="' + id + '">' + opts(list, val) + '</select></div>';
      setHTML(panel, `
<div class="nm-top"><b>\uD83E\uDDBA ${esc(N.SITE)} ${esc(N.CARRIER_DSP)} Near Miss - Austin narrative</b>
  <button type="button" id="nm-copy-title">\uD83D\uDCCB Copy title</button>
  <button type="button" id="nm-copy-text" class="nm-primary">\uD83D\uDCCB Copy narrative</button>
  <button type="button" id="nm-reset">New near miss</button></div>
<div class="nm-body">
 <div class="nm-left">
  <h4>1. When &amp; where</h4>
  <div class="nm-row">${inp('nm-date', 'Date', '', '', 'date')}${inp('nm-time', 'Time', '', '', 'time')}</div>
  <div class="nm-row">${sel('nm-loc', 'Location', N.LOCATIONS, store.get('loc', N.LOCATIONS[0]))}${inp('nm-person', 'Who', store.get('person', N.DEFAULT_PERSON))}</div>
  <h4>2. Issues (tick in the order you want them written)</h4>
  <div class="nm-issues" id="nm-issues">${ISSUES.map(x => '<label data-id="' + x.id + '"><input type="checkbox" value="' + x.id + '"> ' + esc(x.label) + '</label>').join('')}</div>
  <h4>3. Response</h4>
  <div class="nm-row">${sel('nm-obs', 'Observed / challenged by', N.OBSERVERS, store.get('obs', N.OBSERVERS[0]))}${sel('nm-inf', 'Informed', N.INFORMED, store.get('inf', N.INFORMED[0]))}</div>
  <label>Extra detail on what happened (optional)</label><textarea id="nm-extra" rows="2" placeholder="e.g. The driver was parked across the walkway next to door 12."></textarea>
  <label>Extra actions taken (optional)</label><textarea id="nm-actions" rows="2" placeholder="e.g. Driver's badge details passed to the DSP."></textarea>
  <h4>4. Conditions &amp; vehicle</h4>
  <div class="nm-row">${sel('nm-weather', 'Weather', N.WEATHER, N.WEATHER[0])}${sel('nm-vis', 'Visibility', N.VISIBILITY, N.VISIBILITY[0])}</div>
  <div class="nm-row">${inp('nm-vrid', 'VRID', 'N/A')}${inp('nm-carrier', 'Carrier', 'N/A')}</div>
  <div class="nm-row">${inp('nm-vehicle', 'Vehicle type', 'Van')}${inp('nm-reg', 'Reg', '', 'e.g. LC21 OXZ')}</div>
  ${inp('nm-damage', 'Resulting damage', 'NONE')}
  <h4>5. Austin</h4>
  <div class="nm-row">${inp('nm-by', 'Entered by', store.get('by', N.ENTERED_BY))}${inp('nm-entered', 'Date entered', todayIso(), '', 'date')}</div>
  <div id="nm-msg"></div>
 </div>
 <div class="nm-right">
  <div class="nm-hint">Austin title</div><div class="nm-out" id="nm-title-out" style="font-weight:700;"></div>
  <div class="nm-hint" style="margin-top:12px;">Austin narrative - this is exactly what gets copied</div><div class="nm-out" id="nm-text-out"></div>
 </div>
</div>`);
      container.appendChild(panel);
      panel.querySelectorAll('input,select,textarea').forEach(el => { el.addEventListener('input', refresh); el.addEventListener('change', refresh); });
      panel.querySelectorAll('#nm-issues input').forEach(cb => cb.addEventListener('change', () => {
        picked = picked.filter(x => x !== cb.value); if (cb.checked) picked.push(cb.value);
        cb.parentNode.className = cb.checked ? 'on' : ''; refresh();
      }));
      panel.querySelector('#nm-copy-title').addEventListener('click', () => copyText(narrative(read()).title, 'Title'));
      panel.querySelector('#nm-copy-text').addEventListener('click', () => copyText(narrative(read()).narrative, 'Narrative'));
      panel.querySelector('#nm-reset').addEventListener('click', () => {
        ['nm-date', 'nm-time', 'nm-reg', 'nm-extra', 'nm-actions'].forEach(id => { panel.querySelector('#' + id).value = ''; });
        panel.querySelector('#nm-vrid').value = 'N/A'; panel.querySelector('#nm-carrier').value = 'N/A'; panel.querySelector('#nm-vehicle').value = 'Van'; panel.querySelector('#nm-damage').value = 'NONE';
        panel.querySelector('#nm-weather').value = N.WEATHER[0]; panel.querySelector('#nm-vis').value = N.VISIBILITY[0];
        panel.querySelector('#nm-entered').value = todayIso();
        picked = []; panel.querySelectorAll('#nm-issues input').forEach(cb => { cb.checked = false; cb.parentNode.className = ''; });
        refresh();
      });
      refresh();
    }
    return { narrative, ISSUES, mount };
  })();

  /* =====================================================================
     REPORT REGISTRY - add a report by adding one entry here
     mount(container) is called once; the report then stays alive in the
     session, so its inputs and build survive switching between reports.
     ===================================================================== */
  // sections = the sub-section headings shown inside each pillar, in order.
  // Add a heading here and it appears in that pillar (with "No reports yet" until a report uses it).
  const PILLARS = [
    { id: 'Safety',   icon: '\uD83E\uDDBA', colour: '#fde68a', line: '#b45309', sections: ['Austin narratives'] },
    { id: 'Customer', icon: '\uD83D\uDCE6', colour: '#bfdbfe', line: '#2563eb', sections: ['Daily reports', 'Weekly reports'] },
    { id: 'Cost',     icon: '\uD83D\uDCB7', colour: '#bbf7d0', line: '#15803d', sections: ['Daily reports', 'Weekly reports'] }
  ];
  const REPORTS = [
    { pillar: 'Safety', section: 'Austin narratives', id: 'nm_dxw3', name: 'DXW3 Near Misses', icon: '\u26A0\uFE0F',
      description: 'Tick the issues and fill in the details to get the Austin title and narrative for a DXW3 driver near miss.',
      mount: container => NEARMISS_MODULE.mount(container) },
    { pillar: 'Customer', section: 'Daily reports', id: 'otd', name: 'Daily OTD', icon: '\uD83D\uDCCA',
      description: 'Paste the D-1 OTD bridge and get the email-ready daily OTD report.',
      mount: container => OTD_MODULE.mount(container) },
    { pillar: 'Customer', section: 'Daily reports', id: 'tdm', name: 'TDM Daily Deep Dive', icon: '\uD83D\uDE9A',
      description: 'Build the True Dock Miss deep dive from the RTT raw export and dock door profile.',
      mount: container => TDM_MODULE.mount(container) },
    { pillar: 'Customer', section: 'Weekly reports', id: 'otdw', name: 'Weekly OTD', icon: '\uD83D\uDCC8',
      description: 'Paste the weekly OTD bridge plus weekly and daily OTD SC (Carrier Excluded) % for the email-ready weekly report.',
      mount: container => OTDW_MODULE.mount(container) },
    { pillar: 'Customer', section: 'Weekly reports', id: 'tdmw', name: 'TDM Weekly Deep Dive', icon: '\uD83D\uDE9B',
      description: 'Build the weekly True Dock Miss deep dive from the week\'s RTT raw export, dock door profile and TDM % trend.',
      mount: container => TDMW_MODULE.mount(container) }
  ];

  /* =====================================================================
     HUB UI
     ===================================================================== */
  const hub = hubStore('hub_');
  const INK = '#1f2937';
  let shell = null, view = null, crumbs = null, backBtn = null, homeBtn = null;
  const mounted = {};          // report id -> container (kept for the session)
  let current = { page: 'home' };

  const hubCss = `
#tomhub-panel{position:fixed;top:0;right:0;bottom:0;width:min(1240px,99vw);background:#fff;z-index:2147483647;box-shadow:-4px 0 18px rgba(0,0,0,.25);font:13px Segoe UI,Arial,sans-serif;color:#1f2937;display:flex;flex-direction:column}
#tomhub-panel .th-bar{position:relative;z-index:5;flex:0 0 auto;display:flex;align-items:center;gap:8px;padding:8px 12px;background:#bfdbfe;border-bottom:3px solid #2563eb}
#tomhub-panel .th-bar button{font:13px Segoe UI,Arial,sans-serif;padding:5px 10px;border:1px solid #2563eb;background:#fff;color:#1f2937;border-radius:4px;cursor:pointer}
#tomhub-panel .th-crumbs{flex:1;font-weight:600}
#tomhub-panel .th-crumbs a{color:#1d4ed8;cursor:pointer;text-decoration:underline}
#tomhub-panel .th-view{flex:1 1 auto;position:relative;z-index:1;min-height:0;overflow:hidden;contain:layout paint}
#tomhub-panel .th-page{position:absolute;inset:0;overflow:auto;padding:24px}
#tomhub-panel .th-tiles{display:flex;gap:18px;flex-wrap:wrap}
#tomhub-panel .th-tile{flex:1;min-width:220px;padding:28px 20px;border-radius:8px;cursor:pointer;text-align:center;color:#1f2937}
#tomhub-panel .th-card{border:1px solid #d1d5db;border-left:6px solid #2563eb;border-radius:6px;padding:14px 16px;margin:0 0 12px;cursor:pointer;background:#fff;max-width:720px}
#tomhub-panel .th-card:hover,#tomhub-panel .th-tile:hover{filter:brightness(.96)}
#tomhub-panel .th-wall{position:absolute;top:0;left:0;right:0;min-height:100%;overflow:hidden;font-size:26px;line-height:58px;letter-spacing:22px;word-break:break-all;opacity:.10;pointer-events:none;user-select:none;padding:10px;transform:rotate(-4deg) scale(1.15);transform-origin:center top}
#tomhub-panel .th-home{position:relative;z-index:1}
#tomhub-panel .th-hero{border-radius:12px;padding:22px 24px 0;margin-bottom:20px;background:linear-gradient(135deg,#bfdbfe 0%,#fde68a 55%,#bbf7d0 100%);border:2px solid #2563eb;box-shadow:0 4px 14px rgba(0,0,0,.12);overflow:hidden}
#tomhub-panel .th-road{position:relative;height:42px;margin:16px -24px 0;background:#374151;border-top:3px solid #9ca3af;overflow:hidden}
#tomhub-panel .th-road:after{content:'';position:absolute;left:0;right:0;top:19px;border-top:4px dashed #fde68a}
#tomhub-panel .th-drive{position:absolute;top:2px;font-size:28px;animation:thDrive 9s linear infinite;z-index:1}
#tomhub-panel .th-drive.d2{animation-delay:-3s}
#tomhub-panel .th-drive.d3{animation-delay:-6s}
@keyframes thDrive{from{left:100%}to{left:-60px}}   /* emoji trucks face left, so they drive right-to-left */
#tomhub-panel .th-tile{transition:transform .15s ease,box-shadow .15s ease;box-shadow:0 3px 10px rgba(0,0,0,.10)}
#tomhub-panel .th-tile:hover{transform:translateY(-4px) scale(1.02);box-shadow:0 8px 20px rgba(0,0,0,.18)}
#tomhub-panel .th-sec{max-width:720px;margin:18px 0 10px;padding:6px 10px;font-weight:700;font-size:14px;color:#1f2937}
#tomhub-panel .th-empty{border:1px dashed #9ca3af;border-radius:6px;padding:18px;color:#4b5563;max-width:720px;background:#f9fafb}`;

  function addHubStyle() {
    if (document.getElementById('tomhub-style')) return;
    const st = document.createElement('style'); st.id = 'tomhub-style'; st.textContent = hubCss;
    (document.head || document.documentElement).appendChild(st);
  }
  const hesc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const byId = id => REPORTS.find(r => r.id === id);
  const reportsIn = p => REPORTS.filter(r => r.pillar === p);

  // Inline styles for the hub's Back / Home buttons so a report's own style sheet can never restyle or hide them
  const NAVBTN = 'display:inline-block;position:relative;z-index:6;font:600 13px Segoe UI,Arial,sans-serif;padding:6px 14px;margin:0;' +
    'border:2px solid #2563eb;background:#ffffff;color:#1f2937;border-radius:4px;cursor:pointer;opacity:1;line-height:1.2;';

  function buildShell() {
    addHubStyle();
    shell = document.createElement('div'); shell.id = 'tomhub-panel';
    setHTML(shell, '<div class="th-bar"><button type="button" id="th-back" style="' + NAVBTN + '">\u2190 Back</button><button type="button" id="th-home" style="' + NAVBTN + '">\uD83C\uDFE0 Home</button>' +
      '<div class="th-crumbs" id="th-crumbs"></div><button type="button" id="th-close" title="Close (Esc)">\u2715</button></div><div class="th-view" id="th-view"></div>');
    document.body.appendChild(shell);
    view = shell.querySelector('#th-view'); crumbs = shell.querySelector('#th-crumbs');
    backBtn = shell.querySelector('#th-back'); homeBtn = shell.querySelector('#th-home');
    shell.querySelector('#th-close').addEventListener('click', closeHub);
    homeBtn.addEventListener('click', () => go({ page: 'home' }));
    backBtn.addEventListener('click', () => { if (current.page === 'report') go({ page: 'pillar', pillar: byId(current.id).pillar }); else go({ page: 'home' }); });
    const nav = document.createElement('div'); nav.className = 'th-page'; nav.id = 'th-nav'; view.appendChild(nav);
  }

  function showOnly(el) { [...view.children].forEach(c => { c.style.display = c === el ? 'block' : 'none'; }); view.scrollTop = 0; view.scrollLeft = 0; shell.scrollTop = 0; }

  function setCrumbs(parts) {
    setHTML(crumbs, parts.map((p, i) => i < parts.length - 1 ? '<a data-i="' + i + '">' + hesc(p.label) + '</a>' : hesc(p.label)).join(' \u203A '));
    crumbs.querySelectorAll('a').forEach(a => a.addEventListener('click', () => go(parts[+a.dataset.i].to)));
  }

  function go(target) {
    current = target;
    const nav = view.querySelector('#th-nav');
    const home = { label: 'Home', to: { page: 'home' } };
    if (target.page === 'home') {
      backBtn.style.visibility = 'hidden'; homeBtn.style.visibility = 'hidden';
      setCrumbs([home]);
      const last = byId(hub.get('last_report', ''));
      // Truck wallpaper (plain emoji text behind the page - no images, so nothing for Outlook to block)
      const wall = Array(700).fill('\uD83D\uDE9A\uD83D\uDE9B\uD83D\uDCE6').join('');
      const hour = new Date().getHours();
      const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
      const total = REPORTS.length;
      let h = '<div class="th-wall" aria-hidden="true">' + wall + '</div><div class="th-home">';
      h += '<div class="th-hero"><div style="font-size:30px;font-weight:800;color:' + INK + ';">\uD83C\uDFE0 ' + hesc(CONFIG.hub.TITLE) + '</div>' +
        '<div style="color:' + INK + ';margin-top:4px;font-size:14px;">' + hello + '! ' + total + ' report' + (total === 1 ? '' : 's') + ' ready to build. Pick a pillar to get going.</div>' +
        '<div class="th-road"><span class="th-drive">\uD83D\uDE9A</span><span class="th-drive d2">\uD83D\uDE9B</span><span class="th-drive d3">\uD83D\uDE9A</span></div></div>';
      if (last) h += '<div style="margin-bottom:18px;"><button type="button" id="th-reopen" style="font:600 13px Segoe UI,Arial,sans-serif;padding:8px 14px;border:1px solid #2563eb;background:#dbeafe;color:#1f2937;border-radius:4px;cursor:pointer;">\u21BB Reopen last report: ' + hesc(last.name) + '</button></div>';
      h += '<div class="th-tiles">' + PILLARS.map(p => {
        const n = reportsIn(p.id).length;
        return '<div class="th-tile" data-p="' + p.id + '" style="background:' + p.colour + ';border-bottom:5px solid ' + p.line + ';"><div style="font-size:44px;">' + p.icon + '</div><div style="font-size:20px;font-weight:700;margin-top:6px;">' + p.id + '</div><div style="margin-top:4px;">' + n + ' report' + (n === 1 ? '' : 's') + '</div></div>';
      }).join('') + '</div></div>';
      setHTML(nav, h);
      nav.querySelectorAll('.th-tile').forEach(t => t.addEventListener('click', () => go({ page: 'pillar', pillar: t.dataset.p })));
      const ro = nav.querySelector('#th-reopen'); if (ro) ro.addEventListener('click', () => go({ page: 'report', id: last.id }));
      showOnly(nav);
    } else if (target.page === 'pillar') {
      backBtn.style.visibility = 'visible'; homeBtn.style.visibility = 'visible';
      const p = PILLARS.find(x => x.id === target.pillar);
      setCrumbs([home, { label: p.id }]);
      const list = reportsIn(p.id);
      let h = '<h2 style="margin:0 0 16px;color:' + INK + ';">' + p.icon + ' ' + p.id + '</h2>';
      const card = r => '<div class="th-card" data-r="' + r.id + '" style="border-left-color:' + p.line + ';"><div style="font-size:15px;font-weight:700;">' + (r.icon || '') + ' ' + hesc(r.name) + '</div><div style="color:#4b5563;margin-top:4px;">' + hesc(r.description) + '</div></div>';
      const empty = '<div class="th-empty"><b>No reports yet</b><br>Reports for this section will appear here when they are added.</div>';
      const secs = (p.sections || []).slice();
      list.forEach(r => { const s = r.section || 'Other reports'; if (secs.indexOf(s) < 0) secs.push(s); });
      if (!secs.length) h += empty;
      secs.forEach(s => {
        const inSec = list.filter(r => (r.section || 'Other reports') === s);
        h += '<div class="th-sec" style="background:' + p.colour + ';border-left:5px solid ' + p.line + ';">' + hesc(s) + ' <span style="font-weight:400;">(' + inSec.length + ')</span></div>';
        h += inSec.length ? inSec.map(card).join('') : empty;
      });
      setHTML(nav, h);
      nav.querySelectorAll('.th-card').forEach(c => c.addEventListener('click', () => go({ page: 'report', id: c.dataset.r })));
      showOnly(nav);
    } else if (target.page === 'report') {
      const r = byId(target.id); if (!r) { go({ page: 'home' }); return; }
      backBtn.style.visibility = 'visible'; homeBtn.style.visibility = 'visible';
      setCrumbs([home, { label: r.pillar, to: { page: 'pillar', pillar: r.pillar } }].concat(r.section ? [{ label: r.section, to: { page: 'pillar', pillar: r.pillar } }] : [], [{ label: r.name }]));
      hub.set('last_report', r.id);
      if (!mounted[r.id]) {
        const box = document.createElement('div');
        box.style.cssText = 'position:absolute;top:0;right:0;bottom:0;left:0;';
        view.appendChild(box); mounted[r.id] = box;
        try { r.mount(box); } catch (e) { console.error(e); box.textContent = 'Could not open ' + r.name + ': ' + (e.message || e); }
      }
      showOnly(mounted[r.id]);
    }
  }

  function openHub() {
    if (!shell || !document.body.contains(shell)) { shell = null; Object.keys(mounted).forEach(k => delete mounted[k]); buildShell(); go({ page: 'home' }); }
    shell.style.display = 'flex';
  }
  function closeHub() { if (shell) shell.style.display = 'none'; }
  function toggleHub() { if (shell && shell.style.display !== 'none' && document.body.contains(shell)) closeHub(); else openHub(); }

  document.addEventListener('keydown', e => { if (e.key === 'Escape' && shell && shell.style.display !== 'none') closeHub(); }, true);

  function addFab() {
    if (!document.body || document.getElementById('tomhub-fab')) return;
    const b = document.createElement('button'); b.id = 'tomhub-fab'; b.type = 'button';
    b.textContent = '\uD83C\uDFE0 TOM Hub';
    // Inline styles so the button is positioned and coloured even if the page strips the style sheet
    b.style.cssText = 'position:fixed !important;right:20px !important;bottom:20px !important;z-index:2147483646 !important;' +
      'padding:10px 16px;border-radius:22px;border:2px solid #2563eb;background:#bfdbfe;color:#1f2937;' +
      'font:600 13px Segoe UI,Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.35);cursor:pointer;display:block;';
    b.addEventListener('click', toggleHub);
    document.body.appendChild(b);
  }

  if (typeof GM_registerMenuCommand === 'function') GM_registerMenuCommand('\uD83C\uDFE0 Open SXW2 TOM Hub', openHub);
  if (document.body) addFab(); else window.addEventListener('DOMContentLoaded', addFab);
  // Outlook redraws the page as you move around, which can remove the button. Put it back if it goes.
  setInterval(addFab, 2000);
})();
