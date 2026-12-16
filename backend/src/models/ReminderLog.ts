import { Schema, model } from "mongoose";

/**
 * One row per reminder sent (batch + class start + kind), so a reminder is never sent twice,
 * even after a restart or with several server instances. Rows expire after 8 days.
 */
const reminderLogSchema = new Schema({
  batch: { type: Schema.Types.ObjectId, ref: "Batch", required: true },
  classAt: { type: Date, required: true },
  kind: { type: String, enum: ["day", "soon"], required: true },
  sentAt: { type: Date, default: Date.now, expires: 8 * 24 * 60 * 60 },
});

reminderLogSchema.index({ batch: 1, classAt: 1, kind: 1 }, { unique: true });

export const ReminderLog = model("ReminderLog", reminderLogSchema);
