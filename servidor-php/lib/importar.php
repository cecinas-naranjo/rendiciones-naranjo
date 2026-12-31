<?php
// Bloque 1 de la etapa 2: importar Mi DTE y ver los folios del día. Port de importarDTE, importarDetalle, listarTerminales,
// asignarTerminal, misDocumentos y ayudantes de APPS_SCRIPT.js.

function asegurar_supermercados(): void {
    $vs = vendedores(); $tiene = null; $viejo = null; $existe = null;
    foreach ($vs as $v) { foreach (explode(',', (string)$v['terminales']) as $t) if (strtoupper(trim($t)) === 'SUPERMERCADO') $tiene = $v;
        if ($v['usuario'] === 'DISTRIBUIDOR') $viejo = $v; }
    foreach (leer('USUARIOS') as $u) if ($u['usuario'] === 'SUPERMERCADOS') $existe = $u;
    if ($tiene) { if ($tiene['usuario'] === 'DISTRIBUIDOR' && $tiene['nombre'] !== 'Supermercados') { $tiene['nombre'] = 'Supermercados'; actualizar('USUARIOS', $tiene['_row'], $tiene); } return; }
    if ($existe) return;
    agregar('USUARIOS', [['usuario' => 'SUPERMERCADOS', 'nombre' => 'Supermercados', 'rol' => 'VENDEDOR', 'terminales' => 'SUPERMERCADO', 'activo' => 'TRUE', 'cambiar_clave' => 'TRUE', 'intentos' => 0]]);
}
function asignar_supermercados_antiguos(): void {
    $dueno = mapa_terminales()['SUPERMERCADO'] ?? ''; if ($dueno === '') return;
    foreach (['DOCUMENTOS', 'VENTAS_DETALLE'] as $t) foreach (consultar($t, ['terminal' => 'SUPERMERCADO']) as $r)
        if ($r['vendedor'] === '') cambiar($t, $r['_row'], ['vendedor' => $dueno]);
}
/** Cambios de terminal válidos solo para UN día: {"AAAA-MM-DD|TERMINAL": usuario}. No tocan USUARIOS ni otros días. */
function terminal_dia_mapa(): array { return json_decode((string)config_leer('TERMINAL_DIA'), true) ?: []; }
function vend_de_terminal(array $term, string $terminal, string $fecha): string {
    static $ov = null; if ($ov === null) $ov = terminal_dia_mapa();
    return $ov[$fecha . '|' . $terminal] ?? ($term[$terminal] ?? '');
}
function fechas_cerradas(): array { $c = []; foreach (consultar('RENDICIONES', ['estado' => 'CERRADA']) as $r) $c[$r['fecha']] = 1; return $c; }
/** Documentos y líneas sin vendedor cuyo terminal ya tiene dueño (días no cerrados). */
function reasignar_sin_vendedor(): int {
    $term = mapa_terminales(); if (!$term) return 0; $cer = fechas_cerradas(); $n = 0;
    foreach (['DOCUMENTOS', 'VENTAS_DETALLE'] as $t) foreach (consultar($t, ['vendedor' => '']) as $r) {
        $dueno = vend_de_terminal($term, strtoupper(trim($r['terminal'])), (string)$r['fecha']);
        if ($dueno !== '' && empty($cer[$r['fecha']])) { cambiar($t, $r['_row'], ['vendedor' => $dueno]); if ($t === 'DOCUMENTOS') $n++; }
    }
    return $n;
}
function reasignarSinVendedor($token) { auth($token, ['RENDICION','SUPERVISOR']); return con_candado(fn() => ['asignados' => reasignar_sin_vendedor()]); }

