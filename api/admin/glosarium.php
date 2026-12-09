<?php

declare(strict_types=1);

require __DIR__ . DIRECTORY_SEPARATOR . '_bootstrap.php';

admin_require_auth();

$path = ADMIN_DATA_DIR . DIRECTORY_SEPARATOR . 'glosarium.json';

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    $data = admin_read_json($path, ['versi' => 1, 'istilah' => []]);
    $items = isset($data['istilah']) && is_array($data['istilah']) ? array_values($data['istilah']) : [];
    admin_respond(200, ['ok' => true, 'items' => $items]);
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
    admin_update_json($path, ['versi' => 1, 'istilah' => []], static function (array $data) use ($id, &$removed): array {
        $items = isset($data['istilah']) && is_array($data['istilah']) ? $data['istilah'] : [];
        $next = [];
        foreach ($items as $item) {
            if (is_array($item) && (string) ($item['id'] ?? '') === $id) {
                $removed = true;
                continue;
            }
            $next[] = $item;
        }
        $data['istilah'] = array_values($next);
        return $data;
    });
    if (!$removed) {
        admin_fail(404, 'Istilah tidak ditemukan.');
    }
    admin_audit('glosarium_hapus', $id);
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
    admin_update_json($path, ['versi' => 1, 'istilah' => []], static function (array $data) use ($id, $status, &$found, &$error): array {
        $items = isset($data['istilah']) && is_array($data['istilah']) ? $data['istilah'] : [];
        foreach ($items as $index => $item) {
            if (!is_array($item) || (string) ($item['id'] ?? '') !== $id) {
                continue;
            }
            if ($status === 'approved' && admin_str($item['definisi'] ?? '', 5000) === '') {
                $error = 'Definisi masih kosong. Isi definisi sebelum approve.';
                return $data;
            }
            $items[$index]['status'] = $status;
            $found = true;
            break;
        }
        $data['istilah'] = array_values($items);
        return $data;
    });
    if ($error !== '') {
        admin_fail(422, $error);
    }
    if (!$found) {
        admin_fail(404, 'Istilah tidak ditemukan.');
    }
    admin_audit('glosarium_status', $id . ' -> ' . $status);
    admin_respond(200, ['ok' => true]);
}

if ($action === 'save') {
    $item = isset($body['item']) && is_array($body['item']) ? $body['item'] : [];
    $istilah = admin_str($item['istilah'] ?? '', 160);
    $definisi = admin_str($item['definisi'] ?? '', 5000);
    $sumber = admin_str($item['sumber'] ?? '', 300);
    $status = admin_str($item['status'] ?? 'draft', 20);
    if ($status !== 'approved' && $status !== 'draft') {
        $status = 'draft';
    }
    if ($istilah === '') {
        admin_fail(422, 'Istilah wajib diisi.');
    }
    if ($status === 'approved' && $definisi === '') {
        admin_fail(422, 'Definisi wajib diisi untuk status approved.');
    }
    $alias = $item['alias'] ?? [];
    if (is_string($alias)) {
        $alias = admin_list($alias);
    }
    if (!is_array($alias)) {
        $alias = [];
    }
    $alias = array_values(array_filter(array_map(static fn($a) => admin_str($a, 120), $alias), static fn($a) => $a !== ''));

    $kataKunci = $item['kata_kunci'] ?? [];
    if (is_string($kataKunci)) {
        $kataKunci = admin_list($kataKunci);
    }
    if (!is_array($kataKunci)) {
        $kataKunci = [];
    }
    $kataKunci = array_values(array_filter(array_map(static fn($k) => admin_str($k, 200), $kataKunci), static fn($k) => $k !== ''));

    $id = admin_str($item['id'] ?? '', 120);
    $savedId = $id;
    admin_update_json($path, ['versi' => 1, 'istilah' => []], static function (array $data) use ($item, $istilah, $definisi, $sumber, $status, $alias, $kataKunci, $id, &$savedId): array {
        $items = isset($data['istilah']) && is_array($data['istilah']) ? $data['istilah'] : [];
        $ids = [];
        foreach ($items as $existing) {
            if (is_array($existing) && isset($existing['id'])) {
                $ids[] = (string) $existing['id'];
            }
        }
        $entry = [
            'id' => $id,
            'istilah' => $istilah,
            'alias' => $alias,
            'kata_kunci' => $kataKunci,
            'definisi' => $definisi,
            'sumber' => $sumber,
            'status' => $status,
        ];
        if ($id !== '') {
            foreach ($items as $index => $existing) {
                if (is_array($existing) && (string) ($existing['id'] ?? '') === $id) {
                    $entry['id'] = $id;
                    $items[$index] = $entry;
                    $savedId = $id;
                    $data['istilah'] = array_values($items);
                    return $data;
                }
            }
        }
        $entry['id'] = admin_unique_id($istilah, $ids);
        $savedId = $entry['id'];
        $items[] = $entry;
        $data['istilah'] = array_values($items);
        return $data;
    });
    admin_audit('glosarium_simpan', $savedId . ' (' . $status . ')');
    admin_respond(200, ['ok' => true, 'id' => $savedId]);
}

admin_fail(400, 'Aksi tidak dikenal.');
