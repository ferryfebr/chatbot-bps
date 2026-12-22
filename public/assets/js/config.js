window.SAPA_CONFIG = {
  webhookUrl: '/api/chat-api',
  timeoutMs: 60000,
  storageKey: 'sista-chat-v1',
  historyTtlDays: 5,
  greeting: 'Halo! Saya SISTA, asisten statistik BPS Kabupaten Banggai. Ada data atau layanan yang bisa saya bantu?',
  quickPrompts: [
    {
      label: 'Penduduk',
      hint: 'Jumlah & sebaran',
      prompt: 'Berapa jumlah penduduk Kabupaten Banggai tahun terbaru?',
      icon: 'users'
    },
    {
      label: 'Kemiskinan',
      hint: 'Garis kemiskinan',
      prompt: 'Bagaimana kondisi kemiskinan Kabupaten Banggai terbaru?',
      icon: 'heart'
    },
    {
      label: 'IPM (Indeks Pembangunan Manusia)',
      hint: 'Pembangunan manusia',
      prompt: 'Berapa IPM Kabupaten Banggai terbaru?',
      icon: 'award'
    },
    {
      label: 'Inflasi',
      hint: 'Indikator bulanan',
      prompt: 'Berapa inflasi M-to-M Kabupaten Banggai terbaru?',
      icon: 'trend'
    },
    {
      label: 'PDRB (Produk Domestik Regional Bruto)',
      hint: 'Ekonomi wilayah',
      prompt: 'Berapa PDRB Kabupaten Banggai terbaru?',
      icon: 'chart'
    },
    {
      label: 'TPT (Tingkat Pengangguran Terbuka)',
      hint: 'Tingkat pengangguran',
      prompt: 'Berapa tingkat pengangguran terbuka (TPT) Kabupaten Banggai terbaru?',
      icon: 'briefcase'
    }
  ]
};
