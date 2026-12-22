<?php

declare(strict_types=1);

/**
 * Pemanas cache jawaban chat (untuk demo / traffic tinggi).
 * Jalankan dari terminal setelah data final diunggah:
 *   php scripts/warm_chat_cache.php
 * Bisa juga diarahkan ke URL lain:
 *   php scripts/warm_chat_cache.php http://chatbot-bps.test
 */

$baseUrl = rtrim((string) ($argv[1] ?? 'http://chatbot-bps.test'), '/');
$questions = [
    // Quick prompts di halaman utama
    'Berapa jumlah penduduk Kabupaten Banggai tahun terbaru?',
    'Bagaimana kondisi kemiskinan Kabupaten Banggai terbaru?',
    'Berapa IPM Kabupaten Banggai terbaru?',
    'Berapa inflasi Kabupaten Banggai terbaru?',
    'Berapa inflasi M-to-M Kabupaten Banggai terbaru?',
    'Berapa PDRB Kabupaten Banggai terbaru?',
    'Berapa tingkat pengangguran terbuka (TPT) Kabupaten Banggai terbaru?',
    'Berapa rasio jenis kelamin Kabupaten Banggai tahun 2026?',
    // Perbandingan Sulawesi Tengah
    'Bandingkan inflasi Kabupaten Banggai dengan Sulawesi Tengah',
    'Bandingkan inflasi M-to-M Kabupaten Banggai dengan Sulawesi Tengah tahun 2025',
    'Berapa inflasi M-to-M Kabupaten Banggai November 2026 dibanding Sulawesi Tengah?',
    'Bagaimana perbandingan IPM Kabupaten Banggai dengan Sulawesi Tengah tahun 2025?',
    'Bandingkan PDRB Kabupaten Banggai dengan Sulawesi Tengah tahun 2025',
    'Perbandingan jumlah penduduk Kabupaten Banggai dan Sulawesi Tengah tahun 2025',
    'Perbandingan TPT Kabupaten Banggai dengan Sulawesi Tengah tahun 2025',
    'Bandingkan persentase penduduk miskin Kabupaten Banggai dengan Sulawesi Tengah tahun 2025',
    // Komoditas / andil inflasi
    'Komoditas penyumbang inflasi terbesar di Kabupaten Banggai?',
    'Komoditas apa yang paling berkontribusi terhadap inflasi Kabupaten Banggai terbaru?',
    'Komoditas penyumbang inflasi terkecil di Kabupaten Banggai?',
    'Berapa andil inflasi Cabai Rawit?',
    'Kelompok pengeluaran penyumbang inflasi terbesar di Kabupaten Banggai?',
    'Komoditas penyumbang inflasi YoY terbesar?',
    // Peringkat kecamatan
    'Kecamatan dengan penduduk terbanyak di Kabupaten Banggai tahun 2025?',
    'Kecamatan dengan penduduk paling sedikit di Kabupaten Banggai tahun 2025?',
    'Kecamatan dengan kepadatan penduduk tertinggi di Kabupaten Banggai?',
    'Kecamatan dengan laju pertumbuhan penduduk tertinggi tahun 2025?',
    // Pertanyaan analitis / kompleks (tetap lewat n8n-Gemini, disimpan di cache)
    'Bagaimana struktur PDRB Kabupaten Banggai tahun 2025?',
    'Apa penyebab inflasi Kabupaten Banggai terbaru?',
    'Jelaskan kondisi ketenagakerjaan Kabupaten Banggai tahun 2025',
    'Bagaimana perkembangan inflasi Kabupaten Banggai tahun 2025?',
    // Contoh data tidak tersedia
    'Berapa jumlah penduduk Kabupaten Banggai tahun 2019?',
    'Berapa IPM Kabupaten Banggai tahun 2024?',
    'Berapa inflasi Kabupaten Banggai tahun 2018?',
];

$started = microtime(true);
$ok = 0;
$failed = 0;
foreach ($questions as $index => $question) {
    $payload = json_encode([
        'message' => $question,
        'sessionId' => 'warm-' . ($index + 1),
        'source' => 'warm',
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $t0 = microtime(true);
    $ch = curl_init($baseUrl . '/api/chat.php');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 90,
    ]);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    $ms = (int) round((microtime(true) - $t0) * 1000);
    $data = is_string($body) ? json_decode($body, true) : null;
    $reply = is_array($data) && isset($data['reply']) && is_string($data['reply']) ? $data['reply'] : '';
    $preview = preg_replace('/\s+/u', ' ', $reply);
    $preview = function_exists('mb_substr') ? mb_substr((string) $preview, 0, 90, 'UTF-8') : substr((string) $preview, 0, 90);
    if ($status === 200 && $reply !== '') {
        $ok++;
        echo sprintf('[%02d/%02d] %5dms OK   %s => %s' . PHP_EOL, $index + 1, count($questions), $ms, $question, $preview);
    } else {
        $failed++;
        echo sprintf('[%02d/%02d] %5dms FAIL %s => HTTP %d %s' . PHP_EOL, $index + 1, count($questions), $ms, $question, $status, $err ?: $preview);
    }
}
$totalMs = (int) round((microtime(true) - $started) * 1000);
echo sprintf('Selesai: %d OK, %d gagal, total %d ms' . PHP_EOL, $ok, $failed, $totalMs);
exit($failed > 0 ? 1 : 0);
