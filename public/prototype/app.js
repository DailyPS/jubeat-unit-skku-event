/*
 * jubeat U'nit Beginner Quest
 * Front-end prototype. Data is stored in this browser (localStorage + IndexedDB).
 * Demo admin PIN: 1234. Do not use this authentication model for a public production service.
 */
'use strict';

const STORAGE_KEY = 'jubeat_unit_beginner_quest_v1';
const ACTIVE_USER_KEY = 'jubeat_unit_active_participant_v1';
const DB_NAME = 'jubeat-unit-media';
const DB_STORE = 'photos';
const ADMIN_PIN = '1234';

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
  return Number(stageId) === 1 || Boolean(participant?.quizzes?.[Number(stageId) - 1]);
}
function allMissionsApproved(participant, stage) {
  return stage.missions.length > 0 && stage.missions.every(m => getSubmission(participant, m.id)?.status === 'approved');
}
function stageIsDone(participant, stageId) { return Boolean(participant?.quizzes?.[Number(stageId)]); }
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
      <div class="profile-actions">${participant ? `<button class="btn btn-outline" data-action="switch-profile">도전자 변경</button><button class="btn btn-yellow" data-action="open-stage" data-stage="${state.stages.find(s=>!stageIsDone(participant,s.id) && stageIsUnlocked(participant,s.id))?.id || 4}">이어하기 →</button>` : `<button class="btn btn-primary" data-action="register">도전 시작하기 →</button>`}</div>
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
  } else if (!stage.quizAnswer.trim()) {
    quizBody = `<div class="quiz-info-layout"><div class="quiz-question">${escapeHtml(stage.quizPrompt || '이 패턴으로 유명한 대표곡은 무엇일까요?')}</div><div class="small-muted">운영진이 퀴즈 문제와 정답을 등록하면 도전할 수 있어요.</div></div>`;
  } else {
    quizBody = `<div class="quiz-active-layout"><div class="quiz-question">${escapeHtml(stage.quizPrompt || '이 패턴으로 유명한 대표곡은 무엇일까요?')}</div><form class="quiz-form" id="quizForm" data-stage="${stage.id}"><input class="text-input" name="answer" autocomplete="off" placeholder="대표곡 제목을 입력해 주세요" required /><button class="btn btn-primary" type="submit">정답 제출 →</button></form><div class="quiz-hint">띄어쓰기와 대소문자는 구분하지 않습니다.</div></div>`;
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
  if (!adminAuthed) { showAdminLogin(); return; }
  const tabs = [
    ['overview','▦','대시보드'], ['submissions','▣','제출물 검수'], ['content','✎','미션·퀴즈 관리'], ['participants','♙','참가자 관리']
  ];
  const tabMarkup = tabs.map(([id,icon,label]) => `<button class="admin-tab ${adminTab===id?'active':''}" data-action="admin-tab" data-tab="${id}"><span class="tab-icon">${icon}</span>${label}</button>`).join('');
  app.innerHTML = `<div class="admin-layout">
    <aside class="admin-sidebar"><div class="admin-side-title"><strong>U'nit CONTROL</strong><span>EVENT MANAGEMENT</span></div>${tabMarkup}<button class="admin-tab" data-action="admin-exit"><span class="tab-icon">↪</span>참가자 화면으로</button></aside>
    <section class="admin-main">${renderAdminTab()}</section>
  </div>`;
  hydrateImages();
}
function renderAdminTab() {
  const all = getAllSubmissions();
  const pending = all.filter(x=>x.sub.status==='pending');
  const approved = all.filter(x=>x.sub.status==='approved').length;
  const rejected = all.filter(x=>x.sub.status==='rejected').length;
  if (adminTab === 'overview') {
    return `<div class="admin-heading"><div><h1>운영 대시보드</h1><p>이벤트 진행 상황을 한눈에 확인하세요.</p></div><span class="badge-admin">ADMIN MODE</span></div>
      <div class="stat-grid"><div class="stat-card"><span>전체 참가자</span><strong>${state.participants.length}</strong></div><div class="stat-card"><span>검수 대기</span><strong>${pending.length}</strong></div><div class="stat-card"><span>승인된 제출</span><strong>${approved}</strong></div><div class="stat-card"><span>반려된 제출</span><strong>${rejected}</strong></div></div>
      <section class="admin-panel"><div class="panel-head"><h2>최근 검수 대기</h2><button class="btn btn-outline" data-action="admin-tab" data-tab="submissions">전체 보기 →</button></div>${pending.length ? pending.slice(0,5).map(renderSubmissionRow).join('') : '<div class="empty-state"><div class="empty-icon">✓</div>현재 검수 대기 중인 제출물이 없습니다.</div>'}</section>
      <section class="admin-panel"><div class="panel-head"><h2>이벤트 설정 요약</h2><button class="btn btn-outline" data-action="admin-tab" data-tab="content">미션 편집 →</button></div><div class="subtle">${escapeHtml(state.settings.title)} · ${state.stages.length}개 스테이지 · 총 ${totalMissionCount()}개 미션</div><div class="subtle" style="margin-top:7px">참가자 화면에 표시되는 미션·퀴즈와 보상 문구를 수정할 수 있습니다.</div></section>`;
  }
  if (adminTab === 'submissions') {
    return `<div class="admin-heading"><div><h1>제출물 검수</h1><p>사진 인증 제출물을 확인하고 승인 또는 반려해 주세요.</p></div><span class="badge-admin">PENDING ${pending.length}</span></div>
      <section class="admin-panel"><div class="panel-head"><h2>검수 대기 목록</h2><span class="small-muted">${pending.length}건</span></div>${pending.length ? pending.map(renderSubmissionRow).join('') : '<div class="empty-state"><div class="empty-icon">✓</div>검수가 필요한 제출물이 없습니다.</div>'}</section>
      <section class="admin-panel"><div class="panel-head"><h2>최근 처리 내역</h2></div>${all.filter(x=>x.sub.status!=='pending').slice(0,10).map(renderSubmissionRow).join('') || '<div class="empty-state">아직 처리 내역이 없습니다.</div>'}</section>`;
  }
  if (adminTab === 'content') return renderContentEditor();
  return renderParticipantsAdmin();
}
function renderSubmissionRow(row) {
  const {participant,sub,stage,mission} = row;
  const image = sub.imageId ? `<img data-image-id="${escapeHtml(sub.imageId)}" alt="제출 인증 사진" />` : '<span>사진 없음</span>';
  const status = sub.status === 'pending' ? '<span class="pill pill-pending">검수 대기</span>' : sub.status === 'approved' ? '<span class="pill pill-approved">승인</span>' : '<span class="pill pill-rejected">반려</span>';
  const actions = sub.status === 'pending' ? `<div class="submission-actions"><button class="btn btn-success" data-action="approve" data-user="${participant.id}" data-mission="${mission.id}">승인</button><button class="btn btn-danger" data-action="reject" data-user="${participant.id}" data-mission="${mission.id}">반려</button></div>` : `<div class="submission-actions">${status}</div>`;
  return `<div class="submission-row"><div class="submission-thumb" ${sub.imageId ? `data-action="view-image" data-image="${escapeHtml(sub.imageId)}"` : ''}>${image}</div><div class="submission-info"><strong>${escapeHtml(participant.nickname)} · ${escapeHtml(mission.title)}</strong><span>STAGE 0${stage.id} · ${dateLabel(sub.submittedAt)}${sub.reason ? ` · 반려 사유: ${escapeHtml(sub.reason)}` : ''}</span></div>${actions}</div>`;
}
function renderContentEditor() {
  const settings = state.settings;
  const editors = state.stages.map(stage => `<section class="stage-editor">
    <div class="stage-editor-head" data-action="toggle-editor" data-stage="${stage.id}"><strong>STAGE 0${stage.id} · ${escapeHtml(stage.title)}</strong><span>펼치기　⌄</span></div>
    <div class="stage-editor-body hidden" id="stageEditor${stage.id}">
      <div class="form-grid">
        <div class="field"><label>스테이지 이름</label><input class="text-input" data-field="title" value="${escapeHtml(stage.title)}" /></div>
        <div class="field"><label>퀴즈 문제</label><input class="text-input" data-field="quizPrompt" value="${escapeHtml(stage.quizPrompt)}" /></div>
        <div class="field full"><label>스테이지 설명</label><textarea class="text-area" data-field="description">${escapeHtml(stage.description)}</textarea></div>
        <div class="field"><label>퀴즈 정답</label><input class="text-input" data-field="quizAnswer" value="${escapeHtml(stage.quizAnswer)}" placeholder="예: 곡 제목 (공개 전까지 비워둘 수 있음)" /></div>
        <div class="field"><label>퀴즈 설정 안내</label><small>정답은 참가자 화면에 공개되지 않습니다. 여러 정답 표기는 현재 한 가지 정답만 지원합니다.</small></div>
      </div>
      <div class="admin-board-preview-wrap">
        <div><strong>4×4 미션 배치 미리보기</strong><small>각 미션의 패널 위치를 지정하면 참가자 화면에 하나의 패턴으로 표시됩니다.</small></div>
        <div class="admin-board-preview">${Array.from({length:16},(_,position)=>{const found=stage.missions.findIndex(m=>Number(m.position)===position);return `<span class="admin-board-cell ${found>=0?'occupied':''}">${found>=0?String(found+1).padStart(2,'0'):''}</span>`;}).join('')}</div>
      </div>
      <div class="panel-head" style="margin-top:18px"><h2>패널에 배치할 미션</h2><button class="btn btn-yellow" data-action="add-mission" data-stage="${stage.id}">+ 미션 추가</button></div>
      ${stage.missions.map((m,index) => {
        const occupied = stage.missions.filter(other => other.id !== m.id).map(other => Number(other.position));
        const options = Array.from({length:16},(_,position)=>`<option value="${position}" ${Number(m.position)===position?'selected':''} ${occupied.includes(position)?'disabled':''}>${position+1}번 패널 · ${Math.floor(position/4)+1}행 ${position%4+1}열</option>`).join('');
        return `<div class="mission-editor-item" data-mission-editor="${m.id}">
          <div class="editor-item-top"><strong>MISSION 0${index+1}</strong><button class="btn btn-danger" data-action="delete-mission" data-stage="${stage.id}" data-mission="${m.id}">삭제</button></div>
          <div class="form-grid">
            <div class="field"><label>미션 이름</label><input class="text-input" data-mission-field="title" value="${escapeHtml(m.title)}" /></div>
            <div class="field"><label>인증 방식</label><select class="select-input" data-mission-field="verification"><option value="photo" ${m.verification==='photo'?'selected':''}>사진 제출 후 운영진 검수</option><option value="self" ${m.verification==='self'?'selected':''}>참가자 직접 완료 체크</option></select></div>
            <div class="field"><label>4×4 패널 위치</label><select class="select-input" data-mission-field="position">${options}</select><small>각 미션은 서로 다른 패널 칸 하나를 차지합니다.</small></div>
            <div class="field full"><label>미션 설명 및 도전 조건</label><textarea class="text-area" data-mission-field="description">${escapeHtml(m.description)}</textarea></div>
          </div>
          <div style="display:flex;justify-content:flex-end;margin-top:12px"><button class="btn btn-primary" data-action="save-mission" data-stage="${stage.id}" data-mission="${m.id}">미션 저장</button></div>
        </div>`;
      }).join('')}
      <div style="display:flex;justify-content:flex-end;margin-top:14px"><button class="btn btn-primary" data-action="save-stage" data-stage="${stage.id}">스테이지 정보 저장</button></div>
    </div>
  </section>`).join('');
  return `<div class="admin-heading"><div><h1>미션 · 퀴즈 관리</h1><p>4×4 패널 안에서 미션 마커가 놓일 위치와 대표곡 퀴즈를 설정하세요.</p></div></div>
    <section class="admin-panel"><div class="panel-head"><h2>이벤트 기본 정보</h2></div><form id="settingsForm" class="form-grid">
      <div class="field"><label>이벤트 제목</label><input class="text-input" name="title" value="${escapeHtml(settings.title)}" /></div>
      <div class="field"><label>보상 문구</label><input class="text-input" name="reward" value="${escapeHtml(settings.reward)}" /></div>
      <div class="field full"><label>메인 소개 문구</label><input class="text-input" name="subtitle" value="${escapeHtml(settings.subtitle)}" /></div>
      <div class="field full"><label>참가자 안내 문구</label><textarea class="text-area" name="eventNote">${escapeHtml(settings.eventNote)}</textarea></div>
      <div class="field full"><button class="btn btn-primary" type="submit">이벤트 정보 저장</button></div>
    </form></section>${editors}`;
}
function renderParticipantsAdmin() {
  const rows = state.participants.map(p => `<tr><td><strong>${escapeHtml(p.nickname)}</strong><div class="small-muted">가입 ${dateLabel(p.createdAt)}</div></td><td>${state.stages.filter(s=>stageIsDone(p,s.id)).length} / ${state.stages.length}</td><td>${approvedMissionCount(p)} / ${state.stages.reduce((n,s)=>n+s.missions.length,0)}</td><td>${Math.round(overallStageProgress(p))}%</td><td><button class="btn btn-outline" data-action="admin-view-participant" data-user="${p.id}">상세</button> <button class="btn btn-danger" data-action="delete-participant" data-user="${p.id}">삭제</button></td></tr>`).join('');
  return `<div class="admin-heading"><div><h1>참가자 관리</h1><p>참가자별 진행 상황을 확인할 수 있습니다.</p></div><span class="badge-admin">${state.participants.length} USERS</span></div>
    <section class="admin-panel"><div class="table-wrap"><table class="data-table"><thead><tr><th>참가자</th><th>클리어 스테이지</th><th>승인 미션</th><th>진행률</th><th>관리</th></tr></thead><tbody>${rows || '<tr><td colspan="5"><div class="empty-state">아직 등록된 참가자가 없습니다.</div></td></tr>'}</tbody></table></div></section>`;
}

