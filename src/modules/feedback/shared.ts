/**
 * The feedback module's shared part: the report shape and the checks on what the browser
 * sends. Uses neither Node nor the DOM; the browser part (v1.1 step 2) builds on it.
 */
export { FeedbackInputError, feedbackLimits, parseCapture, parseDeveloperDetail, parseId, parseReply, parseSend, parseStatus } from "./checks.ts";
export type { ReplyInput, ReportCapture, SendInput, StatusInput } from "./checks.ts";
export { developerDetailKeys, forReviewer, forUser, isReportKind, readReport, ReportError, reportKinds, reportSchemaVersion, reportSenders, userStatusOf, userStatuses } from "./report.ts";
export type { DeveloperDetail, NewReport, Report, ReportKind, ReportReply, ReportSender, ReviewerReport, UserReport, UserStatus } from "./report.ts";
