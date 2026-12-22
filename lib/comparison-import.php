<?php

declare(strict_types=1);

/**
 * Impor data perbandingan Sulawesi Tengah.
 * Mendukung CSV/tempel CSV (format datar) dan file Excel BPS:
 * - Inflasi (2022=100) bulanan M-to-M / Yo-Y / Yo-Y-to-D (format lebar Jan..Des)
 * - Indeks Harga Konsumen (2022=100)
 * - IPM dan Komponen IPM (UHH, HLS, RLS, Pengeluaran per Kapita, IPM)
 * - Kemiskinan (Jumlah / Persentase Penduduk Miskin, P1/P2, Garis Kemiskinan, Gini)
 * - Kependudukan (Jumlah Penduduk, Laju Pertumbuhan, Persentase, Kepadatan, Rasio JK)
 * - PDRB Triwulanan ADHB / ADHK (Triwulan I-IV dan Jumlah)
 * - Tenaga Kerja (TPT, TPAK)
 */

function comparison_admin_rows_to_csv(array $rows): string
{
    if ($rows === []) {
        return '';
    }
    $maxCols = 0;
    foreach ($rows as $row) {
        $maxCols = max($maxCols, is_array($row) ? count($row) : 0);
    }
    $handle = fopen('php://temp', 'r+');
    if ($handle === false) {
        return '';
    }
    foreach ($rows as $row) {
        if (!is_array($row)) {
            continue;
        }
        $cells = array_values($row);
        while (count($cells) < $maxCols) {
            $cells[] = '';
        }
        fputcsv($handle, $cells, ',', '"', '');
    }
    rewind($handle);
    $csv = stream_get_contents($handle);
    fclose($handle);
    return $csv === false ? '' : $csv;
}

function comparison_admin_catatan(string $filename, string $sheetName): string
{
    $catatan = 'Impor otomatis ' . basename($filename);
    if ($sheetName !== '') {
        $catatan .= ' / ' . $sheetName;
    }
    $catatan = preg_replace('/\s+/', ' ', $catatan) ?? $catatan;
    return function_exists('mb_substr') ? mb_substr($catatan, 0, 240, 'UTF-8') : substr($catatan, 0, 240);
}

function comparison_admin_text_rows(array $rows): array
{
    $textRows = [];
    foreach ($rows as $row) {
        if (!is_array($row)) {
            continue;
        }
        $cells = [];
        foreach ($row as $cell) {
            $cells[] = trim((string) ($cell ?? ''));
        }
        if (count(array_filter($cells, static fn($value) => $value !== '')) === 0) {
            continue;
        }
        $textRows[] = $cells;
    }
    return $textRows;
}

function comparison_admin_make_row(
    string $topik,
    string $indikator,
    int $tahun,
    ?int $bulan,
    ?float $banggai,
    ?float $sulteng,
    string $satuan,
    string $catatan
): array {
    return [
        'key' => comparison_canonical_key($topik, $indikator),
        'topik' => $topik,
        'indikator' => $indikator,
        'tahun' => $tahun,
        'bulan' => $bulan,
        'banggai' => $banggai,
        'sulawesi_tengah' => $sulteng,
        'satuan' => $satuan,
        'catatan' => $catatan,
    ];
}

function comparison_admin_detect_year(array $textRows, string $filename, string $sheetName, int $limit = 10): ?int
{
    $year = null;
    foreach (array_slice($textRows, 0, max(1, $limit)) as $row) {
        foreach ($row as $cell) {
            if (preg_match('/^\s*(20\d{2})\s*$/u', (string) $cell, $m) === 1) {
                $value = (int) $m[1];
                if ($value >= 2000 && $value <= 2100) {
                    $year = $value;
                }
            }
        }
    }
    if ($year !== null) {
        return $year;
    }
    foreach ([$sheetName, $filename] as $source) {
        if (preg_match('/(?<!\d)(20\d{2})(?!\d)/', (string) $source, $m) === 1) {
            $value = (int) $m[1];
            if ($value >= 2000 && $value <= 2100) {
                return $value;
            }
        }
    }
    return null;
}