function showAdminLogin() {
  openModal(`<h2 id="modalTitle">운영진 로그인</h2><p>이벤트 관리 페이지에 접근하려면 운영진 PIN을 입력해 주세요.</p><form id="adminLoginForm"><div class="field"><label>관리자 PIN</label><input class="text-input" name="pin" type="password" inputmode="numeric" placeholder="PIN 입력" required /></div><div class="modal-actions"><button class="btn btn-outline" type="button" data-action="close-modal">취소</button><button class="btn btn-primary" type="submit">로그인</button></div></form><p class="small-muted">로컬 시연용 기본 PIN: 1234 · 실제 서비스에서는 서버 인증으로 교체해야 합니다.</p>`);
}
function showRegisterModal() {
  openModal(`<h2 id="modalTitle">도전자 등록하기</h2><p>이벤트에서 사용할 닉네임을 입력해 주세요. 같은 브라우저에서 이어서 진행할 수 있습니다.</p><form id="registerForm"><div class="field"><label>닉네임</label><input class="text-input" name="nickname" maxlength="16" placeholder="예: 유비트뉴비" required /></div><div class="modal-actions"><button class="btn btn-outline" type="button" data-action="close-modal">취소</button><button class="btn btn-primary" type="submit">등록하고 시작 →</button></div></form>`);
}
function showSwitchProfile() {
  const entries = state.participants.map(p => `<button class="profile-choice" data-action="choose-profile" data-user="${p.id}" style="display:flex;width:100%;text-align:left;align-items:center;gap:10px;padding:12px;border:1px solid #ece8dc;background:white;border-radius:10px;margin-top:8px"><span class="avatar">${escapeHtml(p.nickname.slice(0,1))}</span><span><strong style="display:block;color:#211943;font-size:12px">${escapeHtml(p.nickname)}</strong><small style="color:#817d8b">${state.stages.filter(s=>stageIsDone(p,s.id)).length} / ${state.stages.length} STAGE CLEAR</small></span></button>`).join('');
  openModal(`<h2 id="modalTitle">도전자 변경</h2><p>이 브라우저에 등록된 도전자를 선택하거나 새 도전자를 등록하세요.</p>${entries || '<div class="empty-state">등록된 도전자가 없습니다.</div>'}<div class="modal-actions"><button class="btn btn-yellow" data-action="register">+ 새 도전자 등록</button></div>`);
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

// Actions
app.addEventListener('click', async e => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  if (action === 'home') { view = 'home'; render(); window.scrollTo(0,0); }
  else if (action === 'register') showRegisterModal();
  else if (action === 'switch-profile') showSwitchProfile();
  else if (action === 'choose-profile') { localStorage.setItem(ACTIVE_USER_KEY, btn.dataset.user); closeModal(); view='home'; render(); toast('도전자를 변경했습니다.'); }
  else if (action === 'open-stage') { if (btn.disabled) return; selectedStageId = Number(btn.dataset.stage); view='stage'; render(); window.scrollTo(0,0); }
  else if (action === 'open-mission') openMissionModal(btn.dataset.stage, btn.dataset.mission);
  else if (action === 'upload') { fileInput.dataset.mission = btn.dataset.mission; fileInput.dataset.stage = btn.dataset.stage; fileInput.click(); }
  else if (action === 'self-complete') {
    const p = currentParticipant(); if (!p) return;
    const mission = btn.dataset.mission;
    p.submissions ||= {}; p.submissions[mission] = { status:'approved', submittedAt:new Date().toISOString(), reviewedAt:new Date().toISOString(), selfCheck:true };
    saveState(); render(); toast('미션을 완료 처리했습니다!');
  }
  else if (action === 'admin-tab') { adminTab = btn.dataset.tab; render(); }
  else if (action === 'admin-exit') { adminAuthed=false; view='home'; render(); }
  else if (action === 'approve') reviewSubmission(btn.dataset.user, btn.dataset.mission, 'approved');
  else if (action === 'reject') openRejectModal(btn.dataset.user, btn.dataset.mission);
  else if (action === 'view-image') { const id=btn.dataset.image; await showPhotoModal(id); }
  else if (action === 'toggle-editor') { const body=$(`#stageEditor${btn.dataset.stage}`); body?.classList.toggle('hidden'); }
  else if (action === 'save-stage') saveStageEditor(btn.dataset.stage);
  else if (action === 'save-mission') saveMissionEditor(btn.dataset.stage, btn.dataset.mission);
  else if (action === 'add-mission') addMission(btn.dataset.stage);
  else if (action === 'delete-mission') deleteMission(btn.dataset.stage, btn.dataset.mission);
  else if (action === 'delete-participant') deleteParticipant(btn.dataset.user);
  else if (action === 'admin-view-participant') showParticipantDetails(btn.dataset.user);
  else if (action === 'show-reward') showReward();
  else if (action === 'close-modal') closeModal();
});

