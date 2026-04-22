import type { AutomationService } from './automation.service';
import { asyncHandler } from '../lib/http';
import {
  automationSessionClaimNextSchema,
  automationSessionCommandSchema,
  automationSessionHeartbeatSchema,
  automationSessionReportQuerySchema,
  automationSessionStartSchema
} from './automation.schemas';

export const createAutomationController = (automationService: AutomationService) => ({
  getActiveSession: asyncHandler(async (req, res) => {
    const session = await automationService.getActiveSession(req.auth!.sub);
    res.json({ session });
  }),

  getSessionReport: asyncHandler(async (req, res) => {
    const query = automationSessionReportQuerySchema.parse(req.query || {});
    const report = await automationService.getSessionReport(req.auth!.sub, query);
    res.json(report);
  }),

  startSession: asyncHandler(async (req, res) => {
    const payload = automationSessionStartSchema.parse(req.body || {});
    const result = await automationService.startSession(req.auth!.sub, payload);
    res.json(result);
  }),

  pauseSession: asyncHandler(async (req, res) => {
    const payload = automationSessionCommandSchema.parse(req.body || {});
    const session = await automationService.pauseSession(req.auth!.sub, payload.sessionId);
    res.json({ session });
  }),

  resumeSession: asyncHandler(async (req, res) => {
    const payload = automationSessionStartSchema.parse(req.body || {});
    const result = await automationService.resumeSession(req.auth!.sub, payload);
    res.json(result);
  }),

  stopSession: asyncHandler(async (req, res) => {
    const payload = automationSessionCommandSchema.parse(req.body || {});
    const session = await automationService.stopSession(req.auth!.sub, payload.sessionId);
    res.json({ session });
  }),

  heartbeatSession: asyncHandler(async (req, res) => {
    const payload = automationSessionHeartbeatSchema.extend({
      sessionId: automationSessionClaimNextSchema.shape.sessionId
    }).parse(req.body || {});
    const session = await automationService.updateHeartbeat(req.auth!.sub, payload.sessionId, payload);
    res.json({ session });
  }),

  claimNextSessionQueueItem: asyncHandler(async (req, res) => {
    const payload = automationSessionClaimNextSchema.parse(req.body || {});
    const result = await automationService.claimNextQueueItem(req.auth!.sub, payload.sessionId);
    res.json(result);
  })
});
