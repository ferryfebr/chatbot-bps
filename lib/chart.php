<?php

declare(strict_types=1);

/**
 * Membangun data grafik garis perbandingan antar tahun dari knowledge base
 * statistik (data/statistik.json). Dipanggil oleh api/chat.php setelah n8n
 * mengembalikan jawaban.
 */

function chart_norm(string $value): string
{
    $value = function_exists('mb_strtolower') ? mb_strtolower($value, 'UTF-8') : strtolower($value);
    $value = preg_replace('/[^\p{L}\p{N}]+/u', ' ', $value) ?? '';
    $value = preg_replace('/\s+/u', ' ', $value) ?? '';
    return trim($value);
}

function chart_parse_number($raw): ?float
{
    if (is_int($raw) || is_float($raw)) {
        $num = (float) $raw;
        return is_finite($num) ? $num : null;
    }
    $s = trim((string) $raw);
    if ($s === '' || $s === '-' || $s === '...') {
        return null;
    }
    if (preg_match('/(tidak|belum|n\/a|na)$/i', $s)) {
        return null;
    }
    $s = str_replace(["\xC2\xA0", ' '], '', $s);
    $s = preg_replace('/[^0-9,.\-]/', '', $s) ?? '';
    if ($s === '' || $s === '-' || !preg_match('/\d/', $s)) {
        return null;
    }
    $negative = str_starts_with($s, '-');
    $s = ltrim($s, '-');
    $hasDot = str_contains($s, '.');
    $hasComma = str_contains($s, ',');
    if ($hasDot && $hasComma) {
        if (strrpos($s, ',') > strrpos($s, '.')) {
            // 30.825,09 -> 30825.09
            $s = str_replace('.', '', $s);
            $s = str_replace(',', '.', $s);
        } else {
            $s = str_replace(',', '', $s);
        }
    } elseif ($hasComma) {
        $parts = explode(',', $s);
        if (count($parts) > 2) {
            $s = str_replace(',', '', $s);
        } else {
            $s = str_replace(',', '.', $s);
        }
    } elseif ($hasDot) {
        $parts = explode('.', $s);
        if (count($parts) > 2) {
            $s = str_replace('.', '', $s);
        } elseif (strlen($parts[1]) === 3 && strlen($parts[0]) >= 1 && strlen($parts[0]) <= 3 && $parts[0] !== '0') {
            // 417.863 -> 417863
            $s = $parts[0] . $parts[1];
        }
    }
    $num = (float) $s;
    if (!is_finite($num)) {
        return null;
    }
    return $negative ? -$num : $num;
}

function chart_parse_year_cell($cell): ?int
{
    $value = trim((string) $cell);
    if (preg_match('/^(20\d{2})\s*\*{0,2}$/', $value, $match)) {
        return (int) $match[1];
    }
    return null;
}

function chart_load_documents(): array
{
    static $documents = null;
    if ($documents !== null) {
        return $documents;
    }
    $documents = [];
    $file = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'statistik.json';
    if (!is_file($file)) {
        return $documents;
    }
    $payload = json_decode((string) file_get_contents($file), true);
    if (!is_array($payload) || !isset($payload['documents']) || !is_array($payload['documents'])) {
        return $documents;
    }
    foreach ($payload['documents'] as $document) {
        if (!is_array($document)) {
            continue;
        }
        $status = $document['status'] ?? null;
        if (is_string($status) && $status === 'draft') {
            continue;
        }
        $documents[] = $document;
    }
    foreach (chart_load_manual_documents() as $document) {
        if (!is_array($document)) {
            continue;
        }
        $status = $document['status'] ?? null;
        if (is_string($status) && $status === 'draft') {
            continue;
        }
        $documents[] = $document;
    }
    return $documents;
}

function chart_load_manual_documents(): array
{
    static $documents = null;
    if ($documents !== null) {
        return $documents;
    }
    $documents = [];
    $file = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'statistik_manual.json';
    if (!is_file($file)) {
        return $documents;
    }
    $payload = json_decode((string) file_get_contents($file), true);
    if (!is_array($payload) || !isset($payload['documents']) || !is_array($payload['documents'])) {
        return $documents;
    }
    foreach ($payload['documents'] as $document) {
        if (is_array($document)) {
            $documents[] = $document;
        }
    }
    return $documents;
}

function chart_macro_registry(): array
{
    return [
        'pertumbuhan ekonomi' => ['key' => 'pertumbuhan_ekonomi', 'title' => 'Pertumbuhan Ekonomi', 'unit' => 'Persen', 'max' => 6],
        'pdrb adhb' => ['key' => 'pdrb_adhb', 'title' => 'PDRB Atas Dasar Harga Berlaku (ADHB)', 'unit' => 'Miliar Rupiah', 'max' => 6],
        'pdrb adhk' => ['key' => 'pdrb_adhk', 'title' => 'PDRB Atas Dasar Harga Konstan (ADHK)', 'unit' => 'Miliar Rupiah', 'max' => 6],
        'pdrb perkapita' => ['key' => 'pdrb_perkapita', 'title' => 'PDRB per Kapita', 'unit' => 'Juta Rupiah', 'max' => 6],
        'jumlah penduduk' => ['key' => 'jumlah_penduduk_macro', 'title' => 'Jumlah Penduduk', 'unit' => 'Ribu Jiwa', 'max' => 7],
        'pertumbuhan penduduk' => ['key' => 'pertumbuhan_penduduk', 'title' => 'Pertumbuhan Penduduk', 'unit' => 'Persen', 'max' => 7],
        'penduduk miskin' => ['key' => 'kemiskinan_pct', 'title' => 'Persentase Penduduk Miskin', 'unit' => 'Persen', 'max' => 7],
        'penduduk miskin maret' => ['key' => 'kemiskinan_pct', 'title' => 'Persentase Penduduk Miskin', 'unit' => 'Persen', 'max' => 7],
        'jumlah penduduk miskin' => ['key' => 'jumlah_miskin', 'title' => 'Jumlah Penduduk Miskin', 'unit' => 'Ribu Jiwa', 'max' => 7],
        'kedalaman kemiskinan' => ['key' => 'p1', 'title' => 'Indeks Kedalaman Kemiskinan (P1)', 'unit' => 'Indeks', 'max' => 7],
        'keparahan kemiskinan' => ['key' => 'p2', 'title' => 'Indeks Keparahan Kemiskinan (P2)', 'unit' => 'Indeks', 'max' => 7],
        'garis kemiskinan' => ['key' => 'garis_kemiskinan', 'title' => 'Garis Kemiskinan', 'unit' => 'Rp/kapita/bulan', 'max' => 7],
        'pengangguran terbuka' => ['key' => 'tpt', 'title' => 'Tingkat Pengangguran Terbuka (TPT)', 'unit' => 'Persen', 'max' => 7],
        'tingkat partisipasi angkatan kerja' => ['key' => 'tpak', 'title' => 'Tingkat Partisipasi Angkatan Kerja (TPAK)', 'unit' => 'Persen', 'max' => 7],
        'indeks gini rasio' => ['key' => 'gini_ratio', 'title' => 'Gini Ratio Kabupaten Banggai', 'unit' => 'Indeks', 'max' => 7],
        'umur harapan hidup' => ['key' => 'uhh', 'title' => 'Umur Harapan Hidup (UHH)', 'unit' => 'Tahun', 'max' => 7],
        'harapan lama sekolah' => ['key' => 'hls', 'title' => 'Harapan Lama Sekolah (HLS)', 'unit' => 'Tahun', 'max' => 7],
        'rata2 lama sekolah' => ['key' => 'rls', 'title' => 'Rata-rata Lama Sekolah (RLS)', 'unit' => 'Tahun', 'max' => 7],
        'pengeluaran perkapita disesuaikan' => ['key' => 'pengeluaran_perkapita', 'title' => 'Pengeluaran per Kapita Disesuaikan', 'unit' => 'Ribu Rupiah', 'max' => 7],
        'hampir miskin' => ['key' => 'hampir_miskin', 'title' => 'Hampir Miskin (1-1,5 GK)', 'unit' => 'Jiwa', 'max' => 7],
        'aspiring middle class menuju kelas menengah' => ['key' => 'aspiring_middle_class', 'title' => 'Aspiring Middle Class - Menuju Kelas Menengah (1,5-3,5 GK)', 'unit' => 'Jiwa', 'max' => 7],
        'kelas menengah' => ['key' => 'kelas_menengah', 'title' => 'Kelas Menengah (3,5-17 GK)', 'unit' => 'Jiwa', 'max' => 7],
    ];
}