function actualizar_clientes(array $docs): void {
    $ex = []; foreach (leer('CLIENTES') as $c) $ex[rut_norm($c['rut'])] = $c;
    usort($docs, fn($a, $b) => strcmp((string)$a['fecha'], (string)$b['fecha']));
    $nuevos = []; $cambios = []; $ahora = ahora();
    foreach ($docs as $d) {
        $k = rut_norm($d['rut'] ?? ''); $nom = trim((string)($d['cliente'] ?? '')); if (strlen($k) < 7 || $nom === '') continue;
        if (!isset($ex[$k])) { $o = ['rut' => rut_fmt($k), 'razon_social' => $nom, 'condicion' => '', 'vendedor' => '', 'alias' => '', 'actualizado' => $ahora]; $nuevos[] = $o; $ex[$k] = $o; }
        elseif ($ex[$k]['razon_social'] !== $nom) { $ex[$k]['razon_social'] = $nom; $ex[$k]['actualizado'] = $ahora; if (!empty($ex[$k]['_row'])) $cambios[$ex[$k]['_row']] = $ex[$k]; }
    }
    foreach (array_slice($cambios, 0, 60, true) as $row => $c) actualizar('CLIENTES', (int)$row, $c);
    agregar('CLIENTES', $nuevos);
}
/** Cruza los folios adelantados con lo recién importado. */
function cruzar_adelantos(): array { return cruzar_adelantos_real(); }

function importarDTE($token, $filas = []) {
    auth($token, ['RENDICION','SUPERVISOR']);
    return con_candado(function () use ($filas) {
        asegurar_supermercados(); asignar_supermercados_antiguos(); reasignar_sin_vendedor();
        $term = mapa_terminales(); $existentes = [];
        foreach (leer('DOCUMENTOS') as $d) $existentes[$d['folio_key']] = $d;
        $nuevos = []; $guias = 0; $repetidos = 0; $corregidos = 0; $sinVend = 0; $porVend = []; $sinAsignar = []; $fechas = [];
        foreach ((array)$filas as $f) {
            $tipo = trim((string)($f['Documento'] ?? '')); $folio = trim((string)($f['Folio'] ?? ''));
            if ($tipo === '' || $folio === '') continue;
            if (es_guia($tipo)) { $guias++; continue; }
            $key = folio_key($tipo, $folio);
            if (isset($existentes[$key])) {
                $e = $existentes[$key]; $nf = norm_fecha($f['Fecha'] ?? '');
                if (!es_nc($tipo) && $e['estado'] !== 'DETALLADO' && $nf !== '' && $e['fecha'] !== $nf && !empty($e['_row'])) {
                    cambiar('DOCUMENTOS', $e['_row'], ['fecha' => $nf]); $existentes[$key]['fecha'] = $nf; $corregidos++; $fechas[$nf] = 1;
                } else $repetidos++;
                continue;
            }
            $terminal = strtoupper(trim((string)($f['Emitido en'] ?? '')));
            $vend = vend_de_terminal($term, $terminal, norm_fecha($f['Fecha'] ?? ''));
            if ($vend === '') { $sinVend++; $sinAsignar[$terminal] = 1; }
            $fecha = norm_fecha($f['Fecha'] ?? ''); $fechas[$fecha] = 1;
            $porVend[$vend === '' ? '(sin vendedor)' : $vend] = ($porVend[$vend === '' ? '(sin vendedor)' : $vend] ?? 0) + 1;
            $doc = ['folio_key' => $key, 'fecha' => $fecha, 'tipo' => $tipo, 'folio' => $folio, 'rut' => trim((string)($f['RUT'] ?? '')) ?: 'Datos RUT',
                'cliente' => trim((string)($f['Nombre Cliente'] ?? '')), 'total' => num($f['Total'] ?? 0), 'condicion_dte' => (string)($f['Condicion'] ?? ''),
                'terminal' => $terminal, 'vendedor' => $vend, 'estado' => 'PENDIENTE', 'importado' => ahora()];
            $nuevos[] = $doc; $existentes[$key] = $doc;
        }
        agregar('DOCUMENTOS', $nuevos);
        actualizar_clientes($nuevos);
        $ad = ['aplicados' => 0, 'revisar' => 0];
        try { $ad = cruzar_adelantos(); } catch (Throwable $e) { error_log('[cruzar_adelantos] ' . $e); }
        $fs = array_keys($fechas); sort($fs);
        return ['adelantos' => $ad, 'importados' => count($nuevos), 'corregidos' => $corregidos, 'guias' => $guias, 'repetidos' => $repetidos,
            'sinVendedor' => $sinVend, 'porVendedor' => (object)$porVend, 'terminalesSinAsignar' => array_values(array_keys($sinAsignar)), 'fechas' => $fs];
    });
}