$('#adminEntry').addEventListener('click', () => {
  if (!adminAuthed) { adminTab = 'overview'; showAdminLogin(); }
  else { view='admin'; adminTab='overview'; render(); }
});
$$('.nav-link').forEach(btn => btn.addEventListener('click', () => {
  $$('.nav-link').forEach(x=>x.classList.toggle('active', x===btn));
  view = btn.dataset.route; render(); window.scrollTo(0,0);
}));

modalContent.addEventListener('click', e => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  if (btn.dataset.action === 'close-modal') closeModal();
  else if (btn.dataset.action === 'upload') {
    fileInput.dataset.mission = btn.dataset.mission;
    fileInput.dataset.stage = btn.dataset.stage;
    closeModal();
    fileInput.click();
  } else if (btn.dataset.action === 'self-complete') {
    const p = currentParticipant();
    if (!p) return;
    p.submissions ||= {};
    p.submissions[btn.dataset.mission] = { status:'approved', submittedAt:new Date().toISOString(), reviewedAt:new Date().toISOString(), selfCheck:true };
    closeModal(); saveState(); render(); toast('미션을 완료 처리했습니다!');
  } else if (btn.dataset.action === 'choose-profile') {
    localStorage.setItem(ACTIVE_USER_KEY, btn.dataset.user);
    closeModal(); view='home'; render(); toast('도전자를 변경했습니다.');
  } else if (btn.dataset.action === 'register') showRegisterModal();
});

