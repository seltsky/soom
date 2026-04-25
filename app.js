(() => {
  'use strict';

  const STORAGE_KEY = 'soom_entries';
  const SETTINGS_KEY = 'soom_settings';
  const DEFAULT_SETTINGS = {
    vaultName: 'remotely-save',
    vaultPath: '일지/감정',
  };

  const state = {
    entries: {},
    settings: DEFAULT_SETTINGS,
    prompts: null,
    meditations: null,
  };

  const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  };

  const formatKoreanDate = (dateStr) => {
    const d = new Date(dateStr);
    const days = ['일','월','화','수','목','금','토'];
    return `${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일 (${days[d.getDay()]})`;
  };

  // Deterministic daily prompt selection — same date always picks same prompt
  const seedFromDate = (dateStr) => {
    let h = 0;
    for (const c of dateStr) h = (h * 31 + c.charCodeAt(0)) | 0;
    return Math.abs(h);
  };

  const loadData = async () => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      state.entries = stored ? JSON.parse(stored) : {};
    } catch { state.entries = {}; }

    try {
      const s = localStorage.getItem(SETTINGS_KEY);
      state.settings = s ? { ...DEFAULT_SETTINGS, ...JSON.parse(s) } : DEFAULT_SETTINGS;
    } catch { state.settings = DEFAULT_SETTINGS; }

    try {
      const [p, m] = await Promise.all([
        fetch('data/prompts.json').then(r => r.json()),
        fetch('data/meditations.json').then(r => r.json()),
      ]);
      state.prompts = p;
      state.meditations = m;
    } catch (e) {
      console.error('Failed to load prompts/meditations', e);
    }
  };

  const saveEntries = () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.entries));
  };
  const saveSettings = () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
  };

  const getTodayPrompt = () => {
    if (!state.prompts) return { main: '...', trail: '' };
    const seed = seedFromDate(todayStr());
    const main = state.prompts.prompts[seed % state.prompts.prompts.length];
    const trail = state.prompts.trailing_prompts[seed % state.prompts.trailing_prompts.length];
    return { main, trail };
  };

  const pickMeditation = (mood) => {
    if (!state.meditations) return null;
    let bucket;
    if (mood <= 4) bucket = 'low';
    else if (mood <= 7) bucket = 'mid';
    else bucket = 'high';
    const arr = state.meditations[bucket];
    const seed = seedFromDate(todayStr() + bucket);
    return arr[seed % arr.length];
  };

  // Render ---------------------------------------------------------

  const renderHeader = () => {
    document.getElementById('todayDate').textContent = formatKoreanDate(todayStr());
  };

  const renderToday = () => {
    const today = todayStr();
    const entry = state.entries[today];
    const promptEl = document.getElementById('todayPrompt');
    const trailEl = document.getElementById('todayPromptTrail');
    const p = getTodayPrompt();
    promptEl.textContent = p.main;
    trailEl.textContent = p.trail;

    const writeArea = document.getElementById('writeArea');
    const moodSlider = document.getElementById('moodSlider');
    const moodValue = document.getElementById('moodValue');
    const savedState = document.getElementById('savedState');
    const editBlock = document.querySelector('.write-block');
    const moodBlock = document.querySelector('.mood-block');
    const actions = document.querySelector('.actions');

    if (entry && entry.locked) {
      // Show saved state, hide inputs
      writeArea.value = entry.text;
      writeArea.disabled = true;
      moodSlider.value = entry.mood;
      moodSlider.disabled = true;
      moodValue.textContent = entry.mood;
      savedState.classList.remove('hidden');
      editBlock.style.opacity = '0.5';
      moodBlock.style.opacity = '0.5';
      actions.classList.add('hidden');
    } else {
      writeArea.disabled = false;
      moodSlider.disabled = false;
      editBlock.style.opacity = '1';
      moodBlock.style.opacity = '1';
      actions.classList.remove('hidden');
      savedState.classList.add('hidden');
      if (entry) {
        writeArea.value = entry.text || '';
        moodSlider.value = entry.mood || 5;
        moodValue.textContent = entry.mood || 5;
      }
    }
  };

  const renderArchive = () => {
    const container = document.getElementById('archiveList');
    const q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
    const dates = Object.keys(state.entries).sort().reverse();
    const filtered = dates.filter(d => {
      const e = state.entries[d];
      if (!q) return true;
      return d.includes(q) || (e.text || '').toLowerCase().includes(q);
    });
    if (filtered.length === 0) {
      container.innerHTML = '<div class="note" style="text-align:center;padding:40px 0">아직 기록이 없습니다</div>';
      return;
    }
    container.innerHTML = filtered.map(d => {
      const e = state.entries[d];
      const preview = (e.text || '').slice(0, 120);
      return `
        <div class="archive-item" data-date="${d}">
          <div class="archive-date">${formatKoreanDate(d)} <span class="archive-mood">${e.mood}/10</span></div>
          <div class="archive-preview">${escapeHtml(preview) || '<span style="color:#b5afa0">(내용 없음)</span>'}</div>
        </div>
      `;
    }).join('');
    container.querySelectorAll('.archive-item').forEach(el => {
      el.addEventListener('click', () => openArchiveDetail(el.dataset.date));
    });
  };

  const openArchiveDetail = (date) => {
    const e = state.entries[date];
    if (!e) return;
    const prompt = e.prompt || '';
    const overlay = document.createElement('div');
    overlay.className = 'archive-detail';
    overlay.innerHTML = `
      <div class="detail-card">
        <button class="detail-close">&times;</button>
        <div class="archive-date">${formatKoreanDate(date)} <span class="archive-mood">${e.mood}/10</span></div>
        ${prompt ? `<div class="prompt-block" style="margin-top:12px"><div class="prompt-main" style="font-size:16px">${escapeHtml(prompt)}</div></div>` : ''}
        <div style="white-space:pre-wrap;margin-top:16px;line-height:1.8;font-size:15px">${escapeHtml(e.text)}</div>
        <div class="saved-actions" style="margin-top:20px">
          <button class="btn-secondary" data-action="obsidian">옵시디언으로 보내기</button>
          <button class="btn-secondary" data-action="md">.md 다운로드</button>
          <button class="btn-secondary" data-action="copy">복사</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) overlay.remove();
    });
    overlay.querySelector('.detail-close').addEventListener('click', () => overlay.remove());
    overlay.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        if (action === 'obsidian') sendToObsidian(e, date);
        else if (action === 'md') downloadMarkdown(e, date);
        else if (action === 'copy') copyMarkdown(e, date);
      });
    });
  };

  const renderTrend = () => {
    const dates = Object.keys(state.entries).sort();
    const recent = dates.slice(-30);
    const svg = document.getElementById('trendChart');
    if (recent.length === 0) {
      svg.innerHTML = '<text x="300" y="110" text-anchor="middle" fill="#b5afa0" font-size="14">기록이 쌓이면 여기에 그래프가 표시됩니다</text>';
      document.getElementById('trendStats').innerHTML = '';
      document.getElementById('wordCloud').innerHTML = '';
      return;
    }
    const W = 600, H = 220, pad = 30;
    const xs = recent.map((d, i) => pad + (i / Math.max(recent.length - 1, 1)) * (W - pad * 2));
    const ys = recent.map(d => H - pad - ((state.entries[d].mood - 1) / 9) * (H - pad * 2));
    const points = recent.map((d, i) => `${xs[i]},${ys[i]}`).join(' ');
    const circles = recent.map((d, i) =>
      `<circle cx="${xs[i]}" cy="${ys[i]}" r="4" fill="#8a7a5c"/>`).join('');
    // baseline at mood 5
    const baselineY = H - pad - (4 / 9) * (H - pad * 2);

    svg.innerHTML = `
      <line x1="${pad}" y1="${baselineY}" x2="${W-pad}" y2="${baselineY}" stroke="#d9cfb8" stroke-dasharray="4 4"/>
      <polyline points="${points}" fill="none" stroke="#8a7a5c" stroke-width="2"/>
      ${circles}
      <text x="${pad-5}" y="${pad+5}" text-anchor="end" fill="#7a756c" font-size="10">10</text>
      <text x="${pad-5}" y="${H-pad+5}" text-anchor="end" fill="#7a756c" font-size="10">1</text>
      <text x="${pad-5}" y="${baselineY+3}" text-anchor="end" fill="#7a756c" font-size="10">5</text>
    `;

    const moods = recent.map(d => state.entries[d].mood);
    const avg = (moods.reduce((a,b) => a+b, 0) / moods.length).toFixed(1);
    const min = Math.min(...moods);
    const max = Math.max(...moods);
    document.getElementById('trendStats').innerHTML = `
      <div>총 기록 <strong>${dates.length}</strong>일</div>
      <div>최근 30일 평균 <strong>${avg}</strong></div>
      <div>최저 <strong>${min}</strong> · 최고 <strong>${max}</strong></div>
    `;

    // word cloud — simple frequency of Korean words from recent texts
    const wordMap = {};
    recent.forEach(d => {
      const text = state.entries[d].text || '';
      const tokens = text.match(/[가-힣]{2,}/g) || [];
      tokens.forEach(t => { wordMap[t] = (wordMap[t] || 0) + 1; });
    });
    const top = Object.entries(wordMap).sort((a,b) => b[1] - a[1]).slice(0, 20);
    document.getElementById('wordCloud').innerHTML = top.length === 0
      ? '<div class="note">아직 단어가 없습니다</div>'
      : top.map(([w, c]) => `<span class="word-chip" style="font-size:${12 + Math.min(c, 6)}px">${escapeHtml(w)} <span style="color:#a59a80">${c}</span></span>`).join('');
  };

  const renderRecall = () => {
    const today = new Date(todayStr());
    const items = [];
    // 1 week ago
    const weekAgo = addDays(today, -7);
    const monthAgo = addDays(today, -30);
    const yearAgo = addDays(today, -365);
    const threeMonth = addDays(today, -90);

    const targets = [
      { label: '일주일 전 오늘', date: formatDate(weekAgo) },
      { label: '한 달 전 오늘', date: formatDate(monthAgo) },
      { label: '세 달 전 오늘', date: formatDate(threeMonth) },
      { label: '일 년 전 오늘', date: formatDate(yearAgo) },
    ];

    targets.forEach(t => {
      const e = state.entries[t.date];
      if (e) {
        items.push({ label: t.label, date: t.date, entry: e });
      }
    });

    // random past entry (not today)
    const allDates = Object.keys(state.entries).filter(d => d !== todayStr());
    if (allDates.length > 0) {
      const rand = allDates[Math.floor(Math.random() * allDates.length)];
      if (!items.find(it => it.date === rand)) {
        items.push({ label: '무작위 기록', date: rand, entry: state.entries[rand] });
      }
    }

    const container = document.getElementById('recallContent');
    if (items.length === 0) {
      container.innerHTML = '<div class="card"><div class="note" style="text-align:center;padding:20px 0">기록이 쌓이면 과거의 당신을 만날 수 있습니다</div></div>';
      return;
    }
    container.innerHTML = items.map(it => `
      <div class="recall-card" data-date="${it.date}">
        <div class="recall-label">${it.label}</div>
        <div class="recall-date">${formatKoreanDate(it.date)} · 기분 ${it.entry.mood}/10</div>
        <div class="recall-text">${escapeHtml((it.entry.text || '').slice(0, 200))}${it.entry.text.length > 200 ? '…' : ''}</div>
      </div>
    `).join('');
    container.querySelectorAll('.recall-card').forEach(el => {
      el.addEventListener('click', () => openArchiveDetail(el.dataset.date));
    });
  };

  const addDays = (date, d) => {
    const n = new Date(date);
    n.setDate(n.getDate() + d);
    return n;
  };
  const formatDate = (d) =>
    `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

  // Actions --------------------------------------------------------

  const saveToday = () => {
    const text = document.getElementById('writeArea').value.trim();
    if (!text) {
      showToast('내용을 한 줄이라도 남겨주세요');
      return;
    }
    const mood = parseInt(document.getElementById('moodSlider').value);
    const p = getTodayPrompt();
    const entry = {
      date: todayStr(),
      text,
      mood,
      prompt: p.main,
      promptTrail: p.trail,
      savedAt: new Date().toISOString(),
      locked: true,
    };
    state.entries[todayStr()] = entry;
    saveEntries();
    renderToday();
    showToast('저장되었습니다');
  };

  const toMarkdown = (entry, date) => {
    const fm = [
      '---',
      `date: ${date}`,
      `mood: ${entry.mood}`,
      'tags: [감정, 일지, 숨]',
      '---',
      ''
    ].join('\n');
    const body = [
      `# ${formatKoreanDate(date)}`,
      '',
      `**기분 레벨:** ${entry.mood}/10`,
      '',
      entry.prompt ? `> ${entry.prompt}` : '',
      entry.promptTrail ? `> *${entry.promptTrail}*` : '',
      '',
      entry.text,
      '',
      '',
      `*기록: ${new Date(entry.savedAt).toLocaleString('ko-KR')}*`,
    ].filter(l => l !== null).join('\n');
    return fm + body;
  };

  const downloadMarkdown = (entry, date) => {
    const md = toMarkdown(entry, date);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${date}_감정.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('.md 파일 다운로드');
  };

  const copyMarkdown = async (entry, date) => {
    const md = toMarkdown(entry, date);
    try {
      await navigator.clipboard.writeText(md);
      showToast('클립보드에 복사했습니다');
    } catch {
      // fallback
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast('클립보드에 복사했습니다');
    }
  };

  const sendToObsidian = (entry, date) => {
    const md = toMarkdown(entry, date);
    const vault = encodeURIComponent(state.settings.vaultName);
    const filePath = `${state.settings.vaultPath}/${date}_감정.md`;
    const encodedPath = encodeURIComponent(filePath);
    const encodedContent = encodeURIComponent(md);
    // Use Obsidian URI scheme
    const uri = `obsidian://new?vault=${vault}&file=${encodedPath}&content=${encodedContent}`;
    // iOS Safari may need window.location for URI schemes
    window.location.href = uri;
    showToast('옵시디언으로 전송 시도');
  };

  // Meditation -----------------------------------------------------

  const showMeditation = () => {
    const mood = parseInt(document.getElementById('moodSlider').value);
    const med = pickMeditation(mood);
    if (!med) return;
    document.getElementById('medTitle').textContent = med.title;
    document.getElementById('medDuration').textContent = med.duration;
    document.getElementById('medGuide').textContent = med.guide;

    // YouTube link
    const ytLink = document.getElementById('medYoutubeLink');
    const ytQuery = document.getElementById('medYoutubeQuery');
    if (med.youtube_direct && med.youtube_query) {
      ytLink.href = med.youtube_direct;
      ytQuery.textContent = `"${med.youtube_query}"`;
      ytLink.style.display = 'inline-block';
    } else {
      ytLink.style.display = 'none';
    }

    // Recommended channels
    const chEl = document.getElementById('medChannels');
    if (state.meditations && state.meditations.recommended_channels) {
      chEl.innerHTML = `
        <div class="med-channels-title">참고 채널</div>
        <div class="med-channels-list">
          ${state.meditations.recommended_channels.map(c =>
            `<div class="med-channel-item"><strong>${escapeHtml(c.name)}</strong> · ${escapeHtml(c.note)}</div>`
          ).join('')}
        </div>
      `;
    } else {
      chEl.innerHTML = '';
    }

    document.getElementById('meditationPanel').classList.remove('hidden');
    document.getElementById('meditationPanel').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // Utility --------------------------------------------------------

  const escapeHtml = (s) => {
    if (!s) return '';
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  let toastTimer;
  const showToast = (msg) => {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  };

  const switchTab = (tabId) => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('tab-' + tabId).classList.add('active');
    document.querySelector(`[data-tab="${tabId}"]`).classList.add('active');
    if (tabId === 'archive') renderArchive();
    else if (tabId === 'trend') renderTrend();
    else if (tabId === 'recall') renderRecall();
    else if (tabId === 'settings') {
      document.getElementById('vaultName').value = state.settings.vaultName;
      document.getElementById('vaultPath').value = state.settings.vaultPath;
    }
  };

  // Init -----------------------------------------------------------

  const init = async () => {
    await loadData();
    renderHeader();
    renderToday();

    // Nav
    document.querySelectorAll('.nav-btn').forEach(b => {
      b.addEventListener('click', () => switchTab(b.dataset.tab));
    });

    // Today tab actions
    document.getElementById('moodSlider').addEventListener('input', (e) => {
      document.getElementById('moodValue').textContent = e.target.value;
    });
    document.getElementById('saveBtn').addEventListener('click', saveToday);
    document.getElementById('meditationBtn').addEventListener('click', showMeditation);
    document.getElementById('closeMedBtn').addEventListener('click', () => {
      document.getElementById('meditationPanel').classList.add('hidden');
    });

    // Saved state actions
    document.getElementById('sendObsidianBtn').addEventListener('click', () => {
      const e = state.entries[todayStr()];
      if (e) sendToObsidian(e, todayStr());
    });
    document.getElementById('downloadMdBtn').addEventListener('click', () => {
      const e = state.entries[todayStr()];
      if (e) downloadMarkdown(e, todayStr());
    });
    document.getElementById('copyMdBtn').addEventListener('click', () => {
      const e = state.entries[todayStr()];
      if (e) copyMarkdown(e, todayStr());
    });

    // Archive search
    document.getElementById('searchInput').addEventListener('input', () => renderArchive());

    // Settings
    document.getElementById('saveSettingsBtn').addEventListener('click', () => {
      state.settings.vaultName = document.getElementById('vaultName').value.trim() || DEFAULT_SETTINGS.vaultName;
      state.settings.vaultPath = document.getElementById('vaultPath').value.trim() || DEFAULT_SETTINGS.vaultPath;
      saveSettings();
      showToast('설정이 저장되었습니다');
    });

    document.getElementById('exportAllBtn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state.entries, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `soom_backup_${todayStr()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById('exportAllMdBtn').addEventListener('click', () => {
      Object.entries(state.entries).forEach(([d, e]) => {
        setTimeout(() => downloadMarkdown(e, d), 100 * Math.random());
      });
      showToast('모든 기록 다운로드 시작');
    });

    document.getElementById('clearAllBtn').addEventListener('click', () => {
      if (confirm('정말 모든 기록을 삭제하시겠습니까? 되돌릴 수 없습니다.')) {
        state.entries = {};
        saveEntries();
        renderToday();
        showToast('모두 삭제되었습니다');
      }
    });

    // Register service worker
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  };

  init();
})();