function importarDetalle($token, $filas = []) {
    auth($token, ['RENDICION','SUPERVISOR']);
    return con_candado(function () use ($filas) {
        asegurar_supermercados(); $term = mapa_terminales();
        $fks = []; foreach ((array)$filas as $f) { $t = trim((string)($f['Nombre'] ?? '')); $fo = trim((string)($f['Folio'] ?? '')); if ($t !== '' && $fo !== '') $fks[folio_key($t, $fo)] = 1; }
        $yaHay = []; $docsEx = [];
        if ($fks) {
            foreach (array_chunk(array_keys($fks), 400) as $ch) {
                $st = pdo()->prepare('SELECT * FROM VENTAS_DETALLE WHERE folio_key IN (' . implode(',', array_fill(0, count($ch), '?')) . ')'); $st->execute($ch);
                foreach ($st->fetchAll() as $r) { $o = fila_a_obj('VENTAS_DETALLE', $r); $yaHay[$o['folio_key']][] = $o; }
                $st = pdo()->prepare('SELECT * FROM DOCUMENTOS WHERE folio_key IN (' . implode(',', array_fill(0, count($ch), '?')) . ')'); $st->execute($ch);
                foreach ($st->fetchAll() as $r) { $o = fila_a_obj('DOCUMENTOS', $r); $docsEx[$o['folio_key']] = $o; }
            }
        }
        $porCodigo = []; $porNombre = [];
        foreach (leer_productos() as $p) { $porCodigo[code_key($p['codigo'])] = $p; $porNombre[norm_txt($p['nombre'])] = $p; }
        $nuevos = []; $nuevosProd = []; $fechas = []; $sinTerminal = []; $movidos = []; $contador = [];
        $lineas = 0; $guias = 0; $omitidas = 0; $corregidas = 0;
        foreach ((array)$filas as $f) {
            $tipo = trim((string)($f['Nombre'] ?? '')); $folio = trim((string)($f['Folio'] ?? '')); $desc = trim((string)($f['Descripcion'] ?? ''));
            if ($tipo === '' || $folio === '' || $desc === '') continue;
            $fk = folio_key($tipo, $folio);
            if (isset($yaHay[$fk])) {
                $nf = norm_fecha($f['Fecha'] ?? ''); $de = $docsEx[$fk] ?? null;
                if (empty($movidos[$fk]) && $nf !== '' && !es_nc($tipo) && (!$de || $de['estado'] !== 'DETALLADO')) {
                    $dif = false; foreach ($yaHay[$fk] as $r) if ($r['fecha'] !== $nf) $dif = true;
                    if ($dif) { $movidos[$fk] = 1; foreach ($yaHay[$fk] as $r) cambiar('VENTAS_DETALLE', $r['_row'], ['fecha' => $nf]); $corregidas++; $fechas[$nf] = 1; }
                }
                $omitidas++; continue;
            }
            $codigo = code_key($f['Codigo'] ?? ''); $p = $porCodigo[$codigo] ?? null;
            if (!$p) {
                $pn = $porNombre[norm_txt($desc)] ?? null;
                if ($pn && substr((string)$pn['codigo'], 0, 1) === '?') {
                    unset($porCodigo[code_key($pn['codigo'])]); $pn['codigo'] = $codigo; $porCodigo[$codigo] = $pn;
                    actualizar('PRODUCTOS', $pn['_row'], $pn); $p = $pn;
                } elseif (!isset($nuevosProd[$codigo])) {
                    $nuevosProd[$codigo] = ['codigo' => $codigo, 'nombre' => $desc, 'categoria' => 'REVISAR', 'unidad' => 'KG', 'precio' => num($f['Precio'] ?? 0), 'orden' => 999, 'activo' => 'FALSE'];
                }
            }
            $terminal = strtoupper(trim((string)($f['Equipo'] ?? ''))); $vend = vend_de_terminal($term, $terminal, norm_fecha($f['Fecha'] ?? ''));
            $g = es_guia($tipo);
            if ($vend === '' && !$g) $sinTerminal[$terminal] = 1;
            $fecha = norm_fecha($f['Fecha'] ?? ''); $fechas[$fecha] = 1;
            $contador[$fk] = ($contador[$fk] ?? 0) + 1; $g ? $guias++ : $lineas++;
            $nuevos[] = ['linea_key' => $fk . '#' . $contador[$fk], 'fecha' => $fecha, 'folio_key' => $fk, 'tipo' => $tipo, 'folio' => $folio, 'codigo' => $codigo,
                'producto' => $p ? $p['nombre'] : $desc, 'cantidad' => num($f['Cantidad'] ?? 0), 'precio' => num($f['Precio'] ?? 0), 'total' => round(num($f['TOTAL'] ?? 0)),
                'neto' => round(num($f['NETO'] ?? 0)), 'terminal' => $terminal, 'vendedor' => $vend, 'categoria' => trim((string)($f['PRODUCTOS'] ?? '')),
                'pago' => trim((string)($f['Pago'] ?? '')), 'es_guia' => $g ? 'TRUE' : 'FALSE', 'importado' => ahora()];
        }
        agregar('VENTAS_DETALLE', $nuevos);
        agregar('PRODUCTOS', array_values($nuevosProd));
        $fs = array_keys($fechas); sort($fs);
        return ['lineas' => $lineas, 'guias' => $guias, 'omitidas' => $omitidas, 'corregidas' => $corregidas, 'productosNuevos' => array_values(array_map(fn($p) => $p['nombre'], $nuevosProd)),
            'terminalesSinAsignar' => array_keys($sinTerminal), 'fechas' => $fs];
    });
}

