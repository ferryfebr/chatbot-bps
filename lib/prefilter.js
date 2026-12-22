'use strict';

function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalisasi(teks) {
  const lower = String(teks || '').toLowerCase();
  const replaced = lower.replace(/[^\p{L}\p{N}\s]+/gu, ' ');
  return replaced.replace(/\s+/gu, ' ').trim();
}

function jumlahKata(teks) {
  if (teks === '') {
    return 0;
  }
  return teks.split(' ').filter((part) => part !== '').length;
}

function adaFrasaUtuh(teks, frasa) {
  if (frasa === '') {
    return false;
  }
  return new RegExp('(^| )' + escapeRegex(frasa) + '( |$)', 'u').test(teks);
}

function muatFrasaDaftar(teks, daftar) {
  for (const frasa of daftar) {
    if (typeof frasa !== 'string' || frasa === '') {
      continue;
    }
    const norm = normalisasi(frasa);
    if (norm === '') {
      continue;
    }
    if (adaFrasaUtuh(teks, norm)) {
      return true;
    }
  }
  return false;
}

function adaTahun(teks) {
  return /\b20\d{2}\b/u.test(teks);
}

function teksTanpaData(teks) {
  const kata = ['berapa', 'jumlah', 'terbaru', 'terkini', 'tahun', 'bulan', 'persen'];
  for (const item of kata) {
    if (adaFrasaUtuh(teks, item)) {
      return false;
    }
  }
  return !adaTahun(teks);
}

function formatTahunList(tahun) {
  const list = Array.from(new Set(tahun.map(Number).filter((y) => y >= 2000 && y <= 2100))).sort((a, b) => a - b);
  if (!list.length) return '';
  const parts = [];
  let start = list[0];
  let prev = list[0];
  const flush = () => {
    if (prev - start >= 2) {
      parts.push(start + '\u2013' + prev);
    } else {
      for (let y = start; y <= prev; y += 1) parts.push(String(y));
    }
  };
  for (let i = 1; i <= list.length; i += 1) {
    const now = i < list.length ? list[i] : null;
    if (now !== null && now === prev + 1) {
      prev = now;
      continue;
    }
    flush();
    if (now !== null) {
      start = now;
      prev = now;
    }
  }
  return parts.join(', ');
}

function katalogDinamis() {
  try {
    const fs = require('fs');
    const path = require('path');
    const docs = [];
    ['statistik.json', 'statistik_manual.json'].forEach((name) => {
      let payload = null;
      try {
        payload = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', name), 'utf8'));
      } catch (error) {
        payload = null;
      }
      if (payload && Array.isArray(payload.documents)) {
        payload.documents.forEach((doc) => {
          if (doc && typeof doc === 'object' && doc.status !== 'draft') {
            docs.push(doc);
          }
        });
      }
    });
    if (!docs.length) return null;
    const labels = {
      inflasi: 'Inflasi',
      ipm: 'IPM',
      kemiskinan: 'Kemiskinan',
      kependudukan: 'Kependudukan',
      pengangguran: 'Pengangguran (TPT/TPAK)',
      pdrb: 'PDRB'
    };
    const topicYears = {};
    const globalYears = new Set();
    const macroYears = new Set();
    docs.forEach((doc) => {
      const id = String(doc.id || '');
      const titleLower = String(doc.title || '').toLowerCase();
      const isMacro = id.includes('indikator-makro') || titleLower.includes('indikator makro');
      const years = new Set();
      const sourceYears = Array.isArray(doc.primary_years) && doc.primary_years.length
        ? doc.primary_years
        : (Array.isArray(doc.years) ? doc.years : []);
      sourceYears.forEach((y) => {
        const num = Number(y);
        if (num >= 2000 && num <= 2100) years.add(num);
      });
      if (isMacro) {
        const text = String(doc.text || '');
        const matches = text.matchAll(/(20\d{2})\s*=\s*-?[\d.,]+/gu);
        let any = false;
        for (const match of matches) {
          macroYears.add(Number(match[1]));
          any = true;
        }
        if (!any) years.forEach((y) => macroYears.add(y));
        return;
      }
      const topic = String(doc.topik || '').trim();
      if (!topic || !years.size) return;
      if (!topicYears[topic]) topicYears[topic] = new Set();
      years.forEach((y) => {
        topicYears[topic].add(y);
        globalYears.add(y);
      });
    });
    macroYears.forEach((y) => globalYears.add(y));
    const topics = Object.keys(topicYears).sort((a, b) => {
      const order = ['inflasi', 'ipm', 'kemiskinan', 'kependudukan', 'pengangguran', 'pdrb'];
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
    });
    if (!topics.length && !macroYears.size) return null;
    const lines = ['Data yang tersedia di SISTA (BPS Kabupaten Banggai):'];
    topics.forEach((topic) => {
      lines.push('- ' + (labels[topic] || (topic.charAt(0).toUpperCase() + topic.slice(1))) + ': tahun ' + formatTahunList(Array.from(topicYears[topic])));
    });
    if (macroYears.size) {
      lines.push('- Indikator makro lain (Gini Ratio, P1/P2, TPAK, pertumbuhan ekonomi, jumlah penduduk, PDRB per kapita, UHH/HLS/RLS, dll.): tahun ' + formatTahunList(Array.from(macroYears)));
    }
    if (globalYears.size) {
      lines.push('Rentang tahun keseluruhan: ' + formatTahunList(Array.from(globalYears)) + '.');
    }
    lines.push('Contoh pertanyaan: "Berapa jumlah penduduk Kabupaten Banggai tahun terbaru?" atau "Apa itu P1?"');
    return lines.join('\n');
  } catch (error) {
    return null;
  }
}

