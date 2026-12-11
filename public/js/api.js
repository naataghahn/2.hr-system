window.callApi = async function callApi(action, ...args) {
  const response = await fetch(`/api/${encodeURIComponent(action)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ args })
  });
  if (!response.ok) {
    let msg = `HTTP ${response.status}`;
    try {
      const errData = await response.json();
      if (errData && errData.message) msg = errData.message;
    } catch (_) {}
    throw new Error(msg);
  }
  return await response.json();
};

window.loadHrSiteConfig = async function loadHrSiteConfig() {
  try {
    const res = await window.callApi('getSystemConfig');
    if (!res || !res.success || !res.config) return;
    const cfg = res.config;
    const sysTitle = cfg.SYSTEM_TITLE || 'ระบบบุคลากร (HR)';
    const schoolName = cfg.SCHOOL_NAME || 'โรงเรียนวัฒนศึกษา';
    document.title = `${sysTitle} - ${schoolName}`;

    const titleEl = document.getElementById('hr-login-title');
    const schoolEl = document.getElementById('hr-login-school');
    const headerTitleEl = document.getElementById('content-header-title');
    if (titleEl) titleEl.textContent = sysTitle;
    if (schoolEl) schoolEl.textContent = schoolName;
    if (headerTitleEl && headerTitleEl.dataset.default === 'true') {
      headerTitleEl.textContent = sysTitle;
    }

    if (cfg.LOGO) {
      const logoImg = document.getElementById('hr-login-logo');
      if (logoImg) {
        logoImg.src = cfg.LOGO;
        logoImg.classList.remove('hidden');
      }
      const logoIcon = document.getElementById('hr-login-logo-icon');
      if (logoIcon) logoIcon.classList.add('hidden');
      const fav = document.getElementById('site-favicon');
      if (fav) fav.href = cfg.LOGO;
    }

    if (cfg.SCHOOL_LAT) window.SYS_SCHOOL_LAT = parseFloat(cfg.SCHOOL_LAT);
    if (cfg.SCHOOL_LNG) window.SYS_SCHOOL_LNG = parseFloat(cfg.SCHOOL_LNG);
    if (cfg.ALLOWED_RADIUS) window.SYS_ALLOWED_RADIUS = parseFloat(cfg.ALLOWED_RADIUS);
  } catch (err) {
    console.warn('Could not load HR config:', err);
  }
};
