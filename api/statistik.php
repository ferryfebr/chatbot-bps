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

// Indikator penduduk miskin ekstrem tidak ditampilkan di SISTA.
foreach ($documents as &$document) {
    if (is_array($document) && isset($document['text']) && is_string($document['text'])
        && stripos($document['text'], 'miskin ekstrem') !== false) {
        $kept = [];
        foreach (preg_split('/\r\n|\r|\n/', $document['text']) ?: [] as $line) {
            if (stripos($line, 'miskin ekstrem') !== false) {
                continue;
            }
            $kept[] = $line;
        }
        $document['text'] = implode("\n", $kept);
    }
}
unset($document);

function statistik_is_macro_query(string $normalizedQuery): bool
{
    $hay = str_replace('-', ' ', $normalizedQuery);
    if (preg_match('/\b(p1|p2|tpak|uhh|hls|rls|gini|gini ratio|rasio gini|pertumbuhan ekonomi)\b/u', $hay)) {
        return true;
    }
    foreach ([
        'gini', 'tpak', 'partisipasi angkatan kerja', 'pertumbuhan ekonomi',
        'pdrb perkapita', 'pdrb per kapita', 'umur harapan hidup', 'uhh',
        'harapan lama sekolah', 'hls', 'rata rata lama sekolah', 'rls',
        'pengeluaran perkapita', 'pengeluaran per kapita', 'pertumbuhan penduduk',
        'pengangguran terbuka', 'pengangguran', 'tpt', 'pdrb adhb', 'pdrb adhk',
        'hampir miskin', 'aspiring middle class', 'kelas menengah',
        'kedalaman kemiskinan', 'keparahan kemiskinan', 'garis kemiskinan',
        'jumlah penduduk miskin', 'penduduk miskin', 'kemiskinan', 'jumlah penduduk',
    ] as $needle) {
        if (str_contains($hay, $needle)) {
            return true;
        }
    }
    return false;
}

function statistik_id_num(string $raw): ?float
{
    $s = trim($raw);
    if ($s === '' || $s === '-' || $s === '–') {
        return null;
    }
    $s = str_replace(' ', '', $s);
    if (str_contains($s, ',')) {
        $s = str_replace('.', '', $s);
        $s = str_replace(',', '.', $s);
    } elseif (preg_match('/^\d{1,3}(\.\d{3})+$/', $s)) {
        $s = str_replace('.', '', $s);
    }
    return is_numeric($s) ? (float) $s : null;
}

