<?php

declare(strict_types=1);

/**
 * Data pembanding Provinsi Sulawesi Tengah.
 * Sumber: data/perbandingan_sulteng.csv (boleh diisi kapan saja tanpa ubah kode).
 *
 * Kolom: topik, indikator, tahun, banggai, sulawesi_tengah, satuan, catatan
 * Kolom banggai opsional. Jika kosong, nilai Banggai diambil dari grafik/SISTA.
 */

function comparison_num($raw): ?float
{
    $s = trim((string) $raw);
    if ($s === '' || $s === '-' || $s === '–' || $s === '—') {
        return null;
    }
    $s = str_replace(["\xC2\xA0", ' '], '', $s);
    $s = preg_replace('/[^0-9,.\-]/', '', $s) ?? '';
    if ($s === '' || $s === '-' || !preg_match('/\d/', $s)) {
        return null;
    }
    if (str_contains($s, ',') && str_contains($s, '.')) {
        if (strrpos($s, ',') > strrpos($s, '.')) {
            $s = str_replace('.', '', $s);
            $s = str_replace(',', '.', $s);
        } else {
            $s = str_replace(',', '', $s);
        }
    } elseif (str_contains($s, ',')) {
        $s = str_replace('.', '', $s);
        $s = str_replace(',', '.', $s);
    } elseif (preg_match('/^-?\d{1,3}(\.\d{3}){2,}$/', $s)) {
        $s = str_replace('.', '', $s);
    }
    return is_numeric($s) ? (float) $s : null;
}

function comparison_slug(string $value): string
{
    $value = strtolower($value);
    $value = preg_replace('/[^a-z0-9]+/', '_', $value) ?? '';
    return trim($value, '_');
}

function comparison_month_names(): array
{
    return [
        1 => 'Januari', 2 => 'Februari', 3 => 'Maret', 4 => 'April',
        5 => 'Mei', 6 => 'Juni', 7 => 'Juli', 8 => 'Agustus',
        9 => 'September', 10 => 'Oktober', 11 => 'November', 12 => 'Desember',
    ];
}

function comparison_parse_month($raw): ?int
{
    $text = comparison_norm_phrase((string) $raw);
    if ($text === '') {
        return null;
    }
    if (preg_match('/^\d{1,2}$/', $text)) {
        $num = (int) $text;
        return ($num >= 1 && $num <= 12) ? $num : null;
    }
    $aliases = [
        'januari' => 1, 'jan' => 1, 'january' => 1,
        'februari' => 2, 'feb' => 2, 'pebruari' => 2, 'february' => 2,
        'maret' => 3, 'mar' => 3, 'march' => 3,
        'april' => 4, 'apr' => 4,
        'mei' => 5, 'may' => 5,
        'juni' => 6, 'jun' => 6, 'june' => 6,
        'juli' => 7, 'jul' => 7, 'july' => 7,
        'agustus' => 8, 'agu' => 8, 'agt' => 8, 'ags' => 8, 'aug' => 8, 'august' => 8,
        'september' => 9, 'sep' => 9, 'sept' => 9,
        'oktober' => 10, 'okt' => 10, 'oct' => 10, 'october' => 10,
        'november' => 11, 'nov' => 11,
        'desember' => 12, 'des' => 12, 'dec' => 12, 'december' => 12,
    ];
    return $aliases[$text] ?? null;
}