function comparison_admin_row_label(array $row): array
{
    foreach ($row as $ci => $cell) {
        $text = trim((string) $cell);
        if ($text !== '') {
            return [$text, (int) $ci];
        }
    }
    return ['', -1];
}

function comparison_admin_is_province_label(string $label): bool
{
    $norm = comparison_norm_phrase($label);
    if ($norm === '') {
        return false;
    }
    if (preg_match('/^(?:provinsi|prov)\b/u', $norm) === 1) {
        return true;
    }
    return preg_match('/^sulawesi tengah\b/u', $norm) === 1;
}

function comparison_admin_is_banggai_label(string $label): bool
{
    $norm = comparison_norm_phrase($label);
    return in_array($norm, [
        'banggai',
        'kabupaten banggai',
        'luwuk',
        'kota luwuk',
        'luwuk banggai',
    ], true);
}

function comparison_admin_find_region_rows(array $textRows, int $start = 0): array
{
    $province = null;
    $banggai = null;
    $count = count($textRows);
    for ($ri = max(0, $start); $ri < $count; $ri++) {
        [$label, $labelCol] = comparison_admin_row_label($textRows[$ri]);
        if ($label === '') {
            continue;
        }
        if ($province === null && comparison_admin_is_province_label($label)) {
            $province = ['index' => $ri, 'labelCol' => $labelCol, 'row' => $textRows[$ri]];
        }
        if ($banggai === null && comparison_admin_is_banggai_label($label)) {
            $banggai = ['index' => $ri, 'labelCol' => $labelCol, 'row' => $textRows[$ri]];
        }
        if ($province !== null && $banggai !== null) {
            break;
        }
    }
    return ['province' => $province, 'banggai' => $banggai];
}

function comparison_admin_sheet_context(array $textRows, string $filename, string $sheetName): string
{
    $parts = [];
    foreach (array_slice($textRows, 0, 8) as $row) {
        $parts[] = implode(' ', $row);
    }
    $parts[] = $filename;
    $parts[] = $sheetName;
    return comparison_norm_phrase(implode(' ', $parts));
}

