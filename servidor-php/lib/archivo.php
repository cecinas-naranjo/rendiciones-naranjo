<?php
// Archivo Excel de la rendición (reemplaza la Google Sheet de Drive). Port de Hoja_/hojaVendedor_/generarArchivo_ de APPS_SCRIPT.js.
// Se guarda en el hosting (carpeta fuera de public_html) y se descarga con un enlace firmado (descargar.php).

const EST_DINERO = '$ #,##0;-$ #,##0;"-"', EST_KILOS = '#,##0.00;-#,##0.00;"-"';
const EST_COBRE = 'C2571A', EST_COBRE_CLARO = 'FBE9DD', EST_GRIS = 'D9D9D9', EST_GRIS_CLARO = 'F2F2F2', EST_AMARILLO = 'FFF2CC';
const MESES_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/* ---------- dónde se guardan y cómo se descargan ---------- */
function archivos_base(): string { $d = cfg('archivos_dir'); return $d ? rtrim($d, '/\\') : dirname(__DIR__, 3) . '/naranjo_archivos'; }
function ruta_rendicion(string $fecha, bool $borrador): string {
    [$a, $m, $d] = explode('-', $fecha);
    $nombre = 'Rendición ' . $d . '-' . $m . '-' . $a . '.xlsx';
    return $borrador ? archivos_base() . '/Rendiciones/Borradores/BORRADOR ' . $nombre : archivos_base() . '/Rendiciones/' . $a . '/' . $m . ' ' . MESES_ES[(int)$m - 1] . '/' . $nombre;
}
/** Excel de UN vendedor (borrador): Rendiciones/Borradores/<vendedor> dd-mm-aaaa.xlsx */
function ruta_vendedor(string $fecha, string $vendedor): string {
    [$a, $m, $d] = explode('-', $fecha); $v = trim(preg_replace('/[^\p{L}\p{N} .-]+/u', '_', $vendedor));
    return archivos_base() . '/Rendiciones/Borradores/' . ($v ?: 'vendedor') . ' ' . $d . '-' . $m . '-' . $a . '.xlsx';
}
function clave_firma(): string { global $CONFIG; return (string)(cfg('clave_firma') ?: hash('sha256', 'naranjo|' . json_encode($CONFIG))); }
function firma_archivo(string $fecha, string $tipo, int $exp): string { return hash_hmac('sha256', $fecha . '|' . $tipo . '|' . $exp, clave_firma()); }
/** Enlace de descarga válido 24 horas. $tipo: 'D' definitivo, 'B' borrador. */
function url_archivo(string $fecha, string $tipo, string $vend = ''): string {
    $exp = time() + 86400; $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    $base = cfg('url_publica') ?: (($https ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost') . rtrim(dirname($_SERVER['SCRIPT_NAME'] ?? '/'), '/\\'));
    return rtrim($base, '/') . '/descargar.php?f=' . $fecha . '&t=' . $tipo . ($vend !== '' ? '&v=' . rawurlencode($vend) : '') . '&e=' . $exp . '&s=' . firma_archivo($fecha, $tipo . $vend, $exp);
}

/* ---------- hoja en memoria (como Hoja_) ---------- */
class HojaX {
    public array $g = [], $est = [], $merges = [];
    public function __construct(public string $nombre, public int $W) {}
    public function fila(array $vals = []): int { $r = array_slice($vals, 0, $this->W); while (count($r) < $this->W) $r[] = ''; $this->g[] = $r; return count($this->g); }
    public function op(int $r, int $c, int $nr, int $nc, array $spec): void {
        $merge = !empty($spec['merge']); unset($spec['merge']);
        for ($i = $r; $i < $r + $nr; $i++) for ($j = $c; $j < $c + $nc; $j++) $this->est[$i][$j] = array_merge($this->est[$i][$j] ?? [], $spec);
        if ($merge && ($nr > 1 || $nc > 1)) $this->merges[] = xl_col($c) . $r . ':' . xl_col($c + $nc - 1) . ($r + $nr - 1);
    }
    public function titulo(string $txt, string $sub = ''): void {
        $r = $this->fila([$txt]); $this->op($r, 1, 1, $this->W, ['merge' => 1, 'size' => 14, 'bold' => 1, 'color' => 'FFFFFF', 'bg' => EST_COBRE]);
        if ($sub !== '') { $r2 = $this->fila([$sub]); $this->op($r2, 1, 1, $this->W, ['merge' => 1, 'color' => '595959']); }
        $this->fila();
    }
    public function seccion(string $txt, int $ancho = 0): void { $r = $this->fila([$txt]); $this->op($r, 1, 1, $ancho ?: $this->W, ['merge' => 1, 'bold' => 1, 'bg' => EST_COBRE_CLARO, 'color' => '7A3A12']); }
    /** cols: [['h'=>,'t'=>'$'|'kg'|'' ,'sum'=>1]] ; filas: valores (texto con {r} = fila actual) */
    public function tabla(string $titulo, array $cols, array $filas, string $vacio = ''): array {
        $n = count($cols);
        if ($titulo !== '') $this->seccion($titulo, $n);
        $h = $this->fila(array_map(fn($c) => $c['h'], $cols));
        $this->op($h, 1, 1, $n, ['bold' => 1, 'bg' => EST_GRIS, 'wrap' => 1, 'valign' => 'middle']);
        $ini = count($this->g) + 1;
        if (!$filas) { $r = $this->fila([$vacio ?: 'Sin registros']); $this->op($r, 1, 1, $n, ['merge' => 1, 'italic' => 1, 'color' => '7F7F7F']); }
        foreach ($filas as $v) { $r = count($this->g) + 1; $this->fila(array_map(fn($x) => is_string($x) ? str_replace('{r}', (string)$r, $x) : $x, $v)); }
        $fin = count($this->g); $tot = null;
        if (array_filter($cols, fn($c) => !empty($c['sum']))) {
            $vals = []; foreach ($cols as $i => $c) $vals[] = $i === 0 ? 'TOTAL' : (!empty($c['sum']) ? ($filas ? '=SUM(' . xl_col($i + 1) . $ini . ':' . xl_col($i + 1) . $fin . ')' : 0) : '');
            $tot = $this->fila($vals); $this->op($tot, 1, 1, $n, ['bold' => 1, 'bg' => EST_GRIS_CLARO, 'border' => 'top']);
        }
        $last = $tot ?: $fin;
        $this->op($h, 1, $last - $h + 1, $n, ['border' => 'all']);
        foreach ($cols as $i => $c) if (($c['t'] ?? '') === '$' || ($c['t'] ?? '') === 'kg') $this->op($ini, $i + 1, $last - $ini + 1, 1, ['fmt' => $c['t'] === '$' ? EST_DINERO : EST_KILOS]);
        $this->fila();
        return ['ini' => $ini, 'fin' => $fin, 'tot' => $tot];
    }
    public function aLibro(XlsxLibro $L, array $anchos): void {
        $celdas = [];
        foreach ($this->g as $i => $fila) foreach ($fila as $j => $v) {
            $r = $i + 1; $c = $j + 1; $s = $this->est[$r][$c] ?? [];
            if (($v === '' || $v === null) && !$s) continue;
            if (is_string($v) && $v !== '' && $v[0] !== '=' && is_numeric($v) === false) { /* texto */ }
            $celdas[$r][$c] = [$v, $L->estilo($s)];
        }
        // estilos que caen en filas sin valores también deben existir
        foreach ($this->est as $r => $cs) foreach ($cs as $c => $s) if (!isset($celdas[$r][$c])) $celdas[$r][$c] = ['', $L->estilo($s)];
        $L->hoja($this->nombre, $celdas, $this->merges, $anchos);
    }
}
function col_ref(array $T, int $i): string { return !empty($T['tot']) ? xl_col($i + 1) . $T['tot'] : '0'; }
function link_adj(array $r): string {
    $a = lista_ids($r['adjuntos'] ?? ''); if (!$a) return '';
    return '=HYPERLINK("https://drive.google.com/file/d/' . $a[0] . '/view","Ver' . (count($a) > 1 ? ' (' . count($a) . ')' : '') . '")';
}
function fecha_larga_txt(string $f): string { $d = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][dia_sem($f)]; return $d . ' ' . implode('-', array_reverse(explode('-', $f))); }
function etiqueta_forma(string $f): string { return ['EFECTIVO' => 'Efectivo', 'TRANSFERENCIA' => 'Transferencia', 'DEP_EFECTIVO' => 'Depósito en efectivo', 'CHEQUE' => 'Cheque', 'CREDITO' => 'Crédito', 'NOTA_CREDITO' => 'Nota de crédito'][$f] ?? $f; }
function folio_val($f) { return ctype_digit((string)$f) && (string)$f !== '' ? (int)$f : $f; }
function suma_pagos(array $d, string $forma, string $banco = ''): float { $t = 0; foreach ($d['pagos'] as $p) if ($p['forma'] === $forma && ($banco === '' || $p['banco'] === $banco)) $t += $p['monto']; return $t; }

/* ---------- hoja de un vendedor ---------- */
function hoja_vendedor(XlsxLibro $L, string $fecha, array $t, ?array $u, array $datos): void {
    $v = $t['vendedor'];
    $H = new HojaX(strpos($v, 'DIST:') === 0 ? ($t['nombre'] ?: $v) : $v, 16);
    $fechaTxt = implode('-', array_reverse(explode('-', $fecha)));
    $H->titulo('RENDICIÓN ' . mb_strtoupper($u ? $u['nombre'] : ($t['nombre'] ?: $v)), 'Fecha: ' . $fechaTxt . ($u && $u['terminales'] ? '    Terminal Mi DTE: ' . $u['terminales'] : '') . '    Cecinas Naranjo');
    $H->seccion('CUADRATURA', 5);
    $cuadIni = count($H->g) + 1; $CUAD = 20;
    for ($i = 0; $i < $CUAD; $i++) $H->fila();
    $H->fila();

    $docs = array_values(array_filter($datos['docs'], fn($d) => $d['vendedor'] === $v));
    $cob = array_values(array_filter($datos['cob'], fn($c) => $c['vendedor'] === $v));
    $gas = array_values(array_filter($datos['gas'], fn($x) => $x['responsable'] === $v));
    $dep = array_values(array_filter($datos['deps'], fn($x) => $x['vendedor'] === $v));

    $pd = por_dia($docs, $cob, $gas);
    if ($pd) { $H->tabla('DESGLOSE POR DÍA (todo se rinde hoy)', [['h' => 'DÍA'], ['h' => 'DOCUMENTOS', 'sum' => 1], ['h' => 'VENTA', 't' => '$', 'sum' => 1], ['h' => 'EFECTIVO VENTAS', 't' => '$', 'sum' => 1], ['h' => 'CRÉDITO + CHEQUES', 't' => '$', 'sum' => 1], ['h' => 'COBRANZA EFECTIVO', 't' => '$', 'sum' => 1], ['h' => 'GASTOS', 't' => '$', 'sum' => 1]],
        array_map(fn($x) => [fecha_larga_txt($x['fecha']), $x['documentos'], $x['venta'], $x['efVentas'], $x['credito'], $x['efCob'], $x['gastos']], $pd)); $H->fila(); }
    $dsc = descuentos_dte($docs, array_values(array_filter($datos['detV'] ?? [], fn($x) => $x['vendedor'] === $v)), precios_kg($datos['detV'] ?? []))['lista'];
    if ($dsc) {   /* v420: descuentos hechos en Mi DTE, por folio y producto (repartidos en proporción al valor de cada línea) */
        $fl = []; foreach ($dsc as $x) foreach ($x['productos'] as $p) $fl[] = [$x['folio'], $x['cliente'], $p['producto'], $p['cantidad'], $p['valor'], $p['descuento'], $p['final']];
        $H->tabla('DESCUENTOS HECHOS EN MI DTE (por producto, repartido en proporción al valor)', [['h' => 'FOLIO'], ['h' => 'CLIENTE'], ['h' => 'PRODUCTO'], ['h' => 'CANTIDAD', 't' => 'kg'], ['h' => 'VALOR LÍNEA', 't' => '$', 'sum' => 1], ['h' => 'DESCUENTO', 't' => '$', 'sum' => 1], ['h' => 'QUEDÓ EN', 't' => '$', 'sum' => 1]], $fl); $H->fila();
    }
    $kil = array_values(array_filter($datos['kilos'], fn($k) => $k['vendedor'] === $v));
    if ($kil) {
        $H->tabla('KILOS', [['h' => 'PRODUCTO'], ['h' => 'SALIDA', 't' => 'kg', 'sum' => 1], ['h' => 'RETORNO', 't' => 'kg', 'sum' => 1], ['h' => 'VENDIDO', 't' => 'kg', 'sum' => 1], ['h' => 'FACTURADO', 't' => 'kg', 'sum' => 1], ['h' => 'DIFERENCIA', 't' => 'kg', 'sum' => 1], ['h' => 'PRECIO KG', 't' => '$'], ['h' => 'DIFERENCIA $', 't' => '$', 'sum' => 1]],
            array_map(fn($k) => [$k['producto'], $k['salida'], $k['retorno'], '=ROUND(B{r}-C{r},2)', $k['facturado'], '=ROUND(D{r}-E{r},2)', $k['precio'], '=ROUND(F{r}*G{r},0)'], $kil));
        $ventaKilos = r0(array_sum(array_map(fn($k) => ($k['salida'] - $k['retorno']) * $k['precio'], $kil)));
        $cobT = array_sum(array_map(fn($c) => num($c['monto']), $cob));
        $cobTr = array_sum(array_map(fn($c) => num($c['monto']), array_filter($cob, fn($c) => $c['forma'] === 'TRANSFERENCIA')));
        $cobCh = array_sum(array_map(fn($c) => num($c['monto']), array_filter($cob, fn($c) => $c['forma'] === 'CHEQUE')));
        $trV = array_sum($t['bancos']); $esperado = $ventaKilos + $cobT; $cx = $datos['conteo'][$v] ?? null;
        $cont = null; if ($cx) { $cont = num($cx['monedas']); foreach (BILLETES as $b) $cont += $b * num($cx['b' . $b]); }
        $recibido = $cont === null ? null : $cont + $trV + $cobTr + $cobCh + $t['credito'];
        $H->tabla('LIQUIDACIÓN (como la planilla manual)', [['h' => 'CONCEPTO'], ['h' => 'MONTO', 't' => '$']], [
            ['Venta por kilos (salida − retorno, al precio de Mi DTE)', $ventaKilos], ['(+) Cobranza', $cobT], ['TOTAL ESPERADO', $esperado],
            ['Efectivo contado (billetes + monedas)', $cont === null ? 'sin contar' : $cont], ['(+) Transferencias (ventas + cobranza)', $trV + $cobTr], ['(+) Cheques de cobranza', $cobCh], ['(+) Crédito total del día', $t['credito']],
            ['TOTAL RECIBIDO + CRÉDITO', $recibido === null ? 'sin contar' : $recibido], ['DIFERENCIA (recibido − esperado; negativo = falta)', $recibido === null ? 'sin contar' : $recibido - $esperado]]);
        $H->fila();
    }
    $tr = function ($d, $b) { $s = 0; foreach ($d['pagos'] as $p) if (($p['forma'] === 'TRANSFERENCIA' || $p['forma'] === 'DEP_EFECTIVO') && ($p['banco'] === $b || ($b === 'BICE' && !in_array($p['banco'], BANCOS_RES, true)))) $s += $p['monto']; return $s; };
    $V = $H->tabla('VENTAS DEL DÍA', [['h' => 'CLIENTE'], ['h' => 'RUT'], ['h' => 'DOCUMENTO'], ['h' => 'FOLIO'], ['h' => 'MONTO', 't' => '$', 'sum' => 1], ['h' => 'CONDICIÓN'],
        ['h' => 'EFECTIVO', 't' => '$', 'sum' => 1], ['h' => 'TRANSF. BICE', 't' => '$', 'sum' => 1], ['h' => 'TRANSF. ESTADO', 't' => '$', 'sum' => 1], ['h' => 'TRANSF. SANTANDER', 't' => '$', 'sum' => 1], ['h' => 'TRANSF. ITAU', 't' => '$', 'sum' => 1],
        ['h' => 'CHEQUE', 't' => '$', 'sum' => 1], ['h' => 'CRÉDITO', 't' => '$', 'sum' => 1], ['h' => 'NOTA CRÉDITO', 't' => '$', 'sum' => 1], ['h' => 'DESCUENTO', 't' => '$', 'sum' => 1], ['h' => 'DEPOSITADO EN']],
        array_map(function ($d) use ($tr, $datos) { $cr = suma_pagos($d, 'CREDITO');
            return [$d['cliente'], $d['rut'] ?: '', str_replace(' Electrónica', '', $d['tipo']), folio_val($d['folio']), $d['total'], $cr >= $d['total'] ? 'Crédito' : ($cr ? 'Mixto' : 'Contado'),
                suma_pagos($d, 'EFECTIVO'), $tr($d, 'BICE'), $tr($d, 'ESTADO'), $tr($d, 'SANTANDER'), $tr($d, 'ITAU'), suma_pagos($d, 'CHEQUE'), $cr, suma_pagos($d, 'NOTA_CREDITO'), $d['descAprob'], $datos['depDe'][$d['folio_key']] ?? '']; }, $docs), 'Sin documentos');
    $cm = fn($c, $f, $b = '') => $c['forma'] === $f && ($b === '' || $c['banco'] === $b) ? num($c['monto']) : 0;
    $C = $H->tabla('COBRANZA (pagos de créditos anteriores)', [['h' => 'CLIENTE'], ['h' => 'RUT'], ['h' => 'FOLIO'], ['h' => 'EFECTIVO', 't' => '$', 'sum' => 1], ['h' => 'TRANSF. BICE', 't' => '$', 'sum' => 1],
        ['h' => 'TRANSF. ESTADO', 't' => '$', 'sum' => 1], ['h' => 'TRANSF. SANTANDER', 't' => '$', 'sum' => 1], ['h' => 'TRANSF. ITAU', 't' => '$', 'sum' => 1], ['h' => 'CHEQUE', 't' => '$', 'sum' => 1], ['h' => 'DEPOSITADO EN'], ['h' => 'COMPROBANTE']],
        array_map(fn($c) => [$c['cliente'], $c['rut'], $c['folio'], $cm($c, 'EFECTIVO'), $cm($c, 'TRANSFERENCIA', 'BICE') + $cm($c, 'DEP_EFECTIVO', 'BICE'), $cm($c, 'TRANSFERENCIA', 'ESTADO') + $cm($c, 'DEP_EFECTIVO', 'ESTADO'),
            $cm($c, 'TRANSFERENCIA', 'SANTANDER') + $cm($c, 'DEP_EFECTIVO', 'SANTANDER'), $cm($c, 'TRANSFERENCIA', 'ITAU') + $cm($c, 'DEP_EFECTIVO', 'ITAU'), $cm($c, 'CHEQUE'), $datos['depDe']['C:' . $c['id']] ?? '', link_adj($c)], $cob));
    $G = $H->tabla('GASTOS', [['h' => 'CONCEPTO'], ['h' => 'N° BOLETA'], ['h' => 'MONTO', 't' => '$', 'sum' => 1], ['h' => 'OBSERVACIÓN'], ['h' => 'FOTO / ARCHIVO']],
        array_map(fn($x) => [$x['concepto'], $x['respaldo'], num($x['monto']), $x['obs'], link_adj($x)], $gas));
    $D = $H->tabla('DEPÓSITOS DE EFECTIVO A LA EMPRESA', [['h' => 'BANCO'], ['h' => 'N° OPERACIÓN'], ['h' => 'MONTO DEPOSITADO', 't' => '$', 'sum' => 1], ['h' => 'EFECTIVO QUE INCLUYE', 't' => '$', 'sum' => 1], ['h' => 'DIFERENCIA', 't' => '$', 'sum' => 1], ['h' => 'FOLIOS INCLUIDOS'], ['h' => 'COMPROBANTE']],
        array_map(fn($x) => $x['tieneFolios'] ? [$x['banco'], $x['referencia'], $x['monto'], $x['incluido'], '=C{r}-D{r}', $x['foliosTxt'], $x['link']] : [$x['banco'], $x['referencia'], $x['monto'], '', '', 'Depósito general (no se asocia a folios)', $x['link']], $dep));
    $fch = fn($f) => $f ? implode('-', array_reverse(explode('-', (string)$f))) : '';
    $cheques = [];
    foreach ($docs as $d) foreach ($d['pagos'] as $p) if ($p['forma'] === 'CHEQUE') $cheques[] = [$d['cliente'], $d['rut'] ?: '', 'Folio ' . $d['folio'], $p['cheque_numero'], $p['banco'], $fch($p['cheque_fecha']), ($p['cheque_fecha'] && $p['cheque_fecha'] > $fecha) ? 'A fecha' : 'Al día', $p['cheque_titular'], $p['monto']];
    foreach ($cob as $c) if ($c['forma'] === 'CHEQUE') $cheques[] = [$c['cliente'], $c['rut'], 'Cobranza' . ($c['folio'] ? ' folio ' . $c['folio'] : ''), $c['cheque_numero'], $c['banco'], $fch($c['cheque_fecha']), ($c['cheque_fecha'] && $c['cheque_fecha'] > $fecha) ? 'A fecha' : 'Al día', $c['cheque_titular'], num($c['monto'])];
    if ($cheques) $H->tabla('CHEQUES RECIBIDOS', [['h' => 'CLIENTE'], ['h' => 'RUT'], ['h' => 'ORIGEN'], ['h' => 'N° CHEQUE'], ['h' => 'BANCO'], ['h' => 'FECHA DEL CHEQUE'], ['h' => 'TIPO'], ['h' => 'TITULAR / RUT'], ['h' => 'MONTO', 't' => '$', 'sum' => 1]], $cheques);

    // CUADRATURA con fórmulas hacia los totales de cada tabla
    $cx = $datos['conteo'][$v] ?? null; $contEf = null; if ($cx) { $contEf = num($cx['monedas']); foreach (BILLETES as $b) $contEf += $b * num($cx['b' . $b]); }
    $lineas = [
        ['Venta documentada', '=' . col_ref($V, 4)], ['(−) Notas de crédito', '=' . col_ref($V, 13)], ['(−) Crédito y cheques de ventas', '=' . col_ref($V, 12) . '+' . col_ref($V, 11)],
        ['(−) Descuentos autorizados', '=' . col_ref($V, 14)], ['Venta contado', '=D{0}-D{1}-D{2}-D{3}-D{12}'],
        ['Transferencias BICE', '=' . col_ref($V, 7) . '+' . col_ref($C, 4)], ['Transferencias Estado', '=' . col_ref($V, 8) . '+' . col_ref($C, 5)], ['Transferencias Santander', '=' . col_ref($V, 9) . '+' . col_ref($C, 6)], ['Transferencias Itaú', '=' . col_ref($V, 10) . '+' . col_ref($C, 7)],
        ['Cheques', '=' . col_ref($V, 11) . '+' . col_ref($C, 8)], ['Efectivo de ventas', '=' . col_ref($V, 6)], ['(+) Efectivo de cobranza', '=' . col_ref($C, 3)],
        ['(−) Devoluciones (merma / reproceso)', num($t['devoluciones'])], ['(−) Gastos del día (cubiertos con la plata de la ruta)', '=' . col_ref($G, 2)], ['(−) Depositado a la empresa', '=' . col_ref($D, 2)],
        ['EFECTIVO A ENTREGAR (en mano, después de gastos)', '=D{10}+D{11}-D{12}-D{13}-D{14}'], ['Efectivo recibido', $contEf !== null ? $contEf : ''], ['DIFERENCIA', '=IF(D{16}="","",D{16}-D{15})'],
        ['Falta reponer gastos desde caja chica (repuesto: $' . plata($t['reposicion']) . ')', max(0, num($t['gastos']) - num($t['reposicion']))],
        ['Firma vendedor: ____________________        Firma recibe: ____________________', ''],
    ];
    foreach ($lineas as $i => $l) {
        $f = is_numeric($l[1]) && !is_string($l[1]) ? $l[1] : preg_replace_callback('/\{(\d+)\}/', fn($m) => (string)($cuadIni + (int)$m[1]), (string)$l[1]);
        $H->g[$cuadIni - 1 + $i] = array_pad([$l[0], '', '', $f], $H->W, '');
        $r = $cuadIni + $i;
        if ($i === 19) { $H->op($r, 1, 1, 8, ['merge' => 1, 'color' => '595959', 'valign' => 'bottom']); continue; }
        $H->op($r, 1, 1, 3, ['merge' => 1]); $H->op($r, 4, 1, 1, ['fmt' => EST_DINERO]);
        if (in_array($i, [4, 15, 17], true)) $H->op($r, 1, 1, 4, ['bold' => 1, 'bg' => $i === 15 ? EST_GRIS : EST_GRIS_CLARO]);
        if ($i === 15) $H->op($r, 4, 1, 1, ['bg' => EST_AMARILLO]);
        if ($i === 16) $H->op($r, 4, 1, 1, ['bg' => EST_AMARILLO]);
    }
    $H->op($cuadIni, 1, 19, 4, ['border' => 'all']);
    $H->aLibro($L, [260, 95, 95, 70, 95, 80, 90, 95, 105, 120, 95, 85, 90, 95, 85, 110]);
}

/* ---------- el libro completo ---------- */
function generar_archivo(string $fecha, array $r, bool $borrador, ?string $solo = null): string {
    $f = explode('-', $fecha); $fechaTxt = $f[2] . '-' . $f[1] . '-' . $f[0];
    $docs = docs_del_dia($fecha);
    $cob = por_fecha('COBRANZA', $fecha); $gas = por_fecha('GASTOS', $fecha); $depsRaw = por_fecha('DEPOSITOS', $fecha);
    $usuarios = []; foreach (leer('USUARIOS') as $u) $usuarios[$u['usuario']] = $u;
    $depDe = []; $efFolio = []; $efCob = []; $folioTxt = [];
    foreach ($docs as $d) { $efFolio[$d['folio_key']] = array_sum(array_map(fn($p) => $p['monto'], array_filter($d['pagos'], fn($p) => $p['forma'] === 'EFECTIVO'))); $folioTxt[$d['folio_key']] = $d['folio']; }
    foreach ($cob as $c) $efCob[$c['id']] = $c['forma'] === 'EFECTIVO' ? num($c['monto']) : 0;
    $bancoDep = [];
    $deps = array_map(function ($d) use (&$depDe, &$bancoDep, $efFolio, $efCob, $folioTxt) {
        $et = $d['banco'] . ($d['referencia'] ? ' #' . $d['referencia'] : ''); $fo = lista_ids($d['folios']); $co = lista_ids($d['cobranzas']);
        foreach ($fo as $k) { $depDe[$k] = $et; $bancoDep[$k] = $d['banco']; } foreach ($co as $k) { $depDe['C:' . $k] = $et; $bancoDep['C:' . $k] = $d['banco']; }
        return ['vendedor' => $d['vendedor'], 'banco' => $d['banco'], 'referencia' => $d['referencia'], 'monto' => num($d['monto']), 'tieneFolios' => count($fo) + count($co) > 0,
            'incluido' => array_sum(array_map(fn($k) => $efFolio[$k] ?? 0, $fo)) + array_sum(array_map(fn($k) => $efCob[$k] ?? 0, $co)),
            'foliosTxt' => implode(', ', array_merge(array_map(fn($k) => $folioTxt[$k] ?? $k, $fo), array_map(fn() => 'cobranza', $co))), 'link' => link_adj($d)];
    }, $depsRaw);
    $detV = remap_det_v(sin_guias(por_fecha('VENTAS_DETALLE', $fecha)), $docs);
    $preciosK = precios_kg($detV);
    $fact = []; foreach ($detV as $x) { $k = $x['vendedor'] . '|' . code_key($x['codigo']); $fact[$k] = ($fact[$k] ?? 0) + num($x['cantidad']); }
    $desp = por_fecha('DESPACHO', $fecha); $kilos = []; $vistoC = [];
    foreach ($desp as $k) { $c = code_key($k['codigo']); $vistoC[$k['vendedor'] . '|' . $c] = 1;
        $kilos[] = ['vendedor' => $k['vendedor'], 'producto' => $k['producto'], 'salida' => round(num($k['salida']) / factor_venta($k['codigo']) * 100) / 100, 'retorno' => round(num($k['retorno']) / factor_venta($k['codigo']) * 100) / 100, 'facturado' => round(($fact[$k['vendedor'] . '|' . $c] ?? 0) * 100) / 100,
            'precio' => r0($preciosK[$k['vendedor'] . '|' . $c] ?? $preciosK[$c] ?? 0)]; }
    $uni = []; foreach (leer_productos() as $p) $uni[code_key($p['codigo'])] = $p['unidad'];
    $sinSalida = [];
    foreach ($detV as $x) { $c = code_key($x['codigo']); $k = $x['vendedor'] . '|' . $c; if ((($uni[$c] ?? '') !== 'UN' || es_pack($c)) && empty($vistoC[$k])) $sinSalida[$k] = ['vendedor' => $x['vendedor'], 'producto' => $x['producto'], 'codigo' => $c]; }
    foreach ($sinSalida as $k => $o) $kilos[] = ['vendedor' => $o['vendedor'], 'producto' => $o['producto'] . ' (sin salida anotada)', 'salida' => 0, 'retorno' => 0, 'facturado' => round(($fact[$k] ?? 0) * 100) / 100, 'precio' => r0($preciosK[$k] ?? $preciosK[$o['codigo']] ?? 0)];
    $rutFolio = []; $rutNombre = [];
    foreach (leer('DOCUMENTOS') as $d) { if (!$d['rut']) continue; $rutFolio[preg_replace('/\D/', '', (string)$d['folio'])] = $d['rut']; $rutNombre[norm_txt($d['cliente'])] = $d['rut']; }
    foreach ($cob as &$c) $c['rut'] = $rutFolio[preg_replace('/\D/', '', (string)$c['folio'])] ?? $rutNombre[norm_txt($c['cliente'])] ?? ''; unset($c);
    $conteo = []; $cef = por_fecha('CONTEO_EFECTIVO', $fecha); foreach ($cef as $x) if ($x['vendedor'] !== 'GENERAL') $conteo[$x['vendedor']] = $x;
    $datos = ['docs' => $docs, 'cob' => $cob, 'gas' => $gas, 'deps' => $deps, 'depDe' => $depDe, 'kilos' => $kilos, 'conteo' => $conteo, 'detV' => $detV];

    $L = new XlsxLibro();
    foreach ($r['porVendedor'] as $t) { if ($solo !== null && $t['vendedor'] !== $solo) continue; hoja_vendedor($L, $fecha, $t, $usuarios[$t['vendedor']] ?? null, $datos); }
    if ($solo !== null) { $ruta = ruta_vendedor($fecha, $solo); $L->guardar($ruta); return $ruta; }   // solo la hoja de ese vendedor

    $R = new HojaX('RESUMEN', 18); $R->titulo('RESUMEN RENDICIÓN ' . $fechaTxt, 'Cecinas Naranjo');
    $R->tabla('', [['h' => 'VENDEDOR'], ['h' => 'DOCS', 'sum' => 1], ['h' => 'VENTA', 't' => '$', 'sum' => 1], ['h' => 'CRÉDITO TOTAL (incl. cheques)', 't' => '$', 'sum' => 1], ['h' => 'DESCUENTOS', 't' => '$', 'sum' => 1],
        ['h' => 'EFECTIVO', 't' => '$', 'sum' => 1], ['h' => 'TRANSF. BICE', 't' => '$', 'sum' => 1], ['h' => 'TRANSF. ESTADO', 't' => '$', 'sum' => 1], ['h' => 'TRANSF. SANTANDER', 't' => '$', 'sum' => 1], ['h' => 'TRANSF. ITAU', 't' => '$', 'sum' => 1],
        ['h' => '· EN CHEQUE', 't' => '$', 'sum' => 1], ['h' => 'COBRANZA', 't' => '$', 'sum' => 1], ['h' => 'GASTOS', 't' => '$', 'sum' => 1], ['h' => 'DEPÓSITOS', 't' => '$', 'sum' => 1],
        ['h' => 'EFECTIVO A ENTREGAR', 't' => '$', 'sum' => 1], ['h' => 'KG VENDIDOS', 't' => 'kg', 'sum' => 1], ['h' => 'KG FACTURADOS', 't' => 'kg', 'sum' => 1], ['h' => 'DIF. KILOS $', 't' => '$', 'sum' => 1]],
        array_map(fn($t) => [($usuarios[$t['vendedor']]['nombre'] ?? '') ?: ($t['nombre'] ?: $t['vendedor']), $t['documentos'], $t['venta'], $t['credito'], $t['descuentos'], $t['EFECTIVO'], $t['bancos']['BICE'], $t['bancos']['ESTADO'], $t['bancos']['SANTANDER'], $t['bancos']['ITAU'],
            $t['CHEQUE'], $t['cobranza'], $t['gastos'], $t['depositos'], $t['efectivoEntregar'], $t['kilos']['vendido'], $t['kilos']['facturado'], $t['kilos']['diferenciaPesos']], $r['porVendedor']));
    $sumM = fn($a) => array_sum(array_map(fn($x) => num($x['monto']), $a));
    $prov = por_fecha('PROVEEDORES', $fecha); $cons = por_fecha('CONSUMO', $fecha);
    $R->tabla('OTROS MOVIMIENTOS', [['h' => 'CONCEPTO'], ['h' => 'MONTO', 't' => '$']], [['Proveedores', $sumM($prov)], ['Consumo (venta en bodega)', $sumM($cons)], ['Gastos generales', $sumM(array_filter($gas, fn($x) => $x['responsable'] === 'GENERAL'))]]);
    $R->aLibro($L, [150, 55, 100, 100, 90, 100, 100, 105, 120, 100, 90, 95, 85, 95, 120, 90, 100, 130]);

    $P = new HojaX('PROVEEDORES', 7); $P->titulo('PROVEEDORES ' . $fechaTxt);
    $P->tabla('', [['h' => 'PROVEEDOR'], ['h' => 'DOCUMENTO'], ['h' => 'FOLIO'], ['h' => 'MONTO', 't' => '$', 'sum' => 1], ['h' => 'FORMA DE PAGO'], ['h' => 'OBSERVACIÓN'], ['h' => 'ARCHIVO']],
        array_map(fn($x) => [$x['proveedor'], $x['documento'], $x['folio'], num($x['monto']), etiqueta_forma((string)$x['forma']), $x['obs'], link_adj($x)], $prov));
    $P->aLibro($L, [220, 110, 80, 100, 130, 220, 80]);
    $K = new HojaX('CONSUMO', 5); $K->titulo('CONSUMO (VENTAS EN BODEGA) ' . $fechaTxt);
    $K->tabla('', [['h' => 'CLIENTE'], ['h' => 'FOLIO'], ['h' => 'MONTO', 't' => '$', 'sum' => 1], ['h' => 'FORMA DE PAGO'], ['h' => 'OBSERVACIÓN']], array_map(fn($x) => [$x['cliente'], $x['folio'], num($x['monto']), etiqueta_forma((string)$x['forma']), $x['obs']], $cons));
    $K->aLibro($L, [220, 80, 100, 130, 220]);
    $dvs = por_fecha('DEVOLUCIONES', $fecha);
    if ($dvs) {
        $DV = new HojaX('DEVOLUCIONES', 10); $DV->titulo('DEVOLUCIONES (MERMAS Y REPROCESOS) ' . $fechaTxt);
        $DV->tabla('', [['h' => 'TIPO'], ['h' => 'PRODUCTO'], ['h' => 'CANTIDAD', 't' => 'kg'], ['h' => 'UNIDAD'], ['h' => 'VIENE DE'], ['h' => 'CLIENTE'], ['h' => 'N° NOTA DE CRÉDITO'], ['h' => 'MONTO (DESCUENTO)', 't' => '$', 'sum' => 1], ['h' => 'MOTIVO'], ['h' => 'FOTO NC']],
            array_map(fn($x) => [$x['tipo'], $x['producto'], num($x['cantidad']), $x['unidad'], $x['origen'] ? ($usuarios[$x['origen']]['nombre'] ?? $x['origen']) : 'Cliente / otro', $x['cliente'], dev_resta($x) ? $x['nota_credito'] : 'YA DESCONTADA EN LA NC DEL FOLIO', dev_resta($x), $x['motivo'], link_adj($x)], $dvs));
        $DV->aLibro($L, [90, 220, 80, 70, 150, 200, 140, 100, 200, 80]);
    }
    if ($cef) {
        $nom = fn($u) => $u === DIST_COB ? DIST_COB_NOMBRE : ($usuarios[$u]['nombre'] ?? $u);
        $esp = []; foreach ($r['porVendedor'] as $t) $esp[$t['vendedor']] = $t['efectivoEntregar']; $esp[DIST_COB] = efectivo_cob_dist($fecha);
        $todos = array_values(array_filter($cef, fn($x) => $x['vendedor'] !== 'GENERAL')); $vs = array_values(array_filter($todos, fn($x) => $x['vendedor'] !== HELADOS_USR)); $vsH = array_values(array_filter($todos, fn($x) => $x['vendedor'] === HELADOS_USR)); $gen = []; foreach ($cef as $x) if ($x['vendedor'] === 'GENERAL') $gen = $x;
        $bil = function ($x) { $t = 0; foreach (BILLETES as $b) $t += $b * num($x['b' . $b]); return $t; };
        $totBil = array_sum(array_map($bil, $vs)); $gastosDia = 0; $gastosHel = 0; foreach ($r['porVendedor'] as $t) { if ($t['vendedor'] === HELADOS_USR) $gastosHel += r0(num($t['gastos'])); else $gastosDia += r0(num($t['gastos'])); } $cc = num($gen['caja_chica'] ?? 0) + cc_dia($fecha); $reposMon = repos_monedas_dia($fecha);
        $EF = new HojaX('EFECTIVO A DEPOSITAR', 12); $EF->titulo('CONTEO DE EFECTIVO Y DEPÓSITO ' . $fechaTxt);
        $EF->tabla('', [['h' => 'VENDEDOR'], ['h' => 'ESPERADO', 't' => '$', 'sum' => 1], ['h' => '$20.000'], ['h' => '$10.000'], ['h' => '$5.000'], ['h' => '$2.000'], ['h' => '$1.000'], ['h' => 'BILLETES', 't' => '$', 'sum' => 1], ['h' => 'MONEDAS', 't' => '$', 'sum' => 1], ['h' => 'CONTADO', 't' => '$', 'sum' => 1], ['h' => 'DIFERENCIA', 't' => '$', 'sum' => 1]],
            array_map(fn($x) => [$nom($x['vendedor']), $esp[$x['vendedor']] ?? 0, num($x['b20000']), num($x['b10000']), num($x['b5000']), num($x['b2000']), num($x['b1000']), $bil($x), num($x['monedas']), $bil($x) + num($x['monedas']), $bil($x) + num($x['monedas']) - ($esp[$x['vendedor']] ?? 0)], $todos));
        $ccb = cc_billetes_dia($fecha); $conB = []; foreach (BILLETES as $b) $conB[$b] = array_sum(array_map(fn($x) => num($x['b' . $b]), $vs));
        $EF->tabla('BILLETES A DEPOSITAR (contados − caja chica)', [['h' => 'BILLETE'], ['h' => 'CONTADOS'], ['h' => 'CAJA CHICA'], ['h' => 'A DEPOSITAR'], ['h' => 'MONTO A DEPOSITAR', 't' => '$', 'sum' => 1]],
            array_map(fn($b) => [$b, $conB[$b], num($ccb[(string)$b] ?? 0), $conB[$b] - num($ccb[(string)$b] ?? 0), ($conB[$b] - num($ccb[(string)$b] ?? 0)) * $b], BILLETES));
        $EF->tabla('A DEPOSITAR', [['h' => 'CONCEPTO'], ['h' => 'MONTO', 't' => '$']], [['Billetes contados', $totBil], ['(+) Gastos del día (los repone la caja chica)', $gastosDia], ['(−) Caja chica' . (!empty($gen['obs']) ? ' · ' . $gen['obs'] : ''), -$cc], ['(−) Monedas con que se repusieron los gastos', -$reposMon], ['EFECTIVO A DEPOSITAR (las monedas no se depositan)', $totBil + $gastosDia - $cc - $reposMon]]);
        if ($vsH) { $bH = array_sum(array_map($bil, $vsH));
            $EF->tabla('HELADOS (depósito aparte)', [['h' => 'CONCEPTO'], ['h' => 'MONTO', 't' => '$']], [['Billetes contados de Helados', $bH], ['(+) Gastos de Helados', $gastosHel], ['EFECTIVO A DEPOSITAR DE HELADOS (las monedas no se depositan)', $bH + $gastosHel]]); }
        $EF->aLibro($L, [150, 100, 70, 70, 70, 70, 70, 100, 90, 100, 100, 10]);
    }
    $GG = new HojaX('GASTOS', 6); $GG->titulo('GASTOS ' . $fechaTxt);
    $GG->tabla('', [['h' => 'RESPONSABLE'], ['h' => 'CONCEPTO'], ['h' => 'N° BOLETA'], ['h' => 'MONTO', 't' => '$', 'sum' => 1], ['h' => 'OBSERVACIÓN'], ['h' => 'FOTO / ARCHIVO']],
        array_map(fn($x) => [($usuarios[$x['responsable']]['nombre'] ?? '') ?: ($x['responsable'] === 'GENERAL' ? 'General planta' : $x['responsable']), $x['concepto'], $x['respaldo'], num($x['monto']), $x['obs'], link_adj($x)], $gas));
    $GG->aLibro($L, [150, 200, 120, 100, 220, 100]);

    $lbl = ['EFECTIVO' => 'EFECTIVO', 'TRANSFERENCIA' => 'TRANSFERENCIA', 'DEP_EFECTIVO' => 'DEP. EFECTIVO', 'CHEQUE' => 'CHEQUE', 'CREDITO' => 'CREDITO', 'NOTA_CREDITO' => 'NC'];
    $VC = new HojaX('VENTA Y CREDITO', 17);
    $VC->tabla('', array_map(fn($h, $i) => ['h' => $h, 't' => in_array($i, [4, 6, 7, 8, 10, 11, 12, 13, 15], true) ? '$' : ''], ['CLIENTES', 'DOCUMENTO', 'FOLIO', 'FECHA', 'MONTO', 'CONDICION', 'CONTADO', 'CREDITO', 'N.CREDITO', 'FORMA DE PAGO', 'NC CREDITOS', 'EFECTIVO', 'TRANSFERENCIA', 'CHEQUE', 'VENDEDOR', 'DESCUENTO', 'RUT'], range(0, 16)),
        array_map(function ($d) use ($bancoDep, $lbl, $fechaTxt) {
            $cred = suma_pagos($d, 'CREDITO'); $nc = suma_pagos($d, 'NOTA_CREDITO'); $dep = $bancoDep[$d['folio_key']] ?? ''; $ef = suma_pagos($d, 'EFECTIVO');
            $formas = implode(' Y ', array_map(fn($p) => ($p['forma'] === 'EFECTIVO' && $dep ? 'DEP. EFECTIVO ' . $dep : $lbl[$p['forma']] . ($p['banco'] ? ' ' . $p['banco'] : '')) . (count($d['pagos']) > 1 ? ' (' . $p['monto'] . ')' : ''), $d['pagos']));
            return [$d['cliente'], $d['tipo'], folio_val($d['folio']), $fechaTxt, $d['total'], $cred >= $d['total'] ? 'Crédito' : ($cred ? 'Mixto' : 'Contado'), $d['total'] - $cred - suma_pagos($d, 'CHEQUE'), $cred, $nc, $formas, 0, $dep ? 0 : $ef,
                suma_pagos($d, 'TRANSFERENCIA') + suma_pagos($d, 'DEP_EFECTIVO') + ($dep ? $ef : 0), suma_pagos($d, 'CHEQUE'), $d['vendedor'], $d['descAprob'], $d['rut'] ?: ''];
        }, $docs));
    $VC->aLibro($L, [260, 130, 70, 85, 90, 80, 90, 90, 80, 170, 80, 90, 105, 85, 100, 85, 95]);
    $CO = new HojaX('COBRANZA', 10);
    $CO->tabla('', array_map(fn($h, $i) => ['h' => $h, 't' => in_array($i, [3, 5, 6, 7], true) ? '$' : ''], ['FECHA', 'CLIENTE', 'FOLIO', 'MONTO', 'FORMA DE PAGO', 'EFECTIVO', 'TRANSFERENCIA', 'CHEQUE', 'VENDEDOR', 'RUT'], range(0, 9)),
        array_map(function ($c) use ($bancoDep, $lbl, $fechaTxt) { $dep = $bancoDep['C:' . $c['id']] ?? ''; $m = num($c['monto']);
            return [$fechaTxt, $c['cliente'], $c['folio'], $m, $dep ? 'DEP. EFECTIVO ' . $dep : ($lbl[$c['forma']] ?? $c['forma']) . ($c['banco'] ? ' ' . $c['banco'] : ''),
                ($c['forma'] === 'EFECTIVO' && !$dep) ? $m : 0, ($c['forma'] === 'TRANSFERENCIA' || $c['forma'] === 'DEP_EFECTIVO' || $dep) ? $m : 0, $c['forma'] === 'CHEQUE' ? $m : 0, $c['vendedor'], $c['rut']]; }, $cob));
    $CO->aLibro($L, [85, 260, 70, 90, 170, 90, 105, 85, 100, 95]);

    $ruta = ruta_rendicion($fecha, $borrador);
    $L->guardar($ruta);
    if (!$borrador) { $b = ruta_rendicion($fecha, true); if (is_file($b)) @unlink($b); }
    return $ruta;
}