function comparison_alias_map(): array
{
    return [
        'jumlah_penduduk' => ['jumlah penduduk', 'total penduduk', 'penduduk kabupaten'],
        'penduduk_laki_laki' => ['penduduk laki laki', 'penduduk laki-laki', 'laki laki', 'laki-laki', 'pria'],
        'penduduk_perempuan' => ['penduduk perempuan', 'perempuan', 'wanita'],
        'laju_pertumbuhan_penduduk' => ['laju pertumbuhan penduduk', 'pertumbuhan penduduk', 'laju pertumbuhan'],
        'persentase_penduduk' => ['persentase penduduk', 'porsi penduduk', 'distribusi persentase penduduk'],
        'kepadatan_penduduk' => ['kepadatan penduduk', 'kepadatan'],
        'rasio_jenis_kelamin' => ['rasio jenis kelamin', 'rasio jk', 'sex ratio'],
        'kemiskinan_pct' => ['kemiskinan', 'persentase penduduk miskin', 'tingkat kemiskinan', 'persentase kemiskinan'],
        'jumlah_miskin' => ['jumlah penduduk miskin', 'jumlah miskin'],
        'garis_kemiskinan' => ['garis kemiskinan'],
        'p1' => ['p1', 'indeks kedalaman kemiskinan', 'kedalaman kemiskinan'],
        'p2' => ['p2', 'indeks keparahan kemiskinan', 'keparahan kemiskinan'],
        'ipm' => ['ipm', 'indeks pembangunan manusia'],
        'ipm_laki_laki' => ['ipm laki laki', 'ipm laki-laki'],
        'ipm_perempuan' => ['ipm perempuan'],
        'inflasi_yoy' => ['inflasi y on y', 'inflasi yoy', 'inflasi year on year', 'inflasi y-on-y', 'inflasi tahunan yoy', 'inflasi tahunan'],
        'inflasi_mtm' => ['inflasi m to m', 'inflasi mtm', 'inflasi month to month', 'inflasi m-to-m'],
        'inflasi_ytd' => ['inflasi y to d', 'inflasi ytd', 'inflasi year to date', 'inflasi y-to-d'],
        'tpt' => ['tpt', 'tingkat pengangguran terbuka', 'pengangguran terbuka', 'pengangguran'],
        'tpak' => ['tpak', 'tingkat partisipasi angkatan kerja', 'partisipasi angkatan kerja'],
        'pdrb_berlaku_total' => ['pdrb harga berlaku', 'pdrb atas dasar harga berlaku', 'pdrb adhb', 'pdrb berlaku', 'pdrb total harga berlaku'],
        'pdrb_konstan_total' => ['pdrb harga konstan', 'pdrb atas dasar harga konstan', 'pdrb adhk', 'pdrb konstan', 'pdrb total harga konstan'],
        'pdrb_perkapita' => ['pdrb per kapita', 'pdrb perkapita'],
        'pertumbuhan_ekonomi' => ['pertumbuhan ekonomi', 'laju pertumbuhan ekonomi'],
        'gini_ratio' => ['gini ratio', 'rasio gini', 'indeks gini', 'gini'],
        'uhh' => ['umur harapan hidup', 'uhh'],
        'hls' => ['harapan lama sekolah', 'hls'],
        'rls' => ['rata rata lama sekolah', 'rata-rata lama sekolah', 'rls'],
        'pengeluaran_perkapita' => ['pengeluaran perkapita', 'pengeluaran per kapita', 'pengeluaran perkapita disesuaikan', 'pengeluaran per kapita disesuaikan'],
        'ihk' => ['indeks harga konsumen', 'ihk'],
        'kelompok_umur' => ['kelompok umur', 'penduduk menurut umur', 'struktur umur'],
    ];
}

function comparison_norm_phrase(string $value): string
{
    $lower = function_exists('mb_strtolower') ? mb_strtolower($value, 'UTF-8') : strtolower($value);
    $value = preg_replace('/[^\p{L}\p{N}]+/u', ' ', $lower) ?? $lower;
    return trim(preg_replace('/\s+/u', ' ', $value) ?? $value);
}

function comparison_canonical_key(string $topik, string $indikator): string
{
    $norm = comparison_norm_phrase($indikator);
    $map = comparison_alias_map();
    foreach ($map as $key => $aliases) {
        foreach ($aliases as $alias) {
            if (comparison_norm_phrase($alias) === $norm) {
                return $key;
            }
        }
    }
    // Kategori PDRB: "PDRB Pertanian, ... - Harga Berlaku/Konstan"
    if (str_contains($norm, 'harga berlaku') || preg_match('/\badhb\b/u', $norm) || str_ends_with($norm, ' berlaku')) {
        $core = preg_replace('/\b(pdrb|atas|dasar|harga|berlaku|adhb|kabupaten|banggai)\b/u', ' ', $norm) ?? '';
        $slug = comparison_slug($core);
        if ($slug !== '') {
            return 'pdrb_berlaku_' . $slug;
        }
        return 'pdrb_berlaku_total';
    }
    if (str_contains($norm, 'harga konstan') || preg_match('/\badhk\b/u', $norm) || str_ends_with($norm, ' konstan')) {
        $core = preg_replace('/\b(pdrb|atas|dasar|harga|konstan|adhk|kabupaten|banggai)\b/u', ' ', $norm) ?? '';
        $slug = comparison_slug($core);
        if ($slug !== '') {
            return 'pdrb_konstan_' . $slug;
        }
        return 'pdrb_konstan_total';
    }
    return 'custom_' . comparison_slug($norm);
}

function comparison_key_from_chart_key(string $key): string
{
    $map = [
        'kependudukan_penduduk' => 'jumlah_penduduk',
        'kependudukan_laju' => 'laju_pertumbuhan_penduduk',
        'pertumbuhan_penduduk' => 'laju_pertumbuhan_penduduk',
        'kependudukan_rasio' => 'rasio_jenis_kelamin',
        'kependudukan_porsi' => 'persentase_penduduk',
        'kependudukan_kepadatan' => 'kepadatan_penduduk',
        'jumlah_penduduk_macro' => 'jumlah_penduduk',
    ];
    if (isset($map[$key])) {
        return $map[$key];
    }
    return $key;
}

function comparison_is_additive(string $key): bool
{
    return in_array($key, ['jumlah_penduduk', 'penduduk_laki_laki', 'penduduk_perempuan', 'jumlah_miskin', 'pdrb_berlaku_total', 'pdrb_konstan_total'], true)
        || str_starts_with($key, 'pdrb_berlaku_')
        || str_starts_with($key, 'pdrb_konstan_');
}

function comparison_load(): array
{
    static $cache = null;
    if ($cache !== null) {
        return $cache;
    }
    $cache = comparison_build_groups(loadFileRows());
    return $cache;
}

