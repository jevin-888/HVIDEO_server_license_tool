(function () {
  const invoke = window.__TAURI__?.invoke;
  const dialog = window.__TAURI__?.dialog;
  const fs = window.__TAURI__?.fs;
  const form = document.getElementById('license-form');
  const machineCode = document.getElementById('machine-code');
  const cloudEnabled = document.getElementById('cloud-update-enabled');
  const cloudExpires = document.getElementById('cloud-update-expires');
  const cloudQuickButtons = document.querySelectorAll('#cloud-quick-dates button');
  const cloudDateHint = document.getElementById('cloud-date-hint');
  let cloudPresetHint = '';
  const expiresDate = document.getElementById('expires-date');
  const permanentExpiryDisplay = document.getElementById('permanent-expiry-display');
  const issuedAtDisplay = document.getElementById('issued-at-display');
  const periodExpiryNote = document.getElementById('period-expiry-note');
  const message = document.getElementById('message');
  const generateButton = document.getElementById('generate-button');
  const archiveList = document.getElementById('archive-list');
  const archiveEmpty = document.getElementById('archive-empty');
  const archiveEmptyTitle = archiveEmpty.querySelector('strong');
  const archiveEmptyDescription = archiveEmpty.querySelector('span');
  const archiveCount = document.getElementById('archive-count');
  const archiveSearchInput = document.getElementById('archive-search-input');
  const archiveModal = document.getElementById('archive-modal');
  const archiveHistory = document.getElementById('archive-history');
  const archiveHistoryCount = document.getElementById('archive-history-count');
  const detailStatusBox = document.getElementById('detail-status-box');
  const renewLicenseButton = document.getElementById('renew-license-button');
  const newLicenseButton = document.getElementById('new-license-button');
  const fields = {
    venue: document.getElementById('venue-name'),
    contact: document.getElementById('contact'),
    phone: document.getElementById('phone'),
    address: document.getElementById('address'),
    limit: document.getElementById('terminal-limit')
  };
  const details = {
    venue: document.getElementById('detail-venue'),
    machine: document.getElementById('detail-machine'),
    contact: document.getElementById('detail-contact'),
    phone: document.getElementById('detail-phone'),
    address: document.getElementById('detail-address'),
    limit: document.getElementById('detail-limit'),
    period: document.getElementById('detail-period'),
    issued: document.getElementById('detail-issued'),
    expires: document.getElementById('detail-expires'),
    licenseId: document.getElementById('detail-license-id'),
    filePath: document.getElementById('detail-file-path'),
    status: document.getElementById('detail-status'),
    statusHint: document.getElementById('detail-status-hint')
  };

  const moduleOptions = [['TV', 'TV'], ['投屏', '投屏'], ['霸屏', '霸屏'], ['fusion', '投影融合'], ['effects', '特效管理'], ['scene', '场景模板'], ['cave', 'CAVE校正'], ['stage', '舞台控制'], ['vod', 'VOD配置']];
  const layerOptions = [[1,'视频1'],[2,'视频2'],[3,'视频3'],[4,'视频4'],[10,'输入1'],[11,'输入2'],[21,'歌词'],[30,'弹幕'],[31,'投屏'],[40,'文本'],[41,'消息'],[50,'霸屏'],[60,'图片'],[70,'Logo'],[71,'二维码']];
  const defaultPlayerLicense = {
    modules: ['TV', '投屏', '霸屏', 'effects'],
    enabled_layers: [1, 21, 41, 60, 71],
    input_channel_count: 1,
    usage_mode: 'buyout'
  };
  function renderOptions(id, name, options, selectedValues) {
    const container = document.getElementById(id);
    options.forEach(function ([value, title]) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox'; input.name = name; input.value = String(value);
      input.defaultChecked = selectedValues.includes(value);
      label.append(input, document.createTextNode(name === 'enabled-layer' ? value + ' ' + title : title));
      container.appendChild(label);
    });
  }
  renderOptions('license-modules', 'module', moduleOptions, defaultPlayerLicense.modules);
  renderOptions('license-layers', 'enabled-layer', layerOptions, defaultPlayerLicense.enabled_layers);
  document.getElementById('input-channel-count').defaultValue = String(defaultPlayerLicense.input_channel_count);
  Array.from(document.getElementById('usage-mode').options).forEach(option => {
    option.defaultSelected = option.value === defaultPlayerLicense.usage_mode;
  });
  function readPlayerLicense() {
    return {
      modules: Array.from(document.querySelectorAll('input[name="module"]:checked'), node => node.value),
      enabled_layers: Array.from(document.querySelectorAll('input[name="enabled-layer"]:checked'), node => Number(node.value)),
      input_channel_count: Number(document.getElementById('input-channel-count').value),
      usage_mode: document.getElementById('usage-mode').value
    };
  }
  function loadPlayerLicense(license) {
    license = license ?? defaultPlayerLicense;
    document.querySelectorAll('input[name="module"]').forEach(node => { node.checked = !!license?.modules?.includes(node.value); });
    document.querySelectorAll('input[name="enabled-layer"]').forEach(node => { node.checked = !!license?.enabled_layers?.includes(Number(node.value)); });
    document.getElementById('input-channel-count').value = String(license?.input_channel_count ?? 0);
    document.getElementById('usage-mode').value = license?.usage_mode || 'buyout';
  }

  const DAY_MS = 86400000;
  const PERMANENT_LICENSE_SECONDS = 10 * 365 * 24 * 60 * 60;
  const PERMANENT_EXPIRY_YEARS = 100;
  let archiveServers = [];
  let archiveFilter = 'all';
  let selectedArchiveRecord = null;

  function pad(value) { return String(value).padStart(2, '0'); }
  function localDateTime(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
  }
  function displayDate(date) {
    return date.getFullYear() + '.' + pad(date.getMonth() + 1) + '.' + pad(date.getDate());
  }
  function displayTimestamp(timestamp) {
    const date = new Date(Number(timestamp) * 1000);
    return Number.isNaN(date.getTime()) ? '—' : localDateTime(date);
  }
  function dateInputValue(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }
  function parseExpiryDate() {
    if (!expiresDate.value) return null;
    const parts = expiresDate.value.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59);
  }
  function setMessage(text, error) {
    message.textContent = text || '';
    message.className = 'message ' + (error ? 'error' : 'success');
  }
  function calendarMonthsFromToday(months) {
    const date = new Date();
    const day = date.getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() + months);
    const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(day, lastDay));
    return date;
  }
  function clearCloudPreset() {
    cloudPresetHint = '';
    cloudQuickButtons.forEach(button => { button.classList.remove('active'); button.setAttribute('aria-pressed', 'false'); });
  }
  function setExpiry(date, clickedButton) {
    expiresDate.value = dateInputValue(date);
    clearCloudPreset();
    document.querySelectorAll('#server-quick-dates button').forEach(function (button) {
      button.classList.toggle('active', button === clickedButton);
    });
    updatePreview();
  }
  function initializeDates() {
    const now = new Date();
    issuedAtDisplay.textContent = localDateTime(now);
    setExpiry(calendarMonthsFromToday(12), document.querySelector('[data-years="1"]'));
  }
  function expiryTimestamp() {
    const expiry = parseExpiryDate();
    return expiry ? Math.floor(expiry.getTime() / 1000) : 0;
  }
  function isPermanentPeriod(issuedAt, expiresAt) {
    const issued = Number(issuedAt);
    const expires = Number(expiresAt);
    return Number.isFinite(issued)
      && Number.isFinite(expires)
      && expires > issued
      && expires - issued >= PERMANENT_LICENSE_SECONDS;
  }
  function isCurrentPeriodPermanent() {
    return isPermanentPeriod(Math.floor(Date.now() / 1000), expiryTimestamp());
  }
  function permanentExpiryDate() {
    const date = new Date();
    date.setFullYear(date.getFullYear() + PERMANENT_EXPIRY_YEARS);
    return date;
  }
  function durationLabel() {
    if (isCurrentPeriodPermanent()) return '永久';
    const active = document.querySelector('#server-quick-dates button.active');
    if (active) return active.textContent.trim();
    const expiry = parseExpiryDate();
    if (!expiry) return '未设置';
    const days = Math.max(1, Math.ceil((expiry.getTime() - Date.now()) / DAY_MS));
    return days >= 365 ? '约 ' + Math.round(days / 365) + ' 年' : days + ' 天';
  }
  function archivedDurationLabel(record) {
    if (isPermanentPeriod(record.issuedAt, record.expiresAt)) return '永久';
    const days = Math.max(1, Math.ceil((Number(record.expiresAt) - Number(record.issuedAt)) / 86400));
    if (days >= 365) return '约 ' + Math.round(days / 365) + ' 年';
    if (days >= 30) return '约 ' + Math.round(days / 30) + ' 个月';
    return days + ' 天';
  }
  function valueOrDash(input, fallback) {
    return input.value.trim() || fallback || '—';
  }
  function cloudGrantLabel(grant) {
    return grant?.enabled ? '到期：' + displayTimestamp(grant.expiresAt) : '未授权';
  }
  function updatePreview() {
    cloudExpires.disabled = !cloudEnabled.checked;
    cloudExpires.required = cloudEnabled.checked;
    cloudExpires.min = dateInputValue(new Date());
    cloudExpires.max = isCurrentPeriodPermanent() ? '' : expiresDate.value;
    cloudQuickButtons.forEach(button => {
      button.disabled = !cloudEnabled.checked || (button.hasAttribute('data-cloud-same') && (isCurrentPeriodPermanent() || !expiresDate.value));
      button.title = button.hasAttribute('data-cloud-same') && isCurrentPeriodPermanent() ? '服务器为永久授权，请为云端更新选择独立期限' : '';
    });
    cloudDateHint.textContent = !cloudEnabled.checked ? '勾选授权后，可快捷设置云端更新期限。'
      : cloudExpires.max && cloudExpires.value > cloudExpires.max ? '云端到期日期不能晚于服务器到期日期，请重新选择。'
      : cloudPresetHint || (isCurrentPeriodPermanent() ? '服务器为永久授权，云端更新仍使用独立到期日期。' : '从今天计算期限，最长不超过服务器到期日期。');
    document.getElementById('preview-cloud-update').textContent = cloudEnabled.checked ? '到期：' + (cloudExpires.value || '请选择日期') : '未授权';
    document.getElementById('preview-venue').textContent = valueOrDash(fields.venue, '未填写场所名称');
    document.getElementById('preview-machine').textContent = valueOrDash(machineCode, '等待输入服务器机器码');
    document.getElementById('preview-limit').textContent = (fields.limit.value || 0) + ' 点';
    document.getElementById('preview-duration').textContent = durationLabel();
    document.getElementById('preview-contact').textContent = valueOrDash(fields.contact);
    document.getElementById('preview-phone').textContent = valueOrDash(fields.phone);
    document.getElementById('preview-address').textContent = valueOrDash(fields.address);
    document.getElementById('preview-issued').textContent = displayDate(new Date());
    const expiry = parseExpiryDate();
    const permanent = isCurrentPeriodPermanent();
    expiresDate.hidden = permanent;
    if (permanentExpiryDisplay) permanentExpiryDisplay.hidden = !permanent;
    document.getElementById('preview-expires').textContent = permanent ? '永久' : (expiry ? displayDate(expiry) : '—');
    if (periodExpiryNote) {
      periodExpiryNote.textContent = permanent ? '永久有效' : '到期日 23:59:59 自动失效';
    }
  }

  function archiveRecordStatus(record) {
    if (isPermanentPeriod(record.issuedAt, record.expiresAt)) {
      return { key: 'active', label: '永久', hint: '永久有效' };
    }
    const remaining = Number(record.expiresAt) * 1000 - Date.now();
    const days = Math.max(1, Math.ceil(Math.abs(remaining) / DAY_MS));
    if (remaining < 0) {
      return { key: 'expired', label: '已到期', hint: '已过期 ' + days + ' 天' };
    }
    if (remaining <= 30 * DAY_MS) {
      return { key: 'expiring', label: '即将到期', hint: '剩余 ' + days + ' 天' };
    }
    return { key: 'active', label: '有效', hint: '剩余 ' + days + ' 天' };
  }

  function recordMatchesSearch(record, keyword) {
    if (!keyword) return true;
    return [record.venueName, record.machineCode, record.contact, record.phone, record.address, record.licenseId]
      .some(function (value) { return String(value || '').toLowerCase().includes(keyword); });
  }

  function serverArchiveKey(record) {
    return String(record.machineCode || '').trim().toUpperCase() || record.licenseId;
  }

  function groupArchiveRecords(records) {
    const servers = new Map();
    // The store preserves insertion order for equal timestamps; the last save wins ties.
    const newestFirst = records.slice().reverse().sort((left, right) =>
      Number(right.archivedAt || right.issuedAt) - Number(left.archivedAt || left.issuedAt) ||
      Number(right.issuedAt) - Number(left.issuedAt));
    newestFirst.forEach(function (record) {
      const key = serverArchiveKey(record);
      if (!servers.has(key)) servers.set(key, { key: key, records: [] });
      servers.get(key).records.push(record);
    });
    return Array.from(servers.values());
  }

  function createArchiveItem(server) {
    const record = server.records[0];
    const status = archiveRecordStatus(record);
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'archive-item ' + status.key;
    if (selectedArchiveRecord && serverArchiveKey(selectedArchiveRecord) === server.key) {
      item.classList.add('selected');
    }
    item.title = (record.venueName || '未命名场所') + ' · ' + status.label + ' · 授权 ' + server.records.length + ' 次';

    const avatar = document.createElement('span');
    avatar.className = 'archive-avatar';
    avatar.textContent = String(record.venueName || '服').trim().slice(0, 1) || '服';

    const main = document.createElement('span');
    main.className = 'archive-item-main';
    const venue = document.createElement('strong');
    venue.textContent = record.venueName || '未命名场所';
    const machine = document.createElement('span');
    machine.textContent = record.machineCode || '无机器码';
    const historyCount = document.createElement('small');
    historyCount.className = 'archive-item-history-count';
    historyCount.textContent = '授权 ' + server.records.length + ' 次';
    main.append(venue, machine, historyCount);

    const statusElement = document.createElement('span');
    statusElement.className = 'archive-item-status';
    const dot = document.createElement('span');
    const label = document.createElement('small');
    label.textContent = status.label;
    statusElement.append(dot, label);

    item.append(avatar, main, statusElement);
    item.addEventListener('click', function () { openArchiveRecord(record); });
    return item;
  }

  function renderArchiveRecords() {
    const keyword = archiveSearchInput.value.trim().toLowerCase();
    const filtered = archiveServers.filter(function (server) {
      const status = archiveRecordStatus(server.records[0]);
      const statusMatches = archiveFilter === 'all' ||
        (archiveFilter === 'active' && status.key !== 'expired') ||
        (archiveFilter === 'expired' && status.key === 'expired');
      return statusMatches && server.records.some(record => recordMatchesSearch(record, keyword));
    });

    archiveCount.textContent = archiveServers.length + ' 台服务器';
    archiveList.replaceChildren();
    filtered.forEach(function (server) { archiveList.appendChild(createArchiveItem(server)); });
    archiveList.hidden = filtered.length === 0;
    archiveEmpty.classList.toggle('visible', filtered.length === 0);
    if (filtered.length === 0) {
      if (archiveServers.length === 0) {
        archiveEmptyTitle.textContent = '暂无授权档案';
        archiveEmptyDescription.textContent = '成功保存授权文件后，会自动记录在这里。';
      } else {
        archiveEmptyTitle.textContent = '没有匹配的档案';
        archiveEmptyDescription.textContent = '请调整搜索关键词或筛选条件。';
      }
    }
  }

  async function loadArchiveRecords() {
    if (!invoke) {
      archiveServers = [];
      renderArchiveRecords();
      return;
    }
    const records = await invoke('list_server_license_records');
    archiveServers = groupArchiveRecords(Array.isArray(records) ? records : []);
    if (selectedArchiveRecord) {
      const server = archiveServers.find(server => server.key === serverArchiveKey(selectedArchiveRecord));
      selectedArchiveRecord = server ? server.records[0] : null;
    }
    renderArchiveRecords();
  }

  function showArchiveLoadError(error) {
    archiveList.hidden = true;
    archiveEmpty.classList.add('visible');
    archiveEmptyTitle.textContent = '档案读取失败';
    archiveEmptyDescription.textContent = String(error);
  }

  function renderArchiveHistory(record) {
    const server = archiveServers.find(server => server.key === serverArchiveKey(record));
    const records = server ? server.records : [record];
    archiveHistoryCount.textContent = records.length + ' 次签发';
    const scrollTop = archiveHistory.scrollTop;
    archiveHistory.replaceChildren();
    records.forEach(function (entry, index) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'archive-history-item';
      const selected = entry.licenseId === record.licenseId;
      item.classList.toggle('selected', selected);
      item.setAttribute('aria-pressed', String(selected));
      const heading = document.createElement('strong');
      heading.textContent = displayTimestamp(entry.issuedAt);
      const label = document.createElement('span');
      label.className = 'archive-history-label';
      label.textContent = index === 0 ? '最近一次' : '第 ' + (records.length - index) + ' 次';
      const summary = document.createElement('small');
      const expiry = isPermanentPeriod(entry.issuedAt, entry.expiresAt) ? '永久有效' : '到期 ' + displayTimestamp(entry.expiresAt);
      summary.textContent = Number(entry.terminalLimit || 0) + ' 点 · ' + expiry + ' · 云端更新' + cloudGrantLabel(entry.cloudUpdate);
      item.append(heading, label, summary);
      item.addEventListener('click', function () { showArchiveRecord(entry); });
      archiveHistory.appendChild(item);
    });
    archiveHistory.scrollTop = scrollTop;
  }

  function showArchiveRecord(record) {
    selectedArchiveRecord = record;
    document.getElementById('detail-cloud-update').textContent = cloudGrantLabel(record.cloudUpdate);
    renderArchiveHistory(record);
    const status = archiveRecordStatus(record);
    details.venue.textContent = record.venueName || '—';
    details.machine.textContent = record.machineCode || '—';
    details.contact.textContent = record.contact || '—';
    details.phone.textContent = record.phone || '—';
    details.address.textContent = record.address || '—';
    document.getElementById('detail-player-license').textContent = selectedArchiveRecord.license
      ? '模块：' + (selectedArchiveRecord.license.modules.join('、') || '无附加模块') + '；图层：' + selectedArchiveRecord.license.enabled_layers.join('、') + '；输入通道：' + (selectedArchiveRecord.license.input_channel_count || '不限') + '；模式：' + selectedArchiveRecord.license.usage_mode
      : '旧版档案未记录，请续签时选择授权范围';
    details.limit.textContent = Number(record.terminalLimit || 0) + ' 点';
    const permanent = isPermanentPeriod(record.issuedAt, record.expiresAt);
    details.period.textContent = archivedDurationLabel(record);
    details.issued.textContent = displayTimestamp(record.issuedAt);
    details.expires.textContent = permanent ? '永久' : displayTimestamp(record.expiresAt);
    details.licenseId.textContent = record.licenseId || '—';
    details.filePath.textContent = record.filePath || '—';
    details.status.textContent = status.label;
    details.statusHint.textContent = status.hint;
    detailStatusBox.classList.remove('active', 'expiring', 'expired');
    detailStatusBox.classList.add(status.key);
    renderArchiveRecords();
  }

  function openArchiveRecord(record) {
    archiveHistory.scrollTop = 0;
    showArchiveRecord(record);
    document.querySelector('.archive-dialog').scrollTop = 0;
    archiveModal.classList.add('open');
    archiveModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
  }

  function closeArchiveModal() {
    archiveModal.classList.remove('open');
    archiveModal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
  }

  function loadRecordForRenewal() {
    if (!selectedArchiveRecord) return;
    machineCode.value = selectedArchiveRecord.machineCode || '';
    fields.venue.value = selectedArchiveRecord.venueName || '';
    fields.contact.value = selectedArchiveRecord.contact || '';
    fields.phone.value = selectedArchiveRecord.phone || '';
    fields.address.value = selectedArchiveRecord.address || '';
    fields.limit.value = String(selectedArchiveRecord.terminalLimit || 20);
    loadPlayerLicense(selectedArchiveRecord.license);
    clearCloudPreset();
    cloudEnabled.checked = Boolean(selectedArchiveRecord.cloudUpdate?.enabled);
    const cloudDate = selectedArchiveRecord.cloudUpdate?.expiresAt;
    if (cloudDate) {
      const date = new Date(cloudDate * 1000);
      cloudExpires.value = [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
    } else cloudExpires.value = '';
    updatePreview();
    const permanent = isPermanentPeriod(selectedArchiveRecord.issuedAt, selectedArchiveRecord.expiresAt);
    if (permanent) {
      setExpiry(permanentExpiryDate(), document.querySelector('[data-permanent="true"]'));
    } else {
      initializeDates();
    }
    closeArchiveModal();
    setMessage(permanent
      ? '已载入永久授权档案资料，续签仍保持永久授权。'
      : '已载入授权档案资料，到期日期已重设为一年后，请确认后续签。', false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(function () { fields.venue.focus(); }, 180);
  }

  document.querySelectorAll('#server-quick-dates button').forEach(function (button) {
    button.addEventListener('click', function () {
      const date = button.dataset.permanent === 'true' ? permanentExpiryDate()
        : calendarMonthsFromToday(Number(button.dataset.months || 0) + Number(button.dataset.years || 0) * 12);
      setExpiry(date, button);
    });
  });

  cloudQuickButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      if (!cloudEnabled.checked || button.disabled) return;
      clearCloudPreset();
      const date = button.hasAttribute('data-cloud-same') ? expiresDate.value
        : dateInputValue(calendarMonthsFromToday(Number(button.dataset.cloudMonths)));
      const capped = !isCurrentPeriodPermanent() && expiresDate.value && date > expiresDate.value;
      cloudExpires.value = capped ? expiresDate.value : date;
      if (capped) cloudPresetHint = '已按服务器授权期限设置为 ' + expiresDate.value + '。';
      else { button.classList.add('active'); button.setAttribute('aria-pressed', 'true'); }
      updatePreview();
    });
  });
  for (const event of ['input', 'change']) cloudExpires.addEventListener(event, function () { clearCloudPreset(); updatePreview(); });
  cloudEnabled.addEventListener('change', function () { clearCloudPreset(); updatePreview(); });

  document.getElementById('paste-machine-code').addEventListener('click', async function () {
    try {
      machineCode.value = (await navigator.clipboard.readText()).trim().toUpperCase();
      updatePreview();
      setMessage('机器码已从剪贴板粘贴。', false);
    } catch (error) {
      setMessage('无法读取剪贴板，请手动粘贴：' + error, true);
    }
  });

  machineCode.addEventListener('input', function () {
    machineCode.value = machineCode.value.toUpperCase().replace(/[^0-9A-F-]/g, '');
    updatePreview();
  });
  expiresDate.addEventListener('change', function () {
    clearCloudPreset();
    document.querySelectorAll('#server-quick-dates button').forEach(function (button) { button.classList.remove('active'); });
    updatePreview();
  });
  Object.values(fields).forEach(function (field) { field.addEventListener('input', updatePreview); });

  archiveSearchInput.addEventListener('input', renderArchiveRecords);
  document.querySelectorAll('[data-archive-filter]').forEach(function (button) {
    button.addEventListener('click', function () {
      archiveFilter = button.dataset.archiveFilter;
      document.querySelectorAll('[data-archive-filter]').forEach(function (candidate) {
        const active = candidate === button;
        candidate.classList.toggle('active', active);
        candidate.setAttribute('aria-selected', String(active));
      });
      renderArchiveRecords();
    });
  });
  document.querySelectorAll('[data-close-archive-modal]').forEach(function (button) {
    button.addEventListener('click', closeArchiveModal);
  });
  renewLicenseButton.addEventListener('click', loadRecordForRenewal);
  newLicenseButton.addEventListener('click', function () {
    selectedArchiveRecord = null;
    closeArchiveModal();
    form.reset();
    renderArchiveRecords();
    setTimeout(function () { machineCode.focus(); }, 0);
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && archiveModal.classList.contains('open')) closeArchiveModal();
  });

  form.addEventListener('reset', function () {
    setTimeout(function () {
      fields.limit.value = '20';
      initializeDates();
      setMessage('', false);
      updatePreview();
    }, 0);
  });

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = expiryTimestamp();
    if (expiresAt <= now) {
      setMessage('到期日期必须晚于当前时间。', true);
      return;
    }
    if (!invoke || !dialog || !fs) {
      setMessage('当前为页面预览模式，请在授权工具应用中生成文件。', true);
      return;
    }
    const input = {
      machineCode: machineCode.value.trim(),
      issuedAt: now,
      expiresAt: expiresAt,
      venueName: fields.venue.value.trim(),
      contact: fields.contact.value.trim(),
      phone: fields.phone.value.trim(),
      address: fields.address.value.trim(),
      terminalLimit: Number(fields.limit.value),
      cloudUpdate: cloudEnabled.checked ? {enabled:true, expiresAt: Math.floor(new Date(cloudExpires.value + 'T23:59:59').getTime()/1000)} : null,
      license: readPlayerLicense()
    };
    if (input.cloudUpdate && (!Number.isFinite(input.cloudUpdate.expiresAt) || input.cloudUpdate.expiresAt <= now || (!isCurrentPeriodPermanent() && input.cloudUpdate.expiresAt > expiresAt))) {
      setMessage('请选择有效的云端更新到期日期，且不能超过服务器授权期限。', true);
      return;
    }
    if (!input.license.enabled_layers.length) {
      setMessage('请至少选择一个播放器授权图层。', true);
      return;
    }
    generateButton.disabled = true;
    setMessage('正在签名并生成授权文件…', false);
    try {
      const result = await invoke('generate_server_license', { input: input });
      const path = await dialog.save({
        defaultPath: result.fileName || 'server.lic',
        filters: [{ name: 'HVideo 服务器授权文件', extensions: ['lic'] }]
      });
      if (!path) {
        setMessage('已取消保存授权文件。', false);
        return;
      }
      try {
        await fs.writeTextFile(path, result.content);
      } catch (_) {
        await fs.writeTextFile({ path: path, contents: result.content });
      }

      try {
        await invoke('archive_server_license', {
          input: {
            licenseId: result.licenseId,
            machineCode: input.machineCode,
            issuedAt: input.issuedAt,
            expiresAt: input.expiresAt,
            venueName: input.venueName,
            contact: input.contact,
            phone: input.phone,
            address: input.address,
            terminalLimit: input.terminalLimit,
            license: input.license,
            cloudUpdate: input.cloudUpdate,
            filePath: String(path)
          }
        });
      } catch (archiveError) {
        setMessage('授权文件已保存，但档案记录失败：' + archiveError, true);
        return;
      }

      try {
        await loadArchiveRecords();
      } catch (refreshError) {
        setMessage('授权文件已保存且档案已记录，但列表刷新失败：' + refreshError, true);
        return;
      }
      setMessage('授权文件已保存：' + path + '（授权编号：' + result.licenseId + '）', false);
    } catch (error) {
      setMessage(String(error), true);
    } finally {
      generateButton.disabled = false;
    }
  });

  initializeDates();
  updatePreview();
  loadArchiveRecords().catch(showArchiveLoadError);
})();