function comparison_admin_inflasi_rows(array $rows, string $filename = '', string $sheetName = ''): array
{
    $textRows = comparison_admin_text_rows($rows);
    if ($textRows === []) {
        return [];
    }

    $headerIndex = null;
    $monthCols = [];
    $annualCol = null;
    $limit = min(count($textRows), 30);
    for ($ri = 0; $ri < $limit; $ri++) {
        $candidate = $textRows[$ri];
        $months = [];
        $annual = null;
        foreach ($candidate as $ci => $cell) {
            $month = comparison_parse_month($cell);
            if ($month !== null && !in_array($month, $months, true)) {
                $months[$ci] = $month;
            }
            $norm = comparison_norm_phrase($cell);
            if (in_array($norm, ['tahunan', 'annual', 'yoy', 'y on y', 'tahun kalender', 'y to d'], true)) {
                $annual = $ci;
            }
        }
        if (count($months) >= 6) {
            $headerIndex = $ri;
            $monthCols = $months;
            $annualCol = $annual;
            break;
        }
    }
    if ($headerIndex === null) {
        return [];
    }

    $contextText = implode(' ', array_map(static fn($row) => implode(' ', $row), array_slice($textRows, 0, $headerIndex + 1)));
    $contextNorm = comparison_norm_phrase($contextText . ' ' . $filename . ' ' . $sheetName);
    // File Indeks Harga Konsumen bukan angka inflasi (persen), jadi jangan diimpor sebagai inflasi.
    if (str_contains($contextNorm, 'indeks harga konsumen') || preg_match('/\bihk\b/u', $contextNorm) === 1) {
        return [];
    }
    if (!str_contains($contextNorm, 'inflasi') && !str_contains($contextNorm, 'inflation')) {
        return [];
    }

    $year = comparison_admin_detect_year($textRows, $filename, $sheetName, $headerIndex + 1);
    if ($year === null) {
        return [];
    }

    $regions = comparison_admin_find_region_rows($textRows, $headerIndex + 1);
    if (empty($regions['province'])) {
        return [];
    }
    $provinceRow = $regions['province']['row'];
    $banggaiRow = !empty($regions['banggai']) ? $regions['banggai']['row'] : null;

    $catatan = comparison_admin_catatan($filename, $sheetName);
    $out = [];
    $monthIndicator = 'Inflasi M-to-M';
    if (str_contains($contextNorm, 'y on y') || str_contains($contextNorm, 'yoy') || str_contains($contextNorm, 'year on year')) {
        $monthIndicator = 'Inflasi Y-on-Y';
    } elseif (str_contains($contextNorm, 'y to d') || str_contains($contextNorm, 'ytd') || str_contains($contextNorm, 'year to date') || str_contains($contextNorm, 'tahun kalender')) {
        $monthIndicator = 'Inflasi Y-to-D';
    }
    foreach ($monthCols as $ci => $monthNum) {
        $provValue = comparison_num($provinceRow[$ci] ?? '');
        if ($provValue === null) {
            continue;
        }
        $bangValue = $banggaiRow !== null ? comparison_num($banggaiRow[$ci] ?? '') : null;
        $out[] = comparison_admin_make_row('inflasi', $monthIndicator, $year, (int) $monthNum, $bangValue, $provValue, 'Persen', $catatan);
    }
    if ($annualCol !== null) {
        $provAnnual = comparison_num($provinceRow[$annualCol] ?? '');
        if ($provAnnual !== null) {
            $bangAnnual = $banggaiRow !== null ? comparison_num($banggaiRow[$annualCol] ?? '') : null;
            $annualIndicator = $monthIndicator === 'Inflasi M-to-M' ? 'Inflasi Y-on-Y' : $monthIndicator;
            $out[] = comparison_admin_make_row('inflasi', $annualIndicator, $year, null, $bangAnnual, $provAnnual, 'Persen', $catatan);
        }
    }
    return $out;
}

function comparison_admin_ihk_rows(array $textRows, string $contextNorm, string $filename, string $sheetName): array
{
    if (str_contains($contextNorm, 'indeks harga konsumen') === false && preg_match('/\bihk\b/u', $contextNorm) !== 1) {
        return [];
    }
    $headerIndex = null;
    $monthCols = [];
    $annualCol = null;
    $limit = min(count($textRows), 30);
    for ($ri = 0; $ri < $limit; $ri++) {
        $months = [];
        $annual = null;
        foreach ($textRows[$ri] as $ci => $cell) {
            $month = comparison_parse_month($cell);
            if ($month !== null && !in_array($month, $months, true)) {
                $months[$ci] = $month;
            }
            $norm = comparison_norm_phrase($cell);
            if (in_array($norm, ['tahunan', 'annual'], true)) {
                $annual = $ci;
            }
        }
        if (count($months) >= 6) {
            $headerIndex = $ri;
            $monthCols = $months;
            $annualCol = $annual;
            break;
        }
    }
    if ($headerIndex === null) {
        return [];
    }
    $year = comparison_admin_detect_year($textRows, $filename, $sheetName, $headerIndex + 1);
    if ($year === null) {
        return [];
    }
    $regions = comparison_admin_find_region_rows($textRows, $headerIndex + 1);
    if (empty($regions['province'])) {
        return [];
    }
    $provinceRow = $regions['province']['row'];
    $banggaiRow = !empty($regions['banggai']) ? $regions['banggai']['row'] : null;
    $catatan = comparison_admin_catatan($filename, $sheetName);
    $indikator = 'Indeks Harga Konsumen';
    $out = [];
    foreach ($monthCols as $ci => $monthNum) {
        $provValue = comparison_num($provinceRow[$ci] ?? '');
        if ($provValue === null) {
            continue;
        }
        $bangValue = $banggaiRow !== null ? comparison_num($banggaiRow[$ci] ?? '') : null;
        $out[] = comparison_admin_make_row('inflasi', $indikator, $year, (int) $monthNum, $bangValue, $provValue, 'Indeks', $catatan);
    }
    if ($annualCol !== null) {
        $provAnnual = comparison_num($provinceRow[$annualCol] ?? '');
        if ($provAnnual !== null) {
            $bangAnnual = $banggaiRow !== null ? comparison_num($banggaiRow[$annualCol] ?? '') : null;
            $out[] = comparison_admin_make_row('inflasi', $indikator, $year, null, $bangAnnual, $provAnnual, 'Indeks', $catatan);
        }
    }
    return $out;
}

