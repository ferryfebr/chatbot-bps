<?php

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

const N8N_WEBHOOK_URL = 'http://127.0.0.1:5678/webhook/sapa-bps-rag';
const MAX_BODY_BYTES = 4096;
const MAX_MESSAGE_CHARS = 500;
const CONNECT_TIMEOUT = 5;
const TOTAL_TIMEOUT = 60;
const CHAT_CACHE_TTL = 604800;

if (!defined('PREFILTER_ENABLED')) {
    define('PREFILTER_ENABLED', true);
}

$localConfig = __DIR__ . DIRECTORY_SEPARATOR . 'config.local.php';
if (is_file($localConfig)) {
    $overrides = require $localConfig;
    if (is_array($overrides)) {
        if (isset($overrides['n8n_webhook_url']) && is_string($overrides['n8n_webhook_url']) && $overrides['n8n_webhook_url'] !== '') {
            $webhookUrl = $overrides['n8n_webhook_url'];
        }
        if (isset($overrides['prefilter_enabled']) && is_bool($overrides['prefilter_enabled']) && !defined('PREFILTER_ENABLED_OVERRIDE')) {
            define('PREFILTER_ENABLED_OVERRIDE', $overrides['prefilter_enabled']);
        }
    }
}

if (!isset($webhookUrl)) {
    $webhookUrl = N8N_WEBHOOK_URL;
}

if (defined('PREFILTER_ENABLED_OVERRIDE') && PREFILTER_ENABLED_OVERRIDE === false) {
    $prefilterAktif = false;
} else {
    $prefilterAktif = PREFILTER_ENABLED;
}

function respond(int $status, array $payload): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function storage_dir(): string
{
    $dir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage';
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    return $dir;
}

function log_error(string $message): void
{
    $line = '[' . gmdate('Y-m-d H:i:s') . ' UTC] ' . str_replace(["\r", "\n"], ' ', $message) . PHP_EOL;
    @file_put_contents(storage_dir() . DIRECTORY_SEPARATOR . 'chat-error.log', $line, FILE_APPEND | LOCK_EX);
}

function chat_reply_is_transient_error(string $reply): bool
{
    return preg_match('/\bmaaf,\s*(?:layanan\s+sedang\s+sibuk|saya\s+belum\s+bisa\s+memproses)\b/iu', $reply) === 1;
}

function chat_reply_is_unavailable(string $reply): bool
{
    $text = trim($reply);
    if ($text === '') {
        return false;
    }
    $head = function_exists('mb_substr') ? mb_substr($text, 0, 320, 'UTF-8') : substr($text, 0, 320);
    $patterns = [
        '/\bdata(?:\s+(?:tersebut|yang\s+(?:anda\s+)?(?:tanyakan|diminta|cari|dicari)|yang\s+dimaksud))?\s+(?:masih\s+)?(?:belum|tidak)\s+(?:tersedia|ada|ditemukan|tercatat|tersimpan|dipublikasikan)\b/iu',
        '/\b(?:belum|tidak)\s+(?:ada\s+)?data\b/iu',
        '/\b(?:belum|tidak)\s+tersedia\b/iu',
        '/\binformasi(?:\s+tersebut)?\s+(?:belum|tidak)\s+(?:tersedia|ada|ditemukan)\b/iu',
        '/\b(?:belum|tidak)\s+(?:memiliki|punya|menyediakan)\s+data\b/iu',
        '/\b(?:not|no)\s+(?:data\s+)?available\b/iu',
        '/\bdata\s+(?:not|isn\'t|is\s+not)\s+available\b/iu',
    ];
    foreach ($patterns as $pattern) {
        if (preg_match($pattern, $head)) {
            return true;
        }
    }
    return false;
}

