import { getMessaging } from "firebase-admin/messaging";
import type { Types } from "mongoose";
import type { Instrument } from "../config/constants.js";
import { env } from "../config/env.js";
import { Batch } from "../models/Batch.js";
import { ReminderLog } from "../models/ReminderLog.js";
import { Subscription } from "../models/Subscription.js";
import { User } from "../models/User.js";
import { nextOccurrence, type ScheduleSlot } from "../utils/schedule.js";
import { firebaseApp } from "./identity.service.js";

const MINUTE = 60 * 1000;
const TICK_MS = MINUTE;
/** If the server was down for a few minutes, still send reminders that fall in this window. */
const CATCH_UP_MS = 5 * MINUTE;

const REMINDERS = [
  { kind: "day", leadMs: 24 * 60 * MINUTE, title: "Class tomorrow" },
  { kind: "soon", leadMs: 15 * MINUTE, title: "Class in 15 minutes" },
] as const;

type Reminder = (typeof REMINDERS)[number];

/** "6:00 pm" in IST. */
function istTime(d: Date): string {
  return d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
}

/** Push tokens of students whose active subscription covers this batch at class time. */
async function recipientTokens(
  batch: { _id: Types.ObjectId; instrument: Instrument; classesPerWeek: number },
  classAt: Date,
): Promise<string[]> {
  const subs = await Subscription.find({
    status: "active",
    endDate: { $gt: classAt },
    $or: [
      { batch: batch._id },
      // `batch: null` also matches subscriptions with no batch field.
      { batch: null, instrument: batch.instrument, classesPerWeek: batch.classesPerWeek },
    ],
  })
    .select("user")
    .lean();
  if (subs.length === 0) return [];

  const users = await User.find({
    _id: { $in: subs.map((s) => s.user) },
    isActive: true,
    pushToken: { $exists: true, $ne: "" },
  })
    .select("pushToken")
    .lean();
  return [...new Set(users.map((u) => u.pushToken).filter((t): t is string => !!t))];
}

async function send(reminder: Reminder, batch: { _id: unknown; title: string }, classAt: Date, tokens: string[]) {
  const body =
    reminder.kind === "day"
      ? `${batch.title} at ${istTime(classAt)}`
      : `${batch.title} starts at ${istTime(classAt)}. Join from the app.`;

  const res = await getMessaging(firebaseApp).sendEachForMulticast({
    tokens,
    notification: { title: reminder.title, body },
    data: { type: "class_reminder", batchId: String(batch._id), classAt: classAt.toISOString() },
    android: { priority: "high" },
  });

  // Forget tokens of uninstalled apps so we stop sending to them.
  const dead = res.responses
    .map((r, i) => (r.error?.code === "messaging/registration-token-not-registered" ? tokens[i] : null))
    .filter((t): t is string => !!t);
  if (dead.length > 0) await User.updateMany({ pushToken: { $in: dead } }, { $unset: { pushToken: 1 } });
}

async function tick() {
  const now = Date.now();
  const batches = await Batch.find({ isActive: true }).lean();

  for (const batch of batches) {
    for (const reminder of REMINDERS) {
      // First class starting at or after (now + lead − catch-up).
      const from = new Date(now + reminder.leadMs - CATCH_UP_MS - 1);
      const classAt = nextOccurrence(batch.schedule as ScheduleSlot[], from);
      if (!classAt || classAt.getTime() >= now + reminder.leadMs + TICK_MS) continue;

      // Claim it first; a duplicate key means it was already sent.
      try {
        await ReminderLog.create({ batch: batch._id, classAt, kind: reminder.kind });
      } catch (e) {
        if ((e as { code?: number }).code === 11000) continue;
        throw e;
      }

      const tokens = await recipientTokens(batch, classAt);
      if (tokens.length > 0) await send(reminder, batch, classAt, tokens);
    }
  }
}

let timer: NodeJS.Timeout | null = null;

/** Starts the class reminder loop. Needs Firebase service-account credentials to send pushes. */
export function startReminders() {
  if (!env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) {
    console.warn("Class reminders off: set FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY to send push notifications.");
    return;
  }
  const run = () => tick().catch((err) => console.error("Reminder run failed:", err));
  run();
  timer = setInterval(run, TICK_MS);
}

export function stopReminders() {
  if (timer) clearInterval(timer);
  timer = null;
}