function chart_macro_series(): array
{
    static $series = null;
    if ($series !== null) {
        return $series;
    }
    $series = [];
    $registry = chart_macro_registry();
    foreach (chart_load_manual_documents() as $doc) {
        $title = chart_norm((string) ($doc['title'] ?? ''));
        if ($title !== 'indikator makro') {
            continue;
        }
        $lines = preg_split('/\r\n|\r|\n/', (string) ($doc['text'] ?? '')) ?: [];
        foreach ($lines as $line) {
            if (stripos($line, 'penduduk miskin ekstrem') !== false) {
                continue;
            }
            $pairMatches = [];
            if (str_contains($line, '|') && preg_match_all('/(20\d{2})\s*=\s*(-?[\d.,]+)/u', $line, $pairMatches, PREG_SET_ORDER)) {
                $namePart = trim(explode('|', $line, 2)[0]);
                $nameNoParen = preg_replace('/\([^)]*\)/u', ' ', $namePart) ?? $namePart;
                $normName = chart_norm($nameNoParen);
                if (isset($registry[$normName])) {
                    $meta = $registry[$normName];
                    $pairs = [];
                    foreach ($pairMatches as $match) {
                        $value = chart_parse_number($match[2]);
                        if ($value !== null) {
                            $pairs[(int) $match[1]] = $value;
                        }
                    }
                    $item = chart_series('macro-indikator', 'makro', $meta['key'], $meta['title'], $meta['unit'], $pairs, [
                        'label' => '',
                        'doc_title' => 'indikator makro',
                    ]);
                    if ($item) {
                        $series[] = $item;
                    }
                } elseif (preg_match('/^[^|]+/', $line)) {
                    // Indikator baru di data makro otomatis dikenali tanpa mengubah kode.
                    $unitRaw = '';
                    $title = trim($namePart);
                    if (preg_match('/\(([^)]*)\)/u', $namePart, $parenMatch)) {
                        $unitRaw = trim($parenMatch[1]);
                        $title = trim(preg_replace('/\([^)]*\)/u', ' ', $namePart) ?? $namePart);
                        $title = trim(preg_replace('/\s+/u', ' ', $title) ?? $title);
                    }
                    $unitRawLower = chart_norm($unitRaw);
                    if (str_contains($unitRawLower, 'persen') || str_contains($unitRaw, '%')) {
                        $unit = 'Persen';
                    } elseif (str_contains($unitRawLower, 'juta') && str_contains($unitRawLower, 'rupiah')) {
                        $unit = 'Juta Rupiah';
                    } elseif (str_contains($unitRawLower, 'miliar') && str_contains($unitRawLower, 'rupiah')) {
                        $unit = 'Miliar Rupiah';
                    } elseif (str_contains($unitRawLower, 'rupiah') || str_contains($unitRawLower, 'rp')) {
                        $unit = 'Rupiah';
                    } elseif (str_contains($unitRawLower, 'ribu')) {
                        $unit = 'Ribu Jiwa';
                    } elseif (str_contains($unitRawLower, 'jiwa')) {
                        $unit = 'Jiwa';
                    } elseif (str_contains($unitRawLower, 'tahun')) {
                        $unit = 'Tahun';
                    } elseif (str_contains($unitRawLower, 'indeks')) {
                        $unit = 'Indeks';
                    } else {
                        $unit = $unitRaw !== '' ? ucfirst($unitRaw) : '';
                    }
                    $pairs = [];
                    foreach ($pairMatches as $match) {
                        $value = chart_parse_number($match[2]);
                        if ($value !== null) {
                            $pairs[(int) $match[1]] = $value;
                        }
                    }
                    $autoKey = 'macro_' . trim(preg_replace('/\s+/', '_', chart_norm($title)) ?? '', '_');
                    if ($title !== '' && count($pairs) >= 2) {
                        $item = chart_series('macro-indikator', 'makro', $autoKey, $title, $unit, $pairs, [
                            'label' => '',
                            'doc_title' => 'indikator makro',
                        ]);
                        if ($item) {
                            $series[] = $item;
                        }
                    }
                }
                continue;
            }
            $cells = array_map(static function ($cell): string {
                return trim((string) $cell);
            }, explode('|', $line));
            $yearPos = null;
            foreach ($cells as $idx => $cell) {
                if (strcasecmp($cell, 'tahunan') === 0) {
                    $yearPos = $idx;
                    break;
                }
            }
            if ($yearPos === null || $yearPos < 1 || count($cells) <= $yearPos + 1) {
                continue;
            }
            $rawName = trim((string) $cells[$yearPos - 1]);
            $nameNoParen = preg_replace('/\([^)]*\)/u', ' ', $rawName) ?? $rawName;
            $normName = chart_norm($nameNoParen);
            if (!isset($registry[$normName])) {
                continue;
            }
            $meta = $registry[$normName];
            $vals = [];
            for ($k = $yearPos + 1, $len = count($cells); $k < $len && count($vals) < (int) $meta['max']; $k++) {
                $cell = $cells[$k];
                if ($cell === '') {
                    continue;
                }
                if ($cell === '-' || $cell === '–') {
                    $vals[] = null;
                    continue;
                }
                $num = chart_parse_number($cell);
                if ($num === null) {
                    break;
                }
                $vals[] = $num;
            }
            $cellCount = count($vals);
            if ($cellCount < 6) {
                continue;
            }
            $pairs = [];
            foreach ($vals as $idx => $value) {
                if ($value === null) {
                    continue;
                }
                $pairs[2020 + $idx] = $value;
            }
            $item = chart_series('macro-indikator', 'makro', $meta['key'], $meta['title'], $meta['unit'], $pairs, [
                'label' => '',
                'doc_title' => 'indikator makro',
            ]);
            if ($item) {
                $series[] = $item;
            }
        }
    }
    return $series;
}

function chart_cells_from_text(string $text): array
{
    $rows = [];
    $lines = preg_split('/\r\n|\r|\n/', $text) ?: [];
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || !str_contains($line, '|')) {
            continue;
        }
        if (preg_match('/^(SUMBER|TOPIK|SHEET|TAHUN|BULAN|CATATAN|PERINGATAN)\s*:/i', $line)) {
            continue;
        }
        $rows[] = array_map(static function ($cell): string {
            return trim((string) $cell);
        }, explode('|', $line));
    }
    return $rows;
}

function chart_detect_years(string $message): array
{
    $years = [];
    if (preg_match_all('/\b(20\d{2})\b/u', $message, $matches)) {
        foreach ($matches[1] as $year) {
            $years[] = (int) $year;
        }
    }
    if (preg_match('/\b(20\d{2})\s*(?:-|sampai|hingga|s\s*d|sd)\s*(20\d{2})\b/iu', $message, $range)) {
        $from = min((int) $range[1], (int) $range[2]);
        $to = max((int) $range[1], (int) $range[2]);
        if ($to - $from <= 10) {
            for ($year = $from; $year <= $to; $year++) {
                $years[] = $year;
            }
        }
    }
    $years = array_values(array_unique($years));
    sort($years);
    return $years;
}

function chart_detect_month(string $normalizedQuery): string
{
    $months = [
        'januari' => 'Januari', 'februari' => 'Februari', 'maret' => 'Maret',
        'april' => 'April', 'mei' => 'Mei', 'juni' => 'Juni',
        'juli' => 'Juli', 'agustus' => 'Agustus', 'september' => 'September',
        'oktober' => 'Oktober', 'november' => 'November', 'desember' => 'Desember',
    ];
    foreach ($months as $needle => $label) {
        if (preg_match('/\b' . $needle . '\b/u', $normalizedQuery)) {
            return $label;
        }
    }
    return 'Desember';
}

function chart_detect_topic(string $message, array $sources = []): ?string
{
    $q = chart_norm($message);
    if ($q === '') {
        return chart_topic_from_sources($sources);
    }
    if (preg_match('/\b(miskin|kemiskinan|gini|ketimpangan|poverty|poor)\b/u', $q)
        || str_contains($q, 'garis kemiskinan')
        || preg_match('/\bp1\b|\bp2\b/u', $q)) {
        return 'kemiskinan';
    }
    if (preg_match('/\b(pengangguran|tpt|tpak|unemployment|unemployed|jobless)\b/u', $q)
        || str_contains($q, 'tenaga kerja') || str_contains($q, 'angkatan kerja')
        || str_contains($q, 'partisipasi angkatan kerja')) {
        return 'pengangguran';
    }
    if (str_contains($q, 'pdrb') || str_contains($q, 'produk domestik regional bruto')
        || str_contains($q, 'lapangan usaha') || str_contains($q, 'grdp')
        || str_contains($q, 'pertumbuhan ekonomi')) {
        return 'pdrb';
    }
    if (str_contains($q, 'ipm') || str_contains($q, 'pembangunan manusia')
        || str_contains($q, 'harapan hidup') || str_contains($q, 'umur harapan')
        || str_contains($q, 'harapan lama sekolah') || str_contains($q, 'lama sekolah')
        || str_contains($q, 'pengeluaran perkapita') || str_contains($q, 'pengeluaran per kapita')
        || preg_match('/\b(uhh|hls|rls|hdi)\b/u', $q)) {
        return 'ipm';
    }
    if (str_contains($q, 'inflasi') || str_contains($q, 'ihk') || str_contains($q, 'indeks harga')
        || str_contains($q, 'inflation') || str_contains($q, 'cpi')) {
        return 'inflasi';
    }
    if (preg_match('/\b(penduduk|kependudukan|kecamatan|kepadatan|populasi|warga|jiwa|population|residents)\b/u', $q)
        || str_contains($q, 'rasio jenis kelamin') || str_contains($q, 'sex ratio') || str_contains($q, 'laju pertumbuhan')) {
        return 'kependudukan';
    }
    return chart_topic_from_sources($sources);
}

function chart_topic_from_sources(array $sources): ?string
{
    $counts = [];
    foreach ($sources as $source) {
        if (!is_array($source)) {
            continue;
        }
        $topik = strtolower(trim((string) ($source['topik'] ?? '')));
        if ($topik !== '') {
            $counts[$topik] = ($counts[$topik] ?? 0) + 1;
        }
    }
    if (!$counts) {
        return null;
    }
    arsort($counts);
    return (string) array_key_first($counts);
}

function chart_series(string $docId, string $topic, string $key, string $title, string $unit, array $pairs, array $extra = []): array
{
    $years = [];
    $values = [];
    foreach ($pairs as $year => $value) {
        $year = (int) $year;
        if ($year < 2000 || $year > 2100 || $value === null || !is_finite((float) $value)) {
            continue;
        }
        $years[] = $year;
        $values[] = (float) $value;
    }
    if (count($years) < 2) {
        return [];
    }
    $combined = array_combine($years, $values);
    ksort($combined);
    return array_merge([
        'doc_id' => $docId,
        'topic' => $topic,
        'key' => $key,
        'title' => $title,
        'unit' => $unit,
        'years' => array_keys($combined),
        'values' => array_values($combined),
    ], $extra);
}

