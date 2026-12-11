import { formatBangkokDateTime, normalizeDateToThaiDDMMYYYY } from '../_utils.js';

export async function submitTeacherLeaveRequest(db, leaveObj) {
  try {
    const leaveId = `L-${leaveObj.teacherId}-${Date.now()}`;
    const timestamp = formatBangkokDateTime();

    await db.prepare('INSERT INTO Log_Leave (LeaveID, Timestamp, TeacherID, Name, Department, LeaveType, StartDate, EndDate, TotalDays, Reason, DocumentFile, Status, ApproverComment, Approver) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(
        leaveId,
        timestamp,
        String(leaveObj.teacherId || ''),
        String(leaveObj.name || ''),
        String(leaveObj.department || ''),
        String(leaveObj.leaveType || ''),
        String(leaveObj.startDate || ''),
        String(leaveObj.endDate || ''),
        parseFloat(leaveObj.totalDays) || 1,
        String(leaveObj.reason || ''),
        '',
        'รอตรวจสอบ',
        '',
        ''
      ).run();

    return { success: true, message: 'ส่งใบขออนุญาตลาเรียบร้อยแล้วระบบกำลังอยู่ระหว่างรอพิจารณา' };
  } catch (e) {
    return { success: false, message: 'เกิดข้อผิดพลาดหลังบ้าน: ' + e.message };
  }
}

export async function getMyLeaveHistoryReport(db, teacherId) {
  try {
    const { results } = await db.prepare('SELECT * FROM Log_Leave WHERE TRIM(TeacherID) = ?')
      .bind(String(teacherId || '').trim()).all();

    const list = (results || []).reverse().map(r => ({
      leaveId: r.LeaveID,
      leaveType: r.LeaveType,
      startDate: normalizeDateToThaiDDMMYYYY(r.StartDate),
      endDate: normalizeDateToThaiDDMMYYYY(r.EndDate),
      totalDays: r.TotalDays,
      reason: r.Reason,
      status: r.Status || 'รอตรวจสอบ'
    }));
    return { success: true, data: list };
  } catch (e) {
    return { success: false, data: [], message: e.message };
  }
}

export async function getPendingLeaveRequests(db) {
  try {
    const { results } = await db.prepare("SELECT * FROM Log_Leave WHERE Status = 'รอตรวจสอบ'").all();
    const pendingList = (results || []).reverse().map(r => ({
      leaveId: r.LeaveID,
      timestamp: r.Timestamp || '',
      teacherName: r.Name,
      dept: r.Department,
      leaveType: r.LeaveType,
      startDate: normalizeDateToThaiDDMMYYYY(r.StartDate),
      endDate: normalizeDateToThaiDDMMYYYY(r.EndDate),
      totalDays: r.TotalDays,
      reason: r.Reason
    }));
    return { success: true, data: pendingList };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function processLeaveApproval(db, leaveId, status, comment, approverName) {
  try {
    const res = await db.prepare('UPDATE Log_Leave SET Status = ?, ApproverComment = ?, Approver = ? WHERE LeaveID = ?')
      .bind(String(status || ''), String(comment || ''), String(approverName || ''), String(leaveId || '')).run();
    if (res.meta && res.meta.changes > 0) {
      return { success: true, message: 'บันทึกผลการพิจารณาเรียบร้อยแล้ว' };
    }
    return { success: false, message: 'ไม่พบรหัสใบลาอ้างอิงในระบบฐานข้อมูล' };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getAllLeaveHistoryForHR(db) {
  try {
    const { results } = await db.prepare('SELECT * FROM Log_Leave').all();
    const allList = (results || []).reverse().map(r => ({
      leaveId: r.LeaveID,
      timestamp: r.Timestamp || '',
      teacherId: r.TeacherID,
      teacherName: r.Name,
      dept: r.Department,
      leaveType: r.LeaveType,
      startDate: normalizeDateToThaiDDMMYYYY(r.StartDate),
      endDate: normalizeDateToThaiDDMMYYYY(r.EndDate),
      totalDays: r.TotalDays,
      reason: r.Reason,
      status: r.Status || 'รอตรวจสอบ',
      approverComment: r.ApproverComment || '',
      approver: r.Approver || ''
    }));
    return { success: true, data: allList };
  } catch (e) {
    return { success: false, message: e.message };
  }
}
