(() => {
  'use strict';

  const SAMPLE_RESUME = `# 学生个人简历（虚构示例）

> 本文件为测试用虚构资料，人物、电话、邮箱、地址均为示例。

## 基本资料

- 中文姓名：陈小美
- 英文姓名：Chan Siu Mei
- 性别：女
- 出生日期：2015-03-18
- 国籍：中国

## 联系方式

- 家长邮箱：chan.siumei@example.com
- 联络电话：+852 6123 4567
- 住址：Flat 8B, 12 Example Road, Kowloon Tong, Kowloon

## 现读学校

- 学校：St. Example Primary School
- 年级：Primary 5

## 家庭

- 父亲：陈大文
- 母亲：李美芬
`;

  const PROFILE_FIELDS = [
    { key: 'studentNameZh', label: '学生中文姓名', hint: 'Student Name (Chinese)' },
    { key: 'surnameEn', label: '英文姓', hint: 'Surname' },
    { key: 'givenNameEn', label: '英文名', hint: 'Given Name' },
    { key: 'gender', label: '性别', hint: 'Female / Male' },
    { key: 'dateOfBirth', label: '出生日期', hint: 'YYYY-MM-DD' },
    { key: 'nationality', label: '国籍', hint: 'Nationality' },
    { key: 'email', label: '邮箱', hint: 'Email' },
    { key: 'phone', label: '联络电话', hint: 'Contact Telephone' },
    { key: 'address', label: '住址', hint: 'Home Address' },
    { key: 'currentSchool', label: '现读学校', hint: 'Current School' },
    { key: 'currentGrade', label: '年级', hint: 'Current Grade' },
    { key: 'fatherNameZh', label: '父亲姓名', hint: 'Father' },
    { key: 'motherNameZh', label: '母亲姓名', hint: 'Mother' },
  ];

  const KEY_RULES = [
    { keys: ['中文姓名', '学生中文姓名'], key: 'studentNameZh', confidence: 0.98 },
    {
      keys: ['性别'],
      key: 'gender',
      confidence: 0.98,
      transform: (value) => (value === '女' ? 'Female' : value === '男' ? 'Male' : value),
    },
    { keys: ['出生日期'], key: 'dateOfBirth', confidence: 0.98 },
    {
      keys: ['国籍'],
      key: 'nationality',
      confidence: 0.95,
      transform: (value) => (value === '中国' ? 'Chinese' : value),
    },
    { keys: ['家长邮箱', '邮箱', '电邮'], key: 'email', confidence: 0.98 },
    { keys: ['联络电话', '联系电话', '电话'], key: 'phone', confidence: 0.95 },
    { keys: ['住址', '地址'], key: 'address', confidence: 0.78 },
    { keys: ['现读学校', '学校'], key: 'currentSchool', confidence: 0.95 },
    { keys: ['年级'], key: 'currentGrade', confidence: 0.92 },
    { keys: ['父亲', '父亲姓名'], key: 'fatherNameZh', confidence: 0.96 },
    { keys: ['母亲', '母亲姓名'], key: 'motherNameZh', confidence: 0.96 },
  ];

  const MATCH_RULES = [
    { key: 'studentNameZh', pattern: /student name.*chinese|中文姓名/i },
    { key: 'surnameEn', pattern: /^surname\b/i },
    { key: 'givenNameEn', pattern: /^given name\b/i },
    { key: 'dateOfBirth', pattern: /date of birth/i },
    { key: 'gender', pattern: /^gender$/i },
    { key: 'email', pattern: /^email\b/i },
    { key: 'phone', pattern: /^contact telephone\b/i },
    { key: 'address', pattern: /home address/i },
    { key: 'currentSchool', pattern: /current school/i },
  ];

  const CANDIDATE_RULES = [
    {
      pattern: /name as shown on hkid/i,
      value: (values) => [values.surnameEn, values.givenNameEn].filter(Boolean).join(' '),
    },
    {
      pattern: /home telephone/i,
      value: (values) => values.phone || '',
    },
  ];

  const state = {
    profile: new Map(),
    fillRun: null,
  };

  let scanResults = [];
  let selected = new Set();
  let panelMode = 'preview';
  let lastFillCount = 0;
  let toastTimer = null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
  }

  /* ---------- Navigation ---------- */

  function setStepper(step) {
    $$('#stepper li').forEach((item) => {
      const n = Number(item.dataset.step);
      item.classList.toggle('active', n === step);
      item.classList.toggle('done', n < step);
    });
  }

  function showView(viewId) {
    $$('.view').forEach((view) => view.classList.toggle('active', view.id === viewId));
    const inApply = viewId === 'view-apply';
    $('#plugin-fab').hidden = !inApply;
    if (!inApply) $('#plugin-panel').hidden = true;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- Resume parsing (demo rules) ---------- */

  function parseResumeText(text) {
    const found = new Map();

    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      const match = line.match(/^[-*]?\s*([^：:]{1,20})[：:]\s*(.+)$/);
      if (!match) continue;

      const keyText = match[1].trim();
      const value = match[2].trim();
      const source = line.replace(/^[-*]\s*/, '');
      if (!value) continue;

      if (keyText.includes('英文姓名')) {
        const tokens = value.split(/\s+/).filter(Boolean);
        if (tokens.length >= 2 && !found.has('surnameEn')) {
          found.set('surnameEn', { value: tokens[0], confidence: 0.95, source });
          found.set('givenNameEn', { value: tokens.slice(1).join(' '), confidence: 0.93, source });
        }
        continue;
      }

      const rule = KEY_RULES.find((r) => r.keys.includes(keyText));
      if (!rule || found.has(rule.key)) continue;

      found.set(rule.key, {
        value: rule.transform ? rule.transform(value) : value,
        confidence: rule.confidence,
        source,
      });
    }

    const profile = new Map();
    for (const def of PROFILE_FIELDS) {
      const hit = found.get(def.key);
      if (hit && hit.value) {
        profile.set(def.key, {
          value: hit.value,
          confidence: hit.confidence,
          status: hit.confidence >= 0.9 ? 'ok' : 'needs_review',
          source: hit.source,
        });
      } else {
        profile.set(def.key, { value: '', confidence: 0, status: 'unrecognized', source: '' });
      }
    }
    return profile;
  }

  async function runParsing(text) {
    const overlay = $('#parsing');
    const status = $('#parsing-status');
    overlay.hidden = false;

    for (const step of ['正在读取简历…', '正在抽取文本…', '正在识别字段…', '正在校验格式…']) {
      status.textContent = step;
      await sleep(420);
    }

    state.profile = parseResumeText(text);
    state.fillRun = null;
    overlay.hidden = true;
    renderReview();
    showView('view-review');
    setStepper(2);
  }

  function handleFile(file) {
    if (!file) return;
    const name = (file.name || '').toLowerCase();
    if (!name.endsWith('.txt') && !name.endsWith('.md')) {
      showToast('原型仅支持 .txt / .md 文本简历，请选择文本文件');
      return;
    }
    file.text().then(runParsing).catch(() => showToast('读取文件失败，请重试'));
  }

  /* ---------- Step 2: review ---------- */

  function badgeMeta(status, confidence) {
    if (status === 'ok') return { cls: 'badge-good', text: `高置信度 ${Math.round(confidence * 100)}%` };
    if (status === 'needs_review') return { cls: 'badge-warn', text: `待确认 ${Math.round(confidence * 100)}%` };
    return { cls: 'badge-muted', text: '未识别' };
  }

  function renderReview() {
    const grid = $('#fields-grid');
    grid.innerHTML = PROFILE_FIELDS.map((def) => {
      const field = state.profile.get(def.key);
      const badge = badgeMeta(field.status, field.confidence);
      const source = field.source ? `来源：${escapeHtml(field.source)}` : '简历中未找到该字段';
      return `
        <label class="field-card status-${field.status}" data-key="${def.key}">
          <span class="field-top">
            <span class="field-name">${escapeHtml(def.label)}<span class="field-hint">${escapeHtml(def.hint)}</span></span>
            <span class="badge ${badge.cls}" data-role="badge">${badge.text}</span>
          </span>
          <input class="field-input" type="text" data-key="${def.key}" value="${escapeHtml(field.value)}" placeholder="未识别，可手动补充" autocomplete="off">
          <span class="field-source" data-role="source">${source}</span>
        </label>`;
    }).join('');
    updateReviewSummary();
  }

  function updateReviewSummary() {
    const values = [...state.profile.values()];
    const recognized = values.filter((f) => f.value !== '').length;
    const pending = values.filter((f) => f.status === 'needs_review').length;
    const summary = $('#review-summary');
    if (recognized === 0) {
      summary.textContent = '没有识别到字段。请检查简历是否为“字段：值”格式，或手动填写后继续。';
      return;
    }
    summary.textContent = pending > 0
      ? `已识别 ${recognized} 个字段，其中 ${pending} 个待确认，请核对后继续。`
      : `已识别 ${recognized} 个字段，全部已确认。`;
  }

  /* ---------- Page scanning (demo rules) ---------- */

  function normalizeText(value) {
    return (value || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
  }

  function labelFor(control) {
    if (control.id) {
      const forLabel = document.querySelector(`label[for="${control.id}"]`);
      if (forLabel) {
        const text = normalizeText(forLabel.textContent);
        if (text) return { label: text, strength: 'strong' };
      }
    }
    const wrapping = control.closest('label');
    if (wrapping) {
      const text = normalizeText(wrapping.textContent);
      if (text) return { label: text, strength: 'strong' };
    }
    const aria = normalizeText(control.getAttribute('aria-label'));
    if (aria) return { label: aria, strength: 'strong' };
    const labelledBy = normalizeText(control.getAttribute('aria-labelledby'));
    if (labelledBy) {
      const text = normalizeText(labelledBy.split(' ')
        .map((id) => document.getElementById(id)?.textContent || '')
        .join(' '));
      if (text) return { label: text, strength: 'strong' };
    }
    const placeholder = normalizeText(control.getAttribute('placeholder'));
    if (placeholder) return { label: placeholder, strength: 'weak' };
    const title = normalizeText(control.getAttribute('title'));
    if (title) return { label: title, strength: 'weak' };
    const fallback = normalizeText(control.getAttribute('name') || control.id || '');
    if (fallback) return { label: fallback, strength: 'weak' };
    return { label: null, strength: 'none' };
  }

  function scanForm() {
    const form = $('#application-form');
    const elements = $$('input, textarea, select', form);
    const fields = [];
    const radioGroups = new Map();
    const skippedKinds = ['hidden', 'submit', 'button', 'reset', 'file', 'password', 'image'];

    for (const el of elements) {
      const tag = el.tagName.toLowerCase();
      const kind = tag === 'input' ? (el.getAttribute('type') || 'text').toLowerCase() : tag;
      if (skippedKinds.includes(kind)) continue;

      if (kind === 'radio') {
        if (!radioGroups.has(el.name)) {
          const fieldset = el.closest('fieldset');
          const legend = fieldset ? normalizeText(fieldset.querySelector('legend')?.textContent) : '';
          const info = legend ? { label: legend, strength: 'strong' } : labelFor(el);
          const field = {
            kind: 'radio',
            name: el.name,
            label: info.label,
            labelStrength: info.strength,
            elements: [],
            options: [],
          };
          radioGroups.set(el.name, field);
          fields.push(field);
        }
        const field = radioGroups.get(el.name);
        field.elements.push(el);
        field.options.push({ value: el.value, label: labelFor(el).label || el.value });
        continue;
      }

      const info = labelFor(el);
      fields.push({
        kind,
        name: el.name || '',
        label: info.label,
        labelStrength: info.strength,
        element: el,
      });
    }
    return fields;
  }

  function profileValues() {
    const values = {};
    for (const [key, field] of state.profile) values[key] = field.value.trim();
    return values;
  }

  function analyzeForm() {
    const fields = scanForm();
    const values = profileValues();

    return fields.map((field) => {
      if (field.labelStrength === 'none' || !field.label) {
        return { field, status: 'skipped', note: '无法识别字段标签' };
      }

      const rule = MATCH_RULES.find((r) => r.pattern.test(field.label));
      if (rule) {
        const value = values[rule.key] || '';
        if (!value) return { field, status: 'unmatched', note: '档案中该字段为空' };
        if (field.kind === 'radio') {
          const target = field.options.find((o) =>
            o.value.toLowerCase() === value.toLowerCase() || o.label.toLowerCase() === value.toLowerCase());
          if (!target) return { field, status: 'unmatched', note: '选项不匹配，请手动选择' };
          return { field, status: 'auto', value: target.value, displayValue: target.label };
        }
        if (field.kind === 'select') {
          const target = [...field.element.options]
            .find((o) => o.value === value || normalizeText(o.textContent).toLowerCase() === value.toLowerCase());
          if (!target) return { field, status: 'unmatched', note: '选项不匹配，请手动选择' };
          return { field, status: 'auto', value: target.value, displayValue: normalizeText(target.textContent) };
        }
        return { field, status: 'auto', value, displayValue: value };
      }

      const candidate = CANDIDATE_RULES.find((r) => r.pattern.test(field.label));
      if (candidate) {
        const value = candidate.value(values);
        if (!value) return { field, status: 'unmatched', note: '档案中缺少候选值' };
        if (field.kind === 'radio') {
          const target = field.options.find((o) =>
            o.value.toLowerCase() === value.toLowerCase() || o.label.toLowerCase() === value.toLowerCase());
          if (!target) return { field, status: 'unmatched', note: '选项不匹配，请手动选择' };
          return {
            field,
            status: 'confirm',
            value: target.value,
            displayValue: target.label,
            note: '建议值，勾选后填入',
          };
        }
        return {
          field,
          status: 'confirm',
          value,
          displayValue: value,
          note: '建议值，勾选后填入',
        };
      }

      return { field, status: 'unmatched', note: '未找到对应档案字段，请手动填写' };
    });
  }

  /* ---------- Filling + undo ---------- */

  function setNativeValue(element, value) {
    const proto = element.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(element, value);
    else element.value = value;
  }

  function flashField(element) {
    const wrapper = element.closest('.form-field') || element;
    wrapper.classList.remove('just-filled');
    void wrapper.offsetWidth;
    wrapper.classList.add('just-filled');
  }

  function fillFields(results) {
    const entries = [];
    for (const result of results) {
      const { field, value } = result;

      if (field.kind === 'radio') {
        const before = field.elements.find((el) => el.checked)?.value || '';
        const target = field.elements.find((el) => el.value === value);
        if (!target) continue;
        for (const el of field.elements) el.checked = el === target;
        target.dispatchEvent(new Event('change', { bubbles: true }));
        flashField(target);
        entries.push({ kind: 'radio', elements: field.elements, before, after: target.value });
        continue;
      }

      if (field.kind === 'select') {
        const element = field.element;
        const before = element.value;
        element.value = value;
        if (element.value !== value) continue;
        element.dispatchEvent(new Event('change', { bubbles: true }));
        flashField(element);
        entries.push({ kind: 'value', element, before, after: value });
        continue;
      }

      const element = field.element;
      const before = element.value;
      setNativeValue(element, value);
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      flashField(element);
      entries.push({ kind: 'value', element, before, after: value });
    }
    return entries;
  }

  function undoFill() {
    const run = state.fillRun;
    if (!run || run.length === 0) {
      showToast('没有可撤销的填入记录');
      return;
    }

    let skipped = 0;
    for (const entry of run) {
      if (entry.kind === 'radio') {
        const target = entry.elements.find((el) => el.value === entry.before);
        for (const el of entry.elements) el.checked = target ? el === target : false;
        if (target) target.dispatchEvent(new Event('change', { bubbles: true }));
        continue;
      }

      if (entry.element.value !== entry.after) {
        skipped += 1;
        continue;
      }

      if (entry.element.tagName === 'SELECT') {
        entry.element.value = entry.before;
        entry.element.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        setNativeValue(entry.element, entry.before);
        entry.element.dispatchEvent(new Event('input', { bubbles: true }));
        entry.element.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    state.fillRun = null;
    panelMode = 'preview';
    selected = new Set();
    scanResults.forEach((result, index) => {
      if (result.status === 'auto') selected.add(index);
    });
    renderPluginPanel();
    showToast(skipped > 0
      ? `已撤销，${skipped} 个字段在填入后被手动修改，已保留`
      : '已撤销上次填入');
  }

  /* ---------- Plugin panel ---------- */

  function rowTemplate(result, index) {
    const label = result.field.label || '未命名控件';

    if (result.status === 'auto' || result.status === 'confirm') {
      const isAuto = result.status === 'auto';
      const checked = selected.has(index) ? ' checked' : '';
      return `
        <label class="match-row ${result.status}">
          <input type="checkbox" data-row="${index}"${checked}>
          <span class="match-main">
            <span class="match-label">${escapeHtml(label)}</span>
            <span class="match-value">${escapeHtml(result.displayValue)}</span>
          </span>
          <span class="badge ${isAuto ? 'badge-good' : 'badge-warn'}">${isAuto ? '自动匹配' : '待确认'}</span>
        </label>`;
    }

    const badgeText = result.status === 'skipped' ? '跳过' : '未匹配';
    return `
      <div class="match-row ${result.status}">
        <span class="match-check-placeholder" aria-hidden="true"></span>
        <span class="match-main">
          <span class="match-label">${escapeHtml(label)}</span>
          <span class="match-note">${escapeHtml(result.note || '')}</span>
        </span>
        <span class="badge badge-muted">${badgeText}</span>
      </div>`;
  }

  function renderFillButton() {
    const btn = $('#fill-btn');
    if (!btn) return;
    const count = selected.size;
    btn.disabled = count === 0;
    btn.textContent = count === 0 ? '请勾选要填入的字段' : `填入所选字段（${count}）`;
  }

  function renderPluginPanel() {
    const panel = $('#plugin-panel');

    if (panelMode === 'filled') {
      panel.innerHTML = `
        <div class="panel-head">
          <div class="panel-title">
            <span class="plugin-fab-mark small" aria-hidden="true">申</span>
            <div><strong>申请助手</strong><span class="panel-sub">填入完成</span></div>
          </div>
          <button id="plugin-close" class="panel-close" type="button" aria-label="关闭面板">×</button>
        </div>
        <div class="panel-success">
          <div class="success-icon" aria-hidden="true">✓</div>
          <div>
            <strong>已填入 ${lastFillCount} 个字段</strong>
            <p>请逐项核对表单，确认无误后自行点击提交。本工具不会自动提交申请。</p>
          </div>
        </div>
        <button id="undo-btn" class="btn btn-secondary btn-block" type="button">撤销上次填入</button>
        <button id="rescan-btn" class="btn btn-ghost btn-block" type="button">重新扫描表单</button>
      `;
      $('#plugin-close', panel)?.addEventListener('click', closePluginPanel);
      $('#undo-btn', panel)?.addEventListener('click', undoFill);
      $('#rescan-btn', panel)?.addEventListener('click', openPluginPanel);
      return;
    }

    const total = scanResults.length;
    const auto = scanResults.filter((r) => r.status === 'auto').length;
    const confirmCount = scanResults.filter((r) => r.status === 'confirm').length;
    const others = total - auto - confirmCount;

    panel.innerHTML = `
      <div class="panel-head">
        <div class="panel-title">
          <span class="plugin-fab-mark small" aria-hidden="true">申</span>
          <div><strong>申请助手</strong><span class="panel-sub">已扫描当前页面</span></div>
        </div>
        <button id="plugin-close" class="panel-close" type="button" aria-label="关闭面板">×</button>
      </div>
      <div class="panel-summary">
        <div class="stat"><b>${total}</b><span>识别字段</span></div>
        <div class="stat stat-good"><b>${auto}</b><span>自动匹配</span></div>
        <div class="stat stat-warn"><b>${confirmCount}</b><span>待确认</span></div>
        <div class="stat stat-muted"><b>${others}</b><span>未处理</span></div>
      </div>
      <div class="panel-list">${scanResults.map((result, index) => rowTemplate(result, index)).join('')}</div>
      <p class="panel-note">未匹配字段不会填写，请在表单中手动补充；勾选后可批量填入。</p>
      <button id="fill-btn" class="btn btn-primary btn-block" type="button"></button>
    `;

    $('#plugin-close', panel)?.addEventListener('click', closePluginPanel);
    $$('input[data-row]', panel).forEach((checkbox) => {
      checkbox.addEventListener('change', () => {
        const index = Number(checkbox.dataset.row);
        if (checkbox.checked) selected.add(index);
        else selected.delete(index);
        renderFillButton();
      });
    });
    $('#fill-btn', panel)?.addEventListener('click', handleFill);
    renderFillButton();
  }

  function openPluginPanel() {
    scanResults = analyzeForm();
    selected = new Set();
    scanResults.forEach((result, index) => {
      if (result.status === 'auto') selected.add(index);
    });
    panelMode = 'preview';
    $('#plugin-panel').hidden = false;
    renderPluginPanel();
    setStepper(4);
  }

  function closePluginPanel() {
    $('#plugin-panel').hidden = true;
    if ($('#view-apply').classList.contains('active')) setStepper(3);
  }

  function handleFill() {
    const chosen = [...selected].sort((a, b) => a - b)
      .map((index) => scanResults[index])
      .filter(Boolean);
    if (chosen.length === 0) return;

    const run = fillFields(chosen);
    state.fillRun = run;
    lastFillCount = run.length;
    panelMode = 'filled';
    renderPluginPanel();
    showToast(`已填入 ${run.length} 个字段，请核对后自行提交`);
  }

  /* ---------- Wiring ---------- */

  const dropzone = $('#dropzone');
  const fileInput = $('#resume-file');

  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    if (file) {
      handleFile(file);
      fileInput.value = '';
    }
  });

  ['dragenter', 'dragover'].forEach((type) => {
    dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      dropzone.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((type) => {
    dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      dropzone.classList.remove('dragover');
    });
  });
  dropzone.addEventListener('drop', (event) => {
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  $('#use-sample').addEventListener('click', () => runParsing(SAMPLE_RESUME));

  $('#show-sample').addEventListener('click', () => {
    const preview = $('#sample-preview');
    const button = $('#show-sample');
    const willShow = preview.hidden;
    preview.hidden = !willShow;
    preview.textContent = willShow ? SAMPLE_RESUME : '';
    button.textContent = willShow ? '收起示例简历内容' : '查看示例简历内容';
  });

  $('#reset-demo').addEventListener('click', () => window.location.reload());

  $('#back-to-upload').addEventListener('click', () => {
    showView('view-upload');
    setStepper(1);
  });

  $('#fields-grid').addEventListener('input', (event) => {
    const input = event.target.closest('.field-input');
    if (!input) return;
    const key = input.dataset.key;
    const field = state.profile.get(key);
    if (!field) return;
    field.value = input.value.trim() ? input.value : '';
    field.status = field.value ? 'ok' : 'unrecognized';
    field.confidence = field.value ? 1 : 0;

    const card = input.closest('.field-card');
    card.classList.remove('status-ok', 'status-needs_review', 'status-unrecognized');
    card.classList.add(`status-${field.status}`);

    const badge = $('[data-role="badge"]', card);
    if (field.status === 'ok') {
      badge.className = 'badge badge-good';
      badge.textContent = '已确认';
    } else {
      badge.className = 'badge badge-muted';
      badge.textContent = '未识别';
    }
    updateReviewSummary();
  });

  $('#to-apply').addEventListener('click', () => {
    showView('view-apply');
    setStepper(3);
  });

  $('#back-to-review').addEventListener('click', () => {
    renderReview();
    showView('view-review');
    setStepper(2);
  });

  $('#plugin-fab').addEventListener('click', () => {
    if ($('#plugin-panel').hidden) openPluginPanel();
    else closePluginPanel();
  });

  $('#application-form').addEventListener('submit', (event) => {
    event.preventDefault();
    showToast('演示页不会提交申请，请自行核对后提交');
  });
})();