function chart_doc_indicator_meta(array $doc, string $rawLabel = ''): array
{
    $title = trim((string) ($doc['title'] ?? ''));
    $topik = (string) ($doc['topik'] ?? '');
    $label = trim(preg_replace('/\s+/', ' ', $rawLabel) ?? '');
    $labelNorm = chart_norm($label);
    $titleNorm = chart_norm($title);

    if ($topik === 'ipm') {
        if (str_contains($titleNorm, 'menurut jenis kelamin')) {
            return ['', '', 'ipm_gender'];
        }
        return ['Indeks Pembangunan Manusia (IPM)', 'Persen', 'ipm'];
    }

    if ($topik === 'pengangguran') {
        return ['Tingkat Pengangguran Terbuka (TPT)', 'Persen', 'tpt'];
    }

    if ($topik === 'kemiskinan') {
        if (str_contains($titleNorm, 'jumlah dan persentase penduduk miskin')) {
            if ($labelNorm === 'p1') {
                return ['Indeks Kedalaman Kemiskinan (P1)', 'Indeks', 'p1'];
            }
            if ($labelNorm === 'p2') {
                return ['Indeks Keparahan Kemiskinan (P2)', 'Indeks', 'p2'];
            }
            if (str_contains($labelNorm, 'garis kemiskinan')) {
                return ['Garis Kemiskinan', 'Rp/kapita/bulan', 'garis_kemiskinan'];
            }
            if (str_contains($labelNorm, 'persentase')) {
                return ['Persentase Penduduk Miskin', 'Persen', 'kemiskinan_pct'];
            }
            if (str_contains($labelNorm, 'jumlah penduduk miskin')) {
                return ['Jumlah Penduduk Miskin', 'Ribu Jiwa', 'jumlah_miskin'];
            }
            return [$label !== '' ? $label : 'Kemiskinan', 'Persen', 'kemiskinan_lain'];
        }
        if (str_contains($titleNorm, 'indeks kedalaman kemiskinan')) {
            return ['Indeks Kedalaman Kemiskinan (P1)', 'Indeks', 'p1'];
        }
        if (str_contains($titleNorm, 'indeks keparahan kemiskinan')) {
            return ['Indeks Keparahan Kemiskinan (P2)', 'Indeks', 'p2'];
        }
        if (str_contains($titleNorm, 'garis kemiskinan')) {
            return ['Garis Kemiskinan', 'Rp/kapita/bulan', 'garis_kemiskinan'];
        }
        if (str_contains($titleNorm, 'persentase penduduk miskin')) {
            return ['Persentase Penduduk Miskin', 'Persen', 'kemiskinan_pct'];
        }
        return ['Kemiskinan', 'Persen', 'kemiskinan_lain'];
    }

    if ($topik === 'pdrb') {
        $isKonstan = str_contains(chart_norm((string) ($doc['text'] ?? '')), 'harga konstan');
        $suffix = $isKonstan ? 'Konstan' : 'Berlaku';
        $isTotal = $label === '' || str_contains($labelNorm, 'produk domestik regional bruto');
        if ($label !== '' && !str_contains($labelNorm, 'produk domestik regional bruto')) {
            return ['PDRB ' . $label . ' (' . $suffix . ')', 'Miliar Rupiah', 'pdrb_' . strtolower($suffix) . '_' . $label];
        }
        return ['PDRB Atas Dasar Harga ' . $suffix . ' (Total)', 'Miliar Rupiah', 'pdrb_' . strtolower($suffix) . '_total'];
    }

    if ($topik === 'kependudukan' && str_contains($titleNorm, 'persentase penduduk miskin')) {
        return ['Persentase Penduduk Miskin', 'Persen', 'kemiskinan_pct'];
    }

    $cleanTitle = preg_replace('/\s*-\s*(Sheet\d+|Tabel[^|]*)$/i', '', $title) ?? $title;
    $cleanTitle = preg_replace('/,\s*20\d{2}\s*[-–]\s*20\d{2}$/u', '', $cleanTitle) ?? $cleanTitle;
    return [trim($cleanTitle) !== '' ? trim($cleanTitle) : 'Data Statistik', '', 'generic'];
}

function chart_extract_wide_series(array $doc): array
{
    $text = (string) ($doc['text'] ?? '');
    $topik = (string) ($doc['topik'] ?? '');
    $docId = (string) ($doc['id'] ?? '');
    $rows = chart_cells_from_text($text);
    $series = [];
    $rowCount = count($rows);

    for ($i = 0; $i < $rowCount; $i++) {
        $header = $rows[$i];
        $yearCols = [];
        foreach ($header as $col => $cell) {
            $year = chart_parse_year_cell($cell);
            if ($year !== null) {
                $yearCols[$col] = $year;
            }
        }
        if (count($yearCols) < 2) {
            continue;
        }
        $yearValues = array_values($yearCols);
        if (count($yearValues) !== count(array_unique($yearValues))) {
            // Header menduplikasi tahun (mis. laki-laki/perempuan) tidak dipakai.
            continue;
        }
        $firstYearCol = min(array_keys($yearCols));
        $shifted = $firstYearCol === 0;
        $maxYearCol = max(array_keys($yearCols));

        for ($j = $i + 1; $j < min($rowCount, $i + 45); $j++) {
            $row = $rows[$j];
            if (count($row) < 2) {
                continue;
            }
            // Header tabel lain dengan tahun berbeda: berhenti.
            $otherYearCols = 0;
            foreach ($row as $cell) {
                if (chart_parse_year_cell($cell) !== null) {
                    $otherYearCols++;
                }
            }
            if ($otherYearCols >= 2) {
                break;
            }

            $pairs = [];
            $rawLabel = '';
            if ($shifted) {
                if (count($row) < count($yearCols) + 1) {
                    continue;
                }
                $rawLabel = (string) $row[0];
                $index = 0;
                foreach ($yearCols as $year) {
                    $value = chart_parse_number($row[$index + 1] ?? '');
                    if ($value !== null) {
                        $pairs[$year] = $value;
                    }
                    $index++;
                }
            } else {
                if (count($row) <= $maxYearCol) {
                    continue;
                }
                $labelParts = [];
                for ($k = 0; $k < $firstYearCol; $k++) {
                    $part = trim((string) ($row[$k] ?? ''));
                    if ($part !== '') {
                        $labelParts[] = $part;
                    }
                }
                $rawLabel = $labelParts ? (string) end($labelParts) : '';
                foreach ($yearCols as $col => $year) {
                    $value = chart_parse_number($row[$col] ?? '');
                    if ($value !== null) {
                        $pairs[$year] = $value;
                    }
                }
            }

            if (count($pairs) < 2) {
                continue;
            }
            [$title, $unit, $key] = chart_doc_indicator_meta($doc, $rawLabel);
            if ($title === '') {
                continue;
            }
            if ($topik === 'kemiskinan' && $key === 'p1') {
                continue;
            }
            $item = chart_series($docId, $topik, $key, $title, $unit, $pairs, [
                'label' => $rawLabel,
                'doc_title' => (string) ($doc['title'] ?? ''),
            ]);
            if ($item) {
                $series[] = $item;
            }
        }
        break;
    }
    return $series;
}

function chart_extract_vertical_series(array $doc): array
{
    $text = (string) ($doc['text'] ?? '');
    $topik = (string) ($doc['topik'] ?? '');
    $docId = (string) ($doc['id'] ?? '');
    $rows = chart_cells_from_text($text);
    $pairs = [];
    foreach ($rows as $row) {
        if (count($row) < 2) {
            continue;
        }
        $year = chart_parse_year_cell($row[0]);
        if ($year === null) {
            continue;
        }
        $value = chart_parse_number($row[1]);
        if ($value !== null) {
            $pairs[$year] = $value;
        }
    }
    if (count($pairs) < 2) {
        return [];
    }
    [$title, $unit, $key] = chart_doc_indicator_meta($doc);
    if ($title === '') {
        return [];
    }
    $item = chart_series($docId, $topik, $key, $title, $unit, $pairs, [
        'label' => '',
        'doc_title' => (string) ($doc['title'] ?? ''),
    ]);
    return $item ? [$item] : [];
}

function chart_rasio_manual_chart(string $message, array $preferredYears = []): ?array
{
    $banggai = [];
    $sulteng = [];
    foreach (chart_load_manual_documents() as $doc) {
        $title = trim((string) ($doc['title'] ?? ''));
        if (preg_match('/^Rasio Jenis Kelamin Menurut Kabupaten[_\s\/]+Kota,?\s*(20\d{2})$/iu', $title, $m) !== 1) {
            continue;
        }
        $year = (int) $m[1];
        $text = (string) ($doc['text'] ?? '');
        foreach (preg_split('/\r\n|\r|\n/', $text) ?: [] as $line) {
            if (!str_contains($line, '|')) {
                continue;
            }
            $parts = array_map('trim', explode('|', $line, 2));
            if (count($parts) < 2) {
                continue;
            }
            $name = chart_norm($parts[0]);
            $value = chart_parse_number($parts[1]);
            if ($value === null) {
                continue;
            }
            if ($name === 'banggai') {
                $banggai[$year] = $value;
            } elseif ($name === 'sulawesi tengah' || $name === 'provinsi sulawesi tengah') {
                $sulteng[$year] = $value;
            }
        }
    }
    if (count($banggai) < 2) {
        return null;
    }
    ksort($banggai);
    $years = array_keys($banggai);
    $labels = array_map('strval', $years);
    $bangValues = [];
    $sultValues = [];
    foreach ($years as $year) {
        $bangValues[] = $banggai[$year];
        $sultValues[] = $sulteng[$year] ?? null;
    }
    $series = [];
    $series[] = ['name' => 'Kabupaten Banggai', 'values' => $bangValues];
    if (count(array_filter($sultValues, static fn($value) => $value !== null)) >= 2) {
        $series[] = ['name' => 'Sulawesi Tengah', 'values' => $sultValues];
    }
    $askedYears = $preferredYears !== [] ? $preferredYears : chart_detect_years($message);
    $highlightYears = [];
    if ($askedYears) {
        foreach ($askedYears as $year) {
            if (in_array((int) $year, $years, true)) {
                $highlightYears[] = (int) $year;
            }
        }
    } else {
        $highlightYears[] = (int) $years[count($years) - 1];
    }
    $highlightYears = array_values(array_unique($highlightYears));
    $highlightIndexes = [];
    foreach ($highlightYears as $year) {
        $index = array_search($year, $years, true);
        if ($index !== false) {
            $highlightIndexes[] = (int) $index;
        }
    }
    return [
        'title' => 'Rasio Jenis Kelamin Kabupaten Banggai vs Sulawesi Tengah',
        'unit' => 'Per 100 Perempuan',
        'axis' => 'year',
        'labels' => $labels,
        'series' => $series,
        'indicator_keys' => [],
        'highlightIndexes' => $highlightIndexes,
        'highlightLabel' => implode(', ', array_map('strval', $highlightYears)),
        'concept_id' => 'rasio_jenis_kelamin',
    ];
}

