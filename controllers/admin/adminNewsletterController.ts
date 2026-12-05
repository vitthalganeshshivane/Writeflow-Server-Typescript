import { Request, Response } from "express";
import crypto from "crypto";
import { AdminRequest } from "../../types/express";
import Subscriber from "../../models/Subscriber";
import Campaign, { ICampaign } from "../../models/Campaign";
import User from "../../models/User";
import Admin from "../../models/Admin";
import { sendMail } from "../../services/email/mailer";
import { logAdminAction } from "../../utils/adminLogger";
import { logUserActivity } from "../../utils/userActivityLogger";

const emailRegex = /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/;

/**
 * Core dispatch function reused by both manual launch and automated scheduler.
 */
export const dispatchCampaignCore = async (
  campaign: any,
  options?: { overrideTestEmail?: string }
): Promise<{ sent: number; failed: number }> => {
  let recipients: Array<{ email: string; name?: string; unsubscribeToken: string }> = [];

  if (campaign.targetAudience === "test") {
    let testEmail = options?.overrideTestEmail;
    if (!testEmail && campaign.createdBy) {
      const creator = await Admin.findById(campaign.createdBy).select("email fullname");
      if (creator?.email) testEmail = creator.email;
    }
    if (!testEmail) {
      const fallbackAdmin = await Admin.findOne({ isActive: true }).select("email fullname");
      testEmail = fallbackAdmin?.email;
    }
    if (!testEmail) {
      throw new Error("No admin email available for test campaign dispatch.");
    }
    recipients = [
      {
        email: testEmail,
        name: "Admin Test",
        unsubscribeToken: "test-preview-token",
      },
    ];
  } else if (campaign.targetAudience === "active_users") {
    const activeUsers = await User.find({ isSuspended: { $ne: true } }).select(
      "personal_info.email personal_info.fullname"
    );
    const userEmailSet = new Set(
      activeUsers
        .map((u: any) => u.personal_info?.email?.trim().toLowerCase())
        .filter(Boolean)
    );
    const allSubs = await Subscriber.find({ status: "subscribed" }).select(
      "email name unsubscribeToken"
    );
    recipients = allSubs.filter((s) => userEmailSet.has(s.email.trim().toLowerCase()));
  } else {
    recipients = await Subscriber.find({ status: "subscribed" }).select(
      "email name unsubscribeToken"
    );
  }

  if (recipients.length === 0) {
    throw new Error("No matching active subscribers found for the selected audience.");
  }

  campaign.status = "sending";
  campaign.stats.totalRecipients = recipients.length;
  await campaign.save();

  let sent = 0;
  let failed = 0;
  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";

  for (const recipient of recipients) {
    try {
      const unsubLink = `${frontendUrl}/unsubscribe?token=${recipient.unsubscribeToken}`;
      const recipientName =
        recipient.name && recipient.name.trim() ? recipient.name.trim() : "Reader";

      const hasExplicitUnsubPlaceholder = /\{\{unsubscribe_link\}\}/i.test(
        campaign.contentHtml
      );

      let renderedHtml = String(campaign.contentHtml || "")
        .replace(/\{\{name\}\}/gi, recipientName)
        .replace(/\{\{username\}\}/gi, recipientName)
        .replace(/\{\{unsubscribe_link\}\}/gi, unsubLink);

      const personalizedHtml = hasExplicitUnsubPlaceholder
        ? renderedHtml
        : `
        ${renderedHtml}
        <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; text-align: center; font-family: sans-serif;">
          <p>You received this email because you subscribed to Writeflow updates.</p>
          <p><a href="${unsubLink}" style="color: #242424; text-decoration: underline;">Unsubscribe from this list</a></p>
        </div>
      `;

      await sendMail({
        to: recipient.email,
        subject: campaign.subject,
        html: personalizedHtml,
        text: campaign.previewText || campaign.subject,
      });
      sent++;
    } catch (e: any) {
      failed++;
      console.error(`[Campaign Dispatch] Failed to ${recipient.email}:`, e.message);
    }
  }

  campaign.status = failed === recipients.length ? "failed" : "completed";
  campaign.sentAt = new Date();
  campaign.stats.sentCount = sent;
  campaign.stats.failedCount = failed;
  await campaign.save();

  return { sent, failed };
};

