/**
 * Bills Checklist
 * Bills and monthly paid ticks stay in localStorage (bills-checklist.v1).
 *
 * Share / import fragment:
 *   #import=<base64url of UTF-8 JSON>
 * JSON is an array of
 *   {bill, amount, due, payFrom, who, category}
 * Paid ticks are not part of the link.
 * Decoder accepts missing "=", "-" and "_", and standard "+" and "/".
 *
 * Household sync uses the public Supabase publishable key. The server
 * decides who may join; this file does not keep an email allow-list.
 */
var supabaseCreateClient = null;
try {
  var supabaseMod = await import('https://esm.sh/@supabase/supabase-js@2');
  supabaseCreateClient = supabaseMod.createClient || (supabaseMod.default && supabaseMod.default.createClient) || null;
} catch (err) {
  supabaseCreateClient = null;
}

(function () {
  'use strict';

  var KEY = 'bills-checklist.v1';
  var BACKUP_KEY = 'bills-checklist.device-backup';
  var SUPABASE_URL = 'https://psaoonykuwbhoqiwotbx.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_CiMokkQiftrM-wuot_whWg_tNFKyLZm';
  var supabase = null;
  if (supabaseCreateClient) {
    try {
      supabase = supabaseCreateClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: true, detectSessionInUrl: true, autoRefreshToken: true }
      });
    } catch (err) {
      supabase = null;
    }
  }
  var WHO = ['Brody', 'Catherine', 'Joint'];
  var CATEGORIES = [
    'Housing',
    'Utilities',
    'Insurance',
    'Vehicle',
    'Debt',
    'Subscriptions',
    'Kids',
    'Pets',
    'Other'
  ];
  var MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  var RING_C = 2 * Math.PI * 28;
  var DEMO = [
    { bill: 'Example Rent', amount: 1500, due: '1st', payFrom: 'Example joint', who: 'Joint', category: 'Housing' },
    { bill: 'Example Hydro', amount: 142.37, due: '~16th', payFrom: 'Example chequing', who: 'Brody', category: 'Utilities' },
    { bill: 'Example Car Insurance', amount: 189.5, due: 'Biweekly Tue', payFrom: 'Example card', who: 'Catherine', category: 'Insurance' },
    { bill: 'Example Streaming', amount: 16.99, due: '8th', payFrom: 'Example joint', who: 'Joint', category: 'Subscriptions' },
    { bill: 'Example Pet Food', amount: 64, due: '22nd', payFrom: 'Example chequing', who: 'Brody', category: 'Pets' }
  ];
  var CHIPS = [
    { id: 'all', label: 'All' },
    { id: 'Brody', label: 'Brody' },
    { id: 'Catherine', label: 'Catherine' },
    { id: 'Joint', label: 'Joint' },
    { id: 'unpaid', label: 'Unpaid' },
    { id: 'due', label: 'Due soon' },
    { id: 'paid', label: 'Paid' }
  ];
  var TAB_KEY = 'bills-checklist.tab';
  var BANNER_KEY = 'bills-checklist.banner';
  var RECAP_KEY = 'bills-checklist.recap';
  var PREF_KEY = 'bills-checklist.prefs';
  var TABS = ['home', 'calendar', 'payday', 'debts', 'more'];
  var CYCLES = ['monthly', 'yearly', 'biweekly', 'twice-monthly'];
  var CYCLE_LABEL = { monthly: 'Monthly', yearly: 'Yearly', biweekly: 'Every 2 weeks', 'twice-monthly': 'Twice a month' };
  var WEEKDAY_ABBR = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var MONTH_ABBR = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  var DAY_HEAD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var PRICE_WATCH_DAYS = 45;
  var EMPTY_ART = '<svg viewBox="0 0 160 112" width="160" height="112" aria-hidden="true">' +
    '<rect x="28" y="16" width="104" height="80" rx="18" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.22)"/>' +
    '<circle cx="52" cy="46" r="8" fill="none" stroke="#7ef0d8" stroke-width="2"/>' +
    '<path d="M48.4 46.2 51 48.8 56.2 43.2" fill="none" stroke="#7ef0d8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<rect x="68" y="42" width="46" height="6" rx="3" fill="rgba(255,255,255,0.38)"/>' +
    '<circle cx="52" cy="70" r="8" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>' +
    '<rect x="68" y="66" width="34" height="6" rx="3" fill="rgba(255,255,255,0.18)"/>' +
    '</svg>';

  var state = { bills: [], paid: {}, occ: {}, goals: [], debts: [], settings: defaultSettings() };
  var occCloud = null;
  var cloudEndsOn = false;
  var historyRows = [];
  var dueInfo = new Map();
  var currentTab = 'home';
  var moreSub = null;
  var calView = null;
  var calSel = null;
  var prefs = { paydayAll: false, snowball: false, historyMonth: null };
  var gGen = 0, gReturn = null;
  var gsheet, gBody, gTitle;
  var tabbar, tabInd, bannerEl, recapEl, printEl;
  var rolloverMonth = null;
  var extraTimers = {};
  var filter = 'all';
  var editingId = null;
  var importBusy = false;
  var pending = null;
  var sheetGen = 0;
  var sheetReturn = null;
  var toastTimer = 0;

  var appEl, listEl, filtersEl, formEl, sheetEl, importSheet, modalEl;
  var stillEl, totalEl, paidEl, barFill, ringValue, ringWrap, ringLabel, stillLabel;
  var eyebrow, shareBtn, resetBtn, deleteBtn, sheetTitle, demoFooter;
  var importText, importError, importGen = 0, importReturn = null;
  var authSheet, authEmail, authPassword, authSend, authError, authNote;
  var authGen = 0, authReturn = null;
  var passwordSheet, passwordNew, passwordConfirm, passwordSave, passwordError, changePasswordBtn;
  var passwordGen = 0, passwordReturn = null;
  var signInSettled = false;
  var signInBtn, signedInBox, accountEmail, signOutBtn, uploadLocalBtn, syncNote;
  var modalTitle, modalBody, modalLink, modalCancel, modalAlt, modalOk, modalActions, toastEl;
  var householdId = null;
  var userEmail = '';
  var userId = null;
  var deviceBackup = null;
  var realtimeChannel = null;
  var occChannel = null;
  var remoteMuted = 0;
  var refreshTimer = 0;
  var sessionToken = 0;
  var joinDenied = false;

  function monthKey(date) {
    var d = date || new Date();
    var m = String(d.getMonth() + 1);
    if (m.length < 2) m = '0' + m;
    return d.getFullYear() + '-' + m;
  }

  function monthLabel(date) {
    var d = date || new Date();
    return MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  function reduceMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function uid() {
    if (globalThis.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    var bytes = new Uint8Array(16);
    if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    var hex = '';
    for (var i = 0; i < bytes.length; i++) {
      var h = bytes[i].toString(16);
      hex += h.length < 2 ? '0' + h : h;
    }
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
  }

  function cleanText(value, max) {
    if (value == null || typeof value === 'object') return '';
    return String(value).trim().slice(0, max);
  }

  function roundMoney(n) {
    var sign = n < 0 ? -1 : 1;
    return Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100 * sign;
  }

  function cleanAmount(value) {
    if (typeof value === 'boolean' || value == null || value === '') return null;
    if (typeof value === 'string') value = value.replace(/[$,\s]/g, '');
    var n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 9999999.99) return null;
    return roundMoney(n);
  }

  function formatCAD(value) {
    var n = Number(value);
    if (!Number.isFinite(n)) n = 0;
    var sign = n < 0 ? '-' : '';
    var cents = Math.round((Math.abs(n) + Number.EPSILON) * 100);
    var dollars = Math.floor(cents / 100);
    var rem = String(cents % 100);
    if (rem.length < 2) rem = '0' + rem;
    var body = String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return sign + '$' + body + '.' + rem;
  }

  function matchWho(value) {
    var raw = cleanText(value, 40).toLowerCase();
    if (!raw || raw === 'any' || raw === 'unset' || raw === 'blank') return '';
    for (var i = 0; i < WHO.length; i++) {
      if (WHO[i].toLowerCase() === raw) return WHO[i];
    }
    return '';
  }

  function matchCategory(value) {
    var raw = cleanText(value, 40).toLowerCase();
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].toLowerCase() === raw) return CATEGORIES[i];
    }
    return 'Other';
  }

  function normalizeImported(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('Each entry needs to be a bill.');
    }
    var bill = cleanText(raw.bill, 80);
    if (!bill) throw new Error('Every bill needs a name.');
    var amount = cleanAmount(raw.amount);
    if (amount == null) throw new Error('"' + bill + '" needs a dollar amount.');
    return {
      id: uid(),
      bill: bill,
      amount: amount,
      due: cleanText(raw.due, 60),
      payFrom: cleanText(raw.payFrom, 60),
      who: matchWho(raw.who),
      category: matchCategory(raw.category),
      isSub: raw.isSub === true || raw.isSub === false ? raw.isSub : null,
      cycle: CYCLES.indexOf(raw.cycle) === -1 ? null : raw.cycle,
      anchor: parseISODate(raw.anchor) ? String(raw.anchor).slice(0, 10) : '',
      endsOn: parseISODate(raw.endsOn) ? String(raw.endsOn).slice(0, 10) : '',
      cancelInfo: cleanText(raw.cancelInfo, 300),
      prevAmount: raw.prevAmount == null || !Number.isFinite(Number(raw.prevAmount)) ? null : roundMoney(Number(raw.prevAmount)),
      amountChangedAt: typeof raw.amountChangedAt === 'string' && !isNaN(Date.parse(raw.amountChangedAt)) ? raw.amountChangedAt : null
    };
  }

  function toBase64Url(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = '';
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function fromBase64Url(token) {
    if (typeof token !== 'string') throw new Error('That import link could not be read.');
    var s = token.trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    s = s.replace(/=+$/g, '');
    if (!s || /[^A-Za-z0-9+/]/.test(s)) throw new Error('That import link could not be read.');
    if (s.length % 4 === 1) throw new Error('That import link could not be read.');
    var pad = (4 - (s.length % 4)) % 4;
    while (pad) { s += '='; pad -= 1; }
    var binary;
    try { binary = atob(s); }
    catch (err) { throw new Error('That import link could not be read.'); }
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i) & 255;
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (err2) {
      throw new Error('That import link could not be read.');
    }
  }

  function encodeBills(bills) {
    if (!Array.isArray(bills)) throw new Error('Bills must be a list.');
    var payload = bills.map(function (b) {
      return {
        bill: b.bill,
        amount: b.amount,
        due: b.due,
        payFrom: b.payFrom,
        who: b.who,
        category: b.category
      };
    });
    return toBase64Url(JSON.stringify(payload));
  }

  function decodeBills(token) {
    var text;
    try { text = fromBase64Url(token); }
    catch (err) { throw new Error(err.message || 'That import link could not be read.'); }
    var data;
    try { data = JSON.parse(text); }
    catch (err2) { throw new Error('That import link did not contain a bill list.'); }
    if (!Array.isArray(data)) throw new Error('That import link did not contain a bill list.');
    if (data.length > 200) throw new Error('That list is too long to load here.');
    return data.map(function (item) { return normalizeImported(item); });
  }

  function buildShareUrl(bills, base) {
    var token = encodeBills(bills);
    var root = base == null
      ? (location.origin + location.pathname + location.search)
      : String(base);
    return root + '#import=' + token;
  }

  function dueDay(due) {
    var match = String(due || '').match(/(\d{1,2})/);
    if (!match) return null;
    var n = Number(match[1]);
    if (n < 1 || n > 31) return null;
    return n;
  }

  /* ---------- Date logic (pure functions, no DOM) ---------- */

  function defaultSettings() {
    return { paydayAnchor: '', payAmount: null, payFreq: 14, dueSoon: 3 };
  }

  function dateOnly(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function addDaysTo(d, n) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }

  function dayDiff(a, b) {
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
      Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  }

  function daysInMonthOf(y, m) {
    return new Date(y, m + 1, 0).getDate();
  }

  function parseISODate(value) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value == null ? '' : value));
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null;
    return d;
  }

  function toISODate(d) {
    var mo = String(d.getMonth() + 1);
    var da = String(d.getDate());
    if (mo.length < 2) mo = '0' + mo;
    if (da.length < 2) da = '0' + da;
    return d.getFullYear() + '-' + mo + '-' + da;
  }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  // Turns free text like "15th", "13th & 27th", "End of month", "Every 2nd Fri (next Dec 11, 2026)" into a rule.
  function parseDueRule(due) {
    var low = String(due || '').toLowerCase();
    var rule = { kind: 'none', days: [], weekday: null, anchor: null, monthDay: null };
    var next = /\(\s*next\s+([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\s*\)/.exec(low);
    if (next) {
      var mi = MONTH_ABBR.indexOf(next[1].slice(0, 3));
      if (mi >= 0) {
        var a = new Date(Number(next[3]), mi, Number(next[2]));
        if (a.getMonth() === mi) rule.anchor = a;
      }
    }
    var head = low.replace(/\([^)]*\)/g, ' ');
    var wd = /\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/.exec(head);
    if (wd && /every\s+(2nd|second|other)|bi-?weekly|fortnight/.test(head)) {
      rule.kind = 'biweekly';
      rule.weekday = WEEKDAY_ABBR.indexOf(wd[1]);
      return rule;
    }
    var my = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/.exec(head);
    if (my) rule.monthDay = { m: MONTH_ABBR.indexOf(my[1]), d: Number(my[2]) };
    var days = [];
    var re = /(\d{1,2})/g;
    var hit;
    while ((hit = re.exec(head))) {
      var n = Number(hit[1]);
      if (n >= 1 && n <= 31 && days.indexOf(n) === -1) days.push(n);
    }
    days.sort(function (x, y) { return x - y; });
    if (/end of (the )?month|last day|\beom\b|month-?end/.test(head)) days.push('last');
    if (days.length) {
      rule.kind = 'monthly';
      rule.days = days.slice(0, 3);
    }
    return rule;
  }

  function billCycle(bill) {
    if (bill.cycle && CYCLES.indexOf(bill.cycle) !== -1) return bill.cycle;
    var rule = parseDueRule(bill.due);
    if (rule.kind === 'biweekly') return 'biweekly';
    if (rule.kind === 'monthly' && rule.days.length === 2) return 'twice-monthly';
    return 'monthly';
  }

  function isSubscription(bill) {
    if (bill.isSub === true || bill.isSub === false) return bill.isSub;
    return bill.category === 'Subscriptions';
  }

  // Anchor priority: anchor_date, "(next ...)" in the due text, payday for Friday bills (est.), then first weekday of this month (est.).
  function biweeklyAnchor(bill, ctx) {
    var set = parseISODate(bill.anchor);
    if (set) return { date: set, est: false };
    var rule = parseDueRule(bill.due);
    if (rule.anchor) return { date: rule.anchor, est: false };
    if (rule.weekday == null) return null;
    if (rule.weekday === 5 && ctx.paydayAnchor) {
      var p = ctx.paydayAnchor;
      return { date: addDaysTo(p, (5 - p.getDay() + 7) % 7), est: true };
    }
    var first = new Date(ctx.today.getFullYear(), ctx.today.getMonth(), 1);
    return { date: addDaysTo(first, (rule.weekday - first.getDay() + 7) % 7), est: true };
  }

  function occurrences(bill, fromDate, toDate, ctx) {
    var from = dateOnly(fromDate);
    var to = dateOnly(toDate);
    var out = [];
    var ends = parseISODate(bill.endsOn);
    if (ends && ends < to) to = ends;
    if (to < from) return out;
    var cycle = billCycle(bill);
    var rule = parseDueRule(bill.due);
    if (cycle === 'biweekly') {
      var an = biweeklyAnchor(bill, ctx);
      if (an) {
        var k = Math.ceil(dayDiff(an.date, from) / 14);
        var d = addDaysTo(an.date, k * 14);
        while (d <= to) {
          out.push(d);
          d = addDaysTo(d, 14);
        }
        return out;
      }
    }
    if (cycle === 'yearly') {
      var md = null;
      var set = parseISODate(bill.anchor);
      if (set) md = { m: set.getMonth(), d: set.getDate() };
      else if (rule.monthDay) md = rule.monthDay;
      if (md) {
        for (var y = from.getFullYear(); y <= to.getFullYear(); y++) {
          var yd = new Date(y, md.m, Math.min(md.d, daysInMonthOf(y, md.m)));
          if (yd >= from && yd <= to) out.push(yd);
        }
        return out;
      }
    }
    var days = rule.days;
    if (!days.length) return out;
    var yy = from.getFullYear();
    var mm = from.getMonth();
    var end = to.getFullYear() * 12 + to.getMonth();
    var seen = {};
    while (yy * 12 + mm <= end) {
      var dim = daysInMonthOf(yy, mm);
      for (var i = 0; i < days.length; i++) {
        var day = days[i] === 'last' ? dim : Math.min(days[i], dim);
        var cand = new Date(yy, mm, day);
        if (cand >= from && cand <= to && !seen[cand.getTime()]) {
          seen[cand.getTime()] = true;
          out.push(cand);
        }
      }
      mm += 1;
      if (mm > 11) { mm = 0; yy += 1; }
    }
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  function nextDue(bill, today, ctx) {
    var list = occurrences(bill, today, addDaysTo(today, 400), ctx);
    return list.length ? list[0] : null;
  }

  function monthOccurrences(bill, y, m, ctx) {
    return occurrences(bill, new Date(y, m, 1), new Date(y, m + 1, 0), ctx);
  }

  function isEstimated(bill, ctx) {
    if (billCycle(bill) !== 'biweekly') return false;
    var an = biweeklyAnchor(bill, ctx);
    return Boolean(an && an.est);
  }

  function paydaysBetween(ctx, fromDate, toDate) {
    var out = [];
    if (!ctx.paydayAnchor) return out;
    var freq = Math.max(1, ctx.payFreq || 14);
    var from = dateOnly(fromDate);
    var to = dateOnly(toDate);
    var k = Math.ceil(dayDiff(ctx.paydayAnchor, from) / freq);
    var d = addDaysTo(ctx.paydayAnchor, k * freq);
    while (d <= to) {
      out.push(d);
      d = addDaysTo(d, freq);
    }
    return out;
  }

  // Current pay period plus the following ones: [{start, end}] where end is the next payday (exclusive).
  function payPeriods(ctx, count) {
    if (!ctx.paydayAnchor) return [];
    var freq = Math.max(1, ctx.payFreq || 14);
    var k = Math.floor(dayDiff(ctx.paydayAnchor, ctx.today) / freq);
    var out = [];
    for (var i = 0; i < count; i++) {
      out.push({
        start: addDaysTo(ctx.paydayAnchor, (k + i) * freq),
        end: addDaysTo(ctx.paydayAnchor, (k + i + 1) * freq)
      });
    }
    return out;
  }

  function monthlyEquivalent(amount, cycle) {
    if (cycle === 'yearly') return amount / 12;
    if (cycle === 'biweekly') return amount * 26 / 12;
    if (cycle === 'twice-monthly') return amount * 2;
    return amount;
  }

  // Months to pay off a balance. Returns {months} or {error: 'balance'|'interest'}.
  function payoffMonths(balance, payment, frequency, apr) {
    if (!(balance > 0)) return { error: 'balance' };
    var monthly = payment > 0 ? monthlyEquivalent(payment, frequency) : 0;
    if (!(monthly > 0)) return { error: 'interest' };
    var r = apr > 0 ? apr / 100 / 12 : 0;
    if (!r) return { months: Math.ceil(balance / monthly - 1e-9) };
    if (monthly <= r * balance) return { error: 'interest' };
    var n = -Math.log(1 - r * balance / monthly) / Math.log(1 + r);
    return { months: Math.max(1, Math.ceil(n - 1e-9)) };
  }

  function dctx() {
    var s = state.settings || defaultSettings();
    return {
      today: dateOnly(new Date()),
      paydayAnchor: parseISODate(s.paydayAnchor),
      payFreq: s.payFreq > 0 ? s.payFreq : 14,
      dueSoon: s.dueSoon >= 0 ? s.dueSoon : 3
    };
  }

  function priceChange(bill, ctx) {
    if (bill.prevAmount != null && bill.amountChangedAt) {
      var at = new Date(bill.amountChangedAt);
      var age = (ctx.today.getTime() - dateOnly(at).getTime()) / 86400000;
      if (!isNaN(age) && age <= PRICE_WATCH_DAYS && Math.abs(bill.amount - bill.prevAmount) >= 0.005) {
        return { diff: roundMoney(bill.amount - bill.prevAmount), source: 'before' };
      }
    }
    var last = lastMonthAmount(bill.id);
    if (last != null && Math.abs(bill.amount - last) >= 0.005) {
      return { diff: roundMoney(bill.amount - last), source: 'last month' };
    }
    return null;
  }

  function billEnded(bill, ctx) {
    var ends = parseISODate(bill.endsOn);
    return Boolean(ends && ctx.today > ends);
  }

  function liveBills() {
    var ctx = dctx();
    return state.bills.filter(function (b) { return !billEnded(b, ctx); });
  }

  /* ---------- Per-occurrence paid state (biweekly bills) ---------- */

  // True when biweekly bills are ticked per occurrence: always on this device, and when signed in
  // only once the bill_occurrence_paid table answered. Otherwise the old one-tick-per-month behaviour.
  function trackOcc() {
    return !householdId || occCloud === true;
  }

  function occMode(bill, ctx) {
    if (!trackOcc() || billCycle(bill) !== 'biweekly') return false;
    var an = biweeklyAnchor(bill, ctx);
    return Boolean(an && !an.est);
  }

  function occPaid(id, iso) {
    var list = state.occ[id];
    return Boolean(list && list.indexOf(iso) !== -1);
  }

  function setOccPaid(id, iso, paid) {
    var set = new Set(state.occ[id] || []);
    if (paid) set.add(iso);
    else set.delete(iso);
    var list = Array.from(set).sort();
    if (list.length) state.occ[id] = list;
    else delete state.occ[id];
  }

  // Earliest paid occurrence anywhere. Per-occurrence tracking began then, so older dates are not "missed".
  function occTrackStart() {
    var min = '';
    Object.keys(state.occ).forEach(function (id) {
      var list = state.occ[id];
      if (list && list.length && (!min || list[0] < min)) min = list[0];
    });
    return min;
  }

  // The most recent occurrence on or before today (what bills.paid stands for on the server).
  function latestOccurrence(bill, ctx) {
    var list = occurrences(bill, addDaysTo(ctx.today, -14), ctx.today, ctx);
    return list.length ? list[list.length - 1] : null;
  }

  // Last month's final occurrence, only while it is still unpaid and tracking had already started.
  function carryOverOccurrence(bill, ctx) {
    var first = new Date(ctx.today.getFullYear(), ctx.today.getMonth(), 1);
    var prev = occurrences(bill, addDaysTo(first, -14), addDaysTo(first, -1), ctx);
    if (!prev.length) return null;
    var d = prev[prev.length - 1];
    var iso = toISODate(d);
    if (occPaid(bill.id, iso)) return null;
    var start = occTrackStart();
    if (!start || iso < start) return null;
    return d;
  }

  // Keeps state.paid in step with "the latest occurrence is paid" (the server does the same to bills.paid).
  function mirrorPaidFlag(bill, ctx) {
    var d = latestOccurrence(bill, ctx);
    var key = monthKey();
    var set = new Set(state.paid[key] || []);
    if (d && occPaid(bill.id, toISODate(d))) set.add(bill.id);
    else set.delete(bill.id);
    state.paid[key] = Array.from(set);
  }

  function billFlag(bill, ctx) {
    if (!occMode(bill, ctx)) return isPaid(bill.id);
    var d = latestOccurrence(bill, ctx);
    return Boolean(d && occPaid(bill.id, toISODate(d)));
  }

  function itemKey(bill, iso) {
    return iso ? bill.id + '|' + iso : bill.id;
  }

  // The checkable things for this month: one per bill, or one per occurrence for biweekly bills.
  function billItems(bill, ctx) {
    if (!occMode(bill, ctx)) return [{ bill: bill, iso: '', date: null, key: bill.id }];
    var dates = monthOccurrences(bill, ctx.today.getFullYear(), ctx.today.getMonth(), ctx);
    var carry = carryOverOccurrence(bill, ctx);
    if (carry) dates.unshift(carry);
    return dates.map(function (d) {
      var iso = toISODate(d);
      return { bill: bill, iso: iso, date: d, key: bill.id + '|' + iso };
    });
  }

  function allItems() {
    var ctx = dctx();
    var out = [];
    state.bills.forEach(function (bill) {
      if (billEnded(bill, ctx)) return;
      billItems(bill, ctx).forEach(function (item) { out.push(item); });
    });
    return out;
  }

  function itemPaid(item) {
    return item.iso ? occPaid(item.bill.id, item.iso) : isPaid(item.bill.id);
  }

  function dueStatus(item, ctx) {
    if (itemPaid(item)) return null;
    var date = item.date;
    if (!item.iso) {
      var occ = monthOccurrences(item.bill, ctx.today.getFullYear(), ctx.today.getMonth(), ctx);
      if (!occ.length) return null;
      date = occ[0];
    }
    var days = dayDiff(ctx.today, date);
    if (days < 0) return { kind: 'overdue', days: days, label: 'Overdue' };
    if (days > ctx.dueSoon) return null;
    if (days === 0) return { kind: 'today', days: 0, label: 'Due today' };
    if (days === 1) return { kind: 'soon', days: 1, label: 'Due tomorrow' };
    return { kind: 'soon', days: days, label: 'Due in ' + days + ' days' };
  }

  function refreshDue() {
    var ctx = dctx();
    dueInfo = new Map();
    allItems().forEach(function (item) {
      var info = dueStatus(item, ctx);
      if (info) dueInfo.set(item.key, info);
    });
  }

  function isPaid(id) {
    var list = state.paid[monthKey()] || [];
    return list.indexOf(id) !== -1;
  }

  function itemMatches(item, id) {
    if (id === 'all') return true;
    if (id === 'due') return dueInfo.has(item.key);
    if (id === 'unpaid') return !itemPaid(item);
    if (id === 'paid') return itemPaid(item);
    return item.bill.who === id;
  }

  function countFor(id) {
    return allItems().filter(function (item) { return itemMatches(item, id); }).length;
  }

  // [{bill, items}] for bills with at least one item matching the current filter.
  function visibleEntries() {
    var byBill = new Map();
    var entries = [];
    allItems().forEach(function (item) {
      if (!itemMatches(item, filter)) return;
      var entry = byBill.get(item.bill.id);
      if (!entry) {
        entry = { bill: item.bill, items: [] };
        byBill.set(item.bill.id, entry);
        entries.push(entry);
      }
      entry.items.push(item);
    });
    return entries;
  }

  function groupBills(bills) {
    var groups = new Map();
    bills.forEach(function (b) {
      var day = dueDay(b.due);
      var key = day == null ? 'none' : String(day);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(b);
    });
    var keys = Array.from(groups.keys()).sort(function (a, b) {
      if (a === 'none') return 1;
      if (b === 'none') return -1;
      return Number(a) - Number(b);
    });
    return keys.map(function (key) {
      var items = groups.get(key).slice().sort(function (a, b) {
        return a.bill.localeCompare(b.bill, 'en', { sensitivity: 'base' });
      });
      var labels = [];
      items.forEach(function (item) {
        var label = item.due.trim();
        if (labels.indexOf(label) === -1) labels.push(label);
      });
      var heading;
      if (key === 'none') heading = 'No set day';
      else if (labels.length === 1 && labels[0]) heading = 'Due ' + labels[0];
      else heading = 'Day ' + key;
      return { key: key, label: heading, items: items };
    });
  }

  function persistShape(b) {
    return {
      id: b.id,
      bill: b.bill,
      amount: b.amount,
      due: b.due,
      payFrom: b.payFrom,
      who: b.who,
      category: b.category,
      sort: typeof b.sort === 'number' ? b.sort : null,
      isSub: b.isSub === true || b.isSub === false ? b.isSub : null,
      cycle: b.cycle || null,
      anchor: b.anchor || '',
      endsOn: b.endsOn || '',
      cancelInfo: b.cancelInfo || '',
      prevAmount: b.prevAmount == null ? null : b.prevAmount,
      amountChangedAt: b.amountChangedAt || null
    };
  }

  function prunePaid() {
    var ids = new Set(state.bills.map(function (b) { return b.id; }));
    Object.keys(state.paid).forEach(function (key) {
      if (!Array.isArray(state.paid[key])) {
        delete state.paid[key];
        return;
      }
      state.paid[key] = state.paid[key].filter(function (id) { return ids.has(id); });
    });
    // Signed in, the occurrence rows are loaded before the bills are, so only prune on this device's own list.
    Object.keys(state.occ).forEach(function (id) {
      if ((!householdId && !ids.has(id)) || !state.occ[id] || !state.occ[id].length) delete state.occ[id];
    });
  }

  function save() {
    prunePaid();
    try {
      localStorage.setItem(KEY, JSON.stringify({
        bills: state.bills.map(persistShape),
        paid: state.paid,
        occ: state.occ,
        goals: state.goals,
        debts: state.debts,
        settings: state.settings
      }));
    } catch (err) {
      toast('Could not save on this device.');
    }
  }

  function sanitizeStored(raw) {
    try {
      var bill = normalizeImported(raw);
      if (raw && typeof raw.id === 'string' && raw.id.trim()) bill.id = raw.id.trim().slice(0, 80);
      if (raw && raw.sort != null && Number.isFinite(Number(raw.sort))) bill.sort = Number(raw.sort);
      return bill;
    } catch (err) {
      return null;
    }
  }

  function numOrNull(value) {
    if (value == null || value === '') return null;
    var n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function cleanSettings(raw) {
    var s = defaultSettings();
    if (!raw || typeof raw !== 'object') return s;
    s.paydayAnchor = parseISODate(raw.paydayAnchor) ? String(raw.paydayAnchor).slice(0, 10) : '';
    var pay = numOrNull(raw.payAmount);
    s.payAmount = pay != null && pay >= 0 ? roundMoney(pay) : null;
    var freq = numOrNull(raw.payFreq);
    s.payFreq = freq != null && freq >= 1 && freq <= 366 ? Math.round(freq) : 14;
    var soon = numOrNull(raw.dueSoon);
    s.dueSoon = soon != null && soon >= 0 && soon <= 30 ? Math.round(soon) : 3;
    return s;
  }

  function cleanGoal(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var name = cleanText(raw.name, 80);
    if (!name) return null;
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 80) : uid(),
      name: name,
      monthlyTarget: Math.max(0, numOrNull(raw.monthlyTarget) || 0),
      savedMonth: Math.max(0, numOrNull(raw.savedMonth) || 0),
      targetTotal: numOrNull(raw.targetTotal),
      savedTotal: Math.max(0, numOrNull(raw.savedTotal) || 0),
      month: /^\d{4}-\d{2}$/.test(String(raw.month || '')) ? raw.month : monthKey(),
      sort: numOrNull(raw.sort)
    };
  }

  function cleanDebt(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var name = cleanText(raw.name, 80);
    if (!name) return null;
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 80) : uid(),
      billId: typeof raw.billId === 'string' && raw.billId ? raw.billId : null,
      name: name,
      balance: Math.max(0, numOrNull(raw.balance) || 0),
      payment: Math.max(0, numOrNull(raw.payment) || 0),
      frequency: ['monthly', 'biweekly', 'twice-monthly'].indexOf(raw.frequency) === -1 ? 'monthly' : raw.frequency,
      apr: numOrNull(raw.apr),
      who: matchWho(raw.who),
      notes: cleanText(raw.notes, 200),
      sort: numOrNull(raw.sort)
    };
  }

  function loadState() {
    var empty = { bills: [], paid: {}, occ: {}, goals: [], debts: [], settings: defaultSettings() };
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return empty;
      var data = JSON.parse(raw);
      var bills = [];
      var seen = new Set();
      if (data && Array.isArray(data.bills)) {
        data.bills.forEach(function (item) {
          var bill = sanitizeStored(item);
          if (!bill || seen.has(bill.id)) return;
          seen.add(bill.id);
          bills.push(bill);
        });
      }
      var paid = {};
      if (data && data.paid && typeof data.paid === 'object') {
        Object.keys(data.paid).forEach(function (key) {
          if (!/^\d{4}-\d{2}$/.test(key) || !Array.isArray(data.paid[key])) return;
          paid[key] = data.paid[key].filter(function (id) { return typeof id === 'string'; });
        });
      }
      var occ = {};
      if (data && data.occ && typeof data.occ === 'object') {
        Object.keys(data.occ).forEach(function (id) {
          if (!Array.isArray(data.occ[id])) return;
          var dates = data.occ[id].filter(function (iso) { return typeof iso === 'string' && parseISODate(iso); })
            .map(function (iso) { return iso.slice(0, 10); });
          if (dates.length) occ[id] = Array.from(new Set(dates)).sort();
        });
      }
      return {
        bills: bills,
        paid: paid,
        occ: occ,
        occFresh: !(data && data.occ && typeof data.occ === 'object'),
        goals: (data && Array.isArray(data.goals) ? data.goals : []).map(cleanGoal).filter(Boolean),
        debts: (data && Array.isArray(data.debts) ? data.debts : []).map(cleanDebt).filter(Boolean),
        settings: cleanSettings(data && data.settings)
      };
    } catch (err) {
      return empty;
    }
  }

  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
      toastEl.textContent = '';
    }, 2600);
  }

  function syncLock() {
    var modalOpen = modalEl && !modalEl.hidden;
    var sheetOpen = sheetEl && !sheetEl.hidden && sheetEl.classList.contains('open');
    var importOpen = importSheet && !importSheet.hidden && importSheet.classList.contains('open');
    var authOpen = authSheet && !authSheet.hidden && authSheet.classList.contains('open');
    var passwordOpen = passwordSheet && !passwordSheet.hidden && passwordSheet.classList.contains('open');
    var gOpen = gsheet && !gsheet.hidden && gsheet.classList.contains('open');
    var any = modalOpen || sheetOpen || importOpen || authOpen || passwordOpen || gOpen;
    document.body.classList.toggle('lock', any);
    if (appEl) appEl.inert = any;
    if (sheetEl) sheetEl.inert = Boolean(modalOpen);
    if (importSheet) importSheet.inert = Boolean(modalOpen);
    if (authSheet) authSheet.inert = Boolean(modalOpen);
    if (passwordSheet) passwordSheet.inert = Boolean(modalOpen);
    if (gsheet) gsheet.inert = Boolean(modalOpen);
  }

  function ask(opts) {
    return new Promise(function (resolve) {
      pending = { resolve: resolve, back: document.activeElement };
      modalTitle.textContent = opts.title || '';
      modalBody.textContent = opts.message || '';
      modalOk.textContent = opts.confirmText || 'OK';
      modalOk.classList.toggle('danger', Boolean(opts.danger));
      if (opts.cancelText === null) {
        modalCancel.hidden = true;
      } else {
        modalCancel.hidden = false;
        modalCancel.textContent = opts.cancelText || 'Cancel';
      }
      modalActions.classList.toggle('single', modalCancel.hidden);
      if (opts.altText) {
        modalAlt.hidden = false;
        modalAlt.textContent = opts.altText;
        modalActions.classList.add('choice');
      } else {
        modalAlt.hidden = true;
        modalAlt.textContent = '';
        modalActions.classList.remove('choice');
      }
      if (opts.verbatim) {
        modalLink.hidden = false;
        modalLink.value = opts.verbatim;
      } else {
        modalLink.hidden = true;
        modalLink.value = '';
      }
      modalEl.hidden = false;
      modalEl.classList.add('open');
      syncLock();
      if (opts.verbatim) {
        modalLink.focus();
        modalLink.select();
      } else {
        modalOk.focus();
      }
    });
  }

  function closeModal(value) {
    if (!pending) return;
    var job = pending;
    pending = null;
    modalEl.classList.remove('open');
    modalEl.hidden = true;
    modalLink.hidden = true;
    syncLock();
    job.resolve(value);
    if (job.back && job.back.isConnected && typeof job.back.focus === 'function') {
      try { job.back.focus(); } catch (err) { /* ignore */ }
    }
  }

  function openSheet() {
    sheetGen += 1;
    sheetReturn = document.activeElement;
    sheetEl.hidden = false;
    sheetEl.classList.remove('open');
    syncLock();
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        sheetEl.classList.add('open');
        syncLock();
        var field = formEl.elements.bill;
        if (field && field.focus) field.focus();
      });
    });
  }

  function closeSheet() {
    var gen = ++sheetGen;
    var back = sheetReturn;
    editingId = null;
    sheetEl.classList.remove('open');
    syncLock();
    setTimeout(function () {
      if (gen !== sheetGen) return;
      sheetEl.hidden = true;
      syncLock();
      if (back && back.isConnected && typeof back.focus === 'function') {
        try { back.focus(); } catch (err) { /* ignore */ }
      }
    }, reduceMotion() ? 0 : 280);
  }

  function clearErrors() {
    formEl.querySelectorAll('.invalid').forEach(function (el) {
      el.classList.remove('invalid');
    });
    formEl.querySelectorAll('[aria-invalid]').forEach(function (el) {
      el.removeAttribute('aria-invalid');
    });
    formEl.querySelectorAll('.hint').forEach(function (el) { el.remove(); });
  }

  function flag(input, message) {
    input.classList.add('invalid');
    input.setAttribute('aria-invalid', 'true');
    var wrap = input.closest('.money-input');
    if (wrap) wrap.classList.add('invalid');
    var field = input.closest('.field');
    if (!field) return;
    var hint = field.querySelector('.hint');
    if (!hint) {
      hint = document.createElement('p');
      hint.className = 'hint';
      field.appendChild(hint);
    }
    hint.textContent = message;
  }

  function updateMonth() {
    var label = monthLabel();
    eyebrow.textContent = label;
    resetBtn.setAttribute('aria-label', 'Reset for new month, ' + label);
  }

  function tweenMoney(el, next) {
    var target = roundMoney(Number(next) || 0);
    var from = Number(el.dataset.amount || '0');
    if (!Number.isFinite(from)) from = 0;
    el.dataset.amount = target.toFixed(2);
    if (reduceMotion() || Math.abs(from - target) < 0.001) {
      el.textContent = formatCAD(target);
      return;
    }
    var start = performance.now();
    var dur = 520;
    var tick = function (now) {
      if (el.dataset.amount !== target.toFixed(2)) return;
      var p = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = formatCAD(from + (target - from) * eased);
      if (p < 1) requestAnimationFrame(tick);
      else el.textContent = formatCAD(target);
    };
    requestAnimationFrame(tick);
  }

  function updateTotals() {
    var total = 0;
    var paidSum = 0;
    var items = allItems();
    items.forEach(function (item) {
      total += item.bill.amount;
      if (itemPaid(item)) paidSum += item.bill.amount;
    });
    total = roundMoney(total);
    paidSum = roundMoney(paidSum);
    var still = roundMoney(Math.max(0, total - paidSum));
    var ratio = total > 0 ? paidSum / total : 0;
    var pct = Math.round(ratio * 100);
    stillLabel.textContent = items.length && still === 0 ? 'All caught up' : 'Still to pay';
    tweenMoney(stillEl, still);
    tweenMoney(totalEl, total);
    tweenMoney(paidEl, paidSum);
    ringValue.style.strokeDasharray = String(RING_C);
    ringValue.style.strokeDashoffset = String(RING_C * (1 - Math.max(0, Math.min(1, ratio))));
    ringValue.style.strokeLinecap = pct === 0 || pct === 100 ? 'butt' : 'round';
    ringLabel.textContent = pct + '%';
    ringWrap.setAttribute('aria-label', pct + '% of bill dollars paid this month');
    barFill.style.width = pct + '%';
  }

  function syncShare() {
    var empty = state.bills.length === 0;
    shareBtn.disabled = empty;
    shareBtn.title = empty ? 'Add a bill before sharing' : 'Copy or share a link to this list';
    var fab = document.querySelector('.fab-wrap');
    if (fab) fab.hidden = empty || currentTab !== 'home';
  }

  function updateCounts() {
    filtersEl.querySelectorAll('.count').forEach(function (el) {
      el.textContent = String(countFor(el.dataset.countFor));
    });
  }

  function renderChips() {
    filtersEl.replaceChildren();
    CHIPS.forEach(function (chip) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (filter === chip.id ? ' on' : '');
      btn.dataset.filter = chip.id;
      btn.setAttribute('aria-pressed', filter === chip.id ? 'true' : 'false');
      var label = document.createElement('span');
      label.textContent = chip.label;
      var count = document.createElement('span');
      count.className = 'count';
      count.dataset.countFor = chip.id;
      count.textContent = String(countFor(chip.id));
      btn.append(label, count);
      btn.addEventListener('click', function () { setFilter(chip.id); });
      filtersEl.appendChild(btn);
    });
  }

  function setFilter(id) {
    filter = id;
    filtersEl.querySelectorAll('.chip').forEach(function (btn) {
      var on = btn.dataset.filter === filter;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    renderList();
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function makeItem(bill, iso) {
    return { bill: bill, iso: iso || '', date: iso ? parseISODate(iso) : null, key: itemKey(bill, iso) };
  }

  function buildMeta(bill, ctx) {
    var meta = el('p', 'meta');
    function sep() {
      if (!meta.childNodes.length) return;
      var dot = el('span', 'sep', '·');
      dot.setAttribute('aria-hidden', 'true');
      meta.appendChild(dot);
    }
    sep();
    meta.appendChild(el('span', null, bill.category));
    if (bill.who) {
      sep();
      meta.appendChild(el('span', 'who who-' + bill.who.toLowerCase(), bill.who));
    }
    if (bill.payFrom) {
      sep();
      meta.appendChild(el('span', 'pay', bill.payFrom));
    }
    if (billCycle(bill) === 'biweekly') {
      var cnt = monthOccurrences(bill, ctx.today.getFullYear(), ctx.today.getMonth(), ctx).length;
      if (cnt) {
        sep();
        meta.appendChild(el('span', 'occ', '×' + cnt + ' this month' + (isEstimated(bill, ctx) ? ' (est.)' : '')));
      }
    }
    var pc = priceChange(bill, ctx);
    if (pc) {
      sep();
      meta.appendChild(pricePill(pc));
    }
    return meta;
  }

  // Small read-only line under the bill, e.g. how to cancel. Plain text only.
  function noteLine(bill) {
    return el('p', 'note', bill.cancelInfo);
  }

  function billCard(bill, item) {
    var paid = itemPaid(item);
    var card = document.createElement('article');
    card.className = 'bill glass' + (paid ? ' is-paid' : '');
    card.dataset.id = bill.id;
    card.dataset.who = bill.who || '';

    var check = checkButton(bill, paid, true, '');

    var main = document.createElement('button');
    main.type = 'button';
    main.className = 'bill-main';
    var sr = el('span', 'sr', 'Edit ');
    var name = el('span', 'name', bill.bill);
    var figures = el('div', 'figures');
    figures.append(
      el('span', 'amount', formatCAD(bill.amount)),
      el('span', 'due', bill.due || 'No day'),
      el('span', 'paid-tag', 'Paid')
    );
    figures.lastChild.setAttribute('aria-hidden', 'true');
    main.append(sr, name, figures, buildMeta(bill, dctx()));
    if (bill.cancelInfo) main.appendChild(noteLine(bill));
    card.append(check, main);
    decorItem(card, item);
    return card;
  }

  // One biweekly bill: the name once, then a checkable row per occurrence.
  function multiCard(bill, items) {
    var card = document.createElement('article');
    card.className = 'bill multi glass';
    card.dataset.id = bill.id;
    card.dataset.who = bill.who || '';
    var head = document.createElement('button');
    head.type = 'button';
    head.className = 'bill-main multi-head';
    var figures = el('div', 'figures');
    figures.append(el('span', 'amount', formatCAD(bill.amount) + ' each'), el('span', 'due', bill.due || 'Every 2 weeks'));
    head.append(el('span', 'sr', 'Edit '), el('span', 'name', bill.bill), figures, buildMeta(bill, dctx()));
    if (bill.cancelInfo) head.appendChild(noteLine(bill));
    card.appendChild(head);
    var rows = el('div', 'occs');
    items.forEach(function (item) { rows.appendChild(occRow(item)); });
    card.appendChild(rows);
    decorCard(card);
    return card;
  }

  function occRow(item) {
    var bill = item.bill;
    var paid = itemPaid(item);
    var row = el('div', 'occ-row' + (paid ? ' is-paid' : ''));
    row.dataset.id = bill.id;
    row.dataset.occ = item.iso;
    var main = document.createElement('button');
    main.type = 'button';
    main.className = 'bill-main';
    var figures = el('div', 'figures');
    figures.append(el('span', 'amount', formatCAD(bill.amount)), el('span', 'paid-tag', 'Paid'));
    figures.lastChild.setAttribute('aria-hidden', 'true');
    main.append(el('span', 'sr', 'Edit '), el('span', 'name occ-date', longDate(item.date)), figures, el('p', 'meta'));
    row.append(checkButton(bill, paid, true, item.iso), main);
    decorItem(row, item);
    return row;
  }

  function pricePill(pc) {
    var up = pc.diff > 0;
    var pill = el('span', 'pill ' + (up ? 'price-up' : 'price-down'),
      (up ? '\u2191 ' : '\u2193 ') + formatCAD(Math.abs(pc.diff)) + ' vs ' + pc.source);
    return pill;
  }

  // node is the plain card, or one occurrence row inside a multi card.
  function decorItem(node, item) {
    var info = dueInfo.get(item.key);
    if (!item.iso) {
      node.classList.toggle('due-soon', Boolean(info));
      node.classList.toggle('overdue', Boolean(info && info.kind === 'overdue'));
    }
    var old = node.querySelector('.due-pill');
    if (old) {
      var prev = old.previousSibling;
      if (prev && prev.classList && prev.classList.contains('sep')) prev.remove();
      old.remove();
    }
    if (info) {
      var meta = node.querySelector('.meta');
      if (meta) meta.insertBefore(el('span', 'pill due-pill ' + info.kind, info.label), meta.firstChild);
    }
    if (item.iso) decorCard(node.closest('.bill'));
  }

  function decorCard(card) {
    if (!card) return;
    card.classList.toggle('due-soon', Boolean(card.querySelector('.occ-row .due-pill')));
    card.classList.toggle('overdue', Boolean(card.querySelector('.occ-row .due-pill.overdue')));
  }

  function emptyState() {
    var wrap = el('div', 'empty glass');
    wrap.insertAdjacentHTML('afterbegin', EMPTY_ART);
    wrap.appendChild(el('h2', null, 'No bills yet'));
    var copy = el('p', null, 'Add what you owe this month. It stays in this browser only — nothing is sent anywhere.');
    var tip = el('p', 'tip', 'To load bills onto this phone, copy your private import link and tap Import bills. This is only for loading bills, not for signing in.');
    var importBtn = el('button', 'btn primary', 'Import bills');
    importBtn.type = 'button';
    importBtn.dataset.action = 'import';
    var add = el('button', 'btn ghost', 'Add a bill');
    add.type = 'button';
    add.dataset.action = 'add';
    var demo = el('button', 'btn ghost', 'Try demo data');
    demo.type = 'button';
    demo.dataset.action = 'demo';
    wrap.append(copy, tip, importBtn, add, demo);
    return wrap;
  }

  function filteredEmpty() {
    var wrap = el('div', 'empty glass');
    if (filter === 'all') {
      wrap.appendChild(el('h2', null, 'Nothing to pay this month'));
      wrap.appendChild(el('p', null, 'Every bill here has ended or has no payment left this month.'));
      return wrap;
    }
    wrap.appendChild(el('h2', null, 'Nothing in this filter'));
    wrap.appendChild(el('p', null, 'No bills match. Show the full list to see everything saved on this phone.'));
    var btn = el('button', 'btn ghost', 'Show all');
    btn.type = 'button';
    btn.dataset.action = 'show-all';
    wrap.appendChild(btn);
    return wrap;
  }

  function endedBills() {
    var ctx = dctx();
    return state.bills.filter(function (b) { return billEnded(b, ctx); });
  }

  function openEnded() {
    var ended = endedBills();
    openG('Ended bills', function (body) {
      body.appendChild(el('p', 'fine', 'These passed their end date, so they are off the list and the totals. Open one to change or clear the end date.'));
      ended.forEach(function (bill) {
        var b = el('button', 'btn ghost', bill.bill + ' · ended ' + shortDate(parseISODate(bill.endsOn)));
        b.type = 'button';
        b.addEventListener('click', function () { closeG(); setTimeout(function () { openEdit(bill.id); }, 320); });
        body.appendChild(b);
      });
    });
  }

  function renderList() {
    listEl.replaceChildren();
    demoFooter.hidden = state.bills.length === 0;
    if (!state.bills.length) {
      listEl.appendChild(emptyState());
      return;
    }
    var entries = visibleEntries();
    if (!entries.length) {
      listEl.appendChild(filteredEmpty());
    } else {
      var byId = new Map();
      entries.forEach(function (e) { byId.set(e.bill.id, e.items); });
      groupBills(entries.map(function (e) { return e.bill; })).forEach(function (group) {
        var section = document.createElement('section');
        section.className = 'group';
        section.appendChild(el('h2', 'group-label', group.label));
        group.items.forEach(function (bill) {
          var items = byId.get(bill.id);
          section.appendChild(items[0].iso ? multiCard(bill, items) : billCard(bill, items[0]));
        });
        listEl.appendChild(section);
      });
    }
    var ended = endedBills().length;
    if (ended) {
      var more = el('button', 'text-btn', 'Ended bills (' + ended + ')');
      more.type = 'button';
      more.dataset.action = 'ended';
      listEl.appendChild(more);
    }
  }

  function renderAll() {
    updateMonth();
    refreshDue();
    updateTotals();
    updateCounts();
    syncShare();
    renderBanner();
    renderRecap();
    renderList();
    renderAccount();
    renderView();
  }

  function burst(target) {
    var old = target.querySelector('.burst');
    if (old) old.remove();
    var layer = document.createElement('span');
    layer.className = 'burst';
    layer.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 8; i++) {
      var dot = document.createElement('i');
      var angle = (Math.PI * 2 * i) / 8;
      dot.style.setProperty('--dx', Math.cos(angle).toFixed(4));
      dot.style.setProperty('--dy', Math.sin(angle).toFixed(4));
      dot.style.background = i % 2 ? '#c4b5fd' : '#7ef0d8';
      layer.appendChild(dot);
    }
    target.appendChild(layer);
    setTimeout(function () { layer.remove(); }, 600);
  }

  // The one place that writes paid state (local + Supabase). Every checkbox in every view goes through here.
  // iso is set for one occurrence of a biweekly bill, empty for a whole-bill tick.
  function applyPaid(id, iso) {
    var bill = state.bills.find(function (b) { return b.id === id; });
    if (!bill) return null;
    var next;
    if (iso) {
      next = !occPaid(id, iso);
      setOccPaid(id, iso, next);
      mirrorPaidFlag(bill, dctx());
      save();
      if (householdId) pushOcc(bill, iso, next);
    } else {
      next = !isPaid(id);
      var key = monthKey();
      var list = new Set(state.paid[key] || []);
      if (next) list.add(id);
      else list.delete(id);
      state.paid[key] = Array.from(list);
      save();
      if (householdId) pushPaid(id, next);
    }
    return { bill: bill, paid: next, iso: iso || '' };
  }

  function itemSelector(id, iso) {
    var esc = function (v) { return window.CSS && CSS.escape ? CSS.escape(v) : v; };
    if (iso) return '[data-id="' + esc(id) + '"][data-occ="' + esc(iso) + '"]';
    return '[data-id="' + esc(id) + '"]:not([data-occ]):not(.multi)';
  }

  function togglePaid(btn) {
    var holder = btn.closest('[data-id]');
    if (!holder) return;
    var id = holder.dataset.id;
    var iso = holder.dataset.occ || '';
    var res = applyPaid(id, iso);
    if (!res) return;
    var next = res.paid;
    var bill = res.bill;
    var sel = itemSelector(id, iso);
    document.querySelectorAll(sel).forEach(function (node) {
      node.classList.toggle('is-paid', next);
      var cb = node.querySelector('.check');
      if (cb) {
        cb.setAttribute('aria-pressed', next ? 'true' : 'false');
        cb.setAttribute('aria-label', checkLabel(bill, iso, next));
      }
    });
    holder.classList.remove('leaving');
    if (next) {
      btn.classList.remove('pop');
      void btn.offsetWidth;
      btn.classList.add('pop');
      if (!reduceMotion()) burst(btn);
    }
    refreshDue();
    updateTotals();
    updateCounts();
    renderBanner();
    renderRecap();
    var item = makeItem(bill, iso);
    var node = listEl.querySelector(sel);
    if (node) decorItem(node, item);
    if (currentTab === 'calendar') setTimeout(function () { if (currentTab === 'calendar') renderCalendar(); }, 420);
    if (holder === node) {
      if ((filter === 'unpaid' || filter === 'due') && next) {
        node.classList.add('leaving');
        setTimeout(function () {
          if ((filter === 'unpaid' || filter === 'due') && itemPaid(item)) renderList();
        }, 340);
      }
      if (filter === 'paid' && !next) {
        node.classList.add('leaving');
        setTimeout(function () {
          if (filter === 'paid' && !itemPaid(item)) renderList();
        }, 340);
      }
    }
  }

  function openNew() {
    editingId = null;
    formEl.reset();
    var any = formEl.querySelector('input[name="who"][value="any"]');
    if (any) any.checked = true;
    formEl.category.value = 'Other';
    deleteBtn.hidden = true;
    sheetTitle.textContent = 'New bill';
    clearErrors();
    syncFormExtras();
    openSheet();
  }

  function openEdit(id) {
    var bill = state.bills.find(function (b) { return b.id === id; });
    if (!bill) return;
    editingId = id;
    formEl.reset();
    formEl.bill.value = bill.bill;
    formEl.amount.value = bill.amount.toFixed(2);
    formEl.due.value = bill.due;
    formEl.payFrom.value = bill.payFrom;
    var want = bill.who || 'any';
    var radio = formEl.querySelector('input[name="who"][value="' + want + '"]');
    if (radio) radio.checked = true;
    formEl.category.value = CATEGORIES.indexOf(bill.category) === -1 ? 'Other' : bill.category;
    formEl.elements.sub.value = bill.isSub === true ? 'yes' : bill.isSub === false ? 'no' : 'auto';
    formEl.elements.cycle.value = bill.cycle || 'auto';
    formEl.elements.anchor.value = bill.anchor || '';
    formEl.elements.ends.value = bill.endsOn || '';
    formEl.elements.cancel.value = bill.cancelInfo || '';
    deleteBtn.hidden = false;
    sheetTitle.textContent = 'Edit bill';
    clearErrors();
    syncFormExtras();
    openSheet();
  }

  function syncFormExtras() {
    var f = formEl.elements;
    var sub = f.sub.value === 'yes' || (f.sub.value === 'auto' && f.category.value === 'Subscriptions');
    var cancelField = document.getElementById('cancel-field');
    if (cancelField) cancelField.classList.toggle('emph', sub);
    var cycle = f.cycle.value;
    if (cycle === 'auto') cycle = billCycle({ due: f.due.value, cycle: null });
    var show = cycle === 'biweekly' || cycle === 'yearly' || Boolean(f.anchor.value);
    document.getElementById('anchor-field').hidden = !show;
  }

  function saveForm(event) {
    event.preventDefault();
    clearErrors();
    var name = cleanText(formEl.bill.value, 80);
    var amount = cleanAmount(formEl.amount.value);
    var ok = true;
    if (!name) {
      flag(formEl.bill, 'Give the bill a name.');
      ok = false;
    }
    if (amount == null) {
      flag(formEl.amount, 'Enter an amount like 12.50.');
      ok = false;
    }
    if (!ok) {
      var bad = formEl.querySelector('input.invalid, select.invalid');
      if (bad && bad.focus) bad.focus();
      return;
    }
    var whoRadio = formEl.querySelector('input[name="who"]:checked');
    var wasEdit = Boolean(editingId);
    var previous = wasEdit ? state.bills.find(function (b) { return b.id === editingId; }) : null;
    var data = {
      id: editingId || uid(),
      bill: name,
      amount: amount,
      due: cleanText(formEl.due.value, 60),
      payFrom: cleanText(formEl.payFrom.value, 60),
      who: matchWho(whoRadio ? whoRadio.value : ''),
      category: matchCategory(formEl.category.value),
      sort: previous && typeof previous.sort === 'number' ? previous.sort : nextSort(),
      isSub: formEl.elements.sub.value === 'yes' ? true : formEl.elements.sub.value === 'no' ? false : null,
      cycle: CYCLES.indexOf(formEl.elements.cycle.value) === -1 ? null : formEl.elements.cycle.value,
      anchor: parseISODate(formEl.elements.anchor.value) ? formEl.elements.anchor.value : '',
      endsOn: parseISODate(formEl.elements.ends.value) ? formEl.elements.ends.value : '',
      cancelInfo: cleanText(formEl.elements.cancel.value, 300),
      prevAmount: previous ? previous.prevAmount : null,
      amountChangedAt: previous ? previous.amountChangedAt : null
    };
    if (previous && Math.abs(previous.amount - amount) >= 0.005) {
      data.prevAmount = previous.amount;
      data.amountChangedAt = new Date().toISOString();
    }
    if (wasEdit) {
      var index = state.bills.findIndex(function (b) { return b.id === data.id; });
      if (index >= 0) state.bills[index] = data;
    } else {
      state.bills.push(data);
    }
    save();
    if (householdId) {
      if (wasEdit) pushUpdate(data);
      else pushInsert([data]);
    }
    filter = 'all';
    setFilter('all');
    closeSheet();
    renderAll();
    if (householdId && data.endsOn && !cloudEndsOn) toast('Saved here. The end date will not sync until the database is updated.');
    else toast(wasEdit ? 'Bill updated' : 'Bill added');
    var node = listEl.querySelector('[data-id="' + (window.CSS && CSS.escape ? CSS.escape(data.id) : data.id) + '"]');
    if (node && node.scrollIntoView) {
      node.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
  }

  function deleteBill() {
    var bill = state.bills.find(function (b) { return b.id === editingId; });
    if (!bill) return;
    ask({
      title: 'Delete bill?',
      message: householdId
        ? 'Delete "' + bill.bill + '"? This removes it for the household.'
        : 'Delete "' + bill.bill + '"? This removes it from this device.',
      confirmText: 'Delete',
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      var id = bill.id;
      state.bills = state.bills.filter(function (b) { return b.id !== id; });
      delete state.occ[id];
      save();
      if (householdId) pushDelete(id);
      closeSheet();
      renderAll();
      toast('Bill deleted');
    });
  }

  // Drops every occurrence tick dated in the current month (the whole-bill ticks are cleared separately).
  function clearMonthOcc() {
    var prefix = monthKey() + '-';
    Object.keys(state.occ).forEach(function (id) {
      var keep = state.occ[id].filter(function (iso) { return iso.indexOf(prefix) !== 0; });
      if (keep.length) state.occ[id] = keep;
      else delete state.occ[id];
    });
  }

  function resetMonth() {
    var label = monthLabel();
    ask({
      title: 'Reset ' + label + '?',
      message: householdId
        ? 'This clears every paid tick for ' + label + ' on the shared household list. The bills stay.'
        : 'This clears every paid tick for ' + label + '. Your bills stay on this device.',
      confirmText: 'Reset for new month',
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      state.paid[monthKey()] = [];
      clearMonthOcc();
      save();
      renderAll();
      if (householdId) {
        pushResetOcc();
        pushResetPaid();
      }
      toast('Cleared paid ticks for ' + label);
    });
  }

  function loadDemo() {
    var run = function () {
      state.bills = DEMO.map(function (item) { return normalizeImported(item); });
      state.paid[monthKey()] = [];
      state.occ = {};
      save();
      setFilter('all');
      renderAll();
      toast('Loaded example bills');
      if (householdId) pushReplace(state.bills);
    };
    if (!state.bills.length && !householdId) {
      run();
      return;
    }
    ask({
      title: 'Load example bills?',
      message: householdId
        ? 'This replaces the shared household list with 5 fake bills.'
        : 'This replaces the list on this device with 5 fake bills.',
      confirmText: 'Load examples'
    }).then(function (ok) {
      if (ok) run();
    });
  }

  function shareList() {
    if (!state.bills.length) {
      toast('Add a bill before sharing.');
      return;
    }
    var url = buildShareUrl(state.bills);
    var payload = { title: 'Bills Checklist', text: 'Household bill list', url: url };
    var finishCopy = function () {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        return Promise.reject(new Error('no clipboard'));
      }
      return navigator.clipboard.writeText(url).then(function () {
        toast(url.length > 6000
          ? 'Link copied. It is long, so a notes app may hold it better than a text.'
          : 'Link copied. It includes names and amounts.');
      });
    };
    var fallback = function () {
      finishCopy().catch(function () {
        ask({
          title: 'Share list',
          message: 'Copy this link and open it on the other phone. It includes names and amounts.',
          confirmText: 'Done',
          cancelText: null,
          verbatim: url
        });
      });
    };
    if (typeof navigator.share === 'function') {
      navigator.share(payload).then(function () {}, function (err) {
        if (err && err.name === 'AbortError') return;
        fallback();
      });
      return;
    }
    fallback();
  }

  function billKey(b) {
    return [b.bill, b.amount, b.due, b.payFrom, b.who, b.category].join('\u0001');
  }

  function mergeKey(b) {
    return String(b && b.bill ? b.bill : '').trim().toLowerCase() + '\u0001' + String(roundMoney(Number(b && b.amount) || 0));
  }

  function tokenFromPaste(raw) {
    var text = String(raw || '').trim();
    if (!text) throw new Error('Paste your private link, or just the token.');
    var marker = '#import=';
    var idx = text.indexOf(marker);
    if (idx === -1) {
      var encoded = '%23import=';
      var encIdx = text.toLowerCase().indexOf(encoded);
      if (encIdx !== -1) {
        text = text.slice(encIdx + encoded.length);
        idx = 0;
        marker = '';
      }
    }
    if (idx !== -1) {
      var token = marker ? text.slice(idx + marker.length) : text;
      token = token.split(/[\s&]/)[0];
      try { token = decodeURIComponent(token); } catch (err) { /* keep raw */ }
      token = token.replace(/\s+/g, '');
      if (!token) throw new Error('That link is missing the import token.');
      return token;
    }
    var compact = text.replace(/\s+/g, '');
    if (/^[A-Za-z0-9\-_]+={0,2}$/.test(compact) && compact.replace(/=+$/g, '').length >= 32) return compact;
    throw new Error('Paste the full private link, or just the part after #import=.');
  }

  function showImportError(message) {
    importError.hidden = false;
    importError.textContent = message;
    importText.classList.add('invalid');
    importText.setAttribute('aria-invalid', 'true');
  }

  function clearImportError() {
    importError.hidden = true;
    importError.textContent = '';
    importText.classList.remove('invalid');
    importText.removeAttribute('aria-invalid');
  }

  function openImport() {
    if (sheetEl && !sheetEl.hidden) closeSheet();
    clearImportError();
    importGen += 1;
    importReturn = document.activeElement;
    importSheet.hidden = false;
    importSheet.classList.remove('open');
    syncLock();
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        importSheet.classList.add('open');
        syncLock();
        importText.focus();
      });
    });
  }

  function closeImport() {
    var gen = ++importGen;
    var back = importReturn;
    importSheet.classList.remove('open');
    syncLock();
    setTimeout(function () {
      if (gen !== importGen) return;
      importSheet.hidden = true;
      syncLock();
      if (back && back.isConnected && typeof back.focus === 'function') {
        try { back.focus(); } catch (err) { /* ignore */ }
      }
    }, reduceMotion() ? 0 : 280);
  }

  function replaceBills(bills) {
    state.bills = bills;
    state.paid[monthKey()] = [];
    state.occ = {};
    save();
    setFilter('all');
    renderAll();
    toast('Loaded ' + billsWord(bills.length));
    if (householdId) pushReplace(state.bills);
  }

  function mergeBills(bills) {
    var seen = new Set(state.bills.map(mergeKey));
    var added = [];
    bills.forEach(function (bill) {
      var key = mergeKey(bill);
      if (seen.has(key)) return;
      seen.add(key);
      if (typeof bill.sort !== 'number') bill.sort = nextSort();
      state.bills.push(bill);
      added.push(bill);
    });
    save();
    setFilter('all');
    renderAll();
    toast(added.length ? 'Added ' + billsWord(added.length) : 'Those bills are already on this device.');
    if (householdId && added.length) pushInsert(added);
  }

  function submitImport(event) {
    event.preventDefault();
    clearImportError();
    var token;
    try { token = tokenFromPaste(importText.value); }
    catch (err) {
      showImportError(err.message);
      importText.focus();
      return;
    }
    var bills;
    try { bills = decodeBills(token); }
    catch (err2) {
      showImportError(err2.message || 'That import link could not be read.');
      importText.focus();
      return;
    }
    mergeBills(bills);
    importText.value = '';
    closeImport();
  }

  function readImportToken() {
    var hash = location.hash || '';
    var prefix = '#import=';
    if (hash.indexOf(prefix) !== 0) return null;
    var token = hash.slice(prefix.length);
    try { token = decodeURIComponent(token); } catch (err) { /* keep raw */ }
    return token;
  }

  function clearHash() {
    var next = location.pathname + location.search;
    try {
      history.replaceState(null, '', next || './');
    } catch (err) {
      try { location.hash = ''; } catch (err2) { /* ignore */ }
    }
  }

  function billsWord(n) {
    return n + ' ' + (n === 1 ? 'bill' : 'bills');
  }

  function runImport(token) {
    var bills;
    try {
      bills = decodeBills(token);
    } catch (err) {
      toast(err.message || 'That import link could not be read.');
      return Promise.resolve();
    }
    mergeBills(bills);
    return Promise.resolve();
  }

  function consumeImport() {
    var token = readImportToken();
    if (token == null || importBusy) return;
    clearHash();
    importBusy = true;
    Promise.resolve(runImport(token)).then(function () {
      importBusy = false;
    }, function () {
      importBusy = false;
    });
  }

  function onListClick(event) {
    var target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('[data-action="demo"]')) { loadDemo(); return; }
    if (target.closest('[data-action="import"]')) { openImport(); return; }
    if (target.closest('[data-action="add"]')) { openNew(); return; }
    if (target.closest('[data-action="show-all"]')) { setFilter('all'); return; }
    if (target.closest('[data-action="ended"]')) { openEnded(); return; }
    var check = target.closest('.check');
    if (check) { togglePaid(check); return; }
    var main = target.closest('.bill-main');
    if (main) {
      var card = main.closest('.bill');
      if (card) openEdit(card.dataset.id);
    }
  }

  function visibleFields(root) {
    return Array.prototype.filter.call(
      root.querySelectorAll('button, input, select, textarea'),
      function (node) {
        if (node.disabled || node.hidden) return false;
        if (node.closest('[hidden]')) return false;
        return true;
      }
    );
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      if (!modalEl.hidden) {
        event.preventDefault();
        closeModal(modalCancel.hidden ? true : false);
        return;
      }
      if (gsheet && !gsheet.hidden) {
        event.preventDefault();
        closeG();
        return;
      }
      if (!sheetEl.hidden) {
        event.preventDefault();
        closeSheet();
        return;
      }
      if (importSheet && !importSheet.hidden) {
        event.preventDefault();
        closeImport();
        return;
      }
      if (passwordSheet && !passwordSheet.hidden) {
        event.preventDefault();
        closePasswordSheet();
        return;
      }
      if (authSheet && !authSheet.hidden) {
        event.preventDefault();
        closeAuth();
      }
      return;
    }
    if (event.key !== 'Tab') return;
    var root = null;
    if (!modalEl.hidden) root = modalEl.querySelector('.modal-card');
    else if (gsheet && !gsheet.hidden) root = gsheet.querySelector('.sheet');
    else if (!sheetEl.hidden) root = sheetEl.querySelector('.sheet');
    else if (importSheet && !importSheet.hidden) root = importSheet.querySelector('.sheet');
    else if (passwordSheet && !passwordSheet.hidden) root = passwordSheet.querySelector('.sheet');
    else if (authSheet && !authSheet.hidden) root = authSheet.querySelector('.sheet');
    if (!root) return;
    var nodes = visibleFields(root);
    if (!nodes.length) return;
    var first = nodes[0];
    var last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function onStorage(event) {
    if (event.key !== KEY) return;
    if (householdId) return;
    if ((gsheet && !gsheet.hidden) || (sheetEl && !sheetEl.hidden) || (importSheet && !importSheet.hidden) || (authSheet && !authSheet.hidden) || (modalEl && !modalEl.hidden)) return;
    state = loadState();
    renderAll();
  }

  function buildFormOptions() {
    var whoBox = document.getElementById('who-picks');
    var options = [{ value: 'any', label: 'Any' }].concat(WHO.map(function (name) {
      return { value: name, label: name };
    }));
    options.forEach(function (opt) {
      var label = document.createElement('label');
      var input = document.createElement('input');
      input.type = 'radio';
      input.name = 'who';
      input.value = opt.value;
      input.checked = opt.value === 'any';
      input.defaultChecked = opt.value === 'any';
      var span = document.createElement('span');
      span.textContent = opt.label;
      label.append(input, span);
      whoBox.appendChild(label);
    });
    var select = document.getElementById('category');
    CATEGORIES.forEach(function (cat) {
      var option = document.createElement('option');
      option.value = cat;
      option.textContent = cat;
      option.selected = cat === 'Other';
      option.defaultSelected = cat === 'Other';
      select.appendChild(option);
    });
  }

  function bind() {
    document.getElementById('add-btn').addEventListener('click', openNew);
    shareBtn.addEventListener('click', shareList);
    resetBtn.addEventListener('click', resetMonth);
    document.getElementById('import-btn').addEventListener('click', openImport);
    document.getElementById('import-close').addEventListener('click', closeImport);
    document.getElementById('import-scrim').addEventListener('click', closeImport);
    document.getElementById('import-form').addEventListener('submit', submitImport);
    importText.addEventListener('input', clearImportError);
    signInBtn.addEventListener('click', openAuth);
    signOutBtn.addEventListener('click', signOut);
    uploadLocalBtn.addEventListener('click', uploadDeviceInstead);
    document.getElementById('auth-close').addEventListener('click', closeAuth);
    document.getElementById('auth-scrim').addEventListener('click', closeAuth);
    document.getElementById('auth-form').addEventListener('submit', signInWithPassword);
    authEmail.addEventListener('input', clearAuthError);
    if (authPassword) authPassword.addEventListener('input', clearAuthError);
    if (changePasswordBtn) changePasswordBtn.addEventListener('click', openPasswordSheet);
    var passwordClose = document.getElementById('password-close');
    var passwordScrim = document.getElementById('password-scrim');
    var passwordForm = document.getElementById('password-form');
    if (passwordClose) passwordClose.addEventListener('click', closePasswordSheet);
    if (passwordScrim) passwordScrim.addEventListener('click', closePasswordSheet);
    if (passwordForm) passwordForm.addEventListener('submit', saveNewPassword);
    demoFooter.addEventListener('click', loadDemo);
    document.getElementById('sheet-close').addEventListener('click', closeSheet);
    document.getElementById('sheet-scrim').addEventListener('click', closeSheet);
    deleteBtn.addEventListener('click', deleteBill);
    formEl.addEventListener('submit', saveForm);
    modalOk.addEventListener('click', function () { closeModal(true); });
    modalAlt.addEventListener('click', function () { closeModal('merge'); });
    modalCancel.addEventListener('click', function () { closeModal(false); });
    document.getElementById('modal-scrim').addEventListener('click', function () {
      closeModal(modalCancel.hidden ? true : false);
    });
    listEl.addEventListener('click', onListClick);
    document.getElementById('gsheet-close').addEventListener('click', closeG);
    document.getElementById('gsheet-scrim').addEventListener('click', closeG);
    tabbar.querySelectorAll('.tab').forEach(function (btn) {
      btn.addEventListener('click', function () { showTab(btn.dataset.tab, true); });
    });
    ['calendar', 'payday', 'debts', 'more'].forEach(function (name) {
      document.getElementById('view-' + name).addEventListener('click', onViewClick);
    });
    window.addEventListener('beforeprint', buildPrint);
    document.addEventListener('keydown', onKey);
    window.addEventListener('hashchange', function () { consumeImport(); });
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onAppVisible);
    window.addEventListener('focus', onAppVisible);
    formEl.addEventListener('input', syncFormExtras);
    formEl.addEventListener('change', syncFormExtras);
    formEl.addEventListener('input', function (event) {
      var t = event.target;
      if (!(t instanceof HTMLElement)) return;
      t.classList.remove('invalid');
      t.removeAttribute('aria-invalid');
      var wrap = t.closest('.money-input');
      if (wrap) wrap.classList.remove('invalid');
      var field = t.closest('.field');
      var hint = field && field.querySelector('.hint');
      if (hint) hint.remove();
    });
  }

  function cacheDom() {
    appEl = document.getElementById('app');
    listEl = document.getElementById('list');
    filtersEl = document.getElementById('filters');
    formEl = document.getElementById('bill-form');
    sheetEl = document.getElementById('sheet');
    importSheet = document.getElementById('import-sheet');
    importText = document.getElementById('import-text');
    importError = document.getElementById('import-error');
    authSheet = document.getElementById('auth-sheet');
    authEmail = document.getElementById('auth-email');
    authPassword = document.getElementById('auth-password');
    authSend = document.getElementById('auth-send');
    authError = document.getElementById('auth-error');
    authNote = document.getElementById('auth-note');
    signInBtn = document.getElementById('sign-in-btn');
    signedInBox = document.getElementById('signed-in');
    accountEmail = document.getElementById('account-email');
    signOutBtn = document.getElementById('sign-out-btn');
    changePasswordBtn = document.getElementById('change-password-btn');
    uploadLocalBtn = document.getElementById('upload-local-btn');
    passwordSheet = document.getElementById('password-sheet');
    passwordNew = document.getElementById('password-new');
    passwordConfirm = document.getElementById('password-confirm');
    passwordSave = document.getElementById('password-save');
    passwordError = document.getElementById('password-error');
    syncNote = document.getElementById('sync-note');
    modalEl = document.getElementById('modal');
    stillEl = document.getElementById('still');
    totalEl = document.getElementById('total');
    paidEl = document.getElementById('paid');
    barFill = document.getElementById('bar-fill');
    ringValue = document.getElementById('ring-value');
    ringWrap = document.getElementById('ring-wrap');
    ringLabel = document.getElementById('ring-label');
    stillLabel = document.getElementById('still-label');
    eyebrow = document.getElementById('eyebrow');
    shareBtn = document.getElementById('share-btn');
    resetBtn = document.getElementById('reset-btn');
    deleteBtn = document.getElementById('delete-btn');
    sheetTitle = document.getElementById('sheet-title');
    demoFooter = document.getElementById('demo-footer');
    modalTitle = document.getElementById('modal-title');
    modalBody = document.getElementById('modal-body');
    modalLink = document.getElementById('modal-link');
    modalCancel = document.getElementById('modal-cancel');
    modalAlt = document.getElementById('modal-alt');
    modalOk = document.getElementById('modal-ok');
    modalActions = document.getElementById('modal-actions');
    toastEl = document.getElementById('toast');
    gsheet = document.getElementById('gsheet');
    gBody = document.getElementById('gsheet-body');
    gTitle = document.getElementById('gsheet-title');
    tabbar = document.getElementById('tabbar');
    tabInd = document.getElementById('tab-ind');
    bannerEl = document.getElementById('due-banner');
    recapEl = document.getElementById('recap');
    printEl = document.getElementById('print-area');
  }

  function nextSort() {
    var max = -1;
    state.bills.forEach(function (bill) {
      if (typeof bill.sort === 'number' && bill.sort > max) max = bill.sort;
    });
    return max + 1;
  }

  function toCloud(bill, sort, paid) {
    var row = {
      id: bill.id,
      household_id: householdId,
      bill: bill.bill,
      amount: bill.amount,
      due: bill.due || '',
      pay_from: bill.payFrom || '',
      who: bill.who || '',
      category: bill.category || 'Other',
      paid: Boolean(paid),
      sort: sort,
      updated_by: userId,
      is_subscription: bill.isSub === true || bill.isSub === false ? bill.isSub : null,
      billing_cycle: bill.cycle || null,
      anchor_date: bill.anchor || null,
      cancel_info: bill.cancelInfo || null
    };
    if (cloudEndsOn) row.ends_on = bill.endsOn || null;
    return row;
  }

  function fromCloud(row) {
    var bill = {
      id: row.id,
      bill: cleanText(row.bill, 80),
      amount: roundMoney(Number(row.amount) || 0),
      due: cleanText(row.due, 60),
      payFrom: cleanText(row.pay_from, 60),
      who: matchWho(row.who),
      category: matchCategory(row.category),
      sort: row.sort == null || !Number.isFinite(Number(row.sort)) ? null : Number(row.sort),
      isSub: row.is_subscription === true || row.is_subscription === false ? row.is_subscription : null,
      cycle: CYCLES.indexOf(row.billing_cycle) === -1 ? null : row.billing_cycle,
      anchor: parseISODate(row.anchor_date) ? String(row.anchor_date).slice(0, 10) : '',
      endsOn: parseISODate(row.ends_on) ? String(row.ends_on).slice(0, 10) : '',
      cancelInfo: cleanText(row.cancel_info, 300),
      prevAmount: numOrNull(row.prev_amount),
      amountChangedAt: row.amount_changed_at || null
    };
    return bill;
  }

  // The ends_on column only exists once sql/04 is applied; until then it is left out of writes.
  function noteCloudColumns(rows) {
    if (rows && rows.length) cloudEndsOn = Object.prototype.hasOwnProperty.call(rows[0], 'ends_on');
  }

  function applyCloudRows(rows) {
    noteCloudColumns(rows);
    var bills = (rows || []).map(fromCloud);
    var paidIds = (rows || []).filter(function (row) { return row.paid; }).map(function (row) { return row.id; });
    var before = stateSig();
    state.bills = bills;
    state.paid[monthKey()] = paidIds;
    var known = new Set(bills.map(function (b) { return b.id; }));
    Object.keys(state.occ).forEach(function (id) { if (!known.has(id)) delete state.occ[id]; });
    if (stateSig() === before) return;
    save();
    renderAll();
  }

  function billExtraSig(bill) {
    return [bill.isSub, bill.cycle || '', bill.anchor || '', bill.endsOn || '', bill.cancelInfo || '',
      bill.prevAmount == null ? '' : bill.prevAmount, bill.amountChangedAt || ''].join('|');
  }

  function contentSig(bills, paidIds) {
    var paid = new Set(paidIds || []);
    return (bills || []).map(function (bill) {
      return [
        bill.bill, bill.amount, bill.due || '', bill.payFrom || '', bill.who || '', bill.category || '',
        billExtraSig(bill), paid.has(bill.id) ? '1' : '0'
      ].join('\u0001');
    }).sort().join('\n');
  }

  function loadBackup() {
    try {
      var raw = sessionStorage.getItem(BACKUP_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      deviceBackup = parsed && Array.isArray(parsed.bills) ? parsed : null;
    } catch (err) {
      deviceBackup = null;
    }
  }

  function rememberBackup(bills, paidIds) {
    deviceBackup = {
      bills: bills.map(function (bill) { return persistShape(bill); }),
      paidIds: (paidIds || []).slice(),
      occ: JSON.parse(JSON.stringify(state.occ))
    };
    try { sessionStorage.setItem(BACKUP_KEY, JSON.stringify(deviceBackup)); } catch (err) { /* ignore */ }
  }

  function clearBackup() {
    deviceBackup = null;
    try { sessionStorage.removeItem(BACKUP_KEY); } catch (err) { /* ignore */ }
  }

  function renderAccount() {
    if (!signInBtn || !signedInBox) return;
    var on = Boolean(householdId);
    signInBtn.hidden = on || !supabase;
    signedInBox.hidden = !on;
    if (accountEmail) accountEmail.textContent = on ? userEmail : '';
    if (uploadLocalBtn) uploadLocalBtn.hidden = !(on && deviceBackup && deviceBackup.bills && deviceBackup.bills.length);
    if (syncNote) {
      syncNote.textContent = on
        ? 'Synced for ' + (userEmail || 'this household') + '. Changes show up live.'
        : 'Saved on this phone. Reset clears this month’s ticks.';
    }
    if (!supabase && signInBtn) signInBtn.hidden = true;
  }

  function reportCloudError(fallback) {
    toast(fallback || 'Could not sync that change.');
    refreshFromCloud();
    loadOccurrences();
  }

  function muteRemote(delay) {
    remoteMuted += 1;
    var done = false;
    return function unmute() {
      if (done) return;
      done = true;
      setTimeout(function () {
        remoteMuted = Math.max(0, remoteMuted - 1);
      }, typeof delay === 'number' ? delay : 800);
    };
  }

  function stateSig() {
    var paid = new Set(state.paid[monthKey()] || []);
    var bills = state.bills.map(function (bill) {
      return [
        bill.id, bill.bill, bill.amount, bill.due || '', bill.payFrom || '',
        bill.who || '', bill.category || '', String(bill.sort == null ? '' : bill.sort),
        billExtraSig(bill), paid.has(bill.id) ? '1' : '0', (state.occ[bill.id] || []).join(',')
      ].join('\u0001');
    }).sort().join('\n');
    return bills + '\n#' + (trackOcc() ? 'occ' : 'month');
  }

  function refreshFromCloud() {
    if (!supabase || !householdId) return Promise.resolve();
    return supabase.from('bills').select('*').order('sort', { ascending: true, nullsFirst: false }).then(function (res) {
      if (res.error || remoteMuted) return;
      applyCloudRows(res.data || []);
    });
  }

  function scheduleRefreshFromCloud() {
    if (!supabase || !householdId) return;
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () {
      refreshTimer = 0;
      refreshFromCloud();
      if (!remoteMuted) loadOccurrences();
    }, 80);
  }

  function onAppVisible() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (householdId && rolloverMonth && rolloverMonth !== monthKey()) {
      runRollover().then(function (outcome) {
        if (outcome === 'reset') toast('New month \u2014 paid ticks reset (last month saved to history)');
        return refreshFromCloud().then(loadOccurrences).then(function () { return loadAllExtras(false); });
      });
      return;
    }
    if (!householdId && rolloverMonth && rolloverMonth !== monthKey()) {
      rolloverMonth = monthKey();
      renderAll();
    }
    scheduleRefreshFromCloud();
    if (householdId) loadAllExtras(false);
  }

  function runRollover() {
    if (!supabase || !householdId) return Promise.resolve(null);
    rolloverMonth = monthKey();
    return Promise.resolve(supabase.rpc('bills_month_rollover', { p_household: householdId })).then(function (res) {
      return res && !res.error ? res.data : null;
    }, function () { return null; });
  }

  /* ---------- Occurrence ticks for biweekly bills (bill_occurrence_paid) ---------- */

  var OCC_TABLE = 'bill_occurrence_paid';

  // Loads the household's ticked occurrences. If the table is missing or errors, biweekly bills
  // fall back to the old one-tick-per-month behaviour (occCloud stays false).
  function loadOccurrences() {
    if (!supabase || !householdId) return Promise.resolve();
    var id = householdId;
    return Promise.resolve(
      supabase.from(OCC_TABLE).select('bill_id, occ_date').order('occ_date', { ascending: false }).limit(5000)
    ).then(function (res) {
      if (id !== householdId) return;
      if (!res || res.error) {
        if (occCloud !== true) occCloud = false;
        return;
      }
      var map = {};
      (res.data || []).forEach(function (row) {
        var iso = String(row.occ_date || '').slice(0, 10);
        if (!row.bill_id || !parseISODate(iso)) return;
        if (!map[row.bill_id]) map[row.bill_id] = [];
        map[row.bill_id].push(iso);
      });
      Object.keys(map).forEach(function (bid) { map[bid].sort(); });
      var before = stateSig();
      occCloud = true;
      state.occ = map;
      subscribeOcc();
      if (stateSig() === before) return;
      save();
      renderAll();
    }, function () {
      if (id === householdId && occCloud !== true) occCloud = false;
    });
  }

  function pushOcc(bill, iso, paid) {
    if (!supabase || !householdId || occCloud !== true) return;
    var unmute = muteRemote();
    var table = supabase.from(OCC_TABLE);
    var req = paid
      ? table.upsert({ bill_id: bill.id, household_id: householdId, occ_date: iso, paid_by: userId },
        { onConflict: 'bill_id,occ_date', ignoreDuplicates: true })
      : table.delete().eq('bill_id', bill.id).eq('occ_date', iso);
    Promise.resolve(req).then(function (res) {
      unmute();
      if (res && res.error) reportCloudError('Could not sync that change.');
    }, function () { unmute(); reportCloudError('Could not sync that change.'); });
  }

  function pushOccRows(pairs) {
    if (!supabase || !householdId || occCloud !== true || !pairs.length) return Promise.resolve();
    var unmute = muteRemote();
    var rows = pairs.map(function (p) {
      return { bill_id: p.id, household_id: householdId, occ_date: p.iso, paid_by: userId };
    });
    return Promise.resolve(supabase.from(OCC_TABLE).upsert(rows, { onConflict: 'bill_id,occ_date', ignoreDuplicates: true })).then(function (res) {
      unmute();
      if (res && res.error) toast('Could not sync the paid dates.');
    }, function () { unmute(); toast('Could not sync the paid dates.'); });
  }

  function occPairs(ids) {
    var out = [];
    ids.forEach(function (id) {
      (state.occ[id] || []).forEach(function (iso) { out.push({ id: id, iso: iso }); });
    });
    return out;
  }

  function pushResetOcc() {
    if (!supabase || !householdId || occCloud !== true) return;
    var first = monthKey() + '-01';
    var d = new Date();
    var last = monthKey() + '-' + String(daysInMonthOf(d.getFullYear(), d.getMonth()));
    var unmute = muteRemote();
    Promise.resolve(supabase.from(OCC_TABLE).delete().eq('household_id', householdId).gte('occ_date', first).lte('occ_date', last)).then(function (res) {
      unmute();
      if (res && res.error) reportCloudError('Could not sync the reset.');
    }, function () { unmute(); reportCloudError('Could not sync the reset.'); });
  }

  function onRemoteOcc(payload) {
    if (remoteMuted || !payload || occCloud !== true) return;
    var event = payload.eventType || payload.event;
    var row = event === 'DELETE' ? payload.old : payload.new;
    if (!row || !row.bill_id || !row.occ_date) return;
    if (event !== 'DELETE' && row.household_id && householdId && row.household_id !== householdId) return;
    var bill = state.bills.find(function (b) { return b.id === row.bill_id; });
    if (!bill) return;
    var before = stateSig();
    setOccPaid(bill.id, String(row.occ_date).slice(0, 10), event !== 'DELETE');
    mirrorPaidFlag(bill, dctx());
    if (stateSig() === before) return;
    save();
    renderAll();
  }

  // Its own channel, so a missing table or publication can never take the bills channel down with it.
  function subscribeOcc() {
    if (!supabase || !householdId || !realtimeChannel || occChannel || occCloud !== true) return;
    var filter = 'household_id=eq.' + householdId;
    occChannel = supabase.channel('household-occ:' + householdId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: OCC_TABLE, filter: filter }, onRemoteOcc)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: OCC_TABLE, filter: filter }, onRemoteOcc)
      // The old row of a DELETE only has the primary key, so it cannot be filtered by household.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: OCC_TABLE }, onRemoteOcc);
    occChannel.subscribe();
  }

  /* ---------- Household extras: settings, goals, debts, history ---------- */

  var EXTRA_TABLES = ['household_settings', 'savings_goals', 'debts', 'bill_history'];

  function goalFromCloud(row) {
    return cleanGoal({
      id: row.id, name: row.name, monthlyTarget: row.monthly_target, savedMonth: row.saved_this_month,
      targetTotal: row.target_total, savedTotal: row.saved_total, month: row.month, sort: row.sort
    });
  }

  function goalToCloud(g, sort) {
    return {
      id: g.id, household_id: householdId, name: g.name, monthly_target: g.monthlyTarget,
      saved_this_month: g.savedMonth, target_total: g.targetTotal, saved_total: g.savedTotal,
      month: g.month, sort: typeof sort === 'number' ? sort : (g.sort == null ? 0 : g.sort),
      updated_at: new Date().toISOString()
    };
  }

  function debtFromCloud(row) {
    return cleanDebt({
      id: row.id, billId: row.bill_id, name: row.name, balance: row.balance, payment: row.payment,
      frequency: row.frequency, apr: row.apr, who: row.who, notes: row.notes, sort: row.sort
    });
  }

  function debtToCloud(d) {
    return {
      id: d.id, household_id: householdId, bill_id: d.billId || null, name: d.name, balance: d.balance,
      payment: d.payment, frequency: d.frequency, apr: d.apr, who: d.who || '', notes: d.notes || '',
      sort: d.sort == null ? 0 : d.sort, updated_at: new Date().toISOString()
    };
  }

  function settingsToCloud(st) {
    return {
      household_id: householdId, payday_anchor: st.paydayAnchor || null, pay_amount: st.payAmount,
      pay_frequency_days: st.payFreq, due_soon_days: st.dueSoon, updated_at: new Date().toISOString()
    };
  }

  function loadExtra(table) {
    if (!supabase || !householdId) return Promise.resolve();
    var q = supabase.from(table).select('*');
    if (table === 'savings_goals' || table === 'debts') q = q.order('sort', { ascending: true, nullsFirst: false });
    if (table === 'bill_history') q = q.order('month', { ascending: false }).limit(3000);
    return Promise.resolve(q).then(function (res) {
      if (!res || res.error || !householdId) return;
      var rows = res.data || [];
      if (table === 'household_settings') {
        if (rows.length) {
          state.settings = cleanSettings({
            paydayAnchor: rows[0].payday_anchor, payAmount: rows[0].pay_amount,
            payFreq: rows[0].pay_frequency_days, dueSoon: rows[0].due_soon_days
          });
        }
      } else if (table === 'savings_goals') {
        state.goals = rows.map(goalFromCloud).filter(Boolean);
      } else if (table === 'debts') {
        state.debts = rows.map(debtFromCloud).filter(Boolean);
      } else {
        historyRows = rows.map(function (r) {
          return { billId: r.bill_id, month: String(r.month || ''), bill: cleanText(r.bill, 80), amount: Number(r.amount) || 0, paid: Boolean(r.paid) };
        });
      }
      save();
    }, function () {});
  }

  function loadAllExtras(uploadLocal) {
    var before = state.goals.length + state.debts.length;
    var localGoals = state.goals.slice();
    var localDebts = state.debts.slice();
    var localSettings = state.settings;
    return Promise.all(EXTRA_TABLES.map(loadExtra)).then(function () {
      if (uploadLocal && householdId) {
        // First sign-in on a device that already had local goals/debts: keep them by uploading when the household has none.
        if (!state.goals.length && localGoals.length) {
          state.goals = localGoals;
          localGoals.forEach(function (g, i) { pushRow('savings_goals', goalToCloud(g, i)); });
        }
        if (!state.debts.length && localDebts.length) {
          state.debts = localDebts;
          localDebts.forEach(function (d) { pushRow('debts', debtToCloud(d)); });
        }
        if (!state.settings.paydayAnchor && localSettings.paydayAnchor) {
          state.settings = localSettings;
          pushRow('household_settings', settingsToCloud(state.settings), 'household_id');
        }
        save();
      }
      void before;
      renderAll();
    });
  }

  function scheduleExtra(table) {
    if (remoteMuted) return;
    clearTimeout(extraTimers[table]);
    extraTimers[table] = setTimeout(function () {
      loadExtra(table).then(renderAll);
    }, 120);
  }

  function pushRow(table, row, conflict) {
    if (!supabase || !householdId) return;
    var unmute = muteRemote();
    Promise.resolve(supabase.from(table).upsert(row, { onConflict: conflict || 'id' })).then(function (res) {
      unmute();
      if (res && res.error) toast('Could not sync that change.');
    }, function () { unmute(); toast('Could not sync that change.'); });
  }

  function pushRowDelete(table, id) {
    if (!supabase || !householdId) return;
    var unmute = muteRemote();
    Promise.resolve(supabase.from(table).delete().eq('id', id).eq('household_id', householdId)).then(function (res) {
      unmute();
      if (res && res.error) toast('Could not sync that change.');
    }, function () { unmute(); toast('Could not sync that change.'); });
  }

  function pushUpdate(bill) {
    if (!supabase || !householdId) return;
    var sort = typeof bill.sort === 'number' ? bill.sort : nextSort();
    bill.sort = sort;
    var unmute = muteRemote();
    var fields = {
      household_id: householdId,
      bill: bill.bill,
      amount: bill.amount,
      due: bill.due || '',
      pay_from: bill.payFrom || '',
      who: bill.who || '',
      category: bill.category || 'Other',
      sort: sort,
      updated_by: userId,
      is_subscription: bill.isSub === true || bill.isSub === false ? bill.isSub : null,
      billing_cycle: bill.cycle || null,
      anchor_date: bill.anchor || null,
      cancel_info: bill.cancelInfo || null
    };
    // For per-occurrence bills the server keeps bills.paid in step with the occurrence rows; writing it
    // here from a stale local copy would flip an occurrence.
    if (!occMode(bill, dctx())) fields.paid = isPaid(bill.id);
    if (cloudEndsOn) fields.ends_on = bill.endsOn || null;
    supabase.from('bills').update(fields).eq('id', bill.id).eq('household_id', householdId).then(function (res) {
      unmute();
      if (res.error) reportCloudError('Could not sync that change.');
      else setTimeout(refreshFromCloud, 1000);
    }, function () { unmute(); reportCloudError('Could not sync that change.'); });
  }

  function pushInsert(bills) {
    if (!supabase || !householdId || !bills.length) return;
    var unmute = muteRemote();
    var ctx = dctx();
    var rows = bills.map(function (bill) {
      if (typeof bill.sort !== 'number') bill.sort = nextSort();
      return toCloud(bill, bill.sort, billFlag(bill, ctx));
    });
    return supabase.from('bills').insert(rows).then(function (res) {
      unmute();
      if (res.error) { reportCloudError('Could not sync the new bills.'); return false; }
      return true;
    }, function () { unmute(); reportCloudError('Could not sync the new bills.'); return false; });
  }

  function pushPaid(id, paid) {
    if (!supabase || !householdId) return;
    var unmute = muteRemote();
    supabase.from('bills').update({
      paid: paid,
      household_id: householdId,
      updated_by: userId
    }).eq('id', id).eq('household_id', householdId).then(function (res) {
      unmute();
      if (res.error) reportCloudError('Could not sync that change.');
    }, function () { unmute(); reportCloudError('Could not sync that change.'); });
  }

  function pushDelete(id) {
    if (!supabase || !householdId) return;
    var unmute = muteRemote();
    supabase.from('bills').delete().eq('id', id).eq('household_id', householdId).then(function (res) {
      unmute();
      if (res.error) reportCloudError('Could not sync that change.');
    }, function () { unmute(); reportCloudError('Could not sync that change.'); });
  }

  function pushResetPaid() {
    if (!supabase || !householdId) return;
    var unmute = muteRemote();
    supabase.from('bills').update({
      paid: false,
      household_id: householdId,
      updated_by: userId
    }).eq('household_id', householdId).then(function (res) {
      unmute();
      if (res.error) reportCloudError('Could not sync the reset.');
    }, function () { unmute(); reportCloudError('Could not sync the reset.'); });
  }

  function pushReplace(bills) {
    if (!supabase || !householdId) return Promise.resolve();
    var unmute = muteRemote(1200);
    var ctx = dctx();
    var rows = bills.map(function (bill, index) {
      var sort = typeof bill.sort === 'number' ? bill.sort : index;
      bill.sort = sort;
      return toCloud(bill, sort, billFlag(bill, ctx));
    });
    return supabase.from('bills').delete().eq('household_id', householdId).then(function (del) {
      if (del.error) throw del.error;
      if (!rows.length) return { error: null };
      return supabase.from('bills').insert(rows);
    }).then(function (ins) {
      unmute();
      if (ins && ins.error) throw ins.error;
    }).catch(function () {
      unmute();
      reportCloudError('Could not sync the list.');
    });
  }

  function onRemote(payload) {
    if (remoteMuted || !payload) return;
    var event = payload.eventType || payload.event;
    var before = stateSig();
    if (event === 'DELETE') {
      var oldId = payload.old && payload.old.id;
      if (!oldId) return;
      if (!state.bills.some(function (bill) { return bill.id === oldId; })) return;
      state.bills = state.bills.filter(function (bill) { return bill.id !== oldId; });
      var key = monthKey();
      state.paid[key] = (state.paid[key] || []).filter(function (id) { return id !== oldId; });
      delete state.occ[oldId];
      if (stateSig() === before) return;
      save();
      renderAll();
      return;
    }
    var row = payload.new;
    if (!row || !row.id) return;
    if (row.household_id && householdId && row.household_id !== householdId) return;
    noteCloudColumns([row]);
    var bill = fromCloud(row);
    var index = state.bills.findIndex(function (item) { return item.id === bill.id; });
    if (index >= 0) state.bills[index] = bill;
    else state.bills.push(bill);
    var paidKey = monthKey();
    var paid = new Set(state.paid[paidKey] || []);
    if (row.paid) paid.add(bill.id);
    else paid.delete(bill.id);
    state.paid[paidKey] = Array.from(paid);
    if (stateSig() === before) return;
    save();
    renderAll();
  }

  function subscribe(session) {
    if (!supabase || !householdId) return;
    unsubscribe();
    if (session && session.access_token && supabase.realtime && supabase.realtime.setAuth) {
      supabase.realtime.setAuth(session.access_token);
    }
    var filter = 'household_id=eq.' + householdId;
    realtimeChannel = supabase.channel('household-bills:' + householdId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bills', filter: filter }, onRemote)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'bills', filter: filter }, onRemote)
      // DELETE cannot use the household_id filter while replica identity is default
      // (old row has only the primary key, so that filter would drop every delete).
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'bills' }, onRemote);
    ['household_settings', 'savings_goals', 'debts'].forEach(function (table) {
      realtimeChannel = realtimeChannel.on('postgres_changes', { event: '*', schema: 'public', table: table, filter: filter }, function () {
        scheduleExtra(table);
      });
    });
    realtimeChannel.subscribe();
    subscribeOcc();
  }

  function unsubscribe() {
    if (supabase && realtimeChannel) supabase.removeChannel(realtimeChannel);
    realtimeChannel = null;
    if (supabase && occChannel) supabase.removeChannel(occChannel);
    occChannel = null;
  }

  function clearSignedIn() {
    householdId = null;
    userEmail = '';
    userId = null;
    occCloud = null;
    signInSettled = false;
    unsubscribe();
    renderAccount();
  }

  function reconcile(snapshot, paidIds, snapshotOcc) {
    return supabase.from('bills').select('*').order('sort', { ascending: true, nullsFirst: false }).then(function (res) {
      if (res.error) throw res.error;
      var cloud = res.data || [];
      noteCloudColumns(cloud);
      var merged = cloud.map(fromCloud);
      var seen = new Set(merged.map(mergeKey));
      var added = [];
      (snapshot || []).forEach(function (bill) {
        var copy = persistShape(bill);
        if (seen.has(mergeKey(copy))) return;
        seen.add(mergeKey(copy));
        if (typeof copy.sort !== 'number') copy.sort = nextSort();
        merged.push(copy);
        added.push(copy);
      });
      var localPaidKeys = new Set();
      (snapshot || []).forEach(function (bill) {
        if ((paidIds || []).indexOf(bill.id) >= 0) localPaidKeys.add(mergeKey(bill));
      });
      var paid = new Set();
      cloud.forEach(function (row) { if (row.paid) paid.add(row.id); });
      merged.forEach(function (bill) {
        if (localPaidKeys.has(mergeKey(bill))) paid.add(bill.id);
      });
      state.bills = merged;
      state.paid[monthKey()] = Array.from(paid);
      // Ticks this device had for bills the household did not have yet go up with those bills.
      var addedIds = added.map(function (bill) { return bill.id; });
      if (occCloud === true) {
        addedIds.forEach(function (id) {
          if (snapshotOcc && snapshotOcc[id] && snapshotOcc[id].length) state.occ[id] = snapshotOcc[id].slice();
        });
      }
      save();
      renderAll();
      clearBackup();
      renderAccount();
      if (added.length) {
        return Promise.resolve(pushInsert(added)).then(function (ok) {
          if (ok) return pushOccRows(occPairs(addedIds));
        });
      }
      return null;
    });
  }

  function joinAndSync(session, token) {
    userEmail = (session.user && session.user.email) || '';
    userId = session.user && session.user.id;
    return supabase.rpc('join_household').then(function (res) {
      if (token !== sessionToken) return;
      if (res.error || !res.data) {
        joinDenied = true;
        clearSignedIn();
        openAuth();
        showAuthError('Only invited household members can sync.');
        supabase.auth.signOut();
        return;
      }
      joinDenied = false;
      householdId = typeof res.data === 'string' ? res.data : String(res.data);
      var snapshot = state.bills.map(persistShape);
      var paidIds = (state.paid[monthKey()] || []).slice();
      var snapshotOcc = JSON.parse(JSON.stringify(state.occ));
      clearAuthError();
      if (authSheet && !authSheet.hidden) closeAuth();
      renderAccount();
      return runRollover().then(function (outcome) {
        if (token !== sessionToken || !householdId) return null;
        return loadOccurrences().then(function () {
          return reconcile(snapshot, paidIds, snapshotOcc);
        }).then(function () {
          if (token !== sessionToken || !householdId) return;
          subscribe(session);
          renderAccount();
          if (outcome === 'reset') toast('New month \u2014 paid ticks reset (last month saved to history)');
          return loadAllExtras(true);
        });
      });
    }).catch(function () {
      if (token !== sessionToken) return;
      toast('Could not reach the household.');
    });
  }

  function handleSession(session) {
    var token = ++sessionToken;
    if (!session) {
      clearSignedIn();
      if (!joinDenied) clearAuthError();
      return;
    }
    joinAndSync(session, token);
  }

  function showAuthError(message) {
    if (!authError) return;
    authError.hidden = false;
    authError.textContent = message;
  }

  function clearAuthError() {
    if (!authError) return;
    authError.hidden = true;
    authError.textContent = '';
  }

  function openAuth() {
    if (!supabase) {
      toast('Sync is unavailable right now. Your list stays on this phone.');
      return;
    }
    if (sheetEl && !sheetEl.hidden) closeSheet();
    if (importSheet && !importSheet.hidden) closeImport();
    authGen += 1;
    authReturn = document.activeElement;
    authSheet.hidden = false;
    authSheet.classList.remove('open');
    syncLock();
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        authSheet.classList.add('open');
        syncLock();
        if (authEmail) authEmail.focus();
      });
    });
  }

  function closeAuth() {
    if (!authSheet) return;
    var gen = ++authGen;
    var back = authReturn;
    authSheet.classList.remove('open');
    syncLock();
    setTimeout(function () {
      if (gen !== authGen) return;
      authSheet.hidden = true;
      syncLock();
      if (back && back.isConnected && typeof back.focus === 'function') {
        try { back.focus(); } catch (err) { /* ignore */ }
      }
    }, reduceMotion() ? 0 : 280);
  }

  function passwordErrorText(error) {
    var msg = ((error && error.message) || '') + ' ' + ((error && error.code) || '') + ' ' + ((error && error.status) || '');
    if (/rate limit|too many|429/i.test(msg)) {
      return 'Too many tries. Wait a minute and try again.';
    }
    return 'Wrong email or password.';
  }

  function signInWithPassword(event) {
    event.preventDefault();
    if (!supabase) return;
    clearAuthError();
    var email = authEmail ? authEmail.value.trim() : '';
    var password = authPassword ? authPassword.value : '';
    if (!email || email.indexOf('@') < 1 || !password) {
      showAuthError('Enter your email and password.');
      return;
    }
    authSend.disabled = true;
    supabase.auth.signInWithPassword({ email: email, password: password }).then(function (res) {
      authSend.disabled = false;
      if (res.error || !res.data || !res.data.session) {
        showAuthError(passwordErrorText(res.error));
        return;
      }
      signInSettled = true;
      clearAuthError();
      if (authPassword) authPassword.value = '';
      if (authSheet && !authSheet.hidden) closeAuth();
    }, function (err) {
      authSend.disabled = false;
      showAuthError(passwordErrorText(err));
    });
  }

  function showPasswordError(message) {
    if (!passwordError) return;
    passwordError.hidden = false;
    passwordError.textContent = message;
  }

  function clearPasswordError() {
    if (!passwordError) return;
    passwordError.hidden = true;
    passwordError.textContent = '';
  }

  function openPasswordSheet() {
    if (!supabase || !householdId) return;
    if (sheetEl && !sheetEl.hidden) closeSheet();
    if (importSheet && !importSheet.hidden) closeImport();
    if (authSheet && !authSheet.hidden) closeAuth();
    passwordGen += 1;
    passwordReturn = document.activeElement;
    clearPasswordError();
    if (passwordNew) passwordNew.value = '';
    if (passwordConfirm) passwordConfirm.value = '';
    passwordSheet.hidden = false;
    passwordSheet.classList.remove('open');
    syncLock();
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        passwordSheet.classList.add('open');
        syncLock();
        if (passwordNew) passwordNew.focus();
      });
    });
  }

  function closePasswordSheet() {
    if (!passwordSheet) return;
    var gen = ++passwordGen;
    var back = passwordReturn;
    passwordSheet.classList.remove('open');
    syncLock();
    setTimeout(function () {
      if (gen !== passwordGen) return;
      passwordSheet.hidden = true;
      syncLock();
      if (passwordNew) passwordNew.value = '';
      if (passwordConfirm) passwordConfirm.value = '';
      if (back && back.isConnected && typeof back.focus === 'function') {
        try { back.focus(); } catch (err) { /* ignore */ }
      }
    }, reduceMotion() ? 0 : 280);
  }

  function saveNewPassword(event) {
    event.preventDefault();
    if (!supabase) return;
    clearPasswordError();
    var next = passwordNew ? passwordNew.value : '';
    var confirm = passwordConfirm ? passwordConfirm.value : '';
    if (!next || next.length < 6) {
      showPasswordError('Use at least 6 characters.');
      return;
    }
    if (next !== confirm) {
      showPasswordError('Those passwords do not match.');
      return;
    }
    if (passwordSave) passwordSave.disabled = true;
    supabase.auth.updateUser({ password: next }).then(function (res) {
      if (passwordSave) passwordSave.disabled = false;
      if (res.error) {
        showPasswordError(res.error.message || 'Could not update the password.');
        return;
      }
      if (passwordNew) passwordNew.value = '';
      if (passwordConfirm) passwordConfirm.value = '';
      closePasswordSheet();
      toast('Password updated.');
    }, function () {
      if (passwordSave) passwordSave.disabled = false;
      showPasswordError('Could not update the password.');
    });
  }

  function signOut() {
    joinDenied = false;
    clearBackup();
    if (!supabase) {
      clearSignedIn();
      return;
    }
    supabase.auth.signOut().then(function () {
      clearSignedIn();
      toast('Signed out. This phone keeps the current list.');
    });
  }

  function uploadDeviceInstead() {
    if (!deviceBackup || !householdId) return;
    ask({
      title: 'Upload this device’s bills?',
      message: 'This replaces the household list with the bills that were on this phone before sign-in.',
      confirmText: 'Upload',
      danger: true
    }).then(function (ok) {
      if (!ok || !deviceBackup) return;
      state.bills = deviceBackup.bills.map(function (bill) { return persistShape(bill); });
      state.paid[monthKey()] = (deviceBackup.paidIds || []).slice();
      state.occ = deviceBackup.occ && typeof deviceBackup.occ === 'object' ? deviceBackup.occ : {};
      save();
      renderAll();
      var pendingUpload = deviceBackup;
      clearBackup();
      renderAccount();
      var replaced = pushReplace(state.bills);
      Promise.resolve(replaced).then(function () { return pushOccRows(occPairs(Object.keys(state.occ))); });
      toast('Uploaded ' + billsWord(pendingUpload.bills.length) + ' from this phone.');
    });
  }

  function startAuth() {
    if (!supabase) return;
    loadBackup();
    supabase.auth.onAuthStateChange(function (event, session) {
      if (event === 'SIGNED_IN' && session) {
        signInSettled = true;
        clearAuthError();
      }
      if (event === 'SIGNED_OUT') signInSettled = false;
      setTimeout(function () { handleSession(session); }, 0);
    });
  }

  /* ---------- Prefs, tabs ---------- */

  function loadPrefs() {
    try {
      var raw = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      if (raw && typeof raw === 'object') {
        prefs.paydayAll = raw.paydayAll === true;
        prefs.snowball = raw.snowball === true;
      }
    } catch (err) { /* ignore */ }
  }

  function savePrefs() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify({ paydayAll: prefs.paydayAll, snowball: prefs.snowball })); } catch (err) { /* ignore */ }
  }

  function showTab(id, animate) {
    if (TABS.indexOf(id) === -1) id = 'home';
    var changed = id !== currentTab;
    currentTab = id;
    if (id !== 'more') moreSub = null;
    try { localStorage.setItem(TAB_KEY, id); } catch (err) { /* ignore */ }
    var index = TABS.indexOf(id);
    tabbar.querySelectorAll('.tab').forEach(function (btn) {
      var on = btn.dataset.tab === id;
      btn.classList.toggle('on', on);
      if (on) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    tabInd.style.transform = 'translateX(' + (index * 100) + '%)';
    document.querySelectorAll('.view').forEach(function (view) {
      var on = view.dataset.view === id;
      view.hidden = !on;
      view.classList.remove('view-in');
      if (on && animate && changed && !reduceMotion()) {
        void view.offsetWidth;
        view.classList.add('view-in');
      }
    });
    syncShare();
    renderView();
    if (changed) window.scrollTo(0, 0);
  }

  function renderView() {
    if (currentTab === 'calendar') renderCalendar();
    else if (currentTab === 'payday') renderPayday();
    else if (currentTab === 'debts') renderDebts();
    else if (currentTab === 'more') renderMore();
  }

  function viewEl(name) {
    return document.getElementById('view-' + name);
  }

  function viewHead(title, sub) {
    var wrap = el('div', 'view-head');
    wrap.appendChild(el('h2', null, title));
    if (sub) wrap.appendChild(el('p', 'fine', sub));
    return wrap;
  }

  function shortDate(d) {
    return MONTH_ABBR[d.getMonth()].charAt(0).toUpperCase() + MONTH_ABBR[d.getMonth()].slice(1) + ' ' + d.getDate();
  }

  function longDate(d) {
    return DAY_HEAD[d.getDay()] + ', ' + shortDate(d);
  }

  function onViewClick(event) {
    var t = event.target;
    if (!(t instanceof Element)) return;
    var check = t.closest('.btable .check');
    if (check) { togglePaid(check); return; }
    var act = t.closest('[data-act]');
    if (act && act.dataset.act && viewActions[act.dataset.act]) viewActions[act.dataset.act](act);
  }

  var viewActions = {};

  /* ---------- Generic sheet (forms and info built from JS, text only via textContent) ---------- */

  function openG(title, build) {
    gGen += 1;
    gReturn = document.activeElement;
    gTitle.textContent = title;
    gBody.replaceChildren();
    build(gBody);
    gsheet.hidden = false;
    gsheet.classList.remove('open');
    syncLock();
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        gsheet.classList.add('open');
        syncLock();
        var first = gBody.querySelector('input, select, textarea, a, button');
        if (first && first.focus) first.focus();
      });
    });
  }

  function closeG() {
    if (!gsheet || gsheet.hidden) return;
    var gen = ++gGen;
    var back = gReturn;
    gsheet.classList.remove('open');
    syncLock();
    setTimeout(function () {
      if (gen !== gGen) return;
      gsheet.hidden = true;
      gBody.replaceChildren();
      syncLock();
      if (back && back.isConnected && typeof back.focus === 'function') {
        try { back.focus(); } catch (err) { /* ignore */ }
      }
    }, reduceMotion() ? 0 : 280);
  }

  // spec: {fields:[{name,label,kind,value,placeholder,options,note,max}], submit, onSubmit(values)->error|undefined, onDelete}
  function gForm(spec) {
    var form = document.createElement('form');
    form.noValidate = true;
    form.autocomplete = 'off';
    var inputs = {};
    spec.fields.forEach(function (f) {
      var label = el('label', 'field');
      label.appendChild(el('span', null, f.label));
      var input;
      if (f.kind === 'select') {
        input = document.createElement('select');
        f.options.forEach(function (o) {
          var opt = document.createElement('option');
          opt.value = o.value;
          opt.textContent = o.label;
          input.appendChild(opt);
        });
        input.value = f.value == null ? f.options[0].value : f.value;
      } else if (f.kind === 'money') {
        var box = el('span', 'money-input');
        box.appendChild(el('span', 'prefix', '$'));
        input = document.createElement('input');
        input.inputMode = 'decimal';
        input.placeholder = f.placeholder || '0.00';
        input.value = f.value == null ? '' : String(f.value);
        box.appendChild(input);
        label.appendChild(box);
      } else {
        input = document.createElement('input');
        input.type = f.kind === 'date' ? 'date' : 'text';
        if (f.kind === 'number') input.inputMode = 'decimal';
        input.placeholder = f.placeholder || '';
        input.value = f.value == null ? '' : String(f.value);
        input.maxLength = f.max || 80;
      }
      input.name = f.name;
      if (f.kind !== 'money') label.appendChild(input);
      if (f.note) label.appendChild(el('small', 'field-note', f.note));
      inputs[f.name] = input;
      form.appendChild(label);
    });
    var err = el('p', 'hint');
    err.hidden = true;
    form.appendChild(err);
    if (spec.onDelete) {
      var del = el('button', 'btn danger', spec.deleteText || 'Delete');
      del.type = 'button';
      del.addEventListener('click', function () { spec.onDelete(); });
      form.appendChild(del);
    }
    var submit = el('button', 'btn primary', spec.submit || 'Save');
    submit.type = 'submit';
    form.appendChild(submit);
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var values = {};
      Object.keys(inputs).forEach(function (k) { values[k] = inputs[k].value; });
      var problem = spec.onSubmit(values);
      if (typeof problem === 'string' && problem) {
        err.hidden = false;
        err.textContent = problem;
        return;
      }
      closeG();
    });
    return form;
  }

  // Plain text with http(s) links made clickable. Never uses innerHTML.
  function linkify(text, into) {
    var parts = String(text || '').split(/(https?:\/\/[^\s]+)/g);
    parts.forEach(function (part) {
      if (!part) return;
      if (/^https?:\/\//.test(part)) {
        var a = document.createElement('a');
        a.href = part;
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = part;
        into.appendChild(a);
      } else {
        into.appendChild(document.createTextNode(part));
      }
    });
    return into;
  }

  /* ---------- Bill tables with checkbox column ---------- */

  function checkLabel(bill, iso, paid) {
    var what = bill.bill + (iso ? ' (' + shortDate(parseISODate(iso)) + ')' : '');
    return (paid ? 'Mark ' + what + ' not paid' : 'Mark ' + what + ' paid');
  }

  function checkButton(bill, paid, enabled, iso) {
    var check = document.createElement('button');
    check.type = 'button';
    check.className = 'check';
    check.disabled = !enabled;
    check.setAttribute('aria-pressed', paid ? 'true' : 'false');
    check.setAttribute('aria-label', checkLabel(bill, iso || '', paid));
    check.innerHTML = '<span class="face"><svg viewBox="0 0 24 24" class="tick" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7.5"></path></svg></span>';
    return check;
  }

  // rows: [{bill, iso (occurrence date or ''), when (string), amount, toggle (bool), paid (bool), note}]
  function billTable(rows) {
    var table = el('table', 'btable');
    var tbody = document.createElement('tbody');
    rows.forEach(function (r) {
      var tr = document.createElement('tr');
      tr.dataset.id = r.bill.id;
      if (r.iso) tr.dataset.occ = r.iso;
      if (r.paid) tr.className = 'is-paid';
      var c1 = el('td', 'c-check');
      c1.appendChild(checkButton(r.bill, r.paid, r.toggle, r.iso));
      var c2 = el('td', 'c-name');
      c2.appendChild(el('span', 'name', r.bill.bill));
      var sub = el('span', 'sub', r.when + (r.note ? ' · ' + r.note : ''));
      c2.appendChild(sub);
      var c3 = el('td', 'c-amt', formatCAD(r.amount));
      tr.append(c1, c2, c3);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    return table;
  }

  function inCurrentMonth(d, ctx) {
    return d.getFullYear() === ctx.today.getFullYear() && d.getMonth() === ctx.today.getMonth();
  }

  /* ---------- Due-soon banner (7) ---------- */

  // One entry per bill: its earliest unpaid occurrence that is overdue or inside the due-soon window.
  function dueSoonList() {
    var best = new Map();
    allItems().forEach(function (item) {
      var info = dueInfo.get(item.key);
      if (!info) return;
      var cur = best.get(item.bill.id);
      if (!cur || info.days < cur.info.days) best.set(item.bill.id, { bill: item.bill, info: info });
    });
    var list = Array.from(best.values());
    list.sort(function (a, b) { return a.info.days - b.info.days; });
    return list;
  }

  function bannerDismissed() {
    try { return localStorage.getItem(BANNER_KEY) === toISODate(new Date()); } catch (err) { return false; }
  }

  function renderBanner() {
    if (!bannerEl) return;
    var list = dueSoonList();
    if (!list.length || bannerDismissed()) {
      bannerEl.hidden = true;
      bannerEl.replaceChildren();
      return;
    }
    var total = 0;
    list.forEach(function (x) { total += x.bill.amount; });
    var wasHidden = bannerEl.hidden;
    bannerEl.replaceChildren();
    var main = el('button', 'banner-main');
    main.type = 'button';
    main.appendChild(el('strong', null, list.length + (list.length === 1 ? ' bill' : ' bills') + ' due soon · ' + formatCAD(total)));
    var shown = list.slice(0, 4).map(function (x) {
      var when = x.info.kind === 'overdue' ? 'overdue' : x.info.days === 0 ? 'today' : x.info.days === 1 ? 'tomorrow' : 'in ' + x.info.days + 'd';
      return x.bill.bill + ' (' + when + ')';
    });
    var extra = list.length > 4 ? ' +' + (list.length - 4) + ' more' : '';
    main.appendChild(el('span', 'banner-list', shown.join(', ') + extra));
    main.addEventListener('click', function () {
      setFilter('due');
      listEl.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' });
    });
    var close = el('button', 'banner-x');
    close.type = 'button';
    close.setAttribute('aria-label', 'Dismiss for today');
    close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    close.addEventListener('click', function () {
      try { localStorage.setItem(BANNER_KEY, toISODate(new Date())); } catch (err) { /* ignore */ }
      bannerEl.hidden = true;
    });
    bannerEl.append(main, close);
    bannerEl.hidden = false;
    if (wasHidden && !reduceMotion()) {
      bannerEl.classList.remove('in');
      void bannerEl.offsetWidth;
      bannerEl.classList.add('in');
    }
  }

  /* ---------- Monthly recap (6) + price watch (11) ---------- */

  function monthRows(month) {
    if (month === monthKey()) {
      return allItems().map(function (item) {
        var b = item.bill;
        return { billId: b.id, bill: b.bill + (item.iso ? ' (' + shortDate(item.date) + ')' : ''), amount: b.amount, paid: itemPaid(item), who: b.who };
      });
    }
    var fromCloud = historyRows.filter(function (r) { return r.month === month; });
    if (fromCloud.length) {
      return fromCloud.map(function (r) {
        var live = state.bills.find(function (b) { return b.id === r.billId; });
        return { billId: r.billId, bill: r.bill, amount: r.amount, paid: r.paid, who: live ? live.who : '' };
      });
    }
    if (householdId || !state.paid[month]) return [];
    var ids = new Set(state.paid[month]);
    return state.bills.map(function (b) { return { billId: b.id, bill: b.bill, amount: b.amount, paid: ids.has(b.id), who: b.who }; });
  }

  function lastMonthKey() {
    var d = new Date();
    return monthKey(new Date(d.getFullYear(), d.getMonth() - 1, 1));
  }

  function lastMonthAmount(billId) {
    var key = lastMonthKey();
    for (var i = 0; i < historyRows.length; i++) {
      if (historyRows[i].month === key && historyRows[i].billId === billId) return historyRows[i].amount;
    }
    return null;
  }

  function historyMonths() {
    var set = {};
    historyRows.forEach(function (r) { if (r.month && r.month !== monthKey()) set[r.month] = true; });
    if (!householdId) Object.keys(state.paid).forEach(function (k) { if (k !== monthKey() && state.paid[k].length) set[k] = true; });
    return Object.keys(set).sort().reverse();
  }

  function renderRecap() {
    if (!recapEl) return;
    if (!state.bills.length || !allItems().length) { recapEl.hidden = true; return; }
    recapEl.hidden = false;
    recapEl.replaceChildren();
    var open = true;
    try { open = localStorage.getItem(RECAP_KEY) !== 'closed'; } catch (err) { open = true; }
    var paidN = 0, unpaidN = 0, paidSum = 0, leftSum = 0;
    var people = {};
    var recapItems = allItems();
    recapItems.forEach(function (item) {
      var b = item.bill;
      var p = itemPaid(item);
      if (p) { paidN += 1; paidSum += b.amount; } else { unpaidN += 1; leftSum += b.amount; }
      var who = b.who || 'Unassigned';
      if (!people[who]) people[who] = { paid: 0, total: 0, n: 0 };
      people[who].total += b.amount;
      people[who].n += 1;
      if (p) people[who].paid += b.amount;
    });
    var head = el('button', 'recap-head');
    head.type = 'button';
    head.setAttribute('aria-expanded', open ? 'true' : 'false');
    head.appendChild(el('strong', null, 'Monthly recap'));
    head.appendChild(el('span', 'recap-sum', paidN + ' paid · ' + unpaidN + ' left'));
    head.addEventListener('click', function () {
      try { localStorage.setItem(RECAP_KEY, open ? 'closed' : 'open'); } catch (err) { /* ignore */ }
      renderRecap();
    });
    recapEl.appendChild(head);
    if (!open) return;
    var tiles = el('div', 'recap-tiles');
    [['Paid', billsWord(paidN), formatCAD(paidSum)], ['Left', billsWord(unpaidN), formatCAD(leftSum)]].forEach(function (t) {
      var tile = el('div', 'tile');
      tile.append(el('p', 'kicker', t[0]), el('p', 'stat', t[2]), el('p', 'fine tight', t[1]));
      tiles.appendChild(tile);
    });
    recapEl.appendChild(tiles);
    var split = el('div', 'recap-split');
    ['Brody', 'Catherine', 'Joint', 'Unassigned'].forEach(function (name) {
      var p = people[name];
      if (!p) return;
      var row = el('div', 'split-row');
      row.appendChild(el('span', 'who ' + (name === 'Unassigned' ? '' : 'who-' + name.toLowerCase()), name));
      row.appendChild(el('span', 'split-amt', formatCAD(p.paid) + ' / ' + formatCAD(p.total)));
      split.appendChild(row);
    });
    recapEl.appendChild(split);
    var last = monthRows(lastMonthKey());
    if (last.length) {
      var lp = last.filter(function (r) { return r.paid; }).length;
      recapEl.appendChild(el('p', 'fine', 'Last month: ' + lp + '/' + last.length + ' paid'));
    }
    var ctx = dctx();
    var changes = [];
    liveBills().forEach(function (b) {
      var pc = priceChange(b, ctx);
      if (pc) changes.push({ bill: b, pc: pc });
    });
    if (changes.length) {
      recapEl.appendChild(el('h3', 'recap-sub', 'Price changes'));
      changes.forEach(function (c) {
        var row = el('div', 'split-row');
        row.appendChild(el('span', 'split-name', c.bill.bill));
        row.appendChild(pricePill(c.pc));
        recapEl.appendChild(row);
      });
    }
  }

  /* ---------- Calendar (4) ---------- */

  function compactMoney(n) {
    if (n >= 1000) return '$' + (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k';
    return '$' + Math.round(n);
  }

  // Paid state of one calendar entry: per occurrence for biweekly bills, this month only for the rest.
  function calEntry(bill, date, ctx) {
    var iso = toISODate(date);
    if (occMode(bill, ctx)) {
      return { bill: bill, iso: iso, toggle: true, paid: occPaid(bill.id, iso) };
    }
    var cur = inCurrentMonth(date, ctx);
    return { bill: bill, iso: '', toggle: cur, paid: cur && isPaid(bill.id) };
  }

  function renderCalendar() {
    var host = viewEl('calendar');
    host.replaceChildren();
    var ctx = dctx();
    if (!calView) calView = { y: ctx.today.getFullYear(), m: ctx.today.getMonth() };
    if (!calSel) calSel = toISODate(ctx.today);
    host.appendChild(viewHead('Calendar'));
    var nav = el('div', 'cal-nav glass');
    var prev = el('button', 'icon-btn', '‹');
    prev.type = 'button';
    prev.dataset.act = 'cal-prev';
    prev.setAttribute('aria-label', 'Previous month');
    var next = el('button', 'icon-btn', '›');
    next.type = 'button';
    next.dataset.act = 'cal-next';
    next.setAttribute('aria-label', 'Next month');
    var title = el('button', 'cal-title', MONTHS[calView.m] + ' ' + calView.y);
    title.type = 'button';
    title.dataset.act = 'cal-today';
    title.setAttribute('aria-label', 'Jump to today');
    nav.append(prev, title, next);
    host.appendChild(nav);

    var first = new Date(calView.y, calView.m, 1);
    var last = new Date(calView.y, calView.m + 1, 0);
    var dayMap = {};
    state.bills.forEach(function (bill) {
      monthOccurrences(bill, calView.y, calView.m, ctx).forEach(function (d) {
        var key = toISODate(d);
        if (!dayMap[key]) dayMap[key] = [];
        dayMap[key].push(calEntry(bill, d, ctx));
      });
    });
    var pays = {};
    paydaysBetween(ctx, first, last).forEach(function (d) { pays[toISODate(d)] = true; });

    var grid = el('div', 'cal-grid glass');
    DAY_HEAD.forEach(function (d) { grid.appendChild(el('span', 'dow', d.charAt(0))); });
    for (var i = 0; i < first.getDay(); i++) grid.appendChild(el('span', 'cal-blank'));
    for (var day = 1; day <= last.getDate(); day++) {
      var date = new Date(calView.y, calView.m, day);
      var iso = toISODate(date);
      var bills = dayMap[iso] || [];
      var cell = el('button', 'cal-day');
      cell.type = 'button';
      cell.dataset.act = 'cal-pick';
      cell.dataset.date = iso;
      if (sameDay(date, ctx.today)) cell.classList.add('today');
      if (iso === calSel) cell.classList.add('sel');
      var sum = 0;
      var allPaid = bills.length > 0;
      bills.forEach(function (entry) {
        sum += entry.bill.amount;
        if (!entry.paid) allPaid = false;
      });
      cell.appendChild(el('span', 'dn', String(day)));
      if (pays[iso]) cell.appendChild(el('span', 'pay-badge', 'Pay'));
      if (bills.length) {
        var dots = el('span', 'dots');
        for (var k = 0; k < Math.min(3, bills.length); k++) dots.appendChild(el('i', allPaid ? 'ok' : ''));
        cell.appendChild(dots);
        cell.appendChild(el('span', 'amt', compactMoney(sum)));
      }
      cell.setAttribute('aria-label', longDate(date) + (bills.length ? ', ' + bills.length + ' bills ' + formatCAD(sum) : '') + (pays[iso] ? ', payday' : ''));
      grid.appendChild(cell);
    }
    host.appendChild(grid);

    var selDate = parseISODate(calSel) || ctx.today;
    host.appendChild(el('h3', 'section-label', longDate(selDate) + (pays[calSel] ? ' · Payday' : '')));
    var rows = [];
    state.bills.forEach(function (bill) {
      if (!occurrences(bill, selDate, selDate, ctx).length) return;
      var entry = calEntry(bill, selDate, ctx);
      rows.push({ bill: bill, iso: entry.iso, when: bill.due || shortDate(selDate), amount: bill.amount, toggle: entry.toggle, paid: entry.paid, note: isEstimated(bill, ctx) ? 'est.' : '' });
    });
    if (rows.length) host.appendChild(billTable(rows));
    else host.appendChild(el('p', 'fine', 'No bills on this day.'));

    host.appendChild(el('h3', 'section-label', 'Upcoming · next 14 days'));
    var up = [];
    state.bills.forEach(function (bill) {
      occurrences(bill, ctx.today, addDaysTo(ctx.today, 13), ctx).forEach(function (d) { up.push({ bill: bill, date: d }); });
    });
    up.sort(function (a, b) { return a.date - b.date || a.bill.bill.localeCompare(b.bill.bill); });
    if (!up.length) host.appendChild(el('p', 'fine', 'Nothing due in the next two weeks.'));
    else {
      host.appendChild(billTable(up.map(function (u) {
        var entry = calEntry(u.bill, u.date, ctx);
        return { bill: u.bill, iso: entry.iso, when: longDate(u.date), amount: u.bill.amount, toggle: entry.toggle, paid: entry.paid, note: isEstimated(u.bill, ctx) ? 'est.' : '' };
      })));
    }
  }

  viewActions['cal-prev'] = function () { moveCal(-1); };
  viewActions['cal-next'] = function () { moveCal(1); };
  viewActions['cal-today'] = function () {
    var t = dctx().today;
    calView = { y: t.getFullYear(), m: t.getMonth() };
    calSel = toISODate(t);
    renderCalendar();
  };
  viewActions['cal-pick'] = function (node) {
    calSel = node.dataset.date;
    renderCalendar();
  };

  function moveCal(delta) {
    var d = new Date(calView.y, calView.m + delta, 1);
    calView = { y: d.getFullYear(), m: d.getMonth() };
    calSel = toISODate(d);
    renderCalendar();
  }

  /* ---------- Pay settings + Payday planner (3) ---------- */

  function openSettings() {
    var st = state.settings;
    openG('Pay settings', function (body) {
      body.appendChild(gForm({
        fields: [
          { name: 'anchor', label: 'A known payday', kind: 'date', value: st.paydayAnchor, note: 'Other paydays are counted from this date.' },
          { name: 'pay', label: 'Pay per period (CAD)', kind: 'money', value: st.payAmount == null ? '' : st.payAmount.toFixed(2) },
          { name: 'freq', label: 'Days between paydays', kind: 'number', value: st.payFreq },
          { name: 'soon', label: 'Due-soon window (days)', kind: 'number', value: st.dueSoon }
        ],
        submit: 'Save settings',
        onSubmit: function (v) {
          if (v.anchor && !parseISODate(v.anchor)) return 'Pick a valid payday date.';
          var pay = v.pay.trim() === '' ? null : cleanAmount(v.pay);
          if (v.pay.trim() !== '' && pay == null) return 'Enter the pay amount like 1500.00.';
          var freq = Number(v.freq);
          if (!Number.isFinite(freq) || freq < 1 || freq > 366) return 'Days between paydays must be 1 to 366.';
          var soon = Number(v.soon);
          if (!Number.isFinite(soon) || soon < 0 || soon > 30) return 'Due-soon window must be 0 to 30 days.';
          state.settings = cleanSettings({ paydayAnchor: v.anchor, payAmount: pay, payFreq: freq, dueSoon: soon });
          save();
          if (householdId) pushRow('household_settings', settingsToCloud(state.settings), 'household_id');
          renderAll();
          toast('Settings saved');
        }
      }));
    });
  }

  viewActions['edit-pay'] = openSettings;
  viewActions['pay-everyone'] = function () {
    prefs.paydayAll = !prefs.paydayAll;
    savePrefs();
    renderPayday();
  };

  function renderPayday() {
    var host = viewEl('payday');
    host.replaceChildren();
    var ctx = dctx();
    host.appendChild(viewHead('Payday planner', 'Bills due between each payday and the next.'));
    var bar = el('div', 'row-actions');
    var set = el('button', 'btn ghost', 'Pay settings');
    set.type = 'button';
    set.dataset.act = 'edit-pay';
    var tog = el('button', 'btn ghost' + (prefs.paydayAll ? ' on' : ''), prefs.paydayAll ? 'Showing everyone' : 'Brody + Joint only');
    tog.type = 'button';
    tog.dataset.act = 'pay-everyone';
    tog.setAttribute('aria-pressed', prefs.paydayAll ? 'true' : 'false');
    bar.append(set, tog);
    host.appendChild(bar);
    var periods = payPeriods(ctx, 4);
    if (!periods.length) {
      var card = el('div', 'empty glass');
      card.appendChild(el('h2', null, 'Set a payday'));
      card.appendChild(el('p', null, 'Add one real payday and how often you are paid. The planner counts from there.'));
      var btn = el('button', 'btn primary', 'Pay settings');
      btn.type = 'button';
      btn.dataset.act = 'edit-pay';
      card.appendChild(btn);
      host.appendChild(card);
      return;
    }
    var pool = liveBills().filter(function (b) { return prefs.paydayAll || b.who === 'Brody' || b.who === 'Joint'; });
    periods.forEach(function (p, idx) {
      var section = el('section', 'period glass');
      var end = addDaysTo(p.end, -1);
      var head = el('div', 'period-head');
      head.appendChild(el('strong', null, shortDate(p.start) + ' – ' + shortDate(end)));
      if (idx === 0) head.appendChild(el('span', 'pill due-pill soon', 'Current'));
      section.appendChild(head);
      var rows = [];
      var total = 0;
      pool.forEach(function (bill) {
        var occ = occurrences(bill, p.start, end, ctx);
        if (!occ.length) return;
        if (occMode(bill, ctx)) {
          occ.forEach(function (d) {
            var entry = calEntry(bill, d, ctx);
            total += bill.amount;
            rows.push({ bill: bill, iso: entry.iso, when: shortDate(d), amount: bill.amount, toggle: true, paid: entry.paid, note: '', first: d });
          });
          return;
        }
        var cur = occ.some(function (d) { return inCurrentMonth(d, ctx); });
        var amount = roundMoney(bill.amount * occ.length);
        total += amount;
        rows.push({
          bill: bill,
          iso: '',
          when: occ.map(shortDate).join(', '),
          amount: amount,
          toggle: cur,
          paid: cur && isPaid(bill.id),
          note: (occ.length > 1 ? '×' + occ.length : '') + (isEstimated(bill, ctx) ? (occ.length > 1 ? ' ' : '') + 'est.' : ''),
          first: occ[0]
        });
      });
      rows.sort(function (a, b) { return a.first - b.first; });
      total = roundMoney(total);
      if (rows.length) section.appendChild(billTable(rows));
      else section.appendChild(el('p', 'fine', 'No bills in this period.'));
      var foot = el('div', 'period-foot');
      var pay = state.settings.payAmount;
      [['Bills', formatCAD(total), ''], ['Pay', pay == null ? 'Not set' : formatCAD(pay), ''],
        ['Left after bills', pay == null ? '—' : formatCAD(pay - total), pay != null && pay - total < 0 ? 'neg' : 'pos']].forEach(function (f) {
        var cellEl = el('div', 'foot-cell');
        cellEl.append(el('span', 'kicker', f[0]), el('span', 'foot-val ' + f[2], f[1]));
        foot.appendChild(cellEl);
      });
      section.appendChild(foot);
      host.appendChild(section);
    });
  }

  /* ---------- More: menu + subviews ---------- */

  var MORE_ITEMS = [
    { id: 'subs', title: 'Subscriptions', sub: 'Monthly and yearly cost, how to cancel' },
    { id: 'savings', title: 'Savings goals', sub: 'Monthly targets and progress' },
    { id: 'history', title: 'History', sub: 'Past months, paid and unpaid' },
    { id: 'export', title: 'Export / Print', sub: 'CSV download or a printable page' },
    { id: 'settings', title: 'Settings', sub: 'Payday, pay amount, due-soon window' }
  ];

  viewActions['more-open'] = function (node) {
    moreSub = node.dataset.sub;
    renderMore();
    window.scrollTo(0, 0);
  };
  viewActions['more-back'] = function () {
    moreSub = null;
    renderMore();
  };

  function renderMore() {
    var host = viewEl('more');
    host.replaceChildren();
    if (!moreSub) {
      host.appendChild(viewHead('More'));
      MORE_ITEMS.forEach(function (item) {
        var b = el('button', 'menu-item glass');
        b.type = 'button';
        b.dataset.act = 'more-open';
        b.dataset.sub = item.id;
        var txt = el('span');
        txt.append(el('strong', null, item.title), el('span', 'fine tight', item.sub));
        b.append(txt, el('span', 'chev', '›'));
        host.appendChild(b);
      });
      host.appendChild(el('p', 'version', 'v12'));
      return;
    }
    var item = MORE_ITEMS.filter(function (i) { return i.id === moreSub; })[0];
    var back = el('button', 'text-btn left', '‹ More');
    back.type = 'button';
    back.dataset.act = 'more-back';
    host.appendChild(back);
    host.appendChild(viewHead(item ? item.title : 'More'));
    if (moreSub === 'subs') renderSubs(host);
    else if (moreSub === 'savings') renderSavings(host);
    else if (moreSub === 'history') renderHistory(host);
    else if (moreSub === 'export') renderExport(host);
    else renderSettingsPage(host);
  }

  /* ---------- Subscriptions (2) + cancel helper (12) ---------- */

  viewActions['cancel-info'] = function (node) {
    var bill = state.bills.find(function (b) { return b.id === node.dataset.bill; });
    if (!bill) return;
    if (!bill.cancelInfo) { openEdit(bill.id); return; }
    openG('How to cancel ' + bill.bill, function (body) {
      var p = el('p', 'cancel-text');
      linkify(bill.cancelInfo, p);
      body.appendChild(p);
      var edit = el('button', 'btn ghost', 'Edit note');
      edit.type = 'button';
      edit.addEventListener('click', function () { closeG(); setTimeout(function () { openEdit(bill.id); }, 320); });
      body.appendChild(edit);
    });
  };

  function renderSubs(host) {
    var subs = liveBills().filter(isSubscription).map(function (b) {
      return { bill: b, cycle: billCycle(b), monthly: monthlyEquivalent(b.amount, billCycle(b)) };
    }).sort(function (a, b) { return b.monthly - a.monthly; });
    var monthly = 0;
    subs.forEach(function (s) { monthly += s.monthly; });
    var tiles = el('div', 'recap-tiles');
    [['Monthly', formatCAD(monthly)], ['Yearly', formatCAD(monthly * 12)]].forEach(function (t) {
      var tile = el('div', 'tile glass');
      tile.append(el('p', 'kicker', t[0]), el('p', 'stat', t[1]));
      tiles.appendChild(tile);
    });
    host.appendChild(tiles);
    if (!subs.length) {
      host.appendChild(el('p', 'fine', 'No subscriptions yet. Mark a bill as a subscription, or give it the Subscriptions category.'));
      return;
    }
    subs.forEach(function (s) {
      var card = el('article', 'sub-card glass');
      var top = el('div', 'sub-top');
      top.append(el('strong', null, s.bill.bill), el('span', 'amount', formatCAD(s.bill.amount)));
      card.appendChild(top);
      var line = el('p', 'fine tight', CYCLE_LABEL[s.cycle] + (s.cycle === 'monthly' ? '' : ' · about ' + formatCAD(s.monthly) + ' a month'));
      card.appendChild(line);
      var btn = el('button', 'btn ghost small', s.bill.cancelInfo ? 'How to cancel' : 'Add cancel note');
      btn.type = 'button';
      btn.dataset.act = 'cancel-info';
      btn.dataset.bill = s.bill.id;
      card.appendChild(btn);
      host.appendChild(card);
    });
  }

  /* ---------- Savings goals (5) ---------- */

  function goalSaved(g) {
    return g.month === monthKey() ? g.savedMonth : 0;
  }

  function goalSort(sort) {
    return sort == null ? state.goals.length : sort;
  }

  function saveGoal(g) {
    var i = state.goals.findIndex(function (x) { return x.id === g.id; });
    if (i >= 0) state.goals[i] = g;
    else state.goals.push(g);
    save();
    if (householdId) pushRow('savings_goals', goalToCloud(g, goalSort(g.sort)));
    renderAll();
  }

  function openGoalForm(goal) {
    openG(goal ? 'Edit goal' : 'New goal', function (body) {
      body.appendChild(gForm({
        fields: [
          { name: 'name', label: 'Goal name', kind: 'text', value: goal ? goal.name : '', placeholder: 'Example Trip Fund' },
          { name: 'monthly', label: 'Monthly target (CAD)', kind: 'money', value: goal ? goal.monthlyTarget.toFixed(2) : '' },
          { name: 'total', label: 'Total target, optional (CAD)', kind: 'money', value: goal && goal.targetTotal != null ? goal.targetTotal.toFixed(2) : '' }
        ],
        submit: 'Save goal',
        deleteText: 'Delete goal',
        onDelete: goal ? function () {
          ask({ title: 'Delete goal?', message: 'Delete "' + goal.name + '"?', confirmText: 'Delete', danger: true }).then(function (ok) {
            if (!ok) return;
            state.goals = state.goals.filter(function (x) { return x.id !== goal.id; });
            save();
            if (householdId) pushRowDelete('savings_goals', goal.id);
            closeG();
            renderAll();
          });
        } : null,
        onSubmit: function (v) {
          var name = cleanText(v.name, 80);
          if (!name) return 'Give the goal a name.';
          var monthly = cleanAmount(v.monthly);
          if (monthly == null) return 'Enter a monthly target like 200.00.';
          var total = v.total.trim() === '' ? null : cleanAmount(v.total);
          if (v.total.trim() !== '' && total == null) return 'Enter the total target like 5000.00, or leave it blank.';
          var g = goal ? Object.assign({}, goal) : { id: uid(), savedMonth: 0, savedTotal: 0, month: monthKey(), sort: null };
          g.name = name;
          g.monthlyTarget = monthly;
          g.targetTotal = total;
          if (g.sort == null) g.sort = state.goals.length;
          saveGoal(g);
        }
      }));
    });
  }

  function openAddToGoal(goal) {
    openG('Add to ' + goal.name, function (body) {
      body.appendChild(gForm({
        fields: [{ name: 'amt', label: 'Amount to add (CAD)', kind: 'money', value: '' }],
        submit: 'Add',
        onSubmit: function (v) {
          var amt = cleanAmount(v.amt);
          if (amt == null || amt <= 0) return 'Enter an amount like 50.00.';
          var g = Object.assign({}, goal);
          g.savedMonth = roundMoney((g.month === monthKey() ? g.savedMonth : 0) + amt);
          g.savedTotal = roundMoney(g.savedTotal + amt);
          g.month = monthKey();
          saveGoal(g);
          toast('Added ' + formatCAD(amt));
        }
      }));
    });
  }

  viewActions['goal-new'] = function () { openGoalForm(null); };
  viewActions['goal-edit'] = function (n) {
    var g = state.goals.find(function (x) { return x.id === n.dataset.id; });
    if (g) openGoalForm(g);
  };
  viewActions['goal-add'] = function (n) {
    var g = state.goals.find(function (x) { return x.id === n.dataset.id; });
    if (g) openAddToGoal(g);
  };

  function progressBar(ratio) {
    var bar = el('div', 'bar');
    var fill = el('span');
    fill.style.width = Math.round(Math.max(0, Math.min(1, ratio)) * 100) + '%';
    bar.appendChild(fill);
    bar.setAttribute('aria-hidden', 'true');
    return bar;
  }

  function renderSavings(host) {
    var add = el('button', 'btn primary', 'New goal');
    add.type = 'button';
    add.dataset.act = 'goal-new';
    host.appendChild(add);
    if (!state.goals.length) {
      host.appendChild(el('p', 'fine', 'No goals yet. Add one and track what you set aside each month.'));
      return;
    }
    var tTarget = 0, tSaved = 0;
    state.goals.forEach(function (g) {
      var saved = goalSaved(g);
      tTarget += g.monthlyTarget;
      tSaved += saved;
      var card = el('article', 'goal glass');
      var top = el('div', 'sub-top');
      var edit = el('button', 'goal-name', g.name);
      edit.type = 'button';
      edit.dataset.act = 'goal-edit';
      edit.dataset.id = g.id;
      top.append(edit, el('span', 'amount', formatCAD(saved) + ' / ' + formatCAD(g.monthlyTarget)));
      card.appendChild(top);
      card.appendChild(progressBar(g.monthlyTarget > 0 ? saved / g.monthlyTarget : 0));
      if (g.targetTotal != null && g.targetTotal > 0) {
        card.appendChild(el('p', 'fine tight', 'Total: ' + formatCAD(g.savedTotal) + ' of ' + formatCAD(g.targetTotal)));
        card.appendChild(progressBar(g.savedTotal / g.targetTotal));
      } else {
        card.appendChild(el('p', 'fine tight', 'Saved so far: ' + formatCAD(g.savedTotal)));
      }
      var plus = el('button', 'btn ghost small', '+ Add $');
      plus.type = 'button';
      plus.dataset.act = 'goal-add';
      plus.dataset.id = g.id;
      card.appendChild(plus);
      host.appendChild(card);
    });
    var totalRow = el('div', 'goal-total glass');
    totalRow.append(el('strong', null, 'This month'), el('span', 'amount', formatCAD(tSaved) + ' / ' + formatCAD(tTarget)));
    host.appendChild(totalRow);
  }

  /* ---------- Debt payoff (10) ---------- */

  var FREQ_OPTIONS = [
    { value: 'monthly', label: 'Monthly' },
    { value: 'biweekly', label: 'Every 2 weeks' },
    { value: 'twice-monthly', label: 'Twice a month' }
  ];

  function saveDebt(d) {
    var i = state.debts.findIndex(function (x) { return x.id === d.id; });
    if (i >= 0) state.debts[i] = d;
    else state.debts.push(d);
    save();
    if (householdId) pushRow('debts', debtToCloud(d));
  }

  function openDebtForm(debt) {
    openG(debt ? 'Edit debt' : 'New debt', function (body) {
      body.appendChild(gForm({
        fields: [
          { name: 'name', label: 'Name', kind: 'text', value: debt ? debt.name : '', placeholder: 'Example Card' },
          { name: 'balance', label: 'Balance (CAD)', kind: 'money', value: debt ? debt.balance.toFixed(2) : '' },
          { name: 'payment', label: 'Payment (CAD)', kind: 'money', value: debt ? debt.payment.toFixed(2) : '' },
          { name: 'freq', label: 'How often', kind: 'select', options: FREQ_OPTIONS, value: debt ? debt.frequency : 'monthly' },
          { name: 'apr', label: 'APR % (optional)', kind: 'number', value: debt && debt.apr != null ? debt.apr : '' },
          { name: 'who', label: 'Who', kind: 'select', options: [{ value: '', label: 'Any' }].concat(WHO.map(function (w) { return { value: w, label: w }; })), value: debt ? debt.who : '' },
          { name: 'notes', label: 'Notes', kind: 'text', value: debt ? debt.notes : '', max: 200 }
        ],
        submit: 'Save debt',
        deleteText: 'Delete debt',
        onDelete: debt ? function () {
          ask({ title: 'Delete debt?', message: 'Delete "' + debt.name + '"?', confirmText: 'Delete', danger: true }).then(function (ok) {
            if (!ok) return;
            state.debts = state.debts.filter(function (x) { return x.id !== debt.id; });
            save();
            if (householdId) pushRowDelete('debts', debt.id);
            closeG();
            renderAll();
          });
        } : null,
        onSubmit: function (v) {
          var name = cleanText(v.name, 80);
          if (!name) return 'Give the debt a name.';
          var balance = v.balance.trim() === '' ? 0 : cleanAmount(v.balance);
          var payment = v.payment.trim() === '' ? 0 : cleanAmount(v.payment);
          if (balance == null) return 'Enter the balance like 2500.00.';
          if (payment == null) return 'Enter the payment like 150.00.';
          var apr = v.apr.trim() === '' ? null : Number(v.apr);
          if (apr != null && (!Number.isFinite(apr) || apr < 0 || apr > 100)) return 'APR must be 0 to 100, or blank.';
          var d = debt ? Object.assign({}, debt) : { id: uid(), billId: null, sort: state.debts.length };
          d.name = name;
          d.balance = balance;
          d.payment = payment;
          d.frequency = v.freq;
          d.apr = apr;
          d.who = matchWho(v.who);
          d.notes = cleanText(v.notes, 200);
          saveDebt(d);
          renderAll();
        }
      }));
    });
  }

  viewActions['debt-new'] = function () { openDebtForm(null); };
  viewActions['debt-edit'] = function (n) {
    var d = state.debts.find(function (x) { return x.id === n.dataset.id; });
    if (d) openDebtForm(d);
  };
  viewActions['debt-snow'] = function () {
    prefs.snowball = !prefs.snowball;
    savePrefs();
    renderDebts();
  };
  viewActions['debt-import'] = function () {
    var linked = new Set(state.debts.map(function (d) { return d.billId; }));
    var added = 0;
    state.bills.forEach(function (b) {
      if (b.category !== 'Debt' || linked.has(b.id)) return;
      var cycle = billCycle(b);
      var freq = cycle === 'biweekly' || cycle === 'twice-monthly' ? cycle : 'monthly';
      saveDebt({
        id: uid(), billId: b.id, name: b.bill, balance: 0,
        payment: cycle === 'yearly' ? roundMoney(b.amount / 12) : b.amount,
        frequency: freq, apr: null, who: b.who, notes: '', sort: state.debts.length
      });
      added += 1;
    });
    renderAll();
    toast(added ? 'Added ' + billsWord(added) + ' as debts. Enter each balance.' : 'No new Debt bills to add.');
  };

  function renderDebts() {
    var host = viewEl('debts');
    host.replaceChildren();
    host.appendChild(viewHead('Debt payoff', 'Months left until each balance reaches zero.'));
    var bar = el('div', 'row-actions');
    [['debt-new', 'Add debt', 'btn primary'], ['debt-import', 'Add from Debt bills', 'btn ghost']].forEach(function (a) {
      var b = el('button', a[2], a[1]);
      b.type = 'button';
      b.dataset.act = a[0];
      bar.appendChild(b);
    });
    host.appendChild(bar);
    if (!state.debts.length) {
      host.appendChild(el('p', 'fine', 'No debts tracked yet. Add one, or pull in bills in the Debt category.'));
      return;
    }
    var snow = el('button', 'btn ghost' + (prefs.snowball ? ' on' : ''), prefs.snowball ? 'Snowball: smallest balance first' : 'Snowball order: off');
    snow.type = 'button';
    snow.dataset.act = 'debt-snow';
    snow.setAttribute('aria-pressed', prefs.snowball ? 'true' : 'false');
    host.appendChild(snow);

    var list = state.debts.slice();
    if (prefs.snowball) {
      list.sort(function (a, b) {
        var ab = a.balance > 0 ? a.balance : Infinity;
        var bb = b.balance > 0 ? b.balance : Infinity;
        return ab - bb;
      });
    }
    var totalBal = 0, totalPay = 0, latest = 0;
    list.forEach(function (d) {
      totalBal += d.balance;
      totalPay += d.payment > 0 ? monthlyEquivalent(d.payment, d.frequency) : 0;
      var r = payoffMonths(d.balance, d.payment, d.frequency, d.apr);
      if (r.months && r.months > latest) latest = r.months;
    });
    var tiles = el('div', 'recap-tiles');
    [['Total balance', formatCAD(totalBal)], ['Paid each month', formatCAD(totalPay)]].forEach(function (t) {
      var tile = el('div', 'tile glass');
      tile.append(el('p', 'kicker', t[0]), el('p', 'stat', t[1]));
      tiles.appendChild(tile);
    });
    host.appendChild(tiles);
    if (latest) host.appendChild(el('p', 'fine', 'Debt-free around ' + payoffLabel(latest) + '.'));

    list.forEach(function (d) {
      var card = el('article', 'debt glass');
      var top = el('div', 'sub-top');
      var nameBtn = el('button', 'goal-name', d.name);
      nameBtn.type = 'button';
      nameBtn.dataset.act = 'debt-edit';
      nameBtn.dataset.id = d.id;
      top.append(nameBtn, el('span', 'amount', d.balance > 0 ? formatCAD(d.balance) : 'Enter balance'));
      card.appendChild(top);
      var meta = el('p', 'fine tight', formatCAD(d.payment) + ' ' + (CYCLE_LABEL[d.frequency] || 'Monthly').toLowerCase() +
        (d.apr != null ? ' · ' + d.apr + '% APR' : '') + (d.who ? ' · ' + d.who : ''));
      card.appendChild(meta);
      var r = payoffMonths(d.balance, d.payment, d.frequency, d.apr);
      var status;
      if (r.error === 'balance') status = 'Enter balance';
      else if (r.error === 'interest') status = d.payment > 0 ? 'Payment doesn’t cover interest' : 'Enter a payment';
      else status = r.months + (r.months === 1 ? ' month' : ' months') + ' left · ' + payoffLabel(r.months);
      card.appendChild(el('p', 'debt-status' + (r.error ? ' warn' : ''), status));
      card.appendChild(progressBar(totalBal > 0 ? d.balance / totalBal : 0));
      if (d.notes) card.appendChild(el('p', 'fine tight', d.notes));
      host.appendChild(card);
    });
    host.appendChild(el('p', 'fine', 'Bars show each debt’s share of the total balance.'));
  }

  function payoffLabel(months) {
    var now = new Date();
    var d = new Date(now.getFullYear(), now.getMonth() + months, 1);
    return MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  /* ---------- History (8) ---------- */

  viewActions['history-pick'] = function (n) {
    prefs.historyMonth = n.dataset.month;
    renderMore();
  };

  function monthTitle(key) {
    var p = key.split('-');
    return MONTHS[Number(p[1]) - 1] + ' ' + p[0];
  }

  function renderHistory(host) {
    var months = historyMonths();
    if (!months.length) {
      host.appendChild(el('p', 'fine', 'Nothing saved yet. Past months appear here after the first month change.'));
      return;
    }
    if (months.indexOf(prefs.historyMonth) === -1) prefs.historyMonth = months[0];
    var picks = el('div', 'chips scroll');
    months.forEach(function (m) {
      var b = el('button', 'chip' + (m === prefs.historyMonth ? ' on' : ''), monthTitle(m));
      b.type = 'button';
      b.dataset.act = 'history-pick';
      b.dataset.month = m;
      picks.appendChild(b);
    });
    host.appendChild(picks);
    var rows = monthRows(prefs.historyMonth);
    var total = 0, paid = 0, paidN = 0;
    rows.forEach(function (r) {
      total += r.amount;
      if (r.paid) { paid += r.amount; paidN += 1; }
    });
    host.appendChild(el('p', 'fine', paidN + ' of ' + rows.length + ' paid · ' + formatCAD(paid) + ' of ' + formatCAD(total) + ' (' + formatCAD(total - paid) + ' unpaid)'));
    var table = el('table', 'btable readonly');
    var tbody = document.createElement('tbody');
    rows.slice().sort(function (a, b) { return a.bill.localeCompare(b.bill); }).forEach(function (r) {
      var tr = document.createElement('tr');
      if (r.paid) tr.className = 'is-paid';
      tr.append(el('td', 'c-mark', r.paid ? '☑' : '☐'), el('td', 'c-name', r.bill), el('td', 'c-amt', formatCAD(r.amount)));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    host.appendChild(table);
  }

  /* ---------- Settings page, Export (13) ---------- */

  function renderSettingsPage(host) {
    var st = state.settings;
    var card = el('div', 'glass settings-card');
    [['Known payday', st.paydayAnchor ? shortDate(parseISODate(st.paydayAnchor)) + ', ' + parseISODate(st.paydayAnchor).getFullYear() : 'Not set'],
      ['Pay per period', st.payAmount == null ? 'Not set' : formatCAD(st.payAmount)],
      ['Days between paydays', String(st.payFreq)],
      ['Due-soon window', st.dueSoon + (st.dueSoon === 1 ? ' day' : ' days')]].forEach(function (r) {
      var row = el('div', 'split-row');
      row.append(el('span', null, r[0]), el('strong', null, r[1]));
      card.appendChild(row);
    });
    host.appendChild(card);
    var b = el('button', 'btn primary', 'Edit settings');
    b.type = 'button';
    b.dataset.act = 'edit-pay';
    host.appendChild(b);
    host.appendChild(el('p', 'fine', householdId ? 'These are shared with the household.' : 'Saved on this phone. Sign in to share them.'));
  }

  function renderExport(host) {
    var csv = el('button', 'btn primary', 'Export CSV');
    csv.type = 'button';
    csv.dataset.act = 'export-csv';
    var pr = el('button', 'btn ghost', 'Print / PDF');
    pr.type = 'button';
    pr.dataset.act = 'export-print';
    host.append(csv, pr);
    host.appendChild(el('p', 'fine', 'The CSV has every bill with its next due date and whether it is paid this month. Every-2-weeks bills get one line per payment. Print / PDF makes a clean checklist page.'));
  }

  function csvCell(value) {
    var text = String(value == null ? '' : value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    if (/[",\n\r]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function exportCsv() {
    var ctx = dctx();
    var lines = [['Bill', 'Amount', 'Due', 'Next due date', 'Pay from', 'Who', 'Category', 'Subscription', 'Paid this month', 'Ends on']];
    // Biweekly bills get one line per occurrence this month, each with its own paid state.
    allItems().forEach(function (item) {
      var b = item.bill;
      var nd = item.iso ? item.date : nextDue(b, ctx.today, ctx);
      lines.push([b.bill, b.amount.toFixed(2), b.due, nd ? toISODate(nd) : '', b.payFrom, b.who, b.category,
        isSubscription(b) ? 'Yes' : 'No', itemPaid(item) ? 'Yes' : 'No', b.endsOn || '']);
    });
    var text = lines.map(function (row) { return row.map(csvCell).join(','); }).join('\r\n') + '\r\n';
    var blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'bills-' + monthKey() + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    toast('Exported bills-' + monthKey() + '.csv');
  }

  viewActions['export-csv'] = exportCsv;
  viewActions['export-print'] = function () {
    buildPrint();
    window.print();
  };

  function buildPrint() {
    if (!printEl) return;
    printEl.replaceChildren();
    printEl.appendChild(el('h1', null, 'Bills – ' + monthLabel()));
    var table = document.createElement('table');
    var head = document.createElement('thead');
    var hr = document.createElement('tr');
    ['', 'Bill', 'Due', 'Who', 'Pay from', 'Amount'].forEach(function (h) { hr.appendChild(el('th', null, h)); });
    head.appendChild(hr);
    table.appendChild(head);
    var body = document.createElement('tbody');
    var total = 0, paidSum = 0;
    var sorted = allItems().sort(function (x, y) {
      var a = x.bill, b = y.bill;
      var da = dueDay(a.due), db = dueDay(b.due);
      return (da == null ? 99 : da) - (db == null ? 99 : db) || a.bill.localeCompare(b.bill) || (x.iso < y.iso ? -1 : x.iso > y.iso ? 1 : 0);
    });
    sorted.forEach(function (item) {
      var b = item.bill;
      var p = itemPaid(item);
      total += b.amount;
      if (p) paidSum += b.amount;
      var tr = document.createElement('tr');
      tr.append(el('td', 'pc', p ? '☑' : '☐'), el('td', null, b.bill), el('td', null, item.iso ? shortDate(item.date) : b.due), el('td', null, b.who),
        el('td', null, b.payFrom), el('td', 'num', formatCAD(b.amount)));
      body.appendChild(tr);
    });
    table.appendChild(body);
    var foot = document.createElement('tfoot');
    [['Total', total], ['Paid', paidSum], ['Left to pay', total - paidSum]].forEach(function (r) {
      var tr = document.createElement('tr');
      var label = el('td', null, r[0]);
      label.colSpan = 5;
      tr.append(label, el('td', 'num', formatCAD(r[1])));
      foot.appendChild(tr);
    });
    table.appendChild(foot);
    printEl.appendChild(table);
  }

  // One-time, for lists saved before per-occurrence ticks: a ticked biweekly bill counts as its latest occurrence paid.
  function migrateLocalOcc() {
    if (!state.occFresh) return;
    state.occFresh = false;
    var ctx = dctx();
    state.bills.forEach(function (bill) {
      if (!isPaid(bill.id) || !occMode(bill, ctx)) return;
      var d = latestOccurrence(bill, ctx);
      if (d) setOccPaid(bill.id, toISODate(d), true);
    });
    save();
  }

  function init() {
    cacheDom();
    state = loadState();
    migrateLocalOcc();
    loadBackup();
    buildFormOptions();
    bind();
    loadPrefs();
    renderChips();
    var savedTab = null;
    try { savedTab = localStorage.getItem(TAB_KEY); } catch (err) { savedTab = null; }
    currentTab = TABS.indexOf(savedTab) === -1 ? 'home' : savedTab;
    renderAll();
    showTab(currentTab, false);
    consumeImport();
    startAuth();
  }

  window.BillsChecklist = {
    storageKey: KEY,
    demoBills: DEMO,
    encodeBills: encodeBills,
    decodeBills: decodeBills,
    toBase64Url: toBase64Url,
    fromBase64Url: fromBase64Url,
    formatCAD: formatCAD,
    buildShareUrl: buildShareUrl,
    monthLabel: monthLabel,
    getState: function () { return state; },
    dates: {
      parseDueRule: parseDueRule, billCycle: billCycle, occurrences: occurrences, nextDue: nextDue,
      monthOccurrences: monthOccurrences, paydaysBetween: paydaysBetween, payPeriods: payPeriods,
      payoffMonths: payoffMonths, monthlyEquivalent: monthlyEquivalent, toISODate: toISODate,
      latestOccurrence: latestOccurrence, billEnded: billEnded
    },
    items: {
      billItems: billItems, carryOverOccurrence: carryOverOccurrence, occMode: occMode,
      setOccPaid: setOccPaid, occPaid: occPaid
    },
  };

  if (document.getElementById('app')) init();
})();
