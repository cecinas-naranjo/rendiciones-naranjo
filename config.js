// ============================================
// CONFIGURACIÓN — Rendiciones Naranjo
// ============================================
const CONFIG = {
  // URL de la implementación de Apps Script (Implementar → Administrar implementaciones → copiar "URL de la aplicación web")
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbzMeurgsQMz7mAvnsoT0sgWEwAadvf_5zjjVJocIgmIWrDvR8l6fjnMh1ppwM4AfDdZ/exec',
};

// Servidor nuevo (PHP + MySQL) en prueba. Nadie lo usa salvo quien abra la app con ?servidor=nuevo (solo en ese equipo);
// para volver al servidor de siempre: ?servidor=antiguo. Al cambiar de servidor se cierra la sesión de ese equipo (los tokens no sirven en el otro).
(function () {
  const NUEVO = 'https://naranjo.lst.cl/api.php';
  try {
    const q = new URLSearchParams(location.search).get('servidor'), actual = localStorage.getItem('rn_servidor');
    let cola = []; try { cola = JSON.parse(localStorage.getItem('rn_cola') || '[]'); } catch (e) {}
    const hayPend = Array.isArray(cola) ? cola.length > 0 : Object.keys(cola || {}).length > 0;
    if (!hayPend && ((q === 'nuevo' && actual !== NUEVO) || (q === 'antiguo' && actual))) {
      ['rn_sess', 'rn_cache', 'rn_admin', 'rn_fecha'].forEach(k => localStorage.removeItem(k));
      if (q === 'nuevo') localStorage.setItem('rn_servidor', NUEVO); else localStorage.removeItem('rn_servidor');
    }
    const s = localStorage.getItem('rn_servidor');
    if (s) {
      CONFIG.APPS_SCRIPT_URL = s;
      document.addEventListener('DOMContentLoaded', () => {
        const d = document.createElement('div');
        d.textContent = 'SERVIDOR NUEVO (prueba)';
        d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#6B21A8;color:#fff;font:700 11px sans-serif;text-align:center;padding:2px;pointer-events:none;opacity:.9';
        document.body.appendChild(d);
      });
    }
  } catch (e) {}
})();
