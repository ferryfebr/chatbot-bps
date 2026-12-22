<?php

declare(strict_types=1);

function prefilter_normalisasi(string $teks): string
{
    $lower = function_exists('mb_strtolower') ? mb_strtolower($teks, 'UTF-8') : strtolower($teks);
    $ganti = preg_replace('/[^\p{L}\p{N}\s]+/u', ' ', $lower);
    if ($ganti === null) {
        $ganti = $lower;
    }
    $rapi = preg_replace('/\s+/u', ' ', $ganti);
    if ($rapi === null) {
        $rapi = $ganti;
    }
    return trim($rapi);
}

function prefilter_jumlah_kata(string $teks): int
{
    if ($teks === '') {
        return 0;
    }
    return count(preg_split('/ /u', $teks, -1, PREG_SPLIT_NO_EMPTY));
}

function prefilter_ada_frasa_utuh(string $teks, string $frasa): bool
{
    if ($frasa === '') {
        return false;
    }
    return preg_match('/(^| )' . preg_quote($frasa, '/') . '( |$)/u', $teks) === 1;
}

function prefilter_muat_frasa_daftar(string $teks, array $daftar): bool
{
    foreach ($daftar as $frasa) {
        if (!is_string($frasa) || $frasa === '') {
            continue;
        }
        $norm = prefilter_normalisasi($frasa);
        if ($norm === '') {
            continue;
        }
        if (prefilter_ada_frasa_utuh($teks, $norm)) {
            return true;
        }
    }
    return false;
}

function prefilter_ada_tahun(string $teks): bool
{
    return preg_match('/\b20\d{2}\b/u', $teks) === 1;
}

function prefilter_teks_tanpa_data(string $teks): bool
{
    foreach (['berapa', 'jumlah', 'terbaru', 'terkini', 'tahun', 'bulan', 'persen'] as $kata) {
        if (prefilter_ada_frasa_utuh($teks, $kata)) {
            return false;
        }
    }
    if (prefilter_ada_tahun($teks)) {
        return false;
    }
    return true;
}

function prefilter_format_tahun(array $tahun): string
{
    $tahun = array_values(array_unique(array_map('intval', $tahun)));
    sort($tahun);
    if ($tahun === []) {
        return '';
    }
    $bagian = [];
    $mulai = $tahun[0];
    $sebelum = $tahun[0];
    for ($i = 1, $n = count($tahun); $i <= $n; $i++) {
        $now = $i < $n ? $tahun[$i] : null;
        if ($now !== null && $now === $sebelum + 1) {
            $sebelum = $now;
            continue;
        }
        if ($sebelum - $mulai >= 2) {
            $bagian[] = $mulai . '–' . $sebelum;
        } else {
            for ($y = $mulai; $y <= $sebelum; $y++) {
                $bagian[] = (string) $y;
            }
        }
        if ($now !== null) {
            $mulai = $now;
            $sebelum = $now;
        }
    }
    return implode(', ', $bagian);
}

function prefilter_katalog_dinamis(): ?string
{
    static $cache = null;
    if ($cache !== null) {
        return $cache;
    }
    $base = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR;
    $documents = [];
    foreach (['statistik.json', 'statistik_manual.json'] as $name) {
        $file = $base . $name;
        if (!is_file($file)) {
            continue;
        }
        $payload = json_decode((string) file_get_contents($file), true);
        if (!is_array($payload) || !isset($payload['documents']) || !is_array($payload['documents'])) {
            continue;
        }
        foreach ($payload['documents'] as $doc) {
            if (!is_array($doc)) {
                continue;
            }
            if (($doc['status'] ?? '') === 'draft') {
                continue;
            }
            $documents[] = $doc;
        }
    }
    if ($documents === []) {
        return $cache = null;
    }
    $label = [
        'inflasi' => 'Inflasi',
        'ipm' => 'IPM',
        'kemiskinan' => 'Kemiskinan',
        'kependudukan' => 'Kependudukan',
        'pengangguran' => 'Pengangguran (TPT/TPAK)',
        'pdrb' => 'PDRB',
    ];
    $topikTahun = [];
    $globalTahun = [];
    $macroTahun = [];
    foreach ($documents as $doc) {
        $tahun = [];
        $sourceYears = (isset($doc['primary_years']) && is_array($doc['primary_years']) && $doc['primary_years'] !== [])
            ? $doc['primary_years']
            : ((isset($doc['years']) && is_array($doc['years'])) ? $doc['years'] : []);
        foreach ($sourceYears as $year) {
            $y = (int) $year;
            if ($y >= 2000 && $y <= 2100) {
                $tahun[$y] = true;
            }
        }
        $tahun = array_keys($tahun);
        $id = (string) ($doc['id'] ?? '');
        $titleLower = strtolower((string) ($doc['title'] ?? ''));
        $isMacro = str_contains($id, 'indikator-makro') || str_contains($titleLower, 'indikator makro');
        if ($isMacro) {
            // Ambil tahun yang benar-benar ada di baris data makro.
            $fromText = [];
            if (preg_match_all('/(20\d{2})\s*=\s*-?[\d.,]+/u', (string) ($doc['text'] ?? ''), $m)) {
                foreach ($m[1] as $year) {
                    $fromText[] = (int) $year;
                }
            }
            $macroTahun = array_values(array_unique(array_merge($macroTahun, $fromText ?: $tahun)));
            continue;
        }
        $topik = trim((string) ($doc['topik'] ?? ''));
        if ($topik === '' || $tahun === []) {
            continue;
        }
        foreach ($tahun as $y) {
            $topikTahun[$topik][$y] = true;
            $globalTahun[$y] = true;
        }
    }
    foreach ($macroTahun as $y) {
        $globalTahun[$y] = true;
    }
    if ($topikTahun === [] && $macroTahun === []) {
        return $cache = null;
    }
    ksort($topikTahun);
    $lines = ['Data yang tersedia di SISTA (BPS Kabupaten Banggai):'];
    $urutan = ['inflasi', 'ipm', 'kemiskinan', 'kependudukan', 'pengangguran', 'pdrb'];
    $keys = array_values(array_unique(array_merge(array_intersect($urutan, array_keys($topikTahun)), array_keys($topikTahun))));
    foreach ($keys as $topik) {
        $tahun = array_keys($topikTahun[$topik]);
        $lines[] = '- ' . ($label[$topik] ?? ucfirst($topik)) . ': tahun ' . prefilter_format_tahun($tahun);
    }
    if ($macroTahun !== []) {
        $lines[] = '- Indikator makro lain (Gini Ratio, P1/P2, TPAK, pertumbuhan ekonomi, jumlah penduduk, PDRB per kapita, UHH/HLS/RLS, dll.): tahun ' . prefilter_format_tahun($macroTahun);
    }
    if ($globalTahun !== []) {
        $lines[] = 'Rentang tahun keseluruhan: ' . prefilter_format_tahun(array_keys($globalTahun)) . '.';
    }
    $lines[] = 'Contoh pertanyaan: "Berapa jumlah penduduk Kabupaten Banggai tahun terbaru?" atau "Apa itu P1?"';
    return $cache = implode("\n", $lines);
}