function chat_trim_unavailable_reply(string $reply): string
{
    $text = trim($reply);
    if ($text === '' || !chat_reply_is_unavailable($text)) {
        return $text;
    }
    $paragraphs = preg_split('/\n\s*\n/', $text) ?: [$text];
    $focus = '';
    foreach ($paragraphs as $paragraph) {
        $candidate = trim($paragraph);
        if ($candidate !== '' && chat_reply_is_unavailable($candidate)) {
            $focus = $candidate;
            break;
        }
    }
    if ($focus === '') {
        $focus = trim($paragraphs[0] ?? $text);
    }
    $normalized = preg_replace('/([.!?])\s+/u', "$1\n", $focus) ?? $focus;
    $sentences = array_values(array_filter(array_map('trim', explode("\n", $normalized)), static function ($sentence): bool {
        return $sentence !== '';
    }));
    if ($sentences === []) {
        return $focus;
    }
    $unavailableIndex = 0;
    foreach ($sentences as $index => $sentence) {
        if (chat_reply_is_unavailable($sentence)) {
            $unavailableIndex = $index;
            break;
        }
    }
    $polite = '/^(?:Silakan|Silahkan|Anda\s+(?:bisa|dapat|boleh)|Mohon|Kunjungi|Cek|Hubungi|Terima\s+kasih|Semoga)\b/iu';
    $kept = [];
    foreach ($sentences as $index => $sentence) {
        if ($index <= $unavailableIndex) {
            $parts = preg_split('/,\s*(?:namun|tetapi|akan\s+tetapi|sedangkan)\b/iu', $sentence, 2) ?: [$sentence];
            if (count($parts) > 1) {
                $sentence = rtrim($parts[0], " \t,;");
                if (preg_match('/[.!?]$/u', $sentence) !== 1) {
                    $sentence .= '.';
                }
            }
            $kept[] = $sentence;
            continue;
        }
        $isPolite = preg_match($polite, $sentence) === 1
            || stripos($sentence, 'bps.go.id') !== false;
        if (chat_reply_is_unavailable($sentence) || $isPolite) {
            $kept[] = $sentence;
            continue;
        }
        break;
    }
    return trim(implode(' ', $kept));
}

function chat_cache_normalize_message(string $message): string
{
    $text = function_exists('mb_strtolower') ? mb_strtolower($message, 'UTF-8') : strtolower($message);
    $text = preg_replace('/[^\p{L}\p{N}\s]+/u', ' ', $text) ?? $text;
    $replacements = [
        '/\b(?:paling\s+(?:besar|tinggi|banyak))\b/u' => 'tertinggi',
        '/\b(?:paling\s+(?:kecil|rendah|sedikit))\b/u' => 'terendah',
        '/\b(?:komoditi|barang|bahan|produk)\b/u' => 'komoditas',
        '/\b(?:penyebab|pemicu|mempengaruhi|memengaruhi|pengaruh|kontribusi|sumbangan)\b/u' => 'penyumbang',
        '/\b(?:terbesar|teratas|terbanyak)\b/u' => 'tertinggi',
        '/\bterkecil\b/u' => 'terendah',
        '/\b(?:perbandingan|banding|membandingkan|dibandingkan|dibanding)\b/u' => 'bandingkan',
        '/\bsulteng\b/u' => 'sulawesi tengah',
        '/\b(?:terakhir|terkini|sekarang)\b/u' => 'terbaru',
    ];
    foreach ($replacements as $pattern => $replacement) {
        $text = preg_replace($pattern, $replacement, $text) ?? $text;
    }
    $stop = ['apa', 'berapa', 'bagaimana', 'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dalam', 'adalah', 'ini', 'itu', 'tolong', 'bisa', 'mohon', 'saya', 'kamu', 'kita', 'data', 'dong', 'ya', 'sih', 'aja', 'saja', 'paling', 'hingga', 'sampai'];
    $tokens = preg_split('/\s+/u', trim($text)) ?: [];
    $tokens = array_values(array_filter(array_map('trim', $tokens), static function (string $token) use ($stop): bool {
        return $token !== '' && !in_array($token, $stop, true);
    }));
    sort($tokens);
    return implode(' ', $tokens);
}

