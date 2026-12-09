<?php

declare(strict_types=1);

if (!defined('SISTA_ADMIN_BOOTSTRAP')) {
    define('SISTA_ADMIN_BOOTSTRAP', true);
}

define('ADMIN_ROOT', dirname(__DIR__, 2));
define('ADMIN_DATA_DIR', ADMIN_ROOT . DIRECTORY_SEPARATOR . 'data');
define('ADMIN_STORAGE_DIR', ADMIN_ROOT . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'admin');
define('ADMIN_BACKUP_DIR', ADMIN_STORAGE_DIR . DIRECTORY_SEPARATOR . 'backups');
define('ADMIN_AUTH_FILE', ADMIN_STORAGE_DIR . DIRECTORY_SEPARATOR . 'auth.json');
define('ADMIN_AUDIT_FILE', ADMIN_STORAGE_DIR . DIRECTORY_SEPARATOR . 'audit.log');
define('ADMIN_ATTEMPTS_FILE', ADMIN_STORAGE_DIR . DIRECTORY_SEPARATOR . 'login_attempts.json');
define('ADMIN_SETUP_TOKEN_FILE', ADMIN_STORAGE_DIR . DIRECTORY_SEPARATOR . 'setup-token.txt');
define('ADMIN_LOGIN_MAX', 5);
define('ADMIN_LOGIN_WINDOW', 300);

function admin_bootstrap(): void
{
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;

    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');

    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }

    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    session_name('SISTA_ADMIN');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Lax',
        'secure' => $secure,
    ]);
    if (session_status() !== PHP_SESSION_ACTIVE) {
        session_start();
    }

    if (!is_dir(ADMIN_STORAGE_DIR)) {
        @mkdir(ADMIN_STORAGE_DIR, 0775, true);
    }
    if (!is_dir(ADMIN_BACKUP_DIR)) {
        @mkdir(ADMIN_BACKUP_DIR, 0775, true);
    }
}

function admin_respond(int $status, array $payload): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function admin_fail(int $status, string $message): void
{
    admin_respond($status, ['ok' => false, 'error' => $message]);
}

function admin_method(string $expected): void
{
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== $expected) {
        admin_fail(405, 'Metode tidak diizinkan.');
    }
}

function admin_read_json(string $path, $default = null)
{
    if (!is_file($path)) {
        return $default;
    }
    $raw = @file_get_contents($path);
    if ($raw === false) {
        return $default;
    }
    $raw = preg_replace('/^\xEF\xBB\xBF/', '', $raw) ?? $raw;
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : $default;
}

function admin_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function admin_backup(string $path): void
{
    if (!is_file($path)) {
        return;
    }
    $name = basename($path) . '.' . gmdate('Ymd-His') . '.' . bin2hex(random_bytes(3)) . '.bak';
    @copy($path, ADMIN_BACKUP_DIR . DIRECTORY_SEPARATOR . $name);
}

function admin_write_json(string $path, array $data): void
{
    $dir = dirname($path);
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        throw new RuntimeException('Gagal mengubah data ke JSON.');
    }
    admin_backup($path);
    $tmp = $path . '.tmp.' . getmypid();
    if (file_put_contents($tmp, $json, LOCK_EX) === false) {
        throw new RuntimeException('Gagal menulis file data.');
    }
    if (!@rename($tmp, $path)) {
        @unlink($tmp);
        throw new RuntimeException('Gagal menyimpan file data.');
    }
}