function comparison_admin_ipm_rows(array $textRows, string $contextNorm, string $filename, string $sheetName): array
{
    if (preg_match('/indeks pembangunan manusia|\bipm\b|komponen ipm/u', $contextNorm) !== 1) {
        return [];
    }
    if (str_contains($contextNorm, 'kependudukan') || str_contains($contextNorm, 'pdrb') || str_contains($contextNorm, 'produk domestik regional')) {
        return [];
    }
    $headerIndex = null;
    $map = [];
    $limit = min(count($textRows), 12);
    for ($ri = 0; $ri < $limit; $ri++) {
        $rowMap = [];
        foreach ($textRows[$ri] as $ci => $cell) {
            $norm = comparison_norm_phrase($cell);
            if ($norm === '') {
                continue;
            }
            $key = null;
            $meta = null;
            if (str_contains($norm, 'umur harapan hidup') || preg_match('/\buhh\b/u', $norm) === 1) {
                $key = 'uhh';
                $meta = ['Umur Harapan Hidup', 'Tahun'];
            } elseif (str_contains($norm, 'harapan lama sekolah') || preg_match('/\bhls\b/u', $norm) === 1) {
                $key = 'hls';
                $meta = ['Harapan Lama Sekolah', 'Tahun'];
            } elseif (str_contains($norm, 'lama sekolah') || preg_match('/\brls\b/u', $norm) === 1) {
                $key = 'rls';
                $meta = ['Rata-rata Lama Sekolah', 'Tahun'];
            } elseif (str_contains($norm, 'pengeluaran per kapita') || str_contains($norm, 'pengeluaran perkapita')) {
                $key = 'pengeluaran';
                $meta = ['Pengeluaran per Kapita Disesuaikan', 'Ribu Rupiah'];
            } elseif (str_contains($norm, 'indeks pembangunan manusia') || preg_match('/\bipm\b/u', $norm) === 1) {
                $key = 'ipm';
                $meta = ['Indeks Pembangunan Manusia', 'Indeks'];
            }
            if ($key !== null && !isset($rowMap[$key])) {
                $rowMap[$key] = ['col' => $ci, 'meta' => $meta];
            }
        }
        if (count($rowMap) >= 2) {
            $headerIndex = $ri;
            $map = $rowMap;
            break;
        }
    }
    if ($headerIndex === null) {
        return [];
    }
    $year = comparison_admin_detect_year($textRows, $filename, $sheetName, min(count($textRows), $headerIndex + 3));
    if ($year === null) {
        return [];
    }
    $regions = comparison_admin_find_region_rows($textRows, $headerIndex + 1);
    if (empty($regions['province'])) {
        return [];
    }
    $provinceRow = $regions['province']['row'];
    $banggaiRow = !empty($regions['banggai']) ? $regions['banggai']['row'] : null;
    $catatan = comparison_admin_catatan($filename, $sheetName);
    $out = [];
    foreach ($map as $item) {
        $ci = (int) $item['col'];
        $provValue = comparison_num($provinceRow[$ci] ?? '');
        if ($provValue === null) {
            continue;
        }
        $bangValue = $banggaiRow !== null ? comparison_num($banggaiRow[$ci] ?? '') : null;
        $out[] = comparison_admin_make_row('ipm', $item['meta'][0], $year, null, $bangValue, $provValue, $item['meta'][1], $catatan);
    }
    return $out;
}

