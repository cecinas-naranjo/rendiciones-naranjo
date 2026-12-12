// ============================================
// CONFIGURACIÓN — Rendiciones Naranjo
// ============================================
// Desde v372 la app usa el servidor propio (PHP + MySQL). El de Google Apps Script queda solo de respaldo:
// se entra con ?servidor=antiguo y se vuelve con ?servidor=nuevo (solo en ese equipo).
const CONFIG = {
  APPS_SCRIPT_URL: 'https://naranjo.lst.cl/api.php',
};
(function () {
  const NUEVO = 'https://naranjo.lst.cl/api.php';
  const ANTIGUO = 'https://script.google.com/macros/s/AKfycbzMeurgsQMz7mAvnsoT0sgWEwAadvf_5zjjVJocIgmIWrDvR8l6fjnMh1ppwM4AfDdZ/exec';
  try {
    const q = new URLSearchParams(location.search).get('servidor'), previo = localStorage.getItem('rn_srv');   // 'php' | 'gas' | (nada = equipo que usaba el antiguo)
    const quiere = q === 'antiguo' ? 'gas' : q === 'nuevo' ? 'php' : (previo || 'php');
    let cola = []; try { cola = JSON.parse(localStorage.getItem('rn_cola') || '[]'); } catch (e) {}
    const hayPend = Array.isArray(cola) ? cola.length > 0 : Object.keys(cola || {}).length > 0;
    localStorage.removeItem('rn_servidor');
    if ((previo || 'gas') !== quiere) {                  // cambio de servidor: las sesiones y las copias guardadas no sirven en el otro
      if (!hayPend) ['rn_sess', 'rn_cache', 'rn_admin', 'rn_fecha'].forEach(k => localStorage.removeItem(k));
      localStorage.setItem('rn_srv', quiere);
    } else if (!previo) localStorage.setItem('rn_srv', quiere);
    if (quiere === 'gas') {
      CONFIG.APPS_SCRIPT_URL = ANTIGUO;
      document.addEventListener('DOMContentLoaded', () => {
        const d = document.createElement('div');
        d.textContent = 'SERVIDOR ANTIGUO (respaldo)';
        d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#6B21A8;color:#fff;font:700 11px sans-serif;text-align:center;padding:2px;pointer-events:none;opacity:.9';
        document.body.appendChild(d);
      });
    }
  } catch (e) {}
})();
