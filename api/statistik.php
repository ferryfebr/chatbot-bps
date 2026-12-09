<?php

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

if (!empty($_SERVER['HTTP_CF_CONNECTING_IP']) || !empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
    http_response_code(403);
    echo json_encode(['error' => 'forbidden'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$dataFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'statistik.json';
if (!is_file($dataFile)) {
    http_response_code(500);
    echo json_encode([
        'error' => 'Dataset statistik belum dibuat. Jalankan: python scripts/build_statistik_dataset.py',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$query = trim((string) ($_GET['q'] ?? ''));
$maxDocuments = max(1, min(10, (int) ($_GET['limit'] ?? 6)));
$maxCharsPerDocument = max(1000, min(12000, (int) ($_GET['max_chars'] ?? 6000)));

$payload = json_decode((string) file_get_contents($dataFile), true);
if (!is_array($payload) || !isset($payload['documents']) || !is_array($payload['documents'])) {
    http_response_code(500);
    echo json_encode(['error' => 'Format dataset statistik tidak valid.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$documents = $payload['documents'];

// Hanya dokumen yang tidak berstatus draft yang dipakai chatbot.
$documents = array_values(array_filter($documents, static function ($document): bool {
    if (!is_array($document)) {
        return false;
    }
    $status = $document['status'] ?? null;
    return !is_string($status) || $status !== 'draft';
}));

// Gabungkan dokumen tambahan dari panel admin (data/statistik_manual.json).
$manualFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'statistik_manual.json';
$manual = is_file($manualFile) ? json_decode((string) file_get_contents($manualFile), true) : null;
if (is_array($manual) && isset($manual['documents']) && is_array($manual['documents'])) {
    $existingIds = [];
    foreach ($documents as $document) {
        if (is_array($document) && isset($document['id'])) {
            $existingIds[(string) $document['id']] = true;
        }
    }
    $approvedManual = [];
    foreach ($manual['documents'] as $document) {
        if (!is_array($document)) {
            continue;
        }
        $status = $document['status'] ?? null;
        if (is_string($status) && $status === 'draft') {
            continue;
        }
        $id = (string) ($document['id'] ?? '');
        if ($id !== '' && isset($existingIds[$id])) {
            continue;
        }
        $approvedManual[] = $document;
        if ($id !== '') {
            $existingIds[$id] = true;
        }
    }
    if ($approvedManual !== []) {
        $documents = array_merge($approvedManual, $documents);
    }
}

$monthNames = [
    'januari', 'februari', 'maret', 'april', 'mei', 'juni',
    'juli', 'agustus', 'september', 'oktober', 'november', 'desember',
];

$topicAliases = [
    'inflasi' => ['inflasi', 'harga', 'ihk', 'konsumen', 'm-to-m', 'y-on-y', 'y-to-d', 'inflation', 'cpi'],
    'ipm' => ['ipm', 'pembangunan manusia', 'harapan hidup', 'pendidikan', 'hdi', 'human development'],
    'kemiskinan' => ['miskin', 'kemiskinan', 'garis kemiskinan', 'gini', 'rasio gini', 'ratio gini', 'ketimpangan', 'p1', 'p2', 'poverty', 'poor'],
    'pengangguran' => ['pengangguran', 'tpt', 'kerja', 'tenaga kerja', 'unemployment', 'unemployed', 'jobless'],
    'kependudukan' => ['penduduk', 'pddk', 'kependudukan', 'kecamatan', 'kepadatan', 'rasio jenis kelamin', 'rasio jk', 'laju pertumbuhan', 'populasi', 'warga', 'tinggal', 'jiwa', 'population', 'people', 'residents'],
    'pdrb' => ['pdrb', 'lapangan usaha', 'ekonomi', 'produk domestik regional bruto', 'grdp', 'gdp'],
];

$stopwords = [
    'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dalam', 'adalah',
    'ini', 'itu', 'apa', 'berapa', 'bagaimana', 'kapan', 'dimana', 'siapa',
    'tolong', 'bisa', 'mohon', 'saya', 'kamu', 'kita', 'data', 'tahun',
    'terbaru', 'kabupaten', 'banggai', 'kota', 'luwuk', 'menurut', 'per',
    'tidak', 'ada', 'bukan', 'belum', 'tersedia', 'berikan', 'jelaskan',
];

$normalizedQuery = function_exists('mb_strtolower')
    ? mb_strtolower($query, 'UTF-8')
    : strtolower($query);
$normalizedQuery = preg_replace('/[^\p{L}\p{N}\-]+/u', ' ', $normalizedQuery) ?? '';
$normalizedQuery = trim(preg_replace('/\s+/u', ' ', $normalizedQuery) ?? '');

preg_match_all('/\b(20\d{2})\b/u', $normalizedQuery, $yearMatches);
$queryYears = array_values(array_unique(array_map('intval', $yearMatches[1] ?? [])));

// Rentang tahun, mis. "2022-2024" atau "2022 sampai 2024" -> 2022, 2023, 2024
if (preg_match('/\b(20\d{2})\s*(?:-|sampai|hingga|s d|sd)\s*(20\d{2})\b/u', $normalizedQuery, $rangeMatch)) {
    $from = min((int) $rangeMatch[1], (int) $rangeMatch[2]);
    $to = max((int) $rangeMatch[1], (int) $rangeMatch[2]);
    if ($to - $from <= 6) {
        $queryYears = array_values(array_unique(array_merge($queryYears, range($from, $to))));
        sort($queryYears);
    }
}

$queryMonths = [];
foreach ($monthNames as $month) {
    if (str_contains($normalizedQuery, $month)) {
        $queryMonths[] = ucfirst($month);
    }
}

$queryTopics = [];
foreach ($topicAliases as $topic => $aliases) {
    foreach ($aliases as $alias) {
        if (str_contains($normalizedQuery, $alias)) {
            $queryTopics[] = $topic;
            break;
        }
    }
}
$queryTopics = array_values(array_unique($queryTopics));

$tokens = preg_split('/\s+/u', $normalizedQuery) ?: [];
$tokens = array_values(array_unique(array_filter($tokens, static function (string $token) use ($stopwords): bool {
    return strlen($token) >= 3 && !in_array($token, $stopwords, true);
})));
$tokens = array_slice($tokens, 0, 20);

// Pertanyaan tanpa topik, kata kunci, bulan, atau tahun tidak bisa dicocokkan.
if ($queryTopics === [] && $tokens === [] && $queryMonths === [] && $queryYears === []) {
    echo json_encode([
        'query' => $query,
        'normalized_query' => $normalizedQuery,
        'topics' => [],
        'years' => [],
        'months' => [],
        'available_years' => [],
        'missing_years' => [],
        'matched' => 0,
        'context' => 'Tidak ada data statistik yang cocok dengan pertanyaan pengguna.',
        'sources' => [],
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$availableYears = [];
foreach ($documents as $document) {
    if (!is_array($document)) {
        continue;
    }
    if ($queryTopics !== [] && !in_array((string) ($document['topik'] ?? ''), $queryTopics, true)) {
        continue;
    }
    foreach (($document['primary_years'] ?? []) as $year) {
        $availableYears[] = (int) $year;
    }
}
$availableYears = array_values(array_unique($availableYears));
sort($availableYears);

// Tanpa tahun: "terbaru/terkini/sekarang" atau tidak menyebut tahun -> pakai tahun terakhir yang tersedia.
// "tren/perkembangan" -> beberapa tahun terakhir.
if ($queryYears === [] && $availableYears !== []) {
    $wantsTrend = (bool) preg_match('/\b(tren|trend|perkembangan|dari tahun ke tahun|historis|sejak)\b/u', $normalizedQuery);
    if ($wantsTrend) {
        $queryYears = array_slice($availableYears, -4);
    } else {
        $queryYears = [max($availableYears)];
    }
    $yearsAssumed = true;
}
$missingYears = array_values(array_diff($queryYears, $availableYears));

$scored = [];
foreach ($documents as $document) {
    if (!is_array($document)) {
        continue;
    }
    $text = (string) ($document['text'] ?? '');
    $title = (string) ($document['title'] ?? '');
    $file = (string) ($document['file'] ?? '');
    $topic = (string) ($document['topik'] ?? '');
    $primaryYears = array_map('intval', $document['primary_years'] ?? []);
    $allYears = array_map('intval', $document['years'] ?? []);
    $months = array_map('strval', $document['months'] ?? []);

    $score = 0.0;

    if (in_array($topic, $queryTopics, true)) {
        $score += 12;
    }

    // Dokumen yang di-approve lewat panel admin diberi prioritas.
    if (($document['status'] ?? '') === 'approved') {
        $score += 4;
    }

    foreach ($queryYears as $year) {
        if (in_array($year, $primaryYears, true)) {
            $score += 8;
        } elseif (in_array($year, $allYears, true)) {
            $score += 0.5;
        }
    }

    foreach ($queryMonths as $month) {
        if (in_array($month, $months, true)) {
            $score += 6;
        }
    }

    $haystack = function_exists('mb_strtolower')
        ? mb_strtolower($title . ' ' . $file . ' ' . $text, 'UTF-8')
        : strtolower($title . ' ' . $file . ' ' . $text);

    foreach ($tokens as $token) {
        $count = substr_count($haystack, $token);
        if ($count > 0) {
            $score += min(6, $count) * 0.8;
            if (str_contains($title, $token) || str_contains($file, $token)) {
                $score += 1.5;
            }
        }
    }

    if (count($tokens) >= 2 && str_contains($haystack, implode(' ', array_slice($tokens, 0, 3)))) {
        $score += 3;
    }

    // Dokumen khusus satu bulan (mis. "November 2023") hanya diutamakan jika pengguna menyebut bulan
    if ($queryMonths === [] && $months !== []) {
        $score -= 5;
    }

    // Dokumen "Andil ... komoditas" hanya relevan jika pengguna menanyakan andil/komoditas
    $wantsAndil = str_contains($normalizedQuery, 'andil') || str_contains($normalizedQuery, 'komoditas')
        || str_contains($normalizedQuery, 'penyumbang');
    if (!$wantsAndil && str_contains(strtolower($file), 'andil')) {
        $score -= 6;
    }

    if ($score > 0) {
        $scored[] = ['score' => $score, 'document' => $document];
    }
}

usort($scored, static function (array $left, array $right): int {
    return $right['score'] <=> $left['score'];
});

$candidates = $scored;
if ($queryTopics !== []) {
    $filtered = array_values(array_filter($scored, static function (array $entry) use ($queryTopics): bool {
        return in_array((string) ($entry['document']['topik'] ?? ''), $queryTopics, true);
    }));
    if ($filtered !== []) {
        $candidates = $filtered;
    }
}

if (count($queryYears) > 1) {
    // Perbandingan beberapa tahun: ambil dokumen terbaik untuk SETIAP tahun
    $maxDocuments = max($maxDocuments, min(8, count($queryYears) * 2));
    $selected = [];
    $usedIds = [];
    foreach ($queryYears as $year) {
        $perYear = 0;
        foreach ($candidates as $entry) {
            $id = (string) ($entry['document']['id'] ?? '');
            $primary = array_map('intval', $entry['document']['primary_years'] ?? []);
            if (in_array($year, $primary, true) && !isset($usedIds[$id])) {
                $selected[] = $entry;
                $usedIds[$id] = true;
                if (++$perYear >= 2) {
                    break;
                }
            }
        }
    }
    foreach ($candidates as $entry) {
        if (count($selected) >= $maxDocuments) {
            break;
        }
        $id = (string) ($entry['document']['id'] ?? '');
        if (!isset($usedIds[$id])) {
            $selected[] = $entry;
            $usedIds[$id] = true;
        }
    }
    $selected = array_slice($selected, 0, $maxDocuments);
} else {
    $selected = array_slice($candidates, 0, $maxDocuments);
}
$contextParts = [];
$sources = [];

foreach ($selected as $entry) {
    $document = $entry['document'];
    $text = (string) ($document['text'] ?? '');
    if (strlen($text) > $maxCharsPerDocument) {
        $text = substr($text, 0, $maxCharsPerDocument) . "\n[Dipotong]";
    }
    $contextParts[] = $text;
    $sources[] = [
        'id' => (string) ($document['id'] ?? ''),
        'title' => (string) ($document['title'] ?? ''),
        'topik' => (string) ($document['topik'] ?? ''),
        'file' => (string) ($document['file'] ?? ''),
        'sheet' => (string) ($document['sheet'] ?? ''),
        'years' => $document['primary_years'] ?? [],
        'months' => $document['months'] ?? [],
        'score' => round((float) $entry['score'], 2),
    ];
}

$context = implode("\n\n---\n\n", $contextParts);
if ($context === '') {
    $context = 'Tidak ada data statistik yang cocok dengan pertanyaan pengguna.';
}
if (!empty($yearsAssumed)) {
    $context = 'CATATAN: Pengguna tidak menyebut tahun, sehingga data yang ditampilkan adalah tahun ' . implode(', ', $queryYears)
        . ' (tahun terakhir yang tersedia untuk topik ini). Sebutkan tahun tersebut dalam jawaban.' . "\n\n" . $context;
}
if ($missingYears !== []) {
    $context = 'PERINGATAN DATA: Tahun ' . implode(', ', $missingYears) . ' tidak tersedia untuk topik ini. '
        . 'Jangan mengarang angka untuk tahun tersebut. Tahun yang tersedia: '
        . (($availableYears !== []) ? implode(', ', $availableYears) : 'tidak ada')
        . ".\n\n" . $context;
}

echo json_encode([
    'query' => $query,
    'normalized_query' => $normalizedQuery,
    'topics' => $queryTopics,
    'years' => $queryYears,
    'months' => $queryMonths,
    'available_years' => $availableYears,
    'missing_years' => $missingYears,
    'matched' => count($selected),
    'context' => $context,
    'sources' => $sources,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
