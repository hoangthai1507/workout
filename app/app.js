import {
  formatTargetSummary,
  normalizePlan,
  createSessionDraft,
  reconcileDraftWithPlan,
  toggleGuidePanel,
  toggleNotePanel,
  updateSetWeight,
  updateSetReps,
  toggleSetDone,
  addSet,
  removeLastSet,
  updateExerciseNote,
  updateSessionNote,
  buildWorkoutLog,
  selectDefaultPlanId,
} from './core/workout-model.js';
import { createWorkoutStorage } from './core/storage.js';
import { createGitHubClient, parseRepoInput } from './core/github-client.js';

const FALLBACK_SAMPLE_PLAN = {
  id: '2026-11-29-upper-a',
  date: '2026-11-29',
  title: 'Upper A — Ngực, Lưng, Vai, Tay',
  coach_note:
    'Khởi động kỹ khớp vai và bả vai 5 phút trước khi vào hiệp chính. Nghỉ 90–120 giây ở 2 bài đầu.',
  exercises: [
    {
      id: 'incline-dumbbell-bench-press',
      name: 'Incline Dumbbell Bench Press',
      target_sets: 4,
      target_reps: '8-10',
      target_weight: '20-24',
      unit: 'kg',
      guide_note:
        'Chỉnh ghế dốc 30 độ, ép chặt hai bả vai sát ghế. Hạ tạ có kiểm soát 2 giây với góc khuỷu tay 45–60 độ, đẩy lên không khóa cứng khớp khuỷu.',
    },
    {
      id: 'chest-supported-dumbbell-row',
      name: 'Chest-Supported Dumbbell Row',
      target_sets: 4,
      target_reps: '10-12',
      target_weight: '18-22',
      unit: 'kg',
      guide_note:
        'Tựa ngực chắc vào ghế dốc, thả giãn bả vai ở điểm dưới rồi kéo cùi chỏ hướng về hông, giữ siết lưng giữa 1 giây ở đỉnh.',
    },
    {
      id: 'seated-dumbbell-lateral-raise',
      name: 'Seated Dumbbell Lateral Raise',
      target_sets: 3,
      target_reps: '12-15',
      target_weight: '8-10',
      unit: 'kg',
      guide_note:
        'Ngồi thẳng lưng, hơi đổ nhẹ người về trước 10 độ, nâng tạ sang ngang dẫn bằng khuỷu tay tới ngang vai, hạ chậm không lấy đà.',
    },
    {
      id: 'cable-triceps-pushdown',
      name: 'Cable Rope Triceps Pushdown',
      target_sets: 3,
      target_reps: '12-15',
      target_weight: '15-20',
      unit: 'kg',
      guide_note:
        'Cố định hai cùi chỏ sát sườn suốt chuyển động, tách nhẹ hai đầu dây thừng ở điểm cuối để siết tối đa cơ tay sau.',
    },
  ],
};

const storage = createWorkoutStorage();

