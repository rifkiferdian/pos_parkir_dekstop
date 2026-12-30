import Swal from 'sweetalert2';
import { parking } from '../services/parking.js';
import { showPrintPreview, printPaymentReceipt, isPrinting } from '../services/printing.js';
import { confirmPayment, paymentResultHTML } from './payment-flow.js';
import { money, datetime, escapeHTML as esc } from '../utils/format.js';
import './terminal.css';

const icon = name => `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
const vehicles = ['motor', 'mobil'];
const label = type => type === 'motor' ? 'Motor' : 'Mobil';
const cashValue = value => {
  const text = String(value).trim();
  if (text === '') return 0;
  if (!/^\d+$/.test(text) && !/^\d{1,3}(\.\d{3})+$/.test(text)) return NaN;
  return Number(text.replaceAll('.', ''));
};
const amountText = value => new Intl.NumberFormat('id-ID', { maximumFractionDigits:0 }).format(value);

function formatCashInput(input) {
  const before = input.value;
  const digits = before.replaceAll('.', '');
  if (!/^\d+$/.test(digits) || !Number.isSafeInteger(Number(digits))) return;
  const leftDigits = before.slice(0, input.selectionStart ?? before.length).replace(/\D/g, '').length;
  input.value = amountText(Number(digits));
  let position = 0;
  let seen = 0;
  while (position < input.value.length && seen < leftDigits) {
    if (/\d/.test(input.value[position])) seen++;
    position++;
  }
  input.setSelectionRange(position, position);
}

export function mountTerminal({ root, state, headerHTML, shift, onReturn, bindLogout }) {
  const events = new AbortController();
  let destroyed = false;
  let loading = true;
  let ready = false;
  let historyReady = false;
  let pending = null;
  let method = 'cash';
  let lastPayment = null;
  let resultPayment = null;
  const posDocumentTitle = document.title;
  const find = selector => root.querySelector(selector);
  const listen = (target, type, listener) => target.addEventListener(type, listener, { signal: events.signal });
  const rate = () => pending?.expectedRate ?? state.tariffs.find(item => item.vehicleType === state.vehicle)?.amount ?? 0;

  root.innerHTML = `${headerHTML}<main class="quick-pos"><div class="quick-context"><div class="shift-session"><h1 class="pos-shift-title ${state.shift}">${icon(shift.icon)} ${shift.label}</h1><p class="shift-started">${icon('calendar-days')}<span>Mulai shift:</span><time id="shift-started-at" datetime="${esc(state.shiftStartedAt)}">${esc(new Intl.DateTimeFormat('id-ID', { day:'numeric', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit' }).format(new Date(state.shiftStartedAt)))}</time></p></div><div class="quick-tools"><button type="button" class="button subtle" id="change-shift">Ganti shift <kbd>Esc</kbd></button></div></div>
  <div class="quick-grid">
    <section class="quick-panel quick-vehicles" aria-labelledby="vehicle-heading"><div class="quick-section"><h2 id="vehicle-heading">Pilih kendaraan</h2><p class="shortcut-help"><kbd>F1</kbd> ke pilihan kendaraan · gunakan tombol panah untuk memilih.</p><div class="quick-vehicle-options" role="radiogroup" aria-label="Jenis kendaraan">${vehicles.map((type, index) => `<button type="button" role="radio" class="quick-vehicle ${state.vehicle === type ? 'selected' : ''}" data-vehicle="${type}" aria-checked="${state.vehicle === type}" tabindex="${state.vehicle === type ? '0' : '-1'}" disabled><kbd>Alt ${index + 1}</kbd>${icon(type === 'motor' ? 'motorcycle' : 'car-side')}<span>${label(type)}</span><strong data-price="${type}">Memuat...</strong></button>`).join('')}</div></div><div class="quick-keyboard-footer"><span><kbd>Alt 1–2</kbd> Pilih langsung sesuai nomor</span><span><kbd>Enter</kbd> Lanjut ke metode pembayaran</span></div><div id="sale-feedback" class="sale-feedback" role="status" hidden></div></section>
    <section class="quick-panel quick-payment" aria-labelledby="payment-heading"><h2 id="payment-heading">Pembayaran</h2><form id="quick-payment-form"><fieldset class="method-fieldset"><legend>Metode pembayaran <kbd>F2</kbd> <kbd>&larr; &rarr;</kbd></legend><div class="payment-methods"><label class="method-choice selected"><input type="radio" id="cash-method" name="payment-method" value="cash" checked /><span>Tunai</span></label><label class="method-choice"><input type="radio" id="noncash-method" name="payment-method" value="noncash" /><span>Non tunai</span></label></div></fieldset><div class="quick-total"><span>Total bayar</span><strong id="sale-total">Rp 0</strong></div><div id="cash-fields"><label class="cash-label" for="sale-cash">Uang diterima <kbd>F3</kbd></label><div class="cash-entry"><span>Rp</span><input id="sale-cash" type="text" inputmode="numeric" autocomplete="off" value="" placeholder="0" aria-describedby="cash-error" disabled /></div><p id="cash-error" class="cash-error" role="alert" hidden>Masukkan rupiah bulat, maksimal Rp1.000.000.000.</p><button type="button" id="exact-cash" class="exact-cash" disabled><kbd>F4</kbd> Tekan untuk mengisi uang pas</button><div class="amount-feedback shortage" id="amount-feedback" role="status"><span id="amount-label">Uang kurang</span><strong id="amount-difference">Rp 0</strong></div></div><div id="noncash-fields" hidden><label class="cash-label" for="sale-reference">Nomor referensi <kbd>F3</kbd></label><input id="sale-reference" class="reference-entry" type="text" maxlength="80" autocomplete="off" aria-describedby="reference-help noncash-notice reference-error" disabled /><p id="reference-help" class="reference-help">Isi nomor referensi pada bukti pembayaran non tunai.</p><p id="reference-error" class="cash-error" role="alert" hidden>Referensi maksimal 80 karakter tanpa karakter kontrol.</p><p id="noncash-notice" class="noncash-notice">Pastikan pembayaran non tunai sudah diterima sebelum menyimpan transaksi.</p></div><button type="submit" id="quick-pay" class="quick-pay" disabled><span>Bayar sekarang</span><kbd>Enter</kbd></button></form></section>
    <section class="quick-panel recent-panel" aria-labelledby="recent-heading"><div class="recent-heading"><span class="recent-heading-icon">${icon('receipt')}</span><div class="recent-heading-copy"><h2 id="recent-heading">Transaksi terakhir</h2><p>10 transaksi terakhir hari ini</p></div><span id="recent-count" class="recent-count" aria-label="Jumlah transaksi ditampilkan">—</span></div><div class="recent-toolbar"><span>${icon('circle-check')} Pembayaran tersimpan</span><button type="button" id="all-transactions" class="history-link">Lihat semua ${icon('arrow-right')} <kbd>F9</kbd></button></div><ul id="recent-payments" class="recent-list" aria-label="Transaksi terbaru hari ini"></ul><div id="recent-empty" class="recent-empty" role="status"><span class="recent-empty-icon">${icon('receipt')}</span><strong>Memuat transaksi...</strong><p>Tunggu sebentar.</p></div></section>
  </div></main><section id="payment-result" class="payment-result" aria-label="Pembayaran berhasil" hidden></section>`;

  bindLogout();
  listen(find('#change-shift'), 'click', onReturn);

  function selectVehicle(type, focus = false) {
    if (state.busy || pending || !ready) return;
    state.vehicle = type;
    for (const button of root.querySelectorAll('[data-vehicle]')) {
      const selected = button.dataset.vehicle === type;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-checked', String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected && focus) button.focus();
    }
    updateAmounts();
  }

  function updateAmounts() {
    if (destroyed) return;
    const cash = cashValue(find('#sale-cash').value);
    const valid = Number.isSafeInteger(cash) && cash >= 0 && cash <= 1000000000;
    const sufficient = valid && cash >= rate();
    const reference = find('#sale-reference').value.trim();
    const referenceFormatValid = [...reference].length <= 80 && !/[\u0000-\u001f\u007f-\u009f]/.test(reference);
    const referenceValid = reference.length > 0 && referenceFormatValid;
    find('#sale-total').textContent = money(rate());
    find('#cash-fields').hidden = method !== 'cash';
    find('#noncash-fields').hidden = method !== 'noncash';
    find('#cash-error').hidden = valid;
    find('#reference-error').hidden = referenceFormatValid;
    find('#sale-reference').setAttribute('aria-invalid', String(!referenceFormatValid));
    find('#sale-cash').setAttribute('aria-invalid', String(!valid));
    find('#amount-label').textContent = sufficient ? 'Kembalian' : 'Uang kurang';
    find('#amount-difference').textContent = money(valid ? Math.abs(cash - rate()) : rate());
    find('#amount-feedback').className = `amount-feedback ${sufficient ? 'sufficient' : 'shortage'}`;
    const locked = state.busy || loading;
    find('#quick-pay').disabled = locked || !ready || (!pending && !(method === 'cash' ? sufficient : referenceValid));
    find('#quick-pay').innerHTML = `<span>${state.busy ? 'Memproses...' : pending ? 'Coba bayar lagi' : 'Bayar sekarang'}</span><kbd>Enter</kbd>`;
    find('#sale-cash').disabled = locked || !ready || Boolean(pending);
    find('#sale-reference').disabled = locked || !ready || Boolean(pending);
    for (const radio of root.querySelectorAll('[name="payment-method"]')) radio.disabled = locked || !ready || Boolean(pending);
    find('#exact-cash').disabled = method !== 'cash' || locked || !ready || Boolean(pending);
    for (const button of root.querySelectorAll('[data-vehicle]')) button.disabled = locked || !ready || Boolean(pending);
  }

  function setMethod(next, focus = false) {
    if (state.busy || loading || pending || !ready || !['cash','noncash'].includes(next)) return;
    method = next;
    for (const radio of root.querySelectorAll('[name="payment-method"]')) {
      radio.checked = radio.value === method;
      radio.closest('.method-choice').classList.toggle('selected', radio.checked);
      if (focus && radio.checked) radio.focus();
    }
    updateAmounts();
  }

  function focusPaymentInput() {
    const input = find(method === 'cash' ? '#sale-cash' : '#sale-reference');
    input.focus(); input.select();
  }

  function paintHistory() {
    const today = new Date().toDateString();
    const items = state.payments.filter(payment => new Date(payment.paidAt).toDateString() === today).slice(0, 10);
    find('#recent-payments').innerHTML = items.map((payment, index) => `<li class="recent-transaction ${index === 0 ? 'is-latest' : ''}"><span class="recent-vehicle-icon">${icon(payment.ticket.vehicleType === 'motor' ? 'motorcycle' : 'car-side')}</span><div class="recent-transaction-body"><div class="recent-transaction-title"><strong>${label(payment.ticket.vehicleType)}</strong><span class="recent-amount">${money(payment.total)}</span></div><div class="recent-transaction-meta"><time datetime="${esc(payment.paidAt)}" title="${esc(datetime(payment.paidAt))}">${icon('clock')} ${new Date(payment.paidAt).toLocaleTimeString('id-ID', { hour:'2-digit', minute:'2-digit' })}</time><span class="recent-method" title="${payment.method === 'noncash' ? 'Non tunai dicatat manual' : 'Pembayaran tunai'}">${payment.method === 'noncash' ? 'Non tunai' : 'Tunai'}</span><button type="button" class="recent-print" data-receipt="${esc(payment.ticket.id)}" aria-label="Cetak struk ${label(payment.ticket.vehicleType)} ${esc(payment.ticket.id)}">${icon('print')}<span>Cetak</span></button></div></div></li>`).join('');
    find('#recent-count').textContent = String(items.length);
    find('#recent-empty').hidden = items.length > 0;
    find('#recent-empty').innerHTML = `<span class="recent-empty-icon">${icon('receipt')}</span><strong>Belum ada transaksi</strong><p>Pembayaran hari ini akan muncul di sini.</p>`;
  }

  async function refresh() {
    if (destroyed) return;
    loading = true;
    updateAmounts();
    const [tariffs, payments] = await Promise.allSettled([parking.listTariffs(), parking.listPayments()]);
    if (destroyed) return;
    loading = false;
    ready = tariffs.status === 'fulfilled' && vehicles.every(type => tariffs.value.some(t => t.vehicleType === type && Number.isSafeInteger(t.amount) && t.amount > 0));
    if (ready) {
      state.tariffs = tariffs.value;
      for (const tariff of state.tariffs) {
        const node = find(`[data-price="${tariff.vehicleType}"]`);
        if (node) node.textContent = money(tariff.amount);
      }
    } else {
      for (const node of root.querySelectorAll('[data-price]')) node.textContent = 'Gagal memuat';
      showFeedback('error', 'Tarif belum dapat dimuat. Kembali ke pilihan shift lalu coba lagi.');
    }
    historyReady = payments.status === 'fulfilled';
    if (historyReady) { state.payments = payments.value; paintHistory(); }
    else {
      find('#recent-payments').replaceChildren();
      find('#recent-count').textContent = '—';
      find('#recent-empty').hidden = false;
      find('#recent-empty').innerHTML = `<span class="recent-empty-icon">${icon('triangle-exclamation')}</span><strong>Riwayat belum tersedia</strong><p>Tekan F9 atau Lihat semua untuk mencoba lagi.</p>`;
    }
    updateAmounts();
  }

  function showFeedback(kind, message, payment = null) {
    const box = find('#sale-feedback');
    box.hidden = false;
    box.className = `sale-feedback ${kind}`;
    box.innerHTML = `<div>${icon(kind === 'success' ? 'circle-check' : 'triangle-exclamation')}<span>${esc(message)}</span></div>${payment ? '<button type="button" class="feedback-print">Cetak struk <kbd>F8</kbd></button>' : ''}`;
  }

  async function printPayment(payment) {
    if (state.busy || isPrinting()) return;
    state.busy = true;
    updateAmounts();
    try { await showPrintPreview(payment.ticket, payment); }
    finally { state.busy = isPrinting(); updateAmounts(); }
  }

  async function submit(event) {
    event?.preventDefault();
    if (resultPayment || state.busy || loading || !ready || Swal.isVisible()) return;
    let draft = pending;
    if (!pending) {
      const tendered = method === 'cash' ? cashValue(find('#sale-cash').value) : rate();
      const reference = method === 'noncash' ? find('#sale-reference').value.trim() : '';
      if (!Number.isSafeInteger(tendered) || tendered < rate() || tendered > 1000000000) { find('#sale-cash').focus(); return; }
      if (method === 'noncash' && (!reference || [...reference].length > 80 || /[\u0000-\u001f\u007f-\u009f]/.test(reference))) { find('#sale-reference').focus(); return; }
      draft = { plate:'', vehicleType: state.vehicle, expectedRate: rate(), tendered, cashier: state.cashier, shift: state.shift, method, reference };
    }
    state.busy = true;
    updateAmounts();
    try {
      if (!pending) {
        if (!await confirmPayment(draft)) return;
        pending = { ...draft, id:crypto.randomUUID().replaceAll('-', '') };
        state.pendingSale = pending;
      }
      let payment;
      try {
        payment = await parking.payEntry(pending.id, pending.plate, pending.vehicleType, pending.expectedRate, pending.tendered, pending.cashier, pending.shift, pending.method, pending.reference);
      } catch (error) {
        const message = String(error);
        if (/TARIFF_CHANGED|INVALID_SALE/.test(message)) {
          pending = null; state.pendingSale = null;
          showFeedback('error', message.replace(/^.*?(TARIFF_CHANGED|INVALID_SALE):\s*/, ''));
          await refresh();
        } else {
          // Retry only the already-approved request when the response is uncertain.
          showFeedback('error', `${message}. Klik Coba bayar lagi untuk memeriksa transaksi yang sama.`);
        }
        return;
      }
      // From here the payment is committed. Printing cannot reverse it.
      pending = null;
      state.pendingSale = null;
      lastPayment = payment;
      find('#sale-cash').value = '';
      find('#sale-reference').value = '';
      showResult(payment);
      await refresh();
      await printResult(true);
    } finally {
      state.busy = isPrinting();
      updateAmounts();
      syncResultControls();
      if (resultPayment && !state.busy) find('#new-transaction').focus();
      else if (pending && ready) find('#quick-pay').focus();
      else if (!resultPayment && ready) focusPaymentInput();
    }
  }

  function syncResultControls() {
    if (!resultPayment || destroyed) return;
    const locked = state.busy || isPrinting();
    find('#result-print').disabled = locked;
    find('#new-transaction').disabled = locked;
  }

  function showResult(payment) {
    resultPayment = payment;
    find('.quick-pos').hidden = true;
    find('header').hidden = true;
    const result = find('#payment-result');
    result.innerHTML = paymentResultHTML(payment);
    result.hidden = false;
    document.title = 'Pembayaran berhasil · Parking POS';
    syncResultControls();
    find('#payment-result-title').focus({ preventScroll:true });
    window.scrollTo(0,0);
  }

  async function printResult(automatic = false) {
    if (!resultPayment || isPrinting() || (state.busy && !automatic)) return;
    state.busy = true;
    updateAmounts(); syncResultControls();
    const status = find('#result-print-status');
    status.classList.remove('error');
    status.textContent = 'Membuka dialog cetak...';
    try {
      await printPaymentReceipt(resultPayment);
      status.textContent = isPrinting() ? 'Selesaikan atau batalkan dialog cetak untuk melanjutkan.' : 'Dialog cetak selesai. Struk dapat dicetak ulang.';
    } catch (error) {
      status.classList.add('error');
      status.textContent = `Pembayaran tetap tersimpan. Dialog cetak gagal dibuka: ${error}. Tekan F8 untuk mencoba lagi.`;
    } finally {
      state.busy = isPrinting();
      updateAmounts(); syncResultControls();
      if (!state.busy) find('#new-transaction').focus();
    }
  }

  async function newTransaction() {
    if (!resultPayment || state.busy || isPrinting()) return;
    resultPayment = null;
    find('#payment-result').hidden = true;
    find('#payment-result').replaceChildren();
    find('.quick-pos').hidden = false;
    find('header').hidden = false;
    find('#sale-feedback').hidden = true;
    document.title = posDocumentTitle;
    await refresh();
    if (!destroyed && ready) find(`[data-vehicle="${state.vehicle}"]`).focus();
    window.scrollTo(0,0);
  }

  async function showAllTransactions() {
    if (state.busy || Swal.isVisible()) return;
    if (!historyReady) { await refresh(); if (!historyReady) return; }
    const rows = state.payments.map(payment => `<tr><td>${esc(datetime(payment.paidAt))}</td><td>${label(payment.ticket.vehicleType)}<small>${esc(payment.ticket.plate || '-')}</small></td><td>${money(payment.total)}</td><td>${payment.method === 'noncash' ? 'Non tunai (manual)' : 'Tunai'}<small>${esc(payment.reference || '-')}</small></td><td><button type="button" class="row-button ticket-print" data-history-receipt="${esc(payment.ticket.id)}">${icon('print')} Cetak</button></td></tr>`).join('');
    let selected = null;
    await Swal.fire({ title:'Riwayat pembayaran', html:`<p class="history-description">100 transaksi terakhir dari semua hari dan shift.</p><div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Kendaraan</th><th>Total</th><th>Metode / referensi</th><th>Cetak</th></tr></thead><tbody>${rows}</tbody></table></div>${rows ? '' : '<p>Belum ada pembayaran.</p>'}`, width:900, confirmButtonText:'Tutup', confirmButtonColor:'#374151', didOpen:() => {
      Swal.getHtmlContainer().addEventListener('click', event => {
        const button = event.target.closest('[data-history-receipt]');
        if (button) { selected = state.payments.find(p => p.ticket.id === button.dataset.historyReceipt); Swal.close(); }
      });
    } });
    if (selected) await printPayment(selected);
  }

  for (const button of root.querySelectorAll('[data-vehicle]')) listen(button, 'click', () => selectVehicle(button.dataset.vehicle));
  listen(find('#sale-cash'), 'input', event => { formatCashInput(event.target); updateAmounts(); });
  listen(find('#sale-reference'), 'input', updateAmounts);
  for (const radio of root.querySelectorAll('[name="payment-method"]')) listen(radio, 'change', () => setMethod(radio.value));
  listen(find('#sale-feedback'), 'click', event => {
    if (event.target.closest('.feedback-print') && lastPayment) printPayment(lastPayment);
  });
  listen(find('#quick-payment-form'), 'submit', submit);
  listen(find('#payment-result'), 'click', event => {
    if (event.target.closest('#result-print')) printResult();
    else if (event.target.closest('#new-transaction')) newTransaction();
  });
  listen(document, 'parking-pos:print-finished', () => {
    state.busy = false;
    updateAmounts(); syncResultControls();
    if (resultPayment) {
      find('#result-print-status').textContent = 'Dialog cetak selesai. Struk dapat dicetak ulang.';
      find('#new-transaction').focus();
    }
  });
  listen(find('#exact-cash'), 'click', () => {
    if (!ready || state.busy || pending || method !== 'cash') return;
    find('#sale-cash').value = amountText(rate()); updateAmounts(); find('#sale-cash').focus(); find('#sale-cash').select();
  });
  listen(find('#all-transactions'), 'click', showAllTransactions);
  listen(find('#recent-payments'), 'click', event => {
    const button = event.target.closest('[data-receipt]');
    const payment = button && state.payments.find(payment => payment.ticket.id === button.dataset.receipt);
    if (payment) printPayment(payment);
  });
  listen(document, 'keydown', event => {
    if (destroyed || Swal.isVisible() || event.ctrlKey || event.metaKey) return;
    const keys = ['F1','F2','F3','F4','F8','F9'];
    if (keys.includes(event.key)) event.preventDefault();
    if (state.busy || event.repeat) return;
    if (resultPayment) {
      if (event.key === 'F8') printResult();
      else if (event.key === 'Enter') {
        event.preventDefault();
        if (event.target.closest?.('#result-print')) printResult();
        else newTransaction();
      }
      return;
    }
    if (event.altKey && ['1','2'].includes(event.key)) { event.preventDefault(); selectVehicle(vehicles[Number(event.key)-1], true); return; }
    if (event.key === 'F1') { find(`[data-vehicle="${state.vehicle}"]`).focus(); return; }
    if (event.key === 'F2') { find(method === 'cash' ? '#cash-method' : '#noncash-method').focus(); return; }
    if (event.key === 'F3') { focusPaymentInput(); return; }
    if (event.key === 'F4') { find('#exact-cash').click(); return; }
    if (event.key === 'F8' && lastPayment) { printPayment(lastPayment); return; }
    if (event.key === 'F9') { showAllTransactions(); return; }
    const card = event.target.closest?.('[data-vehicle]');
    const onMethod = event.target.matches?.('[name="payment-method"]');
    if (onMethod && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) { event.preventDefault(); setMethod(method === 'cash' ? 'noncash' : 'cash', true); return; }
    if (card && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) { event.preventDefault(); selectVehicle(state.vehicle === 'motor' ? 'mobil' : 'motor', true); return; }
    if (event.key === 'Enter' && card) { event.preventDefault(); find(method === 'cash' ? '#cash-method' : '#noncash-method').focus(); return; }
    if (event.key === 'Enter' && onMethod) { event.preventDefault(); focusPaymentInput(); return; }
  });

  refresh().then(() => { if (!destroyed && ready) find(`[data-vehicle="${state.vehicle}"]`).focus(); });
  return () => { destroyed = true; events.abort(); };
}
