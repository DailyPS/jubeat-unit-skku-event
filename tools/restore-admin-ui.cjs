#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const root = process.cwd();
const appPath = path.join(root, 'public', 'prototype', 'app.js');
const cssPath = path.join(root, 'app', 'globals.css');

function fail(message) {
  console.error(`\n[UI 복구 중단] ${message}\n`);
  process.exit(1);
}

if (!fs.existsSync(appPath)) {
  fail('public/prototype/app.js를 찾지 못했습니다. 프로젝트 최상위 폴더에서 실행했는지 확인해 주세요.');
}
if (!fs.existsSync(cssPath)) {
  fail('app/globals.css를 찾지 못했습니다. 프로젝트 최상위 폴더에서 실행했는지 확인해 주세요.');
}

let source = fs.readFileSync(appPath, 'utf8');
const css = fs.readFileSync(cssPath, 'utf8');

// The current GitHub main branch already contains these styles. We intentionally
// do not overwrite the stylesheet, to preserve all unrelated local styling.
const requiredCss = ['.admin-stage-accordion-summary', '.admin-stage-accordion-content', '.participant-delete-warning'];
const missingCss = requiredCss.filter((selector) => !css.includes(selector));
if (missingCss.length) {
  fail(`app/globals.css에서 기존 UI 스타일을 찾지 못했습니다: ${missingCss.join(', ')}. CSS를 임의로 덮어쓰지 않도록 적용을 중단했습니다.`);
}

function replaceOnce(oldText, newText, label) {
  if (newText && source.includes(newText)) return; // Already applied.
  const count = source.split(oldText).length - 1;
  if (count !== 1) {
    fail(`${label} 부분을 정확히 한 곳에서 찾지 못했습니다. (찾은 횟수: ${count}) 파일이 GitHub main과 다른지 확인해 주세요.`);
  }
  source = source.replace(oldText, newText);
}

function removeOnce(oldText, label) {
  if (!source.includes(oldText)) return; // Already removed.
  const count = source.split(oldText).length - 1;
  if (count !== 1) fail(`${label} 부분을 정확히 한 곳에서 찾지 못했습니다. (찾은 횟수: ${count})`);
  source = source.replace(oldText, '');
}

// 1) Keep accordion state per stage in this browser across rerenders/reloads.
if (!source.includes("const ADMIN_STAGE_ACCORDION_KEY = 'jubeat_admin_stage_accordion_v1';")) {
  replaceOnce(
    "const ACTIVE_USER_KEY = 'jubeat_unit_active_participant_v1';",
    "const ACTIVE_USER_KEY = 'jubeat_unit_active_participant_v1';\nconst ADMIN_STAGE_ACCORDION_KEY = 'jubeat_admin_stage_accordion_v1';",
    '아코디언 저장 키'
  );
}

const accordionHelpers = `function readAdminStageAccordionState() {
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

`;
if (!source.includes('function readAdminStageAccordionState()')) {
  replaceOnce('function renderQuizSettingsEditor() {', `${accordionHelpers}function renderQuizSettingsEditor() {`, '아코디언 상태 저장 함수');
}

// Change stage mapping to expose the default-open index for first-time visitors.
replaceOnce(
  'const stageCards = adminContent.stages.map(stage => {',
  'const stageCards = adminContent.stages.map((stage, stageIndex) => {',
  '스테이지 렌더링 인덱스'
);

// Insert state lookup in each stage card.
replaceOnce(
  '    const missionEditors = activeMissions.map((mission, index) => {',
  '    const accordionOpen = isAdminStageAccordionOpen(stage.id, stageIndex);\n    const missionEditors = activeMissions.map((mission, index) => {',
  '스테이지 펼침 상태'
);

// 2) Remove the repeated per-mission explanation.
removeOnce(
  '        <div class="mission-editor-hint">미션 내용과 패널 위치는 스테이지 하단의 일괄 저장 버튼으로 한 번에 반영됩니다.</div>\n',
  '미션별 반복 안내 문구 제거'
);