function comparison_build_groups(array $rows): array
{
    $groups = [];
    foreach ($rows as $row) {
        if (!is_array($row) || !isset($row['tahun'])) {
            continue;
        }
        $indikator = trim((string) ($row['indikator'] ?? ''));
        if ($indikator === '') {
            continue;
        }
        $topik = (string) ($row['topik'] ?? '');
        $key = isset($row['key']) && (string) $row['key'] !== ''
            ? (string) $row['key']
            : comparison_canonical_key($topik, $indikator);
        $year = (int) $row['tahun'];
        if ($year < 2000 || $year > 2100) {
            continue;
        }
        $sulteng = isset($row['sulawesi_tengah']) && $row['sulawesi_tengah'] !== null && $row['sulawesi_tengah'] !== ''
            ? (float) $row['sulawesi_tengah']
            : null;
        $banggai = isset($row['banggai']) && $row['banggai'] !== null && $row['banggai'] !== ''
            ? (float) $row['banggai']
            : null;
        if ($sulteng === null && $banggai === null) {
            continue;
        }
        $bulanRaw = $row['bulan'] ?? null;
        $bulan = is_numeric($bulanRaw) ? (int) $bulanRaw : comparison_parse_month($bulanRaw);
        if (!isset($groups[$key])) {
            $groups[$key] = [
                'key' => $key,
                'topik' => comparison_norm_phrase($topik),
                'indikator' => $indikator,
                'satuan' => trim((string) ($row['satuan'] ?? '')),
                'rows' => [],
                'months' => [],
            ];
        } elseif ($groups[$key]['satuan'] === '' && trim((string) ($row['satuan'] ?? '')) !== '') {
            $groups[$key]['satuan'] = trim((string) ($row['satuan'] ?? ''));
        }
        if ($bulan !== null && $bulan >= 1 && $bulan <= 12) {
            $groups[$key]['months'][$year][$bulan] = [
                'tahun' => $year,
                'bulan' => $bulan,
                'sulawesi_tengah' => $sulteng,
                'banggai' => $banggai,
            ];
        } else {
            $groups[$key]['rows'][$year] = [
                'tahun' => $year,
                'sulawesi_tengah' => $sulteng,
                'banggai' => $banggai,
            ];
        }
    }
    foreach ($groups as &$group) {
        ksort($group['rows']);
        foreach ($group['months'] as &$monthRows) {
            ksort($monthRows);
        }
        unset($monthRows);
        ksort($group['months']);
    }
    unset($group);
    return $groups;
}

function comparison_detect_delimiter(string $raw): string
{
    $sample = '';
    foreach (preg_split('/\r\n|\r|\n/', $raw) ?: [] as $line) {
        if (trim($line) !== '' && !str_starts_with(ltrim($line), '#')) {
            $sample = $line;
            break;
        }
    }
    $comma = substr_count($sample, ',');
    $semi = substr_count($sample, ';');
    $tab = substr_count($sample, "\t");
    if ($semi > $comma && $semi >= $tab) {
        return ';';
    }
    if ($tab > $comma && $tab > $semi) {
        return "\t";
    }
    return ',';
}

/**
 * Membaca CSV/teks perbandingan dan mengembalikan baris yang sudah dinormalisasi.
 * Melempar InvalidArgumentException jika header wajib tidak ditemukan.
 */
function loadFileRows(): array
{
    $csvPath = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'perbandingan_sulteng.csv';
    if (!is_file($csvPath)) {
        return [];
    }
    $raw = (string) @file_get_contents($csvPath);
    if (trim($raw) === '') {
        return [];
    }
    try {
        return comparison_normalize_csv($raw)['rows'];
    } catch (Throwable $e) {
        return [];
    }
}

