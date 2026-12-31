<?php
// Bloque 3: cobranza, gastos, proveedores, consumo, depósitos de efectivo y saldos de clientes (lo que hay por cobrar).
// Port de listarMov, guardarMov, editarCobranza, borrarMov, guardarCobro, listarClientes, porCobrar, getSaldosClientes (saldosClientes_),
// efectivoParaDepositar, guardarDeposito, borrarDeposito. Los archivos adjuntos (Drive) NO se portan todavía.

const MOV_ROLES = [
    'COBRANZA' => ['VENDEDOR', 'RENDICION', 'SUPERVISOR'],
    'PROVEEDORES' => ['RENDICION', 'SUPERVISOR'],
    'CONSUMO' => ['RENDICION', 'SUPERVISOR'],
    'GASTOS' => ['VENDEDOR', 'RENDICION', 'SUPERVISOR'],
];

function lista_ids($v): array { return array_values(array_filter(array_map('trim', explode(',', (string)$v)), fn($x) => $x !== '')); }
function adjuntos_de(array $r): array { return array_map(fn($id) => ['id' => $id, 'url' => url_adjunto($id)], lista_ids($r['adjuntos'] ?? '')); }
function nom_usuario(string $u): string { foreach (leer('USUARIOS') as $x) if ($x['usuario'] === $u) return $x['nombre']; return $u; }
function roles_mov($tabla): array { if (!isset(MOV_ROLES[$tabla])) falla('Tabla no válida.'); return MOV_ROLES[$tabla]; }
function sin_internas(array $r): array { unset($r['_row']); return $r; }

/* ---------- movimientos simples ---------- */
function listarMov($token, $tabla = '', $fecha = '') {
    $u = auth($token, roles_mov($tabla));
    $rows = por_fecha($tabla, (string)$fecha);
    // v453: quien rinde con el día anterior (Javier, José) tiene sus registros de este día en la rendición del día siguiente;
    // por_fecha() los esconde y parecía que "no se guardaba". Se listan igual, marcados con el día en que se rinden.
    $col = REMAP_COL[$tabla] ?? null; $sig = [];
    if ($col && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$fecha)) {
        $w = ventana_ra((string)$fecha);
        if ($w['ocultas']) foreach (por_fecha_raw($tabla, (string)$fecha) as $r) if (!empty($w['ocultas'][$r[$col]])) { $sig[(string)$r['id']] = suma_dias((string)$fecha, 1); $rows[] = $r; }
    }
    if ($u['rol'] === 'VENDEDOR') $rows = array_values(array_filter($rows, fn($r) => $r['registrado_por'] === $u['usuario']));
    $nom = []; foreach (leer('USUARIOS') as $x) $nom[$x['usuario']] = $x['nombre'];
    $rutFolio = [];   // v461: para clasificar cada cobro (helados / distribuidor / supermercado) por el RUT del cliente
    if ($tabla === 'COBRANZA') foreach (por_fecha('DOCUMENTOS', (string)$fecha) as $d) if ($d['rut']) $rutFolio[preg_replace('/\D/', '', (string)$d['folio'])] = $d['rut'];
    return array_map(function ($r) use ($nom, $sig, $tabla, $rutFolio) {
        $r = sin_internas($r);
        if ($tabla === 'COBRANZA') {
            $rut = $r['rut'] ?: ($rutFolio[preg_replace('/\D/', '', (string)$r['folio'])] ?? '');
            $e = tipo_cliente(['rut' => $rut, 'cliente' => $r['cliente']]);
            $rn = rut_norm($rut); $hel = hel_ruts();
            $r['canal'] = ($rn !== '' && isset($hel[$rn])) ? 'HELADOS' : ($e ? ($e[0] === 'D' ? 'DISTRIBUIDORES' : ($e[0] === 'S' ? 'SUPERMERCADOS' : '')) : '');
        }
        if (isset($sig[(string)$r['id']])) $r['rinde'] = $sig[(string)$r['id']];
        if (array_key_exists('monto', $r)) $r['monto'] = num($r['monto']);
        $r['adjuntos'] = adjuntos_de($r);
        $r['por'] = $nom[$r['registrado_por']] ?? $r['registrado_por'];
        return $r;
    }, $rows);
}