// 3) Replace the stage panel wrapper with an accessible details/summary accordion.
replaceOnce(
  '    return `<section class="admin-panel stage-editor" data-stage-editor="${stage.id}">\n      <div class="panel-head"><h2>STAGE 0${stage.id} · ${escapeHtml(stage.title)}</h2><span class="badge-admin">${activeMissions.length}/16 ACTIVE</span></div>',
  '    return `<details class="admin-panel stage-editor admin-stage-accordion" data-stage-editor="${stage.id}" data-stage-accordion="${stage.id}" ${accordionOpen ? \'open\' : \'\'}>\n      <summary class="admin-stage-accordion-summary">\n        <span class="admin-stage-accordion-heading"><span class="admin-stage-accordion-kicker">STAGE 0${stage.id}</span><strong>${escapeHtml(stage.title)}</strong></span>\n        <span class="badge-admin">${activeMissions.length}/16 ACTIVE</span>\n        <span class="admin-stage-accordion-chevron" aria-hidden="true"></span>\n      </summary>\n      <div class="admin-stage-accordion-content">',
  '스테이지 아코디언 마크업'
);

// Remove the second explanatory block, leaving the existing single-save button.
replaceOnce(
  '      <div class="admin-save-all-row">\n        <div><strong>스테이지 미션 변경사항</strong><small>이 스테이지의 미션 이름·설명·인증 방식·4×4 위치를 한 번에 저장합니다.</small></div>\n        <button class="btn btn-primary" type="button" data-action="save-stage-missions" data-stage="${stage.id}">변경사항 한 번에 저장</button>\n      </div>',
  '      <div class="admin-save-all-row">\n        <button class="btn btn-primary" type="button" data-action="save-stage-missions" data-stage="${stage.id}">변경사항 한 번에 저장</button>\n      </div>',
  '일괄 저장 설명 제거'
);

replaceOnce(
  '      ${archivedMarkup}\n    </section>`;',
  '      ${archivedMarkup}\n      </div>\n    </details>`;',
  '아코디언 닫기 마크업'
);

// Persist <details open> after the browser's native summary toggle completes.
if (!source.includes("app.addEventListener('click', e => {\n  const summary = e.target.closest('.admin-stage-accordion-summary');")) {
  replaceOnce(
    "app.addEventListener('change', e => {\n  const field = e.target.closest('[data-mission-field=\"position\"]');",
    "app.addEventListener('click', e => {\n  const summary = e.target.closest('.admin-stage-accordion-summary');\n  if (!summary) return;\n  const accordion = summary.closest('details[data-stage-accordion]');\n  if (!accordion) return;\n  window.setTimeout(() => {\n    persistAdminStageAccordionState(accordion.dataset.stageAccordion, accordion.open);\n  }, 0);\n});\n\napp.addEventListener('change', e => {\n  const field = e.target.closest('[data-mission-field=\"position\"]');",
    '아코디언 클릭 상태 저장 이벤트'
  );
}

// The current GitHub main labels PINs as 6–8 digits and validates that range in
// JavaScript/server code, but the HTML pattern still limits input to exactly 8.
// Align only the input pattern; do not modify PIN auth logic or credentials.
const oldPinPattern = 'pattern="[0-9]{8}"';
const newPinPattern = 'pattern="[0-9]{6,8}"';
if (source.includes(oldPinPattern)) source = source.split(oldPinPattern).join(newPinPattern);
source = source.replace(/pattern="\[0-9\]\{6,8\}" minlength="8" maxlength="8"/g, 'pattern="[0-9]{6,8}" minlength="6" maxlength="8"');
source = source.replaceAll('PIN (숫자 8자리)', 'PIN (숫자 6~8자리)');
source = source.replaceAll('새로 설정할 8자리 PIN', '새로 설정할 6~8자리 PIN');
source = source.replaceAll('placeholder="8자리 PIN"', 'placeholder="6~8자리 PIN"');
source = source.replaceAll('직접 정한 8자리 PIN', '직접 정한 6~8자리 PIN');

