<?php

declare(strict_types=1);

require __DIR__ . DIRECTORY_SEPARATOR . '_bootstrap.php';
require __DIR__ . DIRECTORY_SEPARATOR . '_dataset.php';

admin_require_auth();
admin_method('POST');
admin_require_csrf();

if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
    admin_fail(422, 'File belum diunggah.');
}
$file = $_FILES['file'];
if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
    admin_fail(422, 'Upload gagal. Kode error: ' . (int) ($file['error'] ?? 0));
}
if ((int) ($file['size'] ?? 0) > 5 * 1024 * 1024) {
    admin_fail(413, 'Ukuran file maksimal 5 MB.');
}
$tmp = (string) ($file['tmp_name'] ?? '');
if ($tmp === '' || !is_uploaded_file($tmp)) {
    admin_fail(422, 'File upload tidak valid.');
}
$name = (string) ($file['name'] ?? '');
$ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
$import = admin_bool($_POST['import'] ?? false);
$topik = admin_str($_POST['topik'] ?? '', 40);
if ($topik !== '' && !in_array($topik, dataset_topics(), true)) {
    admin_fail(422, 'Topik tidak valid.');
}

try {
    $parts = [];
    if ($ext === 'csv' || $ext === 'tsv' || $ext === 'txt') {
        $parts[] = ['name' => '', 'text' => admin_parse_delimited($tmp, $ext), 'rows' => 0];
    } elseif ($ext === 'xlsx' || $ext === 'xls' || $ext === 'pdf') {
        try {
            $parts = admin_extract_python($tmp, $ext);
        } catch (Throwable $e) {
            if ($ext !== 'xlsx') {
                throw $e;
            }
            $parts = [['name' => 'Sheet1', 'text' => admin_parse_xlsx($tmp), 'rows' => 0]];
        }
    } else {
        admin_fail(415, 'Format tidak didukung. Gunakan CSV, TSV, TXT, XLSX, XLS, atau PDF.');
    }
} catch (Throwable $e) {
    admin_fail(422, 'Gagal membaca file: ' . $e->getMessage());
}

$parts = array_values(array_filter($parts, static function ($part): bool {
    return is_array($part) && trim((string) ($part['text'] ?? '')) !== '';
}));
if ($parts === []) {
    admin_fail(422, 'Tidak ada teks yang dapat dibaca dari file ini.');
}

$previewBlocks = [];
$rows = 0;
$partInfo = [];
foreach ($parts as $part) {
    $partText = dataset_normalize_text((string) ($part['text'] ?? ''));
    $partName = trim((string) ($part['name'] ?? ''));
    $block = ($partName !== '' ? '### ' . $partName . "\n" : '') . $partText;
    $previewBlocks[] = $block;
    $partRows = isset($part['rows']) && (int) $part['rows'] > 0
        ? (int) $part['rows']
        : substr_count($partText, "\n") + ($partText === '' ? 0 : 1);
    $rows += $partRows;
    $partInfo[] = ['name' => $partName, 'rows' => $partRows];
}
$preview = implode("\n\n", $previewBlocks);
$meta = dataset_detect_meta($name, $preview);

if (!$import) {
    admin_audit('upload_ekstrak', $name . ' (' . $ext . ')');
    admin_respond(200, [
        'ok' => true,
        'filename' => $name,
        'text' => $preview,
        'rows' => $rows,
        'parts' => $partInfo,
        'topik' => $meta['topik'],
        'years' => $meta['years'],
        'primary_years' => $meta['primary_years'],
        'months' => $meta['months'],
    ]);
}

$status = strtolower(admin_str($_POST['status'] ?? 'approved', 20)) === 'draft' ? 'draft' : 'approved';
if ($topik === '') {
    $topik = (string) $meta['topik'];
}
$warnings = [];
if ($topik === '') {
    $topik = 'kependudukan';
    $status = 'draft';
    $warnings[] = 'Topik tidak terdeteksi otomatis. Dokumen disimpan sebagai draft; pilih topik yang benar lalu approve.';
}