function listarTerminales($token, $fechas = []) {
    auth($token, ['RENDICION','SUPERVISOR']);
    $fs = array_slice(array_values(array_filter(array_map('strval', (array)$fechas), fn($f) => preg_match('/^\d{4}-\d{2}-\d{2}$/', $f))), 0, 7);
    $term = mapa_terminales(); $vistos = []; $porFecha = [];
    $sumar = function ($t, $f, $n) use (&$vistos, &$porFecha) { $vistos[$t] = ($vistos[$t] ?? 0) + $n; if ($f !== '') $porFecha[$t][$f] = ($porFecha[$t][$f] ?? 0) + $n; };
    if (!$fs) { $st = pdo()->query("SELECT terminal, COUNT(*) n FROM DOCUMENTOS WHERE terminal <> '' GROUP BY terminal"); foreach ($st as $r) $sumar($r['terminal'], '', (int)$r['n']); }
    else {
        $st = pdo()->prepare('SELECT terminal, fecha, COUNT(*) n FROM DOCUMENTOS WHERE terminal <> \'\' AND fecha IN (' . implode(',', array_fill(0, count($fs), '?')) . ') GROUP BY terminal, fecha'); $st->execute($fs);
        foreach ($st->fetchAll() as $r) $sumar($r['terminal'], $r['fecha'], (int)$r['n']);
        foreach (pdo()->query("SELECT DISTINCT terminal FROM DOCUMENTOS WHERE terminal <> ''") as $r) if (!isset($vistos[$r['terminal']])) $vistos[$r['terminal']] = 0;
    }
    foreach (pdo()->query("SELECT DISTINCT terminal FROM VENTAS_DETALLE WHERE terminal <> ''") as $r) if (!isset($vistos[$r['terminal']])) $vistos[$r['terminal']] = 0;
    foreach ($term as $t => $_) if (!isset($vistos[$t])) $vistos[$t] = 0;
    ksort($vistos); $out = []; $ov = terminal_dia_mapa(); $solo = [];
    foreach ($vistos as $t => $n) { $solo[$t] = []; foreach ($fs as $f) if (isset($ov[$f . '|' . $t])) $solo[$t][$f] = $ov[$f . '|' . $t]; }
    foreach ($vistos as $t => $n) $out[] = ['terminal' => (string)$t, 'vendedor' => $term[$t] ?? '', 'documentos' => $n, 'porFecha' => (object)($porFecha[$t] ?? []), 'soloDia' => (object)$solo[$t]];
    return $out;
}

