import {
  formatBangkokDDMMYYYY,
  formatBangkokTime,
  getBangkokNow,
  normalizeDateToISO,
  normalizeDateToThaiDDMMYYYY
} from '../_utils.js';
import { getSystemConfig } from './auth.js';

export async function recordAttendance(db, teacherId, type, userLat, userLng) {
  try {
    const tId = String(teacherId || '').trim();
    const cfgRes = await getSystemConfig(db);
    let lateSeconds = 28800; // 08:00:00
    if (cfgRes.success && cfgRes.config.LATE_TIME) {
      const lParts = String(cfgRes.config.LATE_TIME).trim().split(':');
      if (lParts.length >= 2) {
        lateSeconds = (parseInt(lParts[0], 10) * 3600) + (parseInt(lParts[1], 10) * 60) + (parseInt(lParts[2] || '0', 10));
      }
    }

    const now = getBangkokNow();
    const dateDisplay = formatBangkokDDMMYYYY(now);
    const dateISO = normalizeDateToISO(dateDisplay);
    const timeStr = formatBangkokTime(now);
    const cParts = timeStr.split(':');
    const currentSeconds = (parseInt(cParts[0], 10) * 3600) + (parseInt(cParts[1], 10) * 60) + (parseInt(cParts[2] || '0', 10));

    // Look for existing row for this teacher today (matching either DD/MM/YYYY or YYYY-MM-DD)
    const { results: rows } = await db.prepare('SELECT * FROM Attendance WHERE TRIM(TeacherID) = ?').bind(tId).all();
    const matched = (rows || []).find(r => normalizeDateToISO(r.Att_Date) === dateISO);

    if (type === 'CheckIn') {
      if (matched && matched.CheckIn_Time && String(matched.CheckIn_Time).trim() !== '') {
        return { success: false, message: 'คุณได้ลงชื่อเข้างานวันนี้แล้ว' };
      }
      const status = currentSeconds > lateSeconds ? 'สาย' : 'ปกติ';
      const attId = `ATT-${tId}-${Date.now()}`;
      if (matched) {
        await db.prepare('UPDATE Attendance SET CheckIn_Time = ?, Status = ?, User_Lat = ?, User_Lng = ? WHERE AttendanceID = ?')
          .bind(timeStr, status, String(userLat || ''), String(userLng || ''), matched.AttendanceID).run();
      } else {
        await db.prepare('INSERT INTO Attendance (AttendanceID, TeacherID, Att_Date, CheckIn_Time, CheckOut_Time, Status, User_Lat, User_Lng) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(attId, tId, dateDisplay, timeStr, '', status, String(userLat || ''), String(userLng || '')).run();
      }
      return { success: true, message: `เข้างานสำเร็จ (${timeStr}) สถานะ: ${status}` };
    } else if (type === 'CheckOut') {
      if (matched) {
        if (matched.CheckOut_Time && String(matched.CheckOut_Time).trim() !== '') {
          return { success: false, message: 'คุณได้ลงชื่อออกงานวันนี้แล้ว' };
        }
        await db.prepare('UPDATE Attendance SET CheckOut_Time = ?, User_Lat = ?, User_Lng = ? WHERE AttendanceID = ?')
          .bind(timeStr, String(userLat || ''), String(userLng || ''), matched.AttendanceID).run();
        return { success: true, message: `ออกงานสำเร็จ (${timeStr})` };
      } else {
        const attId = `ATT-${tId}-${Date.now()}`;
        await db.prepare('INSERT INTO Attendance (AttendanceID, TeacherID, Att_Date, CheckIn_Time, CheckOut_Time, Status, User_Lat, User_Lng) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(attId, tId, dateDisplay, '', timeStr, 'ไม่ได้ลงชื่อเข้างาน', String(userLat || ''), String(userLng || '')).run();
        return { success: true, message: `ออกงานสำเร็จ (${timeStr}) [หมายเหตุ: ไม่พบประวัติลงชื่อเข้างาน]` };
      }
    }
    return { success: false, message: 'ประเภทการลงเวลาไม่ถูกต้อง' };
  } catch (e) {
    return { success: false, message: 'ผิดพลาด: ' + e.message };
  }
}

export async function getHRTimeDashboardStats(db) {
  try {
    const { results: teachers } = await db.prepare('SELECT TeacherID FROM Teachers').all();
    const totalTeachers = (teachers || []).length;
    const dateStr = formatBangkokDDMMYYYY();
    const dateISO = normalizeDateToISO(dateStr);

    const { results: attRows } = await db.prepare('SELECT Att_Date, Status FROM Attendance WHERE Att_Date = ? OR Att_Date = ?')
      .bind(dateStr, dateISO).all();

    let presentCount = 0;
    let lateCount = 0;
    for (const r of attRows || []) {
      if (String(r.Status || '').trim() === 'สาย') lateCount++;
      else presentCount++;
    }
    return {
      success: true,
      date: dateStr,
      total: totalTeachers,
      present: presentCount,
      late: lateCount,
      absent: Math.max(0, totalTeachers - (presentCount + lateCount))
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getHRTimeDashboardStatsByDate(db, targetDate) {
  try {
    const now = getBangkokNow();
    const queryISO = targetDate
      ? normalizeDateToISO(targetDate)
      : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const queryDateStr = normalizeDateToThaiDDMMYYYY(queryISO);
    const [yr, mo, dy] = queryISO.split('-');

    const thaiMonths = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
    const thaiDateFull = `${parseInt(dy, 10)} ${thaiMonths[parseInt(mo, 10) - 1]} ${parseInt(yr, 10) + 543}`;

    const { results: tRows } = await db.prepare('SELECT TeacherID, Name FROM Teachers').all();
    const teachers = {};
    let totalTeachers = 0;
    for (const t of tRows || []) {
      const tId = String(t.TeacherID || '').trim();
      const tName = String(t.Name || '').trim();
      if (tId && tName) {
        totalTeachers++;
        teachers[tId] = { name: tName, inTime: '-', outTime: '-', status: 'ขาด/ไม่มีข้อมูล', gps: '' };
      }
    }

    const { results: attRows } = await db.prepare('SELECT * FROM Attendance WHERE Att_Date = ? OR Att_Date = ?')
      .bind(queryDateStr, queryISO).all();

    for (const a of attRows || []) {
      const tId = String(a.TeacherID || '').trim();
      if (!teachers[tId]) continue;
      const inT = a.CheckIn_Time ? String(a.CheckIn_Time).trim() : '-';
      const outT = a.CheckOut_Time ? String(a.CheckOut_Time).trim() : '-';
      const gps = (a.User_Lat && a.User_Lng) ? `${String(a.User_Lat).trim()},${String(a.User_Lng).trim()}` : '';
      teachers[tId].inTime = inT !== '-' ? `${thaiDateFull} ${inT}` : '-';
      teachers[tId].outTime = outT !== '-' ? `${thaiDateFull} ${outT}` : '-';
      teachers[tId].status = a.Status ? String(a.Status).trim() : '-';
      teachers[tId].gps = gps;
    }

    let presentCount = 0;
    let lateCount = 0;
    let absentCount = 0;
    const teacherList = Object.values(teachers);
    for (const t of teacherList) {
      if (t.status === 'ปกติ') presentCount++;
      else if (t.status === 'สาย') lateCount++;
      else absentCount++;
    }

    teacherList.sort((a, b) => {
      if (a.inTime === '-' && b.inTime === '-') return 0;
      if (a.inTime === '-') return 1;
      if (b.inTime === '-') return -1;
      return a.inTime.localeCompare(b.inTime);
    });

    return {
      success: true,
      queryDateStr,
      total: totalTeachers,
      present: presentCount,
      late: lateCount,
      absent: absentCount,
      tableData: teacherList
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

export async function getMonthlyAttendanceReportBackend(db, month, yearEn) {
  try {
    const { results: tRows } = await db.prepare('SELECT TeacherID, Name FROM Teachers').all();
    const reportMap = {};
    for (const t of tRows || []) {
      const tId = String(t.TeacherID || '').trim();
      const tName = String(t.Name || '').trim();
      if (tId && tName) {
        reportMap[tId] = { name: tName, normal: 0, late: 0, absent: 0, totalActive: 0 };
      }
    }

    const mm = String(month).padStart(2, '0');
    const yyyy = String(yearEn);
    const { results: attRows } = await db.prepare('SELECT TeacherID, Att_Date, Status FROM Attendance WHERE Att_Date LIKE ? OR Att_Date LIKE ?')
      .bind(`%/${mm}/${yyyy}`, `${yyyy}-${mm}-%`).all();

    for (const a of attRows || []) {
      const iso = normalizeDateToISO(a.Att_Date);
      const p = iso.split('-');
      if (p.length === 3 && p[0] === yyyy && p[1] === mm) {
        const tId = String(a.TeacherID || '').trim();
        const status = String(a.Status || '').trim();
        if (reportMap[tId]) {
          reportMap[tId].totalActive++;
          if (status === 'ปกติ') reportMap[tId].normal++;
          else if (status === 'สาย') reportMap[tId].late++;
          else reportMap[tId].absent++;
        }
      }
    }

    const thaiMonths = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
    return {
      success: true,
      monthNameText: thaiMonths[parseInt(month, 10) - 1] || '',
      yearTh: parseInt(yearEn, 10) + 543,
      data: Object.values(reportMap)
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}
