<?php

declare(strict_types=1);

/**
 * Jawaban cepat deterministik untuk pertanyaan data tunggal (berapa nilai indikator
 * pada tahun tertentu / terbaru). Memakai data grafik lokal yang sama dengan chart_build,
 * sehingga tidak memanggil n8n/LLM dan tidak mengarang angka.
 * Pertanyaan kompleks (perbandingan, peringkat, rincian, komoditas, multi-indikator,
 * tahun ganda) tetap diteruskan ke n8n.
 */

function fast_answer_blocked(string $message): bool
{
    $q = function_exists('mb_strtolower') ? mb_strtolower($message, 'UTF-8') : strtolower($message);
    $patterns = [
        '/\b(?:terbanyak|tertinggi|terendah|terkecil|terbesar|peringkat|urutan|ranking)\b/u',
        '/\bpaling\s+(?:banyak|tinggi|rendah|kecil|besar|sedikit)\b/u',
        '/\b(?:banding\w*|dibanding\w*|perbandingan|versus|vs|selisih|sulawesi|provinsi|nasional|luwuk)\b/u',
        '/\b(?:kecamatan|lapangan\s+usaha|sektor|rincian|daftar|semua|masing|tiap|komoditas|andil|penyumbang|kontribusi|kelompok\s+pengeluaran|laki\s*laki|perempuan)\b/u',
        '/\bper\s+(?:kecamatan|lapangan|kelompok|tahun|bulan)\b/u',
        '/\b(?:mengapa|kenapa|analisis|jelaskan|uraikan|sebab|dampak|proyeksi|prediksi|tren|perkembangan)\b/u',
        '/\b(?:dan|serta|sampai|hingga|sejak|antara)\b/u',
    ];
    foreach ($patterns as $pattern) {
        if (preg_match($pattern, $q) === 1) {
            return true;
        }
    }
    return false;
}

function fast_answer_concept_allowed(string $concept): bool
{
    static $allowed = [
        'kependudukan_penduduk' => true,
        'rasio_jenis_kelamin' => true,
        'ipm' => true,
        'kemiskinan_pct' => true,
        'jumlah_miskin' => true,
        'p1' => true,
        'p2' => true,
        'garis_kemiskinan' => true,
        'tpt' => true,
        'tpak' => true,
        'pdrb_combined' => true,
        'pdrb_perkapita' => true,
        'pertumbuhan_ekonomi' => true,
        'pertumbuhan_penduduk' => true,
        'gini_ratio' => true,
        'uhh' => true,
        'hls' => true,
        'rls' => true,
        'pengeluaran_perkapita' => true,
        'hampir_miskin' => true,
        'aspiring_middle_class' => true,
        'kelas_menengah' => true,
        'inflasi_yoy' => true,
        'inflasi_mtm' => true,
        'inflasi_ytd' => true,
        'inflasi_kelompok' => true,
    ];
    if (isset($allowed[$concept])) {
        return true;
    }
    return str_starts_with($concept, 'pdrb_');
}

function fast_answer_number(float $value): string
{
    $rounded = round($value, 2);
    if (abs($rounded - round($rounded)) < 1e-9) {
        return number_format($rounded, 0, ',', '.');
    }
    $text = number_format($rounded, 2, ',', '.');
    $text = rtrim(rtrim($text, '0'), ',');
    return $text;
}

function fast_answer_unit_label(string $unit): string
{
    $unit = trim($unit);
    $map = [
        'Persen' => 'persen',
        'Jiwa' => 'jiwa',
        'Ribu Jiwa' => 'ribu jiwa',
        'Miliar Rupiah' => 'miliar rupiah',
        'Juta Rupiah' => 'juta rupiah',
        'Ribu Rupiah' => 'ribu rupiah',
        'Tahun' => 'tahun',
        'Indeks' => 'indeks',
        'Rp/kapita/bulan' => 'rupiah per kapita per bulan',
        'Jiwa/km2' => 'jiwa per km persegi',
    ];
    if (isset($map[$unit])) {
        return $map[$unit];
    }
    return function_exists('mb_strtolower') ? mb_strtolower($unit, 'UTF-8') : strtolower($unit);
}