function chat_data_version(): string
{
    $dataDir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data';
    $files = ['statistik.json', 'statistik_manual.json', 'perbandingan_sulteng.json', 'perbandingan_sulteng.csv', 'glosarium.json', 'template.json'];
    $parts = [];
    foreach ($files as $file) {
        $path = $dataDir . DIRECTORY_SEPARATOR . $file;
        $parts[] = $file . ':' . (is_file($path) ? (@filemtime($path) . ':' . @filesize($path)) : '-');
    }
    return md5(implode('|', $parts));
}

function chat_topic_pattern(): string
{
    return '/(inflasi|ihk|harga|kemiskinan|miskin|gini|ketimpangan|pengangguran|tpt|tpak|tenaga kerja|angkatan kerja|penduduk|kependudukan|populasi|pdrb|ekonomi|ipm|pembangunan manusia|harapan hidup|umur harapan|harapan lama sekolah|lama sekolah|pendidikan|p1|p2|kedalaman|keparahan|garis kemiskinan|uhh|hls|rls|pertumbuhan)/iu';
}

function chat_catalog_pattern(): string
{
    return '/(data\s+apa\s+saja|apa\s+saja\s+data|data\s+(apa\s+)?yang\s+(anda\s+)?miliki|data\s+tersedia|rentang\s+tahun|cakupan\s+data|daftar\s+data|dari\s+tahun\s+berapa|sampai\s+tahun\s+berapa|tahun\s+berapa\s+(saja|ke))/iu';
}

function chat_vocab_tokens(): array
{
    static $tokens = null;
    if ($tokens !== null) {
        return $tokens;
    }
    $tokens = [];
    $stop = ['yang', 'dan', 'untuk', 'dengan', 'dari', 'pada', 'tahun', 'data', 'atau', 'dalam', 'adalah', 'ini', 'itu', 'akan', 'bisa', 'tidak', 'ada', 'juga', 'saja', 'oleh', 'karena', 'tersebut', 'secara', 'lebih', 'dapat', 'harus', 'bagi', 'para', 'setiap', 'semua', 'antara', 'sampai', 'hingga', 'sejak', 'baik', 'serta', 'tentang', 'seperti', 'saat', 'jika', 'maka', 'hanya', 'masih', 'sudah', 'belum', 'bukan', 'kepada', 'bahwa', 'lain', 'lainnya'];
    $add = static function (string $value) use (&$tokens, $stop): void {
        $norm = preg_replace('/[^\p{L}\p{N}]+/u', ' ', strtolower($value)) ?? '';
        foreach (explode(' ', $norm) as $word) {
            $word = trim($word);
            if (strlen($word) >= 4 && !in_array($word, $stop, true)) {
                $tokens[$word] = true;
            }
        }
    };
    $base = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR;
    $glos = is_file($base . 'glosarium.json') ? json_decode((string) file_get_contents($base . 'glosarium.json'), true) : null;
    if (is_array($glos) && isset($glos['istilah']) && is_array($glos['istilah'])) {
        foreach ($glos['istilah'] as $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $add((string) ($entry['istilah'] ?? ''));
            foreach ((array) ($entry['alias'] ?? []) as $item) {
                $add((string) $item);
            }
            foreach ((array) ($entry['kata_kunci'] ?? []) as $item) {
                $add((string) $item);
            }
        }
    }
    $tpl = is_file($base . 'template.json') ? json_decode((string) file_get_contents($base . 'template.json'), true) : null;
    if (is_array($tpl) && isset($tpl['daftar_kata_data']) && is_array($tpl['daftar_kata_data'])) {
        foreach ($tpl['daftar_kata_data'] as $item) {
            $add((string) $item);
        }
    }
    $manual = is_file($base . 'statistik_manual.json') ? json_decode((string) file_get_contents($base . 'statistik_manual.json'), true) : null;
    if (is_array($manual) && isset($manual['documents']) && is_array($manual['documents'])) {
        foreach ($manual['documents'] as $doc) {
            if (!is_array($doc) || ($doc['status'] ?? '') === 'draft') {
                continue;
            }
            if (str_contains((string) ($doc['id'] ?? ''), 'indikator-makro') || str_contains(strtolower((string) ($doc['title'] ?? '')), 'indikator makro')) {
                foreach (explode("\n", (string) ($doc['text'] ?? '')) as $line) {
                    $parts = explode('|', $line, 2);
                    if (count($parts) === 2 && str_contains($parts[1], '=')) {
                        $add($parts[0]);
                    }
                }
            }
        }
    }
    return $tokens;
}