/* v482: buscar cobranzas en TODOS los días por cliente, RUT, folio o monto (para saber de dónde salió un pago) */
function buscarCobranza($token, $q = '') {
    auth($token, ['RENDICION', 'SUPERVISOR', 'ADMIN', 'GERENCIA']);
    $q = trim((string)$q); if (mb_strlen($q) < 2) falla('Escribe al menos 2 letras o números.');
    $n = norm_txt($q); $d = preg_replace('/\D/', '', $q);
    $nom = []; foreach (leer('USUARIOS') as $x) $nom[$x['usuario']] = $x['nombre'];
    $out = [];
    foreach (leer('COBRANZA') as $r) {
        $ok = norm_txt((string)$r['cliente']) !== '' && strpos(norm_txt((string)$r['cliente']), $n) !== false;
        if (!$ok && $d !== '') $ok = preg_replace('/\D/', '', (string)$r['folio']) === ltrim($d, '0') || (string)(int)num($r['monto']) === $d || strpos(preg_replace('/\D/', '', (string)$r['rut']), $d) !== false;
        if (!$ok) continue;
        $out[] = ['id' => $r['id'], 'fecha' => $r['fecha'], 'cliente' => $r['cliente'], 'rut' => $r['rut'], 'folio' => $r['folio'], 'monto' => num($r['monto']), 'forma' => $r['forma'], 'banco' => $r['banco'],
            'vendedor' => $nom[$r['vendedor']] ?? $r['vendedor'], 'por' => $nom[$r['registrado_por']] ?? $r['registrado_por'], 'registrado' => (string)$r['registrado']];
    }
    usort($out, fn($a, $b) => strcmp((string)$b['fecha'], (string)$a['fecha']) ?: strcmp((string)$b['registrado'], (string)$a['registrado']));
    return ['total' => count($out), 'filas' => array_slice($out, 0, 150)];
}

function guardarMov($token, $tabla = '', $fecha = '', $obj = []) {
    $u = auth($token, roles_mov($tabla));
    asegurar_abierta((string)$fecha, $u['rol'] === 'VENDEDOR' ? $u['usuario'] : (string)(((array)$obj)['vendedor'] ?? ((array)$obj)['responsable'] ?? ''));
    $obj = (array)$obj;
    if (num($obj['monto'] ?? 0) <= 0) falla('Ingresa un monto mayor a cero.');
    return con_candado(function () use ($u, $tabla, $fecha, $obj) {
        $o = array_merge($obj, ['id' => uid(), 'fecha' => (string)$fecha, 'monto' => num($obj['monto']), 'registrado_por' => $u['usuario'], 'registrado' => ahora()]);
        if ($tabla === 'COBRANZA') {
            $o['folio'] = preg_replace('/\D/', '', (string)($o['folio'] ?? ''));
            if ($o['folio'] === '') falla('Falta el folio de la factura que paga. Es obligatorio.');
            if (!empty($o['rut'])) foreach (leer('CLIENTES') as $c) if ((string)$c['rut'] === (string)$o['rut']) { if ($c['razon_social'] !== '') $o['cliente'] = $c['razon_social']; break; }   // el nombre vale el del DTE
            if (($o['forma'] ?? '') === 'CHEQUE') $o = array_merge($o, datos_cheque($o));
            if ($u['rol'] === 'VENDEDOR') $o['vendedor'] = $u['usuario'];
        }
        if ($tabla === 'GASTOS' && $u['rol'] === 'VENDEDOR') $o['responsable'] = $u['usuario'];
        agregar($tabla, [$o]);
        return $o;
    });
}

/** Corrige la forma de pago de una cobranza ya registrada. Solo cambia forma, banco y datos del cheque. */
function editarCobranza($token, $id = '', $obj = []) {
    $u = auth($token, MOV_ROLES['COBRANZA']);
    $obj = (array)$obj;
    if (!in_array($obj['forma'] ?? '', ['EFECTIVO', 'TRANSFERENCIA', 'CHEQUE'], true)) falla('Elige cómo pagó: efectivo, transferencia o cheque.');
    return con_candado(function () use ($u, $id, $obj) {
        $r = null; foreach (leer('COBRANZA') as $x) if ((string)$x['id'] === (string)$id) { $r = $x; break; }
        if (!$r) falla('No se encontró el pago. Recarga la pantalla.');
        asegurar_abierta($r['fecha'], (string)($r['vendedor'] ?? ''));
        if ($u['rol'] === 'VENDEDOR' && $r['registrado_por'] !== $u['usuario']) falla('Solo puedes cambiar tus registros.');
        $n = $r;
        $n['forma'] = $obj['forma']; $n['banco'] = ''; $n['referencia'] = $r['forma'] === 'CHEQUE' ? '' : $r['referencia'];
        $n['cheque_numero'] = ''; $n['cheque_fecha'] = ''; $n['cheque_titular'] = '';
        if ($u['rol'] !== 'VENDEDOR' && (string)($obj['vendedor'] ?? '') !== '') $n['vendedor'] = (string)$obj['vendedor'];   // v387: poner o corregir el vendedor
        if ($obj['forma'] === 'TRANSFERENCIA') {
            if (!in_array($obj['banco'] ?? '', BANCOS_EMPRESA, true)) falla('Elige el banco de la transferencia.');
            $n['banco'] = $obj['banco'];
        } elseif ($obj['forma'] === 'CHEQUE') { $n = array_merge($n, datos_cheque($obj)); $n['banco'] = $obj['banco']; }
        actualizar('COBRANZA', $r['_row'], $n);
        error_log('editarCobranza ' . $id . ' ' . $r['forma'] . ' -> ' . $n['forma'] . ' por ' . $u['usuario']);
        return true;
    });
}