function statistik_kependudukan_profile_context(array $documents, string $normalizedQuery): string
{
    $q = str_replace('-', ' ', $normalizedQuery);
    $yearData = [];
    foreach ($documents as $document) {
        if (!is_array($document) || (string) ($document['topik'] ?? '') !== 'kependudukan') {
            continue;
        }
        $title = (string) ($document['title'] ?? '');
        if (!preg_match('/^kependudukan_ringkasan\s*-\s*tahun-(\d{4})$/i', $title, $tm)) {
            continue;
        }
        $year = (int) $tm[1];
        $text = (string) ($document['text'] ?? '');
        if (preg_match('/^TAHUN:\s*(\d{4})/m', $text, $ym)) {
            $year = (int) $ym[1];
        }
        $entry = $yearData[$year] ?? ['kab' => [], 'districts' => []];
        foreach (preg_split('/\r\n|\r|\n/', $text) ?: [] as $line) {
            $line = trim($line);
            if (preg_match('/^Kabupaten Banggai:\s*([\d.,]+)\s*jiwa(?:\s*,\s*laju pertumbuhan\s*([\d.,\-]+)%)?/u', $line, $m)) {
                $entry['kab'] = [
                    'total' => statistik_id_num($m[1]),
                    'laju' => isset($m[2]) && $m[2] !== '' ? statistik_id_num($m[2]) : null,
                    'porsi' => 100.0,
                    'rasio' => null,
                ];
                continue;
            }
            if (preg_match('/^-\s*([^:]+):\s*penduduk\s+([\d.,]+)\s*jiwa(?:;\s*laju\s+([\d.,\-]+)%)?(?:;\s*porsi\s+([\d.,\-]+)%)?(?:;\s*kepadatan\s+([\d.,]+)\s*jiwa\/km2)?(?:;\s*rasio\s+JK\s+([\d.,]+))?/u', $line, $m)) {
                $name = trim($m[1]);
                $entry['districts'][strtolower(preg_replace('/[^\p{L}\p{N}]+/u', ' ', $name) ?? $name)] = [
                    'name' => $name,
                    'total' => statistik_id_num($m[2] ?? ''),
                    'laju' => isset($m[3]) && $m[3] !== '' ? statistik_id_num($m[3]) : null,
                    'porsi' => isset($m[4]) && $m[4] !== '' ? statistik_id_num($m[4]) : null,
                    'rasio' => isset($m[6]) && $m[6] !== '' ? statistik_id_num($m[6]) : null,
                ];
            }
        }
        $yearData[$year] = $entry;
    }
    if (!$yearData) {
        return '';
    }
    ksort($yearData);
    $regionKey = 'kabupaten banggai';
    $bestLen = -1;
    foreach ($yearData as $entry) {
        foreach ($entry['districts'] as $key => $district) {
            if (str_contains(' ' . trim($q) . ' ', ' ' . $key . ' ') && strlen($key) > $bestLen) {
                $regionKey = $key;
                $bestLen = strlen($key);
            }
        }
    }
    $lines = [];
    foreach ($yearData as $year => $entry) {
        if ($regionKey === 'kabupaten banggai') {
            $total = $entry['kab']['total'] ?? null;
            $laju = $entry['kab']['laju'] ?? null;
            $porsi = 100.0;
            $aggM = 0.0;
            $aggF = 0.0;
            foreach ($entry['districts'] as $d) {
                if (($d['total'] ?? null) === null || ($d['rasio'] ?? null) === null || $d['rasio'] <= 0) {
                    continue;
                }
                $f = $d['total'] / (1 + $d['rasio'] / 100);
                $aggM += $d['total'] - $f;
                $aggF += $f;
            }
            $ratio = ($aggM > 0 && $aggF > 0) ? ($aggM / $aggF) * 100 : null;
            $name = 'Kabupaten Banggai';
            $male = $ratio !== null && $total !== null ? round($total * ($ratio / 100) / (1 + $ratio / 100)) : null;
            $female = $male !== null && $total !== null ? round($total - $male) : null;
        } else {
            $district = $entry['districts'][$regionKey] ?? null;
            if (!$district) {
                continue;
            }
            $name = $district['name'];
            $total = $district['total'] ?? null;
            $laju = $district['laju'] ?? null;
            $porsi = $district['porsi'] ?? null;
            $ratio = $district['rasio'] ?? null;
            $male = ($ratio !== null && $ratio > 0 && $total !== null) ? round($total * ($ratio / 100) / (1 + $ratio / 100)) : null;
            $female = $male !== null && $total !== null ? round($total - $male) : null;
        }
        if ($total === null) {
            continue;
        }
        $parts = [
            'total ' . number_format($total, 0, ',', '.') . ' jiwa',
        ];
        if ($porsi !== null) {
            $parts[] = 'porsi ' . number_format($porsi, 2, ',', '.') . '%';
        }
        if ($laju !== null) {
            $parts[] = 'laju pertumbuhan ' . number_format($laju, 2, ',', '.') . '%';
        }
        if ($ratio !== null) {
            $parts[] = 'rasio JK ' . number_format($ratio, 2, ',', '.');
        }
        if ($male !== null && $female !== null) {
            $parts[] = 'estimasi laki-laki ' . number_format($male, 0, ',', '.') . ' jiwa';
            $parts[] = 'estimasi perempuan ' . number_format($female, 0, ',', '.') . ' jiwa';
        }
        $lines[] = '- ' . $year . ' | ' . $name . ': ' . implode('; ', $parts);
    }
    if (!$lines) {
        return '';
    }
    return "DATA TURUNAN KEPENDUDUKAN (estimasi laki-laki/perempuan dihitung dari total penduduk dan rasio jenis kelamin; rasio = laki-laki per 100 perempuan):\n" . implode("\n", $lines);
}