function comparison_admin_kependudukan_rows(array $textRows, string $contextNorm, string $filename, string $sheetName): array
{
    $isKependudukan = str_contains($contextNorm, 'kependudukan')
        || (str_contains($contextNorm, 'laju pertumbuhan penduduk') && str_contains($contextNorm, 'kepadatan penduduk'));
    if (!$isKependudukan) {
        return [];
    }
    if (str_contains($contextNorm, 'pdrb') || str_contains($contextNorm, 'produk domestik regional') || str_contains($contextNorm, 'indeks pembangunan manusia')) {
        return [];
    }
    $headerIndex = null;
    $map = [];
    $limit = min(count($textRows), 12);
    for ($ri = 0; $ri < $limit; $ri++) {
        $rowMap = [];
        foreach ($textRows[$ri] as $ci => $cell) {
            $norm = comparison_norm_phrase($cell);
            if ($norm === '') {
                continue;
            }
            $key = null;
            $meta = null;
            if (str_contains($norm, 'laju pertumbuhan')) {
                $key = 'laju';
                $meta = ['Laju Pertumbuhan Penduduk', 'Persen', 1.0];
            } elseif (str_contains($norm, 'jumlah penduduk')) {
                $key = 'jumlah';
                $multiplier = str_contains($norm, 'ribu') ? 1000.0 : 1.0;
                $meta = ['Jumlah Penduduk', 'Jiwa', $multiplier];
            } elseif (str_contains($norm, 'persentase penduduk') || str_contains($norm, 'distribusi persentase')) {
                $key = 'porsi';
                $meta = ['Persentase Penduduk', 'Persen', 1.0];
            } elseif (str_contains($norm, 'kepadatan')) {
                $key = 'kepadatan';
                $meta = ['Kepadatan Penduduk', 'Jiwa/km2', 1.0];
            } elseif (str_contains($norm, 'rasio jenis kelamin')) {
                $key = 'rasio';
                $meta = ['Rasio Jenis Kelamin', 'Indeks', 1.0];
            }
            if ($key !== null && !isset($rowMap[$key])) {
                $rowMap[$key] = ['col' => $ci, 'meta' => $meta];
            }
        }
        if (count($rowMap) >= 2) {
            $headerIndex = $ri;
            $map = $rowMap;
            break;
        }
    }
    if ($headerIndex === null) {
        return [];
    }
    $year = comparison_admin_detect_year($textRows, $filename, $sheetName, $headerIndex + 1);
    if ($year === null) {
        return [];
    }
    $regions = comparison_admin_find_region_rows($textRows, $headerIndex + 1);
    if (empty($regions['province'])) {
        return [];
    }
    $provinceRow = $regions['province']['row'];
    $banggaiRow = !empty($regions['banggai']) ? $regions['banggai']['row'] : null;
    $catatan = comparison_admin_catatan($filename, $sheetName);
    $out = [];
    foreach ($map as $item) {
        $ci = (int) $item['col'];
        $multiplier = (float) $item['meta'][2];
        $provValue = comparison_num($provinceRow[$ci] ?? '');
        if ($provValue === null) {
            continue;
        }
        $bangValue = $banggaiRow !== null ? comparison_num($banggaiRow[$ci] ?? '') : null;
        $out[] = comparison_admin_make_row(
            'kependudukan',
            $item['meta'][0],
            $year,
            null,
            $bangValue !== null ? $bangValue * $multiplier : null,
            $provValue * $multiplier,
            $item['meta'][1],
            $catatan
        );
    }
    return $out;
}

