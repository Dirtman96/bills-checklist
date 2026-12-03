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
    { id: 'unpaid', label: 'Unpaid' }
  ];
  var EMPTY_ART = '<svg viewBox="0 0 160 112" width="160" height="112" aria-hidden="true">' +
    '<rect x="28" y="16" width="104" height="80" rx="18" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.22)"/>' +
    '<circle cx="52" cy="46" r="8" fill="none" stroke="#7ef0d8" stroke-width="2"/>' +
    '<path d="M48.4 46.2 51 48.8 56.2 43.2" fill="none" stroke="#7ef0d8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<rect x="68" y="42" width="46" height="6" rx="3" fill="rgba(255,255,255,0.38)"/>' +
    '<circle cx="52" cy="70" r="8" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>' +
    '<rect x="68" y="66" width="34" height="6" rx="3" fill="rgba(255,255,255,0.18)"/>' +
    '</svg>';

  var state = { bills: [], paid: {} };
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
  var authSheet, authEmail, authSend, authError, authNote, authStatus, authLink, authContinue;
  var authGen = 0, authReturn = null, authEmailSent = '';
  var verifyInFlight = false;
  var signInSettled = false;
  var signInBtn, signedInBox, accountEmail, signOutBtn, uploadLocalBtn, syncNote;
  var modalTitle, modalBody, modalLink, modalCancel, modalAlt, modalOk, modalActions, toastEl;
  var householdId = null;
  var userEmail = '';
  var userId = null;
  var deviceBackup = null;
  var realtimeChannel = null;
  var remoteMuted = 0;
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
      category: matchCategory(raw.category)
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

  function isPaid(id) {
    var list = state.paid[monthKey()] || [];
    return list.indexOf(id) !== -1;
  }

  function countFor(id) {
    if (id === 'all') return state.bills.length;
    if (id === 'unpaid') {
      return state.bills.filter(function (b) { return !isPaid(b.id); }).length;
    }
    return state.bills.filter(function (b) { return b.who === id; }).length;
  }

  function visibleBills() {
    return state.bills.filter(function (b) {
      if (filter === 'unpaid') return !isPaid(b.id);
      if (filter === 'all') return true;
      return b.who === filter;
    });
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
      sort: typeof b.sort === 'number' ? b.sort : null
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
  }

  function save() {
    prunePaid();
    try {
      localStorage.setItem(KEY, JSON.stringify({
        bills: state.bills.map(persistShape),
        paid: state.paid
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

  function loadState() {
    var empty = { bills: [], paid: {} };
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
      return { bills: bills, paid: paid };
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
    document.body.classList.toggle('lock', modalOpen || sheetOpen || importOpen || authOpen);
    if (appEl) appEl.inert = modalOpen || sheetOpen || importOpen || authOpen;
    if (sheetEl) sheetEl.inert = Boolean(modalOpen);
    if (importSheet) importSheet.inert = Boolean(modalOpen);
    if (authSheet) authSheet.inert = Boolean(modalOpen);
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
    state.bills.forEach(function (b) {
      total += b.amount;
      if (isPaid(b.id)) paidSum += b.amount;
    });
    total = roundMoney(total);
    paidSum = roundMoney(paidSum);
    var still = roundMoney(Math.max(0, total - paidSum));
    var ratio = total > 0 ? paidSum / total : 0;
    var pct = Math.round(ratio * 100);
    stillLabel.textContent = state.bills.length && still === 0 ? 'All caught up' : 'Still to pay';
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
    if (fab) fab.hidden = empty;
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

  function billCard(bill) {
    var paid = isPaid(bill.id);
    var card = document.createElement('article');
    card.className = 'bill glass' + (paid ? ' is-paid' : '');
    card.dataset.id = bill.id;
    card.dataset.who = bill.who || '';

    var check = document.createElement('button');
    check.type = 'button';
    check.className = 'check';
    check.setAttribute('aria-pressed', paid ? 'true' : 'false');
    check.setAttribute('aria-label', (paid ? 'Mark ' + bill.bill + ' not paid' : 'Mark ' + bill.bill + ' paid'));
    check.innerHTML = '<span class="face"><svg viewBox="0 0 24 24" class="tick" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7.5"></path></svg></span>';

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
    main.append(sr, name, figures, meta);
    card.append(check, main);
    return card;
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
    wrap.appendChild(el('h2', null, 'Nothing in this filter'));
    wrap.appendChild(el('p', null, 'No bills match. Show the full list to see everything saved on this phone.'));
    var btn = el('button', 'btn ghost', 'Show all');
    btn.type = 'button';
    btn.dataset.action = 'show-all';
    wrap.appendChild(btn);
    return wrap;
  }

  function renderList() {
    listEl.replaceChildren();
    demoFooter.hidden = state.bills.length === 0;
    if (!state.bills.length) {
      listEl.appendChild(emptyState());
      return;
    }
    var bills = visibleBills();
    if (!bills.length) {
      listEl.appendChild(filteredEmpty());
      return;
    }
    groupBills(bills).forEach(function (group) {
      var section = document.createElement('section');
      section.className = 'group';
      section.appendChild(el('h2', 'group-label', group.label));
      group.items.forEach(function (bill) { section.appendChild(billCard(bill)); });
      listEl.appendChild(section);
    });
  }

  function renderAll() {
    updateMonth();
    updateTotals();
    updateCounts();
    syncShare();
    renderList();
    renderAccount();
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

  function togglePaid(btn) {
    var card = btn.closest('.bill');
    if (!card) return;
    var id = card.dataset.id;
    var bill = state.bills.find(function (b) { return b.id === id; });
    if (!bill) return;
    var next = !isPaid(id);
    var key = monthKey();
    var list = new Set(state.paid[key] || []);
    if (next) list.add(id);
    else list.delete(id);
    state.paid[key] = Array.from(list);
    save();
    if (householdId) pushPaid(id, next);
    card.classList.toggle('is-paid', next);
    card.classList.remove('leaving');
    btn.setAttribute('aria-pressed', next ? 'true' : 'false');
    btn.setAttribute('aria-label', next ? 'Mark ' + bill.bill + ' not paid' : 'Mark ' + bill.bill + ' paid');
    if (next) {
      btn.classList.remove('pop');
      void btn.offsetWidth;
      btn.classList.add('pop');
      if (!reduceMotion()) burst(btn);
    }
    updateTotals();
    updateCounts();
    if (filter === 'unpaid' && next) {
      card.classList.add('leaving');
      setTimeout(function () {
        if (filter === 'unpaid' && isPaid(id)) renderList();
      }, 340);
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
    deleteBtn.hidden = false;
    sheetTitle.textContent = 'Edit bill';
    clearErrors();
    openSheet();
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
      sort: previous && typeof previous.sort === 'number' ? previous.sort : nextSort()
    };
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
    toast(wasEdit ? 'Bill updated' : 'Bill added');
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
      save();
      if (householdId) pushDelete(id);
      closeSheet();
      renderAll();
      toast('Bill deleted');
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
      save();
      renderAll();
      if (householdId) pushResetPaid();
      toast('Cleared paid ticks for ' + label);
    });
  }

  function loadDemo() {
    var run = function () {
      state.bills = DEMO.map(function (item) { return normalizeImported(item); });
      state.paid[monthKey()] = [];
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
    save();
    setFilter('all');
    renderAll();
    toast('Loaded ' + billsWord(bills.length));
    if (householdId) pushReplace(state.bills);
  }

  function mergeBills(bills) {
    var seen = new Set(state.bills.map(billKey));
    var added = [];
    bills.forEach(function (bill) {
      var key = billKey(bill);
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
    ask({
      title: 'Load bills?',
      message: 'Load ' + billsWord(bills.length) + ' onto this device?',
      confirmText: 'Replace',
      altText: 'Merge',
      cancelText: 'Cancel'
    }).then(function (choice) {
      if (choice !== true && choice !== 'merge') return;
      if (choice === 'merge') mergeBills(bills);
      else replaceBills(bills);
      importText.value = '';
      closeImport();
    });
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
      return ask({
        title: 'Could not load bills',
        message: err.message || 'That import link could not be read.',
        confirmText: 'OK',
        cancelText: null
      }).then(function () {});
    }
    var n = bills.length;
    var existing = state.bills.length;
    var message = 'Load ' + billsWord(n) + ' onto this device?';
    if (existing) {
      message += ' This replaces the ' + billsWord(existing) + ' already saved on this device.';
    }
    return ask({
      title: 'Load bills?',
      message: message,
      confirmText: 'Load'
    }).then(function (ok) {
      if (!ok) return;
      state.bills = bills;
      save();
      setFilter('all');
      renderAll();
      toast('Loaded ' + billsWord(n));
    });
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
      if (authSheet && !authSheet.hidden) {
        event.preventDefault();
        closeAuth();
      }
      return;
    }
    if (event.key !== 'Tab') return;
    var root = null;
    if (!modalEl.hidden) root = modalEl.querySelector('.modal-card');
    else if (!sheetEl.hidden) root = sheetEl.querySelector('.sheet');
    else if (importSheet && !importSheet.hidden) root = importSheet.querySelector('.sheet');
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
    if ((sheetEl && !sheetEl.hidden) || (importSheet && !importSheet.hidden) || (authSheet && !authSheet.hidden) || (modalEl && !modalEl.hidden)) return;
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
    document.getElementById('auth-form').addEventListener('submit', sendCode);
    authContinue.addEventListener('click', pasteOrContinue);
    authEmail.addEventListener('input', clearAuthError);
    authLink.addEventListener('input', clearAuthError);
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
    document.addEventListener('keydown', onKey);
    window.addEventListener('hashchange', function () { consumeImport(); });
    window.addEventListener('storage', onStorage);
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
    authSend = document.getElementById('auth-send');
    authError = document.getElementById('auth-error');
    authNote = document.getElementById('auth-note');
    authStatus = document.getElementById('auth-status');
    authLink = document.getElementById('auth-link');
    authContinue = document.getElementById('auth-continue');
    signInBtn = document.getElementById('sign-in-btn');
    signedInBox = document.getElementById('signed-in');
    accountEmail = document.getElementById('account-email');
    signOutBtn = document.getElementById('sign-out-btn');
    uploadLocalBtn = document.getElementById('upload-local-btn');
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
  }

  function nextSort() {
    var max = -1;
    state.bills.forEach(function (bill) {
      if (typeof bill.sort === 'number' && bill.sort > max) max = bill.sort;
    });
    return max + 1;
  }

  function toCloud(bill, sort, paid) {
    return {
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
      updated_by: userId
    };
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
      sort: row.sort == null || !Number.isFinite(Number(row.sort)) ? null : Number(row.sort)
    };
    return bill;
  }

  function applyCloudRows(rows) {
    var bills = (rows || []).map(fromCloud);
    var paidIds = (rows || []).filter(function (row) { return row.paid; }).map(function (row) { return row.id; });
    state.bills = bills;
    state.paid[monthKey()] = paidIds;
    save();
    renderAll();
  }

  function contentSig(bills, paidIds) {
    var paid = new Set(paidIds || []);
    return (bills || []).map(function (bill) {
      return [
        bill.bill, bill.amount, bill.due || '', bill.payFrom || '', bill.who || '', bill.category || '',
        paid.has(bill.id) ? '1' : '0'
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
      paidIds: (paidIds || []).slice()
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
        ? 'Synced for ' + (userEmail || 'this household') + '. Paid ticks are shared.'
        : 'Saved on this phone. Reset clears this month’s ticks.';
    }
    if (!supabase && signInBtn) signInBtn.hidden = true;
  }

  function reportCloudError(fallback) {
    toast(fallback || 'Could not sync that change.');
    refreshFromCloud();
  }

  function refreshFromCloud() {
    if (!supabase || !householdId) return Promise.resolve();
    return supabase.from('bills').select('*').order('sort', { ascending: true, nullsFirst: false }).then(function (res) {
      if (res.error || remoteMuted) return;
      applyCloudRows(res.data || []);
    });
  }

  function pushUpdate(bill) {
    if (!supabase || !householdId) return;
    var sort = typeof bill.sort === 'number' ? bill.sort : nextSort();
    bill.sort = sort;
    supabase.from('bills').update({
      household_id: householdId,
      bill: bill.bill,
      amount: bill.amount,
      due: bill.due || '',
      pay_from: bill.payFrom || '',
      who: bill.who || '',
      category: bill.category || 'Other',
      paid: isPaid(bill.id),
      sort: sort,
      updated_by: userId
    }).eq('id', bill.id).eq('household_id', householdId).then(function (res) {
      if (res.error) reportCloudError('Could not sync that change.');
    }, function () { reportCloudError('Could not sync that change.'); });
  }

  function pushInsert(bills) {
    if (!supabase || !householdId || !bills.length) return;
    var rows = bills.map(function (bill) {
      if (typeof bill.sort !== 'number') bill.sort = nextSort();
      return toCloud(bill, bill.sort, isPaid(bill.id));
    });
    supabase.from('bills').insert(rows).then(function (res) {
      if (res.error) reportCloudError('Could not sync the new bills.');
    }, function () { reportCloudError('Could not sync the new bills.'); });
  }

  function pushPaid(id, paid) {
    if (!supabase || !householdId) return;
    supabase.from('bills').update({
      paid: paid,
      household_id: householdId,
      updated_by: userId
    }).eq('id', id).eq('household_id', householdId).then(function (res) {
      if (res.error) reportCloudError('Could not sync that change.');
    }, function () { reportCloudError('Could not sync that change.'); });
  }

  function pushDelete(id) {
    if (!supabase || !householdId) return;
    supabase.from('bills').delete().eq('id', id).eq('household_id', householdId).then(function (res) {
      if (res.error) reportCloudError('Could not sync that change.');
    }, function () { reportCloudError('Could not sync that change.'); });
  }

  function pushResetPaid() {
    if (!supabase || !householdId) return;
    supabase.from('bills').update({
      paid: false,
      household_id: householdId,
      updated_by: userId
    }).eq('household_id', householdId).then(function (res) {
      if (res.error) reportCloudError('Could not sync the reset.');
    }, function () { reportCloudError('Could not sync the reset.'); });
  }

  function pushReplace(bills) {
    if (!supabase || !householdId) return Promise.resolve();
    remoteMuted += 1;
    var rows = bills.map(function (bill, index) {
      var sort = typeof bill.sort === 'number' ? bill.sort : index;
      bill.sort = sort;
      return toCloud(bill, sort, isPaid(bill.id));
    });
    return supabase.from('bills').delete().eq('household_id', householdId).then(function (del) {
      if (del.error) throw del.error;
      if (!rows.length) return { error: null };
      return supabase.from('bills').insert(rows);
    }).then(function (ins) {
      remoteMuted = Math.max(0, remoteMuted - 1);
      if (ins && ins.error) throw ins.error;
    }).catch(function () {
      remoteMuted = Math.max(0, remoteMuted - 1);
      reportCloudError('Could not sync the list.');
    });
  }

  function onRemote(payload) {
    if (remoteMuted || !payload) return;
    var event = payload.eventType || payload.event;
    if (event === 'DELETE') {
      var oldId = payload.old && payload.old.id;
      if (!oldId) return;
      state.bills = state.bills.filter(function (bill) { return bill.id !== oldId; });
      var key = monthKey();
      state.paid[key] = (state.paid[key] || []).filter(function (id) { return id !== oldId; });
      save();
      renderAll();
      return;
    }
    var row = payload.new;
    if (!row || !row.id) return;
    if (row.household_id && householdId && row.household_id !== householdId) return;
    var bill = fromCloud(row);
    var index = state.bills.findIndex(function (item) { return item.id === bill.id; });
    if (index >= 0) state.bills[index] = bill;
    else state.bills.push(bill);
    var paidKey = monthKey();
    var paid = new Set(state.paid[paidKey] || []);
    if (row.paid) paid.add(bill.id);
    else paid.delete(bill.id);
    state.paid[paidKey] = Array.from(paid);
    save();
    renderAll();
  }

  function subscribe(session) {
    if (!supabase) return;
    if (realtimeChannel) {
      supabase.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }
    if (session && session.access_token && supabase.realtime && supabase.realtime.setAuth) {
      supabase.realtime.setAuth(session.access_token);
    }
    realtimeChannel = supabase.channel('household-bills')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bills' }, onRemote)
      .subscribe();
  }

  function unsubscribe() {
    if (supabase && realtimeChannel) supabase.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }

  function clearSignedIn() {
    householdId = null;
    userEmail = '';
    userId = null;
    signInSettled = false;
    unsubscribe();
    renderAccount();
  }

  function reconcile(snapshot, paidIds) {
    return supabase.from('bills').select('*').order('sort', { ascending: true, nullsFirst: false }).then(function (res) {
      if (res.error) throw res.error;
      var cloud = res.data || [];
      if (cloud.length) {
        applyCloudRows(cloud);
        var cloudSigEarly = contentSig(state.bills, state.paid[monthKey()]);
        var localSigEarly = contentSig(snapshot, paidIds);
        if (snapshot.length && cloudSigEarly !== localSigEarly) rememberBackup(snapshot, paidIds);
        else clearBackup();
        renderAccount();
        return null;
      }
      if (!snapshot.length) {
        applyCloudRows(cloud);
        clearBackup();
        renderAccount();
        return null;
      }
      if (!cloud.length && snapshot.length) {
        clearBackup();
        state.bills = snapshot.map(function (bill, index) {
          var copy = persistShape(bill);
          if (typeof copy.sort !== 'number') copy.sort = index;
          return copy;
        });
        state.paid[monthKey()] = (paidIds || []).filter(function (id) {
          return state.bills.some(function (bill) { return bill.id === id; });
        });
        save();
        renderAll();
        return pushReplace(state.bills).then(function () {
          toast('Uploaded this phone’s bills.');
        });
      }
      applyCloudRows(cloud);
      var cloudSig = contentSig(state.bills, state.paid[monthKey()]);
      var localSig = contentSig(snapshot, paidIds);
      if (cloud.length && snapshot.length && cloudSig !== localSig) rememberBackup(snapshot, paidIds);
      else clearBackup();
      renderAccount();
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
      clearAuthError();
      if (authSheet && !authSheet.hidden) closeAuth();
      renderAccount();
      return reconcile(snapshot, paidIds).then(function () {
        if (token !== sessionToken || !householdId) return;
        subscribe(session);
        renderAccount();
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

  var SIGN_IN_TYPES = { signup: 1, invite: 1, magiclink: 1, recovery: 1, email_change: 1, email: 1 };

  function parseSignInLink(raw) {
    var text = String(raw || '').trim();
    if (!text) throw new Error('Paste the Sign in link from the email.');
    var found = text.match(/https?:\/\/[^\s<>"']+/i);
    var urlText = (found ? found[0] : text).replace(/[)\].,>]+$/, '');
    var url;
    try { url = new URL(urlText); }
    catch (err) {
      throw new Error('That sign-in link could not be read. Copy it again without opening it.');
    }
    var hash = url.hash.charAt(0) === '#' ? url.hash.slice(1) : url.hash;
    var hashParams = new URLSearchParams(hash);
    var access = hashParams.get('access_token') || url.searchParams.get('access_token');
    var refresh = hashParams.get('refresh_token') || url.searchParams.get('refresh_token');
    if (access && refresh) {
      return { kind: 'session', access_token: access, refresh_token: refresh };
    }
    var code = url.searchParams.get('code') || hashParams.get('code');
    if (code) return { kind: 'code', code: code };
    var tokenHash = url.searchParams.get('token') || hashParams.get('token');
    if (tokenHash) {
      var type = (url.searchParams.get('type') || hashParams.get('type') || 'magiclink').toLowerCase();
      if (!SIGN_IN_TYPES[type]) type = 'magiclink';
      return { kind: 'token_hash', token_hash: tokenHash, type: type };
    }
    throw new Error('That sign-in link is invalid or expired. Send a new email and paste the new link without opening it.');
  }

  function linkError() {
    return 'That sign-in link is invalid or expired. Send a new email and paste the new link without opening it.';
  }

  function currentSession(res) {
    return res && res.data && res.data.session ? res.data.session : null;
  }

  function finishSignInSuccess() {
    signInSettled = true;
    verifyInFlight = false;
    if (authContinue) authContinue.disabled = false;
    clearAuthError();
    if (authSheet && !authSheet.hidden) closeAuth();
  }

  function failSignInOrUseSession() {
    return supabase.auth.getSession().then(function (res) {
      var session = currentSession(res);
      if (session || signInSettled) {
        finishSignInSuccess();
        if (session) handleSession(session);
        return;
      }
      verifyInFlight = false;
      if (authContinue) authContinue.disabled = false;
      if (!signInSettled) showAuthError(linkError());
    }, function () {
      verifyInFlight = false;
      if (authContinue) authContinue.disabled = false;
      if (!signInSettled) showAuthError(linkError());
    });
  }

  function applySignInLink(parsed) {
    if (verifyInFlight) return Promise.resolve();
    if (!supabase) return Promise.resolve();
    authContinue.disabled = true;
    verifyInFlight = true;
    return supabase.auth.getSession().then(function (existing) {
      var session = currentSession(existing);
      if (session || signInSettled) {
        finishSignInSuccess();
        if (session) handleSession(session);
        return null;
      }
      var run;
      if (parsed.kind === 'session') {
        run = supabase.auth.setSession({ access_token: parsed.access_token, refresh_token: parsed.refresh_token });
      } else if (parsed.kind === 'code') {
        run = supabase.auth.exchangeCodeForSession(parsed.code);
      } else {
        run = supabase.auth.verifyOtp({ token_hash: parsed.token_hash, type: parsed.type });
      }
      return run.then(function (res) {
        var signed = currentSession(res);
        if (signed) {
          finishSignInSuccess();
          return;
        }
        return failSignInOrUseSession();
      }, function () {
        return failSignInOrUseSession();
      });
    }, function () {
      verifyInFlight = false;
      if (authContinue) authContinue.disabled = false;
      showAuthError(linkError());
    });
  }

  function pasteOrContinue() {
    if (!supabase) return;
    if (verifyInFlight) return;
    if (signInSettled) {
      clearAuthError();
      if (authSheet && !authSheet.hidden) closeAuth();
      return;
    }
    clearAuthError();
    var value = authLink.value.trim();
    if (value) {
      try { applySignInLink(parseSignInLink(value)); }
      catch (err) { showAuthError(err.message); }
      return;
    }
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      showAuthError('Copy the Sign in link, then paste it into the box.');
      authLink.focus();
      return;
    }
    authContinue.disabled = true;
    navigator.clipboard.readText().then(function (text) {
      authContinue.disabled = false;
      var pasted = String(text || '').trim();
      if (!pasted) {
        showAuthError('Copy the Sign in link, then tap Paste / Continue.');
        return;
      }
      authLink.value = pasted;
      try { applySignInLink(parseSignInLink(pasted)); }
      catch (err) { showAuthError(err.message); }
    }, function () {
      authContinue.disabled = false;
      showAuthError('Copy the Sign in link, then paste it into the box.');
      authLink.focus();
    });
  }

  function sendCode(event) {
    event.preventDefault();
    if (!supabase) return;
    clearAuthError();
    var email = authEmail.value.trim();
    if (!email || email.indexOf('@') < 1) {
      showAuthError('Enter the email you were invited with.');
      return;
    }
    authSend.disabled = true;
    supabase.auth.signInWithOtp({
      email: email,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: 'https://dirtman96.github.io/bills-checklist/'
      }
    }).then(function (res) {
      authSend.disabled = false;
      if (res.error) {
        showAuthError(emailLimitText(res.error) || res.error.message || 'Could not send the email.');
        return;
      }
      authEmailSent = email;
      if (authStatus) {
        authStatus.hidden = false;
        authStatus.textContent = 'Email sent to ' + email + '.';
      }
      authLink.focus();
    }, function (err) {
      authSend.disabled = false;
      showAuthError(emailLimitText(err) || 'Could not send the email.');
    });
  }

  function emailLimitText(error) {
    var msg = ((error && error.message) || '') + ' ' + ((error && error.code) || '') + ' ' + ((error && error.status) || '');
    if (/rate limit|over_email_send_rate_limit|too many|429/i.test(msg)) {
      return 'Email limit reached (about 2 per hour). Use the link already in your email, or try again in an hour.';
    }
    return '';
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
      save();
      renderAll();
      var pendingUpload = deviceBackup;
      clearBackup();
      renderAccount();
      pushReplace(state.bills);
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

  function init() {
    cacheDom();
    state = loadState();
    loadBackup();
    buildFormOptions();
    bind();
    renderChips();
    renderAll();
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
    parseSignInLink: parseSignInLink
  };

  if (document.getElementById('app')) init();
})();
