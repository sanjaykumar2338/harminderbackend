import type { QueueService } from './queue.service';
import type { AutomationService } from '../automation/automation.service';
import { asyncHandler } from '../lib/http';
import { queuePrioritizeSchema, queueQuerySchema, queueStatusUpdateSchema, syncApplicationSchema } from './queue.schemas';

export const createQueueController = (queueService: QueueService, automationService: AutomationService) => ({
  listQueue: asyncHandler(async (req, res) => {
    const query = queueQuerySchema.parse(req.query);
    const items = await queueService.listQueue(req.auth!.sub, query);
    res.json({ items });
  }),

  getSummary: asyncHandler(async (req, res) => {
    const summary = await queueService.getSummary(req.auth!.sub);
    res.json(summary);
  }),

  refreshQueue: asyncHandler(async (req, res) => {
    const result = await queueService.refreshQueueForUser(req.auth!.sub);
    res.json(result);
  }),

  updateQueueItemStatus: asyncHandler(async (req, res) => {
    const payload = queueStatusUpdateSchema.parse(req.body);
    const result = await queueService.updateQueueItemStatus(
      req.auth!.sub,
      String(req.params.queueItemId || ''),
      payload.status,
      payload.notes
    );
    res.json(result);
  }),

  prioritizeQueue: asyncHandler(async (req, res) => {
    const payload = queuePrioritizeSchema.parse(req.body || {});
    const result = await queueService.reprioritizeForUser(req.auth!.sub, payload);
    res.json(result);
  }),

  syncApplication: asyncHandler(async (req, res) => {
    const payload = syncApplicationSchema.parse(req.body);
    const result = await queueService.syncApplication(req.auth!.sub, payload);
    const session =
      payload.sessionId && result?.queueItem
        ? await automationService.recordQueueSync(req.auth!.sub, payload.sessionId, result.queueItem, payload.status)
        : null;
    res.json({
      ...result,
      session
    });
  })
});