function statistik_month_number(string $raw): ?int
{
    $key = strtolower(trim($raw));
    $map = [
        '1' => 1, 'januari' => 1, 'jan' => 1, 'january' => 1,
        '2' => 2, 'februari' => 2, 'feb' => 2, 'february' => 2,
        '3' => 3, 'maret' => 3, 'mar' => 3, 'march' => 3,
        '4' => 4, 'april' => 4, 'apr' => 4,
        '5' => 5, 'mei' => 5, 'may' => 5,
        '6' => 6, 'juni' => 6, 'jun' => 6, 'june' => 6,
        '7' => 7, 'juli' => 7, 'jul' => 7, 'july' => 7,
        '8' => 8, 'agustus' => 8, 'agu' => 8, 'agt' => 8, 'aug' => 8,
        '9' => 9, 'september' => 9, 'sep' => 9,
        '10' => 10, 'oktober' => 10, 'okt' => 10, 'oct' => 10,
        '11' => 11, 'november' => 11, 'nov' => 11,
        '12' => 12, 'desember' => 12, 'des' => 12, 'dec' => 12,
    ];
    return $map[$key] ?? null;
}

function statistik_table_float($raw): ?float
{
    $s = trim((string) $raw);
    if ($s === '' || $s === '-' || $s === '–') {
        return null;
    }
    $s = str_replace(['%', ' ', "\xC2\xA0"], '', $s);
    if (is_numeric($s)) {
        return (float) $s;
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
    }
    return is_numeric($s) ? (float) $s : null;
}

function statistik_format_float_value(float $value): string
{
    $text = number_format($value, 4, ',', '.');
    $text = rtrim(rtrim($text, '0'), ',');
    return ($text === '' || $text === '-0') ? '0' : $text;
}

