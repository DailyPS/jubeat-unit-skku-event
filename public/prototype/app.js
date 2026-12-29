/*
 * jubeat U'nit Beginner Quest
 * Participant identity, photo uploads, and admin submission reviews are synchronized with Supabase.
 * Admin PIN verification is performed by server-side API routes.
 */
'use strict';

const STORAGE_KEY = 'jubeat_unit_beginner_quest_v1';
const ACTIVE_USER_KEY = 'jubeat_unit_active_participant_v1';
const ADMIN_STAGE_ACCORDION_KEY = 'jubeat_admin_stage_accordion_v1';
const DB_NAME = 'jubeat-unit-media';
const DB_STORE = 'photos';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const app = $('#app');
const modalBackdrop = $('#modalBackdrop');
const modalContent = $('#modalContent');
const fileInput = $('#globalFileInput');

let state = loadState();
let view = 'home';
let selectedStageId = null;
let adminTab = 'overview';
let adminAuthed = false;
let adminSessionLoading = false;
let adminDataStatus = 'idle';
let adminDataError = '';
let adminSubmissions = [];
let adminParticipants = [];
let adminTotals = { participants: 0, pending: 0, approved: 0, rejected: 0 };
let adminParticipantSummary = { participants: 0, completedStages: 0, approvedMissions: 0, pendingMissions: 0, rejectedMissions: 0, activeMissions: 0, stages: 0 };
let adminLastSyncedAt = null;
let adminAutoRefreshTimer = null;
let adminAutoRefreshInFlight = false;
let adminQuizSettings = {};
let adminContent = null;
let mediaDbPromise;
const mediaUrlCache = new Map();

function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function normalizeAnswer(value = '') {
  return String(value).toLocaleLowerCase('ko-KR').replace(/[\s·・,，.!?！？'"“”‘’「」『』]/g, '').trim();
}
function dateLabel(value) {
  if (!value) return '-';
  try { return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)); }
  catch { return '-'; }
}

function sampleState() {
  const stageData = [
    {
      title: '첫 만남', description: '4×4 패널에 배치된 여섯 개의 미션 칸을 하나씩 눌러 도전해 보세요.', quizPrompt: '이 패턴이 등장하는 대표곡은 무엇일까요?', quizAnswer: '',
      missions: [
        { title: '상단 오른쪽 동시치기 · 예시', description: '이 칸에 해당하는 패턴을 실제 플레이에서 수행하고 인증 사진을 제출해 주세요. 현재는 화면 확인용 예시 미션입니다.', verification: 'photo', position: 2 },
        { title: '오른쪽 중앙 동시치기 · 예시', description: '마커 모양과 실제 도전 조건을 운영진이 확정한 내용으로 교체해 주세요.', verification: 'photo', position: 7 },
        { title: '오른쪽 아래 동시치기 · 예시', description: '지정된 패턴을 플레이한 뒤 플레이 화면을 촬영해 제출해 주세요.', verification: 'photo', position: 11 },
        { title: '왼쪽 아래 동시치기 · 예시', description: '이 칸은 4×4 패널에서 왼쪽 아래 위치의 미션입니다. 실제 과제로 수정해 주세요.', verification: 'photo', position: 8 },
        { title: '아래쪽 가운데 동시치기 · 예시', description: '마커에 해당하는 동시치기 패턴을 확인할 수 있도록 인증해 주세요.', verification: 'photo', position: 13 },
        { title: '아래쪽 오른쪽 동시치기 · 예시', description: '여섯 번째 예시 미션입니다. 실제 곡과 조건은 운영진 페이지에서 입력할 수 있습니다.', verification: 'photo', position: 14 }
      ]
    },
    {
      title: '리듬에 익숙해지기', description: '패널의 다른 위치에 놓인 미션 칸을 따라 새로운 동시치기 패턴에 도전해요.', quizPrompt: '이 패턴으로 유명한 대표곡은 무엇일까요?', quizAnswer: '',
      missions: [
        { title: '좌측 상단 패턴 · 예시', description: '실제 이벤트 패턴과 도전 조건으로 교체해 주세요.', verification: 'photo', position: 0 },
        { title: '상단 두 번째 패턴 · 예시', description: '패턴이 보이도록 플레이 화면을 촬영해 주세요.', verification: 'photo', position: 1 },
        { title: '왼쪽 중앙 패턴 · 예시', description: '운영진이 지정한 동시치기 패턴을 수행해 주세요.', verification: 'photo', position: 4 },
        { title: '오른쪽 중앙 패턴 · 예시', description: '지정된 패턴을 수행하고 인증 사진을 제출해 주세요.', verification: 'photo', position: 7 },
        { title: '오른쪽 아래 패턴 · 예시', description: '실제 이벤트의 미션명과 설명으로 수정해 주세요.', verification: 'photo', position: 11 },
        { title: '아래 중앙 패턴 · 예시', description: '패널 위치를 확인하고 해당 패턴에 도전해 주세요.', verification: 'photo', position: 13 }
      ]
    },
    {
      title: '패턴 정복하기', description: '조금 더 복잡한 배치의 미션을 차례대로 클리어해 봅시다.', quizPrompt: '이 패턴이 나오는 대표곡을 입력해 주세요.', quizAnswer: '',
      missions: [
        { title: '상단 두 번째 패턴 · 예시', description: '실제 도전 과제에 맞춰 미션명과 설명을 바꿔 주세요.', verification: 'photo', position: 1 },
        { title: '상단 세 번째 패턴 · 예시', description: '지정된 마커의 패턴을 플레이하고 인증해 주세요.', verification: 'photo', position: 2 },
        { title: '왼쪽 두 번째 줄 패턴 · 예시', description: '운영진이 정한 플레이 조건을 충족한 사진을 제출해 주세요.', verification: 'photo', position: 5 },
        { title: '오른쪽 위 교차 패턴 · 예시', description: '패턴을 확인할 수 있도록 화면 전체가 나오게 촬영해 주세요.', verification: 'photo', position: 7 },
        { title: '왼쪽 아래 패턴 · 예시', description: '실제 이벤트의 미션 정보로 교체해 주세요.', verification: 'photo', position: 8 },
        { title: '아래 오른쪽 패턴 · 예시', description: '여섯 번째 예시 미션입니다.', verification: 'photo', position: 14 }
      ]
    },
    {
      title: 'U\'nit 마스터', description: '마지막 스테이지의 패턴 미션을 모두 완료하고 입문 퀘스트를 마무리해요!', quizPrompt: '최종 패턴의 대표곡은 무엇일까요?', quizAnswer: '',
      missions: [
        { title: '왼쪽 위 패턴 · 예시', description: '최종 단계의 첫 번째 예시 미션입니다. 실제 과제로 바꿔 주세요.', verification: 'photo', position: 0 },
        { title: '오른쪽 위 패턴 · 예시', description: '해당 마커의 동시치기를 수행하고 인증해 주세요.', verification: 'photo', position: 3 },
        { title: '왼쪽 두 번째 줄 패턴 · 예시', description: '패턴이 확인되는 플레이 사진을 제출해 주세요.', verification: 'photo', position: 4 },
        { title: '오른쪽 두 번째 줄 패턴 · 예시', description: '실제 이벤트 조건에 맞게 수정할 수 있습니다.', verification: 'photo', position: 7 },
        { title: '왼쪽 아래 패턴 · 예시', description: '지정된 패턴을 플레이하고 인증해 주세요.', verification: 'photo', position: 8 },
        { title: '오른쪽 아래 패턴 · 예시', description: '마지막 예시 미션입니다. 실제 채보 패턴으로 교체해 주세요.', verification: 'photo', position: 15 }
      ]
    }
  ];
  const stages = stageData.map((s, index) => ({
    id: index + 1,
    title: s.title,
    description: s.description,
    quizPrompt: s.quizPrompt,
    quizAnswer: s.quizAnswer,
    missions: s.missions.map((m, i) => ({ id: `s${index+1}_m${i+1}`, ...m }))
  }));
  return {
    settings: {
      title: "jubeat U'nit Beginner Quest",
      subtitle: '유비트, 처음이어도 괜찮아! 4개의 스테이지를 클리어하고 리듬을 즐겨봐요.',
      reward: '입문 퀘스트 올 클리어 보상',
      eventNote: '미션 칸을 눌러 도전 내용을 확인하세요. 사진 인증 미션은 운영진 확인 후 승인됩니다.'
    },
    stages,
    participants: [],
    createdAt: new Date().toISOString()
  };
}
function loadState() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (stored && stored.stages && Array.isArray(stored.participants)) {
      const defaults = sampleState().stages;
      stored.stages.forEach((stage, stageIndex) => {
        stage.missions ||= [];
        const template = defaults[stageIndex] || defaults[0];
        // Upgrade untouched two-mission demo stages to the new six-cell panel concept,
        // while preserving the original IDs and any participant submissions.
        const looksLikeOldDemo = stage.missions.length === 2 && stage.missions.every((m, i) =>
          m.id === `s${stage.id}_m${i+1}` && String(m.title || '').includes('예시'));
        if (looksLikeOldDemo) {
          for (let i = 2; i < template.missions.length; i++) {
            stage.missions.push({ ...template.missions[i], id: `s${stage.id}_m${i+1}` });
          }
        }
        const used = new Set();
        stage.missions.forEach((mission, index) => {
          let position = Number(mission.position);
          if (!Number.isInteger(position) || position < 0 || position > 15 || used.has(position)) {
            position = template.missions[index]?.position;
            if (!Number.isInteger(position) || used.has(position)) {
              position = Array.from({length:16}, (_, i) => i).find(i => !used.has(i));
            }
          }
          mission.position = position;
          used.add(position);
        });
      });
      return stored;
    }
  } catch (err) { console.warn('저장 데이터를 불러오지 못했습니다.', err); }
  return sampleState();
}
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (err) { toast('저장 공간이 부족합니다. 사진을 줄이거나 오래된 제출물을 정리해 주세요.'); console.error(err); }
}
function currentParticipant() {
  const id = localStorage.getItem(ACTIVE_USER_KEY);
  return state.participants.find(p => p.id === id) || null;
}
function getStage(id) { return state.stages.find(s => Number(s.id) === Number(id)); }
function getSubmission(participant, missionId) { return participant?.submissions?.[missionId] || null; }
function stageIsUnlocked(participant, stageId) {
  if (Number(stageId) === 1) return true;
  if (isNextAppShell) return Array.isArray(participant?.completedStages) && participant.completedStages.includes(Number(stageId) - 1);
  return Boolean(participant?.quizzes?.[Number(stageId) - 1]);
}
function allMissionsApproved(participant, stage) {
  return stage.missions.length > 0 && stage.missions.every(m => getSubmission(participant, m.id)?.status === 'approved');
}
function stageIsDone(participant, stageId) {
  if (isNextAppShell) return Array.isArray(participant?.completedStages) && participant.completedStages.includes(Number(stageId));
  return Boolean(participant?.quizzes?.[Number(stageId)]);
}
function totalMissionCount() { return state.stages.reduce((sum, s) => sum + s.missions.length, 0); }
function approvedMissionCount(participant) {
  return state.stages.reduce((sum, s) => sum + s.missions.filter(m => getSubmission(participant, m.id)?.status === 'approved').length, 0);
}
function overallStageProgress(participant) {
  if (!participant) return 0;
  const total = state.stages.length;
  const done = state.stages.filter(s => stageIsDone(participant, s.id)).length;
  return Math.round(done / total * 100);
}
function stageStatus(participant, stage) {
  if (stageIsDone(participant, stage.id)) return 'done';
  if (stageIsUnlocked(participant, stage.id)) return 'available';
  return 'locked';
}

// Bridge the prototype's view state to real Next.js App Router URLs.
// The original standalone prototype remains usable at /prototype/index.html.
const isNextAppShell = Boolean(document.querySelector('[data-next-shell="true"]'));
let contentStatus = isNextAppShell ? 'loading' : 'ready';
let contentErrorMessage = '';
let contentErrorCode = '';

function applyRouteFromPath(pathname) {
  const path = String(pathname || '/').replace(/\/+$/, '') || '/';
  if (path === '/guide') {
    view = 'guide';
    return;
  }
  const stageMatch = path.match(/^\/stage\/(\d+)$/);
  if (stageMatch) {
    view = 'stage';
    selectedStageId = Number(stageMatch[1]);
    return;
  }
  const adminRoutes = {
    '/admin': 'overview',
    '/admin/submissions': 'submissions',
    '/admin/content': 'content',
    '/admin/participants': 'participants'
  };
  if (adminRoutes[path]) {
    view = 'admin';
    adminTab = adminRoutes[path];
    return;
  }
  view = 'home';
}

function pathForCurrentView() {
  if (view === 'guide') return '/guide';
  if (view === 'stage') return `/stage/${Number(selectedStageId) || 1}`;
  if (view === 'admin') {
    if (adminTab === 'submissions') return '/admin/submissions';
    if (adminTab === 'content') return '/admin/content';
    if (adminTab === 'participants') return '/admin/participants';
    return '/admin';
  }
  return '/';
}

function syncRouteToView() {
  if (!isNextAppShell) return;
  const target = pathForCurrentView();
  if (window.location.pathname !== target) {
    window.dispatchEvent(new CustomEvent('jubeat:navigate', { detail: target }));
  }
}

function toast(message) {
  const region = $('#toastRegion');
  const node = document.createElement('div');
  node.className = 'toast';
  node.textContent = message;
  region.appendChild(node);
  setTimeout(() => node.remove(), 3300);
}

function showApplyingOverlay(message = '수정사항을 반영하고 있어요.', description = '저장이 끝나면 현재 화면으로 돌아옵니다.') {
  let overlay = $('#adminApplyingOverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'adminApplyingOverlay';
    overlay.className = 'admin-applying-backdrop';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.innerHTML = `<div class="admin-applying-dialog"><span class="admin-applying-spinner" aria-hidden="true"></span><strong data-applying-title></strong><p data-applying-description></p></div>`;
    document.body.appendChild(overlay);
  }
  $('[data-applying-title]', overlay).textContent = message;
  $('[data-applying-description]', overlay).textContent = description;
  overlay.hidden = false;
  document.body.classList.add('is-applying-admin-change');
  return () => {
    overlay.hidden = true;
    document.body.classList.remove('is-applying-admin-change');
  };
}

function renderAdminPreservingScroll() {
  const x = window.scrollX;
  const y = window.scrollY;
  render();
  requestAnimationFrame(() => window.scrollTo(x, y));
}
function openModal(html) {
  modalContent.innerHTML = html;
  modalBackdrop.hidden = false;
  const focusable = $('input,button,textarea,select', modalContent);
  if (focusable) setTimeout(() => focusable.focus(), 20);
}
function closeModal() { modalBackdrop.hidden = true; modalContent.innerHTML = ''; }
$('#modalClose').addEventListener('click', closeModal);
modalBackdrop.addEventListener('click', e => { if (e.target === modalBackdrop) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modalBackdrop.hidden) closeModal(); });

