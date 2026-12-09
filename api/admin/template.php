<?php

declare(strict_types=1);

require __DIR__ . DIRECTORY_SEPARATOR . '_bootstrap.php';

admin_require_auth();

$path = ADMIN_DATA_DIR . DIRECTORY_SEPARATOR . 'template.json';

function template_normalisasi_balasan($value): array
{
    if (is_string($value)) {
        $value = preg_split('/\r?\n\s*---\s*\r?\n/u', $value) ?: [$value];
    }
    if (!is_array($value)) {
        return [];
    }
    $out = [];
    foreach ($value as $varian) {
        $teks = admin_str($varian, 8000);
        if ($teks !== '' && !in_array($teks, $out, true)) {
            $out[] = $teks;
        }
        if (count($out) >= 20) {
            break;
        }
    }
    return $out;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    $data = admin_read_json($path, ['versi' => 1, 'daftar_kata_data' => [], 'template' => []]);
    $items = isset($data['template']) && is_array($data['template']) ? array_values($data['template']) : [];
    $kata = isset($data['daftar_kata_data']) && is_array($data['daftar_kata_data']) ? $data['daftar_kata_data'] : [];
    admin_respond(200, ['ok' => true, 'items' => $items, 'kata_data' => $kata]);
}

admin_method('POST');
admin_require_csrf();

$body = admin_body();
$action = admin_str($body['action'] ?? 'save', 30);

if ($action === 'delete') {
    $id = admin_str($body['id'] ?? '', 120);
    if ($id === '') {
        admin_fail(422, 'ID wajib diisi.');
    }
    $removed = false;
    admin_update_json($path, ['versi' => 1, 'daftar_kata_data' => [], 'template' => []], static function (array $data) use ($id, &$removed): array {
        $items = isset($data['template']) && is_array($data['template']) ? $data['template'] : [];
        $next = [];
        foreach ($items as $item) {
            if (is_array($item) && (string) ($item['id'] ?? '') === $id) {
                $removed = true;
                continue;
            }
            $next[] = $item;
        }
        $data['template'] = array_values($next);
        return $data;
    });
    if (!$removed) {
        admin_fail(404, 'Template tidak ditemukan.');
    }
    admin_audit('template_hapus', $id);
    admin_respond(200, ['ok' => true]);
}

if ($action === 'approve' || $action === 'draft') {
    $id = admin_str($body['id'] ?? '', 120);
    if ($id === '') {
        admin_fail(422, 'ID wajib diisi.');
    }
    $status = $action === 'approve' ? 'approved' : 'draft';
    $found = false;
    $error = '';
    admin_update_json($path, ['versi' => 1, 'daftar_kata_data' => [], 'template' => []], static function (array $data) use ($id, $status, &$found, &$error): array {
        $items = isset($data['template']) && is_array($data['template']) ? $data['template'] : [];
        foreach ($items as $index => $item) {
            if (!is_array($item) || (string) ($item['id'] ?? '') !== $id) {
                continue;
            }
            if ($status === 'approved' && count(template_normalisasi_balasan($item['balasan'] ?? '')) < 4) {
                $error = 'Minimal 4 variasi balasan untuk status approved.';
                return $data;
            }
            $items[$index]['status'] = $status;
            $found = true;
            break;
        }
        $data['template'] = array_values($items);
        return $data;
    });
    if ($error !== '') {
        admin_fail(422, $error);
    }
    if (!$found) {
        admin_fail(404, 'Template tidak ditemukan.');
    }
    admin_audit('template_status', $id . ' -> ' . $status);
    admin_respond(200, ['ok' => true]);
}

if ($action === 'save') {
    $item = isset($body['item']) && is_array($body['item']) ? $body['item'] : [];
    $id = admin_str($item['id'] ?? '', 120);
    $balasan = template_normalisasi_balasan($item['balasan'] ?? '');
    $status = admin_str($item['status'] ?? 'draft', 20);
    if ($status !== 'approved' && $status !== 'draft') {
        $status = 'draft';
    }
    $frasa = $item['frasa'] ?? [];
    if (is_string($frasa)) {
        $frasa = admin_list($frasa);
    }
    if (!is_array($frasa)) {
        $frasa = [];
    }
    $frasa = array_values(array_filter(array_map(static fn($f) => admin_str($f, 160), $frasa), static fn($f) => $f !== ''));
    $regex = admin_str($item['regex_kata_pertama'] ?? '', 400);
    $maks = admin_int_or_null($item['maks_kata'] ?? null);
    $blok = admin_bool($item['blok_jika_data'] ?? false);
    $aktif = array_key_exists('aktif', $item) ? admin_bool($item['aktif']) : true;
    if ($frasa === [] && $regex === '') {
        admin_fail(422, 'Isi minimal satu frasa atau regex kata pertama.');
    }
    if ($status === 'approved' && count($balasan) < 4) {
        admin_fail(422, 'Minimal 4 variasi balasan untuk status approved.');
    }

    $baseId = $frasa[0] ?? '';
    if ($baseId === '') {
        $baseId = $regex !== '' ? $regex : 'template';
    }

    $savedId = $id;
    admin_update_json($path, ['versi' => 1, 'daftar_kata_data' => [], 'template' => []], static function (array $data) use ($id, $frasa, $regex, $maks, $blok, $aktif, $balasan, $status, $baseId, &$savedId): array {
        $items = isset($data['template']) && is_array($data['template']) ? $data['template'] : [];
        $ids = [];
        foreach ($items as $existing) {
            if (is_array($existing) && isset($existing['id'])) {
                $ids[] = (string) $existing['id'];
            }
        }
        $entry = [
            'id' => $id,
            'aktif' => $aktif,
            'blok_jika_data' => $blok,
            'frasa' => $frasa,
            'balasan' => $balasan,
            'status' => $status,
        ];
        if ($maks !== null) {
            $entry['maks_kata'] = $maks;
        }
        if ($regex !== '') {
            $entry['regex_kata_pertama'] = $regex;
        }
        if ($id !== '') {
            foreach ($items as $index => $existing) {
                if (is_array($existing) && (string) ($existing['id'] ?? '') === $id) {
                    $items[$index] = $entry;
                    $savedId = $id;
                    $data['template'] = array_values($items);
                    return $data;
                }
            }
        }
        $entry['id'] = admin_unique_id($baseId, $ids);
        $savedId = $entry['id'];
        $items[] = $entry;
        $data['template'] = array_values($items);
        return $data;
    });
    admin_audit('template_simpan', $savedId . ' (' . $status . ')');
    admin_respond(200, ['ok' => true, 'id' => $savedId]);
}

admin_fail(400, 'Aksi tidak dikenal.');
