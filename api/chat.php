<?php

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

const N8N_WEBHOOK_URL = 'http://127.0.0.1:5678/webhook/sapa-bps-rag';
const MAX_BODY_BYTES = 4096;
const MAX_MESSAGE_CHARS = 500;
const CONNECT_TIMEOUT = 5;
const TOTAL_TIMEOUT = 60;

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

$fallback = [
    'reply' => 'Maaf, layanan sedang sibuk. Silakan coba lagi beberapa saat lagi.',
    'sources' => [],
];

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
    CURLOPT_POSTFIELDS => $rawBody,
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

echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);