modalContent.addEventListener('submit', e => {
  if (e.target.id === 'registerForm') {
    e.preventDefault();
    const nickname = new FormData(e.target).get('nickname').trim();
    if (!nickname) return;
    if (state.participants.some(p=>p.nickname.toLocaleLowerCase()===nickname.toLocaleLowerCase())) { toast('이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해 주세요.'); return; }
    const p = { id:uid('user'), nickname, createdAt:new Date().toISOString(), submissions:{}, quizzes:{} };
    state.participants.push(p); saveState(); localStorage.setItem(ACTIVE_USER_KEY,p.id); closeModal(); view='home'; render(); toast(`${nickname} 님, 퀘스트에 오신 걸 환영합니다!`);
  }
  if (e.target.id === 'adminLoginForm') {
    e.preventDefault(); const pin = new FormData(e.target).get('pin');
    if (pin !== ADMIN_PIN) { toast('PIN이 올바르지 않습니다.'); return; }
    adminAuthed=true; closeModal(); view='admin'; render(); toast('운영진 모드에 접속했습니다.');
  }
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  const missionId = fileInput.dataset.mission;
  fileInput.value = '';
  if (!file || !missionId) return;
  const p = currentParticipant();
  if (!p) return toast('도전자 정보를 확인할 수 없습니다.');
  try {
    const imageId = await storePhoto(file);
    p.submissions ||= {};
    const previous = p.submissions[missionId];
    p.submissions[missionId] = { status:'pending', imageId, submittedAt:new Date().toISOString(), reason:'', previousImageId:previous?.imageId || null };
    saveState(); view='stage'; render(); toast('사진을 제출했습니다. 운영진의 검수를 기다려 주세요.');
  } catch (err) { toast(err.message || '사진을 제출하지 못했습니다.'); }
});

