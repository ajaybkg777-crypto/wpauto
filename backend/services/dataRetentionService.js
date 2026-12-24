const Broadcast = require('../models/Broadcast');
const Lead = require('../models/Lead');
const Message = require('../models/Message');
const WhatsAppFlowSubmission = require('../models/WhatsAppFlowSubmission');

const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

// Retention defaults are intentionally conservative for production so that a
// missing env var never silently deletes months of customer history.
// Set any value to 0 to disable that cleanup entirely, or raise it to keep
// longer history. See .env.example for the documented production values.
const getRetentionConfig = () => ({
  messagesDays: Number(process.env.RETENTION_MESSAGES_DAYS || 90),
  broadcastDays: Number(process.env.RETENTION_BROADCAST_DAYS || 180),
  flowSubmissionDays: Number(process.env.RETENTION_FLOW_SUBMISSIONS_DAYS || 365),
  conversationDays: Number(process.env.RETENTION_LEAD_CONVERSATION_DAYS || 90)
});

const runDataRetentionCleanup = async () => {
  const config = getRetentionConfig();

  const [messages, broadcasts, flowSubmissions, conversations] = await Promise.all([
    config.messagesDays > 0
      ? Message.deleteMany({ createdAt: { $lt: daysAgo(config.messagesDays) } })
      : Promise.resolve({ deletedCount: 0 }),
    config.broadcastDays > 0
      ? Broadcast.deleteMany({
          status: { $in: ['completed', 'cancelled', 'failed'] },
          updatedAt: { $lt: daysAgo(config.broadcastDays) }
        })
      : Promise.resolve({ deletedCount: 0 }),
    config.flowSubmissionDays > 0
      ? WhatsAppFlowSubmission.deleteMany({ submittedAt: { $lt: daysAgo(config.flowSubmissionDays) } })
      : Promise.resolve({ deletedCount: 0 }),
    config.conversationDays > 0
      ? Lead.updateMany(
          {},
          { $pull: { conversation: { timestamp: { $lt: daysAgo(config.conversationDays) } } } }
        )
      : Promise.resolve({ modifiedCount: 0 })
  ]);

  return {
    messagesDeleted: messages.deletedCount || 0,
    broadcastsDeleted: broadcasts.deletedCount || 0,
    flowSubmissionsDeleted: flowSubmissions.deletedCount || 0,
    leadConversationsPruned: conversations.modifiedCount || 0
  };
};

module.exports = {
  runDataRetentionCleanup,
  getRetentionConfig
};