function prefilter_cocok_template(string $teks, int $jumlahKata, bool $adaData, array $daftarTemplate): ?string
{
    foreach ($daftarTemplate as $tpl) {
        if (!is_array($tpl)) {
            continue;
        }
        if (isset($tpl['aktif']) && $tpl['aktif'] === false) {
            continue;
        }
        if (isset($tpl['status']) && $tpl['status'] === 'draft') {
            continue;
        }
        $maks = $tpl['maks_kata'] ?? null;
        if (is_int($maks) && $jumlahKata > $maks) {
            continue;
        }
        $blok = isset($tpl['blok_jika_data']) && $tpl['blok_jika_data'] === true;
        if ($blok && $adaData) {
            continue;
        }

        $frasa = isset($tpl['frasa']) && is_array($tpl['frasa']) ? $tpl['frasa'] : [];
        $cocok = false;
        foreach ($frasa as $f) {
            if (!is_string($f) || $f === '') {
                continue;
            }
            $norm = prefilter_normalisasi($f);
            if ($norm !== '' && prefilter_ada_frasa_utuh($teks, $norm)) {
                $cocok = true;
                break;
            }
        }

        if (!$cocok && isset($tpl['regex_kata_pertama']) && is_string($tpl['regex_kata_pertama']) && $tpl['regex_kata_pertama'] !== '') {
            $kataPertama = '';
            if ($teks !== '') {
                $bagian = preg_split('/ /u', $teks, 2);
                $kataPertama = $bagian[0] ?? '';
            }
            if ($kataPertama !== '') {
                $pola = '/' . $tpl['regex_kata_pertama'] . '/u';
                $hasil = @preg_match($pola, $kataPertama);
                if ($hasil === 1) {
                    $cocok = true;
                }
            }
        }

        if ($cocok) {
            if (isset($tpl['id']) && (string) $tpl['id'] === 'katalog') {
                $dinamis = prefilter_katalog_dinamis();
                if ($dinamis !== null) {
                    return $dinamis;
                }
            }
            $balasan = $tpl['balasan'] ?? '';
            $pilihan = [];
            if (is_string($balasan) && $balasan !== '') {
                $pilihan[] = $balasan;
            } elseif (is_array($balasan)) {
                foreach ($balasan as $varian) {
                    if (is_string($varian) && $varian !== '') {
                        $pilihan[] = $varian;
                    }
                }
            }
            if ($pilihan !== []) {
                $index = count($pilihan) > 1 ? random_int(0, count($pilihan) - 1) : 0;
                return $pilihan[$index];
            }
        }
    }
    return null;
}

