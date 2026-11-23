"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendMail = exports.transporter = void 0;
const nodemailer_1 = __importDefault(require("nodemailer"));
// Fallback direct SMTP transporter (for environments with unblocked SMTP ports)
exports.transporter = nodemailer_1.default.createTransport({
    service: "gmail",
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
    },
});
/**
 * Dispatch transactional emails.
 * If VEYRON_API_KEY is configured, dispatches via Veyron SMTP Gateway over HTTPS POST
 * to bypass cloud outbound SMTP port blocks (Render, Vercel, AWS Lambda).
 * Otherwise, falls back to direct Nodemailer SMTP transport.
 */
const sendMail = async ({ to, subject, html, text, from, }) => {
    const recipients = Array.isArray(to) ? to : [to];
    const rawSender = from || process.env.EMAIL_USER || "";
    // Extract display name and email address for Veyron Gateway validation
    const fromName = rawSender.includes("<")
        ? (rawSender.split("<")[0] || "").replace(/['"]/g, "").trim()
        : "Writeflow";
    const senderEmail = rawSender.includes("<")
        ? (rawSender.match(/<([^>]+)>/)?.[1] || rawSender).trim()
        : rawSender.trim();
    const nodemailerSender = from || `"Writeflow" <${process.env.EMAIL_USER}>`;
    const plainText = text || html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    // 1. Veyron SMTP Gateway Relay (HTTPS -> SMTP)
    if (process.env.VEYRON_API_KEY) {
        const gatewayUrl = process.env.VEYRON_GATEWAY_URL ||
            "https://veyron-gateway.duckdns.org/api/v1/emails/send";
        const payload = {
            smtp: {
                host: process.env.SMTP_HOST || "smtp.gmail.com",
                port: Number(process.env.SMTP_PORT) || 465,
                secure: process.env.SMTP_SECURE !== "false",
                auth: {
                    user: process.env.EMAIL_USER,
                    pass: (process.env.EMAIL_PASS || "").replace(/\s+/g, ""),
                },
            },
            from: {
                name: fromName || "Writeflow",
                address: senderEmail,
            },
            to: recipients,
            subject,
            html,
            text: plainText,
        };
        try {
            const response = await fetch(gatewayUrl, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${process.env.VEYRON_API_KEY}`,
                },
                body: JSON.stringify(payload),
            });
            const data = (await response.json());
            if (!response.ok) {
                console.error("[Veyron Gateway Validation Details]:", JSON.stringify(data, null, 2));
                throw new Error(data?.error ||
                    data?.message ||
                    JSON.stringify(data?.details || data) ||
                    `Veyron Gateway request failed with status ${response.status}`);
            }
            console.log(`[Veyron Gateway] Email queued successfully for ${recipients.join(", ")} (Job ID: ${data.jobId || data.id || "enqueued"})`);
            return data;
        }
        catch (err) {
            console.error(`[Veyron Gateway Error] Failed to dispatch email via Veyron Gateway:`, err.message);
            throw err;
        }
    }
    // 2. Direct Nodemailer Fallback (works locally when SMTP ports are accessible)
    console.log(`[Nodemailer] Dispatching via direct SMTP to: ${recipients.join(", ")}`);
    return await exports.transporter.sendMail({
        from: nodemailerSender,
        to: recipients,
        subject,
        html,
        text: plainText,
    });
};
exports.sendMail = sendMail;