function chat_has_topic(string $text): bool
{
    if (preg_match(chat_topic_pattern(), $text)) {
        return true;
    }
    $norm = preg_replace('/[^\p{L}\p{N}]+/u', ' ', strtolower($text)) ?? '';
    $vocab = chat_vocab_tokens();
    foreach (explode(' ', $norm) as $word) {
        if (isset($vocab[$word])) {
            return true;
        }
    }
    return false;
}

function chat_build_contextual_message(string $message, $history): string
{
    $message = trim($message);
    if ($message === '' || !is_array($history) || $history === []) {
        return $message;
    }
    if (chat_has_topic($message) || preg_match(chat_catalog_pattern(), $message)) {
        return $message;
    }
    $words = preg_split('/\s+/u', $message, -1, PREG_SPLIT_NO_EMPTY) ?: [];
    $isFollowUp = preg_match('/^(kalau|kalo|bagaimana|gimana|berapa|yang|tahun|untuk|dan|itu|nya|terus|lalu|sedangkan|trus|lanjut|lanjutkan|terbaru|terkini|terakhir|sekarang)\b/iu', $message)
        || (preg_match('/\b20\d{2}\b/u', $message) && count($words) <= 6)
        || preg_match('/^(terbaru|terkini|terakhir|sekarang|tahun\s+ini)[?!.\s]*$/iu', $message);
    if (!$isFollowUp) {
        return $message;
    }
    $previous = '';
    for ($i = count($history) - 1; $i >= 0; $i--) {
        $item = $history[$i];
        if (!is_array($item)) {
            continue;
        }
        $role = isset($item['role']) ? (string) $item['role'] : '';
        $content = isset($item['content']) ? trim((string) $item['content']) : '';
        if ($role !== 'user' || $content === '' || $content === $message) {
            continue;
        }
        if (chat_has_topic($content)) {
            $previous = $content;
            break;
        }
    }
    if ($previous === '') {
        return $message;
    }

    $years = [];
    if (preg_match_all('/\b(20\d{2})\b/u', $message, $yearMatch)) {
        foreach ($yearMatch[1] as $yearValue) {
            $years[] = (int) $yearValue;
        }
    }
    $years = array_values(array_unique($years));
    $wantsLatest = (bool) preg_match('/\b(terbaru|terkini|terakhir|sekarang)\b/iu', $message);
    $hasReplacement = $years !== [] || $wantsLatest;
    $residual = preg_replace('/\b(kalau|kalo|bagaimana|gimana|berapa|yang|tahun|untuk|dan|itu|nya|terus|lalu|sedangkan|trus|lanjut|lanjutkan|terbaru|terkini|terakhir|sekarang|di|ke|dari|pada|aja|saja|ya|dong|sih|data)\b/iu', ' ', $message) ?? '';
    $residual = preg_replace('/[0-9\p{P}\p{S}]+/u', ' ', $residual) ?? '';
    $residual = trim(preg_replace('/\s+/u', ' ', $residual) ?? '');

    if ($hasReplacement && $residual === '') {
        $replacement = $years !== [] ? implode(' dan ', $years) : 'terbaru';
        $newMessage = $previous;
        $changed = false;
        $patternTahun = '/\btahun\s+(?:20\d{2}|terbaru|terkini|terakhir|sekarang)(?:\s*(?:dan|-|–|sampai|hingga|s\/d)\s*20\d{2})*/iu';
        $patternAngka = '/\b20\d{2}(?:\s*(?:dan|-|–|sampai|hingga|s\/d)\s*20\d{2})*\b/u';
        if (preg_match($patternTahun, $newMessage)) {
            $newMessage = preg_replace($patternTahun, 'tahun ' . $replacement, $newMessage, 1) ?? $newMessage;
            $changed = true;
        } elseif (preg_match($patternAngka, $newMessage)) {
            $newMessage = preg_replace($patternAngka, $replacement, $newMessage, 1) ?? $newMessage;
            $changed = true;
        }
        if (!$changed) {
            if (preg_match('/\?\s*$/u', $newMessage)) {
                $newMessage = preg_replace('/\?\s*$/u', ' tahun ' . $replacement . '?', $newMessage, 1) ?? ($newMessage . ' tahun ' . $replacement);
            } else {
                $newMessage .= ' tahun ' . $replacement;
            }
        }
        if (function_exists('mb_strlen') && mb_strlen($newMessage, 'UTF-8') <= 480) {
            return $newMessage;
        }
        if (!function_exists('mb_strlen') && strlen($newMessage) <= 480) {
            return $newMessage;
        }
    }

    $messageLen = function_exists('mb_strlen') ? mb_strlen($message, 'UTF-8') : strlen($message);
    $maxPrev = max(60, 460 - $messageLen);
    if ((function_exists('mb_strlen') ? mb_strlen($previous, 'UTF-8') : strlen($previous)) > $maxPrev) {
        $previous = function_exists('mb_substr') ? mb_substr($previous, 0, $maxPrev, 'UTF-8') : substr($previous, 0, $maxPrev);
    }
    return $previous . ' — lanjutan: ' . $message;
}