function chart_kependudukan_series(string $message, array $preferredYears = []): ?array
{
    $q = chart_norm($message);
    if (preg_match('/kelompok\s+umur|menurut\s+(?:kelompok\s+)?umur|penduduk\s+umur|usia\s+\d/u', $q)) {
        return null;
    }
    $metric = 'penduduk';
    $metricLabel = 'Jumlah Penduduk';
    $unit = 'Jiwa';
    if (str_contains($q, 'kepadatan')) {
        $metric = 'kepadatan';
        $metricLabel = 'Kepadatan Penduduk';
        $unit = 'Jiwa/km2';
    } elseif (str_contains($q, 'laju') || str_contains($q, 'pertumbuhan')) {
        $metric = 'laju';
        $metricLabel = 'Laju Pertumbuhan Penduduk';
        $unit = 'Persen';
    } elseif (str_contains($q, 'rasio') || str_contains($q, 'jenis kelamin') || str_contains($q, 'sex ratio')) {
        $metric = 'rasio';
        $metricLabel = 'Rasio Jenis Kelamin';
        $unit = 'Per 100 Perempuan';
    } elseif (str_contains($q, 'persentase') || str_contains($q, 'porsi') || str_contains($q, 'distribusi')) {
        $metric = 'porsi';
        $metricLabel = 'Persentase Penduduk';
        $unit = 'Persen';
    }

    $data = []; // regionKey => ['name'=>..., 'years'=>[metric => [year => value]]]
    $yearPattern = '/^TAHUN:\s*(\d{4})/m';
    foreach (chart_load_documents() as $doc) {
        if ((string) ($doc['topik'] ?? '') !== 'kependudukan') {
            continue;
        }
        $title = (string) ($doc['title'] ?? '');
        if (!preg_match('/^kependudukan_ringkasan\s*-\s*tahun-(\d{4})$/i', $title, $titleYear)) {
            continue;
        }
        $year = (int) $titleYear[1];
        $text = (string) ($doc['text'] ?? '');
        if (preg_match($yearPattern, $text, $metaYear)) {
            $year = (int) $metaYear[1];
        }
        $lines = preg_split('/\r\n|\r|\n/', $text) ?: [];
        foreach ($lines as $line) {
            $line = trim($line);
            if (preg_match('/^Kabupaten Banggai:\s*([\d.,]+)\s*jiwa(?:\s*,\s*laju pertumbuhan\s*([\d.,\-]+)%)?/u', $line, $m)) {
                $pop = chart_parse_number($m[1]);
                if ($pop !== null) {
                    chart_kependudukan_add($data, 'kabupaten banggai', 'Kabupaten Banggai', 'penduduk', $year, $pop);
                }
                if (!empty($m[2])) {
                    $laju = chart_parse_number($m[2]);
                    if ($laju !== null) {
                        chart_kependudukan_add($data, 'kabupaten banggai', 'Kabupaten Banggai', 'laju', $year, $laju);
                    }
                }
                continue;
            }
            if (preg_match('/^-\s*([^:]+):\s*penduduk\s+([\d.,]+)\s*jiwa(?:;\s*laju\s+([\d.,\-]+)%)?(?:;\s*porsi\s+([\d.,\-]+)%)?(?:;\s*kepadatan\s+([\d.,]+)\s*jiwa\/km2)?(?:;\s*rasio\s+JK\s+([\d.,]+))?/u', $line, $m)) {
                $name = trim($m[1]);
                $key = chart_norm($name);
                $fields = [
                    'penduduk' => $m[2] ?? '',
                    'laju' => $m[3] ?? '',
                    'porsi' => $m[4] ?? '',
                    'kepadatan' => $m[5] ?? '',
                    'rasio' => $m[6] ?? '',
                ];
                foreach ($fields as $field => $raw) {
                    $val = chart_parse_number($raw);
                    if ($val !== null) {
                        chart_kependudukan_add($data, $key, $name, $field, $year, $val);
                    }
                }
            }
        }
    }

    if (!$data) {
        return null;
    }

    $regionKey = 'kabupaten banggai';
    $bestLen = -1;
    foreach ($data as $key => $entry) {
        $needle = ' ' . $key . ' ';
        if (str_contains(' ' . $q . ' ', $needle) && strlen($key) > $bestLen) {
            $regionKey = (string) $key;
            $bestLen = strlen($key);
        }
    }
    if ($metric === 'rasio' && $regionKey === 'kabupaten banggai') {
        $manualRasio = chart_rasio_manual_chart($message, $preferredYears);
        if ($manualRasio !== null) {
            return $manualRasio;
        }
    }
    if (!isset($data[$regionKey])) {
        return null;
    }
    $entry = $data[$regionKey];
    $pairs = $entry['metrics'][$metric] ?? [];
    if (count($pairs) < 2) {
        if ($metric === 'laju' && $regionKey === 'kabupaten banggai') {
            foreach (chart_macro_series() as $macro) {
                if (($macro['key'] ?? '') === 'pertumbuhan_penduduk') {
                    return array_merge($macro, [
                        'title' => 'Pertumbuhan Penduduk Kabupaten Banggai',
                    ]);
                }
            }
        }
        return null;
    }
    if ($regionKey === 'kabupaten banggai' && $metric === 'penduduk') {
        foreach (chart_macro_series() as $macro) {
            if (($macro['key'] ?? '') !== 'jumlah_penduduk_macro') {
                continue;
            }
            foreach ($macro['years'] as $idx => $year) {
                if (!isset($pairs[(int) $year])) {
                    $value = (float) $macro['values'][$idx];
                    if (is_finite($value) && $value > 0) {
                        $pairs[(int) $year] = $value * 1000.0;
                    }
                }
            }
        }
    }
    $regionName = (string) $entry['name'];
    $regionLabel = $regionKey === 'kabupaten banggai' ? 'Kabupaten Banggai' : 'Kecamatan ' . $regionName;

    // Estimasi jumlah laki-laki & perempuan dari total penduduk dan rasio jenis kelamin.
    if ($metric === 'penduduk') {
        $hasMale = (bool) preg_match('/\b(laki(?:\s*-\s*laki|\s+laki)?|pria)\b/u', $q);
        $hasFemale = (bool) preg_match('/\b(perempuan|wanita)\b/u', $q);
        $hasGenderWord = (bool) preg_match('/\b(gender|jenis kelamin|komposisi penduduk)\b/u', $q);
        $genderMode = null;
        if (($hasMale && $hasFemale) || $hasGenderWord) {
            $genderMode = 'both';
        } elseif ($hasMale) {
            $genderMode = 'male';
        } elseif ($hasFemale) {
            $genderMode = 'female';
        }
        if ($genderMode !== null) {
            $ratioPairs = $entry['metrics']['rasio'] ?? [];
            if ($regionKey === 'kabupaten banggai') {
                $aggM = [];
                $aggF = [];
                foreach ($data as $dKey => $dEntry) {
                    if ((string) $dKey === 'kabupaten banggai') {
                        continue;
                    }
                    $dRatio = $dEntry['metrics']['rasio'] ?? [];
                    $dPop = $dEntry['metrics']['penduduk'] ?? [];
                    foreach ($dPop as $yr => $totalPop) {
                        if (!isset($dRatio[$yr]) || (float) $dRatio[$yr] <= 0) {
                            continue;
                        }
                        $r = (float) $dRatio[$yr];
                        $f = (float) $totalPop / (1.0 + $r / 100.0);
                        $m = (float) $totalPop - $f;
                        $aggM[(int) $yr] = ($aggM[(int) $yr] ?? 0.0) + $m;
                        $aggF[(int) $yr] = ($aggF[(int) $yr] ?? 0.0) + $f;
                    }
                }
                foreach ($aggM as $yr => $m) {
                    if ($m > 0 && ($aggF[$yr] ?? 0) > 0) {
                        $ratioPairs[$yr] = ($m / $aggF[$yr]) * 100.0;
                    }
                }
            }
            ksort($pairs);
            ksort($ratioPairs);
            $gYears = [];
            $mValues = [];
            $fValues = [];
            foreach ($pairs as $yr => $totalPop) {
                if (!isset($ratioPairs[$yr]) || (float) $ratioPairs[$yr] <= 0) {
                    continue;
                }
                $r = (float) $ratioPairs[$yr];
                $f = (float) $totalPop / (1.0 + $r / 100.0);
                $m = (float) $totalPop - $f;
                if (!is_finite($m) || !is_finite($f) || $m <= 0 || $f <= 0) {
                    continue;
                }
                $gYears[] = (int) $yr;
                $mValues[] = round($m);
                $fValues[] = round($f);
            }
            if (count($gYears) >= 2) {
                $labels = array_map('strval', $gYears);
                $outSeries = [];
                $prefix = 'Penduduk';
                if ($genderMode === 'male') {
                    $outSeries[] = ['name' => '', 'values' => $mValues];
                    $prefix = 'Penduduk Laki-laki';
                } elseif ($genderMode === 'female') {
                    $outSeries[] = ['name' => '', 'values' => $fValues];
                    $prefix = 'Penduduk Perempuan';
                } else {
                    $outSeries[] = ['name' => 'Laki-laki', 'values' => $mValues];
                    $outSeries[] = ['name' => 'Perempuan', 'values' => $fValues];
                    $prefix = 'Penduduk Laki-laki dan Perempuan';
                }
                $askedYears = $preferredYears !== [] ? $preferredYears : chart_detect_years($message);
                $highlightYears = [];
                if ($askedYears) {
                    foreach ($askedYears as $yr) {
                        if (in_array((int) $yr, $gYears, true)) {
                            $highlightYears[] = (int) $yr;
                        }
                    }
                } else {
                    $highlightYears[] = $gYears[count($gYears) - 1];
                }
                $highlightYears = array_values(array_unique($highlightYears));
                $highlightIndexes = [];
                foreach ($highlightYears as $yr) {
                    $idx = array_search($yr, $gYears, true);
                    if ($idx !== false) {
                        $highlightIndexes[] = (int) $idx;
                    }
                }
                $genderKeys = $genderMode === 'male' ? ['penduduk_laki_laki']
                    : ($genderMode === 'female' ? ['penduduk_perempuan'] : ['penduduk_laki_laki', 'penduduk_perempuan']);
                return [
                    'title' => $prefix . ' ' . $regionLabel . ' (estimasi)',
                    'unit' => 'Jiwa',
                    'axis' => 'year',
                    'labels' => $labels,
                    'series' => $outSeries,
                    'indicator_keys' => $genderKeys,
                    'highlightIndexes' => $highlightIndexes,
                    'highlightLabel' => implode(', ', array_map('strval', $highlightYears)),
                    'concept_id' => 'kependudukan_gender',
                ];
            }
        }
    }

    if ($regionKey === 'kabupaten banggai') {
        $title = $metricLabel . ' Kabupaten Banggai';
    } else {
        $title = $metricLabel . ' Kecamatan ' . $regionName;
    }
    $series = chart_series('kependudukan-ringkasan', 'kependudukan', 'kependudukan_' . $metric, $title, $unit, $pairs);
    return $series ?: null;
}