function cocokTemplate(teks, jumlahKataTeks, adaData, daftarTemplate) {
  for (const tpl of daftarTemplate) {
    if (!tpl || typeof tpl !== 'object') {
      continue;
    }
    if (tpl.aktif === false) {
      continue;
    }
    if (tpl.status === 'draft') {
      continue;
    }
    const maks = tpl.maks_kata;
    if (typeof maks === 'number' && jumlahKataTeks > maks) {
      continue;
    }
    if (tpl.blok_jika_data === true && adaData) {
      continue;
    }

    const frasa = Array.isArray(tpl.frasa) ? tpl.frasa : [];
    let cocok = false;
    for (const item of frasa) {
      if (typeof item !== 'string' || item === '') {
        continue;
      }
      const norm = normalisasi(item);
      if (norm !== '' && adaFrasaUtuh(teks, norm)) {
        cocok = true;
        break;
      }
    }

    if (!cocok && typeof tpl.regex_kata_pertama === 'string' && tpl.regex_kata_pertama !== '') {
      const kataPertama = teks !== '' ? teks.split(' ')[0] : '';
      if (kataPertama !== '') {
        try {
          if (new RegExp(tpl.regex_kata_pertama, 'u').test(kataPertama)) {
            cocok = true;
          }
        } catch (error) {
          // pola regex tidak valid: lewati
        }
      }
    }

    if (cocok) {
      if (tpl.id === 'katalog') {
        const dinamis = katalogDinamis();
        if (dinamis) return dinamis;
      }
      let pilihan = [];
      if (typeof tpl.balasan === 'string' && tpl.balasan !== '') {
        pilihan = [tpl.balasan];
      } else if (Array.isArray(tpl.balasan)) {
        pilihan = tpl.balasan.filter((item) => typeof item === 'string' && item !== '');
      }
      if (pilihan.length) {
        const index = pilihan.length > 1 ? Math.floor(Math.random() * pilihan.length) : 0;
        return pilihan[index];
      }
    }
  }
  return null;
}

