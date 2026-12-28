# jubeat U'nit Beginner Quest — Next.js Step 1

기존 Vanilla JS 프로토타입을 보존하면서 Next.js App Router 프로젝트 골격과 URL 경로를 만든 1단계 버전입니다.

## 1. 실행 전 확인

Node.js 20.9 이상이 필요합니다. 공식 Next.js 설치 안내 기준입니다.

```bash
node -v
npm -v
```

## 2. 설치 및 실행

프로젝트 폴더에서 터미널을 열고 아래 명령을 순서대로 실행합니다.

```bash
npm install
npm run dev
```

브라우저에서 http://localhost:3000 을 엽니다.

## 3. 준비된 URL

- `/` — 이벤트 홈
- `/guide` — 참여 안내
- `/stage/1` ~ `/stage/4` — 개별 스테이지 라우트
- `/admin` — 운영진 홈
- `/admin/submissions` — 제출물 검수
- `/admin/content` — 미션·퀴즈 관리
- `/admin/participants` — 참가자 관리

현재는 URL과 페이지 구조를 먼저 준비한 단계입니다. 이 페이지들은 작업 예정 영역을 보여주는 골격이며 Supabase나 실제 제출·검수 데이터와 연결되지는 않았습니다.

## 4. 기존 프로토타입 보존

기존에 동작하던 Vanilla JS 버전은 `public/prototype/`에 그대로 복사해 두었습니다.

- `/prototype/index.html` — 기존 참가자 및 운영진 화면

이를 참고해 기능을 새 Next.js 페이지로 단계별 이전합니다. 기존 버전은 별도 백업으로 남아 있으므로 이전 작업 중 언제든 비교할 수 있습니다.

## 5. 폴더 구조

```text
app/
  layout.tsx                  공통 HTML 레이아웃과 메타데이터
  page.tsx                    홈 `/`
  guide/page.tsx              안내 `/guide`
  stage/[stageId]/page.tsx    동적 스테이지 URL
  admin/page.tsx              운영진 홈
  admin/submissions/page.tsx  제출물 검수
  admin/content/page.tsx      콘텐츠 관리
  admin/participants/page.tsx 참가자 관리
  globals.css                 전체 디자인
components/
  site-header.tsx             공통 헤더
  page-panel.tsx              공통 페이지 패널
public/prototype/             기존 Vanilla JS 버전 백업
```

## 6. Next.js 핵심 개념

- `app/.../page.tsx`의 폴더 경로가 URL이 됩니다.
- `[stageId]`는 동적 경로입니다. `/stage/1`, `/stage/2`가 같은 페이지 컴포넌트를 공유하되 숫자 매개변수가 달라집니다.
- `layout.tsx`는 여러 페이지가 공유하는 헤더, 푸터, 기본 HTML 구조를 담당합니다.
- `components/`는 여러 페이지에서 재사용하는 UI 조각을 둡니다.
- `public/` 파일은 URL 경로로 직접 접근할 수 있습니다.

## 7. 다음 단계

1. 현재 UI를 공통 컴포넌트와 각 페이지로 이전합니다.
2. Supabase 프로젝트 및 테이블을 구성합니다.
3. 참가자 닉네임 세션과 운영진 PIN 검증을 구현합니다.
4. 인증 사진 업로드, 검수, 미션 진행률을 데이터베이스와 연결합니다.

## 8. PIN 방식에 대한 메모

공용 PIN은 소규모 커뮤니티에 맞는 간단한 운영 UX로 사용할 수 있습니다. 다만 PIN 문자열을 브라우저 JavaScript에 직접 넣지 않고 서버에서 확인하도록 구현합니다. Supabase 데이터 접근은 최소한의 RLS 정책으로 보호합니다. 이는 고보안 회원 시스템이 아니라 실수나 우발적인 관리자 기능 접근을 막는 가벼운 보호 장치입니다.
