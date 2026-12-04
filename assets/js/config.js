window.SAPA_CONFIG = {
  webhookUrl: 'http://localhost:5678/webhook/sapa-bps',
  timeoutMs: 60000,
  storageKey: 'sista-chat-v1',
  greeting: 'Halo! Saya SISTA, asisten statistik BPS Kabupaten Banggai. Ada data atau layanan yang bisa saya bantu?',
  quickPrompts: [
    {
      label: 'Cari data penduduk',
      hint: 'Jumlah & sebaran',
      prompt: 'Berapa jumlah penduduk Kabupaten Banggai tahun terbaru?',
      icon: 'users'
    },
    {
      label: 'Inflasi Banggai',
      hint: 'Indikator bulanan',
      prompt: 'Berapa inflasi Kabupaten Banggai terbaru?',
      icon: 'trend'
    },
    {
      label: 'Kemiskinan',
      hint: 'Garis kemiskinan',
      prompt: 'Bagaimana kondisi kemiskinan Kabupaten Banggai terbaru?',
      icon: 'heart'
    },
    {
      label: 'PDRB',
      hint: 'Ekonomi wilayah',
      prompt: 'Berapa PDRB Kabupaten Banggai terbaru?',
      icon: 'chart'
    }
  ]
};
