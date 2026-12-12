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
    private function sheetXml(array $h, int $maxFila): string {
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
                elseif ($v[0] === '=') $x .= '<c r="' . $ref . '"' . $st . '><f>' . xl_esc(substr($v, 1)) . '</f></c>';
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
        foreach ($this->hojas as $i => $h) $z->addFromString('xl/worksheets/sheet' . ($i + 1) . '.xml', $this->sheetXml($h, 0));
        $z->close();
        if (!@rename($tmp, $ruta)) { @unlink($tmp); throw new Exception('No se pudo guardar el archivo Excel.'); }
    }
}
