import { Response } from "express";
import { AdminRequest } from "../../types/express";
import EmailTemplate from "../../models/EmailTemplate";
import { sendMail } from "../../services/email/mailer";
import { logAdminAction } from "../../utils/adminLogger";

const defaultWelcomeHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Welcome to Writeflow</title></head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #F8FAFC; padding: 40px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background-color: #FFFFFF; border-radius: 16px; border: 1px solid #E2E8F0; overflow: hidden;">
        <tr><td style="padding: 36px 32px; border-bottom: 1px solid #F1F5F9; text-align: center;">
          <h1 style="margin: 0; color: #242424; font-size: 26px; font-weight: 800;">Writeflow</h1>
          <p style="margin: 6px 0 0 0; color: #6B6B6B; font-size: 13px;">The Modern Publishing Experience</p>
        </td></tr>
        <tr><td style="padding: 36px 32px;">
          <h2 style="margin: 0 0 12px 0; color: #242424; font-size: 20px; font-weight: 700;">Welcome, {{name}}! 👋</h2>
          <p style="margin: 0 0 24px 0; color: #6B6B6B; font-size: 14px; line-height: 1.6;">
            You are now part of Writeflow's community of writers and developers. Start drafting stories with our distraction-free block editor, group stories into series, and receive instant feedback.
          </p>
          <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 28px;">
            <tr><td style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 12px; padding: 16px 20px;">
              <p style="margin: 0; font-size: 14px; font-weight: 600; color: #242424;">1. Complete your author bio & avatar</p>
              <p style="margin: 4px 0 0 0; font-size: 12px; color: #6B6B6B;">Personalize your profile so readers can discover your background and social links.</p>
            </td></tr>
            <tr><td height="12"></td></tr>
            <tr><td style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 12px; padding: 16px 20px;">
              <p style="margin: 0; font-size: 14px; font-weight: 600; color: #242424;">2. Publish your first story</p>
              <p style="margin: 4px 0 0 0; font-size: 12px; color: #6B6B6B;">Use the editor to write and share your perspective with our readers.</p>
            </td></tr>
          </table>
          <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
            <a href="https://writeflow.co/editor" style="display: inline-block; background-color: #242424; color: #FFFFFF; text-decoration: none; font-size: 14px; font-weight: 600; padding: 12px 30px; border-radius: 50px;">
              Start Writing &rarr;
            </a>
          </td></tr></table>
        </td></tr>
        <tr><td style="background-color: #F8FAFC; border-top: 1px solid #E2E8F0; padding: 24px 32px; text-align: center; font-size: 11px; color: #6B6B6B;">
          <p style="margin: 0;">&copy; 2026 Writeflow. All rights reserved.</p>
          <p style="margin: 4px 0 0 0;"><a href="{{unsubscribe_link}}" style="color: #242424; text-decoration: underline;">Unsubscribe</a></p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

const defaultDigestHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Writeflow Weekly Digest</title></head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #F8FAFC; padding: 40px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background-color: #FFFFFF; border-radius: 16px; border: 1px solid #E2E8F0; overflow: hidden;">
        <tr><td style="padding: 28px 32px; border-bottom: 1px solid #F1F5F9; display: flex; justify-content: space-between; align-items: center;">
          <h1 style="margin: 0; color: #242424; font-size: 22px; font-weight: 800;">Writeflow Weekly</h1>
          <span style="font-size: 12px; color: #6B6B6B;">Issue #42</span>
        </td></tr>
        <tr><td style="padding: 32px;">
          <div style="background-color: #F8FAFC; border-radius: 12px; padding: 20px; margin-bottom: 24px; border: 1px solid #E2E8F0;">
            <span style="background-color: #242424; color: #FFFFFF; font-size: 10px; font-weight: 700; text-transform: uppercase; padding: 3px 8px; border-radius: 4px;">Top Story</span>
            <h2 style="margin: 12px 0 6px 0; font-size: 18px; color: #242424;">Building High-Throughput Modern APIs with TypeScript</h2>
            <p style="margin: 0; font-size: 13px; color: #6B6B6B; line-height: 1.5;">Architectural lessons on scalability, micro-services, and zero-downtime database migrations.</p>
          </div>
          <p style="font-size: 14px; font-weight: 700; color: #242424; margin: 0 0 12px 0;">Trending in the Community</p>
          <ul style="margin: 0 0 24px 0; padding-left: 20px; font-size: 13px; color: #6B6B6B; line-height: 1.8;">
            <li>The Complete Guide to Modern React State Patterns</li>
            <li>Designing Resilient Outbound Transactional Email Relays</li>
            <li>Why Clean Typography is the Unsung Hero of Product Design</li>
          </ul>
          <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
            <a href="https://writeflow.co/stories" style="display: inline-block; background-color: #242424; color: #FFFFFF; text-decoration: none; font-size: 13px; font-weight: 600; padding: 10px 26px; border-radius: 50px;">
              Read Stories &rarr;
            </a>
          </td></tr></table>
        </td></tr>
        <tr><td style="background-color: #F8FAFC; border-top: 1px solid #E2E8F0; padding: 20px; text-align: center; font-size: 11px; color: #6B6B6B;">
          <p style="margin: 0;">Delivered via Veyron SMTP Gateway to confirmed subscribers.</p>
          <p style="margin: 4px 0 0 0;"><a href="{{unsubscribe_link}}" style="color: #242424; text-decoration: underline;">One-Click Unsubscribe</a></p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

export const getTemplates = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const templates = await EmailTemplate.find().sort({ isDefault: -1, createdAt: -1 });
    res.status(200).json({ templates });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to fetch email templates." });
  }
};