function missionStatusText(status) {
  if (status === 'approved') return '승인 완료';
  if (status === 'pending') return '검수 대기';
  if (status === 'rejected') return '재제출 필요';
  return '도전 전';
}
function missionBoardMarkup(stage, participant) {
  const byPosition = new Map(stage.missions.map((mission, index) => [Number(mission.position), { mission, index }]));
  return Array.from({length:16}, (_, position) => {
    const entry = byPosition.get(position);
    if (!entry) return `<div class="jubeat-cell empty" aria-hidden="true"></div>`;
    const { mission, index } = entry;
    const status = getSubmission(participant, mission.id)?.status || 'new';
    const statusSymbol = status === 'approved' ? '✓' : status === 'pending' ? '…' : status === 'rejected' ? '!' : '';
    return `<button type="button" class="jubeat-cell mission-cell status-${status}" data-action="open-mission" data-stage="${stage.id}" data-mission="${mission.id}" title="MISSION ${index+1} · ${escapeHtml(mission.title)} · ${missionStatusText(status)}" aria-label="미션 ${index+1}: ${escapeHtml(mission.title)}, ${missionStatusText(status)}">
      <span class="cell-number">MISSION ${index+1}</span>
      <span class="cell-state">${statusSymbol || (status === 'new' ? '도전하기' : '')}</span>
    </button>`;
  }).join('');
}
function badgeForStatus(status) {
  if (status === 'approved') return '<span class="pill pill-approved">승인 완료</span>';
  if (status === 'pending') return '<span class="pill pill-pending">검수 대기</span>';
  if (status === 'rejected') return '<span class="pill pill-rejected">재제출 필요</span>';
  return '<span class="pill pill-new">도전 전</span>';
}
function openMissionModal(stageId, missionId) {
  const stage = getStage(stageId);
  const mission = stage?.missions.find(m => m.id === missionId);
  const participant = currentParticipant();
  if (!stage || !mission || !participant) return;
  const index = stage.missions.findIndex(m => m.id === missionId);
  const submission = getSubmission(participant, missionId);
  const status = submission?.status || 'new';
  const isSelf = mission.verification === 'self';
  let note = '아직 인증하지 않았어요. 미션에 도전해 보세요.';
  if (status === 'approved') note = isSelf ? '미션을 완료 처리했습니다.' : '운영진이 인증을 승인했어요.';
  else if (status === 'pending') note = '운영진의 확인을 기다리고 있어요.';
  else if (status === 'rejected') note = `반려 사유: ${escapeHtml(submission.reason || '사진을 확인하고 다시 제출해 주세요.')}`;
  let action = '';
  if (status === 'approved') action = '<button class="btn btn-success" disabled>✓ CLEAR</button>';
  else if (status === 'pending') action = '<button class="btn btn-outline" disabled>검수 대기 중</button>';
  else if (isSelf) action = `<button class="btn btn-yellow" data-action="self-complete" data-mission="${mission.id}" data-stage="${stage.id}">미션 완료</button>`;
  else action = `<button class="btn btn-primary" data-action="upload" data-mission="${mission.id}" data-stage="${stage.id}">${status === 'rejected' ? '사진 재제출' : '사진 제출하기'}</button>`;
  openModal(`<div class="mission-modal-kicker">STAGE 0${stage.id} · MISSION 0${index+1}</div>
    <h2 id="modalTitle">${escapeHtml(mission.title)}</h2>
    <div class="mission-modal-badges">${badgeForStatus(status)}<span class="pill ${isSelf ? 'pill-self' : 'pill-photo'}">${isSelf ? '체크형 미션' : '사진 인증'}</span></div>
    <p class="mission-modal-description">${escapeHtml(mission.description)}</p>
    <div class="mission-modal-note">${note}</div>
    <div class="modal-actions mission-modal-actions">${action}<button class="btn btn-outline" type="button" data-action="close-modal">닫기</button></div>`);
}

function renderHome() {
  const participant = currentParticipant();
  const total = totalMissionCount();
  const approved = approvedMissionCount(participant);
  const stageCards = state.stages.map(stage => {
    const status = stageStatus(participant, stage);
    const label = status === 'done' ? 'STAGE CLEAR' : status === 'available' ? (allMissionsApproved(participant, stage) ? 'QUIZ READY' : 'IN PROGRESS') : 'LOCKED';
    const icon = status === 'done' ? '✓' : status === 'available' ? '↗' : '⌑';
    return `<article class="stage-card ${status}">
      <div class="stage-top"><span class="stage-number">STAGE 0${stage.id}</span><span class="stage-lock">${icon}</span></div>
      <h3>${escapeHtml(stage.title)}</h3><p>${escapeHtml(stage.description)}</p>
      <div class="stage-bottom"><span class="stage-state">${label}</span><button class="stage-open" data-action="open-stage" data-stage="${stage.id}" ${status === 'locked' ? 'disabled' : ''} aria-label="스테이지 ${stage.id} 열기">›</button></div>
    </article>`;
  }).join('');
  app.innerHTML = `
    <section class="hero">
      <div class="hero-copy">
        <div class="eyebrow">WELCOME TO THE 4×4 WORLD</div>
        <h1>LET'S PLAY<br>jubeat!<span>유비트, 처음이어도 괜찮아!</span></h1>
        <p>${escapeHtml(state.settings.subtitle)}</p>
      </div>
      <div class="hero-art" aria-hidden="true">${Array.from({length:16},()=>'<span></span>').join('')}</div>
    </section>
    <section class="profile-bar">
      <div class="profile-main">
        <div class="avatar">${participant ? escapeHtml(participant.nickname.slice(0,1).toUpperCase()) : 'U'}</div>
        <div><div class="profile-name">${participant ? `${escapeHtml(participant.nickname)} 님, 반가워요!` : '도전자 등록하기'}</div><div class="profile-caption">${participant ? '나의 유비트 입문 퀘스트가 진행 중이에요.' : '닉네임을 등록하고 첫 번째 미션을 시작해 보세요.'}</div></div>
      </div>
      <div class="profile-actions">${participant ? `<button class="btn btn-outline" data-action="switch-profile">계정 설정</button><button class="btn btn-outline" data-action="login-another">다른 계정 로그인</button><button class="btn btn-yellow" data-action="open-stage" data-stage="${state.stages.find(s=>!stageIsDone(participant,s.id) && stageIsUnlocked(participant,s.id))?.id || 4}">이어하기 →</button>` : `<button class="btn btn-primary" data-action="register">도전 시작하기 →</button>`}</div>
    </section>
    <section class="progress-panel">
      <div class="progress-top"><strong>MY QUEST PROGRESS</strong><span class="progress-number">${participant ? state.stages.filter(s=>stageIsDone(participant,s.id)).length : 0} <small style="font:500 11px Pretendard;color:#938fa0">/ ${state.stages.length} STAGES</small></span></div>
      <div class="progress-track"><div class="progress-fill" style="width:${participant ? overallStageProgress(participant) : 0}%"></div></div>
      <div class="subtle" style="margin-top:10px">${participant ? `미션 승인 ${approved} / ${total} · 스테이지를 클리어할수록 다음 도전이 열립니다.` : '총 4개 스테이지를 순서대로 클리어해 보세요.'}</div>
    </section>
    <div class="section-head"><div><div class="section-kicker">QUEST MAP</div><h2>STAGE SELECT</h2></div><span class="subtle">하나씩 도전하며 유비트에 익숙해져 봐요.</span></div>
    <section class="stage-grid">${stageCards}</section>
    <div class="notice-strip"><span class="notice-icon">✦</span><span>${escapeHtml(state.settings.eventNote || '사진 인증 미션은 운영진 확인 후 승인됩니다. 모든 미션이 승인되면 곡 맞히기 퀴즈에 도전할 수 있어요.')}</span></div>
  `;
}

function renderStage(stageId) {
  const stage = getStage(stageId);
  const participant = currentParticipant();
  if (!stage) { view = 'home'; return render(); }
  if (!participant) { toast('먼저 도전자 닉네임을 등록해 주세요.'); view = 'home'; return render(); }
  if (isNextAppShell && !participant.progressLoaded) {
    app.innerHTML = '<section class="data-state-card" role="status"><div class="data-state-mark">U</div><div class="eyebrow">LOADING YOUR QUEST</div><h1>진행 상황을 확인하고 있어요.</h1><p>완료한 스테이지 정보를 불러오고 있습니다.</p><div class="data-state-loader" aria-label="불러오는 중"></div></section>';
    return;
  }
  if (!stageIsUnlocked(participant, stage.id)) { toast('이전 스테이지의 퀴즈를 먼저 클리어해 주세요.'); view = 'home'; return render(); }
  const approvedCount = stage.missions.filter(m => getSubmission(participant, m.id)?.status === 'approved').length;
  const pendingCount = stage.missions.filter(m => getSubmission(participant, m.id)?.status === 'pending').length;
  const canQuiz = allMissionsApproved(participant, stage);
  const quizDone = stageIsDone(participant, stage.id);
  let quizBody = '';
  if (quizDone) {
    quizBody = `<div class="quiz-complete-layout"><p class="quiz-question">정답을 맞혔어요! 다음 스테이지가 열렸습니다. ${stage.id === state.stages.length ? '모든 스테이지를 완료했어요. 축하합니다!' : '다음 스테이지로 이동해 보세요.'}</p><button class="btn btn-primary" data-action="${stage.id === state.stages.length ? 'show-reward' : 'open-stage'}" data-stage="${stage.id+1}">${stage.id === state.stages.length ? '보상 확인하기' : '다음 스테이지 →'}</button></div>`;
  } else if (!canQuiz) {
    quizBody = `<div class="quiz-info-layout"><div class="quiz-question">4×4 패널에 표시된 미션 칸을 모두 완료하고 운영진 승인을 받으면 퀴즈가 열려요.</div><div class="small-muted">현재 승인 ${approvedCount} / ${stage.missions.length}${pendingCount ? ` · 검수 대기 ${pendingCount}` : ''}</div></div>`;
  } else {
    quizBody = `<div class="quiz-active-layout"><div class="quiz-question">${escapeHtml(stage.quizPrompt || '이 패턴으로 유명한 대표곡은 무엇일까요?')}</div><form class="quiz-form" id="quizForm" data-stage="${stage.id}"><input class="text-input" name="answer" maxlength="120" autocomplete="off" placeholder="대표곡 제목을 입력해 주세요" required /><button class="btn btn-primary" type="submit">정답 제출 →</button></form><div class="quiz-hint">띄어쓰기와 문장부호는 구분하지 않습니다. 정답은 서버에서 확인합니다.</div></div>`;
  }
  app.innerHTML = `
    <button class="back-link" data-action="home">← 스테이지 목록으로</button>
    <section class="detail-hero"><div class="eyebrow">STAGE 0${stage.id} · BEGINNER QUEST</div><h1>${escapeHtml(stage.title)}</h1><p>${escapeHtml(stage.description)}</p></section>
    <section class="mission-board-section">
      <div class="section-head"><div><div class="section-kicker">YOUR 4×4 PANEL</div><h2>MISSION BOARD</h2></div><span class="subtle">${approvedCount} / ${stage.missions.length} CLEAR</span></div>
      <div class="stage-mission-layout">
        <aside class="mission-board-guide">
          <div class="board-progress"><div class="board-progress-top"><strong>MISSION PROGRESS</strong><b>${approvedCount}<small> / ${stage.missions.length}</small></b></div><div class="progress-track"><div class="progress-fill" style="width:${stage.missions.length ? approvedCount / stage.missions.length * 100 : 0}%"></div></div></div>
          <div class="board-guide-meta">
            <div class="board-legend"><span><i class="legend-dot legend-new"></i>도전 전</span><span><i class="legend-dot legend-pending"></i>검수 대기</span><span><i class="legend-dot legend-approved"></i>승인 완료</span></div>
            <p class="board-guide-copy">한 칸이 하나의 미션입니다. 패널의 마커를 눌러 도전 조건과 인증 방법을 확인하세요.</p>
          </div>
          ${pendingCount ? `<div class="board-wait-note">현재 ${pendingCount}개 미션이 운영진 검수를 기다리고 있어요.</div>` : ''}
        </aside>
        <div class="board-column">
          <div class="jubeat-panel-shell" aria-label="4×4 미션 패널"><div class="jubeat-panel-grid">${missionBoardMarkup(stage, participant)}</div></div>
          <div class="board-caption">노란색 마커를 눌러 각 미션의 상세 내용과 인증 방법을 확인하세요.</div>
        </div>
      </div>
    </section>
    <section class="quiz-panel ${canQuiz ? '' : 'disabled'}"><div class="quiz-title"><h2>✦ BONUS QUIZ</h2><span class="badge-admin">STAGE UNLOCK</span></div>${quizBody}</section>
  `;
  hydrateImages();
}
function renderGuide() {
  app.innerHTML = `
    <section class="detail-hero"><div class="eyebrow">HOW TO PLAY</div><h1>처음이어도, 함께라면 EASY!</h1><p>유비트를 처음 접하는 사람도 부담 없이 참여할 수 있도록 준비한 입문 이벤트입니다. 아래 순서대로 진행해 주세요.</p></section>
    <div class="section-head"><div><div class="section-kicker">QUEST FLOW</div><h2>HOW IT WORKS</h2></div></div>
    <section class="guide-grid">
      <article class="guide-card"><div class="guide-num">01</div><h3>도전자 등록</h3><p>참가자 페이지에서 사용할 닉네임을 등록하고 나만의 퀘스트를 시작합니다.</p></article>
      <article class="guide-card"><div class="guide-num">02</div><h3>패턴 미션 도전</h3><p>4×4 패널의 각 마커가 개별 미션입니다. 원하는 미션 칸을 눌러 도전 조건과 인증 방법을 확인합니다.</p></article>
      <article class="guide-card"><div class="guide-num">03</div><h3>인증 제출 및 검수</h3><p>사진 인증 미션은 플레이 화면을 촬영해 제출합니다. 운영진의 승인 또는 반려 결과를 확인해 주세요.</p></article>
      <article class="guide-card"><div class="guide-num">04</div><h3>대표곡 퀴즈</h3><p>스테이지의 모든 미션이 승인되면 해당 패턴과 관련된 대표곡을 맞히는 퀴즈가 열립니다.</p></article>
      <article class="guide-card"><div class="guide-num">05</div><h3>다음 단계 해금</h3><p>퀴즈 정답을 맞히면 다음 스테이지에 도전할 수 있습니다. 마지막 단계까지 도전해 보세요.</p></article>
      <article class="guide-card"><div class="guide-num">06</div><h3>보상 받기</h3><p>모든 스테이지를 클리어하면 이벤트 보상을 받을 수 있습니다. 보상 수령 방법은 운영진 안내를 확인해 주세요.</p></article>
    </section>
    <div class="notice-strip"><span class="notice-icon">ⓘ</span><span>현재 웹사이트는 이벤트 운영 방식 확인을 위한 프로토타입입니다. 실제 이벤트 일정, 장소, 곡, 패턴, 보상은 운영진 공지에 따릅니다.</span></div>
    <div style="margin-top:20px"><button class="btn btn-primary" data-action="home">미션 보러 가기 →</button></div>
  `;
}