function fast_answer_from_chart(string $message, ?array $chart, bool $ignoreBlocked = false): ?string
{
    if (!is_array($chart) || (!$ignoreBlocked && fast_answer_blocked($message))) {
        return null;
    }
    $concept = (string) ($chart['concept_id'] ?? '');
    if ($concept === '' || !fast_answer_concept_allowed($concept)) {
        return null;
    }
    $labels = isset($chart['labels']) && is_array($chart['labels']) ? array_values($chart['labels']) : [];
    $series = isset($chart['series']) && is_array($chart['series']) ? array_values($chart['series']) : [];
    $highlights = isset($chart['highlightIndexes']) && is_array($chart['highlightIndexes'])
        ? array_values($chart['highlightIndexes'])
        : [];
    if (count($highlights) !== 1 || $series === []) {
        return null;
    }
    $index = (int) $highlights[0];
    $axis = (string) ($chart['axis'] ?? 'year');
    $unit = fast_answer_unit_label((string) ($chart['unit'] ?? ''));
    $suffix = $unit !== '' ? ' ' . $unit : '';
    $title = trim((string) ($chart['title'] ?? ''));
    if ($title === '') {
        return null;
    }

    if ($axis === 'month') {
        if (count($series) !== 1) {
            return null;
        }
        $values = isset($series[0]['values']) && is_array($series[0]['values']) ? $series[0]['values'] : [];
        if (!array_key_exists($index, $values) || !is_numeric($values[$index])) {
            return null;
        }
        $period = trim((string) ($chart['highlightLabel'] ?? ''));
        $baseTitle = preg_replace('/\s*\(\d{4}(?:,\s*\d{4})*\)\s*$/u', '', $title) ?? $title;
        $baseTitle = trim($baseTitle);
        if ($baseTitle === '') {
            return null;
        }
        $value = fast_answer_number((float) $values[$index]);
        return 'Berdasarkan data BPS Kabupaten Banggai, ' . $baseTitle
            . ($period !== '' ? ' pada ' . $period : '')
            . ' adalah ' . $value . $suffix . '.';
    }

    if ($axis !== 'year') {
        return null;
    }
    $year = (string) ($labels[$index] ?? '');
    if ($year === '') {
        return null;
    }

    if ($concept === 'pdrb_combined' && count($series) === 2) {
        $parts = [];
        foreach ($series as $item) {
            $name = trim((string) ($item['name'] ?? ''));
            $values = isset($item['values']) && is_array($item['values']) ? $item['values'] : [];
            if ($name === '' || !array_key_exists($index, $values) || !is_numeric($values[$index])) {
                return null;
            }
            if (preg_match('/^Harga\s+(Berlaku|Konstan)\s*(\([^)]+\))?$/iu', $name, $m) === 1) {
                $name = 'atas dasar harga ' . strtolower($m[1]) . (!empty($m[2]) ? ' ' . $m[2] : '');
            }
            $parts[] = $name . ' adalah ' . fast_answer_number((float) $values[$index]) . $suffix;
        }
        $baseTitle = trim(explode(':', $title, 2)[0]);
        return 'Berdasarkan data BPS Kabupaten Banggai, ' . $baseTitle . ' tahun ' . $year . ' '
            . implode(' dan ', $parts) . '.';
    }

    if (count($series) === 1) {
        $values = isset($series[0]['values']) && is_array($series[0]['values']) ? $series[0]['values'] : [];
        if (!array_key_exists($index, $values) || !is_numeric($values[$index])) {
            return null;
        }
        $value = fast_answer_number((float) $values[$index]);
        return 'Berdasarkan data BPS Kabupaten Banggai, ' . $title . ' tahun ' . $year
            . ' adalah ' . $value . $suffix . '.';
    }

    if (count($series) > 4) {
        return null;
    }
    $parts = [];
    foreach ($series as $item) {
        $name = trim((string) ($item['name'] ?? ''));
        $values = isset($item['values']) && is_array($item['values']) ? $item['values'] : [];
        if ($name === '' || !array_key_exists($index, $values) || !is_numeric($values[$index])) {
            return null;
        }
        $parts[] = $name . ' ' . fast_answer_number((float) $values[$index]) . $suffix;
    }
    return 'Berdasarkan data BPS Kabupaten Banggai, ' . $title . ' tahun ' . $year . ': '
        . implode('; ', $parts) . '.';
}