function comparison_normalize_csv(string $raw): array
{
    $raw = preg_replace('/^\xEF\xBB\xBF/', '', $raw) ?? $raw;
    if (trim($raw) === '') {
        throw new InvalidArgumentException('File/teks CSV kosong.');
    }
    $delimiter = comparison_detect_delimiter($raw);
    $handle = fopen('php://temp', 'r+');
    if ($handle === false) {
        throw new RuntimeException('Tidak dapat membaca data CSV.');
    }
    fwrite($handle, $raw);
    rewind($handle);

    $allRows = [];
    while (($candidate = fgetcsv($handle, 0, $delimiter, '"', '\\')) !== false) {
        if ($candidate === [null]) {
            continue;
        }
        if (count(array_filter($candidate, static fn($cell) => trim((string) $cell) !== '')) === 0) {
            continue;
        }
        $allRows[] = $candidate;
        if (count($allRows) >= 5000) {
            break;
        }
    }
    fclose($handle);

    if ($allRows === []) {
        throw new InvalidArgumentException('File/teks CSV kosong.');
    }

    $columnFinders = [
        'topik' => ['topik', 'topic'],
        'indikator' => ['indikator', 'indicator', 'nama indikator', 'nama'],
        'tahun' => ['tahun', 'year'],
        'bulan' => ['bulan', 'month'],
        'banggai' => ['banggai', 'nilai banggai', 'kabupaten banggai'],
        'sulteng' => ['sulawesi tengah', 'sulteng', 'nilai sulawesi tengah', 'provinsi'],
        'satuan' => ['satuan', 'unit'],
        'catatan' => ['catatan', 'note', 'keterangan'],
    ];
    $findIn = static function (array $slugIndex, array $keys): ?int {
        foreach ($keys as $key) {
            $slug = comparison_slug($key);
            if (isset($slugIndex[$slug])) {
                return $slugIndex[$slug];
            }
        }
        return null;
    };

    $headerIndex = null;
    $index = [];
    $limit = min(count($allRows), 30);
    for ($ri = 0; $ri < $limit; $ri++) {
        $candidate = $allRows[$ri];
        $first = trim((string) ($candidate[0] ?? ''));
        if (str_starts_with($first, '#')) {
            continue;
        }
        $slugIndex = [];
        foreach ($candidate as $i => $name) {
            $slug = comparison_slug((string) $name);
            if ($slug !== '' && !isset($slugIndex[$slug])) {
                $slugIndex[$slug] = $i;
            }
        }
        if (
            $findIn($slugIndex, $columnFinders['indikator']) !== null
            && $findIn($slugIndex, $columnFinders['tahun']) !== null
            && $findIn($slugIndex, $columnFinders['sulteng']) !== null
        ) {
            $headerIndex = $ri;
            $index = $slugIndex;
            break;
        }
    }
    if ($headerIndex === null) {
        throw new InvalidArgumentException('Format header tidak sesuai. Gunakan kolom: topik, indikator, tahun, banggai, sulawesi_tengah, satuan, catatan.');
    }

    $iTopik = $findIn($index, $columnFinders['topik']);
    $iIndikator = $findIn($index, $columnFinders['indikator']);
    $iTahun = $findIn($index, $columnFinders['tahun']);
    $iBulan = $findIn($index, $columnFinders['bulan']);
    $iBanggai = $findIn($index, $columnFinders['banggai']);
    $iSulteng = $findIn($index, $columnFinders['sulteng']);
    $iSatuan = $findIn($index, $columnFinders['satuan']);
    $iCatatan = $findIn($index, $columnFinders['catatan']);

    $cell = static function (array $row, ?int $idx): string {
        return $idx === null ? '' : trim((string) ($row[$idx] ?? ''));
    };

    $rows = [];
    $warnings = [];
    $rawRows = 0;
    $skipped = 0;
    for ($ri = $headerIndex + 1; $ri < count($allRows); $ri++) {
        $row = $allRows[$ri];
        $first = trim((string) ($row[0] ?? ''));
        if (str_starts_with($first, '#')) {
            continue;
        }
        if (count(array_filter($row, static fn($cell) => trim((string) $cell) !== '')) === 0) {
            continue;
        }
        $rawRows++;
        $rowLabel = 'Baris ' . ($rawRows + 1);

        $indikator = $cell($row, $iIndikator);
        if ($indikator === '') {
            $skipped++;
            if (count($warnings) < 8) {
                $warnings[] = $rowLabel . ': nama indikator kosong, dilewati.';
            }
            continue;
        }

        $tahunRaw = $cell($row, $iTahun);
        if (!preg_match('/\b(20\d{2})\b/', $tahunRaw, $tm)) {
            $skipped++;
            if (count($warnings) < 8) {
                $warnings[] = $rowLabel . ': tahun "' . $tahunRaw . '" tidak valid, dilewati.';
            }
            continue;
        }
        $tahun = (int) $tm[1];
        if ($tahun < 2000 || $tahun > 2100) {
            $skipped++;
            if (count($warnings) < 8) {
                $warnings[] = $rowLabel . ': tahun di luar rentang 2000-2100, dilewati.';
            }
            continue;
        }

        $bulan = null;
        $bulanRaw = $cell($row, $iBulan);
        if ($bulanRaw !== '') {
            $bulan = comparison_parse_month($bulanRaw);
            if ($bulan === null) {
                $skipped++;
                if (count($warnings) < 8) {
                    $warnings[] = $rowLabel . ': bulan "' . $bulanRaw . '" tidak valid, dilewati.';
                }
                continue;
            }
        }

        $sulteng = comparison_num($cell($row, $iSulteng));
        if ($sulteng === null) {
            $skipped++;
            if (count($warnings) < 8) {
                $warnings[] = $rowLabel . ': nilai Sulawesi Tengah kosong/tidak valid, dilewati.';
            }
            continue;
        }
        $banggai = $iBanggai === null ? null : comparison_num($cell($row, $iBanggai));
        $topik = $cell($row, $iTopik);
        $topik = function_exists('mb_strtolower') ? mb_strtolower($topik, 'UTF-8') : strtolower($topik);
        $key = comparison_canonical_key($topik, $indikator);

        $rows[] = [
            'key' => $key,
            'topik' => $topik,
            'indikator' => $indikator,
            'tahun' => $tahun,
            'bulan' => $bulan,
            'banggai' => $banggai,
            'sulawesi_tengah' => $sulteng,
            'satuan' => $cell($row, $iSatuan),
            'catatan' => $cell($row, $iCatatan),
        ];
    }

    return [
        'rows' => $rows,
        'warnings' => $warnings,
        'raw_rows' => $rawRows,
        'skipped' => $skipped,
    ];
}