export const getSubscribers = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const limit = Math.min(100, parseInt(req.query.limit as string, 10) || 50);
    const search = (req.query.search as string || "").trim();

    const query: any = {};
    if (search) {
      query.email = { $regex: search, $options: "i" };
    }

    const [subscribers, total] = await Promise.all([
      Subscriber.find(query).sort({ subscribedAt: -1 }).skip((page - 1) * limit).limit(limit),
      Subscriber.countDocuments(query),
    ]);

    res.status(200).json({
      subscribers,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to fetch subscribers." });
  }
};

export const getCampaigns = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const campaigns = await Campaign.find()
      .sort({ createdAt: -1 })
      .populate("templateRef", "name category")
      .populate("createdBy", "username fullname");
    res.status(200).json({ campaigns });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to load campaigns." });
  }
};

export const getCampaignById = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const campaign = await Campaign.findById(req.params.id)
      .populate("templateRef", "name category subject")
      .populate("createdBy", "username fullname");

    if (!campaign) {
      res.status(404).json({ error: "Campaign not found." });
      return;
    }
    res.status(200).json({ campaign });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to fetch campaign details." });
  }
};

/**
 * Creates campaign.
 * Handles Indian Standard Time (IST) conversion reliably:
 * If scheduledAtIST is provided e.g. "2026-11-25T15:30", it interprets it in UTC+05:30.
 */
export const createCampaign = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const {
      title,
      description = "",
      subject,
      previewText = "",
      contentHtml,
      templateRef,
      templateId = "custom",
      targetAudience = "all_subscribers",
      scheduleType = "draft", // "draft" | "scheduled"
      scheduledTimeIST, // string "YYYY-MM-DDTHH:mm" e.g. "2026-11-25T15:30"
    } = req.body;

    if (!title || !subject || !contentHtml) {
      res.status(400).json({ error: "Campaign title, subject line, and HTML content are required." });
      return;
    }

    let status: "draft" | "scheduled" = "draft";
    let scheduledDateUTC: Date | undefined = undefined;
    let scheduledAtISTString = "";

    if (scheduleType === "scheduled" && scheduledTimeIST) {
      // Parse IST (+05:30) explicitly into a canonical UTC Date object
      // This ensures 100% accurate interpretation in Node.js on Render regardless of server timezone!
      const istStringWithOffset = scheduledTimeIST.includes("+")
        ? scheduledTimeIST
        : `${scheduledTimeIST}:00+05:30`;
      scheduledDateUTC = new Date(istStringWithOffset);

      if (isNaN(scheduledDateUTC.getTime())) {
        res.status(400).json({ error: "Invalid scheduled time format. Please provide a valid date and time." });
        return;
      }

      if (scheduledDateUTC.getTime() <= Date.now()) {
        res.status(400).json({ error: "Scheduled time in Indian Standard Time (IST) must be in the future." });
        return;
      }

      status = "scheduled";
      scheduledAtISTString = `${scheduledTimeIST.replace("T", " ")} IST (UTC+05:30)`;
    }

    const campaign = await Campaign.create({
      title,
      description,
      subject,
      previewText,
      contentHtml,
      templateRef: templateRef || undefined,
      templateId,
      targetAudience,
      status,
      scheduledAt: scheduledDateUTC,
      scheduledAtIST: scheduledAtISTString,
      createdBy: req.adminUser?.adminId,
    });

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "CAMPAIGN_CREATED",
        targetType: "campaign",
        targetId: String(campaign._id),
        details: { title, status, scheduledAtIST: scheduledAtISTString },
        req,
      });
    }

    res.status(201).json({
      message: status === "scheduled"
        ? `Campaign scheduled successfully for ${scheduledAtISTString}.`
        : "Campaign draft saved successfully.",
      campaign,
    });
  } catch (err: any) {
    console.error("[Campaign] Create error:", err);
    res.status(500).json({ error: "Failed to create campaign." });
  }
};

