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
    const sumber = typeof entri.sumber === 'string' ? entri.sumber.trim() : '';
    if (status !== 'approved' || definisi === '') {
      return null;
    }

    const label = typeof entri.istilah === 'string' && entri.istilah !== '' ? entri.istilah : sisa;
    let balasan = label + ': ' + definisi;
    if (sumber !== '') {
      balasan += '\nSumber: ' + sumber;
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