function comparison_admin_pdrb_rows(array $textRows, string $contextNorm, string $filename, string $sheetName): array
{
    if (!str_contains($contextNorm, 'pdrb') && !str_contains($contextNorm, 'produk domestik regional bruto')) {
        return [];
    }
    if (str_contains($contextNorm, 'kependudukan') || str_contains($contextNorm, 'indeks pembangunan manusia')) {
        return [];
    }
    $isBerlaku = str_contains($contextNorm, 'harga berlaku') || preg_match('/\badhb\b/u', $contextNorm) === 1;
    $isKonstan = str_contains($contextNorm, 'harga konstan') || preg_match('/\badhk\b/u', $contextNorm) === 1;
    if ($isBerlaku === $isKonstan) {
        return [];
    }
    $indikator = $isBerlaku ? 'PDRB Atas Dasar Harga Berlaku' : 'PDRB Atas Dasar Harga Konstan';
    $headerIndex = null;
    $colMap = [];
    $limit = min(count($textRows), 12);
    for ($ri = 0; $ri < $limit; $ri++) {
        $rowMap = [];
        foreach ($textRows[$ri] as $ci => $cell) {
            $norm = comparison_norm_phrase($cell);
            if ($norm === '') {
                continue;
            }
            if (preg_match('/^triwulan\s*(i{1,3}|iv|1|2|3|4)$/u', $norm, $m) === 1) {
                $numMap = ['i' => 3, 'ii' => 6, 'iii' => 9, 'iv' => 12, '1' => 3, '2' => 6, '3' => 9, '4' => 12];
                $month = $numMap[$m[1]] ?? null;
                if ($month !== null) {
                    $rowMap[$ci] = ['month' => $month, 'label' => 'Triwulan ' . strtoupper($m[1])];
                }
            } elseif (in_array($norm, ['jumlah', 'total', 'setahun', 'tahunan', 'annual'], true)) {
                $rowMap[$ci] = ['month' => null, 'label' => 'Jumlah'];
            }
        }
        if (count($rowMap) >= 2) {
            $headerIndex = $ri;
            $colMap = $rowMap;
            break;
        }
    }
    if ($headerIndex === null) {
        return [];
    }
    $year = comparison_admin_detect_year($textRows, $filename, $sheetName, $headerIndex + 1);
    if ($year === null) {
        return [];
    }

    $provinceRow = null;
    $banggaiRow = null;
    $municipalRows = [];
    $totalRows = count($textRows);
    for ($ri = $headerIndex + 1; $ri < $totalRows; $ri++) {
        $row = $textRows[$ri];
        [$label] = comparison_admin_row_label($row);
        if ($label === '') {
            continue;
        }
        $normLabel = comparison_norm_phrase($label);
        if (preg_match('/^(?:keterangan|catatan|sumber|metadata|indikator|konsep|definisi|interpretasi)\b/u', $normLabel) === 1) {
            continue;
        }
        if (comparison_admin_is_province_label($label)) {
            if ($provinceRow === null) {
                $provinceRow = $row;
            }
            continue;
        }
        $hasNumber = false;
        foreach ($colMap as $ci => $_) {
            if (comparison_num($row[$ci] ?? '') !== null) {
                $hasNumber = true;
                break;
            }
        }
        if (!$hasNumber) {
            continue;
        }
        if ($banggaiRow === null && comparison_admin_is_banggai_label($label)) {
            $banggaiRow = $row;
        }
        $municipalRows[] = $row;
    }
    if ($banggaiRow === null && $provinceRow === null) {
        return [];
    }

    $catatan = comparison_admin_catatan($filename, $sheetName);
    if ($provinceRow === null) {
        $catatan = function_exists('mb_substr')
            ? mb_substr($catatan . ' (Sulawesi Tengah = jumlah kabupaten/kota)', 0, 240, 'UTF-8')
            : substr($catatan . ' (Sulawesi Tengah = jumlah kabupaten/kota)', 0, 240);
    }
    $out = [];
    foreach ($colMap as $ci => $info) {
        $provValue = null;
        if ($provinceRow !== null) {
            $provValue = comparison_num($provinceRow[$ci] ?? '');
        } else {
            $sum = 0.0;
            $countNumber = 0;
            foreach ($municipalRows as $row) {
                $value = comparison_num($row[$ci] ?? '');
                if ($value !== null) {
                    $sum += $value;
                    $countNumber++;
                }
            }
            if ($countNumber > 0) {
                $provValue = round($sum, 2);
            }
        }
        if ($provValue === null) {
            continue;
        }
        $bangValue = $banggaiRow !== null ? comparison_num($banggaiRow[$ci] ?? '') : null;
        $out[] = comparison_admin_make_row('pdrb', $indikator, $year, $info['month'], $bangValue, $provValue, 'Miliar Rupiah', $catatan);
    }
    return $out;
}

