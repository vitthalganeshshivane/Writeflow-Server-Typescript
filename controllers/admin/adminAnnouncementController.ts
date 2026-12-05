import { Request, Response } from "express";
import { AdminRequest } from "../../types/express";
import Announcement from "../../models/Announcement";
import { logAdminAction } from "../../utils/adminLogger";

export const getAnnouncements = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const announcements = await Announcement.find()
      .sort({ createdAt: -1 })
      .populate("createdBy", "username fullname");

    res.status(200).json({ announcements });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to load announcements." });
  }
};

export const createAnnouncement = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const {
      title,
      content,
      type = "news",
      priority = "low",
      status = "published",
      targetAudience = "all",
      ctaText = "",
      ctaLink = "",
      expiresAt,
      dismissible = true,
    } = req.body;

    if (!title || !content) {
      res.status(400).json({ error: "Title and content are required." });
      return;
    }

    const announcement = await Announcement.create({
      title,
      content,
      type,
      priority,
      status,
      targetAudience,
      ctaText,
      ctaLink,
      expiresAt: expiresAt ? new Date(expiresAt) : undefined,
      dismissible,
      createdBy: req.adminUser?.adminId,
    });

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "ANNOUNCEMENT_CREATED",
        targetType: "announcement",
        targetId: String(announcement._id),
        details: { title, priority, status },
        req,
      });
    }

    res.status(201).json({
      message: "Announcement created successfully.",
      announcement,
    });
  } catch (err: any) {
    console.error("[Announcement] Create error:", err);
    res.status(500).json({ error: "Failed to create announcement." });
  }
};

export const updateAnnouncement = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const updateData = req.body;

    const announcement = await Announcement.findByIdAndUpdate(id, updateData, { returnDocument: "after" });
    if (!announcement) {
      res.status(404).json({ error: "Announcement not found." });
      return;
    }

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "ANNOUNCEMENT_UPDATED",
        targetType: "announcement",
        targetId: id,
        req,
      });
    }

    res.status(200).json({
      message: "Announcement updated successfully.",
      announcement,
    });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update announcement." });
  }
};

export const deleteAnnouncement = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);

    const announcement = await Announcement.findByIdAndDelete(id);
    if (!announcement) {
      res.status(404).json({ error: "Announcement not found." });
      return;
    }

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "ANNOUNCEMENT_DELETED",
        targetType: "announcement",
        targetId: id,
        details: { title: announcement.title },
        req,
      });
    }

    res.status(200).json({ message: "Announcement deleted successfully." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to delete announcement." });
  }
};

export const getActivePublicAnnouncements = async (req: Request, res: Response): Promise<void> => {
  try {
    const now = new Date();
    const announcements = await Announcement.find({
      status: "published",
      startsAt: { $lte: now },
      $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gte: now } }],
    })
      .sort({ priority: -1, createdAt: -1 })
      .limit(3)
      .select("title content type priority ctaText ctaLink dismissible");

    res.status(200).json({ announcements });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to fetch active announcements." });
  }
};