function chat_n8n_payload_message(string $message): string
{
    $knownN8n = '/(inflasi|ihk|harga|kemiskinan|miskin|gini|ketimpangan|pengangguran|tpt|tenaga kerja|penduduk|kependudukan|populasi|pdrb|ekonomi|ipm|pembangunan manusia|harapan hidup|pendidikan|garis kemiskinan|p1|p2|kepadatan|rasio|laju|komoditas|andil|sekolah|pengeluaran|bekerja|jiwa|jenis kelamin|statistik|indeks|persen|persentase|kecamatan)/iu';
    if (preg_match('/\b20\d{2}\b/u', $message) || preg_match($knownN8n, $message)) {
        return $message;
    }
    if (chat_has_topic($message)) {
        return trim($message) . ' statistik';
    }
    return $message;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    respond(405, ['reply' => 'Metode tidak diizinkan.', 'sources' => []]);
}

$contentLength = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($contentLength > MAX_BODY_BYTES) {
    respond(413, ['reply' => 'Percakapan terlalu panjang. Silakan mulai chat baru.']);
}

$rawBody = file_get_contents('php://input');
if ($rawBody === false) {
    $rawBody = '';
}
if (strlen($rawBody) > MAX_BODY_BYTES) {
    respond(413, ['reply' => 'Percakapan terlalu panjang. Silakan mulai chat baru.']);
}

$decoded = json_decode($rawBody, true);
if (!is_array($decoded)) {
    respond(400, ['reply' => 'Format permintaan tidak valid.', 'sources' => []]);
}

$message = $decoded['message'] ?? '';
if (!is_string($message)) {
    respond(400, ['reply' => 'Format permintaan tidak valid.', 'sources' => []]);
}

$messageLength = function_exists('mb_strlen') ? mb_strlen($message, 'UTF-8') : strlen($message);
if ($messageLength > MAX_MESSAGE_CHARS) {
    respond(413, ['reply' => 'Pesan maksimal 500 karakter. Mohon ringkas pertanyaan Anda.']);
}

