import lead from "@eve-lead-intake-extension/eve";

import { leadIntakeConfig } from "../../lead-intake.config";

// Mounts the lead extension: the Resend email channel, the save_lead tool
// (lead__save_lead), the context.dev connection (lead__context), the lead
// instructions, the "analyze now" admin route and the daily maintenance job.
export default lead(leadIntakeConfig);
