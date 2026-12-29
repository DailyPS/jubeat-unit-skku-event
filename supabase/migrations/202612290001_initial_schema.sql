-- jubeat U'nit Beginner Quest — initial Supabase schema
-- Run once in Supabase Dashboard > SQL Editor.
-- The public browser client uses the publishable key; RLS protects all exposed tables.

-- 1) Event settings visible to visitors.
create table if not exists public.event_settings (
  id smallint primary key default 1 check (id = 1),
  title text not null default 'jubeat U''nit Beginner Quest',
  subtitle text not null default '유비트, 처음이어도 괜찮아! 4개의 스테이지를 클리어하고 리듬을 즐겨봐요.',
  reward text not null default '입문 퀘스트 올 클리어 보상',
  event_note text not null default '미션 칸을 눌러 도전 내용을 확인하세요. 사진 인증 미션은 운영진 확인 후 승인됩니다.',
  updated_at timestamptz not null default now()
);

-- 2) Public stage and mission definitions. Quiz answers are intentionally stored separately.
create table if not exists public.stages (
  id smallint primary key check (id between 1 and 4),
  title text not null,
  description text not null default '',
  quiz_prompt text not null default '',
  sort_order smallint not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.missions (
  id uuid primary key default gen_random_uuid(),
  stage_id smallint not null references public.stages(id) on delete cascade,
  title text not null,
  description text not null default '',
  verification_type text not null default 'photo' check (verification_type in ('photo', 'self')),
  panel_position smallint not null check (panel_position between 0 and 15),
  sort_order smallint not null default 1,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (stage_id, panel_position)
);

-- No client-facing SELECT policy is created for this table. The quiz key is server-only.
create table if not exists public.stage_quiz_keys (
  stage_id smallint primary key references public.stages(id) on delete cascade,
  accepted_answers text[] not null default '{}',
  updated_at timestamptz not null default now()
);

-- 3) Nickname-only participants use Supabase Anonymous Auth behind the scenes.
create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists participants_nickname_lower_unique
  on public.participants (lower(nickname));

-- Every upload creates a submission attempt. Re-submissions keep the earlier review history.
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  mission_id uuid not null references public.missions(id) on delete cascade,
  image_path text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists submissions_participant_mission_latest_idx
  on public.submissions (participant_id, mission_id, submitted_at desc);
create index if not exists submissions_status_submitted_idx
  on public.submissions (status, submitted_at desc);

-- Inserted only by the trusted server after checking the quiz answer and approved missions.
create table if not exists public.stage_completions (
  participant_id uuid not null references public.participants(id) on delete cascade,
  stage_id smallint not null references public.stages(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (participant_id, stage_id)
);

-- RLS is enabled on every public table.
alter table public.event_settings enable row level security;
alter table public.stages enable row level security;
alter table public.missions enable row level security;
alter table public.stage_quiz_keys enable row level security;
alter table public.participants enable row level security;
alter table public.submissions enable row level security;
alter table public.stage_completions enable row level security;

-- Anyone can read non-sensitive event configuration and mission instructions.
drop policy if exists "Public can read event settings" on public.event_settings;
create policy "Public can read event settings"
  on public.event_settings for select to anon, authenticated using (true);

drop policy if exists "Public can read stages" on public.stages;
create policy "Public can read stages"
  on public.stages for select to anon, authenticated using (true);

drop policy if exists "Public can read active missions" on public.missions;
create policy "Public can read active missions"
  on public.missions for select to anon, authenticated using (is_active = true);

-- Deliberately no policy on stage_quiz_keys: quiz answers must not be downloadable by participants.

-- Participants can only see/create/update their own nickname profile.
drop policy if exists "Participants can read own profile" on public.participants;
create policy "Participants can read own profile"
  on public.participants for select to authenticated
  using (auth_user_id = (select auth.uid()));

drop policy if exists "Anonymous users can create own profile" on public.participants;
create policy "Anonymous users can create own profile"
  on public.participants for insert to authenticated
  with check (
    auth_user_id = (select auth.uid())
    and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true'
  );

drop policy if exists "Participants can update own profile" on public.participants;
create policy "Participants can update own profile"
  on public.participants for update to authenticated
  using (auth_user_id = (select auth.uid()))
  with check (auth_user_id = (select auth.uid()));

-- Participants can see their own submission history and submit new pending attempts.
drop policy if exists "Participants can read own submissions" on public.submissions;
create policy "Participants can read own submissions"
  on public.submissions for select to authenticated
  using (
    exists (
      select 1 from public.participants p
      where p.id = submissions.participant_id
        and p.auth_user_id = (select auth.uid())
    )
  );

drop policy if exists "Participants can submit own evidence" on public.submissions;
create policy "Participants can submit own evidence"
  on public.submissions for insert to authenticated
  with check (
    status = 'pending'
    and reviewed_at is null
    and review_note is null
    and exists (
      select 1 from public.participants p
      where p.id = submissions.participant_id
        and p.auth_user_id = (select auth.uid())
    )
  );

-- Completion records are readable by their owner, but not writable from the public client.
drop policy if exists "Participants can read own stage completions" on public.stage_completions;
create policy "Participants can read own stage completions"
  on public.stage_completions for select to authenticated
  using (
    exists (
      select 1 from public.participants p
      where p.id = stage_completions.participant_id
        and p.auth_user_id = (select auth.uid())
    )
  );

-- 4) Private evidence bucket. Paths must start with the Supabase Auth user UUID.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'mission-evidence',
  'mission-evidence',
  false,
  8388608,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Participants upload evidence to own folder" on storage.objects;
create policy "Participants upload evidence to own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'mission-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Participants read evidence in own folder" on storage.objects;
create policy "Participants read evidence in own folder"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'mission-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 5) Seed editable demo content from the current front-end prototype.
insert into public.event_settings (id)
values (1)
on conflict (id) do nothing;