function comparison_plain_num(?float $value): string
{
    if ($value === null) {
        return '';
    }
    $text = rtrim(rtrim(sprintf('%.10F', $value), '0'), '.');
    return $text === '' || $text === '-0' ? '0' : $text;
}

function comparison_csv_string(array $rows): string
{
    $handle = fopen('php://temp', 'r+');
    if ($handle === false) {
        return '';
    }
    $hasMonth = false;
    foreach ($rows as $row) {
        if (is_array($row) && comparison_parse_month($row['bulan'] ?? '') !== null) {
            $hasMonth = true;
            break;
        }
    }
    $header = ['topik', 'indikator', 'tahun'];
    if ($hasMonth) {
        $header[] = 'bulan';
    }
    array_push($header, 'banggai', 'sulawesi_tengah', 'satuan', 'catatan');
    fputcsv($handle, $header, ',', '"', '');
    foreach ($rows as $row) {
        if (!is_array($row)) {
            continue;
        }
        $line = [
            (string) ($row['topik'] ?? ''),
            (string) ($row['indikator'] ?? ''),
            (int) ($row['tahun'] ?? 0),
        ];
        if ($hasMonth) {
            $bulan = comparison_parse_month($row['bulan'] ?? '');
            $line[] = $bulan !== null ? (comparison_month_names()[$bulan] ?? '') : '';
        }
        array_push(
            $line,
            comparison_plain_num(isset($row['banggai']) && $row['banggai'] !== null ? (float) $row['banggai'] : null),
            comparison_plain_num(isset($row['sulawesi_tengah']) && $row['sulawesi_tengah'] !== null ? (float) $row['sulawesi_tengah'] : null),
            (string) ($row['satuan'] ?? ''),
            (string) ($row['catatan'] ?? '')
        );
        fputcsv($handle, $line, ',', '"', '');
    }
    rewind($handle);
    $csv = stream_get_contents($handle);
    fclose($handle);
    return $csv === false ? '' : $csv;
}

function comparison_row_identity(array $row): string
{
    $bulan = comparison_parse_month($row['bulan'] ?? '');
    return (string) ($row['key'] ?? '') . '|' . (int) ($row['tahun'] ?? 0) . '|' . ($bulan ?? 0);
}

function comparison_merge_rows(array $existing, array $incoming, bool $replace = false): array
{
    $merged = [];
    if (!$replace) {
        foreach ($existing as $row) {
            if (!is_array($row) || !isset($row['key'], $row['tahun'])) {
                continue;
            }
            $row['bulan'] = comparison_parse_month($row['bulan'] ?? '');
            $merged[comparison_row_identity($row)] = $row;
        }
    }
    foreach ($incoming as $row) {
        if (!is_array($row) || !isset($row['tahun'])) {
            continue;
        }
        $indikator = (string) ($row['indikator'] ?? '');
        if ($indikator === '') {
            continue;
        }
        $topik = (string) ($row['topik'] ?? '');
        $key = isset($row['key']) && (string) $row['key'] !== ''
            ? (string) $row['key']
            : comparison_canonical_key($topik, $indikator);
        $item = $row;
        $item['key'] = $key;
        $item['tahun'] = (int) $row['tahun'];
        $item['bulan'] = comparison_parse_month($row['bulan'] ?? '');
        unset($item['recognized']);
        $mapKey = comparison_row_identity($item);
        if (!$replace && isset($merged[$mapKey]) && is_array($merged[$mapKey])) {
            $previous = $merged[$mapKey];
            if (($item['banggai'] ?? null) === null && ($previous['banggai'] ?? null) !== null) {
                $item['banggai'] = $previous['banggai'];
            }
            foreach (['topik', 'satuan', 'catatan'] as $field) {
                if (trim((string) ($item[$field] ?? '')) === '' && trim((string) ($previous[$field] ?? '')) !== '') {
                    $item[$field] = $previous[$field];
                }
            }
        }
        $merged[$mapKey] = $item;
    }
    $rows = array_values($merged);
    usort($rows, static function (array $a, array $b): int {
        $topicCompare = strcmp((string) ($a['topik'] ?? ''), (string) ($b['topik'] ?? ''));
        if ($topicCompare !== 0) {
            return $topicCompare;
        }
        $keyCompare = strcmp((string) ($a['key'] ?? ''), (string) ($b['key'] ?? ''));
        if ($keyCompare !== 0) {
            return $keyCompare;
        }
        $yearCompare = (int) ($a['tahun'] ?? 0) <=> (int) ($b['tahun'] ?? 0);
        if ($yearCompare !== 0) {
            return $yearCompare;
        }
        return (int) ($a['bulan'] ?? 0) <=> (int) ($b['bulan'] ?? 0);
    });
    return $rows;
}

function comparison_format_number(?float $value, int $decimals = 2): string
{
    if ($value === null) {
        return '-';
    }
    if (abs($value - round($value)) < 1e-9 && abs($value) >= 100) {
        return number_format($value, 0, ',', '.');
    }
    $text = number_format($value, $decimals, ',', '.');
    return rtrim(rtrim($text, '0'), ',');
}

