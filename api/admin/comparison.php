<?php

declare(strict_types=1);

require __DIR__ . DIRECTORY_SEPARATOR . '_bootstrap.php';
require_once dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'lib' . DIRECTORY_SEPARATOR . 'comparison.php';
require_once dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'lib' . DIRECTORY_SEPARATOR . 'comparison-import.php';

admin_require_auth();

$comparisonPath = ADMIN_DATA_DIR . DIRECTORY_SEPARATOR . 'perbandingan_sulteng.csv';
$maxFileBytes = 5 * 1024 * 1024;

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    $state = comparison_admin_state($comparisonPath);
    admin_respond(200, [
        'ok' => true,
        'rows' => $state['rows'],
        'count' => count($state['rows']),
        'warnings' => $state['warnings'],
        'template' => implode(',', comparison_admin_header()) . "\n",
        'max_bytes' => $maxFileBytes,
    ]);
}

admin_method('POST');
admin_require_csrf();

$body = admin_body();
$action = admin_str($_POST['action'] ?? $body['action'] ?? 'import', 30);
$modeRaw = admin_str($_POST['mode'] ?? $body['mode'] ?? 'merge', 20);
$mode = $modeRaw === 'replace' ? 'replace' : 'merge';

if ($action === 'delete') {
    $state = comparison_admin_state($comparisonPath);
    comparison_admin_write($comparisonPath, []);
    admin_audit('perbandingan_kosongkan', 'baris lama=' . count($state['rows']));
    admin_respond(200, [
        'ok' => true,
        'rows' => [],
        'count' => 0,
        'message' => 'Data perbandingan Sulawesi Tengah dikosongkan.',
    ]);
}

if ($action !== 'import') {
    admin_fail(400, 'Aksi tidak dikenal.');
}

$incoming = [];
$warnings = [];
$sourceName = '';
$rawRows = 0;
$skipped = 0;