export const updateCampaign = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const {
      title,
      description,
      subject,
      previewText,
      contentHtml,
      templateRef,
      targetAudience,
      scheduleType,
      scheduledTimeIST,
    } = req.body;

    const campaign = await Campaign.findById(id);
    if (!campaign) {
      res.status(404).json({ error: "Campaign not found." });
      return;
    }

    if (campaign.status === "sending" || campaign.status === "completed") {
      res.status(400).json({ error: "Cannot edit a campaign that has already been dispatched." });
      return;
    }

    if (title) campaign.title = title;
    if (description !== undefined) campaign.description = description;
    if (subject) campaign.subject = subject;
    if (previewText !== undefined) campaign.previewText = previewText;
    if (contentHtml) campaign.contentHtml = contentHtml;
    if (templateRef !== undefined) campaign.templateRef = templateRef || undefined;
    if (targetAudience) campaign.targetAudience = targetAudience;

    if (scheduleType === "draft") {
      campaign.status = "draft";
      campaign.scheduledAt = undefined;
      campaign.scheduledAtIST = "";
    } else if (scheduleType === "scheduled" && scheduledTimeIST) {
      const istStringWithOffset = scheduledTimeIST.includes("+")
        ? scheduledTimeIST
        : `${scheduledTimeIST}:00+05:30`;
      const scheduledDateUTC = new Date(istStringWithOffset);

      if (isNaN(scheduledDateUTC.getTime())) {
        res.status(400).json({ error: "Invalid date format for IST scheduling." });
        return;
      }

      campaign.status = "scheduled";
      campaign.scheduledAt = scheduledDateUTC;
      campaign.scheduledAtIST = `${scheduledTimeIST.replace("T", " ")} IST (UTC+05:30)`;
    }

    await campaign.save();

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "CAMPAIGN_UPDATED",
        targetType: "campaign",
        targetId: String(id),
        req,
      });
    }

    res.status(200).json({ message: "Campaign updated successfully.", campaign });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update campaign." });
  }
};

export const deleteCampaign = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const campaign = await Campaign.findByIdAndDelete(id);
    if (!campaign) {
      res.status(404).json({ error: "Campaign not found." });
      return;
    }

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "CAMPAIGN_DELETED",
        targetType: "campaign",
        targetId: String(id),
        details: { title: campaign.title },
        req,
      });
    }

    res.status(200).json({ message: "Campaign deleted successfully." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to delete campaign." });
  }
};

export const sendCampaignNow = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const campaign = await Campaign.findById(id);
    if (!campaign) {
      res.status(404).json({ error: "Campaign not found." });
      return;
    }

    if (campaign.status === "sending") {
      res.status(400).json({ error: "Campaign is currently sending." });
      return;
    }

    const { sent, failed } = await dispatchCampaignCore(campaign, {
      overrideTestEmail: req.adminUser?.email,
    });

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "CAMPAIGN_MANUALLY_LAUNCHED",
        targetType: "campaign",
        targetId: String(id),
        details: { sent, failed },
        req,
      });
    }

    res.status(200).json({
      message: `Campaign launch complete. Sent: ${sent}, Failed: ${failed}`,
      campaign,
    });
  } catch (err: any) {
    console.error("[Campaign Dispatch] Launch error:", err);
    res.status(500).json({ error: err.message || "Failed to launch campaign." });
  }
};

export const publicSubscribe = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, name, source = "footer" } = req.body;

    if (!email || !emailRegex.test(email)) {
      res.status(400).json({ error: "Please provide a valid email address." });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    let subscriber = await Subscriber.findOne({ email: cleanEmail });

    if (subscriber) {
      if (subscriber.status === "subscribed") {
        res.status(200).json({ message: "You are already subscribed to Writeflow updates." });
        return;
      }
      subscriber.status = "subscribed";
      subscriber.unsubscribedAt = undefined;
      await subscriber.save();
      res.status(200).json({ message: "Welcome back! Your subscription has been reactivated." });
      return;
    }

    const unsubscribeToken = crypto.randomBytes(24).toString("hex");

    subscriber = await Subscriber.create({
      email: cleanEmail,
      name: name ? String(name).trim() : "",
      source: String(source || "footer").trim(),
      status: "subscribed",
      unsubscribeToken,
    });

    logUserActivity({
      email: cleanEmail,
      category: "newsletter",
      action: "NEWSLETTER_SUBSCRIBED",
      targetType: "newsletter",
      targetId: String(subscriber._id),
      summary: `Subscribed to newsletter (${cleanEmail})`,
      metadata: { source },
      req,
    });

    res.status(201).json({ message: "Thank you for subscribing to Writeflow!" });
  } catch (err: any) {
    console.error("[Newsletter] Subscription error:", err);
    res.status(500).json({ error: "Failed to process subscription." });
  }
};

