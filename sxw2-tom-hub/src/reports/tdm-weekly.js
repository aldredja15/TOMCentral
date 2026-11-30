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