function chart_kependudukan_add(array &$data, string $key, string $name, string $metric, int $year, float $value): void
{
    if (!isset($data[$key])) {
        $data[$key] = ['name' => $name, 'metrics' => []];
    }
    $data[$key]['metrics'][$metric][$year] = $value;
}

function chart_inflasi_group_data(): array
{
    static $cache = null;
    if ($cache !== null) {
        return $cache;
    }
    $cache = [];
    $months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    foreach (chart_load_documents() as $doc) {
        if ((string) ($doc['topik'] ?? '') !== 'inflasi') {
            continue;
        }
        $title = (string) ($doc['title'] ?? '');
        $isGroupDoc = (bool) preg_match('/^Inflasi\s*(M-to-M|Y-on-Y|Y-to-D)\s*menurut\s*Kelompok\s*Pengeluaran.*?,\s*(\d{4})/i', $title, $match);
        $isSummaryDoc = !$isGroupDoc && (bool) preg_match('/^Inflasi\s*\((M-to-M|Y-on-Y|Y-to-D)\)\(\d{4}=\d{3}\)\s*Luwuk Kabupaten Banggai,\s*(\d{4})/i', $title, $match);
        if (!$isGroupDoc && !$isSummaryDoc) {
            continue;
        }
        $kind = $match[1];
        $year = (int) $match[2];
        $rows = chart_cells_from_text((string) ($doc['text'] ?? ''));
        $monthCols = null;
        if ($isSummaryDoc) {
            foreach ($rows as $row) {
                $found = [];
                foreach ($row as $col => $cell) {
                    foreach ($months as $idx => $monthName) {
                        if (strcasecmp(trim((string) $cell), $monthName) === 0) {
                            $found[$idx] = $col;
                        }
                    }
                }
                if (count($found) >= 10) {
                    $monthCols = $found;
                    continue;
                }
                if ($monthCols === null || count($row) < 3) {
                    continue;
                }
                if (chart_parse_year_cell($row[0] ?? '') !== null) {
                    continue;
                }
                $offset = (isset($monthCols[0]) && $monthCols[0] === 0) ? 1 : 0;
                $values = [];
                $valid = 0;
                for ($idx = 0; $idx < 12; $idx++) {
                    $value = isset($monthCols[$idx]) ? chart_parse_number($row[$monthCols[$idx] + $offset] ?? '') : null;
                    $values[$idx] = $value;
                    if ($value !== null) {
                        $valid++;
                    }
                }
                if ($valid >= 2) {
                    $cache[$kind][$year]['Umum'] = $values;
                    break;
                }
            }
            continue;
        }
        foreach ($rows as $row) {
            $found = [];
            foreach ($row as $col => $cell) {
                foreach ($months as $idx => $monthName) {
                    if (strcasecmp(trim((string) $cell), $monthName) === 0) {
                        $found[$idx] = $col;
                    }
                }
            }
            if (count($found) >= 10) {
                $monthCols = $found;
                continue;
            }
            if ($monthCols === null || count($row) < 3) {
                continue;
            }
            $groupName = trim((string) ($row[0] ?? ''));
            if ($groupName === '' || chart_parse_year_cell($groupName) !== null) {
                continue;
            }
            $offset = (isset($monthCols[0]) && $monthCols[0] === 0) ? 1 : 0;
            $values = [];
            $valid = 0;
            for ($idx = 0; $idx < 12; $idx++) {
                if (!isset($monthCols[$idx])) {
                    $values[$idx] = null;
                    continue;
                }
                $value = chart_parse_number($row[$monthCols[$idx] + $offset] ?? '');
                $values[$idx] = $value;
                if ($value !== null) {
                    $valid++;
                }
            }
            if ($valid >= 2) {
                if ($groupName === 'Umum' && isset($cache[$kind][$year]['Umum'])) {
                    continue;
                }
                $cache[$kind][$year][$groupName] = $values;
            }
        }
    }
    $compFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'perbandingan_sulteng.json';
    if (is_file($compFile)) {
        $compPayload = json_decode((string) @file_get_contents($compFile), true);
        $compRows = is_array($compPayload) && isset($compPayload['rows']) && is_array($compPayload['rows'])
            ? $compPayload['rows']
            : (is_array($compPayload) && array_is_list($compPayload) ? $compPayload : []);
        $kindMap = ['inflasi_mtm' => 'M-to-M', 'inflasi_yoy' => 'Y-on-Y', 'inflasi_ytd' => 'Y-to-D'];
        foreach ($compRows as $row) {
            if (!is_array($row)) {
                continue;
            }
            $key = (string) ($row['key'] ?? '');
            if (!isset($kindMap[$key])) {
                continue;
            }
            $year = (int) ($row['tahun'] ?? 0);
            $month = (int) ($row['bulan'] ?? 0);
            $banggai = $row['banggai'] ?? null;
            if ($year < 2000 || $year > 2100 || $month < 1 || $month > 12 || $banggai === null || !is_numeric($banggai)) {
                continue;
            }
            $kind = $kindMap[$key];
            if (!isset($cache[$kind][$year])) {
                $cache[$kind][$year] = [];
            }
            if (!isset($cache[$kind][$year]['Umum']) || !is_array($cache[$kind][$year]['Umum'])) {
                $cache[$kind][$year]['Umum'] = array_fill(0, 12, null);
            }
            if (!isset($cache[$kind][$year]['Umum'][$month - 1]) || $cache[$kind][$year]['Umum'][$month - 1] === null) {
                $cache[$kind][$year]['Umum'][$month - 1] = (float) $banggai;
            }
        }
    }
    return $cache;
}

function chart_inflasi_pick_group(string $q, array $groups): string
{
    if (!$groups) {
        return 'Umum';
    }
    if (preg_match('/\bumum\b/u', $q)) {
        foreach ($groups as $groupName) {
            if (chart_norm($groupName) === 'umum') {
                return $groupName;
            }
        }
    }
    $tokens = array_values(array_filter(explode(' ', $q), static function ($token) {
        return strlen($token) >= 4 && !in_array($token, ['yang', 'dan', 'atau', 'jasa', 'lainnya', 'untuk', 'dengan', 'dari', 'pada', 'tahun', 'berapa', 'bagaimana', 'inflasi', 'kelompok'], true);
    }));
    if (!$tokens) {
        return 'Umum';
    }
    $best = 'Umum';
    $bestScore = 0;
    foreach ($groups as $groupName) {
        $normGroup = chart_norm($groupName);
        if ($normGroup === 'umum') {
            continue;
        }
        $words = array_filter(explode(' ', $normGroup), static function ($word) {
            return strlen($word) >= 4 && !in_array($word, ['yang', 'dan', 'atau', 'jasa', 'lainnya', 'untuk', 'dengan', 'dari', 'pada'], true);
        });
        $score = 0;
        foreach ($words as $word) {
            if (preg_match('/\b' . preg_quote($word, '/') . '\b/u', $q)) {
                $score += strlen($word);
            }
        }
        // Bedakan "Makanan, Minuman, dan Tembakau" dengan "Penyediaan Makanan dan Minuman/Restoran".
        if (str_contains($normGroup, 'makanan minuman tembakau') && preg_match('/\bmakanan\b/u', $q)
            && !preg_match('/\b(restoran|penyediaan)\b/u', $q)) {
            $score += 12;
        }
        if (str_contains($normGroup, 'penyediaan makanan') && preg_match('/\b(restoran|penyediaan)\b/u', $q)) {
            $score += 20;
        }
        if ($score > $bestScore) {
            $bestScore = $score;
            $best = $groupName;
        }
    }
    return $best;
}

