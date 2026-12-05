import express from "express";
import verifyJWT from "../middlewares/verifyJWT";
import {
  getVaultStatus,
  setVaultPin,
  verifyVaultPin,
  resetVaultPinWithPassword,
  getMyJournals,
  createJournal,
  updateJournal,
  deleteJournal,
  getJournalWithEntries,
  saveEntry,
  deleteEntry,
  reorderEntries,
  getPublicJournals,
  readJournal,
  exportJournalMarkdown,
} from "../controllers/journalController";

const router = express.Router();

// Public Bookshelf & Reader
router.get("/public", getPublicJournals);
router.get("/read/:journal_id", readJournal);

// Vault PIN Security
router.get("/vault/status", verifyJWT, getVaultStatus);
router.post("/vault/set-pin", verifyJWT, setVaultPin);
router.post("/vault/verify", verifyJWT, verifyVaultPin);
router.post("/vault/reset", verifyJWT, resetVaultPinWithPassword);

// Authenticated Author Library & Studio
router.get("/my-journals", verifyJWT, getMyJournals);
router.post("/create", verifyJWT, createJournal);
router.put("/:journal_id", verifyJWT, updateJournal);
router.delete("/:journal_id", verifyJWT, deleteJournal);

// Entries / Chapters
router.get("/:journal_id/entries", verifyJWT, getJournalWithEntries);
router.post("/:journal_id/entry", verifyJWT, saveEntry);
router.delete("/:journal_id/entry/:entry_id", verifyJWT, deleteEntry);
router.put("/:journal_id/reorder", verifyJWT, reorderEntries);

// Export
router.get("/:journal_id/export/markdown", verifyJWT, exportJournalMarkdown);

export default router;