app.addEventListener('submit', e => {
  if (e.target.id === 'quizForm') {
    e.preventDefault();
    const stageId = Number(e.target.dataset.stage);
    const stage = getStage(stageId); const p = currentParticipant();
    const answer = new FormData(e.target).get('answer');
    if (!stage || !p) return;
    if (normalizeAnswer(answer) === normalizeAnswer(stage.quizAnswer)) {
      p.quizzes ||= {}; p.quizzes[stageId] = true; p.quizClearedAt ||= {}; p.quizClearedAt[stageId]=new Date().toISOString(); saveState(); render(); toast(stageId===state.stages.length ? '모든 스테이지를 클리어했습니다! 축하합니다!' : '정답입니다! 다음 스테이지가 해금됐어요.');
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
function openRejectModal(userId, missionId) {
  openModal(`<h2 id="modalTitle">제출물 반려</h2><p>참가자가 수정 후 다시 제출할 수 있도록 반려 사유를 작성해 주세요.</p><form id="rejectForm" data-user="${userId}" data-mission="${missionId}"><div class="field"><label>반려 사유</label><textarea class="text-area" name="reason" placeholder="예: 패턴이 잘 보이도록 화면 전체가 나오게 다시 촬영해 주세요." required></textarea></div><div class="modal-actions"><button class="btn btn-outline" type="button" data-action="close-modal">취소</button><button class="btn btn-danger" type="submit">반려 처리</button></div></form>`);
}
modalContent.addEventListener('submit', e => {
  if (e.target.id === 'rejectForm') {
    e.preventDefault(); const data = new FormData(e.target); const reason = data.get('reason').trim();
    if (!reason) return;
    const {user,mission} = e.target.dataset; closeModal(); reviewSubmission(user,mission,'rejected',reason);
  }
});
async function showPhotoModal(id) {
  try {
    const blob = await getPhotoBlob(id); if (!blob) return toast('사진 파일을 찾을 수 없습니다.');
    const url = URL.createObjectURL(blob);
    openModal(`<h2 id="modalTitle">제출 사진</h2><img src="${url}" alt="제출 인증 사진" style="width:100%;height:auto;max-height:65vh;object-fit:contain;border-radius:10px;background:#f5f2eb" />`);
  } catch { toast('사진을 열 수 없습니다.'); }
}

function saveStageEditor(stageId) {
  const stage = getStage(stageId); const root = $(`#stageEditor${stageId}`);
  if (!stage || !root) return;
  stage.title = $('[data-field="title"]',root).value.trim() || stage.title;
  stage.description = $('[data-field="description"]',root).value.trim();
  stage.quizPrompt = $('[data-field="quizPrompt"]',root).value.trim();
  stage.quizAnswer = $('[data-field="quizAnswer"]',root).value.trim();
  saveState(); render(); $(`#stageEditor${stageId}`)?.classList.remove('hidden'); toast('스테이지 정보를 저장했습니다.');
}
function saveMissionEditor(stageId, missionId) {
  const stage = getStage(stageId); const mission = stage?.missions.find(m=>m.id===missionId);
  const root = $(`[data-mission-editor="${CSS.escape(missionId)}"]`);
  if (!mission || !root) return;
  const position = Number($('[data-mission-field="position"]',root).value);
  if (stage.missions.some(other => other.id !== missionId && Number(other.position) === position)) {
    toast('이미 다른 미션이 사용 중인 패널 위치입니다.'); return;
  }
  mission.title = $('[data-mission-field="title"]',root).value.trim() || mission.title;
  mission.description = $('[data-mission-field="description"]',root).value.trim();
  mission.verification = $('[data-mission-field="verification"]',root).value;
  mission.position = position;
  saveState(); render(); $(`#stageEditor${stageId}`)?.classList.remove('hidden'); toast('미션 정보와 패널 위치를 저장했습니다.');
}
function addMission(stageId) {
  const stage = getStage(stageId); if (!stage) return;
  if (stage.missions.length >= 16) return toast('4×4 패널에는 미션을 최대 16개까지 배치할 수 있습니다.');
  const used = new Set(stage.missions.map(m=>Number(m.position)));
  const position = Array.from({length:16},(_,i)=>i).find(i=>!used.has(i));
  stage.missions.push({ id:uid(`s${stageId}m`), title:'새 미션', description:'도전 조건을 입력해 주세요.', verification:'photo', position });
  saveState(); render(); const body=$(`#stageEditor${stageId}`); body?.classList.remove('hidden'); toast('새 미션을 추가했습니다.');
}
function deleteMission(stageId,missionId) {
  const stage = getStage(stageId); if (!stage) return;
  if (!confirm('이 미션을 삭제할까요? 참가자의 해당 미션 제출 상태도 진행 화면에서 사라집니다.')) return;
  stage.missions = stage.missions.filter(m=>m.id!==missionId);
  saveState(); render(); $(`#stageEditor${stageId}`)?.classList.remove('hidden'); toast('미션을 삭제했습니다.');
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

function render() {
  if (view === 'home') renderHome();
  else if (view === 'guide') renderGuide();
  else if (view === 'stage') renderStage(selectedStageId);
  else if (view === 'admin') renderAdmin();
  else { view='home'; renderHome(); }
  $$('.nav-link').forEach(btn=>btn.classList.toggle('active', btn.dataset.route===view || (view==='stage' && btn.dataset.route==='home')));
  syncRouteToView();
  window.scrollTo?.(0, 0);
}

if (isNextAppShell) {
  window.addEventListener('jubeat:route-change', event => {
    const pathname = event.detail || window.location.pathname;
    applyRouteFromPath(pathname);
    render();
  });
}

// Init from the actual URL, so direct links and refreshes open the right view.
applyRouteFromPath(window.location.pathname);
render();