function getAllSubmissions() {
  if (isNextAppShell) {
    return adminSubmissions.map(item => ({
      participant: { id: item.participantId, nickname: item.participantNickname },
      sub: { id: item.id, status: item.status, imageUrl: item.imageUrl, submittedAt: item.submittedAt, reviewedAt: item.reviewedAt, reason: item.reviewNote || '', remote: true },
      stage: { id: item.stageId || 0, title: item.stageTitle || '' },
      mission: { id: item.missionId, title: item.missionTitle },
      missionId: item.missionId,
    }));
  }
  const rows = [];
  for (const participant of state.participants) {
    for (const [missionId, sub] of Object.entries(participant.submissions || {})) {
      const stage = state.stages.find(s => s.missions.some(m => m.id === missionId));
      const mission = stage?.missions.find(m => m.id === missionId);
      if (stage && mission) rows.push({ participant, sub, stage, mission, missionId });
    }
  }
  return rows.sort((a,b) => new Date(b.sub.submittedAt || 0) - new Date(a.sub.submittedAt || 0));
}
function renderAdmin() {
  if (adminSessionLoading) {
    app.innerHTML = '<section class="data-state-card" role="status"><div class="data-state-mark">U</div><div class="eyebrow">ADMIN SESSION</div><h1>운영진 세션을 확인하고 있어요.</h1><p>잠시만 기다려 주세요.</p><div class="data-state-loader" aria-label="확인 중"></div></section>';
    return;
  }
  if (!adminAuthed) { showAdminLogin(); return; }
  const tabs = [ ['overview','▦','대시보드'], ['submissions','▣','제출물 검수'], ['content','✎','미션·퀴즈 관리'], ['participants','♙','참가자 관리'] ];
  const tabMarkup = tabs.map(([id,icon,label]) => `<button class="admin-tab ${adminTab===id?'active':''}" data-action="admin-tab" data-tab="${id}"><span class="tab-icon">${icon}</span>${label}</button>`).join('');
  app.innerHTML = `<div class="admin-layout">
    <aside class="admin-sidebar"><div class="admin-side-title"><strong>U'nit CONTROL</strong><span>EVENT MANAGEMENT</span></div>${tabMarkup}<button class="admin-tab" data-action="admin-refresh"><span class="tab-icon">↻</span>데이터 새로고침</button><button class="admin-tab" data-action="admin-exit"><span class="tab-icon">↪</span>로그아웃</button></aside>
    <section class="admin-main">${renderAdminTab()}</section>
  </div>`;
}
function renderAdminTab() {
  if (adminDataStatus === 'loading') return '<section class="data-state-card" role="status"><div class="data-state-mark">U</div><div class="eyebrow">LOADING ADMIN DATA</div><h1>제출물 정보를 불러오고 있어요.</h1><p>Supabase에서 참가자와 사진 제출 내역을 가져옵니다.</p><div class="data-state-loader" aria-label="불러오는 중"></div></section>';
  if (adminDataStatus === 'error') return `<section class="data-state-card data-state-error" role="alert"><div class="data-state-mark">!</div><div class="eyebrow">ADMIN DATA UNAVAILABLE</div><h1>운영 데이터를 불러오지 못했어요.</h1><p>${escapeHtml(adminDataError || '서버 환경변수와 Supabase 연결을 확인해 주세요.')}</p><button class="btn btn-primary" data-action="admin-refresh">다시 시도</button></section>`;

  const all = getAllSubmissions();
  const pending = all.filter(x=>x.sub.status==='pending');
  const approved = all.filter(x=>x.sub.status==='approved').length;
  const rejected = all.filter(x=>x.sub.status==='rejected').length;
  if (adminTab === 'overview') {
    return `<div class="admin-heading"><div><h1>운영 대시보드</h1><p>Supabase에 저장된 이벤트 제출 현황입니다.</p></div><span class="badge-admin">ADMIN MODE</span></div>
      <div class="stat-grid"><div class="stat-card"><span>전체 참가자</span><strong>${adminTotals.participants}</strong></div><div class="stat-card"><span>검수 대기</span><strong>${pending.length}</strong></div><div class="stat-card"><span>승인된 제출</span><strong>${approved}</strong></div><div class="stat-card"><span>반려된 제출</span><strong>${rejected}</strong></div></div>
      <section class="admin-panel"><div class="panel-head"><h2>최근 검수 대기</h2><button class="btn btn-outline" data-action="admin-tab" data-tab="submissions">전체 보기 →</button></div>${pending.length ? pending.slice(0,5).map(renderSubmissionRow).join('') : '<div class="empty-state"><div class="empty-icon">✓</div>현재 검수 대기 중인 제출물이 없습니다.</div>'}</section>
      <section class="admin-panel"><div class="panel-head"><h2>이벤트 설정 요약</h2><button class="btn btn-outline" data-action="admin-tab" data-tab="content">미션·퀴즈 관리 →</button></div><div class="subtle">${escapeHtml(state.settings.title)} · ${state.stages.length}개 스테이지 · 총 ${totalMissionCount()}개 미션</div><div class="subtle" style="margin-top:7px">이벤트·스테이지·미션 설정은 Supabase에 저장됩니다.</div></section>`;
  }
  if (adminTab === 'submissions') {
    return `<div class="admin-heading"><div><h1>제출물 검수</h1><p>사진을 확인하고 승인 또는 반려해 주세요.</p></div><span class="badge-admin">PENDING ${pending.length}</span></div>
      <section class="admin-panel"><div class="panel-head"><h2>검수 대기 목록</h2><span class="small-muted">${pending.length}건</span></div>${pending.length ? pending.map(renderSubmissionRow).join('') : '<div class="empty-state"><div class="empty-icon">✓</div>검수가 필요한 제출물이 없습니다.</div>'}</section>
      <section class="admin-panel"><div class="panel-head"><h2>최근 처리 내역</h2></div>${all.filter(x=>x.sub.status!=='pending').slice(0,10).map(renderSubmissionRow).join('') || '<div class="empty-state">아직 처리 내역이 없습니다.</div>'}</section>`;
  }
  if (adminTab === 'content') return renderQuizSettingsEditor();
  return renderParticipantsAdmin();
}
function readAdminStageAccordionState() {
  try {
    const saved = JSON.parse(localStorage.getItem(ADMIN_STAGE_ACCORDION_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}
function isAdminStageAccordionOpen(stageId, index) {
  const saved = readAdminStageAccordionState();
  const value = saved[String(stageId)];
  // 처음 사용하는 경우에는 첫 번째 스테이지만 펼쳐 간결하게 시작합니다.
  return typeof value === 'boolean' ? value : index === 0;
}
function persistAdminStageAccordionState(stageId, isOpen) {
  try {
    const saved = readAdminStageAccordionState();
    saved[String(stageId)] = Boolean(isOpen);
    localStorage.setItem(ADMIN_STAGE_ACCORDION_KEY, JSON.stringify(saved));
  } catch {
    // 저장소를 사용할 수 없는 환경에서도 아코디언 자체는 정상 동작합니다.
  }
}

function renderQuizSettingsEditor() {
  if (!adminContent?.stages?.length) {
    return '<section class="data-state-card"><div class="eyebrow">ADMIN CONTENT</div><h1>콘텐츠 정보를 불러오지 못했어요.</h1><p>데이터 새로고침을 눌러 다시 시도해 주세요.</p></section>';
  }

  const settings = adminContent.settings || state.settings;
  const activeMissionCount = adminContent.stages.reduce((sum, stage) => sum + stage.missions.filter(m => m.isActive).length, 0);
  const eventPanel = `<section class="admin-panel">
    <div class="panel-head"><h2>이벤트 기본 정보</h2><span class="badge-admin">EVENT SETTINGS</span></div>
    <form id="adminEventSettingsForm" class="form-grid">
      <div class="field"><label>이벤트 제목</label><input class="text-input" name="title" maxlength="100" value="${escapeHtml(settings.title || '')}" required /></div>
      <div class="field"><label>보상 문구</label><input class="text-input" name="reward" maxlength="160" value="${escapeHtml(settings.reward || '')}" /></div>
      <div class="field full"><label>메인 소개 문구</label><textarea class="text-area intro-textarea" name="subtitle" rows="4" maxlength="300" placeholder="메인 화면에 표시할 소개 문구를 입력해 주세요. 줄바꿈도 그대로 반영됩니다.">${escapeHtml(settings.subtitle || '')}</textarea><small>Enter로 줄을 나눌 수 있으며, 메인 화면에도 동일한 줄바꿈이 표시됩니다. 최대 300자.</small></div>
      <div class="field full"><label>참가자 안내 문구</label><textarea class="text-area" name="eventNote" maxlength="500">${escapeHtml(settings.eventNote || '')}</textarea></div>
      <div class="field full" style="display:flex;justify-content:flex-end"><button class="btn btn-primary" type="submit">이벤트 정보 저장</button></div>
    </form>
  </section>`;

  const stageCards = adminContent.stages.map((stage, stageIndex) => {
    const quizSettings = adminQuizSettings[String(stage.id)] || { quizPrompt: stage.quizPrompt || '', acceptedAnswers: [] };
    const answers = Array.isArray(quizSettings.acceptedAnswers) ? quizSettings.acceptedAnswers.join('\n') : '';
    const activeMissions = stage.missions.filter(m => m.isActive);
    const archivedMissions = stage.missions.filter(m => !m.isActive);
    const preview = Array.from({ length: 16 }, (_, position) => {
      const found = activeMissions.findIndex(m => Number(m.position) === position);
      return `<span class="admin-board-cell ${found >= 0 ? 'occupied' : ''}">${found >= 0 ? String(found + 1).padStart(2, '0') : ''}</span>`;
    }).join('');

    const accordionOpen = isAdminStageAccordionOpen(stage.id, stageIndex);
    const missionEditors = activeMissions.map((mission, index) => {
      const options = Array.from({ length: 16 }, (_, position) => `<option value="${position}" ${Number(mission.position) === position ? 'selected' : ''}>${position + 1}번 패널 · ${Math.floor(position / 4) + 1}행 ${position % 4 + 1}열</option>`).join('');
      return `<div class="mission-editor-item" data-mission-editor="${escapeHtml(mission.id)}">
        <div class="editor-item-top"><strong>MISSION ${String(index + 1).padStart(2, '0')}</strong><button class="btn btn-danger" type="button" data-action="archive-mission" data-stage="${stage.id}" data-mission="${escapeHtml(mission.id)}">미션 비활성화</button></div>
        <div class="form-grid">
          <div class="field"><label>미션 이름</label><input class="text-input" data-mission-field="title" maxlength="100" value="${escapeHtml(mission.title)}" /></div>
          <div class="field"><label>인증 방식</label><select class="select-input" data-mission-field="verification"><option value="photo" ${mission.verification === 'photo' ? 'selected' : ''}>사진 제출 후 운영진 검수</option><option value="self" ${mission.verification === 'self' ? 'selected' : ''}>참가자 직접 완료 체크</option></select></div>
          <div class="field"><label>4×4 패널 위치</label><select class="select-input" data-mission-field="position">${options}</select><small>각 활성 미션은 서로 다른 패널 칸을 사용합니다.</small></div>
          <div class="field full"><label>미션 설명 및 도전 조건</label><textarea class="text-area" data-mission-field="description" maxlength="1000">${escapeHtml(mission.description)}</textarea></div>
        </div>
      </div>`;
    }).join('');

    const archivedMarkup = archivedMissions.length ? `<details class="admin-panel" style="margin-top:14px"><summary style="cursor:pointer;font-weight:700">비활성 미션 ${archivedMissions.length}개 보기</summary>${archivedMissions.map(mission => `<div class="mission-editor-item"><div class="editor-item-top"><strong>${escapeHtml(mission.title)}</strong><button class="btn btn-outline" type="button" data-action="restore-mission" data-stage="${stage.id}" data-mission="${escapeHtml(mission.id)}">다시 활성화</button></div><small>기존 ${Number(mission.position) + 1}번 패널 · 제출 이력 보존</small><p class="small-muted">${escapeHtml(mission.description)}</p></div>`).join('')}</details>` : '';

    return `<details class="admin-panel stage-editor admin-stage-accordion" data-stage-editor="${stage.id}" data-stage-accordion="${stage.id}" ${accordionOpen ? 'open' : ''}>
      <summary class="admin-stage-accordion-summary">
        <span class="admin-stage-accordion-heading"><span class="admin-stage-accordion-kicker">STAGE 0${stage.id}</span><strong>${escapeHtml(stage.title)}</strong></span>
        <span class="badge-admin">${activeMissions.length}/16 ACTIVE</span>
        <span class="admin-stage-accordion-chevron" aria-hidden="true"></span>
      </summary>
      <div class="admin-stage-accordion-content">
      <div class="form-grid">
        <div class="field"><label>스테이지 이름</label><input class="text-input" data-stage-field="title" data-stage="${stage.id}" maxlength="80" value="${escapeHtml(stage.title)}" /></div>
        <div class="field full"><label>스테이지 설명</label><textarea class="text-area" data-stage-field="description" data-stage="${stage.id}" maxlength="500">${escapeHtml(stage.description)}</textarea></div>
      </div>
      <div style="display:flex;justify-content:flex-end;margin-top:12px"><button class="btn btn-primary" type="button" data-action="save-stage-content" data-stage="${stage.id}">스테이지 정보 저장</button></div>
      <div class="admin-board-preview-wrap"><div><strong>4×4 미션 배치 미리보기</strong><small>현재 활성화된 미션의 패널 위치입니다.</small></div><div class="admin-board-preview">${preview}</div></div>
      <section class="admin-panel" style="margin-top:18px">
        <div class="panel-head"><h2>BONUS QUIZ</h2><span class="badge-admin">${quizSettings.acceptedAnswers?.length || 0} ANSWERS</span></div>
        <div class="form-grid">
          <div class="field full"><label>퀴즈 문제</label><textarea class="text-area" data-quiz-prompt="${stage.id}" maxlength="300">${escapeHtml(quizSettings.quizPrompt || '')}</textarea></div>
          <div class="field full"><label>정답 및 허용 표기</label><textarea class="text-area" data-quiz-answers="${stage.id}" rows="3" maxlength="1500" placeholder="정답을 한 줄에 하나씩 입력해 주세요.">${escapeHtml(answers)}</textarea><small>한 줄에 하나씩 입력합니다. 정답은 참가자 브라우저에 전달되지 않습니다.</small></div>
        </div>
        <div style="display:flex;justify-content:flex-end;margin-top:12px"><button class="btn btn-primary" type="button" data-action="save-quiz-settings" data-stage="${stage.id}">퀴즈 설정 저장</button></div>
      </section>
      <div class="panel-head" style="margin-top:18px"><h2>패널 미션 ${activeMissions.length}/16</h2><button class="btn btn-yellow" type="button" data-action="add-mission" data-stage="${stage.id}" ${activeMissions.length >= 16 ? 'disabled' : ''}>+ 미션 추가</button></div>
      ${missionEditors || '<div class="empty-state">활성 미션이 없습니다. 미션을 추가해 주세요.</div>'}
      <div class="admin-save-all-row">
        <button class="btn btn-primary" type="button" data-action="save-stage-missions" data-stage="${stage.id}">변경사항 한 번에 저장</button>
      </div>
      ${archivedMarkup}
      </div>
    </details>`;
  }).join('');

  return `<div class="admin-heading"><div><h1>이벤트 · 미션 관리</h1><p>이벤트 기본 정보, 스테이지, 4×4 패널 미션과 보너스 퀴즈를 관리합니다. 저장한 내용은 Supabase에 반영됩니다.</p></div><span class="badge-admin">${adminContent.stages.length} STAGES · ${activeMissionCount} MISSIONS</span></div>
    ${eventPanel}${stageCards}`;
}
function renderSubmissionRow(row) {
  const {participant,sub,stage,mission} = row;
  const image = sub.imageUrl ? `<img src="${escapeHtml(sub.imageUrl)}" alt="제출 인증 사진" loading="lazy" />` : (sub.imageId ? `<img data-image-id="${escapeHtml(sub.imageId)}" alt="제출 인증 사진" />` : '<span>사진 없음</span>');
  const viewAttrs = sub.imageUrl ? `data-action="view-admin-image" data-image-url="${escapeHtml(sub.imageUrl)}"` : (sub.imageId ? `data-action="view-image" data-image="${escapeHtml(sub.imageId)}"` : '');
  const thumb = viewAttrs
    ? `<button type="button" class="submission-thumb submission-thumb-button" ${viewAttrs} aria-label="${escapeHtml(participant.nickname)} 제출 사진 크게 보기">${image}</button>`
    : `<div class="submission-thumb">${image}</div>`;
  const status = sub.status === 'pending' ? '<span class="pill pill-pending">검수 대기</span>' : sub.status === 'approved' ? '<span class="pill pill-approved">승인</span>' : '<span class="pill pill-rejected">반려</span>';
  const actions = sub.status === 'pending'
    ? `<div class="submission-actions"><button class="btn btn-success" data-action="approve" ${sub.remote ? `data-submission="${escapeHtml(sub.id)}"` : `data-user="${escapeHtml(participant.id)}" data-mission="${escapeHtml(mission.id)}"`}>승인</button><button class="btn btn-danger" data-action="reject" ${sub.remote ? `data-submission="${escapeHtml(sub.id)}"` : `data-user="${escapeHtml(participant.id)}" data-mission="${escapeHtml(mission.id)}"`}>반려</button></div>`
    : `<div class="submission-actions">${status}</div>`;
  return `<div class="submission-row">${thumb}<div class="submission-info"><strong>${escapeHtml(participant.nickname)} · ${escapeHtml(mission.title)}</strong><span>STAGE 0${stage.id} · ${dateLabel(sub.submittedAt)}${sub.reason ? ` · 반려 사유: ${escapeHtml(sub.reason)}` : ''}</span></div>${actions}</div>`;
}
function renderParticipantsAdmin() {
  if (isNextAppShell) {
    const rows = adminParticipants.map(participant => {
      const completed = Number(participant.completedStageCount || 0);
      const totalStages = Number(participant.totalStages || adminParticipantSummary.stages || 0);
      const approved = Number(participant.approvedMissions || 0);
      const totalMissions = Number(participant.totalMissions || 0);
      const pending = Number(participant.pendingMissions || 0);
      const rejected = Number(participant.rejectedMissions || 0);
      return `<tr>
        <td><strong>${escapeHtml(participant.nickname)}</strong><div class="small-muted">최근 활동 ${dateLabel(participant.lastActivityAt)}</div></td>
        <td><strong>${completed} / ${totalStages}</strong><div class="small-muted">스테이지 클리어</div></td>
        <td><strong>${approved} / ${totalMissions}</strong><div class="small-muted">승인 미션</div></td>
        <td><span class="participant-state-counts"><span class="pill pill-pending">대기 ${pending}</span><span class="pill pill-rejected">반려 ${rejected}</span></span></td>
        <td><button class="btn btn-outline" data-action="admin-view-participant" data-user="${escapeHtml(participant.id)}">상세 보기</button></td>
      </tr>`;
    }).join('');
    const summary = adminParticipantSummary || {};
    return `<div class="admin-heading"><div><h1>참가자 관리</h1><p>참가자별 미션 승인 현황과 스테이지 클리어 상태를 확인합니다.</p></div><div class="admin-live-status"><span class="admin-live-dot"></span><span>자동 동기화 · 15초</span><span class="small-muted">마지막 갱신 ${dateLabel(adminLastSyncedAt)}</span></div></div>
      <div class="stat-grid participant-stat-grid">
        <div class="stat-card"><span>전체 참가자</span><strong>${Number(summary.participants || adminParticipants.length)}</strong></div>
        <div class="stat-card"><span>스테이지 클리어</span><strong>${Number(summary.completedStages || 0)}</strong><small>누적 완료 건수</small></div>
        <div class="stat-card"><span>승인된 미션</span><strong>${Number(summary.approvedMissions || 0)}</strong><small>현재 활성 미션 기준</small></div>
        <div class="stat-card"><span>검수 대기</span><strong>${Number(summary.pendingMissions || 0)}</strong><small>최신 제출 상태 기준</small></div>
      </div>
      <section class="admin-panel"><div class="panel-head"><h2>참가자 진행 현황</h2><span class="small-muted">${adminParticipants.length}명 · 상세 보기에서 스테이지별 패널 확인</span></div>
        <div class="table-wrap"><table class="data-table participant-table"><thead><tr><th>참가자</th><th>클리어 스테이지</th><th>승인 미션</th><th>검수 상태</th><th>상세</th></tr></thead><tbody>${rows || '<tr><td colspan="5"><div class="empty-state"><div class="empty-icon">♙</div>아직 등록된 참가자가 없습니다.</div></td></tr>'}</tbody></table></div>
      </section><p class="participant-sync-note">진행 현황은 15초마다 자동으로 갱신됩니다. 다른 운영자가 검수한 결과도 잠시 후 반영됩니다.</p>`;
  }
  const rows = state.participants.map(p => `<tr><td><strong>${escapeHtml(p.nickname)}</strong><div class="small-muted">가입 ${dateLabel(p.createdAt)}</div></td><td>${state.stages.filter(s=>stageIsDone(p,s.id)).length} / ${state.stages.length}</td><td>${approvedMissionCount(p)} / ${state.stages.reduce((n,s)=>n+s.missions.length,0)}</td><td>${Math.round(overallStageProgress(p))}%</td><td><button class="btn btn-outline" data-action="admin-view-participant" data-user="${p.id}">상세</button> <button class="btn btn-danger" data-action="delete-participant" data-user="${p.id}">삭제</button></td></tr>`).join('');
  return `<div class="admin-heading"><div><h1>참가자 관리</h1><p>참가자별 진행 상황을 확인할 수 있습니다.</p></div><span class="badge-admin">${state.participants.length} USERS</span></div><section class="admin-panel"><div class="table-wrap"><table class="data-table"><thead><tr><th>참가자</th><th>클리어 스테이지</th><th>승인 미션</th><th>진행률</th><th>관리</th></tr></thead><tbody>${rows || '<tr><td colspan="5"><div class="empty-state">아직 등록된 참가자가 없습니다.</div></td></tr>'}</tbody></table></div></section>`;
}

function showRemoteParticipantDetails(participantId) {
  const participant = adminParticipants.find(item => item.id === participantId);
  if (!participant) return toast('참가자 정보를 찾을 수 없습니다. 목록을 새로고침해 주세요.');

  const statusMeta = {
    approved: { label: '승인', className: 'approved' },
    pending: { label: '검수 대기', className: 'pending' },
    rejected: { label: '반려', className: 'rejected' },
    not_submitted: { label: '미제출', className: 'not-submitted' },
  };

  const stageCards = (participant.stages || []).map(stage => {
    const missions = Array.isArray(stage.missions) ? stage.missions : [];
    const cells = Array.from({ length: 16 }, (_, position) => {
      const mission = missions.find(item => Number(item.panelPosition) === position);
      if (!mission) {
        return '<div class="participant-board-cell is-empty" aria-hidden="true"></div>';
      }
      const status = statusMeta[mission.status] || statusMeta.not_submitted;
      const missionNumber = Number(mission.number || mission.sortOrder || missions.indexOf(mission) + 1);
      const details = [
        `MISSION ${missionNumber}`,
        mission.title || '',
        status.label,
        mission.reviewNote ? `반려 사유: ${mission.reviewNote}` : '',
      ].filter(Boolean).join(' · ');
      return `<div class="participant-board-cell is-${status.className}" role="img" aria-label="${escapeHtml(details)}" title="${escapeHtml(details)}"><span>${missionNumber}</span></div>`;
    }).join('');

    return `<section class="participant-detail-stage">
      <div class="participant-detail-stage-head">
        <strong>STAGE 0${stage.id} · ${escapeHtml(stage.title)}</strong>
        <span class="${stage.isCompleted ? 'pill pill-approved' : 'pill pill-neutral'}">${stage.isCompleted ? '클리어' : '진행 중'}</span>
      </div>
      ${missions.length
        ? `<div class="participant-stage-board" role="group" aria-label="Stage ${stage.id} 미션 상태 패널">${cells}</div>
           <div class="participant-board-legend">
             <span><i class="is-approved"></i>승인</span>
             <span><i class="is-pending"></i>검수 대기</span>
             <span><i class="is-rejected"></i>반려</span>
             <span><i class="is-not-submitted"></i>미제출</span>
           </div>`
        : '<p class="small-muted">활성 미션이 없습니다.</p>'}
      ${stage.completedAt ? `<small class="small-muted participant-stage-completed-at">클리어 일시 ${dateLabel(stage.completedAt)}</small>` : ''}
    </section>`;
  }).join('');

  openModal(`<div class="participant-detail-modal">
    <div class="eyebrow">PARTICIPANT PROGRESS</div>
    <h2 id="modalTitle">${escapeHtml(participant.nickname)} 진행 현황</h2>
    <p>가입 ${dateLabel(participant.createdAt)} · 최근 활동 ${dateLabel(participant.lastActivityAt)}</p>
    <div class="participant-detail-summary">
      <div><span>스테이지 클리어</span><strong>${Number(participant.completedStageCount || 0)} / ${Number(participant.totalStages || 0)}</strong></div>
      <div><span>승인 미션</span><strong>${Number(participant.approvedMissions || 0)} / ${Number(participant.totalMissions || 0)}</strong></div>
    </div>
    ${stageCards}
    <div class="modal-actions">
      <button class="btn btn-danger" data-action="delete-remote-participant" data-user="${escapeHtml(participant.id)}">참가자 데이터 삭제</button>
      <button class="btn btn-primary" data-action="close-modal">닫기</button>
    </div>
  </div>`);
}

function showRemoteParticipantDeleteConfirm(participantId) {
  const participant = adminParticipants.find(item => item.id === participantId);
  if (!participant) return toast('참가자 정보를 찾을 수 없습니다. 목록을 새로고침해 주세요.');

  openModal(`<div class="participant-delete-confirm">
    <div class="eyebrow">IRREVERSIBLE ACTION</div>
    <h2 id="modalTitle">참가자 데이터 삭제</h2>
    <p><strong>${escapeHtml(participant.nickname)}</strong> 참가자와 연결된 데이터를 모두 삭제합니다.</p>
    <div class="participant-delete-warning" role="note" aria-label="삭제 안내">
      <div class="participant-delete-warning-heading"><span aria-hidden="true">!</span><strong>삭제되는 항목</strong></div>
      <ul>
        <li>참가자 닉네임 및 익명 인증 계정</li>
        <li>모든 스테이지 제출·검수 기록</li>
        <li>스테이지 클리어 기록</li>
        <li>제출 사진</li>
      </ul>
      <p>삭제 후에는 복구할 수 없습니다.</p>
    </div>
    <form id="deleteRemoteParticipantForm" data-user="${escapeHtml(participant.id)}">
      <div class="field">
        <label>실수로 삭제하지 않도록 닉네임을 그대로 입력해 주세요.</label>
        <input class="text-input" name="confirmationNickname" maxlength="20" autocomplete="off" placeholder="${escapeHtml(participant.nickname)}" required />
      </div>
      <div class="modal-actions">
        <button class="btn btn-outline" type="button" data-action="close-modal">취소</button>
        <button class="btn btn-danger" type="submit">참가자 데이터 모두 삭제</button>
      </div>
    </form>
  </div>`);
}

async function deleteRemoteParticipant(participantId, confirmationNickname) {
  const participant = adminParticipants.find(item => item.id === participantId);
  if (!participant) return toast('참가자 정보를 찾을 수 없습니다. 목록을 새로고침해 주세요.');
  if (confirmationNickname !== participant.nickname) return toast('닉네임이 일치하지 않습니다. 다시 확인해 주세요.');

  const hideOverlay = showApplyingOverlay('참가자와 연결된 데이터 및 사진을 정리하고 있어요.');
  try {
    const result = await requestAdminJson(`/api/admin/participants/${encodeURIComponent(participantId)}`, {
      method: 'DELETE',
      body: JSON.stringify({ confirmationNickname }),
    });

    await loadAdminData(false);
    closeModal();
    renderAdminPreservingScroll();

    if (result.storageCleanupComplete === false) {
      toast(result.message || '참가자 데이터는 삭제했지만 일부 사진 파일 정리가 완료되지 않았습니다.');
    } else {
      toast(`${participant.nickname} 참가자와 연결된 테스트 데이터가 삭제되었습니다.`);
    }
  } catch (error) {
    if (error.status === 401) {
      adminAuthed = false;
      stopAdminAutoRefresh();
      closeModal();
      showAdminLogin('운영진 세션이 만료되었습니다. 다시 로그인해 주세요.');
      return;
    }
    toast(error instanceof Error ? error.message : '참가자 데이터를 삭제하지 못했습니다. 목록을 새로고침해 상태를 확인해 주세요.');
  } finally {
    hideOverlay();
  }
}

function showAdminLogin(message = '') {
  openModal(`<h2 id="modalTitle">운영진 로그인</h2><p>이벤트 관리 페이지에 접근하려면 운영진 PIN을 입력해 주세요.</p>${message ? `<p class="admin-login-error" role="alert">${escapeHtml(message)}</p>` : ''}<form id="adminLoginForm"><div class="field"><label>관리자 PIN</label><input class="text-input" name="pin" type="password" inputmode="numeric" autocomplete="current-password" placeholder="PIN 입력" required /></div><div class="modal-actions"><button class="btn btn-outline" type="button" data-action="close-modal">취소</button><button class="btn btn-primary" type="submit">로그인</button></div></form><p class="small-muted">운영진 인증은 서버에서 확인하며 세션은 이 브라우저에 안전한 쿠키로 유지됩니다.</p>`);
}
function showRegisterModal(mode = 'register', forceLogin = false) {
  const participant = forceLogin ? null : currentParticipant();

  if (!isNextAppShell) {
    const isRename = Boolean(participant);
    openModal(`<h2 id="modalTitle">${isRename ? '닉네임 변경' : '도전자 등록하기'}</h2><p>${isRename ? '현재 참가자 계정의 닉네임을 변경합니다. 미션 진행 정보는 유지됩니다.' : '이벤트에서 사용할 닉네임을 입력해 주세요.'}</p><form id="registerForm"><div class="field"><label>닉네임</label><input class="text-input" name="nickname" maxlength="16" value="${isRename ? escapeHtml(participant.nickname) : ''}" placeholder="예: 유비트뉴비" required /></div><div class="modal-actions"><button class="btn btn-outline" type="button" data-action="close-modal">취소</button><button class="btn btn-primary" type="submit">${isRename ? '닉네임 저장' : '등록하고 시작 →'}</button></div></form>`);
    return;
  }

  if (participant) {
    const isLinked = participant.isAnonymous === false;
    openModal(`<h2 id="modalTitle">계정 설정</h2><p>${isLinked ? '닉네임을 변경하거나 PIN을 재설정할 수 있습니다. 기존 미션 진행 정보는 유지됩니다.' : '현재 브라우저에 저장된 참가자 계정을 닉네임 + PIN 로그인 계정으로 연결합니다. 기존 미션 진행 정보는 그대로 유지됩니다.'}</p><form id="participantCredentialsForm"><div class="field"><label>닉네임</label><input class="text-input" name="nickname" maxlength="16" value="${escapeHtml(participant.nickname)}" required /></div><div class="field"><label>PIN (숫자 6~8자리)</label><input class="text-input" name="pin" type="password" inputmode="numeric" pattern="[0-9]{6,8}" minlength="6" maxlength="8" autocomplete="new-password" placeholder="새로 설정할 6~8자리 PIN" required /></div><div class="field"><label>PIN 확인</label><input class="text-input" name="pinConfirm" type="password" inputmode="numeric" pattern="[0-9]{6,8}" minlength="6" maxlength="8" autocomplete="new-password" placeholder="PIN을 한 번 더 입력" required /></div><div class="modal-actions"><button class="btn btn-outline" type="button" data-action="close-modal">취소</button><button class="btn btn-primary" type="submit">${isLinked ? '계정 정보 저장' : '계정 연결하기'}</button></div></form><p class="small-muted">PIN을 잊으면 기존에 로그인된 브라우저가 없는 경우 계정을 복구하기 어렵습니다. 다른 서비스에서 사용하는 비밀번호는 피하고 PIN을 안전하게 기억해 주세요.</p>`);
    return;
  }

  const isLogin = mode === 'login';
  const form = isLogin
    ? `<form id="participantLoginForm"><div class="field"><label>닉네임</label><input class="text-input" name="nickname" maxlength="16" autocomplete="username" placeholder="등록한 닉네임" required /></div><div class="field"><label>PIN (숫자 6~8자리)</label><input class="text-input" name="pin" type="password" inputmode="numeric" pattern="[0-9]{6,8}" minlength="6" maxlength="8" autocomplete="current-password" placeholder="6~8자리 PIN" required /></div><div class="modal-actions"><button class="btn btn-outline" type="button" data-action="close-modal">취소</button><button class="btn btn-primary" type="submit">로그인하고 이어하기 →</button></div></form>`
    : `<form id="registerForm"><div class="field"><label>닉네임</label><input class="text-input" name="nickname" maxlength="16" autocomplete="username" placeholder="예: 유비트뉴비" required /></div><div class="field"><label>PIN (숫자 6~8자리)</label><input class="text-input" name="pin" type="password" inputmode="numeric" pattern="[0-9]{6,8}" minlength="6" maxlength="8" autocomplete="new-password" placeholder="직접 정한 6~8자리 PIN" required /></div><div class="field"><label>PIN 확인</label><input class="text-input" name="pinConfirm" type="password" inputmode="numeric" pattern="[0-9]{6,8}" minlength="6" maxlength="8" autocomplete="new-password" placeholder="PIN을 한 번 더 입력" required /></div><div class="modal-actions"><button class="btn btn-outline" type="button" data-action="close-modal">취소</button><button class="btn btn-primary" type="submit">등록하고 시작 →</button></div></form>`;

  openModal(`<h2 id="modalTitle">${isLogin ? '기존 참가자 로그인' : '도전자 등록하기'}</h2><p>${isLogin ? '등록할 때 사용한 닉네임과 PIN을 입력하면 다른 브라우저에서도 진행 상황을 이어갈 수 있습니다.' : '닉네임과 6~8자리 PIN을 등록하면 다른 브라우저에서도 같은 계정으로 이어갈 수 있습니다.'}</p><div class="participant-auth-tabs"><button type="button" class="participant-auth-tab ${isLogin ? '' : 'is-active'}" data-action="participant-auth-mode" data-mode="register">처음 참가</button><button type="button" class="participant-auth-tab ${isLogin ? 'is-active' : ''}" data-action="participant-auth-mode" data-mode="login">기존 참가자 로그인</button></div>${form}<p class="small-muted">PIN은 Supabase 인증 시스템에 안전하게 저장되며, 실제 이메일 주소는 필요하지 않습니다. PIN을 잊으면 계정 복구가 어려울 수 있으니 안전하게 기억해 주세요.</p>`);
}
function showReward() {
  const p = currentParticipant();
  openModal(`<div style="text-align:center;padding:8px 0 3px"><div style="font-size:42px">🏆</div><h2 id="modalTitle" style="margin:10px 0">QUEST COMPLETE!</h2><p>${escapeHtml(p?.nickname || '도전자')} 님, 모든 스테이지를 클리어했어요!</p><div style="margin:17px 0;padding:17px;background:#fff9e8;border-radius:12px;color:#211943;font-family:'Gmarket Sans';font-size:16px">${escapeHtml(state.settings.reward)}</div><p>보상 수령 방법은 이벤트 운영진에게 문의해 주세요.</p><button class="btn btn-primary" data-action="close-modal">완료</button></div>`);
}

// IndexedDB photo storage
function openMediaDb() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('이 브라우저는 IndexedDB를 지원하지 않습니다.'));
  if (!mediaDbPromise) mediaDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => { const db = request.result; if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('사진 저장소를 열 수 없습니다.'));
  });
  return mediaDbPromise;
}
async function compressImage(file) {
  if (!file.type.startsWith('image/')) throw new Error('이미지 파일만 업로드할 수 있습니다.');
  if (file.size > 15 * 1024 * 1024) throw new Error('사진은 15MB 이하로 업로드해 주세요.');
  try {
    const bitmap = await createImageBitmap(file);
    const max = 1500;
    const ratio = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    return await new Promise(resolve => canvas.toBlob(blob => resolve(blob || file), 'image/jpeg', .78));
  } catch (err) {
    if (err.message && err.message.includes('15MB')) throw err;
    return file;
  }
}
async function storePhoto(file) {
  const blob = await compressImage(file);
  const id = uid('photo');
  const db = await openMediaDb();
  await new Promise((resolve,reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(blob, id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error('사진을 저장하지 못했습니다.'));
  });
  return id;
}
async function getPhotoBlob(id) {
  const db = await openMediaDb();
  return new Promise((resolve,reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const request = tx.objectStore(DB_STORE).get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}
async function hydrateImages() {
  const elements = $$('[data-image-id]');
  for (const el of elements) {
    const id = el.dataset.imageId;
    if (!id) continue;
    try {
      let url = mediaUrlCache.get(id);
      if (!url) {
        const blob = await getPhotoBlob(id);
        if (!blob) continue;
        url = URL.createObjectURL(blob);
        mediaUrlCache.set(id, url);
      }
      if (el.tagName === 'IMG') el.src = url;
    } catch (err) { console.warn('사진 미리보기를 불러오지 못했습니다.', err); }
  }
}

async function completeSelfMission(missionId, stageId, button) {
  if (!missionId) return;
  const originalText = button?.textContent || '미션 완료';
  if (button) { button.disabled = true; button.textContent = '저장 중…'; }
  try {
    const response = await fetch('/api/missions/self-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ missionId }),
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || `미션 완료 저장에 실패했습니다. (HTTP ${response.status})`);

    const participant = currentParticipant();
    if (!participant) throw new Error('참가자 정보를 찾을 수 없습니다. 다시 등록해 주세요.');
    participant.submissions ||= {};
    const submission = data.submission || {};
    participant.submissions[missionId] = {
      id: submission.id || data.submissionId || null,
      status: 'approved',
      submittedAt: submission.submittedAt || new Date().toISOString(),
      reviewedAt: submission.reviewedAt || new Date().toISOString(),
      reason: '',
      selfCheck: true,
      remote: true,
    };
    saveState();
    closeModal();
    selectedStageId = Number(stageId || selectedStageId || 1);
    view = 'stage';
    render();
    toast('미션을 완료 처리했습니다!');
  } catch (error) {
    if (button) { button.disabled = false; button.textContent = originalText; }
    toast(error instanceof Error ? error.message : '미션 완료를 저장하지 못했습니다.');
  }
}

// Actions
app.addEventListener('click', async e => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  if (action === 'retry-content') { window.dispatchEvent(new CustomEvent('jubeat:reload-content')); }
  else if (action === 'home') { view = 'home'; render(); window.scrollTo(0,0); }
  else if (action === 'register') showRegisterModal();
  else if (action === 'switch-profile') showRegisterModal();
  else if (action === 'login-another') showRegisterModal('login', true);
  else if (action === 'choose-profile') { localStorage.setItem(ACTIVE_USER_KEY, btn.dataset.user); closeModal(); view='home'; render(); toast('도전자를 변경했습니다.'); }
  else if (action === 'open-stage') { if (btn.disabled) return; selectedStageId = Number(btn.dataset.stage); view='stage'; render(); window.scrollTo(0,0); }
  else if (action === 'open-mission') openMissionModal(btn.dataset.stage, btn.dataset.mission);
  else if (action === 'upload') { fileInput.dataset.mission = btn.dataset.mission; fileInput.dataset.stage = btn.dataset.stage; fileInput.click(); }
  else if (action === 'self-complete') {
    if (isNextAppShell) void completeSelfMission(btn.dataset.mission, btn.dataset.stage, btn);
    else {
      const p = currentParticipant(); if (!p) return;
      const mission = btn.dataset.mission;
      p.submissions ||= {}; p.submissions[mission] = { status:'approved', submittedAt:new Date().toISOString(), reviewedAt:new Date().toISOString(), selfCheck:true };
      saveState(); render(); toast('미션을 완료 처리했습니다!');
    }
  }
  else if (action === 'admin-tab') { adminTab = btn.dataset.tab; render(); }
  else if (action === 'admin-refresh') { void loadAdminData(); }
  else if (action === 'admin-exit') { void logoutAdmin(); }
  else if (action === 'approve') {
    if (isNextAppShell) void reviewRemoteSubmission(btn.dataset.submission, 'approved');
    else reviewSubmission(btn.dataset.user, btn.dataset.mission, 'approved');
  }
  else if (action === 'reject') {
    if (isNextAppShell) openRejectModal(btn.dataset.submission);
    else openRejectModal(btn.dataset.user, btn.dataset.mission);
  }
  else if (action === 'view-admin-image') showAdminImageModal(btn.dataset.imageUrl);
  else if (action === 'view-image') { const id=btn.dataset.image; await showPhotoModal(id); }
  else if (action === 'toggle-editor') { const body=$(`#stageEditor${btn.dataset.stage}`); body?.classList.toggle('hidden'); }
  else if (action === 'save-event-settings') void saveEventSettings(btn);
  else if (action === 'save-stage-content') void saveAdminStage(btn.dataset.stage, btn);
  else if (action === 'save-quiz-settings') void saveQuizSettings(btn.dataset.stage, btn);
  else if (action === 'save-stage-missions') void saveStageMissions(btn.dataset.stage, btn);
  else if (action === 'add-mission') void addMission(btn.dataset.stage, btn);
  else if (action === 'archive-mission') void archiveMission(btn.dataset.stage, btn.dataset.mission, btn);
  else if (action === 'restore-mission') void restoreMission(btn.dataset.stage, btn.dataset.mission, btn);
  else if (action === 'delete-participant') deleteParticipant(btn.dataset.user);
  else if (action === 'admin-view-participant') { if (isNextAppShell) showRemoteParticipantDetails(btn.dataset.user); else showParticipantDetails(btn.dataset.user); }
  else if (action === 'delete-remote-participant') { if (isNextAppShell) showRemoteParticipantDeleteConfirm(btn.dataset.user); }
  else if (action === 'show-reward') showReward();
  else if (action === 'close-modal') closeModal();
});

$('#adminEntry').addEventListener('click', () => {
  if (!isNextAppShell) {
    toast('운영진 기능은 Next.js 서버에서 실행할 때 사용할 수 있습니다.');
    return;
  }
  adminTab = 'overview';
  void openAdminConsole();
});
$$('.nav-link').forEach(btn => btn.addEventListener('click', () => {
  $$('.nav-link').forEach(x=>x.classList.toggle('active', x===btn));
  view = btn.dataset.route; render(); window.scrollTo(0,0);
}));

modalContent.addEventListener('click', e => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  if (btn.dataset.action === 'close-modal') closeModal();
  else if (btn.dataset.action === 'participant-auth-mode') showRegisterModal(btn.dataset.mode || 'register', true);
  else if (btn.dataset.action === 'upload') {
    fileInput.dataset.mission = btn.dataset.mission;
    fileInput.dataset.stage = btn.dataset.stage;
    closeModal();
    fileInput.click();
  } else if (btn.dataset.action === 'self-complete') {
    if (isNextAppShell) void completeSelfMission(btn.dataset.mission, btn.dataset.stage, btn);
    else {
      const p = currentParticipant();
      if (!p) return;
      p.submissions ||= {};
      p.submissions[btn.dataset.mission] = { status:'approved', submittedAt:new Date().toISOString(), reviewedAt:new Date().toISOString(), selfCheck:true };
      closeModal(); saveState(); render(); toast('미션을 완료 처리했습니다!');
    }
  } else if (btn.dataset.action === 'choose-profile') {
    localStorage.setItem(ACTIVE_USER_KEY, btn.dataset.user);
    closeModal(); view='home'; render(); toast('도전자를 변경했습니다.');
  } else if (btn.dataset.action === 'register') showRegisterModal();
  else if (btn.dataset.action === 'delete-remote-participant') {
  if (isNextAppShell) {
    showRemoteParticipantDeleteConfirm(btn.dataset.user);
  }
  }
});