$baseTitle = trim((string) pathinfo($name, PATHINFO_FILENAME));
if ($baseTitle === '') {
    $baseTitle = 'Dataset';
}

$entries = [];
$totalChunks = 0;
$multipleParts = count($parts) > 1;
foreach ($parts as $part) {
    $partText = dataset_normalize_text((string) ($part['text'] ?? ''));
    if ($partText === '') {
        continue;
    }
    $partName = trim((string) ($part['name'] ?? ''));
    $chunks = dataset_split_text($partText);
    $chunkCount = count($chunks);
    foreach ($chunks as $index => $chunk) {
        if ($totalChunks >= 20) {
            $warnings[] = 'Teks dipecah maksimal 20 bagian; sisa teks tidak diimpor.';
            break 2;
        }
        $title = $baseTitle;
        if ($multipleParts && $partName !== '') {
            $title .= ' - ' . $partName;
        }
        if ($chunkCount > 1) {
            $title .= ' (bagian ' . ($index + 1) . ')';
        }
        $entries[] = [
            'title' => $title,
            'topik' => $topik,
            'file' => $name,
            'sheet' => $partName,
            'years' => $meta['years'],
            'primary_years' => $meta['primary_years'],
            'months' => $meta['months'],
            'text' => $chunk,
            'status' => $status,
            'origin' => 'panel-upload',
        ];
        $totalChunks++;
    }
}
if ($entries === []) {
    admin_fail(422, 'Tidak ada dokumen yang dapat disimpan.');
}

try {
    $result = dataset_import_entries(ADMIN_DATA_DIR . DIRECTORY_SEPARATOR . 'statistik_manual.json', $entries);
} catch (Throwable $e) {
    admin_fail(500, 'Gagal menyimpan dataset: ' . $e->getMessage());
}
admin_audit('statistik_impor', $name . ' topik=' . $topik . ' status=' . $status . ' tersimpan=' . $result['saved'] . ' duplikat=' . $result['skipped']);
admin_respond(200, [
    'ok' => true,
    'filename' => $name,
    'imported' => $result['saved'],
    'skipped' => $result['skipped'],
    'duplicates' => $result['duplicates'],
    'ids' => $result['ids'],
    'status' => $status,
    'topik' => $topik,
    'rows' => $rows,
    'warnings' => $warnings,
]);

function admin_parse_delimited(string $path, string $ext): string
{
    $raw = file_get_contents($path);
    if ($raw === false) {
        throw new RuntimeException('File tidak dapat dibaca.');
    }
    $raw = preg_replace('/^\xEF\xBB\xBF/', '', $raw) ?? $raw;
    $delimiter = "\t";
    if ($ext === 'csv') {
        $first = strtok($raw, "\r\n");
        $first = $first === false ? '' : $first;
        $counts = [
            ',' => substr_count($first, ','),
            ';' => substr_count($first, ';'),
            "\t" => substr_count($first, "\t"),
        ];
        arsort($counts);
        $delimiter = (string) array_key_first($counts);
        if (($counts[$delimiter] ?? 0) === 0) {
            $delimiter = ',';
        }
    }
    $lines = preg_split('/\r\n|\r|\n/', $raw) ?: [];
    $out = [];
    $max = 2000;
    foreach ($lines as $line) {
        if (trim($line) === '') {
            continue;
        }
        $cells = str_getcsv($line, $delimiter, '"', '\\');
        $cells = array_map(static fn($c) => trim((string) $c), $cells);
        $out[] = implode(' | ', $cells);
        if (count($out) >= $max) {
            break;
        }
    }
    return implode("\n", $out);
}

