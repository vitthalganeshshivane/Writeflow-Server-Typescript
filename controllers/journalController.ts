import { Request, Response } from "express";
import bcrypt from "bcrypt";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { nanoid } from "nanoid";
import { AuthRequest } from "../types/express";
import Journal from "../models/Journal";
import JournalEntry from "../models/JournalEntry";
import JournalVault from "../models/JournalVault";
import User from "../models/User";
import { logUserActivity } from "../utils/userActivityLogger";

const stripHtml = (str: string): string =>
  String(str || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();

const computeWordCount = (content: any[]): number => {
  if (!Array.isArray(content) || content.length === 0) return 0;
  const blocks = content[0]?.blocks || [];
  let words = 0;

  for (const block of blocks) {
    let text = "";
    if (block.type === "paragraph" || block.type === "header") {
      text = stripHtml(block.data?.text || "");
    } else if (block.type === "quote") {
      text = `${stripHtml(block.data?.text || "")} ${stripHtml(block.data?.caption || "")}`;
    } else if (block.type === "list") {
      const items = Array.isArray(block.data?.items) ? block.data.items : [];
      text = items.map((item: any) => stripHtml(typeof item === "string" ? item : item?.content || "")).join(" ");
    } else if (block.type === "code") {
      text = String(block.data?.code || "");
    } else if (block.type === "warning") {
      text = `${stripHtml(block.data?.title || "")} ${stripHtml(block.data?.message || "")}`;
    }

    const trimmed = text.trim();
    if (trimmed) {
      words += trimmed.split(/\s+/).length;
    }
  }
  return words;
};

const verifyVaultToken = (req: Request, userId: string): boolean => {
  try {
    const token = String(req.headers["x-vault-token"] || "").trim();
    if (!token) return false;
    const decoded = jwt.verify(token, process.env.JWT_SECRET as string) as any;
    return decoded?.id === userId && decoded?.scope === "journal_vault";
  } catch {
    return false;
  }
};

const recalculateJournalStats = async (journalId: any) => {
  const entries = await JournalEntry.find({ journal: journalId }).select("wordCount");
  const totalWords = entries.reduce((sum, e) => sum + (e.wordCount || 0), 0);
  const totalEntries = entries.length;
  await Journal.findByIdAndUpdate(journalId, { totalWords, totalEntries });
  return { totalWords, totalEntries };
};

// ==========================================
// 1. VAULT PIN SECURITY
// ==========================================

export const getVaultStatus = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const vault = await JournalVault.findOne({ user: userId });
    const now = new Date();
    const isLockedOut = Boolean(vault?.lockedUntil && vault.lockedUntil > now);

    return res.status(200).json({
      hasPin: Boolean(vault),
      isLockedOut,
      lockedUntil: isLockedOut ? vault?.lockedUntil : null,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const setVaultPin = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { currentPin, newPin } = req.body;
    if (!newPin || String(newPin).trim().length < 4 || String(newPin).trim().length > 16) {
      return res.status(400).json({ error: "Vault PIN/passcode must be 4 to 16 characters." });
    }

    const existing = await JournalVault.findOne({ user: userId });
    if (existing) {
      if (!currentPin) {
        return res.status(400).json({ error: "Current Vault PIN is required to change it." });
      }
      const match = await bcrypt.compare(String(currentPin), existing.pinHash);
      if (!match) {
        return res.status(403).json({ error: "Current Vault PIN is incorrect." });
      }
      existing.pinHash = await bcrypt.hash(String(newPin).trim(), 10);
      existing.failedAttempts = 0;
      existing.lockedUntil = undefined;
      await existing.save();
    } else {
      const pinHash = await bcrypt.hash(String(newPin).trim(), 10);
      await JournalVault.create({ user: userId, pinHash });
    }

    const vaultToken = jwt.sign(
      { id: userId, scope: "journal_vault" },
      process.env.JWT_SECRET as string,
      { expiresIn: "2h" }
    );

    logUserActivity({
      userId: String(userId),
      category: "journal",
      action: "VAULT_PIN_UPDATED",
      targetType: "journal_vault",
      summary: "Configured or updated Diary/Book Vault PIN",
      req,
    });

    return res.status(200).json({ message: "Vault PIN saved successfully.", vaultToken });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const verifyVaultPin = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { pin } = req.body;
    if (!pin) return res.status(400).json({ error: "PIN is required." });

    const vault = await JournalVault.findOne({ user: userId });
    if (!vault) {
      return res.status(404).json({ error: "Vault PIN is not configured yet." });
    }

    const now = new Date();
    if (vault.lockedUntil && vault.lockedUntil > now) {
      const minsLeft = Math.ceil((vault.lockedUntil.getTime() - now.getTime()) / 60000);
      return res.status(429).json({
        error: `Too many failed attempts. Try again in ${minsLeft} minute(s).`,
      });
    }

    const isMatch = await bcrypt.compare(String(pin).trim(), vault.pinHash);
    if (!isMatch) {
      vault.failedAttempts = (vault.failedAttempts || 0) + 1;
      if (vault.failedAttempts >= 5) {
        vault.lockedUntil = new Date(Date.now() + 5 * 60 * 1000);
        vault.failedAttempts = 0;
      }
      await vault.save();
      return res.status(403).json({ error: "Incorrect Vault PIN." });
    }

    vault.failedAttempts = 0;
    vault.lockedUntil = undefined;
    await vault.save();

    const vaultToken = jwt.sign(
      { id: userId, scope: "journal_vault" },
      process.env.JWT_SECRET as string,
      { expiresIn: "2h" }
    );

    return res.status(200).json({ vaultToken });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const resetVaultPinWithPassword = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { accountPassword, newPin } = req.body;
    if (!newPin || String(newPin).trim().length < 4 || String(newPin).trim().length > 16) {
      return res.status(400).json({ error: "New Vault PIN must be 4 to 16 characters." });
    }

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ error: "User not found." });

    if (!user.google_auth) {
      if (!accountPassword || !user.personal_info.password) {
        return res.status(400).json({ error: "Account password is required to reset Vault PIN." });
      }
      const match = await bcrypt.compare(accountPassword, user.personal_info.password);
      if (!match) {
        return res.status(403).json({ error: "Incorrect account password." });
      }
    }

    const pinHash = await bcrypt.hash(String(newPin).trim(), 10);
    await JournalVault.findOneAndUpdate(
      { user: userId },
      { pinHash, failedAttempts: 0, lockedUntil: undefined },
      { upsert: true, returnDocument: "after" }
    );

    const vaultToken = jwt.sign(
      { id: userId, scope: "journal_vault" },
      process.env.JWT_SECRET as string,
      { expiresIn: "2h" }
    );

    return res.status(200).json({ message: "Vault PIN reset successfully.", vaultToken });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

// ==========================================
// 2. JOURNAL (BOOK / DIARY) CRUD
// ==========================================

export const getMyJournals = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const type = req.query.type as string | undefined;
    const query: any = { author: userId };
    if (type === "diary" || type === "book") {
      query.type = type;
    }

    const journals = await Journal.find(query).sort({ updatedAt: -1 });
    return res.status(200).json({ journals });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const createJournal = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const {
      type = "book",
      title,
      subtitle = "",
      description = "",
      coverImage = "",
      genre = "",
      visibility = "private",
      targetWordCount = 0,
      isVaultProtected = false,
    } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: "Title is required." });
    }
    if (type !== "diary" && type !== "book") {
      return res.status(400).json({ error: "Type must be 'diary' or 'book'." });
    }

    if (isVaultProtected) {
      const vault = await JournalVault.findOne({ user: userId });
      if (!vault) {
        return res.status(400).json({
          error: "Please set up a Vault PIN before enabling Vault protection.",
        });
      }
    }

    const slugBase = String(title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 40);
    const journal_id = `${slugBase || type}-${nanoid(8)}`;
    const shareToken = crypto.randomBytes(16).toString("hex");

    const journal = await Journal.create({
      journal_id,
      type,
      title: String(title).trim(),
      subtitle: String(subtitle || "").trim(),
      description: String(description || "").trim(),
      coverImage,
      genre: String(genre || "").trim(),
      author: userId,
      visibility,
      shareToken,
      targetWordCount: Number(targetWordCount) || 0,
      isVaultProtected: Boolean(isVaultProtected),
      publishedAt: visibility === "public" ? new Date() : undefined,
    });

    logUserActivity({
      userId: String(userId),
      category: "journal",
      action: "JOURNAL_CREATED",
      targetType: type,
      targetId: journal_id,
      summary: `Created new ${type}${visibility === "private" ? "" : ` (${visibility})`}`,
      req,
    });

    return res.status(201).json({ journal });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const updateJournal = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { journal_id } = req.params;
    const journal = await Journal.findOne({ journal_id, author: userId });
    if (!journal) return res.status(404).json({ error: "Journal not found." });

    if (journal.isVaultProtected && !verifyVaultToken(req, String(userId))) {
      return res.status(423).json({ error: "Vault locked. Please enter your Vault PIN.", vaultLocked: true });
    }

    const {
      title,
      subtitle,
      description,
      coverImage,
      genre,
      visibility,
      status,
      targetWordCount,
      isVaultProtected,
    } = req.body;

    if (typeof isVaultProtected === "boolean" && isVaultProtected) {
      const vault = await JournalVault.findOne({ user: userId });
      if (!vault) {
        return res.status(400).json({ error: "Please set a Vault PIN first." });
      }
    }

    if (title !== undefined) journal.title = String(title).trim() || journal.title;
    if (subtitle !== undefined) journal.subtitle = String(subtitle).trim();
    if (description !== undefined) journal.description = String(description).trim();
    if (coverImage !== undefined) journal.coverImage = coverImage;
    if (genre !== undefined) journal.genre = String(genre).trim();
    if (status && ["writing", "editing", "completed"].includes(status)) journal.status = status;
    if (targetWordCount !== undefined) journal.targetWordCount = Math.max(0, Number(targetWordCount) || 0);
    if (typeof isVaultProtected === "boolean") journal.isVaultProtected = isVaultProtected;

    if (visibility && ["private", "unlisted", "public"].includes(visibility)) {
      const wasPrivate = journal.visibility !== "public";
      journal.visibility = visibility;
      if (visibility === "public" && wasPrivate && !journal.publishedAt) {
        journal.publishedAt = new Date();
      }
    }

    await journal.save();

    logUserActivity({
      userId: String(userId),
      category: "journal",
      action: "JOURNAL_UPDATED",
      targetType: journal.type,
      targetId: journal.journal_id,
      summary: `Updated ${journal.type} settings (${journal.visibility})`,
      req,
    });

    return res.status(200).json({ journal });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const deleteJournal = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { journal_id } = req.params;
    const journal = await Journal.findOne({ journal_id, author: userId });
    if (!journal) return res.status(404).json({ error: "Journal not found." });

    if (journal.isVaultProtected && !verifyVaultToken(req, String(userId))) {
      return res.status(423).json({ error: "Vault locked. Please enter your Vault PIN.", vaultLocked: true });
    }

    await JournalEntry.deleteMany({ journal: journal._id });
    await Journal.findByIdAndDelete(journal._id);

    logUserActivity({
      userId: String(userId),
      category: "journal",
      action: "JOURNAL_DELETED",
      targetType: journal.type,
      targetId: journal.journal_id,
      summary: `Deleted ${journal.type}`,
      req,
    });

    return res.status(200).json({ message: "Deleted successfully." });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