try {
    $uploaded = $_FILES['file'] ?? null;
    $hasUpload = is_array($uploaded)
        && (int) ($uploaded['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE;

    if ($hasUpload) {
        if ((int) ($uploaded['error'] ?? 0) !== UPLOAD_ERR_OK) {
            admin_fail(422, 'Upload gagal. Kode error: ' . (int) ($uploaded['error'] ?? 0));
        }
        if ((int) ($uploaded['size'] ?? 0) > $maxFileBytes) {
            admin_fail(413, 'Ukuran file maksimal 5 MB.');
        }
        if ((int) ($uploaded['size'] ?? 0) <= 0) {
            admin_fail(422, 'File kosong.');
        }
        $tmp = (string) ($uploaded['tmp_name'] ?? '');
        if ($tmp === '' || !is_uploaded_file($tmp)) {
            admin_fail(422, 'File upload tidak valid.');
        }
        $sourceName = (string) ($uploaded['name'] ?? '');
        $ext = strtolower(pathinfo($sourceName, PATHINFO_EXTENSION));

        if (in_array($ext, ['csv', 'tsv', 'txt'], true)) {
            $raw = file_get_contents($tmp);
            if ($raw === false) {
                throw new RuntimeException('File tidak dapat dibaca.');
            }
            $parsed = comparison_normalize_csv($raw);
            $incoming = $parsed['rows'];
            $warnings = array_merge($warnings, $parsed['warnings']);
            $rawRows += $parsed['raw_rows'];
            $skipped += $parsed['skipped'];
        } elseif ($ext === 'xlsx') {
            $sheets = comparison_admin_xlsx_sheets($tmp);
            if ($sheets === []) {
                throw new InvalidArgumentException('Sheet XLSX tidak ditemukan atau kosong.');
            }
            $sheetUsed = 0;
            foreach ($sheets as $sheetName => $sheetRows) {
                $autoRows = comparison_admin_bps_rows($sheetRows, $sourceName, (string) $sheetName);
                if ($autoRows !== []) {
                    $incoming = array_merge($incoming, $autoRows);
                    $rawRows += count($autoRows);
                    $sheetUsed++;
                    continue;
                }
                $csv = comparison_admin_rows_to_csv($sheetRows);
                if (trim($csv) === '') {
                    continue;
                }
                try {
                    $parsed = comparison_normalize_csv($csv);
                } catch (InvalidArgumentException $e) {
                    $warnings[] = 'Sheet ' . $sheetName . ': ' . $e->getMessage();
                    continue;
                }
                if ($parsed['rows'] === [] && $parsed['raw_rows'] === 0) {
                    continue;
                }
                $incoming = array_merge($incoming, $parsed['rows']);
                foreach ($parsed['warnings'] as $warning) {
                    $warnings[] = 'Sheet ' . $sheetName . ': ' . $warning;
                }
                $rawRows += $parsed['raw_rows'];
                $skipped += $parsed['skipped'];
                $sheetUsed++;
            }
            if ($sheetUsed === 0 && $incoming === []) {
                throw new InvalidArgumentException('Tidak ada baris valid di file XLSX. Gunakan file BPS (Inflasi, IHK, IPM, Kemiskinan, Kependudukan, PDRB, TPT) atau format tabel dengan kolom indikator, tahun, dan sulawesi_tengah.');
            }
        } else {
            admin_fail(415, 'Format tidak didukung. Gunakan CSV, TSV, TXT, atau XLSX.');
        }
    } elseif (isset($body['csv']) && is_string($body['csv']) && trim($body['csv']) !== '') {
        $sourceName = 'tempel-csv';
        $parsed = comparison_normalize_csv($body['csv']);
        $incoming = $parsed['rows'];
        $warnings = array_merge($warnings, $parsed['warnings']);
        $rawRows = $parsed['raw_rows'];
        $skipped = $parsed['skipped'];
    } else {
        admin_fail(422, 'Pilih file CSV/XLSX atau tempel data CSV terlebih dahulu.');
    }
} catch (InvalidArgumentException $e) {
    admin_fail(422, $e->getMessage());
} catch (Throwable $e) {
    admin_fail(422, 'Gagal membaca data: ' . $e->getMessage());
}

if ($incoming === []) {
    $message = 'Tidak ada baris valid yang bisa disimpan.';
    if ($warnings !== []) {
        $message .= ' ' . implode(' ', array_slice($warnings, 0, 3));
    }
    admin_fail(422, $message);
}

$state = comparison_admin_state($comparisonPath);
$existingRows = $state['rows'];
$existingMap = [];
foreach ($existingRows as $row) {
    $existingMap[comparison_row_identity($row)] = $row;
}

$incomingMap = [];
foreach ($incoming as $row) {
    $incomingMap[comparison_row_identity($row)] = $row;
}

$added = 0;
$updated = 0;
foreach ($incomingMap as $key => $row) {
    if ($mode === 'merge' && isset($existingMap[$key])) {
        $updated++;
    } else {
        $added++;
    }
}

$unknownCount = 0;
foreach ($incomingMap as $row) {
    if (str_starts_with((string) $row['key'], 'custom_')) {
        $unknownCount++;
    }
}
if ($unknownCount > 0) {
    $warnings[] = $unknownCount . ' indikator belum dikenali untuk grafik pembanding; data tetap disimpan.';
}

$merged = comparison_merge_rows($existingRows, array_values($incomingMap), $mode === 'replace');
try {
    comparison_admin_write($comparisonPath, $merged);
} catch (Throwable $e) {
    admin_fail(500, 'Gagal menyimpan data perbandingan: ' . $e->getMessage());
}

$removed = $mode === 'replace' ? count($existingMap) : 0;
admin_audit(
    'perbandingan_impor',
    $sourceName . ' mode=' . $mode . ' baru=' . $added . ' diperbarui=' . $updated . ' total=' . count($merged)
);

if ($mode === 'replace') {
    $message = 'Data perbandingan diganti: ' . count($merged) . ' baris aktif.';
} else {
    $message = 'Data perbandingan aktif: ' . $added . ' baris baru, ' . $updated . ' diperbarui, total ' . count($merged) . ' baris.';
}

admin_respond(200, [
    'ok' => true,
    'mode' => $mode,
    'filename' => $sourceName,
    'added' => $added,
    'updated' => $updated,
    'removed' => $removed,
    'raw_rows' => $rawRows,
    'skipped' => $skipped,
    'count' => count($merged),
    'rows' => $merged,
    'warnings' => array_values(array_unique($warnings)),
    'message' => $message,
]);

function comparison_admin_header(): array
{
    return ['topik', 'indikator', 'tahun', 'bulan', 'banggai', 'sulawesi_tengah', 'satuan', 'catatan'];
}

function comparison_admin_state(string $path): array
{
    $rows = [];
    $warnings = [];
    if (is_file($path)) {
        $raw = @file_get_contents($path);
        if ($raw !== false && trim($raw) !== '') {
            try {
                $parsed = comparison_normalize_csv($raw);
                $rows = comparison_merge_rows([], $parsed['rows']);
                $warnings = $parsed['warnings'];
            } catch (Throwable $e) {
                $warnings[] = 'File data saat ini tidak dapat dibaca: ' . $e->getMessage();
            }
        }
    }
    return ['rows' => $rows, 'warnings' => $warnings];
}

function comparison_admin_write(string $path, array $rows): void
{
    $dir = dirname($path);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('Folder data tidak dapat dibuat.');
    }
    $jsonPath = preg_replace('/\.csv$/i', '.json', $path) ?? ($path . '.json');
    $lock = @fopen($path . '.lock', 'c');
    if ($lock === false) {
        throw new RuntimeException('Gagal membuat lock file data perbandingan.');
    }
    try {
        if (!flock($lock, LOCK_EX)) {
            throw new RuntimeException('Gagal mengunci file data perbandingan.');
        }
        $csv = comparison_csv_string($rows);
        if ($csv === '') {
            throw new RuntimeException('Gagal menyusun CSV perbandingan.');
        }
        $json = json_encode(
            ['versi' => 1, 'rows' => array_values($rows)],
            JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
        );
        if ($json === false) {
            throw new RuntimeException('Gagal menyusun snapshot JSON perbandingan.');
        }
        if (is_file($path)) {
            admin_backup($path);
        }
        if (is_file($jsonPath)) {
            admin_backup($jsonPath);
        }
        $tmp = $path . '.tmp.' . getmypid();
        $jsonTmp = $jsonPath . '.tmp.' . getmypid();
        if (file_put_contents($tmp, $csv, LOCK_EX) === false || file_put_contents($jsonTmp, $json . "\n", LOCK_EX) === false) {
            @unlink($tmp);
            @unlink($jsonTmp);
            throw new RuntimeException('Gagal menulis file data perbandingan.');
        }
        if (!@rename($tmp, $path)) {
            @unlink($tmp);
            @unlink($jsonTmp);
            throw new RuntimeException('Gagal menyimpan file data perbandingan.');
        }
        if (!@rename($jsonTmp, $jsonPath)) {
            @unlink($jsonTmp);
            throw new RuntimeException('Gagal menyimpan snapshot JSON perbandingan.');
        }
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}
