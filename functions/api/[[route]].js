import { jsonResponse } from './_utils.js';
import * as auth from './_handlers/auth.js';
import * as checkin from './_handlers/checkin.js';
import * as leave from './_handlers/leave.js';
import * as inventory from './_handlers/inventory.js';
import * as timetable from './_handlers/timetable.js';

const ROUTES = {
  // Auth & Config
  getSystemConfig: (db) => auth.getSystemConfig(db),
  saveSystemConfig: (db, args) => auth.saveSystemConfig(db, args[0], args[1]),
  loginUser: (db, args) => auth.loginUser(db, args[0], args[1]),
  checkLineAutoLogin: (db, args) => auth.checkLineAutoLogin(db, args[0]),
  changeUserPassword: (db, args) => auth.changeUserPassword(db, args[0], args[1]),

  // Check-in & HR Dashboard
  recordAttendance: (db, args) => checkin.recordAttendance(db, args[0], args[1], args[2], args[3]),
  getHRTimeDashboardStats: (db) => checkin.getHRTimeDashboardStats(db),
  getHRTimeDashboardStatsByDate: (db, args) => checkin.getHRTimeDashboardStatsByDate(db, args[0]),
  getMonthlyAttendanceReportBackend: (db, args) => checkin.getMonthlyAttendanceReportBackend(db, args[0], args[1]),

  // Leave Management
  submitTeacherLeaveRequest: (db, args) => leave.submitTeacherLeaveRequest(db, args[0]),
  getMyLeaveHistoryReport: (db, args) => leave.getMyLeaveHistoryReport(db, args[0]),
  getPendingLeaveRequests: (db) => leave.getPendingLeaveRequests(db),
  processLeaveApproval: (db, args) => leave.processLeaveApproval(db, args[0], args[1], args[2], args[3]),
  getAllLeaveHistoryForHR: (db) => leave.getAllLeaveHistoryForHR(db),

  // Inventory & Assets
  getComprehensiveInventoryData: (db, args) => inventory.getComprehensiveInventoryData(db, args[0], args[1]),
  saveMaterialStockBackend: (db, args) => inventory.saveMaterialStockBackend(db, args[0]),
  saveAssetControlBackend: (db, args) => inventory.saveAssetControlBackend(db, args[0]),
  importMaterialsBatchBackend: (db, args) => inventory.importMaterialsBatchBackend(db, args[0]),
  importAssetsBatchBackend: (db, args) => inventory.importAssetsBatchBackend(db, args[0]),
  deleteMaterialStockBackend: (db, args) => inventory.deleteMaterialStockBackend(db, args[0]),
  deleteAssetRecordBackend: (db, args) => inventory.deleteAssetRecordBackend(db, args[0]),
  deleteCategoryControlBackend: (db, args) => inventory.deleteCategoryControlBackend(db, args[0]),
  saveCategoryControlBackend: (db, args) => inventory.saveCategoryControlBackend(db, args[0]),
  submitTeacherRequisition: (db, args) => inventory.submitTeacherRequisition(db, args[0]),
  submitAssetBorrowRequestBackend: (db, args) => inventory.submitAssetBorrowRequestBackend(db, args[0]),
  processInventoryIssuance: (db, args) => inventory.processInventoryIssuance(db, args[0], args[1], args[2], args[3]),
  processAssetBorrowGate: (db, args) => inventory.processAssetBorrowGate(db, args[0], args[1], args[2], args[3]),
  processAssetReturnBackend: (db, args) => inventory.processAssetReturnBackend(db, args[0], args[1], args[2]),
  getInventoryDashboardStats: (db) => inventory.getInventoryDashboardStats(db),
  getInventoryUsageReport: (db) => inventory.getInventoryUsageReport(db),
  getRequestByIdBackend: (db, args) => inventory.getRequestByIdBackend(db, args[0]),

  // Timetable & Substitution
  getSubstitutionDashboardStats: (db, args) => timetable.getSubstitutionDashboardStats(db, args[0]),
  saveSubstitutionBatch: (db, args) => timetable.saveSubstitutionBatch(db, args[0]),
  deleteSubstitutionLog: (db, args) => timetable.deleteSubstitutionLog(db, args[0]),
  updateSubstitutionTaskWrapper: (db, args) => timetable.updateSubstitutionTaskWrapper(db, args[0], args[1], args[2]),
  addUrgentTeacherTask: (db, args) => timetable.addUrgentTeacherTask(db, args[0], args[1], args[2], args[3], args[4]),
  removeUrgentTeacherTask: (db, args) => timetable.removeUrgentTeacherTask(db, args[0], args[1]),
  updateUrgentTeacherTaskWrapper: (db, args) => timetable.updateUrgentTeacherTaskWrapper(db, args[0], args[1], args[2], args[3], args[4]),
  getAllUrgentList: (db) => timetable.getAllUrgentList(db),
  getAllSubstitutionList: (db) => timetable.getAllSubstitutionList(db),
  saveAllDayAdvisorBulk: (db, args) => timetable.saveAllDayAdvisorBulk(db, args[0], args[1], args[2], args[3]),
  deleteAllDayAdvisor: (db, args) => timetable.deleteAllDayAdvisor(db, args[0]),
  updateAllDayAdvisorWrapper: (db, args) => timetable.updateAllDayAdvisorWrapper(db, args[0], args[1], args[2], args[3], args[4]),
  getAllAdvisorList: (db) => timetable.getAllAdvisorList(db),
  saveClassActivityBulk: (db, args) => timetable.saveClassActivityBulk(db, args[0], args[1], args[2], args[3]),
  deleteClassActivity: (db, args) => timetable.deleteClassActivity(db, args[0]),
  getAllClassActivitiesList: (db) => timetable.getAllClassActivitiesList(db),
  getMyFullDailyTimeline: (db, args) => timetable.getMyFullDailyTimeline(db, args[0], args[1], args[2]),
  getWeeklySearchableTimetable: (db, args) => timetable.getWeeklySearchableTimetable(db, args[0], args[1], args[2]),
  initSearchPageData: (db, args) => timetable.initSearchPageData(db, args[0]),
  getPerformanceSummaryReport: (db, args) => timetable.getPerformanceSummaryReport(db, args[0], args[1], args[2]),
  getDailyDashboard: (db, args) => timetable.getDailyDashboard(db, args[0])
};

export async function onRequest(context) {
  const { request, env, params } = context;

  if (request.method === 'OPTIONS') {
    return jsonResponse({ ok: true });
  }

  const routeSegments = params.route || [];
  const action = Array.isArray(routeSegments) ? routeSegments[0] : routeSegments;

  if (!action || !ROUTES[action]) {
    return jsonResponse({ success: false, message: `Unknown API endpoint: /api/${action || ''}` }, 404);
  }

  const db = env.DB;
  if (!db) {
    return jsonResponse({ success: false, message: 'D1 database binding "DB" is not configured' }, 500);
  }

  let args = [];
  if (request.method === 'POST') {
    try {
      const body = await request.json();
      if (Array.isArray(body?.args)) {
        args = body.args;
      } else if (body && typeof body === 'object') {
        args = [body];
      }
    } catch (_) {
      args = [];
    }
  } else if (request.method === 'GET') {
    const url = new URL(request.url);
    for (const [, v] of url.searchParams.entries()) {
      args.push(v);
    }
  }

  try {
    const result = await ROUTES[action](db, args);
    return jsonResponse(result);
  } catch (err) {
    return jsonResponse({ success: false, message: err.message || 'Internal Server Error' }, 500);
  }
}