function chart_inflasi_chart(string $message, array $preferredYears = []): ?array
{
    $q = chart_norm($message);
    if (str_contains($q, 'andil') || str_contains($q, 'komoditas')
        || preg_match('/\b(barang|bahan|produk|komoditi|penyumbang|penyebab|pemicu|mempengaruhi|memengaruhi|pengaruh|kontribusi)\b/u', $q)) {
        return null;
    }
    $kind = 'Y-on-Y';
    $explicitMtm = str_contains($q, 'm to m') || str_contains($q, 'mtm') || str_contains($q, 'month to month');
    $explicitYtd = str_contains($q, 'y to d') || str_contains($q, 'ytd') || str_contains($q, 'year to date');
    $explicitYoy = str_contains($q, 'y on y') || str_contains($q, 'yoy') || str_contains($q, 'year on year');
    $comparisonIntent = preg_match('/\b(?:banding(?:kan)?|dibanding(?:kan)?|perbandingan|versus|vs|sulawesi tengah|sulteng)\b/u', $q) === 1;
    if ($explicitMtm) {
        $kind = 'M-to-M';
    } elseif ($explicitYtd) {
        $kind = 'Y-to-D';
    } elseif (!$explicitYoy && $comparisonIntent) {
        $kind = 'M-to-M';
    }
    $fullMonths = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    $shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    $monthMentioned = preg_match('/\b(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\b/u', $q) === 1;
    $monthName = chart_detect_month($q);
    $monthIndex = array_search($monthName, $fullMonths, true);
    if ($monthIndex === false) {
        $monthName = 'Desember';
        $monthIndex = 11;
    }

    $data = chart_inflasi_group_data();
    if (!isset($data[$kind]) || !$data[$kind]) {
        return null;
    }
    $availableYears = array_keys($data[$kind]);
    sort($availableYears);
    $askedYears = $preferredYears !== [] ? $preferredYears : chart_detect_years($message);
    if ($askedYears) {
        $years = array_values(array_intersect($askedYears, $availableYears));
        if (!$years) {
            return null;
        }
        sort($years);
    } else {
        $years = [max($availableYears)];
    }

    $wantsAllGroups = (bool) preg_match('/\b(semua|tiap|setiap|per|antar|bandingkan)\s+kelompok\b/u', $q)
        || str_contains($q, 'semua kategori') || str_contains($q, 'tiap kategori');
    $referenceGroups = array_keys((array) ($data[$kind][$years[0]] ?? []));
    $groupName = $wantsAllGroups ? '*' : chart_inflasi_pick_group($q, $referenceGroups);

    $series = [];
    if ($wantsAllGroups) {
        $year = (int) $years[0];
        foreach ((array) ($data[$kind][$year] ?? []) as $name => $values) {
            $clean = array_map(static function ($value) {
                return $value === null ? null : (float) $value;
            }, $values);
            $series[] = ['name' => (string) $name, 'values' => $clean];
        }
        $title = 'Inflasi ' . $kind . ' per Kelompok Pengeluaran (' . $year . ')';
        $conceptId = 'inflasi_kelompok';
    } else {
        foreach ($years as $year) {
            $values = $data[$kind][(int) $year][$groupName] ?? null;
            if (!is_array($values)) {
                continue;
            }
            $clean = array_map(static function ($value) {
                return $value === null ? null : (float) $value;
            }, $values);
            $series[] = [
                'name' => count($years) > 1 ? (string) $year : '',
                'values' => $clean,
            ];
        }
        if (chart_norm($groupName) === 'umum') {
            $title = 'Inflasi ' . $kind . ' Kabupaten Banggai (' . implode(', ', $years) . ')';
            $conceptIdMap = ['Y-on-Y' => 'inflasi_yoy', 'M-to-M' => 'inflasi_mtm', 'Y-to-D' => 'inflasi_ytd'];
            $conceptId = $conceptIdMap[$kind] ?? 'inflasi';
        } else {
            $title = 'Inflasi ' . $kind . ' Kelompok ' . $groupName . ' (' . implode(', ', $years) . ')';
            $conceptId = 'inflasi_kelompok';
        }
    }
    if (!$series) {
        return null;
    }
    $hasFinite = false;
    foreach ($series as $item) {
        foreach ($item['values'] as $value) {
            if ($value !== null && is_finite((float) $value)) {
                $hasFinite = true;
                break 2;
            }
        }
    }
    if (!$hasFinite) {
        return null;
    }
    if (!$monthMentioned && !$wantsAllGroups) {
        $hasAtHighlight = false;
        $lastAvailable = null;
        foreach ($series as $item) {
            $vals = isset($item['values']) && is_array($item['values']) ? $item['values'] : [];
            if (isset($vals[$monthIndex]) && $vals[$monthIndex] !== null) {
                $hasAtHighlight = true;
            }
            foreach ($vals as $vi => $val) {
                if ($val !== null && is_numeric($val) && ($lastAvailable === null || $vi > $lastAvailable)) {
                    $lastAvailable = (int) $vi;
                }
            }
        }
        if (!$hasAtHighlight && $lastAvailable !== null && isset($fullMonths[$lastAvailable])) {
            $monthIndex = $lastAvailable;
            $monthName = $fullMonths[$monthIndex];
        }
    }
    $highlightLabel = count($years) > 1 ? $monthName : ($monthName . ' ' . $years[0]);
    return [
        'title' => $title,
        'unit' => 'Persen',
        'axis' => 'month',
        'labels' => $shortMonths,
        'series' => $series,
        'indicator_keys' => [$conceptId],
        'highlightIndexes' => [$monthIndex],
        'highlightLabel' => $highlightLabel,
        'concept_id' => $conceptId,
    ];
}