const els = {
  sessionSelect: document.getElementById('sessionSelect'),
  refreshBtn: document.getElementById('refreshBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  connectionBanner: document.getElementById('connectionBanner'),
  connectionBannerText: document.getElementById('connectionBannerText'),
  bannerConnectBtn: document.getElementById('bannerConnectBtn'),
  sessionDateBadge: document.getElementById('sessionDateBadge'),
  sessionProgressBadge: document.getElementById('sessionProgressBadge'),
  sessionTitle: document.getElementById('sessionTitle'),
  coachNoteBox: document.getElementById('coachNoteBox'),
  exerciseList: document.getElementById('exerciseList'),
  sessionFooter: document.getElementById('sessionFooter'),
  sessionNoteInput: document.getElementById('sessionNoteInput'),
  draftStatusText: document.getElementById('draftStatusText'),
  saveSessionBtn: document.getElementById('saveSessionBtn'),
  settingsModal: document.getElementById('settingsModal'),
  settingsForm: document.getElementById('settingsForm'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  repoInput: document.getElementById('repoInput'),
  branchInput: document.getElementById('branchInput'),
  tokenInput: document.getElementById('tokenInput'),
  settingsError: document.getElementById('settingsError'),
  saveSettingsBtn: document.getElementById('saveSettingsBtn'),
  exportJsonBtn: document.getElementById('exportJsonBtn'),
  clearSettingsBtn: document.getElementById('clearSettingsBtn'),
  toast: document.getElementById('toast'),
};

const appState = {
  plans: [],
  loggedIds: new Set(),
  currentPlanId: null,
  currentDraft: null,
  isSampleMode: false,
  toastTimer: null,
};

function getLocalTodayDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalIsoWithOffset() {
  const now = new Date();
  const tzOffsetMin = -now.getTimezoneOffset();
  const sign = tzOffsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(tzOffsetMin);
  const hh = String(Math.floor(absMin / 60)).padStart(2, '0');
  const mm = String(absMin % 60).padStart(2, '0');
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` +
    `T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}${sign}${hh}:${mm}`
  );
}

function formatTimeShort(isoStr) {
  if (!isoStr) return '';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(appState.toastTimer);
  appState.toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2400);
}

function setBanner(text, showConnectButton = false) {
  if (!text) {
    els.connectionBanner.hidden = true;
    return;
  }
  els.connectionBannerText.textContent = text;
  els.bannerConnectBtn.hidden = !showConnectButton;
  els.connectionBanner.hidden = false;
}

function getCurrentPlan() {
  const raw = appState.plans.find((p) => p.id === appState.currentPlanId);
  return raw ? normalizePlan(raw) : null;
}

function persistCurrentDraft() {
  if (!appState.currentPlanId || !appState.currentDraft) return;
  const saved = storage.saveDraft(
    appState.currentPlanId,
    appState.currentDraft,
    getLocalIsoWithOffset()
  );
  appState.currentDraft = saved;
  renderProgressAndStatusOnly();
}

function renderProgressAndStatusOnly() {
  const plan = getCurrentPlan();
  const draft = appState.currentDraft;
  if (!plan || !draft) return;

  let totalSets = 0;
  let doneSets = 0;
  draft.exercises.forEach((ex) => {
    totalSets += ex.sets.length;
    doneSets += ex.sets.filter((s) => s.done).length;
  });
  els.sessionProgressBadge.textContent = `${doneSets}/${totalSets} sets xong`;

  if (draft.synced && draft.updated_at) {
    els.draftStatusText.textContent = `Đã đồng bộ lên GitHub lúc ${formatTimeShort(draft.updated_at)} ✓`;
  } else if (draft.saved_locally_at) {
    els.draftStatusText.textContent = `Đã lưu nháp trên điện thoại • ${formatTimeShort(draft.saved_locally_at)}`;
  } else {
    els.draftStatusText.textContent = appState.isSampleMode
      ? 'Bản xem trước cục bộ — kết nối GitHub để đồng bộ'
      : 'Tự động lưu nháp trên điện thoại';
  }
}

async function copyExerciseName(name, buttonEl) {
  let copied = false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(name);
      copied = true;
    } catch {
      copied = false;
    }
  }

  if (!copied) {
    const temp = document.createElement('textarea');
    temp.value = name;
    temp.setAttribute('readonly', '');
    temp.style.position = 'fixed';
    temp.style.opacity = '0';
    document.body.appendChild(temp);
    temp.select();
    try {
      document.execCommand('copy');
      copied = true;
    } finally {
      document.body.removeChild(temp);
    }
  }

  if (copied) {
    buttonEl.classList.add('copied');
    buttonEl.textContent = '✓ Đã chép';
    setTimeout(() => {
      buttonEl.classList.remove('copied');
      buttonEl.textContent = '📋 Copy';
    }, 1500);
  }
}

function renderSessionPicker() {
  els.sessionSelect.innerHTML = '';
  if (appState.plans.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Chưa có lịch tập trong plans/';
    els.sessionSelect.appendChild(opt);
    return;
  }

  appState.plans.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    const isLogged = appState.loggedIds.has(p.id);
    opt.textContent = `${p.date} • ${p.title}${isLogged ? ' (✓ Đã lưu)' : ''}`;
    if (p.id === appState.currentPlanId) {
      opt.selected = true;
    }
    els.sessionSelect.appendChild(opt);
  });
}

function renderWorkoutScreen() {
  renderSessionPicker();
  const plan = getCurrentPlan();
  const draft = appState.currentDraft;

  if (!plan || !draft) {
    els.sessionDateBadge.textContent = '';
    els.sessionProgressBadge.textContent = '';
    els.sessionTitle.textContent = 'Chưa có buổi tập nào';
    els.coachNoteBox.hidden = true;
    els.sessionFooter.hidden = true;
    els.exerciseList.innerHTML =
      '<div class="empty-state">Nhắn với Agent trên máy Mac để tạo lịch tập vào thư mục <code>plans/</code> rồi bấm nút ↻ trên đầu trang.</div>';
    return;
  }

  els.sessionFooter.hidden = false;
  els.sessionDateBadge.textContent = `Lịch ngày ${plan.date}`;
  els.sessionTitle.textContent = plan.title;

  if (plan.coach_note.trim()) {
    els.coachNoteBox.textContent = plan.coach_note;
    els.coachNoteBox.hidden = false;
  } else {
    els.coachNoteBox.hidden = true;
  }

  els.exerciseList.innerHTML = '';

  plan.exercises.forEach((planEx, exIdx) => {
    const draftEx = draft.exercises.find((e) => e.id === planEx.id);
    if (!draftEx) return;

    const allDone = draftEx.sets.length > 0 && draftEx.sets.every((s) => s.done);
    const card = document.createElement('article');
    card.className = `ex-card${allDone ? ' ex-completed' : ''}`;
    card.dataset.exerciseId = planEx.id;

    // 1. Header: Name + Copy button
    const header = document.createElement('div');
    header.className = 'ex-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'ex-title-group';

    const nameEl = document.createElement('h2');
    nameEl.className = 'ex-name';
    nameEl.textContent = `${exIdx + 1}. ${planEx.name}`;

    const targetEl = document.createElement('p');
    targetEl.className = 'ex-target';
    targetEl.textContent = formatTargetSummary(planEx);

    titleGroup.append(nameEl, targetEl);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'copy-btn';
    copyBtn.textContent = '📋 Copy';
    copyBtn.setAttribute('aria-label', `Sao chép tên bài ${planEx.name}`);
    copyBtn.addEventListener('click', () => copyExerciseName(planEx.name, copyBtn));

    header.append(titleGroup, copyBtn);
    card.appendChild(header);

    // 2. Collapsible Guide & Collapsible Note Toggles
    const togglesRow = document.createElement('div');
    togglesRow.className = 'ex-toggles';

    let guidePanel = null;
    if (planEx.guide_note.trim()) {
      const guideBtn = document.createElement('button');
      guideBtn.type = 'button';
      guideBtn.className = `pill-toggle${draftEx.guideOpen ? ' active' : ''}`;
      guideBtn.setAttribute('aria-expanded', String(draftEx.guideOpen));
      guideBtn.textContent = draftEx.guideOpen ? '📖 Ẩn hướng dẫn' : '📖 Hướng dẫn';

      guidePanel = document.createElement('div');
      guidePanel.className = `guide-panel${draftEx.guideOpen ? ' open' : ''}`;
      guidePanel.textContent = planEx.guide_note;

      guideBtn.addEventListener('click', () => {
        appState.currentDraft = toggleGuidePanel(appState.currentDraft, planEx.id);
        const updatedEx = appState.currentDraft.exercises.find((e) => e.id === planEx.id);
        guidePanel.classList.toggle('open', updatedEx.guideOpen);
        guideBtn.classList.toggle('active', updatedEx.guideOpen);
        guideBtn.setAttribute('aria-expanded', String(updatedEx.guideOpen));
        guideBtn.textContent = updatedEx.guideOpen ? '📖 Ẩn hướng dẫn' : '📖 Hướng dẫn';
        persistCurrentDraft();
      });

      togglesRow.appendChild(guideBtn);
    }

    const noteBtn = document.createElement('button');
    noteBtn.type = 'button';
    const hasNoteText = Boolean(draftEx.user_note.trim());
    noteBtn.className = `pill-toggle${draftEx.noteOpen ? ' active' : ''}`;
    noteBtn.setAttribute('aria-expanded', String(draftEx.noteOpen));
    noteBtn.textContent = hasNoteText ? '✏️ Ghi chú •' : '✏️ Ghi chú';

    const notePanel = document.createElement('div');
    notePanel.className = `ex-note-panel${draftEx.noteOpen ? ' open' : ''}`;

    const noteTextarea = document.createElement('textarea');
    noteTextarea.className = 'note-textarea';
    noteTextarea.rows = 2;
    noteTextarea.placeholder = 'Ghi chú bài tập này (VD: hiệp cuối hơi mỏi vai, tuần sau tăng 2kg)...';
    noteTextarea.value = draftEx.user_note;

    noteBtn.addEventListener('click', () => {
      appState.currentDraft = toggleNotePanel(appState.currentDraft, planEx.id);
      const updatedEx = appState.currentDraft.exercises.find((e) => e.id === planEx.id);
      notePanel.classList.toggle('open', updatedEx.noteOpen);
      noteBtn.classList.toggle('active', updatedEx.noteOpen);
      noteBtn.setAttribute('aria-expanded', String(updatedEx.noteOpen));
      persistCurrentDraft();
      if (updatedEx.noteOpen) {
        noteTextarea.focus();
      }
    });

    noteTextarea.addEventListener('input', (e) => {
      appState.currentDraft = updateExerciseNote(
        appState.currentDraft,
        planEx.id,
        e.target.value
      );
      noteBtn.textContent = e.target.value.trim() ? '✏️ Ghi chú •' : '✏️ Ghi chú';
      persistCurrentDraft();
    });

    notePanel.appendChild(noteTextarea);
    togglesRow.appendChild(noteBtn);
    card.appendChild(togglesRow);

    if (guidePanel) {
      card.appendChild(guidePanel);
    }

    // 3. Sets Table
    const setsTable = document.createElement('div');
    setsTable.className = 'sets-table';

    const isBodyweight =
      planEx.unit === 'bw' || /^bodyweight$/i.test(planEx.target_weight);
    const unitLabel = isBodyweight ? 'TẠ THÊM' : `MỨC TẠ (${planEx.unit})`;
    const head = document.createElement('div');
    head.className = 'sets-head';
    for (const colText of ['SET', unitLabel, 'SỐ REP', 'XONG']) {
      const col = document.createElement('div');
      col.textContent = colText;
      head.appendChild(col);
    }
    setsTable.appendChild(head);

    draftEx.sets.forEach((setObj, setIdx) => {
      const row = document.createElement('div');
      row.className = `set-row${setObj.done ? ' done' : ''}`;

      const numEl = document.createElement('div');
      numEl.className = 'set-num';
      numEl.textContent = String(setIdx + 1);

      const weightInput = document.createElement('input');
      weightInput.type = 'text';
      weightInput.inputMode = 'decimal';
      weightInput.className = 'num-input weight-input';
      weightInput.placeholder = isBodyweight ? 'BW' : planEx.target_weight;
      weightInput.value = setObj.weight;
      weightInput.setAttribute('aria-label', `${planEx.name} hiệp ${setIdx + 1} mức tạ`);
      weightInput.addEventListener('focus', () => weightInput.select());
      weightInput.addEventListener('input', (e) => {
        appState.currentDraft = updateSetWeight(
          appState.currentDraft,
          planEx.id,
          setIdx,
          e.target.value
        );
        const updatedSets = appState.currentDraft.exercises.find(
          (item) => item.id === planEx.id
        ).sets;
        const allWeightInputs = setsTable.querySelectorAll('.weight-input');
        updatedSets.forEach((s, i) => {
          if (i !== setIdx && allWeightInputs[i]) {
            allWeightInputs[i].value = s.weight;
          }
        });
        persistCurrentDraft();
      });

      const repsInput = document.createElement('input');
      repsInput.type = 'text';
      repsInput.inputMode = 'numeric';
      repsInput.className = 'num-input reps-input';
      repsInput.placeholder = planEx.target_reps;
      repsInput.value = setObj.reps;
      repsInput.setAttribute('aria-label', `${planEx.name} hiệp ${setIdx + 1} số rep`);
      repsInput.addEventListener('focus', () => repsInput.select());
      repsInput.addEventListener('input', (e) => {
        appState.currentDraft = updateSetReps(
          appState.currentDraft,
          planEx.id,
          setIdx,
          e.target.value
        );
        persistCurrentDraft();
      });

      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = `done-btn${setObj.done ? ' checked' : ''}`;
      doneBtn.textContent = '✓';
      doneBtn.setAttribute('aria-label', `Hoàn thành hiệp ${setIdx + 1}`);
      doneBtn.addEventListener('click', () => {
        appState.currentDraft = toggleSetDone(appState.currentDraft, planEx.id, setIdx);
        const updatedEx = appState.currentDraft.exercises.find((e) => e.id === planEx.id);
        const isChecked = updatedEx.sets[setIdx].done;
        doneBtn.classList.toggle('checked', isChecked);
        row.classList.toggle('done', isChecked);
        card.classList.toggle(
          'ex-completed',
          updatedEx.sets.every((s) => s.done)
        );
        persistCurrentDraft();
      });

      row.append(numEl, weightInput, repsInput, doneBtn);
      setsTable.appendChild(row);
    });

    card.appendChild(setsTable);

    // 4. Add / Remove Set Controls
    const setActions = document.createElement('div');
    setActions.className = 'set-actions';

    const addSetBtn = document.createElement('button');
    addSetBtn.type = 'button';
    addSetBtn.className = 'mini-btn';
    addSetBtn.textContent = '+ Thêm set';
    addSetBtn.addEventListener('click', () => {
      appState.currentDraft = addSet(appState.currentDraft, planEx.id);
      persistCurrentDraft();
      renderWorkoutScreen();
    });

    const removeSetBtn = document.createElement('button');
    removeSetBtn.type = 'button';
    removeSetBtn.className = 'mini-btn';
    removeSetBtn.textContent = '− Bớt set';
    removeSetBtn.addEventListener('click', () => {
      appState.currentDraft = removeLastSet(appState.currentDraft, planEx.id);
      persistCurrentDraft();
      renderWorkoutScreen();
    });

    setActions.append(addSetBtn, removeSetBtn);
    card.appendChild(setActions);

    // 5. Collapsible Per-Exercise User Note (underneath exercise)
    card.appendChild(notePanel);

    els.exerciseList.appendChild(card);
  });

  els.sessionNoteInput.value = draft.session_note || '';
  renderProgressAndStatusOnly();
}

async function selectPlan(planId) {
  appState.currentPlanId = planId;
  const plan = getCurrentPlan();
  if (!plan) {
    appState.currentDraft = null;
    renderWorkoutScreen();
    return;
  }

  const todayDateStr = getLocalTodayDateStr();
  const localDraft = storage.getDraft(planId);
  if (localDraft) {
    appState.currentDraft = reconcileDraftWithPlan(plan, localDraft, todayDateStr);
    renderWorkoutScreen();
    return;
  }

  let existingRemoteLog = null;
  const cfg = storage.getConfig();
  if (cfg && appState.loggedIds.has(planId)) {
    try {
      const client = createGitHubClient(cfg);
      existingRemoteLog = await client.fetchLog(planId);
    } catch {
      existingRemoteLog = null;
    }
    if (appState.currentPlanId !== planId) return;
  }

  appState.currentDraft = createSessionDraft(plan, existingRemoteLog, todayDateStr);
  renderWorkoutScreen();
}

async function loadLocalPreviewFallback() {
  appState.isSampleMode = true;
  let sample = FALLBACK_SAMPLE_PLAN;
  try {
    const res = await fetch('../plans/2026-11-29-upper-a.json', { cache: 'no-store' });
    if (res.ok) {
      sample = await res.json();
    }
  } catch {
    // Hosted with Root Directory = app/, use embedded sample plan cleanly
  }

  appState.plans = [sample];
  appState.loggedIds = new Set();
  const targetId = selectDefaultPlanId(appState.plans, appState.loggedIds, getLocalTodayDateStr());
  await selectPlan(targetId);
  setBanner('Chưa gắn GitHub — đang mở buổi mẫu trên máy.', true);
}

async function syncFromGitHub({ showFeedback = false } = {}) {
  const cfg = storage.getConfig();
  if (!cfg) {
    await loadLocalPreviewFallback();
    return;
  }

  appState.isSampleMode = false;
  const cached = storage.getCachedPlans();
  if (cached?.plans?.length && appState.plans.length === 0) {
    appState.plans = cached.plans;
    appState.loggedIds = new Set(cached.loggedIds || []);
    const initialId =
      appState.currentPlanId ||
      selectDefaultPlanId(appState.plans, appState.loggedIds, getLocalTodayDateStr());
    await selectPlan(initialId);
  }

  try {
    const client = createGitHubClient(cfg);
    const { plans, loggedIds } = await client.fetchPlansAndLogsIndex();
    appState.plans = plans;
    appState.loggedIds = loggedIds;
    storage.saveCachedPlans(plans, loggedIds);
    setBanner('');

    const chosenId =
      plans.some((p) => p.id === appState.currentPlanId)
        ? appState.currentPlanId
        : selectDefaultPlanId(plans, loggedIds, getLocalTodayDateStr());

    await selectPlan(chosenId);
    if (showFeedback) {
      showToast('Đã cập nhật lịch tập mới nhất ✓');
    }
  } catch (err) {
    if (appState.plans.length > 0) {
      setBanner('Đang ngoại tuyến — hiển thị lịch tập đã lưu trên điện thoại.');
    } else {
      setBanner(err.message || 'Không thể tải lịch từ GitHub.', true);
    }
    if (showFeedback) {
      showToast(err.message || 'Chưa kết nối được GitHub');
    }
  }
}

async function handleSaveWorkout() {
  const plan = getCurrentPlan();
  if (!plan || !appState.currentDraft) return;

  const cfg = storage.getConfig();
  if (!cfg) {
    openSettingsModal();
    showToast('Hãy nhập kết nối GitHub 1 lần để lưu kết quả về máy Mac');
    return;
  }

  const nowIso = getLocalIsoWithOffset();
  const logPayload = buildWorkoutLog(plan, appState.currentDraft, nowIso);

  els.saveSessionBtn.disabled = true;
  els.saveSessionBtn.textContent = 'Đang đồng bộ lên GitHub…';

  try {
    const client = createGitHubClient(cfg);
    await client.saveLog(plan.id, logPayload);

    appState.loggedIds.add(plan.id);
    storage.saveCachedPlans(appState.plans, appState.loggedIds);

    appState.currentDraft = {
      ...appState.currentDraft,
      synced: true,
      updated_at: nowIso,
    };
    storage.saveDraft(plan.id, appState.currentDraft, nowIso);

    renderSessionPicker();
    renderProgressAndStatusOnly();
    showToast('Đã lưu buổi tập về kho GitHub ✓');
  } catch (err) {
    persistCurrentDraft();
    showToast(err.message || 'Lỗi đồng bộ — bản nháp vẫn an toàn trên máy');
  } finally {
    els.saveSessionBtn.disabled = false;
    els.saveSessionBtn.textContent = 'Lưu buổi tập lên GitHub';
  }
}

function openSettingsModal() {
  const cfg = storage.getConfig();
  els.repoInput.value = cfg ? `${cfg.owner}/${cfg.repo}` : 'hoangthai1507/workout';
  els.branchInput.value = cfg?.branch || 'main';
  els.tokenInput.value = cfg?.token || '';
  els.settingsError.hidden = true;
  els.settingsModal.showModal();
}

function exportCurrentLogJson() {
  const plan = getCurrentPlan();
  if (!plan || !appState.currentDraft) return;
  const payload = buildWorkoutLog(plan, appState.currentDraft, getLocalIsoWithOffset());
  const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${plan.id}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Đã tải ${plan.id}.json`);
}

