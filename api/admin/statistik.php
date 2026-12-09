<?php

declare(strict_types=1);

require __DIR__ . DIRECTORY_SEPARATOR . '_bootstrap.php';

admin_require_auth();

$path = ADMIN_DATA_DIR . DIRECTORY_SEPARATOR . 'statistik_manual.json';
$topics = ['inflasi', 'ipm', 'kemiskinan', 'pengangguran', 'kependudukan', 'pdrb'];

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    $data = admin_read_json($path, ['versi' => 1, 'documents' => []]);
    $items = isset($data['documents']) && is_array($data['documents']) ? array_values($data['documents']) : [];
    admin_respond(200, ['ok' => true, 'items' => $items, 'topics' => $topics]);
}

admin_method('POST');
admin_require_csrf();

$body = admin_body();
$action = admin_str($body['action'] ?? 'save', 30);

if ($action === 'delete') {
    $id = admin_str($body['id'] ?? '', 160);
    if ($id === '') {
        admin_fail(422, 'ID wajib diisi.');
    }
    $removed = false;
    admin_update_json($path, ['versi' => 1, 'documents' => []], static function (array $data) use ($id, &$removed): array {
        $items = isset($data['documents']) && is_array($data['documents']) ? $data['documents'] : [];
        $next = [];
        foreach ($items as $item) {
            if (is_array($item) && (string) ($item['id'] ?? '') === $id) {
                $removed = true;
                continue;
            }
            $next[] = $item;
        }
        $data['documents'] = array_values($next);
        return $data;
    });
    if (!$removed) {
        admin_fail(404, 'Dokumen tidak ditemukan.');
    }
    admin_audit('statistik_hapus', $id);
    admin_respond(200, ['ok' => true]);
}

if ($action === 'approve' || $action === 'draft') {
    $id = admin_str($body['id'] ?? '', 160);
    if ($id === '') {
        admin_fail(422, 'ID wajib diisi.');
    }
    $status = $action === 'approve' ? 'approved' : 'draft';
    $found = false;
    $error = '';
    admin_update_json($path, ['versi' => 1, 'documents' => []], static function (array $data) use ($id, $status, &$found, &$error): array {
        $items = isset($data['documents']) && is_array($data['documents']) ? $data['documents'] : [];
        foreach ($items as $index => $item) {
            if (!is_array($item) || (string) ($item['id'] ?? '') !== $id) {
                continue;
            }
            if ($status === 'approved' && admin_str($item['text'] ?? '', 50000) === '') {
                $error = 'Isi teks dokumen masih kosong. Isi sebelum approve.';
                return $data;
            }
            $items[$index]['status'] = $status;
            $items[$index]['updated_at'] = gmdate('c');
            $found = true;
            break;
        }
        $data['documents'] = array_values($items);
        return $data;
    });
    if ($error !== '') {
        admin_fail(422, $error);
    }
    if (!$found) {
        admin_fail(404, 'Dokumen tidak ditemukan.');
    }
    admin_audit('statistik_status', $id . ' -> ' . $status);
    admin_respond(200, ['ok' => true]);
}

if ($action === 'save') {
    $item = isset($body['item']) && is_array($body['item']) ? $body['item'] : [];
    $id = admin_str($item['id'] ?? '', 160);
    $title = admin_str($item['title'] ?? '', 300);
    $topik = admin_str($item['topik'] ?? '', 40);
    $text = admin_str($item['text'] ?? '', 50000);
    $status = admin_str($item['status'] ?? 'draft', 20);
    if ($status !== 'approved' && $status !== 'draft') {
        $status = 'draft';
    }
    if (!in_array($topik, $topics, true)) {
        admin_fail(422, 'Topik tidak valid.');
    }
    if ($title === '') {
        admin_fail(422, 'Judul wajib diisi.');
    }
    if ($text === '') {
        admin_fail(422, 'Teks dokumen wajib diisi.');
    }
    if ($status === 'approved' && $text === '') {
        admin_fail(422, 'Teks dokumen wajib diisi untuk status approved.');
    }

    $file = admin_str($item['file'] ?? '', 400);
    $sheet = admin_str($item['sheet'] ?? '', 120);
    $years = admin_year_list($item['years'] ?? []);
    $primary = admin_year_list($item['primary_years'] ?? []);
    $months = admin_month_list($item['months'] ?? []);
    if ($years === [] && $primary !== []) {
        $years = $primary;
    }
    if ($primary === [] && $years !== []) {
        $primary = $years;
    }

    $savedId = $id;
    admin_update_json($path, ['versi' => 1, 'documents' => []], static function (array $data) use ($id, $title, $topik, $text, $status, $file, $sheet, $years, $primary, $months, &$savedId): array {
        $items = isset($data['documents']) && is_array($data['documents']) ? $data['documents'] : [];
        $ids = [];
        foreach ($items as $existing) {
            if (is_array($existing) && isset($existing['id'])) {
                $ids[] = (string) $existing['id'];
            }
        }
        $entry = [
            'id' => $id,
            'title' => $title,
            'topik' => $topik,
            'file' => $file,
            'sheet' => $sheet,
            'years' => $years,
            'primary_years' => $primary,
            'months' => $months,
            'text' => $text,
            'status' => $status,
            'updated_at' => gmdate('c'),
        ];
        if ($id !== '') {
            foreach ($items as $index => $existing) {
                if (is_array($existing) && (string) ($existing['id'] ?? '') === $id) {
                    $entry['created_at'] = $existing['created_at'] ?? gmdate('c');
                    $items[$index] = $entry;
                    $savedId = $id;
                    $data['documents'] = array_values($items);
                    return $data;
                }
            }
        }
        $entry['id'] = admin_unique_id($title, $ids);
        $entry['created_at'] = gmdate('c');
        $savedId = $entry['id'];
        $items[] = $entry;
        $data['documents'] = array_values($items);
        return $data;
    });
    admin_audit('statistik_simpan', $savedId . ' (' . $status . ')');
    admin_respond(200, ['ok' => true, 'id' => $savedId]);
}

admin_fail(400, 'Aksi tidak dikenal.');

function admin_year_list($value): array
{
    if (is_string($value)) {
        $value = preg_split('/[,;\s]+/u', trim($value)) ?: [];
    }
    if (!is_array($value)) {
        return [];
    }
    $out = [];
    foreach ($value as $v) {
        if (is_int($v)) {
            $year = $v;
        } elseif (is_string($v) && preg_match('/^(20\d{2})$/', trim($v)) === 1) {
            $year = (int) trim($v);
        } else {
            continue;
        }
        if ($year >= 2000 && $year <= 2100) {
            $out[$year] = $year;
        }
    }
    $out = array_values($out);
    sort($out);
    return $out;
}

function admin_month_list($value): array
{
    if (is_string($value)) {
        $value = preg_split('/[,;\n]+/u', trim($value)) ?: [];
    }
    if (!is_array($value)) {
        return [];
    }
    $valid = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    $out = [];
    foreach ($value as $v) {
        if (!is_string($v)) {
            continue;
        }
        $v = trim($v);
        foreach ($valid as $month) {
            if (strcasecmp($v, $month) === 0 || strcasecmp($v, substr($month, 0, 3)) === 0) {
                $out[$month] = $month;
                break;
            }
        }
    }
    return array_values($out);
}