// ==========================================
// 3. ENTRIES / CHAPTERS CRUD
// ==========================================

export const getJournalWithEntries = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { journal_id } = req.params;
    const journal = await Journal.findOne({ journal_id, author: userId });
    if (!journal) return res.status(404).json({ error: "Journal not found." });

    if (journal.isVaultProtected && !verifyVaultToken(req, String(userId))) {
      return res.status(423).json({
        error: "This journal is protected by your Vault PIN.",
        vaultLocked: true,
        journalMeta: {
          journal_id: journal.journal_id,
          type: journal.type,
          title: journal.title,
          isVaultProtected: true,
        },
      });
    }

    const rawEntries = await JournalEntry.find({ journal: journal._id });
    let orderedEntries = rawEntries;

    if (journal.type === "book" && journal.entryOrder.length > 0) {
      const map = new Map(rawEntries.map((e) => [String(e._id), e]));
      const ordered = journal.entryOrder
        .map((id) => map.get(String(id)))
        .filter(Boolean) as any[];
      const orderedSet = new Set(journal.entryOrder.map((id) => String(id)));
      const remaining = rawEntries.filter((e) => !orderedSet.has(String(e._id)));
      orderedEntries = [...ordered, ...remaining];
    } else if (journal.type === "diary") {
      orderedEntries = rawEntries.sort((a, b) => {
        const dateCmp = (b.entryDate || "").localeCompare(a.entryDate || "");
        if (dateCmp !== 0) return dateCmp;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }

    return res.status(200).json({ journal, entries: orderedEntries });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const saveEntry = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { journal_id } = req.params;
    const journal = await Journal.findOne({ journal_id, author: userId });
    if (!journal) return res.status(404).json({ error: "Journal not found." });

    if (journal.isVaultProtected && !verifyVaultToken(req, String(userId))) {
      return res.status(423).json({ error: "Vault locked. Please unlock with your PIN.", vaultLocked: true });
    }

    const {
      entry_id,
      title,
      partTitle = "",
      entryDate = "",
      mood = "",
      content = [],
      isDraft = false,
    } = req.body;

    const cleanTitle = String(title || "").trim() || (journal.type === "diary" ? entryDate || "Untitled Entry" : "Untitled Chapter");
    const wordCount = computeWordCount(content);

    let entry;
    if (entry_id) {
      entry = await JournalEntry.findOneAndUpdate(
        { entry_id, journal: journal._id, author: userId },
        {
          title: cleanTitle,
          partTitle: String(partTitle || "").trim(),
          entryDate: String(entryDate || "").trim(),
          mood: String(mood || "").trim(),
          content,
          wordCount,
          isDraft: Boolean(isDraft),
        },
        { returnDocument: "after" }
      );
      if (!entry) return res.status(404).json({ error: "Entry not found." });
    } else {
      const newEntryId = `entry-${nanoid(10)}`;
      entry = await JournalEntry.create({
        entry_id: newEntryId,
        journal: journal._id,
        author: userId,
        title: cleanTitle,
        partTitle: String(partTitle || "").trim(),
        entryDate: String(entryDate || "").trim(),
        mood: String(mood || "").trim(),
        content,
        wordCount,
        isDraft: Boolean(isDraft),
      });

      await Journal.findByIdAndUpdate(journal._id, {
        $push: { entryOrder: entry._id },
      });
    }

    const stats = await recalculateJournalStats(journal._id);

    logUserActivity({
      userId: String(userId),
      category: "journal",
      action: "JOURNAL_ENTRY_SAVED",
      targetType: journal.type,
      targetId: journal.journal_id,
      summary: `Saved ${journal.type === "diary" ? "diary entry" : "book chapter"} (${wordCount} words)`,
      metadata: { entry_id: entry.entry_id, wordCount },
      req,
    });

    return res.status(200).json({ entry, stats });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const deleteEntry = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { journal_id, entry_id } = req.params;
    const journal = await Journal.findOne({ journal_id, author: userId });
    if (!journal) return res.status(404).json({ error: "Journal not found." });

    if (journal.isVaultProtected && !verifyVaultToken(req, String(userId))) {
      return res.status(423).json({ error: "Vault locked.", vaultLocked: true });
    }

    const entry = await JournalEntry.findOneAndDelete({
      entry_id,
      journal: journal._id,
      author: userId,
    });
    if (!entry) return res.status(404).json({ error: "Entry not found." });

    await Journal.findByIdAndUpdate(journal._id, {
      $pull: { entryOrder: entry._id },
    });

    const stats = await recalculateJournalStats(journal._id);
    return res.status(200).json({ message: "Entry deleted.", stats });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const reorderEntries = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { journal_id } = req.params;
    const { entryIds } = req.body; // array of JournalEntry _id strings

    if (!Array.isArray(entryIds)) {
      return res.status(400).json({ error: "entryIds array is required." });
    }

    const journal = await Journal.findOne({ journal_id, author: userId });
    if (!journal) return res.status(404).json({ error: "Journal not found." });

    journal.entryOrder = entryIds as any;
    await journal.save();

    return res.status(200).json({ message: "Order updated.", entryOrder: journal.entryOrder });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

// ==========================================
// 4. PUBLIC / UNLISTED READER & EXPORT
// ==========================================

export const getPublicJournals = async (req: Request, res: Response) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page || 1), 10));
    const limit = 12;
    const type = req.query.type as string | undefined;

    const query: any = { visibility: "public" };
    if (type === "diary" || type === "book") {
      query.type = type;
    }

    const [journals, total] = await Promise.all([
      Journal.find(query)
        .populate("author", "personal_info.fullname personal_info.username personal_info.profile_img")
        .sort({ publishedAt: -1, updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select("-shareToken"),
      Journal.countDocuments(query),
    ]);

    return res.status(200).json({
      journals,
      pagination: { total, page, totalPages: Math.ceil(total / limit) },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const readJournal = async (req: AuthRequest, res: Response) => {
  try {
    const { journal_id } = req.params;
    const shareToken = String(req.query.token || "").trim();

    // Optional owner check if Authorization Bearer header was passed
    let authUserId: string | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      try {
        const decoded = jwt.verify(
          authHeader.split(" ")[1],
          process.env.JWT_SECRET as string
        ) as any;
        authUserId = decoded?.id || null;
      } catch {
        authUserId = null;
      }
    }

    const journal = await Journal.findOne({ journal_id }).populate(
      "author",
      "personal_info.fullname personal_info.username personal_info.profile_img"
    );

    if (!journal) {
      return res.status(404).json({ error: "Book or diary not found." });
    }

    const isOwner = Boolean(authUserId && String((journal.author as any)?._id || journal.author) === authUserId);

    if (!isOwner) {
      if (journal.visibility === "private") {
        return res.status(403).json({ error: "This book or diary is private." });
      }
      if (journal.visibility === "unlisted" && shareToken !== journal.shareToken) {
        return res.status(403).json({ error: "Invalid or missing share link token." });
      }
    } else if (journal.isVaultProtected && !verifyVaultToken(req, authUserId!)) {
      return res.status(423).json({ error: "Vault locked. Enter your PIN to preview.", vaultLocked: true });
    }

    const entryFilter: any = { journal: journal._id };
    if (!isOwner) {
      entryFilter.isDraft = false;
    }

    const rawEntries = await JournalEntry.find(entryFilter);
    let orderedEntries = rawEntries;

    if (journal.type === "book" && journal.entryOrder.length > 0) {
      const map = new Map(rawEntries.map((e) => [String(e._id), e]));
      const ordered = journal.entryOrder.map((id) => map.get(String(id))).filter(Boolean) as any[];
      const orderedSet = new Set(journal.entryOrder.map((id) => String(id)));
      const remaining = rawEntries.filter((e) => !orderedSet.has(String(e._id)));
      orderedEntries = [...ordered, ...remaining];
    } else if (journal.type === "diary") {
      // Chronological ascending for reading a diary like a book!
      orderedEntries = rawEntries.sort((a, b) => {
        const dateCmp = (a.entryDate || "").localeCompare(b.entryDate || "");
        if (dateCmp !== 0) return dateCmp;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });
    }

    return res.status(200).json({
      journal: {
        ...journal.toObject(),
        shareToken: isOwner ? journal.shareToken : undefined,
      },
      entries: orderedEntries,
      isOwner,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const exportJournalMarkdown = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { journal_id } = req.params;
    const journal = await Journal.findOne({ journal_id, author: userId });
    if (!journal) return res.status(404).json({ error: "Journal not found." });

    if (journal.isVaultProtected && !verifyVaultToken(req, String(userId))) {
      return res.status(423).json({ error: "Vault locked.", vaultLocked: true });
    }

    const rawEntries = await JournalEntry.find({ journal: journal._id });
    let orderedEntries = rawEntries;
    if (journal.type === "book" && journal.entryOrder.length > 0) {
      const map = new Map(rawEntries.map((e) => [String(e._id), e]));
      const ordered = journal.entryOrder.map((id) => map.get(String(id))).filter(Boolean) as any[];
      const orderedSet = new Set(journal.entryOrder.map((id) => String(id)));
      orderedEntries = [...ordered, ...rawEntries.filter((e) => !orderedSet.has(String(e._id)))];
    } else if (journal.type === "diary") {
      orderedEntries = rawEntries.sort((a, b) => (a.entryDate || "").localeCompare(b.entryDate || ""));
    }

    const lines: string[] = [];
    lines.push(`# ${journal.title}`);
    if (journal.subtitle) lines.push(`*${journal.subtitle}*`);
    if (journal.description) lines.push(`\n${journal.description}`);
    lines.push(`\n---\n`);

    for (let i = 0; i < orderedEntries.length; i++) {
      const entry = orderedEntries[i];
      if (journal.type === "diary") {
        lines.push(`## ${entry.entryDate ? `${entry.entryDate} — ` : ""}${entry.title}`);
        if (entry.mood) lines.push(`*Mood: ${entry.mood}*`);
      } else {
        if (entry.partTitle) lines.push(`*${entry.partTitle}*`);
        lines.push(`## Chapter ${i + 1}: ${entry.title}`);
      }
      lines.push("");

      const blocks = entry.content?.[0]?.blocks || [];
      for (const b of blocks) {
        if (b.type === "paragraph") {
          lines.push(stripHtml(b.data?.text || ""));
        } else if (b.type === "header") {
          const level = Math.min(6, Math.max(2, b.data?.level || 3));
          lines.push(`${"#".repeat(level)} ${stripHtml(b.data?.text || "")}`);
        } else if (b.type === "quote") {
          lines.push(`> ${stripHtml(b.data?.text || "")}`);
          if (b.data?.caption) lines.push(`> — *${stripHtml(b.data.caption)}*`);
        } else if (b.type === "list") {
          const items = Array.isArray(b.data?.items) ? b.data.items : [];
          items.forEach((item: any, idx: number) => {
            const txt = stripHtml(typeof item === "string" ? item : item?.content || "");
            lines.push(b.data?.style === "ordered" ? `${idx + 1}. ${txt}` : `- ${txt}`);
          });
        } else if (b.type === "code") {
          lines.push("```");
          lines.push(String(b.data?.code || ""));
          lines.push("```");
        } else if (b.type === "delimiter") {
          lines.push("***");
        } else if (b.type === "image" && b.data?.file?.url) {
          lines.push(`![${b.data?.caption || "image"}](${b.data.file.url})`);
        }
        lines.push("");
      }
      lines.push("\n---\n");
    }

    logUserActivity({
      userId: String(userId),
      category: "journal",
      action: "JOURNAL_EXPORTED",
      targetType: journal.type,
      targetId: journal.journal_id,
      summary: `Exported ${journal.type} as Markdown`,
      req,
    });

    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${journal.journal_id}.md"`);
    return res.status(200).send(lines.join("\n"));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};
