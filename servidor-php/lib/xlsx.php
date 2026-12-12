<?php
// Escritor mínimo de archivos .xlsx (sin librerías externas: usa ZipArchive). Soporta texto, números, fórmulas, estilos, combinar celdas y anchos.

function xl_col(int $n): string { $s = ''; while ($n > 0) { $m = ($n - 1) % 26; $s = chr(65 + $m) . $s; $n = intdiv($n - 1, 26); } return $s; }
function xl_esc($t): string { return htmlspecialchars(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', (string)$t), ENT_XML1 | ENT_QUOTES, 'UTF-8'); }

class XlsxLibro {
    public array $hojas = [];
    private array $fuentes = [], $rellenos = [], $bordes = [], $formatos = [], $xfs = [];
    public function __construct() {
        $this->fuentes[] = ['size' => 10, 'bold' => false, 'italic' => false, 'color' => '000000'];
        $this->rellenos = [null, 'gray125'];
        $this->bordes[] = null;
        $this->xfs[] = ['f' => 0, 'r' => 0, 'b' => 0, 'n' => 0, 'wrap' => false, 'v' => '', 'h' => ''];
    }
    private function idx(array &$lista, $v): int { $k = array_search($v, $lista, true); if ($k === false) { $lista[] = $v; $k = count($lista) - 1; } return $k; }
    /** spec: bold, italic, size, color (RRGGBB), bg (RRGGBB), border ('all'|'top'), fmt (formato numérico), wrap, valign, halign */
    public function estilo(array $s): int {
        if (!$s) return 0;
        $f = $this->idx($this->fuentes, ['size' => $s['size'] ?? 10, 'bold' => !empty($s['bold']), 'italic' => !empty($s['italic']), 'color' => $s['color'] ?? '000000']);
        $r = isset($s['bg']) ? $this->idx($this->rellenos, $s['bg']) : 0;
        $b = isset($s['border']) ? $this->idx($this->bordes, $s['border']) : 0;
        $n = isset($s['fmt']) ? $this->idx($this->formatos, $s['fmt']) + 1 : 0;
        $xf = ['f' => $f, 'r' => $r, 'b' => $b, 'n' => $n, 'wrap' => !empty($s['wrap']), 'v' => $s['valign'] ?? '', 'h' => $s['halign'] ?? ''];
        return $this->idx($this->xfs, $xf);
    }
    /** $celdas: [fila(1..)][col(1..)] => [valor, idEstilo] ; $merges: ['A1:C1'] ; $anchos: px por columna */
    public function hoja(string $nombre, array $celdas, array $merges, array $anchos): void {
        $nombre = trim(preg_replace('/[\[\]:*?\/\\\\]/', ' ', $nombre)); $nombre = mb_substr($nombre === '' ? 'Hoja' : $nombre, 0, 31);
        $base = $nombre; $i = 2; $usados = array_map('mb_strtolower', array_column($this->hojas, 'nombre'));
        while (in_array(mb_strtolower($nombre), $usados, true)) { $nombre = mb_substr($base, 0, 28) . ' ' . $i++; }
        $this->hojas[] = ['nombre' => $nombre, 'celdas' => $celdas, 'merges' => $merges, 'anchos' => $anchos];
    }
    private function stylesXml(): string {
        $x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
        $x .= '<numFmts count="' . count($this->formatos) . '">'; foreach ($this->formatos as $i => $f) $x .= '<numFmt numFmtId="' . (164 + $i) . '" formatCode="' . xl_esc($f) . '"/>'; $x .= '</numFmts>';
        $x .= '<fonts count="' . count($this->fuentes) . '">';
        foreach ($this->fuentes as $f) $x .= '<font>' . ($f['bold'] ? '<b/>' : '') . ($f['italic'] ? '<i/>' : '') . '<sz val="' . $f['size'] . '"/><color rgb="FF' . $f['color'] . '"/><name val="Calibri"/></font>';
        $x .= '</fonts><fills count="' . count($this->rellenos) . '">';
        foreach ($this->rellenos as $r) { if ($r === null) $x .= '<fill><patternFill patternType="none"/></fill>'; elseif ($r === 'gray125') $x .= '<fill><patternFill patternType="gray125"/></fill>'; else $x .= '<fill><patternFill patternType="solid"><fgColor rgb="FF' . $r . '"/><bgColor indexed="64"/></patternFill></fill>'; }
        $x .= '</fills><borders count="' . count($this->bordes) . '">';
        foreach ($this->bordes as $b) {
            if ($b === null) { $x .= '<border><left/><right/><top/><bottom/><diagonal/></border>'; continue; }
            $l = '<%s style="thin"><color rgb="FFA6A6A6"/></%s>'; $t = '<top style="thin"><color rgb="FF595959"/></top>';
            if ($b === 'top') $x .= '<border><left/><right/>' . $t . '<bottom/><diagonal/></border>';
            else $x .= '<border>' . sprintf($l, 'left', 'left') . sprintf($l, 'right', 'right') . sprintf($l, 'top', 'top') . sprintf($l, 'bottom', 'bottom') . '<diagonal/></border>';
        }
        $x .= '</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' . count($this->xfs) . '">';
        foreach ($this->xfs as $xf) {
            $nf = $xf['n'] ? 163 + $xf['n'] : 0;
            $al = ($xf['wrap'] || $xf['v'] || $xf['h']) ? '<alignment' . ($xf['wrap'] ? ' wrapText="1"' : '') . ($xf['v'] ? ' vertical="' . ($xf['v'] === 'middle' ? 'center' : $xf['v']) . '"' : '') . ($xf['h'] ? ' horizontal="' . $xf['h'] . '"' : '') . '/>' : '';
            $x .= '<xf numFmtId="' . $nf . '" fontId="' . $xf['f'] . '" fillId="' . $xf['r'] . '" borderId="' . $xf['b'] . '" xfId="0" applyFont="1" applyFill="1" applyBorder="1"' . ($nf ? ' applyNumberFormat="1"' : '') . ($al ? ' applyAlignment="1">' . $al . '</xf>' : '/>');
        }
        return $x . '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    }

    /* ---- Resultado guardado de cada fórmula (para vista protegida, correo y celular) ---- */
    private array $memo = [];
    private function celdaVal(array &$h, int $hi, string $col, int $fila) {
        $k = $hi . '|' . $col . $fila; if (array_key_exists($k, $this->memo)) return $this->memo[$k];
        $this->memo[$k] = 0; // corta ciclos
        $ci = 0; foreach (str_split($col) as $ch) $ci = $ci * 26 + (ord($ch) - 64);
        $v = $h['celdas'][$fila][$ci][0] ?? '';
        if (is_string($v) && $v !== '' && $v[0] === '=') $v = $this->evalF($h, $hi, substr($v, 1));
        return $this->memo[$k] = $v;
    }
    private function evalF(array &$h, int $hi, string $f) {
        $t = []; $n = strlen($f);
        for ($i = 0; $i < $n;) {
            $c = $f[$i];
            if (ctype_space($c)) { $i++; continue; }
            if ($c === '"') { $j = $i + 1; $s = ''; while ($j < $n) { if ($f[$j] === '"') { if (($f[$j + 1] ?? '') === '"') { $s .= '"'; $j += 2; continue; } break; } $s .= $f[$j++]; } $t[] = ['s', $s]; $i = $j + 1; continue; }
            if (preg_match('/\G[0-9]+(\.[0-9]+)?/', $f, $m, 0, $i)) { $t[] = ['n', (float)$m[0]]; $i += strlen($m[0]); continue; }
            if (preg_match('/\G([A-Z]+)([0-9]+):([A-Z]+)([0-9]+)/', $f, $m, 0, $i)) { $t[] = ['r', $m[1], (int)$m[2], $m[3], (int)$m[4]]; $i += strlen($m[0]); continue; }
            if (preg_match('/\G([A-Z]+)([0-9]+)(?![A-Za-z(])/', $f, $m, 0, $i)) { $t[] = ['c', $m[1], (int)$m[2]]; $i += strlen($m[0]); continue; }
            if (preg_match('/\G[A-Z]+(?=\()/', $f, $m, 0, $i)) { $t[] = ['f', $m[0]]; $i += strlen($m[0]); continue; }
            if (preg_match('/\G(<>|<=|>=|[-+*\/(),=<>])/', $f, $m, 0, $i)) { $t[] = ['o', $m[0]]; $i += strlen($m[0]); continue; }
            throw new Exception('fórmula no soportada');
        }
        $p = 0; $num = fn($v) => is_numeric($v) ? (float)$v : 0.0;
        $cmp = null; $expr = null; $suma = null; $term = null; $un = null; $atom = null;
        $atom = function () use (&$t, &$p, &$cmp, &$h, $hi, $num) {
            $k = $t[$p] ?? null; if (!$k) throw new Exception('fin');
            $p++;
            if ($k[0] === 'n' || $k[0] === 's') return $k[1];
            if ($k[0] === 'c') return $this->celdaVal($h, $hi, $k[1], $k[2]);
            if ($k[0] === 'r') { $o = []; $c0 = 0; foreach (str_split($k[1]) as $ch) $c0 = $c0 * 26 + ord($ch) - 64; $c1 = 0; foreach (str_split($k[3]) as $ch) $c1 = $c1 * 26 + ord($ch) - 64;
                for ($r = $k[2]; $r <= $k[4]; $r++) for ($c = $c0; $c <= $c1; $c++) $o[] = $this->celdaVal($h, $hi, xl_col($c), $r); return $o; }
            if ($k[0] === 'o' && $k[1] === '(') { $v = $cmp(); $p++; return $v; }
            if ($k[0] === 'f') {
                $p++; $args = [];
                if (($t[$p] ?? [])[1] === ')') $p++; else { while (true) { $args[] = $cmp(); $x = $t[$p++]; if ($x[1] === ')') break; } }
                switch ($k[1]) {
                    case 'SUM': $s = 0.0; foreach ($args as $a) foreach ((array)$a as $v) if (is_numeric($v)) $s += $v; return $s;
                    case 'ROUND': $d = (int)$num($args[1] ?? 0); $v = $num($args[0]); return round($v, $d);
                    case 'IF': return $args[0] ? ($args[1] ?? true) : ($args[2] ?? false);
                    case 'HYPERLINK': return (string)($args[1] ?? $args[0]);
                }
                throw new Exception('función no soportada');
            }
            throw new Exception('sintaxis');
        };
        $un = function () use (&$t, &$p, &$atom, &$un, $num) { $k = $t[$p] ?? null; if ($k && $k[0] === 'o' && $k[1] === '-') { $p++; return -$num($un()); } if ($k && $k[0] === 'o' && $k[1] === '+') { $p++; return $num($un()); } return $atom(); };
        $term = function () use (&$t, &$p, &$un, $num) { $a = $un(); while (($k = $t[$p] ?? null) && $k[0] === 'o' && ($k[1] === '*' || $k[1] === '/')) { $p++; $b = $un(); $a = $k[1] === '*' ? $num($a) * $num($b) : ($num($b) == 0 ? 0 : $num($a) / $num($b)); } return $a; };
        $suma = function () use (&$t, &$p, &$term, $num) { $a = $term(); while (($k = $t[$p] ?? null) && $k[0] === 'o' && ($k[1] === '+' || $k[1] === '-')) { $p++; $b = $term(); $a = $k[1] === '+' ? $num($a) + $num($b) : $num($a) - $num($b); } return $a; };
        $cmp = function () use (&$t, &$p, &$suma, $num) { $a = $suma(); $k = $t[$p] ?? null;
            if ($k && $k[0] === 'o' && in_array($k[1], ['=', '<>', '<', '>', '<=', '>='], true)) { $p++; $b = $suma();
                if (is_string($a) || is_string($b)) { $x = (string)$a; $y = (string)$b; } else { $x = $num($a); $y = $num($b); }
                return match ($k[1]) { '=' => $x == $y, '<>' => $x != $y, '<' => $x < $y, '>' => $x > $y, '<=' => $x <= $y, default => $x >= $y }; }
            return $a; };
        $r = $cmp(); if ($p < count($t)) throw new Exception('sobra');
        return $r;
    }
    private function sheetXml(array $h, int $maxFila, int $hi = 0): string {
        $x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>';
        if ($h['anchos']) { $x .= '<cols>'; foreach ($h['anchos'] as $i => $w) $x .= '<col min="' . ($i + 1) . '" max="' . ($i + 1) . '" width="' . round($w / 7, 2) . '" customWidth="1"/>'; $x .= '</cols>'; }
        $x .= '<sheetData>';
        ksort($h['celdas']);
        foreach ($h['celdas'] as $r => $fila) {
            ksort($fila); $x .= '<row r="' . $r . '">';
            foreach ($fila as $c => [$v, $s]) {
                $ref = xl_col($c) . $r; $st = $s ? ' s="' . $s . '"' : '';
                if ($v === '' || $v === null) $x .= '<c r="' . $ref . '"' . $st . '/>';
                elseif (is_int($v) || is_float($v)) $x .= '<c r="' . $ref . '"' . $st . '><v>' . (is_float($v) ? rtrim(rtrim(sprintf('%.6F', $v), '0'), '.') : $v) . '</v></c>';
                elseif ($v[0] === '=') {
                    try { $rv = $this->evalF($h, $hi, substr($v, 1)); } catch (Throwable $e) { $rv = null; }
                    if (is_bool($rv)) $rv = $rv ? 1 : 0;
                    if ($rv === null) $x .= '<c r="' . $rvef . '"' . $st . '><f>' . xl_esc(substr($v, 1)) . '</f></c>';
                    elseif (is_string($rv)) $x .= '<c r="' . $rvef . '"' . $st . ' t="str"><f>' . xl_esc(substr($v, 1)) . '</f><v>' . xl_esc($rv) . '</v></c>';
                    else $x .= '<c r="' . $rvef . '"' . $st . '><f>' . xl_esc(substr($v, 1)) . '</f><v>' . rtrim(rtrim(sprintf('%.6F', $rv), '0'), '.') . '</v></c>';
                }
                else $x .= '<c r="' . $ref . '"' . $st . ' t="inlineStr"><is><t xml:space="preserve">' . xl_esc($v) . '</t></is></c>';
            }
            $x .= '</row>';
        }
        $x .= '</sheetData>';
        if ($h['merges']) { $x .= '<mergeCells count="' . count($h['merges']) . '">'; foreach ($h['merges'] as $m) $x .= '<mergeCell ref="' . $m . '"/>'; $x .= '</mergeCells>'; }
        return $x . '</worksheet>';
    }
    /** Escribe el archivo en $ruta (crea la carpeta si falta). */
    public function guardar(string $ruta): void {
        if (!class_exists('ZipArchive')) throw new Exception('El servidor no tiene la extensión zip de PHP.');
        $dir = dirname($ruta); if (!is_dir($dir) && !@mkdir($dir, 0750, true) && !is_dir($dir)) throw new Exception('No se pudo crear la carpeta de archivos.');
        $tmp = $ruta . '.tmp' . bin2hex(random_bytes(3)); $z = new ZipArchive();
        if ($z->open($tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) throw new Exception('No se pudo crear el archivo Excel.');
        $n = count($this->hojas);
        $ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>';
        for ($i = 1; $i <= $n; $i++) $ct .= '<Override PartName="/xl/worksheets/sheet' . $i . '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
        $z->addFromString('[Content_Types].xml', $ct . '</Types>');
        $z->addFromString('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
        $wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>';
        $rel = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
        foreach ($this->hojas as $i => $h) { $k = $i + 1; $wb .= '<sheet name="' . xl_esc($h['nombre']) . '" sheetId="' . $k . '" r:id="rId' . $k . '"/>'; $rel .= '<Relationship Id="rId' . $k . '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' . $k . '.xml"/>'; }
        $rel .= '<Relationship Id="rId' . ($n + 1) . '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
        $z->addFromString('xl/workbook.xml', $wb . '</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>');
        $z->addFromString('xl/_rels/workbook.xml.rels', $rel);
        $z->addFromString('xl/styles.xml', $this->stylesXml());
        foreach ($this->hojas as $i => $h) $z->addFromString('xl/worksheets/sheet' . ($i + 1) . '.xml', $this->sheetXml($h, 0, $i));
        $z->close();
        if (!@rename($tmp, $ruta)) { @unlink($tmp); throw new Exception('No se pudo guardar el archivo Excel.'); }
    }
}