function comparison_month_index_map(array $labels): array
{
    $map = [];
    foreach ($labels as $idx => $label) {
        $num = comparison_parse_month((string) $label);
        if ($num !== null && $num >= 1 && $num <= 12) {
            $map[(int) $idx] = $num;
        }
    }
    return $map;
}

function comparison_extract_years(string $text): array
{
    if (!preg_match_all('/\b(20\d{2})\b/', $text, $m)) {
        return [];
    }
    $years = array_values(array_unique(array_map('intval', $m[1] ?? [])));
    sort($years);
    return $years;
}

function comparison_attach_chart(array $chart): array
{
    $groups = comparison_load();
    if ($groups === []) {
        return $chart;
    }
    $labels = isset($chart['labels']) && is_array($chart['labels']) ? $chart['labels'] : [];
    $axisMonth = (($chart['axis'] ?? '') === 'month');
    $numericIdx = [];
    $monthIdx = [];
    if ($axisMonth) {
        $monthIdx = comparison_month_index_map($labels);
        if ($monthIdx === []) {
            return $chart;
        }
    } else {
        foreach ($labels as $idx => $label) {
            if (preg_match('/^(20\d{2})$/', trim((string) $label), $m)) {
                $numericIdx[(int) $idx] = (int) $m[1];
            }
        }
        if ($numericIdx === []) {
            return $chart;
        }
    }

    $series = isset($chart['series']) && is_array($chart['series']) ? $chart['series'] : [];
    $keys = isset($chart['indicator_keys']) && is_array($chart['indicator_keys']) ? $chart['indicator_keys'] : [];
    $monthNames = comparison_month_names();
    $newSeries = [];
    $comparisons = [];
    $any = false;
    foreach ($series as $index => $item) {
        if (!is_array($item)) {
            continue;
        }
        $baseValues = isset($item['values']) && is_array($item['values']) ? $item['values'] : [];
        $baseName = trim((string) ($item['name'] ?? ''));
        $chartKey = (string) ($keys[$index] ?? '');
        $canonical = comparison_key_from_chart_key($chartKey);
        $group = $canonical !== '' && isset($groups[$canonical]) ? $groups[$canonical] : null;
        if (!$group) {
            $newSeries[] = $item;
            continue;
        }

        if ($axisMonth) {
            $year = null;
            if (preg_match('/^(20\d{2})$/', $baseName, $ym)) {
                $year = (int) $ym[1];
            }
            if ($year === null) {
                $titleYears = comparison_extract_years(
                    (string) ($chart['title'] ?? '') . ' ' . (string) ($chart['highlightLabel'] ?? '')
                );
                if ($titleYears !== []) {
                    $year = max($titleYears);
                }
            }
            $monthRows = ($year !== null && isset($group['months'][$year]) && is_array($group['months'][$year]))
                ? $group['months'][$year]
                : [];
            if (
                $monthRows === []
                && $year !== null
                && isset($group['rows'][$year])
                && is_array($group['rows'][$year])
                && ($group['rows'][$year]['sulawesi_tengah'] ?? null) !== null
            ) {
                $annualRow = $group['rows'][$year];
                $monthRows = [12 => [
                    'tahun' => $year,
                    'bulan' => 12,
                    'sulawesi_tengah' => $annualRow['sulawesi_tengah'],
                    'banggai' => $annualRow['banggai'] ?? null,
                    'annual' => true,
                ]];
            }
            if ($monthRows === []) {
                $newSeries[] = $item;
                continue;
            }
            $provValues = array_fill(0, count($labels), null);
            $filledBase = $baseValues;
            $rows = [];
            $hasProv = false;
            $baseUpdated = false;
            foreach ($monthIdx as $idx => $monthNum) {
                $monthData = $monthRows[$monthNum] ?? null;
                if (!is_array($monthData)) {
                    continue;
                }
                $sulteng = $monthData['sulawesi_tengah'] ?? null;
                if ($sulteng === null) {
                    continue;
                }
                $hasProv = true;
                $provValues[$idx] = (float) $sulteng;
                $baseVal = isset($baseValues[$idx]) && is_numeric($baseValues[$idx]) ? (float) $baseValues[$idx] : null;
                $csvBanggai = isset($monthData['banggai']) && $monthData['banggai'] !== null ? (float) $monthData['banggai'] : null;
                if ($baseVal === null && $csvBanggai !== null) {
                    $baseVal = $csvBanggai;
                    $filledBase[$idx] = $csvBanggai;
                    $baseUpdated = true;
                }
                $row = [
                    'year' => $year,
                    'bulan' => (int) $monthNum,
                    'period' => !empty($monthData['annual'])
                        ? ('Tahunan ' . $year)
                        : (($monthNames[(int) $monthNum] ?? (string) $labels[$idx]) . ' ' . $year),
                    'banggai' => $baseVal,
                    'sulawesi_tengah' => (float) $sulteng,
                    'difference' => $baseVal !== null ? $baseVal - (float) $sulteng : null,
                    'share_percent' => null,
                ];
                if ($baseVal !== null && (float) $sulteng != 0.0 && comparison_is_additive($canonical)) {
                    $row['share_percent'] = ($baseVal / (float) $sulteng) * 100.0;
                }
                $rows[] = $row;
            }
            if (!$hasProv) {
                $newSeries[] = $item;
                continue;
            }
            $any = true;
            $newItem = $item;
            $newItem['name'] = $baseName !== '' ? $baseName . ' (Banggai)' : 'Kabupaten Banggai';
            if ($baseUpdated) {
                $newItem['values'] = $filledBase;
            }
            $newSeries[] = $newItem;
            $newSeries[] = [
                'name' => $baseName !== '' ? $baseName . ' (Sulawesi Tengah)' : 'Sulawesi Tengah',
                'values' => $provValues,
            ];
            $comparisons[] = [
                'key' => $canonical,
                'indicator' => $baseName !== '' ? $baseName : (string) ($group['indikator'] ?? ''),
                'unit' => (string) ($chart['unit'] ?? ''),
                'region' => 'Sulawesi Tengah',
                'additive' => comparison_is_additive($canonical),
                'monthly' => true,
                'rows' => $rows,
            ];
            continue;
        }

        $provValues = array_fill(0, count($labels), null);
        $rows = [];
        $hasProv = false;
        foreach ($numericIdx as $idx => $year) {
            $sulteng = $group['rows'][$year]['sulawesi_tengah'] ?? null;
            if ($sulteng === null) {
                continue;
            }
            $hasProv = true;
            $provValues[$idx] = $sulteng;
            $csvBanggai = $group['rows'][$year]['banggai'] ?? null;
            $banggai = isset($baseValues[$idx]) && is_numeric($baseValues[$idx])
                ? (float) $baseValues[$idx]
                : ($csvBanggai !== null ? (float) $csvBanggai : null);
            $row = [
                'year' => $year,
                'banggai' => $banggai,
                'sulawesi_tengah' => $sulteng,
                'difference' => $banggai !== null ? $banggai - $sulteng : null,
                'share_percent' => null,
            ];
            if ($banggai !== null && $sulteng != 0.0 && comparison_is_additive($canonical)) {
                $row['share_percent'] = ($banggai / $sulteng) * 100.0;
            }
            $rows[] = $row;
        }
        if (!$hasProv) {
            $newSeries[] = $item;
            continue;
        }
        $any = true;
        $newItem = $item;
        $newItem['name'] = $baseName !== '' ? $baseName . ' (Banggai)' : 'Kabupaten Banggai';
        $newSeries[] = $newItem;
        $newSeries[] = [
            'name' => $baseName !== '' ? $baseName . ' (Sulawesi Tengah)' : 'Sulawesi Tengah',
            'values' => $provValues,
        ];
        $comparisons[] = [
            'key' => $canonical,
            'indicator' => $baseName !== '' ? $baseName : (string) ($group['indikator'] ?? ''),
            'unit' => (string) ($chart['unit'] ?? ''),
            'region' => 'Sulawesi Tengah',
            'additive' => comparison_is_additive($canonical),
            'rows' => $rows,
        ];
    }
    if (!$any) {
        return $chart;
    }
    $chart['series'] = $newSeries;
    $chart['comparison'] = $comparisons;
    return $chart;
}