app.addEventListener('click', e => {
  const summary = e.target.closest('.admin-stage-accordion-summary');
  if (!summary) return;
  const accordion = summary.closest('details[data-stage-accordion]');
  if (!accordion) return;
  window.setTimeout(() => {
    persistAdminStageAccordionState(accordion.dataset.stageAccordion, accordion.open);
  }, 0);
});

app.addEventListener('change', e => {
  const field = e.target.closest('[data-mission-field="position"]');
  if (!field) return;
  const stageRoot = field.closest('[data-stage-editor]');
  if (!stageRoot) return;
  const preview = $('.admin-board-preview', stageRoot);
  if (!preview) return;
  const cells = Array.from({ length: 16 }, () => '');
  $$('.mission-editor-item[data-mission-editor]', stageRoot).forEach((item, index) => {
    const positionField = $('[data-mission-field="position"]', item);
    const position = Number(positionField?.value);
    if (Number.isInteger(position) && position >= 0 && position < 16) {
      cells[position] = String(index + 1).padStart(2, '0');
    }
  });
  preview.innerHTML = cells.map(value => `<span class="admin-board-cell ${value ? 'occupied' : ''}">${value}</span>`).join('');
  const positions = $$('.mission-editor-item [data-mission-field="position"]', stageRoot).map(select => Number(select.value));
  const hasDuplicate = new Set(positions).size !== positions.length;
  stageRoot.classList.toggle('has-position-conflict', hasDuplicate);
});