function chart_pick_generic_series(string $topic, string $message, array $sources, array $preferredYears = []): ?array
{
    $q = chart_norm($message);
    $sourceIds = [];
    foreach ($sources as $source) {
        if (is_array($source) && isset($source['id'])) {
            $sourceIds[(string) $source['id']] = true;
        }
    }

    if ($topic === 'ipm' && (str_contains($q, 'jenis kelamin') || str_contains($q, 'laki laki') || str_contains($q, 'perempuan'))) {
        return null;
    }

    $candidates = [];
    foreach (chart_load_documents() as $doc) {
        if ((string) ($doc['topik'] ?? '') !== $topic) {
            continue;
        }
        if ($topic === 'inflasi') {
            continue;
        }
        $docTitle = (string) ($doc['title'] ?? '');
        if ($topic === 'ipm' && str_contains(chart_norm($docTitle), 'menurut jenis kelamin')) {
            continue;
        }
        if ($topic === 'kemiskinan' && (str_contains($docTitle, 'kabupaten banggai 2020-2022') || str_contains($docTitle, 'kabupaten banggai 2020-2023'))) {
            // dokumen gabungan tetap dipakai untuk seri yang tidak punya file terpisah (jumlah penduduk miskin)
        }
        $extracted = chart_extract_wide_series($doc);
        if (!$extracted) {
            $extracted = chart_extract_vertical_series($doc);
        }
        foreach ($extracted as $series) {
            $candidates[] = $series;
        }
    }

    $topicMacroKeys = [
        'kemiskinan' => ['kemiskinan_pct', 'jumlah_miskin', 'p1', 'p2', 'garis_kemiskinan', 'gini_ratio', 'hampir_miskin', 'aspiring_middle_class', 'kelas_menengah'],
        'pengangguran' => ['tpt', 'tpak'],
        'pdrb' => ['pertumbuhan_ekonomi', 'pdrb_perkapita', 'pdrb_adhb', 'pdrb_adhk'],
        'ipm' => ['ipm', 'uhh', 'hls', 'rls', 'pengeluaran_perkapita'],
        'kependudukan' => ['jumlah_penduduk_macro', 'pertumbuhan_penduduk'],
    ];
    foreach (chart_macro_series() as $macro) {
        $macroKey = (string) ($macro['key'] ?? '');
        if (isset($topicMacroKeys[$topic])) {
            $allowedKeys = $topicMacroKeys[$topic];
            if (!in_array($macroKey, $allowedKeys, true) && !($topic === 'pdrb' && str_starts_with($macroKey, 'pdrb_'))) {
                continue;
            }
        }
        $candidates[] = $macro;
    }
    if (!$candidates) {
        return null;
    }

    $askedYears = $preferredYears !== [] ? $preferredYears : chart_detect_years($message);
    $requiredKey = null;
    if ($topic === 'kemiskinan') {
        if (str_contains($q, 'garis kemiskinan') || (str_contains($q, 'garis') && str_contains($q, 'miskin'))) {
            $requiredKey = 'garis_kemiskinan';
        } elseif (preg_match('/\bp1\b/u', $q) || str_contains($q, 'kedalaman')) {
            $requiredKey = 'p1';
        } elseif (preg_match('/\bp2\b/u', $q) || str_contains($q, 'keparahan')) {
            $requiredKey = 'p2';
        } elseif (str_contains($q, 'jumlah') && str_contains($q, 'miskin')) {
            $requiredKey = 'jumlah_miskin';
        } elseif (str_contains($q, 'gini') || str_contains($q, 'ketimpangan')) {
            $requiredKey = 'gini_ratio';
        } elseif (str_contains($q, 'hampir miskin')) {
            $requiredKey = 'hampir_miskin';
        } elseif (str_contains($q, 'aspiring') || str_contains($q, 'middle class')) {
            $requiredKey = 'aspiring_middle_class';
        } elseif (str_contains($q, 'kelas menengah')) {
            $requiredKey = 'kelas_menengah';
        }
    } elseif ($topic === 'pengangguran') {
        if (preg_match('/\btpak\b/u', $q) || str_contains($q, 'partisipasi angkatan kerja')) {
            $requiredKey = 'tpak';
        } elseif (str_contains($q, 'pengangguran') || preg_match('/\btpt\b/u', $q)) {
            $requiredKey = 'tpt';
        }
    } elseif ($topic === 'pdrb') {
        if (str_contains($q, 'perkapita') || str_contains($q, 'per kapita')) {
            $requiredKey = 'pdrb_perkapita';
        } elseif (str_contains($q, 'pertumbuhan ekonomi')) {
            $requiredKey = 'pertumbuhan_ekonomi';
        }
    } elseif ($topic === 'kependudukan') {
        if (str_contains($q, 'kepadatan')) {
            $requiredKey = 'kepadatan_penduduk';
        } elseif (str_contains($q, 'rasio') || str_contains($q, 'jenis kelamin')) {
            $requiredKey = 'rasio_jenis_kelamin';
        } elseif (str_contains($q, 'persentase') || str_contains($q, 'porsi') || str_contains($q, 'distribusi')) {
            $requiredKey = 'persentase_penduduk';
        } elseif (str_contains($q, 'laju') || str_contains($q, 'pertumbuhan')) {
            $requiredKey = 'pertumbuhan_penduduk';
        } else {
            $requiredKey = 'jumlah_penduduk_macro';
        }
    } elseif ($topic === 'ipm') {
        if (str_contains($q, 'umur harapan hidup') || preg_match('/\buhh\b/u', $q)) {
            $requiredKey = 'uhh';
        } elseif (str_contains($q, 'harapan lama sekolah') || preg_match('/\bhls\b/u', $q)) {
            $requiredKey = 'hls';
        } elseif (str_contains($q, 'lama sekolah') || preg_match('/\brls\b/u', $q)) {
            $requiredKey = 'rls';
        } elseif (str_contains($q, 'pengeluaran perkapita') || str_contains($q, 'pengeluaran per kapita')) {
            $requiredKey = 'pengeluaran_perkapita';
        }
    }
    if ($requiredKey !== null) {
        $candidates = array_values(array_filter($candidates, static function ($series) use ($requiredKey) {
            return ($series['key'] ?? '') === $requiredKey;
        }));
        if (!$candidates) {
            return null;
        }
    }

    $best = null;
    $bestScore = -INF;
    foreach ($candidates as $series) {
        $score = 0.0;
        $count = count($series['years']);
        $score += min($count, 8) * 4.0;
        if ($askedYears) {
            foreach ($askedYears as $year) {
                if (in_array($year, $series['years'], true)) {
                    $score += 8.0;
                    break;
                }
            }
        }
        if (isset($sourceIds[$series['doc_id']])) {
            $score += 3.0;
        }
        $key = $series['key'];
        $titleNorm = chart_norm($series['title'] . ' ' . ($series['label'] ?? '') . ' ' . ($series['doc_title'] ?? ''));
        $titleStop = ['yang', 'dan', 'untuk', 'tahun', 'kabupaten', 'banggai', 'indikator', 'data', 'statistik', 'berapa', 'menurut', 'jumlah', 'persentase', 'tingkat', 'rata', 'lainnya', 'tidak'];
        $titleOverlap = 0;
        if (str_starts_with((string) $key, 'macro_')) {
            foreach (array_unique(explode(' ', chart_norm((string) ($series['title'] ?? '') . ' ' . ($series['label'] ?? '')))) as $word) {
                if (strlen($word) < 4 || in_array($word, $titleStop, true)) {
                    continue;
                }
                if (str_contains(' ' . $q . ' ', ' ' . $word . ' ')) {
                    $titleOverlap++;
                }
            }
            if ($titleOverlap > 0) {
                $score += 30.0 * $titleOverlap;
            }
        }

        if ($topic === 'kemiskinan') {
            $intent = 'default';
            if (str_contains($q, 'garis kemiskinan') || (str_contains($q, 'garis') && str_contains($q, 'miskin'))) {
                $intent = 'garis_kemiskinan';
            } elseif (preg_match('/\bp1\b/u', $q) || str_contains($q, 'kedalaman')) {
                $intent = 'p1';
            } elseif (preg_match('/\bp2\b/u', $q) || str_contains($q, 'keparahan')) {
                $intent = 'p2';
            } elseif (str_contains($q, 'jumlah') && str_contains($q, 'miskin')) {
                $intent = 'jumlah_miskin';
            } elseif (str_contains($q, 'persentase') || str_contains($q, 'persen')) {
                $intent = 'kemiskinan_pct';
            }
            if ($intent === 'default') {
                if ($key === 'kemiskinan_pct') {
                    $score += 30.0;
                } elseif ($key === 'garis_kemiskinan') {
                    $score += 10.0;
                } else {
                    $score += 2.0;
                }
            } else {
                $score += $key === $intent ? 60.0 : -30.0;
            }
            if ($key === 'p1') {
                $score -= 50.0;
            }
        } elseif ($topic === 'pdrb') {
            $wantKonstan = str_contains($q, 'konstan') || str_contains($q, 'riil') || str_contains($q, 'tetap');
            $wantBerlaku = str_contains($q, 'berlaku') || str_contains($q, 'nominal') || str_contains($q, 'adhb');
            $wantKonstan = $wantKonstan && !$wantBerlaku;
            $isKonstan = str_contains($key, '_konstan_');
            $score += ($wantKonstan === $isKonstan) ? 20.0 : -20.0;
            $isTotal = str_contains($key, '_total');
            $score += $isTotal ? 18.0 : 0.0;
            $label = chart_norm((string) ($series['label'] ?? ''));
            $stop = ['dan', 'yang', 'di', 'ke', 'dari', 'untuk', 'jasa', 'lainnya', 'kegiatan', 'sosial', 'wajib', 'menurut', 'lapangan', 'usaha', 'pdrb', 'produk', 'domestik', 'regional', 'bruto', 'harga', 'berlaku', 'konstan', 'tahun', 'berapa', 'kabupaten', 'banggai', 'total', 'atas', 'dasar'];
            $overlap = 0;
            foreach (array_unique(explode(' ', $label)) as $word) {
                if (strlen($word) < 4 || in_array($word, $stop, true)) {
                    continue;
                }
                if (str_contains(' ' . $q . ' ', ' ' . $word . ' ')) {
                    $overlap++;
                }
            }
            if ($overlap > 0) {
                $score += 40.0 * $overlap;
                if (!$isTotal) {
                    $score += 10.0;
                }
            }
        } elseif ($topic === 'pengangguran') {
            $score += 10.0;
        } elseif ($topic === 'ipm') {
            if ($requiredKey === null) {
                $score += $key === 'ipm' ? 40.0 : -10.0;
            } else {
                $score += 10.0;
            }
        }

        if ($score > $bestScore) {
            $bestScore = $score;
            $best = $series;
        }
    }
    return $best;
}

function chart_pdrb_combined(string $message, array $preferredYears = []): ?array
{
    $q = chart_norm($message);
    if (str_contains($q, 'perkapita') || str_contains($q, 'per kapita') || str_contains($q, 'pertumbuhan ekonomi')) {
        return null;
    }
    $byLabel = [];
    foreach (chart_load_documents() as $doc) {
        if ((string) ($doc['topik'] ?? '') !== 'pdrb') {
            continue;
        }
        foreach (chart_extract_wide_series($doc) as $series) {
            $key = (string) ($series['key'] ?? '');
            $kind = '';
            if (str_starts_with($key, 'pdrb_berlaku_')) {
                $kind = 'berlaku';
            } elseif (str_starts_with($key, 'pdrb_konstan_')) {
                $kind = 'konstan';
            } else {
                continue;
            }
            $label = trim((string) ($series['label'] ?? ''));
            $norm = chart_norm($label);
            if ($label === '' || $norm === '') {
                continue;
            }
            if (!isset($byLabel[$norm])) {
                $byLabel[$norm] = ['label' => $label];
            }
            $byLabel[$norm][$kind] = $series;
        }
    }
    if (!$byLabel) {
        return null;
    }
    $stop = ['produk', 'domestik', 'regional', 'bruto', 'pdrb', 'kabupaten', 'banggai', 'tahun', 'harga', 'berlaku', 'konstan', 'berapa', 'data', 'statistik', 'ekonomi', 'menurut', 'lapangan', 'usaha', 'total', 'atas', 'dasar', 'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada'];
    $bestNorm = null;
    $bestScore = 0;
    foreach ($byLabel as $norm => $pair) {
        if (!isset($pair['berlaku'], $pair['konstan'])) {
            continue;
        }
        $isTotal = str_contains($norm, 'produk domestik regional bruto');
        $score = 0;
        if (!$isTotal) {
            foreach (array_unique(explode(' ', $norm)) as $word) {
                if (strlen($word) < 4 || in_array($word, $stop, true)) {
                    continue;
                }
                if (str_contains(' ' . $q . ' ', ' ' . $word . ' ')) {
                    $score += strlen($word);
                }
            }
        }
        if ($score > $bestScore || ($bestNorm === null) || ($score === 0 && $bestScore === 0 && $isTotal)) {
            if ($score > 0 || $bestNorm === null || ($isTotal && $bestScore === 0)) {
                $bestNorm = $norm;
                $bestScore = $score;
            }
        }
    }
    if ($bestNorm === null || !isset($byLabel[$bestNorm]['berlaku'], $byLabel[$bestNorm]['konstan'])) {
        return null;
    }
    $pair = $byLabel[$bestNorm];
    $berlaku = $pair['berlaku'];
    $konstan = $pair['konstan'];
    $yearSet = [];
    foreach ([$berlaku, $konstan] as $ser) {
        foreach ($ser['years'] as $year) {
            $yearSet[(int) $year] = true;
        }
    }
    ksort($yearSet);
    $years = array_keys($yearSet);
    if (count($years) < 2) {
        return null;
    }
    $bMap = array_combine(array_map('intval', $berlaku['years']), $berlaku['values']);
    $kMap = array_combine(array_map('intval', $konstan['years']), $konstan['values']);
    $bVals = [];
    $kVals = [];
    foreach ($years as $year) {
        $bVals[] = isset($bMap[$year]) ? (float) $bMap[$year] : null;
        $kVals[] = isset($kMap[$year]) ? (float) $kMap[$year] : null;
    }
    $askedYears = $preferredYears !== [] ? $preferredYears : chart_detect_years($message);
    $highlightYears = [];
    if ($askedYears) {
        foreach ($askedYears as $year) {
            if (in_array((int) $year, $years, true)) {
                $highlightYears[] = (int) $year;
            }
        }
    } else {
        $highlightYears[] = $years[count($years) - 1];
    }
    $highlightYears = array_values(array_unique($highlightYears));
    $highlightIndexes = [];
    foreach ($highlightYears as $year) {
        $idx = array_search($year, $years, true);
        if ($idx !== false) {
            $highlightIndexes[] = (int) $idx;
        }
    }
    $isTotal = str_contains($bestNorm, 'produk domestik regional bruto');
    $title = $isTotal
        ? 'PDRB Kabupaten Banggai: Harga Berlaku vs Harga Konstan'
        : 'PDRB ' . $pair['label'] . ': Harga Berlaku vs Harga Konstan';
    return [
        'title' => $title,
        'unit' => 'Miliar Rupiah',
        'axis' => 'year',
        'labels' => array_map('strval', $years),
        'series' => [
            ['name' => 'Harga Berlaku (ADHB)', 'values' => $bVals],
            ['name' => 'Harga Konstan (ADHK)', 'values' => $kVals],
        ],
        'indicator_keys' => $isTotal
            ? ['pdrb_berlaku_total', 'pdrb_konstan_total']
            : ['pdrb_berlaku_' . str_replace(' ', '_', $bestNorm), 'pdrb_konstan_' . str_replace(' ', '_', $bestNorm)],
        'highlightIndexes' => $highlightIndexes,
        'highlightLabel' => implode(', ', array_map('strval', $highlightYears)),
        'concept_id' => 'pdrb_combined',
    ];
}