if (preg_match('/\b(miskin\s+ekstrem|ekstrim)\b/iu', $message)) {
    respond(200, [
        'reply' => 'Indikator penduduk miskin ekstrem tidak ditampilkan di SISTA. Silakan tanyakan tingkat kemiskinan, kedalaman kemiskinan (P1), atau keparahan kemiskinan (P2).',
        'sources' => [],
    ]);
}

$contextualMessage = chat_build_contextual_message($message, $decoded['history'] ?? []);
$preferredYears = [];
if (preg_match_all('/\b(20\d{2})\b/u', $message, $yearMatches)) {
    foreach ($yearMatches[1] as $yearValue) {
        $preferredYears[] = (int) $yearValue;
    }
    $preferredYears = array_values(array_unique($preferredYears));
}
$outgoingPayload = $decoded;
$outgoingPayload['message'] = chat_n8n_payload_message($contextualMessage);
$outgoingJson = json_encode($outgoingPayload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

if ($prefilterAktif === true) {
    $prefilterFile = __DIR__ . DIRECTORY_SEPARATOR . 'prefilter.php';
    if (is_file($prefilterFile)) {
        require_once $prefilterFile;
        if (function_exists('prefilter_cocok')) {
            $hasilPrefilter = prefilter_cocok($message);
            if (is_array($hasilPrefilter) && isset($hasilPrefilter['reply']) && is_string($hasilPrefilter['reply']) && $hasilPrefilter['reply'] !== '') {
                respond(200, ['reply' => $hasilPrefilter['reply'], 'sources' => []]);
            }
        }
    }
}

$cacheDir = storage_dir() . DIRECTORY_SEPARATOR . 'chat-cache';
$cacheKey = md5(
    chat_cache_normalize_message((string) ($outgoingPayload['message'] ?? ''))
    . '|' . implode(',', $preferredYears)
    . '|' . chat_data_version()
);
$cacheFile = $cacheDir . DIRECTORY_SEPARATOR . $cacheKey . '.json';
$readCacheFile = static function (string $path): ?string {
    if (!is_file($path) || (time() - (int) @filemtime($path)) >= CHAT_CACHE_TTL) {
        return null;
    }
    $cached = @file_get_contents($path);
    if (!is_string($cached) || trim($cached) === '') {
        return null;
    }
    $decoded = json_decode($cached, true);
    return is_array($decoded) ? $cached : null;
};
$cached = $readCacheFile($cacheFile);
if ($cached !== null) {
    echo $cached;
    exit;
}

$cacheLock = null;
$cacheLockHeld = false;
if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0775, true);
}
$lockFile = $cacheFile . '.lock';
$lockHandle = @fopen($lockFile, 'c');
if ($lockHandle !== false) {
    if (@flock($lockHandle, LOCK_EX | LOCK_NB)) {
        $cacheLock = $lockHandle;
        $cacheLockHeld = true;
        $cached = $readCacheFile($cacheFile);
        if ($cached !== null) {
            @flock($lockHandle, LOCK_UN);
            @fclose($lockHandle);
            echo $cached;
            exit;
        }
    } else {
        // Request lain sedang menyiapkan jawaban untuk pertanyaan yang sama; tunggu hasilnya.
        $waited = 0;
        while ($waited < 20000) {
            usleep(150000);
            $waited += 150;
            $cached = $readCacheFile($cacheFile);
            if ($cached !== null) {
                echo $cached;
                exit;
            }
        }
        @fclose($lockHandle);
    }
}

$fastAnswer = null;
$fastAnswerFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'lib' . DIRECTORY_SEPARATOR . 'fast-answer.php';
if (is_file($fastAnswerFile)) {
    require_once $fastAnswerFile;
    if (function_exists('fast_answer_build')) {
        $fastAnswer = fast_answer_build($contextualMessage, $preferredYears);
    }
}