app.addEventListener('submit', e => {
  if (e.target?.id === 'adminEventSettingsForm') {
    e.preventDefault();
    void saveEventSettings(e.submitter instanceof HTMLButtonElement ? e.submitter : null);
  }
});

modalContent.addEventListener('submit', e => {
  if (['registerForm', 'participantCredentialsForm'].includes(e.target.id)) {
    e.preventDefault();
    const formData = new FormData(e.target);
    const nickname = String(formData.get('nickname') || '').trim();
    const pin = String(formData.get('pin') || '');
    const pinConfirm = String(formData.get('pinConfirm') || '');
    if (!nickname) return;
    if (nickname.length > 16) { toast('닉네임은 16자 이하로 입력해 주세요.'); return; }
    if (!/^\d{6,8}$/.test(pin)) { toast('PIN은 숫자 6~8자리로 입력해 주세요.'); return; }
    if (pin !== pinConfirm) { toast('PIN 확인이 일치하지 않습니다.'); return; }
    const submitButton = $('button[type="submit"]', e.target);
    if (submitButton) { submitButton.disabled = true; submitButton.textContent = '저장 중…'; }
    const eventName = e.target.id === 'registerForm' ? 'jubeat:register-participant' : 'jubeat:update-participant-credentials';
    window.dispatchEvent(new CustomEvent(eventName, { detail: { nickname, pin } }));
  }
  if (e.target.id === 'participantLoginForm') {
    e.preventDefault();
    const formData = new FormData(e.target);
    const nickname = String(formData.get('nickname') || '').trim();
    const pin = String(formData.get('pin') || '');
    if (!nickname || nickname.length > 16) { toast('닉네임을 확인해 주세요.'); return; }
    if (!/^\d{6,8}$/.test(pin)) { toast('PIN은 숫자 6~8자리로 입력해 주세요.'); return; }
    const submitButton = $('button[type="submit"]', e.target);
    if (submitButton) { submitButton.disabled = true; submitButton.textContent = '로그인 중…'; }
    window.dispatchEvent(new CustomEvent('jubeat:login-participant', { detail: { nickname, pin } }));
  }
  if (e.target.id === 'adminLoginForm') {
    e.preventDefault();
    const pin = String(new FormData(e.target).get('pin') || '');
    const button = $('button[type="submit"]', e.target);
    if (button) { button.disabled = true; button.textContent = '확인 중…'; }
    void performAdminLogin(pin, button);
  }
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  const missionId = fileInput.dataset.mission;
  const stageId = Number(fileInput.dataset.stage);
  fileInput.value = '';
  if (!file || !missionId) return;
  const p = currentParticipant();
  if (!p) return toast('도전자 정보를 확인할 수 없습니다.');

  try {
    if (isNextAppShell) {
      const compressed = await compressImage(file);
      if (compressed.size > 8 * 1024 * 1024) {
        throw new Error('압축된 사진이 8MB를 초과합니다. 더 작은 사진을 선택해 주세요.');
      }
      openModal(`<div style="text-align:center;padding:18px 8px"><div class="upload-spinner" aria-hidden="true"></div><h2 id="modalTitle">인증 사진 업로드 중</h2><p>사진을 안전하게 저장하고 제출 기록을 남기고 있어요.</p><p class="small-muted">창을 닫지 말고 잠시 기다려 주세요.</p></div>`);
      window.dispatchEvent(new CustomEvent('jubeat:submit-evidence', {
        detail: { participantId: p.id, missionId, stageId, file: compressed }
      }));
      return;
    }

    // Standalone prototype fallback; the Next.js app uses Supabase Storage above.
    const imageId = await storePhoto(file);
    p.submissions ||= {};
    const previous = p.submissions[missionId];
    p.submissions[missionId] = { status:'pending', imageId, submittedAt:new Date().toISOString(), reason:'', previousImageId:previous?.imageId || null };
    saveState(); view='stage'; render(); toast('사진을 제출했습니다. 운영진의 검수를 기다려 주세요.');
  } catch (err) {
    toast(err.message || '사진을 제출하지 못했습니다.');
  }
});

