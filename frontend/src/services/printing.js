import Swal from 'sweetalert2';
import { money, escapeHTML as esc, datetime, shiftName } from '../utils/format.js';

let printing = false;

export function createReceiptHTML(ticket, payment = null) {
  if (payment) {
    const rows = [
      ['Kasir', payment.cashier],
      ['Shift', shiftName(payment.shift)],
      ['Tarif', ticket.vehicleType === 'motor' ? 'Motor' : 'Mobil'],
      ['Total', money(payment.total)],
      ['Metode', payment.method === 'noncash' ? 'Non tunai (manual)' : 'Tunai'],
    ];
    if (ticket.plate) rows.push(['Nomor polisi', ticket.plate]);
    if (payment.method === 'noncash') rows.push(['Referensi', payment.reference]);
    else rows.push(['Tunai', money(payment.tendered)], ['Kembalian', money(payment.change)]);
    return `<article class="receipt receipt-thermal"><h2>PARKING POS</h2><p>Terminal parkir</p><hr><h3>PARKIR TERBAYAR</h3><p class="receipt-id">${esc(ticket.id.toUpperCase())}</p><p>${esc(new Date(payment.paidAt).toLocaleString('id-ID', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit' }))}</p><hr>${rows.map(([name,value]) => `<div class="receipt-row ${name === 'Total' ? 'receipt-grand-total' : ''}"><span>${esc(name)}</span><strong>${esc(value)}</strong></div>`).join('')}<hr><p>Terima kasih atas kunjungan Anda.<br>Simpan struk ini sebagai bukti pembayaran.</p></article>`;
  }
  const fields = [
    ['Nomor tiket', ticket.id.toUpperCase()],
    ['Nomor polisi', ticket.plate || '-'],
    ['Kendaraan', ticket.vehicleType === 'mobil' ? 'Mobil' : 'Motor'],
    ['Masuk', datetime(ticket.enteredAt)],
    ['Kasir masuk', ticket.entryCashier || '-'],
    ['Shift masuk', shiftName(ticket.entryShift)],
  ];
  const amounts = [['Tarif per masuk', money(ticket.rateAmount)]];
  return `<article class="receipt"><h2>PARKING POS</h2><p>TIKET MASUK · BELUM DIBAYAR</p><hr>${fields.map(([label, value]) => `<div class="receipt-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('')}<hr>${amounts.map(([label, value]) => `<div class="receipt-row receipt-amount"><span>${label}</span><strong>${esc(value)}</strong></div>`).join('')}<hr><p>Simpan tiket ini untuk pembayaran saat keluar.</p></article>`;
}

export async function showPrintPreview(ticket, payment = null) {
  const html = createReceiptHTML(ticket, payment);
  const result = await Swal.fire({ title: payment ? 'Struk pembayaran' : 'Tiket masuk', html, showCancelButton: true, confirmButtonText: 'Cetak / Simpan PDF', cancelButtonText: 'Tutup', confirmButtonColor: '#c2410c', width: 500 });
  if (!result.isConfirmed) return;
  try { await printReceipt(html); }
  catch (error) { await Swal.fire({ icon: 'error', title: 'Dialog cetak gagal dibuka', text: `${error}. Gunakan cetak ulang untuk mencoba lagi.`, confirmButtonColor: '#b91c1c' }); }
}

export const isPrinting = () => printing;
export const printPaymentReceipt = payment => printReceipt(createReceiptHTML(payment.ticket, payment));

async function printReceipt(html) {
  if (printing) throw new Error('Dialog cetak masih terbuka');
  printing = true;
  const container = document.createElement('div');
  container.id = 'print-receipt';
  container.innerHTML = html;
  document.body.append(container);
  document.body.classList.add('printing-receipt');
  const originalTitle = document.title;
  document.title = 'Parking POS - Tiket dan struk';
  const cleanup = () => {
    container.remove(); document.body.classList.remove('printing-receipt'); document.title = originalTitle; printing = false;
    document.dispatchEvent(new CustomEvent('parking-pos:print-finished'));
  };
  // WebView2 may return before its print preview closes. Keep the receipt until afterprint.
  window.addEventListener('afterprint', cleanup, { once: true });
  try {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.print();
  } catch (error) {
    window.removeEventListener('afterprint', cleanup);
    cleanup();
    throw error;
  }
}
