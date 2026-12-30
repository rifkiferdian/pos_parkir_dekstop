// Browser preview keeps temporary data in memory. Desktop uses Go + SQLite.
export const isDesktop = Boolean(window.go?.main?.App);
const previewTickets = [];
const previewPayments = [];
const previewTariffs = [{ vehicleType: 'motor', amount: 2000 }, { vehicleType: 'mobil', amount: 5000 }];
export const parking = {
  async listActive() {
    if (isDesktop) return window.go.main.App.ListActiveTickets();
    return previewTickets.filter(ticket => !ticket.exitedAt).map(ticket => ({ ...ticket }));
  },
  async checkIn(plate, vehicleType, cashier, shift) {
    if (isDesktop) return window.go.main.App.CreateTicket(plate, vehicleType, cashier, shift);
    plate = String(plate).trim().replace(/\s+/g, ' ').toUpperCase();
    if (plate.length < 3 || plate.length > 16) throw new Error('Nomor polisi harus 3–16 karakter');
    if (!['mobil', 'motor'].includes(vehicleType)) throw new Error('Jenis kendaraan tidak valid');
    if (previewTickets.some(ticket => ticket.plate === plate && !ticket.exitedAt)) throw new Error('Kendaraan ini masih parkir');
    const ticket = { id: crypto.randomUUID(), plate, vehicleType, enteredAt: new Date().toISOString(), exitedAt: '', rateAmount: previewTariffs.find(t => t.vehicleType === vehicleType).amount, entryCashier: cashier, entryShift: shift };
    previewTickets.unshift(ticket);
    return ticket;
  },
  async listTariffs() {
    if (isDesktop) return window.go.main.App.ListTariffs();
    return previewTariffs.map(tariff => ({ ...tariff }));
  },
  async updateTariffs(motor, mobil) {
    if (isDesktop) return window.go.main.App.UpdateTariffs(motor, mobil);
    if (![motor, mobil].every(amount => Number.isSafeInteger(amount) && amount > 0 && amount <= 100000000)) throw new Error('Tarif tidak valid');
    previewTariffs.find(t => t.vehicleType === 'motor').amount = motor;
    previewTariffs.find(t => t.vehicleType === 'mobil').amount = mobil;
  },
  async checkout(id, tendered, cashier, shift) {
    if (isDesktop) return window.go.main.App.Checkout(id, tendered, cashier, shift);
    const previous = previewPayments.find(payment => payment.ticket.id === id);
    if (previous) {
      if (previous.tendered !== tendered) throw new Error('Tiket sudah dibayar dengan nominal berbeda');
      return previous;
    }
    const ticket = previewTickets.find(item => item.id === id && !item.exitedAt);
    if (!ticket) throw new Error('Tiket aktif tidak ditemukan');
    if (!Number.isSafeInteger(tendered) || tendered < ticket.rateAmount || tendered > 1000000000) throw new Error('Nominal uang tidak valid atau kurang dari tarif');
    ticket.exitedAt = new Date().toISOString();
    const payment = { ticket: { ...ticket }, total: ticket.rateAmount, tendered, change: tendered - ticket.rateAmount, paidAt: ticket.exitedAt, cashier, shift, method: 'cash' };
    previewPayments.unshift(payment);
    return payment;
  },
  async listPayments() {
    if (isDesktop) return window.go.main.App.ListPayments();
    return previewPayments.slice(0, 100);
  },
  async payEntry(id, plate, vehicleType, expectedRate, tendered, cashier, shift, method = 'cash', reference = '') {
    if (isDesktop) return window.go.main.App.PayEntryWithMethod(id, plate, vehicleType, expectedRate, tendered, cashier, shift, method, reference);
    reference = String(reference).trim();
    if (!['cash', 'noncash'].includes(method)) throw new Error('INVALID_SALE: metode pembayaran tidak valid');
    if (method === 'cash' && reference) throw new Error('INVALID_SALE: tunai tidak memakai referensi');
    if (method === 'noncash' && (!reference || [...reference].length > 80 || /[\u0000-\u001f\u007f-\u009f]/.test(reference) || tendered !== expectedRate)) throw new Error('INVALID_SALE: nomor referensi wajib diisi dan nilai pembayaran harus sama dengan tarif');
    plate = String(plate).trim().replace(/\s+/g, ' ').toUpperCase();
    const previous = previewPayments.find(payment => payment.ticket.id === id);
    if (previous) {
      if (previous.tendered !== tendered || previous.ticket.vehicleType !== vehicleType || previous.ticket.plate !== plate || previous.total !== expectedRate || previous.cashier !== cashier || previous.shift !== shift || previous.method !== method || (previous.reference || '') !== reference) throw new Error('CONFLICT_SALE: nomor transaksi telah dipakai');
      return previous;
    }
    if (method === 'noncash' && previewPayments.some(payment => payment.method === 'noncash' && payment.reference.toLowerCase() === reference.toLowerCase())) throw new Error('INVALID_SALE: nomor referensi sudah digunakan pada transaksi lain');
    if (plate && (plate.length < 3 || plate.length > 16)) throw new Error('INVALID_SALE: nomor polisi tidak valid');
    if (plate && previewTickets.some(ticket => !ticket.exitedAt && ticket.plate === plate)) throw new Error('INVALID_SALE: kendaraan masih parkir');
    const rate = previewTariffs.find(t => t.vehicleType === vehicleType)?.amount;
    if (rate !== expectedRate) throw new Error('TARIFF_CHANGED: tarif berubah, periksa kembali total');
    if (!Number.isSafeInteger(tendered) || tendered < rate || tendered > 1000000000) throw new Error('INVALID_SALE: uang diterima tidak valid');
    const paidAt = new Date().toISOString();
    const ticket = { id, plate, vehicleType, enteredAt: paidAt, exitedAt: '', rateAmount: rate, entryCashier: cashier, entryShift: shift };
    const payment = { ticket: { ...ticket }, total: rate, tendered, change: tendered - rate, paidAt, cashier, shift, method, reference };
    previewTickets.unshift(ticket);
    previewPayments.unshift(payment);
    return payment;
  },
};