app.addEventListener('submit', e => {
  if (e.target.id === 'quizForm') {
    e.preventDefault();
    const form = e.target;
    const stageId = Number(form.dataset.stage);
    const participant = currentParticipant();
    const answer = String(new FormData(form).get('answer') || '').trim();
    if (!participant || !answer) return;

    if (isNextAppShell) {
      const button = $('button[type="submit"]', form);
      const originalText = button?.textContent || '정답 제출 →';
      if (button) { button.disabled = true; button.textContent = '정답 확인 중…'; }
      fetch('/api/quiz/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stageId, answer }),
        cache: 'no-store',
      }).then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const error = new Error(data.message || `정답을 확인하지 못했습니다. (HTTP ${response.status})`);
          error.status = response.status;
          throw error;
        }
        window.dispatchEvent(new CustomEvent('jubeat:quiz-submitted', {
          detail: { participantId: participant.id, completedStage: stageId, completedStages: data.completedStages || [] },
        }));
      }).catch(error => {
        console.error('퀴즈 제출 오류:', error);
        toast(error instanceof Error ? error.message : '정답을 확인하지 못했습니다.');
      }).finally(() => {
        if (button && button.isConnected) { button.disabled = false; button.textContent = originalText; }
      });
      return;
    }

    const stage = getStage(stageId);
    if (!stage) return;
    if (normalizeAnswer(answer) === normalizeAnswer(stage.quizAnswer)) {
      const p = currentParticipant();
      p.quizzes ||= {}; p.quizzes[stageId] = true; p.quizClearedAt ||= {}; p.quizClearedAt[stageId] = new Date().toISOString();
      saveState(); render(); toast(stageId === state.stages.length ? '모든 스테이지를 클리어했습니다! 축하합니다!' : '정답입니다! 다음 스테이지가 해금됐어요.');
    } else toast('아쉽지만 정답이 아닙니다. 다시 생각해 보세요!');
  }
  if (e.target.id === 'settingsForm') {
    e.preventDefault(); const data = new FormData(e.target);
    state.settings.title = data.get('title').trim() || state.settings.title;
    state.settings.reward = data.get('reward').trim();
    state.settings.subtitle = data.get('subtitle').trim();
    state.settings.eventNote = data.get('eventNote').trim();
    saveState(); render(); toast('이벤트 정보를 저장했습니다.');
  }
});

function reviewSubmission(userId, missionId, status, reason='') {
  const p = state.participants.find(x=>x.id===userId);
  const sub = p?.submissions?.[missionId];
  if (!sub) return;
  sub.status=status; sub.reviewedAt=new Date().toISOString(); sub.reason=reason;
  saveState(); render(); toast(status==='approved' ? '제출물을 승인했습니다.' : '제출물을 반려했습니다.');
}
function openRejectModal(submissionOrUserId, legacyMissionId) {
  const attrs = isNextAppShell ? `data-submission="${escapeHtml(submissionOrUserId)}"` : `data-user="${escapeHtml(submissionOrUserId)}" data-mission="${escapeHtml(legacyMissionId || '')}"`;
  openModal(`<h2 id="modalTitle">제출물 반려</h2><p>참가자가 수정 후 다시 제출할 수 있도록 반려 사유를 작성해 주세요.</p><form id="rejectForm" ${attrs}><div class="field"><label>반려 사유</label><textarea class="text-area" name="reason" maxlength="500" placeholder="예: 패턴이 잘 보이도록 화면 전체가 나오게 다시 촬영해 주세요." required></textarea></div><div class="modal-actions"><button class="btn btn-outline" type="button" data-action="close-modal">취소</button><button class="btn btn-danger" type="submit">반려 처리</button></div></form>`);
}
async function requestAdminJson(url, options = {}) {
  const response = await fetch(url, { ...options, cache: 'no-store', headers: { ...(options.headers || {}), ...(options.body ? { 'Content-Type': 'application/json' } : {}) } });
  let data = {};
  try { data = await response.json(); } catch { /* Empty response. */ }
  if (!response.ok) { const error = new Error(data.message || `요청에 실패했습니다. (HTTP ${response.status})`); error.status = response.status; throw error; }
  return data;
}
async function checkAdminSession() {
  try { const data = await requestAdminJson('/api/admin/session'); return data.authenticated === true; }
  catch { return false; }
}
async function loadAdminData(shouldRender = true) {
  adminDataStatus = 'loading'; adminDataError = '';
  if (shouldRender) render();
  try {
    const [data, quizData, contentData, participantData] = await Promise.all([
      requestAdminJson('/api/admin/submissions'),
      requestAdminJson('/api/admin/quiz-settings'),
      requestAdminJson('/api/admin/content'),
      requestAdminJson('/api/admin/participants'),
    ]);
    // Keep the initial API response: the admin UI renders from adminSubmissions.
    adminSubmissions = Array.isArray(data.items) ? data.items : [];
    adminQuizSettings = Object.fromEntries((quizData.stages || []).map(stage => [String(stage.id), { quizPrompt: stage.quizPrompt || '', acceptedAnswers: Array.isArray(stage.acceptedAnswers) ? stage.acceptedAnswers : [] }]));
    adminContent = {
      settings: contentData.settings || state.settings,
      stages: (contentData.stages || []).map(stage => ({
        id: Number(stage.id), title: stage.title, description: stage.description || '',
        quizPrompt: stage.quizPrompt || '', sortOrder: Number(stage.sortOrder || stage.id),
        missions: (stage.missions || []).map(mission => ({
          id: mission.id, title: mission.title, description: mission.description || '',
          verification: mission.verification === 'self' ? 'self' : 'photo',
          position: Number(mission.position), sortOrder: Number(mission.sortOrder || 0),
          isActive: Boolean(mission.isActive),
        })),
      })),
    };
    state.settings = { ...adminContent.settings };
    state.stages = adminContent.stages.map(stage => ({ ...stage, missions: stage.missions.filter(mission => mission.isActive).map(mission => ({ ...mission })) }));
    adminParticipants = Array.isArray(participantData.participants) ? participantData.participants : [];
    adminParticipantSummary = participantData.summary || { participants: adminParticipants.length, completedStages: 0, approvedMissions: 0, pendingMissions: 0, rejectedMissions: 0, activeMissions: 0, stages: 0 };
    adminLastSyncedAt = participantData.generatedAt || new Date().toISOString();
    adminTotals = { ...(data.totals || {}), participants: Number(adminParticipantSummary.participants || adminParticipants.length) };
    adminDataStatus = 'ready';
    if (adminAuthed) ensureAdminAutoRefresh();
  } catch (error) {
    if (error.status === 401) { stopAdminAutoRefresh(); adminAuthed = false; adminDataStatus = 'idle'; closeModal(); showAdminLogin('운영진 세션이 만료되었습니다. 다시 로그인해 주세요.'); return; }
    adminDataStatus = 'error'; adminDataError = error instanceof Error ? error.message : '운영 데이터를 불러오지 못했습니다.';
  }
  if (shouldRender) render();
}

function ensureAdminAutoRefresh() {
  if (adminAutoRefreshTimer) return;
  adminAutoRefreshTimer = window.setInterval(() => {
    if (!adminAuthed || view !== 'admin' || document.hidden || adminDataStatus !== 'ready' || adminTab === 'content' || adminAutoRefreshInFlight) return;
    void refreshAdminLiveData();
  }, 15000);
}

function stopAdminAutoRefresh() {
  if (adminAutoRefreshTimer) window.clearInterval(adminAutoRefreshTimer);
  adminAutoRefreshTimer = null;
  adminAutoRefreshInFlight = false;
}

