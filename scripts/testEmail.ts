import "dotenv/config";
import { sendMail } from "../services/email/mailer";

const test = async () => {
  const targetEmail = process.argv[2] || process.env.EMAIL_USER;

  if (!targetEmail) {
    console.error("Please provide a recipient email: npx ts-node scripts/testEmail.ts you@example.com");
    process.exit(1);
  }

  console.log(`Sending test email to: ${targetEmail}`);
  console.log(`VEYRON_API_KEY configured: ${Boolean(process.env.VEYRON_API_KEY)}`);
  console.log(`VEYRON_GATEWAY_URL: ${process.env.VEYRON_GATEWAY_URL || "https://veyron-gateway.duckdns.org/api/v1/emails/send"}`);

  try {
    const result = await sendMail({
      to: targetEmail,
      subject: "Welcome to Writeflow",
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; margin: 0 auto; padding: 32px 24px; background: #ffffff; color: #111827; border: 1px solid #e5e7eb; border-radius: 16px;">
          <h2 style="font-size: 22px; font-weight: 600; margin-bottom: 12px; color: #111827;">Welcome to Writeflow!</h2>
          <p style="font-size: 15px; line-height: 1.6; color: #4b5563; margin-bottom: 20px;">
            Your account is verified and ready. You now have access to a distraction-free space for essays, episodic series, and thoughtful writing.
          </p>
          <div style="margin: 28px 0;">
            <a href="https://writeflow.vercel.app" style="background: #111827; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 9999px; font-size: 14px; font-weight: 500; display: inline-block;">
              Start Reading & Writing
            </a>
          </div>
          <hr style="border: 0; border-top: 1px solid #f3f4f6; margin: 28px 0;" />
          <p style="font-size: 12px; color: #9ca3af; line-height: 1.5; margin: 0;">
            © Writeflow • Sent to you because an account was registered with this address.
          </p>
        </div>
      `,
    });

    console.log("Email test completed successfully!", result);
  } catch (error: any) {
    console.error("Email test failed:", error);
    process.exit(1);
  }
};

test();