insert into public.stages (id, title, description, quiz_prompt, sort_order) values
  (1, '첫 만남', '4×4 패널에 배치된 여섯 개의 미션 칸을 하나씩 눌러 도전해 보세요.', '이 패턴이 등장하는 대표곡은 무엇일까요?', 1),
  (2, '리듬에 익숙해지기', '패널의 다른 위치에 놓인 미션 칸을 따라 새로운 동시치기 패턴에 도전해요.', '이 패턴으로 유명한 대표곡은 무엇일까요?', 2),
  (3, '패턴 정복하기', '조금 더 복잡한 배치의 미션을 차례대로 클리어해 봅시다.', '이 패턴이 나오는 대표곡을 입력해 주세요.', 3),
  (4, 'U''nit 마스터', '마지막 스테이지의 패턴 미션을 모두 완료하고 입문 퀘스트를 마무리해요!', '최종 패턴의 대표곡은 무엇일까요?', 4)
on conflict (id) do nothing;

-- Initial mission positions match the existing 4x4 demo board. Replace the example copy in Admin later.
insert into public.missions (stage_id, title, description, verification_type, panel_position, sort_order) values
  (1, '상단 오른쪽 동시치기 · 예시', '이 칸에 해당하는 패턴을 실제 플레이에서 수행하고 인증 사진을 제출해 주세요. 현재는 화면 확인용 예시 미션입니다.', 'photo', 2, 1),
  (1, '오른쪽 중앙 동시치기 · 예시', '마커 모양과 실제 도전 조건을 운영진이 확정한 내용으로 교체해 주세요.', 'photo', 7, 2),
  (1, '오른쪽 아래 동시치기 · 예시', '지정된 패턴을 플레이한 뒤 플레이 화면을 촬영해 제출해 주세요.', 'photo', 11, 3),
  (1, '왼쪽 아래 동시치기 · 예시', '이 칸은 4×4 패널에서 왼쪽 아래 위치의 미션입니다. 실제 과제로 수정해 주세요.', 'photo', 8, 4),
  (1, '아래쪽 가운데 동시치기 · 예시', '마커에 해당하는 동시치기 패턴을 확인할 수 있도록 인증해 주세요.', 'photo', 13, 5),
  (1, '아래쪽 오른쪽 동시치기 · 예시', '여섯 번째 예시 미션입니다. 실제 곡과 조건은 운영진 페이지에서 입력할 수 있습니다.', 'photo', 14, 6),
  (2, '좌측 상단 패턴 · 예시', '실제 이벤트 패턴과 도전 조건으로 교체해 주세요.', 'photo', 0, 1),
  (2, '상단 두 번째 패턴 · 예시', '패턴이 보이도록 플레이 화면을 촬영해 주세요.', 'photo', 1, 2),
  (2, '왼쪽 중앙 패턴 · 예시', '운영진이 지정한 동시치기 패턴을 수행해 주세요.', 'photo', 4, 3),
  (2, '오른쪽 중앙 패턴 · 예시', '지정된 패턴을 수행하고 인증 사진을 제출해 주세요.', 'photo', 7, 4),
  (2, '오른쪽 아래 패턴 · 예시', '실제 이벤트의 미션명과 설명으로 수정해 주세요.', 'photo', 11, 5),
  (2, '아래 중앙 패턴 · 예시', '패널 위치를 확인하고 해당 패턴에 도전해 주세요.', 'photo', 13, 6),
  (3, '상단 두 번째 패턴 · 예시', '실제 도전 과제에 맞춰 미션명과 설명을 바꿔 주세요.', 'photo', 1, 1),
  (3, '상단 세 번째 패턴 · 예시', '지정된 마커의 패턴을 플레이하고 인증해 주세요.', 'photo', 2, 2),
  (3, '왼쪽 두 번째 줄 패턴 · 예시', '운영진이 정한 플레이 조건을 충족한 사진을 제출해 주세요.', 'photo', 5, 3),
  (3, '오른쪽 위 교차 패턴 · 예시', '패턴을 확인할 수 있도록 화면 전체가 나오게 촬영해 주세요.', 'photo', 7, 4),
  (3, '왼쪽 아래 패턴 · 예시', '실제 이벤트의 미션 정보로 교체해 주세요.', 'photo', 8, 5),
  (3, '아래 오른쪽 패턴 · 예시', '여섯 번째 예시 미션입니다.', 'photo', 14, 6),
  (4, '왼쪽 위 패턴 · 예시', '최종 단계의 첫 번째 예시 미션입니다. 실제 과제로 바꿔 주세요.', 'photo', 0, 1),
  (4, '오른쪽 위 패턴 · 예시', '해당 마커의 동시치기를 수행하고 인증해 주세요.', 'photo', 3, 2),
  (4, '왼쪽 두 번째 줄 패턴 · 예시', '패턴이 확인되는 플레이 사진을 제출해 주세요.', 'photo', 4, 3),
  (4, '오른쪽 두 번째 줄 패턴 · 예시', '실제 이벤트 조건에 맞게 수정할 수 있습니다.', 'photo', 7, 4),
  (4, '왼쪽 아래 패턴 · 예시', '지정된 패턴을 플레이하고 인증해 주세요.', 'photo', 8, 5),
  (4, '오른쪽 아래 패턴 · 예시', '마지막 예시 미션입니다. 실제 채보 패턴으로 교체해 주세요.', 'photo', 15, 6)
on conflict (stage_id, panel_position) do nothing;

insert into public.stage_quiz_keys (stage_id, accepted_answers)
values (1, '{}'), (2, '{}'), (3, '{}'), (4, '{}')
on conflict (stage_id) do nothing;
