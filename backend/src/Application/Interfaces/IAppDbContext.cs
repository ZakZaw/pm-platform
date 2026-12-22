using Domain.Entities;
using Microsoft.EntityFrameworkCore;
using TaskEntity = Domain.Entities.Task;

namespace Application.Interfaces;

public interface IAppDbContext
{
    DbSet<User> Users { get; }
    DbSet<RefreshToken> RefreshTokens { get; }
    DbSet<PasswordResetToken> PasswordResetTokens { get; }
    DbSet<Organization> Organizations { get; }
    DbSet<OrgMembership> OrgMemberships { get; }
    DbSet<Invitation> Invitations { get; }
    DbSet<Project> Projects { get; }
    DbSet<ProjectMembership> ProjectMemberships { get; }
    DbSet<Epic> Epics { get; }
    DbSet<TaskEntity> Tasks { get; }
    DbSet<Subtask> Subtasks { get; }
    DbSet<TaskStatusChange> TaskStatusChanges { get; }
    DbSet<Sprint> Sprints { get; }
    DbSet<ProjectStatusConfig> ProjectStatusConfigs { get; }
    DbSet<Comment> Comments { get; }
    DbSet<AIAuditLog> AIAuditLogs { get; }
    DbSet<AIGenerationRequest> AIGenerationRequests { get; }
    DbSet<AISuggestion> AISuggestions { get; }
    DbSet<ActivityLog> ActivityLogs { get; }
    DbSet<Notification> Notifications { get; }

    // F2-01 roadmap
    DbSet<EpicDependency> EpicDependencies { get; }
    DbSet<Milestone> Milestones { get; }

    // F2-06 shareable read-only roadmap link
    DbSet<RoadmapShareLink> RoadmapShareLinks { get; }

    // F2-07 task enhancements
    DbSet<Attachment> Attachments { get; }
    DbSet<Label> Labels { get; }
    DbSet<TaskLabel> TaskLabels { get; }
    DbSet<TimeLog> TimeLogs { get; }
    DbSet<PokerSession> PokerSessions { get; }
    DbSet<PokerVote> PokerVotes { get; }

    // F2-09 task-level dependencies feed the Task->Done unblock automation.
    DbSet<TaskDependency> TaskDependencies { get; }

    // F2-11 AI-generated retro per closed sprint.
    DbSet<SprintRetrospective> SprintRetrospectives { get; }

    // F2-04 dashboard customisation
    DbSet<UserDashboardLayout> UserDashboardLayouts { get; }

    // F2-05 custom fields
    DbSet<CustomFieldDefinition> CustomFieldDefinitions { get; }
    DbSet<CustomFieldValue> CustomFieldValues { get; }

    // Phase 1.5 Sales (F1.5-02)
    DbSet<DealStage> DealStages { get; }
    DbSet<Account> Accounts { get; }
    DbSet<Lead> Leads { get; }
    DbSet<Deal> Deals { get; }
    DbSet<Activity> Activities { get; }

    // Phase 1.5 Support (F1.5-03)
    DbSet<Customer> Customers { get; }
    DbSet<Queue> Queues { get; }
    DbSet<Ticket> Tickets { get; }
    DbSet<TicketReply> TicketReplies { get; }

    // Phase 1.5 Marketing (F1.5-04)
    DbSet<Campaign> Campaigns { get; }
    DbSet<Asset> Assets { get; }
    DbSet<MarketingTask> MarketingTasks { get; }

    // Phase 1.5 Generic (F1.5-06)
    DbSet<TaskList> TaskLists { get; }

    // Phase 1.5 Operations (F1.5-05)
    DbSet<Workflow> Workflows { get; }
    DbSet<WorkflowRun> WorkflowRuns { get; }
    DbSet<ChecklistItem> ChecklistItems { get; }

    // F2-16 channels.
    DbSet<Channel> Channels { get; }
    DbSet<ChannelMember> ChannelMembers { get; }

    // F2-18 messages + reactions.
    DbSet<Message> Messages { get; }
    DbSet<MessageReaction> MessageReactions { get; }

    // F2-19 scheduled meetings + attendees.
    DbSet<Meeting> Meetings { get; }
    DbSet<MeetingAttendee> MeetingAttendees { get; }

    // F2-20 guest links for video joins.
    DbSet<MeetingGuestLink> MeetingGuestLinks { get; }

    // F2-21 live speaker-labelled transcript.
    DbSet<MeetingTranscript> MeetingTranscripts { get; }

    // F2-22 post-meeting action-item drafts.
    DbSet<MeetingActionItem> MeetingActionItems { get; }

    // F2-23 source-control integrations (GitHub).
    DbSet<Integration> Integrations { get; }

    // F2-24 public REST API keys.
    DbSet<ApiKey> ApiKeys { get; }

    // F2-25 integration health snapshots.
    DbSet<IntegrationHealth> IntegrationHealth { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// M8 - atomically reserves <paramref name="count"/> consecutive task key
    /// numbers in a project and returns the first one. Runs immediately (not
    /// part of SaveChanges); numbers burnt by a later failure leave gaps,
    /// which is fine for display keys.
    /// </summary>
    Task<int> ReserveTaskKeyNumsAsync(Guid projectId, int count, CancellationToken cancellationToken = default);
}