function chart_build(string $message, array $sources = [], array $preferredYears = []): ?array
{
    $message = trim($message);
    if ($message === '') {
        return null;
    }
    if (preg_match('/\b(ekstrem|ekstrim)\b/iu', $message)) {
        return null;
    }
    if (preg_match('/\b(?:kecamatan|distrik)\b/iu', $message)
        && preg_match('/\b(?:terbanyak|tertinggi|terendah|terkecil|terbesar|paling\s+(?:banyak|tinggi|rendah|kecil|besar|sedikit))\b/iu', $message)) {
        return null;
    }
    $topic = chart_detect_topic($message, $sources);
    if ($topic === null) {
        return null;
    }

    if ($topic === 'inflasi') {
        return chart_inflasi_chart($message, $preferredYears);
    }
    if ($topic === 'pdrb') {
        $combined = chart_pdrb_combined($message, $preferredYears);
        if ($combined !== null) {
            return $combined;
        }
    }
    if ($topic === 'kependudukan') {
        $series = chart_kependudukan_series($message, $preferredYears);
        if (is_array($series) && isset($series['series'])) {
            return $series;
        }
        if (!$series) {
            $series = chart_pick_generic_series($topic, $message, $sources, $preferredYears);
        }
    } else {
        $series = chart_pick_generic_series($topic, $message, $sources, $preferredYears);
    }
    if (!$series || count($series['years']) < 2) {
        return null;
    }

    $years = array_map('intval', $series['years']);
    $values = array_map(static function ($value): float {
        return (float) $value;
    }, $series['values']);
    $order = array_keys($years);
    usort($order, static function ($a, $b) use ($years) {
        return $years[$a] <=> $years[$b];
    });
    $sortedYears = [];
    $sortedValues = [];
    foreach ($order as $idx) {
        $sortedYears[] = $years[$idx];
        $sortedValues[] = $values[$idx];
    }

    $askedYears = $preferredYears !== [] ? $preferredYears : chart_detect_years($message);
    $highlightYears = [];
    if ($askedYears) {
        foreach ($askedYears as $year) {
            if (in_array($year, $sortedYears, true)) {
                $highlightYears[] = $year;
            }
        }
    } else {
        $highlightYears[] = $sortedYears[count($sortedYears) - 1];
    }
    $highlightYears = array_values(array_unique($highlightYears));
    $labels = array_map(static function ($year): string {
        return (string) $year;
    }, $sortedYears);
    $highlightIndexes = [];
    foreach ($highlightYears as $year) {
        $index = array_search($year, $sortedYears, true);
        if ($index !== false) {
            $highlightIndexes[] = (int) $index;
        }
    }

    return [
        'title' => (string) $series['title'],
        'unit' => (string) $series['unit'],
        'axis' => 'year',
        'labels' => $labels,
        'series' => [[
            'name' => '',
            'values' => $sortedValues,
        ]],
        'indicator_keys' => [(string) ($series['key'] ?? '')],
        'highlightIndexes' => $highlightIndexes,
        'highlightLabel' => implode(', ', array_map('strval', $highlightYears)),
        'concept_id' => (string) ($series['key'] ?? ''),
    ];
}

function chart_kondef_build(string $message, ?array $chart): ?array
{
    $file = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'glosarium.json';
    if (!is_file($file)) {
        return null;
    }
    $payload = json_decode((string) file_get_contents($file), true);
    $entries = is_array($payload) && isset($payload['istilah']) && is_array($payload['istilah']) ? $payload['istilah'] : [];
    if (!$entries) {
        return null;
    }
    $byId = [];
    foreach ($entries as $entry) {
        if (is_array($entry) && isset($entry['id'])) {
            $byId[(string) $entry['id']] = $entry;
        }
    }
    $conceptId = isset($chart['concept_id']) ? (string) $chart['concept_id'] : '';
    $primaryId = null;
    $relatedIds = [];
    if (str_starts_with($conceptId, 'inflasi')) {
        $primaryId = 'inflasi';
        $relatedIds = $conceptId === 'inflasi_kelompok'
            ? ['inflasi-kelompok', 'inflasi-yoy', 'inflasi-mtm', 'inflasi-ytd']
            : ['inflasi-yoy', 'inflasi-mtm', 'inflasi-ytd'];
    } elseif (in_array($conceptId, ['kemiskinan_pct', 'kemiskinan', 'kemiskinan_lain'], true)) {
        $primaryId = 'kemiskinan';
        $relatedIds = ['garis-kemiskinan', 'penduduk-miskin', 'p1', 'p2'];
    } elseif ($conceptId === 'pdrb_combined' || ($conceptId !== 'pdrb_perkapita' && str_starts_with($conceptId, 'pdrb_'))) {
        $primaryId = 'pdrb';
        $relatedIds = ['pdrb-adhb', 'pdrb-adhk'];
    } elseif (str_starts_with($conceptId, 'kependudukan_gender')) {
        $primaryId = 'penduduk-gender';
        $relatedIds = ['rasio-jenis-kelamin'];
    } elseif ($conceptId === 'kependudukan_porsi') {
        $primaryId = 'persentase-penduduk';
        $relatedIds = ['jumlah-penduduk'];
    } elseif ($conceptId === 'kelompok_umur') {
        $primaryId = 'kelompok-umur';
    }
    $map = [
        'p1' => 'p1',
        'p2' => 'p2',
        'garis_kemiskinan' => 'garis-kemiskinan',
        'jumlah_miskin' => 'penduduk-miskin',
        'kemiskinan_pct' => 'kemiskinan',
        'ipm' => 'ipm',
        'tpt' => 'tpt',
        'tpak' => 'tpak',
        'pdrb_perkapita' => 'pdrb-perkapita',
        'pertumbuhan_ekonomi' => 'pertumbuhan-ekonomi',
        'gini_ratio' => 'gini-ratio',
        'uhh' => 'uhh',
        'hls' => 'hls',
        'rls' => 'rls',
        'pengeluaran_perkapita' => 'ipm',
        'kependudukan_penduduk' => 'jumlah-penduduk',
        'kependudukan_porsi' => 'jumlah-penduduk',
        'kependudukan_kepadatan' => 'kepadatan-penduduk',
        'kependudukan_laju' => 'laju-pertumbuhan-penduduk',
        'pertumbuhan_penduduk' => 'laju-pertumbuhan-penduduk',
        'kependudukan_rasio' => 'rasio-jenis-kelamin',
        'rasio_jenis_kelamin' => 'rasio-jenis-kelamin',
        'inflasi_yoy' => 'inflasi-yoy',
        'inflasi_mtm' => 'inflasi-mtm',
        'inflasi_ytd' => 'inflasi-ytd',
        'inflasi_kelompok' => 'inflasi-kelompok',
        'inflasi' => 'inflasi',
    ];
    $entry = null;
    if ($primaryId !== null) {
        $entry = $byId[$primaryId] ?? null;
    } elseif ($conceptId !== '' && isset($map[$conceptId]) && isset($byId[$map[$conceptId]])) {
        $entry = $byId[$map[$conceptId]];
    }
    if (!$entry) {
        $q = ' ' . chart_norm($message) . ' ';
        $bestLen = 0;
        foreach ($entries as $candidate) {
            if (!is_array($candidate) || (($candidate['status'] ?? '') !== 'approved')) {
                continue;
            }
            $terms = array_merge([(string) ($candidate['istilah'] ?? '')], (array) ($candidate['alias'] ?? []));
            foreach ($terms as $term) {
                $normTerm = chart_norm((string) $term);
                if ($normTerm !== '' && str_contains($q, ' ' . $normTerm . ' ') && strlen($normTerm) > $bestLen) {
                    $entry = $candidate;
                    $bestLen = strlen($normTerm);
                }
            }
        }
    }
    if (!$entry || trim((string) ($entry['definisi'] ?? '')) === '') {
        $title = trim((string) ($chart['title'] ?? ''));
        if ($title === '') {
            return null;
        }
        $unit = trim((string) ($chart['unit'] ?? ''));
        $axis = (string) ($chart['axis'] ?? 'year');
        return [
            'istilah' => $title,
            'definisi' => $title . ' adalah indikator statistik BPS Kabupaten Banggai yang ditampilkan SISTA'
                . ($unit !== '' ? ' dalam satuan ' . $unit : '') . '.',
            'contoh' => 'Nilai ' . $title . ' ditampilkan ' . ($axis === 'month' ? 'per bulan' : 'per tahun')
                . '; bandingkan titik pada grafik untuk melihat perubahan antarperiode.',
        ];
    }
    $result = [
        'istilah' => (string) ($entry['istilah'] ?? ''),
        'definisi' => (string) $entry['definisi'],
        'contoh' => (string) ($entry['contoh'] ?? ''),
    ];
    if ($relatedIds !== []) {
        $related = [];
        foreach ($relatedIds as $rid) {
            if (isset($byId[$rid]) && ($byId[$rid]['istilah'] ?? '') !== ($entry['istilah'] ?? '')) {
                $related[] = [
                    'istilah' => (string) ($byId[$rid]['istilah'] ?? ''),
                    'definisi' => (string) ($byId[$rid]['definisi'] ?? ''),
                    'contoh' => (string) ($byId[$rid]['contoh'] ?? ''),
                ];
            }
        }
        if ($related !== []) {
            $result['terkait'] = $related;
        }
    }
    return $result;
}
