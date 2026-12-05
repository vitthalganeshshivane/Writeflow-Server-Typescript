import mongoose, { Schema, Document } from "mongoose";

export interface IJournalVault extends Document {
  user: mongoose.Types.ObjectId;
  pinHash: string;
  failedAttempts: number;
  lockedUntil?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const journalVaultSchema = new Schema<IJournalVault>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "users",
      required: true,
      unique: true,
      index: true,
    },
    pinHash: {
      type: String,
      required: true,
    },
    failedAttempts: {
      type: Number,
      default: 0,
    },
    lockedUntil: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model<IJournalVault>("journal_vaults", journalVaultSchema);