function statistik_inflasi_komoditas_context(array $documents, string $normalizedQuery, array $explicitYears = [], array $queryMonths = []): string
{
    $candidates = [];
    foreach ($documents as $document) {
        if (!is_array($document) || (string) ($document['topik'] ?? '') !== 'inflasi') {
            continue;
        }
        $text = (string) ($document['text'] ?? '');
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
            $value = static function (string $name) use ($cells, $index): string {
                return isset($index[$name]) ? trim((string) ($cells[$index[$name]] ?? '')) : '';
            };
            $tahun = (int) preg_replace('/\D+/', '', $value('tahun'));
            if ($tahun < 2000 || $tahun > 2100) {
                continue;
            }
            $bulan = statistik_month_number($value('bulan'));
            if ($bulan === null) {
                continue;
            }
            $name = $value('nama komoditas');
            if ($name === '') {
                continue;
            }
            $rows[] = [
                'tahun' => $tahun,
                'bulan' => $bulan,
                'nama' => $name,
                'flag' => (int) $value('flag'),
                'mtm' => statistik_table_float($value('andil mtm')),
                'ytd' => statistik_table_float($value('andil ytd')),
                'yoy' => statistik_table_float($value('andil yoy')),
            ];
        }
        if ($rows !== []) {
            $candidates[] = ['document' => $document, 'rows' => $rows];
        }
    }
    if ($candidates === []) {
        return '';
    }

    $q = strtolower($normalizedQuery);
    $metric = 'mtm';
    $metricLabel = 'Andil MtM (month-to-month)';
    if (str_contains($q, 'y on y') || str_contains($q, 'yoy') || str_contains($q, 'year on year') || str_contains($q, 'tahunan')) {
        $metric = 'yoy';
        $metricLabel = 'Andil YoY (year-on-year)';
    } elseif (str_contains($q, 'y to d') || str_contains($q, 'ytd') || str_contains($q, 'year to date') || str_contains($q, 'tahun kalender')) {
        $metric = 'ytd';
        $metricLabel = 'Andil YtD (year-to-date)';
    }

    $wantedMonths = [];
    foreach ($queryMonths as $monthName) {
        $num = statistik_month_number((string) $monthName);
        if ($num !== null) {
            $wantedMonths[] = $num;
        }
    }
    $yearFilter = array_values(array_map('intval', $explicitYears));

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
                'document' => $candidate['document'],
                'rows' => $candidate['rows'],
                'text' => $docText,
            ];
        }
    }
    if ($best === null) {
        return '';
    }

    $periodRows = array_values(array_filter($best['rows'], static function (array $row) use ($best): bool {
        return $row['tahun'] === $best['tahun'] && $row['bulan'] === $best['bulan'];
    }));
    $commodities = array_values(array_filter($periodRows, static function (array $row) use ($metric): bool {
        return $row['flag'] >= 3 && $row[$metric] !== null && $row['nama'] !== '';
    }));
    $groups = array_values(array_filter($periodRows, static function (array $row) use ($metric): bool {
        return $row['flag'] === 1 && $row[$metric] !== null;
    }));
    if ($commodities === []) {
        return '';
    }
    usort($commodities, static fn(array $a, array $b): int => $b[$metric] <=> $a[$metric]);
    usort($groups, static fn(array $a, array $b): int => $b[$metric] <=> $a[$metric]);

    $monthLabels = [1 => 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    $periodLabel = ($monthLabels[$best['bulan']] ?? (string) $best['bulan']) . ' ' . $best['tahun'];
    $title = (string) ($best['document']['title'] ?? 'Data Inflasi');

    $lines = [];
    $lines[] = 'RINGKASAN KOMODITAS PENYUMBANG INFLASI (PENTING: pertanyaan pengguna tentang komoditas/andil inflasi, BUKAN peringkat kecamatan/penduduk; abaikan aturan peringkat kecamatan pada instruksi sistem untuk pertanyaan ini):';
    $lines[] = 'Sumber: ' . $title . ' | Periode: ' . $periodLabel . ' | Wilayah: Kota Luwuk (Kabupaten Banggai) | Metrik: ' . $metricLabel . ' (persen poin)';
    if ($groups !== []) {
        $parts = [];
        foreach (array_slice($groups, 0, 5) as $i => $row) {
            $parts[] = ($i + 1) . '. ' . $row['nama'] . ' (' . statistik_format_float_value((float) $row[$metric]) . ')';
        }
        $lines[] = 'Kelompok pengeluaran (Flag 1) terbesar: ' . implode('; ', $parts);
    }
    $topParts = [];
    foreach (array_slice($commodities, 0, 12) as $i => $row) {
        $topParts[] = ($i + 1) . '. ' . $row['nama'] . ' (' . statistik_format_float_value((float) $row[$metric]) . ')';
    }
    $lines[] = 'Komoditas (Flag 3) penyumbang terbesar/tertinggi: ' . implode('; ', $topParts);
    $bottomParts = [];
    foreach (array_slice(array_reverse($commodities), 0, 5) as $i => $row) {
        $bottomParts[] = ($i + 1) . '. ' . $row['nama'] . ' (' . statistik_format_float_value((float) $row[$metric]) . ')';
    }
    $lines[] = 'Komoditas (Flag 3) penyumbang terkecil/terendah: ' . implode('; ', $bottomParts);
    $lines[] = 'Total komoditas: ' . count($commodities) . '. Instruksi: gunakan daftar di atas untuk pertanyaan terbesar/tertinggi (urut dari nomor 1 ke bawah) atau terkecil/terendah; JANGAN menjawab "Data tersebut belum tersedia" karena data tersedia pada ringkasan ini. Sebutkan periode bulan dan tahun.';
    return implode("\n", $lines);
}

$comparisonFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'lib' . DIRECTORY_SEPARATOR . 'comparison.php';
if (is_file($comparisonFile)) {
    require_once $comparisonFile;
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

// Ekspansi sinonim agar pertanyaan berbeda kata tetap menemukan data yang sama.
$querySynonymMap = [
    'komoditi' => 'komoditas',
    'barang' => 'komoditas',
    'bahan' => 'komoditas',
    'produk' => 'komoditas',
    'penyebab' => 'penyumbang',
    'pemicu' => 'penyumbang',
    'mempengaruhi' => 'penyumbang',
    'memengaruhi' => 'penyumbang',
    'pengaruh' => 'penyumbang',
    'kontribusi' => 'penyumbang',
    'sumbangan' => 'penyumbang',
    'terbesar' => 'tertinggi',
    'teratas' => 'tertinggi',
    'paling besar' => 'tertinggi',
    'paling tinggi' => 'tertinggi',
    'terbanyak' => 'tertinggi',
    'paling banyak' => 'tertinggi',
    'terkecil' => 'terendah',
    'paling kecil' => 'terendah',
    'paling rendah' => 'terendah',
    'paling sedikit' => 'terendah',
    'terakhir' => 'terbaru',
    'terkini' => 'terbaru',
    'sekarang' => 'terbaru',
];
$expandedQuery = $normalizedQuery;
foreach ($querySynonymMap as $from => $to) {
    if (str_contains(' ' . $normalizedQuery . ' ', ' ' . $from . ' ')) {
        $expandedQuery .= ' ' . $to;
    }
}
$expandedQuery = trim(preg_replace('/\s+/u', ' ', $expandedQuery) ?? $expandedQuery);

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
$explicitQueryYears = $queryYears;

$queryMonths = [];
foreach ($monthNames as $month) {
    if (str_contains($normalizedQuery, $month)) {
        $queryMonths[] = ucfirst($month);
    }
}

$queryTopics = [];
foreach ($topicAliases as $topic => $aliases) {
    foreach ($aliases as $alias) {
        if (str_contains($expandedQuery, $alias)) {
            $queryTopics[] = $topic;
            break;
        }
    }
}
$queryTopics = array_values(array_unique($queryTopics));

$wantsAndil = str_contains($normalizedQuery, 'andil')
    || str_contains($normalizedQuery, 'komoditas')
    || str_contains($normalizedQuery, 'penyumbang')
    || str_contains($expandedQuery, 'andil')
    || str_contains($expandedQuery, 'komoditas')
    || str_contains($expandedQuery, 'penyumbang');
$isInflasiKomoditas = $wantsAndil && (
    in_array('inflasi', $queryTopics, true)
    || str_contains($expandedQuery, 'inflasi')
    || str_contains($expandedQuery, 'ihk')
);

$tokens = preg_split('/\s+/u', $expandedQuery) ?: [];
$tokens = array_values(array_unique(array_filter($tokens, static function (string $token) use ($stopwords): bool {
    return strlen($token) >= 3 && !in_array($token, $stopwords, true);
})));
$tokens = array_slice($tokens, 0, 24);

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

$isMacroQuery = statistik_is_macro_query($normalizedQuery);
$availableYears = [];
foreach ($documents as $document) {
    if (!is_array($document)) {
        continue;
    }
    $isMacroDoc = str_contains((string) ($document['id'] ?? ''), 'indikator-makro')
        || str_contains(strtolower((string) ($document['title'] ?? '')), 'indikator makro');
    if ($isMacroDoc) {
        if (!$isMacroQuery) {
            continue;
        }
    } elseif ($queryTopics !== [] && !in_array((string) ($document['topik'] ?? ''), $queryTopics, true)) {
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
$scoreYears = $queryYears;
if ($missingYears !== [] && $availableYears !== []) {
    $latestAvailable = max($availableYears);
    if (!in_array($latestAvailable, $scoreYears, true)) {
        $scoreYears[] = $latestAvailable;
    }
}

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

    $isMacroDoc = str_contains((string) ($document['id'] ?? ''), 'indikator-makro')
        || str_contains(strtolower($title), 'indikator makro');
    if ($isMacroDoc) {
        if (!$isMacroQuery) {
            continue;
        }
        $score += 45;
    }

    if (in_array($topic, $queryTopics, true)) {
        $score += 12;
    }

    // Dokumen yang di-approve lewat panel admin diberi prioritas.
    if (($document['status'] ?? '') === 'approved') {
        $score += 4;
    }

    foreach ($scoreYears as $year) {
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

    // Dokumen khusus satu bulan (mis. "November 2023") hanya diutamakan jika pengguna menyebut bulan,
    // kecuali dokumen tahun terbaru atau dokumen andil/komoditas yang memang dicari.
    if ($queryMonths === [] && $months !== []) {
        $latestAvailableYear = $availableYears !== [] ? max($availableYears) : null;
        $isLatestPrimary = $latestAvailableYear !== null && in_array($latestAvailableYear, $primaryYears, true);
        $fileLower = function_exists('mb_strtolower') ? mb_strtolower($file, 'UTF-8') : strtolower($file);
        $isAndilDoc = $wantsAndil && str_contains($fileLower, 'andil');
        if (!$isLatestPrimary && !$isAndilDoc) {
            $score -= 5;
        }
    }

    // Dokumen "Andil ... komoditas" hanya relevan jika pengguna menanyakan andil/komoditas
    $fileLowerForAndil = function_exists('mb_strtolower') ? mb_strtolower($file, 'UTF-8') : strtolower($file);
    if (!$wantsAndil && str_contains($fileLowerForAndil, 'andil')) {
        $score -= 6;
    }
    if ($wantsAndil) {
        $titleLowerForBoost = function_exists('mb_strtolower') ? mb_strtolower($title, 'UTF-8') : strtolower($title);
        if (str_contains($fileLowerForAndil, 'andil') || str_contains($titleLowerForBoost, 'andil')) {
            $score += 5;
        }
        if (str_contains($titleLowerForBoost, 'bahan rilis') || str_contains($titleLowerForBoost, 'komoditas')) {
            $score += 4;
        }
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
    $filtered = array_values(array_filter($scored, static function (array $entry) use ($queryTopics, $isMacroQuery): bool {
        $document = $entry['document'] ?? [];
        $isMacroDoc = str_contains((string) ($document['id'] ?? ''), 'indikator-makro')
            || str_contains(strtolower((string) ($document['title'] ?? '')), 'indikator makro');
        if ($isMacroDoc) {
            return $isMacroQuery;
        }
        return in_array((string) ($document['topik'] ?? ''), $queryTopics, true);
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
        . ($availableYears !== [] ? '. Tahun terbaru yang tersedia: ' . max($availableYears) : '')
        . '. Jika tahun yang ditanyakan belum tersedia, sampaikan dengan jelas dan sebutkan data tahun terbaru yang tersedia.'
        . "\n\n" . $context;
}

$prefixContext = '';
if (in_array('kependudukan', $queryTopics, true)) {
    $profileContext = statistik_kependudukan_profile_context($documents, $normalizedQuery);
    if ($profileContext !== '') {
        $prefixContext .= $profileContext . "\n\n";
    }
}
if (function_exists('comparison_build_context')) {
    $comparisonContext = comparison_build_context($normalizedQuery, $queryTopics, $queryYears);
    if ($comparisonContext !== '') {
        $prefixContext = $comparisonContext . "\n\n" . $prefixContext;
    }
}
if ($isInflasiKomoditas) {
    $ringkasanKomoditas = statistik_inflasi_komoditas_context($documents, $expandedQuery, $explicitQueryYears, $queryMonths);
    if ($ringkasanKomoditas !== '') {
        $prefixContext = $ringkasanKomoditas . "\n\n" . $prefixContext;
    }
}
if ($prefixContext !== '') {
    $context = $prefixContext . $context;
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