function fast_answer_lower(string $text): string
{
    return function_exists('mb_strtolower') ? mb_strtolower($text, 'UTF-8') : strtolower($text);
}

function fast_answer_id_number(string $raw): ?float
{
    $value = trim($raw);
    if ($value === '') {
        return null;
    }
    if (str_contains($value, ',')) {
        $value = str_replace('.', '', $value);
        $value = str_replace(',', '.', $value);
    } elseif (preg_match('/^-?\d{1,3}(\.\d{3})+$/', $value) === 1) {
        $value = str_replace('.', '', $value);
    }
    return is_numeric($value) ? (float) $value : null;
}

function fast_answer_comparison_intent(string $message): bool
{
    return preg_match('/\b(?:banding(?:kan)?|dibanding(?:kan)?|perbandingan|versus|vs|selisih|sulawesi\s+tengah|sulteng)\b/iu', $message) === 1;
}

function fast_answer_comparison_build(string $message, array $preferredYears = []): ?string
{
    if (!function_exists('chart_build') || !function_exists('comparison_load') || !function_exists('comparison_key_from_chart_key')) {
        return null;
    }
    $groups = comparison_load();
    if ($groups === []) {
        return null;
    }
    $chart = chart_build($message, [], $preferredYears);
    if (!is_array($chart)) {
        return null;
    }
    $concept = (string) ($chart['concept_id'] ?? '');
    if ($concept === '' || !fast_answer_concept_allowed($concept)) {
        return null;
    }
    $labels = isset($chart['labels']) && is_array($chart['labels']) ? array_values($chart['labels']) : [];
    $series = isset($chart['series']) && is_array($chart['series']) ? array_values($chart['series']) : [];
    $highlights = isset($chart['highlightIndexes']) && is_array($chart['highlightIndexes'])
        ? array_values($chart['highlightIndexes'])
        : [];
    if (count($highlights) !== 1 || $series === []) {
        return null;
    }
    $index = (int) $highlights[0];
    $axis = (string) ($chart['axis'] ?? 'year');
    $keys = isset($chart['indicator_keys']) && is_array($chart['indicator_keys']) ? $chart['indicator_keys'] : [];
    $unit = fast_answer_unit_label((string) ($chart['unit'] ?? ''));
    $suffix = $unit !== '' ? ' ' . $unit : '';
    $title = trim((string) ($chart['title'] ?? ''));
    if ($title === '') {
        return null;
    }

    if ($axis === 'year') {
        $year = (string) ($labels[$index] ?? '');
        if ($year === '') {
            return null;
        }
        $pairs = [];
        foreach ($series as $si => $item) {
            $canonical = comparison_key_from_chart_key((string) ($keys[$si] ?? ''));
            $group = $canonical !== '' && isset($groups[$canonical]) ? $groups[$canonical] : null;
            if (!is_array($group) || !isset($group['rows'][(int) $year])) {
                return null;
            }
            $sulteng = $group['rows'][(int) $year]['sulawesi_tengah'] ?? null;
            if ($sulteng === null || !is_numeric($sulteng)) {
                return null;
            }
            $values = isset($item['values']) && is_array($item['values']) ? $item['values'] : [];
            if (!array_key_exists($index, $values) || $values[$index] === null || !is_numeric($values[$index])) {
                return null;
            }
            $pairs[] = [
                'name' => trim((string) ($item['name'] ?? '')),
                'banggai' => (float) $values[$index],
                'sulteng' => (float) $sulteng,
            ];
        }
        if ($pairs === []) {
            return null;
        }
        if (count($pairs) === 1) {
            return 'Berdasarkan data BPS, ' . $title . ' tahun ' . $year . ': Kabupaten Banggai '
                . fast_answer_number($pairs[0]['banggai']) . $suffix . ', Sulawesi Tengah '
                . fast_answer_number($pairs[0]['sulteng']) . $suffix . '.';
        }
        if ($concept === 'pdrb_combined' && count($pairs) === 2) {
            $baseTitle = trim(explode(':', $title, 2)[0]);
            $parts = [];
            foreach ($pairs as $pair) {
                $name = $pair['name'];
                if (preg_match('/^Harga\s+(Berlaku|Konstan)\s*(\([^)]+\))?$/iu', $name, $m) === 1) {
                    $name = 'atas dasar harga ' . strtolower($m[1]) . (!empty($m[2]) ? ' ' . $m[2] : '');
                }
                $parts[] = $name . ': Kabupaten Banggai ' . fast_answer_number($pair['banggai']) . $suffix
                    . ', Sulawesi Tengah ' . fast_answer_number($pair['sulteng']) . $suffix;
            }
            return 'Berdasarkan data BPS, ' . $baseTitle . ' tahun ' . $year . ' — ' . implode('; ', $parts) . '.';
        }
        $parts = [];
        foreach ($pairs as $pair) {
            $parts[] = ($pair['name'] !== '' ? $pair['name'] . ': ' : '')
                . 'Kabupaten Banggai ' . fast_answer_number($pair['banggai']) . $suffix
                . ', Sulawesi Tengah ' . fast_answer_number($pair['sulteng']) . $suffix;
        }
        return 'Berdasarkan data BPS, ' . $title . ' tahun ' . $year . ': ' . implode('; ', $parts) . '.';
    }

    if ($axis === 'month') {
        if (count($series) !== 1) {
            return null;
        }
        $values = isset($series[0]['values']) && is_array($series[0]['values']) ? $series[0]['values'] : [];
        if (!array_key_exists($index, $values) || $values[$index] === null || !is_numeric($values[$index])) {
            return null;
        }
        $period = trim((string) ($chart['highlightLabel'] ?? ''));
        $year = null;
        if (preg_match('/\((\d{4})(?:,\s*\d{4})*\)/u', $title, $ym) === 1) {
            $year = (int) $ym[1];
        }
        if ($year === null && preg_match('/(\d{4})/u', $period, $ym) === 1) {
            $year = (int) $ym[1];
        }
        if ($year === null) {
            return null;
        }
        $month = $index + 1;
        if ($month < 1 || $month > 12) {
            return null;
        }
        $canonical = comparison_key_from_chart_key((string) ($keys[0] ?? ''));
        $group = $canonical !== '' && isset($groups[$canonical]) ? $groups[$canonical] : null;
        if (!is_array($group)) {
            return null;
        }
        $sulteng = $group['months'][$year][$month]['sulawesi_tengah'] ?? null;
        if (($sulteng === null || !is_numeric($sulteng)) && $month === 12 && isset($group['rows'][$year]['sulawesi_tengah']) && is_numeric($group['rows'][$year]['sulawesi_tengah'])) {
            $sulteng = $group['rows'][$year]['sulawesi_tengah'];
        }
        if ($sulteng === null || !is_numeric($sulteng)) {
            return null;
        }
        $baseTitle = preg_replace('/\s*\(\d{4}(?:,\s*\d{4})*\)\s*$/u', '', $title) ?? $title;
        $baseTitle = trim($baseTitle);
        if ($baseTitle === '') {
            return null;
        }
        return 'Berdasarkan data BPS, ' . $baseTitle . ($period !== '' ? ' ' . $period : '') . ': Kabupaten Banggai '
            . fast_answer_number((float) $values[$index]) . $suffix . ', Sulawesi Tengah '
            . fast_answer_number((float) $sulteng) . $suffix . '.';
    }
    return null;
}

