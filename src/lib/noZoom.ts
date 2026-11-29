/**
 * Schakelt in- en uitzoomen uit op mobiele toestellen (knijpen; dubbeltikken via CSS).
 * iOS Safari negeert "user-scalable=no" in de viewport-tag, daarom ook via events.
 */
export function disableZoom() {
  const prevent = (e: Event) => e.preventDefault();
  // iOS Safari: knijpgebaren
  document.addEventListener('gesturestart', prevent, { passive: false });
  document.addEventListener('gesturechange', prevent, { passive: false });
  document.addEventListener('gestureend', prevent, { passive: false });
  // Andere browsers: meer dan één vinger
  document.addEventListener(
    'touchmove',
    (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    },
    { passive: false },
  );
  // Dubbeltikken: uitgeschakeld via CSS (touch-action: manipulation)
  // Ctrl/Cmd + scroll (trackpad-knijpen) op touch-laptops
  window.addEventListener(
    'wheel',
    (e: WheelEvent) => {
      if (e.ctrlKey && window.matchMedia('(pointer: coarse)').matches) e.preventDefault();
    },
    { passive: false },
  );
}