export const publicUnsubscribe = async (req: Request, res: Response): Promise<void> => {
  try {
    const token = (req.query.token as string || req.body.token as string || "").trim();

    if (!token) {
      res.status(400).json({ error: "Unsubscribe token is missing." });
      return;
    }

    const subscriber = await Subscriber.findOne({ unsubscribeToken: token });
    if (!subscriber) {
      res.status(404).json({ error: "Invalid or expired unsubscribe link." });
      return;
    }

    subscriber.status = "unsubscribed";
    subscriber.unsubscribedAt = new Date();
    await subscriber.save();

    logUserActivity({
      email: subscriber.email,
      category: "newsletter",
      action: "NEWSLETTER_UNSUBSCRIBED",
      targetType: "newsletter",
      targetId: String(subscriber._id),
      summary: `Unsubscribed from newsletter (${subscriber.email})`,
      req,
    });

    res.status(200).json({
      message: "You have been successfully unsubscribed from Writeflow newsletters.",
      email: subscriber.email,
    });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to process unsubscribe request." });
  }
};

export const addSubscriberByAdmin = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { email, name = "" } = req.body;
    if (!email || !emailRegex.test(email)) {
      res.status(400).json({ error: "Please provide a valid email address." });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    let subscriber = await Subscriber.findOne({ email: cleanEmail });

    if (subscriber) {
      subscriber.status = "subscribed";
      subscriber.unsubscribedAt = undefined;
      if (name.trim()) subscriber.name = name.trim();
      await subscriber.save();
    } else {
      subscriber = await Subscriber.create({
        email: cleanEmail,
        name: name.trim(),
        source: "admin_manual",
        status: "subscribed",
        unsubscribeToken: crypto.randomBytes(24).toString("hex"),
      });
    }

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "SUBSCRIBER_ADDED",
        targetType: "subscriber",
        targetId: String(subscriber._id),
        details: { email: cleanEmail },
        req,
      });
    }

    res.status(201).json({ message: "Subscriber saved successfully.", subscriber });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to add subscriber." });
  }
};

export const toggleSubscriberStatus = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const subscriber = await Subscriber.findById(id);
    if (!subscriber) {
      res.status(404).json({ error: "Subscriber not found." });
      return;
    }

    const nextStatus = subscriber.status === "subscribed" ? "unsubscribed" : "subscribed";
    subscriber.status = nextStatus;
    subscriber.unsubscribedAt = nextStatus === "unsubscribed" ? new Date() : undefined;
    await subscriber.save();

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "SUBSCRIBER_STATUS_UPDATED",
        targetType: "subscriber",
        targetId: String(subscriber._id),
        details: { email: subscriber.email, status: nextStatus },
        req,
      });
    }

    res.status(200).json({ message: `Subscriber marked as ${nextStatus}.`, subscriber });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update subscriber status." });
  }
};

export const deleteSubscriberByAdmin = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const subscriber = await Subscriber.findByIdAndDelete(id);
    if (!subscriber) {
      res.status(404).json({ error: "Subscriber not found." });
      return;
    }

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "SUBSCRIBER_DELETED",
        targetType: "subscriber",
        targetId: String(id),
        details: { email: subscriber.email },
        req,
      });
    }

    res.status(200).json({ message: "Subscriber removed successfully." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to delete subscriber." });
  }
};

export const exportSubscribersCsv = async (_req: AdminRequest, res: Response): Promise<void> => {
  try {
    const subscribers = await Subscriber.find().sort({ subscribedAt: -1 });
    const escapeCsv = (val: string) => `"${String(val || "").replace(/"/g, '""')}"`;

    const rows = [
      ["Email", "Name", "Status", "Source", "Subscribed At"].join(","),
      ...subscribers.map((s) =>
        [
          escapeCsv(s.email),
          escapeCsv(s.name || ""),
          escapeCsv(s.status),
          escapeCsv(s.source || ""),
          escapeCsv(s.subscribedAt ? new Date(s.subscribedAt).toISOString() : ""),
        ].join(",")
      ),
    ];

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="writeflow-subscribers.csv"');
    res.status(200).send(rows.join("\n"));
  } catch (err: any) {
    res.status(500).json({ error: "Failed to export subscribers." });
  }
};
