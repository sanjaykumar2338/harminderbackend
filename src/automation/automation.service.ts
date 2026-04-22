import type {
  AutomationSessionRecord,
  AutomationSessionStatus,
  AutomationTriggerSource,
  QueueItem
} from '../types/domain';
import type { AutomationSessionRepository, QueueRepository } from '../lib/repositories';
import { HttpError } from '../lib/errors';
import { createId } from '../lib/ids';
import { nowIso } from '../lib/time';
import type { SettingsService } from '../settings/settings.service';
import type { QueueService } from '../queue/queue.service';
import { sortQueueItems } from '../queue/queue.service';

interface StartAutomationSessionInput {
  triggerSource?: AutomationTriggerSource;
  maxApplications?: number | null;
  resume?: boolean;
}

interface UpdateAutomationHeartbeatInput {
  currentQueueItemId?: string | null;
  lastMessage?: string | null;
}

interface AutomationReportInput {
  limit?: number;
}

interface FinalizeSessionOptions {
  stopReason?: string | null;
  lastError?: string | null;
}

const LINKEDIN_JOB_URL_RE = /^https:\/\/www\.linkedin\.com\/jobs\//i;
const ACTIVE_AUTOMATION_STATUSES = new Set<AutomationSessionStatus>([
  'running',
  'pause_requested',
  'stop_requested',
  'paused'
]);
const FINAL_AUTOMATION_STATUSES = new Set<AutomationSessionStatus>(['completed', 'stopped', 'error']);
const ENDED_AUTOMATION_STATUSES = new Set<AutomationSessionStatus>(['paused', 'completed', 'stopped', 'error']);
const REPORT_REASON_LIMIT = 6;

const isTodayIso = (value: string | null | undefined) => {
  if (!value) return false;
  return value.slice(0, 10) === nowIso().slice(0, 10);
};

const isEligibleAutomationQueueItem = (item: QueueItem) => {
  const url = (item.url || '').toString();
  return (
    (item.status === 'queued' || item.status === 'new') &&
    item.easyApply === true &&
    !!url &&
    LINKEDIN_JOB_URL_RE.test(url)
  );
};

const buildStartedMessage = (queueItem: QueueItem) => `Automation session started ${queueItem.title}.`;

const buildResultMessage = (queueItem: QueueItem, requestedStatus: string) => {
  if (queueItem.status === 'applied') return `Applied to ${queueItem.title}.`;
  if (queueItem.status === 'failed') return `Failed ${queueItem.title}.`;
  if (queueItem.status === 'skipped') return `Skipped ${queueItem.title}.`;
  if (queueItem.status === 'interview') return `Marked ${queueItem.title} as interview.`;
  if (queueItem.status === 'queued' && requestedStatus === 'failed') {
    return `${queueItem.title} was re-queued for a retry.`;
  }
  if (queueItem.status === 'pending') return buildStartedMessage(queueItem);
  return `Updated ${queueItem.title}.`;
};

const clampReportLimit = (value: unknown, fallback = 10) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return fallback;
  return Math.min(50, Math.max(1, Math.floor(numeric)));
};

const resolveSessionEndedAt = (session: AutomationSessionRecord) =>
  session.endedAt || session.completedAt || session.stoppedAt || session.pausedAt || null;

const inferSessionStopReason = (session: AutomationSessionRecord) => {
  if (session.stopReason) return session.stopReason;
  if (session.status === 'paused') return 'user_paused';
  if (session.status === 'stopped') return 'user_stopped';
  if (session.status === 'error') return 'error';
  if (session.status === 'completed') {
    if (session.maxApplications !== null && session.appliedCount >= session.maxApplications) {
      return 'limit_reached';
    }
    return 'queue_empty';
  }
  return null;
};