function fast_answer_ranking_build(string $message, array $preferredYears = []): ?string
{
    $q = fast_answer_lower($message);
    if (preg_match('/\b(?:terbanyak|tertinggi|terbesar|terendah|terkecil|paling\s+(?:banyak|tinggi|besar|sedikit|rendah|kecil))\b/u', $q) !== 1) {
        return null;
    }
    if (preg_match('/\b(?:kecamatan|distrik)\b/u', $q) !== 1) {
        return null;
    }
    if (preg_match('/\b(?:miskin|kemiskinan|inflasi|ipm|pdrb|tpt|pengangguran|komoditas|andil|sulawesi|sulteng|provinsi)\b/u', $q) === 1) {
        return null;
    }
    if (count($preferredYears) > 1) {
        return null;
    }
    $wantMin = preg_match('/\b(?:terendah|terkecil|paling\s+(?:sedikit|rendah|kecil))\b/u', $q) === 1;
    $metric = 'penduduk';
    $label = 'jumlah penduduk';
    $unit = ' jiwa';
    if (str_contains($q, 'kepadatan')) {
        $metric = 'kepadatan';
        $label = 'kepadatan penduduk';
        $unit = ' jiwa/km2';
    } elseif (preg_match('/\blaju\b|\bpertumbuhan\b/u', $q) === 1) {
        $metric = 'laju';
        $label = 'laju pertumbuhan penduduk';
        $unit = '%';
    } elseif (str_contains($q, 'rasio')) {
        $metric = 'rasio';
        $label = 'rasio jenis kelamin';
        $unit = '';
    }
    $docsFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'statistik.json';
    if (!is_file($docsFile)) {
        return null;
    }
    $payload = json_decode((string) file_get_contents($docsFile), true);
    $documents = is_array($payload) && isset($payload['documents']) && is_array($payload['documents']) ? $payload['documents'] : [];
    $byYear = [];
    foreach ($documents as $doc) {
        if (!is_array($doc) || (string) ($doc['status'] ?? '') === 'draft') {
            continue;
        }
        $id = (string) ($doc['id'] ?? '');
        $title = (string) ($doc['title'] ?? '');
        if (!str_contains($id, 'kependudukan-ringkasan-tahun-') && !str_contains(fast_answer_lower($title), 'kependudukan_ringkasan')) {
            continue;
        }
        $text = (string) ($doc['text'] ?? '');
        $year = null;
        if (preg_match('/^TAHUN:\s*(\d{4})/m', $text, $ym) === 1) {
            $year = (int) $ym[1];
        } elseif (preg_match('/tahun-(\d{4})/', $id, $ym) === 1) {
            $year = (int) $ym[1];
        }
        if ($year === null) {
            continue;
        }
        $rows = [];
        foreach (preg_split('/\r\n|\r|\n/', $text) ?: [] as $line) {
            $line = trim($line);
            if ($line === '' || $line[0] !== '-') {
                continue;
            }
            if (preg_match('/^-\s*(.+?):\s*penduduk\s+([\d.,]+)\s*jiwa(?:\s*;\s*laju\s+(-?[\d.,]+)%)?(?:\s*;\s*porsi\s+[\d.,]+%)?(?:\s*;\s*kepadatan\s+([\d.,]+)\s*jiwa\/km2)?(?:\s*;\s*rasio\s+JK\s+([\d.,]+))?/u', $line, $m) !== 1) {
                continue;
            }
            $rows[] = [
                'name' => trim($m[1]),
                'penduduk' => fast_answer_id_number($m[2]),
                'laju' => isset($m[3]) && $m[3] !== '' ? fast_answer_id_number($m[3]) : null,
                'kepadatan' => isset($m[4]) && $m[4] !== '' ? fast_answer_id_number($m[4]) : null,
                'rasio' => isset($m[5]) && $m[5] !== '' ? fast_answer_id_number($m[5]) : null,
            ];
        }
        if ($rows !== []) {
            $byYear[$year] = $rows;
        }
    }
    if ($byYear === []) {
        return null;
    }
    if (count($preferredYears) === 1) {
        $year = (int) $preferredYears[0];
        if (!isset($byYear[$year])) {
            return null;
        }
    } else {
        krsort($byYear);
        $year = (int) array_key_first($byYear);
    }
    $rows = array_values(array_filter($byYear[$year], static function (array $row) use ($metric): bool {
        $value = $row[$metric] ?? null;
        if ($value === null) {
            return false;
        }
        return $metric === 'laju' ? true : $value > 0;
    }));
    if ($rows === []) {
        return null;
    }
    usort($rows, static function (array $a, array $b) use ($metric, $wantMin): int {
        return $wantMin ? $a[$metric] <=> $b[$metric] : $b[$metric] <=> $a[$metric];
    });
    $best = $rows[0];
    $word = $metric === 'penduduk' ? ($wantMin ? 'paling sedikit' : 'terbanyak') : ($wantMin ? 'terendah' : 'tertinggi');
    return 'Berdasarkan data kependudukan Kabupaten Banggai tahun ' . $year . ', kecamatan dengan ' . $label . ' '
        . $word . ' adalah ' . $best['name'] . ' dengan ' . fast_answer_number((float) $best[$metric]) . $unit . '.';
}

