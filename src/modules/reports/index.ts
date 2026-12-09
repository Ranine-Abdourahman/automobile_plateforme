/**
 * Reports: the dashboards and their exports (lot 22, RAP-01 to RAP-06). The
 * only entry point of the module.
 */
export { FILTER_MESSAGES, ORDER_STATUSES, getReport, getReportFilterOptions, inPeriod, parseReportFilters } from "./figures";
export type { Audience, CurrencyAmount, Report, ReportFilterInput, ReportFilters } from "./figures";
export {
  activityValue,
  describeFilters,
  describePeriod,
  describeScope,
  exportReportPdf,
  exportReportXlsx,
  figureAmounts,
  figureCount,
  reportFigures,
  reportFileName,
  reportReference,
} from "./export";
export { PERIOD_MESSAGES, parsePeriod } from "./period";
export type { Period, PeriodInput, PeriodKind } from "./period";
export { labelIn, reportLocale, reportWords } from "./words";
export type { FigureKey, ReportLocale, ReportWords } from "./words";
