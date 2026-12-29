'use client';

import Script from 'next/script';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import {
  loadCurrentParticipant,
  saveParticipantNickname,
  setParticipantCredentials,
  signInParticipantByNickname,
} from '@/lib/supabase/participants';
import { getSupabaseErrorInfo, getParticipantErrorMessage } from '@/lib/supabase/errors';
import { loadPublicEventContent } from '@/lib/supabase/content';
import { loadParticipantSubmissions, uploadMissionEvidence } from '@/lib/supabase/submissions';

export function EventAppShell() {
  const pathname = usePathname() || '/';
  const router = useRouter();

  useEffect(() => {
    const dispatchParticipantEvent = (name: string, detail: unknown) => {
      window.dispatchEvent(new CustomEvent(name, { detail }));
    };

    const submissionsSyncInFlight = new Set<string>();
    const submissionsSyncQueued = new Set<string>();
    const syncParticipantSubmissions = async (participantId: string) => {
      if (submissionsSyncInFlight.has(participantId)) {
        submissionsSyncQueued.add(participantId);
        return;
      }
      submissionsSyncInFlight.add(participantId);
      try {
        const submissions = await loadParticipantSubmissions(participantId);
        dispatchParticipantEvent('jubeat:submissions-ready', { participantId, submissions });
      } catch (error) {
        const info = getSupabaseErrorInfo(error);
        console.error('참가자 제출 내역을 불러오지 못했습니다.', info);
        dispatchParticipantEvent('jubeat:submissions-error', {
          participantId,
          message: info.message,
          code: info.code,
          details: info.details,
          hint: info.hint,
        });
      } finally {
        submissionsSyncInFlight.delete(participantId);
        if (submissionsSyncQueued.delete(participantId)) {
          void syncParticipantSubmissions(participantId);
        }
      }
    };

    let realtimeClient: ReturnType<typeof createClient> | null = null;
    let participantRealtimeChannel: RealtimeChannel | null = null;
    let realtimeParticipantId: string | null = null;
    let participantSubmissionFallbackTimer: number | null = null;

    const stopParticipantSubmissionSync = () => {
      if (participantSubmissionFallbackTimer !== null) {
        window.clearInterval(participantSubmissionFallbackTimer);
        participantSubmissionFallbackTimer = null;
      }
      if (participantRealtimeChannel && realtimeClient) {
        void realtimeClient.removeChannel(participantRealtimeChannel);
      }
      participantRealtimeChannel = null;
      realtimeParticipantId = null;
    };

    const startParticipantSubmissionSync = (participantId: string) => {
      if (realtimeParticipantId === participantId && participantRealtimeChannel) return;
      stopParticipantSubmissionSync();
      realtimeParticipantId = participantId;

      try {
        realtimeClient ??= createClient();
        participantRealtimeChannel = realtimeClient
          .channel(`participant-submissions-${participantId}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'submissions',
              filter: `participant_id=eq.${participantId}`,
            },
            (payload: { eventType: string }) => {
              console.info(`[jubeat] 제출 상태 실시간 변경 감지: ${payload.eventType}`);
              void syncParticipantSubmissions(participantId);
            },
          )
          .subscribe((status: string, error?: unknown) => {
            if (status === 'SUBSCRIBED') {
              console.info('[jubeat] 참가자 제출 상태 실시간 구독 연결 완료');
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              console.warn('[jubeat] 실시간 구독 연결 실패. 자동 재조회로 상태를 보완합니다.', error);
            }
          });
      } catch (error) {
        console.warn('[jubeat] 실시간 구독을 시작하지 못했습니다. 자동 재조회로 상태를 보완합니다.', error);
      }

      // Realtime is the primary path. A low-frequency refresh is kept as a fallback
      // for offline tabs, transient socket failures, or a disabled publication.
      participantSubmissionFallbackTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          void syncParticipantSubmissions(participantId);
        }
      }, 30_000);
      void syncParticipantSubmissions(participantId);
    };

    const handleParticipantVisibility = () => {
      if (document.visibilityState === 'visible' && realtimeParticipantId) {
        void syncParticipantSubmissions(realtimeParticipantId);
      }
    };

    // Keep one progress request per participant in flight. The prototype can
    // request a sync while rendering the loading state, and notifyParticipantReady
    // also requests one after auth restoration; de-duplicate those triggers.
    const progressSyncInFlight = new Map<string, Promise<void>>();
    const syncParticipantProgress = (participantId: string): Promise<void> => {
      const existing = progressSyncInFlight.get(participantId);
      if (existing) return existing;

      const task = (async () => {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 15000);
        try {
          console.info('[jubeat] 진행 상황 동기화 요청 시작:', participantId);
          const response = await fetch('/api/participant/progress', {
            cache: 'no-store',
            signal: controller.signal,
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(data.message || `진행 상황을 불러오지 못했습니다. (HTTP ${response.status})`);
          }
          if (data.participantId !== participantId) {
            throw new Error('현재 참가자와 진행 기록의 소유자가 일치하지 않습니다. 다시 로그인해 주세요.');
          }
          dispatchParticipantEvent('jubeat:progress-ready', {
            participantId,
            completedStages: Array.isArray(data.completedStages) ? data.completedStages : [],
          });
          console.info('[jubeat] 진행 상황 동기화 완료:', participantId);
        } catch (error) {
          const message = error instanceof Error
            ? (error.name === 'AbortError' ? '진행 상황 조회가 15초 안에 완료되지 않았습니다. 다시 시도해 주세요.' : error.message)
            : '진행 상황을 불러오지 못했습니다.';
          console.error('참가자 진행 상황을 불러오지 못했습니다.', error);
          dispatchParticipantEvent('jubeat:progress-error', { participantId, message });
        } finally {
          window.clearTimeout(timeoutId);
        }
      })().finally(() => {
        progressSyncInFlight.delete(participantId);
      });

      progressSyncInFlight.set(participantId, task);
      return task;
    };

    const handleProgressSyncRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ participantId?: string }>).detail;
      if (detail?.participantId) void syncParticipantProgress(detail.participantId);
    };

    const notifyParticipantReady = (participant: { id: string }, source: 'restore' | 'save' | 'login') => {
      dispatchParticipantEvent('jubeat:participant-ready', { participant, source });
      startParticipantSubmissionSync(participant.id);
      void syncParticipantProgress(participant.id);
    };

    const handleNavigate = (event: Event) => {
      const target = (event as CustomEvent<string>).detail;
      if (typeof target === 'string' && target.startsWith('/') && target !== window.location.pathname) {
        router.push(target);
      }
    };

    const restoreParticipant = async () => {
      try {
        const participant = await loadCurrentParticipant();
        if (participant) {
          notifyParticipantReady(participant, 'restore');
        } else {
          dispatchParticipantEvent('jubeat:participant-missing', {});
        }
      } catch (error) {
        const errorInfo = getSupabaseErrorInfo(error);
        console.error('참가자 정보를 불러오지 못했습니다.', errorInfo);
        dispatchParticipantEvent('jubeat:participant-error', {
          message: getParticipantErrorMessage(error),
          code: errorInfo.code,
          status: errorInfo.status,
        });
      }
    };

    let restoreStarted = false;
    let contentLoadInFlight = false;

    const loadContent = async () => {
      if (contentLoadInFlight) return;
      contentLoadInFlight = true;
      dispatchParticipantEvent('jubeat:content-loading', {});
      try {
        const content = await loadPublicEventContent();
        dispatchParticipantEvent('jubeat:content-ready', content);
      } catch (error) {
        const info = getSupabaseErrorInfo(error);
        console.error('이벤트 콘텐츠를 불러오지 못했습니다.', info);
        const message = info.code === '42501'
          ? '이벤트 콘텐츠 조회 권한이 없습니다. 제공된 public-content-read-grants.sql을 SQL Editor에서 실행해 주세요.'
          : info.message;
        dispatchParticipantEvent('jubeat:content-error', {
          message,
          code: info.code,
          details: info.details,
          hint: info.hint,
        });
      } finally {
        contentLoadInFlight = false;
      }
    };

    const handleAppReady = () => {
      if (!restoreStarted) {
        restoreStarted = true;
        void restoreParticipant();
      }
      void loadContent();
    };

    const handleReloadContent = () => {
      void loadContent();
    };

    const handleParticipantRegister = (event: Event) => {
      const detail = (event as CustomEvent<{ nickname?: string; pin?: string }>).detail;
      const nickname = detail?.nickname ?? '';
      const pin = detail?.pin ?? '';
      void (async () => {
        let savedProfile: Awaited<ReturnType<typeof saveParticipantNickname>> | null = null;
        try {
          savedProfile = await saveParticipantNickname(nickname);
          const participant = await setParticipantCredentials(nickname, pin);
          notifyParticipantReady(participant, 'save');
        } catch (error) {
          // If profile creation succeeded but PIN linking failed, keep the
          // original browser session usable so the participant can retry in
          // Account Settings without losing the just-created profile.
          if (savedProfile) {
            const profileToKeep = savedProfile;
            const currentProfile = await loadCurrentParticipant().catch(() => profileToKeep);
            if (currentProfile) notifyParticipantReady(currentProfile, 'restore');
          }
          const errorInfo = getSupabaseErrorInfo(error);
          console.error('참가자 등록 또는 PIN 연결에 실패했습니다.', errorInfo);
          dispatchParticipantEvent('jubeat:participant-error', {
            message: error instanceof Error ? error.message : getParticipantErrorMessage(error),
            code: errorInfo.code,
            status: errorInfo.status,
            details: errorInfo.details,
            hint: errorInfo.hint,
          });
        }
      })();
    };

    const handleParticipantCredentials = (event: Event) => {
      const detail = (event as CustomEvent<{ nickname?: string; pin?: string }>).detail;
      void setParticipantCredentials(detail?.nickname ?? '', detail?.pin ?? '')
        .then((participant) => notifyParticipantReady(participant, 'save'))
        .catch((error: unknown) => {
          const errorInfo = getSupabaseErrorInfo(error);
          console.error('참가자 계정 정보 저장에 실패했습니다.', errorInfo);
          dispatchParticipantEvent('jubeat:participant-error', {
            message: error instanceof Error ? error.message : getParticipantErrorMessage(error),
            code: errorInfo.code,
            status: errorInfo.status,
            details: errorInfo.details,
            hint: errorInfo.hint,
          });
        });
    };

    const handleParticipantLogin = (event: Event) => {
      const detail = (event as CustomEvent<{ nickname?: string; pin?: string }>).detail;
      void signInParticipantByNickname(detail?.nickname ?? '', detail?.pin ?? '')
        .then((participant) => notifyParticipantReady(participant, 'login'))
        .catch((error: unknown) => {
          const errorInfo = getSupabaseErrorInfo(error);
          console.error('참가자 로그인에 실패했습니다.', errorInfo);
          dispatchParticipantEvent('jubeat:participant-error', {
            message: error instanceof Error ? error.message : getParticipantErrorMessage(error),
            code: errorInfo.code,
            status: errorInfo.status,
            details: errorInfo.details,
            hint: errorInfo.hint,
          });
        });
    };

    const handleSubmitEvidence = (event: Event) => {
      const detail = (event as CustomEvent<{
        participantId?: string;
        missionId?: string;
        stageId?: number;
        file?: Blob;
      }>).detail;

      void (async () => {
        try {
          if (!detail?.participantId || !detail.missionId || !(detail.file instanceof Blob)) {
            throw new Error('사진 제출 정보가 올바르지 않습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.');
          }

          const participant = await loadCurrentParticipant();
          if (!participant || participant.id !== detail.participantId) {
            throw new Error('참가자 세션을 확인할 수 없습니다. 닉네임을 다시 등록해 주세요.');
          }

          const submission = await uploadMissionEvidence({
            participant,
            missionId: detail.missionId,
            file: detail.file,
          });

          dispatchParticipantEvent('jubeat:submission-uploaded', {
            participantId: participant.id,
            stageId: detail.stageId,
            submission,
          });
          void syncParticipantSubmissions(participant.id);
        } catch (error) {
          const info = getSupabaseErrorInfo(error);
          console.error('미션 사진 제출에 실패했습니다.', info);
          dispatchParticipantEvent('jubeat:submission-error', {
            message: info.message,
            code: info.code,
            details: info.details,
            hint: info.hint,
          });
        }
      })();
    };

    window.addEventListener('jubeat:navigate', handleNavigate);
    window.addEventListener('jubeat:app-ready', handleAppReady);
    window.addEventListener('jubeat:sync-progress', handleProgressSyncRequest);
    window.addEventListener('jubeat:register-participant', handleParticipantRegister);
    window.addEventListener('jubeat:update-participant-credentials', handleParticipantCredentials);
    window.addEventListener('jubeat:login-participant', handleParticipantLogin);
    window.addEventListener('jubeat:submit-evidence', handleSubmitEvidence);
    window.addEventListener('jubeat:reload-content', handleReloadContent);
    document.addEventListener('visibilitychange', handleParticipantVisibility);
    if ((window as Window & { __jubeatAppReady?: boolean }).__jubeatAppReady) handleAppReady();
    return () => {
      window.removeEventListener('jubeat:navigate', handleNavigate);
      window.removeEventListener('jubeat:app-ready', handleAppReady);
      window.removeEventListener('jubeat:sync-progress', handleProgressSyncRequest);
      window.removeEventListener('jubeat:register-participant', handleParticipantRegister);
      window.removeEventListener('jubeat:update-participant-credentials', handleParticipantCredentials);
      window.removeEventListener('jubeat:login-participant', handleParticipantLogin);
      window.removeEventListener('jubeat:submit-evidence', handleSubmitEvidence);
      window.removeEventListener('jubeat:reload-content', handleReloadContent);
      document.removeEventListener('visibilitychange', handleParticipantVisibility);
      stopParticipantSubmissionSync();
    };
  }, [router]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('jubeat:route-change', { detail: pathname }));
  }, [pathname]);

  const handleScriptReady = () => {
    (window as Window & { __jubeatAppReady?: boolean }).__jubeatAppReady = true;
    window.dispatchEvent(new CustomEvent('jubeat:route-change', { detail: window.location.pathname }));
    window.dispatchEvent(new CustomEvent('jubeat:app-ready'));
  };

  return (
    <>
      <div className="app-shell" data-next-shell="true">
        <header className="topbar">
          <Link className="brand" href="/" aria-label="jubeat U'nit 이벤트 홈">
            <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="brand-word">jubeat <b>U&apos;nit</b></span>
          </Link>
          <nav className="main-nav" aria-label="주 메뉴">
            <button className="nav-link active" data-route="home" type="button">CHALLENGE</button>
            <button className="nav-link" data-route="guide" type="button">HOW TO PLAY</button>
          </nav>
          <div className="top-actions">
            <span className="event-chip"><span className="live-dot" /> BEGINNER EVENT</span>
            <button className="admin-entry" id="adminEntry" type="button"><span className="admin-icon">▦</span><span>운영진</span></button>
          </div>
        </header>

        <main id="app" className="main-content" aria-live="polite" />

        <footer className="footer">
          <div className="footer-brand"><span className="mini-mark">U</span> jubeat U&apos;nit Beginner Quest</div>
          <span>성균관대학교 리듬게임 커뮤니티 · 비공식 팬 이벤트</span>
        </footer>
      </div>

      <div className="toast-region" id="toastRegion" aria-live="polite" aria-atomic="true" />
      <div className="modal-backdrop" id="modalBackdrop" hidden>
        <section className="modal" id="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
          <button className="modal-close" id="modalClose" type="button" aria-label="닫기">×</button>
          <div id="modalContent" />
        </section>
      </div>
      <input type="file" id="globalFileInput" accept="image/jpeg,image/png,image/webp" hidden />

      <Script src="/prototype/app.js" strategy="afterInteractive" onReady={handleScriptReady} />
    </>
  );
}
