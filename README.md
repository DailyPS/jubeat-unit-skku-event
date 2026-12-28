# jubeat U'nit Beginner Quest — Next.js UI migration (Step 1-2)

기존 Vanilla JS 프로토타입의 디자인과 작동 기능을 Next.js App Router 프로젝트에서 사용할 수 있도록 연결한 단계입니다. 이번 단계는 UI와 URL 구조를 옮기는 작업이며, 데이터는 아직 브라우저 `localStorage`와 `IndexedDB`에 저장됩니다. 여러 기기 간 데이터 공유는 Supabase 연결 단계에서 구현합니다.

## 1. 실행 환경

- Node.js 20.19 이상(20.x) 또는 22.13 이상(22.x) 권장. 현재 설정한 ESLint 10의 Node 지원 범위를 만족해야 합니다.
- npm
- Git

버전 확인:

```bash
node -v
npm -v
```

## 2. 설치 및 실행

프로젝트 루트(`package.json`이 있는 폴더)에서 실행합니다.

```bash
npm install
npm run dev
```

브라우저: http://localhost:3000

프로덕션 빌드 확인:

```bash
npm run build
npm run start
```

## 3. 실제 URL

| URL | 기능 |
|---|---|
| `/` | 이벤트 홈, 참가자 등록 및 스테이지 선택 |
| `/guide` | 이벤트 참여 안내 |
| `/stage/1` ~ `/stage/4` | 단계별 4×4 미션 보드와 보너스 퀴즈 |
| `/admin` | 운영진 대시보드 |
| `/admin/submissions` | 사진 제출물 검수 |
| `/admin/content` | 미션·퀴즈 편집 |
| `/admin/participants` | 참가자 관리 |

각 URL을 직접 주소창에 입력하거나 새로고침해도 해당 화면으로 진입할 수 있습니다. 내부 이동은 Next.js App Router와 연결되어 브라우저 뒤로 가기/앞으로 가기도 지원합니다.

## 4. 이번 단계에서 이전된 기능

- 기존 U'nit 컬러, 글꼴, 반응형 레이아웃
- 참가자 닉네임 등록 및 브라우저 내 참가자 전환
- 홈의 스테이지 선택 및 진행률 표시
- 4×4 패널 기반 미션 보드와 미션 상세 모달
- 사진 인증 업로드, 이미지 압축 및 IndexedDB 저장
- 운영진 PIN 데모 로그인
- 제출물 승인·반려 및 반려 사유
- 미션/스테이지/퀴즈 편집
- 참가자별 진행 상태 확인 및 삭제
- 미션 승인 완료 후 보너스 퀴즈, 정답에 따른 다음 단계 해금
- 퀴즈 완료 화면 및 최종 보상 안내

## 5. 프로젝트 구조

```text
app/
  layout.tsx                 공통 레이아웃 및 이벤트 앱 진입점
  page.tsx                   `/`
  guide/page.tsx             `/guide`
  stage/[stageId]/page.tsx   동적 스테이지 URL
  admin/page.tsx             `/admin`
  admin/submissions/         제출물 검수 URL
  admin/content/             미션·퀴즈 편집 URL
  admin/participants/        참가자 관리 URL
  globals.css                U'nit 프로토타입 스타일
components/
  event-app-shell.tsx        Next.js와 기존 이벤트 UI 연결 컴포넌트
public/
  prototype/
    app.js                   기존 UI 동작 및 브라우저 저장 로직
    styles.css               기존 스타일 백업
    index.html               독립 실행 가능한 원본 프로토타입
```

## 6. 현재 데이터 저장 범위와 PIN

중요: 이 단계는 UI/라우팅 이전 단계입니다.

- 참가자, 제출 상태, 미션 설정은 현재 해당 브라우저의 `localStorage`에 저장됩니다.
- 인증 사진은 해당 브라우저의 IndexedDB에 저장됩니다.
- 다른 기기나 운영진 PC와 데이터가 공유되지는 않습니다.
- 데모 운영진 PIN은 `1234`이며, 아직 브라우저 프로토타입 코드에 존재합니다.

실제 이벤트 운영 전 Supabase 단계에서 참가자/미션/제출 정보를 데이터베이스로 옮기고, 사진은 Supabase Storage를 사용해야 합니다. PIN 확인도 서버 측으로 이동해야 합니다.

## 7. UI 이전 방식에 대한 메모

기존 화면의 기능을 잃지 않도록 이번 단계에서는 검증된 Vanilla JS 렌더링/상태 로직을 `EventAppShell`에 연결하는 호환 어댑터 방식을 사용했습니다. URL과 페이지 진입은 Next.js App Router가 담당합니다. 모든 버튼과 화면 상태를 React 컴포넌트로 다시 작성하는 작업은 추후 Supabase 데이터 모델과 함께 단계적으로 진행할 수 있습니다.

이 방식은 기능 회귀를 줄이며 단계적으로 이전하기 위한 중간 구조입니다. 현재도 `app.js`가 화면 DOM을 직접 구성하므로, 이를 완전한 React 컴포넌트 구조로 바꾼 상태는 아닙니다.

## 8. 다음 단계

1. Supabase 프로젝트 생성
2. Database 테이블과 Storage 버킷 설계
3. 브라우저 로컬 상태를 Supabase 데이터로 이전
4. 참가자 식별 및 운영진 PIN 서버 검증
5. 제출 사진 업로드, 검수, 단계 해금 동기화
