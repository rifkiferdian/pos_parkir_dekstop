import { isDesktop } from './parking.js';

// A dev reload resets JS state while the native window may still be fullscreen.
// Unknown on first render so login always exits native fullscreen.
let posFullscreen = null;

// Use the native Wails window. Browser preview keeps its normal browser window.
export function syncPosFullscreen(enabled) {
  if (!isDesktop || enabled === posFullscreen) return;
  if (enabled) window.runtime.WindowFullscreen();
  else {
    // Wails restores its saved native placement, including maximized state.
    // Do not force a smaller size or unmaximize after leaving POS.
    window.runtime.WindowUnfullscreen();
  }
  posFullscreen = enabled;
}