function asignarTerminal($token, $terminal = '', $vendedor = '') {
    auth($token, ['RENDICION','SUPERVISOR']);
    $terminal = strtoupper(trim((string)$terminal));
    return con_candado(function () use ($terminal, $vendedor) {
        foreach (leer('USUARIOS') as $u) {
            $lista = array_values(array_filter(array_map(fn($x) => strtoupper(trim($x)), explode(',', (string)$u['terminales'])), 'strlen'));
            $tiene = in_array($terminal, $lista, true);
            if ($u['usuario'] === $vendedor && !$tiene) $lista[] = $terminal;
            elseif ($u['usuario'] !== $vendedor && $tiene) $lista = array_values(array_diff($lista, [$terminal]));
            else continue;
            cambiar('USUARIOS', $u['_row'], ['terminales' => implode(',', $lista)]);
        }
        $cer = fechas_cerradas(); $n = 0;
        foreach (['DOCUMENTOS', 'VENTAS_DETALLE'] as $t) foreach (consultar($t, ['terminal' => $terminal]) as $d)
            if (empty($cer[$d['fecha']]) && $d['vendedor'] !== $vendedor) { cambiar($t, $d['_row'], ['vendedor' => $vendedor]); if ($t === 'DOCUMENTOS') $n++; }
        return ['documentosReasignados' => $n];
    });
}

/* ---------- folios del día ---------- */
function docs_del_dia(string $fecha, string $vendedor = ''): array {
    $pagos = por_fecha('PAGOS', $fecha); $descs = por_fecha('DESCUENTOS', $fecha);
    $nombres = []; foreach (leer('USUARIOS') as $u) $nombres[$u['usuario']] = $u['nombre'];
    $anuls = anulaciones_de($fecha);
    $ncOcultas = []; foreach ($anuls as $a) if ($a['estado'] === 'APROBADA' && $a['nc_folio'] !== '') $ncOcultas[(string)$a['nc_folio']] = 1;
    $out = [];
    foreach (por_fecha('DOCUMENTOS', $fecha) as $d) {
        $vr = vendedor_rend($d); if ($vr !== $d['vendedor']) $d['vendedor'] = $vr;
        if (no_rend($d['vendedor'])) continue;
        if ($vendedor !== '' && $d['vendedor'] !== $vendedor) continue;
        $fn = ltrim(preg_replace('/\D/', '', (string)$d['folio']), '0');
        if ($fn !== '' && isset($ncOcultas[$fn]) && es_nc($d['tipo'])) continue;
        $k = $d['folio_key'];
        $p = array_values(array_filter($pagos, fn($x) => $x['folio_key'] === $k));
        $ds = array_values(array_filter($descs, fn($x) => $x['folio_key'] === $k));
        $as = array_values(array_filter($anuls, fn($x) => $x['folio_key'] === $k));
        $apr = array_values(array_filter($as, fn($x) => $x['estado'] === 'APROBADA'));
        $ncAprob = array_sum(array_map(fn($x) => round(num($x['monto'])), $apr));
        $descAprob = array_sum(array_map(fn($x) => num($x['monto']), array_filter($ds, fn($x) => $x['estado'] === 'APROBADO'))) + $ncAprob;
        $completo = $ncAprob > 0 && round(num($d['total']) - $descAprob) <= 0;
        $esNc = es_nc($d['tipo']);   // v486: una nota de crédito de Mi DTE no lleva pago que detallar
        $pg = $completo ? [] : $p;
        $pagado = array_sum(array_map(fn($x) => num($x['monto']), $pg));
        $desc = array_map(fn($x) => ['id' => $x['id'], 'monto' => num($x['monto']), 'motivo' => $x['motivo'], 'estado' => $x['estado'], 'autorizado_por' => $x['autorizado_por']], $ds);
        foreach ($apr as $x) $desc[] = ['id' => $x['id'], 'monto' => round(num($x['monto'])), 'motivo' => ($x['modo'] === 'COMPLETO' ? 'Anulación completa' : 'Nota de crédito parcial') . ($x['motivo'] !== '' ? ': ' . $x['motivo'] : ''), 'estado' => 'APROBADO', 'autorizado_por' => $x['resuelto_por'], 'nc' => true];
        $out[] = [
            'folio_key' => $k, 'fecha' => $d['fecha'], 'tipo' => $d['tipo'], 'folio' => $d['folio'], 'cliente' => $d['cliente'], 'rut' => $d['rut'], 'total' => num($d['total']),
            'condicion_dte' => $d['condicion_dte'], 'terminal' => $d['terminal'], 'vendedor' => $d['vendedor'], 'estado' => ($completo || $esNc) ? 'DETALLADO' : $d['estado'], 'esNC' => $esNc, 'destinoManual' => (folio_destino_mapa()[$k][0] ?? ''),
            'pagos' => array_map(fn($x) => ['forma' => $x['forma'], 'banco' => $x['banco'], 'monto' => num($x['monto']), 'referencia' => $x['referencia'],
                'cheque_numero' => $x['cheque_numero'] ?? '', 'cheque_fecha' => $x['cheque_fecha'] ?? '', 'cheque_titular' => $x['cheque_titular'] ?? ''], $pg),
            'descuentos' => $desc,
            'anulaciones' => array_map(fn($x) => ['id' => $x['id'], 'modo' => $x['modo'], 'monto' => round(num($x['monto'])), 'estado' => $x['estado']], $as),
            'ncAprob' => $ncAprob, 'anulado' => $completo, 'pagado' => $pagado, 'descAprob' => $descAprob, 'diferencia' => $esNc ? 0 : num($d['total']) - $pagado - $descAprob,
            'detalladoPor' => ($p && $p[0]['registrado_por'] !== '' && $p[0]['registrado_por'] !== $d['vendedor']) ? ($nombres[$p[0]['registrado_por']] ?? $p[0]['registrado_por']) : '',
        ];
    }
    return $out;
}
function misDocumentos($token, $fecha = null, $vendedor = '') {
    $u = auth($token);
    $v = $u['rol'] === 'VENDEDOR' ? $u['usuario'] : (string)$vendedor;
    $fecha = $fecha ?: hoy();
    return ['estadoDia' => estado_dia($fecha), 'docs' => docs_del_dia($fecha, $v)];
}