function admin_parse_xlsx(string $path): string
{
    if (!class_exists('ZipArchive')) {
        throw new RuntimeException('Ekstensi zip PHP tidak tersedia.');
    }
    $zip = new ZipArchive();
    if ($zip->open($path) !== true) {
        throw new RuntimeException('File XLSX tidak dapat dibuka.');
    }
    try {
        $shared = [];
        $sharedXml = $zip->getFromName('xl/sharedStrings.xml');
        if ($sharedXml !== false) {
            $sx = @simplexml_load_string($sharedXml);
            if ($sx !== false) {
                foreach ($sx->si as $si) {
                    $shared[] = admin_xlsx_text($si);
                }
            }
        }

        $sheetXml = $zip->getFromName('xl/worksheets/sheet1.xml');
        if ($sheetXml === false) {
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $entry = (string) $zip->getNameIndex($i);
                if (str_starts_with($entry, 'xl/worksheets/') && str_ends_with($entry, '.xml')) {
                    $sheetXml = $zip->getFromName($entry);
                    if ($sheetXml !== false) {
                        break;
                    }
                }
            }
        }
        if ($sheetXml === false) {
            throw new RuntimeException('Sheet tidak ditemukan di file XLSX.');
        }
        $xml = @simplexml_load_string($sheetXml);
        if ($xml === false) {
            throw new RuntimeException('Isi sheet XLSX tidak valid.');
        }
        $rows = [];
        $maxRows = 2000;
        foreach ($xml->sheetData->row as $row) {
            $cells = [];
            $nextCol = 0;
            foreach ($row->c as $cell) {
                $ref = (string) $cell['r'];
                $col = admin_xlsx_col_index($ref);
                if ($col === null) {
                    $col = $nextCol;
                }
                while (count($cells) < $col) {
                    $cells[] = '';
                }
                $type = (string) $cell['t'];
                $value = '';
                if ($type === 's') {
                    $idx = (int) ($cell->v ?? -1);
                    $value = $shared[$idx] ?? '';
                } elseif ($type === 'inlineStr') {
                    $value = admin_xlsx_text($cell->is);
                } else {
                    $value = (string) ($cell->v ?? '');
                }
                $cells[$col] = trim($value);
                $nextCol = $col + 1;
            }
            $line = implode(' | ', array_map(static fn($c) => trim((string) $c), $cells));
            if (trim(str_replace('|', '', $line)) === '') {
                continue;
            }
            $rows[] = $line;
            if (count($rows) >= $maxRows) {
                break;
            }
        }
        return implode("\n", $rows);
    } finally {
        $zip->close();
    }
}

function admin_xlsx_text($node): string
{
    if ($node === null) {
        return '';
    }
    $text = '';
    if (isset($node->t)) {
        $text .= (string) $node->t;
    }
    if (isset($node->r)) {
        foreach ($node->r as $run) {
            $text .= (string) ($run->t ?? '');
        }
    }
    return $text;
}

function admin_xlsx_col_index(string $ref): ?int
{
    if (preg_match('/^([A-Z]+)/', $ref, $m) !== 1) {
        return null;
    }
    $letters = $m[1];
    $n = 0;
    $len = strlen($letters);
    for ($i = 0; $i < $len; $i++) {
        $n = $n * 26 + (ord($letters[$i]) - 64);
    }
    return $n - 1;
}

