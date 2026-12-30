import Swal from 'sweetalert2';
import { money, escapeHTML as esc } from '../utils/format.js';
import { createReceiptHTML } from '../services/printing.js';
import './payment-flow.css';

const vehicleLabel = type => type === 'motor' ? 'Motor' : 'Mobil';
const methodLabel = method => method === 'noncash' ? 'Non tunai' : 'Tunai';

export async function confirmPayment(draft) {
  const rows = [['Tarif parkir', vehicleLabel(draft.vehicleType)], ['Metode', methodLabel(draft.method)], ['Total bayar', money(draft.expectedRate)]];
  if (draft.method === 'cash') rows.push(['Uang diterima', money(draft.tendered)], ['Kembalian', money(draft.tendered - draft.expectedRate)]);
  else rows.push(['Nomor referensi', draft.reference]);
  const result = await Swal.fire({
    title:'Konfirmasi pembayaran',
    html:`<p class="confirmation-intro">Periksa kembali nominal sebelum menyimpan transaksi.</p><dl class="confirmation-summary">${rows.map(([name,value]) => `<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl><p class="confirmation-reminder">${draft.method === 'cash' ? 'Pastikan uang yang diterima sesuai dengan input di atas.' : 'Pastikan pembayaran non tunai sudah diterima sebelum menyimpan transaksi.'}</p>`,
    width:580, padding:'28px 30px 30px',
    showCancelButton:true, reverseButtons:true, buttonsStyling:false,
    confirmButtonText:'Ya, simpan & cetak <kbd>Enter</kbd>', cancelButtonText:'Perbaiki input <kbd>Esc</kbd>',
    focusConfirm:true, returnFocus:false,
    showClass:{ popup:'' }, hideClass:{ popup:'' },
    customClass:{ popup:'payment-confirm-dialog', title:'confirmation-title', htmlContainer:'confirmation-body', actions:'confirmation-actions', confirmButton:'confirmation-save', cancelButton:'confirmation-edit' },
  });
  return result.isConfirmed;
}

export function paymentResultHTML(payment) {
  const rows = [['Tarif parkir', vehicleLabel(payment.ticket.vehicleType)], ['Total pembayaran', money(payment.total)], ['Metode', methodLabel(payment.method)]];
  if (payment.method === 'cash') rows.push(['Uang diterima', money(payment.tendered)]);
  else rows.push(['Nomor referensi', payment.reference]);
  return `<div class="payment-result-card"><section class="payment-result-summary" aria-labelledby="payment-result-title"><span class="result-check" aria-hidden="true"><i class="fa-solid fa-check"></i></span><h1 id="payment-result-title" tabindex="-1">Pembayaran berhasil</h1><p class="result-subtitle">Transaksi sudah tersimpan.</p><dl class="result-details">${rows.map(([name,value]) => `<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl><div class="result-change"><span>${payment.method === 'cash' ? 'Kembalian pelanggan' : 'Pembayaran non tunai'}</span><strong>${payment.method === 'cash' ? money(payment.change) : 'Dicatat manual'}</strong></div><p id="result-print-status" class="result-print-status" role="status">Membuka dialog cetak...</p><div class="result-actions"><button type="button" id="result-print" class="result-print"><i class="fa-solid fa-print" aria-hidden="true"></i> Cetak struk <kbd>F8</kbd></button><button type="button" id="new-transaction" class="result-new">Transaksi baru <kbd>Enter</kbd></button></div></section><aside class="payment-result-preview" aria-label="Pratinjau struk"><div class="preview-width"><span><i class="fa-solid fa-receipt" aria-hidden="true"></i> Pratinjau struk</span><span>80 mm</span></div><div class="result-receipt-sheet">${createReceiptHTML(payment.ticket, payment)}</div></aside></div>`;
}