function fast_answer_commodity_build(string $message, array $preferredYears = []): ?string
{
    $q = fast_answer_lower($message);
    $isCommodityQuery = preg_match('/\b(?:komoditas|komoditi|andil|penyumbang|penyebab|pemicu|pendorong|kontribusi)\b/u', $q) === 1;
    $mentionsInflasi = preg_match('/\b(?:inflasi|ihk|harga)\b/u', $q) === 1;
    if (!$isCommodityQuery || (!$mentionsInflasi && !str_contains($q, 'andil'))) {
        return null;
    }
    if (preg_match('/\b(?:sulawesi\s+tengah|sulteng|banding|perbandingan|provinsi)\b/u', $q) === 1) {
        return null;
    }
    if (!function_exists('comparison_parse_month') || !function_exists('comparison_num') || !function_exists('comparison_norm_phrase')) {
        return null;
    }

    $documents = [];
    foreach (['statistik.json', 'statistik_manual.json'] as $file) {
        $path = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . $file;
        if (!is_file($path)) {
            continue;
        }
        $payload = json_decode((string) file_get_contents($path), true);
        if (is_array($payload) && isset($payload['documents']) && is_array($payload['documents'])) {
            foreach ($payload['documents'] as $doc) {
                if (is_array($doc) && (string) ($doc['status'] ?? '') !== 'draft') {
                    $documents[] = $doc;
                }
            }
        }
    }
    if ($documents === []) {
        return null;
    }

    $candidates = [];
    foreach ($documents as $doc) {
        if ((string) ($doc['topik'] ?? '') !== 'inflasi') {
            continue;
        }
        $text = (string) ($doc['text'] ?? '');
        if (!str_contains($text, 'Nama Komoditas') || !str_contains($text, 'Andil')) {
            continue;
        }
        $lines = preg_split('/\r\n|\r|\n/', $text) ?: [];
        $header = null;
        $index = [];
        $rows = [];
        foreach ($lines as $line) {
            if (!str_contains($line, '|')) {
                continue;
            }
            $cells = array_map(static fn($cell) => trim((string) $cell), explode('|', $line));
            if ($header === null) {
                $lowerCells = array_map('strtolower', $cells);
                if (in_array('nama komoditas', $lowerCells, true) && in_array('tahun', $lowerCells, true)) {
                    $header = $cells;
                    foreach ($lowerCells as $ci => $name) {
                        if ($name !== '' && !isset($index[$name])) {
                            $index[$name] = $ci;
                        }
                    }
                }
                continue;
            }
            if (count($cells) !== count($header)) {
                continue;
            }
            $cell = static function (string $name) use ($cells, $index): string {
                return isset($index[$name]) ? trim((string) ($cells[$index[$name]] ?? '')) : '';
            };
            $tahun = (int) preg_replace('/\D+/', '', $cell('tahun'));
            if ($tahun < 2000 || $tahun > 2100) {
                continue;
            }
            $bulan = comparison_parse_month($cell('bulan'));
            if ($bulan === null) {
                continue;
            }
            $name = trim($cell('nama komoditas'));
            if ($name === '') {
                continue;
            }
            $rows[] = [
                'tahun' => $tahun,
                'bulan' => $bulan,
                'nama' => $name,
                'flag' => (int) preg_replace('/\D+/', '', $cell('flag')),
                'mtm' => comparison_num($cell('andil mtm')),
                'ytd' => comparison_num($cell('andil ytd')),
                'yoy' => comparison_num($cell('andil yoy')),
            ];
        }
        if ($rows !== []) {
            $candidates[] = ['document' => $doc, 'rows' => $rows];
        }
    }
    if ($candidates === []) {
        return null;
    }

    $metric = 'mtm';
    $metricLabel = 'M-to-M';
    if (preg_match('/\b(?:y\s*on\s*y|yoy|year\s+on\s+year|tahunan)\b/u', $q) === 1) {
        $metric = 'yoy';
        $metricLabel = 'YoY';
    } elseif (preg_match('/\b(?:y\s*to\s*d|ytd|year\s+to\s+date|tahun\s+kalender)\b/u', $q) === 1) {
        $metric = 'ytd';
        $metricLabel = 'YtD';
    }

    $monthMap = [
        'januari' => 1, 'jan' => 1, 'februari' => 2, 'feb' => 2, 'maret' => 3, 'mar' => 3,
        'april' => 4, 'apr' => 4, 'mei' => 5, 'juni' => 6, 'jun' => 6, 'juli' => 7, 'jul' => 7,
        'agustus' => 8, 'agu' => 8, 'agt' => 8, 'september' => 9, 'sep' => 9, 'oktober' => 10, 'okt' => 10,
        'november' => 11, 'nov' => 11, 'desember' => 12, 'des' => 12,
    ];
    $wantedMonths = [];
    foreach ($monthMap as $word => $num) {
        if (preg_match('/\b' . preg_quote($word, '/') . '\b/u', $q) === 1) {
            $wantedMonths[$num] = $num;
        }
    }
    $wantedMonths = array_values($wantedMonths);
    $yearFilter = array_values(array_map('intval', $preferredYears));

    $best = null;
    foreach ($candidates as $candidate) {
        $periods = [];
        foreach ($candidate['rows'] as $row) {
            if ($yearFilter !== [] && !in_array($row['tahun'], $yearFilter, true)) {
                continue;
            }
            if ($wantedMonths !== [] && !in_array($row['bulan'], $wantedMonths, true)) {
                continue;
            }
            $periods[$row['tahun'] * 100 + $row['bulan']] = [$row['tahun'], $row['bulan']];
        }
        if ($periods === []) {
            continue;
        }
        ksort($periods);
        $latest = end($periods);
        $sort = $latest[0] * 100 + $latest[1];
        $docText = (string) ($candidate['document']['text'] ?? '');
        if ($best === null || $sort > $best['sort'] || ($sort === $best['sort'] && strlen($docText) > strlen($best['text']))) {
            $best = [
                'sort' => $sort,
                'tahun' => $latest[0],
                'bulan' => $latest[1],
                'rows' => $candidate['rows'],
                'title' => (string) ($candidate['document']['title'] ?? ''),
                'text' => $docText,
            ];
        }
    }
    if ($best === null) {
        return null;
    }

    $periodRows = array_values(array_filter($best['rows'], static function (array $row) use ($best): bool {
        return $row['tahun'] === $best['tahun'] && $row['bulan'] === $best['bulan'];
    }));
    $wantGroup = preg_match('/\b(?:kelompok|kategori)\b/u', $q) === 1;
    if ($wantGroup) {
        $items = array_values(array_filter($periodRows, static function (array $row) use ($metric): bool {
            return $row['flag'] === 1 && $row[$metric] !== null;
        }));
    } else {
        $items = array_values(array_filter($periodRows, static function (array $row) use ($metric): bool {
            return $row['flag'] >= 3 && $row[$metric] !== null && $row['nama'] !== '';
        }));
    }
    if ($items === []) {
        return null;
    }
    usort($items, static fn(array $a, array $b): int => $b[$metric] <=> $a[$metric]);
    $monthLabels = [1 => 'Januari', 2 => 'Februari', 3 => 'Maret', 4 => 'April', 5 => 'Mei', 6 => 'Juni', 7 => 'Juli', 8 => 'Agustus', 9 => 'September', 10 => 'Oktober', 11 => 'November', 12 => 'Desember'];
    $period = ($monthLabels[$best['bulan']] ?? (string) $best['bulan']) . ' ' . $best['tahun'];
    $wantMin = preg_match('/\b(?:terkecil|terendah|paling\s+(?:kecil|rendah|sedikit)|penurunan|menahan)\b/u', $q) === 1;

    $specific = null;
    if (!$wantGroup) {
        $bestNameLen = 0;
        $qNorm = comparison_norm_phrase($q);
        foreach ($items as $i => $row) {
            $nameNorm = comparison_norm_phrase($row['nama']);
            if (strlen($nameNorm) < 4) {
                continue;
            }
            if (preg_match('/(^| )' . preg_quote($nameNorm, '/') . '( |$)/u', $qNorm) === 1) {
                if (strlen($nameNorm) > $bestNameLen) {
                    $bestNameLen = strlen($nameNorm);
                    $specific = ['row' => $row, 'rank' => $i + 1];
                }
            }
        }
    }
    $titleCase = static function (string $name): string {
        $name = trim(preg_replace('/\s+/', ' ', $name) ?? $name);
        return function_exists('mb_convert_case') ? mb_convert_case(fast_answer_lower($name), MB_CASE_TITLE, 'UTF-8') : ucwords(fast_answer_lower($name));
    };
    $valueText = static function (float $value): string {
        return fast_answer_number($value) . ' persen poin';
    };
    $total = count($items);
    if ($specific !== null) {
        return 'Berdasarkan data inflasi Kabupaten Banggai periode ' . $period . ', andil inflasi ' . $metricLabel
            . ' komoditas ' . $titleCase($specific['row']['nama']) . ' adalah ' . $valueText((float) $specific['row'][$metric])
            . ' (peringkat ' . $specific['rank'] . ' dari ' . $total . ' komoditas).';
    }
    if ($wantGroup) {
        $parts = [];
        foreach (array_slice($items, 0, 5) as $row) {
            $parts[] = $titleCase($row['nama']) . ' (' . $valueText((float) $row[$metric]) . ')';
        }
        return 'Berdasarkan data inflasi Kabupaten Banggai periode ' . $period . ', kelompok pengeluaran dengan andil inflasi '
            . $metricLabel . ($wantMin ? ' terkecil' : ' terbesar') . ' adalah ' . implode(', ', $parts) . '.';
    }
    if ($wantMin) {
        $parts = [];
        foreach (array_slice(array_reverse($items), 0, 5) as $row) {
            $parts[] = $titleCase($row['nama']) . ' (' . $valueText((float) $row[$metric]) . ')';
        }
        return 'Berdasarkan data inflasi Kabupaten Banggai periode ' . $period . ', komoditas penyumbang inflasi '
            . $metricLabel . ' terkecil adalah ' . implode(', ', $parts) . '.';
    }
    $parts = [];
    foreach (array_slice($items, 0, 5) as $row) {
        $parts[] = $titleCase($row['nama']) . ' (' . $valueText((float) $row[$metric]) . ')';
    }
    return 'Berdasarkan data inflasi Kabupaten Banggai periode ' . $period . ', komoditas penyumbang inflasi '
        . $metricLabel . ' terbesar adalah ' . implode(', ', $parts) . '.';
}

