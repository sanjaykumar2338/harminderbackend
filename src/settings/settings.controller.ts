import type { SettingsService } from './settings.service';
import type { QueueService } from '../queue/queue.service';
import { asyncHandler } from '../lib/http';
import { settingsUpdateSchema } from './settings.schemas';

export const createSettingsController = (settingsService: SettingsService, queueService: QueueService) => ({
  getSettings: asyncHandler(async (req, res) => {
    const settings = await settingsService.getSettings(req.auth!.sub);
    res.json(settings);
  }),

  updateSettings: asyncHandler(async (req, res) => {
    const payload = settingsUpdateSchema.parse(req.body);
    const settings = await settingsService.updateSettings(req.auth!.sub, payload);
    await queueService.reprioritizeForUser(req.auth!.sub, {}, settings);
    res.json(settings);
  })
});