function prefilter_cocok_definisi(string $teks, int $jumlahKata, array $daftarIstilah): ?array
{
    if ($jumlahKata > 12) {
        return null;
    }
    if (prefilter_ada_tahun($teks)) {
        return null;
    }

$pola = '/^(apa itu|apa yang dimaksud dengan|apa yang dimaksud|apa maksud dari|apa maksud|definisi dari|definisi|pengertian dari|pengertian|arti dari|arti|jelaskan apa itu|jelaskan tentang|jelaskan|what is|define)\s+(.+)$/u';
    $polaAkhir = '/^(.+?)\s+(?:itu\s+)?(?:apa|apakah|apa\s+ya|apa\s+sih|artinya(?:\s+apa)?|maksudnya(?:\s+apa)?|definisinya?)(?:\s+(?:ya|sih|dong|kak|min))?\s*$/u';
    $sisa = '';
    if (preg_match($pola, $teks, $m) === 1) {
        $sisa = trim($m[2]);
    } elseif (preg_match($polaAkhir, $teks, $m) === 1) {
        $sisa = trim($m[1]);
    } elseif (preg_match('/^(?:apa|apakah)\s+(.+)$/u', $teks, $m) === 1) {
        $sisa = trim($m[1]);
    }
    $akhiran = ['itu', 'ya', 'sih', 'dong', 'kak', 'min'];
    $berubah = true;
    while ($berubah && $sisa !== '') {
        $berubah = false;
        foreach ($akhiran as $akh) {
            if (preg_match('/(^| )' . preg_quote($akh, '/') . '$/u', $sisa) === 1) {
                $sisa = preg_replace('/\s+' . preg_quote($akh, '/') . '$/u', '', $sisa);
                if ($sisa === null) {
                    $sisa = '';
                }
                $sisa = trim($sisa);
                $berubah = true;
            }
        }
    }
    foreach ($daftarIstilah as $entri) {
        if (!is_array($entri)) {
            continue;
        }
        $istilah = isset($entri['istilah']) && is_string($entri['istilah']) ? prefilter_normalisasi($entri['istilah']) : '';
        $aliasList = isset($entri['alias']) && is_array($entri['alias']) ? $entri['alias'] : [];
        $kunciList = isset($entri['kata_kunci']) && is_array($entri['kata_kunci']) ? $entri['kata_kunci'] : [];

        $cocokIstilah = false;
        if ($istilah !== '' && $istilah === $sisa) {
            $cocokIstilah = true;
        }
        if (!$cocokIstilah) {
            foreach (array_merge($aliasList, $kunciList) as $al) {
                if (!is_string($al) || $al === '') {
                    continue;
                }
                if (prefilter_normalisasi($al) === $sisa) {
                    $cocokIstilah = true;
                    break;
                }
            }
        }
        if (!$cocokIstilah) {
            foreach ($kunciList as $kunci) {
                if (!is_string($kunci) || $kunci === '') {
                    continue;
                }
                if (prefilter_normalisasi($kunci) === $teks) {
                    $cocokIstilah = true;
                    break;
                }
            }
        }
        if (!$cocokIstilah) {
            continue;
        }

        $status = isset($entri['status']) && is_string($entri['status']) ? $entri['status'] : '';
        $definisi = isset($entri['definisi']) && is_string($entri['definisi']) ? trim($entri['definisi']) : '';
        $contoh = isset($entri['contoh']) && is_string($entri['contoh']) ? trim($entri['contoh']) : '';

        if ($status !== 'approved' || $definisi === '') {
            return null;
        }

        $label = isset($entri['istilah']) && is_string($entri['istilah']) && $entri['istilah'] !== ''
            ? $entri['istilah']
            : $sisa;

        $balasan = $label . ': ' . $definisi;
        if ($contoh !== '') {
            $balasan .= "\nContoh mudah: " . $contoh;
        }

        return ['reply' => $balasan, 'kategori' => 'definisi'];
    }

    return null;
}

function prefilter_cocok(string $pesan): ?array
{
    $templatePath = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'template.json';
    $glosariumPath = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'glosarium.json';

    $templateRaw = is_file($templatePath) ? @file_get_contents($templatePath) : false;
    $template = $templateRaw !== false ? json_decode($templateRaw, true) : null;
    if (!is_array($template)) {
        return null;
    }

    $daftarKataData = isset($template['daftar_kata_data']) && is_array($template['daftar_kata_data'])
        ? $template['daftar_kata_data']
        : [];
    $daftarTemplate = isset($template['template']) && is_array($template['template'])
        ? $template['template']
        : [];

    $teks = prefilter_normalisasi($pesan);
    $jumlahKata = prefilter_jumlah_kata($teks);

    $adaData = prefilter_muat_frasa_daftar($teks, $daftarKataData) || prefilter_ada_tahun($teks);

    $templateBalasan = prefilter_cocok_template($teks, $jumlahKata, $adaData, $daftarTemplate);
    if ($templateBalasan !== null) {
        return ['reply' => $templateBalasan, 'kategori' => 'template'];
    }

    $glosariumRaw = is_file($glosariumPath) ? @file_get_contents($glosariumPath) : false;
    $glosarium = $glosariumRaw !== false ? json_decode($glosariumRaw, true) : null;
    if (!is_array($glosarium)) {
        return null;
    }

    $daftarIstilah = isset($glosarium['istilah']) && is_array($glosarium['istilah'])
        ? $glosarium['istilah']
        : [];

    return prefilter_cocok_definisi($teks, $jumlahKata, $daftarIstilah);
}