function borrarMov($token, $tabla = '', $id = '') {
    $u = auth($token, roles_mov($tabla));
    return con_candado(function () use ($u, $tabla, $id) {
        $r = null; foreach (leer($tabla) as $x) if ((string)$x['id'] === (string)$id) { $r = $x; break; }
        if (!$r) return true;
        asegurar_abierta($r['fecha'], (string)($r['vendedor'] ?? $r['responsable'] ?? ''));
        if ($u['rol'] === 'VENDEDOR' && $r['registrado_por'] !== $u['usuario']) falla('Solo puedes borrar tus registros.');
        papelera_guardar($u, $tabla, $r); borrar($tabla, [$r['_row']]); return true;
    });
}

/* ---------- cobro de un cliente repartido entre sus facturas ---------- */
/** items: [{folio_key, folio, monto}], pago: lista de {forma, monto, banco?, cheque…} (o un solo objeto), cli: {cliente, rut} */
function guardarCobro($token, $fecha = '', $cli = [], $pago = [], $items = []) {
    $u = auth($token, ['VENDEDOR', 'RENDICION', 'SUPERVISOR']);
    asegurar_abierta((string)$fecha, $u['rol'] === 'VENDEDOR' ? $u['usuario'] : (string)(((array)$pago)['vendedor'] ?? ((array)$pago)[0]['vendedor'] ?? ''));
    $items = (array)$items; $cli = (array)$cli;
    if (!$items) falla('Elige al menos una factura.');
    $lista = (is_array($pago) && array_keys($pago) === range(0, count($pago) - 1) && $pago) ? $pago : (is_array($pago) && $pago ? [$pago] : []);
    if (!$lista) falla('Indica cómo pagó.');
    $montos = array_map(function ($i) { $m = (int)round(num($i['monto'] ?? 0)); if (!($m > 0)) falla('Hay un monto en cero.'); return $m; }, $items);
    $total = array_sum($montos);
    $lineas = array_map(function ($p) use ($lista, $total) {
        $forma = (string)($p['forma'] ?? '');
        if (!in_array($forma, FORMAS, true) || $forma === 'CREDITO' || $forma === 'NOTA_CREDITO') falla('Forma de pago no válida.');
        if (($forma === 'TRANSFERENCIA' || $forma === 'DEP_EFECTIVO') && !in_array($p['banco'] ?? '', BANCOS_EMPRESA, true)) falla('Indica el banco.');
        $m = count($lista) === 1 ? $total : (int)round(num($p['monto'] ?? 0));
        if (!($m > 0)) falla('Hay un pago sin monto.');
        return ['p' => $p, 'forma' => $forma, 'resto' => $m, 'ch' => $forma === 'CHEQUE' ? datos_cheque($p) : []];
    }, $lista);
    if (array_sum(array_column($lineas, 'resto')) !== $total) falla('Los pagos no suman lo que se cobra (' . $total . ').');
    return con_candado(function () use ($u, $fecha, $cli, $lista, $items, $montos, $total, $lineas) {
        $vend = $u['rol'] === 'VENDEDOR' ? $u['usuario'] : (string)($lista[0]['vendedor'] ?? '');
        if ($vend === '') foreach ($items as $i) {           // v387: desde oficina, el vendedor es el de la factura que se paga
            $fk = (string)($i['folio_key'] ?? ''); if ($fk === '') continue;
            foreach (consultar('DOCUMENTOS', ['folio_key' => $fk]) as $d) if ((string)$d['vendedor'] !== '') { $vend = (string)$d['vendedor']; break 2; }
        }
        $filas = [];
        foreach ($items as $k => $i) {                       // cada factura se reparte entre las formas de pago, en orden
            $falta = $montos[$k];
            foreach ($lineas as &$l) {
                $m = min($l['resto'], $falta); if (!($m > 0)) continue;
                $l['resto'] -= $m; $falta -= $m;
                $filas[] = array_merge(['id' => uid(), 'fecha' => (string)$fecha, 'vendedor' => $vend, 'cliente' => trim((string)($cli['cliente'] ?? '')), 'folio' => (string)($i['folio'] ?? ''),
                    'folio_key' => (string)($i['folio_key'] ?? ''), 'rut' => (string)($cli['rut'] ?? ''), 'monto' => $m, 'forma' => $l['forma'], 'banco' => $l['p']['banco'] ?? '',
                    'referencia' => $l['forma'] === 'CHEQUE' ? 'Cheque N° ' . ($l['ch']['cheque_numero'] ?? '') : '', 'registrado_por' => $u['usuario'], 'registrado' => ahora()], $l['ch']);
            }
            unset($l);
        }
        agregar('COBRANZA', $filas);
        return ['id' => $filas[0]['id'], 'ids' => array_column($filas, 'id'), 'total' => $total];
    });
}