function admin_update_json(string $path, array $default, callable $mutator): array
{
    $lockFile = $path . '.lock';
    $lock = @fopen($lockFile, 'c');
    if ($lock === false) {
        throw new RuntimeException('Gagal membuat lock file.');
    }
    try {
        if (!flock($lock, LOCK_EX)) {
            throw new RuntimeException('Gagal mengunci file data.');
        }
        $data = admin_read_json($path, $default);
        if (!is_array($data)) {
            $data = $default;
        }
        $result = $mutator($data);
        if (!is_array($result)) {
            throw new RuntimeException('Data hasil perubahan tidak valid.');
        }
        admin_write_json($path, $result);
        return $result;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function admin_audit(string $action, string $detail = ''): void
{
    $user = isset($_SESSION['admin_user']) ? (string) $_SESSION['admin_user'] : '-';
    $line = '[' . gmdate('Y-m-d H:i:s') . ' UTC] ' . $user . ' | ' . $action
        . ($detail !== '' ? ' | ' . $detail : '') . PHP_EOL;
    @file_put_contents(ADMIN_AUDIT_FILE, $line, FILE_APPEND | LOCK_EX);
}

function admin_setup_token(): string
{
    if (is_file(ADMIN_SETUP_TOKEN_FILE)) {
        $token = trim((string) @file_get_contents(ADMIN_SETUP_TOKEN_FILE));
        if ($token !== '') {
            return $token;
        }
    }
    $token = bin2hex(random_bytes(16));
    if (is_dir(ADMIN_STORAGE_DIR)) {
        @file_put_contents(ADMIN_SETUP_TOKEN_FILE, $token . PHP_EOL, LOCK_EX);
    }
    return $token;
}

function admin_client_ip(): string
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    return is_string($ip) && $ip !== '' ? $ip : 'unknown';
}

function admin_login_limited(string $ip): bool
{
    $data = admin_read_json(ADMIN_ATTEMPTS_FILE, []);
    if (!is_array($data)) {
        $data = [];
    }
    $now = time();
    $stamps = isset($data[$ip]) && is_array($data[$ip]) ? $data[$ip] : [];
    $stamps = array_values(array_filter($stamps, static function ($t) use ($now): bool {
        return is_int($t) && $t > ($now - ADMIN_LOGIN_WINDOW);
    }));
    $data[$ip] = $stamps;
    @file_put_contents(ADMIN_ATTEMPTS_FILE, json_encode($data), LOCK_EX);
    return count($stamps) >= ADMIN_LOGIN_MAX;
}

function admin_login_record_fail(string $ip): void
{
    $data = admin_read_json(ADMIN_ATTEMPTS_FILE, []);
    if (!is_array($data)) {
        $data = [];
    }
    $stamps = isset($data[$ip]) && is_array($data[$ip]) ? $data[$ip] : [];
    $stamps[] = time();
    $data[$ip] = $stamps;
    @file_put_contents(ADMIN_ATTEMPTS_FILE, json_encode($data), LOCK_EX);
}

function admin_login_clear(string $ip): void
{
    $data = admin_read_json(ADMIN_ATTEMPTS_FILE, []);
    if (!is_array($data)) {
        $data = [];
    }
    unset($data[$ip]);
    @file_put_contents(ADMIN_ATTEMPTS_FILE, json_encode($data), LOCK_EX);
}

function admin_is_authed(): bool
{
    return isset($_SESSION['admin_user']) && is_string($_SESSION['admin_user']) && $_SESSION['admin_user'] !== '';
}

function admin_csrf_token(): string
{
    if (!isset($_SESSION['csrf']) || !is_string($_SESSION['csrf']) || strlen($_SESSION['csrf']) < 32) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf'];
}

function admin_require_auth(): void
{
    if (!admin_is_authed()) {
        admin_fail(401, 'Sesi admin berakhir. Silakan login kembali.');
    }
}

function admin_request_csrf(): string
{
    $header = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (is_string($header) && $header !== '') {
        return $header;
    }
    if (isset($_POST['csrf']) && is_string($_POST['csrf'])) {
        return $_POST['csrf'];
    }
    $body = admin_body();
    return isset($body['csrf']) && is_string($body['csrf']) ? $body['csrf'] : '';
}

function admin_require_csrf(): void
{
    $expected = isset($_SESSION['csrf']) && is_string($_SESSION['csrf']) ? $_SESSION['csrf'] : '';
    $given = admin_request_csrf();
    if ($expected === '' || $given === '' || !hash_equals($expected, $given)) {
        admin_fail(403, 'Token keamanan tidak valid. Muat ulang halaman.');
    }
}

function admin_str($value, int $max = 5000): string
{
    if (!is_string($value)) {
        return '';
    }
    $value = trim($value);
    if (function_exists('mb_substr')) {
        return mb_substr($value, 0, $max, 'UTF-8');
    }
    return substr($value, 0, $max);
}

function admin_slug(string $text): string
{
    $text = function_exists('mb_strtolower') ? mb_strtolower($text, 'UTF-8') : strtolower($text);
    $text = preg_replace('/[^a-z0-9]+/u', '-', $text) ?? '';
    $text = trim($text, '-');
    return $text !== '' ? substr($text, 0, 80) : 'item';
}

function admin_unique_id(string $base, array $used): string
{
    $id = admin_slug($base);
    $candidate = $id;
    $i = 2;
    while (in_array($candidate, $used, true)) {
        $candidate = $id . '-' . $i;
        $i++;
    }
    return $candidate;
}

function admin_bool($value): bool
{
    return $value === true || $value === 1 || $value === '1' || $value === 'true' || $value === 'on';
}

function admin_int_or_null($value): ?int
{
    if ($value === null || $value === '') {
        return null;
    }
    if (is_int($value)) {
        return $value;
    }
    if (is_string($value) && preg_match('/^\d+$/', trim($value)) === 1) {
        return (int) trim($value);
    }
    return null;
}

function admin_list(string $value): array
{
    $value = admin_str($value, 2000);
    if ($value === '') {
        return [];
    }
    $parts = preg_split('/[,;\n]+/u', $value) ?: [];
    $out = [];
    foreach ($parts as $part) {
        $part = trim($part);
        if ($part !== '') {
            $out[] = $part;
        }
    }
    return array_values(array_unique($out));
}

admin_bootstrap();
