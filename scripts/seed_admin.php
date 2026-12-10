<?php

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Seeder hanya bisa dijalankan dari command line.');
}

$root = dirname(__DIR__);
$storageDir = $root . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'admin';
$authFile = $storageDir . DIRECTORY_SEPARATOR . 'auth.json';

$username = 'admin';
$password = 'admin123';

if (!is_dir($storageDir) && !mkdir($storageDir, 0775, true) && !is_dir($storageDir)) {
    fwrite(STDERR, "Gagal membuat folder storage/admin.\n");
    exit(1);
}

$data = [
    'username' => $username,
    'password_hash' => password_hash($password, PASSWORD_DEFAULT),
    'created_at' => gmdate('c'),
];

$json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
if ($json === false || file_put_contents($authFile, $json . PHP_EOL, LOCK_EX) === false) {
    fwrite(STDERR, "Gagal menulis auth.json.\n");
    exit(1);
}

echo "Akun admin dibuat: {$username} / {$password}\n";