function comparison_admin_simple_rows(array $textRows, string $contextNorm, string $filename, string $sheetName): array
{
    $blocked = ['pdrb', 'produk domestik regional', 'kependudukan', 'indeks pembangunan manusia', 'komponen ipm', 'triwulan', 'laju pertumbuhan penduduk', 'kepadatan penduduk'];
    foreach ($blocked as $word) {
        if (str_contains($contextNorm, $word)) {
            return [];
        }
    }
    $meta = null;
    if (preg_match('/persentase penduduk miskin|\bp0\b/u', $contextNorm) === 1) {
        $meta = ['kemiskinan', 'Persentase Penduduk Miskin', 'Persen'];
    } elseif (preg_match('/jumlah penduduk miskin/u', $contextNorm) === 1) {
        $meta = ['kemiskinan', 'Jumlah Penduduk Miskin', 'Ribu Jiwa'];
    } elseif (preg_match('/garis kemiskinan/u', $contextNorm) === 1) {
        $meta = ['kemiskinan', 'Garis Kemiskinan', 'Rp/kapita/bulan'];
    } elseif (preg_match('/kedalaman kemiskinan|\bp1\b/u', $contextNorm) === 1) {
        $meta = ['kemiskinan', 'Indeks Kedalaman Kemiskinan', 'Indeks'];
    } elseif (preg_match('/keparahan kemiskinan|\bp2\b/u', $contextNorm) === 1) {
        $meta = ['kemiskinan', 'Indeks Keparahan Kemiskinan', 'Indeks'];
    } elseif (preg_match('/gini/u', $contextNorm) === 1) {
        $meta = ['kemiskinan', 'Gini Ratio', 'Indeks'];
    } elseif (preg_match('/tingkat pengangguran terbuka|\btpt\b/u', $contextNorm) === 1) {
        $meta = ['tenaga_kerja', 'Tingkat Pengangguran Terbuka', 'Persen'];
    } elseif (preg_match('/tingkat partisipasi angkatan kerja|\btpak\b/u', $contextNorm) === 1) {
        $meta = ['tenaga_kerja', 'Tingkat Partisipasi Angkatan Kerja', 'Persen'];
    }
    if ($meta === null) {
        return [];
    }

    $regions = comparison_admin_find_region_rows($textRows, 0);
    if (empty($regions['province'])) {
        return [];
    }
    $province = $regions['province'];
    $banggai = $regions['banggai'];
    $year = comparison_admin_detect_year($textRows, $filename, $sheetName, $province['index'] + 1);
    if ($year === null) {
        return [];
    }
    $provinceRow = $province['row'];
    $labelCol = (int) $province['labelCol'];
    $valueCols = [];
    foreach ($provinceRow as $ci => $cell) {
        if ($ci <= $labelCol) {
            continue;
        }
        if (comparison_num($cell) !== null) {
            $valueCols[] = $ci;
        }
    }
    if (count($valueCols) !== 1) {
        return [];
    }
    $ci = (int) $valueCols[0];
    $provValue = comparison_num($provinceRow[$ci] ?? '');
    if ($provValue === null) {
        return [];
    }
    $banggaiRow = !empty($banggai) ? $banggai['row'] : null;
    $bangValue = $banggaiRow !== null ? comparison_num($banggaiRow[$ci] ?? '') : null;
    $catatan = comparison_admin_catatan($filename, $sheetName);
    return [comparison_admin_make_row($meta[0], $meta[1], $year, null, $bangValue, $provValue, $meta[2], $catatan)];
}