// The modal is rendered outside #app, so its delegated click listener must also
// route the destructive action. The current main branch's #app listener alone
// cannot catch clicks inside #modalContent.
if (!source.includes("else if (btn.dataset.action === 'delete-remote-participant')")) {
  replaceOnce(
    "  if (btn.dataset.action === 'close-modal') closeModal();\n  else if (btn.dataset.action === 'participant-auth-mode')",
    "  if (btn.dataset.action === 'close-modal') closeModal();\n  else if (btn.dataset.action === 'delete-remote-participant') {\n    if (isNextAppShell) showRemoteParticipantDeleteConfirm(btn.dataset.user);\n  }\n  else if (btn.dataset.action === 'participant-auth-mode')",
    '참가자 삭제 모달 클릭 이벤트'
  );
}

// 4) Restore the styled, itemized deletion warning; CSS is already present in main.
replaceOnce(
  '    <div class="admin-login-error" role="note" style="margin:12px 0;">\n      삭제되는 항목: 참가자 닉네임 및 익명 인증 계정, 모든 스테이지 제출·검수 기록, 스테이지 클리어 기록, 제출 사진.\n      <br />삭제 후에는 복구할 수 없습니다.\n    </div>',
  '    <div class="participant-delete-warning" role="note" aria-label="삭제 안내">\n      <div class="participant-delete-warning-heading"><span aria-hidden="true">!</span><strong>삭제되는 항목</strong></div>\n      <ul>\n        <li>참가자 닉네임 및 익명 인증 계정</li>\n        <li>모든 스테이지 제출·검수 기록</li>\n        <li>스테이지 클리어 기록</li>\n        <li>제출 사진</li>\n      </ul>\n      <p>삭제 후에는 복구할 수 없습니다.</p>\n    </div>',
  '참가자 삭제 안내 디자인'
);

// Sanity checks: all three requested UI changes must now be present.
const checks = [
  ['persistent accordion key', source.includes('ADMIN_STAGE_ACCORDION_KEY')],
  ['accordion markup', source.includes('data-stage-accordion="${stage.id}"')],
  ['accordion state persistence', source.includes('persistAdminStageAccordionState(accordion.dataset.stageAccordion, accordion.open)')],
  ['styled deletion notice', source.includes('class="participant-delete-warning"')],
  ['PIN HTML input range', !source.includes('pattern="[0-9]{8}"')],
  ['modal delete click handler', source.includes("else if (btn.dataset.action === 'delete-remote-participant')")],
  ['per-mission hint removed', !source.includes('미션 내용과 패널 위치는 스테이지 하단의 일괄 저장 버튼으로 한 번에 반영됩니다.')],
  ['save-all explanation removed', !source.includes('이 스테이지의 미션 이름·설명·인증 방식·4×4 위치를 한 번에 저장합니다.')],
];
const failed = checks.filter(([, ok]) => !ok);
if (failed.length) fail(`최종 확인에 실패했습니다: ${failed.map(([name]) => name).join(', ')}`);

const backupPath = path.join(os.tmpdir(), `jubeat-app-js-before-ui-restore-${Date.now()}.bak`);
fs.copyFileSync(appPath, backupPath);
fs.writeFileSync(appPath, source, 'utf8');

console.log('[완료] 관리자 UI 복구 패치를 적용했습니다.');
console.log(`- app.js 백업: ${backupPath}`);
console.log('- 삭제 확인 안내: 목록형 경고 UI로 복구');
console.log('- 미션별·스테이지별 반복 설명: 제거');
console.log('- 스테이지별 아코디언: 도입 및 localStorage 상태 저장');
console.log('- PIN 입력창 HTML 패턴: 6~8자리와 일치하도록 보정');
console.log('- 참가자 삭제 확인창 버튼 이벤트: 모달 영역에서도 처리');
console.log('- app/globals.css: 변경하지 않음 (현재 GitHub의 기존 스타일 유지)');