function admin_extract_python(string $path, string $extension): array
{
    if (!function_exists('proc_open')) {
        throw new RuntimeException('Fungsi proc_open dinonaktifkan di server. Gunakan CSV/TSV/TXT/XLSX, atau aktifkan proc_open untuk XLS/PDF.');
    }
    $script = ADMIN_ROOT . DIRECTORY_SEPARATOR . 'scripts' . DIRECTORY_SEPARATOR . 'extract_dataset.py';
    if (!is_file($script)) {
        throw new RuntimeException('Skrip ekstraksi dataset tidak ditemukan.');
    }
    $python = admin_python_command();
    if ($python === null) {
        throw new RuntimeException('Python tidak tersedia di server. Gunakan CSV/TSV/TXT/XLSX, atau pasang Python beserta pandas dan pypdf.');
    }

    $descriptors = [
        0 => ['pipe', 'r'],
        1 => ['pipe', 'w'],
        2 => ['pipe', 'w'],
    ];
    $environment = getenv();
    if (!is_array($environment)) {
        $environment = [];
    }
    $environment['PYTHONIOENCODING'] = 'utf-8';
    $process = @proc_open(
        [$python, $script, $path, $extension],
        $descriptors,
        $pipes,
        ADMIN_ROOT,
        $environment
    );
    if (!is_resource($process)) {
        throw new RuntimeException('Tidak dapat menjalankan proses ekstraksi.');
    }

    fclose($pipes[0]);
    stream_set_blocking($pipes[1], false);
    stream_set_blocking($pipes[2], false);

    $stdout = '';
    $stderr = '';
    $exitCode = null;
    $timedOut = false;
    $tooLarge = false;
    $deadline = microtime(true) + 30;

    while (true) {
        $stdout .= (string) stream_get_contents($pipes[1]);
        $stderr .= (string) stream_get_contents($pipes[2]);
        $status = proc_get_status($process);
        if (!$status['running']) {
            $exitCode = (int) $status['exitcode'];
            break;
        }
        if (microtime(true) > $deadline) {
            $timedOut = true;
            @proc_terminate($process, 9);
            break;
        }
        if (strlen($stdout) > 2000000) {
            $tooLarge = true;
            @proc_terminate($process, 9);
            break;
        }
        usleep(100000);
    }

    $stdout .= (string) stream_get_contents($pipes[1]);
    $stderr .= (string) stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    $closed = proc_close($process);

    if ($timedOut) {
        throw new RuntimeException('Ekstraksi melebihi batas waktu 30 detik.');
    }
    if ($tooLarge) {
        throw new RuntimeException('Hasil ekstraksi terlalu besar. Pecah file menjadi bagian lebih kecil.');
    }
    if ($exitCode === null || $exitCode < 0) {
        $exitCode = $closed;
    }
    if ($exitCode !== 0) {
        $lines = preg_split('/\r\n|\r|\n/', trim($stderr)) ?: [];
        $detail = trim((string) (end($lines) ?: ''));
        if ($detail === '') {
            $detail = trim((string) substr($stderr, 0, 400));
        }
        throw new RuntimeException('Ekstraksi gagal' . ($detail !== '' ? ': ' . $detail : '.'));
    }

    $decoded = json_decode($stdout, true);
    if (!is_array($decoded) || !isset($decoded['parts']) || !is_array($decoded['parts'])) {
        throw new RuntimeException('Hasil ekstraksi tidak valid.');
    }

    $parts = [];
    foreach ($decoded['parts'] as $part) {
        if (!is_array($part)) {
            continue;
        }
        $text = (string) ($part['text'] ?? '');
        if (trim($text) === '') {
            continue;
        }
        $parts[] = [
            'name' => admin_str($part['name'] ?? '', 120),
            'text' => $text,
            'rows' => (int) ($part['rows'] ?? 0),
        ];
    }
    return $parts;
}

function admin_python_command(): ?string
{
    static $resolved = false;
    static $command = null;
    if ($resolved) {
        return $command;
    }
    $resolved = true;

    foreach (['python', 'py'] as $candidate) {
        $descriptors = [
            0 => ['pipe', 'r'],
            1 => ['pipe', 'w'],
            2 => ['pipe', 'w'],
        ];
        $process = @proc_open([$candidate, '--version'], $descriptors, $pipes, ADMIN_ROOT);
        if (!is_resource($process)) {
            continue;
        }
        fclose($pipes[0]);
        stream_get_contents($pipes[1]);
        stream_get_contents($pipes[2]);
        fclose($pipes[1]);
        fclose($pipes[2]);
        $code = proc_close($process);
        if ($code === 0) {
            $command = $candidate;
            return $command;
        }
    }

    return null;
}