/** Cambia el dueño de un terminal solo para ese día (vendedor '' = quitar el cambio y volver al dueño de siempre). */
function asignarTerminalDia($token, $terminal = '', $fecha = '', $vendedor = '') {
    auth($token, ['RENDICION','SUPERVISOR']);
    $terminal = strtoupper(trim((string)$terminal)); $fecha = (string)$fecha;
    if ($terminal === '' || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $fecha)) falla('Falta el terminal o el día.');
    return con_candado(function () use ($terminal, $fecha, $vendedor) {
        if (!empty(fechas_cerradas()[$fecha])) falla('Ese día ya está cerrado. Pide que lo reabran para cambiarlo.');
        $term = mapa_terminales(); $mapa = terminal_dia_mapa(); $k = $fecha . '|' . $terminal;
        if ($vendedor === '' || $vendedor === null) { unset($mapa[$k]); $destino = $term[$terminal] ?? ''; }
        else {
            $ok = false; foreach (vendedores() as $v) if ($v['usuario'] === $vendedor) $ok = true;
            if (!$ok) falla('Vendedor no válido.');
            if (($term[$terminal] ?? '') === $vendedor) unset($mapa[$k]); else $mapa[$k] = $vendedor;
            $destino = $vendedor;
        }
        config_guardar('TERMINAL_DIA', json_encode($mapa, JSON_UNESCAPED_UNICODE));
        $n = 0;
        foreach (['DOCUMENTOS', 'VENTAS_DETALLE'] as $t) foreach (consultar($t, ['terminal' => $terminal, 'fecha' => $fecha]) as $d)
            if ($d['vendedor'] !== $destino) { cambiar($t, $d['_row'], ['vendedor' => $destino]); if ($t === 'DOCUMENTOS') $n++; }
        return ['documentosReasignados' => $n];
    });
}