function listarClientes($token) {
    auth($token, ['VENDEDOR', 'RENDICION', 'SUPERVISOR']);
    $out = [];
    foreach (leer('CLIENTES') as $c) if (trim($c['razon_social']) !== '') $out[] = ['rut' => (string)$c['rut'], 'nombre' => trim($c['razon_social'])];
    usort($out, fn($a, $b) => strcmp(norm_txt($a['nombre']), norm_txt($b['nombre'])));
    return $out;
}

/* ---------- saldos de clientes ---------- */
function folio_num($f): string { $s = preg_replace('/\.0+$/', '', trim((string)$f)); $s = preg_replace('/[^0-9]/', '', $s); return preg_replace('/^0+(?=\d)/', '', $s); }
function lista_alias($v): array { return array_values(array_filter(array_map('trim', explode('|', (string)$v)), fn($x) => $x !== '')); }
function dias_entre(string $hoy, string $f): int {
    $a = strtotime($hoy . ' 12:00:00'); $b = strtotime(substr($f, 0, 10) . ' 12:00:00');
    return ($a === false || $b === false) ? 0 : max(0, (int)round(($a - $b) / 86400));
}

/** Facturas a crédito (y cheques de venta sin cobrar, y todo lo facturado a supermercados/distribuidores) menos los pagos de COBRANZA, por cliente. */
function saldos_clientes(): array {
    $docs = []; $todosDocs = leer('DOCUMENTOS'); foreach ($todosDocs as $d) $docs[$d['folio_key']] = $d;
    $nombres = []; foreach (vendedores() as $v) $nombres[$v['usuario']] = $v['nombre'];
    $hoy = hoy();
    $clientes = [];                                          // clave => objeto cliente
    $maestro = []; $aliasRut = [];
    foreach (leer('CLIENTES') as $c) {
        $k = rut_base($c['rut']); if ($k === '') continue;
        $maestro[$k] = $c; foreach (lista_alias($c['alias']) as $a) $aliasRut[$a] = $k; $aliasRut[norm_txt($c['razon_social'])] = $k;
    }
    $cli = function ($rut, $nom) use (&$clientes, $maestro, $aliasRut) {
        $cu = ($rut !== '' && $rut !== null) ? rut_base($rut) : ($aliasRut[norm_txt($nom)] ?? '');   // el RUT con y sin dígito es el mismo cliente
        $k = $cu !== '' ? 'R' . $cu : 'N' . norm_txt($nom);
        $mc = $cu !== '' ? ($maestro[$cu] ?? null) : null;
        if (!isset($clientes[$k])) $clientes[$k] = (object)['clave' => $k, 'cliente' => trim((string)(($mc['razon_social'] ?? '') !== '' ? $mc['razon_social'] : ($nom !== '' && $nom !== null ? $nom : 'SIN NOMBRE'))),
            'rut' => $mc ? $mc['rut'] : ($rut !== '' && $rut !== null ? rut_fmt($rut) : ''), 'condicion' => $mc ? num($mc['condicion']) : 0, 'facturas' => [], 'abonos' => [], 'vendedores' => [], 'ultimoPago' => ''];
        elseif (!$mc && $rut !== '' && $rut !== null && !rut_valido($clientes[$k]->rut) && rut_valido($rut)) $clientes[$k]->rut = rut_fmt($rut);   // se queda el RUT con dígito
        return $clientes[$k];
    };
    // 1) facturas a crédito
    $cred = [];
    $pagos = leer('PAGOS');
    foreach ($pagos as $p) if ($p['forma'] === 'CREDITO') $cred[$p['folio_key']] = ($cred[$p['folio_key']] ?? 0) + num($p['monto']);
    $estCh = []; foreach (leer('CHEQUES_ESTADO') as $e) $estCh[$e['clave']] = (string)$e['estado'];
    $conCheque = [];
    foreach ($pagos as $p) if ($p['forma'] === 'CHEQUE' && ($estCh['V|' . $p['id']] ?? '') !== 'COBRADO') { $cred[$p['folio_key']] = ($cred[$p['folio_key']] ?? 0) + num($p['monto']); $conCheque[$p['folio_key']] = 1; }
    $superNC = [];
    foreach ($todosDocs as $d) {
        $cn = canal_de_doc($d);
        if (es_guia($d['tipo']) || ($cn !== 'SUPERMERCADOS' && $cn !== 'DISTRIBUIDORES')) continue;
        if (preg_match('/cr[eé]dito/iu', (string)$d['tipo'])) { $superNC[] = $d; continue; }
        $cred[$d['folio_key']] = num($d['total']);   // siempre crédito por el total, diga contado o crédito (o se haya detallado de otra forma)
    }
    // el «Registro de créditos» manda: lo que da por pagado o aparte sale de la deuda, aunque la app lo tuviera como crédito
    $regBase = [];
    foreach (leer('CREDITOS_CARGA') as $x) {
        if ((string)($x['base'] ?? '') === '') continue;
        $regBase[$x['folio_key']] = (string)$x['base'];
        if (cred_cerrado($x['estado'])) unset($cred[$x['folio_key']]);
    }
    $porFolio = []; $porKey = [];
    foreach ($cred as $fk => $monto) {
        $fk = (string)$fk; $d = $docs[$fk] ?? null; if (!$d || $monto <= 0) continue;
        $c = $cli($d['rut'], $d['cliente']);
        $f = (object)['folio_key' => $fk, 'fecha' => $d['fecha'], 'tipo' => $d['tipo'], 'folio' => (string)$d['folio'], 'total' => num($d['total']), 'credito' => $monto, 'pagado' => 0,
            'cheque' => !empty($conCheque[$fk]), 'vendedor' => $d['vendedor'], 'vendedorNombre' => $nombres[$d['vendedor']] ?? $d['vendedor'], 'pagos' => []];
        $c->facturas[] = $f; $c->vendedores[$f->vendedorNombre] = 1; $porKey[$fk] = [$c, $f];
        $porFolio[folio_num($d['folio'])][] = [$c, $f];
    }
    // 1b) créditos cargados desde la planilla de control, salvo los que ya están como crédito en la app
    $vNom = []; foreach (vendedores() as $v) $vNom[norm_txt($v['nombre'])] = $v;
    foreach (leer('CREDITOS_CARGA') as $x) {
        if (($cred[$x['folio_key']] ?? 0) > 0 || cred_cerrado($x['estado'])) continue;
        $ce = $estCh['P|' . $x['folio_key']] ?? ''; if ($ce === 'COBRADO') continue;
        $c = $cli($x['rut'], $x['cliente_excel']); $v = $vNom[norm_txt($x['vendedor'])] ?? null;
        if ($x['condicion'] !== '' && num($x['condicion']) && !$c->condicion) $c->condicion = num($x['condicion']);
        $f = (object)['folio_key' => $x['folio_key'], 'fecha' => (string)$x['fecha'], 'tipo' => $x['tipo'], 'folio' => (string)$x['folio'], 'total' => num($x['monto']), 'credito' => num($x['monto']), 'pagado' => 0,
            'vendedor' => $v ? $v['usuario'] : trim((string)$x['vendedor']), 'vendedorNombre' => $v ? $v['nombre'] : trim((string)$x['vendedor']), 'pagos' => [], 'origen' => 'CARGA', 'base' => (string)($x['base'] ?? ''),
            'cheque' => (string)$x['estado'] === 'CHEQUE' && $ce !== 'PROTESTADO', 'metodo' => $x['metodo'] ?? '', 'obs' => $x['obs'] ?? '', 'recepcion' => (string)($x['recepcion'] ?? '')];
        $c->facturas[] = $f; $c->vendedores[$f->vendedorNombre] = 1; $porKey[$x['folio_key']] = [$c, $f];
        $porFolio[folio_num($x['folio'])][] = [$c, $f];
    }
    $buscarCliente = function ($nom) use (&$clientes, $aliasRut) {
        $n = norm_txt($nom); if ($n === '') return null;
        if (isset($aliasRut[$n]) && isset($clientes['R' . $aliasRut[$n]])) return $clientes['R' . $aliasRut[$n]];
        foreach ($clientes as $c) if (norm_txt($c->cliente) === $n) return $c;
        foreach ($clientes as $c) { $m = norm_txt($c->cliente); if (strpos($m, $n) !== false || strpos($n, $m) !== false) return $c; }
        return null;
    };
    $aplicar = function ($f, $monto, $pago) { $q = min($monto, $f->credito - $f->pagado); if ($q <= 0) return 0;
        if (!empty($f->base) && substr((string)$pago['fecha'], 0, 10) <= $f->base) return $q;   // ya está dentro del saldo de la planilla
        $f->pagado += $q; $f->pagos[] = ['fecha' => $pago['fecha'], 'monto' => $q, 'forma' => $pago['forma'], 'anterior' => substr((string)$pago['fecha'], 0, 10) < substr((string)$f->fecha, 0, 10)]; return $q; };   // anterior = el pago tiene fecha antes de la factura (se marca para revisarlo)
    foreach ($superNC as $d) { $c = $cli($d['rut'], $d['cliente']); $m = abs(num($d['total'])); if ($m > 0) $c->abonos[] = ['fecha' => $d['fecha'], 'monto' => (int)round($m), 'forma' => 'NOTA_CREDITO', 'folio' => (string)$d['folio']]; }
    // 2) pagos: primero los que traen folio, después el resto (en orden de fecha)
    $cobros = array_map(fn($x) => ['fecha' => $x['fecha'], 'cliente' => $x['cliente'], 'rut' => $x['rut'], 'folio' => folio_num($x['folio']), 'folio_key' => $x['folio_key'], 'monto' => num($x['monto']), 'forma' => $x['forma']], leer('COBRANZA'));
    usort($cobros, fn($a, $b) => (($a['folio'] !== '' ? 0 : 1) <=> ($b['folio'] !== '' ? 0 : 1)) ?: strcmp((string)$a['fecha'], (string)$b['fecha']));
    foreach ($cobros as $p) {
        if ($p['folio_key'] !== '' && isset($regBase[$p['folio_key']]) && !isset($porKey[$p['folio_key']]) && substr((string)$p['fecha'], 0, 10) <= $regBase[$p['folio_key']]) continue;   // folio que la planilla ya dio por cerrado
        $resto = $p['monto']; $c = null;
        $cp = ($p['rut'] !== '' && isset($clientes['R' . rut_base($p['rut'])])) ? $clientes['R' . rut_base($p['rut'])] : $buscarCliente($p['cliente']);
        if ($p['folio_key'] !== '' && isset($porKey[$p['folio_key']])) { [$c, $f] = $porKey[$p['folio_key']]; $resto -= $aplicar($f, $resto, $p); }
        elseif ($p['folio'] !== '' && isset($porFolio[$p['folio']])) {
            $cands = $porFolio[$p['folio']]; $m = null; $fp = substr((string)$p['fecha'], 0, 10);
            // el mismo N° de folio existe en boleta y factura y en distintos clientes: primero el del mismo cliente emitido antes del pago
            foreach ($cands as $x) if ($cp === $x[0] && $x[1]->pagado < $x[1]->credito && substr((string)$x[1]->fecha, 0, 10) <= $fp) { $m = $x; break; }
            if (!$m) foreach ($cands as $x) if ($cp === $x[0] && $x[1]->pagado < $x[1]->credito) { $m = $x; break; }
            if (!$m && !$cp) foreach ($cands as $x) if ($x[1]->pagado < $x[1]->credito && substr((string)$x[1]->fecha, 0, 10) <= $fp) { $m = $x; break; }   // otro cliente: solo si el cobro no dice de quién es y la factura ya existía
            if ($m) { $c = $m[0]; $resto -= $aplicar($m[1], $resto, $p); }
            elseif (!$cp) $c = $cands[0][0];
        }
        $c = $c ?: $cp;
        if (!$c) continue;                                   // pago de un cliente sin créditos registrados en la app: no afecta saldos
        $fs = $c->facturas; usort($fs, fn($a, $b) => strcmp((string)$a->fecha, (string)$b->fecha));
        foreach ($fs as $f) if ($resto > 0 && substr((string)$f->fecha, 0, 10) <= substr((string)$p['fecha'], 0, 10)) $resto -= $aplicar($f, $resto, $p);   // un pago no cubre una factura emitida después
        if ($resto > 0.5) $c->abonos[] = ['fecha' => $p['fecha'], 'monto' => (int)round($resto), 'forma' => $p['forma'], 'folio' => $p['folio']];
        if ($c->ultimoPago === '' || $p['fecha'] > $c->ultimoPago) $c->ultimoPago = $p['fecha'];
    }
    // 3) resumen por cliente
    $lista = [];
    foreach ($clientes as $c) {
        foreach ($c->facturas as $f) { $f->saldo = (int)round($f->credito - $f->pagado); $f->dias = dias_entre($hoy, (string)$f->fecha); }
        $pend = array_values(array_filter($c->facturas, fn($f) => $f->saldo > 0)); usort($pend, fn($a, $b) => strcmp((string)$a->fecha, (string)$b->fecha));
        $abonos = array_sum(array_column($c->abonos, 'monto'));
        $fs = $c->facturas; usort($fs, fn($a, $b) => strcmp((string)$b->fecha, (string)$a->fecha));
        $lista[] = ['clave' => $c->clave, 'cliente' => $c->cliente, 'rut' => $c->rut, 'condicion' => $c->condicion ?: 0, 'vendedores' => array_keys($c->vendedores),
            'deuda' => array_sum(array_map(fn($f) => $f->saldo, $pend)) - $abonos, 'abonos' => $c->abonos, 'pendientes' => count($pend), 'diasMax' => $pend ? $pend[0]->dias : 0,
            'ultimoPago' => $c->ultimoPago, 'facturas' => array_map(fn($f) => (array)$f, $fs)];
    }
    usort($lista, fn($a, $b) => $b['deuda'] <=> $a['deuda']);
    // supermercados y distribuidores van aparte: no entran en `clientes` ni en el total
    $listaTok = [];
    foreach (cli_tipo() as $v) { $w = array_values(array_filter(explode(' ', norm_txt($v[1])), fn($x) => strlen($x) > 2)); if (count($w) >= 2) $listaTok[] = ['t' => $v[0], 'w' => $w]; }
    $tipoC = function ($c) use ($listaTok) {
        $e = tipo_cliente(['rut' => $c['rut'], 'cliente' => $c['cliente']]); if ($e) return $e[0];
        $ws = array_values(array_filter(explode(' ', norm_txt($c['cliente'])), fn($x) => $x !== ''));
        foreach ($listaTok as $x) {
            if (!array_diff($x['w'], $ws) || (count($ws) >= 2 && !array_diff($ws, $x['w']))) return $x['t'];
        }
        $vs = implode(' ', array_map('norm_txt', $c['vendedores']));
        return preg_match('/\bSUPERMERCADOS?\b/', $vs) ? 'S' : (preg_match('/\bDISTRIBUIDOR(ES|A)?\b/', $vs) ? 'D' : '');
    };
    $sup = []; $dist = []; $resto = [];
    foreach ($lista as $c) { $t = $tipoC($c); if ($t === 'S') { $c['supermercado'] = true; $sup[] = $c; } elseif ($t === 'D') { $c['distribuidor'] = true; $dist[] = $c; } else $resto[] = $c; }
    $suma = fn($ls) => array_sum(array_map(fn($c) => max(0, $c['deuda']), $ls));
    return ['hoy' => $hoy, 'clientes' => $resto, 'total' => $suma($resto), 'sinRut' => count(array_filter($resto, fn($c) => $c['rut'] === '' && $c['deuda'] > 0)),
        'supermercados' => $sup, 'totalSuper' => $suma($sup), 'distribuidores' => $dist, 'totalDist' => $suma($dist)];
}

