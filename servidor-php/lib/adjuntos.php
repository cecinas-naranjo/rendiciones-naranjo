<?php
// Bloque 9d: fotos y comprobantes de respaldo, guardados en el hosting (Respaldos/<persona>/<AAAA-MM>/<nombre>).
// El id de cada adjunto es «L:» + la ruta relativa en base64 (sin comas). Los ids antiguos de Drive se siguen mostrando como enlaces a Drive.
const ADJ_TABLAS = ['GASTOS' => 'Gasto', 'COBRANZA' => 'Cobranza', 'PROVEEDORES' => 'Proveedor', 'DEPOSITOS' => 'Depósito', 'DEVOLUCIONES' => 'Devolución'];
const ADJ_ROLES = ['VENDEDOR', 'BODEGA', 'RENDICION', 'SUPERVISOR'];
const MAX_ADJ_MB = 15;

function ruta_adjunto(string $id): ?string {
    if (strpos($id, 'L:') !== 0) return null;
    $rel = base64_decode(strtr(substr($id, 2), '-_', '+/'), true); if ($rel === false || $rel === '' || strpos($rel, '..') !== false || $rel[0] === '/') return null;
    return archivos_base() . '/Respaldos/' . $rel;
}
function url_adjunto(string $id): string {
    if (strpos($id, 'L:') !== 0) return 'https://drive.google.com/file/d/' . $id . '/view';
    $exp = time() + 86400; $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    $base = cfg('url_publica') ?: (($https ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost') . rtrim(dirname($_SERVER['SCRIPT_NAME'] ?? '/'), '/\\'));
    return rtrim($base, '/') . '/descargar.php?a=' . rawurlencode($id) . '&e=' . $exp . '&s=' . firma_archivo($id, 'A', $exp);
}
function limpiar_nombre($t): string { return mb_substr(trim(preg_replace('/\s+/u', ' ', preg_replace('/[\\\\\/:*?"<>|#,\n\r]+/u', ' ', (string)$t))), 0, 80); }
function pesos_txt($n): string { return '$' . number_format(r0(num($n)), 0, ',', '.'); }
function dueno_adj(string $tabla, array $r): array {
    $nom = []; foreach (leer('USUARIOS') as $u) $nom[$u['usuario']] = $u['nombre'];
    if ($tabla === 'PROVEEDORES') return ['usuario' => '', 'carpeta' => 'Proveedores']; if ($tabla === 'DEVOLUCIONES') return ['usuario' => '', 'carpeta' => 'Devoluciones'];
    $us = $tabla === 'GASTOS' ? $r['responsable'] : $r['vendedor']; if (!$us || $us === 'GENERAL') return ['usuario' => '', 'carpeta' => 'General planta'];
    return ['usuario' => $us, 'carpeta' => $nom[$us] ?? $us];
}
function nombre_adj(string $tabla, array $r, array $dueno, int $n, string $ext): string {
    $det = ['GASTOS' => fn() => $r['concepto'], 'COBRANZA' => fn() => $r['cliente'] . ($r['folio'] ? ' folio ' . $r['folio'] : ''),
        'PROVEEDORES' => fn() => $r['proveedor'] . ($r['folio'] ? ' ' . ($r['documento'] ?: 'doc') . ' ' . $r['folio'] : ''), 'DEPOSITOS' => fn() => $r['banco'] . ($r['referencia'] ? ' N°' . $r['referencia'] : ''),
        'DEVOLUCIONES' => fn() => strtolower($r['tipo']) . ' NC ' . $r['nota_credito'] . ' ' . $r['producto']][$tabla]();
    $valor = $tabla === 'DEVOLUCIONES' ? num($r['cantidad']) . ' ' . strtolower($r['unidad']) : pesos_txt($r['monto']);
    return limpiar_nombre(implode(' ', array_filter([$r['fecha'], ADJ_TABLAS[$tabla], $det, $valor], fn($x) => (string)$x !== '')) . ($dueno['usuario'] ? ' - ' . $dueno['carpeta'] : '') . ($n > 1 ? ' (' . $n . ')' : '')) . $ext;
}
function registro_adj(string $tabla, $id): ?array { foreach (leer($tabla) as $x) if ((string)$x['id'] === (string)$id) return $x; return null; }
function subirAdjunto($token, $a = []) {
    $u = auth($token, ADJ_ROLES); $a = (array)$a; $tabla = (string)($a['tabla'] ?? '');
    if (!isset(ADJ_TABLAS[$tabla])) falla('No se pueden adjuntar archivos aquí.'); if (empty($a['data'])) falla('El archivo llegó vacío.');
    $bytes = base64_decode((string)$a['data'], true); if ($bytes === false || $bytes === '') falla('El archivo llegó vacío.'); if (strlen($bytes) > MAX_ADJ_MB * 1048576) falla('El archivo pesa más de ' . MAX_ADJ_MB . ' MB.');
    return con_candado(function () use ($u, $a, $tabla, $bytes) {
        $r = registro_adj($tabla, $a['id'] ?? ''); if (!$r) falla('No encontré el registro al que corresponde el archivo.');
        if ($u['rol'] === 'VENDEDOR') { if (!($r['registrado_por'] === $u['usuario'] || ($r['vendedor'] ?? '') === $u['usuario'] || ($r['responsable'] ?? '') === $u['usuario'])) falla('Solo puedes adjuntar a tus registros.'); asegurar_abierta($r['fecha']); }
        $dueno = dueno_adj($tabla, $r); $mes = substr((string)$r['fecha'], 0, 7);
        $ext = preg_match('/\.[A-Za-z0-9]{2,5}$/', (string)($a['nombre'] ?? ''), $m) ? strtolower($m[0]) : (preg_match('/pdf/', (string)($a['mimeType'] ?? '')) ? '.pdf' : '.jpg');
        $previos = lista_ids($r['adjuntos']); $nombre = nombre_adj($tabla, $r, $dueno, count($previos) + 1, $ext);
        $rel = limpiar_nombre($dueno['carpeta']) . '/' . $mes . '/' . $nombre; $dir = archivos_base() . '/Respaldos/' . dirname($rel);
        if (!is_dir($dir) && !@mkdir($dir, 0775, true)) falla('No se pudo crear la carpeta de respaldos en el servidor.');
        if (is_file($dir . '/' . $nombre)) { $nombre = preg_replace('/(\.[a-z0-9]+)$/', ' ' . substr(uid(), 0, 4) . '$1', $nombre); $rel = dirname($rel) . '/' . $nombre; }
        if (file_put_contents(archivos_base() . '/Respaldos/' . $rel, $bytes) === false) falla('No se pudo guardar el archivo en el servidor.');
        $id = 'L:' . rtrim(strtr(base64_encode($rel), '+/', '-_'), '='); $previos[] = $id;
        cambiar($tabla, $r['_row'], ['adjuntos' => implode(',', $previos)]);
        return ['id' => $id, 'url' => url_adjunto($id), 'nombre' => $nombre];
    });
}
function borrarAdjunto($token, $tabla = '', $id = '', $fileId = '') {
    $u = auth($token, ADJ_ROLES);
    return con_candado(function () use ($u, $tabla, $id, $fileId) {
        if (!isset(ADJ_TABLAS[$tabla])) falla('No se pueden adjuntar archivos aquí.');
        $r = registro_adj($tabla, $id); if (!$r) return true; asegurar_abierta($r['fecha']);
        if ($u['rol'] === 'VENDEDOR' && $r['registrado_por'] !== $u['usuario'] && ($r['vendedor'] ?? '') !== $u['usuario'] && ($r['responsable'] ?? '') !== $u['usuario']) falla('Solo puedes quitar archivos de tus registros.');
        cambiar($tabla, $r['_row'], ['adjuntos' => implode(',', array_values(array_filter(lista_ids($r['adjuntos']), fn($x) => $x !== $fileId)))]);
        $ruta = ruta_adjunto((string)$fileId); if ($ruta && is_file($ruta)) @unlink($ruta);
        return true;
    });
}
