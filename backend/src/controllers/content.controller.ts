import type { Request, Response } from "express";
import { Announcement } from "../models/Announcement.js";
import { Resource } from "../models/Resource.js";
import { Batch } from "../models/Batch.js";
import { User } from "../models/User.js";
import { currentUserId } from "../middleware/auth.js";
import { activeSubscriptions } from "../services/subscription.service.js";

/** Announcements for everyone + those targeted at the student's instruments. */
export async function listAnnouncements(req: Request, res: Response) {
  const user = await User.findById(currentUserId(req)).select("instruments role").lean();
  const subs = await activeSubscriptions(currentUserId(req));
  const instruments = [...new Set([...(user?.instruments ?? []), ...subs.map((s) => s.instrument)])];

  const filter = user?.role === "admin"
    ? {}
    : { $or: [{ instruments: { $size: 0 } }, { instruments: { $in: instruments } }] };

  const announcements = await Announcement.find(filter)
    .sort({ isPinned: -1, createdAt: -1 })
    .limit(50)
    .lean();
  res.json({ success: true, announcements });
}

/** Practice material — subscribers only, for the instruments they're subscribed to. */
export async function listResources(req: Request, res: Response) {
  const subs = await activeSubscriptions(currentUserId(req));
  if (subs.length === 0) {
    res.json({ success: true, resources: [], message: "Subscribe to access practice material" });
    return;
  }
  // Batch-only items (class recordings) go to students of that batch. A student without a
  // pinned batch attends every batch of their instrument + plan, so they get all of those.
  const filters = await Promise.all(
    subs.map(async (s) => {
      const batchIds = s.batch
        ? [s.batch]
        : (await Batch.find({ instrument: s.instrument, classesPerWeek: s.classesPerWeek }).select("_id").lean()).map(
            (b) => b._id,
          );
      // `batch: null` also matches items with no batch field (shared with the whole instrument).
      return { instrument: s.instrument, $or: [{ batch: null }, { batch: { $in: batchIds } }] };
    }),
  );
  const resources = await Resource.find({ $or: filters })
    .sort({ createdAt: -1 })
    .lean();
  res.json({ success: true, resources });
}
