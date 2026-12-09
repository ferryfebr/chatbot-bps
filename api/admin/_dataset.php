<?php

declare(strict_types=1);

function dataset_topics(): array
{
    return ['inflasi', 'ipm', 'kemiskinan', 'pengangguran', 'kependudukan', 'pdrb'];
}

function dataset_topic_aliases(): array
{
    return [
        'inflasi' => ['inflasi', 'harga', 'ihk', 'konsumen', 'm-to-m', 'y-on-y', 'y-to-d', 'inflation', 'cpi'],
        'ipm' => ['ipm', 'pembangunan manusia', 'harapan hidup', 'pendidikan', 'hdi', 'human development'],
        'kemiskinan' => ['miskin', 'kemiskinan', 'garis kemiskinan', 'gini', 'rasio gini', 'ratio gini', 'ketimpangan', 'p1', 'p2', 'poverty', 'poor'],
        'pengangguran' => ['pengangguran', 'tpt', 'kerja', 'tenaga kerja', 'unemployment', 'unemployed', 'jobless'],
        'kependudukan' => ['penduduk', 'pddk', 'kependudukan', 'kecamatan', 'kepadatan', 'rasio jenis kelamin', 'rasio jk', 'laju pertumbuhan', 'populasi', 'warga', 'tinggal', 'jiwa', 'population', 'people', 'residents'],
        'pdrb' => ['pdrb', 'lapangan usaha', 'produk domestik regional bruto', 'grdp', 'gdp'],
    ];
}

function dataset_normalize_text(string $text): string
{
    $text = str_replace(["\r\n", "\r"], "\n", $text);
    $text = preg_replace('/^\xEF\xBB\xBF/', '', $text) ?? $text;
    $text = preg_replace('/[ \t]+$/m', '', $text) ?? $text;
    $text = preg_replace('/\n{4,}/', "\n\n\n", $text) ?? $text;
    return trim($text);
}

function dataset_hash(string $text): string
{
    return hash('sha256', dataset_normalize_text($text));
}

function dataset_detect_topic(string $filename, string $text): string
{
    $filenameHay = function_exists('mb_strtolower')
        ? mb_strtolower($filename, 'UTF-8')
        : strtolower($filename);
    $textHay = function_exists('mb_strtolower')
        ? mb_strtolower(mb_substr($text, 0, 60000, 'UTF-8'), 'UTF-8')
        : strtolower(substr($text, 0, 60000));

    $best = '';
    $bestScore = 0;
    foreach (dataset_topic_aliases() as $topic => $aliases) {
        $score = 0;
        foreach ($aliases as $alias) {
            if (str_contains($filenameHay, $alias)) {
                $score += 6;
            }
            $count = substr_count($textHay, $alias);
            if ($count > 0) {
                $score += min(10, $count);
            }
        }
        if ($score > $bestScore) {
            $best = $topic;
            $bestScore = $score;
        }
    }
    return $bestScore > 0 ? $best : '';
}

function dataset_detect_years(string $text): array
{
    preg_match_all('/\b(20\d{2})\b/u', $text, $matches);
    $years = [];
    foreach ($matches[1] ?? [] as $value) {
        $year = (int) $value;
        if ($year >= 2000 && $year <= 2100) {
            $years[$year] = $year;
        }
    }
    if (preg_match_all('/\b(20\d{2})\s*(?:-|sampai|hingga|s\s*d|sd)\s*(20\d{2})\b/u', $text, $ranges, PREG_SET_ORDER)) {
        foreach ($ranges as $range) {
            $from = (int) $range[1];
            $to = (int) $range[2];
            if ($from <= $to && $to - $from <= 10) {
                foreach (range($from, $to) as $year) {
                    $years[$year] = $year;
                }
            }
        }
    }
    $years = array_values($years);
    sort($years);
    return array_slice($years, 0, 40);
}

function dataset_detect_months(string $text): array
{
    $map = [
        'januari' => 'Januari', 'jan' => 'Januari',
        'februari' => 'Februari', 'feb' => 'Februari',
        'maret' => 'Maret', 'mar' => 'Maret',
        'april' => 'April', 'apr' => 'April',
        'mei' => 'Mei',
        'juni' => 'Juni', 'jun' => 'Juni',
        'juli' => 'Juli', 'jul' => 'Juli',
        'agustus' => 'Agustus', 'agu' => 'Agustus', 'agt' => 'Agustus',
        'september' => 'September', 'sep' => 'September',
        'oktober' => 'Oktober', 'okt' => 'Oktober',
        'november' => 'November', 'nov' => 'November',
        'desember' => 'Desember', 'des' => 'Desember',
    ];
    $hay = function_exists('mb_strtolower') ? mb_strtolower($text, 'UTF-8') : strtolower($text);
    $found = [];
    foreach ($map as $needle => $month) {
        if (preg_match('/\b' . preg_quote($needle, '/') . '\b/u', $hay) === 1) {
            $found[$month] = $month;
        }
    }
    $order = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    $months = [];
    foreach ($order as $month) {
        if (isset($found[$month])) {
            $months[] = $month;
        }
    }
    return $months;
}

function dataset_detect_meta(string $filename, string $text): array
{
    $filename = pathinfo($filename, PATHINFO_FILENAME) ?: $filename;
    $filenameYears = dataset_detect_years($filename);
    $years = dataset_detect_years($text);
    $primary = $filenameYears !== [] ? $filenameYears : $years;
    return [
        'topik' => dataset_detect_topic($filename, $text),
        'years' => $years,
        'primary_years' => $primary,
        'months' => dataset_detect_months($text),
    ];
}