export const createTemplate = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { name, description = "", category = "custom", subject, previewText = "", htmlContent } = req.body;

    if (!name || !subject || !htmlContent) {
      res.status(400).json({ error: "Template name, default subject, and HTML content are required." });
      return;
    }

    const template = await EmailTemplate.create({
      name,
      description,
      category,
      subject,
      previewText,
      htmlContent,
      isDefault: false,
      createdBy: req.adminUser?.adminId,
    });

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "EMAIL_TEMPLATE_CREATED",
        targetType: "email_template",
        targetId: String(template._id),
        details: { name, category },
        req,
      });
    }

    res.status(201).json({ message: "Custom email template saved successfully.", template });
  } catch (err: any) {
    console.error("[EmailTemplate] Create error:", err);
    res.status(500).json({ error: "Failed to save email template." });
  }
};

export const getTemplateById = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const template = await EmailTemplate.findById(req.params.id);
    if (!template) {
      res.status(404).json({ error: "Template not found." });
      return;
    }
    res.status(200).json({ template });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to fetch template." });
  }
};

export const updateTemplate = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { name, description, category, subject, previewText, htmlContent } = req.body;

    const template = await EmailTemplate.findById(id);
    if (!template) {
      res.status(404).json({ error: "Template not found." });
      return;
    }

    if (name) template.name = name;
    if (description !== undefined) template.description = description;
    if (category) template.category = category;
    if (subject) template.subject = subject;
    if (previewText !== undefined) template.previewText = previewText;
    if (htmlContent) template.htmlContent = htmlContent;

    await template.save();

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "EMAIL_TEMPLATE_UPDATED",
        targetType: "email_template",
        targetId: String(id),
        req,
      });
    }

    res.status(200).json({ message: "Template updated successfully.", template });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update template." });
  }
};

export const deleteTemplate = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const template = await EmailTemplate.findById(id);
    if (!template) {
      res.status(404).json({ error: "Template not found." });
      return;
    }

    if (template.isDefault) {
      res.status(400).json({ error: "Built-in default templates cannot be deleted." });
      return;
    }

    await EmailTemplate.findByIdAndDelete(id);

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "EMAIL_TEMPLATE_DELETED",
        targetType: "email_template",
        targetId: String(id),
        details: { name: template.name },
        req,
      });
    }

    res.status(200).json({ message: "Custom template removed successfully." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to delete template." });
  }
};

export const sendTestTemplateEmail = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { testEmail, recipientName = "Reader" } = req.body;

    if (!testEmail || !/^\S+@\S+\.\S+$/.test(String(testEmail).trim())) {
      res.status(400).json({ error: "Please provide a valid test email address." });
      return;
    }

    const template = await EmailTemplate.findById(id);
    if (!template) {
      res.status(404).json({ error: "Email template not found." });
      return;
    }

    const cleanEmail = String(testEmail).trim().toLowerCase();
    const cleanName = String(recipientName || "Reader").trim() || "Reader";
    const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";
    const unsubLink = `${frontendUrl}/unsubscribe?token=test-preview`;

    const hasUnsubPlaceholder = /\{\{unsubscribe_link\}\}/i.test(template.htmlContent);
    const renderedHtml = String(template.htmlContent || "")
      .replace(/\{\{name\}\}/gi, cleanName)
      .replace(/\{\{username\}\}/gi, cleanName)
      .replace(/\{\{unsubscribe_link\}\}/gi, unsubLink);

    const finalHtml = hasUnsubPlaceholder
      ? renderedHtml
      : `${renderedHtml}<div style="margin-top: 32px; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; text-align: center; font-family: sans-serif;"><p>[Test Preview] <a href="${unsubLink}" style="color: #242424;">Unsubscribe Link</a></p></div>`;

    await sendMail({
      to: cleanEmail,
      subject: `[TEST] ${template.subject}`,
      html: finalHtml,
      text: template.previewText || template.subject,
    });

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "EMAIL_TEMPLATE_TEST_SENT",
        targetType: "email_template",
        targetId: String(id),
        details: { to: cleanEmail, templateName: template.name },
        req,
      });
    }

    res.status(200).json({ message: `Test email sent to ${cleanEmail}` });
  } catch (err: any) {
    console.error("[Template Test Email] Error:", err);
    res.status(500).json({ error: err.message || "Failed to send test email." });
  }
};

export const seedDefaultTemplates = async (): Promise<void> => {
  try {
    const count = await EmailTemplate.countDocuments();
    if (count === 0) {
      await EmailTemplate.create([
        {
          name: "Welcome Onboarding (Writeflow Light)",
          description: "Clean transactional email welcoming new authors with getting-started checklist.",
          category: "transactional",
          subject: "Welcome to Writeflow — Your creative journey begins",
          previewText: "Thanks for joining Writeflow. Follow these steps to complete your profile.",
          htmlContent: defaultWelcomeHtml,
          isDefault: true,
        },
        {
          name: "Weekly Editorial Digest (Writeflow Light)",
          description: "Curated newsletter featuring top community stories and author highlights.",
          category: "newsletter",
          subject: "Writeflow Weekly — Top Stories & Insights",
          previewText: "Hand-picked articles, trending developer guides, and author spotlights.",
          htmlContent: defaultDigestHtml,
          isDefault: true,
        },
      ]);
      console.log("[TEMPLATE SEED] Default Writeflow Light email templates initialized.");
    }
  } catch (e: any) {
    console.error("[TEMPLATE SEED] Warning:", e.message);
  }
};
