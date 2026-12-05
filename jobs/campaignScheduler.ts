import Campaign from "../models/Campaign";
import { dispatchCampaignCore } from "../controllers/admin/adminNewsletterController";
import { logAdminAction } from "../utils/adminLogger";

let schedulerInterval: NodeJS.Timeout | null = null;
let isProcessing = false;

/**
 * Checks for scheduled campaigns whose IST execution time has arrived.
 * Interprets canonical UTC scheduledAt timestamps against current server UTC time.
 */
export const checkAndRunScheduledCampaigns = async (): Promise<void> => {
  if (isProcessing) return;

  try {
    isProcessing = true;
    const now = new Date();

    // Query any campaigns scheduled at or before now that haven't dispatched yet
    const pendingCampaigns = await Campaign.find({
      status: "scheduled",
      scheduledAt: { $lte: now },
    });

    if (pendingCampaigns.length > 0) {
      console.log(`[CAMPAIGN SCHEDULER] Found ${pendingCampaigns.length} scheduled campaign(s) ready for dispatch.`);

      for (const campaign of pendingCampaigns) {
        console.log(`[CAMPAIGN SCHEDULER] Dispatching "${campaign.title}" (Scheduled for: ${campaign.scheduledAtIST || campaign.scheduledAt})...`);
        try {
          const { sent, failed } = await dispatchCampaignCore(campaign);
          console.log(`[CAMPAIGN SCHEDULER] Dispatched "${campaign.title}": Sent ${sent}, Failed ${failed}`);

          if (campaign.createdBy) {
            await logAdminAction({
              adminId: campaign.createdBy,
              adminUsername: "System Scheduler",
              action: "CAMPAIGN_SCHEDULE_EXECUTED",
              targetType: "campaign",
              targetId: String(campaign._id),
              details: { sent, failed, scheduledAtIST: campaign.scheduledAtIST },
            });
          }
        } catch (dispatchErr: any) {
          console.error(`[CAMPAIGN SCHEDULER] Failed to dispatch "${campaign.title}":`, dispatchErr.message);
          campaign.status = "failed";
          await campaign.save();
        }
      }
    }
  } catch (err: any) {
    console.error("[CAMPAIGN SCHEDULER] Polling error:", err.message);
  } finally {
    isProcessing = false;
  }
};

/**
 * Starts the automated campaign scheduler daemon on server startup.
 * Polls every 60 seconds (1 minute resolution).
 */
export const startCampaignScheduler = (): void => {
  if (schedulerInterval) return;

  console.log("[CAMPAIGN SCHEDULER] Daemon active — Polling scheduled campaigns every 60s.");
  // Run immediate initial check
  checkAndRunScheduledCampaigns();
  // Poll every 60 seconds
  schedulerInterval = setInterval(checkAndRunScheduledCampaigns, 60 * 1000);
};

export const stopCampaignScheduler = (): void => {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }
};