async function refreshAdminLiveData() {
  if (adminAutoRefreshInFlight || !adminAuthed || document.hidden || (adminTab !== 'participants' && adminTab !== 'overview' && adminTab !== 'submissions')) return;
  adminAutoRefreshInFlight = true;
  try {
    const participantData = await requestAdminJson('/api/admin/participants');
    adminParticipants = Array.isArray(participantData.participants) ? participantData.participants : [];
    adminParticipantSummary = participantData.summary || adminParticipantSummary;
    adminLastSyncedAt = participantData.generatedAt || new Date().toISOString();
    adminTotals.participants = Number(adminParticipantSummary.participants || adminParticipants.length);

    if (adminTab === 'overview' || adminTab === 'submissions') {
      // Poll lightweight metadata without regenerating hundreds of signed Storage URLs.
      const previousItems = new Map(adminSubmissions.map(item => [item.id, item]));
      const previousIds = new Set(previousItems.keys());
      const submissionData = await requestAdminJson('/api/admin/submissions?includeImages=false');
      const metadataItems = Array.isArray(submissionData.items) ? submissionData.items : [];
      const hasNewImageSubmission = metadataItems.some(item => item.hasImage && item.status === 'pending' && !previousIds.has(item.id));
      adminSubmissions = metadataItems.map(item => ({
        ...item,
        imageUrl: previousItems.get(item.id)?.imageUrl || null,
      }));
      adminTotals = submissionData.totals || adminTotals;
      adminTotals.participants = Number(adminParticipantSummary.participants || adminParticipants.length);
      // Only create signed URLs when a genuinely new photo submission arrives.
      if (hasNewImageSubmission) {
        const fullSubmissionData = await requestAdminJson('/api/admin/submissions');
        adminSubmissions = Array.isArray(fullSubmissionData.items) ? fullSubmissionData.items : adminSubmissions;
        adminTotals = fullSubmissionData.totals || adminTotals;
        adminTotals.participants = Number(adminParticipantSummary.participants || adminParticipants.length);
      }
    }
    if (view === 'admin' && !modalBackdrop.hidden) return;
    renderAdminPreservingScroll();
  } catch (error) {
    if (error.status === 401) {
      stopAdminAutoRefresh();
      adminAuthed = false;
      showAdminLogin('운영진 세션이 만료되었습니다. 다시 로그인해 주세요.');
    } else {
      console.warn('운영진 실시간 현황 갱신 실패:', error);
    }
  } finally {
    adminAutoRefreshInFlight = false;
  }
}

async function saveQuizSettings(stageId, button) {
  const stage = getStage(stageId);
  const promptField = $(`[data-quiz-prompt="${stageId}"]`);
  const answersField = $(`[data-quiz-answers="${stageId}"]`);
  if (!stage || !promptField || !answersField) return;

  const quizPrompt = promptField.value.trim();
  const acceptedAnswers = answersField.value.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
  if (!quizPrompt) return toast('퀴즈 문제를 입력해 주세요.');
  if (acceptedAnswers.length > 12) return toast('허용 정답은 최대 12개까지 등록할 수 있습니다.');

  const originalText = button?.textContent || '퀴즈 설정 저장';
  if (button) { button.disabled = true; button.textContent = '저장 중…'; }
  const hideOverlay = showApplyingOverlay('퀴즈 설정을 반영하고 있어요.');
  try {
    await requestAdminJson('/api/admin/quiz-settings', {
      method: 'POST',
      body: JSON.stringify({ stageId: Number(stageId), quizPrompt, acceptedAnswers }),
    });
    stage.quizPrompt = quizPrompt;
    adminQuizSettings[String(stageId)] = { quizPrompt, acceptedAnswers };
    await loadAdminData(false);
    renderAdminPreservingScroll();
    toast(acceptedAnswers.length ? `STAGE 0${stageId} 퀴즈 설정을 저장했습니다.` : `STAGE 0${stageId} 퀴즈 정답을 비웠습니다.`);
  } catch (error) {
    toast(error instanceof Error ? error.message : '퀴즈 설정을 저장하지 못했습니다.');
    if (button) { button.disabled = false; button.textContent = originalText; }
  } finally { hideOverlay(); }
}

async function openAdminConsole() {
  adminSessionLoading = true; view = 'admin'; render();
  const authenticated = await checkAdminSession();
  adminSessionLoading = false;
  if (!authenticated) { stopAdminAutoRefresh(); adminAuthed = false; showAdminLogin(); return; }
  adminAuthed = true; await loadAdminData(false); render();
}
async function restoreAdminConsole() {
  adminSessionLoading = true; render();
  const authenticated = await checkAdminSession();
  adminSessionLoading = false;
  if (!authenticated) { stopAdminAutoRefresh(); adminAuthed = false; render(); showAdminLogin(); return; }
  adminAuthed = true; await loadAdminData(false); render();
}
async function performAdminLogin(pin, button) {
  try {
    await requestAdminJson('/api/admin/login', { method: 'POST', body: JSON.stringify({ pin }) });
    adminAuthed = true; adminTab = 'overview'; view = 'admin'; closeModal();
    await loadAdminData(false); render(); toast('운영진 모드에 접속했습니다.');
  } catch (error) {
    if (button) { button.disabled = false; button.textContent = '로그인'; }
    showAdminLogin(error instanceof Error ? error.message : '운영진 로그인에 실패했습니다.');
  }
}
async function logoutAdmin() {
  stopAdminAutoRefresh();
  try { await fetch('/api/admin/logout', { method: 'POST' }); } catch (error) { console.warn('운영진 로그아웃 요청 실패:', error); }
  adminAuthed = false; adminSubmissions = []; adminParticipants = []; adminParticipantSummary = { participants: 0, completedStages: 0, approvedMissions: 0, pendingMissions: 0, rejectedMissions: 0, activeMissions: 0, stages: 0 }; adminDataStatus = 'idle'; view = 'home'; render(); toast('운영진 로그아웃이 완료되었습니다.');
}
async function reviewRemoteSubmission(submissionId, status, reviewNote = '') {
  if (!submissionId) return;
  const hideOverlay = showApplyingOverlay(status === 'approved' ? '승인 결과를 반영하고 있어요.' : '반려 결과를 반영하고 있어요.');
  try {
    await requestAdminJson('/api/admin/submissions/review', { method: 'POST', body: JSON.stringify({ submissionId, status, reviewNote }) });
    closeModal(); toast(status === 'approved' ? '제출물을 승인했습니다.' : '제출물을 반려했습니다.');
    await loadAdminData(false); renderAdminPreservingScroll();
  } catch (error) {
    if (error.status === 401) { adminAuthed = false; showAdminLogin('운영진 세션이 만료되었습니다. 다시 로그인해 주세요.'); return; }
    toast(error instanceof Error ? error.message : '검수 결과를 저장하지 못했습니다.');
  } finally { hideOverlay(); }
}
function showAdminImageModal(url) {
  if (!url || typeof url !== 'string') return toast('사진 미리보기 주소를 찾을 수 없습니다. 목록을 새로고침해 주세요.');
  let safeUrl;
  try { const parsed = new URL(url); if (parsed.protocol !== 'https:') throw new Error('invalid protocol'); safeUrl = parsed.href; }
  catch { return toast('사진 주소가 올바르지 않습니다. 목록을 새로고침해 주세요.'); }
  openModal(`<h2 id="modalTitle">제출 인증 사진</h2><img src="${escapeHtml(safeUrl)}" alt="제출 인증 사진" style="width:100%;height:auto;max-height:70vh;object-fit:contain;border-radius:10px;background:#f5f2eb" /><div class="modal-actions"><button class="btn btn-primary" data-action="close-modal">닫기</button></div>`);
}
modalContent.addEventListener('submit', e => {
  if (e.target.id === 'rejectForm') {
    e.preventDefault(); const data = new FormData(e.target); const reason = String(data.get('reason') || '').trim(); if (!reason) return;
    if (isNextAppShell) void reviewRemoteSubmission(e.target.dataset.submission, 'rejected', reason);
    else { const {user,mission} = e.target.dataset; closeModal(); reviewSubmission(user,mission,'rejected',reason); }
  } else if (e.target.id === 'deleteRemoteParticipantForm') {
    e.preventDefault();
    const form = e.target;
    const data = new FormData(form);
    const confirmationNickname = String(data.get('confirmationNickname') || '');
    void deleteRemoteParticipant(form.dataset.user, confirmationNickname);
  }
});

async function showPhotoModal(id) {
  try {
    const blob = await getPhotoBlob(id); if (!blob) return toast('사진 파일을 찾을 수 없습니다.');
    const url = URL.createObjectURL(blob);
    openModal(`<h2 id="modalTitle">제출 사진</h2><img src="${url}" alt="제출 인증 사진" style="width:100%;height:auto;max-height:65vh;object-fit:contain;border-radius:10px;background:#f5f2eb" />`);
  } catch { toast('사진을 열 수 없습니다.'); }
}

async function saveEventSettings(button) {
  const form = $('#adminEventSettingsForm');
  if (!form) return;
  const data = new FormData(form);
  const payload = {
    action: 'save-event-settings',
    title: String(data.get('title') || '').trim(),
    subtitle: String(data.get('subtitle') || '').trim(),
    reward: String(data.get('reward') || '').trim(),
    eventNote: String(data.get('eventNote') || '').trim(),
  };
  if (!payload.title) return toast('이벤트 제목을 입력해 주세요.');
  const originalText = button?.textContent || '이벤트 정보 저장';
  if (button) { button.disabled = true; button.textContent = '저장 중…'; }
  const hideOverlay = showApplyingOverlay('이벤트 정보를 반영하고 있어요.', '소개 문구의 줄바꿈도 함께 저장합니다.');
  try {
    await requestAdminJson('/api/admin/content', { method: 'POST', body: JSON.stringify(payload) });
    await loadAdminData(false);
    renderAdminPreservingScroll();
    toast('이벤트 기본 정보를 Supabase에 저장했습니다.');
    window.dispatchEvent(new CustomEvent('jubeat:reload-content'));
  } catch (error) {
    toast(error instanceof Error ? error.message : '이벤트 정보를 저장하지 못했습니다.');
    if (button) { button.disabled = false; button.textContent = originalText; }
  } finally {
    hideOverlay();
  }
}

async function saveAdminStage(stageId, button) {
  const stage = adminContent?.stages.find(item => Number(item.id) === Number(stageId));
  const titleField = $(`[data-stage-field="title"][data-stage="${stageId}"]`);
  const descriptionField = $(`[data-stage-field="description"][data-stage="${stageId}"]`);
  if (!stage || !titleField || !descriptionField) return;
  const title = titleField.value.trim();
  const description = descriptionField.value.trim();
  if (!title) return toast('스테이지 이름을 입력해 주세요.');
  const originalText = button?.textContent || '스테이지 정보 저장';
  if (button) { button.disabled = true; button.textContent = '저장 중…'; }
  const hideOverlay = showApplyingOverlay('스테이지 정보를 반영하고 있어요.');
  try {
    await requestAdminJson('/api/admin/content', {
      method: 'POST', body: JSON.stringify({ action: 'save-stage', stageId: Number(stageId), title, description }),
    });
    await loadAdminData(false);
    renderAdminPreservingScroll();
    toast(`STAGE 0${stageId} 정보를 Supabase에 저장했습니다.`);
    window.dispatchEvent(new CustomEvent('jubeat:reload-content'));
  } catch (error) {
    toast(error instanceof Error ? error.message : '스테이지 정보를 저장하지 못했습니다.');
    if (button) { button.disabled = false; button.textContent = originalText; }
  } finally {
    hideOverlay();
  }
}

async function saveStageMissions(stageId, button) {
  const stageRoot = $(`[data-stage-editor="${stageId}"]`);
  if (!stageRoot) return;
  const editors = $$('.mission-editor-item[data-mission-editor]', stageRoot);
  const missions = editors.map(root => ({
    id: root.dataset.missionEditor,
    title: $('[data-mission-field="title"]', root)?.value.trim() || '',
    description: $('[data-mission-field="description"]', root)?.value.trim() || '',
    verification: $('[data-mission-field="verification"]', root)?.value || '',
    position: Number($('[data-mission-field="position"]', root)?.value),
  }));

  if (missions.some(mission => !mission.title)) return toast('모든 활성 미션의 이름을 입력해 주세요.');
  if (missions.some(mission => !['photo', 'self'].includes(mission.verification))) return toast('미션 인증 방식을 확인해 주세요.');
  if (missions.some(mission => !Number.isInteger(mission.position) || mission.position < 0 || mission.position > 15)) return toast('패널 위치는 1~16번 중에서 선택해 주세요.');
  const positions = missions.map(mission => mission.position);
  if (new Set(positions).size !== positions.length) {
    stageRoot.classList.add('has-position-conflict');
    return toast('같은 패널 위치가 중복되어 있어요. 각 미션에 서로 다른 위치를 지정해 주세요.');
  }

  const originalText = button?.textContent || '변경사항 한 번에 저장';
  if (button) { button.disabled = true; button.textContent = '반영 중…'; }
  const hideOverlay = showApplyingOverlay('수정사항을 반영하고 있어요.', '미션 정보와 4×4 배치를 한 번에 저장합니다.');
  try {
    await requestAdminJson('/api/admin/content', {
      method: 'POST',
      body: JSON.stringify({ action: 'save-stage-missions', stageId: Number(stageId), missions }),
    });
    await loadAdminData(false);
    renderAdminPreservingScroll();
    toast(`STAGE 0${stageId}의 미션 변경사항을 모두 저장했습니다.`);
    window.dispatchEvent(new CustomEvent('jubeat:reload-content'));
  } catch (error) {
    toast(error instanceof Error ? error.message : '미션 변경사항을 저장하지 못했습니다.');
    if (button) { button.disabled = false; button.textContent = originalText; }
  } finally {
    hideOverlay();
  }
}

async function addMission(stageId, button) {
  const stage = adminContent?.stages.find(item => Number(item.id) === Number(stageId));
  if (!stage) return;
  if (stage.missions.filter(mission => mission.isActive).length >= 16) return toast('4×4 패널에는 활성 미션을 최대 16개까지 배치할 수 있습니다.');
  if (button) { button.disabled = true; button.textContent = '추가 중…'; }
  const hideOverlay = showApplyingOverlay('새 미션을 추가하고 있어요.');
  try {
    await requestAdminJson('/api/admin/content', {
      method: 'POST', body: JSON.stringify({ action: 'add-mission', stageId: Number(stageId) }),
    });
    await loadAdminData(false);
    renderAdminPreservingScroll();
    toast('새 미션을 Supabase에 추가했습니다.');
    window.dispatchEvent(new CustomEvent('jubeat:reload-content'));
  } catch (error) {
    toast(error instanceof Error ? error.message : '미션을 추가하지 못했습니다.');
    if (button) { button.disabled = false; button.textContent = '+ 미션 추가'; }
  } finally { hideOverlay(); }
}