function bindGlobalEvents() {
  els.sessionSelect.addEventListener('change', (e) => {
    selectPlan(e.target.value);
  });

  els.refreshBtn.addEventListener('click', () => {
    syncFromGitHub({ showFeedback: true });
  });

  els.settingsBtn.addEventListener('click', openSettingsModal);
  els.bannerConnectBtn.addEventListener('click', openSettingsModal);
  els.closeSettingsBtn.addEventListener('click', () => els.settingsModal.close());

  els.sessionNoteInput.addEventListener('input', (e) => {
    if (!appState.currentDraft) return;
    appState.currentDraft = updateSessionNote(appState.currentDraft, e.target.value);
    persistCurrentDraft();
  });

  els.saveSessionBtn.addEventListener('click', handleSaveWorkout);
  els.exportJsonBtn.addEventListener('click', exportCurrentLogJson);

  els.clearSettingsBtn.addEventListener('click', () => {
    storage.clearConfig();
    els.settingsModal.close();
    loadLocalPreviewFallback();
    showToast('Đã xóa kết nối GitHub trên thiết bị này');
  });

  els.settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.settingsError.hidden = true;

    const parsedRepo = parseRepoInput(els.repoInput.value);
    if (!parsedRepo) {
      els.settingsError.textContent =
        'Vui lòng nhập đúng định dạng "owner/repo" (ví dụ: thai/workout) hoặc dán link GitHub.';
      els.settingsError.hidden = false;
      return;
    }

    const branch = els.branchInput.value.trim() || 'main';
    const token = els.tokenInput.value.trim();

    els.saveSettingsBtn.disabled = true;
    els.saveSettingsBtn.textContent = 'Đang kiểm tra kết nối…';

    try {
      const client = createGitHubClient({
        owner: parsedRepo.owner,
        repo: parsedRepo.repo,
        branch,
        token,
      });
      await client.verifyAccess();

      storage.saveConfig({
        owner: parsedRepo.owner,
        repo: parsedRepo.repo,
        branch,
        token,
      });
      els.settingsModal.close();
      showToast('Kết nối kho GitHub thành công ✓');
      await syncFromGitHub();
    } catch (err) {
      els.settingsError.textContent = err.message || 'Không thể kết nối GitHub.';
      els.settingsError.hidden = false;
    } finally {
      els.saveSettingsBtn.disabled = false;
      els.saveSettingsBtn.textContent = 'Kiểm tra & Lưu kết nối';
    }
  });
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

bindGlobalEvents();
syncFromGitHub();