function cocokDefinisi(teks, jumlahKataTeks, daftarIstilah) {
  if (jumlahKataTeks > 12) {
    return null;
  }
  if (adaTahun(teks)) {
    return null;
  }

  const polaAwal = /^(apa itu|apa yang dimaksud dengan|apa yang dimaksud|apa maksud dari|apa maksud|definisi dari|definisi|pengertian dari|pengertian|arti dari|arti|jelaskan apa itu|jelaskan tentang|jelaskan|what is|define)\s+(.+)$/u;
  const polaAkhir = /^(.+?)\s+(?:itu\s+)?(?:apa|apakah|apa\s+ya|apa\s+sih|artinya(?:\s+apa)?|maksudnya(?:\s+apa)?|definisinya?)(?:\s+(?:ya|sih|dong|kak|min))?\s*$/u;
  const polaApa = /^(?:apa|apakah)\s+(.+)$/u;

  let sisa = '';
  let match = teks.match(polaAwal);
  if (match) {
    sisa = match[2].trim();
  } else {
    match = teks.match(polaAkhir);
    if (match) {
      sisa = match[1].trim();
    } else {
      match = teks.match(polaApa);
      if (match) {
        sisa = match[1].trim();
      }
    }
  }

  const akhiran = ['itu', 'ya', 'sih', 'dong', 'kak', 'min'];
  let berubah = true;
  while (berubah && sisa !== '') {
    berubah = false;
    for (const akh of akhiran) {
      if (new RegExp('(^| )' + escapeRegex(akh) + '$', 'u').test(sisa)) {
        sisa = sisa.replace(new RegExp('\\s+' + escapeRegex(akh) + '$', 'u'), '').trim();
        berubah = true;
      }
    }
  }

  for (const entri of daftarIstilah) {
    if (!entri || typeof entri !== 'object') {
      continue;
    }
    const istilah = typeof entri.istilah === 'string' ? normalisasi(entri.istilah) : '';
    const aliasList = Array.isArray(entri.alias) ? entri.alias : [];
    const kunciList = Array.isArray(entri.kata_kunci) ? entri.kata_kunci : [];

    let cocokIstilah = false;
    if (istilah !== '' && istilah === sisa) {
      cocokIstilah = true;
    }
    if (!cocokIstilah) {
      for (const alias of aliasList.concat(kunciList)) {
        if (typeof alias !== 'string' || alias === '') {
          continue;
        }
        if (normalisasi(alias) === sisa) {
          cocokIstilah = true;
          break;
        }
      }
    }
    if (!cocokIstilah) {
      for (const kunci of kunciList) {
        if (typeof kunci !== 'string' || kunci === '') {
          continue;
        }
        if (normalisasi(kunci) === teks) {
          cocokIstilah = true;
          break;
        }
      }
    }
    if (!cocokIstilah) {
      continue;
    }

    const status = typeof entri.status === 'string' ? entri.status : '';
    const definisi = typeof entri.definisi === 'string' ? entri.definisi.trim() : '';
    const contoh = typeof entri.contoh === 'string' ? entri.contoh.trim() : '';
    if (status !== 'approved' || definisi === '') {
      return null;
    }

    const label = typeof entri.istilah === 'string' && entri.istilah !== '' ? entri.istilah : sisa;
    let balasan = label + ': ' + definisi;
    if (contoh !== '') {
      balasan += '\nContoh mudah: ' + contoh;
    }
    return { reply: balasan, kategori: 'definisi' };
  }

  return null;
}

function prefilterCocok(pesan, data) {
  const teks = normalisasi(pesan);
  const jumlah = jumlahKata(teks);
  const daftarKataData = data && Array.isArray(data.daftarKataData) ? data.daftarKataData : [];
  const daftarTemplate = data && Array.isArray(data.templates) ? data.templates : [];
  const daftarIstilah = data && Array.isArray(data.istilah) ? data.istilah : [];

  const adaData = muatFrasaDaftar(teks, daftarKataData) || adaTahun(teks);

  const templateBalasan = cocokTemplate(teks, jumlah, adaData, daftarTemplate);
  if (templateBalasan !== null) {
    return { reply: templateBalasan, kategori: 'template' };
  }

  return cocokDefinisi(teks, jumlah, daftarIstilah);
}

module.exports = {
  normalisasi,
  jumlahKata,
  adaFrasaUtuh,
  muatFrasaDaftar,
  adaTahun,
  teksTanpaData,
  cocokTemplate,
  cocokDefinisi,
  prefilterCocok
};