$fallback = [
    'reply' => 'Maaf, layanan sedang sibuk. Silakan coba lagi beberapa saat lagi.',
    'sources' => [],
];

if (is_array($fastAnswer) && isset($fastAnswer['reply']) && is_string($fastAnswer['reply']) && $fastAnswer['reply'] !== '') {
    $data = [
        'reply' => $fastAnswer['reply'],
        'sources' => [],
    ];
} else {

if (!function_exists('curl_init')) {
    log_error('ekstensi cURL PHP tidak tersedia');
    respond(200, $fallback);
}

$handle = curl_init($webhookUrl);
if ($handle === false) {
    log_error('gagal menginisialisasi cURL');
    respond(200, $fallback);
}

curl_setopt_array($handle, [
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => $outgoingJson,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'Accept: application/json',
    ],
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => CONNECT_TIMEOUT,
    CURLOPT_TIMEOUT => TOTAL_TIMEOUT,
    CURLOPT_FOLLOWLOCATION => false,
]);

$responseBody = curl_exec($handle);
$curlError = curl_error($handle);
$httpStatus = (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
$curlErrno = curl_errno($handle);
curl_close($handle);

if ($responseBody === false || $curlErrno !== 0) {
    log_error('cURL gagal errno=' . $curlErrno . ' ' . $curlError);
    respond(200, $fallback);
}

if ($httpStatus < 200 || $httpStatus >= 300) {
    log_error('n8n HTTP status ' . $httpStatus);
    respond(200, $fallback);
}

$data = json_decode((string) $responseBody, true);
if (!is_array($data)) {
    log_error('respons n8n bukan JSON valid');
    respond(200, $fallback);
}

if (!isset($data['reply']) || !is_string($data['reply']) || trim($data['reply']) === '') {
    log_error('respons n8n tanpa field reply');
    respond(200, $fallback);
}

if (!isset($data['sources']) || !is_array($data['sources'])) {
    $data['sources'] = [];
}

}

if (chat_reply_is_unavailable($data['reply'])) {
    $data['reply'] = chat_trim_unavailable_reply($data['reply']);
    $data['sources'] = [];
    unset($data['chart'], $data['grafik'], $data['kondef']);
} else {
    $chartFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'lib' . DIRECTORY_SEPARATOR . 'chart.php';
    if (is_file($chartFile)) {
        require_once $chartFile;
        if (function_exists('chart_build')) {
            $chart = chart_build($contextualMessage, $data['sources'], $preferredYears);
            if (is_array($chart)) {
                $comparisonFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'lib' . DIRECTORY_SEPARATOR . 'comparison.php';
                if (is_file($comparisonFile)) {
                    require_once $comparisonFile;
                    if (function_exists('comparison_attach_chart')) {
                        $chart = comparison_attach_chart($chart);
                    }
                }
                $data['chart'] = $chart;
                $kondef = chart_kondef_build($contextualMessage, $chart);
                if (is_array($kondef)) {
                    $data['kondef'] = $kondef;
                }
            }
        }
    }
}

$outputJson = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
if (is_string($outputJson) && $outputJson !== '') {
    $transient = isset($data['reply']) && is_string($data['reply']) && chat_reply_is_transient_error($data['reply']);
    if (!$transient) {
        if (!is_dir($cacheDir)) {
            @mkdir($cacheDir, 0775, true);
        }
        $tmpFile = $cacheFile . '.' . getmypid() . '.' . mt_rand(1000, 9999) . '.tmp';
        if (@file_put_contents($tmpFile, $outputJson, LOCK_EX) !== false) {
            if (!@rename($tmpFile, $cacheFile)) {
                @file_put_contents($cacheFile, $outputJson, LOCK_EX);
                @unlink($tmpFile);
            }
        }
    }
    echo $outputJson;
} else {
    echo json_encode($fallback, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
if ($cacheLockHeld && is_resource($cacheLock)) {
    @flock($cacheLock, LOCK_UN);
    @fclose($cacheLock);
}