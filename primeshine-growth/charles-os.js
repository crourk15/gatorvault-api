(function () {
  const DEFAULT_URL = 'http://localhost:3000';
  const SERVICE_LABELS = {
    exterior: 'Exterior wash',
    interior: 'Interior detail',
    full: 'Full detail',
    monthly: 'Monthly maintenance',
    custom: 'Custom / quote',
  };

  function settings() {
    const s = PrimeStore.os.settings;
    if (!s.charlesOsUrl) s.charlesOsUrl = DEFAULT_URL;
    if (s.charlesOsEnabled == null) s.charlesOsEnabled = false;
    if (!s.charlesOsToken) s.charlesOsToken = '';
    return s;
  }

  function baseUrl() {
    return String(settings().charlesOsUrl || DEFAULT_URL).replace(/\/$/, '');
  }

  function requestedAt(job) {
    if (!job?.date) return '';
    const time = job.time ? String(job.time).slice(0, 5) : '09:00';
    return `${job.date}T${time}:00`;
  }

  function payload(job) {
    const client = job.clientId
      ? PrimeStore.os.clients.find((c) => c.id === job.clientId)
      : null;
    return {
      appJobId: job.id,
      name: job.name,
      phone: job.phone || client?.phone || '',
      address: client?.address || '',
      vehicle: job.vehicle || '',
      service: SERVICE_LABELS[job.service] || job.service || '',
      requestedAt: requestedAt(job),
      notes: job.notes || '',
      price: Number(job.price) || 0,
      source: 'owner_os',
    };
  }

  async function health() {
    const res = await fetch(`${baseUrl()}/api/health`);
    if (!res.ok) throw new Error(`Charles OS health ${res.status}`);
    return res.json();
  }

  async function sendJob(job) {
    if (!job?.id || !job.name) return { skipped: true, reason: 'incomplete' };
    if (!settings().charlesOsEnabled) return { skipped: true, reason: 'off' };
    const headers = { 'Content-Type': 'application/json' };
    const token = settings().charlesOsToken;
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl()}/api/intake/primeshine-app`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload(job)),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Charles OS ${res.status}`);
    }
    job.charlesOsIntakeId = data.intakeEventId || job.charlesOsIntakeId;
    job.charlesOsJobId = data.jobId || job.charlesOsJobId;
    job.charlesOsSyncedAt = new Date().toISOString();
    if (typeof PrimeStore.persist === 'function') PrimeStore.persist();
    return data;
  }

  window.CharlesOsBridge = { settings, health, sendJob, baseUrl };
})();
