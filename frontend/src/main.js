import './tailwind.css';
import '@fortawesome/fontawesome-free/css/all.min.css';
import Swal from 'sweetalert2';
import { syncPosFullscreen } from './services/window.js';
import { mountTerminal } from './pos/terminal.js';
import { store } from './config/store.js';

const root = document.querySelector('#app');
const state = { screen: 'login', cashier: '', shift: null, shiftStartedAt: null, vehicle: 'motor', tariffs: [], payments: [], busy: false, pendingSale: null, serverConnected: false };
let viewVersion = 0;
let disposePOS = null;
const shifts = {
  pagi: { label: 'Shift Pagi', icon: 'sun', description: 'Mulai hari dengan pelayanan terbaik.', number: '01', color: '#c2410c' },
  siang: { label: 'Shift Siang', icon: 'cloud-sun', description: 'Lanjutkan pelayanan di siang hari.', number: '02', color: '#1d4ed8' },
};
const icon = name => `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const today = () => new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());

function brand(light = false) {
  return `<div class="brand ${light ? 'brand-light' : ''}"><span class="brand-mark">P<span>.</span></span><div>Parking<span class="brand-sub">POS KASIR</span></div></div>`;
}

function header() {
  const name = store.name.trim() || 'Nama toko belum diatur';
  return `<header class="topbar">${brand()}<div class="header-center"><div class="header-store" title="${escape(name)}">${icon('store')}<span class="store-name">${escape(name)}</span></div><span id="server-status" class="connection terminal-status ${state.serverConnected ? 'is-online' : 'is-offline'}" role="status" title="Tampilan status sementara; pemeriksaan koneksi server belum diaktifkan"><span class="status-dot"></span><span>${state.serverConnected ? 'Server terhubung' : 'Lokal'}</span></span></div><div class="topbar-right"><div class="user-profile"><div class="user-avatar">${escape(state.cashier.charAt(0).toUpperCase())}</div><div class="user-info"><strong>${escape(state.cashier)}</strong><span>Petugas kasir</span></div></div><button type="button" class="button danger logout-button" id="logout">${icon('arrow-right-from-bracket')}<span>Keluar akun</span></button></div></header>`;
}

function login() {
  root.innerHTML = `<main class="login-layout">
    <section class="login-story">${brand(true)}<div class="story-content"><span class="eyebrow light">TERMINAL PARKIR</span><h1>Parkir tertata.<br>Kerja lebih<br><span>mudah.</span></h1><p>Satu tempat untuk mengelola kendaraan masuk dan aktivitas parkir harian Anda.</p><div class="parking-illustration" aria-hidden="true"><div class="parking-line"></div><div class="parking-slot">${icon('car-side')}</div><div class="parking-slot">${icon('motorcycle')}</div><span class="illustration-label">SELAMAT DATANG</span></div></div><footer class="story-footer"><span>${icon('desktop')} Aplikasi desktop kasir</span><span>Parking POS / 01</span></footer></section>
    <section class="login-panel"><div class="login-meta"><span class="connection"><span class="status-dot"></span>Siap melayani</span><span>v0.1</span></div><div class="login-form-wrap"><div class="section-symbol">${icon('fingerprint')}</div><span class="eyebrow">SELAMAT DATANG KEMBALI</span><h2>Masuk ke terminal</h2><p class="muted intro">Masuk untuk memulai shift dan melayani kendaraan.</p><form id="login-form" autocomplete="off"><label for="username">Nama pengguna</label><div class="input-icon">${icon('user')}<input id="username" name="username" placeholder="Masukkan nama Anda" required maxlength="40" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" /></div><label for="password">Kata sandi</label><div class="input-icon">${icon('lock')}<input id="password" name="password" type="password" placeholder="Masukkan kata sandi" required autocomplete="off" /><button type="button" class="password-toggle" id="toggle-password" aria-label="Tampilkan kata sandi" aria-pressed="false">${icon('eye')}</button></div><button class="button primary login-submit" type="submit">Masuk ke terminal ${icon('arrow-right')}</button></form><div class="demo-note">${icon('circle-info')}<p><strong>Pratinjau frontend</strong><br>Gunakan nama dan kata sandi apa saja. Login belum terhubung ke autentikasi.</p></div></div><footer class="login-footer">${icon('shield-halved')} Terminal kasir parkir <span>© ${new Date().getFullYear()} Parking POS</span></footer></section>
  </main>`;
  document.querySelector('#toggle-password').addEventListener('click', event => {
    const input = document.querySelector('#password');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    event.currentTarget.innerHTML = icon(show ? 'eye-slash' : 'eye');
    event.currentTarget.setAttribute('aria-label', show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
    event.currentTarget.setAttribute('aria-pressed', String(show));
  });
  document.querySelector('#login-form').addEventListener('submit', event => {
    event.preventDefault();
    const input = document.querySelector('#username');
    if (!input.value.trim()) { input.setCustomValidity('Masukkan nama pengguna.'); input.reportValidity(); return; }
    state.cashier = input.value.trim();
    state.screen = 'shift';
    render();
  });
  document.querySelector('#username').addEventListener('input', event => event.target.setCustomValidity(''));
}

function shiftScreen() {
  root.innerHTML = `${header()}<main class="shift-main"><div class="shift-heading"><div><span class="eyebrow">SIAP UNTUK HARI INI</span><h1>Halo, ${escape(state.cashier)} <span class="wave">✦</span></h1><p class="muted">Pilih shift Anda untuk mulai membuka terminal parkir.</p></div><div class="date-label">${icon('calendar-days')} ${today()}</div></div><section class="shift-cards" aria-label="Pilih shift">${Object.entries(shifts).map(([key, shift]) => `<button class="shift-card ${key}" data-shift="${key}"><div class="shift-card-top"><span class="shift-symbol">${icon(shift.icon)}</span><span class="shift-number">SHIFT ${shift.number}</span></div><h2>${shift.label}</h2><p>${shift.description}</p><div class="shift-card-bottom"><span>Buka terminal</span><span class="round-arrow">${icon('arrow-right')}</span></div></button>`).join('')}</section><div class="shift-hint">${icon('circle-info')} Shift yang dipilih akan ditampilkan selama Anda menggunakan terminal.</div><div class="workflow"><span class="workflow-step complete">${icon('check')} Masuk akun</span><span class="workflow-line"></span><span class="workflow-step current"><b>2</b> Pilih shift</span><span class="workflow-line"></span><span class="workflow-step"><b>3</b> Terminal POS</span></div></main><footer class="page-footer"><span>Parking POS · Terminal kasir</span><span>Selamat bekerja. Utamakan pelayanan.</span></footer>`;
  let confirming = false;
  const version = viewVersion;
  document.querySelectorAll('[data-shift]').forEach(button => button.addEventListener('click', async () => {
    if (confirming) return;
    confirming = true;
    const key = button.dataset.shift;
    const shift = shifts[key];
    try {
      const result = await Swal.fire({
        title: `Mulai ${shift.label}?`,
        text: `Terminal POS akan dibuka menggunakan ${shift.label}.`,
        icon: 'question', iconColor: shift.color,
        showCancelButton: true, confirmButtonText: 'Ya, mulai shift', cancelButtonText: 'Batal',
        confirmButtonColor: shift.color, cancelButtonColor: '#374151', focusCancel: true,
      });
      if (!result.isConfirmed || version !== viewVersion) return;
      state.shift = key;
      state.shiftStartedAt = new Date().toISOString();
      state.screen = 'pos';
      render();
    } finally { confirming = false; }
  }));
  bindLogout();
}

function posScreen() {
  disposePOS = mountTerminal({ root, state, headerHTML: header(), shift: shifts[state.shift], onReturn: returnToShift, bindLogout });
}

function bindLogout() {
  document.querySelector('#logout').addEventListener('click', async () => {
    if (state.busy) return;
    if (state.pendingSale) { await pendingPaymentNotice(); return; }
    const result = await Swal.fire({ title: 'Keluar dari terminal?', text: 'Anda akan kembali ke halaman login.', icon: 'warning', showCancelButton: true, confirmButtonText: 'Ya, keluar', cancelButtonText: 'Batal', confirmButtonColor: '#b91c1c', cancelButtonColor: '#374151' });
    if (result.isConfirmed) { state.cashier = ''; state.shift = null; state.shiftStartedAt = null; state.screen = 'login'; render(); }
  });
}

function returnToShift() {
  if (state.screen !== 'pos' || state.busy || Swal.isVisible()) return;
  if (state.pendingSale) { pendingPaymentNotice(); return; }
  state.shift = null;
  state.shiftStartedAt = null;
  state.screen = 'shift';
  render();
}

function pendingPaymentNotice() {
  return Swal.fire({ icon:'warning', title:'Periksa pembayaran terlebih dahulu', text:'Klik Coba bayar lagi untuk memastikan transaksi sebelumnya tersimpan tanpa pembayaran ganda.', confirmButtonText:'Kembali ke pembayaran', confirmButtonColor:'#c2410c' });
}

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.repeat || state.screen !== 'pos' || Swal.isVisible()) return;
  event.preventDefault();
  returnToShift();
});

function render() {
  disposePOS?.();
  disposePOS = null;
  viewVersion++;
  if (state.screen === 'pos' && !state.shift) state.screen = 'shift';
  if (!state.cashier) state.screen = 'login';
  syncPosFullscreen(state.screen === 'pos');
  document.body.classList.toggle('shift-page', state.screen === 'shift');
  document.body.classList.toggle('pos-page', state.screen === 'pos');
  document.title = `${state.screen === 'login' ? 'Masuk' : state.screen === 'shift' ? 'Pilih shift' : 'Terminal parkir'} · Parking POS`;
  ({ login, shift: shiftScreen, pos: posScreen })[state.screen]();
  const heading = root.querySelector('h1, h2');
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
}

render();