function dataset_split_text(string $text, int $limit = 45000): array
{
    $text = dataset_normalize_text($text);
    if ($text === '') {
        return [];
    }
    if (mb_strlen($text, 'UTF-8') <= $limit) {
        return [$text];
    }

    $chunks = [];
    $current = '';
    foreach (explode("\n", $text) as $line) {
        $lineLength = mb_strlen($line, 'UTF-8');
        if ($lineLength > $limit) {
            if (trim($current) !== '') {
                $chunks[] = trim($current);
                $current = '';
            }
            $offset = 0;
            while ($offset < $lineLength) {
                $chunks[] = mb_substr($line, $offset, $limit, 'UTF-8');
                $offset += $limit;
            }
            continue;
        }
        $candidate = $current === '' ? $line : $current . "\n" . $line;
        if (mb_strlen($candidate, 'UTF-8') > $limit) {
            if (trim($current) !== '') {
                $chunks[] = trim($current);
            }
            $current = $line;
        } else {
            $current = $candidate;
        }
    }
    if (trim($current) !== '') {
        $chunks[] = trim($current);
    }
    return $chunks;
}

function dataset_year_list($value): array
{
    if (is_string($value)) {
        $value = preg_split('/[,;\s]+/u', trim($value)) ?: [];
    }
    if (!is_array($value)) {
        return [];
    }
    $out = [];
    foreach ($value as $item) {
        if (is_int($item)) {
            $year = $item;
        } elseif (is_string($item) && preg_match('/^(20\d{2})$/', trim($item)) === 1) {
            $year = (int) trim($item);
        } else {
            continue;
        }
        if ($year >= 2000 && $year <= 2100) {
            $out[$year] = $year;
        }
    }
    $out = array_values($out);
    sort($out);
    return $out;
}

function dataset_month_list($value): array
{
    if (is_string($value)) {
        $value = preg_split('/[,;\n]+/u', trim($value)) ?: [];
    }
    if (!is_array($value)) {
        return [];
    }
    $valid = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    $out = [];
    foreach ($value as $item) {
        if (!is_string($item)) {
            continue;
        }
        $item = trim($item);
        foreach ($valid as $month) {
            if (strcasecmp($item, $month) === 0 || strcasecmp($item, substr($month, 0, 3)) === 0) {
                $out[$month] = $month;
                break;
            }
        }
    }
    return array_values($out);
}

function dataset_import_entries(string $path, array $entries): array
{
    $summary = ['saved' => 0, 'skipped' => 0, 'ids' => [], 'duplicates' => []];

    admin_update_json($path, ['versi' => 1, 'documents' => []], static function (array $data) use ($entries, &$summary): array {
        $items = isset($data['documents']) && is_array($data['documents']) ? $data['documents'] : [];
        $usedIds = [];
        $hashes = [];

        foreach ($items as $item) {
            if (!is_array($item)) {
                continue;
            }
            $id = (string) ($item['id'] ?? '');
            if ($id !== '') {
                $usedIds[] = $id;
            }
            $hash = isset($item['hash']) && is_string($item['hash']) && strlen($item['hash']) === 64
                ? $item['hash']
                : dataset_hash((string) ($item['text'] ?? ''));
            if ($hash !== '') {
                $hashes[$hash] = $id;
            }
        }

        $topics = dataset_topics();
        foreach ($entries as $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $text = dataset_normalize_text((string) ($entry['text'] ?? ''));
            if ($text === '') {
                continue;
            }
            $hash = dataset_hash($text);
            if (isset($hashes[$hash])) {
                $summary['skipped']++;
                $summary['duplicates'][] = (string) ($entry['title'] ?? '');
                continue;
            }

            $title = admin_str($entry['title'] ?? 'Dataset', 300);
            if ($title === '') {
                $title = 'Dataset';
            }
            $topik = admin_str($entry['topik'] ?? '', 40);
            if (!in_array($topik, $topics, true)) {
                throw new RuntimeException('Topik tidak valid: ' . $topik);
            }
            $status = ($entry['status'] ?? 'draft') === 'approved' ? 'approved' : 'draft';

            $document = [
                'id' => admin_unique_id($title, $usedIds),
                'title' => $title,
                'topik' => $topik,
                'file' => admin_str($entry['file'] ?? '', 400),
                'sheet' => admin_str($entry['sheet'] ?? '', 120),
                'years' => dataset_year_list($entry['years'] ?? []),
                'primary_years' => dataset_year_list($entry['primary_years'] ?? []),
                'months' => dataset_month_list($entry['months'] ?? []),
                'text' => $text,
                'status' => $status,
                'hash' => $hash,
                'origin' => admin_str($entry['origin'] ?? 'panel', 40),
                'created_at' => gmdate('c'),
                'updated_at' => gmdate('c'),
            ];
            if ($document['years'] === [] && $document['primary_years'] !== []) {
                $document['years'] = $document['primary_years'];
            }
            if ($document['primary_years'] === [] && $document['years'] !== []) {
                $document['primary_years'] = $document['years'];
            }

            $items[] = $document;
            $usedIds[] = $document['id'];
            $hashes[$hash] = $document['id'];
            $summary['saved']++;
            $summary['ids'][] = $document['id'];
        }

        $data['documents'] = array_values($items);
        return $data;
    });

    return $summary;
}