function comparison_admin_bps_rows(array $rows, string $filename = '', string $sheetName = ''): array
{
    $textRows = comparison_admin_text_rows($rows);
    if ($textRows === []) {
        return [];
    }
    $inflasi = comparison_admin_inflasi_rows($textRows, $filename, $sheetName);
    if ($inflasi !== []) {
        return $inflasi;
    }
    $contextNorm = comparison_admin_sheet_context($textRows, $filename, $sheetName);
    $ihk = comparison_admin_ihk_rows($textRows, $contextNorm, $filename, $sheetName);
    if ($ihk !== []) {
        return $ihk;
    }
    $ipm = comparison_admin_ipm_rows($textRows, $contextNorm, $filename, $sheetName);
    if ($ipm !== []) {
        return $ipm;
    }
    $kependudukan = comparison_admin_kependudukan_rows($textRows, $contextNorm, $filename, $sheetName);
    if ($kependudukan !== []) {
        return $kependudukan;
    }
    $pdrb = comparison_admin_pdrb_rows($textRows, $contextNorm, $filename, $sheetName);
    if ($pdrb !== []) {
        return $pdrb;
    }
    return comparison_admin_simple_rows($textRows, $contextNorm, $filename, $sheetName);
}

function comparison_admin_xlsx_sheets(string $path): array
{
    if (!class_exists('ZipArchive')) {
        throw new RuntimeException('Ekstensi zip PHP tidak tersedia; gunakan file CSV.');
    }
    $zip = new ZipArchive();
    if ($zip->open($path) !== true) {
        throw new RuntimeException('File XLSX tidak dapat dibuka.');
    }
    try {
        $shared = [];
        $sharedXml = $zip->getFromName('xl/sharedStrings.xml');
        if ($sharedXml !== false) {
            $sx = @simplexml_load_string($sharedXml);
            if ($sx !== false) {
                foreach ($sx->si as $si) {
                    $shared[] = comparison_admin_xlsx_text($si);
                }
            }
        }

        $entries = [];
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $entry = (string) $zip->getNameIndex($i);
            if (preg_match('#^xl/worksheets/sheet(\d+)\.xml$#', $entry, $m)) {
                $entries[(int) $m[1]] = $entry;
            }
        }
        ksort($entries);

        $sheets = [];
        foreach ($entries as $number => $entry) {
            $sheetXml = $zip->getFromName($entry);
            if ($sheetXml === false) {
                continue;
            }
            $xml = @simplexml_load_string($sheetXml);
            if ($xml === false) {
                continue;
            }
            $rows = [];
            foreach ($xml->sheetData->row as $row) {
                $cells = [];
                $nextCol = 0;
                foreach ($row->c as $cell) {
                    $col = comparison_admin_xlsx_col((string) $cell['r']);
                    if ($col === null) {
                        $col = $nextCol;
                    }
                    while (count($cells) < $col) {
                        $cells[] = '';
                    }
                    $type = (string) $cell['t'];
                    if ($type === 's') {
                        $idx = (int) ($cell->v ?? -1);
                        $value = $shared[$idx] ?? '';
                    } elseif ($type === 'inlineStr') {
                        $value = comparison_admin_xlsx_text($cell->is);
                    } else {
                        $value = (string) ($cell->v ?? '');
                    }
                    $cells[$col] = trim($value);
                    $nextCol = $col + 1;
                }
                if (count(array_filter($cells, static fn($value) => trim((string) $value) !== '')) === 0) {
                    continue;
                }
                $rows[] = $cells;
                if (count($rows) >= 3000) {
                    break;
                }
            }
            if ($rows !== []) {
                $sheets['Sheet' . $number] = $rows;
            }
        }
        return $sheets;
    } finally {
        $zip->close();
    }
}

function comparison_admin_xlsx_text($node): string
{
    if ($node === null) {
        return '';
    }
    $text = '';
    if (isset($node->t)) {
        $text .= (string) $node->t;
    }
    if (isset($node->r)) {
        foreach ($node->r as $run) {
            $text .= (string) ($run->t ?? '');
        }
    }
    return $text;
}

function comparison_admin_xlsx_col(string $ref): ?int
{
    if (preg_match('/^([A-Z]+)/', $ref, $m) !== 1) {
        return null;
    }
    $letters = $m[1];
    $n = 0;
    $len = strlen($letters);
    for ($i = 0; $i < $len; $i++) {
        $n = $n * 26 + (ord($letters[$i]) - 64);
    }
    return $n - 1;
}