function fast_answer_build(string $message, array $preferredYears = []): ?array
{
    if (!function_exists('chart_build')) {
        $file = __DIR__ . DIRECTORY_SEPARATOR . 'chart.php';
        if (is_file($file)) {
            require_once $file;
        }
    }
    if (!function_exists('comparison_load')) {
        $file = __DIR__ . DIRECTORY_SEPARATOR . 'comparison.php';
        if (is_file($file)) {
            require_once $file;
        }
    }
    if (fast_answer_comparison_intent($message)) {
        $reply = fast_answer_comparison_build($message, $preferredYears);
        if ($reply !== null) {
            return ['reply' => $reply];
        }
        // Bila data pembanding tidak tersedia tetapi grafik sudah memuat 2 seri (mis. rasio jenis kelamin), pakai jawaban grafik.
        if (function_exists('chart_build')) {
            $chart = chart_build($message, [], $preferredYears);
            if (is_array($chart) && isset($chart['series']) && is_array($chart['series']) && count($chart['series']) >= 2) {
                $generic = fast_answer_from_chart($message, $chart, true);
                if ($generic !== null && $generic !== '') {
                    return ['reply' => $generic];
                }
            }
        }
        return null;
    }
    $ranking = fast_answer_ranking_build($message, $preferredYears);
    if ($ranking !== null) {
        return ['reply' => $ranking];
    }
    $commodity = fast_answer_commodity_build($message, $preferredYears);
    if ($commodity !== null) {
        return ['reply' => $commodity];
    }
    if (!function_exists('chart_build')) {
        return null;
    }
    $chart = chart_build($message, [], $preferredYears);
    $reply = fast_answer_from_chart($message, $chart);
    if ($reply === null || $reply === '') {
        return null;
    }
    return ['reply' => $reply];
}