async function archiveMission(stageId, missionId, button) {
  const mission = adminContent?.stages.find(item => Number(item.id) === Number(stageId))?.missions.find(item => item.id === missionId);
  if (!mission) return;
  if (!confirm(`“${mission.title}” 미션을 비활성화할까요? 참가자의 기존 제출 이력은 보존됩니다.`)) return;
  if (button) { button.disabled = true; button.textContent = '처리 중…'; }
  const hideOverlay = showApplyingOverlay('미션을 비활성화하고 있어요.');
  try {
    await requestAdminJson('/api/admin/content', {
      method: 'POST', body: JSON.stringify({ action: 'archive-mission', stageId: Number(stageId), missionId }),
    });
    await loadAdminData(false);
    renderAdminPreservingScroll();
    toast('미션을 비활성화했습니다. 기존 제출 이력은 유지됩니다.');
    window.dispatchEvent(new CustomEvent('jubeat:reload-content'));
  } catch (error) {
    toast(error instanceof Error ? error.message : '미션을 비활성화하지 못했습니다.');
    if (button) { button.disabled = false; button.textContent = '미션 비활성화'; }
  } finally { hideOverlay(); }
}

async function restoreMission(stageId, missionId, button) {
  if (button) { button.disabled = true; button.textContent = '복원 중…'; }
  const hideOverlay = showApplyingOverlay('미션을 복원하고 있어요.');
  try {
    await requestAdminJson('/api/admin/content', {
      method: 'POST', body: JSON.stringify({ action: 'restore-mission', stageId: Number(stageId), missionId }),
    });
    await loadAdminData(false);
    renderAdminPreservingScroll();
    toast('미션을 다시 활성화했습니다.');
    window.dispatchEvent(new CustomEvent('jubeat:reload-content'));
  } catch (error) {
    toast(error instanceof Error ? error.message : '미션을 복원하지 못했습니다.');
    if (button) { button.disabled = false; button.textContent = '다시 활성화'; }
  } finally { hideOverlay(); }
}

function deleteParticipant(userId) {
  const p=state.participants.find(x=>x.id===userId); if (!p) return;
  if (!confirm(`${p.nickname} 참가자를 삭제할까요? 이 브라우저의 진행 정보에서 제거됩니다.`)) return;
  state.participants=state.participants.filter(x=>x.id!==userId);
  if (localStorage.getItem(ACTIVE_USER_KEY)===userId) localStorage.removeItem(ACTIVE_USER_KEY);
  saveState(); render(); toast('참가자를 삭제했습니다.');
}
function showParticipantDetails(userId) {
  const p=state.participants.find(x=>x.id===userId); if (!p) return;
  const lines=state.stages.map(s=>`<div style="padding:9px 0;border-bottom:1px solid #eee"><strong style="font-size:12px;color:#211943">STAGE 0${s.id} · ${escapeHtml(s.title)}</strong><div class="small-muted" style="margin-top:4px">${s.missions.map(m=>`${escapeHtml(m.title)}: ${getSubmission(p,m.id)?.status==='approved'?'승인':getSubmission(p,m.id)?.status==='pending'?'대기':getSubmission(p,m.id)?.status==='rejected'?'반려':'미제출'}`).join(' / ')}</div><div class="small-muted">퀴즈: ${stageIsDone(p,s.id)?'통과':'미통과'}</div></div>`).join('');
  openModal(`<h2 id="modalTitle">${escapeHtml(p.nickname)} 진행 현황</h2><p>등록일: ${dateLabel(p.createdAt)} · 전체 진행률 ${overallStageProgress(p)}%</p>${lines}<div class="modal-actions"><button class="btn btn-primary" data-action="close-modal">닫기</button></div>`);
}

function renderContentStatus() {
  if (contentStatus === 'loading') {
    app.innerHTML = `
      <section class="data-state-card" role="status">
        <div class="data-state-mark">U</div>
        <div class="eyebrow">LOADING EVENT DATA</div>
        <h1>이벤트 정보를 불러오고 있어요.</h1>
        <p>스테이지와 4×4 미션 보드를 준비하고 있습니다.</p>
        <div class="data-state-loader" aria-label="불러오는 중"></div>
      </section>`;
    return;
  }

  app.innerHTML = `
    <section class="data-state-card data-state-error" role="alert">
      <div class="data-state-mark">!</div>
      <div class="eyebrow">EVENT DATA UNAVAILABLE</div>
      <h1>이벤트 정보를 불러오지 못했어요.</h1>
      <p>${escapeHtml(contentErrorMessage || 'Supabase 연결과 데이터베이스 권한을 확인해 주세요.')}</p>
      ${contentErrorCode ? `<p class="data-state-code">오류 코드: ${escapeHtml(contentErrorCode)}</p>` : ''}
      <button class="btn btn-primary" type="button" data-action="retry-content">다시 시도</button>
    </section>`;
}

function applySupabaseContent(content) {
  if (!content || !Array.isArray(content.stages) || !content.stages.length) {
    throw new Error('Supabase에서 유효한 스테이지 데이터를 받지 못했습니다.');
  }

  state.settings = {
    title: content.settings?.title || "jubeat U'nit Beginner Quest",
    subtitle: content.settings?.subtitle || '',
    reward: content.settings?.reward || '',
    eventNote: content.settings?.eventNote || '',
  };

  state.stages = content.stages.map(stage => ({
    id: Number(stage.id),
    title: String(stage.title || ''),
    description: String(stage.description || ''),
    quizPrompt: String(stage.quizPrompt || ''),
    // Quiz answers stay server-only; participants receive only the prompt.
    quizAnswer: '',
    missions: (Array.isArray(stage.missions) ? stage.missions : []).map(mission => ({
      id: String(mission.id),
      title: String(mission.title || ''),
      description: String(mission.description || ''),
      verification: mission.verification === 'self' ? 'self' : 'photo',
      position: Number(mission.position),
    })),
  }));

  // Keep local UI state for rendering; authoritative quiz completion is loaded from stage_completions.
}

window.addEventListener('jubeat:content-loading', () => {
  contentStatus = 'loading';
  contentErrorMessage = '';
  contentErrorCode = '';
  render();
});

window.addEventListener('jubeat:content-ready', event => {
  try {
    applySupabaseContent(event.detail);
    contentStatus = 'ready';
    contentErrorMessage = '';
    contentErrorCode = '';
    render();
  } catch (error) {
    contentStatus = 'error';
    contentErrorMessage = error instanceof Error ? error.message : '이벤트 데이터를 해석하지 못했습니다.';
    renderContentStatus();
  }
});

window.addEventListener('jubeat:content-error', event => {
  contentStatus = 'error';
  contentErrorMessage = event.detail?.message || 'Supabase에서 이벤트 데이터를 불러오지 못했습니다.';
  contentErrorCode = event.detail?.code || '';
  renderContentStatus();
});

function render() {
  if (isNextAppShell && contentStatus !== 'ready') {
    renderContentStatus();
    return;
  }
  if (view === 'home') renderHome();
  else if (view === 'guide') renderGuide();
  else if (view === 'stage') renderStage(selectedStageId);
  else if (view === 'admin') renderAdmin();
  else { view='home'; renderHome(); }
  $$('.nav-link').forEach(btn=>btn.classList.toggle('active', btn.dataset.route===view || (view==='stage' && btn.dataset.route==='home')));
  syncRouteToView();
  window.scrollTo?.(0, 0);
}

function applySupabaseParticipant(detail) {
  const profile = detail?.participant;
  if (!profile?.id || !profile?.nickname) return;

  // Participant identity is stored in Supabase; photo submission status is synced separately.
  let participant = state.participants.find(item => item.id === profile.id);
  if (!participant) {
    participant = { id: profile.id, nickname: profile.nickname, createdAt: profile.created_at || new Date().toISOString(), submissions: {}, quizzes: {}, completedStages: [], progressLoaded: false, authUserId: profile.auth_user_id, isAnonymous: profile.is_anonymous !== false };
    state.participants.push(participant);
  } else {
    participant.nickname = profile.nickname;
    participant.authUserId = profile.auth_user_id;
    participant.isAnonymous = profile.is_anonymous !== false;
    participant.createdAt ||= profile.created_at;
    participant.submissions ||= {};
    participant.quizzes ||= {};
    participant.completedStages = Array.isArray(participant.completedStages) ? participant.completedStages : [];
    participant.progressLoaded = false;
  }

  localStorage.setItem(ACTIVE_USER_KEY, participant.id);
  saveState();
  closeModal();

  // Restoring an existing Supabase participant must not reset the current App Router page.
  // Preserve the URL for /stage/*, /guide, and /admin/*; the standalone prototype keeps
  // its original behavior and returns to the home view after participant registration.
  if (isNextAppShell) {
    applyRouteFromPath(window.location.pathname);
  } else {
    view = 'home';
  }
  render();
  if (detail.source === 'save') toast(`${participant.nickname} 님, 계정 정보가 저장되었습니다!`);
  else if (detail.source === 'login') toast(`${participant.nickname} 님, 다시 오신 것을 환영합니다!`);
}

window.addEventListener('jubeat:progress-ready', event => {
  const detail = event.detail || {};
  const participant = state.participants.find(item => item.id === detail.participantId);
  if (!participant) return;
  participant.completedStages = Array.isArray(detail.completedStages)
    ? detail.completedStages.map(Number).filter(value => Number.isInteger(value) && value >= 1 && value <= 4)
    : [];
  participant.progressLoaded = true;
  participant.quizzes ||= {};
  for (const stageId of participant.completedStages) participant.quizzes[stageId] = true;
  saveState();
  const scrollY = window.scrollY;
  render();
  window.scrollTo(0, scrollY);
});

window.addEventListener('jubeat:progress-error', event => {
  const detail = event.detail || {};
  const participant = state.participants.find(item => item.id === detail.participantId);
  if (!participant) return;
  // Fail closed: never unlock stages using stale local-only completion data.
  participant.completedStages = [];
  participant.progressLoaded = true;
  saveState();
  console.error('참가자 진행 상황 동기화 오류:', detail);
  render();
  toast(detail.message || '스테이지 진행 상황을 불러오지 못했습니다.');
});

window.addEventListener('jubeat:quiz-submitted', event => {
  const detail = event.detail || {};
  const participant = currentParticipant();
  if (!participant || participant.id !== detail.participantId) return;
  participant.completedStages = Array.isArray(detail.completedStages) ? detail.completedStages.map(Number) : [];
  participant.progressLoaded = true;
  participant.quizzes ||= {};
  if (detail.completedStage) participant.quizzes[Number(detail.completedStage)] = true;
  saveState();
  render();
  toast(Number(detail.completedStage) === state.stages.length
    ? '모든 스테이지를 클리어했습니다! 축하합니다!'
    : '정답입니다! 다음 스테이지가 해금됐어요.');
});

window.addEventListener('jubeat:submissions-ready', event => {
  const detail = event.detail || {};
  const participant = state.participants.find(item => item.id === detail.participantId);
  if (!participant) return;

  // Photo and self-check submissions are both sourced from Supabase.
  const preservedSelfChecks = Object.fromEntries(
    Object.entries(participant.submissions || {}).filter(([, submission]) => submission?.selfCheck)
  );
  const remoteSubmissions = {};
  for (const submission of detail.submissions || []) {
    remoteSubmissions[submission.missionId] = {
      id: submission.id,
      status: submission.status,
      imagePath: submission.imagePath,
      submittedAt: submission.submittedAt,
      reviewedAt: submission.reviewedAt,
      reason: submission.reason || '',
      remote: true,
    };
  }
  participant.submissions = { ...preservedSelfChecks, ...remoteSubmissions };
  saveState();

  // Refresh progress labels without jumping the user's scroll position.
  const scrollY = window.scrollY;
  render();
  window.scrollTo(0, scrollY);
});

window.addEventListener('jubeat:submissions-error', event => {
  console.error('제출 내역 동기화 오류:', event.detail);
  toast('미션 제출 내역을 불러오지 못했습니다. 페이지를 새로고침해 주세요.');
});

window.addEventListener('jubeat:submission-uploaded', event => {
  const detail = event.detail || {};
  const participant = currentParticipant();
  const submission = detail.submission;
  if (!participant || participant.id !== detail.participantId || !submission?.missionId) return;

  participant.submissions ||= {};
  participant.submissions[submission.missionId] = {
    id: submission.id,
    status: submission.status,
    imagePath: submission.imagePath,
    submittedAt: submission.submittedAt,
    reviewedAt: submission.reviewedAt,
    reason: submission.reason || '',
    remote: true,
  };
  saveState();
  closeModal();
  view = 'stage';
  selectedStageId = Number(detail.stageId || selectedStageId || 1);
  render();
  openMissionModal(selectedStageId, submission.missionId);
  toast('사진을 제출했습니다. 운영진의 검수를 기다려 주세요.');
});

window.addEventListener('jubeat:submission-error', event => {
  closeModal();
  const detail = event.detail || {};
  console.error('미션 사진 제출 오류:', detail);
  toast(detail.message || '사진을 제출하지 못했습니다. 다시 시도해 주세요.');
});

window.addEventListener('jubeat:participant-ready', event => {
  applySupabaseParticipant(event.detail);
});
window.addEventListener('jubeat:participant-missing', () => {
  // Ignore legacy browser-only participant profiles after the Supabase migration.
  localStorage.removeItem(ACTIVE_USER_KEY);
  render();
});
window.addEventListener('jubeat:participant-error', event => {
  const message = event.detail?.message || '참가자 정보를 처리하지 못했습니다.';
  const activeForm = $('#registerForm') || $('#participantCredentialsForm') || $('#participantLoginForm');
  const submitButton = activeForm ? $('button[type="submit"]', activeForm) : null;
  if (submitButton) {
    submitButton.disabled = false;
    submitButton.textContent = activeForm.id === 'participantLoginForm'
      ? '로그인하고 이어하기 →'
      : activeForm.id === 'participantCredentialsForm'
        ? (currentParticipant()?.isAnonymous === false ? '계정 정보 저장' : '계정 연결하기')
        : '등록하고 시작 →';
  }
  toast(message);
});

if (isNextAppShell) {
  window.addEventListener('jubeat:route-change', event => {
    const pathname = event.detail || window.location.pathname;
    applyRouteFromPath(pathname);
    if (view === 'admin' && !adminAuthed) void restoreAdminConsole();
    else render();
  });
}

// Init from the actual URL, so direct links and refreshes open the right view.
applyRouteFromPath(window.location.pathname);
if (isNextAppShell && view === 'admin') void restoreAdminConsole();
else render();