function getSaldosClientes($token) { auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']); return saldos_clientes(); }

/** Lo que hay por cobrar, para la pantalla de Cobranza. El vendedor ve solo sus facturas. */
function porCobrar($token) {
    $u = auth($token, ['VENDEDOR', 'RENDICION', 'SUPERVISOR']);
    $r = saldos_clientes(); $out = [];
    $todos = $u['rol'] === 'VENDEDOR' ? $r['clientes'] : array_merge($r['clientes'], $r['supermercados'], $r['distribuidores']);
    foreach ($todos as $c) {
        $fs = array_values(array_filter($c['facturas'], fn($f) => $f['saldo'] > 0 && ($u['rol'] !== 'VENDEDOR' || $f['vendedor'] === $u['usuario'])));
        if (!$fs) continue;
        usort($fs, fn($a, $b) => strcmp((string)$a['fecha'], (string)$b['fecha']));
        $out[] = ['clave' => $c['clave'], 'cliente' => $c['cliente'], 'rut' => $c['rut'], 'condicion' => $c['condicion'], 'supermercado' => !empty($c['supermercado']), 'distribuidor' => !empty($c['distribuidor']),
            'deuda' => array_sum(array_column($fs, 'saldo')),
            'facturas' => array_map(fn($f) => ['folio_key' => $f['folio_key'], 'tipo' => $f['tipo'], 'folio' => $f['folio'], 'fecha' => $f['fecha'], 'saldo' => $f['saldo'], 'total' => $f['credito'],
                'dias' => $f['dias'], 'vendedor' => $f['vendedorNombre'], 'cheque' => !empty($f['cheque']), 'venc' => ($f['fecha'] !== '' && $c['condicion']) ? suma_dias($f['fecha'], (int)$c['condicion']) : ''], $fs)];
    }
    usort($out, fn($a, $b) => strcmp(norm_txt($a['cliente']), norm_txt($b['cliente'])));
    return ['hoy' => $r['hoy'], 'clientes' => $out];
}

/* ---------- depósitos de efectivo ---------- */
function incluido_dep(array $d, array $folios, array $cobranzas): float {
    $f = lista_ids($d['folios']); $c = lista_ids($d['cobranzas']); $t = 0.0;
    foreach ($folios as $x) if (in_array($x['key'], $f, true)) $t += $x['efectivo'];
    foreach ($cobranzas as $x) if (in_array($x['key'], $c, true)) $t += $x['efectivo'];
    return $t;
}

/** Efectivo del día de un vendedor (folios y cobranza) y los depósitos ya registrados. */
function efectivoParaDepositar($token, $fecha = '', $vendedor = '') {
    $u = auth($token, ['VENDEDOR', 'RENDICION', 'SUPERVISOR']);
    $v = $u['rol'] === 'VENDEDOR' ? $u['usuario'] : (string)$vendedor; $fecha = (string)$fecha;
    $deps = array_values(array_filter(por_fecha('DEPOSITOS', $fecha), fn($d) => $d['vendedor'] === $v));
    $enDep = []; foreach ($deps as $d) { foreach (lista_ids($d['folios']) as $k) $enDep[$k] = $d['id']; foreach (lista_ids($d['cobranzas']) as $k) $enDep['C:' . $k] = $d['id']; }
    $folios = [];
    foreach (docs_del_dia($fecha, $v) as $d) {
        $ef = 0.0; foreach ($d['pagos'] as $p) if ($p['forma'] === 'EFECTIVO') $ef += $p['monto'];
        if ($ef > 0) $folios[] = ['key' => $d['folio_key'], 'folio' => $d['folio'], 'cliente' => $d['cliente'], 'efectivo' => $ef, 'deposito' => $enDep[$d['folio_key']] ?? ''];
    }
    $cobranzas = [];
    foreach (por_fecha('COBRANZA', $fecha) as $c) if ($c['vendedor'] === $v && $c['forma'] === 'EFECTIVO')
        $cobranzas[] = ['key' => $c['id'], 'folio' => $c['folio'], 'cliente' => $c['cliente'], 'efectivo' => num($c['monto']), 'deposito' => $enDep['C:' . $c['id']] ?? ''];
    $gastos = 0.0; foreach (por_fecha('GASTOS', $fecha) as $g) if ($g['responsable'] === $v) $gastos += num($g['monto']);
    $efV = array_sum(array_column($folios, 'efectivo')); $efC = array_sum(array_column($cobranzas, 'efectivo'));
    $depositado = array_sum(array_map(fn($d) => num($d['monto']), $deps));
    $dev = 0; foreach (por_fecha('DEVOLUCIONES', $fecha) as $x) if ($x['origen'] === $v) $dev += dev_resta($x);
    return ['vendedor' => $v, 'estadoDia' => estado_dia($fecha), 'folios' => $folios, 'cobranzas' => $cobranzas,
        'resumen' => ['efectivoVentas' => $efV, 'efectivoCobranza' => $efC, 'gastos' => $gastos, 'devoluciones' => $dev, 'disponible' => $efV + $efC - $dev - $gastos, 'depositado' => $depositado, 'saldo' => $efV + $efC - $dev - $gastos - $depositado],
        'depositos' => array_map(fn($d) => ['id' => $d['id'], 'por' => nom_usuario($d['registrado_por']), 'banco' => $d['banco'], 'monto' => num($d['monto']), 'referencia' => $d['referencia'],
            'folios' => lista_ids($d['folios']), 'cobranzas' => lista_ids($d['cobranzas']), 'incluido' => incluido_dep($d, $folios, $cobranzas), 'adjuntos' => adjuntos_de($d)], $deps)];
}

function guardarDeposito($token, $fecha = '', $dep = []) {
    $u = auth($token, ['VENDEDOR', 'RENDICION', 'SUPERVISOR']);
    $dep = (array)$dep; asegurar_abierta((string)$fecha, $u['rol'] === 'VENDEDOR' ? $u['usuario'] : (string)($dep['vendedor'] ?? ''));
    $v = $u['rol'] === 'VENDEDOR' ? $u['usuario'] : (string)($dep['vendedor'] ?? '');
    if ($v === '') falla('Elige el vendedor.');
    if (!in_array($dep['banco'] ?? '', BANCOS_EMPRESA, true)) falla('Elige el banco del depósito.');
    if (num($dep['monto'] ?? 0) <= 0) falla('Ingresa el monto depositado.');
    return con_candado(function () use ($u, $fecha, $dep, $v) {
        $ocupados = [];
        foreach (por_fecha('DEPOSITOS', (string)$fecha) as $d) if ($d['vendedor'] === $v) { foreach (lista_ids($d['folios']) as $k) $ocupados[$k] = 1; foreach (lista_ids($d['cobranzas']) as $k) $ocupados['C:' . $k] = 1; }
        $rep = array_merge(array_filter((array)($dep['folios'] ?? []), fn($k) => isset($ocupados[$k])), array_filter((array)($dep['cobranzas'] ?? []), fn($k) => isset($ocupados['C:' . $k])));
        if ($rep) falla('Algunos folios ya están en otro depósito: ' . implode(', ', $rep));
        $o = ['id' => uid(), 'fecha' => (string)$fecha, 'vendedor' => $v, 'banco' => $dep['banco'], 'monto' => num($dep['monto']), 'referencia' => $dep['referencia'] ?? '',
            'folios' => implode(',', (array)($dep['folios'] ?? [])), 'cobranzas' => implode(',', (array)($dep['cobranzas'] ?? [])), 'obs' => $dep['obs'] ?? '', 'registrado_por' => $u['usuario'], 'registrado' => ahora()];
        agregar('DEPOSITOS', [$o]); return $o;
    });
}

function borrarDeposito($token, $id = '') {
    $u = auth($token, ['VENDEDOR', 'RENDICION', 'SUPERVISOR']);
    return con_candado(function () use ($u, $id) {
        $d = null; foreach (leer('DEPOSITOS') as $x) if ((string)$x['id'] === (string)$id) { $d = $x; break; }
        if (!$d) return true;
        asegurar_abierta($d['fecha'], (string)($d['vendedor'] ?? ''));
        if ($u['rol'] === 'VENDEDOR' && $d['vendedor'] !== $u['usuario']) falla('Solo puedes borrar tus depósitos.');
        papelera_guardar($u, 'DEPOSITOS', $d); borrar('DEPOSITOS', [$d['_row']]); return true;
    });
}
