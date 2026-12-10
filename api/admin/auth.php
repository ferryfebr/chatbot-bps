<?php

declare(strict_types=1);

require __DIR__ . DIRECTORY_SEPARATOR . '_bootstrap.php';

admin_method('POST');

$body = admin_body();
$action = admin_str($body['action'] ?? '', 40);
$ip = admin_client_ip();
$hasAccount = is_file(ADMIN_AUTH_FILE);

if ($action === 'status') {
    admin_respond(200, [
        'ok' => true,
        'authenticated' => admin_is_authed(),
        'username' => admin_is_authed() ? (string) $_SESSION['admin_user'] : null,
        'csrf' => admin_is_authed() ? admin_csrf_token() : null,
    ]);
}

if ($action === 'login') {
    if (!$hasAccount) {
        admin_fail(409, 'Akun admin belum dibuat. Jalankan seeder admin terlebih dahulu.');
    }
    if (admin_login_limited($ip)) {
        admin_fail(429, 'Terlalu banyak percobaan login. Coba lagi beberapa menit.');
    }
    $username = admin_str($body['username'] ?? '', 60);
    $password = is_string($body['password'] ?? null) ? (string) $body['password'] : '';
    $data = admin_read_json(ADMIN_AUTH_FILE, []);
    $storedUser = is_array($data) ? (string) ($data['username'] ?? '') : '';
    $storedHash = is_array($data) ? (string) ($data['password_hash'] ?? '') : '';
    if ($storedHash === '' || !hash_equals($storedUser, $username) || !password_verify($password, $storedHash)) {
        admin_login_record_fail($ip);
        admin_audit('login_gagal', 'username=' . $username);
        admin_fail(401, 'Username atau password salah.');
    }
    session_regenerate_id(true);
    $_SESSION['admin_user'] = $storedUser;
    unset($_SESSION['csrf']);
    admin_login_clear($ip);
    admin_audit('login', 'berhasil');
    admin_respond(200, [
        'ok' => true,
        'authenticated' => true,
        'username' => $storedUser,
        'csrf' => admin_csrf_token(),
    ]);
}

if ($action === 'logout') {
    admin_audit('logout');
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'] ?? '', (bool) ($params['secure'] ?? false), (bool) ($params['httponly'] ?? true));
    }
    session_destroy();
    admin_respond(200, ['ok' => true, 'authenticated' => false]);
}

admin_fail(400, 'Aksi tidak dikenal.');