const normalizeReasonToken = (value: string | null | undefined, fallback: string) => {
  const raw = (value || '').toString().trim();
  if (!raw) return fallback;
  if (raw.startsWith('duplicate_of:')) return 'duplicate_of_existing_queue_item';
  const normalized = raw
    .replace(/^retry_\d+_of_\d+:/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return normalized || fallback;
};

const buildReasonBuckets = (items: QueueItem[], status: 'failed' | 'skipped', fallback: string) => {
  const counts = new Map<string, number>();
  items.forEach((item) => {
    if (item.status !== status) return;
    const rawReason = status === 'failed' ? item.lastError || item.notes : item.notes || item.lastError;
    const reason = normalizeReasonToken(rawReason, fallback);
    counts.set(reason, (counts.get(reason) || 0) + 1);
  });
  return [...counts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((left, right) => {
      if (right.count !== left.count) return right.count - left.count;
      return left.reason.localeCompare(right.reason);
    })
    .slice(0, REPORT_REASON_LIMIT);
};

export class AutomationService {
  constructor(
    private readonly sessions: AutomationSessionRepository,
    private readonly queueRepository: QueueRepository,
    private readonly settingsService: SettingsService,
    private readonly queueService: QueueService
  ) {}

  private createSessionSnapshot(
    userId: string,
    triggerSource: AutomationTriggerSource,
    maxApplications: number | null,
    status: AutomationSessionStatus,
    lastMessage: string | null,
    stopReason: string | null = null
  ): AutomationSessionRecord {
    const stamp = nowIso();
    return {
      id: createId('automation'),
      userId,
      status,
      triggerSource,
      currentQueueItemId: null,
      lastQueueItemId: null,
      lastProcessedQueueItemId: null,
      maxApplications,
      processedCount: 0,
      appliedCount: 0,
      failedCount: 0,
      skippedCount: 0,
      interviewCount: 0,
      lastResultStatus: null,
      lastMessage,
      lastError: null,
      startedAt: stamp,
      endedAt: ENDED_AUTOMATION_STATUSES.has(status) ? stamp : null,
      pausedAt: status === 'paused' ? stamp : null,
      stoppedAt: status === 'stopped' ? stamp : null,
      completedAt: status === 'completed' ? stamp : null,
      stopReason,
      lastHeartbeatAt: null,
      updatedAt: stamp
    };
  }

  private async getAppliedTodayCount(userId: string) {
    const queueItems = await this.queueRepository.listByUserId(userId);
    return queueItems.filter(
      (item) => item.status === 'applied' && isTodayIso(item.lastAttemptAt || item.updatedAt)
    ).length;
  }

  private async resolveSessionMaxApplications(
    userId: string,
    requestedMaxApplications: number | null | undefined
  ) {
    const resolvedLimit = await this.settingsService.resolveDailyApplicationLimit(
      userId,
      requestedMaxApplications
    );
    if (!resolvedLimit.target) return null;
    const appliedTodayCount = await this.getAppliedTodayCount(userId);
    return Math.max(resolvedLimit.target - appliedTodayCount, 0);
  }

  private async finalizeSession(
    session: AutomationSessionRecord,
    status: Extract<AutomationSessionStatus, 'paused' | 'completed' | 'stopped' | 'error'>,
    lastMessage: string,
    options: FinalizeSessionOptions = {}
  ) {
    const stamp = nowIso();
    return this.sessions.update({
      ...session,
      status,
      currentQueueItemId: null,
      lastMessage,
      lastError: options.lastError ?? null,
      endedAt: ENDED_AUTOMATION_STATUSES.has(status) ? stamp : session.endedAt,
      pausedAt: status === 'paused' ? stamp : session.pausedAt,
      stoppedAt: status === 'stopped' ? stamp : session.stoppedAt,
      completedAt: status === 'completed' ? stamp : session.completedAt,
      stopReason: options.stopReason ?? inferSessionStopReason({ ...session, status }),
      updatedAt: stamp
    });
  }

  async getActiveSession(userId: string) {
    return this.sessions.getActiveByUserId(userId);
  }

  async startSession(userId: string, input: StartAutomationSessionInput = {}) {
    const existing = await this.sessions.getActiveByUserId(userId);
    const summary = await this.queueService.getSummary(userId);
    const triggerSource = input.triggerSource || 'extension';
    const maxApplications = await this.resolveSessionMaxApplications(userId, input.maxApplications);
    const limitReached = maxApplications !== null && maxApplications <= 0;

    if (existing && !FINAL_AUTOMATION_STATUSES.has(existing.status)) {
      if (existing.status === 'paused' && input.resume !== false) {
        const resumed = await this.sessions.update({
          ...existing,
          status: limitReached ? 'completed' : 'running',
          triggerSource,
          maxApplications,
          endedAt: limitReached ? nowIso() : null,
          pausedAt: limitReached ? existing.pausedAt : null,
          stoppedAt: limitReached ? existing.stoppedAt : null,
          completedAt: limitReached ? nowIso() : existing.completedAt,
          stopReason: limitReached ? 'limit_reached' : null,
          lastMessage: limitReached
            ? 'Automation session has already reached today\'s application limit.'
            : 'Automation session resumed.',
          updatedAt: nowIso()
        });
        return { session: resumed, summary };
      }
      return { session: existing, summary };
    }

    const created = await this.sessions.create(
      this.createSessionSnapshot(
        userId,
        triggerSource,
        maxApplications,
        limitReached ? 'completed' : 'running',
        limitReached
          ? 'Automation session has already reached today\'s application limit.'
          : 'Automation session started.',
        limitReached ? 'limit_reached' : null
      )
    );

    return { session: created, summary };
  }

  async pauseSession(userId: string, sessionId?: string) {
    const session = sessionId
      ? await this.sessions.getById(userId, sessionId)
      : await this.sessions.getActiveByUserId(userId);
    if (!session) throw new HttpError(404, 'Automation session not found');
    if (FINAL_AUTOMATION_STATUSES.has(session.status)) return session;

    if (session.currentQueueItemId) {
      return this.sessions.update({
        ...session,
        status: 'pause_requested',
        lastMessage: 'Pause requested. The current job will finish before the session pauses.',
        updatedAt: nowIso()
      });
    }

    return this.finalizeSession(session, 'paused', 'Automation session paused.', {
      stopReason: 'user_paused'
    });
  }

  async resumeSession(userId: string, input: StartAutomationSessionInput = {}) {
    return this.startSession(userId, { ...input, resume: true });
  }

  async stopSession(userId: string, sessionId?: string) {
    const session = sessionId
      ? await this.sessions.getById(userId, sessionId)
      : await this.sessions.getActiveByUserId(userId);
    if (!session) throw new HttpError(404, 'Automation session not found');
    if (FINAL_AUTOMATION_STATUSES.has(session.status)) return session;

    if (session.currentQueueItemId) {
      return this.sessions.update({
        ...session,
        status: 'stop_requested',
        lastMessage: 'Stop requested. The executor should stop safely.',
        updatedAt: nowIso()
      });
    }

    return this.finalizeSession(session, 'stopped', 'Automation session stopped.', {
      stopReason: 'user_stopped'
    });
  }

  async updateHeartbeat(userId: string, sessionId: string, input: UpdateAutomationHeartbeatInput = {}) {
    const session = await this.sessions.getById(userId, sessionId);
    if (!session) throw new HttpError(404, 'Automation session not found');

    return this.sessions.update({
      ...session,
      currentQueueItemId:
        input.currentQueueItemId !== undefined ? input.currentQueueItemId : session.currentQueueItemId,
      lastMessage: input.lastMessage !== undefined ? input.lastMessage : session.lastMessage,
      lastHeartbeatAt: nowIso(),
      updatedAt: nowIso()
    });
  }

  async claimNextQueueItem(userId: string, sessionId: string) {
    let session = await this.sessions.getById(userId, sessionId);
    if (!session) throw new HttpError(404, 'Automation session not found');

    if (session.currentQueueItemId) {
      const currentQueueItem = await this.queueRepository.getById(userId, session.currentQueueItemId);
      if (!currentQueueItem || currentQueueItem.status !== 'pending') {
        session = await this.sessions.update({
          ...session,
          currentQueueItemId: null,
          updatedAt: nowIso()
        });
      } else {
        return {
          session,
          queueItem: currentQueueItem,
          summary: await this.queueService.getSummary(userId),
          reason: 'current_item_in_progress'
        };
      }
    }

    if (session.status === 'pause_requested') {
      const paused = await this.finalizeSession(
        session,
        'paused',
        session.lastMessage || 'Automation session paused.',
        { stopReason: 'user_paused' }
      );
      return { session: paused, queueItem: null, summary: await this.queueService.getSummary(userId), reason: 'paused' };
    }

    if (session.status === 'stop_requested') {
      const stopped = await this.finalizeSession(
        session,
        'stopped',
        session.lastMessage || 'Automation session stopped.',
        { stopReason: 'user_stopped' }
      );
      return { session: stopped, queueItem: null, summary: await this.queueService.getSummary(userId), reason: 'stopped' };
    }

    if (session.status !== 'running') {
      return {
        session,
        queueItem: null,
        summary: await this.queueService.getSummary(userId),
        reason: session.status
      };
    }

    if (session.maxApplications !== null && session.appliedCount >= session.maxApplications) {
      const completed = await this.finalizeSession(
        session,
        'completed',
        'Automation session reached today\'s application limit.',
        { stopReason: 'limit_reached' }
      );
      return {
        session: completed,
        queueItem: null,
        summary: await this.queueService.getSummary(userId),
        reason: 'limit_reached'
      };
    }

    const queueItems = sortQueueItems(await this.queueRepository.listByUserId(userId));
    const nextQueueItem = queueItems.find((item) => isEligibleAutomationQueueItem(item)) || null;

    if (!nextQueueItem) {
      const completed = await this.finalizeSession(
        session,
        'completed',
        'No eligible queued Easy Apply jobs remain.',
        { stopReason: 'queue_empty' }
      );
      return {
        session: completed,
        queueItem: null,
        summary: await this.queueService.getSummary(userId),
        reason: 'queue_empty'
      };
    }

    const stamp = nowIso();
    const claimedQueueItem = await this.queueRepository.update({
      ...nextQueueItem,
      status: 'pending',
      attemptCount: (nextQueueItem.attemptCount || 0) + 1,
      lastAttemptAt: stamp,
      lastError: null,
      updatedAt: stamp
    });
    const claimedSession = await this.sessions.update({
      ...session,
      currentQueueItemId: claimedQueueItem.id,
      lastQueueItemId: claimedQueueItem.id,
      lastMessage: buildStartedMessage(claimedQueueItem),
      lastHeartbeatAt: stamp,
      updatedAt: stamp
    });

    return {
      session: claimedSession,
      queueItem: claimedQueueItem,
      summary: await this.queueService.getSummary(userId),
      reason: 'claimed'
    };
  }

  async recordQueueSync(
    userId: string,
    sessionId: string,
    queueItem: QueueItem,
    requestedStatus: string
  ) {
    const session = await this.sessions.getById(userId, sessionId);
    if (!session || !ACTIVE_AUTOMATION_STATUSES.has(session.status)) return null;

    const stamp = nowIso();
    const isPending = requestedStatus === 'pending';
    const isCurrentQueueItem = session.currentQueueItemId === queueItem.id;
    const alreadyProcessed = session.lastProcessedQueueItemId === queueItem.id;
    const shouldCountResult = !isPending && isCurrentQueueItem && !alreadyProcessed;

    let nextStatus = session.status;
    let appliedCount = session.appliedCount;
    let failedCount = session.failedCount;
    let skippedCount = session.skippedCount;
    let interviewCount = session.interviewCount;
    let processedCount = session.processedCount;
    let stopReason = session.stopReason;

    if (shouldCountResult) {
      processedCount += 1;
      if (queueItem.status === 'applied') appliedCount += 1;
      if (queueItem.status === 'failed') failedCount += 1;
      if (queueItem.status === 'skipped') skippedCount += 1;
      if (queueItem.status === 'interview') interviewCount += 1;
    }

    if (!isPending) {
      if (session.status === 'pause_requested') {
        nextStatus = 'paused';
        stopReason = 'user_paused';
      } else if (session.status === 'stop_requested') {
        nextStatus = 'stopped';
        stopReason = 'user_stopped';
      } else if (session.maxApplications !== null && appliedCount >= session.maxApplications) {
        nextStatus = 'completed';
        stopReason = 'limit_reached';
      } else {
        nextStatus = 'running';
        stopReason = null;
      }
    }

    return this.sessions.update({
      ...session,
      status: nextStatus,
      currentQueueItemId: isPending ? queueItem.id : null,
      lastQueueItemId: queueItem.id,
      lastProcessedQueueItemId: shouldCountResult ? queueItem.id : session.lastProcessedQueueItemId,
      processedCount,
      appliedCount,
      failedCount,
      skippedCount,
      interviewCount,
      lastResultStatus: queueItem.status,
      lastMessage: buildResultMessage(queueItem, requestedStatus),
      lastError: queueItem.status === 'failed' ? queueItem.lastError || queueItem.notes || session.lastError : null,
      endedAt: ENDED_AUTOMATION_STATUSES.has(nextStatus) ? stamp : null,
      pausedAt: nextStatus === 'paused' ? stamp : session.pausedAt,
      stoppedAt: nextStatus === 'stopped' ? stamp : session.stoppedAt,
      completedAt: nextStatus === 'completed' ? stamp : session.completedAt,
      stopReason,
      lastHeartbeatAt: stamp,
      updatedAt: stamp
    });
  }

  async getSessionReport(userId: string, input: AutomationReportInput = {}) {
    const limit = clampReportLimit(input.limit, 10);
    const [sessions, currentSession, queueSummary, queueItems, resolvedLimit] = await Promise.all([
      this.sessions.listByUserId(userId, limit),
      this.sessions.getActiveByUserId(userId),
      this.queueService.getSummary(userId),
      this.queueRepository.listByUserId(userId),
      this.settingsService.resolveDailyApplicationLimit(userId)
    ]);
    const currentQueueItem =
      currentSession?.currentQueueItemId
        ? await this.queueRepository.getById(userId, currentSession.currentQueueItemId)
        : null;
    const appliedToday = await this.getAppliedTodayCount(userId);

    const normalizeSession = (session: AutomationSessionRecord) => ({
      ...session,
      endedAt: resolveSessionEndedAt(session),
      stopReason: inferSessionStopReason(session),
      successCount: session.appliedCount,
      failCount: session.failedCount,
      skippedCount: session.skippedCount,
      isActive: ACTIVE_AUTOMATION_STATUSES.has(session.status)
    });

    const normalizedSessions = sessions.map((session) => normalizeSession(session));

    return {
      currentSession: currentSession
        ? {
            ...normalizeSession(currentSession),
            currentQueueItem: currentQueueItem
              ? {
                  id: currentQueueItem.id,
                  title: currentQueueItem.title,
                  company: currentQueueItem.company,
                  status: currentQueueItem.status,
                  url: currentQueueItem.url
                }
              : null
          }
        : null,
      sessions: normalizedSessions,
      queueSummary,
      dailyLimit: {
        date: nowIso().slice(0, 10),
        source: resolvedLimit.source,
        target: resolvedLimit.target,
        rangeMin: resolvedLimit.rangeMin,
        rangeMax: resolvedLimit.rangeMax,
        applied: appliedToday,
        remaining:
          resolvedLimit.target !== null ? Math.max(resolvedLimit.target - appliedToday, 0) : null,
        progressPct:
          resolvedLimit.target && resolvedLimit.target > 0
            ? Math.min(100, (appliedToday / resolvedLimit.target) * 100)
            : null
      },
      totals: normalizedSessions.reduce(
        (acc, session) => {
          acc.sessions += 1;
          acc.processed += session.processedCount || 0;
          acc.success += session.appliedCount || 0;
          acc.failed += session.failedCount || 0;
          acc.skipped += session.skippedCount || 0;
          return acc;
        },
        {
          sessions: 0,
          processed: 0,
          success: 0,
          failed: 0,
          skipped: 0
        }
      ),
      reasons: {
        failed: buildReasonBuckets(queueItems, 'failed', 'apply_failed'),
        skipped: buildReasonBuckets(queueItems, 'skipped', 'automation_safe_skip')
      }
    };
  }
}
