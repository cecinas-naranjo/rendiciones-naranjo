<?php
/* Papelera: cada vez que alguien borra un adelanto, cobro, gasto, depósito, etc. desde la app queda una copia
   para poder recuperarlo (v476). Tabla `_papelera` (clave, valor JSON); se crea sola. */
const PAPELERA_TABLAS = ['ADELANTOS' => 'Folio anotado', 'COBRANZA' => 'Cobranza', 'GASTOS' => 'Gasto', 'PROVEEDORES' => 'Proveedor', 'CONSUMO' => 'Consumo',
    'DEPOSITOS' => 'Depósito', 'DEVOLUCIONES' => 'Devolución', 'ANULACIONES' => 'Anulación de folio', 'CAJA_CHICA' => 'Caja chica', 'POZO_MONEDAS' => 'Depósito de monedas'];
function papelera_tabla(): void { pdo()->exec('CREATE TABLE IF NOT EXISTS _papelera (clave VARCHAR(60) PRIMARY KEY, valor MEDIUMTEXT)'); }
/** Guarda una copia de la fila (arreglo de leer()) antes de borrarla. Nunca debe impedir el borrado. */
function papelera_guardar(array $u, string $tabla, array $fila): void {
    try {
        papelera_tabla();
        $f = []; foreach ($fila as $k => $v) if ($k !== '' && $k[0] !== '_') $f[$k] = $v;
        $clave = date('Ymd-His') . '-' . substr(md5(uniqid('', true)), 0, 8);
        pdo()->prepare('INSERT INTO _papelera (clave, valor) VALUES (?, ?)')->execute([$clave, json_encode(['cuando' => ahora(), 'quien' => $u['usuario'], 'quienNombre' => $u['nombre'] ?? $u['usuario'], 'tabla' => $tabla, 'fila' => $f], JSON_UNESCAPED_UNICODE)]);
    } catch (Throwable $e) { error_log('papelera: ' . $e->getMessage()); }
}
function papelera_resumen(string $tabla, array $f): string {
    $m = num($f['monto'] ?? 0); $p = [];
    if ($tabla === 'ADELANTOS') $p[] = trim(($f['tipo'] ?? '') . ' ' . ($f['folio'] ?? ''));
    else { foreach (['cliente', 'concepto', 'proveedor', 'producto'] as $c) if (!empty($f[$c])) { $p[] = $f[$c]; break; } if (!empty($f['folio'])) $p[] = 'folio ' . $f['folio']; }
    if ($m) $p[] = '$' . number_format($m, 0, ',', '.');
    return implode(' · ', array_filter($p));
}
function listarBorrados($token, $dias = 30) {
    auth($token, ['RENDICION', 'SUPERVISOR', 'ADMIN']);
    papelera_tabla(); $dias = max(1, min(120, (int)$dias)); $desde = date('Ymd', strtotime("-$dias days"));
    $st = pdo()->prepare('SELECT clave, valor FROM _papelera WHERE clave >= ? ORDER BY clave DESC'); $st->execute([$desde]);
    $out = []; $nombres = []; foreach (leer('USUARIOS') as $x) $nombres[$x['usuario']] = $x['nombre'];
    foreach ($st->fetchAll() as $r) {
        $d = json_decode($r['valor'], true); if (!$d) continue; $f = $d['fila'];
        $v = (string)($f['vendedor'] ?? $f['responsable'] ?? '');
        $out[] = ['clave' => $r['clave'], 'cuando' => $d['cuando'], 'quien' => $d['quienNombre'] ?? $d['quien'], 'tipo' => PAPELERA_TABLAS[$d['tabla']] ?? $d['tabla'],
            'fecha' => $f['fecha'] ?? '', 'vendedor' => $nombres[$v] ?? $v, 'detalle' => papelera_resumen($d['tabla'], $f)];
    }
    return $out;
}
function recuperarBorrado($token, $clave = '') {
    $u = auth($token, ['RENDICION', 'SUPERVISOR', 'ADMIN']);
    papelera_tabla();
    return con_candado(function () use ($u, $clave) {
        $st = pdo()->prepare('SELECT valor FROM _papelera WHERE clave = ?'); $st->execute([(string)$clave]); $v = $st->fetchColumn();
        if ($v === false) falla('Ese registro ya fue recuperado o no existe.');
        $d = json_decode($v, true); $t = $d['tabla']; $f = $d['fila'];
        if (!isset(PAPELERA_TABLAS[$t])) falla('No se puede recuperar este tipo de registro.');
        if (!empty($f['id'])) foreach (leer($t) as $x) if ((string)$x['id'] === (string)$f['id']) falla('Ese registro ya está de vuelta.');
        if (!empty($f['fecha'])) asegurar_abierta($f['fecha'], (string)($f['vendedor'] ?? $f['responsable'] ?? ''));
        if ($t === 'ADELANTOS') {
            foreach (consultar('ADELANTOS', ['folio_key' => $f['folio_key']]) as $x) falla('Ese folio ya está anotado de nuevo.');
            $f['estado'] = 'ESPERANDO'; $f['nota'] = ''; $f['resuelto'] = '';
        }
        agregar($t, [$f]);
        if ($t === 'ADELANTOS') cruzar_adelantos_real();
        pdo()->prepare('DELETE FROM _papelera WHERE clave = ?')->execute([(string)$clave]);
        error_log('RECUPERADO ' . $t . ' ' . ($f['id'] ?? '') . ' por ' . $u['usuario']);
        return ['ok' => true, 'tipo' => PAPELERA_TABLAS[$t]];
    });
}