function comparison_detect_query_month(string $normalizedQuery): ?int
{
    $q = ' ' . comparison_norm_phrase($normalizedQuery) . ' ';
    $aliases = [
        1 => ['januari', 'jan'], 2 => ['februari', 'feb'], 3 => ['maret', 'mar'],
        4 => ['april', 'apr'], 5 => ['mei'], 6 => ['juni', 'jun'],
        7 => ['juli', 'jul'], 8 => ['agustus', 'agu', 'agt'], 9 => ['september', 'sep'],
        10 => ['oktober', 'okt'], 11 => ['november', 'nov'], 12 => ['desember', 'des'],
    ];
    foreach ($aliases as $month => $names) {
        foreach ($names as $name) {
            if (str_contains($q, ' ' . $name . ' ')) {
                return (int) $month;
            }
        }
    }
    return null;
}

function comparison_build_context(string $normalizedQuery, array $queryTopics = [], array $queryYears = []): string
{
    $groups = comparison_load();
    if ($groups === []) {
        return '';
    }
    $q = ' ' . comparison_norm_phrase($normalizedQuery) . ' ';
    $selected = [];
    $map = comparison_alias_map();
    foreach ($groups as $canonical => $group) {
        $matched = false;
        $aliases = $map[$canonical] ?? [];
        if ($aliases === []) {
            $aliases = [comparison_norm_phrase((string) ($group['indikator'] ?? ''))];
        }
        foreach ($aliases as $alias) {
            $normAlias = comparison_norm_phrase($alias);
            if ($normAlias !== '' && str_contains($q, ' ' . $normAlias . ' ')) {
                $matched = true;
                break;
            }
        }
        if ($matched) {
            $selected[$canonical] = true;
        }
    }
    if ($selected === []) {
        $defaults = [
            'kependudukan' => ['jumlah_penduduk', 'laju_pertumbuhan_penduduk', 'rasio_jenis_kelamin', 'persentase_penduduk', 'kepadatan_penduduk', 'penduduk_laki_laki', 'penduduk_perempuan'],
            'kemiskinan' => ['kemiskinan_pct', 'jumlah_miskin', 'garis_kemiskinan', 'p1', 'p2'],
            'ipm' => ['ipm'],
            'pengangguran' => ['tpt', 'tpak'],
            'pdrb' => ['pdrb_berlaku_total', 'pdrb_konstan_total', 'pdrb_perkapita', 'pertumbuhan_ekonomi'],
            'inflasi' => ['inflasi_yoy', 'inflasi_mtm', 'inflasi_ytd'],
        ];
        foreach ($queryTopics as $topic) {
            foreach ($defaults[(string) $topic] ?? [] as $k) {
                if (isset($groups[$k])) {
                    $selected[$k] = true;
                }
            }
        }
    }
    if ($selected === []) {
        return '';
    }
    $lines = [];
    $count = 0;
    $askedMonth = comparison_detect_query_month($normalizedQuery);
    $monthNames = comparison_month_names();
    foreach (array_keys($selected) as $key) {
        $group = $groups[$key];
        $rows = isset($group['rows']) && is_array($group['rows']) ? $group['rows'] : [];
        if ($rows !== []) {
            $years = array_keys($rows);
            if ($queryYears !== []) {
                $wanted = [];
                foreach ($queryYears as $year) {
                    if (isset($rows[(int) $year])) {
                        $wanted[] = (int) $year;
                    }
                }
                if ($wanted !== []) {
                    $years = $wanted;
                } else {
                    $years = [max($years)];
                }
            } else {
                $years = [max($years)];
            }
            foreach ($years as $year) {
                $row = $rows[$year] ?? null;
                if (!$row) {
                    continue;
                }
                $parts = ['Sulawesi Tengah ' . comparison_format_number($row['sulawesi_tengah']) . (($group['satuan'] ?? '') !== '' ? ' ' . $group['satuan'] : '')];
                if ($row['banggai'] !== null) {
                    $parts[] = 'Kabupaten Banggai ' . comparison_format_number($row['banggai']);
                    if (comparison_is_additive($key) && $row['sulawesi_tengah'] != 0.0 && $row['sulawesi_tengah'] !== null) {
                        $share = ($row['banggai'] / $row['sulawesi_tengah']) * 100.0;
                        $parts[] = 'kontribusi Banggai terhadap provinsi ' . comparison_format_number($share) . '%';
                    }
                }
                $lines[] = '- ' . $group['indikator'] . ' tahun ' . $year . ': ' . implode('; ', $parts);
                if (++$count >= 40) {
                    break 2;
                }
            }
        }

        $monthlyRows = isset($group['months']) && is_array($group['months']) ? $group['months'] : [];
        if ($monthlyRows !== []) {
            $availableYears = array_keys($monthlyRows);
            $years = [];
            if ($queryYears !== []) {
                foreach ($queryYears as $year) {
                    if (isset($monthlyRows[(int) $year])) {
                        $years[] = (int) $year;
                    }
                }
            }
            if ($years === []) {
                $years = [max($availableYears)];
            }
            sort($years);
            foreach ($years as $year) {
                $monthsForYear = $monthlyRows[$year] ?? [];
                if ($monthsForYear === []) {
                    continue;
                }
                $monthList = array_keys($monthsForYear);
                sort($monthList);
                if ($askedMonth !== null && isset($monthsForYear[$askedMonth])) {
                    $monthList = [$askedMonth];
                }
                $monthParts = [];
                foreach ($monthList as $monthNum) {
                    $mrow = $monthsForYear[(int) $monthNum] ?? null;
                    if (!$mrow || $mrow['sulawesi_tengah'] === null) {
                        continue;
                    }
                    $monthName = $monthNames[(int) $monthNum] ?? (string) $monthNum;
                    $piece = $monthName . ' ' . comparison_format_number((float) $mrow['sulawesi_tengah']);
                    if (($mrow['banggai'] ?? null) !== null) {
                        $piece .= ' (Banggai ' . comparison_format_number((float) $mrow['banggai']) . ')';
                    }
                    $monthParts[] = $piece;
                }
                if ($monthParts !== []) {
                    $unit = ($group['satuan'] ?? '') !== '' ? ' ' . $group['satuan'] : '';
                    $lines[] = '- ' . $group['indikator'] . ' tahun ' . $year . ' (bulanan, Sulawesi Tengah' . $unit . '): ' . implode('; ', $monthParts);
                    if (++$count >= 40) {
                        break 2;
                    }
                }
            }
        }
    }
    if ($lines === []) {
        return '';
    }
    return "DATA PEMBANDING SULAWESI TENGAH (gunakan untuk membandingkan dengan Kabupaten Banggai; kontribusi hanya untuk indikator yang dapat dijumlahkan seperti jumlah penduduk, jumlah penduduk miskin, dan PDRB):\n" . implode("\n", $lines);
}
